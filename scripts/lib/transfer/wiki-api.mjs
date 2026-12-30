/**
 * 위키미디어 API 한 번 부르기 — 위키데이터(`wikidata.mjs`)와 영어 위키백과(`wikipedia.mjs`)가 함께 쓴다.
 *
 * ⚠ 위키미디어 API 정책상 **연락처를 담은 User-Agent가 필수**다(없으면 차단될 수 있다).
 */
export const WIKIDATA_API = "https://www.wikidata.org/w/api.php";
export const ENWIKI_API = "https://en.wikipedia.org/w/api.php";
const USER_AGENT = "on-the-ball-transfer-sync/1.0 (https://github.com/dv970406/on-the-ball)";
const TIMEOUT_MS = 10_000;
/** 항목·문서를 묶어 받는 요청의 시간 상한 — 이름 하나짜리 요청보다 응답이 크다 */
export const BATCH_TIMEOUT_MS = 20_000;
/** 한 요청에 실을 항목·문서 수 — API 상한(50) */
export const WIKI_BATCH = 50;

/** 요청 한도(429)에 걸렸을 때 기다려 줄 상한 — 서버가 더 오래 기다리라면 이번에는 실패로 두고 다음 실행이 찾는다 */
const RETRY_AFTER_MAX_MS = 30_000;
const sleepMs = (ms) => new Promise((done) => setTimeout(done, ms));

export async function getWikiJson(api, params, fetchImpl, timeoutMs = TIMEOUT_MS, sleep = sleepMs) {
  const ask = () => fetchImpl(`${api}?${new URLSearchParams({ format: "json", ...params })}`, { headers: { "User-Agent": USER_AGENT }, signal: AbortSignal.timeout(timeoutMs) });
  let res = await ask();
  // 한도(연락처 있는 UA는 분당 200회)는 잠깐이면 풀린다 — 서버가 말한 시간(`Retry-After`)을 지켜 한 번만 더 묻는다
  const waitMs = res.status === 429 ? Number(res.headers?.get("retry-after")) * 1000 : 0;
  if (waitMs > 0 && waitMs <= RETRY_AFTER_MAX_MS) {
    await sleep(waitMs);
    res = await ask();
  }
  if (!res.ok) throw new Error(`${api === ENWIKI_API ? "위키백과" : "위키데이터"} ${res.status}`);
  const body = await res.json();
  // 오류도 200으로 온다 — 빈 결과로 읽으면 "없다"로 저장돼 맞는 값을 지운다
  if (body?.error) throw Object.assign(new Error(`${api === ENWIKI_API ? "위키백과" : "위키데이터"} 응답 오류: ${body.error.code ?? "알 수 없음"}`), { code: body.error.code, entityId: body.error.id });
  return body;
}

/**
 * 묶음마다 `fetchPart`를 부른다. 실패한 묶음은 그 원소들을 `failed`에 담는다 — 호출부가 거기에 기댄 이름만 실패로 돌린다.
 * ⚠ 묶음 하나가 실패하면 그 묶음에 든 **무관한 이름들까지** 함께 실패한다 — 잠깐의 끊김이면 다시 받아 메운다. 다시 받기는 **호출당 한 번**뿐이다
 *   (장애 중이면 묶음마다 시간 상한을 두 번씩 기다리게 된다).
 * @template T
 * @param {string[]} keys
 * @param {(part: string[]) => Promise<T>} fetchPart
 * @param {(got: T, part: string[]) => void} take
 * @returns {Promise<Map<string, Error>>} 실패한 원소 → 오류
 */
export async function inWikiBatches(keys, fetchPart, take) {
  const failed = new Map();
  const unique = [...new Set(keys)];
  let retryLeft = 1;
  for (let i = 0; i < unique.length; i += WIKI_BATCH) {
    const part = unique.slice(i, i + WIKI_BATCH);
    let err = null;
    for (let done = false; !done; ) {
      try {
        take(await fetchPart(part), part);
        err = null;
        done = true;
      } catch (e) {
        err = e instanceof Error ? e : new Error(String(e));
        done = retryLeft === 0;
        retryLeft = 0;
      }
    }
    if (err) for (const k of part) failed.set(k, err);
  }
  return failed;
}
