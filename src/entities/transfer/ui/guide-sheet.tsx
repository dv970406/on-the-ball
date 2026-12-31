"use client";

import { CircleHelp } from "lucide-react";
import { cn } from "@/shared/lib";
import { Icon, Sheet } from "@/shared/ui";
import { type ReactNode } from "react";
import { feeKindLabel } from "../lib/fee";
import { CredibilityMark } from "./credibility-badge";
import { DealFormMark } from "./deal-form-mark";
import { StatusBadge } from "./status-badge";

/**
 * 상태 뱃지 범례 — 위에서 아래로 진전 순서다. 뱃지는 목록이 그리는 것과 같은 컴포넌트라 모양이 어긋나지 않는다.
 * ⚠ 단계 하나가 뱃지 하나는 아니다 — 합의 임박은 메디컬·개인 조건·합의를 한 톤으로 접은 것이다(`STAGE_STATUS`).
 *   그래서 단계(`stage`)는 그 톤을 대표하는 값 하나만 든다.
 * ⚠ "세 곳"은 파이프라인의 문턱이다(`scripts/lib/transfer/corroborate.mjs`의 `CONFIRM_MIN_REPORTERS`) — 그 값을 바꾸면 이 문구도 함께 고친다.
 */
const STAGE_GUIDE = [
  { stage: "rumour", text: "구단이 관심을 보인다는 수준의 이적설이에요. 협상이 시작됐다는 뜻은 아니에요." },
  { stage: "talks", text: "구단 사이에 제안이 오가거나 협상이 진행 중이에요." },
  { stage: "medical", text: "개인 조건 합의, 메디컬 테스트, 구단 간 합의 중 하나까지 왔다고 기자·매체 세 곳 이상이 전했어요." },
  { stage: "here_we_go", text: "합의가 끝난 것으로 전해진 단계예요. 아직 공식 발표 전이에요." },
  { stage: "official", text: "구단이나 선수가 공식으로 발표했어요." },
  { stage: "collapsed", text: "협상까지 갔지만 깨졌다고 기자·매체 세 곳 이상이 전했어요." },
  { stage: "denied", text: "루머 단계에서 사실이 아니라고 기자·매체 세 곳 이상이 전했어요." },
] as const;

/**
 * 형태 표지 범례 — 표지는 목록이 그리는 것과 같은 컴포넌트(`DealFormMark`)라 모양이 어긋나지 않는다. 형태·조항만 넘긴다.
 * 완전 이적은 표지가 없어 범례에 넣지 않는다(마지막 줄의 글이 그것을 말한다).
 */
const FORM_GUIDE = [
  { form: "loan", loanClause: null, text: "소유권은 그대로 두고 다른 구단에서 뛰는 이적이에요." },
  { form: "loan", loanClause: "obligation", text: "조건이 맞으면 임대 구단이 완전히 사야 하는 임대예요. 옆의 금액은 그때의 금액이에요." },
  { form: "loan", loanClause: "option", text: "임대 구단이 원하면 완전히 살 수 있는 임대예요." },
  { form: "loan_convert", loanClause: null, text: "지금 임대로 뛰는 구단이 그 선수를 완전히 영입하려는 움직임이에요." },
] as const;

/**
 * 금액의 성격 범례 — 딜에 붙은 금액은 대부분 실제 이적료가 아니다. 이름은 화면과 같은 함수(`feeKindLabel`)로 만든다.
 * 임대료·조항 금액은 이름과 형태 범례가 이미 말해 넣지 않는다.
 */
const FEE_GUIDE = [
  { kind: "asking_price", text: "파는 구단이 부르는 금액이에요." },
  { kind: "bid", text: "사려는 구단이 낸 금액이에요. 받아들여졌다는 뜻은 아니에요." },
  { kind: "valuation", text: "구단이나 매체가 매긴 선수의 가치예요. 오간 금액이 아니에요." },
  { kind: "release_clause", text: "계약에 적힌 금액이에요. 이만큼 내면 소속 구단의 동의 없이 협상할 수 있어요." },
] as const;

/** 달 5단계 — 차오를수록 믿을 만하다(낮은 쪽부터 읽는다) */
const MOON_LEVELS = [1, 2, 3, 4, 5] as const;

/** 범례 한 줄 — 표지 폭이 제각각이라 칸을 고정한다(설명 글이 한 줄로 정렬된다) */
function GuideRow({ mark, markClassName = "pt-px", children }: { mark: ReactNode; markClassName?: string; children: ReactNode }) {
  return (
    <li className="flex items-start gap-3">
      <span className={cn("flex w-[72px] shrink-0 justify-start", markClassName)}>{mark}</span>
      <p className="min-w-0 flex-1 text-[13px] leading-[1.5] text-ink-secondary">{children}</p>
    </li>
  );
}

interface GuideButtonProps {
  onClick: () => void;
  className?: string;
}

/**
 * "읽는 법" 진입점 — 보드는 헤더 옆, 상세는 타임라인 머리의 작은 텍스트 버튼이다. 첫 방문에 시트를 자동으로 띄우지 않는다(보드는 SSR 첫 화면이라
 * 덮개가 첫 화면을 가리고, 묻지 않은 안내는 닫기부터 누르게 한다) — 궁금한 사람이 누르는 자리에 둔다.
 */
