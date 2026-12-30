/**
 * 판정 대기열 — 어떤 보도를 언제 어떤 방식으로 다시 물을지(`judgeMode`)와 실행 상한 안에서 묻는 순서(`orderJudgeNeeds`)를 갖는다.
 * 재시도 간격·이월·우선순위 층을 고치면 묻는 수와 비용이 함께 바뀐다. 호출(`judge.mjs`의 실행부)과 파생(`derive-deals.mjs`) 사이에 놓여
 * 파생이 API 클라이언트를 끌어오지 않게 순수하게 둔다 — SDK·cheerio·DB를 import하지 않는다.
 */
import { JUDGE_MAX_PER_RUN, JUDGE_RETRY_MS, LOAN_CUE, SUMMARY_RETRY_WINDOW_MS, wantsArticle } from "./judge-parse.mjs";
import { DAY_MS, HOUR_MS, ts } from "./util.mjs";
import { VERDICT_VALUE_COLUMNS } from "./verdict-columns.mjs";

/** 판정 불가·실패 재시도 간격의 상한 — 같은 이유로 실패하는 행을 하루마다 끝없이 묻지 않는다(한 행 9회가 있었다) */
const JUDGE_BACKOFF_MAX_MS = 7 * DAY_MS;
/** 매체 RSS인데 기사 본문 없이 난 판정을, 본문을 받으러 다시 묻는 횟수 상한 */
const ARTICLE_RETRY_MAX = 2;
/** 본문 재시도를 하는 기간 — 게시 뒤 이만큼 지나면 발췌로 난 판정을 그대로 둔다(시도 횟수가 쌓이지 않아도 끝이 있게) */
const ARTICLE_RETRY_WINDOW_MS = 4 * DAY_MS;
/** 연달아 실패한 행을 "반복 실패"로 세는 기준(실행 요약·Actions 경고) */
export const REPEATED_FAILURE_ATTEMPTS = 3;

/**
 * 다시 묻기까지의 간격 — 24시간 × 2^(연속 실패 − 1), 상한 7일. 실패 기록이 없는 행(옛 행 · 0)은 24시간이다.
 * @param {number | null | undefined} attempts `verdict_attempts`
 */
export function retryDelayMs(attempts) {
  const n = Math.max(1, Number(attempts) || 0);
  return Math.min(JUDGE_RETRY_MS * 2 ** (n - 1), JUDGE_BACKOFF_MAX_MS);
}

/**
 * 지금 LLM에 물어야 하는가 — 물을 방식(`"full"` 판정 전체 · `"article"` 기사 본문을 다시 받아 볼 때만 판정 · `"summary"` 요약만)이나
 * `null`(묻지 않는다).
 *
 * - 그 선수로 판정한 적이 없다(다른 선수로 판정 · 시도 없음) · `rejudge` → 전체.
 * - `stalePrompt`(지금 지시문의 지문)가 주어졌고 그 행의 지문이 다르다 → 전체(`--rejudge-stale` — 지시문을 고친 뒤 그 지시문으로 나지 않은 행만).
 * - 판정 불가(판정 없음) → `retryDelayMs(verdict_attempts)`가 지나면 전체. 실패할수록 간격이 늘어난다.
 * - 옛 형식의 "이동"(원출력 없음 — 시점·금액을 읽기 전의 것) → 한 번 다시 묻는다. 그 시도가 실패하면(`verdict_attempts` > 0 —
 *   옛 판정은 남고 원출력은 여전히 없다) 실패 간격을 따른다. 판정은 새 답이 올 때까지 그대로 쓴다.
 * - 이월된 행(판정 시각 없이 `verdict_attempts`만 — 일시 실패)은 곧바로 전체. 단 `CARRIED_DAILY_ATTEMPTS`번 이상 이월됐으면 하루 중 여섯 시간짜리 칸 하나에만.
 * - 매체 RSS인데 기사 본문 없이 난 판정(`verdict_article_chars === 0`) → 실패 간격마다 `"article"`. 최대 `ARTICLE_RETRY_MAX`회,
 *   게시 뒤 `ARTICLE_RETRY_WINDOW_MS` 안에서만(발췌만 보고 난 판정이 영구히 남지 않게, 그러나 끝없이 묻지도 않게).
 *   `judge.mjs`는 본문을 다시 받아 보고 **또 못 받으면 API를 부르지 않는다**(시도 기록만 남기고 옛 판정을 지킨다) — 본문 없이 같은 글을
 *   다시 물으면 비용만 들고, 비결정적인 답이 멀쩡한 판정을 뒤집는다.
 * - "이동"인데 요약이 없다 → 실패 간격이 지났고 최근 `SUMMARY_RETRY_WINDOW_MS` 안의 보도면 **요약만**(`judge.mjs`가 판정은 건드리지 않는다).
 */
