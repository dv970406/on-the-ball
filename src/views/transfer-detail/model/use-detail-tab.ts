"use client";

import { useSearchParams } from "next/navigation";
import { useRef } from "react";
import { clearBackEntriesThen, replaceAddress, screenScroller } from "@/shared/lib";

export type DetailTabKey = "comments" | "reports";

/** 탭을 싣는 쿼리 이름 — 기본 탭(보도)은 주소에 적지 않는다(딜의 기본 주소가 하나로 남는다) */
const TAB_PARAM = "tab";

function withTab(href: string, tab: DetailTabKey): string {
  const url = new URL(href);
  if (tab === "reports") url.searchParams.delete(TAB_PARAM);
  else url.searchParams.set(TAB_PARAM, tab);
  return `${url.pathname}${url.search}${url.hash}`;
}

/**
 * 좁은 화면의 탭(보도 타임라인 | 댓글) — **주소가 소유한다**(`?tab=comments`). 뒤로·앞으로·새로 고침·로그인 복귀(`next`가 쿼리까지
 * 싣는다)에서 보던 탭으로 돌아온다. 모르는 값은 기본 탭이다.
 *
 * 보도가 기본이다 — 댓글을 기본으로 두면 들어오자마자 "아직 댓글이 없어요"가 보이고 핵심인 보도는 탭을 눌러야 나온다(거의 모든 딜이
 * 댓글보다 보도가 많다). 넓은 화면은 두 패널이 다 보여 이 값이 아무것도 가리지 않는다.
 *
 * ⚠ 바꾸는 것은 주소 바꿔 끼우기(`replaceAddress`)다 — 탭 전환이 기록을 쌓으면 뒤로 가기가 탭을 하나씩 되짚는다. `router.replace`는
 *   동적 라우트라 누를 때마다 서버 왕복을 부른다(보드의 `navigateBoard`와 같은 판단).
 * ⚠ 바꾸기 전에 **뒤로 가기용 칸을 걷는다**(`clearBackEntriesThen` — 안드로이드에서 열어 둔 답글 칸). 탭을 넘기면 그 칸은 가려지는데
 *   칸을 쥔 채로 두면 다음 뒤로 가기가 보이지 않는 것을 닫고, 그 칸 위에서 주소를 바꾸면 칸이 걷힐 때 탭이 되돌아간다.
 *   닫힌 칸의 글은 초안으로 남는다(`useCommentComposer`).
 * ⚠ 읽는 것은 `useSearchParams`다 — 서버 page가 prop으로 내려 주면 뒤로 가기가 **옛 페이로드**(탭을 바꾸기 전 주소로 그린 것)를
 *   되살려 주소는 댓글인데 화면은 보도가 된다. 이 라우트가 **동적(`ƒ`)이라** 서버 첫 렌더에도 값이 있어 하이드레이션이 갈리지 않는다 —
 *   라우트가 정적이 되면 빌드가 실패한다(Suspense를 씌워 덮지 않는다 — 본문이 서버 HTML에서 사라진다. `nextjs.md`).
 */
export function useDetailTab() {
  const tab: DetailTabKey = useSearchParams().get(TAB_PARAM) === "comments" ? "comments" : "reports";
  /** 화면의 `<main>`(굴리는 것은 `screenScroller`가 정한다) · 위에 붙는 탭 줄 · 두 패널을 감싼 상자 */
  const scrollerRef = useRef<HTMLElement>(null);
  const rowRef = useRef<HTMLDivElement>(null);
  const panelsRef = useRef<HTMLDivElement>(null);

  const select = (next: DetailTabKey) => {
    if (next === tab) return;
    // 탭 줄이 위에 붙은 채로 바꾸면 새 패널의 **첫머리**부터 보인다 — 안 맞추면 긴 타임라인 중간의 위치가 댓글 목록에 그대로 쓰인다.
    // 줄이 제자리에 있으면(아직 붙지 않았다 · 붙지 않는 폭) 패널이 줄 바로 아래라 0이다
    const row = rowRef.current;
    const panels = panelsRef.current;
    if (row && panels && scrollerRef.current) {
      const hidden = row.getBoundingClientRect().bottom - panels.getBoundingClientRect().top;
      if (hidden > 1) screenScroller(scrollerRef.current).scrollTop -= hidden;
    }
    clearBackEntriesThen(() => replaceAddress(withTab(window.location.href, next)));
  };

  return { tab, select, scrollerRef, rowRef, panelsRef };
}
