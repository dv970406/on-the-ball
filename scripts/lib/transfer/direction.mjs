/**
 * 이적 **방향**의 규칙 판정 — 문장 문형으로 소속·행선지 구단에 표를 준다.
 *
 * 딜 파생(`derive-deals.mjs`)이 쓴다. LLM 판정(`judge.mjs`)이 읽은 출발·행선지가 있으면 그 표가 더 크고,
 * 여기 규칙은 LLM이 비운 칸을 채우거나 판정 전의 후보 구단을 모으는 데 쓰인다. 순수 함수뿐이다.
 *
 * ⚠ **틀린 값보다 빈 칸이 낫다.** 소속팀·행선지는 그 선수가 나오는 문장에서만 읽고, 사전 밖
 *   이름은 구단처럼 생겼을 때만 받는다("Verbal"·"Sources"·기자명·경기장·국가가 행선지로 들어온 적이 있다).
 */
import { detectClubs } from "./clubs.mjs";

// 구단명 후보 — 대문자로 시작하는 토큰 1~4개(숫자 토큰 허용: "Kolkheti 1913", "Schalke 04")
const NAME = String.raw`((?:[A-Z][\p{L}\p{N}'.-]*)(?:\s(?:[A-Z][\p{L}\p{N}'.-]*|\d{2,4}))*)`;
/** 이름 앞에 붙는 속보 표식 — 구단명의 일부가 아니다 */
const TAG = String.raw`(?:(?:EXCL|EXCLUSIVE|BREAKING|OFFICIAL|Official|Understand|RT)\b[:,]?\s+)*`;
/** 사전 밖 이름은 **구단처럼 생겼을 때만** 받는다 — 규칙 판정과 LLM 구단명 검증(`judge.mjs`)이 같은 기준을 쓴다 */
const CLUB_LIKE = /\b(?:FC|CF|SC|AC|AFC|CD|SV|FK|SK|IF|BK|SL|United|City|Town|Rovers|Athletic|Sporting|Club|Olympique|Dynamo|Dinamo)\b|\s\d{2,4}$/;

function resolveClub(phrase, strong, player) {
  const raw = phrase.trim();
  const [known] = detectClubs(raw);
  if (known) return known;
  if (!strong || !CLUB_LIKE.test(raw)) return null;
  if (player.split(/\s+/).some((w) => raw.split(/\s+/).includes(w))) return null;
  return raw;
}

/** @param {(before: string, rest: string) => boolean} [skip] 매치의 앞뒤 문맥이 이 판정에 걸리면 세지 않는다 · @param {RegExp} [notBefore] 매치 **바로 뒤**가 이 꼴이면 그 구단을 세지 않는다(`collectVotes`) — 정규식의 부정 전방 탐색으로 두면 구단명이 뒤로 물러나 "Bayern Munich boss"가 "Bayern"으로 다시 맞는다 */
const P = (src, strong, notBefore = null, skip = null) => ({ re: new RegExp(src, "gu"), strong, notBefore, skip });
const VERB = String.raw`(?:confirm(?:s|ed)?|complete(?:s|d)?|sign(?:s|ed)?|seal(?:s|ed)?|agree(?:s|d)?|reach(?:es|ed)?|announce(?:s|d)?|land(?:s|ed)?|secure(?:s|d)?)\b`;

export const DEST = [
  // 문장 주어 + 확정 동사 — "Arsenal confirm …", "Watford confirm X has joined"
  P(String.raw`^[^\p{L}]*${TAG}${NAME}\s+(?:have\s+|has\s+)?${VERB}`, true),
  // "X joins <구단>" — "joined from"은 소속팀 쪽이라 뺀다
  // "has joined Arsenal in monitoring X"는 그 구단과 **함께 지켜본다**는 말이지 합류가 아니다
  P(String.raw`\bjoin(?:s|ed|ing)?\s+(?!from\b)${NAME}(?!\s+in\s+(?:the\s+(?:race|hunt|chase|battle|pursuit)|(?:keeping|monitoring|tracking|chasing|pursuing|targeting|eyeing|watching|wanting|showing|being|seeking)\b))`, true),
  P(String.raw`\bsign(?:s|ed|ing)?\s+for\s+${NAME}`, true),
  P(String.raw`\b(?:to|move to|new)\s+${NAME}`, false),
  P(String.raw`\bat\s+${NAME}`, false),
];
/**
 * "competition from X"·"interest from X"·"offers from X"의 X는 **데려가려는 구단**이지 소속팀이 아니다 —
 * 가십 칼럼의 "Newcastle are keeping an eye on Rennes defender X, but face competition from Everton"에서 에버턴이
 * 출발 구단이 됐다(운영). 데려가려는 구단이 여럿일 수 있어 행선지 표로도 세지 않는다.
 */
export const SUITOR_FROM = String.raw`(?<!\b(?:competition|interest|interested|offers?|bids?|approach(?:es)?|attention|enquir(?:y|ies)|rivals|suitors|including)\s+)`;

/**
 * "from X"가 **지난 이적의 이력**이면 X는 출발 구단이 아니다 — "who joined Arsenal from West Ham in 2023"의 웨스트햄은 떠나온 지 오래인 옛 소속이고,
 * 판정이 소속을 비운 딜에서 이 한 표가 출발을 채우면 현 소속 폴백(위키데이터)이 돌지 못한다(전 소속을 꾸미는 말과 같은 사고다 — 아래 `FORMER`).
 * 세 꼴을 본다. 앞이 과거 관계절·분사("who joined …"·"having signed …"), 앞이 지난 이적을 가리키는 명사구("since his move"·"a £50m signing"),
 * 뒤가 지난 시점("in 2023"·"last summer"·"two years ago")이다. 예정된 이적("will join from X in 2027")도 함께 빠지지만 **틀린 값보다 빈 칸이 낫다** —
 * 그 칸은 판정이 읽은 출발이나 현 소속 폴백이 채운다.
 */
