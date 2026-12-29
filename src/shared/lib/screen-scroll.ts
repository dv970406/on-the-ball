/**
 * 화면의 스크롤 영역 — **`lg`(1024px) 미만은 문서, 그 이상은 화면의 `<main>`이다.**
 *
 * 좁은 화면에서 문서가 스크롤해야 iOS가 주는 동작이 산다 — 당겨서 새로 고침, 주소창·하단 툴바 접힘, 화면 전체의 튕김,
 * 상태 표시줄을 눌러 맨 위로. 프레임을 화면 높이에 가두고 `<main>`만 굴리면 넷 다 죽는다(화면이 갇힌 느낌이 된다).
 * 넓은 화면은 상단 바 아래에서 `<main>`이 굴러야 보드의 판·레일이 제자리에 붙는다.
 *
 * ⚠ **스크롤 영역을 코드로 다루는 자리는 `<main>`을 직접 굴리지 않고 여기를 거친다.** `main.scrollTop`은 좁은 화면에서
 *   아무 일도 하지 않고(굴리는 것은 문서다), `main.getBoundingClientRect()`는 화면이 아니라 내용 전체의 상자를 준다.
 * ⚠ 어느 쪽인지는 그 순간의 CSS로 판정한다(폭을 여기서 다시 적지 않는다) — 브라우저에서만 부른다(이벤트 핸들러·effect).
 */

/** 문서의 스크롤 요소 */
const documentScroller = () => (document.scrollingElement ?? document.documentElement) as HTMLElement;

/**
 * 지금 화면을 굴리는 요소 — `from`을 담은 `<main>`이 스스로 스크롤하면 그것, 아니면 문서.
 * 돌려준 요소의 `scrollTop`·`scrollTo`·`scrollHeight`·`clientHeight`는 어느 쪽이든 그대로 쓴다.
 * ⚠ 화면에서의 자리는 `getBoundingClientRect()`가 아니라 `scrollerView`로, 스크롤 이벤트는 `scrollEventTarget`으로 얻는다.
 */
export function screenScroller(from?: Element | null): HTMLElement {
  const main = from?.closest("main") ?? document.querySelector("main");
  if (main instanceof HTMLElement && /^(auto|scroll)$/.test(getComputedStyle(main).overflowY)) return main;
  return documentScroller();
}

/** 스크롤 영역이 문서인가 */
const isDocument = (scroller: HTMLElement) => scroller === documentScroller();

/** 스크롤 영역이 화면에서 차지하는 범위(뷰포트 좌표) — 문서면 화면 전체다 */
export function scrollerView(scroller: HTMLElement): { top: number; bottom: number; height: number } {
  if (isDocument(scroller)) return { top: 0, bottom: scroller.clientHeight, height: scroller.clientHeight };
  const rect = scroller.getBoundingClientRect();
  return { top: rect.top, bottom: rect.bottom, height: rect.height };
}

/** 스크롤 이벤트를 듣는 대상 — 문서의 스크롤은 요소가 아니라 `window`에 온다 */
export function scrollEventTarget(scroller: HTMLElement): HTMLElement | Window {
  return isDocument(scroller) ? window : scroller;
}

/** `IntersectionObserver`의 `root` — 문서가 스크롤하면 화면(`null`)이다. `<main>`을 주면 내용 전체가 "보이는 것"이 된다 */
export function observerRoot(scroller: HTMLElement): HTMLElement | null {
  return isDocument(scroller) ? null : scroller;
}
