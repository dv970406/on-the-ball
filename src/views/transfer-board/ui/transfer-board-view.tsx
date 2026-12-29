"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { GROUP_LABEL, type TransferLeague, GuideButton, GuideSheet } from "@/entities/transfer";
import { LG_MEDIA_QUERY, ROUTES, trackedTransferWindow, transferWindowCountdown } from "@/shared/config";
import { cn, dismissOverlaysThen, useReferenceNowMs } from "@/shared/lib";
import { EmptyState, SignInDialog, StaleBanner } from "@/shared/ui";
import { AppBar } from "@/widgets/app-bar";
import { AuthStatus } from "@/widgets/auth-status";
import { BottomTabBar } from "@/widgets/bottom-tab-bar";
import { InstallBanner } from "@/widgets/install-app";
import { TabScrollArea } from "@/widgets/tab-scroll-area";
import { boardHref, withLeague } from "../lib/board-href";
import { revealPanelTop } from "../lib/scroll-area";
import { useBoardSearch } from "../model/use-board-search";
import { useBoardSignIn } from "../model/use-board-sign-in";
import { navigateBoard, useBoardFilters } from "../model/use-board-filters";
import { useDealSelection } from "../model/use-deal-selection";
import { type BoardPrefetch, useTransferBoard } from "../model/use-transfer-board";
import { BoardDealList } from "./board-deal-list";
import { BoardContextLine, BoardHeader } from "./board-header";
import { BoardEmpty } from "./board-list-parts";
import { BoardPanelSlot } from "./board-panel-slot";
import { BoardRail } from "./board-rail";
import { FilterRail } from "./filter-rail";
import { GroupTabs } from "./group-tabs";
import { LeagueSheet } from "./league-sheet";
import { Spotlight } from "./spotlight";
import { SortLinks } from "./sort-links";
import { BoardListSkeleton, BoardSpotlightSkeleton } from "./transfer-board-skeleton";
import { useDealSelect } from "./use-deal-select";
import { useMediaQuery } from "./use-media-query";
import { useSearchReturn } from "./use-search-return";

interface TransferBoardViewProps {
  /**
   * 서버가 주소의 필터로 미리 받은 보드 — 조회마다 따로 실패할 수 있어 빠진 것은 클라이언트가 받는다.
   * ⚠ 화면 안에서 필터를 바꾼 뒤에는 쓰이지 않는다(조건이 다르다 — `BoardPrefetch`).
   */
  prefetch?: BoardPrefetch;
  /**
   * 서버가 본 로그인 사용자.
   * ⚠ 이게 없으면 프리페치가 무의미해진다 — 보드의 쿼리 키가 userId로 스코프돼 있어
   *   복원 전 `undefined` 키로 찾으면 서버가 채운 캐시에 닿지 못하고 다시 조회한다.
   */
  initialUserId?: string;
  /** 서버가 렌더한 시각 — 상대시각·개장/마감까지 남은 날의 첫 값이 이걸 본다 */
  serverNowMs?: number;
  /** 보드 범위 시작(분 단위 ISO) — 서버가 쿼리 키·조회 조건에 쓴 값 그대로다 */
  scopeStartIso: string;
  /** "지금 주목할 소식"의 창 시작(시간 단위 ISO) — 서버가 쿼리 키·조회 조건에 쓴 값 그대로다 */
  spotlightSinceIso: string;
}

