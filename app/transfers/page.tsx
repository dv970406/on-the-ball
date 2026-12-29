import { cache } from "react";
import type { Metadata } from "next";
import { unstable_rethrow } from "next/navigation";
import { ROUTES, boardScopeStartIso, pageMetadata } from "@/shared/config";
import { createSupabaseServerClient, hasSessionCookie } from "@/shared/api/supabase-server";
import { createSupabaseAnonClient } from "@/shared/api/supabase-anon";
import { parsePostId } from "@/shared/lib/post-id";
import { firstParam } from "@/shared/lib/search-params";
// ⚠ 배럴이 아니라 직접 경로 — 매퍼·빌더·파서는 "use client"가 없어 서버에서 쓸 수 있다.
//   select 문자열·정렬·상한을 클라이언트 훅과 **공유해야** 같은 목록이 나온다.
import {
  buildBoardDealsQuery,
  buildDealQuery,
  buildFollowedClubsQuery,
  buildMyDealsQuery,
  buildReportsQuery,
  buildWatchedDealsQuery,
  queryBoardClubs,
  queryBoardStats,
  querySpotlightDeals,
  spotlightSinceIso,
} from "@/entities/transfer/api/list-query";
import {
  TRANSFER_SPOTLIGHT_WINDOW_MS,
  buildBoardStats,
  buildDeal,
  buildDealListItem,
  buildFollowedClubs,
  buildMyDeal,
  buildReport,
} from "@/entities/transfer/api/mappers";
import { dealCardImage, dealShareCard } from "@/entities/transfer/lib/deal-meta";
import { type TransferTypeFilter, parseTransferType } from "@/entities/transfer/lib/deal-form";
import {
  parseTransferClub,
  parseTransferLeague,
  parseTransferSort,
  parseTransferWatch,
} from "@/entities/transfer/lib/league";
import { parseTransferStage } from "@/entities/transfer/lib/stage";
import type {
  TransferBoardFilter,
  TransferDeal,
  TransferGroupKey,
  TransferLeague,
  TransferReport,
  TransferSort,
} from "@/entities/transfer/model/types";
import { type BoardPrefetch, TransferBoardView } from "@/views/transfer-board";
import { prefetchedRows } from "@/shared/api/prefetch";

const TITLE = "이적시장";
const DESCRIPTION = "프리미어리그·유럽 5대 리그 이적 소식을 단계별로 모아 봅니다.";

const BOARD_METADATA: Metadata = pageMetadata({ title: TITLE, description: DESCRIPTION, path: ROUTES.transferList });

/**
 * 공유 카드에 그릴 딜 — 보드 주소에 딜이 실려(`?deal=<id>`) 들어왔을 때만 읽는다. 없거나 읽지 못하면 `null`.
 *
 * ⚠ **익명 클라이언트다**(세션 갈림이 없다). 카드는 누가 열든 같아야 하고 개인화 값(`isWatched`)을 쓰지 않는다 — 딜 공유
 *   카드 이미지(`opengraph-image.tsx`)와 같은 판단이다. 조회가 Data Cache를 탄다.
 * ⚠ 보드 본문(`fetchTransferBoard`)과 따로 묻는다 — 목록 행에는 설명에 쓰는 보도 요지(`headlineReports`)가 없고, 상세와
 *   **같은 조립**(`buildDealQuery`·`buildReportsQuery`)이어야 두 주소의 카드가 같은 말을 한다.
 * ⚠ 보도가 실패해도 딜만으로 답한다 — 설명이 경로 + 상태 문구로 내려갈 뿐이다.
 */
async function fetchSharedDeal(
  dealId: number,
): Promise<{ deal: TransferDeal; reports: TransferReport[] | undefined } | null> {
  try {
    const supabase = createSupabaseAnonClient();
    if (!supabase) return null;
    const [dealResult, reportsResult] = await Promise.all([
      buildDealQuery(supabase, dealId),
      buildReportsQuery(supabase, dealId),
    ]);
    if (dealResult.error) console.error("[transfers] 공유 딜 조회 실패:", dealResult.error);
    if (!dealResult.data) return null;
    return {
      deal: buildDeal(dealResult.data),
      reports: prefetchedRows("[transfers] 공유 딜의 보도 조회", reportsResult)?.map(buildReport),
    };
  } catch (e) {
    unstable_rethrow(e);
    console.error("[transfers] 공유 딜 조회 실패:", e);
    return null;
  }
}

