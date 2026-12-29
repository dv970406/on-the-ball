"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { GROUP_LABEL, GROUP_ORDER, type TransferGroupKey } from "@/entities/transfer";
import { cn, preferredScrollBehavior } from "@/shared/lib";
import { STICKY_TOP_ATTR } from "../lib/scroll-area";
import type { GroupCounts } from "../model/use-transfer-board";
import { type ActiveGroupSource, useActiveGroup } from "./use-group-jump";
import { useRailOverflow } from "./use-rail-overflow";

interface GroupTabsProps {
  counts: GroupCounts;
  /** 지금 보이는 구간을 읽는 창구 — 값이 아니라 창구를 받는다. 구간이 바뀔 때 이 줄만 다시 그려진다(`useGroupJump`) */
  activeGroup: ActiveGroupSource;
  onJump: (key: TransferGroupKey) => void;
  /** 탭 줄 오른쪽 끝에 서는 것(정렬 링크) — 탭과 헤어라인 한 토막으로 가른다 */
  trailing?: ReactNode;
}

/**
 * lg 미만에서 붙는 자리 — 앱바(`widgets/app-bar`) 바로 아래다. 앱바의 높이를 그대로 적는다:
 * 위 여백 `max(16px, safe-area)` + 로그인 버튼 자리 37.5px + 아래 여백 12px + 밑줄 1px.
 * ⚠ 앱바의 여백·버튼 자리를 바꾸면 이 값도 함께 바꾼다 — 어긋나면 그 차이만큼 틈으로 행이 비치거나 이 줄이 앱바 밑에 묻힌다.
 * ⚠ z는 앱바(5)보다 낮다 — 같은 자리에서 만나면 앱바가 위다. lg+는 앱바가 없고 판·레일과 같은 층이라 따로 둔다.
 * ⚠ 완성된 클래스 문자열로 둔다(Tailwind는 소스 텍스트에서 클래스를 훑는다).
 */
const STICK_BELOW_APP_BAR =
  "sticky top-[calc(max(16px,env(safe-area-inset-top))+50.5px)] z-4 bg-canvas max-lg:[@media(max-height:480px)]:static lg:top-0 lg:z-10";

/** 768px 미만의 흐림 폭(px)과 md+의 흐림 폭 — 활성 탭을 끌어올 때도 이만큼 안쪽에 세운다(흐림 밑에 두지 않는다) */
const FADE_PX = 12;
const FADE_WIDE_PX = 24;

/**
 * 탭 줄의 넘친 쪽 끝을 흐린다 — 좁은 폭에서 "더 있다"를 알리는 신호(아래 주석). 넘친 쪽에만 건다.
 * ⚠ 완성된 클래스 문자열로 둔다(Tailwind는 소스 텍스트에서 클래스를 훑는다 — 조립하면 생성되지 않는다). 필터 레일(`RAIL_FADE`)과
 *   같은 형태지만 그쪽은 md+ 전용·40px이라 따로 적는다(두 벌 — `code-quality.md`의 중복 허용).
 * ⚠ 768px 미만은 12px로 좁다 — 넓으면 걸친 탭의 건수(탭의 끝 글자)가 흐림에 묻힌다.
 */
const TAB_FADE = {
  both: "[mask-image:linear-gradient(to_right,transparent,black_12px,black_calc(100%-12px),transparent)] md:[mask-image:linear-gradient(to_right,transparent,black_24px,black_calc(100%-24px),transparent)]",
  back: "[mask-image:linear-gradient(to_right,transparent,black_12px)] md:[mask-image:linear-gradient(to_right,transparent,black_24px)]",
  forward:
    "[mask-image:linear-gradient(to_left,transparent,black_12px)] md:[mask-image:linear-gradient(to_left,transparent,black_24px)]",
} as const;

