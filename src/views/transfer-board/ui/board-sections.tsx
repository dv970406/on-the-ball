"use client";

import { ChevronDown } from "lucide-react";
import { useRef, useState } from "react";
import { flushSync } from "react-dom";
import {
  DealMiniCard,
  DealRow,
  DealTable,
  STAGE_STATUS,
  StatusBadge,
  type TransferDealListItem,
  type TransferGroupKey,
} from "@/entities/transfer";
import { cn, formatCount } from "@/shared/lib";
import { Icon } from "@/shared/ui";
import { type GroupLayout, PAGE_ROWS } from "../lib/screen-order";
import { groupSectionId } from "./use-group-jump";

/** 미니 카드 가로 트랙으로 그리는 구간(모바일) — md+에서는 이 구간도 목록의 행이다 */
const CAROUSEL_GROUPS: ReadonlySet<TransferGroupKey> = new Set(["official", "hwg"]);
/** 잠잠한 루머의 펼침 상태 키 — 구간이 아니라 `TransferGroupKey`에 없다 */
const QUIET = "quiet";
type SectionKey = TransferGroupKey | typeof QUIET;

/**
 * 이 문서에서 펼친 행 수 — 상세에 갔다 돌아오면 보드가 새로 마운트되는데, 접힌 채로 그리면 보던 행이 숨고 목록이 짧아져 스크롤 복원이
 * 화면 끝으로 민다. 문서 안에서만 기억한다: 서버·하이드레이션 첫 렌더는 늘 빈 값이라 HTML이 갈리지 않는다(쓰기는 누른 순간뿐이다).
 */
let lastRevealed: Partial<Record<SectionKey, number>> = {};
function rememberRevealed(next: typeof lastRevealed) {
  lastRevealed = next;
  return next;
}

/**
 * 구간 머리가 행 대신 말할 상태의 대표 단계 — **구간 안의 상태(뱃지 톤)가 하나일 때만**이다(오피셜 · 합의 완료 · 루머 · 소구간으로
 * 갈리지 않은 진행 중). 결렬·부인은 행이 말하고(결렬과 부인이 섞이는 구간이다), 소구간으로 갈린 진행 중은 소구간 캡션이 말한다.
 * `StatusBadge`가 단계를 받아 그 구간의 딜 하나를 대표로 넘긴다. 톤이 하나인지는 구간 키로 짐작하지 않고 딜을 보고 판정한다 —
 * 구간과 톤의 대응이 바뀌어도 머리가 틀린 상태를 말하지 않는다(섞이면 행이 말한다).
 */
function headStage(layout: GroupLayout): TransferDealListItem["stage"] | null {
  if (layout.group.key === "dead" || layout.subgroups !== null) return null;
  const first = layout.ordered[0];
  if (first === undefined) return null;
  const status = STAGE_STATUS[first.stage];
  return layout.ordered.every((deal) => STAGE_STATUS[deal.stage] === status) ? first.stage : null;
}

interface BoardSectionsProps {
  /**
   * 구간마다의 화면 배치(`groupLayout`) — 정렬·필터·분류가 끝났고 빈 구간은 이미 빠져 있다(`groupDeals`).
   * ⚠ 소구간·열기 순 판정을 여기서 다시 하지 않는다 — 오른쪽 판의 기본 선택이 같은 배치를 본다.
   */
  layouts: readonly GroupLayout[];
  /** 잠잠한 루머(30일 무소식 — `splitQuietRumors`) — 정렬·필터가 끝난 순서 그대로 맨 아래에 접어 둔다 */
  quiet: readonly TransferDealListItem[];
  nowMs: number | null;
  /**
   * 접지 않고 전부 펼친다 — **관심·형태 필터나 이름 검색이 켜진 보드**가 그 자리다(찾은 이름이 "더 보기" 뒤에 숨으면 없는 것으로 읽힌다). 접기는 "보드에 무엇이 많은가"를 줄이는 장치인데,
   * 내가 담은 딜은 목록 자체가 내가 고른 것이다: 식은 루머라고 접으면 담아 둔 딜이 한 건도 안 보이는 구간이 생긴다.
   */
  expanded: boolean;
  /** 오른쪽 판에 열린 딜 — 2분할이 서 있을 때만 값이 온다(그 밖에는 `null`) */
  selectedId: number | null;
}

