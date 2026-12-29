"use client";

import { useMutation, useQueryClient, type InfiniteData, type QueryKey } from "@tanstack/react-query";
import { SIGN_IN_REQUIRED_MESSAGE, requireBrowserSupabase, toWriteErrorMessage } from "@/shared/api";
import { hasPendingMutation, track, useToast } from "@/shared/lib";
import { useSessionStore } from "@/entities/session";
import { transferKeys, type TransferDeal, type TransferDealListItem } from "@/entities/transfer";

interface ToggleWatchVariables {
  dealId: number;
  /** 지금 관심 상태 — `true`면 빼고(delete), `false`면 담는다(insert) */
  watched: boolean;
}

/** 보드의 딜 목록 캐시 — 장으로 나뉜 모양이다(`useBoardDealsQuery`) */
type BoardDealPages = InfiniteData<TransferDealListItem[], number>;

/**
 * 롤백용 스냅샷 — 목록은 범위·유저·조건 조합마다, 상세는 유저마다 키가 달라 **여러 개**다. 전부 담는다.
 * (그래서 setQueryData가 아니라 setQueriesData를 쓴다)
 * `isWatched`를 담은 캐시는 모양이 셋이다 — 딜 배열(`transferKeys.lists()` 아래: 구단 화면·머리의 소식·내 소식·내가 담은 딜) ·
 * 장으로 나뉜 딜(`transferKeys.boardDealsAll()` 아래: 보드의 목록) · 딜 한 건(상세).
 */
interface WatchSnapshot {
  lists: [QueryKey, TransferDealListItem[] | undefined][];
  boards: [QueryKey, BoardDealPages | undefined][];
  details: [QueryKey, TransferDeal | null | undefined][];
}

/**
 * 목표 관심 상태를 입힌 사본(멱등) — 목록 항목·상세 모두 같은 필드(`isWatched`)를 쓴다.
 * ⚠ 뒤집지 않는다 — 같은 tick의 두 클릭은 둘 다 "담기"로 나가는데 뒤집으면 캐시만 두 번 뒤집혀 "안 담김"이 되고,
 *   목록 캐시는 stale 표시뿐이라 다음 마운트까지 거짓으로 남는다.
 */
function withWatched<T extends Pick<TransferDeal, "id" | "isWatched">>(deal: T, dealId: number, watched: boolean): T {
  if (deal.id !== dealId) return deal;
  return deal.isWatched === watched ? deal : { ...deal, isWatched: watched };
}

