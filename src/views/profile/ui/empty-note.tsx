import type { ReactNode } from "react";
import { cn } from "@/shared/lib";

/**
 * 섹션에 아직 담긴 것이 없다는 한 줄 — 좁은 화면에서는 첫 항목이 놓일 자리와 같은 상자로 그린다.
 *
 * ⚠ 높이(`className`의 `min-h-*`)를 그 섹션의 스켈레톤과 맞춘다 — 글자 한 줄로 두면 스켈레톤이 걷히는 순간 아래 섹션이 당겨 올라온다.
 *   넓은 화면(768px~)에서는 상자 없이 한 줄이다.
 */
export function EmptyNote({ className, children }: { className: string; children: ReactNode }) {
  return (
    <p
      className={cn(
        "mt-4 flex items-center break-keep rounded-sm border border-hairline-cool px-4 text-[13px] leading-[1.6] text-ink-mute",
        "md:min-h-0 md:border-0 md:px-0",
        className,
      )}
    >
      {children}
    </p>
  );
}
