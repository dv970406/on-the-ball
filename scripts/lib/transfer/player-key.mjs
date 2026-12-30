/**
 * 선수 키의 정규형 — NFD → 결합문자 제거 → 분해되지 않는 라틴 글자 옮기기 → 소문자 → 비영숫자 제거 → 공백 하나로 접는다.
 *
 * ⚠ `ø·æ·ß·ł` 같은 글자는 NFD로 분해되지 않아 그대로 지우면 이름이 깨진다 — "Højbjerg"가 `hjbjerg`가 되어
 * "Hojbjerg"로 쓴 보도와 다른 딜로 갈렸다. 지우기 전에 라틴 글자로 옮긴다(`LATIN_FOLD`).
 *
 * 이 값이 `transfer_deal.deal_key`(영구 계약 — 관심 FK가 이 id를 본다)·`players-ko.json`의 키·
 * LLM 판정 캐시 키를 **전부** 만든다. ⚠ 잎 모듈(`util.mjs`)만 쓰는 리프 모듈이다 — `derive-deals`·`judge`가 함께
 * import한다. 한쪽에만 두면 순환 import를 피하려 복제본이 생기고, 둘이 한 글자라도 갈리면 판정 캐시가
 * 딜과 다른 선수에 붙는다.
 */
import { sha1Hex } from "./util.mjs";

const LATIN_FOLD = { ø: "o", Ø: "o", æ: "ae", Æ: "ae", œ: "oe", Œ: "oe", ß: "ss", ł: "l", Ł: "l", đ: "d", Đ: "d", ð: "d", Ð: "d", þ: "th", Þ: "th", ı: "i" };
/** NFD로 분해되지 않는 라틴 글자를 옮긴다 — 이름을 비교하는 모듈(`extract`·`wikidata`)이 같은 표를 쓴다 */
export function foldLatin(s) {
  return s.replace(/[øØæÆœŒßłŁđĐðÐþÞı]/g, (c) => LATIN_FOLD[c]);
}

