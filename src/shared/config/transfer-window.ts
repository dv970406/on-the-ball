import windowsJson from "../../../scripts/lib/transfer/windows.json";

/** 한 리그의 창 — UTC ISO */
interface LeagueWindow {
  opensAt: string;
  closesAt: string;
}

/**
 * 이적 창 하나 — 5대 리그 일정을 합친 **기간**이다.
 * `opensAt`은 가장 먼저 여는 리그, `closesAt`은 가장 늦게 닫는 리그의 시각이다.
 */
export interface TransferWindow {
  key: string;
  label: string;
  opensAt: string;
  closesAt: string;
}

/** 리그별 일정 → 합친 기간. ⚠ 파생(`derive-deals.mjs`의 `loadWindows`)과 같은 규칙이다 */
function span(leagues: Record<string, LeagueWindow>): { opensAt: string; closesAt: string } {
  const all = Object.values(leagues);
  const earliest = all.reduce((a, b) => (Date.parse(b.opensAt) < Date.parse(a.opensAt) ? b : a));
  const latest = all.reduce((a, b) => (Date.parse(b.closesAt) > Date.parse(a.closesAt) ? b : a));
  return { opensAt: earliest.opensAt, closesAt: latest.closesAt };
}

/**
 * 이적 창 일정의 **단일 소스는 `scripts/lib/transfer/windows.json`**이다.
 *
 * ⚠ 파이프라인(`scripts/*.mjs`)은 이 TS를 import할 수 없어(Node가 TS를 그대로 읽지 못한다) JSON이
 *   원본이고 이 파일이 그것을 그대로 읽는다 — 창 일정을 스크립트와 화면이 다른 값으로 보는 사고를
 *   막는다(`team-names-ko.json`·`club-presets.json`과 같은 형태). **리그가 공식으로 공표한 일정만** 사람이 적는다.
 * ⚠ **시간순으로 정렬돼 있어야 한다.** 이 모듈은 재정렬하지 않는다 — JSON 자체가 계약이다.
 */
const TRANSFER_WINDOWS: readonly TransferWindow[] = windowsJson.windows.map((w) => ({
  key: w.key,
  label: w.label,
  ...span(w.leagues),
}));

/** 보드가 추적하는 창 — 공식 일정이 공표되기 전이면 이름만 있다(`opensAt`·`closesAt`이 `null`) */
export type TrackedTransferWindow = Pick<TransferWindow, "key" | "label"> &
  ({ opensAt: string; closesAt: string } | { opensAt: null; closesAt: null });

/** 일정표 마지막 창의 다음 창 — 순번으로 이름만 안다(여름 다음은 이듬해 겨울, 겨울 다음은 같은 해 여름) */
function unscheduledNextWindow(): TrackedTransferWindow {
  const [year, season] = TRANSFER_WINDOWS[TRANSFER_WINDOWS.length - 1].key.split("-");
  const next = season === "summer" ? { year: Number(year) + 1, season: "winter", ko: "겨울" } : { year, season: "summer", ko: "여름" };
  return { key: `${next.year}-${next.season}`, label: `${next.year} ${next.ko}`, opensAt: null, closesAt: null };
}

/**
 * 보드가 추적하는 창 — 직전 창이 **마감된 순간부터** 다음 창이다(개장을 기다리지 않는다). 예측의 회차(`predictionRound`)와 같은 창이다.
 *
 * ⚠ 다음 창의 공식 일정이 없으면 이름만 돌려준다 — 날짜를 지어내지 않는다(`windows.json`은 공식 공표분만 담는다).
 */
export function trackedTransferWindow(nowMs: number): TrackedTransferWindow {
  return predictionRound(nowMs) ?? unscheduledNextWindow();
}

/** 카운트다운 하나 — 라벨과 그 시각(UTC ISO) */
export interface WindowCountdown {
  label: "개장까지" | "마감까지";
  at: string;
}

/**
 * 추적하는 창의 카운트다운 — 열리기 전이면 개장(가장 먼저 여는 리그)까지, 열려 있으면 마감(가장 늦게 닫는 리그)까지.
 * 공식 일정이 없는 창이면 `null`이다.
 */
export function transferWindowCountdown(nowMs: number): WindowCountdown | null {
  const { opensAt, closesAt } = trackedTransferWindow(nowMs);
  if (opensAt === null) return null;
  return nowMs < Date.parse(opensAt) ? { label: "개장까지", at: opensAt } : { label: "마감까지", at: closesAt };
}

/**
 * 보드에 실을 딜의 하한 시각(ms) — **직전 창의 마감**. 마감 뒤에 쌓인 소식은 개장 전이어도 다음 창의 것이다.
 * 마감된 창이 없으면 첫 창의 개장이다. ⚠ 파생(`windows.mjs`의 `boardScopeStartMs`)과 같은 판정이다.
 */
export function boardScopeStartMs(nowMs: number): number {
  const closed = TRANSFER_WINDOWS.filter((w) => Date.parse(w.closesAt) <= nowMs).at(-1);
  return Date.parse(closed ? closed.closesAt : TRANSFER_WINDOWS[0].opensAt);
}

/**
 * 보드 범위 시작(ISO, **분 단위로 내린 값**) — 쿼리 키와 조회 조건이 같은 문자열을 본다.
 * 보드와 구단 화면이 같은 키로 캐시를 함께 쓰므로 두 page가 이 함수 하나로 만든다.
 * ⚠ ms 시각이 URL에 실리면 익명 Data Cache가 매번 미스다(`server-data.md` — 지금 값은 분 단위인 창 마감 시각이라 내릴 것이 없지만 이 함수가 그 규약을 진다).
 */
export function boardScopeStartIso(nowMs: number): string {
  return new Date(Math.floor(boardScopeStartMs(nowMs) / 60_000) * 60_000).toISOString();
}

/**
 * 예측의 회차 — `closesAt > now`인 **가장 이른** 창(창이 열려 있으면 그 창, 창 사이에는 다음 창). 다음 창 일정이
 * 아직 없으면 `null`이다(그동안은 예측을 받지 않는다 — 시즌마다 사람이 `windows.json`을 갱신한다).
 *
 * ⚠ **DB 트리거(`transfer_deal_prediction_open`)와 같은 판정이다** — 표의 회차는 DB가 정하고, 화면은 이 값으로
 *   "어느 창의 예측인가"를 그리고 낙관적 갱신의 자리를 고른다. 마감 순간의 1초 차이로 갈려도 저장값은 DB의 것이고
 *   다음 조회가 맞춘다.
 */
export function predictionRound(nowMs: number): TransferWindow | null {
  return TRANSFER_WINDOWS.find((w) => nowMs < Date.parse(w.closesAt)) ?? null;
}

/** 창 키(`2027-winter`)로 창을 찾는다 — 지난 회차의 이름을 그릴 때. 일정에서 빠진 키면 `null` */
export function transferWindowByKey(key: string): TransferWindow | null {
  return TRANSFER_WINDOWS.find((w) => w.key === key) ?? null;
}