/**
 * 원출력(`verdict_raw`)이 있는 행인가 — 금액까지 읽는 형식으로 판정된 행이라는 표지다.
 * ⚠ 평소 파생은 원출력 값을 읽지 않고 표지(`has_raw`)만 단다(`loadRows`). 판정·재생이 그 행에 새 값을 입히면 `verdict_raw` 키가
 *   생기므로 그때는 그 값이 이긴다(표지는 읽은 순간의 것이다).
 */
export const hasRawVerdict = (r) => ("verdict_raw" in r ? r.verdict_raw != null : r.has_raw === true);

export function judgeMode(r, key, nowMs, { rejudge = false, upgrade = false, stalePrompt = null, loanOnly = false, opinionOnly = false, linkedOnly = false } = {}) {
  if (rejudge) return "full";
  const attempts = Number(r.verdict_attempts) || 0;
  if (isCarried(r) && attempts >= CARRIED_DAILY_ATTEMPTS) return carriedSlotDue(r, nowMs) ? "full" : null;
  if (r.verdict_player !== key || !r.verdict_at) return "full";
  // 선별이 접은 행인데 재추출이 단계나 선수를 읽었다 — 판정자가 본 적이 없으므로 묻는다
  if (r.verdict_prompt?.startsWith(SCREEN_PRINT_PREFIX) && !unread(r)) return "full";
  // `loanOnly`(`--rejudge-stale --loan-only`) — 지시문이 바뀐 행 중 **임대를 말하는 행만** 다시 묻는다(임대 필드를 더한 지시문 변경의
  // 비용을 임대 보도로 좁힌다. 나머지 낡은 판정은 형태가 없는 것(모른다)으로 읽혀 틀린 값이 되지 않는다)
  // `opinionOnly`(`--rejudge-stale --opinion-only`) — 그중 **사람의 말·의견을 근거로 루머라 판정한 행만** 다시 묻는다(말하는 주체를 묻는
  // 지시문 변경의 비용을 해설가·전 선수의 권유가 섞였을 수 있는 보도로 좁힌다 — 협상·합의·발표로 읽힌 판정은 실제 움직임이 있다)
  // `linkedOnly`(`--rejudge-stale --linked-only`) — 그중 **딜에 묶인 행만**(화면에 나가는 판정이다. 묶이지 않은 "이동 아님"까지 물으면 비용이 두 배다)
  if (stalePrompt && r.verdict_prompt !== stalePrompt && (!linkedOnly || r.deal_id != null) && (!loanOnly || mentionsLoan(r)) && (!opinionOnly || mentionsOpinion(r))) return "full";
  const waited = nowMs - Date.parse(r.verdict_at) >= retryDelayMs(attempts);
  if (r.verdict == null) return waited ? "full" : null;
  if (upgrade && r.verdict === "move" && !hasRawVerdict(r) && (attempts === 0 || waited)) return "full";
  if (r.verdict_article_chars === 0 && wantsArticle(r) && attempts <= ARTICLE_RETRY_MAX && waited && nowMs - ts(r) <= ARTICLE_RETRY_WINDOW_MS) return "article";
  if (r.verdict === "move" && r.summary_ko == null && waited && nowMs - ts(r) <= SUMMARY_RETRY_WINDOW_MS) return "summary";
  return null;
}

/**
 * 사람의 말·의견을 전하는 낱말 — 권유·전망·평가("urged"·"should"·"believes"·"tipped")와 말 전달("says"·"told"). 다시 물을 대상을 좁히는
 * 데만 쓴다(판정이 아니다 — 이 낱말이 있는 루머의 대부분은 진짜 이적설이다). 넓게 잡는다: 빠뜨리면 권유뿐인 글이 딜에 남는다.
 */
