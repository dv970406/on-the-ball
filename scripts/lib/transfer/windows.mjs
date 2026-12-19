/**
 * 이적 창 일정(`windows.json`) 읽기 — 파생(`derive-deals.mjs`)과 판정 요청(`judge-prompt.mjs`)이 함께 쓴다.
 * 순수 모듈이다(다른 파이프라인 모듈을 import하지 않는다 — 판정과 파생 사이의 순환 import를 막는다). 잎 모듈인 `util.mjs`만 쓴다.
 */
import { DAY_MS, readJson } from "./util.mjs";

/**
 * 창 일정 — 리그별 일정을 **합친 기간**으로 돌려준다(개장 = 가장 먼저 여는 리그, 마감 = 가장 늦게 닫는 리그).
 * ⚠ 화면(`src/shared/config/transfer-window.ts`의 `span`)과 같은 규칙이다 — 같은 JSON을 읽는다.
 */
export function windowSpan(w) {
  const all = Object.values(w.leagues);
  const opensAt = all.reduce((a, b) => (Date.parse(b.opensAt) < Date.parse(a.opensAt) ? b : a)).opensAt;
  const closesAt = all.reduce((a, b) => (Date.parse(b.closesAt) > Date.parse(a.closesAt) ? b : a)).closesAt;
  return { key: w.key, label: w.label, opensAt, closesAt };
}

export function loadWindows() {
  const url = new URL("./windows.json", import.meta.url);
  const file = readJson(url);
  try {
    return file.windows.map(windowSpan);
  } catch (e) {
    throw new Error(`${url.pathname}를 읽지 못했습니다 — ${e instanceof Error ? e.message : String(e)}`);
  }
}

/** 아직 닫히지 않은 가장 이른 창 — 예측 회차(DB 트리거 `transfer_deal_prediction_open`)와 같은 판정. 공표된 일정이 없으면 `null` */
export function scheduledWindow(nowMs, windows = loadWindows()) {
  return windows.find((w) => nowMs < Date.parse(w.closesAt)) ?? null;
}

/** 창 키의 다음 순번 — 여름 다음은 이듬해 겨울, 겨울 다음은 같은 해 여름 */
function nextWindowKey(key) {
  const [year, season] = key.split("-");
  return season === "summer" ? `${Number(year) + 1}-winter` : `${year}-summer`;
}

/**
 * 지금 추적하는 창의 키 — 직전 창이 **마감된 순간부터** 다음 창이다(개장을 기다리지 않는다). 다음 창의 공식 일정이 아직 없어도 순번으로 키를 안다.
 * 수집 스크립트가 공식 일정이 아직 없는 창을 짚어 경고할 때 쓴다.
 * ⚠ 화면(`shared/config/transfer-window.ts`의 `trackedTransferWindow`)과 같은 판정이다.
 */
export function trackedWindowKey(nowMs, windows = loadWindows()) {
  const scheduled = scheduledWindow(nowMs, windows);
  if (scheduled) return scheduled.key;
  return windows.length ? nextWindowKey(windows.at(-1).key) : "";
}

/**
 * 보드 범위의 시작 — **직전 창의 마감 시각**. 마감 뒤에 쌓인 소식은 개장 전이어도 다음 창의 것이다. 마감된 창이 없으면 첫 창의 개장.
 * ⚠ 화면(`shared/config/transfer-window.ts`의 `boardScopeStartMs`)과 같은 판정이어야 한다 — 같은 JSON을 읽는다.
 */
export function boardScopeStartMs(nowMs, windows) {
  const closed = windows.filter((w) => Date.parse(w.closesAt) <= nowMs).at(-1);
  return Date.parse(closed ? closed.closesAt : windows[0].opensAt);
}

/**
 * 창이 마감된 뒤 이만큼은 **옛 범위로** 파생한다. 마감되자마자 범위를 옮기면 마감일에 오피셜이 난 딜이 후속 보도만으로 다시 파생되어
 * `settled_at`이 지워지고, 그 창의 예측 결과를 굳히기(`predictions.mjs` — 마감 + 유예 + 굳히기) 전에 성사가 불발로 바뀐다.
 * ⚠ 굳히기보다 넉넉히 길어야 한다 — 파생이 채점보다 먼저 돌아서 같은 시각이면 지워진 값이 굳는다(`test-transfer-predictions.mjs`가 대조한다).
 */
export const SCOPE_HANDOVER_MS = 14 * DAY_MS;

/** 파생이 읽는 보도의 하한 — 보드 범위의 시작과 같되 창이 바뀔 때 `SCOPE_HANDOVER_MS`만큼 늦게 옮긴다 */
export const derivationStartMs = (nowMs, windows) => boardScopeStartMs(nowMs - SCOPE_HANDOVER_MS, windows);