export function GuideButton({ onClick, className }: GuideButtonProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn("hit-area inline-flex shrink-0 items-center gap-1 whitespace-nowrap text-[12px] text-ink-mute transition-colors duration-150 ease-otb active:text-ink", className)}
    >
      <Icon as={CircleHelp} size={14} aria-hidden />
      읽는 법
    </button>
  );
}

/** 출처 공신력 범례 — 놓이는 자리가 여는 화면마다 달라(`GuideSheet`의 `lead`) 따로 둔다 */
function CredibilityGuide() {
  return (
    <>
      <h3 className="mt-5 text-[13px] font-medium text-ink">출처 공신력</h3>
      <ul className="mt-2.5 flex flex-col gap-3">
        <GuideRow mark={<CredibilityMark value={{ kind: "medal" }} />} markClassName="">
          오피셜에 가까울 만큼 믿을 만한 매체예요.
        </GuideRow>
        {/* 달 다섯은 표지 칸(72px)보다 넓다 — 칸에 넣으면 설명 글을 침범하므로 글 위에 한 줄로 세운다 */}
        <li>
          <span className="flex items-center gap-1.5">
            {/* 낮은 쪽부터 — 달이 차오르는 방향으로 읽힌다 */}
            {MOON_LEVELS.map((level) => (
              <CredibilityMark key={level} value={{ kind: "moon", level }} />
            ))}
          </span>
          <p className="mt-1.5 text-[13px] leading-[1.5] text-ink-secondary">
            달이 찰수록 믿을 만한 기자·매체예요. 같은 기자라도 잘 아는 구단·리그의 딜에서는 더 높게 매겨요. 표시가 없으면 아직 평가하지 않은 출처예요.
          </p>
        </li>
      </ul>
    </>
  );
}

interface GuideSheetProps {
  /**
   * 맨 앞에 세울 범례 — 여는 자리에서 궁금한 것이 먼저다. 보드는 목록의 뱃지(단계), 딜 상세는 타임라인의 달 표시(출처 공신력) 옆에서 연다.
   */
  lead?: "stage" | "credibility";
  open: boolean;
  onClose: () => void;
}

/**
 * 이적 소식 읽는 법 — 상태 뱃지(단계) · 형태 표지(임대) · 금액의 성격 · 출처 공신력(🎖️·달)이 무슨 뜻인지 한 장으로 설명하는 시트.
 * 보드와 딜 상세가 같은 시트를 연다(뷰끼리 import할 수 없어 이 레이어에 둔다 — 설명 대상이 전부 이 슬라이스의 표시다).
 *
 * ⚠ 텍스트와 잉크 그레이뿐이다 — 새 색·알약·그림자를 만들지 않는다. 뱃지·공신력 표시는 목록과 같은 컴포넌트를 그대로 쓴다.
 * ⚠ 시트 안에 시트·다이얼로그를 겹치지 않는다(`useFocusTrap`이 이중이 된다) — 읽기만 하는 한 장이다.
 * ⚠ 스크롤 영역(`<main>`) 밖에 렌더한다(`Sheet`가 `absolute`다 — 안에 두면 스크롤한 만큼 화면 밖에 뜬다).
 */
export function GuideSheet({ lead = "stage", open, onClose }: GuideSheetProps) {
  return (
    <Sheet open={open} onClose={onClose} label="이적 소식 읽는 법">
      <div className="px-5 pb-4">
        <h2 className="text-[17px] font-medium tracking-[-0.3px] text-ink">이적 소식, 이렇게 읽어요</h2>
        <p className="mt-1.5 text-[13px] leading-[1.5] text-ink-mute">
          여러 기자와 매체의 보도를 모아 딜마다 단계를 정해요. 오피셜 말고는 모두 보도를 기준으로 한 것이라 바뀔 수 있어요.
        </p>

        {lead === "credibility" && <CredibilityGuide />}

        <h3 className="mt-5 text-[13px] font-medium text-ink">단계</h3>
        <ul className="mt-2.5 flex flex-col gap-3">
          {STAGE_GUIDE.map(({ stage, text }) => (
            <GuideRow key={stage} mark={<StatusBadge stage={stage} />}>
              {text}
            </GuideRow>
          ))}
        </ul>

        <h3 className="mt-5 text-[13px] font-medium text-ink">형태</h3>
        <ul className="mt-2.5 flex flex-col gap-3">
          {FORM_GUIDE.map(({ form, loanClause, text }) => (
            <GuideRow key={`${form}-${loanClause ?? ""}`} mark={<DealFormMark deal={{ form, loanClause }} />}>
              {text}
            </GuideRow>
          ))}
        </ul>
        <p className="mt-3 text-[13px] leading-[1.5] text-ink-mute">
          표지가 없는 딜은 임대로 보도되지 않은 딜이에요. 경로는 선수를 보유한 구단에서 출발하고, 다른 구단에 임대 중이면 출발 아래에 ‘○○ 임대 중’으로 적어요.
        </p>

        <h3 className="mt-5 text-[13px] font-medium text-ink">금액</h3>
        <ul className="mt-2.5 flex flex-col gap-3">
          {FEE_GUIDE.map(({ kind, text }) => (
            <GuideRow key={kind} mark={<span className="text-[13px] font-medium text-ink">{feeKindLabel(kind)}</span>}>
              {text}
            </GuideRow>
          ))}
        </ul>

        {lead === "stage" && <CredibilityGuide />}
      </div>
    </Sheet>
  );
}
