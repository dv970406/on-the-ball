"use client";

import { useEffect, useState } from "react";
import { useNextParam } from "@/shared/lib";
import { authErrorCodeNote, authErrorMessageFor, useLastAuthProvider, useSessionStore } from "@/entities/session";
import { useOAuthSignIn } from "@/features/sign-in";

/**
 * 코드 교환(네트워크 왕복 1회)을 기다릴 최대 시간.
 * 교환이 **끝난** 실패는 세션 상태로 곧바로 안다(아래 `exchangeFailed`) — 이 상한은 응답이 끝내 오지 않는 경우의 것이다.
 */
const EXCHANGE_TIMEOUT_MS = 8000;

/**
 * 프로바이더가 실패를 돌려준 경우의 문구.
 * ⚠ 프로바이더의 설명(`error_description`)은 영어라 싣지 않는다. 사용자가 동의를 취소한 경우(access_denied)가 대부분이라
 *   그것만 따로 옮기고, 나머지는 오류 코드만 남긴다(`authErrorCodeNote`).
 * ⚠ **구체 코드(`error_code`)를 먼저 본다.** 상위 분류(`error`)는 access_denied·server_error로
 *   뭉뚱그려져 있어, 재시도로 절대 풀리지 않는 실패(이미 다른 계정에 연결된 수단 등)를
 *   "로그인을 취소했어요"로 내보냈다 — 표에 한국어가 준비돼 있는데도.
 * ⚠ 폴백 문구는 `views/profile`과 **공용화하지 않는다.** 사용처가 2회이고 문구가 서로 다르다
 *   (로그인 vs 연결) — code-quality.md의 "중복 3회 이상일 때만 공용화". 공유하는 것은
 *   코드 표 하나뿐이고 그건 `entities/session`이 소유한다.
 */
function toOAuthErrorMessage(
  kind: string | null,
  code: string | null,
): string {
  const known = authErrorMessageFor(code);
  if (known) return known;
  if (kind === "access_denied") return "로그인을 취소했어요.";
  return `로그인하지 못했어요. 다시 시도해 주세요.${authErrorCodeNote(code, kind)}`;
}

/**
 * 소셜 로그인 시작과 복귀 판정.
 *
 * ⚠ **인자를 객체로 묶지 않는다** — 인라인 객체는 아래 effect의 deps를 매 렌더 새 참조로
 *   만들어 8초 타이머를 영원히 재시작시킨다.
 *
 * ⚠ 성공 후 이동은 여기서 하지 않는다 — 세션이 생기면 `GuestOnly`가 `?next=`를 읽어 목적지를
 *   정한다(data-and-state.md). 이 훅은 시작과 실패만 책임진다.
 */
export function useSignInFlow(
  hasCode: boolean,
  canExchange: boolean,
  errorKind: string | null,
  errorCode: string | null,
) {
  // 인증 화면 진입 시 실린 목적지를 OAuth 왕복 너머까지 이어 붙인다.
  // ⚠ 이 값은 **렌더에 쓰이지 않는다**(클릭 시 redirectTo를 만들 때만 쓴다) → 서버/클라 차이가
  //   화면에 드러나지 않아 hasCode와 달리 서버에서 내려받을 이유가 없다.
  const next = useNextParam();
  const oauth = useOAuthSignIn(next);

  /**
   * 교환을 기다리는 시간의 상한.
   *
   * ⚠ 교환이 **시작조차 될 수 없는** 경우(verifier 없음)는 서버가 이미 판정해 내려주므로
   *   여기서 상한을 기다리지 않는다 — 그 8초는 통째로 버리는 시간이었다.
   */
  const [exchangeTimedOut, setExchangeTimedOut] = useState(false);
  useEffect(() => {
    if (!hasCode || !canExchange) return;
    const timer = setTimeout(() => setExchangeTimedOut(true), EXCHANGE_TIMEOUT_MS);
    return () => clearTimeout(timer);
  }, [hasCode, canExchange]);

  /**
   * 교환이 **세션 없이 끝났는가.** auth-js는 교환을 마친 뒤에야 첫 인증 이벤트를 낸다(`onAuthStateChange`가 `initializePromise`를
   * 기다린다) — 그 이벤트에 세션이 없어 "비로그인"이 확정됐다면 교환은 이미 실패한 것이다. 상한을 기다리지 않고 알린다.
   * 성공이면 이 상태를 거치지 않고 곧바로 로그인 상태가 되어 `GuestOnly`가 화면을 걷는다.
   */
  const exchangeEnded = useSessionStore((s) => s.status) === "guest";

  /**
   * ⚠ **`hasCode`가 반드시 앞에 와야 한다.** `canExchange`는 PKCE verifier 쿠키 유무인데,
   *   OAuth를 시작한 적 없는 브라우저에는 그 쿠키가 아예 없다(교환 후에도 삭제된다).
   *   그래서 `!canExchange`만 보면 **첫 방문·로그아웃 후 재방문·`?next=` 진입 전부**
   *   "로그인을 마치지 못했어요"가 떴다. 실패는 **코드를 들고 돌아왔을 때만** 성립한다.
   *   이 순서 의존이 훅 안으로 들어온 것이 이 분리의 핵심 이득이다 — 뷰에서 되섞을 수 없다.
   */
  const exchangeFailed = hasCode && (!canExchange || exchangeEnded || exchangeTimedOut);

  /**
   * 지난번에 로그인에 쓴 프로바이더 — 계정이 둘로 갈리는 것을 예방하는 힌트다
   * (사유는 `entities/session/lib/last-auth-provider`에).
   *
   * ⚠ 서버에는 localStorage가 없어 **하이드레이션까지는 null**이다(`useNextParam`과 같은
   *   형태). 배지가 한 프레임 늦게 뜨는 것은 힌트라 무해하다.
   */
  const lastProvider = useLastAuthProvider();

  return {
    start: oauth.start,
    /**
     * "최근 사용" 배지를 붙일 프로바이더. 아직 모르면 null.
     * ⚠ 이 값으로 **버튼 순서를 바꾸지 않는다** — 마운트 이후에야 정해지므로 하이드레이션
     *   직후 목록이 재배열되고, 방문할 때마다 버튼 자리가 달라져 오히려 잘못 누르게 된다.
     */
    lastProvider,
    /** 떠나고 있는 프로바이더(없으면 null) — 진행 문구와 버튼 잠금. 실제 연타 차단은 훅의 동기 가드가 한다 */
    departingTo: oauth.departingTo,
    /**
     * 코드를 들고 돌아왔다면 교환 결과가 반영될 때까지 기다린다 — 단 무한정은 아니다.
     * (성공하면 GuestOnly가 이 화면을 걷어내므로 여기서 끝을 볼 일이 없다)
     */
    waiting: hasCode && !exchangeFailed,
    errorMessage:
      // ⚠ `error`(상위 분류)만 없고 `error_code`만 오는 경우도 받는다 — 둘 중 하나라도
      //   있으면 프로바이더가 실패를 돌려준 것이다.
      (errorKind || errorCode
        ? toOAuthErrorMessage(errorKind, errorCode)
        : null) ??
      (exchangeFailed ? "로그인을 마치지 못했어요. 다시 시도해 주세요." : null) ??
      oauth.error?.message ??
      null,
  };
}
