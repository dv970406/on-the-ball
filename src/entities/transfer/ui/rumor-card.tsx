"use client";

// `memo`(훅)를 쓰는 조각이라 서버에서 렌더되지 않는다 → 지시어를 달고 `@/shared/lib`도 배럴로 가져온다(`architecture.md`).
import { ArrowRight } from "lucide-react";
import Link from "next/link";
import { memo } from "react";
import { ROUTES } from "@/shared/config";
import { cn, formatRelativeTime } from "@/shared/lib";
import { Icon } from "@/shared/ui";
import { reporterName } from "../lib/reporter";
import { loanNote } from "../lib/deal-form";
import { destinationClubs, routeLabels } from "../lib/route-label";
import type { TransferDealListItem, TransferLatestReport } from "../model/types";
import { StatusBadge } from "./status-badge";
import { FeeValue } from "./fee-value";
import { CredibilityBadge } from "./credibility-badge";
import { CrestStack } from "./crest-stack";
import { LinkPending } from "./link-pending";
import { DealFormMark } from "./deal-form-mark";
import { TransferCrest } from "./transfer-crest";
import { playerName } from "../lib/player-name";

interface RumorCardProps {
  deal: TransferDealListItem;
  /** 캐러셀에 실린 근거인 최신 1차 보도 — `pickRecentRumors`가 `null`이 아님을 보장한다 */
  report: TransferLatestReport;
  /** 기준 시각 — `serverNowMs ?? useNowMs()`는 뷰가 한다 */
  nowMs: number | null;
  /** 트랙의 첫 카드 — 첫 화면에 보이므로 엠블럼을 지연 로드하지 않는다 */
  priority?: boolean;
}

/**
 * "최근 3일 소식" 캐러셀의 300px 카드. 가로 스냅 트랙의 항목이라 `li` + `Link`.
 *
 * ⚠ **확률이 없다** — 푸터는 상태 뱃지 · 우측 이적료뿐(`확률 N%`는 보류).
 * ⚠ 보도 주체는 **목록·타임라인과 같은 한국어 표기**(`reporterName` — "벤 제이콥스")다. 소스 등록용 영어 라벨을
 *   쓰면 화면마다 같은 기자가 "Fabrizio Romano"·"파브리지오 로마노"로 갈린다.
 * ⚠ md+에서는 가로 트랙이 아니라 그리드의 칸이다 — 폭·높이를 칸에 맡기는 규칙과 넘친 카드 가리기는 카드마다 싣지 않고
 *   캐러셀 목록(`views/transfer-board`의 `RumorCarousel`)이 범위에 한 번 건다(`styling.md`). 이 카드는 그 목록 안에서만 그린다.
 * ⚠ 링크의 `data-deal-id`는 lg+에서 보드가 클릭을 가로채 오른쪽 판에 여는 표지다(`DealRow`와 같다).
 * ⚠ 경로는 폭에 따라 두 모양이다 — md+는 로고 40의 박스, 모바일은 로고 16의 한 줄(카드 높이를 줄여 첫 화면에 딜 행이 보이게).
 * ⚠ 요지는 2줄 클램프 + `min-h-10`으로 카드 높이를 맞춘다 — 요지가 없는 보도가 섞여도 트랙이
 *   들쭉날쭉하지 않게.
 * ⚠ `memo`·`prefetch={false}` — 사유는 `DealRow`와 같다(행을 고를 때마다 보드가 다시 그려진다 · 동적 상세의 뷰포트 프리페치는
 *   받아 오는 것이 거의 없고 2분할 폭에서는 클릭이 선택으로 가로채진다).
 */
