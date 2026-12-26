import type { TransferClub, TransferDeal } from "../model/types";
import { isDeadStage, isSettledStage } from "./stage";

/**
 * 이름을 적는 구단 수의 상한 — 그 뒤는 `외 N`으로 센다. `CrestStack`이 겹치는 엠블럼 수도 이 값이라
 * 엠블럼 세 개와 이름 세 개가 **같은 구단**을 가리키고 `+N`과 `외 N`이 같은 수다.
 */
export const ROUTE_CLUB_LIMIT = 3;

/**
 * 구단을 한 줄에 하나씩 세우는 자리(경로 카드 `DealRouteCard` · 관심 구단 목록 `SuitorList`)의 상한 — 그 뒤는 `외 N곳`으로 센다.
 * 두 자리가 한 화면에 함께 서므로 같은 값을 쓴다. 열 곳이 넘는 루머에서 전부 세우면 아래 구역(성사 예측)이 화면 밖으로 밀렸다.
 */
export const CLUB_LIST_LIMIT = 5;

/**
 * 행선지 자리의 구단을 "유력"이라 말할 수 있는가 — 확실한 행선지 없이 관심 구단만 있는 **살아 있는** 루머뿐이다.
 * 결렬·부인은 유력하지 않고, 결과가 난 딜은 "유력"이 아니다. 목록 행과 상세 히어로가 같은 딜에 다른 말을 하지 않게 이 판정 하나를 쓴다.
 */
export function isLikelyDestination(deal: Pick<TransferDeal, "toClub" | "suitors" | "stage">): boolean {
  return deal.toClub === null && deal.suitors.length > 0 && !isDeadStage(deal.stage) && !isSettledStage(deal.stage);
}

/**
 * 행선지 자리에 놓을 구단들 — 확실한 행선지가 있으면 그것을 앞에, 그 밖의 관심 구단을 뒤에. 관심 구단만 있는 루머는 그 전부.
 * ⚠ 오피셜은 행선지가 확정이다 — 옛 루머의 관심 구단을 함께 놓으면 어느 쪽으로 갔는지 헷갈리므로 행선지 하나만 둔다.
 */
export function destinationClubs(deal: Pick<TransferDeal, "toClub" | "suitors" | "stage">): TransferClub[] {
  if (deal.toClub && deal.stage === "official") return [deal.toClub];
  return deal.toClub ? [deal.toClub, ...deal.suitors] : deal.suitors;
}

/**
 * 경로의 두 칸에 쓸 글자 — 구단이 없을 때 **왜 없는지**를 가른다("틀린 칸보다 빈 칸"의 빈 칸에도 뜻이 있다).
 *
 * - 출발이 없다: 자유계약이면 `FA`(소속이 없는 것이 사실이다), 아니면 `미확인`.
 * - 행선지가 없다: `미정` — 떠날 예정만 보도된 딜(계약 만료·이탈 의사)이라 아직 정해지지 않은 것이다.
 * - 행선지 자리에 구단이 여럿이다(`destinationClubs`): 앞 `ROUTE_CLUB_LIMIT`개를 `·`로 잇고 나머지는 `외 N`으로 센다 —
 *   전부 이으면 관심 구단이 다섯만 돼도 목록 행이 세 줄로 부풀어 이적료 칸을 밀어냈다. 첫 구단이 행선지로 읽히는
 *   것은 호출부가 `CrestStack`으로 엠블럼을 겹쳐 그려 "여럿"임을 함께 보여 줌으로써 막는다.
 *   ⚠ 상세 경로 카드는 이 글자를 쓰지 않고 구단을 **한 줄에 하나씩** `CLUB_LIST_LIMIT`곳까지 적는다(`DealRouteCard` — 딜 상세·보드의 오른쪽 판) —
 *   폭을 이름에 전부 내줄 수 있는 자리라 `·`로 잇지 않는다.
 *
 * 목록 행·미니 카드·소식 카드·상세 경로 카드(출발·단일 행선지)가 **이 하나**를 쓴다 — 각자 문구를 들면 같은 딜이 화면마다 다른 말을 한다.
 * `full`이면 정식명(상세 경로 카드), 아니면 약칭이다.
 */
export function routeLabels(
  deal: Pick<TransferDeal, "fromClub" | "toClub" | "isFreeAgent" | "suitors" | "stage">,
  { full = false }: { full?: boolean } = {},
): { from: string; to: string } {
  const name = (club: TransferClub) => (full ? club.name : club.shortName);
  const from = deal.fromClub ? name(deal.fromClub) : deal.isFreeAgent ? "FA" : "미확인";
  const clubs = destinationClubs(deal);
  const named = clubs.slice(0, ROUTE_CLUB_LIMIT).map(name).join(" · ");
  const rest = clubs.length - ROUTE_CLUB_LIMIT;
  const to = clubs.length === 0 ? "미정" : rest > 0 ? `${named} 외 ${rest}` : named;
  return { from, to };
}
