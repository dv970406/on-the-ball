"use client";

import { useEffect, useRef } from "react";
import { type TransferClub, useFollowedClubsQuery, useTransferClubListQuery } from "@/entities/transfer";
import { useToggleClubFollow } from "@/features/follow-club";
import { EmptyState, Sheet, Skeleton, StaleBanner } from "@/shared/ui";
import { ClubPickerList } from "./club-picker-list";

interface ClubPickerSheetProps {
  open: boolean;
  onClose: () => void;
  userId: string | undefined;
}

/**
 * 응원 구단 고르는 시트 — 줄을 누르면 고르거나 푼다. 조회와 쓰기는 여기, 찾기·리그별 목록은 `ClubPickerList`가 갖는다.
 *
 * ⚠ **여러 개를 고르는 시트라 누른다고 닫히지 않는다.** 닫기는 스크림·Escape·그래버다(`Sheet`).
 * ⚠ 구단 목록은 **열릴 때** 받는다(`enabled: open`) — 프로필을 여는 사람 대부분은 이 시트를 열지 않는다.
 *   구단 표는 파생이 채우는 운영 데이터라 한 번 받으면 세션 동안 다시 받지 않는다(그 훅의 staleTime).
 * ⚠ 두 조회가 **모두** 와야 줄을 그린다 — 내 응원 구단을 모르는 채로 줄을 누르면 "지금 상태"를 틀리게 넘긴다.
 * ⚠ 같은 구단의 요청이 끝나기 전의 탭은 `toggle`이 보내지 않는다(`useToggleClubFollow`의 가드 — 그때 `false`를 돌려준다).
 * ⚠ **"지금 상태"를 prop만으로 판정하지 않는다.** 낙관적 갱신은 캐시를 곧바로 고치지만 이 컴포넌트의 값은 다음 렌더에야
 *   바뀌어, 요청이 끝난 직후 그 렌더보다 먼저 들어온 탭은 옛 값을 읽고 같은 방향 요청을 또 보낸다(`mutations.md`).
 *   마지막으로 요청한 상태를 ref에 동기로 적어 두고, 캐시가 따라오면 비운다.
 */
export function ClubPickerSheet({ open, onClose, userId }: ClubPickerSheetProps) {
  const clubs = useTransferClubListQuery({ enabled: open });
  const follows = useFollowedClubsQuery({ userId });
  const toggle = useToggleClubFollow();

  const followed = new Set((follows.data ?? []).map((club) => club.code));

  /** 구단 코드 → 방금 요청한 상태(고름 true · 풂 false). 캐시가 그 상태가 되면 지운다 */
  const requested = useRef(new Map<string, boolean>());
  useEffect(() => {
    const codes = new Set((follows.data ?? []).map((club) => club.code));
    for (const [code, state] of requested.current) {
      if (codes.has(code) === state) requested.current.delete(code);
    }
  }, [follows.data]);

  const handleToggle = (club: TransferClub, selected: boolean) => {
    if (!userId) return;
    const current = requested.current.get(club.code) ?? selected;
    // 보내지 않았으면(같은 구단의 요청이 아직 끝나지 않았다) 적어 두지 않는다 — 적으면 캐시가 따라오지 않아 다음 판정이 어긋난다
    if (toggle({ club, following: current, userId })) requested.current.set(club.code, !current);
  };
  const error = clubs.error ?? follows.error;
  const retry = () => Promise.all([clubs.refetch(), follows.refetch()]);
  const ready = clubs.data !== undefined && follows.data !== undefined;

  return (
    <Sheet open={open} onClose={onClose} label="응원 구단 고르기">
      {!ready && !error && (
        // 목록과 같은 높이로 잡아 둔다 — 받는 순간 시트가 자라지 않는다(`ClubPickerList`의 최소 높이)
        <div aria-hidden className="flex min-h-[calc(85dvh-60px)] flex-col gap-2 px-5 py-2">
          <Skeleton className="h-4 w-20" />
          <Skeleton className="h-11 w-full" />
          <Skeleton className="h-11 w-full" />
          <Skeleton className="h-11 w-full" />
          <Skeleton className="h-11 w-full" />
        </div>
      )}

      {!ready && error && (
        <EmptyState
          title="구단 목록을 불러오지 못했어요"
          description={error.message}
          onRetry={retry}
        />
      )}

      {/* 받아 둔 목록은 그대로 두고 최신화 실패만 알린다(data-and-state.md) */}
      {ready && error && (
        <div className="px-5 pb-1">
          <StaleBanner noun="구단 목록" onRetry={retry} />
        </div>
      )}

      {/* 구단 표가 아직 채워지지 않았다(딜 파생이 구단을 쓴다) — 빈 시트로 두면 고장으로 읽힌다 */}
      {ready && clubs.data.length === 0 && (
        <p className="px-5 py-6 text-center text-[13px] leading-[1.6] text-ink-mute">
          고를 수 있는 구단이 아직 없어요.
        </p>
      )}

      {ready && clubs.data.length > 0 && (
        <ClubPickerList clubs={clubs.data} followed={followed} onToggle={handleToggle} />
      )}
    </Sheet>
  );
}
