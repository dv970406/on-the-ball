"use client";

import { useState, useSyncExternalStore } from "react";
import { useBackDismiss } from "@/shared/lib";

/** 구단을 누르는 순간의 검색어를 **지금 기록 칸**에 적어 두는 자리(`history.state`) — 그 칸으로 돌아왔을 때만 읽힌다 */
const STATE_KEY = "__otbClubSearch";

/** 기록 칸의 상태는 이동 없이 바뀌지 않는다 — 구독할 것이 없다(다시 마운트될 때 읽힌다) */
function subscribe() {
  return () => {};
}

function readRemembered(): string {
  const state: unknown = window.history.state;
  if (typeof state !== "object" || state === null) return "";
  const value = (state as Record<string, unknown>)[STATE_KEY];
  return typeof value === "string" ? value : "";
}

/** 서버 HTML에는 늘 전체 목록이 실린다 — 하이드레이션 첫 렌더도 같은 값이어야 한다 */
function readOnServer(): string {
  return "";
}

/** 지금 기록 칸에 검색어를 적는다(주소는 그대로다). 같은 값이면 쓰지 않는다 */
function remember(value: string) {
  if (readRemembered() === value) return;
  // Next가 적어 둔 라우터 상태(`__NA`·트리)와 뒤로 가기용 칸의 표지를 그대로 옮겨 적는다 — 빠뜨리면 돌아올 때 Next가 문서를 새로 받는다
  const state: unknown = window.history.state;
  window.history.replaceState({ ...(typeof state === "object" ? state : null), [STATE_KEY]: value }, "");
}

/**
 * 구단 목록의 이름 찾기 — 입력값, 구단에 들어갔다 돌아왔을 때의 되살리기, 안드로이드의 뒤로 가기.
 *
 * - **구단을 열었다 돌아오면 찾던 이름이 남는다.** 이 화면은 떠나면 언마운트되어 입력값이 사라진다 — 구단 링크를 누르는 순간 지금
 *   기록 칸에 적어 두고(`keep`), 그 칸으로 돌아와 다시 마운트될 때 읽는다. 링크를 눌러 **새로 들어온** 화면은 새 칸이라 적힌 것이 없다 —
 *   한참 뒤에 다시 들어온 화면에 지난 검색어가 걸려 있지 않다(모듈 변수로 기억하면 그렇게 된다).
 * - **안드로이드의 뒤로 가기는 찾던 이름부터 지운다**(`useBackDismiss` — 보드의 찾기와 같다). 자판이 떠 있으면 첫 뒤로 가기는 자판이
 *   가져가고, 그다음이 이름을 지워 전체 목록으로 돌린다. 화면은 그대로다.
 *
 * ⚠ 주소에 싣지 않는다 — 이 라우트는 통째로 프리렌더되고(`searchParams`를 읽으면 깨진다), 사용자가 친 글이 주소에 실리면 분석 이벤트로
 *   나간다(`seo.md`). 기록 칸의 상태는 브라우저 밖으로 나가지 않는다.
 * ⚠ 적어 둔 값은 `useSyncExternalStore`로 읽는다 — 새로 고친 문서의 하이드레이션 첫 렌더는 서버 HTML(전체 목록)과 같아야 한다.
 *   입력값(`typed`)이 생기면 그것이 이긴다.
 * ⚠ 글자마다 적지 않는다 — 사파리는 `replaceState`를 짧은 시간에 많이 부르면 예외를 던진다. 적는 순간은 구단을 누를 때와 다 지웠을 때뿐이다.
 */
export function useClubSearch() {
  const remembered = useSyncExternalStore(subscribe, readRemembered, readOnServer);
  /** 이 마운트에서 사용자가 친 값 — `null`이면 아직 손대지 않았다(적어 둔 값을 보여 준다) */
  const [typed, setTyped] = useState<string | null>(null);
  const value = typed ?? remembered;

  const change = (next: string) => {
    setTyped(next);
    // 다 지운 것은 적어 둔 값도 지운다 — 남기면 다른 길로 나갔다 이 칸으로 돌아올 때 지운 이름이 되살아난다
    if (next === "") remember("");
  };
  const clear = () => change("");

  useBackDismiss(value !== "", clear, "state");

  return {
    value,
    change,
    clear,
    /** 구단 링크의 `onClick` — 떠나기 직전의 검색어를 지금 칸에 적는다 */
    keep: () => remember(value),
  };
}
