"use client";

import { useId, useMemo } from "react";
import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import {
  ContractTerms,
  DealInfoLine,
  DealRouteCard,
  FeeHighlight,
  ReportFlowChart,
  ReportItem,
  SuitorList,
  feeLabel,
  hasContractTerms,
  type TransferDeal,
  headlineReports,
  isSettledStage,
  playerName,
  useTransferReportsQuery,
  newestReportId,
  DealStatusLine,
} from "@/entities/transfer";
import { useDealPredictionQuery } from "@/entities/prediction";
import { PredictionCard } from "@/features/predict-deal";
import { WatchToggle } from "@/features/watch-transfer";
import { ROUTES } from "@/shared/config";
import { cn, formatCount, } from "@/shared/lib";
import { Icon, Skeleton, StaleBanner, buttonClassName } from "@/shared/ui";
import { useDwell } from "./use-dwell";

interface DealPanelProps {
  /**
   * 보드가 받아 둔 딜(목록·소식·관심 딜 캐시의 것, 거기 없으면 한 건 조회의 것) — 관심 토글의 낙관적 갱신이 그 캐시들을 고치므로
   * 누르는 즉시 이 판이 따라온다
   */
  deal: TransferDeal;
  /** 뷰가 정한 쿼리 스코프(세션 복원 전에는 서버가 본 사용자) — 예측 조회·관심 토글이 이 키를 쓴다 */
  userId: string | undefined;
  /** 기준 시각 — `serverNowMs ?? useNowMs()`는 뷰가 계산해 넘긴다 */
  nowMs: number | null;
  /**
   * 판이 실제로 보이는가(넓은 화면의 2분할) — 보드는 판을 **늘 렌더**하고(SSR 포함) 좁은 화면에서는 CSS로 숨긴다.
   * 거짓이면 판은 조회를 하나도 열지 않는다.
   */
  active: boolean;
  /** 비로그인이 누른 동작(`~하려면`) — 뷰가 `SignInDialog` 한 벌을 연다 */
  onSignInRequired: (action: string) => void;
}

/**
 * 최신 보도 몇 건을 보여 주는가 — 나머지는 "전체 보기"(딜 상세)가 갖는다.
 * 고르는 판정은 `headlineReports`다(요약 있는 보도 중 최신, 없으면 최신) — 상세의 공유 카드 설명과 같은 판정이라, 판정 전·이적과
 * 무관한 영문 기사가 가장 최근이어도 판의 첫 줄이 되지 않는다. 전체 타임라인은 "전체 보기"가 그대로 갖는다.
 */
const LATEST_REPORTS = 3;

/**
 * 조회를 열기 전에 한 딜에 머무는 시간 — J/K로 목록을 훑는 동안 지나가는 딜마다 조회(보도·예측)를 열지 않게 한다.
 * 사람이 판을 읽기 시작하는 시간보다 짧다(그 사이 Skeleton이 자리를 잡는다).
 */
const DWELL_MS = 150;

