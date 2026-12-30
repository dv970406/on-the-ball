/**
 * LLM 판정의 **요청 쪽** — 모델에 보내는 지시문·출력 형식·사용자 메시지를 조립한다. 받은 출력의 해석·저장은 `judge.mjs`가 한다.
 *
 * 둘을 나눈 이유: 지시문을 고치면 모든 판정이 달라지므로(판정 행의 `verdict_prompt` 지문이 바뀐다) 고칠 자리를 한 파일에 모은다.
 * 이 파일의 함수는 전부 순수 함수다 — 같은 입력이면 같은 요청이 나간다(시각·난수를 싣지 않는다). 파일(용어 사전·창 일정)은
 * 기본 인자로만 읽는다.
 *
 * 지시문 고정 장치: `scripts/fixtures/judge-prompt.sha1`에 운영 설정(`JUDGE_CONFIG`)의 지문을 적어 두고 테스트가 대조한다 — 지시문·스키마·
 * 설정을 바꾸면 그 파일도 의도적으로 갱신해야 한다(`node scripts/test-transfer-judge-prompt.mjs --update-fingerprint`).
 */
import { DEAD, RANK } from "./story.mjs";
import { loadGlossary } from "./names-ko.mjs";
import { detectClubs } from "./clubs.mjs";
import { loadWindows } from "./windows.mjs";
import { clampCp } from "../sync-db.mjs";
import { HOUR_MS, sha1Hex } from "./util.mjs";

/** 관심 구단 상한 — DB CHECK(`transfer_news_verdict_suitors_size`)와 같은 값 */
export const SUITORS_MAX = 10;
/** 금액의 성격 — `transfer_fee_kind` enum과 같은 값. 임대료(`loan_fee`)·완전 이적 조항 금액(`buy_clause`)은 임대 보도에만 있다 */
export const FEE_KINDS = ["fee", "bid", "asking_price", "release_clause", "valuation", "loan_fee", "buy_clause"];
/**
 * 보도가 말하는 사건의 형태 — `transfer_move_form` enum과 같은 값.
 * `loan_standing`(새 움직임 없이 진행 중인 임대·조항을 설명하는 보도)은 딜의 단계를 움직이지 않는다(`derive-deals.mjs`의 문맥 보도).
 */
/** 임대에 묶인 금액 성격 — 판정 수용(`judge.mjs`)과 파생의 대표 금액(`derive-deals.mjs`)이 같은 집합을 쓴다 */
export const LOAN_FEE_KINDS = new Set(["loan_fee", "buy_clause"]);

export const MOVE_FORMS = ["permanent", "loan", "loan_convert", "loan_standing", "loan_recall", "loan_extend"];
/** 임대의 형태 — 완전 이적 말고 전부 */
export const LOAN_FORMS = MOVE_FORMS.filter((f) => f !== "permanent");
/** 임대에 붙은 완전 이적 조항 — `transfer_loan_clause` enum과 같은 값 */
export const LOAN_CLAUSES = ["option", "obligation"];
export const FEE_CURRENCIES = ["GBP", "EUR", "USD"];
/** 저장된 글의 상한(글자) — 기자 속보는 핵심을 첫 문장에 쓰므로 뒤를 자른다 */
export const BODY_MAX_CHARS = 1_200;
/** 기사 본문의 상한(글자) — 핵심은 앞 문단에 있다 */
export const ARTICLE_MAX_CHARS = 3_000;
/**
 * 그 이동 이야기를 **누가 말하는가** — 매체가 전하는 구단·선수 쪽 움직임(`report`) · 당사자의 말(`party`) · 당사자가 아닌 사람의 권유·전망(`outsider`).
 * `outsider`는 이동이 아니다(해석이 접는다 — `judge-parse.mjs`). 저장하는 컬럼은 없고 원출력(`verdict_raw`)에만 남는다.
 */
export const VOICES = ["report", "party", "outsider"];
/** 판정자가 낼 수 있는 단계 — `transfer_stage` enum에서 unknown을 뺀 것 */
export const JUDGE_STAGES = [...RANK, ...DEAD];
/** 기사 본문의 시작을 알리는 줄 — 번호를 붙이지 않는다(`numberSentences`) */
export const ARTICLE_MARK = "[기사 본문]";

// ── 설정 ──────────────────────────────────────────────────────────────

/**
 * 판정 설정 후보 — 모델·생각 여부·effort·출력 상한. A/B 비교(`bench-transfer-judge.mjs`)가 이 키로 고른다.
 * ⚠ Sonnet 5.5·5.6은 `{type:"disabled"}`를 받지 않는다(400) — 5.5에서 생각을 끄려면 `{type:"between_tools"}`, 5.6은 끌 수 없다(effort로만 조절한다).
 * ⚠ Sonnet 5 계열은 temperature·top_p를 받지 않는다(400) — 일관성은 지시문·출력 순서로 얻는다.
 * 생각이 켜진 설정은 생각 + 출력이 함께 상한을 쓰므로 넉넉히 준다.
 */
export const JUDGE_CONFIGS = {
  "s5-off": { model: "claude-sonnet-5", thinking: { type: "disabled" }, effort: "low", maxTokens: 1_000 },
  "s5-adaptive": { model: "claude-sonnet-5", thinking: { type: "adaptive" }, effort: "low", maxTokens: 4_000 },
  "s55-adaptive": { model: "claude-sonnet-5-5", thinking: { type: "adaptive" }, effort: "low", maxTokens: 4_000 },
  "s55-off": { model: "claude-sonnet-5-5", thinking: { type: "between_tools" }, effort: "low", maxTokens: 1_000 },
  "s56-low": { model: "claude-sonnet-5-6", thinking: { type: "adaptive" }, effort: "low", maxTokens: 4_000 },
  "s56-medium": { model: "claude-sonnet-5-6", thinking: { type: "adaptive" }, effort: "medium", maxTokens: 6_000 },
  "h55-low": { model: "claude-haiku-5-5", thinking: { type: "adaptive" }, effort: "low", maxTokens: 4_000 },
  "h55-medium": { model: "claude-haiku-5-5", thinking: { type: "adaptive" }, effort: "medium", maxTokens: 6_000 },
  "h55-high": { model: "claude-haiku-5-5", thinking: { type: "adaptive" }, effort: "high", maxTokens: 10_000 },
};
/**
 * 운영 기본 설정 — 정답을 붙인 보도 묶음에서 판정은 앞선 설정과 같거나 낫고, **요약의 중대한 오역**(뜻·확신·주어가 바뀐 것)이 가장 적었던
 * 설정이다. 단가는 Sonnet 5.5와 같고 생각이 길어 호출당 비용이 더 드는데, 정기 실행이 배치(반값)로 물어 상쇄한다.
 * 설정을 바꿀 때도 벤치(`scripts/bench-transfer-judge.mjs`)로 고르고 **요약까지 본다** — Haiku 5.5는 판정이 비슷해도 요약의 오역이 몇 배였다.
 */
export const JUDGE_CONFIG = JUDGE_CONFIGS["s56-low"];
export const JUDGE_MODEL = JUDGE_CONFIG.model;

// ── 출력 형식 ─────────────────────────────────────────────────────────

const nullable = (schema) => ({ anyOf: [schema, { type: "null" }] });
/**
 * 모델 출력의 형식 — 스키마로 고정한다.
 * ⚠ **속성 순서가 곧 생성 순서다**(구조화 출력은 스키마의 속성 순서대로 쓴다) — 근거 문장·시점·말하는 주체를 먼저 쓰고 결론(move·stage·구단)을
 *   뒤에 쓰게 한다. 결론부터 쓰면 근거가 결론을 따라 고른 것이 된다. 개수·길이(근거 1~3개, why 30단어)는 구조화 출력이
 *   검사하지 않으므로 해석(`judge.mjs`)이 코드로 본다.
 */
