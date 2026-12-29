"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { GROUP_LABEL, GROUP_ORDER, type TransferBoardStats, type TransferGroupKey } from "@/entities/transfer";
import { cn, formatCount, preferredScrollBehavior } from "@/shared/lib";
import { type BoardQuery, boardHref } from "../lib/board-href";
import { STICKY_TOP_ATTR } from "../lib/scroll-area";
import { BoardLink } from "./board-link";
import { useRailOverflow } from "./use-rail-overflow";

interface GroupTabsProps {
  /** 지금 필터 — 탭은 여기서 구간만 바꾼 주소로 간다(리그·구단·관심·형태·정렬은 그대로) */
  query: BoardQuery;
  /** 탭마다의 건수(구간 탭을 뺀 지금 조건) — 아직 받지 못했으면 `null`이고 숫자 없이 탭만 그린다 */
  stats: TransferBoardStats | null;
  /** 탭 줄 오른쪽 끝에 서는 것(정렬 링크) — 탭과 헤어라인 한 토막으로 가른다 */
  trailing?: ReactNode;
}

/** 탭의 순서 — 전체(구간을 가르지 않는다)가 맨 앞, 그 뒤는 보드의 구간 순서다 */
const TABS: readonly (TransferGroupKey | null)[] = [null, ...GROUP_ORDER];
const ALL_LABEL = "전체";
/** 탭 요소를 찾는 표지의 값 — 전체 탭은 구간 키가 없다 */
const tabKey = (stage: TransferGroupKey | null) => stage ?? "all";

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
 * 구간 탭 — `전체 113 · 오피셜 11 · 합의 완료 3 · …`. **누르면 그 구간의 딜만 남는다(필터)** — 주소의 `?stage=`가 소유하고
 * (`boardHref`), 목록은 그 조건으로 서버에서 다시 받는다. 그래서 탭은 앵커(`BoardLink`)이고 선택 표시는 `aria-current="page"` +
 * 잉크 밑줄이다. 리그·구단·관심·형태·정렬은 탭을 바꿔도 그대로다.
 *
 * - 건수는 **구간 탭을 뺀 지금 조건**으로 센 값이다(`useBoardStatsQuery`) — 탭을 누르기 전에 그 탭에 몇 건이 있는지 말한다.
 *   행 상한에 닿아 셀 수 없으면(`truncated`) 숫자를 그리지 않는다(틀린 수를 적지 않는다).
 * - 지금 조건에 딜이 없는 구간의 탭은 그리지 않는다(눌러도 빈 목록이다). 단 **고른 탭은 0건이어도 남긴다** — 리그를 바꿔 0건이
 *   됐을 때 탭이 사라지면 무엇이 걸려 있는지도, 풀 길도 없다. 건수를 아직 모르면 전부 그린다.
 *
 * ⚠ **좁은 폭에서는 넘친다** — 390px에서 여섯 탭 + 정렬 링크가 한 줄에 들지 않는다. 스크롤바를 숨겨 둔 줄이라 넘친 쪽 끝을 흐려
 *   더 있다는 것을 알린다(`TAB_FADE` — 필터 레일과 같은 수단). 건수를 빼서 한 줄에 맞추는 길은 택하지 않았다 — 구간마다 몇 건인지가
 *   이 줄이 주는 정보다.
 * ⚠ **고른 탭은 보이는 곳에 둔다** — 주소·뒤로 가기로 들어온 구간의 탭은 흐림 뒤에 있을 수 있다 → 구간이 바뀔 때 그 탭이 흐림
 *   안쪽에 들도록 줄만 민다. `scrollIntoView`를 쓰지 않는다 — `overflow-hidden`인 앱 프레임까지 민다(`board.md`).
 * ⚠ 흐림·끌어오기는 하이드레이션 뒤에 붙는다(서버·첫 렌더는 넘침을 모른다 — `useRailOverflow`).
 * ⚠ **스크롤 영역 맨 위에 붙는다**(`sticky`) — 목록은 끝없이 이어 받는 길이라, 붙지 않으면 내린 뒤에는 구간을 바꿀 길도 지금 어느
 *   구간을 보는지 알 길도 없다. 붙은 줄은 그 아래 내용을 가린다 → J/K·첫 로드의 행 들이기·필터를 바꾼 뒤의 자리 잡기가 이 줄의
 *   높이만큼 비켜 선다(표지 `STICKY_TOP_ATTR` — 높이는 `stickyBarHeight`가 잰다). 배경은 불투명이다(행이 그 밑으로 지나간다).
 * ⚠ **lg 미만에서는 앱바 바로 아래에 붙는다** — `top`이 앱바의 높이다(`STICK_BELOW_APP_BAR`). 앱바가 붙지 않는 낮은 화면(가로로 돌린
 *   휴대폰)에서는 이 줄도 붙지 않는다 — 300px 남짓한 화면을 두 줄이 나눠 갖지 않는다.
 */
