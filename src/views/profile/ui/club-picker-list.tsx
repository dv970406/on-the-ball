"use client";

import { useId, useRef, useState } from "react";
import { Check, Search, X } from "lucide-react";
import { TRANSFER_LEAGUES, type TransferClub, TransferCrest, type TransferLeague, clubMatchesSearch, searchTerm } from "@/entities/transfer";
import { Icon, SheetItem, chipClassName } from "@/shared/ui";

interface ClubPickerListProps {
  clubs: TransferClub[];
  /** 고른 구단의 코드 */
  followed: ReadonlySet<string>;
  onToggle: (club: TransferClub, selected: boolean) => void;
}

/**
 * 응원 구단 시트의 내용 — 이름으로 찾기 · 리그만 보기 · 리그별 구단 줄. 백 곳 가까운 구단을 굴려서만 찾게 하지 않는다.
 *
 * ⚠ 찾는 말과 고른 리그는 **여기가 갖는다** — 시트가 닫히면 이 컴포넌트가 언마운트되어 다음에 열 때 처음부터 시작한다.
 * ⚠ 열자마자 칸에 커서를 두지 않는다 — 자판이 목록을 가린다. 굴려서 고르는 사람이 먼저다.
 * ⚠ 선택 표시는 리그 시트(`views/transfer-board`의 `LeagueSheet`)와 같은 형태다 — 16px 체크 + `bg-canvas-soft`,
 *   비선택은 같은 폭의 빈칸. 체크 아이콘은 `aria-hidden`이라 sr-only "(선택됨)"을 함께 둔다.
 */
export function ClubPickerList({ clubs, followed, onToggle }: ClubPickerListProps) {
  const inputId = useId();
  const headingPrefix = useId();
  const headRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const [typed, setTyped] = useState("");
  /** 이 리그만 본다 — `null`이면 전부 */
  const [league, setLeague] = useState<TransferLeague | null>(null);

  const search = searchTerm(typed);
  const groups = TRANSFER_LEAGUES.map((name, index) => ({
    name,
    // 리그명에는 공백이 있어(`세리에 A`) id로 쓸 수 없다 — 노출 순서의 자리 번호로 만든다
    headingId: `${headingPrefix}-${index}`,
    items:
      league !== null && league !== name
        ? []
        : clubs.filter((club) => club.league === name && clubMatchesSearch(club, search)),
  })).filter((group) => group.items.length > 0);

  /** 거르는 조건이 바뀌면 맨 위부터 보여 준다 — 굴리는 것은 이 내용을 담은 `Sheet`의 스크롤 영역이다 */
  const scrollToTop = () => {
    const scroller = headRef.current?.parentElement?.parentElement;
    if (scroller) scroller.scrollTop = 0;
  };
  const handleType = (next: string) => {
    setTyped(next);
    scrollToTop();
  };

  return (
    // ⚠ 최소 높이를 시트의 최대 높이(85%에서 그래버·여백을 뺀 값)에 맞춘다 — 시트는 아래에 붙어 있어, 결과가 줄어 시트가 낮아지면
    //   찾기 칸이 자판 뒤로 내려간다
    <div className="min-h-[calc(85dvh-60px)]">
      {/* `-top-1` — 시트의 스크롤 영역이 위아래 4px 여백(`py-1`)을 갖는다. 0에 붙이면 그 틈으로 지나가는 목록이 비친다 */}
      <div ref={headRef} className="sticky -top-1 z-10 border-b border-hairline-cool bg-canvas px-5 pb-3">
        <div className="flex h-11 items-center gap-2 rounded-sm border border-hairline-strong bg-canvas pl-3 pr-1.5 transition-colors duration-150 ease-otb focus-within:border-ink">
          <Icon as={Search} size={15} className="flex-none text-ink-mute" />
          <label htmlFor={inputId} className="sr-only">
            구단 찾기
          </label>
          <input
            id={inputId}
            ref={inputRef}
            type="search"
            value={typed}
            onChange={(e) => handleType(e.target.value)}
            // 엔터는 자판만 내린다 — 결과는 치는 대로 걸러져 있다. 한글 조합을 확정하는 엔터는 지나 보낸다
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.nativeEvent.isComposing) e.currentTarget.blur();
            }}
            placeholder="구단 이름"
            autoComplete="off"
            autoCorrect="off"
            autoCapitalize="none"
            spellCheck={false}
            enterKeyHint="search"
            maxLength={60}
            // 16px — 그보다 작으면 iOS 사파리가 포커스할 때 화면을 확대한다(styling.md)
            className="h-full min-w-0 flex-1 bg-transparent text-[16px] text-ink outline-none placeholder:text-ink-mute [&::-webkit-search-cancel-button]:hidden"
          />
          {typed !== "" && (
            <button
              type="button"
              aria-label="찾는 이름 지우기"
              className="hit-area grid size-7 flex-none place-items-center text-ink-mute"
              onClick={() => {
                handleType("");
                // 단추가 사라지면 포커스가 문서로 빠진다 — 칸에 남긴다
                inputRef.current?.focus({ preventScroll: true });
              }}
            >
              <Icon as={X} size={14} />
            </button>
          )}
        </div>
        {/* 위아래 여백은 칩의 넓힌 누르는 영역이 `overflow-y-hidden`에 잘리지 않게 한다(styling.md 히트 영역 절) */}
        <div className="no-scrollbar -mx-5 mt-[4.5px] -mb-[5.5px] flex gap-1.5 overflow-x-auto overflow-y-hidden px-5 py-[5.5px]">
          {TRANSFER_LEAGUES.map((name) => (
            <button
              key={name}
              type="button"
              aria-pressed={league === name}
              className={chipClassName(league === name)}
              onClick={() => {
                setLeague(league === name ? null : name);
                scrollToTop();
              }}
            >
              {name}
            </button>
          ))}
        </div>
      </div>

      {groups.length === 0 && (
        <p className="break-keep px-5 py-6 text-center text-[13px] leading-[1.6] text-ink-mute">
          {league === null
            ? "맞는 구단이 없어요. 유럽 5대 리그 구단만 고를 수 있어요."
            : `${league}에는 맞는 구단이 없어요.`}
        </p>
      )}

      {groups.map(({ name, headingId, items }) => (
        <section key={name} aria-labelledby={headingId}>
          <h2 id={headingId} className="px-5 pb-1 pt-3 text-[12px] font-medium text-ink-mute">
            {name}
          </h2>
          <ul>
            {items.map((club) => {
              const selected = followed.has(club.code);
              return (
                <li key={club.code} className={selected ? "bg-canvas-soft" : undefined}>
                  <SheetItem onClick={() => onToggle(club, selected)}>
                    <span aria-hidden className="inline-flex w-4 shrink-0 justify-center">
                      {selected && <Icon as={Check} size={16} />}
                    </span>
                    <TransferCrest club={club} size={24} className="shrink-0" />
                    <span className="min-w-0 truncate">{club.name}</span>
                    {selected && <span className="sr-only">(선택됨)</span>}
                  </SheetItem>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}
