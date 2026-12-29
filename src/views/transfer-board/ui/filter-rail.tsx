"use client";

import { Bell, ChevronDown, ChevronLeft, ChevronRight, Search } from "lucide-react";
import { memo, useEffect, useRef, type MouseEvent } from "react";
import { flushSync } from "react-dom";
import { cn, useBackDismiss } from "@/shared/lib";
import { chipClassName, Icon } from "@/shared/ui";
import { type BoardQuery, boardHref } from "../lib/board-href";
import { leagueLabel } from "../lib/league-options";
import { isTouchInput, pinBelowStickyBar } from "../lib/scroll-area";
import type { ClubOption } from "../model/use-transfer-board";
import { BoardLink } from "./board-link";
import { BoardSearch } from "./board-search";
import { ClearFilterMark, ClubChip } from "./chip-marks";
import { useRailOverflow } from "./use-rail-overflow";

interface FilterRailProps {
  /** 칩으로 그릴 구단 — 내 응원 구단이 앞, 그 뒤는 딜 수 많은 순. 고르는 판정(상한·선택된 구단)은 `useTransferBoard`가 갖는다 */
  clubs: readonly ClubOption[];
  /** 지금 필터 — URL이 소유한다. 소식이 없는 구단이면 켜진 칩이 없고 목록 자리의 빈 화면이 푸는 길을 갖는다(`BoardEmpty`) */
  query: BoardQuery;
  /** 입력칸에 친 검색어(`useBoardSearch`) */
  search: string;
  onSearchChange: (next: string) => void;
  /** 찾기 칸을 펼쳤는가 — 뷰가 갖는다(펼친 동안 뷰가 칸 위의 소식을 가린다 — 아래 주석) */
  searchOpen: boolean;
  onSearchOpenChange: (open: boolean) => void;
  /** 임대 칩을 그리는가 — 판정은 모델이 갖는다(왼쪽 레일과 같은 판정) */
  showLoanFilter: boolean;
  /** 구단 칩을 그리는가 — 위와 같다 */
  showClubFilter: boolean;
  /** 비로그인인가(복원 전에는 서버가 본 사용자로 판정한다 — `useTransferBoard`) — 관심 칩이 필터 대신 로그인 안내를 연다 */
  isGuest: boolean;
  onOpenLeague: () => void;
  /** 비로그인이 관심 칩을 눌렀다 — 안내는 뷰가 프레임 직속 자리에 한 벌 렌더한다(`SignInDialog` 주석) */
  onWatchSignInRequired: () => void;
}

const CHIP_LAYOUT = "inline-flex items-center gap-1 whitespace-nowrap";

/** 고른 구단 칩을 들일 때 줄 양 끝에 남기는 틈(px) — md+의 흐림·넘기기 버튼(40px) 밑에 서지 않게 */
const CHIP_REVEAL_MARGIN_PX = 40;

/**
 * md+에서 칩 줄의 넘친 쪽 끝을 흐린다 — 가로 스크롤바 대신 "더 있다"를 알리는 신호(아래 주석). 넘친 쪽에만 건다.
 * ⚠ 완성된 클래스 문자열로 둔다(Tailwind는 소스 텍스트에서 클래스를 훑는다 — 조립하면 생성되지 않는다). `-webkit-mask-image`는
 *   빌드(Lightning CSS)가 붙인다(빌드 산출물 확인) — 손으로 병기하지 않는다.
 */
const RAIL_FADE = {
  both: "md:[mask-image:linear-gradient(to_right,transparent,black_40px,black_calc(100%-40px),transparent)]",
  back: "md:[mask-image:linear-gradient(to_right,transparent,black_40px)]",
  forward:
    "md:[mask-image:linear-gradient(to_left,transparent,black_40px)]",
} as const;

/** 넘기기 버튼 — md+에서 넘친 쪽에만 선다. 칩 줄 끝에 겹쳐 놓는다(줄의 흐린 끝 위) */
const PAGER =
  "absolute inset-y-0 my-auto hidden size-7 place-items-center rounded-sm border border-hairline bg-canvas text-ink-secondary transition-colors duration-150 ease-otb hover:bg-canvas-soft md:grid";

