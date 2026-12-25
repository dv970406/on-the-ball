"use client";

// `memo`(훅)를 쓰는 조각이라 서버에서 렌더되지 않는다 → 지시어를 달고 `@/shared/lib`도 배럴로 가져온다(`architecture.md`).
import Link from "next/link";
import { memo } from "react";
import { ROUTES } from "@/shared/config";
import { cn, formatCount, formatRelativeTime } from "@/shared/lib";
import { feeLabel } from "../lib/fee";
import { playerName } from "../lib/player-name";
import { isDeadStage } from "../lib/stage";
import type { TransferClub, TransferDealListItem } from "../model/types";
import { ClubRoute } from "./club-route";
import { FeeDelta } from "./fee-delta";
import { FeeValue } from "./fee-value";
import { LinkPending } from "./link-pending";
import { StatusBadge } from "./status-badge";
import { TransferCrest } from "./transfer-crest";
import { WatchMark } from "./watch-mark";

/** 이 딜이 머리의 소식에 실린 까닭 — 카드 첫 줄이 말한다 */
export type SpotlightReason =
  | { kind: "watch" }
  /** 내 응원 구단이 걸린 딜 — 그 구단 */
  | { kind: "club"; club: TransferClub }
  /** 최근 보도가 몰린 딜 */
  | { kind: "reports" };

interface SpotlightCardProps {
  deal: TransferDealListItem;
  reason: SpotlightReason;
  /** 기준 시각 — `serverNowMs ?? useNowMs()`는 뷰가 한다(`DealRow`와 같은 계약) */
  nowMs: number | null;
  /** 목록·상세 2분할(lg+)에서 오른쪽 판에 열린 딜인가 — 잉크 테두리. 판이 실제로 있을 때만 넘긴다(`DealRow`와 같다) */
  selected?: boolean;
}

/**
 * 보드 머리의 소식 카드("내 소식" · "지금 주목할 소식") — 까닭 한 줄 · 선수 · 경로 · 상태와 이적료. 가로 스냅 트랙의 항목이라 `li` + `Link`.
 *
 * ⚠ **까닭을 첫 줄에 적는다** — 같은 모양의 카드가 "내가 담은 딜"인지 "내 구단의 딜"인지 "지금 보도가 몰린 딜"인지를 사용자가
 *   추측하지 않게. 관심 딜은 목록 행과 같은 표시(`WatchMark`)를 쓴다.
 * ⚠ 보도 요지를 그리지 않는다 — 목록은 결렬·부인 행의 요지만 싣는다(`listShowsGist`). 요지는 눌러 연 판·상세가 말한다.
 * ⚠ 이적료를 모르면 그 자리를 비운다(`DealRow`와 같은 판단 — `미공개`를 카드마다 적지 않는다).
 * ⚠ md+에서는 가로 트랙이 아니라 그리드의 칸이다 — 폭·높이를 칸에 맡기는 규칙은 카드마다 싣지 않고 목록이 범위에 한 번 건다
 *   (`views/transfer-board`의 `Spotlight`). 이 카드는 그 목록 안에서만 그린다.
 * ⚠ 링크의 `data-deal-id`는 lg+에서 보드가 클릭을 가로채 오른쪽 판에 여는 표지다(`DealRow`와 같다).
 * ⚠ `memo`·`prefetch={false}` — 사유는 `DealRow`와 같다(행을 고를 때마다 보드가 다시 그려진다 · 동적 상세의 뷰포트 프리페치는
 *   받아 오는 것이 거의 없고 2분할 폭에서는 클릭이 선택으로 가로채진다).
 */
export const SpotlightCard = memo(function SpotlightCard({ deal, reason, nowMs, selected }: SpotlightCardProps) {
  const dead = isDeadStage(deal.stage);
  return (
    <li className="relative w-[272px] shrink-0 snap-start">
      <Link
        href={ROUTES.transfer(deal.id)}
        prefetch={false}
        data-deal-id={deal.id}
        aria-current={selected ? "true" : undefined}
        className={cn(
          "flex flex-col rounded-lg border bg-canvas px-4 py-3.5 transition-colors duration-150 ease-otb active:bg-canvas-soft focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink",
          selected ? "border-hairline lg:border-ink" : "border-hairline",
        )}
      >
        <div className="flex items-center gap-1.5 text-[12px] text-ink-secondary">
          {reason.kind === "watch" && (
            <>
              <WatchMark />
              <span aria-hidden>관심 딜</span>
            </>
          )}
          {reason.kind === "club" && (
            <>
              <TransferCrest club={reason.club} size={16} />
              <span className="truncate">{reason.club.shortName}</span>
            </>
          )}
          {reason.kind === "reports" && <span>보도 {formatCount(deal.reportCount)}건</span>}
          <time
            dateTime={deal.latestReportedAt}
            className="ml-auto shrink-0 whitespace-nowrap font-mono text-[11px] tabular-nums text-ink-mute"
          >
            {formatRelativeTime(deal.latestReportedAt, nowMs)}
          </time>
        </div>

        <h3 className="mt-2.5 truncate text-[17px] font-medium leading-[1.3] tracking-[-0.4px] text-ink">
          {playerName(deal)}
        </h3>
        <ClubRoute deal={deal} size={16} className="mt-1.5" />

        {/* 상태와 이적료는 카드 바닥에 붙인다 — 경로가 두 줄로 꺾인 카드와 한 줄인 카드의 바닥선이 같다 */}
        <div className="mt-auto flex items-center gap-2 pt-3">
          <StatusBadge stage={deal.stage} />
          {feeLabel(deal).kind !== "unknown" && (
            // 좁은 칸(1024px의 석 장)에서는 변동폭이 금액 아래로 내려간다 — 한 줄에 우기면 카드 밖으로 나간다
            <span className="ml-auto flex min-w-0 flex-wrap items-baseline justify-end gap-x-1.5 gap-y-1">
              {/* 깨진 딜(내 소식에는 실린다)의 금액은 행과 같이 지운 값으로 그린다 — 변동폭도 말하지 않는다 */}
              <FeeValue
                deal={deal}
                className={cn(
                  "text-[15px] leading-none tracking-[-0.4px]",
                  dead ? "text-ink-mute line-through decoration-hairline-strong" : "text-ink",
                )}
              />
              {!dead && <FeeDelta deal={deal} className="[&[data-flat]]:hidden" />}
            </span>
          )}
        </div>
        <LinkPending />
      </Link>
    </li>
  );
});
