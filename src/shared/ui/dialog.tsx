"use client";

import { useEffect, useId, useRef } from "react";
import { cn, useBackDismiss, useFocusTrap } from "@/shared/lib";

/**
 * 확인 버튼의 성격.
 *
 * ⚠ **에메랄드 위 글자는 `text-on-primary`다 — 흰색 금지**(`styling.md`).
 * ⚠ boolean 두 개(`destructive`·`primary`)로 두지 않는다 — 배타적인 값을 boolean으로
 *   나누면 둘 다 켠 상태가 타입으로 표현되고, 그때 무엇이 이기는지가 구현 순서에 걸린다
 *   (`code-quality.md`: 동작은 의미 기반 prop으로).
 */
const CONFIRM_TONE = {
  /** 기본 — 되돌릴 수 있는 확인 */
  ink: "border-ink bg-ink text-white",
  /** 사용자가 원해서 누르는 진행 — 이 다이얼로그의 컬러 이벤트다 */
  primary: "border-primary bg-primary text-on-primary",
  /** 파괴적 — 삭제 */
  danger: "border-crimson bg-crimson text-white",
} as const satisfies Record<string, string>;

type ConfirmTone = keyof typeof CONFIRM_TONE;

/** 열린 직후 스크림 클릭을 무시하는 창 — 더블탭 간격(보통 300ms 안)을 덮는다 */
const SCRIM_GUARD_MS = 350;

interface DialogProps {
  open: boolean;
  /** 취소 — 스크림 클릭·Escape가 모두 이걸 부른다 */
  onCancel: () => void;
  onConfirm: () => void;
  title: string;
  description: string;
  cancelLabel: string;
  confirmLabel: string;
  /** 확인 버튼의 성격. 기본은 잉크 블랙 */
  confirmTone?: ConfirmTone;
  /**
   * 확인을 잠시 막는다 — 문구가 아직 확정되지 않았을 때(댓글 삭제가 답글 수를 다시 세는 동안).
   * ⚠ 취소는 막지 않는다 — 기다리는 동안에도 빠져나갈 수 있어야 한다.
   */
  confirmDisabled?: boolean;
  /**
   * 기본은 `alertdialog` — 되돌릴 수 없는 확인(댓글 삭제 등)이 이 컴포넌트의 원래 자리다.
   *
   * ⚠ **`alertdialog`는 `alert` 시맨틱을 물려받아 내용을 assertive하게 끼어들어 읽는다.**
   *   ARIA 1.2가 이 롤에 두는 조건은 "긴급하거나 데이터를 잃는" 알림인데, 사용자가 방금 스스로
   *   누른 로그인 안내는 둘 다 아니다 → `SignInDialog`는 `role="dialog"`를 넘긴다.
   */
  role?: "dialog" | "alertdialog";
}

/**
 * 확인 다이얼로그 — 되돌릴 수 없는 확인과 로그인 안내가 함께 쓴다.
 *
 * ⚠ 기본 role은 `alertdialog`(사용자의 응답을 기다리는 중단성 대화)이고,
 *   긴급하지도 파괴적이지도 않은 자리는 `role="dialog"`를 넘긴다 — 아래 prop 주석 참고.
 * ⚠ 스크림 클릭·Escape·안드로이드의 뒤로 가기는 **취소**로 처리한다 — 파괴적 액션이 기본값이 되면 안 된다.
 * ⚠ **이 층은 컬러 이벤트를 스스로 하나 갖는다.** 스크림이 아래를 덮어 같은 뷰포트로
 *   세지 않기 때문이다 — 사유는 `styling.md`의 다이얼로그 항목.
 */
