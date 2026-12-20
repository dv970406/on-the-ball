import {
  splitHotRumors,
  splitProgress,
  type TransferDealListItem,
  type TransferSort,
} from "@/entities/transfer";
import type { BoardGroup } from "../model/use-transfer-board";

/** 목록 구간이 한 번에 펼치는 행 수 — "더 보기"마다 이만큼 더 보인다 */
export const PAGE_ROWS = 20;
/** 오피셜 표에서 처음 펼치는 기간 — 이보다 오래된 발표는 "더 보기" 뒤에 둔다 */
const OFFICIAL_FRESH_MS = 14 * 24 * 60 * 60 * 1000;
/** 최근 발표가 적어도 이만큼은 펼친다 — 구간 제목만 남지 않게 */
const OFFICIAL_MIN = 3;

/** 진행 중 구간의 소구간 하나(합의 임박·협상 중) — `splitProgress`의 반환 원소 */
type ProgressSubgroup = ReturnType<typeof splitProgress<TransferDealListItem>>[number];

/** 구간 하나가 화면에 놓이는 모양 — `BoardSections`가 이대로 그리고, 오른쪽 판의 기본 선택이 `ordered`를 본다 */
export interface GroupLayout {
  group: BoardGroup;
  /** 화면 순서 — 진행 중은 소구간 순(합의 임박 → 협상 중), 루머는 열기 상위 → 나머지, 그 밖은 정렬된 순서 그대로 */
  ordered: TransferDealListItem[];
  /** 진행 중 구간의 소구간 — **둘 이상일 때만**(하나뿐이면 뱃지가 이미 같은 말을 한다). 그 밖은 `null` */
  subgroups: ProgressSubgroup[] | null;
  /** 처음부터 펼쳐 두는 건수 — 루머는 열기 상위, 오피셜은 최근 발표(최신순일 때). 그 밖은 `null`(호출부의 페이지 단위 접기) */
  initialCount: number | null;
}

/**
 * 구간 하나의 **화면 배치** — 소구간 분리(`splitProgress`)와 루머 열기 순(`splitHotRumors`)을 **여기 한 곳에서** 판정한다.
 * 그리는 쪽(`BoardSections`)과 기본 선택("화면 순서상 첫 딜", `useDealSelection`)이 같은 결과를 받는다 — 각자 판정하면
 * 배치를 바꿀 때 한쪽만 고쳐져 판이 화면 맨 위가 아닌 딜을 연다.
 */
export function groupLayout(group: BoardGroup, nowMs: number | null, sort: TransferSort): GroupLayout {
  if (group.key === "prog") {
    const subgroups = splitProgress(group.deals);
    if (subgroups.length > 1) {
      return { group, ordered: subgroups.flatMap((sub) => sub.deals), subgroups, initialCount: null };
    }
  }
  if (group.key === "rumor") {
    const split = splitHotRumors(group.deals, nowMs, sort);
    return { group, ordered: [...split.hot, ...split.rest], subgroups: null, initialCount: split.hot.length };
  }
  // 창이 닫힌 뒤의 오피셜은 대부분 지난 창의 것이다 — 다 펼치면 넓은 화면의 첫 화면이 두 달 전 소식으로 찬다.
  // 최신순일 때만이다(이적료순은 사용자가 고른 순서라 오래됐다고 접지 않는다). 모바일은 가로 트랙이라 접기가 걸리지 않는다.
  // ⚠ 상한(`PAGE_ROWS`)을 함께 둔다 — 이적 창이 열리면 2주 안의 발표만 수십 건이라 아래 구간이 그만큼 밀린다
  if (group.key === "official" && sort === "latest" && nowMs !== null) {
    const fresh = group.deals.filter((d) => nowMs - Date.parse(d.latestReportedAt) <= OFFICIAL_FRESH_MS).length;
    return { group, ordered: group.deals, subgroups: null, initialCount: Math.min(PAGE_ROWS, Math.max(OFFICIAL_MIN, fresh)) };
  }
  return { group, ordered: group.deals, subgroups: null, initialCount: null };
}
