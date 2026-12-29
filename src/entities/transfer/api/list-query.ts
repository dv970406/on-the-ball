import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database.types";
// ⚠ 직접 경로 — 이 파일은 서버 page가 import한다(`"use client"`를 담은 배럴을 거치지 않는다)
import { DAY_MS, type KstDay, kstDateKey, parseKstDateKey } from "@/shared/lib/date-key";
import { searchPatterns } from "../lib/deal-search";
import { DEAD_STAGES, stagesOfGroup } from "../lib/stage";
import type {
  TransferBoardClub,
  TransferBoardFilter,
  TransferBoardStats,
  TransferDay,
  TransferDaySummary,
  TransferDealListItem,
  TransferLeague,
} from "../model/types";
import {
  BOARD_CLUBS_SELECT,
  BOARD_STATS_SELECT,
  CLUB_DEAL_COUNT_SELECT,
  CLUB_DEAL_SELECT,
  CLUB_LIST_SELECT,
  DAY_REPORT_SELECT,
  DAY_STAMP_SELECT,
  DEAL_DETAIL_SELECT,
  DEAL_LIST_SELECT,
  FOLLOWED_CLUB_SELECT,
  MY_DEAL_SELECT,
  REPORT_SELECT,
  TRANSFER_BOARD_PAGE,
  TRANSFER_BOARD_TALLY_LIMIT,
  TRANSFER_DAY_LIST_DAYS,
  TRANSFER_DAY_REPORT_LIMIT,
  TRANSFER_DAY_STAMP_MAX_PAGES,
  TRANSFER_DAY_STAMP_PAGE,
  TRANSFER_DEAL_LIMIT,
  TRANSFER_SPOTLIGHT_LIMIT,
  TRANSFER_WATCHED_LIMIT,
  buildBoardClubs,
  buildBoardStats,
  buildDaySummaries,
  buildDealListItem,
  buildTransferDay,
  type DayStampSelectRow,
  SITEMAP_DEAL_SELECT,
} from "./mappers";
import { parseTransferClub } from "../lib/league";

/**
 * 이적시장 쿼리 조립의 **단일 소스** — 훅과 SSR 페이지가 같은 함수를 부른다.
 *
 * ⚠ **서버가 정렬·상한·select를 다시 짜면 안 된다.** 한 글자만 달라도 하이드레이션 직후
 *   목록이 재배열된다(훅과 SSR 페이지가 같은 함수를 부른다).
 * ⚠ 이 파일에 `"use client"`를 붙이지 않는다 — 서버 페이지가 import해야 한다.
 */

/**
 * 리그 조건이 묻는 자리 — 출발 · 행선지 · 임대 구단 · 관심 구단. 그 리그의 구단일 때만 자리가 남고(`applyLeague`), 하나라도 남은 딜이 통과한다.
 * ⚠ 관심 구단은 자식 행이라 구단을 `!inner`로 물린다 — 그 리그가 아닌 관심 구단 행이 빈 구단으로 남으면 "있다"로 읽힌다.
 */
const LEAGUE_EMBEDS =
  ", lf:transfer_club!from_club_code(code), lt:transfer_club!to_club_code(code), ll:transfer_club!loan_club_code(code), ls:transfer_deal_suitor(club:transfer_club!inner(code))";
/** 구단 조건이 묻는 자리 — 그 구단의 관심 구단 행(`buildClubDealsQuery`의 `mine`과 같다) */
const CLUB_EMBEDS = ", mine:transfer_deal_suitor(club_code)";
/** 이름 검색이 묻는 자리 — 리그 조건과 **따로** 둔다(한 자리에 두 조건을 걸면 "그 리그이면서 이름이 맞는 구단"이 된다) */
const SEARCH_EMBEDS =
  ", qf:transfer_club!from_club_code(code), qt:transfer_club!to_club_code(code), ql:transfer_club!loan_club_code(code), qs:transfer_deal_suitor(club:transfer_club!inner(code))";
/** 관심 조건이 묻는 자리 — 목록 select에는 이미 있다. 건수 select에만 덧붙인다 */
const WATCH_EMBED = ", transfer_deal_watch(user_id)";

/** 보드 조건에서 **어떤 딜인가**를 가르는 부분 — 정렬은 순서일 뿐이라 건수·구단 조회에는 쓰지 않는다 */
type BoardScopeFilter = Omit<TransferBoardFilter, "sort">;

