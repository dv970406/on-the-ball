import { screenScroller, scrollerView } from "@/shared/lib";

/**
 * 보드의 sticky 앱바 — 앱바는 `TabScrollArea`의 `<main>` 바로 아래 `<header>`다. 굴리는 것은 lg 미만은 문서, 그 이상은 그
 * `<main>`이다 — 스크롤 자리와 화면에서의 범위는 `screenScroller`·`scrollerView`로 얻는다(`main`을 직접 굴리지 않는다).
 * J/K·찾기 칸 세우기·필터를 바꾼 뒤의 자리 잡기가 같은 DOM 지식을 쓴다 — 구조가 바뀌면 여기만 고친다.
 */
export function stickyBar(main: HTMLElement): HTMLElement | null {
  return main.querySelector<HTMLElement>(":scope > header");
}

/**
 * 스크롤 영역 안에서 맨 위에 붙는 줄의 표지 — 구간 탭 줄(`GroupTabs`)이 단다(lg 미만은 앱바 아래에, lg+는 맨 위에 붙는다).
 * 붙는지는 CSS가 정하므로 높이를 잴 때 그 순간의 `position`을 읽는다(폭·화면 높이를 여기서 다시 판정하지 않는다).
 */
export const STICKY_TOP_ATTR = "data-sticky-top";

/**
 * 스크롤 영역 맨 위에서 내용을 가리는 높이 — 앱바(lg 미만) + 붙어 있는 구간 탭 줄. J/K와 첫 로드의 행 들이기·찾기 칸 세우기가
 * 이 값만큼 비켜 선다.
 * ⚠ 탭 줄은 아직 붙지 않은 자리(목록 위쪽)에서도 높이를 센다 — 그때는 행이 전부 그 줄 아래에 있어 이 값이 쓰일 일이 없다.
 */
export function stickyBarHeight(main: HTMLElement): number {
  const bar = stickyBar(main);
  const pinned = main.querySelector<HTMLElement>(`[${STICKY_TOP_ATTR}]`);
  return pinnedHeight(bar) + pinnedHeight(pinned);
}

/** 지금 붙는 줄이면 그 높이, 아니면 0 — 앱바도 폭·높이에 따라 붙지 않을 수 있어 둘 다 그 순간의 `position`을 읽는다 */
function pinnedHeight(el: HTMLElement | null): number {
  return el && getComputedStyle(el).position === "sticky" ? el.offsetHeight : 0;
}

/** 손가락으로 누르는 기기인가 — 글자를 치면 자판이 화면 아래쪽을 덮는다. ⚠ 브라우저에서만 부른다(이벤트 핸들러) */
export const isTouchInput = () => window.matchMedia("(pointer: coarse)").matches;

/**
 * 요소를 스크롤 영역 맨 위(붙어 있는 줄 바로 아래)에 세운다 — 곧바로 옮긴다(부드럽게 굴리지 않는다. 자판이 올라오는 동안
 * 화면이 함께 미끄러지면 두 움직임이 겹친다).
 * ⚠ `scrollIntoView`가 아니라 스크롤 영역의 `scrollTop`이다 — `scrollIntoView`는 조상 전부를 스크롤해 lg+의 `overflow-hidden`인
 *   앱 프레임까지 민다(`board.md` 2분할 절).
 */
export function pinBelowStickyBar(el: HTMLElement) {
  const main = el.closest("main");
  if (!main) return;
  const scroller = screenScroller(main);
  scroller.scrollTop += el.getBoundingClientRect().top - scrollerView(scroller).top - stickyBarHeight(main);
}

/**
 * 목록 영역(`panel` — 구간 탭 줄이 그 머리다)의 머리보다 아래로 내려가 있으면 **그 머리로 되올린다** — 탭·칩을 눌러 목록이 통째로
 * 바뀐 뒤에는 새 목록을 처음부터 보인다(읽던 자리는 이전 목록의 것이다). 아직 그 머리까지 내려가지 않았으면 그대로 둔다(머리의 소식을
 * 보던 사람의 화면을 밀지 않는다).
 *
 * @param grownAbove 같은 커밋에서 이 영역 **위에 새로 선** 높이(px — 머리의 소식이 다시 섰다). 그만큼은 방금 밀려 내려온 것이라, 그 전의
 *   자리로 판정한다 — 탭 줄이 붙어 있던 화면이면 붙은 자리로 다시 맞춘다(누른 탭이 손가락 밑에서 밀려나지 않는다).
 *
 * ⚠ 곧바로 옮긴다(굴리지 않는다) — 새 목록이 들어오는 것과 화면이 미끄러지는 것이 겹치면 무엇이 바뀌었는지 읽히지 않는다.
 * ⚠ 붙은 탭 줄이 아니라 **그 줄을 담은 영역**의 자리로 잰다 — 붙어 있는 요소의 자리는 늘 맨 위라 본래 자리를 말해 주지 않는다.
 *   영역의 위 여백(`md:pt-2`)만큼은 탭 줄의 본래 자리가 아래다.
 */
export function revealPanelTop(panel: HTMLElement, grownAbove = 0) {
  const main = panel.closest("main");
  if (!main) return;
  const tabsTop = panel.getBoundingClientRect().top + parseFloat(getComputedStyle(panel).paddingTop);
  const scroller = screenScroller(main);
  const offset = tabsTop - scrollerView(scroller).top - pinnedHeight(stickyBar(main));
  // 반올림 — 붙은 자리에 정확히 서 있던 화면(소수점 오차)도 "내려가 있었다"로 본다. 위에 새로 선 것이 없으면 0은 옮길 것이 없다
  if (Math.round(offset - grownAbove) <= 0) scroller.scrollTop += offset;
}