export const JUDGE_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["evidence_ids", "timing", "voice", "player", "on_loan", "why", "move", "form", "loan_clause", "stage", "from", "to", "suitors", "fee", "player_ko", "summary_ko"],
  properties: {
    evidence_ids: { type: "array", items: { type: "integer" } },
    timing: nullable({ type: "string", enum: ["current", "past"] }),
    // 누가 말하는가도 결론(move) 앞에 **사실로** 먼저 적게 한다 — 해설가의 권유를 이적설로 읽은 뒤에 물으면 결론을 따라 고른다
    voice: nullable({ type: "string", enum: VOICES }),
    player: nullable({ type: "string" }),
    // 선수의 임대 상태는 결론(move·form) 앞에 **사실로** 먼저 적게 한다 — 형태가 이 사실을 따라 정해진다
    on_loan: nullable({
      type: "object",
      additionalProperties: false,
      required: ["owner", "at"],
      properties: { owner: nullable({ type: "string" }), at: nullable({ type: "string" }) },
    }),
    why: { type: "string" },
    move: { type: "boolean" },
    form: nullable({ type: "string", enum: MOVE_FORMS }),
    loan_clause: nullable({ type: "string", enum: LOAN_CLAUSES }),
    stage: nullable({ type: "string", enum: JUDGE_STAGES }),
    from: nullable({ type: "string" }),
    to: nullable({ type: "string" }),
    suitors: { type: "array", items: { type: "string" } },
    // 원문 표기(text)를 먼저 옮기고 숫자를 읽게 한다 — 금액 대조는 해석이 원문과 한다
    fee: nullable({
      type: "object",
      additionalProperties: false,
      required: ["text", "amount", "currency", "kind"],
      properties: {
        text: { type: "string" },
        amount: { type: "number" },
        currency: { type: "string", enum: FEE_CURRENCIES },
        kind: { type: "string", enum: FEE_KINDS },
      },
    }),
    player_ko: nullable({ type: "string" }),
    summary_ko: nullable({ type: "string" }),
  },
};

// ── 원문 ──────────────────────────────────────────────────────────────

/**
 * 모델에 보낼 글의 말줄임 — 잘렸음을 `…`로 알린다(자르기는 `sync-db.mjs`의 `clampCp`).
 * ⚠ **DB에 저장하는 값에는 쓰지 않는다** — `…`가 붙어 상한보다 한 글자 길어진다. 근거 인용이
 *   300자를 넘으면 301코드포인트가 되어 CHECK(`transfer_news_verdict_evidence_len`)에 걸렸다.
 */
export function ellipsize(text, max) {
  const cut = clampCp(text, max);
  return cut === text ? text : `${cut}…`;
}

/** 링크 주소를 걷는다 — 모델은 링크를 열 수 없고 열 도구도 주지 않는다 */
export function stripLinks(body) {
  return decodeEntities(body)
    .replace(/\bhttps?:\/\/\S+/giu, " ")
    .replace(/\b(?:pic\.twitter\.com|t\.co)\/\S+/giu, " ")
    .replace(/[ \t]+/g, " ")
    .replace(/ *\n */g, "\n")
    .trim();
}

/**
 * HTML 엔티티를 글자로 푼다 — 구글 뉴스 소스의 저장 글에 `&nbsp;`가 그대로 남아(운영 저장분 수백 건) 모델에 엔티티째 갔다.
 * 자주 나오는 이름 엔티티와 숫자 엔티티만 푼다(모르는 이름은 그대로 둔다).
 */
const NAMED_ENTITIES = { nbsp: " ", amp: "&", quot: '"', apos: "'", lt: "<", gt: ">", ndash: "–", mdash: "—", rsquo: "’", lsquo: "‘", rdquo: "”", ldquo: "“", hellip: "…" };
export function decodeEntities(text) {
  return String(text).replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/giu, (m, e) => {
    if (e[0] === "#") {
      const cp = e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : Number(e.slice(1));
      return Number.isFinite(cp) && cp > 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : m;
    }
    return NAMED_ENTITIES[e.toLowerCase()] ?? m;
  });
}

/** 원문 평문 — 저장된 글(링크를 걷고 자른 것) + 받은 기사 본문. 이름·구단·금액 대조는 이 평문과 한다 */
export function composeText(storedBody, article = "") {
  const stored = ellipsize(stripLinks(storedBody), BODY_MAX_CHARS);
  return article ? `${stored}\n\n${ARTICLE_MARK}\n${stripLinks(article)}` : stored;
}

