"use client";

import Link from "next/link";
import { LogOut } from "lucide-react";
import { ROUTES } from "@/shared/config";
import { Button, textLinkClassName } from "@/shared/ui";
import { useSessionStore } from "@/entities/session";
import { useSignOut } from "@/features/sign-out";
import { ProfileSection } from "./profile-section";

/**
 * 계정 — 로그인 계정 · 로그아웃 · 탈퇴 안내. 계정 관련 동작은 이 화면이 단독으로 갖는다(헤더에는 비로그인의 로그인 링크만 있다).
 *
 * ⚠ **프로필을 불러오지 못한 화면에도 그린다.** 로그아웃할 수 있는 자리가 앱에서 여기뿐이라, 조회가 실패하는 동안 없으면
 *   계정에서 나갈 방법이 없다. 그래서 프로필 조회의 결과에 기대지 않는다(세션만 읽는다).
 * ⚠ 중복 실행 가드를 두지 않는다 — 로그아웃은 행을 남기지도 지우지도 않아 연타해도
 *   결과가 같다(`mutations.md`의 가드 판정 기준). `disabled`로 족하다.
 * ⚠ **성공 후 이동을 여기서 하지 않는다.** 이 화면은 `AuthRequired` 아래라 세션이 사라지는
 *   순간 가드가 목적지를 정한다(직접 로그아웃이면 목록) — 여기서 `router.replace`를 걸면
 *   두 이동이 경합한다. 사유는 `entities/session`의 `lib/sign-out-intent` 주석.
 */
export function AccountSection() {
  const email = useSessionStore((s) => s.user?.email);
  const signOut = useSignOut();

  return (
    <ProfileSection
      title="계정"
      description={email && `로그인 계정 · ${email}`}
      // 훅이 한국어로 바꿔 던진 에러를 노출한다(변환은 훅, 노출은 컴포넌트).
      // 토스트는 몇 초 뒤 사라지므로 지속 표시를 함께 남긴다 — 로그아웃은 성공하면
      // 화면이 통째로 바뀌는 동작이라, 실패를 놓치면 "됐는지 안 됐는지" 알 수 없다.
      error={signOut.error?.message}
    >
      <Button
        variant="secondary"
        block
        icon={LogOut}
        className="mt-4"
        disabled={signOut.isPending}
        onClick={() => signOut.mutate()}
      >
        {signOut.isPending ? "로그아웃 중…" : "로그아웃"}
      </Button>
      {/* 탈퇴는 화면에서 하지 않고 이메일로 받는다 — 방법과 함께 지워지는 것은 방침의 그 절이 갖는다(여기 다시 적지 않는다) */}
      <p className="mt-4 break-keep text-[12px] leading-[1.6] text-ink-mute">
        탈퇴는 이메일로 요청할 수 있어요. 방법과 삭제되는 정보는 개인정보처리방침에 있어요.
      </p>
      <Link
        href={`${ROUTES.privacy}#retention`}
        prefetch={false}
        className={textLinkClassName("active:text-ink-mute")}
      >
        탈퇴 방법 보기
      </Link>
    </ProfileSection>
  );
}