/**
 * 보드의 조건을 건 조회 — **목록과 건수가 이 함수 하나를 지난다.** 조건이 갈리면 탭에 적힌 수와 그 탭의 목록이 어긋난다.
 *
 * - 범위: 범위 시작 이후에 보도가 있고, 직전 창에서 결과가 난 딜이 아니다(`settled_at` — 마감 뒤의 후속 기사 하나가 지난 창의
 *   오피셜을 다음 창 보드에 올린다. 같은 선수의 새 이적이 시작되면 파생이 결과 시각을 비우므로 그때 다시 실린다. 사이트맵도 같다).
 * - 구간 탭: 그 구간의 단계들(`stagesOfGroup` — 화면의 구간 판정과 같은 표).
 * - 리그·구단: 출발 · 행선지 · 임대 구단 · 관심 구단 어느 자리든 걸리면 포함(두 조건이 **같은 자리**를 본다 — 갈리면 구단 칩을 눌러도
 *   딜이 나오지 않는다. 구단 화면의 `clubDealSide`와도 같은 자리다).
 * - 관심: 내가 담은 딜만(`transfer_deal_watch`의 SELECT 정책이 "내 행만"이라 임베딩이 남은 딜이 곧 내가 담은 딜이다. 비로그인은 0건).
 * - 형태: 임대 계열(`isLoanForm`과 같은 판정 — 형태를 아는 딜 중 완전 이적이 아닌 것).
 * - 이름 검색: 선수 이름(영문·한국어)이나 걸린 구단의 이름·약칭·코드·다른 표기(`searchPatterns`).
 *
 * ⚠ **조건이 묻는 자리(임베딩)는 그 조건이 켜졌을 때만 select에 덧붙인다** — 꺼진 조건의 자리까지 실으면 행마다 쓰지 않는 값이 붙는다.
 *   그래서 select가 런타임 문자열이 된다: 타입은 `select` 인자(리터럴)의 것으로 단언한다(덧붙인 자리는 매퍼가 읽지 않는다).
 * ⚠ **범위 시작을 인자로 받는다**(`boardScopeStartIso` — 분 단위로 내린 값). 안에서 시계를 읽으면 훅과 서버가 다른 순간을 보고,
 *   ms 시각이 URL에 실리면 익명 Data Cache가 매번 미스다(`server-data.md`).
 * ⚠ 조건 문자열에 싣는 값은 형식이 정해진 것뿐이다 — 구단 코드는 `parseTransferClub`을 지난 값, 정규식은 `searchPatterns`가 만든 값
 *   (따옴표·역슬래시가 없다), 리그·단계는 `.eq`·`.in`이 값으로 싣는다.
 */
function boardQuery<S extends string>(
  supabase: SupabaseClient<Database>,
  select: S,
  scopeStartIso: string,
  { stage, league, club, watch, type, search }: BoardScopeFilter,
  /** 관심 임베딩이 select에 이미 있는가 — 없으면(건수) 조건이 켜졌을 때 덧붙인다 */
  hasWatchEmbed: boolean,
) {
  const patterns = searchPatterns(search);
  const embeds = [
    league !== null ? LEAGUE_EMBEDS : "",
    club !== null ? CLUB_EMBEDS : "",
    patterns !== null ? SEARCH_EMBEDS : "",
    watch && !hasWatchEmbed ? WATCH_EMBED : "",
  ].join("");
  let query = supabase
    .from("transfer_deal")
    .select(`${select}${embeds}` as S)
    .gte("latest_reported_at", scopeStartIso)
    .or(`settled_at.is.null,settled_at.gte."${scopeStartIso}"`);
  if (stage !== null) query = query.in("stage", stagesOfGroup(stage));
  if (league !== null) {
    query = query
      .eq("lf.league", league)
      .eq("lt.league", league)
      .eq("ll.league", league)
      .eq("ls.club.league", league)
      .or("lf.not.is.null,lt.not.is.null,ll.not.is.null,ls.not.is.null");
  }
  if (club !== null) {
    query = query
      .eq("mine.club_code", club)
      .or(`from_club_code.eq.${club},to_club_code.eq.${club},loan_club_code.eq.${club},mine.not.is.null`);
  }
  if (watch) query = query.not("transfer_deal_watch", "is", null);
  if (type === "loan") query = query.not("form", "is", null).neq("form", "permanent");
  if (patterns !== null) {
    const quoted = (pattern: string) => `"${pattern}"`;
    // 구단 하나가 맞는가 — 이름 · 약칭 · 코드(영문 검색어만) · 다른 표기로 맞은 코드
    const clubMatch = [
      `name.imatch.${quoted(patterns.plain)}`,
      `short_name.imatch.${quoted(patterns.plain)}`,
      ...(patterns.code === null ? [] : [`code.imatch.${quoted(patterns.code)}`]),
      ...(patterns.aliasCodes.length === 0 ? [] : [`code.in.(${patterns.aliasCodes.join(",")})`]),
    ].join(",");
    query = query
      .or(clubMatch, { referencedTable: "qf" })
      .or(clubMatch, { referencedTable: "ql" })
      .or(clubMatch, { referencedTable: "qt" })
      .or(clubMatch, { referencedTable: "qs.club" })
      .or(
        `player.imatch.${quoted(patterns.accented)},player_ko.imatch.${quoted(patterns.plain)},qf.not.is.null,qt.not.is.null,ql.not.is.null,qs.not.is.null`,
      );
  }
  return query;
}

