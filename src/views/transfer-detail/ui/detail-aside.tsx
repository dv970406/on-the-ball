import type { ReactNode } from "react";
import { ContractTerms, SuitorList, type TransferDeal, hasContractTerms } from "@/entities/transfer";
import { WIDE_CARD } from "./detail-card";

interface DetailAsideProps {
  deal: TransferDeal;
  predictionCard: ReactNode;
}

/**
 * 곁 칸 — 넓은 화면의 오른쪽 360px(관심 구단 · 계약 조건 · 성사 예측). 좁은 화면에서는 통째로 걷힌다(`hidden` — 랜드마크도 접근성 트리에서 빠진다).
 * 관심 담기는 여기 없다 — 히어로의 이적료 아래에 선다(`DealHero`).
 *
 * ⚠ sticky에 **높이 상한과 내부 스크롤**을 함께 건다(`max-h-[100cqh]` + `overflow-y-auto`). 곁 칸의 높이는 관심 구단 수에 따라 1,000px를 넘기도 해서,
 *   상한 없이 고정하면 화면보다 긴 아래 구역(성사 예측)이 화면 밖에 붙은 채 본문을 끝까지 내려야 보인다. "세로가 넉넉할 때만 고정" 같은 고정 높이 판정은
 *   곁 칸 높이를 모르므로 반드시 어긋난다.
 * ⚠ 상한은 **스크롤 영역(`<main>`)의 높이**다(`100cqh` — `<main>`이 넓은 화면에서 크기 컨테이너다). 상단 바 높이를 calc로 옮겨 적지 않는다 — 바 높이가
 *   바뀌어도 따라온다. `cqh`는 `<main>`의 아래 여백(`pb-12`, 48px)을 뺀 내용 상자를 재므로 위 `top-6`(24px)과 합쳐 아래에도 24px이 남는다.
 * ⚠ **스크롤바는 칸 밖(오른쪽 여백)에 둔다** — 자리를 차지하는 스크롤바(Windows·"스크롤 막대 항상 보기")가 그 폭만큼 구역을 좁혀 오른쪽 끝이 히어로와
 *   어긋났다. 곁 칸 상자를 내용 폭(`w-max` = 안쪽 360px + 막대 자리)으로 두고 막대 자리를 늘 비워 두면(`scrollbar-gutter: stable`) 구역은 360px 열에 그대로
 *   서고 막대만 열 오른쪽으로 비어져 나간다. 막대 폭은 브라우저·설정마다 달라(0·11·15px) 음수 여백으로 옮겨 적지 않는다. 비어져 나가는 자리는 `<main>`의
 *   좌우 여백(`lg:px-8`) 안이다 — 그 여백을 막대 폭보다 좁히지 않는다.
 * ⚠ **계약 조건은 보도된 값이 있을 때만 구역을 둔다**(`hasContractTerms`) — 대부분의 딜에 없어서 "아직 없어요" 한 줄이 제목까지 단 구역을 차지했다.
 */
export function DetailAside({ deal, predictionCard }: DetailAsideProps) {
  return (
    <aside
      aria-label="관심 구단·계약·예측"
      className="hidden lg:sticky lg:top-6 lg:col-start-2 lg:row-start-2 lg:block lg:max-h-[100cqh] lg:w-max lg:overflow-y-auto lg:[scrollbar-gutter:stable]"
    >
      <div className="flex w-[360px] flex-col gap-6">
        <section aria-labelledby="detail-suitors-heading" className={WIDE_CARD}>
          <div className="flex items-baseline justify-between">
            <h2 id="detail-suitors-heading" className="section-title">
              관심 구단
            </h2>
            <span className="text-[11px] text-ink-mute-2">유력한 순</span>
          </div>
          <SuitorList deal={deal} className="mt-1.5" />
        </section>
        {hasContractTerms(deal) && (
          <section aria-labelledby="detail-terms-heading" className={WIDE_CARD}>
            <h2 id="detail-terms-heading" className="section-title">
              계약 조건
            </h2>
            <ContractTerms deal={deal} className="mt-1.5" />
          </section>
        )}
        {predictionCard}
      </div>
    </aside>
  );
}