const PAST_REL = /\b(?:who|whom|having)\s+(?:(?:had|only|first|originally|was|were)\s+)*(?:joined|signed|moved|arrived|came|switched|returned|been\s+(?:signed|bought|recruited)|bought|recruited)\b[^,.;:!?]{0,50}$/iu;
const PAST_NOUN = /\b(?:since|after|following)\s+(?:(?:his|her|their)\s+)?(?:[£€$][\d.,]+\s?(?:m|million|k)?\s+)?(?:(?:summer|winter|january|big-money|record|high-profile|protracted|permanent|loan|initial)\s+)*(?:joining|arriving|signing|moving|move|arrival|switch|transfer)\b[^,.;:!?]{0,50}$/iu;
const PAST_SIGNING = /\b(?:a|an|his|her|their|the|summer|winter|january|record|club-record|deadline-day|big-money|marquee|[£€$][\d.,]+\s?(?:m|million|k)?)\s+(?:[\p{L}\p{N}£€$.,-]+\s+){0,2}?(?:signing|arrival|recruit|buy|addition|capture)\s+$/iu;
const PAST_TIME = /^(?:[^,.;:!?]|[.,](?=\d)){0,40}?\b(?:in\s+(?:the\s+(?:summer|winter|january)\s+(?:window\s+)?of\s+)?(?:19|20)\d\d|last\s+(?:summer|winter|year|season|january|window|month|week|term)|(?:\d+|a|one|two|three|four|five|six|seven|eight|nine|ten|several|a\s+few|a\s+couple\s+of)\s+(?:years?|seasons?|months?|windows?)\s+ago|earlier\s+this\s+(?:year|season))\b/iu;
const PAST_PASSIVE = /\b(?:was|were)\s+(?:signed|bought|recruited|purchased|acquired|prised|brought\s+in|snapped\s+up|picked\s+up)\s+$/iu;
export const pastMove = (before, rest) => PAST_REL.test(before) || PAST_NOUN.test(before) || PAST_SIGNING.test(before) || PAST_PASSIVE.test(before) || PAST_TIME.test(rest);

export const FROM = [
  P(String.raw`${SUITOR_FROM}\bfrom\s+(?:his\s+parent\s+club\s+|the\s+)?${NAME}`, true),
  P(String.raw`\bparent club\s+${NAME}`, true),
];
/** 출발 구단의 표로 세는 "from X" — 지난 이적의 이력(`pastMove`)은 뺀다. "떠나온 구단인가"만 보는 자리(`FROM`)는 시제를 가리지 않는다 */
export const FROM_ORIGIN = FROM.map((p) => ({ ...p, skip: pastMove }));
export const LEFT_FREE = [P(String.raw`\b(?:leaving|left|leaves)\s+${NAME}\s+(?:as (?:a )?free agent|on a free)`, true)];
/**
 * "former X"·"ex-X"의 X — **자유계약 선수의 직전 소속**으로만 쓴다(`derive-deals.mjs`의 `resolveDirection`). 계약 중인 선수의 전 소속은 출발 구단이 아니다.
 * ⚠ 구단 뒤에 **다른 사람을 가리키는 말**이 오면 그 사람의 전 소속이다 — "has been urged by former West Ham team-mate Marko Arnautovic"의
 *   웨스트햄이 아스널 소속 라이스의 출발 구단이 됐다(운영). 전 동료·전 감독·전 임원의 구단은 세지 않는다.
 */
const OTHER_PERSON = /^\s+(?:team-?mates?|colleagues?|boss|manager|head\s+coach|coach|assistant|chief|director|president|owner|chairman|chief\s+scout|scout|executive|CEO)\b/iu;
export const FORMER = [P(String.raw`\b(?:former|ex-)\s*${NAME}`, false, OTHER_PERSON)];

/**
 * 패턴들이 잡은 구단별 표 — 확실한 문형은 2표, 나머지는 1표.
 * @returns {Map<string, number>} 정규 영문명(또는 구단처럼 생긴 원문) → 표
 */
export function collectVotes(sentences, patterns, player, weight = 1) {
  const votes = new Map();
  for (const s of sentences) {
    for (const { re, strong, notBefore, skip } of patterns) {
      for (const m of s.matchAll(re)) {
        const rest = s.slice(m.index + m[0].length);
        // ⚠ 소유격("PSV's Paul Wanner")은 그 구단 소속의 **다른 선수** 이야기다
        if (/^['’]s\b/.test(rest) || notBefore?.test(rest) || skip?.(s.slice(0, m.index), rest)) continue;
        const name = resolveClub(m[1], strong, player);
        if (name) votes.set(name, (votes.get(name) ?? 0) + (strong ? 2 : 1) * weight);
      }
    }
  }
  return votes;
}

/** 표가 가장 많은 것. 동률이면 먼저 표를 얻은 쪽(Map 삽입 순서 — 안정 정렬) */
export function topVote(votes) {
  return [...votes.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
}

/** `collectVotes` + `topVote` — 문장 묶음 하나에서 바로 답을 얻을 때 */
export const vote = (sentences, patterns, player) => topVote(collectVotes(sentences, patterns, player));

/** 여러 묶음의 표를 한 Map에 더한다(파생기가 행마다 가중치를 달리 줄 때) */
export function addVotes(into, votes) {
  for (const [name, n] of votes) into.set(name, (into.get(name) ?? 0) + n);
  return into;
}
