"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ArrowLeftRight, User } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { cn, isPlainClick, scrollScreenToTop } from "@/shared/lib";
import { ROUTES, activeTabHref } from "@/shared/config";
import { Icon, LinkPending, SignInDialog } from "@/shared/ui";
import { useSessionStore } from "@/entities/session";
import { useHideOnScrollDown } from "./use-hide-on-scroll-down";

interface TabItem {
  label: string;
  icon: LucideIcon;
  href: string;
  /**
   * 로그인해야 열리는 탭이면 **무엇이 막혔는지**를 담는다(비로그인이 누르면 안내가 뜬다).
   * ⚠ 문구를 탭이 갖는 이유는 안내가 "프로필을 보려면"까지 말해야 안내이기 때문이다.
   */
  signInAction?: string;
}

/**
 * **대상 화면이 있는 탭만 둔다.** 눌러도 아무 일도 일어나지 않는 자리표시 탭을 두지 않는다 —
 * 동작을 발명하지 않는다.
 * 탭을 되살리려면 라우트를 **먼저** 만든다(빈 자리를 되넣지 말 것).
 */
const TABS: TabItem[] = [
  { label: "이적시장", icon: ArrowLeftRight, href: ROUTES.transferList },
  { label: "프로필", icon: User, href: ROUTES.profile, signInAction: "프로필을 보려면" },
];

/**
 * 하단 탭바 — 좌우 12px 띄운 다크 알약.
 *
 * ⚠ backdrop-blur를 쓰는 **유일하게 허용된 요소**다. 헤더·모달 스크림에는 쓰지 않는다.
 * ⚠ **그림자를 얹지 않는다** — 어두운 면이 밝은 화면 위에서 스스로 갈린다. 드롭 섀도는 바 둘레의 콘텐츠(행·엠블럼)를 뿌옇게 덮어
 *   반투명한 막이 깔린 것처럼 보인다(`styling.md` 그림자 예외).
 * ⚠ 활성 탭은 흰 글자 + 흰 반투명 배경이고 **아이콘만 에메랄드**다.
 *   이 자리가 허용되는 근거는 원칙이 아니라 `styling.md`의 **에메랄드 자리 표**다 —
 *   같은 선택 상태인 구간 칩(`chipClassName`)은 잉크인데, 그 차이를 문장으로는 그을 수 없다.
 * ⚠ **`fixed`다** — 이 바가 보이는 폭(lg 미만)은 문서가 스크롤한다(`app/layout.tsx`). 프레임 기준 `absolute`로 두면
 *   문서 맨 끝에 놓인다. 폭은 프레임(430px)에서 좌우 12px을 뺀 406px이 상한이다.
 * ⚠ 아래로 굴리는 동안은 숨는다(`useHideOnScrollDown`). **화면 밖으로 밀어내지 않고 제자리에서 흐려진다** — 밖으로 나간 탭에
 *   포커스가 가면 브라우저가 그것을 보이려고 화면을 굴린다. 숨은 동안은 누름을 받지 않고(뒤의 행이 눌린다), 포커스가 들어오면 다시 보인다.
 *   `data-tab-bar="hidden"` — 바 위에 뜬 안내(`InstallBanner`)가 이 표지를 듣고 함께 숨는다.
 *   `data-bottom-bar` — 문서의 scroll-padding이 이 바만큼 비켜 선다(`globals.css`).
 */
