"use client";

import Link from "next/link";
import { type KeyboardEvent, useMemo } from "react";
import { ROUTES } from "@/shared/config";
import { cn, formatCount, serverUpdatedAt } from "@/shared/lib";
import { Button, EmptyState, LinkPending, Skeleton, StaleBanner, TextField } from "@/shared/ui";
import { SubHeader, RestoringSubScrollArea } from "@/widgets/sub-header";
import {
  TRANSFER_LEAGUES,
  type TransferClub,
  TransferCrest,
  clubMatchesSearch,
  searchTerm,
  useTransferClubListQuery,
} from "@/entities/transfer";
import { useClubSearch } from "../model/use-club-search";

interface TransferClubListViewProps {
  /** 서버가 익명으로 받은 5대 리그 구단 — 실패하면 `undefined`(클라이언트가 받는다) */
  initialClubs?: TransferClub[];
  /** 구단 코드 → 그 구단의 화면에 실리는 딜 수(없는 구단은 키가 없다). 서버가 세지 못했으면 `undefined` — 소식 유무를 말하지 않는다 */
  dealCounts?: Record<string, number>;
  /** 서버가 이 목록을 읽은 시각 — 신선도의 기준 */
  serverNowMs?: number;
}

/**
 * 구단별 이적시장의 입구 — 5대 리그 구단을 리그별로 늘어놓고 구단 화면(`/transfers/club/[code]`)으로 잇는다.
 *
 * 크롤러가 구단 화면을 찾는 허브이기도 하다(사이트맵 밖의 발견 경로). 구단 표는 "나"와 무관해 서버가 익명으로 받는다.
 * ⚠ 리그 순서는 `TRANSFER_LEAGUES`(리그 시트와 같은 순서), 리그 안은 **소식 있는 구단 먼저 → 약칭순**이다. 정식명으로 세우면 로마자로
 *   시작하는 구단(AC 밀란·AS 로마)이 리그 끝으로 밀린다.
 * ⚠ 찾기는 클라이언트 상태다 — 주소에 실으려고 `searchParams`·`useSearchParams`를 쓰면 통째로 프리렌더되는 이 라우트(`○`)가 깨진다.
 *   서버 HTML에는 늘 전부 실린다. 구단을 열었다 돌아왔을 때의 되살리기와 안드로이드의 뒤로 가기는 `useClubSearch`가 갖는다.
 */
