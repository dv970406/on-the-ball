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
  buildDealListQuery,
  buildDealQuery,
  buildFollowedClubsQuery,
  buildReportsQuery,
} from "@/entities/transfer/api/list-query";
import { buildDeal, buildDealListItem, buildFollowedClubs, buildReport } from "@/entities/transfer/api/mappers";
import { dealCardImage, dealShareCard } from "@/entities/transfer/lib/deal-meta";
import type { TransferClub, TransferDeal, TransferDealListItem, TransferReport } from "@/entities/transfer/model/types";
import { TransferBoardView } from "@/views/transfer-board";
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
  /** 프리페치 결과 — 실패하면 undefined를 넘겨 클라이언트 조회로 폴백한다(server-data.md) */
  deals?: TransferDealListItem[];
  /**
   * 내 응원 구단 — 보드의 구단 칩 순서가 이 값을 본다. 로그인 사용자에게만 읽고, 비로그인·조회 실패면 `undefined`다
   * (클라이언트가 조회한다 — 실패해도 보드는 그대로이고 칩 순서만 딜 수 순으로 남는다).
   */
  followedClubs?: TransferClub[];
  userId: string | undefined;
  /**
   * 이 보드를 읽은 시각 — 상대시각·머리의 소식 판정·개장/마감까지 남은 날의 첫 값.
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
}

/**
 * ⚠ `cache()`로 감싼다 — 지금은 소비자가 `Page` 하나라 필수는 아니지만(`generateMetadata`는 공유 딜만 따로 읽는다),
 *   **메타데이터가 이 조회를 쓰게 되는 순간 요청당 2회가 된다.** 그때 잊지 않도록 미리 감싼다(다른 목록과 같다).
 *   인자가 없는 이유: 범위 시작이 `nowMs`에서 파생되는데 그 값을 렌더 본문에서 찍을 수 없어
 *   (`react-hooks/purity`) 둘 다 안에서 만든다 — 인자를 받게 되면 **원시값**으로 받는다.
 */
const fetchTransferBoard = cache(async (): Promise<TransferBoard> => {
  const nowMs = Date.now();
  const scopeStartIso = boardScopeStartIso(nowMs);
  try {
    /*
     * ⚠ **세션이 없으면 익명 클라이언트로 갈아탄다**(`hasSessionCookie()` 갈림).
     *   비로그인에게 이 보드는 모든 요청에 동일하다 — 관심 임베딩(`transfer_deal_watch`, "내 행만")이
     *   빈 배열이고 나머지 정책은 전부 `using (true)`다. 그래서 Data Cache를 태워 크롤러·비로그인의
     *   조회가 캐시 히트에서 DB를 타지 않게 한다.
     * ⚠ 판정은 쿠키만 본다 — 헛짚어도 평소 경로로 갈 뿐이다(사유는 `hasSessionCookie` 주석).
     * ⚠ `nowMs`는 Data Cache 밖(요청마다)이다 — 상대시각·3일 판정이 캐시 나이만큼 뒤처지지 않는다.
     */
    const signedIn = await hasSessionCookie();
    const supabase = signedIn ? await createSupabaseServerClient() : createSupabaseAnonClient();
    if (!supabase) return { userId: undefined, nowMs, scopeStartIso };

    // ⚠ 두 요청은 서로의 결과를 쓰지 않는다 → **병렬로** 보낸다. 사용자 확인은 세션이 있을 때만이고 `getUser()`가 아니라
    //   `getClaims()`다 — 서명 키로 토큰을 로컬 검증해 GoTrue 왕복이 붙지 않는다(사유는 `proxy.ts` 주석). 여기서 얻는 것은
    //   쿼리 스코프(`userId`)뿐이고, 서버가 세션을 부정한 경우의 정리는 클라이언트의 1회 서버 확인이 갖는다(`data-and-state.md`).
    // ⚠ 목록 조립은 `buildDealListQuery`가 소유한다 — 서버가 정렬·상한·select를 다시 짜면
    //   하이드레이션 직후 목록이 재배열된다.
    // ⚠ 응원 구단은 **세션이 있을 때만** 읽는다 — 익명에는 그 표의 SELECT grant가 없고(42501), 익명 경로의
    //   조회는 Data Cache를 타므로 사용자별 값을 실으면 안 된다. 칩 순서를 서버가 그려야 하이드레이션 뒤에 칩이
    //   자리를 바꾸지 않는다(`server-data.md` "사용자별 상태도 끝까지 서버가 그린다").
    const [auth, dealsResult, followsResult] = await Promise.all([
      signedIn ? supabase.auth.getClaims() : null,
      buildDealListQuery(supabase, scopeStartIso),
      signedIn ? buildFollowedClubsQuery(supabase) : null,
    ]);
    const userId = auth?.data?.claims.sub;
    // 곁다리 조회다 — 실패해도 본문(딜 목록)은 그대로 내보낸다. 세션 쿠키가 헛짚인 경우(로그인이 아닌데 쿠키만
    // 남았다)도 여기로 와서 `undefined`가 된다.
    // ⚠ `userId`가 없으면 내리지 않는다 — 사용자 확인(`getClaims`)은 실패했는데 조회는 통과하는 구간이 있고, 그 값을
    //   내리면 클라이언트가 비로그인 키에 그 사람의 응원 구단을 앉힌다.
    const follows = followsResult && prefetchedRows("[transfers] 응원 구단 조회", followsResult);
    const followedClubs = userId && follows ? buildFollowedClubs(follows) : undefined;
    return {
      deals: prefetchedRows("[transfers] 보드 조회", dealsResult)?.map((row) => buildDealListItem(row)),
      followedClubs,
      userId,
      nowMs,
      scopeStartIso,
    };
  } catch (e) {
    // cookies()가 던지는 프레임워크 내부 에러를 삼키면 페이지가 스켈레톤 상태로 정적
    // 프리렌더되어 조용히 망가진다.
    unstable_rethrow(e);
    console.error("[transfers] 보드 조회 실패:", e);
    return { userId: undefined, nowMs, scopeStartIso };
  }
});

/**
 * ⚠ 필터(`?league=`·`?sort=`·`?club=`·`?watch=`·`?type=`)를 여기서 읽지 않는다 — 뷰가 **주소에서 직접** 읽는다(`useBoardFilters`). 서버는
 *   필터와 무관하게 범위 안 딜 전체를 내리고, 공유 링크·새로고침의 첫 렌더도 뷰가 같은 주소로 계산한다. 화면 안에서
 *   필터를 바꾸면 서버를 부르지 않는다.
 * ⚠ 그 훅이 `useSearchParams`라 이 라우트는 **동적(`ƒ`)이어야 한다** — 지금은 `hasSessionCookie()`가 쿠키를 읽어
 *   동적이다. 쿠키를 읽지 않게 바꾸면 빌드가 Suspense 누락으로 실패한다(경계를 씌워 덮지 말고 `connection()`을 부른다).
 */
export default async function Page() {
  const { deals, followedClubs, userId, nowMs, scopeStartIso } = await fetchTransferBoard();
  return (
    <TransferBoardView
      initialDeals={deals}
      initialFollowedClubs={followedClubs}
      initialUserId={userId}
      serverNowMs={nowMs}
      scopeStartIso={scopeStartIso}
    />
  );
}
