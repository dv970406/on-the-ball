// ⚠ "use client" 모듈 포함 — 서버에서는 model/types·api/mappers·api/list-query를 직접 import한다.
export type { DealPrediction, PickMutationVariables, PredictionScore, PredictionTally } from "./model/types";
export { predictionKeys } from "./api/keys";
// 랭킹이 보여 주는 줄 수 — 화면이 "몇 명까지"를 같은 값으로 말한다
export { RANKING_LIMIT } from "./api/mappers";
// 결과가 다른 사용자로 그려졌을 때의 자리 표시(내 표만 지운다) — `useTransferDetail`
export { withoutMyPredictions } from "./api/mappers";
export { useDealPredictionQuery, useMyPredictionsQuery, useMyScoreQuery, useRankingQuery } from "./api/queries";
// 커밋된 내 표를 기억해 그보다 먼저 시작한 조회에 다시 입힌다 — 예측 훅의 `onSuccess`가 부른다
export { recordSettledPick } from "./api/pending-picks";
// 집계 읽기·낙관적 갱신이 **같은 계산**을 쓴다
export {
  applyPick,
  latestVotedRound,
  myPickOf,
  tallyOf,
  yesShare,
} from "./lib/tally";
