"use client";

import { useMemo } from "react";
import { serverUpdatedAt } from "@/shared/lib";
import { useQueryScope } from "@/entities/session";
import {
  type TransferClub,
  type TransferDealListItem,
  splitClubDeals,
  useTransferClubListQuery,
  useSeededDealListQuery,
} from "@/entities/transfer";

interface UseClubBoardArgs {
  code: string;
  initialClubs?: TransferClub[];
  initialDeals?: TransferDealListItem[];
  initialUserId?: string;
  scopeStartIso: string;
  /** 서버가 데이터를 읽은 시각 — 뒤로가기가 되살린 옛 페이로드를 stale로 보게 한다 */
  serverNowMs?: number;
}

/**
 * 구단 화면의 조회와 구역 나누기.
 *
 * 딜은 **이 구단이 걸린 것만** 받는다(`clubCode` — `buildClubDealsQuery`·`transferKeys.clubDeals`). 보드 목록을 통째로 받아 고르면
 * 무관한 딜 수백 건이 이 화면의 HTML에 실린다 — 동적 라우트라 보드에서 건너와도 서버가 새로 그려 내려보내므로 보드 캐시가 그 무게를
 * 덜어 주지 못한다. 어느 구역에 서는지는 받은 뒤 화면이 가른다(`splitClubDeals`).
 * ⚠ 세션 규약도 보드(`useTransferBoard`)와 같다 — 복원 전에는 서버가 본 사용자로 키를 잡고, 서버가 다른 사용자로 그린 목록은
 *   관심 표시를 지운 사본을 자리 표시로만 쓴다(`server-data.md` 서버 프리페치 절). 두 화면뿐이라 공용 훅으로 묶지 않는다
 *   (`code-quality.md` — 보드는 응원 구단·필터까지 같은 훅에서 얽혀 형태가 같지 않다).
 * ⚠ 구단 목록은 "나"와 무관하다 — 서버가 익명으로 받은 것을 그대로 넣는다.
 */
export function useClubBoard({
  code,
  initialClubs,
  initialDeals,
  initialUserId,
  scopeStartIso,
  serverNowMs,
}: UseClubBoardArgs) {
  const { status: sessionStatus, userId, ownsPrefetch } = useQueryScope(initialUserId);
  const initialDataUpdatedAt = serverUpdatedAt(serverNowMs);

  const clubsQuery = useTransferClubListQuery({ initialData: initialClubs, initialDataUpdatedAt });

  const dealsQuery = useSeededDealListQuery({
    userId,
    scopeStartIso,
    clubCode: code,
    sessionRestored: sessionStatus !== "loading",
    ownsPrefetch,
    initialDeals,
    initialDataUpdatedAt: serverUpdatedAt(serverNowMs),
  });

  const club = clubsQuery.data?.find((c) => c.code === code) ?? null;
  // 같은 리그의 다른 구단 — 구단 화면끼리 잇는 링크(크롤러가 구단 화면을 찾는 길이기도 하다)
  const league = club?.league ?? null;
  const leagueClubs = useMemo(
    () => (league ? (clubsQuery.data ?? []).filter((c) => c.league === league && c.code !== code) : []),
    [clubsQuery.data, league, code],
  );
  const groups = useMemo(
    () => (dealsQuery.data ? splitClubDeals(dealsQuery.data, code) : undefined),
    [dealsQuery.data, code],
  );

  return {
    clubs: {
      club,
      leagueClubs,
      isLoading: clubsQuery.isPending,
      error: clubsQuery.data ? null : clubsQuery.error,
      refetch: clubsQuery.refetch,
    },
    deals: {
      groups,
      isLoading: dealsQuery.isPending || (initialDeals === undefined && sessionStatus === "loading"),
      isPlaceholderData: dealsQuery.isPlaceholderData,
      error: dealsQuery.error,
      hasData: dealsQuery.data !== undefined,
      refetch: dealsQuery.refetch,
    },
  };
}
