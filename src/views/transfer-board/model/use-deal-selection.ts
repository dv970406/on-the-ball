"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { LG_MEDIA_QUERY, ROUTES } from "@/shared/config";
import { parsePostId, serverUpdatedAt } from "@/shared/lib";
import { type TransferDeal, type TransferDealListItem, useTransferDealQuery } from "@/entities/transfer";
import { type BoardQuery, boardDealHref, boardHref, dealIdOfBoardPath } from "../lib/board-href";
import { navigateBoard } from "./use-board-filters";

interface UseDealSelectionArgs {
  /** 화면의 목록(받은 장까지, 화면 순서) — 기본 선택이 이 목록의 첫 딜이다 */
  deals: readonly TransferDealListItem[] | undefined;
  /**
   * 딜을 찾을 곳 — 받아 둔 목록(화면에서 가린 행 포함)과 목록 밖에서 고를 수 있는 딜(머리의 소식 카드·왼쪽 레일의 관심 딜).
   * 주소의 딜이 여기 있으면 조회 없이 그 딜이 열린다. 없으면 한 건을 따로 받는다(아래 `useTransferDealQuery`).
   * ⚠ 호출부가 메모해 넘긴다 — 렌더마다 새 배열이면 딜을 매번 다시 찾는다.
   */
  pool: readonly (readonly TransferDealListItem[] | undefined)[];
  /**
   * 머리의 소식 첫 카드 — 필터도 검색도 없는 보드에서는 이것이 화면 순서상 첫 딜이다. 필터가 걸리면 `null`을 넘긴다
   * (소식은 필터 밖이라, 구단을 고른 보드의 판이 그 구단과 무관한 딜을 열게 된다).
   */
  lead: TransferDealListItem | null;
  /** 주소의 고른 딜(상세 경로 또는 `?deal=`) — `useBoardFilters`가 `parsePostId`로 읽은 값 */
  requested: number | null;
  /** 지금 필터 — 필터가 그대로인 동안만 보고 있던 딜을 붙든다 */
  query: BoardQuery;
  /** 이름 검색 — 주소 밖의 필터라 `query`와 따로 받는다. 바뀌면 필터가 바뀐 것과 같다 */
  search: string;
  /** 2분할이 실제로 서 있는가 — 주소 정리(아래 effect)와 한 건 조회가 이 값으로 갈린다 */
  enabled: boolean;
  /** 조건을 바꿔 새 목록을 받는 중인가(화면의 목록은 이전 조건의 것이다) — 그동안은 보던 딜을 그대로 둔다 */
  settling: boolean;
  /** 보드의 쿼리 스코프 — 한 건 조회의 키가 상세 화면과 같아야 관심 토글의 낙관적 갱신이 닿는다 */
  userId: string | undefined;
  /**
   * 서버가 받아 둔 주소의 딜(`?deal=<id>`) — 목록의 첫 장에 없어도 판의 머리가 서버 HTML에 실리게 한다.
   * ⚠ 서버가 **같은 사용자**로 읽은 것만 넘긴다(관심 표시가 실려 있다). 없는 딜이면 `value`가 `null`이다.
   */
  prefetched?: { id: number; value: TransferDeal | null };
  /** 서버가 그 딜을 읽은 시각 */
  serverNowMs?: number;
}

/**
 * 쿼리에서 `deal` 파라미터만 걷은 것(`?…` 또는 빈 문자열) — 다른 파라미터는 **원래 표기 그대로** 둔다(`URLSearchParams`로 다시
 * 쓰면 공백이 `+`가 되어 `boardHref`가 만드는 표기와 갈린다).
 */
function withoutDealParam(search: string) {
  const rest = search
    .replace(/^\?/, "")
    .split("&")
    .filter((part) => part !== "" && part !== "deal" && !part.startsWith("deal="));
  return rest.length === 0 ? "" : `?${rest.join("&")}`;
}