/**
 * 보드의 메타데이터 — 평소엔 목록의 것이고, **주소에 딜이 실리면(`?deal=<id>`) 공유 카드만 그 딜의 것**이다.
 *
 * 넓은 화면에서 고른 딜은 상세 경로로 실리지만(`board.md` 2분할 절), `?deal=` 형태가 로그인 복귀 주소이고 그 전에 공유된
 * 링크가 남아 있다 — 목록의 공통 카드가 나가면 받는 사람은 무슨 딜인지 알 수 없다. 그래서 상세와 같은 제목·설명·카드 이미지를 싣는다.
 * ⚠ **`<title>`·`description`·canonical은 목록의 것 그대로다.** 화면 안에서 다른 딜을 고르면 주소만 바뀌고 메타데이터는
 *   다시 만들어지지 않아 탭 제목이 처음 딜에 굳는다. 검색에는 canonical(`/transfers`)이 대표다.
 * ⚠ **`og:url`은 그 딜의 상세 주소다** — "og:url = canonical"의 예외다. 카드가 말하는 대상이 그 딜이고, 공유 플랫폼이
 *   og:url을 따라가 다시 읽으면(페이스북) 상세가 같은 카드를 낸다. 좁은 화면에는 판이 없어 이 주소를 연 사람이 그 딜을
 *   볼 수 없다는 점도 상세를 가리킬 이유다.
 * ⚠ 판정은 화면과 같다 — `?deal=`이 여럿이면 첫 값(`useSearchParams().get`과 같다), 형식은 `parsePostId`.
 *   못 읽으면(형식이 틀림·없는 딜·조회 실패) 목록의 메타데이터로 답한다.
 */
export async function generateMetadata(props: PageProps<"/transfers">): Promise<Metadata> {
  const dealId = parsePostId(firstParam((await props.searchParams).deal) ?? "");
  if (dealId === null) return BOARD_METADATA;

  const shared = await fetchSharedDeal(dealId);
  if (!shared) return BOARD_METADATA;

  return { ...BOARD_METADATA, ...dealShareCard(shared.deal, shared.reports, dealCardImage(dealId)) };
}

interface TransferBoard {
  /**
   * 주소의 필터로 미리 받은 보드 — 조회마다 따로 실패할 수 있고, 실패한 것은 `undefined`로 넘겨 클라이언트 조회로 폴백한다
   * (`server-data.md`). 클라이언트를 만들지 못했으면 통째로 `undefined`다.
   */
  prefetch?: BoardPrefetch;
  userId: string | undefined;
  /**
   * 이 보드를 읽은 시각 — 상대시각·개장/마감까지 남은 날의 첫 값.
   * ⚠ 렌더 본문이 아니라 여기서 찍는다(`react-hooks/purity`가 서버 컴포넌트에서도 막는다).
   *   React `cache()`는 **요청 단위**라 Data Cache 나이와 무관하게 요청마다 새 값이다.
   */
  nowMs: number;
  /**
   * 보드 범위 시작(ISO) — 쿼리 키와 조회 조건이 **같은 문자열**을 본다.
   * ⚠ **분 단위로 내린다.** ms 시각이 URL에 실리면 익명 Data Cache가 매번 미스다(`server-data.md`).
   *   지금 값은 직전 창의 마감 시각(분 단위)이라 내릴 것이 없지만, 호출부가 그 규약을 진다.
   */
  scopeStartIso: string;
  /** "지금 주목할 소식"의 창 시작(ISO) — **시간 단위로 내린 값**이다(같은 이유). 클라이언트가 같은 문자열을 키로 쓴다 */
  sinceIso: string;
}

/** 곁다리 조회의 실패를 값으로 접는다 — 던지는 조회(건수·칩·소식)도 실패하면 `undefined`로 넘겨 클라이언트가 받게 한다 */
async function settled<T>(label: string, query: Promise<T>): Promise<T | undefined> {
  try {
    return await query;
  } catch (e) {
    unstable_rethrow(e);
    console.error(`${label} 실패:`, e);
    return undefined;
  }
}

/**
 * 보드의 첫 화면에 필요한 것을 **주소의 필터로** 미리 받는다 — 목록의 첫 장 · 구간 탭의 건수 · 구단 칩 재료 · 머리의 소식 ·
 * (로그인) 내 소식 · 내가 담은 딜 · 내 응원 구단 · 주소가 고른 딜.
 *
 * ⚠ `cache()`로 감싼다 — 지금은 소비자가 `Page` 하나라 필수는 아니지만(`generateMetadata`는 공유 딜만 따로 읽는다),
 *   **메타데이터가 이 조회를 쓰게 되는 순간 요청당 2회가 된다.** 그때 잊지 않도록 미리 감싼다(다른 목록과 같다).
 * ⚠ 인자는 **원시값**이다 — 필터를 객체로 받으면 호출마다 새 참조라 `cache()`가 같은 호출로 보지 않는다(`server-data.md`).
 *   범위 시작은 `nowMs`에서 파생되는데 그 값을 렌더 본문에서 찍을 수 없어(`react-hooks/purity`) 안에서 만든다.
 * ⚠ **조립은 전부 클라이언트 훅과 같은 함수다**(`api/list-query`) — 서버가 조건·정렬·select를 다시 짜면 하이드레이션 직후 목록이
 *   재배열되거나 캐시에 닿지 못한다. 필터 객체의 모양도 훅과 같아야 한다(이름 검색은 주소에 없어 빈 값).
 */
