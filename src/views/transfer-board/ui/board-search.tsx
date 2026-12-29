import { Search, X } from "lucide-react";
import { useId, useRef, type KeyboardEvent, type Ref } from "react";
import { cn } from "@/shared/lib";
import { Icon } from "@/shared/ui";

interface BoardSearchProps {
  value: string;
  onChange: (next: string) => void;
  /** 펼치자마자 커서를 두려는 호출부가 쓴다(`FilterRail`) */
  ref?: Ref<HTMLInputElement>;
  /** 칸에 커서가 놓였다 — 자판이 가리지 않는 자리로 칸을 옮기는 호출부가 쓴다(`FilterRail`) */
  onFocus?: () => void;
  className?: string;
}

/**
 * 선수·구단 찾기 입력칸 — 칩 줄(`FilterRail`)과 넓은 화면 왼쪽 레일(`BoardRail`)이 같은 칸을 쓴다. 치는 대로 목록이 걸러진다(제출이 없다).
 *
 * ⚠ 모바일 글자는 16px이다 — 그보다 작으면 iOS 사파리가 포커스할 때 화면을 확대하고 되돌리지 않는다.
 * ⚠ 엔터는 자판만 내린다(모바일) — 결과는 이미 그려져 있다. 한글 조합을 확정하는 엔터는 지나 보낸다.
 * ⚠ 브라우저가 그리는 지우기 단추는 감춘다 — 모양·크기가 브라우저마다 달라 직접 둔다.
 * ⚠ 코드로 주는 포커스는 `preventScroll`이다 — 칸의 자리는 호출부가 정한다. 브라우저에 맡기면 iOS가 자판을 올리며 화면째 민다
 *   (`useIosKeyboardGuard`).
 */
export function BoardSearch({ value, onChange, ref, onFocus, className }: BoardSearchProps) {
  const id = useId();
  const boxRef = useRef<HTMLDivElement>(null);
  const handleKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter" && !e.nativeEvent.isComposing) e.currentTarget.blur();
  };
  // 지운 뒤 커서는 칸에 남긴다 — 단추가 사라지면 포커스가 문서로 빠진다
  const handleClear = () => {
    onChange("");
    boxRef.current?.querySelector("input")?.focus({ preventScroll: true });
  };

  return (
    <div
      ref={boxRef}
      className={cn(
        "flex h-11 items-center gap-2 rounded-sm border border-hairline-strong bg-canvas pl-3 pr-1.5 transition-colors duration-150 ease-otb focus-within:border-ink md:h-9",
        className,
      )}
    >
      <Icon as={Search} size={15} className="flex-none text-ink-mute" />
      <label htmlFor={id} className="sr-only">
        선수·구단 찾기
      </label>
      <input
        id={id}
        ref={ref}
        type="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onFocus={onFocus}
        onKeyDown={handleKeyDown}
        placeholder="선수·구단 이름"
        autoComplete="off"
        autoCorrect="off"
        spellCheck={false}
        enterKeyHint="search"
        maxLength={60}
        className="h-full min-w-0 flex-1 bg-transparent text-[16px] text-ink outline-none placeholder:text-ink-mute-2 md:text-[13px] [&::-webkit-search-cancel-button]:hidden"
      />
      {value !== "" && (
        <button
          type="button"
          onClick={handleClear}
          aria-label="검색어 지우기"
          className="hit-area grid size-7 flex-none place-items-center rounded-sm text-ink-mute transition-colors duration-150 ease-otb active:bg-ink/[0.08]"
        >
          <Icon as={X} size={14} />
        </button>
      )}
    </div>
  );
}
