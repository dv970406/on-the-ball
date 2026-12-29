import type { TransferDeal } from "../model/types";
import { dealClubs } from "./league";

/** NFD로 풀리지 않는 라틴 글자 — 한국 자판으로 치는 표기로 접는다("Ødegaard" → "odegaard") */
const LATIN_FOLD: Record<string, string> = { ø: "o", đ: "d", ð: "d", ł: "l", ı: "i", ß: "ss", æ: "ae", œ: "oe", þ: "th" };

/**
 * 이름을 견줄 수 있게 접는다 — 소문자 · 악센트·띄어쓰기·기호 제거. 한글은 NFD로 자모까지 풀어, 치는 중인 글자("엔드리")가 완성된
 * 이름("엔드릭")의 앞부분으로 맞는다.
 */
function fold(text: string): string {
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{M}|[^\p{L}\p{N}]/gu, "")
    .replace(/[øđðłıßæœþ]/gu, (c) => LATIN_FOLD[c]);
}

/** 조합 중인 홑자모("엔ㄷ"의 ㄷ) — 아직 글자가 아니라 견주지 않는다 */
const LONE_JAMO = /[\u3131-\u318e]/gu;

/** 친 글에서 목록에 걸 검색어 — 홑자모·양 끝 빈칸을 걷는다. 빈 문자열이면 아직 찾는 중이 아니다 */
export const searchTerm = (typed: string) => typed.replace(LONE_JAMO, "").trim();

/**
 * 조합 중인 마지막 자모 → 다음 글쇠에서 바뀔 수 있는 자모들. 친 글의 끝이 아직 이 모양일 뿐 이름은 다음 모양일 수 있다.
 * - 받침은 다음 글자의 첫소리로 넘어간다("갑" → "가비").
 * - 겹받침은 **둘째 자음만** 넘어간다 — "첼시"는 "첼 → 쳀 → 첼시"를 거친다.
 * - 홀소리는 겹홀소리가 된다 — "뮌헨"은 "무 → 뮈 → 뮌"을 거친다.
 */
const NEXT_JAMO: Record<string, readonly string[]> = Object.fromEntries(
  (
    [
      [0x11a8, 0x1100], [0x11a9, 0x1101], [0x11ab, 0x1102], [0x11ae, 0x1103], [0x11af, 0x1105], [0x11b7, 0x1106], [0x11b8, 0x1107],
      [0x11ba, 0x1109], [0x11bb, 0x110a], [0x11bc, 0x110b], [0x11bd, 0x110c], [0x11be, 0x110e], [0x11bf, 0x110f], [0x11c0, 0x1110],
      [0x11c1, 0x1111], [0x11c2, 0x1112],
      [0x11aa, [0x11a8, 0x1109]], [0x11ac, [0x11ab, 0x110c]], [0x11ad, [0x11ab, 0x1112]], [0x11b0, [0x11af, 0x1100]],
      [0x11b1, [0x11af, 0x1106]], [0x11b2, [0x11af, 0x1107]], [0x11b3, [0x11af, 0x1109]], [0x11b4, [0x11af, 0x1110]],
      [0x11b5, [0x11af, 0x1111]], [0x11b6, [0x11af, 0x1112]], [0x11b9, [0x11b8, 0x1109]],
      [0x1169, 0x116a, 0x116b, 0x116c], [0x116a, 0x116b], [0x116e, 0x116f, 0x1170, 0x1171], [0x116f, 0x1170], [0x1173, 0x1174],
    ] as readonly (readonly [number, ...(number | readonly number[])[]])[]
  ).map(([last, ...nexts]) => [String.fromCharCode(last), nexts.map((next) => String.fromCharCode(...[next].flat()))]),
);

