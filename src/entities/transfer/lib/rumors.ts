import { isDeadStage } from "./stage";
import type { TransferDeal } from "../model/types";

/**
 * 목록이 이 딜의 **보도 요지를 그리는가** — 결렬·부인 행의 한 줄뿐이다. 나머지 딜의 요지는 싣지 않는다(`buildDealListItem`):
 * 딜마다 붙는 요약·발췌가 목록 데이터의 절반이었는데 화면에는 몇 건만 나온다.
 * ⚠ 요지를 그리는 자리를 목록에 새로 만들면 여기부터 넓힌다(좁은 채로 두면 그 자리가 조용히 빈다).
 */
export function listShowsGist(deal: Pick<TransferDeal, "stage">): boolean {
  return isDeadStage(deal.stage);
}
