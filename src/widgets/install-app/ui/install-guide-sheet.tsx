"use client";

import { Sheet } from "@/shared/ui";

const STEPS = [
  "브라우저의 공유 버튼을 눌러요. 보이지 않으면 ··· 메뉴 안에 있어요.",
  "목록을 내려 ‘홈 화면에 추가’를 눌러요.",
  "오른쪽 위 ‘추가’를 누르면 끝이에요.",
];

/**
 * iOS에서 홈 화면에 추가하는 방법 — iOS는 설치 창을 여는 수단이 없어 사용자가 직접 한다.
 * ⚠ 스크롤 영역(`<main>`) 밖에 렌더한다 — `Sheet`가 `absolute`다.
 */
export function InstallGuideSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Sheet open={open} onClose={onClose} label="홈 화면에 추가하는 방법">
      <div className="px-5 pb-5">
        <h2 className="section-title">홈 화면에 추가하는 방법</h2>
        <ol className="mt-3 flex list-decimal flex-col gap-2.5 break-keep pl-5 text-[14px] leading-[1.6] text-ink-secondary">
          {STEPS.map((step) => (
            <li key={step}>{step}</li>
          ))}
        </ol>
      </div>
    </Sheet>
  );
}
