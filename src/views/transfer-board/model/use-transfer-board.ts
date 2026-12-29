"use client";

import { useMemo } from "react";
import { serverUpdatedAt } from "@/shared/lib";
import { useQueryScope } from "@/entities/session";
import {
  boardFilterKey,
  boardStatsFilterKey,
  type SpotlightReason,
  type TransferBoardClub,
  type TransferBoardFilter,
  type TransferBoardStats,
  type TransferClub,
  type TransferDeal,
  type TransferDealListItem,
  type TransferMyDeal,
  useBoardClubsQuery,
  useBoardDealsQuery,
  useBoardStatsQuery,
  useFollowedClubsQuery,
  useMyDealsQuery,
  useSpotlightDealsQuery,
  useWatchedDealsQuery,
} from "@/entities/transfer";
import { ROUTES } from "@/shared/config";
import { type BoardQuery, boardHref } from "../lib/board-href";

/**
 * 서버가 미리 받아 온 보드 — 조회마다 따로 실패할 수 있어 전부 선택이다(빠진 것은 클라이언트가 받는다).
 * ⚠ 전부 **`filter`의 조건으로 받은 값**이다. 화면의 조건이 그것과 같을 때만 초깃값으로 쓴다(`boardFilterKey`로 견준다) —
 *   화면 안에서 탭·칩을 누른 뒤에는 조건이 달라져 있다(뒤로 가기가 되살린 페이로드도 처음 들어올 때의 것이다).
 */
export interface BoardPrefetch {
  /** 서버가 건 조건 — 주소의 필터 그대로다(이름 검색은 주소에 없어 늘 빈 값) */
  filter: TransferBoardFilter;
  /** 목록의 첫 장(덤 한 건 포함 — `boardPageDeals`가 자른다) */
  firstPage?: TransferDealListItem[];
  stats?: TransferBoardStats;
  clubs?: TransferBoardClub[];
  /** "지금 주목할 소식" — 필터 없는 보드에만 받는다 */
  spotlight?: TransferDealListItem[];
  /** "내 소식" · 내가 담은 딜 · 내 응원 구단 — 로그인 사용자에게만 받는다 */
  myDeals?: TransferMyDeal[];
  watchedDeals?: TransferDealListItem[];
  followedClubs?: TransferClub[];
  /** 주소가 고른 딜(`?deal=`) — 목록의 첫 장에 없을 수 있어 따로 받는다. 없는 딜이면 `null` */
  deal?: TransferDeal | null;
}

interface UseTransferBoardArgs {
  prefetch?: BoardPrefetch;
  initialUserId?: string;
  scopeStartIso: string;
  /** "지금 주목할 소식"의 창 시작 — 서버가 내려 준 값 그대로(쿼리 키가 서버와 같아야 한다 — `spotlightSinceIso`) */
  spotlightSinceIso: string;
  /** 주소의 필터 — URL이 소유한다 */
  requested: BoardQuery;
  /** 이름 검색 — 주소 밖의 필터다(`useBoardSearch`). 목록과 건수에 함께 걸린다 */
  search: string;
  /** 서버가 그 보드를 읽은 시각 — 뒤로가기가 되살린 옛 페이로드를 stale로 보게 한다 */
  serverNowMs?: number;
}

/** 구단 필터 칩 하나 — 내 응원 구단이 앞, 그 뒤는 딜 수 순 */
export interface ClubOption {
  code: string;
  label: string;
  /** 내 응원 구단인가 — 칩이 맨 앞에 놓이고 표시가 붙는다 */
  followed: boolean;
}

/**
 * 칩으로 늘어놓는 **그 밖의 구단** 수 — 그 뒤는 딜이 한두 건인 구단이라 칩으로 둘 가치가 작다. 선택된 구단은 순위와
 * 무관하게 남긴다. ⚠ 응원 구단은 이 상한에 들지 않는다 — 사용자가 고른 구단이 잘리면 "왜 내 구단이 없지"가 되고,
 * 응원 구단이 많다고 딜 수 상위 구단이 전부 밀려나도 안 된다.
 */
const MAX_OTHER_CHIPS = 14;

/** 머리의 소식 카드 한 장 — 딜과 그 딜이 실린 까닭 */
export interface SpotlightEntry {
  deal: TransferDealListItem;
  reason: SpotlightReason;
}

/** 머리의 소식 구역 — 내 딜(관심 딜·응원 구단)이 있으면 "내 소식", 없으면 "지금 주목할 소식" */
export interface BoardSpotlight {
  mine: boolean;
  entries: SpotlightEntry[];
}

