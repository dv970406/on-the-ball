"use client";

import { useEffect } from "react";

/** 프로바이더로 넘어가지 못한 채 화면이 남았다고 보고 다시 누를 수 있게 여는 시간 — 사용자가 이동을 멈췄거나 망이 끊긴 경우다 */
const DEPARTURE_TIMEOUT_MS = 10_000;

/** `useMutation`의 반환값이 그대로 들어맞는다 */
interface DepartingMutation {
  status: "idle" | "pending" | "success" | "error";
  reset: () => void;
}

/**
 * 프로바이더(카카오·구글) 화면으로 **떠나는 중인가** — 소셜 로그인과 계정 연결이 함께 쓴다.
 *
 * ⚠ **뮤테이션의 `isPending`으로는 알 수 없다.** auth-js는 `window.location.assign`을 부르고 곧바로 돌아와 뮤테이션이 성공으로
 *   끝나는데, 화면은 다음 문서가 도착할 때까지(느린 망에서 몇 초) 그대로 남는다. 그동안 버튼이 다시 살아나면 사용자가 한 번 더
 *   누르고, 새 code_verifier가 저장돼 먼저 떠난 이동과 어긋난다. 그래서 **성공 = 떠나는 중**으로 본다.
 * ⚠ 되돌리는 길이 둘 있어야 한다 — 없으면 버튼이 잠긴 채 남는다.
 *   - 프로바이더에서 뒤로 가기로 돌아오면 브라우저가 이 화면을 **얼려 둔 그대로** 되살린다(bfcache — `pageshow`의 `persisted`).
 *   - 이동이 끝내 일어나지 않으면 상한 뒤에 연다.
 */
export function useProviderDeparture({ status, reset }: DepartingMutation): boolean {
  useEffect(() => {
    if (status !== "success") return;
    const timer = setTimeout(reset, DEPARTURE_TIMEOUT_MS);
    const handlePageShow = (e: PageTransitionEvent) => {
      if (e.persisted) reset();
    };
    window.addEventListener("pageshow", handlePageShow);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("pageshow", handlePageShow);
    };
  }, [status, reset]);

  return status === "pending" || status === "success";
}