/**
 * 필터 레일 — 왼쪽에 이름 찾기(아래 줄에 입력칸을 편다)와 리그 버튼(시트를 연다)을 고정하고 그 뒤로 관심 칩 · 임대 칩 · 구단 칩이 흐른다. 보드의 **필터는 이 한 줄이 전부**다
 * (구간 탭은 진전 단계로 가르는 큰 갈래, 정렬은 순서 — 다른 줄·다른 형태다. 탭을 바꿔도 이 줄의 필터는 그대로 걸려 있다).
 *
 * 팬이 이적 소식을 읽는 단위는 리그가 아니라 **구단**이다 — 리그 필터는 목록을 5분의 1로밖에 줄이지 못한다. 리그는
 * 구단 칩의 범위를 고르는 상위 선택으로 남는다(리그를 바꾸면 구단 필터는 풀린다 — 뷰의 `handleLeagueSelect`).
 *
 * ⚠ 이름 찾기는 칩·리그와 달리 주소에 실리지 않는다(`useBoardSearch`) — 켜져 있으면 버튼이 켜진 칩 모양이고, 다시 누르면 지우고 접는다.
 * ⚠ **찾기 칸은 치는 동안 제자리에 있어야 한다**(`board.md` 이름 검색 절) — 손가락으로 누르는 기기에서는 칸에 커서가 놓일 때 이 레일을
 *   스크롤 영역 맨 위에 세운다(`pinBelowStickyBar`). 자판이 화면 아래쪽을 덮어, 칸이 제자리에 있으면 칸도 결과도 자판 뒤다. 그 뒤로
 *   칸 위의 높이는 바뀌지 않고(뷰가 소식을 가린다) 목록이 짧아져도 그 자리가 유지된다(뷰가 목록의 최소 높이를 잡는다).
 *   포커스는 `preventScroll`로 준다 — 자리를 여기서 잡았으니 브라우저가 화면을 밀어 다시 맞추지 않게 한다.
 * ⚠ **모바일에서는 찾는 동안 칩 줄을 접는다** — 자판이 뜨면 남는 화면이 결과 두세 줄이라, 칸이 칩 줄의 자리에 서서 그 높이를 결과에
 *   내준다. 칩 줄은 지우지 않고 가린다(`max-md:hidden`). 돋보기도 함께 가려지므로 **닫는 것은 칸 옆의 `취소`다**. 접고 펴는 것은 칸을
 *   여닫는 순간뿐이라 치는 동안 칸의 자리는 그대로다. md+는 칩 줄과 칸이 함께 서고 돋보기를 다시 눌러 닫는다.
 * ⚠ **안드로이드의 뒤로 가기도 찾기를 닫는다**(`useBackDismiss`) — 찾는 동안 기록 칸을 하나 쌓아 두고, `취소`로 닫으면 그 칸을 걷는다.
 *   결과에서 딜을 열었다 돌아오면 찾던 보드가 되살아나므로(`useBoardSearch`) 그 칸도 다시 선다.
 * ⚠ **고른 구단 칩은 보이는 곳에 둔다** — 주소·뒤로 가기로 들어온 필터의 칩은 줄 저 뒤에 있을 수 있다. 구단이 바뀔 때만 줄을 민다(관심·임대
 *   칩은 줄의 맨 앞이라 처음부터 보인다). 이미 보이면(화면에서 누른 칩) 움직이지 않는다. `scrollIntoView`를 쓰지 않는다(`board.md`).
 * ⚠ **칩은 이동이다(`BoardLink`)** — 상태를 URL이 소유하므로 정렬 링크와 같은 형태다(`board.md` "필터는 색인
 *   대상인가": 같은 집합의 부분집합이라 색인 대상은 아니고 canonical에서 떨어진다). 누르면 주소만 바꾸고(Next 서버 렌더를
 *   부르지 않는다) 바뀐 조건의 목록은 보드의 조회가 받는다. 선택 표시는 `aria-current="page"`, 형태는 `chipClassName`(잉크, 에메랄드 아님).
 * ⚠ **관심 칩은 비로그인에게만 `button`이다.** 담은 딜이 없는 사람에게 필터를 걸어 빈 보드를 보여 주는 대신 로그인
 *   안내를 연다(이동이 아니라 동작이라 앵커가 아니다). 이미 `?watch=1`로 들어온 비로그인(공유 링크)에게는 링크로
 *   그려 필터를 풀 수 있게 한다. 서버 HTML도 같은 판정이다 — 익명에게 늘 빈 보드인 `?watch=1`을 크롤 가능한 앵커로
 *   내보내지 않는다.
 * ⚠ **임대 칩**(`?type=loan`)은 임대 계열 딜(임대·완전 영입 전환·조기 복귀·임대 연장)만 남긴다. 구간(진전 축)으로 나누지 않고
 *   칩으로 거른다 — 형태는 진전과 직교하는 축이라 구간에 넣으면 임대 오피셜이 오피셜 구간에서 빠진다. 리그 안에 임대 딜이 없으면
 *   그리지 않는다(켜져 있으면 풀 수 있게 그린다). 관심 칩처럼 켜지면 ×가 붙는다.
 * ⚠ **`전체 구단` 칩이 없다.** 필터 없음이 기본 상태라 그 칩은 늘 켜져 있는 장식이었다 → 선택된 칩에 ×를 붙이고 그 칩의
 *   링크가 필터를 푼다(`href`가 구단 `null`). 칩 하나가 줄고 "무엇이 걸려 있는가"가 또렷해진다.
 * ⚠ **칩에 건수를 적지 않는다.** 순서가 이미 건수순이고, 누르면 탭 줄이 건수를 말한다 — 한 화면에 숫자 20개가
 *   붙어 있던 것이 정신없어 보인 원인 중 하나였다.
 * ⚠ 응원 구단 표시(하트)와 관심 칩의 종은 **잉크다(에메랄드 아님)** — 이 슬라이스는 에메랄드를 새로 쓰지 않는다. 아이콘이
 *   형태를 지고 sr-only 글자가 같은 뜻을 준다.
 * ⚠ 리그 버튼은 그냥 `button`이다 — `aria-haspopup`을 붙이지 않는다(과한 ARIA는 없느니만 못하다).
 * ⚠ `memo`다 — 보드는 행을 고를 때마다(J/K·클릭) 다시 그려지는데 이 레일의 값은 그대로다. 그래서 넘기는 값은 원시값이거나
 *   메모된 참조여야 한다(뷰가 지킨다).
 * ⚠ 고를 구단이 둘 미만이면 구단 칩을 그리지 않는다(리그 버튼과 관심 칩만 남는다). 단 선택된 구단이 있으면 풀 길이
 *   있어야 하므로 그린다.
 * ⚠ **`min-[90rem]`에서는 숨는다** — 그 폭에서는 왼쪽 레일(`BoardRail`)이 리그·관심·구단을 세로로 늘어놓는다(리그 시트도
 *   그 폭에서는 쓰지 않는다). 두 자리가 같은 링크(`boardHref`)를 만든다.
 * ⚠ 칩 레일은 화면 오른쪽 끝까지 흐른다(`-mr-5 pr-5`) — 오른쪽에 여백이 남으면 거기서 끝나는 것처럼 보인다.
 * ⚠ **md+에서도 가로 스크롤바를 그리지 않는다** — 칩 줄은 거의 늘 넘쳐서 막대가 상시 한 줄을 차지했다. 대신 넘친 쪽 끝을
 *   흐리고(`RAIL_FADE`) 그 끝에 넘기기 버튼(‹ ›)을 세운다 — 마우스로 숨은 칩에 닿는 수단이다(트랙패드·터치는 그대로 밀고,
 *   키보드는 Tab이 칩마다 멈추며 브라우저가 그 칩을 보이는 곳으로 끌어온다). 버튼은 그래서 포커스 순서에 넣지 않는다
 *   (`tabIndex={-1}` + `aria-hidden` — 같은 칩에 닿는 키보드 경로가 이미 있고, 스크린리더에 장식 버튼 둘을 더 읽히지 않는다).
 *   줄바꿈(`flex-wrap`)은 택하지 않았다 — 구단 칩을 다 펼치면 1024px의 가운데 열에서 여러 줄이 되어 목록이 그만큼 밀린다.
 *   모바일은 그대로다(막대가 원래 숨어 있고 손가락으로 민다 — 버튼·흐림은 md+에만 있다).
 */
