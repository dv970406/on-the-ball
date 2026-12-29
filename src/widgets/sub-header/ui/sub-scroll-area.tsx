import type { ReactNode, Ref } from "react";
import { cn } from "@/shared/lib/cn";

/**
 * 서브헤더 화면의 본문(`<main>`) — 넓은 화면의 가운데 열은 호출부가 안쪽에 둔다(열 밖에서도 휠이 먹게 — `styling.md`).
 *
 * - **`lg`부터만 스스로 스크롤한다**(`lg:min-h-0 lg:overflow-y-auto`) — 그 미만은 문서가 스크롤한다(`app/layout.tsx`).
 * - `relative` — 안의 `sr-only`(position:absolute)가 프레임까지 새지 않게 한다(사유는 `TabScrollArea` 주석).
 * - `lg:[scrollbar-gutter:stable]` — 스켈레톤 ↔ 내용으로 넘침이 바뀌어도 가운데 열이 스크롤바 폭만큼 흔들리지 않게 한다
 *   (lg 미만은 문서가 같은 자리를 잡는다 — `globals.css`).
 * ⚠ 상호작용이 없어 `"use client"`를 달지 않는다. 항목을 눌렀다 돌아오는 목록은 `RestoringSubScrollArea`를 쓴다.
 */
export function SubScrollArea({ children, className, ref }: { children: ReactNode; className?: string; ref?: Ref<HTMLElement> }) {
  return (
    <main
      ref={ref}
      className={cn(
        "relative flex-1 px-5 pb-[calc(32px+env(safe-area-inset-bottom))] lg:min-h-0 lg:overflow-y-auto lg:[scrollbar-gutter:stable]",
        className,
      )}
    >
      {children}
    </main>
  );
}
