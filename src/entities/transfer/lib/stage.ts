import type { TransferGroupKey, TransferStage, TransferStatus } from "../model/types";

/**
 * 단계 → 보드 구간. `Record`라 enum에 값이 늘면 누락이 컴파일 에러로 드러난다.
 * ⚠ `unknown`은 `null`이다 — 딜에는 애초에 들어오지 않는다(DB CHECK). `never`로 막지 않는
 *   이유는 `model/types.ts`의 `TransferStage` 주석에. 호출부(`groupDeals`)가 `null`을 거른다.
 */
export const STAGE_GROUP: Record<TransferStage, TransferGroupKey | null> = {
  official: "official",
  here_we_go: "hwg",
  medical: "prog",
  personal_terms: "prog",
  agreement: "prog",
  offer: "prog",
  talks: "prog",
  rumour: "rumor",
  collapsed: "dead",
  denied: "dead",
  unknown: null,
};

/** 구간의 화면 순서 — 고정이다. 보드의 구간 탭과 구단·날짜 화면의 구역이 같은 배열을 돈다 */
export const GROUP_ORDER = [
  "official",
  "hwg",
  "prog",
  "rumor",
  "dead",
] as const satisfies readonly TransferGroupKey[];

/** ⚠ **타입 별칭만 선언하면 아무것도 검사하지 못한다** — 실제 값에 할당해야 컴파일러가 대조한다 */
const _GROUPS_EXHAUSTIVE: Exclude<TransferGroupKey, (typeof GROUP_ORDER)[number]> extends never
  ? true
  : never = true;

/**
 * URL `?stage=` → 구간 탭. 모르는 값·없음은 `null`(= 전체)이다.
 * ⚠ 모르는 값에 404를 내지 않는다 — 리그·정렬과 같은 쪽이다(`parseTransferLeague` 주석). 링크는 `GROUP_ORDER`의 값만 만든다.
 */
export function parseTransferStage(value: string | null | undefined): TransferGroupKey | null {
  return (GROUP_ORDER as readonly string[]).includes(value ?? "") ? (value as TransferGroupKey) : null;
}

/**
 * 구간에 드는 단계 전부 — 조회 조건(`in`)에 싣는 자리용이다. 화면의 구간 판정(`STAGE_GROUP`)과 같은 표에서 나온다 —
 * 조건을 따로 적으면 탭의 건수와 목록이 갈린다.
 */
export function stagesOfGroup(key: TransferGroupKey): TransferStage[] {
  return (Object.keys(STAGE_GROUP) as TransferStage[]).filter((stage) => STAGE_GROUP[stage] === key);
}

export const GROUP_LABEL: Record<TransferGroupKey, string> = {
  official: "오피셜",
  hwg: "합의 완료",
  prog: "진행 중",
  rumor: "루머",
  dead: "결렬·부인",
};

/**
 * 단계 → 상태 뱃지 톤. `합의 임박`(medical·personal_terms·agreement)과 `협상 중`(offer·talks)이
 * 여러 단계를 한 톤으로 접는다 — 화면이 단계 9개를 구분해 보여줄 이유가 없다.
 */
export const STAGE_STATUS: Record<TransferStage, TransferStatus | null> = {
  official: "official",
  here_we_go: "hwg",
  medical: "imminent",
  personal_terms: "imminent",
  agreement: "imminent",
  offer: "talks",
  talks: "talks",
  rumour: "rumor",
  collapsed: "dead",
  denied: "denied",
  unknown: null,
};

/** 상태 뱃지 라벨 */
export const STATUS_LABEL: Record<TransferStatus, string> = {
  official: "오피셜",
  hwg: "합의 완료",
  imminent: "합의 임박",
  talks: "협상 중",
  rumor: "루머",
  dead: "결렬",
  denied: "부인",
};

/**
 * 죽은 딜인가(결렬·부인) — 목록 행의 회색 변형·경로의 표시 원·취소선이 전부 이 판정을 본다.
 * ⚠ `STAGE_GROUP[stage] === "dead"`를 호출부가 각자 적지 않는다 — 판정이 갈리면 행은 회색인데
 *   뱃지는 협상 중인 조합이 생긴다. 결렬과 부인의 구분은 `stage === "denied"` 하나다(뱃지·경로 아이콘·sr 텍스트가 같은 판정을 쓴다).
 */
export function isDeadStage(stage: TransferStage): boolean {
  return STAGE_GROUP[stage] === "dead";
}

/** 죽은 단계 전부 — 조회 조건(`not.in`)에 싣는 자리용이다. 판정은 `isDeadStage`와 같은 `STAGE_GROUP`에서 나온다 */
export const DEAD_STAGES = (Object.keys(STAGE_GROUP) as TransferStage[]).filter(isDeadStage);

/**
 * 결과가 나온 딜인가(합의 완료·오피셜) — 성사 예측 카드가 이때 투표를 닫는다.
 * ⚠ DB의 `settled_at` CHECK(`transfer_deal_settled_stage`)·예측 트리거가 투표를 막는 단계와 같은 판정이다 — 단계를 더하면 함께 고친다.
 */
export function isSettledStage(stage: TransferStage): boolean {
  return stage === "here_we_go" || stage === "official";
}