/**
 * 보드의 첫 마운트를 이 문서에서 이미 봤는가 — **문서당 한 번**이다(모듈 스코프). 좁은 화면의 `?deal=` 진입(아래)은 공유 링크로
 * 문서를 처음 연 경우만 상세로 보낸다 — 창을 좁혀 생긴 `?deal=`로 화면 안에서 다시 돌아온 보드까지 상세로 튕기지 않게.
 */
let firstBoardMountSeen = false;

/** 지금 판에 열린 딜과 그때의 필터(주소 표기)·검색어 — 필터가 같은 동안만 그 딜을 붙든다 */
interface Held {
  id: number;
  board: string;
  search: string;
  /** 마지막으로 그린 그 딜 — 목록에서 빠진 뒤 한 건을 다시 받는 동안 판을 비우지 않는다 */
  deal: TransferDeal;
}

/**
 * 목록·상세 2분할(lg+)의 **고른 딜**. 상태는 주소가 소유한다 — 고르면 주소가 **그 딜의 상세 경로**(`/transfers/<id>` + 필터 —
 * `boardDealHref`)가 된다. 주소창을 복사해 공유하면 받는 사람이 그 딜의 상세를 받고, 새로고침하면 상세가 뜬다.
 *
 * - 주소에 딜이 없거나 없는 딜이면 **화면 순서상 첫 딜**(필터 없는 보드는 머리의 소식 첫 카드 — `lead`)을 고른 것으로 본다. 이때 주소는 바꾸지 않는다
 *   (기본값에 파라미터를 붙이지 않는 필터 규약과 같다).
 * - 고르면 `replace`로 주소만 바꾼다 — 행을 훑을 때마다 뒤로가기 기록이 쌓이지 않게. 서버를 부르지 않는다(`navigateBoard` —
 *   Next가 `replaceState`의 경로 변경도 라우터에 반영하고, 화면은 보드 그대로다).
 * - **목록은 한 장씩 받으므로 고른 딜이 받아 둔 목록에 없을 수 있다**(공유 링크·로그인 복귀의 `?deal=`, 목록이 다시 받아지며 밀려난 딜).
 *   받아 둔 곳(`pool`)에서 먼저 찾고, 없으면 그 한 건을 받는다(`useTransferDealQuery` — 상세 화면과 같은 키라 관심 토글이 함께 닿는다).
 *   받는 동안 `pending`이다 — 판은 다른 딜로 넘어가지 않고 기다린다.
 * ⚠ 필터 링크(`boardHref`의 기본 인자)는 `deal`을 싣지 않는다 — 필터를 바꾸면 선택이 풀리고 기본값으로 간다.
 * ⚠ **보고 있던 딜은 필터가 그대로인 동안 붙든다**(`held`). 주소에 딜이 없을 때 기본 선택은 목록 첫 딜이라, 관심 필터에서 판의
 *   "빼기"를 누르면 낙관적 갱신이 그 딜을 목록에서 빼는 순간 판이 **다음 딜로 넘어갔다** — 방금 누른 버튼이 다른 딜의 것이 된다.
 *   그래서 지금 열린 딜은 목록에서 빠져도 계속 연다(받아 둔 곳에서 찾고, 거기서도 사라지면 한 건을 받는다). 필터(구간·리그·정렬·구단·관심·형태·검색)를 바꾸면
 *   놓는다 — 새 목록의 첫 딜로 간다. 검색어를 **다 지운 것만은 예외다** — 찾아서 보던 딜을 그대로 둔다. 판단 근거가 렌더마다 바뀌는 값이라 렌더 중에 갱신한다(이전 렌더의 값을 기억하는 React
 *   권장 형태 — effect로 맞추면 한 프레임 다음 딜이 그려진다).
 * ⚠ **필터를 바꿔 새 목록을 받는 동안(`settling`)에는 보던 딜을 그대로 둔다** — 그 사이 화면의 목록은 이전 조건의 것이라, 곧바로 놓으면
 *   판이 이전 목록의 첫 딜로 갔다가 새 목록이 오면 그 첫 딜로 또 넘어간다(두 번 바뀐다). 새 목록이 오면 그때 놓는다.
 * ⚠ 주소 정리(아래 effect — `replace`라 기록이 쌓이지 않고 필터 파라미터는 원래 표기 그대로 둔다):
 *   - 2분할 폭에서 `?deal=`(로그인 복귀 주소·옛 공유 링크)이 판이 연 딜이면 **상세 경로로 옮겨 적는다** — 주소의 표기를 하나로 둔다.
 *   - **판이 열지 못하는 값은 걷는다**(2분할 폭) — 없는 id(`999999`)·형식이 틀린 값(`abc`·`1e3`·`0246`·`-1` — `parsePostId`가
 *     거부한다)이면 판은 첫 딜로 폴백하는데, 주소가 그대로면 그 주소를 공유받은 사람이 다른 딜을 본다.
 *     ⚠ **없는 딜로 확인된 것만 걷는다** — 한 건을 받는 중이거나 받다 실패했으면(네트워크) 주소를 그대로 둔다.
 *   - 좁은 폭에서 상세 경로가 남아 있으면(창을 좁혔다) **보드 주소의 `?deal=`로 옮겨 적는다** — 그 폭에는 판이 없어 상세 경로는
 *     화면과 다른 것을 가리키고 탭바도 그려지지 않는다. 고른 딜은 `?deal=`로 남겨 다시 넓히면 상세 경로로 돌아온다.
 *   ⚠ 상세 경로의 보드는 하이드레이션으로 뜨는 일이 없다(그 주소를 새로 열면 상세 page가 뜬다) — 그래서 하이드레이션 첫 렌더의
 *     `enabled` = `false`가 상세 경로를 되돌리지 않는다. 화면 안 이동·뒤로가기로 마운트될 때는 첫 렌더부터 실제 폭이다.
 */
