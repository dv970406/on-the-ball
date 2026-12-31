/**
 * 확정 문턱 — **결렬·부인과 합의 임박은 서로 다른 기자·매체 `CONFIRM_MIN_REPORTERS`곳이 같은 말을 했을 때만** 딜의 단계가 된다.
 *
 * 보도 한 건의 단계(`verdict_stage`)를 그대로 믿으면 한 매체의 한 줄이 딜을 뒤집는다 — 보도 76건이 쌓이고 같은 날 로마노가 접촉 중이라 전한
 * 누사 딜이 이브닝 스탠더드의 "1월에 팔지 않기로" 한 건으로 결렬이 됐고, 에버턴이 바이아웃을 내려는 로베르토 페르난데스 딜이 "뉴캐슬은
 * 거절당했다" 한 건으로 "결렬 → 뉴캐슬"이 됐다(운영). 등급은 보지 않는다 — 공신력이 높은 기자도 혼자서는 확정하지 못한다.
 *
 * "세 곳"을 세는 법:
 * - **보도 주체로 센다**(`reporterKey`) — 소스가 아니다. 가십 칼럼이 미러를 인용한 항목과 미러의 기사는 한 곳이고, 한 매체의 기자 둘도 한 곳이다.
 * - **제목만 온 보도는 세지 않는다**(구글 뉴스 — 확실히 그렇게 말했는지 확인할 본문이 없다).
 * - **같은 구단의 이야기만 합친다** — "빌라는 관심 없다"와 "맨유는 관심 없다"는 서로를 뒷받침하지 않는다. 구단을 말하지 않은 보도("1월에 팔지
 *   않는다")는 어느 구단과도 합친다. 여러 구단을 말한 보도(관심 구단)는 그 구단들에만 센다.
 *
 * 순수 함수뿐이다 — 항목은 `{ row, stage }` 꼴이고 넘겨받은 배열·항목을 고치지 않는다.
 */
import { citedKey } from "./attribution.mjs";
import { RANK, isDead } from "./story.mjs";
import { readJson, ts } from "./util.mjs";

/** 단계를 확정하는 데 필요한 서로 다른 보도 주체의 수 */
export const CONFIRM_MIN_REPORTERS = 3;
/** 합의 임박으로 그려지는 단계(`src/entities/transfer/lib/stage.ts`의 `STAGE_STATUS`가 "imminent"로 접는 셋) */
export const IMMINENT = new Set(["agreement", "personal_terms", "medical"]);
/** 확정되지 않은 합의 임박이 내려가는 단계 — 합의했다는 말에는 협상 중이라는 말이 들어 있다 */
const UNCONFIRMED_IMMINENT = "talks";

/** 제목만 오는 소스 — 구글 뉴스 항목은 본문이 없다 */
export const isTitleOnly = (r) => r.source_id.startsWith("gnews:");

const REPORTERS = readJson(new URL("./reporters.json", import.meta.url));

/**
 * 표기 → 그 보도를 낸 매체. 기자 개인 계정의 글과 그 매체의 기사, 평일판과 일요판, 같은 신문의 두 표기를 한 곳으로 센다.
 * 기자 계정의 소속은 `registry.mjs`의 `label`이 근거다. 소속 매체가 있는 기자 계정이나 `reporters.json`의 `bylines`를 더하면 여기에도 적는다
 * (`test-transfer-corroborate.mjs`가 대조한다). 소속을 확인하지 못한 기자는 적지 않는다 — 자기 이름으로 한 곳이다.
 */
