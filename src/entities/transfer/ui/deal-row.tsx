"use client";

// `memo`(훅)를 쓰는 조각이라 서버에서 렌더되지 않는다 → 지시어를 달고 `@/shared/lib`도 배럴로 가져온다(`architecture.md`).
import Link from "next/link";
import { memo } from "react";
import { ROUTES } from "@/shared/config";
import { cn, formatRelativeTime } from "@/shared/lib";
import { feeLabel } from "../lib/fee";
import { reporterName } from "../lib/reporter";
import { destinationClubs } from "../lib/route-label";
import { isDeadStage } from "../lib/stage";
import type { TransferDealListItem } from "../model/types";
import { ClubRoute } from "./club-route";
import { FeeDelta } from "./fee-delta";
import { FeeValue } from "./fee-value";
import { StatusBadge } from "./status-badge";
import { CredibilityBadge } from "./credibility-badge";
import { LinkPending } from "./link-pending";
import { TransferCrest } from "./transfer-crest";
import { WatchMark } from "./watch-mark";
import { playerName } from "../lib/player-name";

/** 방금 나온 소식으로 치는 기간 — md+ 행이 그 시각을 진하게 그린다(표지 `data-fresh`, 그리는 것은 `DealTable`) */
const FRESH_MS = 24 * 60 * 60 * 1000;
/** 보도 수를 적는 하한 — 보도 한 건짜리(대부분)에 "보도 1"을 달면 행마다 같은 말이 되풀이된다 */
const MANY_REPORTS = 2;

interface DealRowProps {
  deal: TransferDealListItem;
  /**
   * 기준 시각 — `serverNowMs ?? useNowMs()`는 **뷰가 한다**(순서 규약은 `data-and-state.md`).
   * `null`이면 상대시각 대신 절대시각이 그려진다(`formatRelativeTime` 계약).
   */
  nowMs: number | null;
  /**
   * 접힌 행("더 보기" 전의 루머·긴 구간의 뒷장) — 자리와 **이름·상세 링크만** HTML에 남기고 가린다. 크롤러가 딜을 발견하고
   * J/K가 접힌 딜의 자리를 아는 데는 그것이면 된다. 칸까지 그리면 보이지 않는 행이 보드 HTML의 대부분을 차지한다(행마다 약 4.5KB).
   */
  hidden?: boolean;
  /**
   * 목록·상세 2분할(lg+)에서 오른쪽 판에 열린 딜인가 — 잉크 왼쪽 막대 + 옅은 배경.
   * ⚠ 판이 실제로 있을 때만 넘긴다(뷰가 판단한다) — 모바일에서는 "고른 딜"이라는 상태가 없다.
   */
  selected?: boolean;
}

