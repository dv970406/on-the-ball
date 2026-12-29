"use client";

import Link from "next/link";
import { ROUTES, avatarUrl, predictionRound } from "@/shared/config";
import { formatCount, useReferenceNowMs } from "@/shared/lib";
import { Avatar, EmptyState, LinkPending, Pill, Skeleton, StaleBanner, buttonClassName } from "@/shared/ui";
import { RestoringSubScrollArea, SubHeader } from "@/widgets/sub-header";
import { RANKING_LIMIT, type PredictionScore } from "@/entities/prediction";
import { useRanking } from "../model/use-ranking";

interface RankingViewProps {
  /** 서버가 미리 조회한 랭킹 — `undefined`면 클라이언트가 조회한다 */
  initialRanking?: PredictionScore[];
  /**
   * 서버가 본 로그인 사용자 — 세션 복원 전에도 "나" 표시와 내 순위 칸을 서버 HTML과 같게 그린다
   * (안 내리면 복원 직후 내 줄에 표시가 붙으며 줄이 흔들린다).
   */
  initialUserId?: string;
  /**
   * 서버가 미리 조회한 `initialUserId`의 점수 — `null`은 "채점된 표가 없다", `undefined`는 "프리페치 안 함"이다.
   * 상위 목록 밖일 때 "내 순위" 칸을 서버 HTML부터 채운다(안 그러면 하이드레이션 뒤 스켈레톤에서 바뀐다).
   */
  initialMyScore?: PredictionScore | null;
  /** 서버가 이 데이터를 읽은 시각 — 회차 안내(어느 창이 언제 채점되는가)와 신선도의 기준 */
  serverNowMs?: number;
}

/**
 * 예측 랭킹 — 딜 성사 예측을 가장 잘 맞힌 팬의 순위(공개).
 *
 * 점수·순위는 파생 스크립트가 매시 채점해 쓴다(`transfer_prediction_score`) — 화면은 읽기만 한다. 순위가 같은 줄은
 * 사용자 id 순으로 고정한다(`buildRankingQuery`).
 *
 * ⚠ 랭킹은 "나"와 무관한 공개 데이터라 서버가 익명으로 받아 그린다. 로그인 사용자의 "나" 표시만 세션으로 가른다 —
 *   목록 밖(상위 `RANKING_LIMIT` 밖)이면 내 점수를 따로 받아 위에 적는다.
 */
