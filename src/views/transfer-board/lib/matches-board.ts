import {
  dealHasClub,
  dealInLeague,
  dealIsWatched,
  dealMatchesSearch,
  dealMatchesType,
  type TransferDealListItem,
} from "@/entities/transfer";
import type { BoardQuery } from "./board-href";

/** 목록을 거르는 값 — 주소의 필터에 이름 검색을 더한 것(검색은 주소에 없다 — `useBoardSearch`) */
export type BoardFilter = Pick<BoardQuery, "league" | "club" | "watch" | "type"> & { search: string };

/**
 * 보드의 필터(리그 · 구단 · 관심 · 형태 · 이름 검색)를 전부 건 판정 — 목록과 레일의 건수가 **같은 함수**로 센다. 건수가 필터 하나만 보고 세면, 다른 필터가
 * 켜진 동안 "임대 22"를 눌렀는데 0건이 나온다.
 */
export function matchesBoard(deal: TransferDealListItem, { league, club, watch, type, search }: BoardFilter): boolean {
  return (
    dealInLeague(deal, league) &&
    dealHasClub(deal, club) &&
    dealIsWatched(deal, watch) &&
    dealMatchesType(deal, type) &&
    dealMatchesSearch(deal, search)
  );
}