export function useDealSelection({
  deals,
  pool,
  lead,
  requested,
  query,
  search,
  enabled,
  settling,
  userId,
  prefetched,
  serverNowMs,
}: UseDealSelectionArgs) {
  // 필터 전체의 주소 표기 — 새 필터가 생겨도 여기서 빠뜨릴 수 없다(`boardHref`가 빠짐없이 싣는다). 검색어만 주소 밖이라 따로 견준다
  const board = boardHref(query);
  const [held, setHeld] = useState<Held | null>(null);

  const sameBoard = held !== null && held.board === board && (search === "" || held.search === search);
  // 새 목록을 기다리는 동안의 붙들기 — 필터는 이미 바뀌었지만 놓는 것은 새 목록이 온 뒤다(그때까지 `held`도 고치지 않는다)
  const waiting = held !== null && !sameBoard && settling && requested === null;
  // 열어야 할 딜 — 주소가 먼저이고, 주소에 없으면 붙들고 있던 딜이다
  const wantedId = requested ?? (held !== null && (sameBoard || waiting) ? held.id : null);
  const local = useMemo(() => {
    if (wantedId === null) return undefined;
    return pool.flatMap((list) => list ?? []).find((deal) => deal.id === wantedId);
  }, [pool, wantedId]);

  /**
   * 받아 둔 곳에 없는 딜 한 건 — 판이 실제로 서 있을 때만 받는다(좁은 화면의 가려진 판은 조회를 내지 않는다).
   * 서버가 받아 둔 값(`prefetched`)이 있으면 조회 없이 캐시에서 읽힌다(꺼져 있어도 초깃값은 앉는다).
   */
  const remote = useTransferDealQuery({
    dealId: wantedId ?? 0,
    userId,
    enabled: enabled && wantedId !== null && local === undefined,
    initialData: prefetched !== undefined && prefetched.id === wantedId ? prefetched.value : undefined,
    initialDataUpdatedAt: serverUpdatedAt(serverNowMs),
  });
  const wanted: TransferDeal | undefined = local ?? remote.data ?? undefined;
  // 없는 딜로 **확인됐다** — 한 건 조회가 빈 값으로 답했다(받는 중·실패와 가른다)
  const missing = wantedId !== null && local === undefined && remote.data === null;
  // 그 딜을 받는 중이다 — 판이 다른 딜로 넘어가지 않고 기다린다
  const pending = wantedId !== null && wanted === undefined && remote.isLoading;

  const selectedDeal = useMemo<TransferDeal | null>(() => {
    if (wanted) return wanted;
    // 붙들고 있던 딜을 다시 받거나 새 목록을 기다리는 동안은 마지막으로 그린 값을 둔다(판이 비었다 차지 않게)
    if ((pending || waiting) && held !== null && held.id === wantedId) return held.deal;
    // 주소의 새 딜을 받는 동안은 비워 둔다
    if (pending) return null;
    return lead ?? deals?.[0] ?? null;
  }, [wanted, pending, waiting, held, wantedId, lead, deals]);

  const nextId = selectedDeal?.id ?? null;
  const heldStale =
    selectedDeal === null
      ? held !== null && !pending
      : held?.id !== nextId || held.board !== board || held.search !== search || held.deal !== selectedDeal;
  if (heldStale && !waiting) {
    setHeld(selectedDeal === null ? null : { id: selectedDeal.id, board, search, deal: selectedDeal });
  }

  // 주소 정리 — 주소(외부 시스템)를 맞추는 일이라 effect다
  const requestedOpen = requested !== null && wanted?.id === requested;
  const requestedMissing = requested !== null && missing;
  useEffect(() => {
    const { pathname, search } = window.location;
    const pathDeal = dealIdOfBoardPath(pathname);
    if (pathDeal === null && !/(^\?|&)deal(=|&|$)/.test(search)) return;
    if (!enabled) {
      if (pathDeal !== null) {
        const rest = withoutDealParam(search);
        navigateBoard(`${ROUTES.transferList}${rest === "" ? "?" : `${rest}&`}deal=${pathDeal}`, "replace");
      }
      return;
    }
    const rest = withoutDealParam(search);
    if (requested !== null) {
      if (requestedOpen) {
        if (pathDeal === null) navigateBoard(`${ROUTES.transfer(requested)}${rest}`, "replace");
        return;
      }
      // 받는 중이거나 받지 못했다 — 없는 딜로 확인된 것만 걷는다
      if (!requestedMissing) return;
    }
    navigateBoard(`${ROUTES.transferList}${rest}`, "replace");
  }, [enabled, requested, requestedOpen, requestedMissing]);

  /*
   * 좁은 화면에서 `?deal=`로 **문서를 처음 열면** 그 딜의 상세로 보낸다 — 그 폭에는 판이 없어 보드에 두면 링크가 가리킨 딜이
   * 화면 어디에도 없다(공유 카드는 그 딜을 보여 줬다). 공유 링크를 받는 사람은 대개 모바일이다.
   * ⚠ 폭은 `enabled`가 아니라 **지금 `matchMedia`** 로 본다 — 하이드레이션 첫 렌더의 `enabled`는 넓은 화면에서도 `false`다.
   * ⚠ `replace`다 — 들어온 보드 주소를 기록에 남기면 뒤로가기가 다시 이 보드로 와 상세로 튕긴다.
   */
  const router = useRouter();
  useEffect(() => {
    if (firstBoardMountSeen) return;
    firstBoardMountSeen = true;
    if (window.matchMedia(LG_MEDIA_QUERY).matches) return;
    const id = parsePostId(new URLSearchParams(window.location.search).get("deal") ?? "");
    if (id !== null) router.replace(ROUTES.transfer(id));
  }, [router]);

  const select = useCallback(
    (id: number) => navigateBoard(boardDealHref(id, query), "replace"),
    [query],
  );

  // 화면의 선택 표시·J/K의 기준 — 모바일에는 "고른 딜"이라는 상태가 없다
  const selectedId = enabled ? (selectedDeal?.id ?? null) : null;
  // 왼쪽 레일에는 **관심 딜을 골랐을 때만** 고른 id를 내린다 — 레일이 표시하는 것은 관심 딜 목록 안의 선택뿐이라, 그 밖의 딜을
  // 고를 때마다 바뀌는 값을 넘기면 메모된 레일이 J/K마다 다시 그려진다
  const railSelectedId = selectedId !== null && selectedDeal?.isWatched ? selectedId : null;

  return { selectedDeal, pending, selectedId, railSelectedId, select };
}
