import type { ReactNode } from "react";
import Link from "next/link";
import { ROUTES, type WindowCountdown } from "@/shared/config";
import { LinkPending, SiteInfoLinks } from "@/shared/ui";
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

/** 둘러보기 링크의 모양 — 밑줄 글자(누르는 영역은 `hit-area`가 44px로 넓힌다. `relative`도 그 유틸이 준다 — `LinkPending`이 기댄다) */
const BROWSE_LINK =
  "hit-area whitespace-nowrap text-[12px] font-medium text-ink-secondary underline decoration-hairline-strong underline-offset-[3px] transition-colors duration-150 ease-otb hover:text-ink hover:decoration-ink active:text-ink";

/**
 * 둘러보기 — 구단별·날짜별 화면으로 가는 길. 보드의 머리에 둔다 — 목록은 끝없이 이어 받아 **목록 아래에는 닿을 수 있는 자리가 없다.**
 * 그 화면들은 검색 착지점이라 크롤러가 보드에서 찾아 들어갈 앵커가 있어야 한다(사이트맵만으로 두지 않는다) — 서버 HTML에 실린다.
 * 프리페치를 끈다 — 동적 라우트라 뷰포트 프리페치가 받아 오는 것이 없다(`DealRow`와 같은 판단).
 *
 * @param short 좁은 머리 줄용 — 보이는 글자는 `구단별`·`날짜별`이고 나머지는 읽히기만 한다(`sr-only` — 링크의 이름은 그대로다).
 *   320px에서 사이트 정보 링크와 한 줄에 서려면 이 길이여야 한다. "이적시장" 제목 바로 아래라 무엇을 구단별로 보는지는 제목이 말한다.
 */
function BoardBrowseLinks({ short = false }: { short?: boolean }) {
  const rest = short ? "sr-only" : undefined;
  return (
    <nav aria-label="이적시장 둘러보기" className="flex items-center gap-x-5">
      <Link href={ROUTES.transferClubs} prefetch={false} className={BROWSE_LINK}>
        구단별<span className={rest}> 이적시장</span>
        <LinkPending className="rounded-sm" />
      </Link>
      <Link href={ROUTES.transferDays} prefetch={false} className={BROWSE_LINK}>
        날짜별<span className={rest}> 소식</span>
        <LinkPending className="rounded-sm" />
      </Link>
    </nav>
  );
}

/**
 * 이적시장 헤더(lg 미만) — 제목 + "읽는 법" · 한 줄(`2027 겨울 · 개장까지 84일`) · 링크 줄(둘러보기 + 사이트 정보).
 *
 * ⚠ 제목이 곧 화면의 `h1`이다 — 이 화면은 제목을 실제로 그리므로 sr-only h1을 따로 두지 않는다
 *   (두면 같은 글자가 두 번 읽힌다). **DOM에서는 보드의 맨 앞이다** — 뷰가 이 블록을 격자(레일·목록·판) 밖 맨 앞에 둔다
 *   (제목 순서 h1 → h2, Tab 순서는 화면 순서). 목록을 받는 중이든 실패했든 늘 그린다 — h1은 어느 상태에서든 하나다.
 * ⚠ **lg+에서는 제목만 남긴다(sr-only)** — 창 이름·카운트다운·링크는 그 폭에서 가운데 열의 머리 줄(`BoardContextLine`)과 왼쪽 레일이
 *   그린다. 제목 요소를 지우지 않고 가리기만 하는 이유는 **h1이 어느 폭이든 하나**여야 해서다. 이 블록을 lg+에서 그대로 보이면 레일·판이
 *   그 높이만큼 아래에서 시작한다(`board.md`의 2분할 절).
 * ⚠ **건수를 적지 않는다** — 구간마다 몇 건인지는 구간 탭이 말한다.
 * ⚠ **링크 줄이 머리에 있는 이유** — 목록이 끝없이 이어져 화면의 끝이 없다. 구단별·날짜별 화면으로 가는 길과 사이트 정보
 *   (서비스 소개 · 개인정보처리방침 — 비로그인도 닿아야 한다. `SiteInfoLinks` 주석)는 그래서 목록 **위**에 둔다.
 *   - 누르는 영역(44px)이 위아래 컨트롤과 겹치지 않는 간격으로 둔다: "읽는 법"은 제목 줄에 서고(이 줄과 57px), 아래 여백 14px은
 *     바로 밑에 탭 줄이 올 때(소식이 없는 보드) 이 줄의 영역이 탭을 덮지 않는 값이다. 줄이나 여백을 바꾸면 다시 잰다.
 *   - 좁은 화면(320px)에서 두 묶음이 한 줄에 들지 않으면 사이트 정보가 다음 줄로 내려간다(`flex-wrap`).
 */
