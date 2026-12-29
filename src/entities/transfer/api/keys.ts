import { userScope } from "@/shared/lib/query-scope";
import type { TransferBoardFilter, TransferLeague } from "../model/types";

/**
 * 보드 조건 → 키에 싣는 문자열. **서버가 프리페치한 조건과 화면의 조건이 같은가도 이 값으로 견준다**(`sameBoardFilter`).
 * ⚠ 필드를 더하면 여기에 더한다 — 빠뜨리면 다른 조건이 같은 캐시를 읽는다.
 */
export function boardFilterKey(filter: TransferBoardFilter): string {
  return JSON.stringify([filter.stage, filter.sort, ...scopeParts(filter)]);
}

/** 건수의 조건 — 구간 탭과 정렬을 뺀다(건수는 탭마다 세고, 순서와 무관하다) */
export function boardStatsFilterKey(filter: TransferBoardFilter): string {
  return JSON.stringify(scopeParts(filter));
}

function scopeParts({ league, club, watch, type, search }: TransferBoardFilter) {
  return [league, club, watch, type, search];
}

/**
 * 이적시장 쿼리 키.
 *
 * ⚠ **목록까지 userId로 스코프한다.** 행이 "내가 관심 등록했는가"를 `transfer_deal_watch`
 *   임베딩("내 행만")으로 그리므로 목록 응답 자체가 "나"에 종속된다 — 키에 유저가 없으면
 *   계정이 바뀐 뒤에도 이전 사용자의 관심 표시가 남는다(`userScope` 주석).
 *
 * ⚠ **보드의 조건(구간 탭·리그·구단·관심·형태·정렬·검색)은 키에 들어간다** — 서버가 그 조건으로 거르고 정렬해 한 장씩 주므로
 *   조건이 다르면 다른 목록이다. 키에 싣는 문자열은 `boardFilterKey` 하나가 만든다 — 훅과 서버 프리페치의 판정이 한 글자라도
 *   어긋나면 `initialData`가 캐시에 닿지 못해 서버가 그린 목록을 첫 프레임에 스켈레톤이 덮는다(`server-data.md`의 실측 사고).
 *   범위 시작(ISO)도 키에 들어간다 — 값이 다르면 다른 집합이다(창이 바뀌는 순간에만 바뀐다).
 *
 * ⚠ **담은 값의 모양으로 가지를 가른다** — 관심 토글의 낙관적 갱신이 가지째 고친다(`useToggleTransferWatch`).
 *   `lists()` 아래는 전부 **딜 배열**이고, `boardDealsAll()` 아래는 전부 **장으로 나뉜 딜**(`{ pages }`)이다. 다른 모양을 같은 가지에
 *   두면 패처가 그 캐시를 깨뜨린다.
 *
 * ⚠ **관심 토글로 구성원이 바뀌는 캐시는 접두어로 집을 수 있게 둔다** — 관심 필터가 켜진 보드(`"watched"` 조각)·내가 담은 딜·내 소식.
 *   토글이 끝나면 그 가지만 다시 받는다(나머지는 낙관적 값이 이미 정답이다).
 *
 * ⚠ 타임라인은 "나"에 종속되지 않는다(임베딩에 정책 게이팅이 없다) → 스코프를 붙이지 않는다.
 * ⚠ 응원 구단(`follows`)은 로그인해야만 성립하는 조회라 `userId: string`이다(`profileKeys`와 같은 형태 —
 *   `userScope`의 `"guest"` 조각이 필요 없다). 구단 목록(`clubs`)은 "나"와 무관하다.
 */
