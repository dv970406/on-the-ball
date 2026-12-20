"use client";

import { useDeferredValue, useEffect, useState } from "react";
import { searchTerm } from "@/entities/transfer";
import { type BoardQuery, boardHref } from "../lib/board-href";

/**
 * 이 문서에서 마지막으로 찾던 검색어와 그때의 보드(필터 주소) — 상세에 갔다 돌아오면 보드가 새로 마운트되는데, 비우면 찾던 목록과 스크롤 자리를 함께 잃는다.
 * 문서 안에서만 기억한다(`BoardSections`의 펼친 행 수와 같은 방식) — 서버·하이드레이션 첫 렌더는 늘 빈 값이다.
 * ⚠ **같은 필터의 보드로 돌아왔을 때만** 되살린다 — 구단 화면의 "○○만 보기"처럼 다른 목록을 연 사람에게 이전 검색어가 걸려 있으면 안 된다.
 */
let last = { search: "", board: "" };

/**
 * 보드의 이름 검색.
 *
 * ⚠ **주소에 싣지 않는다** — 다른 필터와 다르다. 분석 도구(gtag)가 주소를 이벤트마다 함께 보내므로, 주소에 실으면 사용자가 친 글이 그대로
 *   나간다(`nextjs.md` 분석 절의 금지). 글자마다 기록을 바꾸는 것도 브라우저가 제한한다.
 * - `search`는 입력칸의 값(곧바로), `applied`는 목록에 거는 값이다 — 수백 행을 다시 거르는 동안 글자가 밀리지 않게 한 박자 늦춘다. 조합 중인
 *   홑자모·빈칸만 있으면 빈 값이라 목록이 그대로다(`searchTerm`).
 */
export function useBoardSearch(query: BoardQuery) {
  const board = boardHref(query);
  const [search, changeSearch] = useState(() => (last.board === board ? last.search : ""));
  useEffect(() => {
    last = { search, board };
  }, [search, board]);
  return { search, applied: useDeferredValue(searchTerm(search)), changeSearch };
}