/**
 * 구간 탭 — `오피셜 11 · 합의 완료 3 · …`. 누르면 그 구간으로 스크롤한다(필터가 아니라 **이동**이라 `button`이고 `aria-current`가 아니다 —
 * 활성 표시는 잉크 밑줄 하나다).
 *
 * ⚠ **좁은 폭에서는 넘친다** — 390px에서 다섯 탭 + 정렬 링크가 한 줄에 들지 않아 마지막 탭(결렬·부인)이 경계에서 잘려 세로 점처럼
 *   보였고, 스크롤바를 숨겨 둔 줄이라 더 있다는 신호가 없었다(실측). 그래서 넘친 쪽 끝을 흐린다(`TAB_FADE` — 필터 레일과 같은 수단).
 *   카운트를 빼서 한 줄에 맞추는 길은 택하지 않았다 — 구간마다 몇 건인지가 이 줄이 주는 정보다.
 * ⚠ **활성 탭은 보이는 곳에 둔다** — 목록을 내리면 활성 탭이 바뀌는데(`useGroupJump`) 그 탭이 흐림 뒤에 있으면 어느 구간인지 모른다 →
 *   바뀔 때 그 탭이 흐림 안쪽에 들도록 줄만 민다. `scrollIntoView`를 쓰지 않는다 — `overflow-hidden`인 앱 프레임까지 민다(`board.md`).
 * ⚠ 흐림·끌어오기는 하이드레이션 뒤에 붙는다(서버·첫 렌더는 넘침을 모른다 — `useRailOverflow`).
 * ⚠ **스크롤 영역 맨 위에 붙는다**(`sticky`) — 목록은 화면 여러 장 길이라, 붙지 않으면 내린 뒤에는 구간을 옮길 길도 지금 어느
 *   구간인지 알 길도 없다(다른 구간으로 가려면 맨 위까지 되올라가야 했다). lg+의 행은 상태 뱃지를 그리지 않아(구간 머리가 말한다 —
 *   `DealTable`의 `data-status-head`) 긴 구간 한가운데에서 지금 어느 구간인지를 이 줄의 밑줄이 말한다 — 이 줄을 떼면 행의 상태 칸도 되돌린다.
 *   붙은 줄은 그 아래 내용을 가린다 → 구간 점프·J/K·첫 로드의 행 들이기가 이 줄의 높이만큼 비켜 선다(표지 `STICKY_TOP_ATTR` —
 *   높이는 `stickyBarHeight`가 잰다). 배경은 불투명이다(행이 그 밑으로 지나간다).
 * ⚠ **lg 미만에서는 앱바 바로 아래에 붙는다** — `top`이 앱바의 높이다(`STICK_BELOW_APP_BAR`). 앱바가 붙지 않는 낮은 화면(가로로 돌린
 *   휴대폰)에서는 이 줄도 붙지 않는다 — 300px 남짓한 화면을 두 줄이 나눠 갖지 않는다.
 */
export function GroupTabs({ counts, activeGroup, onJump, trailing }: GroupTabsProps) {
  const active = useActiveGroup(activeGroup);
  const keys = GROUP_ORDER.filter((key) => counts[key] > 0);
  const { ref: railRef, back, forward } = useRailOverflow<HTMLElement>();
  const buttonsRef = useRef<Partial<Record<TransferGroupKey, HTMLButtonElement | null>>>({});
  const fade = back && forward ? TAB_FADE.both : back ? TAB_FADE.back : forward ? TAB_FADE.forward : null;

  useEffect(() => {
    const rail = railRef.current;
    const button = active === null ? null : buttonsRef.current[active];
    if (!rail || !button) return;
    const view = rail.getBoundingClientRect();
    const r = button.getBoundingClientRect();
    const fadePx = window.matchMedia("(min-width: 48rem)").matches ? FADE_WIDE_PX : FADE_PX;
    const left = r.left - (view.left + fadePx);
    const right = r.right - (view.right - fadePx);
    if (left >= 0 && right <= 0) return;
    rail.scrollBy({ left: left < 0 ? left : right, behavior: preferredScrollBehavior() });
  }, [active, railRef]);

  return (
    <div
      {...{ [STICKY_TOP_ATTR]: "" }}
      className={cn("flex items-center gap-3 border-b border-hairline-cool px-5 md:gap-4", STICK_BELOW_APP_BAR)}
    >
      {keys.length > 1 && (
        <nav
          ref={railRef}
          aria-label="구간 이동"
          className={cn("no-scrollbar flex min-w-0 gap-2.5 overflow-x-auto md:gap-3.5 overflow-y-hidden", fade)}
        >
          {keys.map((key) => (
            <button
              key={key}
              ref={(el) => {
                buttonsRef.current[key] = el;
              }}
              type="button"
              onClick={() => onJump(key)}
              className={cn(
                // 45px — `-mb-px`로 1px이 줄 밖에 걸려 잘린다. 남는 높이가 44px이어야 한다
                "hit-area -mb-px inline-flex h-[45px] shrink-0 items-center gap-1 whitespace-nowrap border-b-2 border-transparent text-[13px] font-medium tracking-[-0.3px] text-ink-mute transition-colors duration-150 ease-otb active:bg-ink/[0.08] md:h-11 md:gap-[5px] md:text-ink-mute-2",
                active === key && "border-ink text-ink md:text-ink",
              )}
            >
              {GROUP_LABEL[key]}
              <span className="font-mono text-[11px] tabular-nums text-ink-mute md:text-inherit md:opacity-60">{counts[key]}</span>
            </button>
          ))}
        </nav>
      )}
      {trailing && (
        <div className="ml-auto flex h-11 shrink-0 items-center gap-2.5 md:gap-3">
          {/* 탭과 정렬의 경계 — 없으면 정렬 링크가 여섯 번째 탭으로 읽힌다(실측) */}
          {keys.length > 1 && <span aria-hidden className="h-3.5 w-px bg-hairline" />}
          {trailing}
        </div>
      )}
    </div>
  );
}
