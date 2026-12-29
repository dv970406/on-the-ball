"use client";

import { useCallback, useLayoutEffect, useRef, type RefObject } from "react";
import { screenScroller } from "@/shared/lib";
import { isTouchInput } from "../lib/scroll-area";

/**
 * 찾기 칸을 닫으면 **펼치기 전에 보던 자리**로 돌려놓는다 — 도메인을 모르는 DOM 메커니즘이라 컴포넌트 옆에 둔다(`code-quality.md`).
 *
 * 손가락으로 누르는 기기에서는 칸을 펼칠 때 레일이 스크롤 영역 맨 위로 옮겨 가고 그 위의 소식이 걷힌다(`FilterRail`) — 되돌리지 않으면
 * 닫은 뒤의 자리가 결과 수에 따라 달라진다. 자리를 옮기지 않는 기기(마우스)에서는 기억하지 않는다.
 *
 * @param settled 찾기가 완전히 끝났는가 — 칸이 접혔고, 친 글도 **목록에 걸린 검색어도** 비었다. 목록은 한 박자 늦게 돌아오므로
 *   (`useBoardSearch`) 그 전에 옮기면 짧은 목록에 막혀 자리가 당겨진다.
 * @returns 칸을 펼치기 **직전에** 부르는 함수 — 이미 찾는 중이면 아무 일도 하지 않는다(처음 자리를 지킨다)
 *
 * ⚠ 상세에 갔다 돌아온 보드는 기억한 자리가 없다(새로 마운트된다) — 그때는 닫아도 옮기지 않는다.
 * ⚠ layout effect다 — 소식과 목록이 돌아온 그 커밋에서, 그려지기 전에 옮겨야 화면이 두 번 움직이지 않는다.
 */
export function useSearchReturn(panelRef: RefObject<HTMLElement | null>, settled: boolean) {
  const originRef = useRef<number | null>(null);

  useLayoutEffect(() => {
    const origin = originRef.current;
    if (!settled || origin === null) return;
    originRef.current = null;
    if (panelRef.current) screenScroller(panelRef.current).scrollTop = origin;
  }, [settled, panelRef]);

  return useCallback(() => {
    if (!settled || !isTouchInput()) return;
    originRef.current = panelRef.current ? screenScroller(panelRef.current).scrollTop : null;
  }, [settled, panelRef]);
}
