import type { ReportSort, TransferDeal, TransferGroupKey, TransferReport, TransferSort } from "../model/types";
import { type CredibilityDeal, credibilityOf, credibilityRank } from "./credibility";
import { reporterName } from "./reporter";
import { GROUP_LABEL, GROUP_ORDER, STAGE_GROUP } from "./stage";

/**
 * 보드 정렬 — **안정 정렬**이다(`Array.prototype.sort`는 ES2019부터 안정). 같은 값끼리는
 * 서버가 준 순서(최신 보도순)를 유지한다.
 * - `latest`: `latestReportedAt` 내림차순(시각 비교)
 * - `fee`: `feeAmount` 내림차순, 이적료 없는 딜은 **뒤**(값이 없는 것을 0으로 세지 않는다)
 * ⚠ 통화가 섞여도 금액만 비교한다 — 환율을 하드코딩하지 않는다("틀린 칸보다 빈 칸").
 *   같은 창의 딜은 대부분 €라 실사용에서 어긋나는 일이 드물고, 어긋나도 순서일 뿐이다.
 * ⚠ 원본 배열을 바꾸지 않는다 — 쿼리 캐시의 배열이 그대로 들어온다.
 */
export function sortDeals<T extends Pick<TransferDeal, "latestReportedAt" | "feeAmount">>(
  deals: readonly T[],
  sort: TransferSort,
): T[] {
  const sorted = deals.slice();
  if (sort === "fee") {
    sorted.sort((a, b) => {
      if (a.feeAmount === null) return b.feeAmount === null ? 0 : 1;
      if (b.feeAmount === null) return -1;
      return b.feeAmount - a.feeAmount;
    });
  } else {
    // 시각으로 비교한다 — 문자열 비교는 소수 초를 생략한 표기를 뒤집는다(`sortReports`와 같은 이유). 같은 시각은 0이라 서버 순서가 남는다
    sorted.sort((a, b) => Date.parse(b.latestReportedAt) - Date.parse(a.latestReportedAt));
  }
  return sorted;
}

export interface TransferGroup<T> {
  key: TransferGroupKey;
  label: string;
  deals: T[];
}

/**
 * 정렬된 딜을 구간으로 나눈다 — 구간 순서는 `GROUP_ORDER`로 고정, **빈 구간은 뺀다**
 * (빈 구간은 렌더하지 않는다). 구간 안의 순서는 입력 순서 그대로다 →
 * `sortDeals` **뒤에** 부른다.
 * ⚠ 구간 점프 칩은 빈 구간도 그린다(0건 disabled) — 그쪽은 `GROUP_ORDER`·`GROUP_LABEL`을 직접 돈다.
 */
export function groupDeals<T extends Pick<TransferDeal, "stage">>(
  deals: readonly T[],
): TransferGroup<T>[] {
  const buckets = new Map<TransferGroupKey, T[]>(GROUP_ORDER.map((key) => [key, []]));
  for (const deal of deals) {
    const key = STAGE_GROUP[deal.stage];
    // `unknown`은 딜에 들어오지 않지만(DB CHECK) 타입상 null이라 여기서 거른다
    if (key !== null) buckets.get(key)?.push(deal);
  }
  return GROUP_ORDER.filter((key) => (buckets.get(key)?.length ?? 0) > 0).map((key) => ({
    key,
    label: GROUP_LABEL[key],
    deals: buckets.get(key) ?? [],
  }));
}

/**
 * 보도 타임라인 정렬 — `credibility`는 공신력 높은 순(🎖️ > 🌕 … 🌑 > 등재되지 않은 출처), 같은 등급끼리는 최신순.
 * `latest`는 게시 시각 최신순이다. 등급은 배지와 같은 `credibilityOf`라 보도들이 붙은 딜(`deal`)을 함께 받는다.
 * ⚠ 시계를 읽지 않는 순수 계산이라 서버 HTML과 하이드레이션의 순서가 같다 — 등급도 같은 JSON(`reporters.json`)에서 온다.
 * ⚠ 원본 배열을 바꾸지 않는다 — 쿼리 캐시의 배열이 그대로 들어온다.
 */
export function sortReports<
  T extends Pick<TransferReport, "sourceId" | "attribution" | "attributedTo" | "publishedAt">,
>(reports: readonly T[], sort: ReportSort, deal: CredibilityDeal): T[] {
  // 시각으로 비교한다 — 문자열 비교는 같은 초 안의 "06+00:00"·"06.45+00:00"(소수 초를 생략한 표기)를 로케일 정렬 규칙에 따라 뒤집는다
  const latestFirst = (a: T, b: T) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt);
  if (sort === "latest") return reports.slice().sort(latestFirst);
  const rank = new Map(reports.map((r) => [r, credibilityRank(credibilityOf(r, deal))]));
  return reports.slice().sort((a, b) => (rank.get(b) ?? 0) - (rank.get(a) ?? 0) || latestFirst(a, b));
}

/** 가장 최근 보도의 id — 레일의 잉크 점은 정렬과 무관하게 이 보도 하나다(`ReportItem`). 상세와 판이 같은 보도에 점을 찍는다 */
export function newestReportId<T extends Pick<TransferReport, "id" | "publishedAt">>(
  reports: readonly T[] | undefined,
): T["id"] | undefined {
  // 같은 시각이면 앞의 것 — `sortReports(…, "latest")`의 안정 정렬과 같은 보도를 고른다
  return reports?.reduce<T | undefined>(
    (newest, r) => (newest === undefined || Date.parse(r.publishedAt) > Date.parse(newest.publishedAt) ? r : newest),
    undefined,
  )?.id;
}

/** 같은 출처의 보도 묶음 — `reports[0]`이 그 출처의 대표(정렬된 순서의 첫 보도)다 */
export interface ReportSourceGroup<T> {
  /** 묶음의 열쇠(표기 + 등급) — React key·펼침 상태에 쓴다 */
  key: string;
  /** 출처의 표기 이름 */
  name: string;
  reports: T[];
}

/**
 * 정렬된 보도를 **출처마다** 묶는다 — 묶음은 정렬된 순서에서 그 출처가 처음 나온 자리에 선다.
 *
 * ⚠ **열쇠는 표기 이름 + 등급이다** — 표기만으로 묶으면 등급이 다른 보도가 한 묶음이 된다("BBC"를 BBC Sport(🎖️)와 BBC 이적 가십이
 *   함께 쓴다 — `credibilityOf`). 그러면 공신력순에서 낮은 등급의 보도가 높은 등급 자리에 끼고, 더 최신인 보도가 앞선 보도로 접힌다.
 *   등급까지 같으면 공신력순 안에서 최신순이라 묶음의 첫 보도가 그 출처의 가장 최근 보도다.
 */
export function groupReportsBySource<T extends Pick<TransferReport, "sourceId" | "attribution" | "attributedTo">>(
  sorted: readonly T[],
  deal: CredibilityDeal,
): ReportSourceGroup<T>[] {
  const groups = new Map<string, ReportSourceGroup<T>>();
  for (const report of sorted) {
    const name = reporterName(report);
    const key = `${name}|${credibilityRank(credibilityOf(report, deal))}`;
    const group = groups.get(key) ?? { key, name, reports: [] };
    group.reports.push(report);
    groups.set(key, group);
  }
  return [...groups.values()];
}
