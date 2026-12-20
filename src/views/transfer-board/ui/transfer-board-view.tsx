"use client";

import { useCallback, useMemo, useRef, useState } from "react";
import {
  TRANSFER_DEAL_LIMIT,
  type TransferClub,
  type TransferDealListItem,
  type TransferLeague,
} from "@/entities/transfer";
import { LG_MEDIA_QUERY, ROUTES, trackedTransferWindow, transferWindowCountdown } from "@/shared/config";
import { cn, formatCount, useReferenceNowMs } from "@/shared/lib";
import { EmptyState, SignInDialog, SiteInfoLinks, StaleBanner } from "@/shared/ui";
import { AppBar } from "@/widgets/app-bar";
import { AuthStatus } from "@/widgets/auth-status";
import { BottomTabBar } from "@/widgets/bottom-tab-bar";
import { TabScrollArea } from "@/widgets/tab-scroll-area";
import { boardHref, withLeague } from "../lib/board-href";
import { useBoardSearch } from "../model/use-board-search";
import { useBoardSignIn } from "../model/use-board-sign-in";
import { navigateBoard, useBoardFilters } from "../model/use-board-filters";
import { useDealSelection } from "../model/use-deal-selection";
import { useTransferBoard } from "../model/use-transfer-board";
import { BoardHeader } from "./board-header";
import { BoardBrowseLinks, BoardEmpty } from "./board-list-parts";
import { BoardPanelSlot } from "./board-panel-slot";
import { BoardRail } from "./board-rail";
import { BoardSections } from "./board-sections";
import { FilterRail } from "./filter-rail";
import { GroupTabs } from "./group-tabs";
import { GuideButton, GuideSheet } from "./guide-sheet";
import { IndexBand } from "./index-band";
import { LeagueSheet } from "./league-sheet";
import { RumorCarousel } from "./rumor-carousel";
import { SortLinks } from "./sort-links";
import { TransferBoardSkeleton } from "./transfer-board-skeleton";
import { useDealSelect } from "./use-deal-select";
import { useGroupJump } from "./use-group-jump";
import { useMediaQuery } from "./use-media-query";

interface TransferBoardViewProps {
  /** 서버 프리페치 결과 — 실패하면 undefined가 오고 클라이언트가 조회한다 */
  initialDeals?: TransferDealListItem[];
  /** 서버가 읽은 내 응원 구단 — 구단 칩의 순서를 첫 렌더부터 맞춘다(비로그인·조회 실패면 `undefined`) */
  initialFollowedClubs?: TransferClub[];
  /**
   * 서버가 본 로그인 사용자.
   * ⚠ 이게 없으면 프리페치가 무의미해진다 — `transferKeys.list`가 userId로 스코프돼 있어
   *   복원 전 `undefined` 키로 찾으면 서버가 채운 캐시에 닿지 못하고 다시 조회한다.
   */
  initialUserId?: string;
  /** 서버가 렌더한 시각 — 상대시각·캐러셀 3일 판정·마감 카운트다운의 첫 값이 이걸 본다 */
  serverNowMs?: number;
  /** 보드 범위 시작(분 단위 ISO) — 서버가 쿼리 키·조회 조건에 쓴 값 그대로다 */
  scopeStartIso: string;
}