export function Dialog({
  open,
  onCancel,
  onConfirm,
  title,
  description,
  cancelLabel,
  confirmLabel,
  confirmTone = "ink",
  confirmDisabled,
  role = "alertdialog",
}: DialogProps) {
  const ref = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const descId = useId();
  useFocusTrap(ref, open, onCancel);
  // 안드로이드의 뒤로 가기는 **취소**다(화면을 떠나지 않고 이 다이얼로그만 닫는다 — `overlay-history`)
  useBackDismiss(open, onCancel);
  /** 열린 시각 — 여는 클릭의 두 번째 탭이 스크림에 떨어져 곧바로 닫히는 것을 막는다(아래 스크림 주석) */
  const openedAtRef = useRef(0);
  useEffect(() => {
    if (open) openedAtRef.current = performance.now();
  }, [open]);

  if (!open) return null;

  return (
    <>
      <div
        // ⚠ `fixed` — lg 미만은 문서가 스크롤한다(`app/layout.tsx`). 프레임 기준 `absolute`면 스크롤한 만큼 화면 밖에 뜬다
        className="fixed inset-0 z-80 bg-ink/50 motion-safe:animate-[cm-fade_0.2s_cubic-bezier(0.2,0,0,1)_both]"
        // ⚠ 열리자마자 들어온 스크림 클릭은 취소로 보지 않는다 — 여는 버튼을 더블탭하면 두 번째 탭이
        //   막 뜬 스크림에 떨어져 다이얼로그가 열리자마자 닫혔다(QA 실측). Escape·취소 버튼은 그대로다.
        onClick={() => {
          if (performance.now() - openedAtRef.current < SCRIM_GUARD_MS) return;
          onCancel();
        }}
        // ⚠ 스크림을 눌러도 포커스를 옮기지 않는다 — 막힌 클릭(위 가드)이 포커스만 `<body>`로 빼 모달 밖에
        //   두었다(QA 실측). 닫히는 클릭이면 포커스 복귀는 여는 쪽이 맡는다.
        onMouseDown={(e) => e.preventDefault()}
        aria-hidden
      />
      <div
        ref={ref}
        role={role}
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={descId}
        tabIndex={-1}
        className={cn(
          "fixed inset-x-6 top-1/2 z-[82] rounded-xl bg-canvas outline-none",
          // 좌우로 끝까지 늘어나지 않게 가운데 카드로 묶는다(768px 미만은 프레임 430px에서 좌우 24px을 뺀 폭) —
          // inset-x + max-w + mx-auto가 가운데 정렬이다(translateX를 쓰지 않는다 — 아래 transform과 합성된다)
          "mx-auto max-w-[382px] md:max-w-[400px]",
          // ⚠ -translate-y-1/2 표준 유틸이 아니라 arbitrary property다 — 같은 요소에 animation이
          //   있으면 `translate` 개별 프로퍼티가 `transform`과 합성되어 조용히 어긋난다(styling.md).
          //   이 자리는 globals.css 주석이 이미 translateY 충돌을 경고한 곳이다.
          "[transform:translateY(-50%)]",
          "px-[22px] pb-4 pt-6 shadow-[0_16px_48px_rgba(0,0,0,0.12)]",
          "motion-safe:animate-[cm-fade_0.2s_cubic-bezier(0.2,0,0,1)_both]",
        )}
      >
        {/*
          ⚠ 가운데 정렬 + `text-balance`. 이 카드는 좌우 여백이 24px뿐이라 좌측 정렬이면
            마지막 줄이 짧게 남을 때마다 내용이 왼쪽으로 쏠려 보인다 — balance가 줄 길이를
            고르게 맞춘다(문구가 짧은 확인 대화라 성립한다).
          ⚠ **한국어는 `word-break: keep-all`이 필요하다.** 브라우저 기본값은 한글을 CJK로
            보아 음절 아무 데서나 끊어서 "먼저 로그인해 주세 / 요."가 된다.
            `break-words`는 그 상태로 두면 넘칠 때의 탈출구다 — 제목에 닉네임(최대 20자)이
            들어오는 자리가 있어 keep-all만으로는 카드 밖으로 삐져나간다.
          ⚠ 표준 유틸 `break-keep`을 쓰지 않고 arbitrary property인 이유는 twMerge가
            `break-keep`과 `break-words`를 **같은 그룹으로 보아 하나만 남기기** 때문이다
            (실측). 지금은 `cn()`을 거치지 않아 둘 다 살아 있지만, 나중에 누가 감싸면
            조용히 한쪽이 사라진다.
        */}
        <h2
          id={titleId}
          className="text-balance break-words text-center text-[17px] font-semibold tracking-[-0.4px] text-ink [word-break:keep-all]"
        >
          {title}
        </h2>
        <p
          id={descId}
          className="mb-5 mt-2 text-balance break-words text-center text-[13px] leading-[1.6] text-ink-mute [word-break:keep-all]"
        >
          {description}
        </p>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={onCancel}
            className="h-11 flex-1 rounded-sm border border-hairline-strong bg-canvas text-[15px] font-medium text-ink transition-colors duration-150 ease-otb active:border-ink"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={confirmDisabled}
            className={cn(
              "h-11 flex-1 rounded-sm border text-[15px] font-medium",
              "transition-colors duration-150 ease-otb disabled:opacity-40",
              CONFIRM_TONE[confirmTone],
            )}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </>
  );
}