export const FilterRail = memo(function FilterRail({
  clubs,
  query,
  search,
  onSearchChange,
  searchOpen,
  onSearchOpenChange,
  showLoanFilter,
  showClubFilter,
  isGuest,
  onOpenLeague,
  onWatchSignInRequired,
}: FilterRailProps) {
  const { league, watch, type } = query;
  // 찾기 칸은 누를 때 펼친다 — 늘 두면 모바일 첫 화면에서 목록이 그만큼 밀린다. 찾던 이름이 있으면 접혀 있을 수 없다
  const searchShown = searchOpen || search !== "";
  const rootRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const toggleRef = useRef<HTMLButtonElement>(null);
  const handleSearchClose = () => {
    flushSync(() => {
      onSearchOpenChange(false);
      onSearchChange("");
    });
    // 칸과 `취소`가 함께 사라진다 — 포커스가 문서로 빠지지 않게 칸을 연 단추로 돌려준다
    toggleRef.current?.focus({ preventScroll: true });
  };
  // 안드로이드의 뒤로 가기는 찾기를 닫는다(시트·다이얼로그와 같은 장치) — 자판이 떠 있으면 첫 번째 뒤로 가기는 자판만 내리고
  // (자판이 그 키를 가져간다), 그다음 것이 여기로 온다. 이 장치가 없으면 그 뒤로 가기가 찾던 보드를 통째로 떠난다.
  useBackDismiss(searchShown, handleSearchClose, "state");
  const handleSearchToggle = () => {
    if (searchShown) {
      handleSearchClose();
      return;
    }
    // 누른 그 순간에 커서를 둔다 — 렌더를 기다렸다 포커스하면 iOS가 자판을 띄우지 않는다
    flushSync(() => onSearchOpenChange(true));
    searchRef.current?.focus({ preventScroll: true });
  };
  // 칸에 커서가 놓였다(펼쳤거나 칸을 눌렀다) — 자판이 가리지 않는 자리에 세운다. 마우스로 쓰는 화면은 옮기지 않는다(가릴 자판이 없다)
  const handleSearchFocus = () => {
    if (rootRef.current && isTouchInput()) pinBelowStickyBar(rootRef.current);
  };
  // 글자를 다 지워도 칸은 남긴다 — 찾던 이름 덕에 펼쳐져 있던 칸(상세에서 돌아온 보드)은 지우는 순간 포커스째 사라진다
  const handleSearchChange = (next: string) => {
    onSearchOpenChange(true);
    onSearchChange(next);
  };
  const { ref: railRef, back, forward, page } = useRailOverflow<HTMLElement>();
  const fade = back && forward ? RAIL_FADE.both : back ? RAIL_FADE.back : forward ? RAIL_FADE.forward : null;

  const { club } = query;
  useEffect(() => {
    const rail = railRef.current;
    // 가려진 줄(찾는 중 · `min-[90rem]`)은 잴 것이 없다 — 다시 보일 때 `searchShown`이 바뀌어 여기로 온다
    if (club === null || !rail || rail.clientWidth === 0) return;
    const chip = rail.querySelector<HTMLElement>(`[data-club="${club}"]`);
    if (!chip) return;
    const view = rail.getBoundingClientRect();
    const r = chip.getBoundingClientRect();
    if (r.left < view.left) rail.scrollLeft += r.left - view.left - CHIP_REVEAL_MARGIN_PX;
    else if (r.right > view.right) rail.scrollLeft += r.right - view.right + CHIP_REVEAL_MARGIN_PX;
  }, [club, searchShown, railRef]);

  const watchChip = (
    <>
      <Icon as={Bell} size={12} className={watch ? "fill-current" : undefined} />
      관심
      {watch && <ClearFilterMark />}
    </>
  );

  /**
   * 넘기기 버튼은 누르는 순간 포커스를 가져가지 않는다 — `aria-hidden`인 요소가 포커스를 가지면 보조기술에 이름 없는 자리가
   * 생기고, 끝까지 넘겨 버튼이 사라지면 포커스가 `body`로 떨어진다. 키보드 경로는 칩마다 멈추는 Tab이 따로 있다.
   */
  const keepFocus = (event: MouseEvent) => event.preventDefault();

  return (
    <div ref={rootRef} className="px-5 pb-2.5 pt-3 min-[90rem]:hidden">
      <div className={cn("flex items-center gap-2", searchShown && "max-md:hidden")}>
        <button
          ref={toggleRef}
          type="button"
          onClick={handleSearchToggle}
          aria-label="선수·구단 찾기"
          aria-expanded={searchShown}
          className={chipClassName(searchShown, "hit-area grid size-[33px] flex-none place-items-center p-0")}
        >
          <Icon as={Search} size={15} />
        </button>
        <button
          type="button"
          onClick={onOpenLeague}
          className="hit-area inline-flex h-[33px] flex-none items-center gap-1 whitespace-nowrap rounded-sm border border-hairline-strong bg-canvas pl-3 pr-2.5 text-[13px] font-medium text-ink transition-colors duration-150 ease-otb active:bg-ink/[0.08]"
        >
          {leagueLabel(league)}
          <Icon as={ChevronDown} size={14} />
        </button>

        {/* 고정된 리그 버튼과 흐르는 칩의 경계 — 헤어라인 한 토막 */}
        <span aria-hidden className="h-5 w-px flex-none bg-hairline" />
        {/* 칩 줄 + 넘기기 버튼(md+)의 자리 — 버튼이 줄 양 끝에 겹친다 */}
        <div className="relative -mr-5 flex min-w-0">
          {/* ⚠ `overflow-y-hidden` — `overflow-x-auto`만 주면 세로도 auto가 되어, 스크롤바가 보이는 폭에서 1px 넘침에 세로 스크롤바 토막이 선다 */}
          {/* ⚠ `py-[5.5px] -my-[5.5px]` — 그 `overflow-y-hidden`이 칩의 `hit-area`(44px)를 자르지 않게 잘림 경계를 44px까지 넓힌다(겉 위치는 그대로) */}
          <nav
            ref={railRef}
            aria-label="관심·구단 필터"
            className={cn(
              // md+의 `scroll-px-10`: Tab으로 칩을 옮기면 브라우저가 그 칩을 보이는 끝까지만 끌어오는데, 그 자리가 양 끝의 흐림(40px)과
              // 넘기기 버튼 밑이라 포커스 링이 가려진다 — 끌어올 때 그만큼 안쪽에 세운다
              "no-scrollbar -my-[5.5px] flex min-w-0 gap-1.5 overflow-x-auto overflow-y-hidden py-[5.5px] pr-5 md:scroll-px-10 md:[scrollbar-width:none] md:[&::-webkit-scrollbar]:hidden",
              fade,
            )}
          >
            {isGuest && !watch ? (
              <button
                type="button"
                // ⚠ 인자 없이 감싼다 — `onClick`은 MouseEvent를 실어 부른다
                onClick={() => onWatchSignInRequired()}
                className={chipClassName(false, CHIP_LAYOUT)}
              >
                {watchChip}
                <span className="sr-only">(로그인 필요)</span>
              </button>
            ) : (
              <BoardLink
                href={boardHref({ ...query, watch: !watch })}
                aria-current={watch ? "page" : undefined}
                className={chipClassName(watch, CHIP_LAYOUT)}
              >
                {watchChip}
              </BoardLink>
            )}

            {showLoanFilter && (
              <BoardLink
                href={boardHref({ ...query, type: type === null ? "loan" : null })}
                aria-current={type !== null ? "page" : undefined}
                className={chipClassName(type !== null, CHIP_LAYOUT)}
              >
                임대
                {type !== null && <ClearFilterMark />}
              </BoardLink>
            )}

            {showClubFilter && clubs.map((o) => <ClubChip key={o.code} option={o} query={query} />)}
          </nav>
          {back && (
            <button type="button" tabIndex={-1} aria-hidden onMouseDown={keepFocus} onClick={() => page(-1)} className={cn(PAGER, "left-0")}>
              <Icon as={ChevronLeft} size={16} />
            </button>
          )}
          {forward && (
            <button type="button" tabIndex={-1} aria-hidden onMouseDown={keepFocus} onClick={() => page(1)} className={cn(PAGER, "right-2")}>
              <Icon as={ChevronRight} size={16} />
            </button>
          )}
        </div>
      </div>
      {searchShown && (
        <div className="flex items-center gap-1 md:mt-2.5">
          <BoardSearch
            ref={searchRef}
            value={search}
            onChange={handleSearchChange}
            onFocus={handleSearchFocus}
            className="min-w-0 flex-1"
          />
          <button
            type="button"
            onClick={handleSearchClose}
            className="-mr-2.5 h-11 flex-none whitespace-nowrap rounded-sm px-2.5 text-[14px] font-medium text-ink transition-colors duration-150 ease-otb active:bg-ink/[0.08] md:hidden"
          >
            취소
          </button>
        </div>
      )}
    </div>
  );
});