/**
 * 보드의 구간들.
 *
 * 긴 구간은 **접는다, 자르지 않는다.** 뒷장의 행도 이름·상세 링크는 HTML에 두고 `hidden`으로 가린 뒤(`DealRow`의 `hidden`)
 * "더 보기"로 펼친다 — 딜 발견 경로(앵커)·구간 점프·뒤로가기 스크롤 복원이 무한 스크롤이나 서버 페이지네이션 없이 그대로다.
 * - 루머: 식은 루머(7일 무소식)와 열기 하위는 접고 상위 `HOT_RUMORS_DEFAULT`건만 펼친다(`splitHotRumors`).
 * - 진행 중: 합의 임박 / 협상 중 소구간으로 가른다(둘 다 있을 때만 — 하나뿐이면 뱃지가 이미 같은 말을 한다).
 * - 잠잠한 루머: 한 건도 펼치지 않은 채 맨 아래에 둔다. 점프 탭·"추적 중" 건수에는 없다. 구간이 하나도 없으면(잠잠한 루머만 있는
 *   구단을 고른 필터) 이것이 화면의 전부라 첫 `PAGE_ROWS`건을 펼친다.
 * - 오피셜(md+ 목록): 최신순이면 최근 발표만 펼친다(`groupLayout`).
 * - 그 밖의 목록 구간(md+ 목록의 합의 완료 포함): `PAGE_ROWS`건씩.
 *
 * ⚠ 구간 제목은 **`h2`다** — 행·카드가 선수명을 `h3`로 그리므로(h1 → h2(구간) → h3(선수)) 소구간 캡션은 제목이 아니라 `p`다.
 * ⚠ 첫 구간만 `pt-3.5`, 나머지 `pt-7`. 아래 구분선 없음.
 * ⚠ 목록 행의 디바이더·md+ 칸 배치는 **표의 범위(`DealTable`)가** 건다 — 행이 `ul`의 **직계 형제**여야 하고, 가린 행(`hidden`)도
 *   형제 자리에 남아 선이 끊기지 않는다.
 * ⚠ **md+에서는 두 줄 행의 목록이다** — 구간 제목이 구간 머리 띠가 되고 행이 칸으로 펼쳐진다(`DealRow`). 오피셜·합의 완료의 미니 카드
 *   트랙(모바일)은 md+에서 가리고 **같은 딜을 목록 행으로 한 벌 더** 그린다(`md:hidden` 트랙 + `hidden md:block` 행 목록) — 중복
 *   렌더는 이 두 구간뿐이다. 두 벌 다 HTML에 있다. 카드와 행은 모양이 달라 한 요소를 두 폭에 맞출 수 없고, 한 벌만 서버가 그리면
 *   다른 폭의 첫 화면이 비거나 하이드레이션 뒤에 바뀐다. 그 행 목록도 접는다(오피셜은 최근 발표만, 합의 완료는 `PAGE_ROWS`건 —
 *   트랙은 가로 스크롤이라 접지 않는다).
 * ⚠ **lg+에서 상태는 구간 머리가 말한다** — 구간 안의 상태가 하나면(`headStage`) 머리에 상태 뱃지를 그리고 그 목록에 `data-status-head`를
 *   달아 행의 상태 칸을 접는다(`DealTable`). 구간 이름이 곧 상태인 구간(오피셜·합의 완료·루머)은 뱃지가 이름을 대신하고, 진행 중은
 *   이름 옆에 선다. 소구간(합의 임박·협상 중)은 캡션이 같은 일을 한다. ⚠ **표지와 머리의 뱃지는 함께 간다** — 표지만 달면 lg+에서
 *   상태가 화면에서 사라진다. 잠잠한 루머는 제목이 상태를 말해 뱃지 없이 표지만 단다.
 * ⚠ "더 보기"는 md+에서 테두리 없는 글자 줄이다 — 행이 두 줄이라 테두리 상자가 행보다 무겁게 읽힌다. 누르는 영역은 그대로 44px이다.
 * ⚠ 펼침 상태는 구간 키별 로컬 state다 — URL에 싣지 않는다(공유할 상태가 아니다). 필터가 바뀌어도, 상세에 갔다 돌아와도 유지된다(`lastRevealed`).
 */
