"use client";

import { useSyncExternalStore } from "react";
import { ROUTES } from "@/shared/config";
import { browsePathFromSignIn } from "../lib/sign-in-destination";

/** URL은 내비게이션 없이 바뀌지 않으므로 구독할 것이 없다(`useNextParam`과 같다) */
function subscribe() {
  return () => {};
}

function getSnapshot(): string {
  const next = new URLSearchParams(window.location.search).get("next");
  return browsePathFromSignIn(next, window.location.origin);
}

/** 서버·하이드레이션 시점에는 origin을 모른다 — 기본 목적지로 그린다(그 링크도 정상 동작한다) */
function getServerSnapshot(): string {
  return ROUTES.transferList;
}

/**
 * 로그인하지 않고 둘러볼 때의 목적지 — 로그인 화면의 "먼저 둘러볼게요"가 쓴다. 판정은 `browsePathFromSignIn`이 갖는다.
 * ⚠ 순수 함수가 아니라 이 훅을 배럴에 올린다 — origin을 렌더 중에 읽는 함정을 호출부가 기억하지 않아도 되게 한다
 *   (`useLastAuthProvider`와 같은 형태).
 */
export function useBrowsePath(): string {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}
