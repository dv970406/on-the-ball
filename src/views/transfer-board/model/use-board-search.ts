"use client";

import { useCallback, useDeferredValue, useEffect, useRef, useState } from "react";
import { searchTerm } from "@/entities/transfer";
import { type BoardQuery, boardHref } from "../lib/board-href";

/**
 * 이 문서에서 마지막으로 찾던 검색어와 그때의 보드(필터 주소) — 상세에 갔다 돌아오면 보드가 새로 마운트되는데, 비우면 찾던 목록과 스크롤 자리를 함께 잃는다.
 * 문서 안에서만 기억한다(`BoardSections`의 펼친 행 수와 같은 방식) — 서버·하이드레이션 첫 렌더는 늘 빈 값이다.
 * ⚠ **같은 필터의 보드로 돌아왔을 때만** 되살린다 — 구단 화면의 "○○만 보기"처럼 다른 목록을 연 사람에게 이전 검색어가 걸려 있으면 안 된다.
 */
let last = { search: "", board: "" };

/**
 * 글쇠가 멎고 목록에 걸기까지의 시간 — 치는 동안에는 목록을 바꾸지 않는다. 두벌식은 한 글자가 글쇠 두세 번이라, 글쇠마다 걸면
 * "엔드릭" 석 자에 목록이 세 번 갈린다(실측) — 치는 사람의 눈앞에서 구간과 행이 계속 바뀐다. 손이 멎는 간격보다 길고, 다 친 뒤
 * 기다린다고 느끼는 시간보다 짧게 둔다.
 */
const SEARCH_DEBOUNCE_MS = 250;

/**
 * 보드의 이름 검색.
 *
 * ⚠ **주소에 싣지 않는다** — 다른 필터와 다르다. 분석 도구(gtag)가 주소를 이벤트마다 함께 보내므로, 주소에 실으면 사용자가 친 글이 그대로
 *   나간다(`seo.md` 분석 절의 금지). 글자마다 기록을 바꾸는 것도 브라우저가 제한한다.
 * - `search`는 입력칸의 값(곧바로), `applied`는 목록에 거는 값이다 — **글쇠가 멎은 뒤에**(`SEARCH_DEBOUNCE_MS`) 건다. 조합 중인
 *   홑자모·빈칸만 있으면 빈 값이라 목록이 그대로다(`searchTerm`).
 * ⚠ **비우는 것은 기다리지 않는다** — 지우기 단추·찾기 닫기로 비웠는데 걸러진 목록이 한 박자 남으면 닫은 것이 먹지 않은 것처럼 보인다.
 * ⚠ 건 뒤의 렌더는 한 박자 늦춘다(`useDeferredValue`) — 수백 행을 다시 거르는 동안 이어 치는 글자가 밀리지 않게.
 */
export function useBoardSearch(query: BoardQuery) {
  const board = boardHref(query);
  const [search, setSearch] = useState(() => (last.board === board ? last.search : ""));
  const [applied, setApplied] = useState(() => searchTerm(search));
  useEffect(() => {
    last = { search, board };
  }, [search, board]);

  const timerRef = useRef(0);
  useEffect(() => () => window.clearTimeout(timerRef.current), []);
  const changeSearch = useCallback((next: string) => {
    setSearch(next);
    window.clearTimeout(timerRef.current);
    const term = searchTerm(next);
    if (term === "") {
      setApplied("");
      return;
    }
    timerRef.current = window.setTimeout(() => setApplied(term), SEARCH_DEBOUNCE_MS);
  }, []);

  return { search, applied: useDeferredValue(applied), changeSearch };
}