export function BoardSections({ layouts, quiet, nowMs, expanded, selectedId }: BoardSectionsProps) {
  const [revealed, setRevealed] = useState(lastRevealed);
  const reveal = (key: SectionKey, initial: number) => {
    setRevealed(rememberRevealed({ ...revealed, [key]: (revealed[key] ?? initial) + PAGE_ROWS }));
  };

  return (
    <DealTable>
      {layouts.map((layout, i) => {
        const { group } = layout;
        const id = groupSectionId(group.key);
        const titleId = `${id}-title`;
        const carousel = CAROUSEL_GROUPS.has(group.key);
        const stage = headStage(layout);
        return (
          <section key={group.key} id={id} aria-labelledby={titleId}>
            <h2
              id={titleId}
              className={cn(
                "flex items-baseline gap-1.5 px-5 pb-1.5 text-[15px] font-medium tracking-[-0.3px] text-ink",
                i === 0 ? "pt-3.5" : "pt-7",
                // 목록 안의 구간 머리 띠
                "md:border-b md:border-hairline-cool md:bg-canvas-soft md:py-2 md:text-[13px]",
                i > 0 && "md:border-t",
              )}
            >
              {/* 구간 이름이 곧 상태면(진행 중이 아닌 구간) lg+에서 뱃지가 이름을 대신한다 — 같은 말을 두 번 적지 않는다 */}
              <span className={stage !== null && group.key !== "prog" ? "lg:hidden" : undefined}>{group.label}</span>
              {stage !== null && <StatusBadge stage={stage} className="hidden lg:inline-flex" />}
              <span className="font-mono text-[12px] tabular-nums text-ink-mute">{group.deals.length}</span>
            </h2>
            {carousel && (
              <ul className="no-scrollbar flex snap-x snap-mandatory gap-2.5 overflow-x-auto overflow-y-hidden scroll-px-5 px-5 pb-1 pt-3 md:hidden">
                {group.deals.map((deal) => (
                  <DealMiniCard key={deal.id} deal={deal} nowMs={nowMs} />
                ))}
              </ul>
            )}
            <ListGroup
              ordered={layout.ordered}
              subgroups={layout.subgroups}
              // 루머는 식은 것·열기 하위를, 오피셜은 오래된 발표를 접는다. 다른 구간은 앞 PAGE건만 펼친다
              initial={layout.initialCount ?? PAGE_ROWS}
              noun={group.key === "rumor" ? "루머 " : ""}
              nowMs={nowMs}
              expanded={expanded}
              revealed={revealed[group.key]}
              onReveal={(initial) => reveal(group.key, initial)}
              selectedId={selectedId}
              tableOnly={carousel}
              statusHead={stage !== null}
            />
          </section>
        );
      })}
      {quiet.length > 0 && (
        <section aria-labelledby="tm-quiet-title">
          <div
            className={cn(
              "px-5 pb-1.5 md:border-b md:border-hairline-cool md:bg-canvas-soft md:py-2",
              layouts.length === 0 ? "pt-3.5" : "pt-7 md:border-t",
            )}
          >
            <h2
              id="tm-quiet-title"
              className="flex items-baseline gap-1.5 text-[15px] font-medium tracking-[-0.3px] text-ink md:text-[13px]"
            >
              잠잠한 루머
              <span className="font-mono text-[12px] tabular-nums text-ink-mute">{quiet.length}</span>
            </h2>
            <p className="mt-0.5 break-keep text-[12px] leading-[1.5] text-ink-mute">
              30일 넘게 새 보도가 없는 루머예요. 새 보도가 나오면 다시 루머 목록에 실려요.
            </p>
          </div>
          <ListGroup
            ordered={quiet}
            subgroups={null}
            initial={layouts.length === 0 ? PAGE_ROWS : 0}
            noun="잠잠한 루머 "
            nowMs={nowMs}
            expanded={expanded}
            revealed={revealed[QUIET]}
            onReveal={(initial) => reveal(QUIET, initial)}
            selectedId={selectedId}
            tableOnly={false}
            statusHead
          />
        </section>
      )}
    </DealTable>
  );
}

interface ListGroupProps {
  /** 화면 순서의 딜 */
  ordered: readonly TransferDealListItem[];
  /** 소구간으로 가른 구간이면 그 묶음들 — 접지 않고 전부 그린다 */
  subgroups: GroupLayout["subgroups"];
  /** 처음 펼쳐 두는 건수 — "더 보기"마다 `PAGE_ROWS`건씩 는다 */
  initial: number;
  /** "더 보기" 문구의 머리("루머 ") */
  noun: string;
  nowMs: number | null;
  /** 접지 않는다(`BoardSectionsProps.expanded`) */
  expanded: boolean;
  /** 이 구간에서 펼친 행 수 — 아직 안 눌렀으면 undefined(`initial`을 쓴다) */
  revealed: number | undefined;
  onReveal: (initial: number) => void;
  selectedId: number | null;
  /** md+ 목록에서만 그린다 — 모바일에서는 같은 딜을 미니 카드 트랙이 그린다(오피셜·합의 완료) */
  tableOnly: boolean;
  /** 이 목록의 머리가 상태를 말한다 — lg+에서 행의 상태 칸을 접는다(`DealTable`의 `data-status-head`). 소구간은 캡션이 늘 말한다 */
  statusHead: boolean;
}