/**
 * 화면 표기와 다르게 널리 쓰는 구단 이름 — 화면은 한 표기로 통일하지만(`glossary-ko.json`) 찾는 사람은 다른 표기로 친다("아스널").
 * 화면에 그리지 않고 견주기만 한다. 화면 이름의 일부로 이미 맞는 말("뮌헨"·"맨유")은 적지 않는다.
 */
const CLUB_ALIASES: Record<string, readonly string[]> = {
  arsenal: ["아스널"],
  "aston-villa": ["아스톤 빌라"],
  "atletico-madrid": ["AT 마드리드"],
  barcelona: ["바르샤"],
  "borussia-dortmund": ["BVB"],
  "borussia-monchengladbach": ["묀헨글라드바흐"],
  brentford: ["브렌트퍼드"],
  "brighton-hove": ["브라이튼"],
  coventry: ["코벤트리"],
  "crystal-palace": ["크리스탈 팰리스"],
  everton: ["에버튼"],
  fulham: ["풀햄"],
  inter: ["인터 밀란", "인테르 밀란"],
  "man-city": ["Manchester City"],
  "man-united": ["Manchester United"],
  "paris-saint-germain": ["파리 생제르망"],
  southampton: ["사우스햄튼", "사우샘프턴"],
  tottenham: ["스퍼스"],
  wolves: ["울버햄튼", "Wolverhampton"],
};

/** 딜마다 접은 이름 — 글자를 칠 때마다 수백 딜을 다시 접지 않는다(딜 객체는 목록 캐시의 참조라 목록이 바뀌면 새로 접는다) */
const haystacks = new WeakMap<object, string>();

type SearchableDeal = Pick<TransferDeal, "player" | "playerKo" | "fromClub" | "toClub" | "suitors" | "loanClub">;

function haystackOf(deal: SearchableDeal): string {
  const cached = haystacks.get(deal);
  if (cached !== undefined) return cached;
  const names = [deal.player, deal.playerKo ?? "", ...dealClubs(deal).flatMap((c) => [c.name, c.shortName, c.code, ...(CLUB_ALIASES[c.code] ?? [])])];
  // 이름끼리는 띄어 둔다 — 붙이면 앞 이름의 끝과 뒤 이름의 앞이 이어져 없는 이름이 맞는다
  const folded = names.map(fold).join(" ");
  haystacks.set(deal, folded);
  return folded;
}

/**
 * 딜이 검색어에 맞는가 — 선수 이름(한국어·영문)이나 딜에 걸린 구단(출발·행선지·관심 구단·임대 구단 — 구단 필터와 같은 자리)의
 * 이름 일부면 맞는다. `search`는 `searchTerm`이 다듬은 값이고, 빈 값은 전부 맞는다.
 *
 * ⚠ **치는 도중의 한글도 맞아야 한다.** "가비"를 치면 "가 → 갑 → 가비"를 거치는데, 마지막 자모가 바뀔 모양(`NEXT_JAMO`)까지
 *   견주지 않으면 글자마다 목록이 비었다가 돌아온다.
 */
export function dealMatchesSearch(deal: SearchableDeal, search: string): boolean {
  const needle = fold(search);
  if (needle === "") return true;
  const haystack = haystackOf(deal);
  if (haystack.includes(needle)) return true;
  const stem = needle.slice(0, -1);
  return (NEXT_JAMO[needle.slice(-1)] ?? []).some((next) => haystack.includes(stem + next));
}

/**
 * 구단이 검색어에 맞는가 — 보드 검색과 **같은 판정**이다(약칭·정식명·다른 표기, 치는 도중의 한글). 구단 하나만 걸린 딜로 넘겨
 * 별칭 표와 한글 조합 규칙을 두 벌로 두지 않는다. `search`는 `searchTerm`이 다듬은 값이다.
 */
export function clubMatchesSearch(club: NonNullable<SearchableDeal["fromClub"]>, search: string): boolean {
  return dealMatchesSearch({ player: "", playerKo: null, fromClub: club, toClub: null, suitors: [], loanClub: null }, search);
}
