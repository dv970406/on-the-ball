"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { Bell, Camera } from "lucide-react";
import { ROUTES, avatarUrl } from "@/shared/config";
import { useScrollRestore } from "@/shared/lib";
import {
  Avatar,
  Button,
  EmptyState,
  Icon,
  LinkPending,
  SiteInfoLinks,
  Skeleton,
  StaleBanner,
  TextField,
  buttonClassName,
} from "@/shared/ui";
import { BottomTabBar } from "@/widgets/bottom-tab-bar";
import { InstallGuideSheet } from "@/widgets/install-app";
import { SubHeader } from "@/widgets/sub-header";
import { useProfileQuery } from "@/entities/profile";
import { useSessionStore } from "@/entities/session";
import { NICKNAME_LIMIT } from "@/features/update-profile";
import { useAvatarUpload } from "../model/use-avatar-upload";
import { useLinkReturn } from "../model/use-link-return";
import { useNicknameForm } from "../model/use-nickname-form";
import { AccountSection } from "./account-section";
import { ClubPickerSheet } from "./club-picker-sheet";
import { FollowedClubs } from "./followed-clubs";
import { InstallAppSection } from "./install-app-section";
import { LinkedAccounts } from "./linked-accounts";
import { PredictionSummary } from "./prediction-summary";
import { ProfileSection } from "./profile-section";

interface ProfileViewProps {
  /** 계정 연결에서 돌아왔는지 — 서버가 판정해 내려준다(app/profile/page.tsx 주석 참고) */
  linkPending: boolean;
  /** 프로바이더가 거부한 경우의 **상위 분류** (`?error=`) */
  errorKind: string | null;
  /** 그 실패의 **구체 코드** (`?error_code=`) — 한국어 문구가 여기에 붙는다 */
  errorCode: string | null;
}

/**
 * 프로필 화면 — 닉네임·사진 수정, 응원 구단, 내 예측, 로그인 수단 연결.
 *
 * 닉네임은 가입 시 랜덤으로 배정되고(축구 테마 조합) 여기서 바꾼다.
 * 프로필 사진은 프로바이더 것을 쓰지 않고 직접 업로드받는다.
 *
 * ⚠ **이 화면은 OAuth 복귀 지점이기도 하다.** `linkIdentity`가 `?code=`를 들고 여기로
 *   돌아온다 → `/sign-in`과 같은 세 가지를 처리한다(nextjs.md): 교환 중 대기 표시, 상한,
 *   프로바이더의 `?error=`. 판정은 `use-link-return`이 갖는다.
 */
