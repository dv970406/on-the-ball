import { isDeadStage } from "./stage";
import type { TransferDeal, TransferDealListItem } from "../model/types";

/** "지금 주목할 소식"의 창 — 이 안에 새 보도가 나온 딜을 먼저 싣는다 */
const SPOTLIGHT_WINDOW_MS = 3 * 24 * 60 * 60 * 1000;
/** 보드 머리의 소식 카드 수 — 넓은 화면의 한 줄이다 */
const SPOTLIGHT_LIMIT = 3;

/**
 * 목록이 이 딜의 **보도 요지를 그리는가** — 결렬·부인 행의 한 줄뿐이다. 나머지 딜의 요지는 싣지 않는다(`buildDealListItem`):
 * 딜마다 붙는 요약·발췌가 목록 데이터의 절반이었는데 화면에는 몇 건만 나온다.
 * ⚠ 요지를 그리는 자리를 목록에 새로 만들면 여기부터 넓힌다(좁은 채로 두면 그 자리가 조용히 빈다).
 */
export function listShowsGist(deal: Pick<TransferDeal, "stage">): boolean {
  return isDeadStage(deal.stage);
}

const reportedMs = (deal: Pick<TransferDeal, "latestReportedAt">) => Date.parse(deal.latestReportedAt);

/**
 * "지금 주목할 소식"에 실을 딜 — **최근 3일 안에 새 보도가 나온 살아 있는 딜을 보도가 많은 순으로**, 모자라면 그 밖의 딜을
 * 최신 보도순으로 채운다(최대 `SPOTLIGHT_LIMIT`건).
 *
 * ⚠ 조건에 맞는 딜이 없어도 비우지 않는다 — 이적 창이 닫힌 조용한 주에도 보드의 머리는 "가장 최근에 움직인 딜"을 말한다.
 *   창 안의 딜만 싣다가 한 건도 없으면 구역이 통째로 사라져 첫 화면이 날마다 다른 모양이 됐다.
 * ⚠ 결렬·부인 딜은 싣지 않는다 — 살아 있는 이적설을 띄우는 자리이고, 죽은 딜은 보드의 "결렬·부인" 구간이 갖는다.
 * ⚠ **`nowMs`를 인자로 받는다**(`formatRelativeTime`·`trackedTransferWindow`와 같은 형태·같은 이유). 서버 시각이 있으면 그 값을
 *   넘긴다 — 렌더 중 시계를 읽으면 서버·클라 출력이 갈린다.
 */
export function pickSpotlightDeals<T extends Pick<TransferDealListItem, "stage" | "latestReportedAt" | "reportCount">>(
  deals: readonly T[],
  nowMs: number,
): T[] {
  const since = nowMs - SPOTLIGHT_WINDOW_MS;
  const live = deals.filter((deal) => !isDeadStage(deal.stage));
  // 시각으로 비교한다 — 문자열 비교는 소수 초를 생략한 표기를 뒤집는다(`sortReports`와 같은 이유)
  const byLatest = (a: T, b: T) => reportedMs(b) - reportedMs(a);
  const hot = live.filter((deal) => reportedMs(deal) >= since).sort((a, b) => b.reportCount - a.reportCount || byLatest(a, b));
  const rest = live.filter((deal) => reportedMs(deal) < since).sort(byLatest);
  return [...hot, ...rest].slice(0, SPOTLIGHT_LIMIT);
}

/**
 * "내 소식"에 실을 딜 — **내가 담은 딜과 응원 구단이 걸린 딜**을 최신 보도순으로(최대 `SPOTLIGHT_LIMIT`건). 걸리는 자리는 구단
 * 필터와 같다(`clubCodes`가 출발·행선지·관심 구단·임대 구단 어디에든 있으면 — 호출부가 `dealClubs`로 넘긴다).
 * ⚠ 결렬·부인도 싣는다 — 담아 둔 딜이 깨진 것은 그 사람에게 소식이다.
 */
export function pickMyDeals<T extends Pick<TransferDealListItem, "isWatched" | "latestReportedAt">>(
  deals: readonly T[],
  isMine: (deal: T) => boolean,
): T[] {
  return deals
    .filter((deal) => deal.isWatched || isMine(deal))
    .sort((a, b) => reportedMs(b) - reportedMs(a))
    .slice(0, SPOTLIGHT_LIMIT);
}
