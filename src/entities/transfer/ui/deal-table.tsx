// ⚠ `"use client"`가 없다 — 상호작용이 없는 렌더러라 서버 렌더 여지를 남긴다. 그래서 순수 함수는 배럴이 아니라
//    직접 경로로 가져온다(`architecture.md`).
import type { ReactNode } from "react";
import { cn } from "@/shared/lib/cn";

/**
 * 딜 표의 범위 — `DealRow`의 **행마다 같은 규칙**(md+의 열 · 칸 배치 · 행 사이 디바이더 · md+ 행 상자 · 포커스 링)을 여기 한 번만
 * 적는다. 행은 표지만 단다:
 * - `li[data-deal-row]` — 행(디바이더·md+ 행 상자). 그 직계 링크가 열을 갖는 줄이다. 죽은 딜(결렬·부인)이면 `data-dead`도 단다.
 * - 칸: `[data-col=crests|name|route|source]`(행이 직접 그리는 요소), 상태 뱃지·이적료·변동폭은 모바일 묶음의 자리
 *   (`[data-g=meta]`의 첫째, `[data-g=money]`의 첫째·둘째) — 다른 컴포넌트(`StatusBadge`·`FeeValue`·`FeeDelta`)에 표지 prop을
 *   새로 열지 않으려고 묶음 안의 순서로 찾는다. ⚠ 그래서 `DealRow`의 묶음 안 순서를 바꾸면 여기도 함께 바꾼다.
 * - `[data-name]` — 표에서 **잘리지 않고 줄바꿈하는** 이름 글자(선수명 · 경로의 출발·행선지 약칭).
 * - `[data-status-head]` — **머리가 상태를 이미 말하는 목록**(보드의 오피셜·합의 완료·루머 구간, 진행 중의 소구간). 행을 담는 `ul`에 단다.
 *
 * md+의 행은 **두 줄**이다: (상태) · 엠블럼 쌍 · 이름/경로 · 이적료/변동 · 출처/시각·보도 수. 열 머리 줄은 없다 — 칸마다 값이
 * 스스로 뜻을 진다(금액 · 출처 이름 · 시각).
 * - 열은 **이름 붙인 선**(`st`·`cr`·`nm`·`fee`·`src`)으로 적고 칸은 선 이름으로 놓는다 — 상태 칸이 있는 목록과 없는 목록이 칸 배치
 *   규칙을 한 벌로 쓴다. 열 폭의 리터럴은 여기 두 줄뿐이다.
 * - 이적료·출처 칸은 하한이 있는 비율(`minmax(104px,0.24fr)`)이다 — 목록 폭은 화면 폭을 따라 단조롭게 늘지 않는다(1024px 2분할에서
 *   640px, 왼쪽 레일이 서는 1440px에서 다시 750px 안팎). 구간(브레이크포인트)으로 열을 가르면 그 경계마다 다시 재야 한다. 좁으면 하한에
 *   서고 넓으면 이름 칸과 함께 는다. 하한은 가장 긴 값(`FA(자유 계약)` · 흔한 출처 이름)에 맞춘다.
 *   ⚠ 열 폭은 **내용과 무관한 값**이어야 한다(`auto` 금지) — 행마다 자기 grid라 내용을 따르면 행마다 열이 어긋난다.
 * - **상태 칸은 머리가 상태를 말하지 않는 목록에만 선다**(보드의 결렬·부인 — 결렬과 부인이 섞인다 · 구단 화면 — 구역이 영입·방출이다).
 *   구간 이름이 곧 상태인 목록(`data-status-head`)에서는 lg+에서 상태 칸을 접는다 — 탭·구간 머리·행이 같은 말을 세 번 하면 행에서
 *   가장 진한 자리가 아무 정보도 주지 않는다. 뱃지는 `sr-only`로 남긴다(행 링크의 이름에서 상태가 빠지지 않게).
 *   ⚠ 접는 것은 **lg+부터**다 — 그 폭에서는 보드의 구간 탭 줄이 스크롤 영역 위에 붙어 지금 구간을 늘 말한다(`GroupTabs`).
 *     md(768–1023)에는 그 줄이 붙지 않아(모바일 앱바가 그 자리를 쓴다) 긴 구간 한가운데에서 상태를 말하는 것이 행뿐이다.
 *   ⚠ `data-status-head`를 단 목록은 **그 머리에 상태를 그린다**(뱃지 — `BoardSections`). 표지만 달면 lg+에서 상태가 화면에서 사라진다.
 * - 엠블럼 쌍(`data-col=crests`)이 행 머리에 서므로 경로 줄의 엠블럼은 가린다(`ClubRoute`의 덩어리 첫째) — 경로 줄은 글자만 남는다.
 *   쌍 사이의 방향 표시(›)는 행이 요소로 싣지 않고 범위가 `after:`로 그린다(칸 폭 70px = 22 + 30 + 표시·간격).
 * - 변동폭은 변동이 있을 때만 이적료 아래에 선다(`FeeDelta`의 `data-flat` — 모바일 행도 같다) — 금액마다 `—`를 달면 칸이 소음으로 찬다.
 * - 출처 칸: 첫 줄 공신력 표시 + 출처 이름, 둘째 줄 시각 · 보도 수. 방금 나온 소식(`data-fresh`)은 시각을 진하게 그린다.
 *   출처 이름은 칸보다 길면 말줄임한다(구단·선수 이름과 달리 잘려도 다른 것으로 읽히지 않고, 전부는 상세 판의 보도 목록이 적는다).
 * 디바이더: 같은 구간의 행 사이에만(`[data-deal-row]+[data-deal-row]` — 형제 선택자). 모바일은 행 패딩 안에서 끝나고
 * (`inset-x-3`), md+에서는 전폭이다. 접힌 행(`hidden`)도 형제 자리에 남아 선이 끊기지 않는다.
 *
 * ⚠ **표의 이름은 자르지 않는다** — 좁은 칸에 두 구단을 놓는 자리라 약칭이지만, 약칭도 잘리면 어느 구단인지 알 수 없다
 *   (`api-and-db.md`). md+에서 경로 줄은 **줄을 바꾼다**: 출발 덩어리는 통째로 한 줄에 서고, 행선지 덩어리가 들지 않으면 다음
 *   줄로 내려간다(`flex-wrap`). 행선지가 여럿이면 가장 유력한 하나 + `외 N곳`만 적는다(그 밖의 구단은 판·상세의 관심 구단 목록이
 *   적는다 — `ClubRoute`). 확실한 행선지가 없는 루머면 그 구단 앞에 `유력`을 단다. 이름 글자는 낱말 단위로 꺾인다(`break-keep` — 한 낱말이 칸보다 길 때만 그 안에서 꺾는다).
 *   모바일 행도 자르지 않고 덩어리째 줄을 바꾼다(`ClubRoute`가 폭과 무관하게 그렇게 그린다) — 표의 범위는 거기에 유력 표시와
 *   `외 N곳` 한 덩어리만 더한다.
 * ⚠ 죽은 딜의 흐림은 `opacity`가 아니라 글자색 토큰(`text-ink-mute`)이다 — 행이 칸마다 자기 색을 갖고, 범위는 출처 이름만 맞춘다.
 * ⚠ 죽은 딜의 취소선은 md+에서 굵고 진하게 그린다(1.5px · `ink-mute-2`) — 행 전체가 회색 배경이라 1px
 *   헤어라인 색이면 1배율 화면에서 거의 보이지 않는다(Firefox 실측). 모바일은 그대로다.
 * ⚠ 행 링크의 포커스 링은 잉크 `outline`이다(입력칸의 `focus:border-ink`와 같은 래더) — J/K로 옮긴 행이 어디인지 보여야 한다.
 *   그림자(`ring`)가 아니다(그림자 예외 목록 밖). 마우스 클릭에는 뜨지 않는다(`focus-visible`).
 *
 * ⚠ 왜 행에 적지 않는가: 보드는 한 화면에 행이 백여 개다. 같은 클래스 문자열을 행마다 실으면 그만큼 HTML이 부푼다
 *   (모바일이 받는 문서에 데스크톱 전용 규칙이 행 수만큼 실린다). 규칙은 범위에 한 번, 행에는 표지만 둔다(`styling.md`).
 * ⚠ 자손 선택자의 특이성(클래스 + 속성)이 행 요소의 클래스 하나보다 높아 md+에서 모바일 값을 이긴다 — 모바일에서는 이 규칙이
 *   아예 없다(디바이더·포커스 링만 모바일에도 걸린다). 상태 칸을 접는 규칙은 속성이 하나 더 붙어 기본 규칙을 이긴다.
 * ⚠ 칸의 세로 자리는 `row-[1/span_2]`처럼 **한 유틸로** 적는다 — `row-start-*`와 `row-span-*`을 함께 쓰면 줄임 속성과 풀어 쓴
 *   속성의 생성 순서에 결과가 걸린다.
 * ⚠ `DealRow`는 **이 범위 안에서만** 그린다 — 밖에 두면 디바이더가 없고 md+에서 두 줄 행으로 펼쳐지지 않는다.
 */
