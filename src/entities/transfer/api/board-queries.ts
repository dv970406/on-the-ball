"use client";

import { useMemo } from "react";
import { keepPreviousData, useInfiniteQuery, useQuery, type InfiniteData } from "@tanstack/react-query";
import { SIGN_IN_REQUIRED_MESSAGE, requireBrowserSupabase, toDbErrorMessage } from "@/shared/api";
import type {
  TransferBoardClub,
  TransferBoardFilter,
  TransferBoardStats,
  TransferDealListItem,
  TransferLeague,
  TransferMyDeal,
} from "../model/types";
import { transferKeys } from "./keys";
import {
  buildBoardDealsQuery,
  buildMyDealsQuery,
  buildWatchedDealsQuery,
  queryBoardClubs,
  queryBoardStats,
  querySpotlightDeals,
} from "./list-query";
import {
  TRANSFER_BOARD_PAGE,
  boardPageDeals,
  boardPageHasMore,
  buildBoardStats,
  buildDealListItem,
  buildMyDeal,
  withoutWatches,
} from "./mappers";

/** 서버 프리페치의 신선도 — `queries.ts`의 같은 이름과 같은 뜻이다(`initialDataUpdatedAt`을 빼지 않는다) */
interface PrefetchFreshness {
  initialDataUpdatedAt?: () => number | undefined;
}

/** 장으로 나뉜 딜 — 한 장은 화면에 그릴 딜 + 다음 장이 있는지 알려 주는 덤 한 건이다(`boardPageDeals`) */
type BoardDealPages = InfiniteData<TransferDealListItem[], number>;

const firstPageOf = (deals: TransferDealListItem[]): BoardDealPages => ({ pages: [deals], pageParams: [0] });

/**
 * 받아 둔 목록을 쥐고 있는 시간 — 딜 상세를 읽고 돌아왔을 때 **내려가 있던 자리까지의 장**이 남아 있어야 스크롤 자리가 복원된다
 * (기본값 5분이면 긴 글을 읽고 돌아온 보드가 첫 장만 남아 맨 위로 당겨진다). 한 조건의 목록이 수십 KB라 오래 쥐어도 부담이 작다.
 */
const BOARD_DEALS_GC_MS = 30 * 60 * 1000;

interface UseBoardDealsQueryArgs extends PrefetchFreshness {
  userId: string | undefined;
  scopeStartIso: string;
  filter: TransferBoardFilter;
  /** 세션 복원이 끝났는가 — 프리페치가 없으면 끝난 뒤에 연다 */
  sessionRestored: boolean;
  /** 서버가 본 사용자와 지금 사용자가 같은가(`useQueryScope`) */
  ownsPrefetch: boolean;
  /** 서버가 보드를 프리페치했는가 — 했으면 키의 사용자가 이미 서버와 맞아 복원을 기다리지 않는다 */
  prefetched: boolean;
  /** 서버가 받은 첫 장 — ⚠ **이 조건(`filter`)으로 받은 것일 때만** 넘긴다(호출부가 `boardFilterKey`로 견준다) */
  firstPage?: TransferDealListItem[];
}

/**
 * 보드의 딜 목록 — **조건을 서버가 걸고 `TRANSFER_BOARD_PAGE`건씩 이어 받는다.** 화면은 목록 끝에 닿을 때 `fetchNextPage`를 부른다.
 *
 * - `deals`: 받은 장을 이어 붙인 목록(덤 한 건은 뺀다). 장 사이에 새 보도가 끼어들면 같은 딜이 두 장에 실릴 수 있어 **id로 한 번만** 싣는다.
 * - 조건이 바뀌는 동안에는 이전 조건의 목록을 그대로 보인다(`isPlaceholderData` — 화면이 흐리게 둔다). 비우면 탭을 누를 때마다
 *   목록이 스켈레톤으로 바뀌었다 돌아온다.
 *
 * ⚠ **세션이 확정되기 전에는 부르지 않는다**(프리페치가 없을 때) — 키가 userId로 스코프돼 있어 복원 중에 `undefined`로 조회하면
 *   세션이 선 뒤 목록이 통째로 다시 받아진다. 프리페치가 있으면 연다(서버가 준 userId로 키가 이미 맞다).
 * ⚠ 서버가 **다른 사용자**로 읽은 첫 장은 캐시에 넣지 않고 관심 표시를 지운 사본을 자리 표시로만 쓴다(`server-data.md` 서버 프리페치 절).
 * ⚠ 다시 받을 때는 받아 둔 장을 **앞에서부터 차례로** 다시 받는다(TanStack의 무한 조회) — 많이 내려 둔 목록일수록 요청이 는다.
 *   관심 토글이 이 조회를 다시 받게 하지 않는 이유다(`useToggleTransferWatch` — 관심 필터가 켜진 목록만 예외).
 */
