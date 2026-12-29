"use client";

import { SpotlightCard } from "@/entities/transfer";
import { cn } from "@/shared/lib";
import { type BoardQuery, boardHref } from "../lib/board-href";
import type { BoardSpotlight } from "../model/use-transfer-board";
import { BoardLink } from "./board-link";

/** 곁 링크·버튼의 모양 — 글자 링크(누르는 영역은 `hit-area`가 44px로 넓힌다) */
const SIDE_ACTION = "hit-area shrink-0 whitespace-nowrap text-[12px] font-medium text-ink-mute transition-colors duration-150 ease-otb hover:text-ink active:text-ink";

interface SpotlightProps {
  /** 비어 있으면 호출부가 구역 자체를 그리지 않는다 */
  spotlight: BoardSpotlight;
  nowMs: number | null;
  /** 오른쪽 판에 열린 딜 — 2분할이 서 있을 때만 값이 온다 */
  selectedId: number | null;
  /** 지금 필터(이 구역이 서는 보드는 필터가 없다) — "관심 딜만 보기"가 여기에 관심만 켠 주소를 만든다 */
  query: BoardQuery;
  /** 내가 담은 딜 수(필터 무관) — "관심 딜만 보기"를 담은 딜이 있을 때만 둔다 */
  watchedCount: number;
  isGuest: boolean;
  /** 비로그인이 "내 소식으로 보기"를 눌렀다 — 안내는 뷰가 한 벌 렌더한다 */
  onSignInRequired: (action: string) => void;
}

/**
 * 보드 머리의 소식 — **"내 소식"**(내가 담은 딜·응원 구단이 걸린 딜) 또는 **"지금 주목할 소식"**(최근 보도가 몰린 딜) 카드 석 장.
 * 좁은 화면은 가로 스냅 트랙, md+는 한 줄 그리드다.
 *
 * 보드를 연 사람이 가장 먼저 묻는 것은 "내가 보던 것에 무슨 일이 있었나"다 — 목록은 진전 순(오피셜부터)이라 그 답이 구간 여럿에
 * 흩어져 있다. 그래서 머리에서 한 번 모아 말한다. 담은 것이 없는 사람(비로그인 포함)에게는 지금 가장 시끄러운 딜을 보인다.
 *
 * ⚠ **필터도 검색도 없는 보드에만 선다**(뷰가 가른다) — 걸러진 목록 위에 필터와 무관한 카드를 두면 찾은 것이 아래로 밀린다.
 *   그래서 카드의 내용은 필터를 타지 않는다(`useTransferBoard`).
 * ⚠ 카드는 석 장이 상한이다(`SPOTLIGHT_LIMIT`) — 이 구역이 길어지면 목록이 첫 화면 밖으로 밀린다. 전부는 관심 필터·구단 칩이 갖는다.
 * ⚠ 곁의 "관심 딜만 보기"는 필터 링크다(`BoardLink` — 주소만 바꾼다). 비로그인의 "내 소식으로 보기"는 이동이 아니라 로그인
 *   안내를 여는 동작이라 `button`이다.
 * ⚠ 문구는 지금 되는 일만 말한다 — 담거나 응원하면 **여기에 모인다**. 소식을 보내 준다고 쓰지 않는다(`seo.md` 홈 화면 앱 절).
 */
export function Spotlight({ spotlight, nowMs, selectedId, query, watchedCount, isGuest, onSignInRequired }: SpotlightProps) {
  const { mine, entries } = spotlight;
  return (
    <section aria-labelledby="tm-spotlight-title" className="pt-3.5 md:pt-4 lg:pt-3.5">
      {/* 아래 여백 12px(768px 미만) — 곁 링크의 누르는 영역(44px)이 다음 줄의 카드에 가리지 않는 간격이다 */}
      <div className="flex items-baseline gap-2 px-5 pb-3 md:pb-2.5">
        <h2 id="tm-spotlight-title" className="shrink-0 text-[15px] font-medium tracking-[-0.3px] text-ink">
          {mine ? "내 소식" : "지금 주목할 소식"}
        </h2>
        <p className="min-w-0 truncate text-[12px] text-ink-mute">
          {mine ? "관심 딜·응원 구단" : isGuest ? "최근 보도가 몰린 딜" : "딜을 담거나 구단을 응원하면 여기에 모여요"}
        </p>
        <span className="ml-auto" />
        {mine && watchedCount > 0 && (
          <BoardLink href={boardHref({ ...query, watch: true })} className={SIDE_ACTION}>
            관심 딜만 보기
          </BoardLink>
        )}
        {!mine && isGuest && (
          <button
            type="button"
            onClick={() => onSignInRequired("내가 담은 딜과 응원 구단의 소식을 먼저 보려면")}
            className={SIDE_ACTION}
          >
            내 소식으로 보기
          </button>
        )}
      </div>
      {/* 카드 높이는 줄에서 가장 긴 카드에 맞춘다(경로가 두 줄로 꺾인 카드가 섞인다). md+ 그리드의 폭 규칙과 함께 여기 한 번 건다(`styling.md`) */}
      <ul
        className={cn(
          "no-scrollbar flex snap-x snap-mandatory gap-2.5 overflow-x-auto overflow-y-hidden scroll-px-5 px-5 pb-1",
          "[&>li>a]:h-full md:grid md:snap-none md:grid-cols-3 md:overflow-visible md:[&>li]:w-auto",
        )}
      >
        {entries.map(({ deal, reason }) => (
          <SpotlightCard key={deal.id} deal={deal} reason={reason} nowMs={nowMs} selected={deal.id === selectedId} />
        ))}
      </ul>
    </section>
  );
}
