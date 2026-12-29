"use client";

import { useLinkStatus } from "next/link";
import { cn } from "@/shared/lib";

/**
 * 링크를 눌러 다음 화면을 기다리는 동안 그 링크를 옅게 덮는다 — loading 경계가 없는 동적 라우트는 느린 망에서 응답이 올 때까지
 * 화면이 그대로여서 눌렸는지 알 수 없다. 누르는 순간의 표시(`active:`)는 손을 떼면 사라지므로 "가는 중"은 이것이 진다.
 * ⚠ `<Link>`의 자손이어야 하고(`useLinkStatus`), 가장 가까운 positioned 조상을 덮는다 — 링크가 `relative`가 아니면 그 바깥
 *   (목록의 `li`)을 덮는다. 모서리는 덮는 대상에 맞춘다(`className` — 기본은 8px).
 * ⚠ 기다릴 때만 그린다 — 백여 행의 HTML에 빈 요소를 싣지 않는다. 클릭을 앱이 가로채 이동이 없으면(이적 보드의 딜 고르기) 뜨지 않는다.
 * ⚠ 프리페치해 둔 화면으로 가는 링크에는 붙일 필요가 없다 — 기다림이 없어 뜰 틈이 없다.
 */
export function LinkPending({ className }: { className?: string }) {
  const { pending } = useLinkStatus();
  return pending ? (
    <span aria-hidden className={cn("pointer-events-none absolute inset-0 rounded-md bg-ink/[0.06]", className)} />
  ) : null;
}
