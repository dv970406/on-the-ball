import { cache } from "react";
import type { Metadata } from "next";
import { PHASE_PRODUCTION_BUILD } from "next/constants";
import { unstable_rethrow } from "next/navigation";
import { ROUTES, boardScopeStartIso, pageMetadata } from "@/shared/config";
import { createSupabaseAnonClient } from "@/shared/api/supabase-anon";
// ⚠ 배럴이 아니라 직접 경로 — 조립·매퍼는 "use client"가 없어 서버에서 쓸 수 있다(훅과 같은 조립이어야 한다)
import { buildClubDealCountsQuery, buildClubListQuery } from "@/entities/transfer/api/list-query";
import { buildClubDealSlots, buildClubList } from "@/entities/transfer/api/mappers";
import { countClubDeals } from "@/entities/transfer/lib/club-deals";
import type { TransferClub } from "@/entities/transfer/model/types";
import { TransferClubListView } from "@/views/transfer-club-list";
import { prefetchedRows } from "@/shared/api/prefetch";

const TITLE = "구단별 이적시장";
const DESCRIPTION = "프리미어리그·라리가·분데스리가·세리에 A·리그 1 구단별 영입·방출 소식을 모아 봅니다.";

export const metadata: Metadata = pageMetadata({ title: TITLE, description: DESCRIPTION, path: ROUTES.transferClubs });

interface ClubList {
  /** 프리페치 결과 — 빌드 중에 실패했으면 undefined를 넘겨 클라이언트 조회로 폴백한다(그 밖의 실패는 아래에서 던진다) */
  clubs?: TransferClub[];
  /** 구단 코드 → 그 구단의 화면에 실리는 딜 수. 빌드 중에 실패했으면 undefined — 화면이 소식 유무를 말하지 않는다 */
  dealCounts?: Record<string, number>;
  /** 이 목록을 읽은 시각 — 신선도의 기준. ⚠ 렌더 본문이 아니라 여기서 찍는다 */
  nowMs: number;
}

/**
 * ⚠ `cache()`로 감싼다 — 지금은 메타데이터가 정적이라 소비자가 `Page` 하나지만, 메타데이터가 이 조회를 쓰게 되는 순간 요청당
 *   2회가 된다(다른 목록과 같다).
 * ⚠ **쿠키를 보지 않고 항상 익명 클라이언트다** — 구단 표는 공개(`using (true)`)이고 "나"와 무관하다(`app/sitemap.ts`와 같은 판단).
 *   쿠키를 읽지 않아 이 라우트는 정적(`○`)이고 `ANON_REVALIDATE`가 ISR 주기가 된다.
 * ⚠ **다시 만드는 중의 조회 실패는 던진다** — 다른 화면처럼 접으면 본문 없는 HTML이 "성공한 렌더"로 멀쩡한 페이지를 갈아치운다. 던지면 Next가
 *   마지막 정상 페이지를 계속 내보낸다. 빌드 중에는 던지면 배포가 통째로 실패하므로 접는다. 딜 수도 같다.
 * ⚠ 딜 수는 **구단이 걸린 자리와 단계만** 받아(`buildClubDealCountsQuery`) 서버에서 세고, 내리는 것은 수뿐이다 — 딜을 통째로 받거나
 *   내리면 이 화면이 그리지 않는 수백 건이 응답·HTML에 실린다.
 */
const fetchClubs = cache(async (): Promise<ClubList> => {
  const nowMs = Date.now();
  try {
    const supabase = createSupabaseAnonClient();
    if (!supabase) return { nowMs };
    const [clubsResult, dealsResult] = await Promise.all([
      buildClubListQuery(supabase),
      buildClubDealCountsQuery(supabase, boardScopeStartIso(nowMs)),
    ]);
    const rows = prefetchedRows("[transfers/club] 구단 목록 조회", clubsResult);
    if (!rows) throw new Error("구단 목록을 받지 못했습니다");
    const dealRows = prefetchedRows("[transfers/club] 딜 수 조회", dealsResult);
    if (!dealRows && process.env.NEXT_PHASE !== PHASE_PRODUCTION_BUILD) throw new Error("구단별 딜 수를 받지 못했습니다");
    const dealCounts = dealRows && countClubDeals(dealRows.map((row) => buildClubDealSlots(row)));
    return { clubs: buildClubList(rows), dealCounts, nowMs };
  } catch (e) {
    unstable_rethrow(e);
    console.error("[transfers/club] 구단 목록 조회 실패:", e);
    if (process.env.NEXT_PHASE !== PHASE_PRODUCTION_BUILD) throw e;
    return { nowMs };
  }
});

export default async function Page() {
  const { clubs, dealCounts, nowMs } = await fetchClubs();
  return <TransferClubListView initialClubs={clubs} dealCounts={dealCounts} serverNowMs={nowMs} />;
}
