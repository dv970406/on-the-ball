/**
 * 보드 스크롤 영역의 sticky 앱바 — 스크롤 컨테이너는 `TabScrollArea`의 `<main>`이고 앱바는 그 바로 아래 `<header>`다.
 * 구간 점프와 J/K가 같은 DOM 지식을 쓴다 — 구조가 바뀌면 여기만 고친다.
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
 * 스크롤 영역 맨 위에서 내용을 가리는 높이 — 앱바(lg 미만) + 붙어 있는 구간 탭 줄. 구간 점프의 도착 자리·활성 판정의 띠·
 * J/K와 첫 로드의 행 들이기가 이 값만큼 비켜 선다.
 * ⚠ 탭 줄은 아직 붙지 않은 자리(목록 위쪽)에서도 높이를 센다 — 그때는 행이 전부 그 줄 아래에 있어 이 값이 쓰일 일이 없고,
 *   점프는 도착한 뒤의 자리(붙은 뒤)를 재야 한다.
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
 * ⚠ `scrollIntoView`가 아니라 스크롤 영역의 `scrollTop`이다 — `scrollIntoView`는 조상 전부를 스크롤해 `overflow-hidden`인
 *   앱 프레임까지 민다(`board.md` 2분할 절).
 */
export function pinBelowStickyBar(el: HTMLElement) {
  const main = el.closest("main");
  if (!main) return;
  main.scrollTop += el.getBoundingClientRect().top - main.getBoundingClientRect().top - stickyBarHeight(main);
}
