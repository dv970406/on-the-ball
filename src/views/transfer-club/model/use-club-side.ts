"use client";

import { useSearchParams } from "next/navigation";
import { replaceAddress } from "@/shared/lib";

/** 고른 구역을 싣는 쿼리 이름 — `/transfers/club/arsenal?side=out` */
const SIDE_PARAM = "side";

/**
 * 구단 화면에서 고른 구역(영입 · 방출 · 임대로 뛰는 선수) — **주소가 소유한다**(`?side=out`). 딜을 열었다 돌아오거나 새로 고쳐도 보던
 * 구역이 남는다.
 *
 * ⚠ 구역을 바꾸는 것은 기록을 쌓지 않는다(`replaceAddress`) — 쌓으면 뒤로 가기가 구역을 하나씩 되짚느라 화면을 떠나지 못한다.
 *   `router.replace`가 아니다: 동적 라우트라 구역마다 서버 왕복을 기다린다(보드의 `navigateBoard`와 같은 이유).
 * ⚠ `useSearchParams`로 읽는다 — page가 prop으로 내리면 뒤로 가기가 되살린 옛 페이로드의 값(처음 들어올 때의 구역)이 온다. 이 라우트가
 *   동적(`ƒ`)이라 서버 첫 렌더에도 값이 있다. Suspense로 감싸지 않는다(`nextjs.md`).
 * ⚠ 모르는 값·지금 없는 구역이면 기본 구역이다 — 건수가 있는 첫 구역. 빈 구역은 빠져 있고 재조회로 늘고 줄 수 있어 값으로 굳히지 않는다.
 *   canonical은 쿼리 없는 주소다(page의 `pageMetadata`).
 */
export function useClubSide<S extends string>(groups: readonly { side: S; deals: readonly unknown[] }[] | undefined) {
  const picked = useSearchParams().get(SIDE_PARAM);
  const fallback = groups?.find((g) => g.deals.length > 0) ?? groups?.[0];
  const side = (groups?.find((g) => g.side === picked) ?? fallback)?.side;

  const pickSide = (next: S) => {
    const url = new URL(window.location.href);
    // 기본 구역은 주소에 적지 않는다 — 구단의 기본 주소가 하나로 남는다(`nextjs.md`)
    if (next === fallback?.side) url.searchParams.delete(SIDE_PARAM);
    else url.searchParams.set(SIDE_PARAM, next);
    replaceAddress(url.pathname + url.search);
  };

  return { side, pickSide };
}