/**
 * 딜 패널 — 넓은 화면의 이적 보드에서 고른 딜을 오른쪽에 펼치는 판. 부모 높이를 채우고 본문은 스스로 스크롤하며,
 * 아래에 "전체 화면" 링크와 관심 토글을 고정한다.
 *
 * - **보드가 판을 늘 렌더한다(SSR 포함)** — 넓은 화면의 첫 페인트에 판 제목이 곧바로 그려지게(LCP). 그래서 판의 머리
 *   (뱃지·이름·정보줄·경로·이적료·계약·관심 구단)는 **목록 데이터만으로** 그리고, 렌더 중에 창 폭·미디어 쿼리·시계를 읽지 않는다
 *   (서버 HTML과 첫 클라이언트 렌더가 같다 — 시각은 `nowMs` prop뿐이다).
 * - 판 안의 조회(보도 타임라인·성사 예측)는 서버 프리페치 없는 클라이언트 조회이고, **`active`가 참인 채로 같은 딜에
 *   `DWELL_MS` 머문 뒤에만** 연다(`useDwell`). 좁은 화면(판이 숨겨진 자리)에서는 하나도 나가지 않고, 목록을 키보드로 훑을 때
 *   지나간 딜마다 조회가 쌓이지 않는다. 열리기 전과 도착 전에는 Skeleton이고, 이미 받아 둔 캐시가 있으면 기다리지 않고 그린다
 *   (`enabled`가 꺼져 있어도 캐시는 읽힌다). 실패는 그 자리에서만 알린다(본문은 목록 캐시의 딜이라 늘 있다).
 * - 딜 본문은 **목록 캐시의 값**(`deal` prop)으로 그린다 — 관심 토글의 낙관적 갱신이 목록·상세 캐시를 함께 고치므로 다시 받을
 *   필요가 없다. 목록 select에 없는 것은 없다(상세 단건과 같은 컬럼 + 최신 보도 1건).
 * - 에메랄드는 하단의 관심 토글 하나다(`WatchToggle`) — "전체 화면"은 `secondary`, 예측 카드는 잉크다.
 * - 판 본문의 스크롤바를 숨기지 않는다(보드의 판·레일과 같은 판단 — 넓은 화면에서는 스크롤할 수 있다는 표시가 막대뿐이다).
 * ⚠ 상세로 가는 두 링크("전체 보기"·"전체 화면")는 프리페치를 끈다(`prefetch={false}` — 사유는 `DealRow`와 같다: loading 경계가
 *   없는 동적 상세라 뷰포트 프리페치가 빈 라우터 트리만 받아 온다). 켜 두면 판이 딜마다 새로 마운트되어 고를 때마다 두 건씩 나간다.
 * ⚠ 로그인 안내를 여기서 그리지 않는다 — `Dialog`가 `absolute`라 이 판 안에 두면 판 기준으로 뜬다. 뷰가 한 벌 갖는다.
 * ⚠ 단계 흐름선·보도 이적료 추이·관심 구단 비중(%)은 그리지 않는다 — 공개 데이터가 뱃지와 다른 판정이거나(보도별 단계·금액)
 *   그 수치가 저장돼 있지 않다(관심 구단은 순서뿐). 직전 보도도 금액만이다(그 보도의 시각은 딜에 없다).
 */
