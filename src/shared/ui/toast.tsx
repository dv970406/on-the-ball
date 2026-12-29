"use client";

import { useEffect, useSyncExternalStore } from "react";
import { usePathname } from "next/navigation";
import { cn, useToastStore } from "@/shared/lib";
import { hasBottomBar } from "@/shared/config";

/** 자동 소멸까지 — 짧은 문구의 값이자 하한 */
const TOAST_DURATION_MS = 1800;
/** 긴 문구는 읽을 시간을 더 준다 — 글자당 시간과 상한 */
const TOAST_MS_PER_CHAR = 90;
const TOAST_MAX_MS = 4500;

/** 문구 길이에 맞춘 표시 시간 — 두 줄로 꺾이는 안내("…열지 못했어요. 링크 복사로 공유해 주세요")가 1.8초에 읽히지 않았다 */
function toastDuration(message: string): number {
  return Math.min(TOAST_MAX_MS, Math.max(TOAST_DURATION_MS, message.length * TOAST_MS_PER_CHAR));
}

/** 이보다 작은 차이는 자판이 아니다(스크롤바·주소창의 몇 px) */
const KEYBOARD_MIN_PX = 80;

function subscribeViewport(onChange: () => void) {
  const viewport = window.visualViewport;
  if (!viewport) return () => {};
  viewport.addEventListener("resize", onChange);
  viewport.addEventListener("scroll", onChange);
  return () => {
    viewport.removeEventListener("resize", onChange);
    viewport.removeEventListener("scroll", onChange);
  };
}

/** 화면 아래를 가린 높이(자판) — 레이아웃 뷰포트의 바닥에서 보이는 영역의 바닥까지 */
function coveredBottom(): number {
  const viewport = window.visualViewport;
  if (!viewport) return 0;
  const covered = Math.round(window.innerHeight - viewport.height - viewport.offsetTop);
  return covered >= KEYBOARD_MIN_PX ? covered : 0;
}

/** 자판 위에 띄울 때의 틈과, 쓰던 칸과 겹치는지 볼 때 잡는 말풍선 높이(두 줄 문구) */
const KEYBOARD_GAP_PX = 16;
const TOAST_BAND_PX = 64;
const FIELD_GAP_PX = 8;

/**
 * 자판이 떠 있을 때 토스트의 바닥 위치(레이아웃 뷰포트 바닥에서) — 자판이 없으면 0(클래스의 기본 위치를 쓴다).
 *
 * ⚠ **쓰던 칸을 덮지 않는다.** 자판 바로 위는 대개 지금 쓰는 칸의 자리다(댓글 칸은 자판 위에 붙는다) — 거기에 띄우면 등록한 직후
 *   몇 초 동안 칸이 가려진다(실측). 칸이 그 띠에 걸려 있으면 칸 위로 올리고, 올릴 자리가 보이는 영역 밖이면 그대로 둔다.
 */
function keyboardToastBottom(): number {
  const keyboard = coveredBottom();
  if (keyboard === 0) return 0;
  const base = keyboard + KEYBOARD_GAP_PX;
  const active = document.activeElement;
  if (!(active instanceof HTMLInputElement || active instanceof HTMLTextAreaElement)) return base;
  const box = active.getBoundingClientRect();
  const bandTop = window.innerHeight - base - TOAST_BAND_PX;
  const overlaps = box.bottom > bandTop && box.top < window.innerHeight - keyboard;
  if (!overlaps) return base;
  const visibleTop = window.visualViewport?.offsetTop ?? 0;
  if (box.top - FIELD_GAP_PX - TOAST_BAND_PX < visibleTop) return base;
  return Math.round(window.innerHeight - box.top + FIELD_GAP_PX);
}

/**
 * 토스트 표시 영역 — 루트(AppProviders)에 하나만 둔다.
 *
 * ⚠ 위치 기준은 앱 프레임이 **아니다.** 루트 layout(`app/layout.tsx`)의 프레임 div와 *형제*로
 *   렌더되므로 absolute의 기준은 초기 컨테이닝 블록(뷰포트)이다. 프레임이 가운데 정렬(`mx-auto`,
 *   768px 미만은 430px 열 · 그 이상은 전체 폭)에 `h-dvh`라 가로 가운데와 아래 기준이 결과적으로
 *   일치한다 — 프레임 정렬을 바꾸면 여기도 봐야 한다.
 *
 * ⚠ 하단 고정 바(탭바·딜 상세의 관심 토글 바)가 있는 화면에서는 토스트를 그 위로 올려야 가리지 않는다(112px / 40px).
 *   바가 안내 줄만큼 높아지면 바가 `data-bottom-bar="tall"`을 단다 — 그동안은 176px이다.
 *   전에는 목록 화면이 전역 스토어에 present를 올리는 방식이었는데, 경로로 판정하는 편이
 *   shared가 "탭바"라는 상위 도메인 개념을 모르게 되고 boolean 스토어가 화면 둘에서 서로
 *   덮어쓰는 문제도 없다.
 * ⚠ **판정은 `hasBottomBar`가 단독으로 소유한다.** 여기서 목록 경로 하나와
 *   직접 비교하던 시절, 프로필에도 탭바가 생기면서 **토스트가 탭바를 덮었다** — 두 곳이 같아야
 *   하는 규약은 상수 하나가 갖는다.
 */
