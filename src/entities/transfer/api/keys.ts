import { userScope } from "@/shared/lib/query-scope";

/**
 * 이적시장 쿼리 키.
 *
 * ⚠ **목록까지 userId로 스코프한다.** 행이 "내가 관심 등록했는가"를 `transfer_deal_watch`
 *   임베딩("내 행만")으로 그리므로 목록 응답 자체가 "나"에 종속된다 — 키에 유저가 없으면
 *   계정이 바뀐 뒤에도 이전 사용자의 관심 표시가 남는다(`userScope` 주석).
 *
 * ⚠ **정렬·리그는 키에 넣지 않는다.** 서버가 범위 안 딜 전체(≤`TRANSFER_DEAL_LIMIT`)를 내리고
 *   뷰가 같은 데이터로 필터·정렬한다 — 필터 객체가 훅과 키 하나라도 어긋나면 `initialData`가
 *   캐시에 닿지 못해 서버가 그린 목록을 첫 프레임에 스켈레톤이 덮는다(`server-data.md`의 실측 사고).
 *   범위 시작(ISO)은 키에 들어간다 — 값이 다르면 다른 집합이다(창이 바뀌는 순간에만 바뀐다).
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
  /** 구단 하나의 딜 — `lists()` 아래라 관심 토글의 낙관적 갱신·무효화가 보드 목록과 함께 닿는다(담은 값의 모양이 같다) */
  clubDeals: (userId: string | undefined, scopeStartIso: string, clubCode: string) =>
    [...transferKeys.list(userId, scopeStartIso), "club", clubCode] as const,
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