/**
 * 목록 행(진행 중 · 루머 · 결렬·부인, md+에서는 모든 구간) — 링크로 감싼 리스트 행이라 `li` + `Link`다.
 *
 * 모바일 레이아웃: grid `minmax(0,1fr) auto` — 좌: 이름·경로 / 우: 이적료·변동폭 / 3행(meta)은 전폭.
 * 정렬선: `mx-2` + `px-3` = 콘텐츠 x=20 → 구간 제목·칩·카드와 같은 선.
 * md+ 레이아웃: **두 줄 행** — (상태) · 엠블럼 쌍 · 이름/경로 · 이적료/변동 · 출처/시각·보도 수. 열·**칸 배치**·디바이더·md+ 행 상자·포커스 링·
 * md+ 이름 줄바꿈은 전부 **표의 범위(`DealTable`)가** 표지(`data-deal-row`·`data-col`·`data-g`·`data-name`·`data-pos`·`data-dead`·
 * `data-who`·`data-sep`·`data-count`·`data-fresh`·`data-gist`)를 보고 건다. 이 행은 md+ 전용 클래스를 갖지 않고(백여 행에 같은
 * 문자열을 싣지 않는다 — `styling.md`) `DealTable` 안에서만 그린다.
 *
 * ⚠ 모바일 묶음 중 이름·경로 묶음과 메타 줄(`data-g="meta"`)은 md+에서 범위가 `contents`로 풀어 자식이 곧장 칸에 놓인다 — 같은 요소를
 *   두 벌 그리지 않으려는 배치다. 이적료 묶음(`data-g="money"`)은 상자째 한 칸이다. 범위는 묶음 안의 **순서**로 상태 뱃지(메타 줄의
 *   첫째)·이적료·변동폭(이적료 묶음의 첫째·둘째)·출처 이름(`data-who`의 마지막)을 찾는다(그 컴포넌트들에 표지 prop을 열지 않으려고)
 *   → 묶음 안 순서를 바꾸면 `DealTable`도 함께 고친다.
 * ⚠ **md+에만 보이는 것은 엠블럼 쌍(`data-col="crests"`)과 보도 수(`data-count`), 죽은 딜의 출처 칸뿐이다** — 나머지는 모바일 행의
 *   요소를 범위가 다시 놓는다. 엠블럼 쌍은 행을 훑는 닻이다: 출발(작게) › 행선지(크게)가 행마다 같은 자리에 선다. 행선지가 여럿이면
 *   가장 유력한 하나다(경로 줄의 `외 N곳`과 같은 구단 — `destinationClubs`의 첫째). 경로 줄의 엠블럼은 md+에서 범위가 가린다.
 * ⚠ 결렬 변형: 행 `bg-[#f5f5f5] grayscale`(`@theme` 동결이라 arbitrary hex — 흐림은 `opacity`가 아니라 `text-ink-mute` 토큰으로 낸다:
 *   `opacity`는 안쪽 `ink-mute-2` 글자까지 곱해 1.3~1.7:1까지 떨어졌다. `ink-mute`(#707070)는 이 배경에서 4.5:1을 넘는다),
 *   변동폭 생략(상태는 뱃지가 말한다), 모바일은 출처 대신 최신 보도 요지 1줄(`data-gist` — md+에서는 출처 칸이 대신 선다).
 *   **이름에는 취소선이 없다** — 행선지 약칭·이적료에만(`ClubRoute`가 진다). 고른 결렬 행도 회색 배경을 유지하고 막대만 더한다.
 * ⚠ 모바일 메타 줄(상태·출처·시각)은 **맨 위**에 선다(`order-first`) — 이 화면에서 가장 먼저 읽혀야 할 것이 상태(오피셜인가 루머인가)라
 *   이름·이적료 아래 셋째 줄에 두면 훑을 때 마지막에 읽힌다. DOM 순서는 그대로라 스크린리더 순서는 바뀌지 않는다.
 * ⚠ **값이 없는 칸은 비운다** — 이적료를 모르면 `미공개`를 적지 않고(행의 대부분이 그 말로 찼다 — 모른다는 것은 상세의 이적료 칸이
 *   말한다), 변동이 없으면 변동폭 줄을 두지 않고(`DealTable`이 `data-flat`을 접는다), 보도 수는 `MANY_REPORTS`건부터 적는다.
 *   ⚠ 이적료 묶음의 순서(이적료 → 변동폭)는 그대로다 — 이적료가 없으면 변동폭도 없다(`FeeDelta`).
 * ⚠ 시각의 `·`(`data-sep`)는 모바일에서 출처와 시각을 가르는 점이다 — md+에서는 시각이 둘째 줄 머리에 서므로 범위가 가린다.
 * ⚠ 이 행의 에메랄드는 `WatchMark`(관심)와 변동폭의 상승 화살표뿐이다.
 * ⚠ 렌더 중에 시계를 읽지 않는다 — 상대시각·방금 나온 소식 판정(`data-fresh`)은 `nowMs`를 받아 계산한다.
 * ⚠ 링크에 `data-deal-id`를 단다 — lg+에서 보드가 일반 클릭을 가로채 오른쪽 판에 연다(이벤트 위임이라 이 행은
 *   클릭 핸들러를 갖지 않는다). 가로채지 않으면 그대로 상세로 이동한다.
 * ⚠ 선택 막대는 `after:`다 — `before:`는 디바이더가 쓴다. 그림자(`inset` shadow)로 그리지 않는다(그림자 예외 목록 밖).
 * ⚠ `memo`다 — 보드는 행을 고를 때마다(주소의 `?deal=`) 다시 그려지는데, 바뀌는 행은 `selected`가 달라진 둘뿐이다.
 *   그래서 넘기는 값은 원시값이거나 목록 캐시의 같은 참조여야 한다(뷰가 지킨다).
 * ⚠ 링크 프리페치를 끈다(`prefetch={false}`) — 상세는 loading 경계가 없는 동적 라우트라 뷰포트 프리페치가 받아 오는 것이
 *   거의 없고(빈 라우터 트리), 2분할 폭에서는 클릭이 선택으로 가로채져 그마저 쓰이지 않는다. 행이 백여 개라 스크롤만으로
 *   요청이 행 수만큼 나갔다. 값이 정적이라 서버·클라 출력이 같다.
 */
