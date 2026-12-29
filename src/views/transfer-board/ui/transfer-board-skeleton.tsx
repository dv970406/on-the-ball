import { Skeleton } from "@/shared/ui";

/**
 * 머리의 소식이 오는 동안의 자리 — 캡션 + 카드. 소식이 늦게 들어오며 탭 줄과 목록을 밀지 않게 같은 높이를 잡아 둔다.
 * ⚠ 치수는 `Spotlight`·`SpotlightCard`를 따른다 — 그쪽 줄이 늘거나 줄면 여기도 함께 고친다(갈리면 자리끼움이 있으나 마나가 된다).
 */
export function BoardSpotlightSkeleton() {
  return (
    <div aria-hidden>
      <div className="px-5 pb-3 pt-3.5 md:pb-2.5 md:pt-4 lg:pt-3.5">
        <Skeleton className="h-[22px] w-28" />
      </div>
      <div className="flex gap-2.5 overflow-hidden px-5 pb-1 md:grid md:grid-cols-3">
        {Array.from({ length: 3 }, (_, i) => (
          <Skeleton key={i} className="h-[142px] w-[272px] shrink-0 rounded-lg md:w-auto" />
        ))}
      </div>
    </div>
  );
}

/**
 * 목록이 오는 동안의 자리 — 행 몇 개. 머리·구간 탭·필터 줄은 목록과 무관하게 늘 실물로 그리므로(뷰) 여기에는 없다.
 * `rows`: 처음 받을 때는 한 화면을 채울 만큼, 다음 장을 이어 받을 때는 몇 줄만 둔다.
 * ⚠ 행 구조는 `DealRow`(이름 · 경로 · meta)를 따른다.
 */
export function BoardListSkeleton({ rows = 6 }: { rows?: number }) {
  return (
    <ul aria-hidden>
      {Array.from({ length: rows }, (_, i) => (
        <li key={i} className="mx-2 px-3 py-3">
          <div className="flex items-center justify-between gap-3">
            <Skeleton className="h-[19px] w-1/2" />
            <Skeleton className="h-4 w-14" />
          </div>
          <Skeleton className="mt-1.5 h-4 w-2/3" />
          <Skeleton className="mt-[9px] h-[15px] w-full" />
        </li>
      ))}
    </ul>
  );
}
