"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { requireBrowserSupabase, toDbErrorMessage } from "@/shared/api";
import type { DealPrediction, MyPredictionEntry, PredictionScore } from "../model/types";
import { predictionKeys } from "./keys";
import { buildMyPredictionListQuery, buildMyPredictionsQuery, buildRankingQuery, buildScoreQuery, buildTallyQuery } from "./list-query";
import { buildDealPrediction, buildMyPredictionList, buildPredictionScore } from "./mappers";
import { applyPendingPicks } from "./pending-picks";

interface UseDealPredictionQueryArgs {
  dealId: number;
  userId: string | undefined;
  enabled?: boolean;
  /** 서버 프리페치 — ⚠ 서버가 **같은 사용자**로 그린 것만 넣는다(`useTransferDetail`) */
  initialData?: DealPrediction;
  /**
   * 서버가 그 데이터를 읽은 시각(ms, 기기 시계로 옮긴 값). ⚠ 빼면 뒤로가기가 되살린 옛 서버 페이로드가 신선한
   * 것으로 앉는다(`useCommentListQuery`와 같은 사고).
   */
  initialDataUpdatedAt?: number | (() => number | undefined);
  /** 서버가 **다른 사용자**로 그린 예측을 내 표를 지워 넘긴다(`withoutMyPredictions`) */
  placeholderData?: DealPrediction;
}

/**
 * 한 딜의 예측 — 회차별 집계(공개)와 내 표("내 행만"). 두 조회를 함께 보낸다(비로그인 키는 집계 하나만).
 * ⚠ 조립은 `buildTallyQuery`·`buildMyPredictionsQuery`·`buildDealPrediction`이 단독으로 소유한다 — SSR이 같은 함수를 부른다.
 * ⚠ 받은 결과에 **아직 끝나지 않은(또는 이 조회 뒤 커밋된) 내 표**를 입혀서 돌려준다(`applyPendingPicks`) — 표가 날아가는
 *   동안의 조회가 방금 누른 표를 되돌리지 않게.
 */
export function useDealPredictionQuery({
  dealId,
  userId,
  enabled = true,
  initialData,
  initialDataUpdatedAt,
  placeholderData,
}: UseDealPredictionQueryArgs) {
  const queryClient = useQueryClient();
  return useQuery<DealPrediction, Error>({
    initialData,
    initialDataUpdatedAt,
    placeholderData,
    queryKey: predictionKeys.deal(dealId, userId),
    queryFn: async () => {
      const supabase = await requireBrowserSupabase();
      // ⚠ 단조 시계 — 이 뒤에 커밋된 표는 응답에 빠져 있을 수 있다(`applyPendingPicks`)
      const startedAt = performance.now();
      const [tally, mine] = await Promise.all([
        buildTallyQuery(supabase, dealId),
        // 비로그인 키(`userId` 없음)는 내 표를 묻지 않는다 — 정책상 늘 빈 배열이다(SSR도 같은 판정으로 접는다)
        buildMyPredictionsQuery(supabase, dealId, userId !== undefined),
      ]);
      const error = tally.error ?? mine.error;
      if (error) {
        console.error("[prediction] 딜 예측 조회 실패:", error);
        throw new Error(toDbErrorMessage(error));
      }
      return applyPendingPicks(buildDealPrediction(tally.data ?? [], mine.data ?? []), queryClient, dealId, userId, startedAt);
    },
    enabled: enabled && Number.isSafeInteger(dealId) && dealId > 0,
  });
}

/**
 * 내 예측 목록 — 최근에 고른 것부터.
 * ⚠ `userId`는 쿼리 키를 가르고 조회를 연다 — 조건으로 쓰지 않는다(정책이 "내 행만"이다). 없으면 조회하지 않는다.
 */
export function useMyPredictionsQuery(userId: string | undefined) {
  return useQuery<MyPredictionEntry[], Error>({
    queryKey: predictionKeys.mine(userId ?? ""),
    queryFn: async () => {
      const supabase = await requireBrowserSupabase();
      const { data, error } = await buildMyPredictionListQuery(supabase);
      if (error) {
        console.error("[prediction] 내 예측 목록 조회 실패:", error);
        throw new Error(toDbErrorMessage(error));
      }
      return buildMyPredictionList(data ?? []);
    },
    enabled: Boolean(userId),
  });
}

interface UseRankingQueryArgs {
  /** 서버 프리페치 — 랭킹은 "나"와 무관해 사용자 대조 없이 그대로 넣는다 */
  initialData?: PredictionScore[];
  initialDataUpdatedAt?: number | (() => number | undefined);
}

/** 예측 랭킹 상위 `RANKING_LIMIT`줄(공개) */
export function useRankingQuery({ initialData, initialDataUpdatedAt }: UseRankingQueryArgs = {}) {
  return useQuery<PredictionScore[], Error>({
    initialData,
    initialDataUpdatedAt,
    queryKey: predictionKeys.ranking(),
    queryFn: async () => {
      const supabase = await requireBrowserSupabase();
      const { data, error } = await buildRankingQuery(supabase);
      if (error) {
        console.error("[prediction] 랭킹 조회 실패:", error);
        throw new Error(toDbErrorMessage(error));
      }
      return (data ?? []).map(buildPredictionScore);
    },
  });
}

interface UseMyScoreQueryOptions {
  /**
   * 서버가 미리 조회한 **이 `userId`의** 점수 — `null`은 "채점된 표가 없다", `undefined`는 "프리페치 안 함(또는 실패)"이다.
   * ⚠ 서버가 본 사용자와 `userId`가 같을 때만 넘긴다 — 키가 `userId`로 스코프돼 다른 사람의 키에 앉으면 남의 점수가 보인다.
   */
  initialData?: PredictionScore | null;
  initialDataUpdatedAt?: number | (() => number | undefined);
}

/**
 * 한 사람의 점수 — 채점된 표가 없으면 `null`이다.
 * ⚠ `userId`를 인자로 받는다 — 세션을 아는 상위 레이어가 넘긴다(`useProfileQuery`와 같은 형태). 없으면 조회하지 않는다.
 */
export function useMyScoreQuery(
  userId: string | undefined,
  { initialData, initialDataUpdatedAt }: UseMyScoreQueryOptions = {},
) {
  return useQuery<PredictionScore | null, Error>({
    // ⚠ `userId`가 없으면 키가 `score("")`라 거기에 시드하지 않는다
    initialData: userId ? initialData : undefined,
    initialDataUpdatedAt,
    queryKey: predictionKeys.score(userId ?? ""),
    queryFn: async () => {
      const supabase = await requireBrowserSupabase();
      // `enabled`가 막아 여기에는 늘 값이 있다 — 타입만 좁힌다
      const { data, error } = await buildScoreQuery(supabase, userId ?? "");
      if (error) {
        console.error("[prediction] 점수 조회 실패:", error);
        throw new Error(toDbErrorMessage(error));
      }
      return data ? buildPredictionScore(data) : null;
    },
    enabled: Boolean(userId),
  });
}
