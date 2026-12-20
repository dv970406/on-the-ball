/**
 * 한 선수의 이야기로 읽기 위한 **텍스트 손질** — 딜 파생(derive-deals)이 쓴다.
 *
 * 순수 함수뿐이다. 둘이 각자 문장을 나누면 같은 원문에서 다른 문장 집합을 보게 되어
 * 글의 소속팀과 보드의 출발 구단이 갈린다.
 */
import { foldLatin } from "./player-key.mjs";
import { escapeRe } from "./util.mjs";

/** 진전 순서 — 죽은 단계(결렬·부인)는 여기 없다(따로 다룬다) */
export const RANK = ["rumour", "talks", "offer", "agreement", "personal_terms", "medical", "here_we_go", "official"];
/**
 * 죽은 단계 — `collapsed`(결렬: 협상·제안·합의까지 갔던 딜이 깨졌다) · `denied`(부인: 관심·연결 루머를 구단·선수·기자가 부인했다).
 * 보도 한 건의 단계는 문형이 정하지만, 딜의 최종 단계는 파생이 이력으로 정한다(`derive-deals.mjs`의 `resolveStage`).
 */
export const DEAD = ["collapsed", "denied"];
export const isDead = (stage) => DEAD.includes(stage);

/**
 * 재계약·첫 프로 계약 — 같은 구단에 남는 계약이라 이적이 아니다. 소속·행선지를 못 읽었는데 이 표현이 있으면
 * 이적 기사로 보지 않는다. ⚠ "renewed their interest"는 관심을 다시 보인 것이지 재계약이 아니다.
 */
export const RENEWAL = /\b(?:new (?:long-term |long term |multi-year |improved |bumper )?(?:deal|contract)|contract extension|extends?|extension|renew(?:s|ed|al)?(?!\s+(?:[\w'’]+\s+){0,2}(?:interest|links?|pursuit|bid|approach|move|push|efforts?|attempts?|contacts?)\b)|stay(?:s)? at|(?:first )?professional (?:contract|deal)|first senior (?:deal|contract))\b/i;

/** 가십 칼럼에서 나눈 항목 행의 표지 — 칼럼 external_id 뒤에 붙는다(`roundup.mjs`) */
export const ITEM_MARK = "#item-";
/** 가십 칼럼에서 나눈 항목 행인가 — 한 문단 = 한 이적설이라 가십 모음이 아니다 */
export const isRoundupItem = (r) => typeof r.external_id === "string" && r.external_id.includes(ITEM_MARK);

/** 로마노의 영상 안내 글 — 여러 선수의 낚시성 제목을 이어 붙인 것이라 사실이 없다("BID DE BRUYNE! ENDRICK: BIDS SOON!") */
const VIDEO_NOTICE = /New YouTube Video Uploaded/;

/**
 * 여러 선수를 한데 모은 글 — 한 선수의 이야기로 읽으면 남의 구단·금액이 섞인다. BBC 이적 가십(제목에 "gossip") · 스카이 신문
 * 요약("Papers: …") · 로마노의 영상 안내(`VIDEO_NOTICE`).
 * ⚠ 칼럼에서 나눈 항목 행은 칼럼과 같은 소스지만 가십 모음이 아니다(`isRoundupItem`).
 */
export const isRoundup = (r) =>
  !isRoundupItem(r) &&
  (r.source_id === "rss:bbc-gossip" || /\bgossip\b/i.test(r.body.split("\n")[0]) || (r.source_id === "rss:sky-transfers" && /^Papers:/u.test(r.body)) || REVIEW_LIST.test(r.body.split("\n")[0]) || VIDEO_NOTICE.test(r.body));

/**
 * 지난 창의 영입을 정리·평가하는 목록 기사("Ten of the best-value deals from this summer's window") — 여러 선수의 끝난 이적을
 * 한 글에 모은 회고라 가십 모음처럼 딜 후보가 아니다. 첫 줄(제목)의 "숫자·best·worst·top + signings/deals/transfers" 문형으로 본다.
 */
const REVIEW_LIST = /^(?:the\s+)?(?:\d+|ten|five|six|seven|eight|nine|twelve|top|best|worst)\b[^\n]{0,60}\b(?:signings|deals|transfers|bargains)\b/iu;

/** 인용·판정에 쓸 본문 — 링크·트윗 서명·Google News의 제목 반복을 걷어낸다 */
export function cleanBody(r) {
  let t = r.body;
  // Google News는 "제목 - 매체\n\n제목 - 매체" 형태로 같은 문장이 두 번 온다
  if (r.source_id.startsWith("gnews:")) t = t.split(/\n\s*\n/)[0];
  return t
    .replace(/\s+—\s+[^—\n]{1,80}\(@\w+\)\s+[A-Z][a-z]{2} \d{1,2}, \d{4}\s*$/, "") // 텔레그램이 붙이는 트윗 서명(끝에 있을 때만)
    .replace(/https?:\/\/\S+|\bwww\.\S+/g, "")
    .replace(/^RT @\w+:\s*/, "");
}

export const sentencesOf = (text) => text.split(/(?<=[.!?])\s+|\n+/).map((x) => x.trim()).filter(Boolean);


/** 기본 글자 → 악센트가 붙은 꼴까지 받는 글자 묶음("i" → "[iìíîï…]") — 라틴 확장 영역을 한 번 훑어 만든다 */
const ACCENTED = new Map();
for (let code = 0xc0; code <= 0x24f; code++) {
  const ch = String.fromCodePoint(code);
  const base = foldLatin(ch.normalize("NFD").replace(/\p{M}/gu, "")).toLowerCase();
  if (/^[a-z]$/u.test(base)) ACCENTED.set(base, (ACCENTED.get(base) ?? "") + ch);
}
/**
 * 키워드가 **단어로** 나오는가 — 부분 일치("Read" ↔ "already")는 다른 이야기를 섞는다.
 * 악센트·하이픈 차이는 같은 이름이다("Aït-Nouri" ↔ "Ait Nouri", "Højbjerg" ↔ "Hojbjerg") — 갈라 보면 매체마다 다르게 적은 선수의 문장을 놓쳐
 * 그 보도가 딜에서 빠졌다.
 */
export const mentionRe = (keyword) => {
  const body = [...foldLatin(String(keyword).normalize("NFD").replace(/\p{M}/gu, ""))]
    .map((ch) => (/[\s\-‐‑]/u.test(ch) ? "[\\s\\-‐‑]" : ACCENTED.has(ch.toLowerCase()) ? `[${ch}${ACCENTED.get(ch.toLowerCase())}]` : escapeRe(ch)))
    .join("");
  // 원래 표기도 함께 받는다 — ß·æ처럼 두 글자로 펴지는 글자는 편 꼴만 찾으면 자기 원문과도 맞지 않는다
  return new RegExp(`(?<![\\p{L}])(?:${body}|${escapeRe(String(keyword))})(?![\\p{L}])`, "iu");
};
