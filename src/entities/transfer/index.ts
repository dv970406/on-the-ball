// ⚠ "use client" 모듈 포함 — 서버에서는 model/types·api/mappers·api/list-query와
//    lib/stage·lib/route-label·lib/player-name·lib/fee를 직접 import한다(허용 목록은 `check-conventions.mjs`).
//
// ⚠ **다른 레이어가 소비하지 않는 것은 올리지 않는다.** `TransferClubRow`·`TransferNewsRow`·
//    `TransferDealWatchRow`·`STAGE_GROUP`·`isDeadStage`·`ClubRoute`·
//    `WatchMark`는 이 슬라이스 안에서만 쓰여 배럴에서 뺐다. `check:conventions`가 이 유형을
//    **잡지 못하므로**(상대 경로 소비도 "현역"으로 센다) 손으로 지킨다.
export type {
  ReportSort,
  // 응원 구단(조회·고르는 화면·쓰기 훅)이 구단 한 건을 주고받는다
  TransferClub,
  TransferDay,
  TransferDaySummary,
  TransferDeal,
  TransferDealListItem,
  TransferGroupKey,
  TransferLeague,
  TransferReport,
  TransferSort,
} from "./model/types";
// ⚠ 딜 형태(임대)의 표기·필터 — 보드의 형태 필터(`?type=loan`)·읽는 법 시트, 상세·판의 형태 표지가 쓴다. 서버 page(제목)는
//    `lib/deal-form` 직접 경로로 쓴다(`lib/deal-meta`가 그 경로로 가져간다)
export type { TransferTypeFilter } from "./lib/deal-form";
export { clauseNote, dealMatchesType, isLoanForm, loanNote, parseTransferType } from "./lib/deal-form";
// ⚠ 리그 시트가 5개 리그를 이 순서로 그린다 — 손으로 다시 적지 않는다(망라성 가드가 여기 있다)
export { TRANSFER_LEAGUES } from "./model/types";
export { transferKeys } from "./api/keys";
// ⚠ 상한은 서버 안전한 api/mappers에 있다 — 목록 SSR이 같은 값을 써야 하고 화면이 잘림을 말한다
export { TRANSFER_DEAL_LIMIT } from "./api/mappers";
// ⚠ 하루에 싣는 보도 상한 — 날짜별 소식 화면이 잘림을 말한다(상한은 서버 안전한 api/mappers에 있다)
export { TRANSFER_DAY_REPORT_LIMIT } from "./api/mappers";
// ⚠ 서버가 다른 사용자로 그린 목록의 자리 표시용 사본 — 관심 표시를 캐시에 사실처럼 앉히지 않는다
// ⚠ 딜을 대표하는 보도(요약 있는 최신 → 없으면 최신) — 보드 오른쪽 판이 쓴다. 상세 page(서버)는 `api/mappers` 직접 경로로 같은 함수를 쓴다
export { headlineReports } from "./api/mappers";
export {
  useSeededDealListQuery,
  useTransferDealQuery,
  useTransferReportsQuery,
  // 응원 구단 — 5대 리그 구단 목록과 내가 고른 구단. 쓰기는 `features/follow-club`
  useTransferClubListQuery,
  useFollowedClubsQuery,
  // 날짜별 소식 — 하루의 소식과 최근 날짜 목록(공개 화면이라 "나"와 무관하다)
  useTransferDayQuery,
  useTransferDayListQuery,
} from "./api/queries";
// ⚠ 구단을 늘어놓는 순서(정식명순)의 단일 소스 — 낙관적 갱신이 조회와 같은 순서로 끼워 넣어야 항목이 튀지 않는다
export { compareClubs } from "./api/mappers";
// ⚠ 구간 순서·라벨은 구간 점프 칩(빈 구간도 0건으로 그린다)이 직접 돈다 — `groupDeals`는 빈 구간을 뺀다
export { GROUP_LABEL, GROUP_ORDER } from "./lib/stage";
// ⚠ 단계 → 상태 톤 — 보드의 구간 머리가 뱃지와 같은 판정으로 "이 구간의 상태가 하나인가"를 본다.
//    서버 page(og description)는 배럴이 아니라 `lib/stage` 직접 경로로 쓴다(배럴이 클라이언트 모듈을 담는다)
export { STAGE_STATUS } from "./lib/stage";
// ⚠ 정렬 → 분류 순서다. 안정 정렬·빈 구간 제외 규칙을 이 둘이 단독으로 소유한다
export { groupDeals, groupReportsBySource, newestReportId, sortDeals, sortReports } from "./lib/sort";
// 보드 머리의 소식 카드에 실을 딜 — 내 소식(관심 딜·응원 구단) · 지금 주목할 소식(최근 보도가 몰린 딜)
export { pickMyDeals, pickSpotlightDeals } from "./lib/rumors";
// ⚠ URL 파라미터 해석과 리그·구단 필터 — 링크가 만드는 주소와 보드가 읽는 주소가 같은 판정을 써야 한다
export {
  dealHasClub,
  dealClubs,
  dealInLeague,
  dealIsWatched,
  parseTransferClub,
  parseTransferLeague,
  parseTransferSort,
  parseTransferWatch,
} from "./lib/league";
// 보드의 이름 검색 — 걸리는 구단은 구단 필터와 같은 자리(`dealClubs`)다
export { clubMatchesSearch, dealMatchesSearch, searchTerm } from "./lib/deal-search";
// ⚠ 구단 화면의 영입·방출·임대 선수 구역 — 걸리는 자리는 보드의 구단 필터(`dealHasClub`)와 같다
export { splitClubDeals } from "./lib/club-deals";
// 딜에 걸린 5대 리그 구단(구단 화면이 있는 구단) — 딜 상세가 구단 화면으로 잇는다
export { dealLeagueClubs } from "./lib/club-deals";
// ⚠ 하루의 소식을 보드의 구간으로 — 구간은 딜의 지금 단계다
export { groupDayEntries } from "./lib/day";
// 날짜별 소식의 딜 하나(머리 + 그 날의 보도)
export { DayEntry } from "./ui/day-entry";
// ⚠ 루머 구간의 접기 — 식은 루머·열기 상위 판정을 뷰가 다시 짜지 않는다
// 잠잠한 루머(30일 무소식)는 구간 밖으로 빼고 보드의 건수에서도 뺀다
export { splitHotRumors, splitQuietRumors } from "./lib/rumor-heat";
// ⚠ 진행 중 구간의 소구간(합의 임박·협상 중) — 뱃지 톤과 같은 갈림
export { isSettledStage, splitProgress } from "./lib/stage";
// ⚠ 이적료 표기·범위·변동 판정 — 상세의 이적료 카드가 쓴다(목록 UI는 같은 슬라이스라 상대 경로). `feeDelta`는 그 카드가
//    "직전 보도 대비" 칸을 변동이 있을 때만 두려고 판정만 가져간다(그리는 것은 `FeeDelta`)
export { addOnTerms, feeDelta, feeKindLabel, feeLabel, formatFee, formatFeeRange } from "./lib/fee";
// ⚠ 경로 두 칸의 문구(FA·미확인·미정·외 N)의 단일 소스 — 상세 경로 카드와 목록 UI가 같은 말을 한다
export { destinationClubs, isLikelyDestination, routeLabels } from "./lib/route-label";
// ⚠ 선수 표시명(`playerKo ?? player`)의 단일 소스 — 목록·카드·상세 제목·`<title>`이 같은 이름을 그린다
export { playerName } from "./lib/player-name";
// ⚠ 이적료 칸은 금액 · FA(확인된 자유계약) · 미공개 셋 중 하나다 — 빈 이적료를 FA로 추정하지 않는다
export { FeeValue } from "./ui/fee-value";
export { DealRow } from "./ui/deal-row";
export { DealTable } from "./ui/deal-table";
export { DealMiniCard } from "./ui/deal-mini-card";
// 보드 머리의 소식 카드(내 소식 · 지금 주목할 소식)
export { SpotlightCard, type SpotlightReason } from "./ui/spotlight-card";
// 상세 화면(`views/transfer-detail`)이 그리는 조각들 — 목록 UI는 같은 슬라이스라 상대 경로로 가져간다
export { StatusBadge } from "./ui/status-badge";
// 공신력 표시 하나 — 서비스 소개(`views/about`)가 등급 범례를 뱃지와 같은 모양으로 그린다
export { CredibilityMark } from "./ui/credibility-badge";
// 이적 소식 읽는 법(단계·형태·금액·공신력 범례) — 보드와 딜 상세가 같은 시트를 연다
export { GuideButton, GuideSheet } from "./ui/guide-sheet";
export { FeeDelta } from "./ui/fee-delta";
export { TransferCrest } from "./ui/transfer-crest";
// 딜 상세(`views/transfer-detail`)와 보드의 오른쪽 판(`widgets/deal-panel`)이 **함께** 그리는 조각들 —
// views와 widgets는 서로 import할 수 없어 이 레이어에 둔다(데이터를 받아 그리기만 한다 — features를 모른다)
export { DealInfoLine } from "./ui/deal-info-line";
export { DealRouteCard } from "./ui/deal-route-card";
export { ReportItem } from "./ui/report-item";
export { DealStatusLine } from "./ui/deal-status-line";
export { FeeHighlight } from "./ui/fee-highlight";
export { ContractTerms, hasContractTerms } from "./ui/contract-terms";
export { SuitorList } from "./ui/suitor-list";
// ⚠ 보도 흐름 — 날짜·출처 등급만 그린다(보도별 단계·이적료는 뱃지와 다른 판정이라 싣지 않는다)
export { ReportFlowChart } from "./ui/report-flow-chart";
