"use client";

import { ChevronDown, ChevronUp } from "lucide-react";
import { useMemo, useState } from "react";
import {
  GuideButton,
  type ReportSort,
  type TransferDeal,
  type TransferReport,
  ReportItem,
  groupReportsBySource,
  newestReportId,
  sortReports,
} from "@/entities/transfer";
import { cn, formatCount } from "@/shared/lib";
import { Icon, Skeleton, StaleBanner } from "@/shared/ui";

interface ReportTimelineProps {
  /** `undefined`면 아직 받지 못한 것(로딩 또는 실패) — `[]`는 "받았는데 없다" */
  reports: TransferReport[] | undefined;
  /** 보도들이 붙은 딜 — 공신력(배지·공신력순 정렬)이 이 딜의 구단으로 범위 등급을 푼다 */
  deal: TransferDeal;
  /** 타임라인 조회 실패 — 본문은 그대로 두고 이 자리에서만 알린다 */
  error: Error | null;
  onRetry: () => void;
  /** "읽는 법" — 시트는 스크롤 영역 밖에 둬야 해서 뷰가 한 벌 갖는다 */
  onOpenGuide: () => void;
  /** 기준 시각 — `serverNowMs ?? useNowMs()`는 뷰가 한다 */
  nowMs: number | null;
}

/** 펼친 출처 집합에서 하나를 뒤집는다 */
function toggled(opened: ReadonlySet<string>, key: string): ReadonlySet<string> {
  const next = new Set(opened);
  if (!next.delete(key)) next.add(key);
  return next;
}

const SORT_OPTIONS: { key: ReportSort; label: string }[] = [
  { key: "credibility", label: "공신력순" },
  { key: "latest", label: "최신순" },
];

/**
 * 보도 타임라인 패널의 내용 — 정렬(공신력순 · 최신순) + 목록. 항목 하나의 모양은 `ReportItem`(`@/entities/transfer`)이 갖는다 —
 * 보드의 오른쪽 판이 최신 보도를 같은 모양으로 그린다.
 *
 * - **가장 최근 보도**만 레일의 점이 잉크다 — 공신력순에서는 첫 항목이 최신이 아니므로 자리가 아니라 보도로 고른다
 *   (어느 정렬에서든 같은 보도가 잉크다).
 * - **공신력순은 같은 출처의 보도를 한 묶음으로 접는다** — 출처마다 가장 최근 보도 하나만 펼치고 앞선 보도는 "앞선 보도 N건"
 *   뒤에 둔다(누르면 펼치고 다시 누르면 접는다). 한 매체가 같은 이적설을 열 번 넘게 쓴 딜에서 타임라인이 같은 문장으로 찼고, 믿을 만한 다른 출처가 그 아래로 밀렸다.
 *   묶음은 표기와 등급이 모두 같은 보도다(`groupReportsBySource`) — 순서는 공신력순 그대로다. 최신순은 접지 않는다 — 시간 흐름을 읽는 자리다.
 *   ⚠ 접은 보도도 HTML에 남는다(`ReportItem`의 `hidden`) — 색인 대상 화면이다.
 * - 정렬은 받아 온 목록에서 이 컴포넌트가 한다(`sortReports`) — 쿼리 키에 넣으면 서버 프리페치와 키가 갈린다
 *   (댓글 정렬과 같은 이유). 공신력이 같으면 최신순이다. 보도가 하나뿐이면 정렬이 아무 일도 하지 않으므로 그리지 않는다(읽는 법만 남는다).
 * - `lg` 이상에서는 목록만 카드 안에서 스크롤한다(높이 상한 — 정렬 줄은 그 위에 남는다). 댓글 카드와 나란히 서는 폭이라
 *   보도가 많은 딜에서 타임라인 카드 하나가 화면을 끝없이 늘이지 않게 한다. 좁은 화면은 그대로 페이지가 스크롤한다 —
 *   페이지 안에 터치 스크롤을 하나 더 두면 갇히고, 그 폭은 스크롤바를 숨겨(`no-scrollbar`) 더 있다는 신호도 없다.
 *   ⚠ 스크롤바를 숨기지 않는다(보드의 오른쪽 판과 같은 판단). `overscroll-contain`을 걸지 않는다 — 목록 끝에서 휠이
 *   페이지로 이어져야 아래 섹션에 닿는다.
 *
 * ⚠ **제목 줄이 없다** — 좁은 화면에서는 탭이, 넓은 화면에서는 뷰가 단 제목이 제목과 건수를 대신한다.
 *   패널의 접근성 이름도 탭이 준다(`aria-labelledby` — 뷰가 패널을 감싼다).
 */
