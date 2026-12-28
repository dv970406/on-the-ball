"use client";

import { useState, type ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { AuthProvider } from "@/entities/session";
import { useInAppNavigationTracker, useInstallPromptCapture, useIosKeyboardGuard } from "@/shared/lib";
import { ToastViewport } from "@/shared/ui";
import { useDeferredPretendard } from "./use-deferred-pretendard";
import { SHARED_DATA_TTL_SECONDS } from "@/shared/config";

/** 전역 프로바이더 — TanStack Query + supabase 세션 동기화 */
export function AppProviders({ children }: { children: ReactNode }) {
  // 앱 안의 이동을 센다 — 화면의 뒤로가기(`SubHeader`)가 검색 유입 사용자를 사이트 밖으로 내보내지 않게. 늘 마운트된 이 자리에 한 번만
  useInAppNavigationTracker();
  // 홈 화면에 추가할 수 있는지 살핀다 — 설치 이벤트는 화면과 무관하게 한 번 온다
  useInstallPromptCapture();
  // iOS에서 입력칸을 누를 때 자판이 화면을 통째로 밀어 올리지 않게 한다 — 어느 화면의 칸이든 여기 한 번으로 걸린다
  useIosKeyboardGuard();
  // 첫 방문의 본문 폰트는 하이드레이션 뒤에 붙인다 — JS와 대역폭을 다투지 않게(`fonts.ts`)
  useDeferredPretendard();
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            // 앱 전역 캐시 신선도 기본값 — 개별 쿼리는 이 값을 상속한다
            // (프로필처럼 더 길게 잡을 때만 훅에서 staleTime을 오버라이드)
            staleTime: SHARED_DATA_TTL_SECONDS * 1000,
            retry: 1,
            refetchOnWindowFocus: false,
          },
        },
      }),
  );

  return (
    <QueryClientProvider client={queryClient}>
      {/* AuthProvider가 useQueryClient로 세션 변경 시 캐시를 무효화하므로 반드시 안쪽에 둔다 */}
      <AuthProvider>
        {children}
        {/*
          토스트는 라우트 전환을 넘어 살아남아야 한다 — 화면을 떠나는 동작 뒤에 뜨는 문구는 그 화면이
          언마운트된 뒤에야 보이므로 화면이 아니라 여기(앱의 유일한 라이브 리전)에 둔다.
        */}
        <ToastViewport />
      </AuthProvider>
    </QueryClientProvider>
  );
}
