// ⚠ `"use client"`가 없다 — 상호작용이 없는 렌더러라 서버 렌더 여지를 남긴다(`architecture.md`).
//    그래서 순수 함수는 배럴이 아니라 직접 경로로 가져온다(`credibility-badge.tsx`와 같은 이유).
import { ArrowUpRight } from "lucide-react";
import { cn } from "@/shared/lib/cn";
import { formatClockTime, formatRelativeTime } from "@/shared/lib/format";
import { Icon } from "@/shared/ui";
import { reporterName } from "../lib/reporter";
import type { CredibilityDeal } from "../lib/credibility";
import type { TransferReport } from "../model/types";
import { CredibilityBadge } from "./credibility-badge";

interface ReportItemProps {
  report: TransferReport;
  /** 그 보도가 붙은 딜 — 공신력 배지가 범위 등급을 이 딜의 구단으로 푼다 */
  deal: CredibilityDeal;
  /** 레일의 점을 잉크로 칠한다 — **가장 최근 보도** 하나만(정렬과 무관하게 같은 보도가 잉크다) */
  latest: boolean;
  /** 기준 시각 — `serverNowMs ?? useNowMs()`는 호출부가 한다 */
  nowMs: number | null;
  /**
   * 시각을 상대 표기 대신 **한국 시각의 시:분**으로 — 날짜가 이미 정해진 자리(날짜별 소식의 하루)다. 그 화면에서 "3일 전"은
   * 제목의 날짜와 같은 말을 되풀이하고, 색인에 굳으면 거짓이 된다.
   */
  clock?: boolean;
  /**
   * 접어 둔 항목 — HTML에는 남기고 가린다(같은 출처의 앞선 보도 — 딜 상세의 타임라인). 색인 대상 화면이라 조건부 렌더로 빼지 않는다.
   */
  hidden?: boolean;
}

/**
 * 보도 타임라인의 항목 하나(`<li>`) — 공신력 · 보도 주체 · 시간 / 요지. 행 전체가 원문 링크다.
 * 딜 상세의 보도 타임라인과 보드의 오른쪽 판(`widgets/deal-panel`)의 최신 보도가 같은 항목을 그린다.
 *
 * - 요지는 한국어 요약(없으면 영문 발췌 — 매퍼가 고른다)이고 두 줄에서 자른다. 없으면 그 행을 생략한다.
 * - 원문 주소는 `originalUrl`(원저자 주소 우선 — 매퍼가 정한다). 있으면 행 전체를 링크로 감싸고, 없으면 링크 없이 그린다.
 *   링크인 행은 시각 옆에 바깥으로 나가는 화살표를 단다(768px 미만 — 마우스가 없어 누르기 전에 주소를 볼 길이 없다). 뜻은 `sr-only` 글자가 진다.
 *   ⚠ `target=_blank`에는 `rel="noopener noreferrer"`가 필수다(탭 납치).
 * - 좌측 7px 점은 컨트롤이 아니라 **레일의 표시 요소**라 `rounded-full`이 알약 규칙의 대상이 아니다
 *   (`styling.md` "대상이 아닌 것").
 * ⚠ 부모는 `<ol>`이다 — 항목 사이 선은 이 항목이 갖고(`first:border-t-0`) 목록은 선을 긋지 않는다.
 */
export function ReportItem({ report, deal, latest, nowMs, clock, hidden }: ReportItemProps) {
  return (
    <li hidden={hidden} className="border-t border-hairline-cool first:border-t-0">
      {report.originalUrl ? (
        <a
          href={report.originalUrl}
          target="_blank"
          rel="noopener noreferrer"
          className={cn(
            ROW_CLASS,
            "rounded-sm transition-colors duration-150 ease-otb hover:bg-canvas-soft active:bg-ink/[0.08] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ink",
          )}
        >
          <ReportBody
            report={report}
            deal={deal}
            latest={latest}
            nowMs={nowMs}
            clock={clock}
          />
          <span className="sr-only">(원문, 새 창)</span>
        </a>
      ) : (
        <div className={ROW_CLASS}>
          <ReportBody
            report={report}
            deal={deal}
            latest={latest}
            nowMs={nowMs}
            clock={clock}
          />
        </div>
      )}
    </li>
  );
}

const ROW_CLASS = "grid grid-cols-[14px_1fr] gap-2.5 py-3";

/** 행의 내용 — 링크든 아니든 같은 것을 그린다 */
function ReportBody({ report, deal, latest, nowMs, clock }: Omit<ReportItemProps, "hidden">) {
  return (
    <>
      <span className="flex justify-center pt-[5px]" aria-hidden>
        <span
          className={cn(
            "size-[7px] rounded-full",
            latest ? "bg-ink" : "bg-hairline-strong",
          )}
        />
      </span>
      <div className="min-w-0">
        <div className="flex items-center gap-[7px] text-[12px]">
          <CredibilityBadge report={report} deal={deal} />
          <b className="truncate font-medium text-ink">
            {reporterName(report)}
          </b>
          <time
            dateTime={report.publishedAt}
            className="ml-auto shrink-0 whitespace-nowrap font-mono text-[11px] tabular-nums text-ink-mute md:text-ink-mute-2"
          >
            {clock
              ? formatClockTime(report.publishedAt)
              : formatRelativeTime(report.publishedAt, nowMs)}
          </time>
          {report.originalUrl && (
            <Icon as={ArrowUpRight} size={13} className="shrink-0 text-ink-mute md:hidden" />
          )}
        </div>
        {report.gist && (
          // ⚠ 두 줄에서 자른다 — 영문 발췌(최대 280자)는 4~5줄로 늘어 타임라인이 읽히지 않았다. 전문은 행의 링크(원문)가
          //   갖는다. CSS 클램프라 HTML에는 그대로 남는다(크롤러가 읽는 본문은 줄지 않는다).
          <p
            lang={report.gist.lang}
            className="mt-1.5 line-clamp-2 text-[14px] leading-[1.55] text-ink-secondary text-pretty"
          >
            {report.gist.text}
          </p>
        )}
      </div>
    </>
  );
}