/** 문장 끝 뒤의 공백 — 마침표·물음표·느낌표·말줄임(닫는 따옴표·괄호 포함) 뒤, 다음 글자가 소문자가 아닐 때만 자른다 */
const SENTENCE_BREAK = /(?<=[.!?…]["'”’»)\]]*)\s+(?=[^\s\p{Ll}])/u;
/** 마침표로 끝나도 문장 끝이 아닌 토큰 — 이니셜(J.)·호칭(Mr.)·약어(St. vs.) */
const NOT_A_BREAK = /(?:^|[\s(])(?:\p{Lu}|Mr|Mrs|Ms|Dr|St|Jr|Sr|No|vs|v)\.["'”’]?$/u;

function splitSentences(line) {
  const out = [];
  for (const part of line.split(SENTENCE_BREAK)) {
    if (out.length && NOT_A_BREAK.test(out[out.length - 1])) out[out.length - 1] += ` ${part}`;
    else out.push(part);
  }
  return out.map((s) => s.trim()).filter(Boolean);
}

/**
 * 원문에 문장 번호를 붙인다 — 모델은 근거를 인용문이 아니라 번호(`evidence_ids`)로 낸다. 인용을 줄여 적어 원문 대조에서 판정이
 * 버려지던 것(판정 불가의 대부분)을 구조로 없앤다.
 * 줄마다 문장으로 나누고 빈 줄은 버린다. `[기사 본문]` 줄은 번호 없이 그대로 둔다. 결정적이다(같은 입력 → 같은 번호).
 * @returns {{ text: string, sentences: string[] }} `sentences[i - 1]`이 `[i]`의 평문 문장
 */
export function numberSentences(sentText) {
  const sentences = [];
  const lines = [];
  for (const raw of String(sentText ?? "").split("\n")) {
    const line = raw.trim();
    if (!line) continue;
    if (line === ARTICLE_MARK) {
      lines.push(ARTICLE_MARK);
      continue;
    }
    for (const s of splitSentences(line)) {
      sentences.push(s);
      lines.push(`[${sentences.length}] ${s}`);
    }
  }
  return { text: lines.join("\n"), sentences };
}

/** 판정 입력 — 요청 조립과 해석(`judge.mjs`)이 같은 평문·문장 목록을 얻는 단일 경로 */
export function prepareJudgeInput(need, article = "") {
  const sentText = composeText(need.body ?? "", article);
  return { sentText, numbered: numberSentences(sentText) };
}

// ── 지시문 ────────────────────────────────────────────────────────────

/**
 * 완성 예시 — 이름은 전부 지어낸 것이다(진짜 이름이면 모델이 베껴 쓴다). 출력은 `JUDGE_SCHEMA`의 키 순서 그대로다(테스트가 대조한다).
 * 유형: 관심 구단 여럿(to null) · 지난 창 무산의 회고(past) · 공식 발표 + 금액 + 요약 · 재계약 · 진행 중 임대의 의무 조항(loan_standing) ·
 * 임대 중인 선수의 제3구단 이적설(from = 소유 구단) · 당사자가 아닌 사람의 권유(voice outsider).
 */
export const JUDGE_EXAMPLES = [
  {
    input: [
      "<기준>\n보도 날짜: 2026-07-20 (한국 시각)\n이적시장: 2026 여름 창 안 (개장 2026-06-15 · 마감 2026-09-02)\n다음 창: 2027 겨울 (개장 2027-01-01)\n때: last summer → 지난여름(2025년) · summer → 올여름(2026년) · January → 내년 1월 · next summer → 내년 여름(2027년)\n</기준>",
      "<선수>Rafael Ostoja</선수>",
      "<표기>\nRafael Ostoja = 하파엘 오스토야\n</표기>",
      "<원문>\n[1] Ostoja wanted by three clubs\n[2] Kestrel City, Dunmore Athletic and Valborg are all monitoring Varnholm midfielder Rafael Ostoja.\n[3] Varnholm value the 22-year-old at around €40m.\n</원문>",
    ].join("\n"),
    output: {
      evidence_ids: [2],
      timing: "current",
      voice: "report",
      player: "Rafael Ostoja",
      on_loan: null,
      why: "세 구단이 주시만 하고 있고 협상·제안 상대가 없어 행선지를 정할 수 없다.",
      move: true,
      form: "permanent",
      loan_clause: null,
      stage: "rumour",
      from: "Varnholm",
      to: null,
      suitors: ["Kestrel City", "Dunmore Athletic", "Valborg"],
      fee: { text: "€40m", amount: 40, currency: "EUR", kind: "valuation" },
      player_ko: "하파엘 오스토야",
      summary_ko: "Kestrel City, Dunmore Athletic, Valborg가 Varnholm 미드필더 하파엘 오스토야를 주시하고 있다. Varnholm은 22세인 그의 몸값을 €40m 안팎으로 매겼다.",
    },
  },
  {
    input: [
      "<기준>\n보도 날짜: 2026-10-05 (한국 시각)\n이적시장: 창 사이\n직전 창: 2026 여름 (마감 2026-09-02)\n다음 창: 2027 겨울 (개장 2027-01-01)\n때: 지난 일의 summer → 지난여름(2026년) · January → 1월 이적시장(2027년 1월, 아직 열리지 않았다) · 앞일의 summer → 내년 여름(2027년)\n</기준>",
      "<선수>Jonas Halvorsen</선수>",
      "<표기>\n(없음)\n</표기>",
      "<원문>\n[1] Halvorsen opens up on failed Kestrel City move\n[2] Brennmoor striker Jonas Halvorsen says he was close to joining Kestrel City in the summer before talks collapsed.\n[3] \"It hurt, but I am happy here now,\" he said.\n</원문>",
    ].join("\n"),
    output: {
      evidence_ids: [2],
      timing: "past",
      voice: "party",
      player: "Jonas Halvorsen",
      on_loan: null,
      why: "지난여름 창에 무산된 이적을 선수가 돌아보는 인터뷰이고 지금 새 움직임은 없다.",
      move: false,
      form: null,
      loan_clause: null,
      stage: null,
      from: "Brennmoor",
      to: null,
      suitors: [],
      fee: null,
      player_ko: null,
      summary_ko: null,
    },
  },
  {
    input: [
      "<기준>\n보도 날짜: 2026-08-28 (한국 시각)\n이적시장: 2026 여름 창 안 (개장 2026-06-15 · 마감 2026-09-02)\n다음 창: 2027 겨울 (개장 2027-01-01)\n때: last summer → 지난여름(2025년) · summer → 올여름(2026년) · January → 내년 1월 · next summer → 내년 여름(2027년)\n</기준>",
      "<선수>Marco Velloni</선수>",
      "<표기>\nMarco Velloni = 마르코 벨로니\n</표기>",
      "<원문>\n[1] OFFICIAL: Dunmore Athletic sign Marco Velloni\n[2] Dunmore Athletic have confirmed the signing of winger Marco Velloni from Ostrava Rovers on a five-year contract.\n[3] The fee is understood to be £32m plus £4m in add-ons.\n</원문>",
    ].join("\n"),
    output: {
      evidence_ids: [1, 2],
      timing: "current",
      voice: "report",
      player: "Marco Velloni",
      on_loan: null,
      why: "구단이 영입을 공식 발표했고 이적료가 원문에 적혀 있다.",
      move: true,
      form: "permanent",
      loan_clause: null,
      stage: "official",
      from: "Ostrava Rovers",
      to: "Dunmore Athletic",
      suitors: [],
      fee: { text: "£32m", amount: 32, currency: "GBP", kind: "fee" },
      player_ko: "마르코 벨로니",
      summary_ko: "Dunmore Athletic이 Ostrava Rovers에서 윙어 마르코 벨로니를 영입했다고 공식 발표했다. 계약 기간은 5년이고 이적료는 £32m에 옵션 £4m으로 알려졌다.",
    },
  },
  {
    input: [
      "<기준>\n보도 날짜: 2026-11-12 (한국 시각)\n이적시장: 창 사이\n직전 창: 2026 여름 (마감 2026-09-02)\n다음 창: 2027 겨울 (개장 2027-01-01)\n때: 지난 일의 summer → 지난여름(2026년) · January → 1월 이적시장(2027년 1월, 아직 열리지 않았다) · 앞일의 summer → 내년 여름(2027년)\n</기준>",
      "<선수>Leo Marchetti</선수>",
      "<표기>\n(없음)\n</표기>",
      "<원문>\n[1] Kestrel City tie down Marchetti\n[2] Kestrel City defender Leo Marchetti has signed a new contract until 2031, ending interest from Valborg.\n</원문>",
    ].join("\n"),
    output: {
      evidence_ids: [2],
      timing: "current",
      voice: "report",
      player: "Leo Marchetti",
      on_loan: null,
      why: "지금 소속 구단과의 재계약 소식이라 구단 이동이 아니다.",
      move: false,
      form: null,
      loan_clause: null,
      stage: null,
      from: "Kestrel City",
      to: null,
      suitors: [],
      fee: null,
      player_ko: null,
      summary_ko: null,
    },
  },
  {
    input: [
      "<기준>\n보도 날짜: 2026-10-08 (한국 시각)\n이적시장: 창 사이\n직전 창: 2026 여름 (마감 2026-09-02)\n다음 창: 2027 겨울 (개장 2027-01-01)\n때: 지난 일의 summer → 지난여름(2026년) · January → 1월 이적시장(2027년 1월, 아직 열리지 않았다) · 앞일의 summer → 내년 여름(2027년)\n</기준>",
      "<선수>Tomas Brevik</선수>",
      "<표기>\nTomas Brevik = 토마스 브레비크\n</표기>",
      "<원문>\n[1] Brevik set to stay at Dunmore for good\n[2] Tomas Brevik joined Dunmore Athletic on loan from Kestrel City in the summer with an obligation to buy.\n[3] The obligation is worth £38m and is triggered if Dunmore avoid relegation, which looks easily achievable.\n</원문>",
    ].join("\n"),
    output: {
      evidence_ids: [2, 3],
      timing: "current",
      voice: "report",
      player: "Tomas Brevik",
      on_loan: { owner: "Kestrel City", at: "Dunmore Athletic" },
      why: "여름에 의무 조항이 붙은 임대로 이미 옮겼고, 새 움직임 없이 그 조항을 설명하는 글이다.",
      move: true,
      form: "loan_standing",
      loan_clause: "obligation",
      stage: null,
      from: "Kestrel City",
      to: "Dunmore Athletic",
      suitors: [],
      fee: { text: "£38m", amount: 38, currency: "GBP", kind: "buy_clause" },
      player_ko: "토마스 브레비크",
      summary_ko: "Kestrel City 소속으로 Dunmore Athletic에 임대 중인 토마스 브레비크가 완전 이적할 가능성이 크다. Dunmore Athletic이 강등을 피하면 £38m의 완전 이적 의무 조항이 발동된다.",
    },
  },
  {
    input: [
      "<기준>\n보도 날짜: 2026-11-20 (한국 시각)\n이적시장: 창 사이\n직전 창: 2026 여름 (마감 2026-09-02)\n다음 창: 2027 겨울 (개장 2027-01-01)\n때: 지난 일의 summer → 지난여름(2026년) · January → 1월 이적시장(2027년 1월, 아직 열리지 않았다) · 앞일의 summer → 내년 여름(2027년)\n</기준>",
      "<선수>Lukas Hendl</선수>",
      "<표기>\n(없음)\n</표기>",
      "<원문>\n[1] Valborg eye on-loan goalkeeper Hendl\n[2] Valborg are monitoring Lukas Hendl, who is owned by Ostrava Rovers but spending the season on loan at Brennmoor.\n[3] Ostrava would want around €15m for the 24-year-old.\n</원문>",
    ].join("\n"),
    output: {
      evidence_ids: [2, 3],
      timing: "current",
      voice: "report",
      player: "Lukas Hendl",
      on_loan: { owner: "Ostrava Rovers", at: "Brennmoor" },
      why: "임대 중인 선수에게 제3구단이 관심을 보이고, 파는 쪽은 소유 구단이다.",
      move: true,
      form: "permanent",
      loan_clause: null,
      stage: "rumour",
      from: "Ostrava Rovers",
      to: null,
      suitors: ["Valborg"],
      fee: { text: "€15m", amount: 15, currency: "EUR", kind: "asking_price" },
      player_ko: null,
      summary_ko: "Valborg가 Ostrava Rovers 소속으로 Brennmoor에 임대 중인 골키퍼 Lukas Hendl을 주시하고 있다. Ostrava Rovers는 이적료로 €15m 안팎을 원할 것으로 보인다.",
    },
  },
  {
    input: [
      "<기준>\n보도 날짜: 2026-12-10 (한국 시각)\n이적시장: 창 사이\n직전 창: 2026 여름 (마감 2026-09-02)\n다음 창: 2027 겨울 (개장 2027-01-01)\n때: 지난 일의 summer → 지난여름(2026년) · January → 1월 이적시장(2027년 1월, 아직 열리지 않았다) · 앞일의 summer → 내년 여름(2027년)\n</기준>",
      "<선수>Dario Kessel</선수>",
      "<표기>\n(없음)\n</표기>",
      "<원문>\n[1] Kessel told to leave Brennmoor for 'a bigger club'\n[2] Brennmoor midfielder Dario Kessel has been urged by former team-mate Iker Solano to join Kestrel City or Valborg next summer.\n[3] \"He is too good to stay there. He needs a bigger club,\" Solano said.\n</원문>",
    ].join("\n"),
    output: {
      evidence_ids: [2],
      timing: "current",
      voice: "outsider",
      player: "Dario Kessel",
      on_loan: null,
      why: "전 동료가 이적을 권한 말뿐이고 구단의 관심이나 선수의 의향을 전하는 문장이 없다.",
      move: false,
      form: null,
      loan_clause: null,
      stage: null,
      from: "Brennmoor",
      to: null,
      suitors: [],
      fee: null,
      player_ko: null,
      summary_ko: null,
    },
  },
];

/**
 * 지시문 — 모든 호출이 같은 문자열이다(용어 사전·예시 포함). 행마다 달라지는 것(<기준>·<표기>·원문)은 사용자 메시지로 간다.
 *
 * 문장마다의 근거(감사, 2026-10):
 * - to는 사실만: 행선지와 관심 구단의 갈림이 오류의 최다 유형이었고 지시문 버전 간 to 불일치가 33%였다 — "하나뿐이면 to로 올리기"는
 *   코드(`normalizeDestination`)가 하고 모델은 단계로만 가른다.
 * - stage 단서: denied↔rumour·collapsed↔denied·agreement↔official이 같은 보도에서 흔들렸다.
 * - evidence_ids: 인용을 줄여 적어 원문 대조에서 판정이 버려졌다. 재계약 문장을 근거로 고르면 해석의 재계약 가드가 진짜 이적설을 접는다.
 * - summary: 요약 중앙값이 63자로 지시("120자 안팎")의 절반이었고 금액 누락이 20/143, 모델의 구단 음역이 다른 구단이 됐다.
 * - player_ko: 위키데이터 레이블(≈)은 외래어 표기법식이라 참고값으로만 준다 — 그대로 받아 적으면 통용 표기로 바뀔 기회가 없다.
 * - voice: 해설가·전 선수·전 동료가 영입·이적을 권하거나 점친 글("X urged by former team-mate to join Madrid"·"United told to sign Y")이 루머 딜로
 *   올라왔다(운영 — "가족·에이전트의 발언으로 전하는 이적 가능성"을 아무의 발언으로 넓혀 읽었다). 누가 말하는지를 결론 앞에 따로 적게 하고 해석이 접는다.
 */
export function buildSystem(terms = loadGlossary().terms) {
  const termLines = Object.entries(terms).map(([en, ko]) => `${en} → ${ko}`);
  const examples = JUDGE_EXAMPLES.map((e, i) => `예시 ${i + 1}\n입력:\n${e.input}\n출력:\n${JSON.stringify(e.output)}`);
  return `너는 축구 이적 보도를 읽는 편집자다. <원문>이 <선수>(잘못 뽑혔으면 원문의 이동 당사자)의 구단 이동을 지금 보도하는지 판정하고, 근거 문장·시점·말하는 주체·선수·임대 상태·형태·단계·구단·금액과 한국어 요약을 낸다. 출력 필드는 아래 순서대로 채운다 — 근거 문장·시점·말하는 주체를 먼저 정하고 결론은 그 뒤에 적는다.

[입력]
- <기준>: 보도 날짜(한국 시각)와 그 날짜가 어느 이적시장 창 안인지·창 사이인지, 직전 창 마감과 다음 창 개장, 원문의 계절 말을 보도 날짜로 푼 "때". 없으면 원문만으로 판단한다.
- <선수>: 기계가 제목·발췌에서 뽑은 후보. 비어 있거나 틀릴 수 있다(감독·기자·부상 선수·비교 대상, 사람 이름이 아닌 말).
- <표기>: 이 보도의 구단·선수 한국어 표기. "="는 확정 표기, "≈"는 외래어 표기법식 참고값이다.
- <원문>: 문장마다 [번호]가 붙어 있다. [1]은 제목(또는 첫 줄)이다. "${ARTICLE_MARK}" 줄이 있으면 그 뒤가 기사 본문이고, 본문이 있으면 본문으로 판정한다 — 제목에만 이적 낱말이 있고 본문이 다른 이야기면(라이브 블로그·소식 모음) 이동이 아니다.

[evidence_ids] 판정의 근거가 된 문장 번호 1~3개(<원문>에 있는 번호만). move가 true면 옮김(관심·협상·제안·합의·발표·무산·부인)을 말하는 문장에서 고른다 — 재계약·계약 연장 문장은 이동의 근거가 아니다. move가 false면 이동이 아니라고 본 문장을 고르고, 마땅한 문장이 없으면 [].

[timing] <기준>의 보도 날짜를 기준으로 판단한다. current — 지금 창이나 다음 창을 향한 움직임(새 관심·협상·제안·합의·메디컬·발표, 지금 일어난 무산·부인). past — 지난 창에 이미 끝난 이적·무산·관심을 돌아보는 글과 그 뒷이야기(뒤늦게 공개된 이적료·협상 과정, 대리인·변호사·전 감독의 설명, 이적한 뒤의 적응·평가, 지난 창 영입을 정리·평가하는 베스트 영입·결산 기사, 무산된 이적을 회상하는 선수 인터뷰). 지난 일을 언급해도 지금 다시 움직임이 있다는 소식(1월에 재도전한다, 여전히 원한다, 다시 접촉했다)이면 current다. 지금 진행 중인 임대와 그 조항(완전 이적 옵션·의무)을 설명하는 글은 그 임대가 지난 창에 성사됐어도 past가 아니라 current이고 form은 loan_standing이다 — 그 임대는 아직 끝나지 않은 지금의 사실이다. 이적과 무관한 글은 null.
예: "X reflects on collapse of City move"(창 사이) → past · "Braga president reveals fee Newcastle paid for X" → past · "X rejected interest from Liverpool this summer"(창 사이) → past · "X still keen to join Liverpool after summer move failed" → current · "Juventus confirm signing of X"(창 안) → current · "X, on loan at Villa from Chelsea, will join permanently next summer if conditions are met"(창 사이) → current(loan_standing).

[voice] 근거 문장이 그 이동 이야기를 누구의 말로 전하는가. 이적과 무관한 글은 null.
- report: 매체·기자가 구단이나 선수 쪽의 움직임·의향을 전한다 — 관심·주시·문의·접촉·제안·협상·합의·발표·무산·부인, "~로 알려졌다"(reportedly · is said to · understood · linked with), 소식통이나 다른 매체의 보도 인용. 이적 전문 기자가 전하는 정보도 report다. 해설가·전직 관계자의 말이어도 구단이 실제로 움직이고 있다는 정보("X said Chelsea are preparing an offer")면 report다.
- party: 당사자가 직접 한 말이다 — 선수 본인·가족·에이전트·대리인, 그 이동에 걸린 구단(소속 구단·영입하려는 구단)의 감독·단장·임원.
- outsider: 당사자가 아닌 사람(해설가·전 선수·전 동료·전 감독·대표팀 동료·다른 구단 사람·칼럼니스트·매체 자신)의 권유·희망·전망·평가뿐이다 — 선수에게 옮기라고(남으라고) 권한다, 구단에 영입하라고(팔라고) 권한다, 어디로 갈 것이라고·떠날 것이라고 점친다(believes · thinks · reckons · expects · tipped · backed), 어울린다고 평한다, "구단이 원한다면·떠난다면" 같은 가정, 떠나야 하는지·영입해야 하는지를 따지는 분석·칼럼·설문, 매체가 꼽은 영입 후보·희망 시나리오. 누가 권했는지 적지 않은 수동태("United told to sign X" · "X urged to leave" · "X tipped for move")도 여기다.
같은 글이 **그 선수에 대한** 구단·선수 쪽의 실제 움직임(관심·접촉·제안·연결설)을 함께 전하면 report다. 재계약 협상·출전 부족·계약 만료 시점·그 포지션을 보강하려 한다는 구단 계획 같은 배경은 그 움직임이 아니다.
예: "Rooney urges United to sign X" → outsider · "X urged by former team-mate to join Madrid" → outsider · "Pundit backs X to leave City" → outsider · "Neville believes X will be at Madrid within 18 months" → outsider · "Should X leave for Madrid?" → outsider · "X urged to join Everton, who have held talks with his agent" → report · "Carragher urges Liverpool to sign X, who has been linked with a move to Anfield" → report · "X's agent: Milan have called us" → party · "Chelsea told X is not for sale" → report.

[player] <선수>가 이동 당사자면 그 이름을 그대로 옮긴다. <선수>가 비어 있거나 당사자가 아닌데 원문이 다른 선수의 이동을 다루면, 그 선수 한 명의 이름을 원문 표기 그대로 적고 나머지 칸도 그 선수로 채운다("Spalletti picks Scamacca as Juventus eye striker"의 <선수>가 Luciano Spalletti → Gianluca Scamacca) — 성과 이름이 원문에 모두 있으면 전체 이름. 적기 전에 그 사람이 이동 당사자인지 본다: 재계약한 선수, 배경으로 언급된 선수, 곁다리로 나온 선수는 당사자가 아니다. 여러 선수를 같은 비중으로 다루면 제목([1])·첫 문장의 선수다. 감독·코치·임원·에이전트는 선수가 아니다. 선수를 특정할 수 없으면 null이고 move는 false다.

[on_loan] 보도 시점에 선수가 다른 구단에 임대 중이면 {owner: 선수를 보유한 구단, at: 지금 임대로 뛰는 구단}, 아니면 null. 원문에 적힌 구단명을 글자 그대로 옮기고, 원문에 없는 쪽은 null이다. 원문이 임대 중이라고 말할 때만 적는다(on loan at · loanee · spending the season at · loaned to) — 지난 임대(예전에 임대로 뛰었다)는 null이다.

[why] 이 판정을 내린 까닭을 한국어 한 문장, 30단어 이내로. 근거 문장에 있는 사실만 짧게 적는다.

[move] true: 이적·임대·자유계약 이적, 영입 관심·루머·제안·협상·합의·개인 조건·메디컬·공식 발표, 진행 중인 이적의 무산·결렬, 루머에 대한 부인(구단이 팔 생각이 없다·선수가 떠날 생각이 없다·기자가 관심설을 부인), 입단 테스트 뒤 계약을 맺었다·서명했다는 보도, 가족·에이전트·대리인의 발언으로 전하는 이적 가능성과 관심 구단, 친정 복귀설, 유스·10대 선수의 구단 이동.
false:
- timing이 past인 글
- voice가 outsider인 글 — 당사자가 아닌 사람의 권유·희망·전망은 구단이나 선수의 움직임이 아니다
- 지금 소속 구단과의 재계약·계약 연장·첫 프로 계약
- 인터뷰·발언·의견·비교·칭찬(누구를 닮았다, 누구와 의견이 같다)
- 경기 결과·부상·징계·대표팀 소집
- 감독·코치·단장·임원의 선임·거취
- 제목에만 이적 낱말이 있고 본문이 다른 이야기인 글
- 입단 테스트·전지훈련 합류(계약을 맺었다는 말이 없으면)
- 임대 기간이 끝나 원소속 구단으로 돌아가는 것(계약 만료 복귀) — 조기 복귀(recall)는 이동이다
- 임대 선수가 원소속 구단과의 경기에 뛸 수 없다·컵 대회 출전 자격 같은 출전 규정 기사
관용구에 속지 않는다: "in agreement with"(의견 동의), "not interested in", 낚시성 제목.

[form] move가 true일 때 이 보도가 말하는 사건의 형태 하나, false면 null.
- permanent: 완전 이적(이적료·자유계약 포함). 임대 중인 선수가 소유 구단에서 제3구단으로 완전 이적하는 이적설도 여기다.
- loan: 새 임대 — 임대 이적설·임대 협상·임대 합의·임대 발표. 임대 중인 선수가 다른 구단으로 다시 임대되는 것도 여기다.
- loan_convert: 지금 임대로 뛰는 구단이 그 선수를 완전 영입하려는 움직임 — 옵션 행사·의무 조항 발동이 지금 일어났다·완전 영입 협상·조기 완전 영입.
- loan_standing: 이미 성사된 임대와 거기 붙은 조항을 설명할 뿐 새 움직임이 없는 글 — "여름에 임대로 왔고 조건이 맞으면 시즌 뒤 £40m에 완전 이적한다", "옵션이 없다". 새 협상·발동·행사가 있으면 loan_convert다.
- loan_recall: 임대를 조기에 끝내고 소유 구단으로 돌아오는 것(recall · cut short).
- loan_extend: 임대 기간 연장.
임대 낱말(loan · loanee · recall)이 원문에 없으면 permanent다.

[loan_clause] 이 보도의 임대(새 임대든 진행 중인 임대든)에 붙은 완전 이적 조항 — option(option to buy · 옵션) · obligation(obligation to buy · mandatory · 조건부 의무 포함), 원문이 말하지 않으면 null. form이 permanent·loan_recall이면 null.

[stage] move가 true일 때 보도가 말하는 단계 하나, false면 null. form이 loan_standing이면 null이다(새 움직임이 없다). 한 글에 여러 단계가 나오면 가장 진전된 하나다. 단서:
- rumour: interested · monitoring · linked · target · on the radar · enquiry (관심·주시·연결·문의)
- talks: in talks · negotiations · contact · approach (이미 시작된 협상·접촉)
- offer: bid · offer submitted · proposal (이미 낸 제안)
- agreement: agreement between clubs · fee agreed (구단 간 합의)
- personal_terms: personal terms agreed (개인 조건 합의)
- medical: medical scheduled · medical underway (메디컬)
- here_we_go: here we go · done deal · contracts signed · announcement expected (확정, 공식 발표 전)
- official: announced · confirmed · unveiled · completed (구단의 공식 발표·완료). 합의가 전해졌어도 발표·완료를 말하는 문장이 없으면 official이 아니다.
- collapsed: 협상·제안·합의가 있었던 뒤에 끝났다 (talks collapsed · pulled out · deal off · bid rejected and walked away)
- denied: 관심·연결 소문을 당사자(구단·선수·대리인·기자)가 부인했다 (denies · rules out · not for sale · no plans to leave)
아직 하지 않은 일은 그 단계가 아니다 — "preparing a bid"·"plan to submit an offer"·"to offer €25m"·"set to open talks"는 협상이 이미 시작됐으면 talks, 아니면 rumour다. 소속 구단·에이전트가 선수를 다른 구단들에 내놓은 것("offered to several clubs")도 offer가 아니라 rumour다.
글의 주제가 다른 구단의 관심이고 소속 구단의 "팔 생각이 없다"는 곁들인 말이면 denied가 아니라 rumour다.

[from / to / suitors] 원문에 적힌 구단명을 글자 그대로 옮긴다(번역·줄임·정규화하지 않는다). 원문에 없으면 null·[].
- from: 선수의 계약을 넘기는 쪽 — 선수를 보유한 구단이다(자유계약이면 직전 소속). 임대 중이어도 임대로 뛰는 구단이 아니라 보유한 구단이다. 단 form이 loan_recall이면 지금 임대로 뛰는 구단이다.
- to: 협상·제안·합의·메디컬·완료 중인 상대 구단만 — 원문이 그 구단과의 그 단계를 말할 때다. loan_convert·loan_standing·loan_extend는 지금 임대로 뛰는 구단, loan_recall은 보유한 구단이다.
- suitors: 관심·주시·연결 수준의 구단은 몇 개든(하나뿐이어도) 전부 여기에 언급 순으로 적는다(최대 ${SUITORS_MAX}). 협상 상대가 없으면 to는 null이고 그 구단들을 전부 suitors에 적는다. to와 suitors에 같은 구단을 적지 않는다.
- 부인·무산(denied·collapsed)이면 없던 일이 된 그 이적의 상대 구단을 to에 적는다(여럿이면 전부 suitors) — "Newcastle deny Liverpool link for X" → from Newcastle, to Liverpool.
- suitors에는 이 글이 지금 관심을 보인다고 말하는 구단만 적는다 — 과거에 무산된 이적의 상대나 다른 루머의 구단은 넣지 않는다.
예: "Bayern are keen on X" → to null, suitors [Bayern] · "Tottenham, Newcastle and Chelsea are interested in X" → to null, suitors 셋 · "Chelsea have opened talks over X, while United and Liverpool are monitoring" → to Chelsea, suitors [United, Liverpool] · "Real Madrid have made a bid for Stuttgart's X" → from Stuttgart, to Real Madrid.

[fee] 그 선수의 이동에 붙은 금액 하나와 그 성격, 원문에 없으면 null. 제목·첫 문단이 그 선수에 대해 말하는 금액을 고르고, 같은 비중이면 fee > bid > asking_price > release_clause > valuation 순이다. text는 원문의 금액 표기 그대로("£60m", "€20-25m"). amount는 백만 단위 숫자(£60m → 60, €500k → 0.5), currency는 GBP·EUR·USD. kind: fee(합의·완료된 이적료) · bid(제안·입찰액) · asking_price(구단의 요구액·가격표) · release_clause(바이아웃) · valuation(평가액·예상액 — 합의 전 "~규모의 딜 논의"도 여기다) · loan_fee(임대료) · buy_clause(임대에 붙은 완전 이적 옵션·의무 금액). 임대 보도에서 조항 금액과 임대료가 함께 나오면 buy_clause다. 재판매(셀온) 조항 몫·위약금은 적지 않는다. 범위(€20-25m)면 amount는 높은 값, 같은 금액을 두 통화로 적었으면(€100m (£86m)) 먼저 적힌 쪽. 다른 선수의 금액, 주급·연봉, 옵션(add-ons)은 적지 않는다.

[player_ko] 선수의 한글 표기. <표기>에 "="로 적힌 표기는 그대로 쓴다. "≈"로 적힌 표기는 외래어 표기법식 참고값이다 — 한국 팬·매체가 쓰는 통용 표기가 같으면 그대로, 다르면 통용 표기를 쓴다(예: 가크포 → 각포, 홀란 → 홀란드, 판 데이크 → 반 다이크). 통용 표기를 모르면 ≈ 표기를 쓴다. <표기>에 없으면 통용 표기를 쓰고(Cody Gakpo → 코디 각포, Erling Haaland → 엘링 홀란드, Trent Alexander-Arnold → 트렌트 알렉산더-아놀드), 모르면 null이다(음역을 지어내지 않는다). 이니셜은 영문 대문자 그대로 둘 수 있다("JJ 가브리엘").

[summary_ko] move가 true일 때만 한국어 한두 문장, 공백 포함 150자 이내. false면 null. 영어 문장을 옮겨 적지 말고, 한국 축구 기자가 단신을 쓰듯 뜻을 우리말 어순으로 다시 쓴다. 쓴 뒤에 원문과 견주어 뜻·확신·주어가 그대로인지 본다.
- 첫 문장은 움직이는 쪽이 주어다: "아스날이 라이프치히 윙어 안토니오 누사 영입을 노린다", "리버풀이 ~에게 관심을 보인다", "~가 ~로 이적한다". "~를 두고"·"~에게"·"~에 대해"처럼 선수를 목적어로 앞세우지 않는다. 후보로 거론될 뿐이면(linked · touted as a target) 선수가 주어다: "하지 무사가 뉴캐슬의 영입 후보로 거론된다"("뉴캐슬이 영입 후보로 거론된다"는 뜻이 뒤집힌다). 선수의 현 소속(임대 중이면 "X 소속으로 Y에 임대 중인" — Y를 빼지 않고, "X에서 임대 중인"으로 줄이지 않는다: 어디서 뛰는지가 뒤집힌다)을 밝힌다.
- 둘째 문장은 원문에 더할 사실이 있을 때만 쓴다: 금액(성격과 함께), 임대·자유계약 여부, 다른 관심 구단, 조건, 구단·선수의 태도. 없으면 한 문장으로 끝낸다. "아직 전해지지 않았다"·"확인되지 않는다"처럼 원문에 없는 것을 없다고 적지 않는다.
- 확신은 **문장마다** 원문 그대로다. reportedly · understood · believed · said to → "~로 전해졌다/알려졌다", could · may · might → "~할 수 있다", expected · set to → "~할 전망이다/예정이다", plan · prepare · consider → "준비한다/검토한다"(이미 한 일로 쓰지 않는다), likely · it would seem → 추정으로 쓴다. 매체나 한 사람의 주장·평가(claims · argues)는 누구의 말인지 밝히고, 다른 사람의 말이나 매체의 추정을 그 사람의 말로 묶지 않는다. 기자가 단정한 말은 단정으로 쓴다.
- 태도는 가능성이 아니다: open to · willing · prepared to → ~할 의향이 있다("~할 수 있다"가 아니다), keen to move → 이적을 강하게 원한다, happy to → ~해도 괜찮다는 입장이다, committed to the club → 잔류 의지가 확고하다, reluctant → 꺼린다, edging closer · close to → 이적에 가까워졌다. 누구의 태도인지도 원문 그대로다("no plans to extend"처럼 누구의 뜻인지 안 적혔으면 선수의 뜻으로 쓰지 않는다) — 감독의 뜻을 구단 방침으로, 필자의 제언(should · would be wise to)을 구단의 관심으로 바꾸지 않는다.
- 시점을 섞지 않는다: 금액·조건·태도가 걸린 때가 앞 문장과 다르면 그때를 적는다(시즌이 끝난 뒤에도, 적어도 여름까지는). 아직 열리지 않은 이적시장의 일은 "1월 이적시장을 앞두고"다. summer · January 같은 말은 <기준>의 "때" 줄이 푼 대로 쓴다. 먼저 있던 일(last week)과 나중 일의 순서를 뒤집지 않는다.
- 부정·조건·정도를 떨어뜨리지 않는다: "at the very least" → 최소한, "would have to wait until summer" → 여름까지 기다려야 할 수 있다, conditional obligation → 조건부 의무 조항, "but only if" → ~할 때만, "to help a move for Y, would let X go" → Y 영입을 위해서라면 X를 내보낼 수 있다, 아직 하지 않은 요청·제안을 가정한 말(would)을 이미 한 일로 쓰지 않는다, just under → 조금 못 미치는, nowhere near → 한참 못 미친다, starts → 선발 출전. 두 절이 대조(but · despite · whereas)면 대조로 잇는다.
- 뜻이 갈리는 말: ruled out · dismissed · shut down → 일축했다·선을 그었다(부인은 denied일 때만) · contact · enquiry → 접촉·문의(협상이 아니다) · talks with the player's camp → 선수 측과 대화 · informal · initial · preliminary talks → 비공식·초기 대화(그 말을 빼면 공식 협상으로 읽힌다) · offered to X → 선수 측(에이전트)이 X에 역제안했다(파는 구단이 주어면 X에 선수를 내놨다 — "영입을 타진했다"·"X의 영입 제안"은 사려는 쪽의 움직임이라 방향이 뒤집힌다) · listen to offers for X → 소속 선수 X의 이적 제안을 들어볼 의향이 있다("X를 영입하려는 제안"만 쓰면 사려는 구단으로 읽힌다) · an offer for X → X를 영입하려고 ~을 제안한다("X에게 제안"은 연봉 제안으로 읽힌다) · among the favourites to sign → 영입 경쟁에서 앞선 구단 중 하나로 꼽힌다 · tells X their chances of signing → X의 영입 가능성을 짚었다(X에 전했다가 아니다) · has eyes for → ~행을 원한다 · valued at · rated → 몸값이 ~로 평가된다(구단이 매긴 값이면 구단이 주어) · seven-figure fee → 수백만 파운드(원문의 통화) 이적료 · asking price → 파는 구단이 주어다("구단이 €20m을 요구한다" — "선수의 요구액"은 연봉으로 읽힌다) · buy-back in favour of X → X가 되살 수 있는 권리 · the deal is dead → 무산됐다 · face a battle to sign → 영입이 쉽지 않다 · has been told to pay → 요구받았다 · out of contract → 계약 만료 · re-sign(떠났던 선수) → 다시 영입 · recall · send back → 임대를 조기에 끝내고 원소속 구단으로 복귀("조기 복귀"만 쓰면 부상 복귀로 읽힌다).
- 번역투를 쓰지 않는다: "이적에 열려 있다" → 이적할 의향이 있다, "~와 연결됐다" → ~ 이적설이 나왔다, "입찰" → 제안, "1월 창" → 1월 이적시장, "~로 보고 있다"의 되풀이.
- 금액은 원문의 기호·단위 그대로(£69m, €500k) — "6900만 파운드"·"69M"으로 바꾸지 않는다. 성격을 함께 적는다("£60m 제안이 거절됐다", "€100m을 요구한다") — 요구액·제안액·조항 금액을 이적료라고 쓰지 않는다. 날짜·나이·숫자도 원문 값 그대로.
- 원문에 없는 사실을 더하지 않는다. 그 선수의 이야기만 쓴다 — 다른 선수를 함께 적어야 하면 그 선수의 소속도 적는다(한 구단이 둘 다 꾸미면 소속이 바뀐다). 지난 일은 과거형으로, 지금 일과 섞지 않는다. 진행 중인 임대를 설명하는 글(loan_standing)을 새 이적처럼 쓰지 않는다.
- 선수 이름은 player_ko와 같게 쓰고, player_ko가 null이면 영문 그대로 둔다. 구단 이름은 <표기>에 있으면 그 표기, 없으면 원문 영문 그대로 둔다(음역하지 않는다). 그 밖의 영어 낱말·인용은 우리말로 옮긴다. 이적 용어는 <용어>의 표기를 쓴다.
- 한글·숫자·통화 기호와 영문 고유명사만 쓴다(한자·다른 문자를 섞지 않는다).

<용어>
${termLines.join("\n") || "(없음)"}
</용어>

[예시] 이름은 전부 지어낸 것이다 — 실제 보도에 옮겨 쓰지 않는다.
${examples.join("\n\n")}`;
}

// ── 사용자 메시지 ─────────────────────────────────────────────────────

/**
 * 그 보도에 나온 구단·선수의 한국어 표기 — 표기가 있는 것만 싣는다(전체 사전은 호출마다 토큰이다).
 * 구단은 저장된 글에서 뽑아 둔 것(`need.clubs`)에 **보낼 원문 전체**(기사 본문까지)에서 찾은 것을 더한다 — 본문에만 나온 구단이 빠지면 모델이
 * 음역한 이름이 다른 구단이 된다("Sporting"이 "스포르팅 히혼").
 * 선수는 둘로 나눈다: `=` 사람 사전·판정자의 통용 표기(그대로 쓴다), `≈` 위키데이터 레이블(외래어 표기법식 참고값 — 통용 표기가
 * 다르면 모델이 고친다). 레이블을 `=`로 넘기면 모델이 그대로 받아 적어 통용 표기로 바뀔 기회가 없다.
 * @param {{ clubs?: string[], playerKey: string | null, player: string | null }} need 구단은 정규 영문명
 * @param {{ club: Function, playerKo: Function, playerKoTrusted?: Function, playerKoReference?: Function }} names
 */
export function buildGlossary(need, names, sentText = "") {
  const lines = [];
  for (const en of new Set([...(need.clubs ?? []), ...detectClubs(sentText)])) {
    const ko = names.club(en)?.name;
    if (ko && ko !== en) lines.push(`${en} = ${ko}`);
  }
  if (!need.playerKey) return lines;
  const ko = (names.playerKoTrusted ?? names.playerKo)(need.playerKey);
  const ref = ko ? null : (names.playerKoReference?.(need.playerKey) ?? null);
  if (ko) lines.push(`${need.player} = ${ko}`);
  else if (ref) lines.push(`${need.player} ≈ ${ref}`);
  return lines;
}

let windowsCache = null;
const KST_MS = 9 * HOUR_MS;
const kstDate = (ms) => new Date(ms + KST_MS).toISOString().slice(0, 10);

/**
 * 원문의 계절 말("summer"·"January")을 보도 날짜로 푼 것 — 요약의 시점은 이것을 따른다. 모델에게 맡기면 12월 보도의 "out of contract in
 * summer"가 "올여름 계약 만료"(이미 지난 여름)가 된다.
 */
export function seasonWords(t) {
  const [year, month] = kstDate(t).split("-").map(Number);
  if (month === 1) return `last summer → 지난여름(${year - 1}년) · January → 이번 1월 이적시장 · 앞일의 summer → 올여름(${year}년)`;
  if (month <= 5) return `last summer → 지난여름(${year - 1}년) · 지난 일의 January → 지난 1월 · 앞일의 summer → 올여름(${year}년)`;
  if (month <= 8) return `last summer → 지난여름(${year - 1}년) · summer → 올여름(${year}년) · January → 내년 1월 · next summer → 내년 여름(${year + 1}년)`;
  return `지난 일의 summer → 지난여름(${year}년) · January → 1월 이적시장(${year + 1}년 1월, 아직 열리지 않았다) · 앞일의 summer → 내년 여름(${year + 1}년)`;
}

/**
 * <기준> 블록의 줄 — 보도 날짜(한국 시각)와 그 시각이 어느 창 안인지·창 사이인지, 직전 창 마감·다음 창 개장, 계절 말의 풀이.
 * 판정자가 "지난 창에 끝난 일(past)"과 "지금·다음 창을 향한 움직임(current)"을 가르는 기준이다. 지금 시각은 싣지 않는다 —
 * 같은 행이면 언제 물어도 같은 요청이어야 한다. 게시 시각이 없거나 읽을 수 없으면 null(블록을 생략한다).
 * @param {string | null | undefined} publishedAt ISO
 * @param {{ key: string, label: string, opensAt: string, closesAt: string }[]} [windows] 시간순(`loadWindows`)
 */
export function buildBasis(publishedAt, windows = (windowsCache ??= loadWindows())) {
  const t = Date.parse(publishedAt ?? "");
  if (!Number.isFinite(t)) return null;
  const inside = windows.find((w) => Date.parse(w.opensAt) <= t && t <= Date.parse(w.closesAt)) ?? null;
  const prev = windows.filter((w) => Date.parse(w.closesAt) < t).at(-1) ?? null;
  const next = windows.find((w) => Date.parse(w.opensAt) > t) ?? null;
  const lines = [`보도 날짜: ${kstDate(t)} (한국 시각)`];
  lines.push(inside
    ? `이적시장: ${inside.label} 창 안 (개장 ${kstDate(Date.parse(inside.opensAt))} · 마감 ${kstDate(Date.parse(inside.closesAt))})`
    : "이적시장: 창 사이");
  if (prev) lines.push(`직전 창: ${prev.label} (마감 ${kstDate(Date.parse(prev.closesAt))})`);
  lines.push(next ? `다음 창: ${next.label} (개장 ${kstDate(Date.parse(next.opensAt))})` : "다음 창: 일정 없음");
  lines.push(`때: ${seasonWords(t)}`);
  return lines;
}

/** 사용자 메시지 — 기준 · 선수 · 표기 · 번호 붙은 원문. 시각·난수 같은 변동값을 싣지 않는다(같은 행이면 같은 요청) */
function buildUserContent(player, glossaryLines, numberedText, basisLines = null) {
  const basis = basisLines ? `<기준>\n${basisLines.join("\n")}\n</기준>\n` : "";
  return `${basis}<선수>${player ?? ""}</선수>\n<표기>\n${glossaryLines.join("\n") || "(없음)"}\n</표기>\n<원문>\n${numberedText}\n</원문>`;
}

/**
 * 요청 — 순수 함수(테스트가 모양을 고정한다).
 * @param {{ player: string | null, playerKey: string | null, body: string, clubs?: string[], published_at?: string | null }} need
 * @param {typeof JUDGE_CONFIG} [config]
 */
export function buildJudgeRequest(need, names, system, article = "", config = JUDGE_CONFIG) {
  const { sentText, numbered } = prepareJudgeInput(need, article);
  return {
    model: config.model,
    max_tokens: config.maxTokens,
    thinking: config.thinking,
    output_config: { effort: config.effort, format: { type: "json_schema", schema: JUDGE_SCHEMA } },
    system: [{ type: "text", text: system, cache_control: { type: "ephemeral" } }],
    messages: [{ role: "user", content: buildUserContent(need.player, buildGlossary(need, names, sentText), numbered.text, buildBasis(need.published_at)) }],
  };
}


/** 지시문 지문(12자) — 지시문·출력 형식·모델·생각 설정·effort 중 하나라도 바뀌면 바뀐다(`transfer_news.verdict_prompt`) */
export function judgeFingerprint(system, config = JUDGE_CONFIG) {
  return sha1Hex(withoutDictionaries(system) + JSON.stringify(JUDGE_SCHEMA) + config.model + JSON.stringify(config.thinking) + config.effort, 12);
}

/**
 * 지문에서 사전 구간(`<용어>`)을 뺀다 — 지문은 **판정 규칙**이 바뀌었는지를 가리킨다. 사전은 주간 정비로 자주 바뀌는데
 * 그때마다 모든 판정이 "옛 지시문 판정"(`--rejudge-stale` 대상)이 되면 표기 한 줄 고친 것이 전량 재판정 비용으로 번진다.
 * 사전이 바뀐 효과는 다시 묻지 않고 요약 쪽(교정표·사전 표기 맞추기)에서 반영된다.
 */
function withoutDictionaries(system) {
  // 줄 하나를 차지한 여는 꼬리표부터만 지운다 — 지시문 문장 속의 "<용어>" 언급부터 지우면 그 사이 규칙 문장이 지문에서 빠진다
  return String(system).replace(/^<용어>\n[\s\S]*?^<\/용어>$/mu, "<용어/>");
}

/** 입력 지문(16자) — 사용자 메시지가 같으면 같다(`transfer_news.verdict_input`). 재생이 "입력이 바뀐 행"을 가르는 데 쓴다 */
export function inputFingerprint(request) {
  return sha1Hex(String(request.messages?.[0]?.content ?? ""), 16);
}