export function DealPanel({ deal, userId, nowMs, active, onSignInRequired }: DealPanelProps) {
  const titleId = useId();
  // 보드가 딜마다 판을 재마운트(`key`)하므로 머문 시간도 딜마다 처음부터 잰다
  const dwelt = useDwell(active, DWELL_MS);
  const enabled = active && dwelt;
  const reports = useTransferReportsQuery({ dealId: deal.id, enabled });
  const prediction = useDealPredictionQuery({ dealId: deal.id, userId, enabled });
  const latest = useMemo(
    () => (reports.data ? headlineReports(reports.data, LATEST_REPORTS) : undefined),
    [reports.data],
  );
  // 레일의 잉크 점은 **가장 최근 보도** 하나다(`ReportItem`) — 위 목록이 요약 있는 보도만 골랐으면 첫 항목이 최신이 아닐 수 있다
  const newestId = useMemo(() => newestReportId(reports.data), [reports.data]);

  return (
    <section aria-labelledby={titleId} className="flex h-full min-h-0 flex-col bg-canvas">
      <div className="min-h-0 flex-1 overflow-y-auto px-6 pb-8 pt-5">
        <header>
          <DealStatusLine deal={deal} nowMs={nowMs} />
          <h2
            id={titleId}
            className="mt-3 text-pretty text-[26px] font-semibold leading-[1.2] tracking-[-0.8px] text-ink"
          >
            {playerName(deal)}
          </h2>
          <DealInfoLine deal={deal} />
        </header>

        <DealRouteCard deal={deal} className="mt-4" />

        {/* 이적료도 계약 조건도 모르는 딜(루머의 대부분)은 상자를 두지 않는다 — "미공개" + "아직 없어요"만 든 상자가 판의 첫 화면을 차지했다 */}
        {feeLabel(deal).kind === "unknown" && !hasContractTerms(deal) ? (
          <p className="mt-4 text-[13px] text-ink-mute">이적료·계약 조건은 아직 보도되지 않았어요.</p>
        ) : (
          <div className="mt-5 rounded-lg border border-hairline p-4">
            <FeeHighlight deal={deal} />
            {hasContractTerms(deal) && <ContractTerms deal={deal} className="mt-3 border-t border-hairline-cool" />}
          </div>
        )}

        {/* 이적료 다음은 최신 보도다 — "지금 무슨 일이 있었나"가 흐름 차트·관심 구단·예측보다 먼저 읽힌다 */}
        <section className="mt-7">
          <div className="flex items-baseline justify-between">
            <h3 className="section-title">{latest?.[0] && latest[0].id !== newestId ? "주요 보도" : "최신 보도"}</h3>
            <Link
              href={ROUTES.transfer(deal.id)}
              prefetch={false}
              className="hit-area text-[12px] font-medium text-ink-mute hover:text-ink"
            >
              전체 보기<span className="sr-only"> — 보도 {formatCount(deal.reportCount)}건</span>
            </Link>
          </div>
          {latest === undefined && reports.error === null && (
            <div aria-hidden className="mt-2">
              <Skeleton className="h-4 w-40" />
              <Skeleton className="mt-2 h-[42px] w-full" />
            </div>
          )}
          {/* 받아 둔 보도는 그대로 두고 최신화 실패만 알린다 — 받지 못한 실패는 위 보도 흐름이 이미 알렸다 */}
          {latest !== undefined && reports.error !== null && (
            <div className="mt-2">
              <StaleBanner noun="보도" onRetry={() => reports.refetch()} />
            </div>
          )}
          {latest !== undefined && latest.length > 0 && (
            <ol className="mt-1">
              {latest.map((report) => (
                <ReportItem key={report.id} report={report} deal={deal} latest={report.id === newestId} nowMs={nowMs} />
              ))}
            </ol>
          )}
        </section>

        <ReportFlowChart
          className="mt-7"
          title={<h3 className="section-title">보도 흐름</h3>}
          reports={reports.data}
          deal={deal}
          error={reports.error}
          onRetry={() => reports.refetch()}
          nowMs={nowMs}
        />

        <section className="mt-7">
          <div className="flex items-baseline justify-between">
            <h3 className="section-title">관심 구단</h3>
            <span className="text-[11px] text-ink-mute-2">유력한 순</span>
          </div>
          <SuitorList deal={deal} className="mt-1.5" />
        </section>

        {/* 성사 예측 — 결과가 나오면(합의 완료·오피셜) 닫힌다. 다음 창 일정이 없으면 카드가 그려지지 않는다 */}
        <PredictionCard
          className="mt-6"
          headingLevel="h3"
          dealId={deal.id}
          settled={isSettledStage(deal.stage)}
          prediction={prediction.data}
          error={prediction.error}
          onRetry={() => prediction.refetch()}
          userId={userId}
          nowMs={nowMs}
          onSignInRequired={onSignInRequired}
        />
      </div>

      {/* 하단 고정 줄 — 판의 유일한 에메랄드 CTA는 관심 토글이다(활성 시 `primary` — `buttonClassName`이 갖는다) */}
      <footer className="border-t border-hairline-cool bg-canvas px-6 py-3">
        <div className="flex gap-2">
          <Link
            href={ROUTES.transfer(deal.id)}
            prefetch={false}
            className={cn(buttonClassName({ variant: "secondary" }), "shrink-0")}
          >
            전체 화면
            <Icon as={ArrowUpRight} size={16} />
          </Link>
          <div className="min-w-0 flex-1">
            <WatchToggle
              dealId={deal.id}
              watched={deal.isWatched}
              onSignInRequired={() => onSignInRequired("관심 목록에 담으려면")}
            />
          </div>
        </div>
      </footer>
    </section>
  );
}
