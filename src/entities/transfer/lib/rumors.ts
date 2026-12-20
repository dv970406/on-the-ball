import { type CredibilityDeal, credibilityOf, isTopCredibility } from "./credibility";
import { isDeadStage } from "./stage";
import type { TransferDeal, TransferDealListItem, TransferLatestReport } from "../model/types";

/** "최근 3일 소식" 캐러셀의 창 */
const RUMOR_CAROUSEL_WINDOW_MS = 3 * 24 * 60 * 60 * 1000;

/** 목록을 받은 시각과 화면의 기준 시각이 벌어진 만큼의 여유 — 화면을 열어 둔 채 다시 받으면 화면 쪽 창이 더 과거에서 시작한다 */
const GIST_MARGIN_MS = 24 * 60 * 60 * 1000;

/**
 * 목록이 이 딜의 **보도 요지를 그리는가** — 결렬·부인 행의 한 줄과 "최근 3일 소식" 카드, 두 자리뿐이다. 나머지 딜의 요지는 싣지 않는다
 * (`buildDealListItem`): 딜마다 붙는 요약·발췌가 목록 데이터의 절반이었는데 화면에는 열 건 남짓만 나온다.
 * ⚠ 캐러셀 조건은 `pickRecentRumors`와 같은 판정이고 창만 하루 넉넉하다(`GIST_MARGIN_MS`) — 조건이 갈리면 카드의 요지가 빈다.
 *   요지를 그리는 자리를 목록에 새로 만들면 여기부터 넓힌다(좁은 채로 두면 그 자리가 조용히 빈다).
 */
export function listShowsGist(
  deal: Pick<TransferDeal, "stage"> & CredibilityDeal,
  report: TransferLatestReport,
  nowMs: number,
): boolean {
  if (isDeadStage(deal.stage)) return true;
  const since = nowMs - RUMOR_CAROUSEL_WINDOW_MS - GIST_MARGIN_MS;
  return new Date(report.publishedAt).getTime() >= since && isTopCredibility(credibilityOf(report, deal));
}

/**
 * "최근 3일 소식" 캐러셀에 실을 딜 — 최신 보도가 **믿을 만한 출처**(🎖️ 매체 · 🌕🌖 기자 — `isTopCredibility`)이고
 * **3일 이내**인 것,
 * 보도 시각 내림차순.
 *
 * ⚠ 딜당 1건은 목록 select의 `latest` 임베딩(`limit 1`)이 이미 보장한다 — 여기서 다시 중복
 *   제거하지 않는다. 다만 최신 보도의 출처 등급이 낮으면 그 딜은 빠진다(그 앞의 믿을 만한 보도는 목록에
 *   실리지 않으므로). "3일 안의 믿을 만한 보도가 하나라도 있으면"으로 넓히려면 딜마다 보도
 *   전체를 실어야 한다 — 목록 응답을 그만큼 부풀릴 가치가 없다(의도한 트레이드오프).
 * ⚠ 결렬·부인 딜은 싣지 않는다 — 캐러셀은 살아 있는 이적설을 띄우는 자리이고, 죽은 딜은 보드의 "결렬·부인" 구간이 갖는다.
 * ⚠ 화면의 출처 뱃지(`CredibilityBadge`)와 **같은 등급**으로 고른다 — 표시와 채택 기준이 둘로 갈리지 않는다.
 * ⚠ **`nowMs`를 인자로 받는다**(`formatRelativeTime`·`trackedTransferWindow`와 같은 형태·같은 이유). 서버 시각이 있으면 그 값을
 *   넘긴다 — 렌더 중 시계를 읽으면 서버·클라 출력이 갈린다.
 */
export function pickRecentRumors(
  deals: readonly TransferDealListItem[],
  nowMs: number,
): TransferDealListItem[] {
  const since = nowMs - RUMOR_CAROUSEL_WINDOW_MS;
  return deals
    .filter((deal) => {
      const report = deal.latestReport;
      return (
        !isDeadStage(deal.stage) &&
        report !== null &&
        isTopCredibility(credibilityOf(report, deal)) &&
        new Date(report.publishedAt).getTime() >= since
      );
    })
    .sort(
      (a, b) =>
        // 위 filter가 `latestReport !== null`을 보장한다 — 타입이 좁혀지지 않아 `?.`로 받는다.
        // 시각으로 비교한다 — 문자열 비교는 소수 초를 생략한 표기를 뒤집는다(`sortReports`와 같은 이유)
        Date.parse(b.latestReport?.publishedAt ?? "") - Date.parse(a.latestReport?.publishedAt ?? ""),
    );
}