/**
 * 이적시장 보드.
 *
 * 위→아래(모바일): 앱바 · 이적시장 헤더(창 · 개장/마감까지 · 둘러보기와 사이트 정보 링크) · 머리의 소식(내 소식 또는 지금 주목할 소식 —
 * `Spotlight`) · 구간 탭 + 정렬(한 줄, `GroupTabs`) · 필터 레일(리그 버튼 + 관심 칩 + 구단 칩, `FilterRail`) ·
 * 딜 목록(`BoardDealList` — 고른 탭의 딜이 한 줄로 이어지고, 끝에 닿으면 다음 장을 받는다).
 * ⚠ 구간·정렬·필터가 **각각 다른 형태**(밑줄 탭 · 텍스트 링크 · 칩)인 것이 규약이다 — 셋이 같은 칩 모양으로
 *   세 줄 쌓여 있을 때 전부 같은 것으로 읽혔다.
 *
 * **조건은 서버가 건다** — 구간 탭·리그·구단·관심·형태·정렬·이름 검색이 바뀌면 그 조건의 목록을 처음부터 한 장씩(`TRANSFER_BOARD_PAGE`건)
 * 받는다. 범위 안 딜 전체를 한 번에 받아 화면에서 거르지 않는다(딜이 수백 건이면 첫 응답과 첫 렌더가 그만큼 무겁다).
 * ⚠ **주소는 화면 안에서만 바꾼다**(`navigateBoard` — `history.pushState`). Next 서버 렌더를 다시 부르지 않고, 바뀐 조건의 목록은
 *   클라이언트 조회가 받는다. 서버 page는 첫 진입의 주소로 첫 장을 미리 받아 줄 뿐이다(`BoardPrefetch`).
 * ⚠ **머리·탭·필터 줄은 목록과 무관하게 늘 그린다** — 목록 자리만 받는 중(자리끼움)·실패·빈 결과·목록으로 갈린다. 조건을 바꾼 조회가
 *   실패하면 이전 목록도 남지 않는데(자리 표시일 뿐이다), 그때 탭과 칩까지 사라지면 조건을 되돌릴 길이 없다.
 * ⚠ **끝이 없는 화면이다** — 목록 아래에는 닿을 수 있는 자리가 없다. 다른 화면으로 가는 링크(구단별·날짜별)와 사이트 정보는
 *   머리(`BoardHeader`·`BoardContextLine`)와 왼쪽 레일(`BoardRail`)이 갖는다.
 *
 * 폭이 늘면 **판을 늘린다 — 화면을 바꾸지 않는다**(같은 라우트·같은 데이터·같은 컴포넌트):
 * - md(768+): 목록 행이 두 줄 행의 칸으로 펼쳐지고(`DealRow` — 엠블럼 쌍 · 이름/경로 · 이적료 · 출처/시각), 소식이 한 줄 그리드가 된다.
 * - lg(1024+): 머리에 창 이름 한 줄(`BoardContextLine`), 오른쪽에 고른 딜의 판(`DealPanel`) — 목록·상세 2분할. 구간 탭 줄이 스크롤 영역 위에 붙는다
 *   (`GroupTabs`). 고른 딜은 주소가
 *   소유한다 — 고르면 주소가 그 딜의 상세 경로(`/transfers/<id>`)가 된다(`useDealSelection`). 딜 링크는 상세 주소를 가진 앵커로 남고 이 폭의 일반 클릭만 선택으로
 *   가로챈다(`useDealSelect`).
 * - `min-[90rem]`(1440px): 왼쪽 레일(`BoardRail` — 관심 딜·리그·구단·사이트 정보)이 `FilterRail`을 대신한다(3분할).
 *   **이 폭부터 늘어나는 너비는 판이 먼저 받는다** — 목록은 784px에 머물고 판이 760px까지 넓어진 뒤에야 목록이 다시
 *   는다(`calc(100% - 1016px)` = 전체 − 레일 232px − 목록 784px). 목록의 칸은 그 폭이면 다 읽히고, 넓어진 만큼은 이름과 이적료 사이의
 *   빈 자리가 될 뿐이다 — 보도 요약·경로·예측을 읽는 판이 그 너비를 쓴다. 판이 하한(460px)에 닿는 폭(1476px 미만)에서는
 *   목록이 그만큼 내준다.
 *   ⚠ `min-[1440px]`로 쓰지 않는다 — 단위가 다른 임의 브레이크포인트는 `md:`·`lg:`(rem)보다 **앞에** 정렬돼 같은 속성의
 *   `md:`·`lg:` 규칙에 진다(`styling.md`).
 * - 내용 폭은 1920px에서 멈추고 가운데 정렬한다.
 * ⚠ 넓은 화면의 배치는 전부 `md:`·`lg:`·`min-[90rem]:` 접두어로만 더한다 — 그 접두어가 모바일(<768)의 결과를 바꾸지 않게.
 * ⚠ **첫 화면은 "내게 무슨 일이 있었나"부터 말한다** — 머리의 소식이 내가 담은 딜·응원 구단의 딜을 모으고, 2분할의 판도 그 첫 카드를
 *   연다(필터가 없을 때 — `useDealSelection`의 `lead`). 구간별 건수는 구간 탭이 말한다.
 * ⚠ **판은 늘 그린다 — 조회만 2분할일 때 연다**(`active`). 판의 머리는 딜 한 건만으로 서버 HTML에 실리고(넓은 화면의 LCP가
 *   판 제목이다), lg 미만에서는 CSS가 상자째 가린다. 판 안의 조회(보도·예측)는 `useMediaQuery`가 2분할을 확인한 뒤에만 열린다 —
 *   모바일에서 가려진 판이 조회를 내지 않게. 레일·판은 스크롤 영역(`TabScrollArea`) 안에서 `sticky`이고 높이는 데스크톱
 *   상단 바(56px + safe-area)를 뺀 화면 높이다.
 * ⚠ 판·레일·관심 칩에서 여는 로그인 안내는 **지금 보드 주소(필터 + 판에 열린 딜)**로 돌아온다 — 기본값(`/transfers`)이면
 *   로그인 뒤 필터가 풀리고 판이 첫 딜을 연다.
 * ⚠ 로그인 안내는 **한 벌**이다(`SignInDialog`) — 관심 칩·레일의 관심 딜 자리·딜 판의 동작이 문구만 바꿔 쓴다.
 *   다이얼로그는 스크롤 영역 밖에 둔다.
 * ⚠ 이 슬라이스는 에메랄드·`rounded-full`·`shadow-`를 새로 쓰지 않는다 — 엔티티 컴포넌트가
 *   이미 갖는 자리(관심 표시·상태 뱃지·변동폭 화살표)가 전부다.
 */
