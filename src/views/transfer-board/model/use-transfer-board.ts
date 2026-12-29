"use client";

import { useMemo } from "react";
import { serverUpdatedAt } from "@/shared/lib";
import { useQueryScope } from "@/entities/session";
import {
  dealHasClub,
  dealInLeague,
  groupDeals,
  isLoanForm,
  pickMyDeals,
  pickSpotlightDeals,
  sortDeals,
  splitQuietRumors,
  type SpotlightReason,
  type TransferClub,
  type TransferDealListItem,
  type TransferGroupKey,
  useFollowedClubsQuery,
  useSeededDealListQuery,
  dealClubs,
} from "@/entities/transfer";
import { type BoardQuery } from "../lib/board-href";
import { matchesBoard } from "../lib/matches-board";
import { groupLayout } from "../lib/screen-order";

interface UseTransferBoardArgs {
  initialDeals?: TransferDealListItem[];
  /** 서버가 읽은 내 응원 구단 — 구단 칩의 순서를 첫 렌더부터 맞춘다. 비로그인·조회 실패면 `undefined` */
  initialFollowedClubs?: TransferClub[];
  initialUserId?: string;
  scopeStartIso: string;
  /** 주소의 필터 — URL이 소유한다 */
  requested: BoardQuery;
  /** 이름 검색 — 주소 밖의 필터다(`useBoardSearch`). 목록과 모든 건수에 함께 걸린다 */
  search: string;
  /** `serverNowMs ?? useNowMs()` — 순서는 뷰가 지킨다. `null`이면 "지금 주목할 소식" 판정을 미룬다 */
  nowMs: number | null;
  /** 서버가 그 목록을 읽은 시각 — 뒤로가기가 되살린 옛 페이로드를 stale로 보게 한다 */
  serverNowMs?: number;
}

