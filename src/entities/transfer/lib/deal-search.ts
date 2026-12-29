import type { TransferDeal } from "../model/types";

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

type SearchableClub = NonNullable<TransferDeal["fromClub"]>;

/** 구단의 접은 이름 — 약칭·정식명·코드·다른 표기(`CLUB_ALIASES`) */
function clubHaystack(club: SearchableClub): string {
  // 이름끼리는 띄어 둔다 — 붙이면 앞 이름의 끝과 뒤 이름의 앞이 이어져 없는 이름이 맞는다
  return [club.name, club.shortName, club.code, ...(CLUB_ALIASES[club.code] ?? [])].map(fold).join(" ");
}

/** 접은 이름이 접은 검색어를 담는가 — 치는 중인 마지막 자모가 바뀔 모양까지 견준다 */
function matchesFolded(haystack: string, needle: string): boolean {
  if (haystack.includes(needle)) return true;
  const stem = needle.slice(0, -1);
  return (NEXT_JAMO[needle.slice(-1)] ?? []).some((next) => haystack.includes(stem + next));
}

/**
 * 구단이 검색어에 맞는가 — 구단 이름(약칭·정식명·코드·다른 표기)의 일부면 맞는다. `search`는 `searchTerm`이 다듬은 값이고,
 * 빈 값은 전부 맞는다. 보드의 서버 검색(`searchPatterns`)과 **같은 표·같은 규칙**을 읽는다 — 별칭 표와 한글 조합 규칙을 두 벌로
 * 두지 않는다.
 *
 * ⚠ **치는 도중의 한글도 맞아야 한다.** "가비"를 치면 "가 → 갑 → 가비"를 거치는데, 마지막 자모가 바뀔 모양(`NEXT_JAMO`)까지
 *   견주지 않으면 글자마다 목록이 비었다가 돌아온다.
 */
export function clubMatchesSearch(club: SearchableClub, search: string): boolean {
  const needle = fold(search);
  if (needle === "") return true;
  return matchesFolded(clubHaystack(club), needle);
}

/**
 * 서버 검색(보드)의 정규식 조각 — 화면의 판정(`clubMatchesSearch`의 접기·한글 조합 규칙)을 **DB의 원문 이름에 거는 모양**으로 옮긴 것이다.
 * 화면 판정은 이름을 접어서(`fold`) 견주지만 서버는 접지 못하므로, 접으면 검색어가 되는 원문을 정규식으로 적는다.
 */
export interface SearchPatterns {
  /** 영문 선수 이름용 — 악센트 붙은 글자("Højbjerg")까지 맞는다 */
  accented: string;
  /** 한국어 이름·구단 이름용 — 악센트 변형을 싣지 않는다(그 칸에는 없고, 주소가 그만큼 길어진다) */
  plain: string;
  /** 구단 코드(slug)용 — 한글이 섞인 검색어는 코드에 맞을 수 없어 `null`이다 */
  code: string | null;
  /** 다른 표기(`CLUB_ALIASES`)로 맞은 구단의 코드 */
  aliasCodes: string[];
}

/** 이름 안에서 접히는 글자(띄어쓰기·기호)가 글자 사이에 끼어도 맞는다 — "heungmin" ↔ "Heung-min" */
const NAME_GAP = "[ '.-]*";
/** 구단 코드는 하이픈으로만 잇는다 */
const CODE_GAP = "-*";
/**
 * 정규식으로 옮기는 글자 수 상한 — 조건이 주소(쿼리 문자열)에 이름 칸 수만큼 되풀이해 실려 길이가 글자 수에 비례한다(한글 한 글자가
 * 칸마다 20자 남짓). 게이트웨이의 요청 줄 한도(8KB) 아래에 넉넉히 머물게 잡는다 — 이 길이를 넘겨 친 검색어는 앞부분으로만 찾는다.
 */
const MAX_PATTERN_UNITS = 16;

const HANGUL = { syllable: 0xac00, lead: 0x1100, vowel: 0x1161, tail: 0x11a7, leads: 19, vowels: 21, tails: 28 } as const;
const isLead = (code: number) => code >= HANGUL.lead && code < HANGUL.lead + HANGUL.leads;
const isVowel = (code: number) => code >= HANGUL.vowel && code < HANGUL.vowel + HANGUL.vowels;
const isTail = (code: number) => code > HANGUL.tail && code < HANGUL.tail + HANGUL.tails;
/** 첫소리·홀소리·받침(자모 코드, 받침 없음은 0) → 완성형 한 글자 */
const compose = (lead: number, vowel: number, tail = 0) =>
  String.fromCharCode(
    HANGUL.syllable +
      ((lead - HANGUL.lead) * HANGUL.vowels + (vowel - HANGUL.vowel)) * HANGUL.tails +
      (tail === 0 ? 0 : tail - HANGUL.tail),
  );
