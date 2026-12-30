/**
 * 판정 요청을 배치(Message Batches)로 묻는다 — 단가가 동기 호출의 **절반**이고 지시문 캐시도 그대로 읽는다. 정기 실행은 사람이 기다리지 않으므로
 * 몇 분 늦게 와도 된다.
 *
 * ⚠ **배치는 지름길일 뿐이다** — 만들지 못했거나, 기다리는 시간 안에 끝나지 않았거나, 실패한 요청은 돌려주지 않는다. 호출부(`runJudgements`)가 그 보도를
 *   동기 호출로 묻는다. 실패의 뜻(인증·한도·일시 실패)도 그쪽 한 곳에서만 가린다.
 */

/** 배치를 기다리는 상한 — 실측(200~320건)은 1~3분에 끝난다. 넘기면 취소하고 끝난 것만 받는다 */
export const BATCH_WAIT_MS = 5 * 60_000;
/** 취소한 배치가 닫히기를 기다리는 상한 — 닫히기 전에는 끝난 결과도 받을 수 없다 */
const BATCH_CANCEL_WAIT_MS = 60_000;
const BATCH_POLL_MS = 10_000;
/** 이보다 적으면 동기로 묻는다 — 아끼는 돈보다 기다리는 시간이 크다 */
export const BATCH_MIN = 3;

const sleepMs = (ms) => new Promise((done) => setTimeout(done, ms));

/**
 * @param {{ messages: { batches: object } }} api
 * @param {{ id: number | string, params: object }[]} requests
 * @param {{ waitMs?: number, sleep?: (ms: number) => Promise<void>, now?: () => number }} [opts]
 * @returns {Promise<{ messages: Map<string, object>, warnings: string[] }>} 끝난 요청의 응답(요청 id → Message)
 */
export async function askInBatch(api, requests, { waitMs = BATCH_WAIT_MS, sleep = sleepMs, now = Date.now } = {}) {
  const out = { messages: new Map(), warnings: [] };
  const batches = api.messages.batches;
  // 상태 조회가 한 번 실패했다고 배치를 버리지 않는다 — 끝난 답까지 잃고 전부 다시 묻는다. 상한 안에서 계속 기다린다
  const closed = async (id, limitMs) => {
    const begun = now();
    for (;;) {
      const b = await batches.retrieve(id).catch((e) => {
        if (now() - begun >= limitMs) throw e;
        return null;
      });
      if (b?.processing_status === "ended") return true;
      if (now() - begun >= limitMs) return false;
      await sleep(BATCH_POLL_MS);
    }
  };
  let id = null;
  try {
    ({ id } = await batches.create({ requests: requests.map((r) => ({ custom_id: String(r.id), params: r.params })) }, { maxRetries: 0 })); // SDK가 다시 보내면 배치가 둘 생겨 두 번 과금될 수 있다
    if (!(await closed(id, waitMs))) {
      out.warnings.push(`판정 배치가 ${Math.round(waitMs / 1000)}초 안에 끝나지 않아 취소했다 — 끝난 것만 쓰고 나머지는 하나씩 묻는다`);
      await batches.cancel(id);
      if (!(await closed(id, BATCH_CANCEL_WAIT_MS))) return out;
    }
    for await (const r of await batches.results(id)) {
      if (r.result.type === "succeeded") out.messages.set(r.custom_id, r.result.message);
    }
  } catch (e) {
    out.warnings.push(`판정 배치 실패 — 하나씩 묻는다: ${e instanceof Error ? e.message.slice(0, 160) : String(e)}`);
    // 우리가 더 기다리지 않을 배치를 남겨 두면 결과를 쓰지도 않고 과금된다
    if (id) await batches.cancel(id).catch(() => {});
  }
  return out;
}
