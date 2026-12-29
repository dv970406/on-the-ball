"use client";

import { useEffect } from "react";
import { isIos } from "./platform";
import { screenScroller } from "./screen-scroll";

/**
 * 자판이 올라왔다고 보는, 보이는 화면(visual viewport) 높이의 감소폭(px).
 * 자판은 가장 낮아도 100px을 넘는다 — 그보다 조금 낮게 잡아 주소창이 접히고 펴지는 변화와 가른다.
 */
const KEYBOARD_MIN_SHRINK_PX = 80;
/** 자판이 끝내 올라오지 않을 때 칸을 되돌리는 상한(ms) — 블루투스 자판을 쓰면 화면 자판이 뜨지 않는다 */
const RESTORE_TIMEOUT_MS = 800;
/** 자판에 가려진 칸을 자판 위로 들일 때 칸 아래에 두는 틈(px) */
const REVEAL_MARGIN_PX = 12;
/** 눌러도 자판이 올라오지 않는 `input` 종류 */
const NON_TYPING_INPUT = /^(button|checkbox|color|date|datetime-local|file|hidden|image|month|radio|range|reset|submit|time|week)$/;

/** 누른 자리가 글자를 치는 칸이면 그 칸 — 칸에 묶인 라벨을 눌러도 같은 칸에 커서가 놓인다 */
function typingField(target: EventTarget | null): HTMLInputElement | HTMLTextAreaElement | null {
  if (!(target instanceof Element)) return null;
  const field = target.closest("input, textarea") ?? target.closest("label")?.control;
  if (!(field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement)) return null;
  if (field.disabled || field.readOnly) return null;
  if (field instanceof HTMLInputElement && NON_TYPING_INPUT.test(field.type)) return null;
  return field;
}

/** 칸을 담은 스크롤 영역 — 넘쳐서 실제로 굴릴 수 있는 가장 가까운 조상(시트 안의 목록 등). 없으면 화면의 스크롤 영역이다 */
function scrollerOf(el: HTMLElement): HTMLElement {
  for (let node = el.parentElement; node; node = node.parentElement) {
    const { overflowY } = getComputedStyle(node);
    if ((overflowY === "auto" || overflowY === "scroll") && node.scrollHeight > node.clientHeight) return node;
  }
  return screenScroller(el);
}

/**
 * 자판에 가려진 칸을 자판 바로 위로 들인다 — **칸을 담은 스크롤 영역만** 굴린다(보이는 화면을 밀지 않는다).
 * 칸의 자리(`getBoundingClientRect`)는 레이아웃 기준 화면의 좌표라, 보이는 범위의 아래 끝은 `offsetTop + height`다.
 * ⚠ 굴릴 여지가 모자라면(칸이 내용의 맨 끝) 닿는 데까지만 간다 — 그때는 글자를 치는 순간 iOS가 화면을 옮긴다.
 */
function revealAboveKeyboard(field: HTMLElement, viewport: VisualViewport) {
  const covered = field.getBoundingClientRect().bottom + REVEAL_MARGIN_PX - (viewport.offsetTop + viewport.height);
  if (covered <= 0) return;
  scrollerOf(field).scrollTop += covered;
}