export function useBoardDealsQuery({
  userId,
  scopeStartIso,
  filter,
  sessionRestored,
  ownsPrefetch,
  prefetched,
  firstPage,
  initialDataUpdatedAt,
}: UseBoardDealsQueryArgs) {
  const seed = useMemo(() => {
    if (!firstPage) return { initial: undefined, placeholder: undefined };
    return ownsPrefetch
      ? { initial: firstPageOf(firstPage), placeholder: undefined }
      : { initial: undefined, placeholder: firstPageOf(withoutWatches(firstPage)) };
  }, [firstPage, ownsPrefetch]);

  const query = useInfiniteQuery<TransferDealListItem[], Error, BoardDealPages, readonly unknown[], number>({
    queryKey: transferKeys.boardDeals(userId, scopeStartIso, filter),
    initialData: seed.initial,
    initialDataUpdatedAt,
    placeholderData: seed.placeholder ?? keepPreviousData,
    gcTime: BOARD_DEALS_GC_MS,
    initialPageParam: 0,
    getNextPageParam: (lastPage, _pages, lastFrom) =>
      boardPageHasMore(lastPage) ? lastFrom + TRANSFER_BOARD_PAGE : undefined,
    queryFn: async ({ pageParam }) => {
      // 비로그인의 관심 필터는 정책상 늘 빈 응답이다("내 행만") — 요청 없이 같은 모양의 빈 장을 돌려준다(`data-and-state.md`).
      // 판정 근거는 키의 사용자다(SSR 페이지는 세션 쿠키로 같은 판정을 한다)
      if (filter.watch && !userId) return [];
      const supabase = await requireBrowserSupabase();
      // ⚠ 조립은 `buildBoardDealsQuery`가 단독으로 소유한다 — SSR 페이지가 같은 함수를 부른다
      const { data, error } = await buildBoardDealsQuery(supabase, scopeStartIso, filter, pageParam);
      if (error) {
        console.error("[transfer] 보드 목록 조회 실패:", error);
        throw new Error(toDbErrorMessage(error));
      }
      return (data ?? []).map((row) => buildDealListItem(row));
    },
    enabled: prefetched || sessionRestored,
  });

  const pages = query.data?.pages;
  const deals = useMemo(() => {
    if (!pages) return undefined;
    const seen = new Set<number>();
    return pages.flatMap((page) =>
      boardPageDeals(page).filter((deal) => {
        if (seen.has(deal.id)) return false;
        seen.add(deal.id);
        return true;
      }),
    );
  }, [pages]);

  return { ...query, deals };
}

interface UseBoardStatsQueryArgs extends PrefetchFreshness {
  userId: string | undefined;
  scopeStartIso: string;
  filter: TransferBoardFilter;
  enabled: boolean;
  /** 서버가 센 건수 — ⚠ 이 조건(구간 탭·정렬 제외)으로, **같은 사용자**로 센 것일 때만 넘긴다 */
  initialData?: TransferBoardStats;
}

/**
 * 보드의 건수 — 구간 탭마다의 딜 수 · 전체 · 임대 딜이 있는가. 조건은 **구간 탭을 뺀** 지금 필터라 탭을 바꿔도 다시 받지 않는다.
 * 조건이 바뀌는 동안에는 이전 건수를 그대로 둔다 — 탭 줄의 숫자가 사라졌다 돌아오면 줄의 폭이 흔들린다.
 */
export function useBoardStatsQuery({
  userId,
  scopeStartIso,
  filter,
  enabled,
  initialData,
  initialDataUpdatedAt,
}: UseBoardStatsQueryArgs) {
  return useQuery<TransferBoardStats, Error>({
    queryKey: transferKeys.boardStats(userId, scopeStartIso, filter),
    initialData,
    initialDataUpdatedAt,
    placeholderData: keepPreviousData,
    queryFn: async () => {
      // 비로그인의 관심 필터 — 목록과 같은 판정으로 요청 없이 빈 건수다
      if (filter.watch && !userId) return buildBoardStats([]);
      const supabase = await requireBrowserSupabase();
      try {
        return await queryBoardStats(supabase, scopeStartIso, filter);
      } catch (e) {
        console.error("[transfer] 보드 건수 조회 실패:", e);
        throw new Error(toDbErrorMessage(e));
      }
    },
    enabled,
  });
}

interface UseBoardClubsQueryArgs extends PrefetchFreshness {
  scopeStartIso: string;
  league: TransferLeague | null;
  /** 서버가 받은 칩 재료 — ⚠ 이 리그로 받은 것일 때만 넘긴다 */
  initialData?: TransferBoardClub[];
}

/**
 * 보드의 구단 칩 재료 — 그 리그의 딜에 걸린 구단과 딜 수. "나"와 무관해 키에 유저가 없고 세션 복원을 기다리지 않는다.
 * 리그가 바뀌는 동안에는 이전 리그의 칩을 그대로 둔다(칩 줄이 비었다 차면 목록이 위아래로 흔들린다).
 */
export function useBoardClubsQuery({ scopeStartIso, league, initialData, initialDataUpdatedAt }: UseBoardClubsQueryArgs) {
  return useQuery<TransferBoardClub[], Error>({
    queryKey: transferKeys.boardClubs(scopeStartIso, league),
    initialData,
    initialDataUpdatedAt,
    placeholderData: keepPreviousData,
    queryFn: async () => {
      const supabase = await requireBrowserSupabase();
      try {
        return await queryBoardClubs(supabase, scopeStartIso, league);
      } catch (e) {
        console.error("[transfer] 보드 구단 조회 실패:", e);
        throw new Error(toDbErrorMessage(e));
      }
    },
  });
}

