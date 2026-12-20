"use client";

import { useLinkStatus } from "next/link";

/**
 * 딜 링크를 눌러 상세를 기다리는 동안 그 링크를 옅게 덮는다 — 상세는 loading 경계가 없는 동적 라우트라, 느린 망에서는 응답이 올 때까지
 * 화면이 그대로여서 눌렸는지 알 수 없었다.
 * ⚠ `<Link>`의 자손이어야 하고(`useLinkStatus`), 가장 가까운 `relative` 조상(목록의 `li`)을 덮는다.
 * ⚠ 기다릴 때만 그린다 — 백여 행의 HTML에 빈 요소를 싣지 않는다. 보드가 클릭을 선택으로 가로채면 이동이 없어 뜨지 않는다.
 */
export function LinkPending() {
  const { pending } = useLinkStatus();
  return pending ? <span aria-hidden className="pointer-events-none absolute inset-0 rounded-md bg-ink/[0.06]" /> : null;
}
