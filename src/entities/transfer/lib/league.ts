import type { TransferDeal, TransferLeague, TransferSort } from "../model/types";
import { TRANSFER_LEAGUES } from "../model/types";

/**
 * URL `?league=` → 리그. 모르는 값·없음은 `null`(= 전체 리그).
 * ⚠ **모르는 값에 404를 내지 않는다** — 정렬과 같은 "파라미터 오염이 404를 양산하면 안 된다"
 *   쪽이다(`board.md`). 리그는 path가 아니라 query라 색인 착지점이 아니다.
 * ⚠ 판정을 호출부(보드 뷰의 주소 해석)가 각자 짜지 않는다 — 링크가 만드는 값과 해석이 갈리면 조용히 어긋난다.
 */
export function parseTransferLeague(value: string | undefined): TransferLeague | null {
  if (!value) return null;
  return (TRANSFER_LEAGUES as readonly string[]).includes(value) ? (value as TransferLeague) : null;
}

const TRANSFER_SORTS = ["latest", "fee"] as const satisfies readonly TransferSort[];

/** URL `?sort=` → 정렬. 모르는 값은 기본값(`latest`)으로 폴백한다 */
export function parseTransferSort(value: string | undefined): TransferSort {
  return (TRANSFER_SORTS as readonly string[]).includes(value ?? "")
    ? (value as TransferSort)
    : "latest";
}

/**
 * 리그 필터 — 출발·행선지·관심 구단·**지금 임대로 뛰는 구단** 어느 자리든 그 리그의 구단이 있으면 포함. `null`은 전체.
 * ⚠ 걸리는 자리는 구단 필터(`dealHasClub`)와 같다 — 관심 구단만 있는 루머(행선지 미정)를 출발·행선지만 보고 걸렀더니 리그를 고르면
 *   그 리그 구단들이 노리는 딜이 사라졌다. 구단 칩은 리그 안의 딜에서 만들므로 두 판정이 갈리면 칩을 눌러도 딜이 나오지 않는다.
 * ⚠ 구단이 `null`(미확인)이거나 5대 리그 밖(`league` null)이면 그 자리로는 일치하지 않는다.
 */
/**
 * 딜에 걸린 구단 전부 — 출발·행선지·지금 임대로 뛰는 구단·관심 구단. 리그 필터·구단 필터·구단 칩·구단 화면이 **같은 자리**를 봐야 한다 —
 * 갈리면 칩을 눌러도 딜이 나오지 않는다. 자리마다 뜻이 다른 판정(`clubDealSide`)은 이 함수의 대상이 아니다.
 */
export function dealClubs(deal: Pick<TransferDeal, "fromClub" | "toClub" | "suitors" | "loanClub">) {
  return [deal.fromClub, deal.toClub, deal.loanClub, ...deal.suitors].filter((c) => c !== null);
}

export function dealInLeague(
  deal: Pick<TransferDeal, "fromClub" | "toClub" | "suitors" | "loanClub">,
  league: TransferLeague | null,
): boolean {
  if (league === null) return true;
  return dealClubs(deal).some((c) => c.league === league);
}

/** 구단 코드의 형식 — `transfer_club.code`(엠블럼 파일명과 같은 slug) */
const CLUB_CODE = /^[a-z0-9-]{1,60}$/u;

/**
 * URL `?club=` → 구단 코드. 형식이 아니면 `null`(= 전체). 실제로 보드에 있는 구단인지는 뷰가 딜 목록으로 대조한다.
 * 형식만 본다 — 소식이 없는 구단의 코드도 그대로 돌려주고, 보드가 "이 구단의 소식이 없다"고 말한다(전체로 폴백하면 고른 칩 없이 전체가 뜬다).
 */
export function parseTransferClub(value: string | undefined): string | null {
  return value !== undefined && CLUB_CODE.test(value) ? value : null;
}

/**
 * URL `?watch=` → 관심 딜만 보는가. `1`일 때만 켜진다 — 그 밖의 값·없음은 꺼짐(전체)이다.
 * ⚠ 링크는 `watch=1`만 만든다(`boardHref`) — 받는 쪽도 그 값만 받아 같은 필터의 별칭 URL을 늘리지 않는다.
 */
export function parseTransferWatch(value: string | undefined): boolean {
  return value === "1";
}

/** 관심 필터 — 켜져 있으면 내가 담은 딜만. 비로그인은 `isWatched`가 늘 false라 빈 목록이 된다 */
export function dealIsWatched(deal: Pick<TransferDeal, "isWatched">, watchOnly: boolean): boolean {
  return !watchOnly || deal.isWatched;
}

/**
 * 구단 필터 — 출발·행선지·관심 구단(`suitorCodes`)·**지금 임대로 뛰는 구단** 어느 자리에든 그 구단이 있으면 포함. `null`은 전체.
 * 임대 구단을 보는 이유: 빌라에서 임대로 뛰는 선수의 제3구단 이적설은 빌라 팬의 일이다(출발은 보유 구단이라 경로에 빌라가 없다).
 */
export function dealHasClub(
  deal: Pick<TransferDeal, "fromClub" | "toClub" | "suitors" | "loanClub">,
  club: string | null,
): boolean {
  if (club === null) return true;
  return dealClubs(deal).some((c) => c.code === club);
}
