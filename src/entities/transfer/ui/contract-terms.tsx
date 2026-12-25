// ⚠ `"use client"`가 없다 — 상호작용이 없는 렌더러라 서버 렌더 여지를 남긴다(`architecture.md`)
import type { ReactNode } from "react";
import { cn } from "@/shared/lib/cn";
import { dealFormLabel, } from "../lib/deal-form";
import { addOnTerms, feeKindLabel, formatFee } from "../lib/fee";
import type { TransferDeal } from "../model/types";

interface ContractTermsProps {
  deal: TransferDeal;
  className?: string;
}

/**
 * 계약 조건 — 형태 · 이적료 성격 · 옵션 · 임대료 · 주급 · 계약 · 직전 보도 금액을 한 줄씩(`<dl>`).
 * 넓은 화면의 딜 상세 곁 칸과 보드의 오른쪽 판(`widgets/deal-panel`)이 같은 목록을 그린다.
 *
 * - **금액에 딸린 줄(성격·옵션·직전 보도)은 이적료가 있을 때만** 둔다 — 비교할 금액이 없는 줄은 늘 `—`라 정보가 없다.
 * - **직전 보도는 금액만이다.** 그 보도의 시각은 딜에 없다(`prev_fee_amount`만 저장된다) — 지어내지 않는다.
 * - 주급·계약은 원문 표기 그대로다(원화 환산은 하지 않는다 — 하드코딩 환율은 거짓 숫자다).
 * - **형태는 알 때만** 둔다(완전 이적 포함) — 모르면 줄이 없다(완전 이적으로 짐작하지 않는다). 임대료는 대표 금액이 조항 금액일 때
 *   따로 저장된 원문 표기(`loanFeeText`)이고, 있을 때만 둔다.
 * - **값이 없는 줄은 두지 않는다** — 주급·계약·직전 보도도 보도된 값이 있을 때만이다. 전부 없으면 아무것도 그리지 않는다 — 제목을 단 구역은 호출부가
 *   `hasContractTerms`로 구역째 걷는다.
 *   `—` 둘만 남은 목록은 정보가 없는데 카드 한 장을 차지했다(대부분의 딜이 그랬다).
 */
export function ContractTerms({ deal, className }: ContractTermsProps) {
  const rows = contractTermRows(deal);

  return (
    <dl className={cn("text-[13px]", className)}>
      {rows.map((row) => (
        <div
          key={row.label}
          className="flex items-baseline justify-between gap-4 border-b border-hairline-cool py-2.5 last:border-b-0"
        >
          <dt className="shrink-0 text-ink-mute">{row.label}</dt>
          <dd className="min-w-0 text-right font-mono tabular-nums text-ink">{row.value}</dd>
        </div>
      ))}
    </dl>
  );
}

/**
 * 보도된 계약 조건이 하나라도 있는가 — 제목까지 단 구역으로 그리는 자리(딜 상세의 곁 칸)가 빈 구역을 통째로 걷는 데 쓴다.
 * 판정은 목록이 그리는 줄과 같은 함수다(따로 세면 "줄은 있는데 구역이 없다"가 생긴다).
 */
export function hasContractTerms(deal: TransferDeal): boolean {
  return contractTermRows(deal).length > 0;
}

function contractTermRows(deal: TransferDeal): { label: string; value: ReactNode }[] {
  const fee = (amount: number | null) => formatFee({ amount, currency: deal.feeCurrency });
  const rows: { label: string; value: ReactNode }[] = [];
  const form = dealFormLabel(deal);
  if (form !== null) rows.push({ label: "형태", value: <span className="font-sans">{form}</span> });
  if (deal.feeAmount !== null) {
    rows.push({ label: "이적료 성격", value: <span className="font-sans">{feeKindLabel(deal.feeKind, deal.loanClause)}</span> });
    const addOn = addOnTerms(deal);
    if (addOn !== null) rows.push({ label: "옵션", value: `+${addOn.add} · 최대 ${addOn.max}` });
  }
  // 대표 금액이 곧 임대료면 위의 금액 줄이 그것이다 — 같은 금액을 두 줄로 그리지 않는다
  if (deal.loanFeeText !== null && deal.feeKind !== "loan_fee") rows.push({ label: "임대료", value: deal.loanFeeText });
  if (deal.wageText !== null) rows.push({ label: "주급", value: deal.wageText });
  if (deal.contractText !== null) rows.push({ label: "계약", value: deal.contractText });
  const prev = deal.feeAmount !== null ? fee(deal.prevFeeAmount) : null;
  if (prev !== null) rows.push({ label: "직전 보도", value: prev });
  return rows;
}