export function RankingView({
  initialRanking,
  initialUserId,
  initialMyScore,
  serverNowMs,
}: RankingViewProps) {
  const { ranking, userId, myRank } = useRanking({ initialRanking, initialUserId, initialMyScore, serverNowMs });

  const nowMs = useReferenceNowMs(serverNowMs);
  const round = nowMs === null ? null : predictionRound(nowMs);

  return (
    <>
      <SubHeader title="예측 랭킹" fallbackHref={ROUTES.transferList} />
      <RestoringSubScrollArea>
        <div className="md:mx-auto md:max-w-[720px] md:pt-4">
          <header className="pt-4">
            {/* 제목은 서브헤더가 이미 보여 준다 — 같은 말을 두 번 그리지 않고 문서 구조에만 둔다(프로필과 같다) */}
            <h1 className="sr-only">예측 랭킹</h1>
            {/* 점수의 사실은 채점 함수(`scripts/lib/transfer/predictions.mjs`의 `hitPoints`)와 맞아야 한다 — 맞히면 100에서 같은 쪽
                비율(%)을 뺀 점수(최소 1점), 틀리면 0점이다. 예로 든 두 값도 그 식의 값이다 */}
            <p className="break-keep text-[13px] leading-[1.6] text-ink-mute">
              딜 상세에서 &quot;이번 창 안에 오피셜이 뜰까?&quot;를 예측하면, 창이 닫힌 뒤(오피셜이 뜨면 그때) 채점돼요.
              같은 쪽을 고른 사람이 적을수록 맞혔을 때 점수가 커요. 10명 중 2명만 고른 쪽을 맞히면 80점, 8명이 고른 쪽을 맞히면
              20점이에요. 틀려도 점수가 깎이지는 않아요.
            </p>
          </header>

          {/* 내 순위 — 로그인 사용자에게만. 목록 밖이면 따로 받은 점수를 쓴다 */}
          {myRank.state !== "none" && (
            <section aria-labelledby="my-rank-heading" className="mt-4 rounded-lg border border-hairline p-3.5">
              <h2 id="my-rank-heading" className="label-mono">
                내 순위
              </h2>
              {myRank.state === "ready" && <ScoreSummary score={myRank.score} />}
              {myRank.state === "loading" && <Skeleton className="mt-2 h-[22px] w-40" />}
              {myRank.state === "empty" && (
                <p className="mt-2 break-keep text-[13px] leading-[1.6] text-ink-mute">
                  아직 채점된 예측이 없어요.{round ? ` ${round.label} 예측은 그 창이 닫힌 뒤 채점돼요.` : ""}
                </p>
              )}
              {myRank.state === "error" && (
                <p className="mt-2 break-keep text-[13px] leading-[1.6] text-ink-mute">
                  내 순위를 불러오지 못했어요.{" "}
                  <button
                    type="button"
                    onClick={myRank.retry}
                    disabled={myRank.retrying}
                    className="hit-area underline underline-offset-2 disabled:no-underline"
                  >
                    {myRank.retrying ? "다시 시도 중…" : "다시 시도"}
                  </button>
                </p>
              )}
            </section>
          )}

          {ranking.isPending && (
            <div aria-hidden className="mt-5 flex flex-col gap-2">
              {Array.from({ length: 6 }, (_, i) => (
                <Skeleton key={i} className="h-14 w-full" />
              ))}
            </div>
          )}

          {/* 보여줄 데이터가 없을 때만 전체 대체한다(`data-and-state.md`) */}
          {ranking.error && !ranking.data && (
            <EmptyState
              className="pt-6"
              title="랭킹을 불러오지 못했어요"
              description={ranking.error.message}
              onRetry={() => ranking.refetch()}
            />
          )}
          {ranking.error && ranking.data && (
            <div className="mt-4">
              <StaleBanner noun="랭킹" onRetry={() => ranking.refetch()} />
            </div>
          )}

          {ranking.data && ranking.data.length === 0 && (
            <EmptyState
              className="pt-6"
              title="아직 채점된 예측이 없어요"
              description={
                round
                  ? `${round.label} 이적 창이 닫히면 첫 순위가 나와요. 그 전에 오피셜이 뜬 딜은 바로 채점돼요.`
                  : "이적 창이 닫히면 첫 순위가 나와요."
              }
              action={
                <Link href={ROUTES.transferList} className={buttonClassName({ size: "sm" })}>
                  예측할 딜 보기
                  <LinkPending className="rounded-sm" />
                </Link>
              }
            />
          )}

          {ranking.data && ranking.data.length > 0 && (
            <>
              {/*
                넓은 화면에서는 표처럼 읽히게 열 머리를 둔다 — 시각용이라 접근성 트리에서 뺀다(각 줄이 단위를 함께 말한다).
                열 폭은 아래 줄의 칸 폭과 한 쌍이다(순위 w-7 · 아바타 자리 · 점수·적중 w-28).
              */}
              <div
                aria-hidden
                className="mt-6 hidden items-center gap-3 border-b border-hairline pb-2 label-mono md:flex"
              >
                <span className="w-7 shrink-0 text-center">순위</span>
                <span className="flex-1 pl-11">팬</span>
                <span className="w-28 shrink-0 text-right">점수</span>
                <span className="w-28 shrink-0 text-right">적중</span>
              </div>
              {/*
                넓은 화면의 줄 규칙(줄 높이 · 점수·적중 두 칸 · 적중 라벨 숨김)은 줄마다 싣지 않고 목록에 한 번 건다 — 줄이
                최대 `RANKING_LIMIT`개라 같은 문자열이 그만큼 HTML에 실린다(`styling.md`). 줄은 표지(`data-score`·`data-hits-label`)만 단다.
              */}
              <ol className="mt-5 flex flex-col md:mt-0 md:[&>li]:py-3.5 md:[&_[data-score]]:flex md:[&_[data-score]]:items-center md:[&_[data-score]]:gap-3 md:[&_[data-score]>span]:w-28 md:[&_[data-score]>:last-child]:text-[13px] md:[&_[data-hits-label]]:sr-only">
                {ranking.data.map((score) => (
                  <li
                    key={score.userId}
                    className="flex items-center gap-3 border-b border-hairline-cool py-3 last:border-b-0"
                  >
                    <span className="w-7 shrink-0 text-center font-mono text-[14px] tabular-nums text-ink">
                      {score.rank}
                      <span className="sr-only">위</span>
                    </span>
                    <Avatar label={score.nickname} src={avatarUrl(score.avatarPath)} size={32} />
                    <span className="flex min-w-0 items-center gap-1.5">
                      <span className="truncate text-[14px] font-medium text-ink">{score.nickname}</span>
                      {score.userId === userId && <Pill variant="dark">나</Pill>}
                    </span>
                    {/* 모바일은 점수 위·적중 아래 두 줄, 넓은 화면은 열 머리에 맞춘 두 칸 */}
                    <span data-score="" className="ml-auto shrink-0 text-right">
                      <span className="block font-mono text-[14px] tabular-nums text-ink">
                        {formatCount(score.points)}점
                      </span>
                      <span className="block font-mono text-[11px] tabular-nums text-ink-mute">
                        {/* 넓은 화면에서는 열 머리가 "적중"을 말한다 — 글자는 스크린리더에만 남긴다 */}
                        <span data-hits-label="">적중 </span>
                        {formatCount(score.hits)}/{formatCount(score.scored)}
                      </span>
                    </span>
                  </li>
                ))}
              </ol>
              {/* 목록이 한도까지 찼을 때만 — 여기서 끝나는 까닭을 말한다. 밖의 순위는 위 "내 순위"가 보여 준다 */}
              {ranking.data.length >= RANKING_LIMIT && (
                <p className="mt-4 break-keep text-center text-[12px] leading-[1.6] text-ink-mute">
                  상위 {formatCount(RANKING_LIMIT)}명까지 보여 줘요.
                  {myRank.state === "ready" && " 내 순위는 맨 위에서 볼 수 있어요."}
                </p>
              )}
            </>
          )}
        </div>
      </RestoringSubScrollArea>
    </>
  );
}

/** 내 순위 한 줄 — 순위 · 점수 · 적중 */
function ScoreSummary({ score }: { score: PredictionScore }) {
  return (
    <p className="mt-2 flex flex-wrap items-baseline gap-x-3 whitespace-nowrap font-mono tabular-nums text-ink">
      <span className="text-[20px] tracking-[-0.5px]">{formatCount(score.rank)}위</span>
      <span className="text-[14px]">{formatCount(score.points)}점</span>
      <span className="ml-auto text-[12px] text-ink-mute">
        적중 {formatCount(score.hits)}/{formatCount(score.scored)}
      </span>
    </p>
  );
}