export const OUTLET_OF = {
  "데이비드 온스테인": "디 애슬레틱", "크리스 워": "디 애슬레틱", "제이컵 탠스웰": "디 애슬레틱", "패트릭 보일랜드": "디 애슬레틱", "잭 피트브룩": "디 애슬레틱",
  "앤디 미튼": "디 애슬레틱", "제임스 맥니콜라스": "디 애슬레틱", "사이먼 존슨": "디 애슬레틱", "리엄 투메이": "디 애슬레틱", "로리 휘트웰": "디 애슬레틱",
  "니자르 킨셀라": "BBC", "사이먼 스톤": "BBC", "미겔 딜레이니": "인디펜던트", "알래스데어 골드": "풋볼 런던", "이언 도일": "리버풀 에코",
  "리 라이더": "크로니클", "뉴캐슬 크로니클": "크로니클", "존 타운리": "버밍엄 라이브", "제임스 벤지": "CBS 스포츠", "루크 에드워즈": "텔레그래프",
  "맷 로": "텔레그래프", "제임스 더커": "텔레그래프", "마이크 맥그래스": "텔레그래프", "크리스 배스컴": "텔레그래프", "샘 딘": "텔레그래프", "제러미 윌슨": "텔레그래프", "존 퍼시": "텔레그래프",
  "제이컵 스타인버그": "가디언", "데이비드 하이트너": "가디언", "제이미 잭슨": "가디언", "에드 애런스": "가디언", "존 크로스": "미러", "사이먼 멀록": "미러",
  "새뮤얼 럭허스트": "맨체스터 이브닝 뉴스", "사이먼 바이코프스키": "맨체스터 이브닝 뉴스", "타이론 마셜": "맨체스터 이브닝 뉴스", "조 토머스": "리버풀 에코", "폴 고스트": "리버풀 에코",
  "댄 킬패트릭": "이브닝 스탠더드", "애슐리 프리스": "버밍엄 라이브", "사미 목벨": "BBC", "벤 제이콥스": "기브미스포츠",
  "플로리안 플레텐베르크": "스카이스포츠 독일", "잔루카 디 마르지오": "스카이스포츠 이탈리아", "크리스티안 팔크": "빌트",
  "선데이 텔레그래프": "텔레그래프", "선데이 미러": "미러", "더 선 온 선데이": "더 선", "스코티시 선 온 선데이": "스코티시 선", "메일 온 선데이": "데일리 메일", "선데이 스타": "데일리 스타",
};

/** 인용 표기 뒤의 꼬리를 하나씩 걷은 표기들 — 링크·구독 표시 → 경로 → 언어. `reporter.ts`의 `citedTailVariants`와 같은 규칙이다(테스트가 대조한다) */
export function citedForms(outlet) {
  const linkless = outlet.replace(/(?:,\s*(?:external|subscription required))+$/iu, "");
  const pathless = linkless.replace(/\s+on\s+(?:X|Twitter|Patreon|Instagram)$/iu, "");
  return [outlet, linkless, pathless, pathless.replace(/(?:\s*[,–-]\s*|\s+)in\s+[A-Za-z]+$/u, "")];
}

/**
 * 보도 주체 — 같은 곳이면 같은 값. 표기는 화면(`reporter.ts`의 `reporterName`)과 같은 `reporters.json`에서 읽는다.
 * ⚠ 화면과 달리 **기자(byline)보다 매체가 먼저다** — 화면은 누가 썼는지를 말하고, 여기서는 서로 독립한 곳이 몇 곳인지를 센다. 한 매체의 기자
 *   둘을 두 곳으로 세면 그 매체 하나가 확정에 다가선다.
 * @param {{ source_id: string, attribution?: string | null, attributed_to?: string | null }} r
 */
export function reporterKey(r) {
  const name = reporterLabel(r);
  return OUTLET_OF[name] ?? name;
}

function reporterLabel(r) {
  if (r.attribution === "cited" && r.attributed_to) {
    // "A via B"는 B가 옮긴 A의 보도다
    const origin = r.attributed_to.split(/,?\s+via\s+/iu)[0];
    const forms = citedForms(origin);
    return [r.attributed_to, ...forms].map((o) => REPORTERS.cited[citedKey(o)]?.ko).find(Boolean) ?? citedKey(forms.at(-1));
  }
  return REPORTERS.sources[r.source_id] ?? REPORTERS.journalists[r.attributed_to] ?? r.attributed_to ?? r.source_id;
}