/**
 * 이적 보드의 **조회 조립과 대기 판정**을 소유한다.
 *
 * 조건(구간 탭·리그·구단·관심·형태·정렬·이름 검색)은 **서버가 건다** — 목록은 그 조건으로 한 장씩 이어 받고(`useBoardDealsQuery`),
 * 탭의 건수·구단 칩·머리의 소식·내가 담은 딜은 각자의 좁은 조회가 갖는다. 범위 안 딜 전체를 한 번에 받아 화면에서 거르지 않는다.
 *
 * ⚠ **서버 프리페치는 조건이 같을 때만 초깃값이다**(`BoardPrefetch`) — 조건이 다른 캐시에 앉히면 다른 탭의 목록이 그려진다.
 * ⚠ 머리의 소식(`spotlight`)은 필터 **밖**이다 — "내게 무엇이 새로 왔는가"라 필터를 타지 않는다. 그래서 필터가 걸린 보드에서는
 *   구역째 그리지 않고 조회도 열지 않는다(보이지 않는 구역의 요청을 보내지 않는다 — `data-and-state.md`).
 * ⚠ 구단 칩은 리그만 건 조회에서 온다(`useBoardClubsQuery`) — 관심·형태·검색을 켰다고 칩이 사라지면 켜기 전에 고른 구단을 풀 길이
 *   없어진다. 그래서 칩에 건수를 적지 않는다(누르면 나올 수는 다른 필터까지 걸어야 알 수 있다 — 탭 줄의 건수가 말한다).
 */