const OPINION_CUE = /\b(?:urg(?:e|es|ed|ing)|advis(?:e|es|ed|ing)|encourag(?:e|es|ed)|recommend(?:s|ed)?|should|must|told|tells?|tipped|tips?|backed|backs|believes?|thinks?|reckons?|insists?|predict(?:s|ed)?|expects?|would love|perfect for|ideal for|pundit|legend|admits?|suggest(?:s|ed)?|claims?|says?|said)\b/iu;
/** 사람의 말·의견을 근거로 루머라 판정한 행인가 — 판정 근거나 저장된 글에 그 낱말이 있다(`--opinion-only`의 대상) */
export const mentionsOpinion = (r) => r.verdict === "move" && r.verdict_stage === "rumour" && OPINION_CUE.test(`${r.verdict_evidence ?? ""}\n${r.body ?? ""}`);

/** 임대를 말하는 보도인가 — 저장된 글(영문)이나 판정 요약(한국어)에 임대 낱말이 있다(`--loan-only`의 대상) */
export const mentionsLoan = (r) => LOAN_CUE.test(r.body ?? "") || /임대/u.test(r.summary_ko ?? "");

/** 이월된 행 — 앞 실행에서 일시 실패로 판정을 못 받았다(판정 시각 없이 `verdict_attempts`만 있다) */
const isCarried = (r) => !r.verdict_at && (Number(r.verdict_attempts) || 0) > 0;
/**
 * 이월이 이만큼 거듭되면 하루 중 여섯 시간짜리 칸 하나에만 묻는다(`carriedSlotDue` — 그 안의 실행마다 한 번). 일시 실패(레이트 리밋·장애)는 누락 없이 다시 검사해야 해서 포기하지 않지만, 판정 시각이
 * 없어 재시도 간격(`retryDelayMs`)이 걸리지 않으므로 그대로 두면 같은 행이 매시 대기열 앞줄을 차지한다(계속 실패하는 행이면 영영).
 * 6회 = 매시 실행으로 여섯 시간 — 일시 장애가 풀리기에 충분한 시간이다.
 */
export const CARRIED_DAILY_ATTEMPTS = 6;
/**
 * 그 행의 칸 —시각 컬럼 없이 결정적으로 고른다(하루를 여섯 시간씩 넷으로 나눈 칸 === 행 id % 4).
 * ⚠ 한 시간짜리 칸으로 두지 않는다 — Actions가 매시 예약을 하루 서너 번만 돌려, 어떤 시각의 칸은 보름 동안 한 번도 실행을 만나지
 *   못했다(실측). 실행이 그 칸을 건너뛰면 다음 날로 밀린다.
 */
function carriedSlotDue(r, nowMs) {
  const slot = Math.floor(nowMs / (6 * HOUR_MS)) % 4;
  return slot === (((Number(r.id) || 0) % 4) + 4) % 4;
}

/** 선별 모델(`judge-screen.mjs`) */
export const SCREEN_MODEL = "claude-haiku-5-5";
/** 선별이 접은 행의 `verdict_prompt` 앞말 — 파생이 읽는 컬럼만으로 그 행을 가려낸다 */
export const SCREEN_PRINT_PREFIX = "screen:";
/** 규칙이 단계도 선수도 못 읽은 행 */
const unread = (r) => r.stage === "unknown" && !r.players?.length;
/** 선별을 지나 판정자에게 갔지만 판정을 못 받은 행 — 선별은 실패하면 아무것도 쓰지 않으므로, 시각이나 횟수가 있으면 통과한 행이다 */
export const passedScreen = (r) => r.verdict == null && (Boolean(r.verdict_at) || (Number(r.verdict_attempts) || 0) > 0);
/** 싼 모델의 선별을 먼저 지날 행인가 — 아직 아무 판정도 시도하지 않은 것만이다. 통과한 행을 또 거르면 답이 달라져 진짜 보도가 사라진다 */
const needsScreen = (r) => unread(r) && r.verdict == null && !passedScreen(r);

/** 물을 때 함께 넘기는 그 행의 기존 판정(`judge.mjs`가 새 답이 실패하면 옛 판정을 지키는 데 쓴다) */
const PREV_COLUMNS = [...VERDICT_VALUE_COLUMNS, "verdict_at", "verdict_attempts"];
const prevVerdict = (r) => Object.fromEntries(PREV_COLUMNS.map((c) => [c, c === "verdict_attempts" ? Number(r[c]) || 0 : (r[c] ?? null)]));