export const RumorCard = memo(function RumorCard({ deal, report, nowMs, priority }: RumorCardProps) {
  const name = playerName(deal);
  const route = routeLabels(deal);
  const destinations = destinationClubs(deal);
  // 임대 중인 선수 — 경로 밖의 상태라 이름 아래 한 줄로(`ClubRoute`와 같은 판단. 이 카드는 경로를 직접 그린다)
  const note = loanNote(deal);

  return (
    <li className="relative w-[300px] shrink-0 snap-start">
      <Link
        href={ROUTES.transfer(deal.id)}
        prefetch={false}
        data-deal-id={deal.id}
        className="block rounded-lg border border-hairline bg-canvas px-4 py-3.5 transition-colors duration-150 ease-otb active:bg-canvas-soft"
      >
        <div className="flex items-center gap-[7px] text-[12px] text-ink">
          <CredibilityBadge report={report} deal={deal} />
          <span className="truncate font-medium">{reporterName(report)}</span>
          <time
            dateTime={report.publishedAt}
            className="ml-auto shrink-0 whitespace-nowrap font-mono text-[11px] tabular-nums text-ink-mute-2"
          >
            {formatRelativeTime(report.publishedAt, nowMs)}
          </time>
        </div>

        {/* 경로 블록 — 3열 `1fr 40px 1fr`, 로고 40(여럿이면 22를 겹치고 그쪽 칸을 넓힌다) + 약칭. 행선지만 500 ink. 모바일(<md)에서는 아래 한 줄이 대신한다 */}
        <div
          className={cn(
            "mt-4 mb-3.5 grid max-md:hidden items-center rounded-md border border-hairline-cool bg-canvas-soft py-3.5",
            destinations.length > 1 ? "grid-cols-[minmax(0,1fr)_18px_minmax(0,1.25fr)]" : "grid-cols-[minmax(0,1fr)_40px_minmax(0,1fr)]",
          )}
        >
          <span className="flex min-w-0 flex-col items-center gap-[7px] whitespace-nowrap text-[12px] text-ink-mute">
            <TransferCrest club={deal.fromClub} size={40} priority={priority} />
            <span className={cn("max-w-full truncate", destinations.length === 1 && "px-1")}>
              {route.from}
            </span>
          </span>
          <span className="flex justify-center text-ink">
            <Icon as={ArrowRight} size={18} />
            <span className="sr-only">, 행선지 </span>
          </span>
          <span className="flex min-w-0 flex-col items-center gap-[7px] text-[12px] font-medium text-ink">
            {destinations.length > 1 ? (
              // 겹친 엠블럼 넷(셋 + `+N` — 76px)이 가장 좁은 카드(193px)의 제 칸에 들도록 작게 — 28이어도 화살표 위로 나갔다. 높이는 하나짜리와 맞춘다
              <span className="flex h-10 items-center">
                <CrestStack clubs={destinations} size={22} />
              </span>
            ) : (
              <TransferCrest club={destinations[0] ?? null} size={40} priority={priority} />
            )}
            {/* 관심 구단이 여럿이면 `routeLabels`가 접은 글자(앞 셋 + `외 N`)를 두 줄까지 흘린다(`ClubRoute`와 같은 판단) */}
            <span className={destinations.length > 1 ? "line-clamp-2 px-1 text-center md:break-keep" : "max-w-full truncate whitespace-nowrap px-1"}>
              {route.to}
            </span>
          </span>
        </div>

        <h3 className="truncate text-[20px] font-medium leading-[1.2] tracking-[-0.6px] text-ink max-md:mt-3">
          {name}
        </h3>
        {/*
          모바일 경로 한 줄 — 로고 16 + 약칭. 이름은 말줄임이지만 이 줄은 하이라이트 카드의 요약이고, 전체 경로는 아래 목록
          행과 상세 카드가 적는다. 큰 경로 블록(로고 40 + 박스)이 카드 높이의 4분의 1을 먹어 첫 화면에 딜 행이 거의 안 보였다.
          ⚠ `md:hidden` ↔ 위 블록의 `max-md:hidden`은 한 쌍이다 — 하나만 바꾸면 두 경로가 함께 보이거나 둘 다 사라진다.
          ⚠ 숨겨진 쪽은 접근성 트리에서도 빠진다(`display: none`) — 스크린리더에는 경로가 한 번만 읽힌다.
        */}
        <p className="mt-1.5 flex items-center gap-1.5 text-[12px] text-ink-mute md:hidden">
          <TransferCrest club={deal.fromClub} size={16} priority={priority} />
          <span className="min-w-0 truncate">{route.from}</span>
          <Icon as={ArrowRight} size={12} className="shrink-0 text-ink" />
          <span className="sr-only">, 행선지 </span>
          {destinations.length > 1 ? (
            <CrestStack clubs={destinations} size={16} />
          ) : (
            <TransferCrest club={destinations[0] ?? null} size={16} priority={priority} />
          )}
          <span className="min-w-0 truncate font-medium text-ink">{route.to}</span>
        </p>
        {note && <p className="mt-1 truncate text-[11px] text-ink-mute">{note}</p>}
        <p
          lang={report.gist?.lang}
          className="mt-1.5 line-clamp-2 min-h-10 text-[13px] leading-[1.55] text-ink-secondary text-pretty"
        >
          {report.gist?.text}
        </p>

        <div className="mt-3 flex items-center gap-2 border-t border-hairline-cool pt-3">
          <StatusBadge stage={deal.stage} />
          {/* 형태 표지(임대) — 진전과 다른 축이라 뱃지 옆에 따로 선다 */}
          <DealFormMark deal={deal} />
          <FeeValue deal={deal} className="ml-auto shrink-0 text-[15px] text-ink" />
        </div>
        <LinkPending />
      </Link>
    </li>
  );
});
