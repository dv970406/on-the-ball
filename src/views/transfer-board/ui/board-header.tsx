import type { ReactNode } from "react";
import type { WindowCountdown } from "@/shared/config";
import { WindowCountdownText } from "./deadline-countdown";

interface BoardHeaderProps {
  /** 보드가 추적하는 창의 이름 — `trackedTransferWindow(nowMs).label` */
  label: string;
  /** 개장·마감 카운트다운(`transferWindowCountdown`) — 공식 일정이 없는 창이면 `null`이고 그리지 않는다 */
  countdown: WindowCountdown | null;
  /** 기준 시각(`serverNowMs ?? useNowMs()`) */
  nowMs: number | null;
  serverNowMs: number | null;
  /** "읽는 법" 진입점 */
  guide?: ReactNode;
}

/**
 * 이적시장 헤더(lg 미만) — 제목 + 한 줄(`2027 겨울 · 개장까지 84일`) + "읽는 법".
 *
 * ⚠ 제목이 곧 화면의 `h1`이다 — 이 화면은 제목을 실제로 그리므로 sr-only h1을 따로 두지 않는다
 *   (두면 같은 글자가 두 번 읽힌다). **DOM에서는 보드의 맨 앞이다** — 뷰가 이 블록을 격자(레일·목록·판) 밖 맨 앞에 둔다
 *   (제목 순서 h1 → h2, Tab 순서는 화면 순서).
 * ⚠ **lg+에서는 제목만 남긴다(sr-only)** — 창 이름·카운트다운은 그 폭에서 가운데 열의 머리 줄(`BoardContextLine`)이 그린다.
 *   제목 요소를 지우지 않고 가리기만 하는 이유는 **h1이 어느 폭이든 하나**여야 해서다. 이 블록을 lg+에서 그대로 보이면 레일·판이
 *   그 높이만큼 아래에서 시작한다(`board.md`의 2분할 절).
 * ⚠ **건수를 적지 않는다** — 구간마다 몇 건인지는 구간 탭이 말한다. 같은 수를 머리·탭·구간 제목이 되풀이하던 것이 첫 화면을
 *   숫자로 채웠다.
 */
export function BoardHeader({ label, countdown, nowMs, serverNowMs, guide }: BoardHeaderProps) {
  return (
    <div className="flex items-end justify-between gap-3 px-5 pb-1 pt-[22px] lg:block lg:p-0">
      <div className="min-w-0">
        <h1 className="text-[26px] font-medium leading-none tracking-[-0.9px] text-ink lg:sr-only">이적시장</h1>
        <p className="mt-[7px] break-keep text-[12px] text-ink-mute lg:hidden">
          {label}
          <WindowCountdownText countdown={countdown} nowMs={nowMs} serverNowMs={serverNowMs} />
        </p>
      </div>
      {/* 6px 올려 둔다(768px 미만) — "읽는 법"의 누르는 영역(44px)이 바로 아래 소식의 곁 링크와 겹치지 않게 */}
      {guide && <div className="mb-1.5 md:mb-0 lg:hidden">{guide}</div>}
    </div>
  );
}

/**
 * lg+ 가운데 열의 머리 줄 — `2027 겨울 이적시장 · 개장까지 84일` + "읽는 법". lg 미만의 `BoardHeader`가 갖는 정보를 넓은 화면의
 * 목록 머리로 옮긴 것이다.
 *
 * ⚠ 같은 정보가 `BoardHeader`와 이 줄에 한 벌씩 있고 한쪽은 CSS로 가려진다 — 폭으로 갈라 하나만 그리면 서버 HTML이 한 폭의 것이
 *   되어 다른 폭의 첫 화면이 하이드레이션 뒤에 바뀐다. 마지막 이틀의 1초 시계는 둘이 하나를 나눠 쓴다(`useDeadline`).
 * ⚠ 구간별 건수 칸을 두지 않는다(`BoardHeader`와 같은 판단) — 건수는 바로 아래 구간 탭이 말한다.
 */
export function BoardContextLine({ label, countdown, nowMs, serverNowMs, guide }: BoardHeaderProps) {
  return (
    <div className="hidden h-11 items-center justify-between gap-3 border-b border-hairline-cool px-5 lg:flex">
      <p className="min-w-0 truncate text-[12px] text-ink-mute">
        <span className="font-medium text-ink">{label} 이적시장</span>
        <WindowCountdownText countdown={countdown} nowMs={nowMs} serverNowMs={serverNowMs} />
      </p>
      {guide}
    </div>
  );
}