/** 우선순위 층 — 작을수록 먼저. 같은 층에서는 최신 보도가 먼저다 */
export const JUDGE_TIER = { settled: 1, newDeal: 2, existing: 3, explore: 4 };
const TIER_SPAN = 1e13; // 층 사이 간격 — 밀리초 시각(약 1.8e12)보다 커서 층이 섞이지 않는다
/** 이월된 행을 같은 층 안에서 앞당기는 폭 — 층 안의 시각 항(TIER_SPAN − 게시 ms ≥ 약 8e12)보다 작아 다른 층으로 넘어가지 않는다 */
const CARRIED_LEAD = 5e12;
/** 규칙이 완료·확정으로 읽은 보도 — 맞으면 보드의 가장 큰 소식이라 맨 먼저 묻는다 */
const RULE_SETTLED = new Set(["official", "here_we_go"]);

/**
 * 물을 대상 하나 — `judge.mjs`가 받는 모양(계약서의 need). `priority`는 층 × 간격 + (간격 − 게시 시각) — 같은 층이면 최신이 먼저.
 * 요약만·본문 재시도는 새 판정보다 급하지 않아 기존 딜 층 아래로 내린다.
 */
export function judgeNeed(r, { playerKey, player, clubs, mode, tier }) {
  const t = Number.isFinite(ts(r)) ? ts(r) : 0;
  const layer = RULE_SETTLED.has(r.stage) ? JUDGE_TIER.settled : tier;
  // 이월된 행(앞 실행에서 일시 실패로 판정을 못 받았다 — 판정 시각 없이 `verdict_attempts`만 있다)은 같은 층에서 먼저 묻는다.
  // 같은 층의 새 보도보다 뒤에 서면 대기열이 길 때 계속 밀려 판정 없이 남는다
  // ⚠ 하루 한 칸으로 늦춘 행(`CARRIED_DAILY_ATTEMPTS`)은 앞당기지 않는다 — 거듭 실패하는 행이 그 시간의 앞줄을 먹지 않게
  const carried = isCarried(r) && (Number(r.verdict_attempts) || 0) < CARRIED_DAILY_ATTEMPTS;
  // 요약만·본문 재시도는 이미 판정이 있는 행이라 새 판정보다 급하지 않다 — 기존 딜 층 아래로 내린다
  const floor = mode === "summary" || mode === "article" ? JUDGE_TIER.existing : layer;
  const priority = Math.max(layer, floor) * TIER_SPAN + (TIER_SPAN - t) - (carried ? CARRIED_LEAD : 0);
  return {
    id: r.id, playerKey, player, screen: needsScreen(r), body: r.body, clubs, source_id: r.source_id, external_id: r.external_id, url: r.url, summary_ko: r.summary_ko ?? null,
    published_at: r.published_at ?? null, mode, prev: prevVerdict(r), priority,
  };
}

/**
 * 물을 대상을 우선순위로 정렬한다 — 실행당 상한(`limit`)에 걸리면 앞의 것만 묻는다(`runJudgements`가 앞에서 자른다).
 * 상한 안에서 탐색용(선수 없이 묻는 행 — 규칙이 선수를 못 뽑은 보도·넓힌 후보)은 `exploreMax`건까지만 앞에 두고, 나머지는 뒤로 민다
 * (탐색이 상한을 다 먹어 새 딜의 보도가 한 시간씩 밀리지 않게 — 10-01 백필에서 118건 중 58건이 넘겨졌다).
 * 순수 함수 — 같은 입력이면 같은 순서다(동률은 행 id).
 */
export function orderJudgeNeeds(needs, { limit = JUDGE_MAX_PER_RUN, exploreMax = Math.round(limit / 3) } = {}) {
  const sorted = [...needs].sort((a, b) => a.priority - b.priority || a.id - b.id);
  const head = [];
  const rest = [];
  let explored = 0;
  for (const n of sorted) {
    const explore = n.playerKey == null;
    if (head.length < limit && (!explore || explored < exploreMax)) {
      head.push(n);
      if (explore) explored += 1;
    } else rest.push(n);
  }
  return [...head, ...rest];
}