export const DealRow = memo(function DealRow({ deal, nowMs, hidden, selected }: DealRowProps) {
  const name = playerName(deal);
  if (hidden) {
    return (
      <li hidden data-deal-row="">
        <Link href={ROUTES.transfer(deal.id)} prefetch={false} data-deal-id={deal.id}>
          {name}
        </Link>
      </li>
    );
  }

  const dead = isDeadStage(deal.stage);
  const report = deal.latestReport;
  const updated = formatRelativeTime(deal.latestReportedAt, nowMs);
  const fresh = nowMs !== null && nowMs - Date.parse(deal.latestReportedAt) < FRESH_MS;
  const hasFee = feeLabel(deal).kind !== "unknown";

  return (
    <li
      data-deal-row=""
      data-dead={dead ? "" : undefined}
      className={cn(
        "relative mx-2 rounded-md",
        dead && "bg-[#f5f5f5] grayscale",
        // 고른 행 — 잉크 왼쪽 막대. 죽은 딜은 회색 배경을 그대로 두고 막대만 더한다(옅은 배경이 회색을 덮으면 결렬 행이 아니게 보인다)
        selected && "lg:after:absolute lg:after:inset-y-0 lg:after:left-0 lg:after:w-[3px] lg:after:bg-ink lg:after:content-['']",
        selected && !dead && "lg:bg-canvas-soft",
      )}
    >
      <Link
        href={ROUTES.transfer(deal.id)}
        prefetch={false}
        data-deal-id={deal.id}
        aria-current={selected ? "true" : undefined}
        className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-[9px] rounded-md px-3 py-3 transition-colors duration-150 ease-otb active:bg-canvas-soft"
      >
        {/* md+ 전용 — 엠블럼 쌍(출발 › 행선지). 이름이 바로 옆에 있는 장식이라 접근성 트리에서 뺀다.
            ⚠ 자식은 엠블럼 둘뿐이다 — 사이의 방향 표시는 범위(`DealTable`)가 그리고, 둘째 자식을 그 뒤로 보낸다 */}
        <span data-col="crests" aria-hidden className="hidden">
          <TransferCrest club={deal.fromClub} size={22} />
          <TransferCrest club={destinationClubs(deal)[0] ?? null} size={30} className={dead ? "opacity-50" : undefined} />
        </span>

        <div className="min-w-0">
          {/* 화면의 계층이 h1(`BoardHeader`의 이적시장) → h2(구간) → h3(선수) */}
          <h3
            data-col="name"
            className={cn("flex items-center gap-[5px] text-[15px] font-medium leading-[1.3] tracking-[-0.3px] text-ink", dead && "text-ink-mute")}
          >
            {deal.isWatched && <WatchMark />}
            <span data-name="" className="truncate">
              {name}
            </span>
            {deal.position && (
              <span data-pos="" className="hidden shrink-0 text-[12px] font-normal text-ink-mute">
                {deal.position}
              </span>
            )}
          </h3>
          <ClubRoute deal={deal} size={16} data-col="route" className="mt-1.5" />
        </div>

        {/* ⚠ 묶음 안의 순서(이적료 → 변동폭)를 표의 범위(`DealTable`)가 쓴다 */}
        <div data-g="money" className="flex flex-col items-end gap-[3px] text-right">
          {hasFee && (
            <FeeValue
              deal={deal}
              className={cn(
                "text-[16px] leading-none tracking-[-0.5px]",
                dead ? "text-ink-mute line-through decoration-hairline-strong" : "text-ink",
              )}
            />
          )}
          {/* 죽은 딜은 변동폭을 그리지 않는다 — 결렬·부인은 같은 행의 상태 뱃지가 말한다 */}
          {!dead && <FeeDelta deal={deal} lead />}
        </div>

        {/* ⚠ 묶음의 첫째(상태 뱃지)를 표의 범위가 상태 칸으로 쓴다(구간 머리가 상태를 말하는 목록에서는 가린다) */}
        <div
          data-g="meta"
          className="order-first col-span-full flex min-w-0 items-center gap-2 text-[12px] text-ink-mute"
        >
          <StatusBadge stage={deal.stage} inline />
          {/* 결렬 사유 — 최신 보도 요지 1줄(한국어 요약, 없으면 영문 발췌). 모바일만이다(md+ 행에는 자리가 없다 — 상세 판이 말한다) */}
          {dead && report?.gist && (
            <span data-gist="" lang={report.gist.lang} className="min-w-0 flex-1 truncate text-[12px] text-ink-mute">
              {report.gist.text}
            </span>
          )}
          {/* 출처·시각 — 모바일은 메타 줄의 오른쪽 한 줄, md+는 출처 칸의 두 줄. 죽은 딜은 모바일에서 요지가 대신 서고 md+에만 보인다 */}
          <span
            data-col="source"
            className={dead ? "hidden" : "ml-auto inline-flex shrink-0 items-center gap-[5px] whitespace-nowrap text-ink-mute"}
          >
            {report && (
              // ⚠ 묶음의 마지막(출처 이름)을 표의 범위가 md+에서 말줄임한다
              <span data-who="" className="inline-flex items-center gap-[5px]">
                <CredibilityBadge report={report} deal={deal} />
                <span>{reporterName(report)}</span>
              </span>
            )}
            <span className="font-mono text-[11px] tabular-nums text-ink-mute">
              <span data-sep="">· </span>
              <time dateTime={deal.latestReportedAt} data-fresh={fresh ? "" : undefined}>
                {updated}
              </time>
              {deal.reportCount >= MANY_REPORTS && (
                <span data-count="" className="hidden font-sans">
                  {" · 보도 "}
                  {deal.reportCount}
                  <span className="sr-only">건</span>
                </span>
              )}
            </span>
          </span>
        </div>
        <LinkPending />
      </Link>
    </li>
  );
});
