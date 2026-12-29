"use client";

import { useInstallApp } from "@/shared/lib";
import { Sheet } from "@/shared/ui";

const IOS_STEPS = [
  "브라우저의 공유 버튼을 눌러요. 보이지 않으면 ··· 메뉴 안에 있어요.",
  "목록을 내려 ‘홈 화면에 추가’를 눌러요.",
  "오른쪽 위 ‘추가’를 누르면 끝이에요.",
];
/** 안드로이드 크롬 — 마지막 단추의 이름은 크롬 버전에 따라 다르다 */
const ANDROID_STEPS = [
  "주소창 오른쪽의 ⋮ 메뉴를 눌러요.",
  "목록에서 ‘홈 화면에 추가’를 눌러요.",
  "‘설치’ 또는 ‘추가’를 누르면 끝이에요.",
];

/**
 * 홈 화면에 직접 추가하는 방법 — 설치 창을 열 수 없는 브라우저(iOS · 설치 이벤트가 오지 않은 안드로이드 크롬)의 안내다.
 * 어느 쪽의 순서를 보일지는 스스로 읽는다(`useInstallApp`의 `mode`) — 여는 자리(보드의 안내 · 프로필)가 둘이라 각자 넘기지 않는다.
 * ⚠ 스크롤 영역(`<main>`) 밖에 렌더한다 — `Sheet`가 `absolute`다.
 */
export function InstallGuideSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { mode } = useInstallApp();
  // iOS가 아니면 안드로이드다 — 시트가 열린 사이 설치 이벤트가 와 `mode`가 바뀌어도 보던 순서가 그대로다
  const steps = mode === "ios" ? IOS_STEPS : ANDROID_STEPS;
  return (
    <Sheet open={open} onClose={onClose} label="홈 화면에 추가하는 방법">
      <div className="px-5 pb-5">
        <h2 className="section-title">홈 화면에 추가하는 방법</h2>
        <ol className="mt-3 flex list-decimal flex-col gap-2.5 break-keep pl-5 text-[14px] leading-[1.6] text-ink-secondary">
          {steps.map((step) => (
            <li key={step}>{step}</li>
          ))}
        </ol>
      </div>
    </Sheet>
  );
}
