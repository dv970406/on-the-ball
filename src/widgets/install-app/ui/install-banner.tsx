"use client";

import { useEffect, useState } from "react";
import { X } from "lucide-react";
import { track, useInstallApp } from "@/shared/lib";
import { Button, Icon } from "@/shared/ui";
import { InstallGuideSheet } from "./install-guide-sheet";

/** 노출은 문서마다 한 번만 센다 — 보드를 떠났다 돌아올 때마다 다시 마운트된다 */
let shownTracked = false;

/**
 * 홈 화면에 추가하라는 안내 — 다른 날 다시 온 방문자에게 하단 탭바 위에 띄운다. 닫으면 다시 뜨지 않는다.
 *
 * - ⚠ 흐름에 끼우지 않고 화면에 띄운다(`fixed` — 탭바와 같은 기준). 늦게 도착하는 줄이 목록을 밀어 내리기 때문이다.
 * - ⚠ `data-bottom-bar="tall"` — 토스트가 이 안내를 덮지 않게 올라가고, 목록 끝의 여백이 그만큼 늘어난다(`TabScrollArea`).
 *   토스트 자리(176px)를 넘지 않게 안내는 한 줄로 둔다.
 * - ⚠ 탭바가 숨으면(`data-tab-bar="hidden"` — 아래로 굴리는 동안) 함께 숨는다. 바 없이 안내만 떠 있으면 숨긴 뜻이 없다.
 *   `opacity`가 아니라 `invisible`이다 — 등장 애니메이션(`both`)이 opacity를 쥐고 있어 클래스로는 덮이지 않는다.
 * - ⚠ 그림자를 쓰지 않는다(`styling.md` 그림자 예외) — 헤어라인이 경계를 진다. 버튼도 에메랄드가 아니다.
 */
export function InstallBanner() {
  const { mode, showBanner, openInstallPrompt, closeBanner } = useInstallApp();
  const [guideOpen, setGuideOpen] = useState(false);

  useEffect(() => {
    if (!showBanner || shownTracked) return;
    shownTracked = true;
    track("app_install", { action: "shown" });
  }, [showBanner]);

  const handleAdd = () => {
    if (mode === "prompt") {
      openInstallPrompt();
      return;
    }
    track("app_install", { action: "guide" });
    setGuideOpen(true);
  };
  const handleDismiss = () => {
    track("app_install", { action: "dismissed" });
    closeBanner();
  };

  return (
    <>
      {showBanner && (
        <section
          aria-label="홈 화면에 추가 안내"
          data-bottom-bar="tall"
          className="fixed inset-x-3 bottom-[calc(max(18px,env(safe-area-inset-bottom))+80px)] z-60 flex items-center gap-2.5 rounded-md border border-hairline-strong bg-canvas py-2.5 pl-4 pr-3 motion-safe:animate-[cm-fade_0.24s_cubic-bezier(0.2,0,0,1)_both] max-lg:[body:has([data-tab-bar=hidden])_&]:invisible mx-auto max-w-[406px] lg:hidden"
        >
          <p className="min-w-0 flex-1 break-keep text-[13px] font-medium leading-[1.4] text-ink">
            홈 화면에서 바로 열어 보세요
          </p>
          <Button variant="dark" size="sm" className="shrink-0" onClick={handleAdd}>
            {mode === "prompt" ? "추가하기" : "방법 보기"}
          </Button>
          <button
            type="button"
            aria-label="안내 닫기"
            onClick={handleDismiss}
            className="hit-area ml-1.5 flex size-6 shrink-0 items-center justify-center rounded-sm text-ink-mute transition-colors duration-150 ease-otb hover:text-ink"
          >
            <Icon as={X} size={16} />
          </button>
        </section>
      )}
      <InstallGuideSheet open={guideOpen} onClose={() => setGuideOpen(false)} />
    </>
  );
}
