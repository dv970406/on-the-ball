"use client";

import { useRef, type ReactNode } from "react";
import { useScrollRestore } from "@/shared/lib";

/**
 * 목록 화면 공용 본문(`<main>`).
 * - **`lg`부터만 스스로 스크롤한다** — 그 미만은 문서가 스크롤한다(`app/layout.tsx`). 가로 넘침은 `overflow-x-clip`으로 자른다
 *   (`hidden`은 이 요소를 스크롤 컨테이너로 만들어 안의 `sticky` 앱바가 화면이 아니라 이 상자에 붙는다).
 * - 디테일 라우트 왕복 시 스크롤 위치 복원
 * - 하단 패딩 = 플로팅 탭바(높이 72 + 하단 18) + 여유.
 *   ⚠ 마지막 행이 탭바에 가리면 안 된다.
 *   `lg`부터는 탭바가 없으므로(상단 바가 대신한다) 이 여백을 걷는다 — 바닥 여백은 그 화면이 정한다.
 * - Tab으로 옮긴 포커스가 탭바 **뒤에** 멈추지 않게 하는 scroll-padding은 문서가 갖는다(`globals.css` — 탭바의 `data-bottom-bar`).
 * - 탭바 위에 안내가 떠 있는 동안(`data-bottom-bar="tall"` — `InstallBanner`)은 바닥 여백을 그만큼 늘린다.
 */
export function TabScrollArea({
  children,
  screen,
}: {
  children: ReactNode;
  /** 스크롤 위치를 저장할 자리의 이름 — 화면이 그대로인데 경로가 바뀌는 화면만 준다(`useScrollRestore`) */
  screen?: string;
}) {
  const scrollRef = useRef<HTMLElement>(null);
  useScrollRestore(scrollRef, screen);

  return (
    <main
      ref={scrollRef}
      /*
        ⚠ `relative`가 필요하다 — Tailwind의 `sr-only`는 `position:absolute`인데, 조상에
          positioned 요소가 없으면 컨테이닝 블록이 **프레임**이 되어 이 영역의 overflow
          클리핑을 빠져나간다. 그러면 목록이 길수록 프레임이 세로로 넘쳐(실측 430px)
          포커스 이동에 화면이 밀리고 되돌릴 수 없다.
        ⚠ `h-full`이 아니라 `flex-1`(+ `lg:min-h-0`) — 프레임이 flex 컬럼이다(app/layout.tsx).
      */
      className="relative flex-1 overflow-x-clip pb-[calc(122px+env(safe-area-inset-bottom))] max-lg:[body:has([data-bottom-bar=tall])_&]:pb-[calc(190px+env(safe-area-inset-bottom))] lg:min-h-0 lg:overflow-y-auto lg:pb-0"
    >
      {children}
    </main>
  );
}