export function TransferBoardView({
  prefetch,
  initialUserId,
  serverNowMs,
  scopeStartIso,
  spotlightSinceIso,
}: TransferBoardViewProps) {
  // 필터(`?stage=`·`?league=`·`?sort=`·`?club=`·`?watch=`·`?type=`)와 고른 딜(상세 경로 또는 `?deal=`)은 **주소가 소유한다** — SSR 첫 렌더부터 화면 안 이동까지 소스가 하나다
  const { deal: requestedDeal, ...requested } = useBoardFilters();
  const nowMs = useReferenceNowMs(serverNowMs);
  const { search, applied: appliedSearch, changeSearch } = useBoardSearch(requested);
  // 찾기 칸(`FilterRail`)을 펼쳤는가 — 펼친 동안은 칸 위의 높이가 바뀌지 않게 소식을 가린다(아래 `leadRef` 자리)
  const [searchOpen, setSearchOpen] = useState(false);

  // 조회 조립·대기 판정·파생(머리의 소식·구단 칩·필터 판정)은 `model/use-transfer-board`가 소유한다
  const { list, stats, spotlight, filter, known, scope } = useTransferBoard({
    prefetch,
    initialUserId,
    scopeStartIso,
    spotlightSinceIso,
    requested,
    search: appliedSearch,
    serverNowMs,
  });
  const { deals } = list;
  const { clubChips, clubMissing, query, showLoanFilter, showClubFilter, isGuest } = filter;
  // 머리의 소식은 필터도 검색도 없는 보드에만 선다(`useTransferBoard`). 그때 판도 그 첫 카드를 연다(`useDealSelection`의 `lead`)
  const { unfiltered } = spotlight;
  const lead = unfiltered ? (spotlight.entries[0]?.deal ?? null) : null;

  /**
   * 2분할이 서 있는가 — 서버·첫 렌더는 늘 `false`다. 판 자체는 이 값과 무관하게 그린다(아래) — 이 값은 판이 조회를 열어도
   * 되는가(`active`)와 선택 표시(`aria-current`·막대)·주소 정리만 가른다. 모바일에는 "고른 딜"이라는 상태가 없다.
   */
  const split = useMediaQuery(LG_MEDIA_QUERY);
  // 서버가 받아 둔 주소의 딜 — 같은 사용자로 읽은 것만 쓴다(관심 표시가 실려 있다)
  const { ownsPrefetch } = scope;
  const servedDeal = prefetch?.deal;
  const prefetchedDeal = useMemo(
    () =>
      ownsPrefetch && requestedDeal !== null && servedDeal !== undefined
        ? { id: requestedDeal, value: servedDeal }
        : undefined,
    [ownsPrefetch, requestedDeal, servedDeal],
  );
  const { selectedDeal, pending, selectedId, railSelectedId, select } = useDealSelection({
    deals,
    pool: known.pool,
    lead,
    requested: requestedDeal,
    query,
    search: appliedSearch,
    enabled: split,
    settling: list.isPlaceholderData,
    userId: scope.userId,
    prefetched: prefetchedDeal,
    serverNowMs,
  });
  // 이름을 치면 고른 딜을 놓는다(필터를 바꿀 때와 같다) — 안 놓으면 찾은 목록 옆에 찾기 전의 딜이 그대로 열려 있다. 지울 때는 보던 딜을 둔다
  const handleSearchChange = useCallback(
    (next: string) => {
      changeSearch(next);
      if (next !== "") navigateBoard(boardHref(query), "replace");
    },
    [changeSearch, query],
  );
  const signIn = useBoardSignIn({ query, selectedId });

  const [leagueSheetOpen, setLeagueSheetOpen] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);
  // ⚠ 메모된 레일에 내려가는 값은 참조를 고정한다 — 행을 고를 때마다(J/K) 새 값이 내려가면 `memo`가 헛돈다
  const openLeagueSheet = useCallback(() => setLeagueSheetOpen(true), []);
  const openGuide = useCallback(() => setGuideOpen(true), []);
  const guideButton = useMemo(() => <GuideButton onClick={openGuide} />, [openGuide]);

  // 목록 영역 — 구간 탭 줄이 그 머리다(탭 줄이 이 영역 안에서 붙는다)
  const panelRef = useRef<HTMLDivElement>(null);
  // 머리의 소식 자리 — 카드에 포커스가 있을 때도 J/K가 목록으로 이어진다. 구역이 걷혀도 이 요소는 남는다(리스너가 옛 요소에 남지 않게)
  const leadRef = useRef<HTMLDivElement>(null);
  /**
   * 조건을 바꾸면 **새 목록을 처음부터 보인다** — 읽던 자리는 이전 목록의 것이다. 목록 머리(탭 줄)보다 아래로 내려가 있을 때만 그 머리로
   * 되올리고, 아직 거기까지 내려가지 않았으면 화면을 그대로 둔다(`revealPanelTop`).
   * - 주소의 필터가 바뀌었을 때(탭·칩·리그·정렬·뒤로 가기), 그리고 **왼쪽 레일의 찾기 칸**으로 새 검색어를 걸었을 때다.
   * ⚠ 가운데 열의 찾기 칸으로 치는 동안에는 옮기지 않는다(`searchOpen`) — 칸이 이 영역 안에 있어 옮기면 치고 있는 칸이 튄다
   *   (`board.md` 이름 검색 절). 검색어를 지울 때도 옮기지 않는다 — 찾기 전의 자리로 돌려놓는 것은 `useSearchReturn`의 일이다.
   * ⚠ 같은 커밋에서 머리의 소식이 **다시 서면**(구간 탭을 풀어 필터가 없어졌다) 그 높이만큼 목록이 아래로 밀린다 — 그 높이를 빼고
   *   판정해, 탭 줄이 붙어 있던 화면이면 붙은 채로 둔다(누른 탭이 손가락 밑에서 밀려나지 않는다).
   * ⚠ layout effect다 — 새 조건의 화면이 그려지기 전에 옮겨야 한 번에 바뀐다.
   */
  const board = boardHref(query);
  const shownRef = useRef({ board, term: appliedSearch, unfiltered });
  useLayoutEffect(() => {
    const was = shownRef.current;
    shownRef.current = { board, term: appliedSearch, unfiltered };
    const searchedFromRail = was.term !== appliedSearch && appliedSearch !== "" && !searchOpen;
    if (was.board === board && !searchedFromRail) return;
    const panel = panelRef.current;
    if (!panel) return;
    const grown =
      unfiltered && !was.unfiltered
        ? [...(leadRef.current?.children ?? [])].reduce((sum, el) => sum + el.getBoundingClientRect().height, 0)
        : 0;
    revealPanelTop(panel, grown);
  }, [board, appliedSearch, unfiltered, searchOpen]);

  // 찾기가 끝났는가 — 목록에 걸린 검색어까지 비어야 끝이다(한 박자 늦다). 그때 칸을 펼치기 전의 자리로 돌아간다
  const searchSettled = !searchOpen && search === "" && appliedSearch === "";
  const rememberScroll = useSearchReturn(panelRef, searchSettled);
  const handleSearchOpenChange = useCallback(
    (open: boolean) => {
      if (open) rememberScroll();
      setSearchOpen(open);
    },
    [rememberScroll],
  );
  // J/K가 듣는 범위 — 딜 목록만이다. 구간 탭·정렬·필터 칩까지 담은 `panelRef`에 걸면 칩에 포커스가 있을 때도 선택이 바뀐다
  const dealListRef = useRef<HTMLDivElement>(null);
  const handleDealClickCapture = useDealSelect({
    enabled: split,
    selectedId,
    requestedId: requestedDeal,
    listRef: dealListRef,
    leadRef,
    onSelect: select,
  });

  // 머리의 소식이 걷히는 순간(그 안의 "관심 딜만 보기"를 눌렀다) 누른 링크도 함께 사라져 키보드 포커스가 문서 맨 위로 떨어진다 —
  // **포커스가 그 구역 안에 있다가 사라졌을 때만** 목록의 첫 행으로 옮긴다. 다른 컨트롤(칩·검색칸)로 걸렀거나 뒤로·앞으로 가기로
  // 걷혔으면 건드리지 않는다. 사라진 요소는 blur를 내지 않아, 구역 안에서 받은 마지막 포커스가 표지로 남는다
  const focusInLead = useRef(false);
  const wasUnfiltered = useRef(unfiltered);
  useEffect(() => {
    const lost = wasUnfiltered.current && !unfiltered && focusInLead.current && document.activeElement === document.body;
    wasUnfiltered.current = unfiltered;
    if (!unfiltered) focusInLead.current = false;
    if (lost) dealListRef.current?.querySelector<HTMLElement>("a[data-deal-id]")?.focus({ preventScroll: true });
  }, [unfiltered]);

  /**
   * 리그는 URL이 소유한다 — 칩·정렬(`BoardLink`)과 같은 `push`라 뒤로 가기가 리그를 되돌린다.
   * ⚠ 주소는 `dismissOverlaysThen`으로 바꾼다 — 안드로이드에서는 시트가 뒤로 가기용 기록 칸을 쌓아 두고 있어, 그 칸을 걷기 전에
   *   쌓으면 걷는 뒤로 가기가 방금 고른 리그를 되돌린다(`overlay-history`). 다른 환경에서는 곧바로 실행된다.
   */
  const handleLeagueSelect = (next: TransferLeague | null) => {
    setLeagueSheetOpen(false);
    if (next === query.league) return;
    const href = boardHref(withLeague(query, next));
    dismissOverlaysThen(() => navigateBoard(href));
  };

  // ⚠ `nowMs`가 `null`인 것은 서버 시각 없이 마운트된 하이드레이션 전 한 프레임뿐이다(이 앱의
  //   page는 늘 내려준다). 그 프레임은 첫 창 이름을 그리고 카운트다운을 미룬다.
  const trackedWindow = trackedTransferWindow(nowMs ?? 0);
  const countdown = useMemo(() => (nowMs === null ? null : transferWindowCountdown(nowMs)), [nowMs]);
  // 목록의 이름(화면에 그리지 않는 제목) — 고른 탭이 같은 말을 보이게 한다
  const listTitle = `${query.stage === null ? "전체" : GROUP_LABEL[query.stage]} 딜`;

  return (
    <>
      {/* 딜을 고르면 주소가 그 딜의 상세 경로가 된다 — 스크롤 자리는 보드 하나로 둔다(`useScrollRestore`) */}
      <TabScrollArea screen={ROUTES.transferList}>
        <AppBar leading={<AuthStatus />} />

        {/* 받아 둔 목록은 그대로 두고 최신화 실패만 알린다(목록이 없을 때의 실패는 목록 자리가 말한다 — 아래) */}
        {list.error && deals && <StaleBanner noun="딜" onRetry={() => list.refetch()} />}

        {/* 딜 링크의 클릭은 여기서 위임으로 받는다 — lg+의 일반 클릭만 선택으로 바뀐다(`useDealSelect`) */}
        <div onClickCapture={handleDealClickCapture} className="mx-auto flex w-full max-w-[1920px] flex-col">
          {/*
            ⚠ **DOM 순서 = 제목(h1) → 화면 순서다.** h1(`BoardHeader`)이 격자 **밖** 맨 앞에 서고, 격자 안은 화면에 놓인 순서
            그대로 레일 → 가운데 열 → 판이다 — 키보드 Tab이 화면 배치를 따라간다(WCAG 2.4.3). 칸 자리를 따로 적지 않는다
            (자동 배치가 곧 DOM 순서다). lg+에서 h1은 sr-only라 높이가 없다.
            lg 미만에서는 격자와 가운데 열이 상자 없이 풀려(`contents`) 그 자식들이 이 flex 열의 항목이 된다 — 화면 순서도
            DOM 순서 그대로다(제목 → 소식 → 목록).
          */}
          <BoardHeader
            label={trackedWindow.label}
            countdown={countdown}
            nowMs={nowMs}
            serverNowMs={serverNowMs ?? null}
            guide={guideButton}
          />

          {/*
            오른쪽 판은 폭에 비례해 넓힌다(상·하한 사이) — 판이 딜 상세를 대신하는 자리라 경로 카드·이적료·보도가 좁은 고정 폭에
            눌리지 않게, 가운데 목록이 그만큼 내준다. 비율의 기준은 이 격자(내용 폭 — 1920px에서 멈춘다)다.
            ⚠ 하한은 가운데가 무너지지 않는 선이다 — 1024px에서 목록이 640px 아래로 줄면 머리의 소식 카드 석 장과 표의 칸이
              이름을 꺾기 시작한다. 판 하한을 올리려면 그 폭에서 가운데 열부터 다시 잰다.
          */}
          <div className="contents lg:grid lg:grid-cols-[minmax(0,1fr)_clamp(384px,37%,520px)] min-[90rem]:grid-cols-[232px_minmax(0,1fr)_clamp(460px,calc(100%-1016px),760px)]">
            {/* 왼쪽 레일 — 1440 미만에서는 상자째 없다(display:none). 높이는 상단 바(safe-area 포함)를 뺀 화면 높이 */}
            <div className="hidden border-r border-hairline-cool min-[90rem]:sticky min-[90rem]:top-0 min-[90rem]:block min-[90rem]:h-[calc(100dvh-56px-env(safe-area-inset-top))] min-[90rem]:self-start min-[90rem]:overflow-y-auto">
              <BoardRail
                watched={known.watched}
                clubs={clubChips}
                query={query}
                search={search}
                onSearchChange={handleSearchChange}
                showLoanFilter={showLoanFilter}
                showClubFilter={showClubFilter}
                isGuest={isGuest}
                selectedId={railSelectedId}
                onWatchSignInRequired={signIn.promptWatchSignIn}
              />
          </div>

            {/* 가운데 열 — lg+에서 머리 줄 → 소식 → 목록 */}
            <div className="contents lg:flex lg:min-w-0 lg:flex-col">
              {/*
                머리 줄은 가운데 열의 머리다 — 판 전체 폭으로 두면 레일·판이 그 높이만큼 아래에서 시작해, 높이가
                화면 높이에서 상단 바를 뺀 판의 아래(관심 토글)가 첫 화면에서 잘린다.
              */}
              <BoardContextLine
                label={trackedWindow.label}
                countdown={countdown}
                nowMs={nowMs}
                serverNowMs={serverNowMs ?? null}
                guide={guideButton}
              />

              {/* 카드 0장이면 섹션 자체를 그리지 않는다 — 빈 캡션이 첫 화면 세로 공간을 먹지 않게 */}
              {/*
                ⚠ **찾기 칸을 펼친 동안은 가린다**(칸이 가운데 열에 있는 폭 — `min-[90rem]`의 칸은 왼쪽 레일에 붙어 있어 그대로 둔다).
                  소식은 검색어가 걸리는 순간 걷히는데, 그때 걷으면 치고 있는 칸이 소식 높이만큼 튄다(390px에서 208px — 실측).
                  누른 순간에 미리 가려, 치는 동안 칸 위의 높이가 그대로다(`board.md` 이름 검색 절).
              */}
              <div
                ref={leadRef}
                className={searchOpen ? "hidden min-[90rem]:contents" : "contents"}
                onFocusCapture={() => {
                  focusInLead.current = true;
                }}
                onBlurCapture={() => {
                  focusInLead.current = false;
                }}
              >
                {unfiltered && spotlight.entries.length > 0 && (
                  <Spotlight
                    spotlight={spotlight}
                    nowMs={nowMs}
                    selectedId={selectedId}
                    query={query}
                    watchedCount={known.watched.length}
                    isGuest={isGuest}
                    onSignInRequired={signIn.promptPanelSignIn}
                  />
                )}
                {/* 소식이 오는 동안의 자리 — 늦게 들어오며 탭 줄과 목록을 밀지 않게 */}
                {spotlight.pending && <BoardSpotlightSkeleton />}
              </div>

              {/*
                목록 영역 — 구간 탭 줄(붙는다) · 필터 레일 · 딜 목록.
                ⚠ **화면 높이만큼의 자리를 늘 잡아 둔다** — 탭 줄이 붙은 채로 탭을 바꾸거나 이름을 찾아 목록이 몇 건으로 줄면 스크롤 범위가
                  사라져 스크롤 자리가 당겨지고, 누른 탭·치고 있는 칸이 그만큼 아래로 튄다(실측 92px). lg+는 상단 바를 뺀 높이면 탭 줄이
                  붙은 자리가 곧 스크롤의 끝이다.
              */}
              <div
                ref={panelRef}
                className="min-h-dvh md:pt-2 lg:min-h-[calc(100dvh-56px-env(safe-area-inset-top))]"
              >
                <GroupTabs query={query} stats={stats} trailing={<SortLinks query={query} />} />
                <FilterRail
                  clubs={clubChips}
                  query={query}
                  search={search}
                  onSearchChange={handleSearchChange}
                  searchOpen={searchOpen}
                  onSearchOpenChange={handleSearchOpenChange}
                  showLoanFilter={showLoanFilter}
                  showClubFilter={showClubFilter}
                  isGuest={isGuest}
                  onOpenLeague={openLeagueSheet}
                  onWatchSignInRequired={signIn.promptWatchSignIn}
                />

                {/*
                  J/K는 포커스가 이 목록 안에 있을 때만 듣는다(`useDealSelect`).
                  ⚠ 목록이 비어도·받는 중이어도 이 요소는 남긴다 — 사라졌다 새로 생기면 리스너가 옛 요소에 남아 J/K가 듣지 않는다.
                  ⚠ 조건을 바꿔 새 목록을 받는 동안(이전 조건의 목록이 자리 표시로 남아 있다)은 은은하게 흐린다 — 계정이 바뀌는 동안도 같다.
                */}
                <div
                  ref={dealListRef}
                  className={cn("transition-opacity duration-150 ease-otb", list.isPlaceholderData && "opacity-50")}
                >
                  {deals === undefined ? (
                    // ⚠ 에러 화면은 **보여줄 목록이 없을 때만** 띄운다 — 다시 받다 실패해도 받아 둔 목록은 남고, 그때는 위의 배너가 알린다
                    list.error ? (
                      <EmptyState
                        title="딜을 불러오지 못했어요"
                        description={list.error.message}
                        onRetry={() => list.refetch()}
                      />
                    ) : (
                      <BoardListSkeleton />
                    )
                  ) : deals.length === 0 ? (
                    <BoardEmpty
                      query={query}
                      search={appliedSearch}
                      onClearSearch={() => changeSearch("")}
                      clubMissing={clubMissing}
                      watchedCount={known.watched.length}
                      isGuest={isGuest}
                      onSignInRequired={signIn.promptWatchSignIn}
                    />
                  ) : (
                    <BoardDealList
                      title={listTitle}
                      deals={deals}
                      nowMs={nowMs}
                      selectedId={selectedId}
                      more={list.more}
                    />
                  )}
                </div>
              </div>
            </div>

            {/*
              오른쪽 판 — **늘 그린다**(lg 미만은 CSS로 상자째 가린다). 판의 머리(뱃지·이름·경로·이적료)는 딜 한 건만으로
              서버 HTML에 실린다 — 넓은 화면의 LCP가 판 제목이라, 하이드레이션 뒤에 마운트하면 첫 페인트가 그만큼 늦다.
              판 안의 조회(보도·예측)는 2분할이 실제로 섰을 때만 연다(`active`) — 모바일에서 가려진 판이 조회를 내지 않게.
              ⚠ 판 안의 스크롤바를 숨기지 않는다 — 판 본문은 화면보다 길어(1440×900에서 본문 1203px · 보이는 높이 767px)
                막대가 없으면 마우스 사용자가 더 내려갈 내용이 있다는 신호를 받지 못한다. 페이지(`main`) 막대와 오른쪽 끝에
                나란히 서지만 판의 왼쪽 경계선이 두 스크롤 영역을 가른다.
            */}
            {/*
              판의 상세 링크가 지금 주소와 같을 때 보드 기록을 남긴다(`keepBoardEntryOnSameUrlLink`) — 링크의 이동보다 먼저(캡처).
              판에 딜이 열려 있는 동안 **로그인 뒤 돌아올 주소**를 단다(`RETURN_PATH_ATTR`) — 주소가 그 딜의 상세 경로라, 상단 바
              "로그인"이 지금 주소로 돌아오면 보드가 아니라 상세가 뜬다. 판의 로그인 안내와 같은 보드 주소(`?deal=`)다.
            */}
            <BoardPanelSlot
              deal={selectedDeal}
              pending={pending}
              returnPath={signIn.returnPath}
              userId={scope.userId}
              nowMs={nowMs}
              active={split}
              onSignInRequired={signIn.promptPanelSignIn}
            />
          </div>
        </div>
      </TabScrollArea>

      {/* 다시 온 방문자에게 홈 화면에 추가를 권한다 — 탭바 위에 뜬다 */}
      <InstallBanner />
      <BottomTabBar />

      {/*
        ⚠ `TabScrollArea` **밖**이다 — `Sheet`가 `absolute`라 스크롤 영역 안에 두면 스크롤한 만큼
          화면 밖에 뜬다(`SignInDialog`를 밖에 두는 것과 같은 이유).
      */}
      <LeagueSheet
        open={leagueSheetOpen}
        league={query.league}
        onSelect={handleLeagueSelect}
        onClose={() => setLeagueSheetOpen(false)}
      />

      <GuideSheet open={guideOpen} onClose={() => setGuideOpen(false)} />

      {/* 로그인 안내 — 프레임 직속 자리에 한 벌(`Dialog`가 `absolute`다). 문구·돌아올 곳만 자리마다 다르다 */}
      <SignInDialog {...signIn.dialog} />
    </>
  );
}
