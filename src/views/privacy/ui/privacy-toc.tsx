"use client";

import type { MouseEvent } from "react";
import { isPlainClick } from "@/shared/lib";

interface PrivacyTocProps {
  /** 절의 제목과 앵커 id — 본문 제목과 같은 목록이다(단일 소스는 `privacy-view.tsx`의 `SECTIONS`) */
  sections: readonly { id: string; title: string }[];
}

/**
 * 방침의 목차 — 누르면 그 절로 가고 주소의 해시만 **바꿔 끼운다**(기록을 쌓지 않는다). 뒤로 한 번이면 들어온 화면으로 돌아간다.
 *
 * ⚠ 브라우저의 앵커 이동(또는 `location.replace("#…")`)에 맡기지 않는다 — 새 기록 칸의 `history.state`가 비어, 그 칸으로 돌아올 때
 *   Next 라우터가 무시한다(주소만 바뀌고 화면은 그대로인 헛걸음 — 실측). 바꿔 끼우기(`replaceAddress`)는 Next가 감싸 자기 상태를 옮겨 싣는다.
 * ⚠ 해시는 남긴다 — 새로 고침·주소 복사가 보던 절로 간다. JS가 없거나 해시로 바로 들어온 진입은 본문 제목의 `id`가 받는다.
 * ⚠ 제목에 포커스를 옮긴다(제목의 `tabIndex={-1}`) — 앵커 이동이 하던 "다음 Tab은 그 절부터"를 대신한다. 스크롤은 위에서 했으므로 `preventScroll`이다.
 */
export function PrivacyToc({ sections }: PrivacyTocProps) {
  const handleClick = (e: MouseEvent<HTMLAnchorElement>, id: string) => {
    const heading = document.getElementById(id);
    // 새 탭·새 창으로 열기는 브라우저에 맡긴다
    if (!heading || !isPlainClick(e)) return;
    e.preventDefault();
    window.history.replaceState(null, "", `#${id}`);
    heading.scrollIntoView();
    heading.focus({ preventScroll: true });
  };

  return (
    <nav aria-label="목차" className="mt-6 rounded-md bg-canvas-soft px-4 py-4">
      <p className="text-[13px] font-semibold text-ink">목차</p>
      <ol className="mt-2 flex flex-col gap-1 text-[13px] leading-[1.6]">
        {sections.map((s, i) => (
          <li key={s.id}>
            <a
              href={`#${s.id}`}
              onClick={(e) => handleClick(e, s.id)}
              className="inline-flex min-h-11 items-center break-keep text-ink-secondary hover:text-ink active:text-ink active:underline active:underline-offset-[3px]"
            >
              {i + 1}. {s.title}
            </a>
          </li>
        ))}
      </ol>
    </nav>
  );
}
