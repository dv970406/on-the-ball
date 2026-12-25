"use client";

import type { WindowCountdown } from "@/shared/config";
import { useDeadline } from "../model/use-deadline";

const DAY_MS = 24 * 60 * 60 * 1000;
/** 이보다 적게 남으면 시계를 돌린다 — 이틀. 하루로 두면 하루 남짓 남았을 때 연 화면이 "1일"에 굳은 채 마감을 넘긴다 */
const LIVE_FROM_MS = 2 * DAY_MS;

interface WindowCountdownTextProps {
  /** 개장·마감 카운트다운(`transferWindowCountdown`) — 공식 일정이 없는 창이면 `null`이고 그리지 않는다 */
  countdown: WindowCountdown | null;
  /** 기준 시각(`serverNowMs ?? useNowMs()`) — `null`이면 그리지 않는다 */
  nowMs: number | null;
  serverNowMs: number | null;
}

/** 두 자리 0 채움 */
const pad = (n: number) => String(n).padStart(2, "0");

/**
 * ` · 개장까지 84일` — 창 이름 뒤에 붙는 개장·마감까지 남은 시간.
 *
 * ⚠ **이틀 넘게 남았으면 날 수만 적는다** — 석 달 남은 개장을 초 단위로 돌리면 화면에서 혼자 움직이는 숫자가 되어 눈을 끈다
 *   (정보는 "84일"이 전부다). 날 수는 기준 시각으로 한 번 계산한다(시계를 돌리지 않는다).
 * ⚠ 마지막 이틀은 `시:분:초`로 돈다(`LiveCountdown`) — 그때는 남은 시간이 실제로 소식이다. 그 시각에 닿으면 라벨째 사라진다.
 */
export function WindowCountdownText({ countdown, nowMs, serverNowMs }: WindowCountdownTextProps) {
  if (countdown === null || nowMs === null) return null;
  const remaining = Date.parse(countdown.at) - nowMs;
  if (remaining <= 0) return null;
  if (remaining < LIVE_FROM_MS) return <LiveCountdown label={countdown.label} at={countdown.at} serverNowMs={serverNowMs} />;
  return (
    <>
      {" · "}
      <span className="whitespace-nowrap">
        {countdown.label} <time dateTime={countdown.at}>{Math.floor(remaining / DAY_MS)}일</time>
      </span>
    </>
  );
}

/**
 * 마지막 이틀의 카운트다운 — `마감까지 14:22:08`(하루를 넘으면 시가 24를 넘는다).
 *
 * ⚠ **1초 틱의 리렌더를 이 컴포넌트 안에 가둔다.** 헤더나 뷰가 시계를 들면 매초 보드 전체가 다시 그려진다 — 그래서
 *   `useDeadline`의 state가 여기서만 산다.
 * ⚠ 숫자는 mono + `tabular-nums` — 자릿수가 바뀌어도 줄이 흔들리지 않는다.
 */
function LiveCountdown({ label, at, serverNowMs }: { label: WindowCountdown["label"]; at: string; serverNowMs: number | null }) {
  const remaining = useDeadline(at, serverNowMs);
  if (remaining === "closed" || remaining === null) return null;
  return (
    <>
      {" · "}
      <span className="whitespace-nowrap">
        {label}{" "}
        <time dateTime={at} className="font-mono tabular-nums text-ink">
          {`${pad(remaining.days * 24 + remaining.hours)}:${pad(remaining.minutes)}:${pad(remaining.seconds)}`}
        </time>
      </span>
    </>
  );
}