export const transferKeys = {
  all: ["transfer"] as const,
  lists: () => [...transferKeys.all, "list"] as const,
  list: (userId: string | undefined, scopeStartIso: string) =>
    [...transferKeys.lists(), userScope(userId), scopeStartIso] as const,
  /** 구단 하나의 딜 — `lists()` 아래라 관심 토글의 낙관적 갱신·무효화가 함께 닿는다(담은 값이 딜 배열이다) */
  clubDeals: (userId: string | undefined, scopeStartIso: string, clubCode: string) =>
    [...transferKeys.list(userId, scopeStartIso), "club", clubCode] as const,
  /** "지금 주목할 소식" — 창 시작(`sinceIso`, 시간 단위로 내린 값)이 키다 */
  spotlight: (userId: string | undefined, scopeStartIso: string, sinceIso: string) =>
    [...transferKeys.lists(), "spotlight", userScope(userId), scopeStartIso, sinceIso] as const,
  /** "내 소식"(담은 딜 · 응원 구단이 걸린 딜) 전부 — 사용자·범위와 무관하게(무효화 prefix) */
  myDealsAll: () => [...transferKeys.lists(), "mine"] as const,
  myDeals: (userId: string | undefined, scopeStartIso: string) =>
    [...transferKeys.myDealsAll(), userScope(userId), scopeStartIso] as const,
  /** 내가 담은 딜 전부 — 사용자·범위와 무관하게(무효화 prefix) */
  watchedDealsAll: () => [...transferKeys.lists(), "watched"] as const,
  watchedDeals: (userId: string | undefined, scopeStartIso: string) =>
    [...transferKeys.watchedDealsAll(), userScope(userId), scopeStartIso] as const,
  /** 보드(조건을 건 목록 · 건수 · 구단 칩) */
  boards: () => [...transferKeys.all, "board"] as const,
  /** 보드의 딜 목록 전부 — 장으로 나뉜 모양(`{ pages }`)이다 */
  boardDealsAll: () => [...transferKeys.boards(), "deals"] as const,
  /** 관심 필터가 켜진 보드 목록 전부 — 관심 토글이 구성원을 바꾼다 */
  boardWatchedDealsAll: () => [...transferKeys.boardDealsAll(), "watched"] as const,
  boardDeals: (userId: string | undefined, scopeStartIso: string, filter: TransferBoardFilter) =>
    [
      ...transferKeys.boardDealsAll(),
      filter.watch ? "watched" : "any",
      userScope(userId),
      scopeStartIso,
      boardFilterKey(filter),
    ] as const,
  /** 관심 필터가 켜진 보드 건수 전부 — 관심 토글이 수를 바꾼다 */
  boardWatchedStatsAll: () => [...transferKeys.boards(), "stats", "watched"] as const,
  /** 보드의 건수 — **구간 탭·정렬은 키에 없다**(탭을 바꿔도 같은 건수다 — `boardStatsFilterKey`) */
  boardStats: (userId: string | undefined, scopeStartIso: string, filter: TransferBoardFilter) =>
    [
      ...transferKeys.boards(),
      "stats",
      filter.watch ? "watched" : "any",
      userScope(userId),
      scopeStartIso,
      boardStatsFilterKey(filter),
    ] as const,
  /** 보드의 구단 칩 재료 — "나"와 무관하다(응원 구단은 화면이 얹는다) */
  boardClubs: (scopeStartIso: string, league: TransferLeague | null) =>
    [...transferKeys.boards(), "clubs", scopeStartIso, league ?? "all"] as const,
  details: () => [...transferKeys.all, "detail"] as const,
  /** 한 딜의 상세 — 사용자 스코프와 무관하게(무효화 prefix) */
  detailAll: (id: number) => [...transferKeys.details(), id] as const,
  detail: (id: number, userId: string | undefined) =>
    [...transferKeys.detailAll(id), userScope(userId)] as const,
  /** 상세의 보도 타임라인 — 딜 단건과 키를 나눈다(관심 토글이 상세만 무효화한다) */
  reports: (id: number) => [...transferKeys.all, "reports", id] as const,
  /** 하루(한국 시각 날짜 키)의 소식 — "나"와 무관한 공개 화면이라 스코프가 없다 */
  day: (dateKey: string) => [...transferKeys.all, "day", dateKey] as const,
  /** 날짜 목록 — 시작 날(`daySummaryStartKey`)이 키다(하루에 한 번 바뀐다) */
  days: (startKey: string) => [...transferKeys.all, "days", startKey] as const,
  /** 5대 리그 구단 목록 — 응원 구단을 고르는 화면 */
  clubs: () => [...transferKeys.all, "clubs"] as const,
  /** 내 응원 구단 */
  follows: (userId: string) => [...transferKeys.all, "follows", userId] as const,
  /** 관심 쓰기(뮤테이션) — 같은 딜의 요청이 끝나기 전에 다시 보내지 않는 판정에 쓴다 */
  watchMutation: () => [...transferKeys.all, "watch-mutation"] as const,
  /** 응원 구단 쓰기(뮤테이션) — 요청을 한 줄로 세우고 줄 끝을 판정하는 데 쓴다 */
  followMutation: () => [...transferKeys.all, "follow-mutation"] as const,
} as const;