/**
 * 보드의 딜 한 장 — 조건(`boardQuery`)을 건 뒤 정렬해 `from`번째부터 받는다.
 *
 * - `latest`: 최신 보도순. `fee`: 이적료 높은 순, 금액이 없는 딜은 뒤(값이 없는 것을 0으로 세지 않는다), 같은 금액은 최신 보도순.
 *   ⚠ 통화가 섞여도 금액만 비교한다 — 환율을 하드코딩하지 않는다. 같은 창의 딜은 대부분 €라 어긋나도 순서일 뿐이다.
 * ⚠ **정렬 끝에 `id`를 둔다** — 같은 시각·같은 금액의 딜이 장 경계에서 빠지거나 두 번 실리지 않게.
 * ⚠ **한 건 더 받는다**(`TRANSFER_BOARD_PAGE + 1`) — 그 한 건이 오면 다음 장이 있다(`boardPageHasMore`). 건수 조회와 견줘 판정하면
 *   두 조회의 시점이 달라 마지막 장에서 헛요청이 나가거나 끝을 일찍 말한다.
 * ⚠ **최신 보도 임베딩의 정렬·상한을 여기서 건다.** select 문자열에는 임베딩 정렬을 적을 수 없고, 빠뜨리면 `latest`가 "임의의 한 건"이
 *   된다(빌드도 타입도 못 잡는다). 별칭(`latest`)으로 `referencedTable`을 지정할 수 있다(로컬 PostgREST에 실측).
 * ⚠ 훅과 SSR 페이지가 같은 함수를 부른다 — 서버가 정렬·select를 다시 짜면 하이드레이션 직후 목록이 재배열된다.
 */
export function buildBoardDealsQuery(
  supabase: SupabaseClient<Database>,
  scopeStartIso: string,
  filter: TransferBoardFilter,
  from: number,
) {
  const scoped = boardQuery(supabase, DEAL_LIST_SELECT, scopeStartIso, filter, true);
  const sorted = filter.sort === "fee" ? scoped.order("fee_amount", { ascending: false, nullsFirst: false }) : scoped;
  return sorted
    .order("latest_reported_at", { ascending: false })
    .order("id", { ascending: false })
    .order("published_at", { ascending: false, referencedTable: "latest" })
    .limit(1, { referencedTable: "latest" })
    .range(from, from + TRANSFER_BOARD_PAGE);
}

/**
 * 보드의 건수 — **구간 탭을 뺀** 지금 조건의 딜에서 단계·형태만 받아 구간마다 센다(`buildBoardStats`). 탭을 바꿔도 이 조회는 그대로다.
 * ⚠ 집계 함수를 쓰지 않는다(PostgREST 집계는 꺼져 있다) — 좁은 행을 받아 센다. 행 상한에 닿으면 `truncated`다.
 * ⚠ select가 런타임에 넓어지므로(`boardQuery`) 행 타입은 `BOARD_STATS_SELECT`의 것으로 읽는다.
 */
export async function queryBoardStats(
  supabase: SupabaseClient<Database>,
  scopeStartIso: string,
  filter: TransferBoardFilter,
): Promise<TransferBoardStats> {
  const { data, error } = await boardQuery(supabase, BOARD_STATS_SELECT, scopeStartIso, { ...filter, stage: null }, false).limit(
    TRANSFER_BOARD_TALLY_LIMIT,
  );
  if (error) throw error;
  return buildBoardStats(data ?? []);
}