/**
 * 관심 토글 — `transfer_deal_watch`에 행 하나를 만들거나 지운다.
 *
 * ⚠ **RPC가 없다.** 카운터가 없어 지킬 불변조건이 행 하나뿐이고, 그 행은 `(user_id, deal_id)`
 *   기본키가 이미 하나로 묶는다(insert/delete 직접).
 * ⚠ **`if (!user) throw`는 이중 방어다.** 실제 차단은 RLS(`insert_own`·`delete_own`,
 *   `to authenticated`)가 한다. 비로그인은 `WatchToggle`이 로그인 안내로 보낸다.
 * ⚠ 이미 담긴 딜을 다시 담는 것(23505)은 **성공으로 흡수한다** — 목표 상태에 이미 도달했으므로
 *   멱등이 맞다. 그대로 흘리면 `toDbErrorMessage`가 닉네임 문구("이미 사용 중인 값이에요.")로
 *   접어 엉뚱한 말이 나간다(`api-and-db.md`의 "설명과 흡수" 표).
 *
 * 낙관적 업데이트: onMutate(취소+스냅샷) → onError(롤백) → onSettled(재동기화).
 * ⚠ **목록은 `refetchType: "none"`** — `onMutate`가 이미 정답(`isWatched`)을 그려 놨는데 활성
 *   리페치를 걸면 토글 한 번에 받아 둔 장 전부가 앞에서부터 다시 나간다(보드의 목록은 장으로 나뉜 조회다). stale로만 찍어 두면 다음
 *   마운트(뒤로가기·탭 전환)에 최신화된다. 상세는 한 건이라 즉시 리페치한다.
 * ⚠ **구성원이 바뀌는 캐시만 곧바로 다시 받는다** — 관심 필터가 켜진 보드의 목록·건수, 내가 담은 딜(왼쪽 레일), 내 소식(머리의 소식).
 *   낙관적 값은 "이 딜이 담겼는가"만 고치고 그 목록에 딜을 넣거나 빼지 못한다(뺀 딜은 읽는 쪽이 `isWatched`로 거른다).
 *   ⚠ 키의 가지가 그렇게 나뉘어 있다(`transferKeys`의 `"watched"`·`"mine"` 조각) — 새 캐시를 더할 때 구성원이 관심에 걸리면 그 가지에 둔다.
 * ⚠ **같은 딜의 요청이 끝나기 전에는 다시 보내지 않는다**(`hasPendingMutation` — 조기 반환). 그래서 맨 `mutate`를 내보내지
 *   않고 가드를 거친 함수 하나만 돌려준다(`code-quality.md` "훅이 감춘 것은 다시 새어 나오면 안 된다").
 * ⚠ 무효화 Promise를 **반환하지 않는다** — 반환하면 리페치가 끝날 때까지 pending이 유지되어, 화면은 이미 정답을
 *   보여주는데 가드가 그만큼 더 오래 잠긴다(`mutations.md` 표). 잠기는 것은 요청 하나가 오가는 동안뿐이다.
 * ⚠ 성공 토스트는 **여기**(훅의 `onSuccess`)가 낸다 — 호출부마다 기억해야 하는 문구는 방어가 아니다.
 */