export function ReportTimeline({ reports, deal, error, onRetry, onOpenGuide, nowMs }: ReportTimelineProps) {
  const [sort, setSort] = useState<ReportSort>("credibility");
  const sorted = useMemo(() => (reports ? sortReports(reports, sort, deal) : undefined), [reports, sort, deal]);
  // 레일의 잉크 점 — 정렬과 무관하게 가장 최근 보도 하나(서버가 최신순으로 주지만 순서에 기대지 않는다)
  const latestId = useMemo(() => newestReportId(reports), [reports]);
  /** 펼친 출처(묶음의 열쇠) — 공신력순에서만 쓴다 */
  const [opened, setOpened] = useState<ReadonlySet<string>>(new Set());
  /** 출처마다의 묶음(`groupReportsBySource`) — 최신순이면 보도 하나가 묶음 하나다(접지 않는다) */
  const groups = useMemo(() => {
    if (sorted === undefined) return undefined;
    if (sort === "latest") return sorted.map((report) => ({ key: String(report.id), name: "", reports: [report] }));
    return groupReportsBySource(sorted, deal);
  }, [sorted, sort, deal]);

  return (
    // ⚠ 첫 항목 위에는 선이 없다 — 탭 바의 아래 선이 그 자리를 맡는다(두 줄이 겹쳐 굵어 보인다)
    <>
      {reports === undefined && error === null && (
        // 골격은 실제 항목(1행 메타 + 요지 두 줄)과 같은 높이다
        <div aria-hidden className="py-3">
          <Skeleton className="h-4 w-40" />
          <Skeleton className="mt-2 h-[42px] w-full" />
        </div>
      )}

      {reports === undefined && error !== null && (
        <p className="py-3 text-[12px] text-ink-mute">
          보도를 불러오지 못했어요.{" "}
          <button type="button" onClick={onRetry} className="hit-area underline underline-offset-2">
            다시 시도
          </button>
        </p>
      )}

      {/* 받아 둔 타임라인은 그대로 두고 최신화 실패만 알린다(data-and-state.md) */}
      {reports !== undefined && error !== null && <StaleBanner noun="보도" onRetry={onRetry} />}

      {reports !== undefined && reports.length === 0 && (
        <p className="py-3 text-[12px] text-ink-mute">아직 연결된 보도가 없어요.</p>
      )}

      {sorted !== undefined && sorted.length > 0 && (
        // 정렬 — 댓글 탭과 같은 형태(제자리에서 다시 늘어놓는 선택 토글이라 `aria-pressed`)
        // gap 16 — 두 버튼의 넓힌 누르는 영역(`hit-area`)이 겹치지 않는 간격
        <div className="flex gap-4 pb-1 pt-4">
          {sorted.length > 1 && SORT_OPTIONS.map((option) => (
            <button
              key={option.key}
              type="button"
              aria-pressed={sort === option.key}
              onClick={() => setSort(option.key)}
              className={cn(
                // 글자는 12px이지만 누르는 영역은 `hit-area`가 44px 이상으로 넓힌다
                "hit-area text-[12px] text-ink-mute md:text-ink-mute-2 transition-colors duration-150 ease-otb active:text-ink",
                sort === option.key && "font-medium text-ink md:text-ink",
              )}
            >
              {option.label}
            </button>
          ))}
          {/* 달 표시의 뜻은 이 줄에서 처음 필요해진다 — 공유 링크로 온 사람은 보드의 범례를 본 적이 없다 */}
          <GuideButton onClick={onOpenGuide} className="ml-auto" />
        </div>
      )}

      {sorted !== undefined && sorted.length > 0 && (
        // lg 높이 상한 — 스크롤 영역(`<main>`, lg에서 크기 컨테이너)의 70%라 박스가 늘 한 화면 안에 든다
        <ol className="lg:max-h-[70cqh] lg:overflow-y-auto">
          {groups?.flatMap(({ key, name, reports: [head, ...earlier] }) => {
            const isOpen = opened.has(key);
            return [
              <ReportItem key={head.id} report={head} deal={deal} latest={head.id === latestId} nowMs={nowMs} />,
              earlier.length > 0 && (
                // 레일(14px) + 간격만큼 들여 요지와 같은 선에서 시작한다. 아래 여백 14px — 목록 끝의 버튼도 넓힌 누르는 영역이
                // 스크롤 상자(lg)에 잘리지 않는다.
                // 좁은 화면은 버튼 자체가 44px이다 — 위 보도의 아래 여백에 겹쳐(`-mt`) 줄 간격은 그대로 둔다.
                // ⚠ 버튼은 대표 보도 바로 뒤, 펼쳐질 보도들 **앞**이다 — 누른 뒤 읽는 순서대로 새 내용이 이어진다(스크린리더·Tab).
                // ⚠ 펼친 뒤에도 버튼을 남긴다("접기") — 누른 버튼이 사라지면 키보드 포커스가 문서 맨 위로 떨어진다
                <li key={`more-${key}`} className="-mt-2.5 pb-0.5 pl-6 md:mt-0 md:pb-3.5">
                  <button
                    type="button"
                    onClick={() => setOpened(toggled(opened, key))}
                    className="hit-area inline-flex h-11 items-center gap-0.5 text-[12px] font-medium text-ink-mute transition-colors duration-150 ease-otb hover:text-ink active:text-ink md:h-auto"
                  >
                    <span className="sr-only">{name}의 </span>
                    {isOpen ? "앞선 보도 접기" : `앞선 보도 ${formatCount(earlier.length)}건`}
                    <Icon as={isOpen ? ChevronUp : ChevronDown} size={13} />
                  </button>
                </li>
              ),
              ...earlier.map((report) => (
                <ReportItem
                  key={report.id}
                  report={report}
                  deal={deal}
                  latest={report.id === latestId}
                  nowMs={nowMs}
                  hidden={!isOpen}
                />
              )),
            ];
          })}
        </ol>
      )}
    </>
  );
}
