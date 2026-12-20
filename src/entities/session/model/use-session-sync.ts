"use client";

import { useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { getBrowserSupabase } from "@/shared/api";
import { rememberAuthProvider } from "../lib/last-auth-provider";
import { clearSignOutIntent } from "../lib/sign-out-intent";
import { useSessionStore } from "./session-store";

/** 클라이언트를 받지 못했을 때 다시 시도하는 간격 — 실패할 때마다 두 배, 상한까지 */
const RETRY_MIN_MS = 2_000;
const RETRY_MAX_MS = 30_000;

/**
 * supabase 세션 ↔ zustand 스토어 동기화, 그리고 **유저가 바뀔 때의 캐시 리싱크**.
 *
 * `onAuthStateChange`는 구독 즉시 INITIAL_SESSION 이벤트를 발행하므로
 * `getSession()`을 따로 호출하지 않아도 "복원 완료" 시점을 알 수 있다.
 * (@supabase/auth-js 2.110 GoTrueClient 구현 확인)
 *
 * ⚠ `AuthProvider`를 통해서만 마운트된다 — 앱 전체에 **하나**여야 한다.
 *   두 번 부르면 구독이 둘이 되어 유저가 바뀔 때 전량 무효화가 두 번 돈다.
 * ⚠ `useQueryClient`를 쓰므로 `QueryClientProvider` 안쪽이어야 한다.
 */
export function useSessionSync() {
  const applySession = useSessionStore((s) => s.applySession);
  const queryClient = useQueryClient();
  /**
   * 리싱크를 **다음 커밋으로 미루기 위한** 신호. 값 자체에는 뜻이 없고, 이 훅이 사는
   * `AuthProvider`를 한 번 더 렌더시키는 것이 목적이다(아래 리싱크 effect 주석).
   */
  const [resyncNonce, setResyncNonce] = useState(0);
  /**
   * 지금 캐시가 **누구 기준으로** 채워져 있는가. `undefined`는 "아직 첫 이벤트 전"이다.
   *
   * ⚠ **이벤트 이름으로 리싱크를 판정하지 않는다.** auth-js 2.110은 저장된 세션을 복원할 때마다
   *   (`_recoverAndRefresh`) `SIGNED_IN`을 발행하고, 다른 탭이 열릴 때도 BroadcastChannel로 같은
   *   이벤트가 온다. 이름만 보면 로그인 사용자는 **페이지를 열 때마다** 서버가 그려 준 데이터를
   *   전량 버리고 다시 조회한다(실측: 하이드레이션 직후 3건).
   * ⚠ 첫 이벤트는 기준만 세우고 리싱크하지 않는다 — 그때의 캐시는 비어 있거나 **같은 쿠키
   *   세션으로 SSR한** 값이다. OAuth 복귀도 전체 페이지 로드라 캐시가 새로 시작한다.
   */
  const cacheUserIdRef = useRef<string | null | undefined>(undefined);

  useEffect(() => {
    let cancelled = false;
    let subscription: { unsubscribe: () => void } | undefined;
    let retryTimer: ReturnType<typeof setTimeout> | undefined;

    // 클라이언트(supabase-js)는 이 호출이 처음 내려받는다 — 하이드레이션 뒤라 첫 JS에 실리지 않는다(`supabase-browser.ts`).
    // `onAuthStateChange`는 구독 즉시 INITIAL_SESSION을 내므로 늦게 구독해도 놓치는 이벤트가 없다.
    const connect = (attempt: number) => {
      getBrowserSupabase()
        .then((supabase) => {
          if (cancelled) return;
          if (!supabase) {
            // env 미설정 — loading에 갇히면 모든 화면이 영원히 스켈레톤이 된다. guest로 확정.
            applySession(null);
            return;
          }

          // ⚠ 콜백을 async로 만들지 않는다.
          //   @supabase/auth-js 2.110에서 async 오버로드는 @deprecated이며,
          //   TOKEN_REFRESHED 처리 중 중첩 리프레시가 나면 데드락된다.
          //   콜백 안에서 supabase.auth.*를 다시 호출하는 것도 같은 이유로 금지.
          ({
            data: { subscription },
          } = supabase.auth.onAuthStateChange((event, session) => {
            applySession(session);

            // 이번 세션이 어느 프로바이더로 섰는지 남긴다 — 로그인 화면의 "최근 사용" 배지가 읽는다.
            // ⚠ **이벤트를 가리지 않는다.** 복원이 INITIAL_SESSION으로도(SIGNED_IN으로도) 오므로
            //   어느 쪽이 먼저 오든 값이 채워지게 한다.
            // ⚠ SIGNED_OUT은 session이 null이라 아무 일도 일어나지 않는다 — 로그아웃으로 지우면
            //   정작 필요한 순간(다시 왔을 때)에 값이 없다.
            rememberAuthProvider(session?.user.app_metadata.provider);

            // 가드가 소비하지 못한 로그아웃 신호를 여기서 버린다 — 가드가 없는 화면(목록)에서
            // 로그아웃하면 신호가 남고, 그대로 두면 다음 세션 만료가 "직접 로그아웃"으로 오인된다.
            if (event === "SIGNED_IN") clearSignOutIntent();

            // 로그인·로그아웃 시 개인화된 데이터(`isWatched`·댓글의 내 표·`나` 뱃지)를 전량 리싱크한다 —
            // 단 **유저가 실제로 바뀐 경우에만**(이 ref의 주석). TOKEN_REFRESHED는 같은 유저라 제외된다 — 무효화하면
            // 토큰 갱신마다 화면 전체가 리페치된다. 첫 INITIAL_SESSION도 기준만 세우고, 늦게 붙어 기준이 이미
            // "비로그인"이면(아래 catch) 바뀐 것으로 센다.
            // USER_UPDATED는 같은 유저라도 프로필 메타데이터가 바뀐 것이라 그대로 리싱크한다.
            const prevUserId = cacheUserIdRef.current;
            const nextUserId = session?.user.id ?? null;
            cacheUserIdRef.current = nextUserId;
            const userChanged = prevUserId !== undefined && prevUserId !== nextUserId;

            if (event === "USER_UPDATED" || userChanged) {
              setResyncNonce((n) => n + 1);
            }
          }));
        })
        .catch((e) => {
          // 청크를 못 받았다(오프라인 등) — loading에 가두지 않고 우선 비로그인으로 그린 뒤, 붙을 때까지 다시 시도한다.
          // ⚠ 한 번으로 끝내지 않는다 — 구독은 여기뿐이라 로그인한 사용자가 새로고침할 때까지 비로그인으로 남는다.
          // ⚠ 기준을 "비로그인"으로 적어 둔다 — 그 사이의 조회가 쿠키 세션의 개인화 값을 비로그인 키에 앉혔을 수 있어,
          //   늦게 온 첫 이벤트가 로그인이면 캐시를 리싱크해야 한다.
          console.error("[auth] supabase 클라이언트 로드 실패:", e);
          if (cancelled) return;
          applySession(null);
          cacheUserIdRef.current = null;
          retryTimer = setTimeout(() => connect(attempt + 1), Math.min(RETRY_MAX_MS, RETRY_MIN_MS * 2 ** attempt));
        });
    };
    connect(0);

    return () => {
      cancelled = true;
      clearTimeout(retryTimer);
      subscription?.unsubscribe();
    };
  }, [applySession]);

  /**
   * 캐시 리싱크 — **세션 변화가 화면에 반영된 다음 커밋에서** 돈다.
   *
   * ⚠ invalidateQueries만으로는 부족하다. 기본 refetchType이 "active"라
   *   **언마운트된(비활성) 쿼리는 stale 표시만 되고 데이터가 그대로 남는다.**
   *   그래서 A로 보던 상세를 떠났다가 B로 로그인하면 A의 개인화 값(관심 표시·내 표)이 한 프레임 노출됐다.
   *   비활성 캐시는 지우고(다시 열 때 새로 받는다), 활성 캐시만 무효화해
   *   화면 깜빡임 없이 리페치한다.
   * ⚠ 활성 쿼리는 리페치가 끝날 때까지 옛 데이터를 들고 있으므로, 유저별 데이터를
   *   담는 키는 **userId로 스코프**해야 그 창에서도 남의 값이 보이지 않는다
   *   (`identityKeys`·`profileKeys`가 그렇게 되어 있다).
   *
   * ⚠ **콜백 안에서 바로 부르면 안 된다.** `applySession`이 일으키는 리렌더는 비동기로
   *   배치되므로, 콜백 시점의 화면은 아직 **로그인 상태 그대로**다 — 로그인이 있어야만
   *   성립하는 활성 쿼리에까지 리페치가 나가고, 그 요청은 세션이 이미 사라졌으니 반드시
   *   실패한다(실측: 프로필에서 로그아웃하면 `useLinkedIdentitiesQuery`가
   *   `AuthSessionMissingError`로 죽어 콘솔에 실패로 찍혔다). `enabled`도 소용이 없다 —
   *   옵저버가 아직 낡은 props(userId 있음)로 살아 있기 때문이다.
   *   nonce를 거쳐 한 커밋 뒤로 미루면 그 쿼리들은 이미 언마운트되어(가드가 화면을
   *   스켈레톤으로 갈아치운다) **비활성 정리 대상**이 된다 — 실패할 요청 자체가 사라진다.
   * ⚠ 미뤄도 노출 시간은 늘지 않는다. 어차피 리페치가 끝날 때까지는 옛 데이터가 보이고,
   *   비활성 캐시 삭제는 다음 마운트보다 **먼저** 끝난다(같은 커밋의 정리 단계).
   */
  useEffect(() => {
    if (resyncNonce === 0) return; // 최초 마운트 — 리싱크할 이벤트가 아직 없다
    queryClient.removeQueries({ type: "inactive" });
    queryClient.invalidateQueries();
  }, [resyncNonce, queryClient]);
}