/**
 * 보드의 구단 칩 재료 — 그 리그의 딜에 걸린 구단과 딜 수(`buildBoardClubs`). 리그 말고는 조건을 걸지 않는다 — 칩은 "보드에 어떤 구단이
 * 있는가"이고, 관심·형태·검색을 켰다고 칩이 사라지면 켜기 전에 고른 구단을 풀 길이 없어진다.
 */
export async function queryBoardClubs(
  supabase: SupabaseClient<Database>,
  scopeStartIso: string,
  league: TransferLeague | null,
): Promise<TransferBoardClub[]> {
  const { data, error } = await boardQuery(
    supabase,
    BOARD_CLUBS_SELECT,
    scopeStartIso,
    { stage: null, league, club: null, watch: false, type: null, search: "" },
    false,
  ).limit(TRANSFER_BOARD_TALLY_LIMIT);
  if (error) throw error;
  return buildBoardClubs(data ?? []);
}

/** 머리의 소식이 쓰는 목록 조회의 공통부 — 범위 안의 살아 있는 딜(결렬·부인은 보드의 그 탭이 갖는다) + 최신 보도 임베딩 */
function liveDealsQuery(supabase: SupabaseClient<Database>, scopeStartIso: string) {
  return supabase
    .from("transfer_deal")
    .select(DEAL_LIST_SELECT)
    .gte("latest_reported_at", scopeStartIso)
    .or(`settled_at.is.null,settled_at.gte."${scopeStartIso}"`)
    .not("stage", "in", `(${DEAD_STAGES.join(",")})`)
    .order("published_at", { ascending: false, referencedTable: "latest" })
    .limit(1, { referencedTable: "latest" });
}

/**
 * "지금 주목할 소식" — **`sinceIso` 이후에 새 보도가 나온 살아 있는 딜을 보도가 많은 순으로**, 모자라면 그 전의 딜을 최신 보도순으로
 * 채운다(최대 `TRANSFER_SPOTLIGHT_LIMIT`건).
 *
 * ⚠ 조건에 맞는 딜이 없어도 비우지 않는다 — 이적 창이 닫힌 조용한 주에도 보드의 머리는 "가장 최근에 움직인 딜"을 말한다.
 * ⚠ 두 조회를 함께 보낸다 — 앞의 것이 모자란지 보고 뒤의 것을 보내면 왕복이 둘이 된다. 둘 다 몇 건뿐이다.
 * ⚠ `sinceIso`는 호출부가 **내려서** 넘긴다(`spotlightSinceIso`) — 요청 시각을 그대로 실으면 익명 캐시가 매번 미스다.
 */
export async function querySpotlightDeals(
  supabase: SupabaseClient<Database>,
  scopeStartIso: string,
  sinceIso: string,
): Promise<TransferDealListItem[]> {
  const [hot, rest] = await Promise.all([
    liveDealsQuery(supabase, scopeStartIso)
      .gte("latest_reported_at", sinceIso)
      .order("report_count", { ascending: false })
      .order("latest_reported_at", { ascending: false })
      .order("id", { ascending: false })
      .limit(TRANSFER_SPOTLIGHT_LIMIT),
    liveDealsQuery(supabase, scopeStartIso)
      .lt("latest_reported_at", sinceIso)
      .order("latest_reported_at", { ascending: false })
      .order("id", { ascending: false })
      .limit(TRANSFER_SPOTLIGHT_LIMIT),
  ]);
  const error = hot.error ?? rest.error;
  if (error) throw error;
  return [...(hot.data ?? []), ...(rest.data ?? [])].slice(0, TRANSFER_SPOTLIGHT_LIMIT).map((row) => buildDealListItem(row));
}

/** "지금 주목할 소식"의 창 시작 — 기준 시각에서 창만큼 앞, **시간 단위로 내린다**(조회 조건·쿼리 키가 요청마다 바뀌지 않게) */
export function spotlightSinceIso(nowMs: number, windowMs: number): string {
  const HOUR_MS = 60 * 60 * 1000;
  return new Date(Math.floor((nowMs - windowMs) / HOUR_MS) * HOUR_MS).toISOString();
}

