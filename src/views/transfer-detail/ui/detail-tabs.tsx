"use client";

import { useRef, type KeyboardEvent, type ReactNode, type RefObject } from "react";
import { cn } from "@/shared/lib";
import type { DetailTabKey } from "../model/use-detail-tab";

interface DetailTab {
  key: DetailTabKey;
  label: string;
  /** 탭 옆 건수 — 아직 모르면(로딩·실패) `null`이라 숫자를 그리지 않는다 */
  count: ReactNode;
}

interface DetailTabsProps {
  tabs: DetailTab[];
  selected: DetailTabKey;
  onSelect: (key: DetailTabKey) => void;
  /** 위에 붙는 줄 — 탭을 바꿀 때 패널이 이 줄에 가려진 만큼을 재는 자리(`useDetailTab`) */
  rowRef: RefObject<HTMLDivElement | null>;
  className?: string;
}

/** 탭 버튼·패널을 잇는 id — 두 곳이 같은 문자열을 써야 `aria-controls`·`aria-labelledby`가 성립한다 */
export const detailTabId = (key: DetailTabKey) => `transfer-detail-tab-${key}`;
export const detailPanelId = (key: DetailTabKey) => `transfer-detail-panel-${key}`;

/**
 * 상세 하단 탭 바 — `보도 타임라인 N | 댓글 N`(순서·기본 선택의 사유는 `useDetailTab` 주석).
 *
 * 768px 미만에서는 스크롤하면 위에 붙는다 — 타임라인이 길면 수천 px라, 줄이 함께 올라가면 댓글로 가려고 맨 위까지 되돌아가야 한다.
 * 붙는 범위는 부모 상자(탭 + 패널)다 — 패널이 끝나면 아래 구역까지 따라가지 않는다. 바탕을 화면 끝까지 깔아(`-mx-5 px-5`) 뒤로
 * 지나가는 글이 비치지 않게 하고, 선은 안쪽 줄이 갖는다.
 * ⚠ 이 줄의 높이(44px)를 `<main>`의 `scroll-pt`가 안다 — Tab으로 옮긴 포커스가 줄 뒤에 멈추지 않게 한다. 높이를 바꾸면 함께 고친다.
 * ⚠ **`role="tablist"`는 키보드 모델을 약속한다**(`code-quality.md` "롤은 키보드 모델을 약속한다") —
 *   화살표로 옆 탭에 옮겨 가는 roving tabindex를 함께 구현한다. 선택된 탭만 Tab 순서에 들어가고
 *   (`tabIndex 0`), 화살표·Home·End가 포커스와 선택을 **함께** 옮긴다(자동 활성화 — 패널이 이미
 *   렌더돼 있어 전환 비용이 없다).
 * ⚠ 전환에 애니메이션이 없다 — 색만 150ms. 패널은 뷰가 `hidden` 속성이 아니라 `max-lg:hidden` **클래스**로 가린다 — 넓은 화면은
 *   탭 없이 두 패널을 다 보여야 해서다(사유는 뷰의 패널 주석). 그래서 이 탭 목록도 넓은 화면에서는 숨고, 패널의 `tabpanel` 역할도
 *   뷰가 좁은 화면에서만 단다.
 */
export function DetailTabs({ tabs, selected, onSelect, rowRef, className }: DetailTabsProps) {
  const buttonsRef = useRef<(HTMLButtonElement | null)[]>([]);

  const move = (index: number) => {
    const target = tabs[(index + tabs.length) % tabs.length];
    onSelect(target.key);
    buttonsRef.current[tabs.indexOf(target)]?.focus();
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLButtonElement>, index: number) => {
    if (e.key === "ArrowRight") move(index + 1);
    else if (e.key === "ArrowLeft") move(index - 1);
    else if (e.key === "Home") move(0);
    else if (e.key === "End") move(tabs.length - 1);
    else return;
    e.preventDefault();
  };

  return (
    <div
      ref={rowRef}
      // 붙는 동안(768px 미만) 문서의 scroll-padding이 이 줄만큼 더 비켜 선다(`globals.css`)
      data-detail-tabs
      // ⚠ 붙는 자리는 서브헤더 바로 아래다 — 그 줄의 높이를 그대로 적는다(위 여백 `max(16px, safe-area)` + 버튼 44 + 아래 여백 10
      //   + 밑줄 1). 768px 미만은 문서가 스크롤해 서브헤더도 같은 스크롤 영역의 위에 붙어 있다 — 0에 붙이면 그 밑에 묻힌다
      className={cn(
        "sticky top-[calc(max(16px,env(safe-area-inset-top))+55px)] z-10 -mx-5 mt-7 bg-canvas px-5 md:static md:mx-0 md:px-0",
        className,
      )}
    >
      <div role="tablist" className="flex gap-5 border-b border-hairline-cool">
        {tabs.map((tab, index) => {
          const isSelected = tab.key === selected;
          return (
            <button
              key={tab.key}
              ref={(el) => {
                buttonsRef.current[index] = el;
              }}
              type="button"
              role="tab"
              id={detailTabId(tab.key)}
              aria-selected={isSelected}
              aria-controls={detailPanelId(tab.key)}
              tabIndex={isSelected ? 0 : -1}
              onClick={() => onSelect(tab.key)}
              onKeyDown={(e) => handleKeyDown(e, index)}
              className={cn(
                // `hit-area` — 건수가 없으면 "댓글" 탭의 폭이 44px에 못 미친다(높이는 이미 44px이라 옆으로만 넓어진다)
                // 밑줄이 바의 선과 겹치도록 -1px — 활성 탭만 2px 잉크 밑줄을 칠한다
                "hit-area -mb-px inline-flex h-11 items-center gap-[5px] whitespace-nowrap border-b-2 border-transparent text-[15px] font-medium tracking-[-0.3px] text-ink-mute md:text-ink-mute-2 transition-colors duration-150 ease-otb active:text-ink",
                isSelected && "border-ink text-ink md:text-ink",
              )}
            >
              {tab.label}
              {tab.count !== null && (
                <span className="font-mono text-[12px] tabular-nums md:opacity-80">{tab.count}</span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}
