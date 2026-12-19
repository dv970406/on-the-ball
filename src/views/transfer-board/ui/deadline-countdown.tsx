"use client";

import type { WindowCountdown } from "@/shared/config";
import { useDeadline } from "../model/use-deadline";

interface DeadlineCountdownProps {
  label: WindowCountdown["label"];
  /** 개장 또는 마감 시각(UTC ISO) — `transferWindowCountdown` */
  at: string;
  /** 서버가 렌더한 시각 — 없으면 `null`(클라이언트 시계로 떨어진다) */
  serverNowMs: number | null;
}

/** 두 자리 0 채움 — 일 수가 100을 넘으면 그대로 세 자리다(`padStart`는 자르지 않는다) */
const pad = (n: number) => String(n).padStart(2, "0");

/**
 * `마감까지 / 06일 14:22:08` — 헤더 우측의 개장·마감 카운트다운.
 *
 * ⚠ **그 시각에 닿으면 라벨째 사라진다.** `00일 00:00:00`을 남기지 않는다 — 지난 시각의 카운트다운은
 *   보여줄 것이 없다.
 * ⚠ **1초 틱의 리렌더를 이 컴포넌트 안에 가둔다.** 헤더나 뷰가 시계를 들면 매초 보드 전체가
 *   다시 그려진다 — 그래서 `useDeadline`의 state가 여기서만 산다.
 * ⚠ lg+에서는 라벨과 시각을 한 줄로 둔다 — 그 폭의 자리는 높이가 고정된 지수 띠(`IndexBand`)의 둘째 줄이라 세우면 띠 밖으로 넘친다.
 * ⚠ 숫자는 mono + `tabular-nums`. `whitespace-nowrap`이 없으면 좁은 폭에서
 *   `일`과 시각 사이가 접힌다.
 */
export function DeadlineCountdown({ label, at, serverNowMs }: DeadlineCountdownProps) {
  const remaining = useDeadline(at, serverNowMs);
  if (remaining === "closed") return null;

  const text = remaining
    ? `${pad(remaining.days)}일 ${pad(remaining.hours)}:${pad(remaining.minutes)}:${pad(remaining.seconds)}`
    : "--일 --:--:--";

  return (
    <div className="flex-none text-right lg:flex lg:items-baseline lg:gap-2">
      <span className="label-mono">{label}</span>
      <time
        dateTime={at}
        className="mt-1 block whitespace-nowrap lg:mt-0 font-mono text-[15px] leading-none tabular-nums text-ink"
      >
        {text}
      </time>
    </div>
  );
}