export function ProfileView({
  linkPending,
  errorKind,
  errorCode,
}: ProfileViewProps) {
  const user = useSessionStore((s) => s.user);
  const profile = useProfileQuery(user?.id);
  const nickname = useNicknameForm(user?.id, profile.data?.nickname);
  const avatar = useAvatarUpload(user?.id);
  const link = useLinkReturn(linkPending, errorKind, errorCode);
  /** 딜·구단 화면에 다녀오면 보던 자리로 돌아온다(새로 들어온 화면은 맨 위 — 그 훅 주석) */
  const mainRef = useRef<HTMLElement>(null);
  useScrollRestore(mainRef);
  /** 응원 구단 고르는 시트 — 스크롤 영역 밖(프레임 직속)에 렌더해야 해서 열림 상태를 여기서 갖는다 */
  const [clubPickerOpen, setClubPickerOpen] = useState(false);
  /** 홈 화면에 추가하는 방법 시트 — 위와 같은 이유로 여기서 갖는다 */
  const [installGuideOpen, setInstallGuideOpen] = useState(false);

  const header = <SubHeader title="프로필" fallbackHref={ROUTES.transferList} shareable={false} />;
  /**
   * 이 화면은 하단 탭바의 두 목적지 중 하나다 — 탭으로 들어왔는데 탭바가 사라지면
   * 이적시장으로 돌아갈 수단이 뒤로가기뿐이 된다. 상태 분기마다 함께 렌더한다.
   */
  const tabBar = <BottomTabBar />;
  /**
   * 탭바는 떠 있으므로 스크롤 영역 하단을 비운다 — `TabScrollArea`와 같은 계산(72+18+여유).
   * ⚠ `h-full`이 아니라 `flex-1`(+ `lg:min-h-0`) — SubHeader와 형제라 `h-full`이면 프레임이 헤더
   *   높이(71px)만큼 넘친다. 스스로 스크롤하는 것은 `lg`부터다(그 미만은 문서 — `app/layout.tsx`).
   * ⚠ `relative` — 숨은 파일 input의 `sr-only`(position:absolute)가 프레임까지 새지 않게 한다.
   * `lg`부터는 탭바가 없어(데스크톱 상단 바가 대신한다) 바닥 여백을 탭바 몫만큼 걷는다.
   * `lg:[scrollbar-gutter:stable]` — 넘침이 생겼다 사라질 때(스켈레톤 ↔ 내용) 가운데 열이 스크롤바 폭만큼 흔들리지 않게
   * 그 자리를 늘 잡아 둔다(lg 미만은 문서가 같은 자리를 잡는다 — `globals.css`).
   */
  const mainClassName =
    "relative flex-1 pb-[calc(122px+env(safe-area-inset-bottom))] lg:min-h-0 lg:overflow-y-auto lg:pb-12 lg:[scrollbar-gutter:stable]";

  /*
   * ⚠ **로딩을 화면 전체의 조기 반환으로 두지 않는다.**
   *   전에는 `if (profile.isPending) return <스켈레톤>`이라 아래 `LinkedAccounts`가
   *   **마운트조차 되지 않았다** — 두 쿼리는 서로 의존이 없는데 프로필이 끝난 뒤에야 나머지가
   *   출발하는 직렬 워터폴이 됐다(이 화면은 서버 프리페치도 없어 전부 클라이언트 왕복이다).
   *   지금은 프로필 자리만 스켈레톤으로 두고 나머지는 그대로 그려 둘이 동시에 출발한다.
   * ⚠ 아래 두 분기는 그대로 조기 반환이다 — 프로필이 아예 없으면 이 화면에 그릴 것이 없다.
   */

  // 캐시가 있으면 화면을 유지하고 배너로만 알린다(목록·상세와 같은 규약)
  if (profile.error && !profile.data) {
    return (
      <>
        {header}
        <main ref={mainRef} className={mainClassName}>
          {/* EmptyState의 title은 <p>라 이 분기에도 h1을 둔다(정상 분기와 같은 sr-only 제목) */}
          <h1 className="sr-only">프로필</h1>
          <EmptyState
            title="프로필을 불러오지 못했어요"
            description={profile.error.message}
            onRetry={() => profile.refetch()}
          />
          <div className="md:mx-auto md:max-w-[640px]">
            <AccountSection />
          </div>
        </main>
        {tabBar}
      </>
    );
  }

  // ⚠ `isPending`을 함께 본다 — 위 조기 반환이 사라져 로딩 중에도 여기 걸리던 자리다.
  if (!profile.isPending && !profile.data) {
    return (
      <>
        {header}
        <main ref={mainRef} className={mainClassName}>
          <h1 className="sr-only">프로필</h1>
          <EmptyState title="프로필을 찾을 수 없어요" description="로그아웃한 뒤 다시 로그인해 주세요." />
          <div className="md:mx-auto md:max-w-[640px]">
            <AccountSection />
          </div>
        </main>
        {tabBar}
      </>
    );
  }

  return (
    <>
      {header}
      <main ref={mainRef} className={mainClassName}>
        <h1 className="sr-only">프로필</h1>
        {/*
          넓은 화면(768px~)에서는 안쪽을 가운데 열로 모은다. 스크롤 영역(`<main>`)은 화면 전체 폭으로 둔다 —
          `<main>`을 좁히면 열 바깥에서 휠을 굴려도 스크롤되지 않는다. 오류 분기는 `EmptyState`가 이미 가운데 정렬이다.
        */}
        <div className="md:mx-auto md:max-w-[640px]">
          {/* 계정 연결에서 돌아왔다 — 프로바이더가 거부했으면 사유를, 교환 중이면 진행 상태를 알린다 */}
          {link.errorMessage && (
            <p
              className="border-b border-hairline bg-canvas-soft px-5 py-2.5 text-[13px] leading-[1.5] text-crimson"
            >
              {link.errorMessage}
            </p>
          )}
          {!link.errorMessage && link.linking && (
            <p
              className="border-b border-hairline bg-canvas-soft px-5 py-2.5 text-[12px] text-ink-mute"
            >
              계정을 연결하는 중이에요…
            </p>
          )}

          {/* 캐시된 프로필은 그대로 두고 최신화 실패만 알린다 — 재시도 수단까지 `StaleBanner`가 갖는다 */}
          {profile.error && profile.data && (
            <StaleBanner noun="프로필" onRetry={() => profile.refetch()} />
          )}

          {/*
            프로필만 아직 안 왔다 — 실물과 같은 골격의 스켈레톤을 둔다(치수가 다르면 도착 순간 시프트).
            아래 두 섹션은 자기 쿼리를 갖고 이미 출발해 있다.
          */}
          {!profile.data && (
            <>
              <div className="flex flex-col items-center px-5 pt-8">
                <Skeleton className="size-24 rounded-full" />
              </div>
              <div className="flex flex-col gap-3 px-5 pt-8">
                {/* 라벨 + 칸 + 안내 한 줄, 그 아래 저장 버튼 */}
                <Skeleton className="h-[99.5px] w-full" />
                <Skeleton className="h-[45px] w-full" />
              </div>
            </>
          )}

          {profile.data && (
            <>
              {/* 아바타 */}
              <section aria-labelledby="avatar-heading" className="flex flex-col items-center px-5 pt-8">
                <h2 id="avatar-heading" className="sr-only">
                  프로필 사진
                </h2>
                {/* ⚠ flex다 — Avatar가 inline-flex라 블록 래퍼에서는 라인박스 디센더만큼
                    아래에 여백이 붙어, inset-0 오버레이가 원보다 세로로 커진다(카메라 버튼의
                    -bottom-1도 그만큼 아래로 밀린다). */}
                <div className="relative flex">
                  <Avatar
                    label={profile.data.nickname}
                    src={avatarUrl(profile.data.avatarPath)}
                    size={96}
                    className="text-[32px]"
                  />
                  {/* 업로드 중 — 사진 위에 스피너를 얹는다.
                      ⚠ 스크림이 75%인 이유가 규약이다 — 아래에 깔린 것이 사용자가 올린 사진이라
                         밝기를 가정할 수 없다. 순백 사진 기준으로 흰 링과의 대비가 3:1을 넘는
                         지점이 여기다(ink/40이면 1.6:1로 링이 묻힌다).
                      ⚠ prefers-reduced-motion에서는 전역 블록이 회전을 멈춰 정지된 링이 되는데,
                         스크림이 함께 깔려 있어 "지금 처리 중"은 그대로 읽힌다. */}
                  {avatar.isPending && (
                    <span className="absolute inset-0 flex items-center justify-center rounded-full bg-ink/75">
                      <span className="size-7 animate-spin rounded-full border-2 border-canvas/30 border-t-canvas" />
                      <span className="sr-only">프로필 사진 올리는 중</span>
                    </span>
                  )}
                  {/* 자리는 감싸는 요소가 잡는다 — `hit-area`는 다른 position 유틸과 섞지 않는다(styling.md) */}
                  <span className="absolute -bottom-1 -right-1">
                    <button
                      type="button"
                      onClick={avatar.open}
                      disabled={avatar.isPending}
                      aria-label="프로필 사진 바꾸기"
                      className="hit-area flex size-9 items-center justify-center rounded-full border border-hairline-cool bg-canvas text-ink transition-colors duration-150 ease-otb active:bg-ink/[0.08] disabled:opacity-40"
                    >
                      <Icon as={Camera} size={16} />
                    </button>
                  </span>
                </div>
                <input type="file" {...avatar.inputProps} className="sr-only" />
                {/* mt-3 — 아바타 아래 첫 요소의 여백을 그대로 잇는다. mt-2면 원 밖으로 4px
                    돌출한 카메라 버튼과 4px까지 붙는다(실측). */}
                {avatar.error && (
                  <p className="mt-3 text-center text-[13px] text-crimson">{avatar.error.message}</p>
                )}
              </section>

              {/* 닉네임 */}
              <form onSubmit={nickname.onSubmit} className="flex flex-col gap-3 px-5 pt-8">
                <TextField
                  label="닉네임"
                  name="nickname"
                  value={nickname.value}
                  error={nickname.error}
                  hint={`한글·영문·숫자 ${NICKNAME_LIMIT.grapheme}자까지 · 다른 사람과 같을 수 없어요`}
                  onChange={nickname.onChange}
                  // 자판의 글자 고침이 닉네임을 바꾸지 않게 하고, 줄바꿈 자리에 "완료"를 둔다
                  enterKeyHint="done"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                />
                <Button type="submit" block disabled={!nickname.canSave}>
                  {nickname.isPending ? "저장 중…" : "닉네임 저장"}
                </Button>
              </form>
            </>
          )}

          {/* 응원 구단 — 자기 쿼리를 갖고 프로필과 동시에 출발한다 */}
          <FollowedClubs userId={user?.id} onOpenPicker={() => setClubPickerOpen(true)} />

          {/* 관심 딜 — 목록은 보드가 갖는다(`?watch=1` 필터). 여기는 그리로 가는 길만 둔다 */}
          <ProfileSection title="관심 딜" description="관심을 담은 딜을 이적시장에서 모아 봐요.">
            <Link
              href={`${ROUTES.transferList}?watch=1`}
              prefetch={false}
              className={buttonClassName({ variant: "secondary", block: true, className: "relative mt-4" })}
            >
              <Icon as={Bell} size={16} />
              관심 딜 보기
              <LinkPending className="rounded-sm" />
            </Link>
          </ProfileSection>

          {/* 내 예측 — 예측 랭킹의 내 순위와 랭킹 화면의 진입점 */}
          <PredictionSummary userId={user?.id} />

          {/* 로그인 수단 */}
          <LinkedAccounts userId={user?.id} />

          <InstallAppSection onOpenGuide={() => setInstallGuideOpen(true)} />

          <AccountSection />

          {/* 내 정보를 다루는 화면이라 개인정보처리방침으로 가는 길을 둔다(열람·정정·삭제 방법이 거기 있다) */}
          <SiteInfoLinks className="mt-8 px-5" />
        </div>
      </main>
      {tabBar}

      {/* ⚠ `<main>` **밖**이다 — `Sheet`가 `absolute`라 스크롤 영역 안에 두면 스크롤한 만큼 화면 밖에 뜬다 */}
      <ClubPickerSheet
        open={clubPickerOpen}
        onClose={() => setClubPickerOpen(false)}
        userId={user?.id}
      />
      <InstallGuideSheet open={installGuideOpen} onClose={() => setInstallGuideOpen(false)} />
    </>
  );
}