export function useToggleTransferWatch() {
  const queryClient = useQueryClient();
  const user = useSessionStore((s) => s.user);
  const toast = useToast();

  // 결과값은 "행이 실제로 바뀌었는가"다 — 이미 담긴 딜을 또 담은 요청(23505 흡수)은 성공이지만 바뀐 것이 없다
  const { mutate } = useMutation<boolean, Error, ToggleWatchVariables, WatchSnapshot>({
    mutationKey: transferKeys.watchMutation(),
    mutationFn: async ({ dealId, watched }) => {
      const supabase = await requireBrowserSupabase();
      if (!user) throw new Error(SIGN_IN_REQUIRED_MESSAGE);

      if (watched) {
        const { data, error } = await supabase
          .from("transfer_deal_watch")
          .delete()
          .eq("user_id", user.id)
          .eq("deal_id", dealId)
          .select("deal_id");
        // ⚠ RLS 위반은 에러가 아니라 0행이다 — 다만 여기서는 "이미 빠져 있음"도 목표 상태라
        //   0행을 실패로 승격하지 않는다(멱등).
        if (error) {
          console.error("[transfer-watch] 관심 해제 실패:", error);
          throw new Error(await toWriteErrorMessage(supabase, error));
        }
        // 실제로 뺀 행이 있을 때만 "바뀌었다"다 — 이미 빠진 딜을 또 뺀 요청을 분석이 세지 않게
        return data.length > 0;
      }

      const { error } = await supabase
        .from("transfer_deal_watch")
        .insert({ user_id: user.id, deal_id: dealId });
      if (error && error.code !== "23505") {
        console.error("[transfer-watch] 관심 등록 실패:", error);
        throw new Error(await toWriteErrorMessage(supabase, error));
      }
      return !error;
    },

    onMutate: async ({ dealId, watched }) => {
      // 진행 중인 리페치가 낙관적 값을 덮어쓰지 못하게 먼저 취소한다.
      // ⚠ `isWatched`를 담은 캐시(딜 배열·보드의 목록·상세)만 취소한다 — `transferKeys.all`로 넓히면 관심과 무관한 조회
      //   (보도 타임라인·구단 목록·응원 구단·보드의 건수와 칩)까지 되돌려, 처음 받던 중이던 조회가 데이터 없이 멈춘다.
      await Promise.all([
        queryClient.cancelQueries({ queryKey: transferKeys.lists() }),
        queryClient.cancelQueries({ queryKey: transferKeys.boardDealsAll() }),
        queryClient.cancelQueries({ queryKey: transferKeys.details() }),
      ]);

      const snapshot: WatchSnapshot = {
        lists: queryClient.getQueriesData<TransferDealListItem[]>({
          queryKey: transferKeys.lists(),
        }),
        boards: queryClient.getQueriesData<BoardDealPages>({
          queryKey: transferKeys.boardDealsAll(),
        }),
        details: queryClient.getQueriesData<TransferDeal | null>({
          queryKey: transferKeys.details(),
        }),
      };

      // setQueryData가 아니라 setQueriesData(복수형) — 캐시가 여러 키에 존재할 수 있다
      queryClient.setQueriesData<TransferDealListItem[]>({ queryKey: transferKeys.lists() }, (old) =>
        old ? old.map((deal) => withWatched(deal, dealId, !watched)) : old,
      );
      // 보드의 목록은 장으로 나뉘어 있다 — 장의 수·순서(`pageParams`)는 그대로 두고 딜만 고친다
      queryClient.setQueriesData<BoardDealPages>({ queryKey: transferKeys.boardDealsAll() }, (old) =>
        old ? { ...old, pages: old.pages.map((page) => page.map((deal) => withWatched(deal, dealId, !watched))) } : old,
      );
      queryClient.setQueriesData<TransferDeal | null>({ queryKey: transferKeys.details() }, (old) =>
        old ? withWatched(old, dealId, !watched) : old,
      );

      return snapshot;
    },

    onSuccess: (changed, { dealId, watched }) => {
      toast(watched ? "관심 목록에서 뺐어요" : "관심 목록에 담았어요");
      // `watched`는 누르기 전 상태다 — 이벤트에는 누른 뒤의 상태를 싣는다.
      // 바뀐 것이 없는 요청은 세지 않는다 — 같은 tick에 겹친 클릭이 전부 "담기"로 나가 한 번의 담기가 여러 번 집계된다
      if (changed) track("watch_toggle", { deal_id: dealId, watched: !watched });
    },

    onError: (error, _vars, snapshot) => {
      snapshot?.lists.forEach(([key, value]) => queryClient.setQueryData(key, value));
      snapshot?.boards.forEach(([key, value]) => queryClient.setQueryData(key, value));
      snapshot?.details.forEach(([key, value]) => queryClient.setQueryData(key, value));
      // 롤백은 버튼을 조용히 되돌릴 뿐이라, 알리지 않으면 **눌린 적이 없는 것처럼 보인다** →
      // 앱의 유일한 알림 채널로 보낸다(`code-quality.md` — 뮤테이션 실패는 `onError`에서 토스트)
      toast(error.message);
    },

    onSettled: () => {
      // 낙관적 값이 정답인 캐시는 stale 표시만 한다
      queryClient.invalidateQueries({ queryKey: transferKeys.lists(), refetchType: "none" });
      queryClient.invalidateQueries({ queryKey: transferKeys.boardDealsAll(), refetchType: "none" });
      // 구성원이 바뀌는 캐시는 지금 보고 있으면 곧바로 다시 받는다(위 주석)
      queryClient.invalidateQueries({ queryKey: transferKeys.watchedDealsAll() });
      queryClient.invalidateQueries({ queryKey: transferKeys.myDealsAll() });
      queryClient.invalidateQueries({ queryKey: transferKeys.boardWatchedDealsAll() });
      queryClient.invalidateQueries({ queryKey: transferKeys.boardWatchedStatsAll() });
      queryClient.invalidateQueries({ queryKey: transferKeys.details() });
    },
  });

  return (variables: ToggleWatchVariables) => {
    const sameDeal = (pending: unknown) => (pending as ToggleWatchVariables | undefined)?.dealId === variables.dealId;
    if (hasPendingMutation(queryClient, transferKeys.watchMutation(), sameDeal)) return;
    mutate(variables);
  };
}