export function normalizePlayer(name) {
  return foldLatin(String(name).normalize("NFD").replace(/[\u0300-\u036f]/g, ""))
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

/** 두 글의 편집 거리 — 이름 토큰(짧다)에만 쓴다 */
function editDistance(a, b) {
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i += 1) {
    const cur = [i];
    for (let j = 1; j <= b.length; j += 1) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[b.length];
}
const JUNIOR = new Set(["jr", "jnr", "junior"]);
/** 두 토큰이 한 이름의 다른 표기인가 — 줄여 쓴 것(Vini · Vinicius), 붙여 쓴 성(bynoegittens · gittens), 철자 차이(Jarell · Jarrell). Jude와 Jobe는 아니다 */
function alikeToken(a, b) {
  if (a === b || (JUNIOR.has(a) && JUNIOR.has(b))) return true;
  const [short, long] = a.length <= b.length ? [a, b] : [b, a];
  if (short.length >= 3 && long.startsWith(short)) return true;
  if (short.length >= 4 && long.endsWith(short)) return true;
  return editDistance(a, b) <= Math.floor(long.length / 4);
}

/**
 * 두 이름(키)이 한 사람의 표기일 수 있는가 — 짧은 쪽의 토큰이 **전부** 긴 쪽의 서로 다른 토큰과 맞아야 한다. 토큰 하나가 겹친다고 같은 사람으로
 * 보지 않는다: Bruno Guimaraes의 이적이 Bruno Fernandes의 딜이, Jobe Bellingham의 이적이 Jude의 딜이 된다.
 * 한 토큰 이름은 다른 쪽에 그대로 있거나 그 토큰의 앞부분일 때만이다("Vini" · "Vinicius Junior") — "Martinez"는 "Martin Odegaard"가 아니다.
 */
export function samePersonName(aKey, bKey) {
  const [short, long] = [aKey.split(" ").filter(Boolean), bKey.split(" ").filter(Boolean)].sort((x, y) => x.length - y.length);
  if (!short.length) return false;
  if (long.length === 1) return alikeToken(short[0], long[0]);
  if (short.length === 1) return long.some((t) => t === short[0] || (short[0].length >= 3 && t.startsWith(short[0])));
  // 닮기만 한 토큰뿐이면 같은 사람이 아니다("John Doe" · "Johnny Doehler") — 똑같은 토큰이 하나는 있어야 한다(Jr·Junior는 같은 말이다)
  if (!short.some((x) => long.some((y) => x === y || (JUNIOR.has(x) && JUNIOR.has(y))))) return false;
  const left = [...long];
  // 똑같은 토큰부터 짝짓는다 — 비슷한 토큰이 남의 짝을 먼저 가져가지 않게
  return [(x, y) => x === y, alikeToken].reduce((rest, same) => rest.filter((x) => {
    const at = left.findIndex((y) => same(x, y));
    if (at >= 0) left.splice(at, 1);
    return at < 0;
  }), short).length === 0;
}

/**
 * 물은 선수와 판정이 읽은 선수가 **다른 사람**인가 — 물은 선수가 확인된 선수여도 이때는 판정을 따른다. 흐비차의 동생 토르니케 크바라츠헬리아의
 * 이적설이 흐비차의 딜로 올라갔다(추출이 본문의 형 이름을 골랐고, 확인된 선수라 모델이 바로 읽은 이름을 버렸다 — 운영).
 * - 둘 다 위키데이터 항목을 알면 그것으로 가른다(표기만 갈린 같은 선수는 항목이 같고, 이름이 닮은 다른 선수는 다르다).
 * - 모르면 이름으로 가른다(`samePersonName`). ⚠ 확인됐는지로 답을 바꾸지 않는다 — 저장된 행의 주인이 나중에 확인되는 순간 뒤집힌다.
 * - 한 토큰으로 물었는데 읽은 전체 이름이 그 토큰으로 시작하는 다른 낱말뿐이면("Rodri" → "Rodrigo Muniz") 다른 사람이다 — 원문에 전체 이름이 있다.
 * @param {string} askedKey 물은 이름의 키 · @param {string} readKey 판정이 읽은 이름의 키
 */
export function readsAnotherPlayer(askedKey, readKey, names) {
  if (askedKey === readKey) return false;
  const [a, b] = [names?.playerId?.(askedKey) ?? null, names?.playerId?.(readKey) ?? null];
  if (a !== null && b !== null) return a !== b;
  const [asked, read] = [askedKey.split(" "), readKey.split(" ")];
  if (asked.length === 1 && read.length > 1 && !read.includes(askedKey)) return true;
  return !samePersonName(askedKey, readKey);
}

/**
 * 판정된 행이 **실제로 말하는** 선수의 키. `verdict_player`는 물은 이름이라, 판정이 이름을 바로잡은 행에서는 다른 사람의 키다 — 그 키로 한국어 표기나
 * 소속을 찾으면 남의 것이 붙는다("Michael Keane"으로 물은 수아레스 보도를 재생하니 요약의 선수가 "마이클 킨"으로 바뀌었다).
 * 줄여 쓴 이름처럼 같은 사람이면 물은 키를 쓴다(표기·딜이 그 키에 쌓여 있다).
 * @param {string | null} askedKey `verdict_player` · @param {string | null} readName `verdict_player_name`
 */
export function subjectKey(askedKey, readName, names) {
  const readKey = normalizePlayer(readName ?? "");
  if (!askedKey || !readKey || askedKey === readKey) return askedKey || readKey || null;
  return !names?.isVerifiedPlayer?.(askedKey) || readsAnotherPlayer(askedKey, readKey, names) ? readKey : askedKey;
}

/** ⚠ 16자리 소문자 hex — `transfer_deal.deal_key`의 CHECK와 한 쌍이다. 영구 계약(관심이 이 딜의 id를 본다) */
export const dealKey = (normalized) => sha1Hex(normalized, 16);