const TABLE_SCOPE = [
  // 열 — 상태 칸이 있는 목록(기본) / 머리가 상태를 말하는 목록(lg+)
  "md:[&_[data-deal-row]>a]:grid-cols-[[st]_72px_[cr]_70px_[nm]_minmax(0,1fr)_[fee]_minmax(104px,0.24fr)_[src]_minmax(148px,0.34fr)]",
  "lg:[&_[data-status-head]_[data-deal-row]>a]:grid-cols-[[cr]_70px_[nm]_minmax(0,1fr)_[fee]_minmax(104px,0.24fr)_[src]_minmax(148px,0.34fr)]",
  // 디바이더
  "[&_[data-deal-row]+[data-deal-row]]:before:absolute [&_[data-deal-row]+[data-deal-row]]:before:inset-x-3 [&_[data-deal-row]+[data-deal-row]]:before:top-0 [&_[data-deal-row]+[data-deal-row]]:before:h-px [&_[data-deal-row]+[data-deal-row]]:before:bg-hairline-cool [&_[data-deal-row]+[data-deal-row]]:before:content-['']",
  "md:[&_[data-deal-row]+[data-deal-row]]:before:inset-x-0",
  // md+ 행 상자
  "md:[&_[data-deal-row]]:mx-0 md:[&_[data-deal-row]]:rounded-none md:[&_[data-deal-row]>a]:gap-y-0.5 md:[&_[data-deal-row]>a]:rounded-none md:[&_[data-deal-row]>a]:px-5 md:[&_[data-deal-row]>a]:py-2.5",
  // md+ 행 링크의 hover(모바일은 행이 `active:`만 갖는다)
  "md:[&_[data-deal-row]>a]:hover:bg-canvas-soft",
  // 모바일 묶음 중 이름·경로 묶음과 메타 줄을 풀어 자식을 곧장 칸에 놓는다(이적료 묶음은 상자째 한 칸이다)
  "md:[&_[data-deal-row]>a>div:not([data-g=money])]:contents",
  // 포커스 링
  "[&_[data-deal-row]>a]:focus-visible:outline-2 [&_[data-deal-row]>a]:focus-visible:-outline-offset-2 [&_[data-deal-row]>a]:focus-visible:outline-ink",
  // 칸 — 상태(머리가 상태를 말하는 목록에서는 lg+에서 접는다 — 스크린리더에는 남긴다)
  "md:[&_[data-g=meta]>:first-child]:col-start-[st] md:[&_[data-g=meta]>:first-child]:row-[1/span_2] md:[&_[data-g=meta]>:first-child]:justify-self-start",
  "lg:[&_[data-status-head]_[data-g=meta]>:first-child]:sr-only",
  // 칸 — 엠블럼 쌍(md+ 전용 — 행 요소는 모바일에서 `hidden`이다)
  "md:[&_[data-col=crests]]:col-start-[cr] md:[&_[data-col=crests]]:row-[1/span_2] md:[&_[data-col=crests]]:flex md:[&_[data-col=crests]]:items-center md:[&_[data-col=crests]]:gap-1.5",
  // 엠블럼 사이의 방향 표시(›) — 행에 요소를 두지 않고 여기서 그린다(`after:`를 가운데로, 둘째 엠블럼을 그 뒤로)
  "md:[&_[data-col=crests]]:after:order-1 md:[&_[data-col=crests]]:after:size-[5px] md:[&_[data-col=crests]]:after:shrink-0 md:[&_[data-col=crests]]:after:border-r-[1.5px] md:[&_[data-col=crests]]:after:border-t-[1.5px] md:[&_[data-col=crests]]:after:border-ink-faint md:[&_[data-col=crests]]:after:[transform:rotate(45deg)] md:[&_[data-col=crests]]:after:content-[''] md:[&_[data-col=crests]>:last-child]:order-2",
  // 칸 — 선수(첫 줄)
  "md:[&_[data-col=name]]:col-start-[nm] md:[&_[data-col=name]]:row-start-1 md:[&_[data-col=name]]:min-w-0 md:[&_[data-col=name]]:self-end md:[&_[data-col=name]]:font-semibold",
  // 선수 칸의 포지션 — md+에서만 보인다(모바일 행에서는 `hidden`)
  "md:[&_[data-col=name]>[data-pos]]:inline",
  // 칸 — 경로(둘째 줄 · 줄바꿈 — 위 주석)
  "md:[&_[data-col=route]]:col-start-[nm] md:[&_[data-col=route]]:row-start-2 md:[&_[data-col=route]]:mt-0 md:[&_[data-col=route]]:items-center md:[&_[data-col=route]]:self-start md:[&_[data-col=route]]:whitespace-normal md:[&_[data-col=route]]:break-keep md:[&_[data-col=route]]:text-[13px]",
  // 경로 줄의 엠블럼(덩어리의 첫째)은 가린다 — 행 머리의 엠블럼 쌍이 대신 선다. 임대 중 표기의 들여쓰기(엠블럼 폭)도 걷는다
  "md:[&_[data-col=route]_[data-route-from]>:first-child]:hidden md:[&_[data-col=route]_[data-route-to]>:first-child]:hidden md:[&_[data-col=route]_[data-route-lead]>:first-child]:hidden md:[&_[data-col=route]_[data-via]]:pl-0!",
  // 행선지가 여럿이면 엠블럼 겹치기 + 이름 셋 대신 "가장 유력한 하나 + 외 N곳" 한 덩어리로 — 경로 줄이 한 줄에 선다(`ClubRoute`)
  "md:[&_[data-route-to=stacked]]:hidden md:[&_[data-route-lead]]:inline-flex",
  // 확실한 행선지가 없는 루머의 그 구단 앞 `유력`(`ClubRoute`) — md+에서만 보인다
  "md:[&_[data-route-likely]]:inline",
  "md:[&_[data-col=route]_[data-name]]:decoration-ink-mute-2 md:[&_[data-col=route]_[data-name]]:decoration-[1.5px]",
  // 이름 글자 — 말줄임·줄 수 제한을 풀고 낱말 단위로 꺾는다
  "md:[&_[data-name]]:line-clamp-none md:[&_[data-name]]:whitespace-normal md:[&_[data-name]]:break-keep md:[&_[data-name]]:[overflow-wrap:anywhere]",
  // 칸 — 이적료 묶음(금액 위 · 변동폭 아래). 변동이 없으면 어느 폭이든 금액만이고, md+에서는 "직전 보도 대비" 글자를 걷는다(금액 바로 아래라 뜻이 선다)
  "md:[&_[data-g=money]]:col-start-[fee] md:[&_[data-g=money]]:row-[1/span_2]",
  "md:[&_[data-g=money]>:first-child]:decoration-ink-mute-2 md:[&_[data-g=money]>:first-child]:decoration-[1.5px]",
  "[&_[data-g=money]>[data-flat]]:hidden md:[&_[data-g=money]>:nth-child(2)>:first-child]:hidden",
  // 칸 — 출처(첫 줄 출처, 둘째 줄 시각 · 보도 수). 모바일 메타 줄의 출처·시각을 두 줄로 다시 놓는다
  "md:[&_[data-col=source]]:col-start-[src] md:[&_[data-col=source]]:row-[1/span_2] md:[&_[data-col=source]]:ml-0 md:[&_[data-col=source]]:flex md:[&_[data-col=source]]:min-w-0 md:[&_[data-col=source]]:flex-col md:[&_[data-col=source]]:items-end md:[&_[data-col=source]]:gap-[3px] md:[&_[data-col=source]]:whitespace-nowrap",
  "md:[&_[data-who]]:max-w-full md:[&_[data-who]]:text-ink-secondary md:[&_[data-dead]_[data-who]]:text-ink-mute md:[&_[data-who]>:last-child]:truncate",
  "md:[&_[data-sep]]:hidden md:[&_[data-count]]:inline",
  "md:[&_[data-fresh]]:font-medium md:[&_[data-fresh]]:text-ink",
  // 결렬 사유(모바일 메타 줄) — md+ 행에는 자리가 없다(상세 판이 말한다)
  "md:[&_[data-gist]]:hidden",
].join(" ");

interface DealTableProps {
  children: ReactNode;
  className?: string;
}

/** 딜 표의 범위(`TABLE_SCOPE`) — 행(`DealRow`)을 이 안에 둔다 */
export function DealTable({ children, className }: DealTableProps) {
  return <div className={cn(TABLE_SCOPE, className)}>{children}</div>;
}