interface UseSpotlightDealsQueryArgs extends PrefetchFreshness {
  userId: string | undefined;
  scopeStartIso: string;
  /** 창 시작 — 서버가 내려 준 값(`spotlightSinceIso`). 키가 서버와 같아야 캐시에 닿는다 */
  sinceIso: string;
  enabled: boolean;
  /** 서버 프리페치 — ⚠ 서버가 **같은 사용자**로 읽은 것만 넣는다(관심 표시가 실려 있다) */
  initialData?: TransferDealListItem[];
}

/** "지금 주목할 소식" — 최근 보도가 몰린 살아 있는 딜(`querySpotlightDeals`) */
export function useSpotlightDealsQuery({
  userId,
  scopeStartIso,
  sinceIso,
  enabled,
  initialData,
  initialDataUpdatedAt,
}: UseSpotlightDealsQueryArgs) {
  return useQuery<TransferDealListItem[], Error>({
    queryKey: transferKeys.spotlight(userId, scopeStartIso, sinceIso),
    initialData,
    initialDataUpdatedAt,
    queryFn: async () => {
      const supabase = await requireBrowserSupabase();
      try {
        return await querySpotlightDeals(supabase, scopeStartIso, sinceIso);
      } catch (e) {
        console.error("[transfer] 주목할 소식 조회 실패:", e);
        throw new Error(toDbErrorMessage(e));
      }
    },
    enabled,
  });
}

interface UseOwnDealsQueryArgs<T> extends PrefetchFreshness {
  /** 로그인 사용자 — 없으면 조회하지 않는다(비로그인에게는 담은 딜·응원 구단이 없어 응답이 정책상 늘 빈다) */
  userId: string | undefined;
  scopeStartIso: string;
  enabled?: boolean;
  /** 서버 프리페치 — ⚠ 서버가 **같은 사용자**로 읽은 것만 넣는다 */
  initialData?: T[];
}

/**
 * "내 소식" — 내가 담은 딜과 내 응원 구단이 걸린 딜(`buildMyDealsQuery`).
 * ⚠ 관심 토글·응원 구단 쓰기가 구성원을 바꾼다 — 두 뮤테이션이 이 키를 다시 받게 한다(`transferKeys.myDealsAll`).
 */
export function useMyDealsQuery({
  userId,
  scopeStartIso,
  enabled = true,
  initialData,
  initialDataUpdatedAt,
}: UseOwnDealsQueryArgs<TransferMyDeal>) {
  return useQuery<TransferMyDeal[], Error>({
    queryKey: transferKeys.myDeals(userId, scopeStartIso),
    initialData,
    initialDataUpdatedAt,
    queryFn: async () => {
      // ⚠ `!`를 쓰지 않는다 — 아래 `enabled`와 떨어져 있어 한쪽만 고치면 조용히 깨진다
      if (!userId) throw new Error(SIGN_IN_REQUIRED_MESSAGE);
      const supabase = await requireBrowserSupabase();
      const { data, error } = await buildMyDealsQuery(supabase, scopeStartIso);
      if (error) {
        console.error("[transfer] 내 소식 조회 실패:", error);
        throw new Error(toDbErrorMessage(error));
      }
      return (data ?? []).map((row) => buildMyDeal(row));
    },
    enabled: enabled && !!userId,
  });
}

/**
 * 내가 담은 딜(보드 범위 안, 최신 보도순) — 왼쪽 레일의 관심 딜과 "담은 딜이 있는가" 판정이 읽는다.
 * ⚠ 관심 토글이 구성원을 바꾼다 — 토글이 끝나면 이 키를 다시 받는다(`transferKeys.watchedDealsAll`). 그 사이 뺀 딜은 낙관적 값
 *   (`isWatched: false`)으로 남아 있으므로 **읽는 쪽이 `isWatched`로 한 번 거른다.**
 */
export function useWatchedDealsQuery({
  userId,
  scopeStartIso,
  enabled = true,
  initialData,
  initialDataUpdatedAt,
}: UseOwnDealsQueryArgs<TransferDealListItem>) {
  return useQuery<TransferDealListItem[], Error>({
    queryKey: transferKeys.watchedDeals(userId, scopeStartIso),
    initialData,
    initialDataUpdatedAt,
    queryFn: async () => {
      if (!userId) throw new Error(SIGN_IN_REQUIRED_MESSAGE);
      const supabase = await requireBrowserSupabase();
      const { data, error } = await buildWatchedDealsQuery(supabase, scopeStartIso);
      if (error) {
        console.error("[transfer] 관심 딜 조회 실패:", error);
        throw new Error(toDbErrorMessage(error));
      }
      return (data ?? []).map((row) => buildDealListItem(row));
    },
    enabled: enabled && !!userId,
  });
}
