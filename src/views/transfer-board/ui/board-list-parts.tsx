import { GROUP_LABEL } from "@/entities/transfer";
import { Button, EmptyState, buttonClassName } from "@/shared/ui";
import { type BoardQuery, boardHref } from "../lib/board-href";
import { BoardLink } from "./board-link";

interface BoardEmptyProps {
  query: BoardQuery;
  /** 이름 검색 — 걸려 있으면 빈 화면이 검색의 결과다 */
  search: string;
  onClearSearch: () => void;
  /** 고른 구단이 걸린 딜이 보드에 한 건도 없다 — 다른 필터 때문이 아니라 그 구단의 소식이 없는 것이다 */
  clubMissing: boolean;
  watchedCount: number;
  isGuest: boolean;
  /** 비로그인이 관심 딜을 보려 했다 — 안내는 뷰가 한 벌 갖는다(`useBoardSignIn`) */
  onSignInRequired: () => void;
}

/**
 * 필터 결과가 없을 때 — 관심 필터가 켜져 있고 담은 딜이 하나도 없으면 "조건에 안 맞는다"가 아니라 "아직 담지 않았다"다.
 * 어디서 담는지를 함께 말한다. 담는 버튼은 딜 상세에도, 넓은 화면의 오른쪽 판에도 있어 "딜을 열고"로 쓴다(폭과 무관하게 맞는 문구).
 * 어느 쪽이든 **다음에 누를 것**을 하나 둔다 — 필터를 지우는 링크는 정렬만 남긴다(정렬은 목록을 비우지 않는다).
 */
export function BoardEmpty({ query, search, onClearSearch, clubMissing, watchedCount, isGuest, onSignInRequired }: BoardEmptyProps) {
  const unfiltered = boardHref({ stage: null, league: null, sort: query.sort, club: null, watch: false, type: null });
  const clearFilters = (
    <BoardLink href={unfiltered} className={buttonClassName({ variant: "secondary", size: "sm" })}>
      {search === "" ? "필터 지우고 전체 보기" : "필터 지우고 찾기"}
    </BoardLink>
  );
  // 검색이 먼저다 — 방금 친 이름이 없다는 말이 필요하다. 다른 필터가 함께 걸려 있으면 그것부터 풀게 한다(검색어는 남는다)
  if (search !== "") {
    return (
      <EmptyState
        title={`‘${search}’ 딜을 찾지 못했어요`}
        description="선수나 구단 이름의 일부로 찾을 수 있어요. 이적 소식이 없는 선수는 나오지 않아요."
        action={
          boardHref(query) === boardHref({ ...query, stage: null, league: null, club: null, watch: false, type: null }) ? (
            <Button variant="secondary" size="sm" onClick={onClearSearch}>
              검색어 지우기
            </Button>
          ) : (
            clearFilters
          )
        }
      />
    );
  }
  // 구단 화면의 "○○만 보기"·공유 링크로 들어온 구단 — 칩 줄에도 그 구단이 없어, 풀 길은 여기뿐이다. 다른 필터는 남긴다
  if (clubMissing) {
    return (
      <EmptyState
        title="이 구단의 이적 소식이 아직 없어요"
        description="지금 보드에 이 구단이 걸린 딜이 한 건도 없어요."
        action={
          <BoardLink href={boardHref({ ...query, club: null })} className={buttonClassName({ variant: "secondary", size: "sm" })}>
            전체 구단 보기
          </BoardLink>
        }
      />
    );
  }
  if (query.watch && watchedCount === 0) {
    return (
      <EmptyState
        title="관심 목록이 비어 있어요"
        description={
          isGuest
            ? "로그인하고 딜을 열어 관심 목록에 담으면 여기에 모여요."
            : "딜을 열고 ‘관심 목록에 담기’를 누르면 여기에 모여요."
        }
        action={
          isGuest ? (
            <Button variant="dark" size="sm" onClick={onSignInRequired}>
              로그인
            </Button>
          ) : (
            clearFilters
          )
        }
      />
    );
  }
  // 구간 탭만 걸린 빈 목록 — 다른 필터가 없으면 그 구간에 딜이 없는 것이다(탭 줄은 0건인 구간을 그리지 않지만 주소로는 들어올 수 있다)
  if (query.stage !== null && boardHref({ ...query, stage: null }) === unfiltered) {
    return <EmptyState title={`‘${GROUP_LABEL[query.stage]}’ 구간에 딜이 없어요`} action={clearFilters} />;
  }
  return <EmptyState title="조건에 맞는 딜이 없어요" action={clearFilters} />;
}