/**
 * "내 소식" — **내가 담은 딜과 내 응원 구단이 걸린 딜**을 최신 보도순으로(최대 `TRANSFER_SPOTLIGHT_LIMIT`건). 걸리는 자리는 구단
 * 필터와 같다(출발 · 행선지 · 임대 구단 · 관심 구단). 결렬·부인도 싣는다 — 담아 둔 딜이 깨진 것은 그 사람에게 소식이다.
 * ⚠ **세션이 실린 클라이언트로만 부른다** — 응원 구단 표는 anon에 SELECT grant가 없어 42501이고, 결과가 사용자마다 다르다.
 */
export function buildMyDealsQuery(supabase: SupabaseClient<Database>, scopeStartIso: string) {
  return supabase
    .from("transfer_deal")
    .select(MY_DEAL_SELECT)
    .gte("latest_reported_at", scopeStartIso)
    .or(`settled_at.is.null,settled_at.gte."${scopeStartIso}"`)
    .or("transfer_deal_watch.not.is.null,ff.not.is.null,ft.not.is.null,fl.not.is.null,fs.not.is.null")
    .order("latest_reported_at", { ascending: false })
    .order("id", { ascending: false })
    .order("published_at", { ascending: false, referencedTable: "latest" })
    .limit(1, { referencedTable: "latest" })
    .limit(TRANSFER_SPOTLIGHT_LIMIT);
}

/**
 * 내가 담은 딜 — 보드 범위 안, 최신 보도순. 왼쪽 레일의 관심 딜 목록과 "담은 딜이 있는가" 판정이 읽는다(필터와 무관하다).
 * ⚠ 비로그인은 부르지 않는다 — 정책상 늘 빈 응답이다(`data-and-state.md` "응답이 정책상 늘 비는 조회는 보내지 않는다").
 */
export function buildWatchedDealsQuery(supabase: SupabaseClient<Database>, scopeStartIso: string) {
  return supabase
    .from("transfer_deal")
    .select(DEAL_LIST_SELECT)
    .gte("latest_reported_at", scopeStartIso)
    .or(`settled_at.is.null,settled_at.gte."${scopeStartIso}"`)
    .not("transfer_deal_watch", "is", null)
    .order("latest_reported_at", { ascending: false })
    .order("id", { ascending: false })
    .order("published_at", { ascending: false, referencedTable: "latest" })
    .limit(1, { referencedTable: "latest" })
    .limit(TRANSFER_WATCHED_LIMIT);
}

/**
 * 구단별 딜 수의 재료 — 보드와 같은 범위의 딜에서 구단이 걸린 자리와 단계만 받는다(`countClubDeals`가 구단 화면과 같은 판정으로 센다).
 * ⚠ 결렬·부인은 조건으로 뺀다 — 구단 화면이 싣지 않는 딜이라(`clubDealSide`) 받아도 세지 않는다.
 * ⚠ 행 상한에 닿으면 수가 실제보다 작다 — 이 수는 "소식 있는 구단을 앞에" 세우는 순서일 뿐이라 그대로 쓴다(구단 화면이 정확한 목록을 갖는다).
 */
export function buildClubDealCountsQuery(supabase: SupabaseClient<Database>, scopeStartIso: string) {
  return supabase
    .from("transfer_deal")
    .select(CLUB_DEAL_COUNT_SELECT)
    .gte("latest_reported_at", scopeStartIso)
    .or(`settled_at.is.null,settled_at.gte."${scopeStartIso}"`)
    .not("stage", "in", `(${DEAD_STAGES.join(",")})`)
    .limit(TRANSFER_BOARD_TALLY_LIMIT);
}

/**
 * 구단 하나의 딜 — 보드와 같은 범위에서 **그 구단이 걸린 딜만**(출발 · 행선지 · 관심 구단 · 지금 임대로 뛰는 구단) 받는다.
 *
 * 보드 목록을 통째로 받아 화면이 고르면 그 구단과 무관한 딜 수백 건이 HTML에 함께 실린다(구단 화면 전송량의 대부분이었다).
 * ⚠ 걸리는 자리는 화면의 판정(`clubDealSide`)과 **같아야 한다** — 조건이 좁으면 화면에서 딜이 조용히 빠진다.
 * ⚠ 관심 구단은 자식 행이라 임베딩으로 묻는다: `mine`은 그 구단의 관심 행만 담고, `mine`이 있는 딜을 OR로 통과시킨다. 화면이 그리는
 *   관심 구단(`suitors`)은 따로 임베딩해 거르지 않는다 — 한 임베딩에 조건을 걸면 나머지 관심 구단이 화면에서 사라진다.
 * ⚠ 구단 코드를 `.or()` 문자열에 싣는다 — `parseTransferClub`을 지난 값만 넘긴다(필터 문법을 깨는 글자가 없다).
 */