export function BoardHeader({ label, countdown, nowMs, serverNowMs, guide }: BoardHeaderProps) {
  return (
    <div className="px-5 pb-3.5 pt-[22px] lg:p-0">
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-[26px] font-medium leading-none tracking-[-0.9px] text-ink lg:sr-only">이적시장</h1>
        {guide && <div className="lg:hidden">{guide}</div>}
      </div>
      <p className="mt-[7px] break-keep text-[12px] text-ink-mute lg:hidden">
        {label}
        <WindowCountdownText countdown={countdown} nowMs={nowMs} serverNowMs={serverNowMs} />
      </p>
      <div className="mt-2.5 flex flex-wrap items-center justify-between gap-x-4 gap-y-2.5 lg:hidden">
        <BoardBrowseLinks short />
        <SiteInfoLinks dense />
      </div>
    </div>
  );
}

/**
 * lg+ 가운데 열의 머리 줄 — `2027 겨울 이적시장 · 개장까지 84일` + 둘러보기 링크 · 사이트 정보 · "읽는 법". lg 미만의 `BoardHeader`가
 * 갖는 정보를 넓은 화면의 목록 머리로 옮긴 것이다.
 *
 * ⚠ 같은 정보가 `BoardHeader`와 이 줄에 한 벌씩 있고 한쪽은 CSS로 가려진다 — 폭으로 갈라 하나만 그리면 서버 HTML이 한 폭의 것이
 *   되어 다른 폭의 첫 화면이 하이드레이션 뒤에 바뀐다. 마지막 이틀의 1초 시계는 둘이 하나를 나눠 쓴다(`useDeadline`).
 * ⚠ 구간별 건수 칸을 두지 않는다(`BoardHeader`와 같은 판단) — 건수는 바로 아래 구간 탭이 말한다.
 * ⚠ **사이트 정보는 왼쪽 레일이 서기 전(`min-[90rem]` 미만)에만 이 줄에 둔다** — 레일이 서면 그 맨 아래가 그 자리다(`BoardRail`).
 * ⚠ 줄이 모자라면(2분할이 막 서는 폭) 링크 묶음이 다음 줄로 내려간다(`flex-wrap` — 창 이름을 말줄임하지 않는다). 그래서 높이는
 *   고정이 아니라 하한이다. 이 줄은 가운데 열 안이라 레일·판의 자리는 그대로다.
 */
export function BoardContextLine({ label, countdown, nowMs, serverNowMs, guide }: BoardHeaderProps) {
  return (
    <div className="hidden min-h-11 flex-wrap items-center justify-between gap-x-4 gap-y-1 border-b border-hairline-cool px-5 py-1.5 lg:flex">
      <p className="text-[12px] text-ink-mute">
        <span className="font-medium text-ink">{label} 이적시장</span>
        <WindowCountdownText countdown={countdown} nowMs={nowMs} serverNowMs={serverNowMs} />
      </p>
      <div className="ml-auto flex items-center gap-x-4">
        <BoardBrowseLinks />
        <SiteInfoLinks dense className="min-[90rem]:hidden" />
        {guide}
      </div>
    </div>
  );
}