export function TransferClubListView({ initialClubs, dealCounts, serverNowMs }: TransferClubListViewProps) {
  const clubs = useTransferClubListQuery({
    initialData: initialClubs,
    initialDataUpdatedAt: serverUpdatedAt(serverNowMs),
  });
  const clubSearch = useClubSearch();
  const search = searchTerm(clubSearch.value);
  const ordered = useMemo(() => {
    const quiet = (club: TransferClub) => (dealCounts && !dealCounts[club.code] ? 1 : 0);
    return (clubs.data ?? [])
      .slice()
      .sort((a, b) => quiet(a) - quiet(b) || a.shortName.localeCompare(b.shortName, "ko"));
  }, [clubs.data, dealCounts]);
  const leagues = useMemo(() => {
    const found = ordered.filter((club) => clubMatchesSearch(club, search));
    return TRANSFER_LEAGUES.map((league) => ({
      league,
      clubs: found.filter((c) => c.league === league),
    })).filter((group) => group.clubs.length > 0);
  }, [ordered, search]);

  // 엔터는 자판만 내린다 — 결과는 이미 그려져 있다. 한글 조합을 확정하는 엔터는 지나 보낸다(보드 검색과 같다)
  const handleSearchKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter" && !e.nativeEvent.isComposing) e.currentTarget.blur();
  };

  return (
    <>
      <SubHeader title="구단별 이적시장" fallbackHref={ROUTES.transferList} />
      <RestoringSubScrollArea>
        <div className="md:mx-auto md:max-w-[960px] md:pt-4">
          <header className="pt-5">
            <h1 className="text-[22px] font-semibold tracking-[-0.6px] text-ink">구단별 이적시장</h1>
            <p className="mt-1.5 break-keep text-[13px] leading-[1.6] text-ink-mute">
              유럽 5대 리그 구단을 고르면 그 구단의 영입·방출 소식을 단계별로 모아 봅니다.
            </p>
          </header>

          {clubs.data && clubs.data.length > 0 && (
            <div className="mt-4 md:max-w-[320px]">
              <TextField
                label="구단 찾기"
                type="search"
                value={clubSearch.value}
                onChange={(e) => clubSearch.change(e.target.value)}
                onKeyDown={handleSearchKeyDown}
                placeholder="구단 이름"
                autoComplete="off"
                autoCorrect="off"
                spellCheck={false}
                enterKeyHint="search"
                maxLength={60}
              />
            </div>
          )}

          {clubs.isPending && (
            <div aria-hidden className="mt-6 grid grid-cols-2 gap-2 md:grid-cols-4">
              {Array.from({ length: 12 }, (_, i) => (
                <Skeleton key={i} className="h-12 w-full" />
              ))}
            </div>
          )}

          {/* 보여줄 데이터가 없을 때만 전체 대체한다(`data-and-state.md`) */}
          {clubs.error && !clubs.data && (
            <EmptyState
              className="pt-8"
              title="구단을 불러오지 못했어요"
              description={clubs.error.message}
              onRetry={() => clubs.refetch()}
            />
          )}
          {clubs.error && clubs.data && (
            <div className="mt-4">
              <StaleBanner noun="구단" onRetry={() => clubs.refetch()} />
            </div>
          )}

          {clubs.data && clubs.data.length === 0 && <EmptyState className="pt-8" title="아직 구단이 없어요" />}
          {ordered.length > 0 && leagues.length === 0 && (
            <EmptyState
              className="pt-8"
              title="찾는 구단이 없어요"
              description="유럽 5대 리그 구단만 찾을 수 있어요."
              action={
                <Button variant="secondary" size="sm" onClick={clubSearch.clear}>
                  전체 구단 보기
                </Button>
              }
            />
          )}

          {leagues.map(({ league, clubs: leagueClubs }) => {
            const titleId = `club-league-${TRANSFER_LEAGUES.indexOf(league)}`;
            return (
              <section key={league} aria-labelledby={titleId} className="mt-7">
                <h2 id={titleId} className="section-title">
                  {league}
                </h2>
                {/* 360px 미만은 한 줄에 하나 — 두 칸이면 긴 이름("묀헨글라트바흐")이 낱말 중간에서 꺾인다 */}
                <ul className="mt-3 grid grid-cols-2 gap-2 max-[22.4rem]:grid-cols-1 md:grid-cols-4">
                  {leagueClubs.map((club) => (
                    <li key={club.code}>
                      <Link
                        href={ROUTES.transferClub(club.code)}
                        prefetch={false}
                        onClick={clubSearch.keep}
                        className="relative flex h-full min-h-12 items-center gap-2 rounded-md border border-hairline px-2.5 py-2 text-[14px] font-medium text-ink transition-colors duration-150 ease-otb hover:bg-canvas-soft active:bg-ink/[0.08] md:gap-2.5 md:px-3"
                      >
                        <TransferCrest club={club} size={24} className="shrink-0" />
                        {/* 정식명은 자르지 않고 낱말 단위로 줄을 바꾼다 — 잘린 구단 이름은 어느 구단인지 알 수 없다. 한 낱말이 칸보다
                            길 때만 그 안에서 꺾는다(`styling.md` 좁은 칸 이름 절) */}
                        <span className="min-w-0 break-keep leading-[1.3] [overflow-wrap:anywhere]">
                          <span className={cn(dealCounts && !dealCounts[club.code] && "text-ink-mute")}>{club.name}</span>
                          {dealCounts && (
                            <span className="mt-0.5 block text-[11px] font-normal text-ink-mute">
                              {dealCounts[club.code] ? `딜 ${formatCount(dealCounts[club.code])}건` : "소식 없음"}
                            </span>
                          )}
                        </span>
                        <LinkPending />
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>
            );
          })}
        </div>
      </RestoringSubScrollArea>
    </>
  );
}