/**
 * 이적시장 보드.
 *
 * 위→아래(모바일): 앱바 · 최근 3일 소식 캐러셀 · 이적시장 헤더(창 · 추적 건수 · 개장/마감 카운트다운) ·
 * 구간 점프 탭 + 정렬(한 줄, `GroupTabs`) · 필터 레일(리그 버튼 + 관심 칩 + 구단 칩, `FilterRail`) ·
 * 구간들(긴 구간은 접혀 있고, 맨 아래에 잠잠한 루머가 접혀 있다 — `BoardSections`).
 * ⚠ 이동·정렬·필터가 **각각 다른 형태**(밑줄 탭 · 텍스트 링크 · 칩)인 것이 규약이다 — 셋이 같은 칩 모양으로
 *   세 줄 쌓여 있을 때 전부 필터로 읽혔다.
 *
 * 폭이 늘면 **판을 늘린다 — 화면을 바꾸지 않는다**(같은 라우트·같은 데이터·같은 컴포넌트):
 * - md(768+): 목록 행이 표의 열로 펼쳐지고(`DealRow`), 소식이 한 줄 그리드가 된다.
 * - lg(1024+): 머리에 지수 띠(`IndexBand`), 오른쪽에 고른 딜의 판(`DealPanel`) — 목록·상세 2분할. 고른 딜은 주소가
 *   소유한다 — 고르면 주소가 그 딜의 상세 경로(`/transfers/<id>`)가 된다(`useDealSelection`). 딜 링크는 상세 주소를 가진 앵커로 남고 이 폭의 일반 클릭만 선택으로
 *   가로챈다(`useDealSelect`).
 * - `min-[90rem]`(1440px): 왼쪽 레일(`BoardRail` — 관심 딜·리그·구단)이 `FilterRail`을 대신한다(3분할).
 *   ⚠ `min-[1440px]`로 쓰지 않는다 — 단위가 다른 임의 브레이크포인트는 `md:`·`lg:`(rem)보다 **앞에** 정렬돼 같은 속성의
 *   `md:`·`lg:` 규칙에 진다(`styling.md`).
 * - 내용 폭은 1920px에서 멈추고 가운데 정렬한다.
 * ⚠ 모바일(<768)의 결과는 바꾸지 않는다 — 넓은 화면의 배치는 전부 `md:`·`lg:`·`min-[90rem]:` 접두어로만 더한다.
 * ⚠ **판은 늘 그린다 — 조회만 2분할일 때 연다**(`active`). 판의 머리는 목록 데이터만으로 서버 HTML에 실리고(넓은 화면의 LCP가
 *   판 제목이다), lg 미만에서는 CSS가 상자째 가린다. 판 안의 조회(보도·예측)는 `useMediaQuery`가 2분할을 확인한 뒤에만 열린다 —
 *   모바일에서 가려진 판이 조회를 내지 않게. 레일·판은 스크롤 영역(`TabScrollArea`) 안에서 `sticky`이고 높이는 데스크톱
 *   상단 바(56px + safe-area)를 뺀 화면 높이다.
 * ⚠ 판·레일·관심 칩에서 여는 로그인 안내는 **지금 보드 주소(필터 + 판에 열린 딜)**로 돌아온다 — 기본값(`/transfers`)이면
 *   로그인 뒤 필터가 풀리고 판이 첫 딜을 연다.
 *
 * ⚠ **첫 화면만 SSR이고 필터·정렬·선택은 서버를 부르지 않는다** — 서버는 범위 안 딜 전체를 한 번 내리고, 필터를 바꾸면
 *   주소만 바꿔(`navigateBoard`) 같은 목록으로 다시 계산한다. 서버가 새로 줄 것이 없는 이동에 서버 렌더를 기다리지 않는다.
 * ⚠ 로그인 안내는 **한 벌**이다(`SignInDialog`) — 관심 칩·레일의 관심 딜 자리·딜 판의 동작이 문구만 바꿔 쓴다.
 *   다이얼로그는 스크롤 영역 밖에 둔다.
 * ⚠ 이 슬라이스는 에메랄드·`rounded-full`·`shadow-`를 새로 쓰지 않는다 — 엔티티 컴포넌트가
 *   이미 갖는 자리(관심 표시·상태 뱃지·변동폭 화살표)가 전부다.
 */