const fetchTransferBoard = cache(
  async (
    stage: TransferGroupKey | null,
    league: TransferLeague | null,
    club: string | null,
    watch: boolean,
    type: TransferTypeFilter | null,
    sort: TransferSort,
    dealId: number | null,
  ): Promise<TransferBoard> => {
    const nowMs = Date.now();
    const scopeStartIso = boardScopeStartIso(nowMs);
    const sinceIso = spotlightSinceIso(nowMs, TRANSFER_SPOTLIGHT_WINDOW_MS);
    const empty: TransferBoard = { userId: undefined, nowMs, scopeStartIso, sinceIso };
    const filter: TransferBoardFilter = { stage, league, club, watch, type, sort, search: "" };
    try {
      /*
       * ⚠ **세션이 없으면 익명 클라이언트로 갈아탄다**(`hasSessionCookie()` 갈림).
       *   비로그인에게 이 보드는 같은 주소의 모든 요청에 동일하다 — 관심 임베딩(`transfer_deal_watch`, "내 행만")이
       *   빈 배열이고 나머지 정책은 전부 `using (true)`다. 그래서 Data Cache를 태워 크롤러·비로그인의
       *   조회가 캐시 히트에서 DB를 타지 않게 한다.
       * ⚠ 판정은 쿠키만 본다 — 헛짚어도 평소 경로로 갈 뿐이다(사유는 `hasSessionCookie` 주석).
       * ⚠ `nowMs`는 Data Cache 밖(요청마다)이다 — 상대시각이 캐시 나이만큼 뒤처지지 않는다.
       */
      const signedIn = await hasSessionCookie();
      const supabase = signedIn ? await createSupabaseServerClient() : createSupabaseAnonClient();
      if (!supabase) return empty;

      // 머리의 소식은 필터 없는 보드에만 선다(정렬은 필터가 아니다 — 뷰의 `unfiltered`와 같은 판정) — 서지 않는 주소에서는 받지 않는다
      const unfiltered = stage === null && league === null && club === null && !watch && type === null;
      // 비로그인의 관심 필터는 정책상 늘 빈 응답이다 — 요청 없이 같은 모양의 빈 결과를 내린다(훅도 같은 판정이다 — 근거는 세션 쿠키)
      const guestWatch = watch && !signedIn;
      /*
       * ⚠ 서로의 결과를 쓰지 않는 조회라 **병렬로** 보낸다. 사용자 확인은 세션이 있을 때만이고 `getUser()`가 아니라
       *   `getClaims()`다 — 서명 키로 토큰을 로컬 검증해 GoTrue 왕복이 붙지 않는다(사유는 `proxy.ts` 주석). 여기서 얻는 것은
       *   쿼리 스코프(`userId`)뿐이고, 서버가 세션을 부정한 경우의 정리는 클라이언트의 1회 서버 확인이 갖는다(`data-and-state.md`).
       * ⚠ 내 소식·내가 담은 딜·응원 구단은 **세션이 있을 때만** 읽는다 — 익명에는 응원 구단 표의 SELECT grant가 없고(42501),
       *   익명 경로의 조회는 Data Cache를 타므로 사용자별 값을 실으면 안 된다. 서버가 그려야 하이드레이션 뒤에 머리의 소식과
       *   칩이 자리를 바꾸지 않는다(`server-data.md` "사용자별 상태도 끝까지 서버가 그린다").
       * ⚠ "지금 주목할 소식"은 로그인 사용자에게도 함께 받는다 — 내 소식이 비었을 때 그 자리에 서는데, 비었는지 보고 나서
       *   부르면 왕복이 직렬로 쌓인다.
       * ⚠ 주소가 고른 딜(`?deal=`)은 목록의 첫 장에 없을 수 있어 따로 받는다 — 판의 머리가 서버 HTML에 실린다.
       */
      const [
        auth,
        pageResult,
        stats,
        clubs,
        spotlight,
        myDealsResult,
        watchedResult,
        followsResult,
        dealResult,
      ] = await Promise.all([
        signedIn ? supabase.auth.getClaims() : null,
        guestWatch ? null : buildBoardDealsQuery(supabase, scopeStartIso, filter, 0),
        guestWatch ? buildBoardStats([]) : settled("[transfers] 보드 건수 조회", queryBoardStats(supabase, scopeStartIso, filter)),
        settled("[transfers] 보드 구단 조회", queryBoardClubs(supabase, scopeStartIso, league)),
        unfiltered ? settled("[transfers] 주목할 소식 조회", querySpotlightDeals(supabase, scopeStartIso, sinceIso)) : undefined,
        signedIn && unfiltered ? buildMyDealsQuery(supabase, scopeStartIso) : null,
        signedIn ? buildWatchedDealsQuery(supabase, scopeStartIso) : null,
        signedIn ? buildFollowedClubsQuery(supabase) : null,
        dealId === null ? null : buildDealQuery(supabase, dealId),
      ]);
      const userId = auth?.data?.claims.sub;
      // ⚠ 사용자에 걸린 값은 `userId`가 없으면 내리지 않는다 — 사용자 확인(`getClaims`)은 실패했는데 조회는 통과하는 구간이 있고,
      //   그 값을 내리면 클라이언트가 비로그인 키에 그 사람의 값을 앉힌다. 세션 쿠키가 헛짚인 경우(로그인이 아닌데 쿠키만 남았다)도 여기다.
      const own = <T,>(value: T | null | undefined): T | undefined => (userId ? (value ?? undefined) : undefined);
      const follows = own(followsResult && prefetchedRows("[transfers] 응원 구단 조회", followsResult));
      // 고른 딜 — 조회 실패(`undefined`: 클라이언트가 받는다)와 없는 딜(`null`: 주소를 걷는다)을 가른다
      if (dealResult?.error) console.error("[transfers] 고른 딜 조회 실패:", dealResult.error);
      const deal = !dealResult || dealResult.error ? undefined : dealResult.data ? buildDeal(dealResult.data) : null;
      return {
        prefetch: {
          filter,
          firstPage: guestWatch
            ? []
            : pageResult
              ? prefetchedRows("[transfers] 보드 조회", pageResult)?.map((row) => buildDealListItem(row))
              : undefined,
          stats,
          clubs,
          spotlight,
          myDeals: own(myDealsResult && prefetchedRows("[transfers] 내 소식 조회", myDealsResult))?.map((row) => buildMyDeal(row)),
          watchedDeals: own(watchedResult && prefetchedRows("[transfers] 관심 딜 조회", watchedResult))?.map((row) =>
            buildDealListItem(row),
          ),
          followedClubs: follows && buildFollowedClubs(follows),
          deal,
        },
        userId,
        nowMs,
        scopeStartIso,
        sinceIso,
      };
    } catch (e) {
      // cookies()가 던지는 프레임워크 내부 에러를 삼키면 페이지가 스켈레톤 상태로 정적
      // 프리렌더되어 조용히 망가진다.
      unstable_rethrow(e);
      console.error("[transfers] 보드 조회 실패:", e);
      return empty;
    }
  },
);