/** 통신사 기사 — 어느 매체에 실리든, 기자 이름을 어떻게 적든 한 통신사의 보도다 */
const WIRE = /\bPress Association\b|^PA(?: Media)?$/u;
/** 보도를 쓴 사람 — 기사의 기자 이름이나 기자 계정. 없으면 매체 표기가 대신한다 */
function authorOf(r) {
  if (r.attribution !== "outlet" || !r.attributed_to) return reporterLabel(r);
  return WIRE.test(r.attributed_to) ? "PA 통신" : (REPORTERS.bylines[r.attributed_to] ?? r.attributed_to);
}

/**
 * 본문이 있는 보도를 낸 서로 다른 곳의 수 — 매체도 다르고 쓴 사람도 다른 보도를 가장 많이 고른 수다(이분 매칭). 같은 기자의 기사가 자매지에
 * 함께 실리면 한 곳이다. ⚠ 겹치는 것끼리 이어 묶어 세지 않는다 — 세 매체에 함께 실린 통신사 기사 하나가 저마다 취재한 세 매체를 한 곳으로 만든다.
 */
export function countReporters(items) {
  const authorsOf = new Map();
  for (const { row } of items.filter((it) => !isTitleOnly(it.row))) {
    const outlet = reporterKey(row);
    authorsOf.set(outlet, (authorsOf.get(outlet) ?? new Set()).add(authorOf(row)));
  }
  const takenBy = new Map();
  const assign = (outlet, tried) =>
    [...authorsOf.get(outlet)].some((author) => {
      if (tried.has(author)) return false;
      tried.add(author);
      if (takenBy.has(author) && !assign(takenBy.get(author), tried)) return false;
      takenBy.set(author, outlet);
      return true;
    });
  return [...authorsOf.keys()].filter((outlet) => assign(outlet, new Set())).length;
}

/** 보도가 말한 상대 구단 — 행선지, 없으면 관심 구단들(판정은 구단이 여럿이면 행선지를 비우고 관심 구단에만 적는다) */
const clubsOf = (it) => (it.row.verdict_to ? [it.row.verdict_to] : (it.row.verdict_suitors ?? []));

/**
 * 같은 말을 한 보도들이 어느 구단에 대해 확정됐는가. 구단을 하나도 말하지 않은 보도만 어느 구단과도 합친다.
 * @returns {{ any: boolean, covers: (it: object) => boolean }} any = 한 구단이라도(또는 구단 없이) 확정됐다 · covers = 그 보도의 구단이 확정됐다
 */
function confirm(items) {
  const enough = (list) => countReporters(list) >= CONFIRM_MIN_REPORTERS;
  const clubless = items.filter((it) => !clubsOf(it).length);
  const confirmed = new Set([...new Set(items.flatMap(clubsOf))].filter((c) => enough(items.filter((it) => !clubsOf(it).length || clubsOf(it).includes(c)))));
  const any = confirmed.size > 0 || enough(clubless);
  return { any, covers: (it) => (clubsOf(it).length ? clubsOf(it).some((c) => confirmed.has(c)) : any) };
}

/**
 * 확정되지 않은 결렬·부인 보도를 걷는다.
 *
 * 세는 범위는 **이어진 한 구간**이다 — 살아 있는 보도(제목만 온 것은 빼고)가 끼면 새로 센다. 결렬·부인 뒤에 살아 있는 보도가 나오면 되살아난
 * 이적설이라는 규칙(`resolveStage`)과 같은 경계다. ⚠ 기간(최근 30일 등)으로 세지 않는다 — 이적설이 활발한 선수일수록 "이번엔 안 판다"가 여러 매체에서
 * 띄엄띄엄 나와, 그 사이 협상 보도가 이어진 딜(누사 — 한 달에 다섯 곳)이 다시 한 건으로 결렬이 된다.
 *
 * 걷힌 보도는 단계·행선지·관심 구단·금액에 쓰이지 않는다. 보도 수와 타임라인에는 남는다(`deriveDeals`의 `reported`).
 * 남는 보도가 하나도 없으면(결렬·부인 보도뿐인 딜) 딜을 없애지 않고 루머로 둔다 — 이적설이 있었다는 것까지는 사실이다.
 */