export function BottomTabBar() {
  /**
   * ⚠ 활성 탭은 **현재 경로로 판정한다.** 전에는 호출부가 `active="프로필"`처럼 라벨 문자열을
   *   넘겼는데, 라벨을 고치면 활성 탭이 0개가 되면서 `aria-current`까지 조용히 사라졌다
   *   (타입이 `string`이라 컴파일도 통과했다).
   */
  const pathname = usePathname();
  // ⚠ 판정은 routes.ts가 갖는다 — 토스트 위치와 같은 판정을 써야 둘이 갈리지 않는다
  const active = activeTabHref(pathname);

  /**
   * 로그인이 필요한 탭을 비로그인이 눌렀다 — 로그인 화면으로 바로 던지지 않고 안내를 낀다.
   *
   * ⚠ **앵커는 그대로 두고 이동만 가로챈다.** 크롤러가 그 URL을 발견하는 경로가 이 링크이고
   *   (`robots.txt`가 아무것도 막지 않는 근거다 — seo.md), 크롤러는 목적지 화면의
   *   `robots: { index: false }`를 읽고 색인하지 않는다.
   * ⚠ `loading`에는 가로채지 않는다 — 복원 중인 로그인 사용자가 안내를 보면 안 된다.
   *   그대로 보내도 목적지의 `AuthRequired`가 옳게 판정한다(액션 컴포넌트들과 같은 3분기).
   *   ⚠ proxy에는 라우트 가드가 없다 — 인증 판정은 화면 가드와 RLS가 갖는다(`nextjs.md`).
   */
  const sessionStatus = useSessionStore((s) => s.status);
  const [askSignIn, setAskSignIn] = useState<TabItem | null>(null);
  const { barRef, hidden, reveal } = useHideOnScrollDown();

  return (
    <>
      <nav
        ref={barRef}
        aria-label="주요 메뉴"
        data-bottom-bar=""
        data-tab-bar={hidden ? "hidden" : undefined}
        onFocusCapture={reveal}
        className={cn(
          "fixed inset-x-3 bottom-[max(18px,env(safe-area-inset-bottom))] z-70",
          // 화면 끝까지 늘어나지 않게 가운데 알약으로 묶는다(가운데는 translate가 아니라 mx-auto)
          "mx-auto max-w-[406px]",
          // `lg`부터는 데스크톱 상단 바(`widgets/top-bar`)의 내비가 대신한다
          "lg:hidden",
          "flex items-center justify-between rounded-[28px] bg-ink/92 p-2",
          // backdrop-blur/saturate 유틸은 Tailwind가 -webkit-backdrop-filter를 함께 출력한다
          // (빌드 CSS에서 확인) — styling.md의 "벤더 prefix 수동 병기"는 clip-path처럼
          // 유틸이 없어 arbitrary로 쓰는 속성에 해당하고, 여기서는 병기가 중복이다.
          "backdrop-blur-[20px] backdrop-saturate-[160%]",
          // 숨김 — 12px만 내려앉으며 흐려진다(바닥 여백 18px 안이라 화면을 벗어나지 않는다)
          "transition-[opacity,transform] duration-200 ease-otb",
          hidden && "pointer-events-none opacity-0 [transform:translateY(12px)]",
        )}
      >
        {TABS.map((tab) => {
          const isActive = active === tab.href;
          // 아이콘 20px + 라벨 10px, 높이 56px — 44px 최소 히트 영역을 넉넉히 넘는다
          const content = (
            <>
              <span className={cn("flex items-center justify-center", isActive && "text-primary")}>
                <Icon as={tab.icon} size={20} />
              </span>
              <span className="text-[11px] font-medium leading-none">{tab.label}</span>
              {/* 다음 화면을 기다리는 동안 — 어두운 바 위라 흰색을 얹는다 */}
              <LinkPending className="rounded-[22px] bg-white/[0.12]" />
            </>
          );
          const className = cn(
            // `relative` — 이동 중 표시(`LinkPending`)가 이 탭을 덮는다
            "relative flex h-14 flex-1 flex-col items-center justify-center gap-[3px] rounded-[22px]",
            "transition-colors duration-150 ease-otb active:bg-white/[0.16]",
            isActive ? "bg-white/[0.08] text-white" : "text-white/55",
          );

          return (
            <Link
              key={tab.label}
              href={tab.href}
              aria-current={isActive ? "page" : undefined}
              // ⚠ 수식어 클릭은 가로채지 않는다 — 새 탭·새 창 열기는 브라우저의 기본 동작이다
              onClick={(e) => {
                if (!isPlainClick(e)) return;
                if (tab.signInAction && sessionStatus === "guest") {
                  e.preventDefault();
                  setAskSignIn(tab);
                  return;
                }
                // 지금 화면의 탭을 다시 눌렀다 — 맨 위로 굴린다(화면마다의 `<main>`이 스크롤해 상태 표시줄 탭이 듣지 않는다).
                // 주소가 탭의 주소 그대로면 갈 곳이 없으니 이동은 막고, 필터가 걸린 보드처럼 주소가 다르면 이동도 그대로 한다(필터가 풀린다)
                if (!isActive) return;
                scrollScreenToTop();
                if (window.location.pathname + window.location.search === tab.href) e.preventDefault();
              }}
              className={className}
            >
              {content}
            </Link>
          );
        })}
      </nav>

      {/*
        ⚠ `<nav>`의 **형제**여야 한다. 탭바의 `backdrop-filter`가 자기 안의 `Dialog`(`fixed`)에게
          컨테이닝 블록이 되어, 안에 두면 72px짜리 알약 한가운데에 뜬다.
        ⚠ 목적지를 그 탭으로 준다 — 지금 화면으로 되돌리면 로그인하고 와서 다시 눌러야 한다.
      */}
      <SignInDialog
        open={askSignIn !== null}
        onClose={() => setAskSignIn(null)}
        action={askSignIn?.signInAction ?? ""}
        next={askSignIn?.href}
      />
    </>
  );
}