/** 그 첫소리·홀소리의 글자 전부(받침 무관) — "가"~"갛" */
const anyTail = (lead: number, vowel: number) =>
  `${compose(lead, vowel)}-${compose(lead, vowel, HANGUL.tail + HANGUL.tails - 1)}`;
/** 그 첫소리로 시작하는 글자 전부 — "바"~"빟" */
const anySyllableOf = (lead: number) =>
  `[${compose(lead, HANGUL.vowel)}-${compose(lead, HANGUL.vowel + HANGUL.vowels - 1, HANGUL.tail + HANGUL.tails - 1)}]`;

/** 접은 검색어의 한 단위 — 한글 한 글자(자모 묶음) 또는 그 밖의 글자 하나 */
type SearchUnit = { lead: number; vowel: number; tail: number } | string;

/** 접은 검색어(자모로 풀린 한글 + 그 밖의 글자)를 글자 단위로 다시 묶는다 */
function searchUnits(folded: string): SearchUnit[] {
  const units: SearchUnit[] = [];
  for (let i = 0; i < folded.length; ) {
    const [lead, vowel, tail] = [folded.charCodeAt(i), folded.charCodeAt(i + 1), folded.charCodeAt(i + 2)];
    if (isLead(lead) && isVowel(vowel)) {
      const hasTail = isTail(tail);
      units.push({ lead, vowel, tail: hasTail ? tail : 0 });
      i += hasTail ? 3 : 2;
    } else {
      units.push(folded[i]);
      i += 1;
    }
  }
  return units;
}

/**
 * 검색어의 **마지막 한글 글자** — 치는 중이라 다음 글쇠에서 바뀔 모양까지 맞춘다(`NEXT_JAMO`와 같은 규칙):
 * 받침이 없으면 같은 첫소리·홀소리의 모든 글자와 겹홀소리로 바뀐 글자, 받침이 있으면 그 글자이거나 받침이 다음 글자의 첫소리로 넘어간 모양.
 */
function lastSyllablePattern({ lead, vowel, tail }: Exclude<SearchUnit, string>, gap: string): string {
  if (tail === 0) {
    const vowels = [vowel, ...(NEXT_JAMO[String.fromCharCode(vowel)] ?? []).map((next) => next.charCodeAt(0))];
    return `[${vowels.map((v) => anyTail(lead, v)).join("")}]`;
  }
  const moved = (NEXT_JAMO[String.fromCharCode(tail)] ?? []).map((next) => {
    // 홑받침은 통째로, 겹받침은 둘째 자음만 다음 글자로 넘어간다
    const [kept, nextLead] = next.length === 1 ? [0, next.charCodeAt(0)] : [next.charCodeAt(0), next.charCodeAt(1)];
    return `${compose(lead, vowel, kept)}${gap}${anySyllableOf(nextLead)}`;
  });
  return moved.length === 0 ? compose(lead, vowel, tail) : `(${[compose(lead, vowel, tail), ...moved].join("|")})`;
}

/** 악센트 글자를 찾는 범위 — 라틴-1 보충·라틴 확장-A, 그리고 루마니아어의 ș·ț. 이적 보도의 이름은 이 안에 든다 */
const ACCENT_BLOCKS: readonly (readonly [number, number])[] = [
  [0x00c0, 0x017f],
  [0x0218, 0x021b],
];

/** 연이은 코드는 범위(`à-å`)로 줄인다 — 조건이 주소에 실려 길이가 곧 비용이다 */
function toRanges(codes: number[]): string {
  const out: string[] = [];
  for (let i = 0; i < codes.length; ) {
    let j = i;
    while (codes[j + 1] === codes[j] + 1) j += 1;
    out.push(j - i >= 2 ? `${String.fromCharCode(codes[i])}-${String.fromCharCode(codes[j])}` : String.fromCharCode(...codes.slice(i, j + 1)));
    i = j + 1;
  }
  return out.join("");
}

/**
 * 접으면 그 글자가 되는 악센트 글자들 — **`fold`로 만든다**(표를 손으로 적지 않는다: 화면 판정과 서버 조건이 같은 접기에서 나온다).
 * - `letters`: 한 글자로 접히는 것("é" → e). 값은 문자 클래스에 넣을 범위 표기다.
 * - `pairs`: 두 글자로 접히는 것("æ" → ae, "ß" → ss).
 */