export function buildClubDealsQuery(supabase: SupabaseClient<Database>, scopeStartIso: string, clubCode: string) {
  return supabase
    .from("transfer_deal")
    .select(CLUB_DEAL_SELECT)
    .gte("latest_reported_at", scopeStartIso)
    .or(`settled_at.is.null,settled_at.gte."${scopeStartIso}"`)
    .not("stage", "in", `(${DEAD_STAGES.join(",")})`)
    .eq("mine.club_code", clubCode)
    .or(
      `from_club_code.eq.${clubCode},to_club_code.eq.${clubCode},loan_club_code.eq.${clubCode},mine.not.is.null`,
    )
    .order("latest_reported_at", { ascending: false })
    .order("published_at", { ascending: false, referencedTable: "latest" })
    .limit(1, { referencedTable: "latest" })
    .limit(TRANSFER_DEAL_LIMIT);
}

/** 상세의 "같은 구단의 다른 딜" 상한 */
const RELATED_DEAL_LIMIT = 6;

/**
 * 같은 구단(출발·행선지)이 걸린 다른 딜 — 최신 보도순. 상세가 다른 딜로 가는 크롤 경로가 된다.
 *
 * ⚠ 결렬·부인 딜은 싣지 않는다 — "다른 딜"은 지금 살아 있는 이적시장으로 잇는 자리다. 화면에서 거르지 않고 조건으로 건다
 *   (상한 안에 죽은 딜이 섞이면 카드가 그만큼 비고, 서버 HTML에도 실린다).
 *
 * ⚠ 구단 코드를 `.or()` 문자열에 싣는다 — 코드는 파생이 slugify로 만든 값(영소문자·숫자·하이픈)이지만,
 *   필터 문법을 깨는 글자(`,`·`(`·`)`)가 섞이면 조건이 바뀌므로 그 형식만 통과시킨다.
 * ⚠ 관심 구단 자리(`transfer_deal_suitor`)로는 찾지 않는다 — 임베딩 필터는 부모 행을 거르지 않아(`!inner` 없이) 조건이 되지 않는다.
 *   출발·행선지만으로 같은 구단 딜이 충분히 잡힌다.
 * ⚠ 최신 보도 임베딩의 정렬·상한은 목록과 같다(`buildBoardDealsQuery` 주석) — 같은 select·매퍼를 쓴다.
 */
export function buildRelatedDealsQuery(
  supabase: SupabaseClient<Database>,
  dealId: number,
  clubCodes: string[],
) {
  const codes = [...new Set(clubCodes)].filter((c) => parseTransferClub(c) !== null).join(",");
  return supabase
    .from("transfer_deal")
    .select(DEAL_LIST_SELECT)
    .neq("id", dealId)
    .not("stage", "in", `(${DEAD_STAGES.join(",")})`)
    .or(`from_club_code.in.(${codes}),to_club_code.in.(${codes})`)
    .order("latest_reported_at", { ascending: false })
    .order("published_at", { ascending: false, referencedTable: "latest" })
    .limit(1, { referencedTable: "latest" })
    .limit(RELATED_DEAL_LIMIT);
}

/** 딜 하나 — 0행이 에러가 아니다(`maybeSingle`) */
export function buildDealQuery(supabase: SupabaseClient<Database>, dealId: number) {
  return supabase.from("transfer_deal").select(DEAL_DETAIL_SELECT).eq("id", dealId).maybeSingle();
}

/**
 * 상세의 보도 타임라인 — 최신순.
 * ⚠ 상한을 두지 않는다 — 딜 하나의 보도는 수십 건이 상한이고, 타임라인이 잘리면 "N REPORTS"가
 *   거짓이 된다. PostgREST `max_rows`(1,000)를 넘는 딜이 생기면 그때 페이지네이션을 붙인다.
 */
export function buildReportsQuery(supabase: SupabaseClient<Database>, dealId: number) {
  return supabase
    .from("transfer_news")
    .select(REPORT_SELECT)
    .eq("deal_id", dealId)
    .order("published_at", { ascending: false });
}

