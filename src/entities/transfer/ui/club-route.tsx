import { ArrowRight, Slash, X } from "lucide-react";
// ⚠ 배럴이 아니라 직접 경로다 — `"use client"`가 없어 서버 렌더 여지를 남긴다(`pill.tsx`와 같은 이유)
import { cn } from "@/shared/lib/cn";
import { Icon } from "@/shared/ui";
import { loanNote } from "../lib/deal-form";
import { destinationClubs, routeLabels, isLikelyDestination } from "../lib/route-label";
import { isDeadStage } from "../lib/stage";
import type { TransferDeal } from "../model/types";
import { CrestStack } from "./crest-stack";
import { DealFormMark } from "./deal-form-mark";
import { TransferCrest } from "./transfer-crest";

interface ClubRouteProps {
  deal: Pick<TransferDeal, "fromClub" | "toClub" | "isFreeAgent" | "suitors" | "stage" | "form" | "loanClause" | "loanClub">;
  /** 엠블럼 px */
  size: number;
  className?: string;
  /** 표의 칸 표지 — `DealRow`가 `"route"`를 넘긴다(칸 배치·md+ 줄바꿈은 `DealTable`의 범위가 건다) */
  "data-col"?: string;
}

/**
 * `로고 약칭 → 로고 약칭` — 행선지만 `font-medium text-ink`로 강조한다.
 * ⚠ **약칭이다**(정식명은 상세 경로 카드만) — 좁은 폭에 두 구단을 놓는 자리에서 정식명은 잘리고,
 *   잘린 구단 이름은 어느 구단인지 알 수 없다(`Team.shortName`과 같은 판단).
 * ⚠ 빈 칸의 문구는 `routeLabels`가 정한다 — 자유계약의 출발은 `FA`, 아직 정해지지 않은 행선지는 `미정`.
 * ⚠ 행선지 자리에 구단이 여럿이면(여러 구단이 노리는 루머) 엠블럼을 겹쳐 그리고(`CrestStack`) 이름은 `routeLabels`가
 *   접은 글자(앞 셋 + `외 N`)를 **두 줄까지** 흘린다 — 한 줄로 자르면 세 번째 구단이 잘려 `외 N`의 수가 거짓이 된다.
 * ⚠ **이름을 자르지 않는다 — 들지 않으면 덩어리째 줄을 바꾼다**(`flex-wrap`). 모바일 행에서 출발 덩어리·엠블럼 묶음·행선지 나열이
 *   한 줄을 나누면 출발 약칭이 `맨…`·`필라델피아 유…`로 잘렸다(실측) — 잘린 약칭은 어느 구단인지 알 수 없다(표의 규칙과 같다,
 *   `DealTable`). 행선지 덩어리가 들지 않으면 화살표 아래 다음 줄로 내려가고, 한 낱말이 칸보다 길 때만 그 안에서 꺾는다
 *   (`break-keep` + `overflow-wrap:anywhere`).
 * ⚠ **줄마다 가운데로 맞춘다**(`items-center`) — 행선지가 여럿이어도 같다. 화살표(12px)·결렬 원(16px)은 줄(18px)보다 낮아서,
 *   위로 맞추면(`items-start`) 엠블럼·글자의 가운데보다 3px·1px 솟는다(실측). 두 줄로 흐른 행선지 이름은 늘 제 줄에 혼자 서므로
 *   (덩어리째 줄을 바꾼다) 위로 맞춰 줄 것이 없다.
 * ⚠ 표지(`data-name` — 이름 글자, `data-route-from` — 출발 덩어리, `data-route-to` — 행선지 덩어리, 구단이 여럿이면 `"stacked"`)는 표의
 *   범위(`DealTable`)가 md+에서 잘림을 풀고 줄을 바꾸는 데 쓴다. 이 컴포넌트는 폭을 모른다 — 소식 카드·미니 카드에서는 표지가 아무 일도 하지 않는다.
 * ⚠ **덩어리(출발 · 행선지 · 유력한 하나)의 첫째는 엠블럼이다** — 표(md+)의 행은 엠블럼 쌍을 행 머리에 따로 그리므로(`DealRow`) 범위가
 *   덩어리의 첫째를 가려 이 줄을 글자만 남긴다. 엠블럼 앞에 다른 것을 두면 그것이 대신 가려진다(`유력`이 엠블럼 뒤에 서는 이유다).
 * ⚠ 행선지 자리에 구단이 여럿이면 **표(md+)에서는 가장 유력한 하나 + `외 N곳`** 한 덩어리(`data-route-lead`)로 바꿔 그린다 — 엠블럼
 *   겹치기 + 이름 셋을 그대로 두면 경로 칸이 늘 두 줄로 꺾여 표의 행 높이가 들쭉날쭉했다. 그 밖의 구단은 보드의 오른쪽 판(lg+)과 딜 상세의
 *   관심 구단 목록이 적는다(넓은 화면의 상세 히어로 `RouteHero`와 같은 판단). 모바일 행은 엠블럼 겹치기 + 이름 나열 그대로다.
 *   두 덩어리를 함께 싣고 범위가 하나만 보이게 한다(`display: none` — 가린 쪽은 스크린리더에도 읽히지 않는다).
 * ⚠ 확실한 행선지 없이 관심 구단만 있는 살아 있는 루머는 표(md+)에서 그 구단 이름 앞에 `유력`을 단다(`data-route-likely` — 관심 구단이
 *   하나뿐이어도). 이름 하나만 적으면 행선지로 읽힌다(상세 히어로의 "TO · 유력"과 같은 판단). 결렬·부인은 달지 않는다 — 유력하지 않다.
 *   결과가 난 딜(합의 완료·오피셜)도 달지 않는다. 모바일 행은 엠블럼 겹치기·이름 나열이 "여럿"을 보여 그대로 둔다.
 * ⚠ **임대** — 형태 표지(`DealFormMark` — `임대·의무`)를 출발 앞에 둔다("임대·의무: 첼시 → 빌라"로 읽힌다). 출발은 늘 보유 구단이고,
 *   선수가 다른 구단에 임대 중이면 그 구단은 **경로 밖 한 줄**(`loanNote` — "빌라 임대 중")로만 적는다 — 세 구단을 화살표로 이으면
 *   "빌라가 나폴리에 판다"는 연쇄 이적으로 읽힌다. 그 줄은 DOM에서 출발 바로 뒤(스크린리더: "첼시, 빌라 임대 중, 행선지 나폴리")이고
 *   화면에서는 맨 아래 줄(`order-last basis-full`)이다. 엠블럼 폭만큼 들여 출발 이름 아래에 선다(엠블럼을 가린 표에서는 범위가 들여쓰기를 걷는다 — `data-via`).
 * ⚠ 죽은 딜은 화살표 대신 원을 그린다 — 결렬은 X, 부인은 빗금(`/`). 원(`rounded-full`)은 컨트롤이 아니라 표시 요소 —
 *   `styling.md` "대상이 아닌 것". 크림슨 채움이지만 행 전체가 `grayscale`이라 회색으로 보인다(색이 아니라 형태가 뜻을 진다).
 */
