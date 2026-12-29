"use client";

import { Check, Plus } from "lucide-react";
import { useQueryScope } from "@/entities/session";
import { type TransferClub, useFollowedClubsQuery } from "@/entities/transfer";
import { cn, serverUpdatedAt } from "@/shared/lib";
import { Icon, buttonClassName } from "@/shared/ui";
import { useToggleClubFollow } from "../model/use-toggle-club-follow";

interface ClubFollowButtonProps {
  club: TransferClub;
  /** 서버가 읽은 내 응원 구단 — 첫 프레임부터 제 상태를 그린다(안 주면 이미 담은 사용자에게 "담기"가 먼저 보인다) */
  initialFollowedClubs?: TransferClub[];
  /** 서버가 본 사용자 — 응원 구단의 쿼리 키가 사용자로 스코프된다 */
  initialUserId?: string;
  /** 서버가 데이터를 읽은 시각 — 뒤로가기가 되살린 옛 페이로드를 stale로 보게 한다 */
  serverNowMs?: number;
  /** 비로그인이 눌렀다 — 안내(`SignInDialog`)는 뷰가 프레임 직속 자리에 한 벌 갖는다 */
  onSignInRequired: () => void;
  className?: string;
}

/**
 * 구단 하나의 응원 토글과 그 안내 한 줄 — 구단 화면의 머리에 놓인다. 여러 구단을 고르는 시트는 `views/profile`이다(같은 훅·같은 캐시).
 *
 * ⚠ 세션 `status`를 3분기한다(`WatchToggle`과 같다) — `loading`에 안내를 띄우면 복원 중인 로그인 사용자가 안내를 본다.
 * ⚠ 내 응원 구단을 받기 전에는 누를 수 없다 — 지금 상태를 모른 채 토글하면 이미 고른 구단을 또 고른다. 받지 못하면 그리지 않는다
 *   (곁다리라 화면을 가리지 않는다 — 프로필이 같은 목록의 실패를 알린다).
 * ⚠ 안내는 담으면 실제로 되는 일만 말한다 — 보드 머리의 "내 소식"이 응원 구단이 걸린 딜을 모은다(`pickMyDeals`). 버튼을
 *   그리지 않을 때 문구만 남지 않게 한 덩어리로 둔다.
 * ⚠ 에메랄드를 쓰지 않는다(`secondary`) — 고른 상태는 체크 아이콘과 글자("응원 중")가 진다.
 * ⚠ 글자가 상태를 말하므로 `aria-pressed`를 달지 않는다 — 글자와 눌림이 함께 바뀌면 "빼기, 눌림"처럼 뜻이 뒤집혀 읽힌다.
 */
export function ClubFollowButton({
  club,
  initialFollowedClubs,
  initialUserId,
  serverNowMs,
  onSignInRequired,
  className,
}: ClubFollowButtonProps) {
  const { status, userId, ownsPrefetch } = useQueryScope(initialUserId);
  const follows = useFollowedClubsQuery({
    userId,
    enabled: initialFollowedClubs !== undefined || status !== "loading",
    initialData: ownsPrefetch ? initialFollowedClubs : undefined,
    initialDataUpdatedAt: serverUpdatedAt(serverNowMs),
  });
  const toggle = useToggleClubFollow();

  if (follows.error && !follows.data) return null;

  const following = follows.data?.some((c) => c.code === club.code) ?? false;
  const waiting = status === "loading" || (status === "authenticated" && follows.data === undefined);
  const handleClick = () => {
    if (status === "guest") return onSignInRequired();
    if (userId) toggle.mutate({ club, following, userId });
  };

  return (
    <div className={cn("flex flex-wrap items-center gap-x-3 gap-y-1.5", className)}>
      <button
        type="button"
        disabled={waiting}
        onClick={handleClick}
        className={buttonClassName({ variant: "secondary", size: "sm", disabled: waiting })}
      >
        <Icon as={following ? Check : Plus} size={14} />
        {following ? "응원 중" : "응원 구단에 담기"}
        {following && <span className="sr-only">(누르면 응원 구단에서 빼기)</span>}
        {status === "guest" && <span className="sr-only">(로그인 필요)</span>}
      </button>
      <p className="break-keep text-[12px] text-ink-mute">응원하면 이 구단의 새 소식이 이적시장 ‘내 소식’에 올라와요.</p>
    </div>
  );
}
