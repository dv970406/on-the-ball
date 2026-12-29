"use client";

import Link from "next/link";
import { useId, useState } from "react";
import { ChevronRight } from "lucide-react";
import { ROUTES } from "@/shared/config";
import { cn, formatCount } from "@/shared/lib";
import { Icon, LinkPending } from "@/shared/ui";
import { playerName } from "../lib/player-name";
import type { TransferDayEntry } from "../model/types";
import { ClubRoute } from "./club-route";
import { ReportItem } from "./report-item";
import { StatusBadge } from "./status-badge";

/** 휴대폰에서 접었을 때 보이는 보도 수 — 아래 `FOLDED_CLASS`의 `n+4`와 한 쌍이다 */
const FOLDED_REPORTS = 3;
const FOLDED_CLASS = "max-md:[&>li:nth-child(n+4)]:hidden";

interface DayEntryProps {
  entry: TransferDayEntry;
}

/**
 * 날짜별 소식의 딜 하나 — 머리(지금 상태 · 선수 · 경로)와 **그 날** 나온 보도(최신순).
 *
 * - 머리가 **통째로** 딜 상세로 가는 링크다(날짜 화면이 크롤러에게 딜로 가는 길이 된다). 아래 보도 줄은 원문으로 나가므로 머리 끝의
 *   화살표가 "앱 안의 딜 화면"을 가른다. ⚠ 머리 안에 링크를 넣지 않는다(경로의 엠블럼·구단 이름은 링크가 아니다).
 * - 휴대폰에서는 보도를 `FOLDED_REPORTS`건까지만 펴고 나머지는 버튼으로 연다 — 보도가 몰린 딜 하나가 두 화면을 차지했다. 하나만 남는
 *   접기는 하지 않는다. 가린 줄도 HTML에 남는다(색인 대상 화면 — `server-data.md`).
 * - 휴대폰에서는 요약을 자르지 않는다 — 이 화면은 하루의 요약을 읽는 자리다(`ReportItem`의 두 줄 제한을 `[lang]` 문단에서 푼다).
 * - 뱃지는 딜의 **지금** 상태다(그 날의 상태가 아니다 — `groupDayEntries` 주석). 보도 수는 그 날의 수다.
 * - 보도 시각은 시:분이다(`ReportItem`의 `clock`) — 날짜는 화면 제목이 말한다.
 * ⚠ 독립 콘텐츠라 `article`이다(링크로 감싼 목록 행이 아니다 — 안에 링크가 여럿이다). 제목은 `h3`다(h1 날짜 → h2 구간 → h3 선수).
 * ⚠ 링크 프리페치를 끈다 — 딜 상세는 loading 경계가 없는 동적 라우트라 뷰포트 프리페치가 받아 오는 것이 없다(`DealRow`와 같은 판단).
 */
export function DayEntry({ entry }: DayEntryProps) {
  const { deal, reports } = entry;
  const titleId = `day-deal-${deal.id}`;
  const listId = useId();
  const [open, setOpen] = useState(false);
  const foldable = reports.length > FOLDED_REPORTS + 1;
  return (
    <article aria-labelledby={titleId} className="border-t border-hairline-cool py-4 first:border-t-0">
      <header>
        <Link
          href={ROUTES.transfer(deal.id)}
          prefetch={false}
          // 누르는 면만 바깥으로 넓힌다(음수 여백 + 같은 안쪽 여백) — 글자의 자리는 그대로다. 아래는 첫 보도 줄과 겹치지 않게 4px까지다
          className="group relative -mx-2 -mb-1 -mt-2 flex items-center gap-2 rounded-md px-2 pb-1 pt-2 transition-colors duration-150 ease-otb active:bg-ink/[0.08]"
        >
          <div className="flex min-w-0 flex-1 flex-col gap-1.5">
            <div className="flex items-center gap-2">
              <StatusBadge stage={deal.stage} />
              <span className="font-mono text-[11px] tabular-nums text-ink-mute md:text-ink-mute-2">
                보도 {formatCount(reports.length)}건
              </span>
            </div>
            <h3 id={titleId} className="text-[16px] font-semibold leading-[1.3] tracking-[-0.3px] text-ink">
              <span className="underline decoration-transparent underline-offset-[3px] transition-colors duration-150 ease-otb group-hover:decoration-ink">
                {playerName(deal)}
              </span>
            </h3>
            <ClubRoute deal={deal} size={16} />
          </div>
          <Icon as={ChevronRight} size={16} className="shrink-0 text-ink-mute-2 md:hidden" />
          <LinkPending />
        </Link>
      </header>
      <ol id={listId} className={cn("mt-1 max-md:[&_p[lang]]:line-clamp-none", foldable && !open && FOLDED_CLASS)}>
        {reports.map((report, i) => (
          // 잉크 점은 그 딜의 **가장 최근 보도**만이다(`ReportItem` 계약) — 지난 날 화면의 첫 보도는 그 딜의 최신이 아닐 수 있다.
          //   그 딜의 최신 보도가 이 날에 있으면(딜의 최신 시각과 같으면) 그 한 건에만 찍는다
          <ReportItem
            key={report.id}
            report={report}
            deal={deal}
            latest={i === 0 && Date.parse(report.publishedAt) === Date.parse(deal.latestReportedAt)}
            nowMs={null}
            clock
          />
        ))}
      </ol>
      {foldable && (
        <button
          type="button"
          aria-expanded={open}
          aria-controls={listId}
          onClick={() => setOpen(!open)}
          className="flex min-h-11 w-full items-center justify-center rounded-sm text-[13px] font-medium text-ink-mute transition-colors duration-150 ease-otb active:bg-ink/[0.08] md:hidden"
        >
          {open ? "보도 접기" : `보도 ${formatCount(reports.length - FOLDED_REPORTS)}건 더 보기`}
        </button>
      )}
    </article>
  );
}