/**
 * 하루(한국 시각)의 보도 — 딜에 묶인 것만, 최신순. 상한보다 **한 건 더** 받아 잘림을 정확히 판정한다(`buildTransferDay`).
 *
 * ⚠ 경계는 인자로 받는다(`parseKstDateKey`의 시작·끝 — 하루의 자정이라 분 단위보다 거칠다). 안에서 시계를 읽지 않는다 —
 *   조건이 요청마다 달라지면 익명 Data Cache가 매번 미스다(`server-data.md` "요청 시각을 조회 조건에 그대로 싣지 않는다").
 * ⚠ `deal_id`가 있는 보도만 — 딜에 묶이지 않은 보도(이동 아님·판정 전·같은 보도의 사본)는 보드에 없는 소식이다.
 */
export function buildDayReportsQuery(supabase: SupabaseClient<Database>, startIso: string, endIso: string) {
  return supabase
    .from("transfer_news")
    .select(DAY_REPORT_SELECT)
    .not("deal_id", "is", null)
    .gte("published_at", startIso)
    .lt("published_at", endIso)
    .order("published_at", { ascending: false })
    .limit(TRANSFER_DAY_REPORT_LIMIT + 1);
}

/**
 * 소식이 있는 이웃 날 — `before`면 그 시각 **이전**의 가장 늦은 보도, `after`면 그 시각 **이후**의 가장 이른 보도(딜에 묶인 것만).
 * 날짜 화면의 "이전 날 · 다음 날" 링크가 소식이 없는 날(404)을 가리키지 않게 한다. 경계 규약은 `buildDayReportsQuery`와 같다.
 */
function buildNeighborDayQuery(
  supabase: SupabaseClient<Database>,
  boundaryIso: string,
  direction: "before" | "after",
) {
  const base = supabase.from("transfer_news").select(DAY_STAMP_SELECT).not("deal_id", "is", null);
  const bounded = direction === "before" ? base.lt("published_at", boundaryIso) : base.gte("published_at", boundaryIso);
  return bounded.order("published_at", { ascending: direction === "after" }).limit(1);
}

/**
 * 날짜 목록의 한 페이지 — 그 시각 이후 딜에 묶인 보도의 시각(최신순, `from`부터 `TRANSFER_DAY_STAMP_PAGE`건). 날마다 묶는 것은
 * `buildDaySummaries`다.
 * ⚠ 시작은 하루의 자정으로 내려서 받는다(위 경계 규약). 미래 시각은 조건이 아니라 매퍼가 거른다 — 지금 시각을 조건에 실으면
 *   캐시 키가 요청마다 달라진다. 페이지 범위(`range`)는 URL에 실려 페이지마다 캐시 키가 따로다(사이트맵의 딜 페이지와 같다).
 * ⚠ 정렬에 `id`를 더한다 — 같은 시각의 행이 페이지 경계에서 빠지거나 두 번 세지지 않게.
 */
function buildDayStampsQuery(supabase: SupabaseClient<Database>, sinceIso: string, from: number) {
  return supabase
    .from("transfer_news")
    .select(DAY_STAMP_SELECT)
    .not("deal_id", "is", null)
    .gte("published_at", sinceIso)
    .order("published_at", { ascending: false })
    .order("id", { ascending: false })
    .range(from, from + TRANSFER_DAY_STAMP_PAGE - 1);
}

/**
 * 하루의 소식을 **조립까지** 한다 — 그 날의 보도와 이웃 날 둘을 병렬로 묻고 `buildTransferDay`로 묶는다.
 * 클라이언트 훅(`useTransferDayQuery`)과 날짜 page의 SSR이 같은 함수를 부른다 — 이웃 날 판정·잘림 판정이 갈리지 않게.
 * ⚠ 실패하면 PostgREST 에러를 그대로 던진다 — 한국어로 바꾸는 것은 훅의 몫이고, page는 "조회 실패(unknown)"로 가른다.
 * ⚠ 쿼리 빌더는 `await`할 때마다 요청을 새로 보낸다 — 여기서 한 번만 기다린다.
 */
