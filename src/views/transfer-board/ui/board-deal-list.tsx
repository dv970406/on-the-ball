"use client";

import { useEffect, useRef } from "react";
import { DealRow, DealTable, type TransferDealListItem } from "@/entities/transfer";
import { observerRoot, screenScroller } from "@/shared/lib";
import { Button, Skeleton } from "@/shared/ui";

/** 이어 받기가 쥐는 값 — 목록 조회(`useBoardDealsQuery`)의 상태를 뷰가 옮겨 준다 */
export interface BoardDealListMore {
  /** 받을 장이 더 있는가 */
  hasNext: boolean;
  /**
   * 끝까지 받았는가 — `!hasNext`와 같지 않다. 조건이 바뀌어 새 목록을 기다리는 동안(이전 목록이 자리 표시로 남아 있다)에는
   * 더 받지도 않고 끝도 아니다 — 그때 끝이라고 말하면 탭을 누를 때마다 "다 봤어요"가 한순간 비친다.
   */
  ended: boolean;
  /** 다음 장을 받는 중인가 */
  loading: boolean;
  /** 다음 장을 받다 실패했는가 — 실패하면 스스로 다시 받지 않고 "다시 시도"를 세운다 */
  failed: boolean;
  /** 다음 장을 받는다 — 진행 중에 다시 불러도 요청은 하나다(TanStack이 같은 조회를 합친다) */
  load: () => Promise<unknown>;
}

interface BoardDealListProps {
  /** 목록의 이름 — 화면에 그리지 않는 제목이다(고른 탭이 같은 말을 보이게 한다). 제목 순서(h1 → h2 → 행의 h3)를 잇는다 */
  title: string;
  /** 지금 조건의 딜 — 서버가 거르고 정렬한 순서 그대로, 받은 장까지 */
  deals: readonly TransferDealListItem[];
  nowMs: number | null;
  /** 오른쪽 판에 열린 딜 — 2분할이 서 있을 때만 값이 온다(그 밖에는 `null`) */
  selectedId: number | null;
  more: BoardDealListMore;
}

/** 목록 끝에 닿기 전에 미리 받는 거리(px) — 손가락이 끝에 닿았을 때 다음 장이 이미 와 있게 */
const PRELOAD_PX = 600;

/**
 * 보드의 딜 목록 — **한 줄로 이어지는 목록이다.** 구간은 탭이 거르고(`GroupTabs`), 이 목록은 그 조건의 딜을 정렬 순서대로 싣는다.
 * 끝에 가까워지면 다음 장을 받는다(`TRANSFER_BOARD_PAGE`건씩 — 조건을 서버가 건다).
 *
 * - 이어 받기는 **목록 끝의 표지가 스크롤 영역에 들어올 때** 한다(`IntersectionObserver`) — 스크롤 이벤트마다 높이를 재지 않는다.
 *   표지는 받는 중이든 아니든 늘 그 자리에 있고, 받기가 끝나면 다시 본다 — 새 장을 받고도 표지가 아직 보이는 화면(큰 화면·짧은 장)은
 *   그 자리에서 다음 장을 이어 받는다.
 * - 받다 실패하면 **스스로 되풀이하지 않는다** — 끊긴 네트워크에서 표지가 보이는 동안 요청이 줄줄이 나간다. "다시 시도"를 세운다.
 * - 끝까지 받았으면 끝이라고 말한다 — 말이 없으면 더 오는 중인지 끝인지 알 수 없다.
 *
 * ⚠ 행은 `DealRow`이고 범위는 `DealTable`이다 — 행 사이 디바이더·md+ 칸 배치가 범위에 걸린다(행이 `ul`의 직계 형제여야 한다).
 * ⚠ **행마다 상태 뱃지를 그린다**— "전체" 탭은 구간이 섞이고, 구간 탭도 진행 중·결렬·부인은
 *   상태가 여럿이다. 탭에 따라 행의 칸이 생겼다 사라지면 같은 딜의 자리가 탭마다 달라진다.
 * ⚠ 표지에 높이를 준다(1px) — 높이가 0이면 일부 브라우저가 교차를 알리지 않는다.
 * ⚠ 관찰의 기준은 화면의 스크롤 영역이다(`observerRoot` — lg 미만은 문서라 화면, 그 이상은 `main`). 좁은 화면에서 `main`을
 *   기준으로 주면 내용 전체가 "보이는 것"이 되어 장을 끝까지 줄줄이 받는다.
 */
export function BoardDealList({ title, deals, nowMs, selectedId, more }: BoardDealListProps) {
  const sentinelRef = useRef<HTMLDivElement>(null);
  const { hasNext, ended, loading, failed, load } = more;
  const count = deals.length;

  useEffect(() => {
    const sentinel = sentinelRef.current;
    // 받는 중·실패·끝에는 보지 않는다 — 받기가 끝나 이 값들이 바뀌면 다시 보기 시작하고, 그때 표지가 이미 보이면 곧바로 알려 온다
    if (!sentinel || !hasNext || loading || failed) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) load();
      },
      { root: observerRoot(screenScroller(sentinel)), rootMargin: `0px 0px ${PRELOAD_PX}px 0px` },
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
    // `count` — 새 장이 붙었는데 표지가 여전히 보이는 경우 다시 본다(같은 상태값으로 끝나는 연속 받기)
  }, [hasNext, loading, failed, load, count]);

  return (
    <DealTable>
      <section aria-labelledby="tm-list-title">
        <h2 id="tm-list-title" className="sr-only">
          {title}
        </h2>
        <ul>
          {deals.map((deal) => (
            <DealRow key={deal.id} deal={deal} nowMs={nowMs} selected={deal.id === selectedId} />
          ))}
        </ul>
        <div ref={sentinelRef} aria-hidden className="h-px" />
        {loading && (
          <ul aria-hidden>
            {Array.from({ length: 3 }, (_, i) => (
              <li key={i} className="mx-2 px-3 py-3 md:mx-0 md:px-5">
                <div className="flex items-center justify-between gap-3">
                  <Skeleton className="h-[19px] w-1/2" />
                  <Skeleton className="h-4 w-14" />
                </div>
                <Skeleton className="mt-1.5 h-4 w-2/3" />
              </li>
            ))}
          </ul>
        )}
        {failed && !loading && (
          <div className="flex flex-col items-center gap-2 px-5 py-6">
            <p className="text-[13px] text-ink-mute">다음 소식을 불러오지 못했어요.</p>
            <Button variant="secondary" size="sm" onClick={() => load()}>
              다시 시도
            </Button>
          </div>
        )}
        {ended && !loading && !failed && count > 0 && (
          <p className="px-5 pb-2 pt-6 text-center text-[12px] text-ink-mute">마지막 소식까지 다 봤어요.</p>
        )}
      </section>
    </DealTable>
  );
}