export function ClubRoute({ deal, size, className, "data-col": dataCol }: ClubRouteProps) {
  const label = routeLabels(deal);
  const dead = isDeadStage(deal.stage);
  const denied = deal.stage === "denied";
  const destinations = destinationClubs(deal);
  const stacked = destinations.length > 1;
  const lead = destinations[0] ?? null;
  const likely = isLikelyDestination(deal);
  // 표(md+) 전용 — 기본은 숨고 범위(`DealTable`)가 md+에서 보인다(위 주석)
  const likelyMark = likely && (
    <span data-route-likely="" className="hidden shrink-0 text-[11px] font-normal text-ink-mute">
      유력
    </span>
  );
  const note = loanNote(deal);
  return (
    <span
      data-col={dataCol}
      className={cn(
        "flex min-w-0 flex-wrap items-center gap-x-[5px] gap-y-0.5 text-[12px] text-ink-mute",
        className,
      )}
    >
      <DealFormMark deal={deal} />
      <span data-route-from="" className="inline-flex min-w-0 items-center gap-[5px]">
        <TransferCrest club={deal.fromClub} size={size} />
        <span data-name="" className="break-keep [overflow-wrap:anywhere]">
          {label.from}
        </span>
      </span>
      {note && (
        // 출발 이름 아래로 들인다 — 엠블럼 폭(prop px)만큼이라 style로 준다(`styling.md`의 동적 값)
        <span data-via="" className="order-last basis-full whitespace-normal break-keep text-[11px] text-ink-mute" style={{ paddingLeft: size + 5 }}>
          <span className="sr-only">, </span>
          {note}
        </span>
      )}
      {dead ? (
        <span
          aria-hidden
          className="inline-grid size-4 shrink-0 place-items-center rounded-full bg-crimson text-white"
        >
          <Icon as={denied ? Slash : X} size={11} />
        </span>
      ) : (
        <Icon as={ArrowRight} size={12} className="shrink-0 text-ink-faint" />
      )}
      {/* 스크린리더용 — 아이콘이 `aria-hidden`이라 방향이 읽히지 않는다. "A, 행선지 B (결렬)"로 읽힌다
          ("A에서 B"는 조사 "(으)로"를 구단 이름 받침에 맞춰 붙일 수 없어 쓰지 않는다) */}
      <span className="sr-only">, 행선지 </span>
      <span
        data-route-to={stacked ? "stacked" : ""}
        className={cn("inline-flex min-w-0 items-center gap-[5px]", dead ? "font-normal text-ink-mute" : "font-medium text-ink")}
      >
        {stacked ? (
          <CrestStack clubs={destinations} size={size} className={dead ? "opacity-50" : undefined} />
        ) : (
          <TransferCrest club={destinations[0] ?? null} size={size} className={dead ? "opacity-50" : undefined} />
        )}
        {!stacked && likelyMark}
        {/* 취소선은 이름 글자에 건다(엠블럼에는 어차피 그려지지 않는다) — 표가 md+에서 행선지 덩어리를 풀어도(`contents`) 남게 */}
        <span
          data-name=""
          className={cn(
            "break-keep [overflow-wrap:anywhere]",
            stacked && "line-clamp-2",
            dead && "line-through decoration-hairline-strong",
          )}
        >
          {label.to}
        </span>
        {dead && <span className="sr-only"> ({denied ? "부인" : "결렬"})</span>}
      </span>
      {stacked && lead && (
        // 표(md+) 전용 — 모바일에서는 숨고 범위가 md+에서 보인다(위 주석)
        <span
          data-route-lead=""
          className={cn("hidden min-w-0 items-center gap-[5px]", dead ? "font-normal text-ink-mute" : "font-medium text-ink")}
        >
          <TransferCrest club={lead} size={size} className={dead ? "opacity-50" : undefined} />
          {likelyMark}
          <span data-name="" className={cn(dead && "line-through decoration-hairline-strong")}>
            {lead.shortName}
          </span>
          <span className="shrink-0 font-normal text-ink-mute">외 {destinations.length - 1}곳</span>
          {dead && <span className="sr-only"> ({denied ? "부인" : "결렬"})</span>}
        </span>
      )}
    </span>
  );
}