const ACCENTS = (() => {
  const letters: Record<string, number[]> = {};
  const pairs: Record<string, string> = {};
  for (const [from, to] of ACCENT_BLOCKS) {
    for (let code = from; code <= to; code += 1) {
      const folded = fold(String.fromCharCode(code));
      if (/^[a-z]$/u.test(folded)) (letters[folded] ??= []).push(code);
      else if (/^[a-z]{2}$/u.test(folded)) pairs[folded] = (pairs[folded] ?? "") + String.fromCharCode(code);
    }
  }
  return {
    letters: Object.fromEntries(Object.entries(letters).map(([letter, codes]) => [letter, toRanges(codes)])),
    pairs,
  };
})();

/** 글자 하나의 문자 클래스 — 악센트 변형(과 `extra`)이 없으면 글자 그대로 */
function letterClass(letter: string, accented: boolean, extra = ""): string {
  const variants = (accented ? (ACCENTS.letters[letter] ?? "") : "") + extra;
  return variants === "" ? letter : `[${letter}${variants}]`;
}

/**
 * 단위들을 정규식으로 — 글자 사이에 `gap`을 끼운다.
 * 악센트를 싣는 쪽은 두 글자로 접히는 글자도 맞춘다: 검색어 안의 "ae"는 "æ" 하나와도, 검색어 끝의 "a"는 "æ"의 앞 절반과도,
 * 검색어 첫 "e"는 뒤 절반과도 맞는다(접은 이름 "kjaer"에서 "kja"·"er"를 찾는 것과 같다).
 */
function unitsPattern(units: readonly SearchUnit[], gap: string, accented: boolean): string {
  const parts: string[] = [];
  for (let i = 0; i < units.length; i += 1) {
    const unit = units[i];
    const isLast = i === units.length - 1;
    if (typeof unit !== "string") {
      parts.push(isLast ? lastSyllablePattern(unit, gap) : compose(unit.lead, unit.vowel, unit.tail));
    } else {
      const next = units[i + 1];
      const pair = accented && typeof next === "string" ? ACCENTS.pairs[unit + next] : undefined;
      if (pair !== undefined) {
        parts.push(`(${letterClass(unit, true)}${gap}${letterClass(next as string, true)}|[${pair}])`);
        i += 1;
      } else {
        const halves = accented
          ? Object.entries(ACCENTS.pairs)
              .filter(([folded]) => (isLast && folded[0] === unit) || (i === 0 && folded[1] === unit))
              .map(([, chars]) => chars)
              .join("")
          : "";
        parts.push(letterClass(unit, accented, halves));
      }
    }
  }
  return parts.join(gap);
}

/**
 * 검색어 → 서버 조건에 실을 정규식(대소문자 무시 — `imatch`). 빈 검색어는 `null`이다.
 *
 * ⚠ **화면 판정(`clubMatchesSearch`)과 같은 답을 내야 한다** — 구단 고르기 화면과 보드가 같은 이름으로 같은
 *   구단을 찾는다. 접기 규칙(`fold`)·치는 중인 한글(`NEXT_JAMO`)·다른 표기(`CLUB_ALIASES`)를 여기서도 그 표에서 읽는다.
 * ⚠ 값에 역슬래시·큰따옴표를 만들지 않는다 — PostgREST 조건 문자열에 큰따옴표로 감싸 싣는다(`boardQuery`). 접은 검색어는
 *   글자·숫자뿐이라 정규식 기호가 섞이지 않는다.
 * ⚠ 길이를 `MAX_PATTERN_UNITS`에서 자른다 — 그 뒤의 글자는 견주지 않는다.
 */
export function searchPatterns(search: string): SearchPatterns | null {
  const folded = fold(search);
  if (folded === "") return null;
  const units = searchUnits(folded).slice(0, MAX_PATTERN_UNITS);
  const aliasCodes = Object.entries(CLUB_ALIASES)
    .filter(([, names]) => names.some((name) => matchesFolded(fold(name), folded)))
    .map(([code]) => code);
  return {
    accented: unitsPattern(units, NAME_GAP, true),
    plain: unitsPattern(units, NAME_GAP, false),
    code: units.every((unit) => typeof unit === "string") ? unitsPattern(units, CODE_GAP, false) : null,
    aliasCodes,
  };
}
