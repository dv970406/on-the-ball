import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
// ⚠ 배럴이 아니라 직접 경로다 — `@/shared/lib`는 "use client" 훅을 포함하는데 이 컴포넌트는
//   서버에서 렌더된다(app/not-found.tsx). 배럴 자신이 index.ts에 "서버는 여기서 import 금지"를
//   적어 두었고, 같은 디렉터리의 button-class.ts가 같은 이유로 직접 경로를 쓴다.
import { cn } from "@/shared/lib/cn";
import { Icon } from "./icon";
import { RetryButton } from "./retry-button";

interface EmptyStateProps {
  icon?: LucideIcon;
  title: string;
  /**
   * 제목의 요소 — 기본은 `<p>`다(목록 안의 빈 상태는 제목이 아니다). 화면에 제목이 이것뿐인 자리(404·오류 화면)는 `"h1"`을 준다 —
   * 같은 문장의 `sr-only` h1을 따로 두면 스크린리더가 두 번 읽는다.
   */
  titleAs?: "p" | "h1";
  description?: string;
  /** 하단 액션 (버튼 등) — 명시하면 onRetry보다 우선 */
  action?: ReactNode;
  /**
   * 오류 재시도 핸들러 — action이 없을 때 "다시 시도" 버튼을 자동 렌더.
   * Promise를 돌려주면(`() => refetch()`) 끝날 때까지 버튼이 진행 중으로 바뀐다(`RetryButton`).
   */
  onRetry?: () => void | Promise<unknown>;
  className?: string;
}

/** 빈 상태·오류·설정 안내 공용 컴포넌트 */
export function EmptyState({
  icon,
  title,
  titleAs: Title = "p",
  description,
  action,
  onRetry,
  className,
}: EmptyStateProps) {
  // action 우선, 없으면 onRetry로 재시도 버튼 구성
  const footer =
    action ??
    (onRetry ? <RetryButton onRetry={onRetry} /> : null);

  return (
    <div
      className={cn(
        "flex flex-col items-center justify-center gap-2 px-8 py-14 text-center",
        className,
      )}
    >
      {icon && (
        <span className="mb-1 flex size-11 items-center justify-center rounded-full border border-hairline-cool bg-canvas-soft text-ink-mute">
          <Icon as={icon} size={20} />
        </span>
      )}
      {/* 한국어는 낱말 단위로 꺾는다 — 좁은 화면에서 "불러오지 못했/어요"처럼 글자 사이에서 꺾였다 */}
      <Title className="break-keep text-[15px] font-medium text-ink">{title}</Title>
      {description && (
        <p className="break-keep text-[13px] leading-relaxed text-ink-mute">{description}</p>
      )}
      {footer && <div className="mt-3">{footer}</div>}
    </div>
  );
}