/**
 * iOS에서 입력칸을 누를 때 **화면이 통째로 밀려 올라가는 것**을 막는다. 루트(`AppProviders`)에 한 번만 마운트한다 — 모든 화면의
 * 입력칸에 걸린다.
 *
 * iOS는 자판이 올라와도 레이아웃 기준 화면(layout viewport)은 그대로 두고 보이는 화면만 줄인 뒤, 커서가 놓인 칸을 보이려고
 * **보이는 화면을 칸 쪽으로 옮긴다.** 그렇게 밀리면 위에 붙은 바(앱바·서브헤더)가 화면 밖으로 나가고, 아래에 띄운 바가
 * 화면 한가운데에 남는다. 글자가 16px보다 작은 칸은 같은 동작이 확대까지 한다.
 *
 * - 그 동작은 **투명한 칸에는 하지 않는다**(WebKit `_zoomToRevealFocusedElement` — 숨은 칸으로 입력을 받는 앱을 위한 분기다).
 *   그래서 누르는 순간 칸을 투명하게 했다가, 자판이 다 올라온 뒤(판단이 끝난 뒤) 되돌린다.
 * - 계기는 `mousedown`이다 — 탭으로 인정된 터치에만, 포커스 **직전에** 온다. `click`은 포커스보다 늦고 `touchstart`는 스크롤하려고
 *   댄 손가락에도 온다.
 * - 자판이 올라왔는지는 보이는 화면의 높이로 안다(`KEYBOARD_MIN_SHRINK_PX`). 자판이 뜨지 않거나 칸이 포커스를 잃으면 그때 되돌린다
 *   (`RESTORE_TIMEOUT_MS`) — 안 그러면 칸이 투명한 채로 남는다.
 * - 화면을 밀지 않으니 **자판 자리에 있던 칸은 자판 뒤에 남는다** — 자판이 올라온 뒤 그 칸을 담은 스크롤 영역만 굴려 자판 위로
 *   들인다(`revealAboveKeyboard`). 안 들이면 누른 칸이 보이지 않다가, 첫 글자를 치는 순간 iOS가 미뤄 둔 밀기를 한다.
 *   코드로 포커스를 준 칸(`preventScroll`)도 같은 자리에서 들인다.
 *
 * ⚠ **공식 API가 아니라 WebKit의 구현에 기댄 우회다.** iOS 메이저 버전이 바뀌면 실제 기기에서 다시 본다 — 깨지면 조용히 예전처럼
 *   화면이 밀린다(칸이 잠깐 투명해지는 것만 남는다).
 * ⚠ **손으로 누른 칸만 맡는다.** 코드로 주는 포커스(`el.focus()`)는 `mousedown`이 없어 여기 걸리지 않는다 → 호출부가
 *   `focus({ preventScroll: true })`로 준다(같은 WebKit 함수가 그 옵션에서도 물러난다).
 * ⚠ 칸을 어디에 세울지 정해 둔 화면은 포커스될 때 스스로 굴린다(보드의 찾기 칸은 맨 위에 선다 — `views/transfer-board/ui/filter-rail.tsx`).
 *   그런 칸은 자판이 올라왔을 때 이미 보이므로 여기서 다시 옮기지 않는다.
 * ⚠ 이미 커서가 놓인 칸을 다시 누를 때는 건드리지 않는다 — 블루투스 자판으로 커서를 옮기려고 누를 때마다 글자가 사라졌다 나타난다.
 * ⚠ 칸의 인라인 `opacity`를 쓴다 — 입력칸에 `style`로 `opacity`를 주면 이 훅이 되돌릴 때 함께 지운다.
 */
export function useIosKeyboardGuard() {
  useEffect(() => {
    const viewport = window.visualViewport;
    if (!viewport || !isIos()) return;

    /** 자판이 닫혀 있을 때의 보이는 화면 높이 */
    let closedHeight = viewport.height;
    /** 지금 투명하게 해 둔 칸과 되돌리기 타이머 */
    let hidden: { field: HTMLElement; timer: number } | null = null;

    const isKeyboardOpen = () => closedHeight - viewport.height > KEYBOARD_MIN_SHRINK_PX;
    const restore = () => {
      if (!hidden) return;
      window.clearTimeout(hidden.timer);
      hidden.field.style.removeProperty("opacity");
      hidden.field.removeEventListener("blur", restore);
      hidden = null;
    };

    const handleMouseDown = (e: MouseEvent) => {
      const field = typingField(e.target);
      if (!field || hidden || isKeyboardOpen() || field === document.activeElement) return;
      field.style.opacity = "0";
      field.addEventListener("blur", restore);
      hidden = { field, timer: window.setTimeout(restore, RESTORE_TIMEOUT_MS) };
    };
    const handleViewportResize = () => {
      const field = typingField(document.activeElement);
      // 치는 중이 아니면 이 높이가 "자판이 닫힌 높이"다(주소창이 접히고 펴지거나 화면을 돌렸다)
      if (field === null) {
        closedHeight = viewport.height;
        return;
      }
      if (!isKeyboardOpen()) return;
      // 들인 뒤에 되돌린다 — 칸이 옮겨 간 자리에서 나타난다
      revealAboveKeyboard(field, viewport);
      restore();
    };

    // 캡처 단계에서 듣는다 — 화면의 처리기가 전파를 막아도 포커스보다 먼저 투명하게 해야 한다
    window.addEventListener("mousedown", handleMouseDown, true);
    viewport.addEventListener("resize", handleViewportResize);
    return () => {
      restore();
      window.removeEventListener("mousedown", handleMouseDown, true);
      viewport.removeEventListener("resize", handleViewportResize);
    };
  }, []);
}
