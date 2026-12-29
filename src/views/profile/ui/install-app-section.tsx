"use client";

import { Smartphone } from "lucide-react";
import { track, useInstallApp } from "@/shared/lib";
import { Button } from "@/shared/ui";
import { ProfileSection } from "./profile-section";

/**
 * 홈 화면에 추가 — 보드의 안내(`InstallBanner`)를 닫은 뒤에도 남는 진입점.
 * 추가할 수 없는 브라우저와 이미 앱으로 연 화면에서는 그리지 않는다.
 * ⚠ 방법 시트는 위(뷰)가 갖는다 — `Sheet`를 스크롤 영역 안에 두면 화면 밖에 뜬다.
 */
export function InstallAppSection({ onOpenGuide }: { onOpenGuide: () => void }) {
  const { mode, openInstallPrompt } = useInstallApp();
  if (mode === null) return null;

  const handleClick = () => {
    if (mode === "prompt") {
      openInstallPrompt();
      return;
    }
    track("app_install", { action: "guide" });
    onOpenGuide();
  };

  return (
    <ProfileSection title="앱처럼 쓰기" description="홈 화면에 추가하면 주소창 없이 바로 열려요.">
      <Button variant="secondary" block icon={Smartphone} className="mt-4" onClick={handleClick}>
        {mode === "prompt" ? "홈 화면에 추가" : "홈 화면에 추가하는 방법"}
      </Button>
    </ProfileSection>
  );
}
