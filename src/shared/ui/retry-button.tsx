"use client";

import { useState } from "react";
import { Button } from "./button";

/** 재시도가 끝났다는 신호가 없을 때(Promise를 돌려주지 않는 핸들러) 진행 표시를 거두는 시간 */
const FALLBACK_MS = 800;

interface RetryButtonProps {
  /** 다시 받기 — Promise를 돌려주면 끝날 때까지 진행 중으로 표시한다(`() => refetch()`) */
  onRetry: () => void | Promise<unknown>;
}

/**
 * 오류 화면의 "다시 시도" — 누르면 끝날 때까지 `다시 시도 중…`으로 바뀌고 다시 누를 수 없다.
 *
 * 다시 받는 동안 화면은 오류 그대로라(TanStack은 재조회 중에도 `error`를 유지한다) 눌렸는지 알 수 없었고,
 * 느린 망에서는 응답이 없다고 여러 번 누르게 됐다. 라벨을 가진 컨트롤이라 스피너가 아니라 라벨을 바꾼다(`styling.md`).
 */
export function RetryButton({ onRetry }: RetryButtonProps) {
  const [pending, setPending] = useState(false);

  const handleClick = () => {
    if (pending) return;
    const result = onRetry();
    setPending(true);
    if (result instanceof Promise) {
      // 실패해도 진행 표시는 거둔다 — 실패 문구는 화면(오류 상태)이 다시 그린다
      result.then(
        () => setPending(false),
        () => setPending(false),
      );
      return;
    }
    window.setTimeout(() => setPending(false), FALLBACK_MS);
  };

  return (
    <Button variant="dark" size="sm" onClick={handleClick} disabled={pending}>
      {pending ? "다시 시도 중…" : "다시 시도"}
    </Button>
  );
}
