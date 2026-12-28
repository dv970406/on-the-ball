"use client";

import { useEffect } from "react";
import { create } from "zustand";
import { LG_MEDIA_QUERY } from "@/shared/config";
import { track } from "./analytics";
import { kstDateKey } from "./date-key";

/** 크로미움의 설치 이벤트 — 표준 타입에 없어 쓰는 표면만 적는다 */
interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<unknown>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

declare global {
  interface Window {
    /** 하이드레이션 전에 온 설치 이벤트 — `INSTALL_EARLY_SCRIPT`가 받아 둔다 */
    __otbInstallPrompt?: Event;
  }
}

/**
 * 이 브라우저에서 홈 화면에 추가하는 방법.
 * `prompt` — 브라우저의 설치 창을 연다(안드로이드 크로미움) · `ios` — 사용자가 공유 메뉴에서 직접 한다 · `null` — 할 수 없거나 이미 앱으로 열었다
 */
type InstallMode = "prompt" | "ios" | null;

interface InstallState {
  mode: InstallMode;
  promptEvent: BeforeInstallPromptEvent | null;
  /** 보드의 안내를 띄울 때가 됐는가 — 다른 날 다시 온 방문이고 닫은 적이 없다 */
  bannerDue: boolean;
}

/** 처음 온 날(한국 시각 날짜 키) · 안내를 닫았다는 표식 */
const FIRST_DAY_KEY = "otb.install.first-day";
const DISMISSED_KEY = "otb.install.dismissed";
/** 화면이 자리 잡고 분석 스크립트가 내려온 뒤에 안내를 띄운다 */
const BANNER_DELAY_MS = 3_000;

const useInstallStore = create<InstallState>(() => ({ mode: null, promptEvent: null, bannerDue: false }));

function isStandalone(): boolean {
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    // iOS 사파리 전용 값 — 표준 타입에 없다
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

/**
 * 공유 메뉴에 "홈 화면에 추가"가 있는 iOS 브라우저인가.
 * ⚠ 인앱 브라우저(카카오톡·인스타그램 등)에는 그 메뉴가 없다 — 할 수 없는 방법을 안내하지 않는다. iOS 웹뷰는 대개 UA에 `Safari/`가 없다.
 * ⚠ iPadOS의 UA는 맥과 같아 터치 지점 수로 가른다.
 */
function isIosBrowser(): boolean {
  const ua = navigator.userAgent;
  const ios = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
  return ios && /Safari\//.test(ua) && !/KAKAOTALK|NAVER|Instagram|FBAN|FBAV|Line\/|GSA\//i.test(ua);
}

/** ⚠ 표식을 읽지 못하면 띄우지 않는다 — 닫은 적이 있는지 모르는 채로 띄우면 올 때마다 뜬다(`seo.md` 분석 절) */
function isReturningVisit(): boolean {
  try {
    if (localStorage.getItem(DISMISSED_KEY)) return false;
    const today = kstDateKey(Date.now());
    const first = localStorage.getItem(FIRST_DAY_KEY);
    if (!first) localStorage.setItem(FIRST_DAY_KEY, today);
    return first !== null && first !== today;
  } catch {
    return false;
  }
}

function closeBanner(): void {
  useInstallStore.setState({ bannerDue: false });
  try {
    localStorage.setItem(DISMISSED_KEY, "1");
  } catch {
    // 쓰기만 막힌 환경 — 이번 방문에서는 걷혔다
  }
}

/**
 * 설치할 수 있는지 살핀다 — **늘 마운트된 자리에 한 번** 둔다(루트의 `AppProviders`).
 * ⚠ 설치 이벤트는 문서마다 한 번, 화면과 무관하게 온다 — 버튼을 그리는 화면에서 들으면 이미 지나가 있다.
 */
export function useInstallPromptCapture(): void {
  useEffect(() => {
    if (isStandalone()) return;
    if (isIosBrowser()) useInstallStore.setState({ mode: "ios" });

    const onPrompt = (event: Event) => {
      // 데스크톱은 브라우저의 설치 버튼에 맡긴다 — "홈 화면"이라는 문구가 맞지 않는다
      if (!window.matchMedia("(pointer: coarse)").matches) return;
      event.preventDefault();
      useInstallStore.setState({ mode: "prompt", promptEvent: event as BeforeInstallPromptEvent });
    };
    if (window.__otbInstallPrompt) onPrompt(window.__otbInstallPrompt);
    const onInstalled = () => {
      useInstallStore.setState({ mode: null, promptEvent: null });
      closeBanner();
      track("app_install", { action: "installed" });
    };
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    const timer = isReturningVisit()
      ? setTimeout(() => {
          // 넓은 화면(가로로 든 태블릿)에는 안내의 자리인 탭바가 없다 — 가려진 안내를 보였다고 세지 않게 띄우지 않는다
          if (!window.matchMedia(LG_MEDIA_QUERY).matches) useInstallStore.setState({ bannerDue: true });
        }, BANNER_DELAY_MS)
      : undefined;
    return () => {
      clearTimeout(timer);
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);
}

/**
 * 브라우저의 설치 창을 연다. 사용자가 거절하면 보드의 안내도 걷는다.
 * ⚠ 이벤트는 한 번만 쓸 수 있다 — 여는 순간 비워 연타의 두 번째가 예외를 내지 않게 한다(브라우저가 새 이벤트를 주면 다시 열린다).
 */
async function openInstallPrompt(): Promise<void> {
  const { promptEvent } = useInstallStore.getState();
  if (!promptEvent) return;
  useInstallStore.setState({ mode: null, promptEvent: null });
  try {
    await promptEvent.prompt();
    const { outcome } = await promptEvent.userChoice;
    track("app_install", { action: outcome === "accepted" ? "accepted" : "declined" });
    if (outcome === "dismissed") closeBanner();
  } catch (e) {
    console.error("[install] 설치 창을 열지 못했어요:", e);
  }
}

/** 홈 화면에 추가하는 방법과 동작 — 서버·첫 렌더의 `mode`는 늘 `null`이라 하이드레이션이 갈리지 않는다 */
export function useInstallApp() {
  const mode = useInstallStore((s) => s.mode);
  const bannerDue = useInstallStore((s) => s.bannerDue);
  return { mode, showBanner: bannerDue && mode !== null, openInstallPrompt, closeBanner };
}
