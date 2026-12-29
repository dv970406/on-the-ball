"use client";

import { useState } from "react";
import Link from "next/link";
import { ROUTES, transferWindowByKey } from "@/shared/config";
import { formatCount } from "@/shared/lib";
import { Button, EmptyState, LinkPending, Skeleton, StaleBanner } from "@/shared/ui";
import { useMyPredictionsQuery } from "@/entities/prediction";
import { StatusBadge, playerName } from "@/entities/transfer";
import { EmptyNote } from "./empty-note";

/** 처음 보여 주는 예측 수 — 프로필의 다른 설정을 밀어내지 않게 나머지는 눌러서 편다 */
const INITIAL_ROWS = 5;

interface MyPredictionsProps {
  userId: string | undefined;
}

/**
 * 내가 고른 예측 — 고른 딜을 다시 찾아가는 자리다(최근에 고른 것부터).
 *
 * ⚠ **맞았는지를 여기서 판정하지 않는다.** 채점에는 창 마감 뒤의 유예·결과 뒤에 던진 표·굳힌 회차 결과가 얽혀 있어
 *   (`api-and-db.md` 딜 성사 예측 절) 화면이 다시 계산하면 위의 적중 수와 갈린다. 뱃지는 그 딜의 지금 상태일 뿐이다.
 */
export function MyPredictions({ userId }: MyPredictionsProps) {
  const predictions = useMyPredictionsQuery(userId);
  const [expanded, setExpanded] = useState(false);
  const list = predictions.data;

  if (!list) {
    if (!predictions.error) return <Skeleton className="mt-4 h-[67px] w-full" />;
    return (
      <EmptyState
        title="고른 예측을 불러오지 못했어요"
        description={predictions.error.message}
        onRetry={() => predictions.refetch()}
      />
    );
  }

  return (
    <>
      {predictions.error && (
        <div className="mt-4">
          <StaleBanner noun="고른 예측" onRetry={() => predictions.refetch()} />
        </div>
      )}
      {list.length === 0 ? (
        <EmptyNote className="min-h-[67px]">아직 고른 예측이 없어요.</EmptyNote>
      ) : (
        <ul className="mt-4 divide-y divide-hairline-cool rounded-sm border border-hairline-cool">
          {(expanded ? list : list.slice(0, INITIAL_ROWS)).map((p) => (
            <li key={`${p.dealId}:${p.roundKey}`}>
              <Link
                href={ROUTES.transfer(p.dealId)}
                className="relative flex items-center gap-3 px-4 py-3 transition-colors duration-150 ease-otb active:bg-ink/[0.08]"
              >
                <span className="min-w-0">
                  <span className="block text-[14px] font-medium text-ink">{playerName(p)}</span>
                  <span className="mt-0.5 block text-[12px] text-ink-mute">
                    {transferWindowByKey(p.roundKey)?.label ?? p.roundKey} · {p.willHappen ? "성사" : "불발"} 예측
                  </span>
                </span>
                <StatusBadge stage={p.stage} className="ml-auto" />
                <LinkPending className="rounded-none" />
              </Link>
            </li>
          ))}
        </ul>
      )}
      {!expanded && list.length > INITIAL_ROWS && (
        <Button variant="secondary" block className="mt-2" onClick={() => setExpanded(true)}>
          {formatCount(list.length - INITIAL_ROWS)}건 더 보기
        </Button>
      )}
    </>
  );
}