export function GroupTabs({ query, stats, trailing }: GroupTabsProps) {
  const active = query.stage;
  const counted = stats !== null && !stats.truncated ? stats : null;
  const tabs = TABS.filter(
    (stage) => stage === null || stage === active || stats === null || stats.truncated || stats.counts[stage] > 0,
  );
  const { ref: railRef, back, forward } = useRailOverflow<HTMLElement>();
  const fade = back && forward ? TAB_FADE.both : back ? TAB_FADE.back : forward ? TAB_FADE.forward : null;
  const activeKey = tabKey(active);
  const firstRun = useRef(true);

  useEffect(() => {
    const rail = railRef.current;
    const tab = rail?.querySelector<HTMLElement>(`[data-tab="${activeKey}"]`);
    // 첫 실행은 곧바로 옮긴다(주소로 들어온 구간 — 굴리는 동작을 보여 줄 까닭이 없다). 그 뒤의 전환만 부드럽게 민다
    const behavior = firstRun.current ? "auto" : preferredScrollBehavior();
    firstRun.current = false;
    if (!rail || !tab) return;
    const view = rail.getBoundingClientRect();
    const r = tab.getBoundingClientRect();
    const fadePx = window.matchMedia("(min-width: 48rem)").matches ? FADE_WIDE_PX : FADE_PX;
    const left = r.left - (view.left + fadePx);
    const right = r.right - (view.right - fadePx);
    if (left >= 0 && right <= 0) return;
    rail.scrollBy({ left: left < 0 ? left : right, behavior });
  }, [activeKey, railRef]);

  return (
    <div
      {...{ [STICKY_TOP_ATTR]: "" }}
      className={cn("flex items-center gap-3 border-b border-hairline-cool px-5 md:gap-4", STICK_BELOW_APP_BAR)}
    >
      <nav
        ref={railRef}
        aria-label="구간"
        className={cn("no-scrollbar flex min-w-0 gap-2.5 overflow-x-auto overflow-y-hidden md:gap-3.5", fade)}
      >
        {tabs.map((stage) => {
          const selected = stage === active;
          const count = counted === null ? null : stage === null ? counted.total : counted.counts[stage];
          return (
            <BoardLink
              key={tabKey(stage)}
              data-tab={tabKey(stage)}
              href={boardHref({ ...query, stage })}
              aria-current={selected ? "page" : undefined}
              className={cn(
                // 45px — `-mb-px`로 1px이 줄 밖에 걸려 잘린다. 남는 높이가 44px이어야 한다
                "hit-area -mb-px inline-flex h-[45px] shrink-0 items-center gap-1 whitespace-nowrap border-b-2 border-transparent text-[13px] font-medium tracking-[-0.3px] text-ink-mute transition-colors duration-150 ease-otb active:bg-ink/[0.08] md:h-11 md:gap-[5px] md:text-ink-mute-2",
                selected && "border-ink text-ink md:text-ink",
              )}
            >
              {stage === null ? ALL_LABEL : GROUP_LABEL[stage]}
              {count !== null && (
                <span className="font-mono text-[11px] tabular-nums text-ink-mute md:text-inherit md:opacity-60">
                  {formatCount(count)}
                </span>
              )}
            </BoardLink>
          );
        })}
      </nav>
      {trailing && (
        <div className="ml-auto flex h-11 shrink-0 items-center gap-2.5 md:gap-3">
          {/* 탭과 정렬의 경계 — 없으면 정렬 링크가 마지막 탭으로 읽힌다(실측) */}
          <span aria-hidden className="h-3.5 w-px bg-hairline" />
          {trailing}
        </div>
      )}
    </div>
  );
}