function withoutUnconfirmedDead(items, echoes) {
  const live = items.filter((it) => !isDead(it.stage) && !isTitleOnly(it.row)).map((it) => ts(it.row));
  // 구간 번호 = 그 보도까지 나온 살아 있는 보도의 수. 같은 시각의 보도를 순서로 가르지 않아 행 순서가 바뀌어도 같은 답이다
  const runs = new Map();
  for (const it of [...items, ...echoes].filter((x) => isDead(x.stage))) {
    const run = live.filter((t) => t <= ts(it.row)).length;
    runs.set(run, [...(runs.get(run) ?? []), it]);
  }
  const folded = new Set(echoes);
  const unconfirmed = new Set();
  // 확정된 구간의 보도가 모두 접힌 행이면(대표는 앞 구간에 있다) 가장 나중 것이 그 구간을 대신한다 — 없으면 세 곳이 말한 부인이 사라진다
  const standIns = [];
  for (const run of runs.values()) {
    const { covers } = confirm(run);
    const sure = run.filter(covers);
    run.filter((it) => !covers(it)).forEach((it) => unconfirmed.add(it));
    if (sure.length && sure.every((it) => folded.has(it))) standIns.push(sure.reduce((a, b) => (ts(b.row) - ts(a.row) || b.row.id - a.row.id) > 0 ? b : a));
  }
  if (!unconfirmed.size && !standIns.length) return items;
  const kept = [...items.filter((it) => !unconfirmed.has(it)), ...standIns];
  return kept.length ? kept : items.map((it) => ({ ...it, stage: "rumour" }));
}

/**
 * 확정되지 않은 합의 임박 보도를 협상으로 내린다. 합의 완료·오피셜 보도는 합의했다는 말을 품고 있어 함께 센다.
 * 확정된 결렬·부인이 있으면 **그 뒤의 보도만** 센다 — 깨진 합의가 되살아난 이적설의 합의를 뒷받침하지 않는다.
 * ⚠ 사건 구간을 가른 뒤 **그 구간의 보도로 한 번 더** 부른다(`deriveDeals`) — 끝난 임대의 오피셜 셋이 두 달 뒤 한 매체의 완전 이적 합의를 확정했다.
 */
export function withoutUnconfirmedImminent(items, echoes) {
  const dead = items.filter((it) => isDead(it.stage));
  // 같은 구단의 부인만 끊는다 — 첼시행이 깨졌다고 아스널과의 합의를 새로 세지 않는다. 어느 한쪽이 구단을 말하지 않았으면 같은 이야기로 본다
  const broken = (it) => dead.some((d) => ts(d.row) >= ts(it.row) && (!clubsOf(d).length || !clubsOf(it).length || clubsOf(d).some((c) => clubsOf(it).includes(c))));
  const claims = items.filter((it) => RANK.indexOf(it.stage) >= RANK.indexOf("agreement"));
  const { covers } = confirm([...claims, ...echoes.filter((it) => IMMINENT.has(it.stage))].filter((it) => !broken(it)));
  const unconfirmed = new Set(claims.filter((it) => IMMINENT.has(it.stage) && !broken(it) && !covers(it)));
  return unconfirmed.size ? items.map((it) => (unconfirmed.has(it) ? { ...it, stage: UNCONFIRMED_IMMINENT } : it)) : items;
}

/**
 * 딜의 단계를 정할 보도 — 세 곳이 말하지 않은 결렬·부인은 걷고, 세 곳이 말하지 않은 합의 임박은 협상으로 내린다.
 * @param {object[]} items 딜의 사건 보도
 * @param {object[]} [echoes] 같은 보도로 접혀 빠진 행(`foldEchoes`) — **세는 데만** 쓴다. 세 매체가 구단 성명의 같은 문장을 옮기면 한 건으로
 *   접히는데, 그것이야말로 세 곳이 확실히 전한 소식이다
 */
export const corroborated = (items, echoes = []) => withoutUnconfirmedImminent(withoutUnconfirmedDead(items, echoes), echoes);