/** 목록 구간 하나 — 진행 중은 소구간, 루머는 열기 순 접기, 나머지는 페이지 단위 접기 */
function ListGroup({
  ordered,
  subgroups,
  initial,
  noun,
  nowMs,
  expanded,
  revealed,
  onReveal,
  selectedId,
  tableOnly,
  statusHead,
}: ListGroupProps) {
  const listRef = useRef<HTMLUListElement>(null);
  if (subgroups) {
    return (
      <>
        {subgroups.map((sub) => (
          <div key={sub.key}>
            <p className="flex items-baseline gap-1.5 px-5 pb-1 pt-3 text-[12px] font-medium text-ink-mute md:border-b md:border-hairline-cool md:py-1.5">
              {/* 소구간의 이름이 곧 상태다 — lg+에서는 뱃지가 이름을 대신하고 행의 상태 칸을 접는다 */}
              <span className="lg:hidden">{sub.label}</span>
              <StatusBadge stage={sub.deals[0].stage} className="hidden lg:inline-flex" />
              <span className="font-mono text-[11px] tabular-nums text-ink-mute-2">{sub.deals.length}</span>
            </p>
            <ul data-status-head="">
              {sub.deals.map((deal) => (
                <Row key={deal.id} deal={deal} nowMs={nowMs} selectedId={selectedId} />
              ))}
            </ul>
          </div>
        ))}
      </>
    );
  }

  // 순서는 접을 때와 같게 둔다(뜨거운 루머가 앞) — 필터를 켜고 끌 때 같은 딜의 자리가 뒤섞이지 않게
  const shown = expanded ? ordered.length : Math.min(ordered.length, revealed ?? initial);
  const remaining = ordered.length - shown;
  // 새로 나온 첫 행으로 포커스를 옮긴다 — 다 펼치면 누른 버튼이 사라져 포커스가 문서로 빠지고, 다음 Tab이 새 행들을 건너뛴다
  const handleReveal = () => {
    flushSync(() => onReveal(initial));
    listRef.current?.children[shown]?.querySelector("a")?.focus({ preventScroll: true });
  };

  return (
    <>
      <ul
        ref={listRef}
        data-status-head={statusHead ? "" : undefined}
        className={tableOnly ? "hidden md:block" : undefined}
      >
        {ordered.map((deal, index) => (
          <Row key={deal.id} deal={deal} nowMs={nowMs} hidden={index >= shown} selectedId={selectedId} />
        ))}
      </ul>
      {remaining > 0 && (
        <div
          className={cn(
            "px-5 pt-2 md:px-0 md:pt-0",
            // 펼친 행이 있으면 마지막 행과 선으로 가른다(행 사이 디바이더와 같은 선). 한 건도 안 펼친 구간은 머리 띠의 밑줄이 그 선이다
            shown > 0 && "md:border-t md:border-hairline-cool",
            tableOnly && "hidden md:block",
          )}
        >
          <button
            type="button"
            onClick={handleReveal}
            className="flex h-11 w-full items-center justify-center gap-1 rounded-sm border border-hairline bg-canvas text-[13px] font-medium text-ink-secondary transition-colors duration-150 ease-otb active:bg-canvas-soft md:rounded-none md:border-0 md:font-normal md:text-ink-mute md:hover:bg-canvas-soft md:hover:text-ink"
          >
            {`${noun}${formatCount(remaining)}건 ${shown === 0 ? "보기" : "더 보기"}`}
            <Icon as={ChevronDown} size={14} className="hidden md:block" />
          </button>
        </div>
      )}
    </>
  );
}

/** 행 하나 — 고른 딜 판정만 더한다(`DealRow`가 `memo`라 바뀐 행 둘만 다시 그려진다) */
function Row({
  deal,
  nowMs,
  hidden,
  selectedId,
}: {
  deal: TransferDealListItem;
  nowMs: number | null;
  hidden?: boolean;
  selectedId: number | null;
}) {
  return <DealRow deal={deal} nowMs={nowMs} hidden={hidden} selected={deal.id === selectedId} />;
}