export async function queryTransferDay(
  supabase: SupabaseClient<Database>,
  day: KstDay,
  nowMs: number,
): Promise<TransferDay> {
  const startIso = new Date(day.startMs).toISOString();
  const endIso = new Date(day.endMs).toISOString();
  const [reports, prev, next] = await Promise.all([
    buildDayReportsQuery(supabase, startIso, endIso),
    buildNeighborDayQuery(supabase, startIso, "before"),
    buildNeighborDayQuery(supabase, endIso, "after"),
  ]);
  const error = reports.error ?? prev.error ?? next.error;
  if (error) throw error;
  const neighborKey = (rows: { published_at: string }[] | null) =>
    rows?.[0] ? kstDateKey(Date.parse(rows[0].published_at)) : null;
  return buildTransferDay(day.key, reports.data ?? [], { prev: neighborKey(prev.data), next: neighborKey(next.data) }, nowMs);
}

/**
 * 날짜 목록의 시작 날 — 오늘을 포함해 최근 `TRANSFER_DAY_LIST_DAYS`일의 첫날(키). 쿼리 키와 조회 조건이 이 값 하나를 본다
 * (하루에 한 번만 바뀐다 — 익명 Data Cache가 요청마다 미스하지 않는다).
 */
export function daySummaryStartKey(nowMs: number): string {
  return kstDateKey(nowMs - (TRANSFER_DAY_LIST_DAYS - 1) * DAY_MS);
}

/**
 * 날짜 목록을 조립까지 한다 — 시작 날 이후의 보도 시각을 페이지로 넘겨 받아 날마다 센다(`buildDaySummaries`).
 * ⚠ `nowMs`는 미래 보도를 거르는 데만 쓴다(조건에 싣지 않는다). 페이지 상한에 닿았으면 가장 오래된 날을 뺀다.
 * ⚠ 페이지는 차례로 받는다 — 앞 페이지가 덜 차면 끝이라 다음을 보낼지 알 수 없다(대개 한 페이지로 끝난다).
 */
export async function queryDaySummaries(
  supabase: SupabaseClient<Database>,
  startKey: string,
  nowMs: number,
): Promise<TransferDaySummary[]> {
  const start = parseKstDateKey(startKey);
  if (!start) return [];
  const sinceIso = new Date(start.startMs).toISOString();
  const rows: DayStampSelectRow[] = [];
  for (let page = 0; page < TRANSFER_DAY_STAMP_MAX_PAGES; page += 1) {
    const { data, error } = await buildDayStampsQuery(supabase, sinceIso, page * TRANSFER_DAY_STAMP_PAGE);
    if (error) throw error;
    rows.push(...(data ?? []));
    if ((data?.length ?? 0) < TRANSFER_DAY_STAMP_PAGE) return buildDaySummaries(rows, { nowMs, truncated: false });
  }
  return buildDaySummaries(rows, { nowMs, truncated: true });
}

/**
 * 5대 리그 구단 전부 — 응원 구단을 고르는 화면의 목록.
 * ⚠ 리그가 있는 행만 받는다 — `transfer_club`에는 보도에 스친 하부 리그·타 대륙 구단도 들어 있다(엠블럼도 한국어 표기도 없다).
 *   5대 리그 구단은 파생이 표시 프리셋에서 전부 채워 둔다(딜이 없는 구단도 있다 — `api-and-db.md`).
 */
export function buildClubListQuery(supabase: SupabaseClient<Database>) {
  return supabase.from("transfer_club").select(CLUB_LIST_SELECT).not("league", "is", null);
}

/**
 * 내 응원 구단.
 * ⚠ **유저 필터를 걸지 않는다** — SELECT 정책이 "내 행만"이라 필터가 곧 정책이다. 그래서 세션이 실린 클라이언트로만
 *   부른다(anon에는 이 표의 SELECT grant가 없어 42501이다 — 비로그인 경로에서 부르지 않는다).
 */
export function buildFollowedClubsQuery(supabase: SupabaseClient<Database>) {
  return supabase.from("transfer_club_follow").select(FOLLOWED_CLUB_SELECT);
}

/**
 * 사이트맵이 쓰는 딜 한 페이지(`id` 내림차순 — 범위 필터를 걸지 않는다. 상세 URL은 창이 지나도 살아 있다).
 * ⚠ 한 페이지 크기는 호출부가 `max_rows` 안으로 잡는다 — 넘겨 달라고 해도 응답은 조용히 잘린다.
 */
export function buildSitemapDealsQuery(supabase: SupabaseClient<Database>, from: number, to: number) {
  return supabase
    .from("transfer_deal")
    .select(SITEMAP_DEAL_SELECT)
    .order("id", { ascending: false })
    .range(from, to);
}