export function TransferBoardView({
  initialDeals,
  initialFollowedClubs,
  initialUserId,
  serverNowMs,
  scopeStartIso,
}: TransferBoardViewProps) {
  // 필터(`?league=`·`?sort=`·`?club=`·`?watch=`·`?type=`)와 고른 딜(상세 경로 또는 `?deal=`)은 **주소가 소유한다** — SSR 첫 렌더부터 화면 안 이동까지 소스가 하나다
  const { deal: requestedDeal, ...requested } = useBoardFilters();
  const nowMs = useReferenceNowMs(serverNowMs);
  const { search, applied: appliedSearch, changeSearch } = useBoardSearch(requested);

  // 조회·대기 판정·파생(캐러셀·구간·건수·필터 판정)은 `model/use-transfer-board`가 소유한다
  const { deals, rumors, board, filter, userId } = useTransferBoard({
    initialDeals,
    initialFollowedClubs,
    initialUserId,
    scopeStartIso,
    requested,
    search: appliedSearch,
    nowMs,
    serverNowMs,
  });
  const { tracked, groups, layouts, counts, quiet, reportScale } = board;
  const { clubChips, query, watchedCount, showLoanFilter, showClubFilter, isGuest } = filter;
  const allDeals = deals.data;

  /**
   * 2분할이 서 있는가 — 서버·첫 렌더는 늘 `false`다. 판 자체는 이 값과 무관하게 그린다(아래) — 이 값은 판이 조회를 열어도
   * 되는가(`active`)와 선택 표시(`aria-current`·막대)·주소 정리만 가른다. 모바일에는 "고른 딜"이라는 상태가 없다.
   */
  const split = useMediaQuery(LG_MEDIA_QUERY);
  const { selectedDeal, selectedId, railSelectedId, select } = useDealSelection({
    deals: allDeals,
    layouts,
    quiet,
    requested: requestedDeal,
    query,
    search: appliedSearch,
    enabled: split,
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
  // ⚠ 메모된 레일·띠에 내려가는 값은 참조를 고정한다 — 행을 고를 때마다(J/K) 새 값이 내려가면 `memo`가 헛돈다
  const openLeagueSheet = useCallback(() => setLeagueSheetOpen(true), []);
  const openGuide = useCallback(() => setGuideOpen(true), []);
  const guideButton = useMemo(() => <GuideButton onClick={openGuide} />, [openGuide]);
  // 구간 점프·활성 칩 판정(DOM 메커니즘)은 `use-group-jump`가 소유한다
  const {
    panelRef,
    active: activeGroup,
    jump,
  } = useGroupJump(groups.map((group) => group.key));
  // J/K가 듣는 범위 — 구간 목록만이다. 구간 탭·정렬·필터 칩까지 담은 `panelRef`에 걸면 칩에 포커스가 있을 때도 선택이 바뀐다
  const dealListRef = useRef<HTMLDivElement>(null);
  const handleDealClickCapture = useDealSelect({
    enabled: split,
    selectedId,
    requestedId: requestedDeal,
    listRef: dealListRef,
    onSelect: select,
  });

  /** 리그는 URL이 소유한다 — `replace`라 뒤로가기 스택에 리그 변경이 쌓이지 않는다 */
  const handleLeagueSelect = (next: TransferLeague | null) => {
    setLeagueSheetOpen(false);
    if (next !== query.league) navigateBoard(boardHref(withLeague(query, next)), "replace");
  };

  // ⚠ `nowMs`가 `null`인 것은 서버 시각 없이 마운트된 하이드레이션 전 한 프레임뿐이다(이 앱의
  //   page는 늘 내려준다). 그 프레임은 첫 창 이름을 그리고 카운트다운을 미룬다.
  const trackedWindow = trackedTransferWindow(nowMs ?? 0);
  // 시각을 원시값으로 풀지 않고 묶어 내린다 — `IndexBand`가 memo라 참조를 기준 시각에 고정한다
  const countdown = useMemo(() => (nowMs === null ? null : transferWindowCountdown(nowMs)), [nowMs]);

  return (
    <>
      {/* 딜을 고르면 주소가 그 딜의 상세 경로가 된다 — 스크롤 자리는 보드 하나로 둔다(`useScrollRestore`) */}
      <TabScrollArea screen={ROUTES.transferList}>
        <AppBar leading={<AuthStatus />} />

        {/* ⚠ 화면 제목(h1)은 sr-only가 아니라 `BoardHeader`의 보이는 "이적시장"이다(lg+에서는 그 요소가 sr-only로 남는다) —
            이 화면은 제목을 실제로 그리므로 sr-only를 더 두면 같은 글자가 두 번 읽힌다.
            ⚠ 단 `BoardHeader`는 보드가 있을 때만 그려진다 — 로딩·조회 실패 분기에서는 h1이 0개가 되므로
              그때만 sr-only로 둔다(EmptyState의 title은 <p>다 — `app/not-found.tsx`와 같은 사정). */}
        {!allDeals && <h1 className="sr-only">이적시장</h1>}

        {deals.isLoading && <TransferBoardSkeleton />}

        {/*
          ⚠ 에러 화면은 **보여줄 데이터가 없을 때만** 띄운다. 리페치가 실패해도 data는 유지되므로,
            조건을 나누지 않으면 에러 박스와 정상 보드가 한 화면에 공존한다.
        */}
        {deals.error && !allDeals && (
          <EmptyState
            title="딜을 불러오지 못했어요"
            description={deals.error.message}
            onRetry={() => deals.refetch()}
          />
        )}

        {/* 캐시된 보드는 그대로 두고 최신화 실패만 알린다 */}
        {deals.error && allDeals && <StaleBanner noun="딜" onRetry={() => deals.refetch()} />}

        {allDeals && (
          // 계정이 바뀌는 동안(placeholderData) 이전 보드가 남아 있다는 걸 은은하게 알린다
          // 딜 링크의 클릭은 여기서 위임으로 받는다 — lg+의 일반 클릭만 선택으로 바뀐다(`useDealSelect`)
          <div
            onClickCapture={handleDealClickCapture}
            className={cn(
              "mx-auto flex w-full max-w-[1920px] flex-col transition-opacity duration-150 ease-otb",
              deals.isPlaceholderData && "opacity-50",
            )}
          >
            {/*
              ⚠ **DOM 순서 = 제목(h1) → 화면 순서다.** h1(`BoardHeader`)이 격자 **밖** 맨 앞에 서고, 격자 안은 화면에 놓인 순서
              그대로 레일 → 가운데 열 → 판이다 — 키보드 Tab이 화면 배치를 따라간다(WCAG 2.4.3). 칸 자리를 따로 적지 않는다
              (자동 배치가 곧 DOM 순서다). lg+에서 h1은 sr-only라 높이가 없다.
              lg 미만에서는 격자와 가운데 열이 상자 없이 풀려(`contents`) 그 자식들이 이 flex 열의 항목이 된다 — 그래서 소식
              캐러셀이 `order-first`로 제목 위에 보인다(모바일 화면은 소식 → 제목이다. 제목 블록에는 포커스 갈 곳이 없어
              Tab 순서는 화면과 같다).
            */}
            <BoardHeader
              label={trackedWindow.label}
              countdown={countdown}
              totalCount={tracked.length}
              serverNowMs={serverNowMs ?? null}
              guide={guideButton}
            />

            {/*
              오른쪽 판은 폭에 비례해 넓힌다(상·하한 사이) — 판이 딜 상세를 대신하는 자리라 경로 카드·이적료·보도가 좁은 고정 폭에
              눌리지 않게, 가운데 목록이 그만큼 내준다. 비율의 기준은 이 격자(내용 폭 — 1920px에서 멈춘다)다.
              ⚠ 하한은 가운데가 무너지지 않는 선이다 — 1024px에서 목록이 640px 아래로 줄면 머리의 지수 띠(`IndexBand`)가 칸에 라벨을
                다 담지 못한다(판 하한 400px에서 "합의 …"로 잘렸다). 판 하한을 올리려면 지수 띠부터 다시 잰다.
            */}
            <div className="contents lg:grid lg:grid-cols-[minmax(0,1fr)_clamp(384px,37%,520px)] min-[90rem]:grid-cols-[232px_minmax(0,1fr)_clamp(460px,32%,620px)]">
              {/* 왼쪽 레일 — 1440 미만에서는 상자째 없다(display:none). 높이는 상단 바(safe-area 포함)를 뺀 화면 높이 */}
              <div className="hidden border-r border-hairline-cool min-[90rem]:sticky min-[90rem]:top-0 min-[90rem]:block min-[90rem]:h-[calc(100dvh-56px-env(safe-area-inset-top))] min-[90rem]:self-start min-[90rem]:overflow-y-auto">
                <BoardRail
                  deals={allDeals}
                  tracked={tracked}
                  clubs={clubChips}
                  query={query}
                  search={search}
                  appliedSearch={appliedSearch}
                  onSearchChange={handleSearchChange}
                  showLoanFilter={showLoanFilter}
                  showClubFilter={showClubFilter}
                  isGuest={isGuest}
                  selectedId={railSelectedId}
                  onWatchSignInRequired={signIn.promptWatchSignIn}
                />
              </div>

              {/* 가운데 열 — lg+에서 지수 띠 → 소식 → 목록 */}
              <div className="contents lg:flex lg:min-w-0 lg:flex-col">
                {/*
                  지수 띠는 가운데 열의 머리다 — 판 전체 폭으로 두면 레일·판이 그 높이만큼 아래에서 시작해, 높이가
                  화면 높이에서 상단 바를 뺀 판의 아래(관심 토글)가 첫 화면에서 잘린다.
                */}
                <IndexBand
                  deals={tracked}
                  windowLabel={trackedWindow.label}
                  countdown={countdown}
                  serverNowMs={serverNowMs ?? null}
                  guide={guideButton}
                />

                {/* 카드 0장이면 섹션 자체를 그리지 않는다 — 빈 캡션이 첫 화면 세로 공간을 먹지 않게 */}
                {rumors.length > 0 && (
                  <div className="order-first lg:order-none">
                    <RumorCarousel rumors={rumors} nowMs={nowMs} />
                  </div>
                )}

                {/* 구간 섹션들을 담으므로 점프 훅의 ref가 여기 붙는다 */}
                <div ref={panelRef} className="md:pt-2">
                  <GroupTabs
                    counts={counts}
                    active={activeGroup}
                    onJump={jump}
                    trailing={<SortLinks query={query} />}
                  />
                  <FilterRail
                    clubs={clubChips}
                    query={query}
                    search={search}
                    onSearchChange={handleSearchChange}
                    showLoanFilter={showLoanFilter}
                    showClubFilter={showClubFilter}
                    isGuest={isGuest}
                    onOpenLeague={openLeagueSheet}
                    onWatchSignInRequired={signIn.promptWatchSignIn}
                  />

                  {/*
                    J/K는 포커스가 이 목록 안에 있을 때만 듣는다(`useDealSelect`). 상자를 만들지 않아(`contents`) 구간의
                    sticky 머리는 그대로 바깥 패널을 기준으로 붙는다.
                    ⚠ 목록이 비어도 이 요소는 남긴다 — 사라졌다 새로 생기면 리스너가 옛 요소에 남아 J/K가 듣지 않는다.
                  */}
                  <div ref={dealListRef} className="contents">
                    {groups.length === 0 && quiet.length === 0 ? (
                      <BoardEmpty
                        query={query}
                        search={appliedSearch}
                        onClearSearch={() => changeSearch("")}
                        watchedCount={watchedCount}
                        isGuest={isGuest}
                        onSignInRequired={signIn.promptWatchSignIn}
                      />
                    ) : (
                      <BoardSections
                        layouts={layouts}
                        quiet={quiet}
                        nowMs={nowMs}
                        sort={query.sort}
                        expanded={query.watch || query.type !== null || appliedSearch !== ""}
                        reportScale={reportScale}
                        selectedId={selectedId}
                      />
                    )}
                  </div>

                  {/*
                    잘림 안내 — 판정은 **응답 길이만으로** 한다(서버 카운트와 비교하면 리페치 시점이
                    달라 잘못된 안내가 뜬다). 리그 필터 전 전체 수가 기준이다 — 잘린 것은 응답이다.
                  */}
                  {allDeals.length >= TRANSFER_DEAL_LIMIT && (
                    <p className="px-5 pb-1 pt-4 text-center text-[12px] text-ink-mute-2">
                      딜은 {formatCount(TRANSFER_DEAL_LIMIT)}건까지만 표시하고 있어요.
                    </p>
                  )}

                  <BoardBrowseLinks />
                  {/*
                    사이트 정보 — 비로그인이 개인정보처리방침에 닿는 자리다(`SiteInfoLinks` 주석). 보드가 첫 화면이라 여기 둔다.
                  */}
                  <SiteInfoLinks className="mt-2 border-t border-hairline px-5 pt-2 lg:pb-8" />
                </div>
              </div>

              {/*
                오른쪽 판 — **늘 그린다**(lg 미만은 CSS로 상자째 가린다). 판의 머리(뱃지·이름·경로·이적료)는 목록 데이터만으로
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
                returnPath={signIn.returnPath}
                userId={userId}
                nowMs={nowMs}
                active={split}
                onSignInRequired={signIn.promptPanelSignIn}
              />
            </div>
          </div>
        )}
      </TabScrollArea>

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