export function useTransferBoard({
  prefetch,
  initialUserId,
  scopeStartIso,
  spotlightSinceIso,
  requested,
  search,
  serverNowMs,
}: UseTransferBoardArgs) {
  const { stage, league, sort, club, watch, type } = requested;
  // 세션 복원 전에는 **서버가 알려준 사용자**를 키로 쓴다 — 키가 갈리면 서버가 채운 캐시에 닿지 못하고 화면이 스켈레톤으로 되돌아간다
  const { status: sessionStatus, userId, ownsPrefetch } = useQueryScope(initialUserId);
  const sessionRestored = sessionStatus !== "loading";
  const initialDataUpdatedAt = serverUpdatedAt(serverNowMs);

  /**
   * 화면이 쓰는 필터. 칩·레일·링크·선택이 이 한 객체를 받는다.
   * 행을 고를 때마다 보드가 다시 그려지므로 메모해 두 레일(`memo`)에 같은 참조로 넘긴다.
   */
  const query = useMemo<BoardQuery>(
    () => ({ stage, league, sort, club, watch, type }),
    [stage, league, sort, club, watch, type],
  );
  /** 서버에 거는 조건 — 주소의 필터 + 이름 검색 */
  const filter = useMemo<TransferBoardFilter>(() => ({ ...query, search }), [query, search]);
  // 서버가 이 조건으로 받았는가 — 목록은 조건 전부, 건수는 구간 탭·정렬을 뺀 조건이 같아야 한다
  const sameList = prefetch !== undefined && boardFilterKey(prefetch.filter) === boardFilterKey(filter);
  const sameStats = prefetch !== undefined && boardStatsFilterKey(prefetch.filter) === boardStatsFilterKey(filter);
  // 서버가 목록을 받았으면 키의 사용자가 이미 서버와 맞다 — 세션 복원을 기다리지 않고 연다
  const prefetched = prefetch?.firstPage !== undefined;

  const dealsQuery = useBoardDealsQuery({
    userId,
    scopeStartIso,
    filter,
    sessionRestored,
    ownsPrefetch,
    prefetched,
    firstPage: sameList ? prefetch.firstPage : undefined,
    initialDataUpdatedAt,
  });
  /**
   * 화면에 그릴 딜 — 관심 필터가 켜져 있으면 **지금 담겨 있는 딜만** 남긴다. 판의 "빼기"는 캐시의 그 딜을 `isWatched: false`로
   * 바꿀 뿐이라(낙관적 갱신), 목록이 다시 받아질 때까지 그 행이 관심 목록에 남는다.
   */
  const fetched = dealsQuery.deals;
  const deals = useMemo(() => (watch ? fetched?.filter((deal) => deal.isWatched) : fetched), [fetched, watch]);

  const statsQuery = useBoardStatsQuery({
    userId,
    scopeStartIso,
    filter,
    enabled: prefetched || sessionRestored,
    // ⚠ 건수도 사용자에 걸린다(관심 필터) — 서버가 같은 사용자로 센 것만 넣는다
    initialData: sameStats && ownsPrefetch ? prefetch.stats : undefined,
    initialDataUpdatedAt,
  });

  const clubsQuery = useBoardClubsQuery({
    scopeStartIso,
    league,
    initialData: prefetch !== undefined && prefetch.filter.league === league ? prefetch.clubs : undefined,
    initialDataUpdatedAt,
  });

  /**
   * 내 응원 구단 — 구단 칩을 맨 앞으로 당긴다(딜 목록은 거르지 않는다).
   * ⚠ 목록과 **같은 규약**이다: 세션 복원 전에는 서버가 알려준 사용자로 열고, 서버가 다른 사용자로 읽은 값은
   *   캐시에 넣지 않는다(키가 userId로 스코프된다). 조회가 실패해도 보드는 그대로다 — 칩 순서가 딜 수 순으로 남을 뿐이다.
   */
  const followsQuery = useFollowedClubsQuery({
    userId,
    enabled: prefetch?.followedClubs !== undefined || sessionRestored,
    initialData: ownsPrefetch ? prefetch?.followedClubs : undefined,
    initialDataUpdatedAt,
  });
  const followedClubs = followsQuery.data;

  // 머리의 소식은 필터도 검색도 없는 보드에만 선다 — 리그·구단·구간을 고르거나 이름을 찾는 사람에게는 걸러진 목록이 곧 답이라,
  // 그 위에 필터와 무관한 카드를 두면 찾은 것이 아래로 밀린다. 정렬은 필터가 아니다 — 순서만 바꾼 보드에도 소식은 선다
  const unfiltered = boardHref({ ...query, sort: "latest" }) === ROUTES.transferList && search === "";

  /** 내가 담은 딜(필터 무관) — 왼쪽 레일의 관심 딜과 "담은 것이 있는가" 판정이 읽는다. 방금 뺀 딜은 여기서 거른다(낙관적 값) */
  const watchedQuery = useWatchedDealsQuery({
    userId,
    scopeStartIso,
    initialData: ownsPrefetch ? prefetch?.watchedDeals : undefined,
    initialDataUpdatedAt,
  });
  const watchedFetched = watchedQuery.data;
  const watched = useMemo(() => (watchedFetched ?? []).filter((deal) => deal.isWatched), [watchedFetched]);

  const myDealsQuery = useMyDealsQuery({
    userId,
    scopeStartIso,
    enabled: unfiltered,
    initialData: ownsPrefetch ? prefetch?.myDeals : undefined,
    initialDataUpdatedAt,
  });
  const myDeals = myDealsQuery.data;
  /**
   * "내 소식"에 실을 딜 — 담겨 있거나 내 응원 구단이 걸린 딜. 방금 뺀 딜(낙관적 값)은 응원 구단이 걸려 있지 않으면 여기서 빠진다.
   * ⚠ 까닭은 **관심이 먼저**다 — 담은 딜이 응원 구단의 딜이기도 하면 "관심 딜"이라고 적는다(직접 고른 쪽이 더 가까운 이유다).
   */
  const mine = useMemo<SpotlightEntry[]>(
    () =>
      (myDeals ?? []).flatMap((deal): SpotlightEntry[] => {
        if (deal.isWatched) return [{ deal, reason: { kind: "watch" } }];
        return deal.followedClub ? [{ deal, reason: { kind: "club", club: deal.followedClub } }] : [];
      }),
    [myDeals],
  );
  // 내 소식이 없다는 것이 확인된 뒤에만 "지금 주목할 소식"을 받는다 — 로그인 사용자는 내 소식 조회가 끝나야 알고, 비로그인은 세션이
  // 확정되면 안다. 서버가 받아 둔 값이 있으면 이 판정과 무관하게 캐시에서 읽힌다
  const mineSettled = userId === undefined ? sessionRestored : myDeals !== undefined || myDealsQuery.isError;
  const spotlightQuery = useSpotlightDealsQuery({
    userId,
    scopeStartIso,
    sinceIso: spotlightSinceIso,
    enabled: unfiltered && mineSettled && mine.length === 0,
    initialData: ownsPrefetch ? prefetch?.spotlight : undefined,
    initialDataUpdatedAt,
  });
  const hot = spotlightQuery.data;
  /**
   * 머리의 소식 — 내가 담은 딜·응원 구단이 걸린 딜이 있으면 그것이고("내 소식"), 없으면(비로그인 포함) 최근 보도가 몰린 딜이다.
   * ⚠ 서버 렌더와 첫 클라이언트 렌더가 같은 값을 본다 — 서버가 같은 사용자로 둘 다 내린다.
   */
  const spotlight = useMemo<BoardSpotlight>(() => {
    if (mine.length > 0) return { mine: true, entries: mine };
    return { mine: false, entries: (hot ?? []).map((deal) => ({ deal, reason: { kind: "reports" } })) };
  }, [mine, hot]);
  /** 소식이 아직 오는 중인가 — 그동안 자리를 잡아 둔다(늦게 들어오며 탭 줄과 목록을 밀지 않게) */
  const spotlightPending =
    unfiltered && spotlight.entries.length === 0 && (!mineSettled || myDealsQuery.isLoading || spotlightQuery.isLoading);

  /*
   * 구단 칩 — 그 리그의 딜에 출발·행선지로 걸린 구단을 딜 수 순으로(관심 구단·임대 구단으로만 걸린 구단은 칩이 되지 않는다 — 루머마다
   * 붙는 빅클럽이 칩 줄을 채운다. 내 응원 구단과 주소가 고른 구단만 예외다).
   * ⚠ **주소의 구단이 보드에 없어도 전체로 바꾸지 않는다** — 링크가 가리킨 구단 대신 보드 전체가 뜨면 그 구단의 소식으로 읽힌다. 칩은 만들지
   *   않고 목록이 비며, 빈 화면이 그 구단의 소식이 없다고 말한다(`clubMissing` — `BoardEmpty`).
   * ⚠ **내 응원 구단은 딜 수와 무관하게 맨 앞이다** — 팬이 보드를 열면 자기 구단 칩이 첫 자리에 있다. 다만 보드에 딜이
   *   하나도 없는 응원 구단은 칩을 만들지 않는다(누르면 빈 보드다).
   * ⚠ 가로 필터 레일(`FilterRail`)과 왼쪽 레일(`BoardRail`)이 **이 결과를 함께** 그린다 — 두 자리가 각자 고르면 같은 보드에서
   *   다른 구단 칩이 보인다. 행을 고를 때마다 보드가 다시 그려지므로 메모해 두 레일에 같은 참조로 넘긴다.
   */
  const boardClubs = clubsQuery.data;
  const clubChips = useMemo<ClubOption[]>(() => {
    const followed = new Set((followedClubs ?? []).map((c) => c.code));
    const options = (boardClubs ?? [])
      .filter((c) => c.onRoute || followed.has(c.code) || c.code === club)
      .sort(
        (a, b) =>
          Number(followed.has(b.code)) - Number(followed.has(a.code)) ||
          b.deals - a.deals ||
          a.label.localeCompare(b.label, "ko"),
      )
      .map((c): ClubOption => ({ code: c.code, label: c.label, followed: followed.has(c.code) }));
    const shown = [
      ...options.filter((o) => o.followed),
      ...options.filter((o) => !o.followed).slice(0, MAX_OTHER_CHIPS),
    ];
    const selected = club === null ? undefined : options.find((o) => o.code === club);
    if (selected && !shown.includes(selected)) shown.push(selected);
    return shown;
  }, [boardClubs, followedClubs, club]);
  /**
   * 고른 구단이 걸린 딜이 그 리그에 하나도 없다 — 빈 화면이 "조건에 안 맞는다"와 가른다.
   * ⚠ 리그를 바꾸는 동안의 칩(이전 리그의 것 — 자리 표시)으로는 판정하지 않는다.
   */
  const clubMissing =
    club !== null && boardClubs !== undefined && !clubsQuery.isPlaceholderData && !boardClubs.some((c) => c.code === club);

  const stats = statsQuery.data ?? null;
  // 지금 조건에 임대 딜이 없으면 임대 필터를 그리지 않는다(누르면 빈 보드다) — 단 켜져 있으면 풀 길이 있어야 하므로 그린다
  const showLoanFilter = (stats?.hasLoan ?? false) || type !== null;
  // 고를 구단이 둘 미만이면 구단 필터를 그리지 않는다 — 단 선택된 구단이 있으면 풀 길이 있어야 하므로 그린다(소식이 없는 구단은 칩이 없고 빈 화면이 푼다)
  const showClubFilter = clubChips.length >= 2 || club !== null;

  /**
   * 비로그인인가 — 관심 칩이 로그인 안내로 갈리고, 빈 화면 문구가 갈린다.
   *
   * ⚠ **세션 복원 전에는 서버가 본 사용자로 판정한다**(목록의 키와 같은 규약). 복원 중을 "모름"으로 두고 링크로
   *   그리면, 비로그인·크롤러가 받는 서버 HTML에 `?watch=1` 앵커가 실린다 — 익명에게 늘 빈 보드인 주소를 크롤러에게
   *   링크로 건네는 셈이고, 하이드레이션 뒤에 칩이 버튼으로, 빈 화면 문구가 비로그인용으로 바뀐다.
   * ⚠ 복원이 끝나면 스토어의 값이 판정한다. 서버 조회가 실패해 `initialUserId`가 빈 로그인 사용자는 복원 전 한순간
   *   비로그인으로 그려진다 — 그 순간에 누르면 로그인 안내가 뜨지만 닫으면 그만이고, 반대 방향의 오판(비로그인에게
   *   필터가 걸리는 것)보다 싸다.
   */
  const isGuest = sessionStatus === "loading" ? initialUserId === undefined : sessionStatus === "guest";

  /**
   * 받아 둔 딜 전부 — 판이 주소의 딜을 여기서 먼저 찾는다(`useDealSelection`의 `pool`). 화면에서 가린 행(방금 뺀 관심 딜)도 담는다 —
   * 그 딜이 판에 열려 있는 동안 낙관적으로 바뀐 값(`isWatched: false`)을 판이 그대로 읽어야 버튼이 곧바로 뒤집힌다.
   */
  const pool = useMemo(() => [fetched, myDeals, hot, watchedFetched], [fetched, myDeals, hot, watchedFetched]);

  const { fetchNextPage } = dealsQuery;
  /**
   * 이어 받기 — 조건이 바뀌는 동안(이전 조건의 목록이 자리 표시로 남아 있다)에는 받지 않는다. 그 목록의 다음 장은 버려질 값이다.
   * 그동안은 끝도 아니다(`ended`) — 새 목록이 와야 끝인지 안다.
   */
  const more = useMemo(
    () => ({
      hasNext: dealsQuery.hasNextPage && !dealsQuery.isPlaceholderData,
      ended: !dealsQuery.hasNextPage && !dealsQuery.isPlaceholderData,
      loading: dealsQuery.isFetchingNextPage,
      failed: dealsQuery.isFetchNextPageError,
      load: () => fetchNextPage(),
    }),
    [
      dealsQuery.hasNextPage,
      dealsQuery.isPlaceholderData,
      dealsQuery.isFetchingNextPage,
      dealsQuery.isFetchNextPageError,
      fetchNextPage,
    ],
  );

  return {
    /**
     * 목록 — 받은 장까지의 딜과 그 상태. `error`는 **목록을 처음 받거나 다시 받다** 난 것만이다(다음 장을 받다 난 실패는
     * `more.failed`가 목록 끝에서 따로 말한다 — 받아 둔 목록 위에 "최신이 아닐 수 있다"를 띄울 일이 아니다).
     */
    list: {
      deals,
      isPlaceholderData: dealsQuery.isPlaceholderData,
      error: dealsQuery.isFetchNextPageError ? null : dealsQuery.error,
      refetch: dealsQuery.refetch,
      more,
    },
    /** 구간 탭의 건수(구간 탭을 뺀 지금 조건) — 아직 받지 못했으면 `null` */
    stats,
    spotlight: { unfiltered, pending: spotlightPending, ...spotlight },
    /**
     * 필터 레일·왼쪽 레일이 읽는 값 — 칩으로 그릴 구단(`clubChips`)과 화면의 필터(`query`), 두 레일이 함께 쓰는 노출 판정,
     * 관심 필터의 빈 화면 문구·로그인 안내 판정
     */
    filter: { clubChips, clubMissing, query, showLoanFilter, showClubFilter, isGuest },
    /**
     * 목록의 조건과 무관하게 받아 둔 딜 — `watched`는 내가 담은 딜(최신 보도순 — 왼쪽 레일이 그린다), `pool`은 화면이 받아 둔 딜
     * 전부다(목록·머리의 소식·내가 담은 딜 — 판이 주소의 딜을 여기서 먼저 찾고, 없을 때만 따로 받는다).
     */
    known: { watched, pool },
    /**
     * 이 보드의 쿼리 스코프(복원 전에는 서버가 본 사용자) — 같은 스코프의 쿼리를 갖는 하위(오른쪽 딜 판)까지 흘려보낸다.
     * 판이 다른 키로 같은 딜을 찾으면 첫 렌더에 같은 데이터를 한 번 더 받는다(`server-data.md` 서버 프리페치 절).
     */
    scope: { userId, ownsPrefetch },
  };
}