/** 구단 필터 칩 하나 — 내 응원 구단이 앞, 그 뒤는 딜 수 순 */
export interface ClubOption {
  code: string;
  label: string;
  /** 누르면 보일 딜 수 — 지금 켜진 다른 필터(리그·관심·형태·검색)까지 건 값이다(잠잠한 루머는 뺀다) */
  count: number;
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

/** 보드 구간 하나 — `groupDeals`의 반환 원소(배럴이 타입을 따로 내보내지 않아 여기서 뽑는다) */
export type BoardGroup = ReturnType<typeof groupDeals<TransferDealListItem>>[number];

/** 구간별 건수 — 리그 필터 적용 후. 빈 구간도 0으로 갖는다(구간 점프 칩이 전부 그린다) */
export type GroupCounts = Record<TransferGroupKey, number>;

/**
 * 이적 보드의 **조회·대기 판정과 파생 계산**을 소유한다.
 *
 * ⚠ 리그·정렬·구단·관심·형태는 **여기서** 계산한다 — 쿼리 키에 넣지 않는다. 서버가 범위 안 딜 전체를 내리고
 *   뷰가 같은 데이터로 필터·정렬한다(사유는 `transferKeys` 주석 — 필터 객체가 키와 어긋나면
 *   `initialData`가 캐시에 닿지 못한다).
 * ⚠ 머리의 소식 구역(`spotlight`)은 필터 **밖**이다 — "내게 무엇이 새로 왔는가"라 필터를 타지 않는다(필터가 걸린 보드에서는 뷰가 구역째 그리지 않는다).
 */
export function useTransferBoard({
  initialDeals,
  initialFollowedClubs,
  initialUserId,
  scopeStartIso,
  requested,
  search,
  nowMs,
  serverNowMs,
}: UseTransferBoardArgs) {
  const { league, sort, club, watch, type } = requested;
    // 세션 복원 전에는 **서버가 알려준 사용자**를 키로 쓴다 — 키가 갈리면 서버가 채운
  // 캐시에 닿지 못하고 화면이 스켈레톤으로 되돌아간다.
  const { status: sessionStatus, userId, ownsPrefetch } = useQueryScope(initialUserId);

  /**
   * ⚠ **서버가 본 사용자와 지금 사용자가 다르면 서버 목록을 캐시에 넣지 않는다.** 행마다 관심 표시가
   *   붙는 목록이라, 보드를 연 채 로그아웃(다른 탭·세션 부정)하면 새 키(비로그인)에 이전 사용자의
   *   관심 표시가 "신선한" 데이터로 앉는다 — 그때는 관심을 지운 사본을 자리 표시로만 쓰고 새로 받는다
   *   (`server-data.md` 서버 프리페치 절 · 상세 댓글의 `ownsPrefetch`와 같은 규약).
   */
  const dealsQuery = useSeededDealListQuery({
    userId,
    scopeStartIso,
    sessionRestored: sessionStatus !== "loading",
    ownsPrefetch,
    initialDeals,
    initialDataUpdatedAt: serverUpdatedAt(serverNowMs),
  });

  const deals = dealsQuery.data;

  /**
   * 내 응원 구단 — 구단 칩을 맨 앞으로 당기고 머리의 "내 소식"을 고르는 데 쓴다(딜 목록은 거르지 않는다).
   * ⚠ 딜 목록과 **같은 규약**이다: 세션 복원 전에는 서버가 알려준 사용자로 열고, 서버가 다른 사용자로 읽은 값은
   *   캐시에 넣지 않는다(키가 userId로 스코프된다). 조회가 실패해도 보드는 그대로다 — 칩 순서가 딜 수 순으로 남을 뿐이다.
   */
  const followsQuery = useFollowedClubsQuery({
    userId,
    enabled: initialFollowedClubs !== undefined || sessionStatus !== "loading",
    initialData: ownsPrefetch ? initialFollowedClubs : undefined,
    initialDataUpdatedAt: serverUpdatedAt(serverNowMs),
  });
  const followedClubs = followsQuery.data;

  /** 지금 추적하는 딜(필터 무관) — 잠잠한 루머를 뺀 것. 보드의 건수(구간 탭·리그·구단·임대)가 전부 이 목록을 센다 */
  const tracked = useMemo(() => splitQuietRumors(deals ?? [], nowMs).tracked, [deals, nowMs]);

  /**
   * 머리의 소식 — 내가 담은 딜·응원 구단이 걸린 딜이 있으면 그것이고("내 소식"), 없으면(비로그인 포함) 최근 보도가 몰린 딜이다.
   * ⚠ 서버 렌더와 첫 클라이언트 렌더가 같은 값을 본다 — 딜 목록(관심 표시)과 응원 구단을 서버가 같은 사용자로 내린다.
   * ⚠ 까닭은 **관심이 먼저**다 — 담은 딜이 응원 구단의 딜이기도 하면 "관심 딜"이라고 적는다(직접 고른 쪽이 더 가까운 이유다).
   */
  const spotlight = useMemo<BoardSpotlight>(() => {
    const followed = new Map((followedClubs ?? []).map((c) => [c.code, c]));
    const myClub = (deal: TransferDealListItem) => dealClubs(deal).find((c) => followed.has(c.code));
    const mine = pickMyDeals(deals ?? [], (deal) => myClub(deal) !== undefined);
    if (mine.length > 0) {
      return {
        mine: true,
        entries: mine.map((deal) => {
          const club = deal.isWatched ? undefined : myClub(deal);
          return { deal, reason: club ? { kind: "club", club } : { kind: "watch" } };
        }),
      };
    }
    if (nowMs === null) return { mine: false, entries: [] };
    return { mine: false, entries: pickSpotlightDeals(tracked, nowMs).map((deal) => ({ deal, reason: { kind: "reports" } })) };
  }, [deals, tracked, followedClubs, nowMs]);

  /*
   * 구단 칩 — 리그 필터 안의 딜에 출발·행선지로 걸린 구단을 딜 수 순으로(관심 구단만인 자리로는 칩이 되지 않는다 — 주소가 고른
   * 구단만 예외다). **딜 수는 필터와 같은 자리(`dealHasClub`)로 센다** — 칩에 적힌 수와 눌렀을 때 나오는 수가 같아야 한다.
   * ⚠ **주소의 구단이 보드에 없어도 전체로 바꾸지 않는다** — 링크가 가리킨 구단 대신 보드 전체가 뜨면 그 구단의 소식으로 읽힌다. 칩은 만들지
   *   않고 목록이 비며, 빈 화면이 그 구단의 소식이 없다고 말한다(`clubMissing` — `BoardEmpty`).
   * ⚠ **내 응원 구단은 딜 수와 무관하게 맨 앞이다** — 팬이 보드를 열면 자기 구단 칩이 첫 자리에 있다. 다만 보드에 딜이
   *   하나도 없는 응원 구단은 칩을 만들지 않는다(누르면 빈 보드다). 출발·행선지가 아니라 관심 구단으로만 걸린 딜도
   *   "있는" 것으로 센다(아래).
   * ⚠ 관심·형태 필터는 **어떤 칩을 어떤 순서로 둘지**에 넣지 않는다(적는 수에만 건다) — 칩은 "보드에 어떤 구단이 있는가"이고, 관심을 켰다고 구단 칩이 사라지면
   *   켜기 전에 고른 구단을 풀 길이 없어진다.
   * ⚠ 칩은 **추적하는 딜**에서 만든다 — 잠잠한 루머까지 세면 칩의 건수가 구간 탭과 어긋난다. 주소가 고른 구단만은 잠잠한
   *   루머에서도 찾는다(공유 링크가 전체로 풀리지 않게).
   */
  const clubOptions = useMemo<ClubOption[]>(() => {
    const followed = new Set((followedClubs ?? []).map((c) => c.code));
    const scoped = tracked.filter((d) => dealInLeague(d, league));
    const seen = new Map<string, TransferClub>();
    for (const deal of scoped) {
      // ⚠ 응원 구단은 **관심 구단으로만 걸린 딜**도 센다 — 필터(`dealHasClub`)는 그 자리도 잡으므로 칩을 누르면 딜이
      //   나온다. 그 밖의 구단까지 관심 구단으로 세면 루머마다 붙는 빅클럽이 칩 레일을 채운다.
      //   지금 임대로 뛰는 구단(`loanClub` — 경로 밖)도 같은 이유로 응원 구단일 때만 센다.
      const suitors = deal.suitors.filter((c) => followed.has(c.code));
      const loanClub = deal.loanClub && followed.has(deal.loanClub.code) ? [deal.loanClub] : [];
      for (const c of [deal.fromClub, deal.toClub, ...suitors, ...loanClub].filter((c) => c !== null)) {
        seen.set(c.code, c);
      }
    }
    // 주소의 구단이 관심 구단·임대 구단으로만 걸려 있어도 칩으로 세운다 — 구단 화면의 "보드에서 보기"가 그 구단을 싣는데, 위 셈에
    // 없다고 칩을 빼면 켜진 필터가 화면에 보이지 않는다. 필터(`dealHasClub`)와 같은 자리로 센다
    if (club !== null && !seen.has(club)) {
      const found = (deals ?? [])
        .filter((d) => dealInLeague(d, league))
        .flatMap((d) => dealClubs(d))
        .find((c) => c.code === club);
      if (found) seen.set(club, found);
    }
    return [...seen.values()]
      .map((c) => {
        const hits = scoped.filter((d) => dealHasClub(d, c.code));
        return {
          total: hits.length,
          option: {
            code: c.code,
            label: c.shortName,
            count: hits.filter((d) => matchesBoard(d, { league, club: c.code, watch, type, search })).length,
            followed: followed.has(c.code),
          },
        };
      })
      .sort(
        (a, b) =>
          Number(b.option.followed) - Number(a.option.followed) ||
          b.total - a.total ||
          a.option.label.localeCompare(b.option.label, "ko"),
      )
      .map(({ option }) => option);
  }, [deals, tracked, league, followedClubs, club, watch, type, search]);
  /** 고른 구단이 걸린 딜이 하나도 없다(필터 무관) — 빈 화면이 "조건에 안 맞는다"와 가른다 */
  const clubMissing = useMemo(() => club !== null && !(deals ?? []).some((d) => dealHasClub(d, club)), [deals, club]);
  /**
   * 화면이 쓰는 필터. 칩·레일·링크·선택이 이 한 객체를 받는다.
   * 행을 고를 때마다 보드가 다시 그려지므로 메모해 두 레일(`memo`)에 같은 참조로 넘긴다.
   */
  const query = useMemo<BoardQuery>(
    () => ({ league, sort, club, watch, type }),
    [league, sort, club, watch, type],
  );

  /**
   * 칩으로 그릴 구단 — 응원 구단 전부 + 그 밖의 구단 상위 `MAX_OTHER_CHIPS` + (밀려났으면) 선택된 구단.
   * ⚠ 가로 필터 레일(`FilterRail`)과 왼쪽 레일(`BoardRail`)이 **이 결과를 함께** 그린다 — 두 자리가 각자 고르면 같은 보드에서
   *   다른 구단 칩이 보인다. 행을 고를 때마다 보드가 다시 그려지므로 메모해 두 레일에 같은 참조로 넘긴다.
   */
  const clubChips = useMemo<ClubOption[]>(() => {
    const shown = [
      ...clubOptions.filter((o) => o.followed),
      ...clubOptions.filter((o) => !o.followed).slice(0, MAX_OTHER_CHIPS),
    ];
    const selected = club === null ? undefined : clubOptions.find((o) => o.code === club);
    if (selected && !shown.includes(selected)) shown.push(selected);
    return shown;
  }, [clubOptions, club]);

  // 정렬 → 리그 필터 → 구단 필터 → 관심 필터 → 형태 필터 → 이름 검색 → 잠잠한 루머 분리 → 분류. 순서가 규약이다(`groupDeals`는 입력 순서를 그대로 둔다)
  const { groups, quiet } = useMemo(() => {
    const shown = sortDeals(deals ?? [], sort).filter((deal) =>
      matchesBoard(deal, { league, club, watch, type, search }),
    );
    const split = splitQuietRumors(shown, nowMs);
    return {
      groups: groupDeals(split.tracked),
      /** 잠잠한 루머 — 구간이 아니다(점프 탭·건수에 없다). 보드 맨 아래에 접어 둔다 */
      quiet: split.quiet,
    };
  }, [deals, sort, league, club, watch, type, search, nowMs]);

  // 리그 안에 임대 딜이 없으면 임대 필터를 그리지 않는다(누르면 빈 보드다) — 단 켜져 있으면 풀 길이 있어야 하므로 그린다
  const hasLoan = useMemo(() => tracked.some((d) => dealInLeague(d, league) && isLoanForm(d.form)), [tracked, league]);
  const showLoanFilter = hasLoan || type !== null;
  // 고를 구단이 둘 미만이면 구단 필터를 그리지 않는다 — 단 선택된 구단이 있으면 풀 길이 있어야 하므로 그린다(소식이 없는 구단은 칩이 없고 빈 화면이 푼다)
  const showClubFilter = clubChips.length >= 2 || club !== null;

  /** 내가 담은 딜 수(필터 무관) — 관심 필터의 빈 화면이 "담은 것이 없다"와 "조건에 안 맞는다"를 가르는 데 쓴다 */
  const watchedCount = useMemo(() => (deals ?? []).filter((d) => d.isWatched).length, [deals]);

  /**
   * 비로그인인가 — 관심 칩이 로그인 안내로 갈리고, 빈 화면 문구가 갈린다.
   *
   * ⚠ **세션 복원 전에는 서버가 본 사용자로 판정한다**(딜 목록의 키와 같은 규약). 복원 중을 "모름"으로 두고 링크로
   *   그리면, 비로그인·크롤러가 받는 서버 HTML에 `?watch=1` 앵커가 실린다 — 익명에게 늘 빈 보드인 주소를 크롤러에게
   *   링크로 건네는 셈이고, 하이드레이션 뒤에 칩이 버튼으로, 빈 화면 문구가 비로그인용으로 바뀐다.
   * ⚠ 복원이 끝나면 스토어의 값이 판정한다. 서버 조회가 실패해 `initialUserId`가 빈 로그인 사용자는 복원 전 한순간
   *   비로그인으로 그려진다 — 그 순간에 누르면 로그인 안내가 뜨지만 닫으면 그만이고, 반대 방향의 오판(비로그인에게
   *   필터가 걸리는 것)보다 싸다.
   */
  const isGuest = sessionStatus === "loading" ? initialUserId === undefined : sessionStatus === "guest";

  const counts = useMemo<GroupCounts>(() => {
    // 리터럴로 적어야 구간이 늘 때 누락이 컴파일 에러로 드러난다
    const next: GroupCounts = { official: 0, hwg: 0, prog: 0, rumor: 0, dead: 0 };
    for (const group of groups) next[group.key] = group.deals.length;
    return next;
  }, [groups]);

  // 구간마다의 화면 배치(소구간·열기 순) — 그리는 쪽과 판의 기본 선택이 **같은 결과**를 본다(`groupLayout`)
  const layouts = useMemo(() => groups.map((group) => groupLayout(group, nowMs, sort)), [groups, nowMs, sort]);

  return {
    deals: {
      data: deals,
      isLoading:
        dealsQuery.isPending || (initialDeals === undefined && sessionStatus === "loading"),
      isPlaceholderData: dealsQuery.isPlaceholderData,
      error: dealsQuery.error,
      refetch: dealsQuery.refetch,
    },
    spotlight,
    /** 추적하는 딜(필터 무관) · 구간들과 그 화면 배치·건수 · 잠잠한 루머 */
    board: { tracked, groups, layouts, counts, quiet },
    /**
     * 필터 레일·왼쪽 레일이 읽는 값 — 칩으로 그릴 구단(`clubChips`)과 화면의 필터(`query`), 두 레일이 함께 쓰는 노출 판정,
     * 관심 필터의 빈 화면 문구·로그인 안내 판정
     */
    filter: { clubChips, clubMissing, query, watchedCount, showLoanFilter, showClubFilter, isGuest },
    /**
     * 이 보드의 쿼리 스코프(복원 전에는 서버가 본 사용자) — 같은 스코프의 쿼리를 갖는 하위(오른쪽 딜 판)까지 흘려보낸다.
     * 판이 다른 키로 같은 딜을 찾으면 첫 렌더에 같은 데이터를 한 번 더 받는다(`server-data.md` 서버 프리페치 절).
     */
    userId,
  };
}