export function ToastViewport() {
  const message = useToastStore((s) => s.message);
  const seq = useToastStore((s) => s.seq);
  const dismiss = useToastStore((s) => s.dismiss);
  const aboveBottomBar = hasBottomBar(usePathname());
  // ⚠ 자판이 떠 있으면 그 위로 올린다. iOS·안드로이드 모두 자판은 **보이는 영역만** 줄이고 레이아웃 뷰포트는 그대로라,
  //   바닥 기준으로 띄운 토스트가 자판 뒤에 뜬다 — 닉네임을 저장해도, 댓글을 등록해도 결과가 보이지 않았다(실측).
  //   값은 문구가 바뀌어 다시 그릴 때도 새로 읽힌다 — 토스트가 뜨는 순간의 포커스로 쓰던 칸을 피한다(`keyboardToastBottom`)
  const keyboardBottom = useSyncExternalStore(subscribeViewport, keyboardToastBottom, () => 0);

  useEffect(() => {
    if (!message) return;
    const timer = setTimeout(dismiss, toastDuration(message));
    return () => clearTimeout(timer);
    // seq가 의존성에 있어야 같은 문구를 다시 띄웠을 때 타이머가 재시작된다
  }, [message, seq, dismiss]);

  return (
    <div
      /**
       * ⚠ **리전은 항상 DOM에 있고 안의 문구만 바뀐다.** 리전과 내용이 같은 순간에 마운트되면
       *   발화가 불안정하다(특히 iOS VoiceOver — 모바일이 주 사용 환경이라 그쪽을 기준으로 삼는다).
       *   그래서 `if (!message) return null`로 통째로 언마운트하지 않는다.
       * ⚠ **이것이 앱의 유일한 알림 채널이다.** 화면마다 `role="status"`를 뿌리는 대신
       *   알릴 것은 `useToast()`로 여기 태운다.
       */
      role="status"
      aria-live="polite"
      className={cn(
        // 빈 상태에서도 남아 있으므로 탭을 가로채지 않게 한다(아래 탭바·하단 고정 바가 이 영역에 있다)
        "pointer-events-none absolute left-1/2 z-[95]",
        // ⚠ translate 표준 유틸이 아니라 arbitrary property다 — 같은 요소에 animation이 있으면
        //   `translate` 개별 프로퍼티가 `transform`과 합성되어 조용히 어긋난다(styling.md).
        "[transform:translateX(-50%)]",
        // ⚠ `lg`부터는 하단 고정 바가 없다(탭바는 상단 바로 올라가고, 딜 상세의 하단 바도 숨는다) — 경로 판정이
        //   폭을 모르므로 폭 조건은 여기서 클래스로 건다
        aboveBottomBar ? "bottom-[112px] lg:bottom-10" : "bottom-10",
        // ⚠ 하단 바가 안내 한 줄만큼 높아진 동안(딜 상세의 공유 담기 안내 — 바가 최대 160px) 112px에 뜨면 안내 첫 줄을
        //   덮는다 → 바가 `data-bottom-bar="tall"`을 달면 그만큼 더 올린다. 화면을 몰라도 되게 표지 하나로만 듣는다(CSS `:has`).
        //   `max-lg:` — 넓은 화면에는 하단 바가 없다(위 `lg:bottom-10`을 이기지 않게)
        aboveBottomBar && "max-lg:[body:has([data-bottom-bar=tall])_&]:bottom-[176px]",
      )}
      // 자판의 높이는 런타임 값이라 style이 허용되는 자리다(styling.md) — 자판이 하단 바를 덮고 있으므로 바 몫은 더하지 않는다
      style={keyboardBottom > 0 ? { bottom: keyboardBottom } : undefined}
    >
      {/* 애니메이션은 안쪽 말풍선이 갖는다 — 바깥 리전은 계속 살아 있어야 한다 */}
      {message && (
        <div
          className={cn(
            // ⚠ 폭은 내용만큼(`w-max`)이되 화면을 넘으면 줄을 바꾼다. 리전이 `left-1/2`라 그냥 두면 쓸 수 있는 폭이 화면의 절반이고,
            //   `whitespace-nowrap`으로 한 줄에 묶어 두면 긴 문구가 좁은 화면 밖으로 잘린다(320px에서 85px — 실측).
            //   한국어는 낱말 단위로 꺾는다(`break-keep`)
            "w-max max-w-[min(390px,calc(100vw-32px))] break-keep rounded-sm bg-ink/95 px-4 py-[11px] text-center text-[13px] leading-[1.45] text-white",
            "motion-safe:animate-[cm-fade_0.2s_cubic-bezier(0.2,0,0,1)_both]",
          )}
        >
          {message}
        </div>
      )}
    </div>
  );
}
