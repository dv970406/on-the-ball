"use client";

import { useCallback, useEffect, useRef, useState } from "react";

/** 아래로 이만큼 이어서 굴리면 숨긴다 — 손끝의 떨림에 바가 깜빡이지 않게 */
const HIDE_AFTER_PX = 12;

/**
 * 화면을 아래로 굴리는 동안 탭바를 숨기고, **조금이라도 위로 굴리면** 다시 보인다 — 목록을 읽는 동안 바가 화면을 가리지 않게.
 *
 * - 듣는 대상은 화면의 스크롤 영역이다 — 탭바가 보이는 폭(`lg` 미만)에서는 문서가 스크롤한다(`screenScroller`).
 *   ⚠ 문서에서 캡처로 받아 문서 자신의 스크롤만 센다 — 시트 안 목록·가로 레일의 스크롤은 세지 않는다.
 * - ⚠ 위치는 0~끝으로 잘라서 비교한다. iOS는 끝에서 당기면 `scrollTop`이 범위 밖으로 나갔다 돌아오는데, 자르지 않으면
 *   맨 위에서 튕겨 돌아오는 것이 "아래로 굴림"으로 읽혀 맨 위에서 바가 사라진다.
 * - ⚠ **사용자가 굴리기 전의 스크롤로는 숨기지 않는다.** 돌아온 화면은 저장된 자리로 코드가 굴리는데(`useScrollRestore`),
 *   그것을 아래로 굴림으로 치면 뒤로 가기로 돌아온 목록에 탭바가 없다. 터치·휠·키 입력이 한 번 있은 뒤부터 센다.
 * - ⚠ 키보드 포커스가 바 안에 있으면 숨기지 않는다(`:focus-visible` — 터치로 누른 탭에 남는 포커스는 세지 않는다).
 *   포커스가 들어오면 다시 보이게 하는 것은 호출부가 `reveal`을 `onFocusCapture`에 건다.
 */
export function useHideOnScrollDown() {
  const barRef = useRef<HTMLElement>(null);
  const [hidden, setHidden] = useState(false);
  const reveal = useCallback(() => setHidden(false), []);

  useEffect(() => {
    let armed = false;
    // 화면이 바뀌어도 문서는 그대로다 — 마운트 시점의 자리에서 센다
    let lastTop = document.scrollingElement?.scrollTop ?? 0;
    /** 방향이 바뀌지 않고 아래로 이어진 거리 */
    let downRun = 0;

    const arm = () => {
      armed = true;
    };
    const onScroll = (e: Event) => {
      if (e.target !== document) return;
      const el = document.scrollingElement;
      if (!el) return;
      const top = Math.min(Math.max(el.scrollTop, 0), el.scrollHeight - el.clientHeight);
      const delta = top - lastTop;
      lastTop = top;

      if (delta < 0 || top <= 0) {
        downRun = 0;
        setHidden(false);
        return;
      }
      if (!armed) return;
      downRun += delta;
      if (downRun < HIDE_AFTER_PX) return;
      if (barRef.current?.querySelector(":focus-visible")) return;
      setHidden(true);
    };

    const options = { capture: true, passive: true };
    document.addEventListener("scroll", onScroll, options);
    document.addEventListener("touchstart", arm, options);
    document.addEventListener("wheel", arm, options);
    document.addEventListener("keydown", arm, options);
    return () => {
      document.removeEventListener("scroll", onScroll, options);
      document.removeEventListener("touchstart", arm, options);
      document.removeEventListener("wheel", arm, options);
      document.removeEventListener("keydown", arm, options);
    };
  }, []);

  return { barRef, hidden, reveal };
}