/**
 * ⚠ **필터를 뷰와 같은 파서로 읽는다**(`?stage=`·`?league=`·`?sort=`·`?club=`·`?watch=`·`?type=`·`?deal=`) — 뷰는 주소에서 직접 읽고
 *   (`useBoardFilters`), 서버는 같은 조건으로 첫 장을 미리 받는다. 판정이 갈리면 서버가 받은 것이 캐시에 닿지 못해 첫 화면이
 *   스켈레톤이 된다(같은 키가 여러 번 오면 첫 값 — `firstParam`).
 * ⚠ **화면 안에서 필터를 바꾸면 이 page는 다시 돌지 않는다** — 주소만 바뀌고(`navigateBoard`) 바뀐 조건의 목록은 클라이언트
 *   조회가 받는다. 여기서 받는 것은 처음 들어온 주소의 것뿐이다.
 * ⚠ 뷰의 그 훅이 `useSearchParams`라 이 라우트는 **동적(`ƒ`)이어야 한다** — `searchParams`와 쿠키를 읽어 동적이다. 읽지 않게
 *   바꾸면 빌드가 Suspense 누락으로 실패한다(경계를 씌워 덮지 말고 `connection()`을 부른다).
 */
export default async function Page(props: PageProps<"/transfers">) {
  const params = await props.searchParams;
  const { prefetch, userId, nowMs, scopeStartIso, sinceIso } = await fetchTransferBoard(
    parseTransferStage(firstParam(params.stage)),
    parseTransferLeague(firstParam(params.league) ?? undefined),
    parseTransferClub(firstParam(params.club) ?? undefined),
    parseTransferWatch(firstParam(params.watch) ?? undefined),
    parseTransferType(firstParam(params.type)),
    parseTransferSort(firstParam(params.sort) ?? undefined),
    parsePostId(firstParam(params.deal) ?? ""),
  );
  return (
    <TransferBoardView
      prefetch={prefetch}
      initialUserId={userId}
      serverNowMs={nowMs}
      scopeStartIso={scopeStartIso}
      spotlightSinceIso={sinceIso}
    />
  );
}
