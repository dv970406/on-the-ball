"use client";

import { useEffect, useRef } from "react";
import { isAndroid } from "./platform";

/**
 * 안드로이드의 뒤로 가기(하드웨어 키·제스처)로 **화면에 떠 있는 것만** 닫는다 — 시트·다이얼로그, 그리고 화면 안에 열린 상태
 * (이름 찾기·답글 칸). 뒤에 깔린 화면은 그대로 남는다.
 *
 * 브라우저에는 뒤로 가기를 가로채는 길이 없어, 열릴 때 지금 주소 그대로 기록을 한 칸 쌓아 둔다 — 뒤로 가기는 그 칸을
 * 걷어낼 뿐이고(`popstate`), 그때 닫는다. 화면의 닫기(스크림·버튼·Escape·그래버·`취소`)로 닫히면 쌓아 둔 칸을 우리가
 * 걷는다(`history.go`) — 안 걷으면 다음 뒤로 가기가 헛돈다.
 *
 * ⚠ **자판은 여기서 다루지 않는다 — 운영체제가 먼저 받는다.** 자판이 떠 있는 동안의 뒤로 가기는 자판이 가져가 자판만 내리고
 *   페이지에는 오지 않는다(`popstate`가 없다). 그다음 뒤로 가기부터 페이지로 온다 — 그때 화면에 남아 있는 것(찾기 칸·답글 칸)이
 *   있으면 그것이 이 장치로 닫힌다. 남는 것이 없는 입력칸(닉네임·댓글 루트 칸)은 칸을 쌓지 않는다 — 쌓으면 뒤로 가기가 한 번 헛돈다.
 * ⚠ **안드로이드에서만 켠다.** iOS의 뒤로 가기는 화면 가장자리 스와이프라 화면이 손가락을 따라 넘어간다 — 그 제스처로 오버레이만
 *   닫히면 넘기던 화면이 제자리로 튕겨 보인다. 그쪽은 화면을 떠나는 것이 맞다. 데스크톱도 켜지 않는다(Escape가 있다).
 * ⚠ **`history.go`는 비동기다** — 부른 뒤 `popstate`가 올 때까지 기록의 맨 위는 여전히 우리가 쌓은 칸이다. 그 사이에 주소를
 *   바꾸면(`router.push`·`history.pushState`) 그 칸 위에 쌓이고, 뒤늦게 도착한 뒤로 가기가 방금 간 화면을 되돌린다.
 *   그래서 **오버레이 안에서 주소를 바꾸는 동작은 `dismissOverlaysThen`을 거친다**(칸을 걷은 뒤에 실행한다).
 * ⚠ **주소를 바꿔 끼울 때는 `replaceAddress`를 쓴다** — 맨 위가 우리 칸일 때 맨 `history.replaceState`는 칸의 표지를 지우고(Next가 자기
 *   상태만 옮겨 적는다), 표지를 잃은 칸은 걷히지 않고 남아 뒤로 가기가 한 번 헛돈다.
 * ⚠ 쌓는 것은 **열 때의 탭 한 번에 한 칸**이다. 크롬은 사용자의 동작 없이 기록을 쌓은 칸을 뒤로 가기에서 건너뛴다 —
 *   우리가 `history.go`로 걷은 뒤에는 새 탭이 있기 전까지 "동작 없음"으로 친다. 같은 커밋에서 하나가 닫히고 다른 하나가 열리면
 *   칸을 걷고 다시 쌓지 않고 **그대로 물려준다**(아래 `settle`이 다음 마이크로태스크에서 개수만 맞춘다).
 * ⚠ Next가 감싼 `pushState`는 주소 없이 부르면 라우터를 건드리지 않고 지금 기록의 라우터 상태만 새 칸에 옮겨 적는다
 *   (`next/dist/client/components/app-router.js`) — 걷힐 때 Next의 `popstate` 처리가 같은 주소·같은 트리로 복원해 화면이 그대로다.
 */

/** 우리가 쌓은 칸의 표지 — 값은 그 칸까지 맨 위에 이어 쌓인 우리 칸의 수(1부터)다. 앱 안의 이동 기록을 세는 쪽(`in-app-history`)이 이 칸을 세지 않는다 */
const MARK = "__otbOverlay";
/**
 * `history.go` 뒤 `popstate`를 기다리는 상한 — 이벤트가 오지 않으면 여기서 풀린다.
 * ⚠ 넉넉히 둔다. 이 상한이 먼저 지나면 기다리던 이동(`dismissOverlaysThen`)이 실행되는데, 뒤늦게 도착한 뒤로 가기가 그 이동을 되돌린다.
 */
const POP_TIMEOUT_MS = 1000;

/**
 * 무엇이 칸을 쌓았는가.
 * - `overlay`: 화면을 덮는 시트·다이얼로그 — 열려 있는 동안 아래 화면을 조작할 수 없다.
 * - `state`: 화면 안에 열린 상태(이름 찾기·답글 칸) — 열어 둔 채로 화면의 다른 것(링크·정렬·공유)을 누를 수 있다.
 */
type BackEntryKind = "overlay" | "state";

interface BackEntry {
  close: () => void;
  kind: BackEntryKind;
}

/** 열린 것 — 아래에서 위 순서(화면 안의 상태가 아래, 그것을 덮는 오버레이가 위) */
const stack: BackEntry[] = [];
/** 기록의 맨 위에 이어 쌓여 있다고 보는 우리 칸의 수 — 지금 칸의 표지와 같다 */
let pushed = 0;
/**
 * 칸이 **다른 기록 아래에 묻힌** 것의 수(`stack`의 아래쪽부터). 찾는 중에 정렬을 바꾸면 그 이동이 찾기의 칸 위에 쌓인다 —
 * 찾기는 열려 있지만 그 칸은 맨 위가 아니다. 묻힌 것에는 칸을 새로 쌓지 않고, 그 위에서 열린 오버레이의 뒤로 가기가 함께 닫지도 않는다.
 * 뒤로 가기로 묻힌 칸에 돌아오면 다시 맨 위의 칸이 된다.
 */
let buried = 0;
/** `history.go`를 부르고 `popstate`를 기다리는 중 */
let popping = false;
let popTimer = 0;
let settleQueued = false;
let listening = false;
/** 우리 칸이 걷힌 뒤에 실행할 일(`dismissOverlaysThen`·`clearBackEntriesThen`) */
let waiters: Array<() => void> = [];
/**
 * 우리 칸 위에서 바꿔 끼운 주소와, 그 칸이 걷힐 때 그 주소를 물려받을 아래 칸들(기록 칸의 key — 아래에서 위 순서).
 * 우리 칸은 원래 칸 **위에** 있어 `replaceState`가 맨 위 칸의 주소만 바꾼다 — 물려주지 않으면 칸이 걷히는 순간 주소가 바꾸기 전으로 돌아간다
 * (2분할에서 찾는 중에 고른 딜이 찾기를 닫으면 풀린다).
 */
let carry: { url: string; keys: string[] } | null = null;

/** 이 기록 칸이 우리가 쌓은 것인가 — 앱 안의 이동을 세는 쪽이 쓴다 */
export function isOverlayHistoryState(state: unknown): boolean {
  return markDepth(state) > 0;
}

/**
 * 우리 칸 위에 **다른 기록이 쌓였다** — 기록을 쌓는 호출을 모두 보는 쪽(`in-app-history`)이 그 순간에 알린다.
 * 열려 있던 것의 칸은 그 아래에 묻힌다. 바로 세어 두지 않으면 찾는 중에 정렬을 두 번 바꾸고 뒤로 갈 때, 정렬 하나를 되돌린 것을
 * 찾기의 칸이 걷힌 것으로 잘못 읽어 찾기를 닫는다.
 */
export function noteHistoryPush() {
  if (popping) return;
  buried = stack.length;
  pushed = 0;
}

function markDepth(state: unknown): number {
  if (typeof state !== "object" || state === null) return 0;
  const value = (state as Record<string, unknown>)[MARK];
  return typeof value === "number" && value > 0 ? value : 0;
}

/** 기록 칸을 가리는 데 쓰는 Navigation API의 일부 — 없는 브라우저에서는 주소를 물려주지 않는다(주소만 바꾸기 전으로 돌아간다) */
interface NavigationLike {
  currentEntry: { key: string; index: number } | null;
  entries(): { key: string }[];
}
function navigationApi(): NavigationLike | undefined {
  return (window as unknown as { navigation?: NavigationLike }).navigation;
}

/** 지금 칸의 주소만 바꾼다 — 우리 칸이면 표지를 함께 옮겨 적는다 */
function replaceKeepingMark(href: string) {
  const depth = markDepth(window.history.state);
  window.history.replaceState(depth > 0 ? { [MARK]: depth } : null, "", href);
}

function flushWaiters() {
  if (waiters.length === 0) return;
  const run = waiters;
  waiters = [];
  // ⚠ `popstate` 처리 안에서 바로 돌리지 않는다 — Next의 처리(같은 이벤트의 다른 리스너)보다 먼저 주소를 바꾸면
  //   Next가 바뀐 주소를 옛 칸의 트리로 복원한다. 이벤트가 끝난 다음 태스크에서 돌린다.
  window.setTimeout(() => run.forEach((fn) => fn()), 0);
}

function queueSettle() {
  if (settleQueued) return;
  settleQueued = true;
  queueMicrotask(settle);
}

/**
 * 셈을 지금 칸의 표지에 맞춘다 — `popstate` 없이 맨 위가 바뀌는 두 경우를 여기서 알아챈다.
 * - 맨 위의 표지가 셈보다 크다: 우리 칸 위에서 화면이 다시 마운트됐다(찾던 보드에서 딜을 열었다 뒤로 가기로 돌아왔다). **새로 쌓지 않고
 *   그 칸을 물려받는다** — 하나 더 쌓으면 뒤로 가기가 헛돌거나 크롬이 탭을 닫는다(실측 — 동작 없이 쌓인 칸으로 친다).
 * - 맨 위의 표지가 셈보다 작다: 우리 칸 위에 다른 기록이 쌓였다(찾는 중의 정렬 · 열어 둔 채 다른 화면으로 넘어갔다). 그 칸들은 묻혔다 —
 *   거기서 뒤로 가면 방금 한 이동을 되돌리므로 걷지 않는다. 남은 칸은 돌아올 때 걷는다(`onPopState`).
 * ⚠ 목록(`stack`)을 고치기 **전에** 부른다 — 빠지는 것이 묻힌 것인지를 그 자리 번호로 가린다.
 */
function syncTop() {
  if (popping) return;
  const top = markDepth(window.history.state);
  if (top > pushed) buried = Math.max(0, buried - (top - pushed));
  else if (top < pushed) buried = Math.min(stack.length, buried + pushed - top);
  pushed = top;
}

/** 열린 것의 수와 맨 위에 쌓아 둔 칸의 수를 맞춘다 */
function settle() {
  settleQueued = false;
  if (popping) return;
  syncTop();
  const target = stack.length - buried;

  if (target < pushed) {
    popping = true;
    popTimer = window.setTimeout(onPopTimeout, POP_TIMEOUT_MS);
    window.history.go(target - pushed);
    return;
  }
  while (pushed < target) {
    pushed += 1;
    window.history.pushState({ [MARK]: pushed }, "");
  }
  flushWaiters();
}

/** 걷힌 칸에서 바꿔 끼운 주소가 있으면 도착한 칸에 옮겨 적는다 — 도착한 칸이 그 칸의 아래 칸일 때만이다(앞으로 가기·다른 화면은 건드리지 않는다) */
function carryAddress() {
  if (!carry) return;
  const key = navigationApi()?.currentEntry?.key;
  const at = key === undefined ? -1 : carry.keys.indexOf(key);
  if (at === -1) return;
  const { url, keys } = carry;
  carry = at === 0 ? null : { url, keys: keys.slice(0, at) };
  // ⚠ Next의 `popstate` 처리와 순서가 어느 쪽이어도 같은 결과다 — 이 호출은 Next가 감싼 `replaceState`라 라우터가 새 주소를 따라오고,
  //   Next의 처리가 뒤에 오면 이미 바뀐 주소를 읽는다. 두 칸의 화면은 같다(우리 칸은 아래 칸의 라우터 상태를 옮겨 적은 것이다)
  if (window.location.href !== url) replaceKeepingMark(url);
}

function onPopState() {
  const byUs = popping;
  popping = false;
  window.clearTimeout(popTimer);
  // 도착한 칸의 표지가 곧 맨 위에 남은 우리 칸의 수다 — 한 번에 여러 칸을 건너뛴 뒤로 가기도 같은 식으로 맞는다
  const before = pushed;
  pushed = markDepth(window.history.state);
  // 표지가 늘었다 — 묻혀 있던 칸으로 돌아왔다(그 위에 쌓였던 기록에서 뒤로 왔다). 그만큼은 다시 맨 위의 칸이다
  if (pushed > before) buried = Math.max(0, buried - (pushed - before));
  carryAddress();
  if (!byUs) {
    // 사용자의 뒤로 가기 — 걷힌 칸의 수만큼 위에서부터 닫는다(묻힌 것은 그 아래에 있어 닫히지 않는다)
    for (let closing = Math.min(before - pushed, stack.length - buried); closing > 0; closing -= 1) stack.pop()?.close();
  }
  // 열린 것 없이 우리 칸에 도착했으면(연 채 떠났다 돌아왔다 · 앞으로 가기) `settle`이 마저 걷는다.
  // ⚠ 그때는 **이 이벤트가 끝난 뒤에** 본다 — 돌아온 화면이 그 상태를 되살리면(찾던 보드) 칸을 걷지 않고 물려줘야 하는데,
  //   Next의 `popstate` 처리(같은 이벤트의 다른 리스너)가 화면을 되살리기 전에 이 리스너가 먼저 돌 수 있다. 먼저 걷으면
  //   되살아난 화면이 동작 없이 칸을 다시 쌓는다.
  if (!byUs && stack.length - buried < pushed) {
    window.setTimeout(settle, 0);
    return;
  }
  settle();
}

function onPopTimeout() {
  popping = false;
  // ⚠ 다시 걷으려 들지 않는다 — 이벤트가 오지 않는 까닭을 모르는 채 되풀이하면 상한마다 `history.go`를 부르는 고리가 된다.
  //   칸이 남았다면 다음 뒤로 가기가 한 번 헛돌 뿐이고, 그때 도착한 칸의 표지로 다시 맞춘다(`onPopState`).
  pushed = 0;
  flushWaiters();
}

function listen() {
  if (listening) return;
  listening = true;
  window.addEventListener("popstate", onPopState);
  // 연 채 새로 고친 문서는 우리 칸 위에서 시작한다 — 그 칸을 걷어 뒤로 가기가 한 번 헛돌지 않게 한다
  pushed = markDepth(window.history.state);
  if (pushed > 0) queueSettle();
}

function register(close: () => void, kind: BackEntryKind): () => void {
  syncTop();
  const entry: BackEntry = { close, kind };
  // 화면 안의 상태는 오버레이 **아래**에 둔다 — 오버레이가 화면을 덮고 있으므로 뒤로 가기는 늘 그것부터 닫는다
  // (보내던 답글이 실패해 칸이 되살아나는 순간 다이얼로그가 열려 있을 수 있다)
  const firstOverlay = kind === "state" ? stack.findIndex((open) => open.kind === "overlay") : -1;
  if (firstOverlay === -1) stack.push(entry);
  else stack.splice(Math.max(firstOverlay, buried), 0, entry);
  queueSettle();
  return () => {
    syncTop();
    const index = stack.indexOf(entry);
    // 뒤로 가기로 닫혔으면 이미 빠져 있다
    if (index === -1) return;
    stack.splice(index, 1);
    if (index < buried) buried -= 1;
    queueSettle();
  };
}

/**
 * 열려 있는 동안 안드로이드의 뒤로 가기를 닫기로 받는다 — 시트·다이얼로그(`overlay`, 기본)와 화면 안에 열린 상태(`state`).
 *
 * ⚠ `onClose`는 **취소**여야 한다 — 뒤로 가기가 확인(삭제 등)을 실행하면 안 된다. 쓰던 글이 있는 상태면 버리지 않고 닫는다.
 * ⚠ `state`는 **화면에 보이는 동안만** 연다 — 가려진 채(탭 뒤·로그아웃) 열려 있으면 뒤로 가기가 아무것도 닫지 않은 것처럼 보인다.
 */
export function useBackDismiss(open: boolean, onClose: () => void, kind: BackEntryKind = "overlay") {
  // 호출부가 전부 인라인 화살표라 의존성에 두면 리렌더마다 칸을 걷고 다시 쌓는다 — 최신 콜백만 ref로 읽는다(`useFocusTrap`과 같다)
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  // 닫힌 채로도 듣는다 — 연 채 새로 고친 문서의 남은 칸을 걷으려면 첫 오버레이가 열리기 전에 리스너가 있어야 한다
  useEffect(() => {
    if (isAndroid()) listen();
  }, []);

  useEffect(() => {
    if (!open || !isAndroid()) return;
    listen();
    return register(() => onCloseRef.current(), kind);
  }, [open, kind]);
}

/** `stack`의 `from` 자리부터 위를 모두 닫고, 그 칸들이 걷힌 뒤에 `run`을 실행한다(`from`이 -1이면 닫을 것이 없다) */
function dismissThen(run: () => void, from: number) {
  syncTop();
  const closing = from === -1 ? [] : stack.splice(from);
  buried = Math.min(buried, stack.length);
  if (closing.length === 0 && !popping && pushed === stack.length - buried) {
    run();
    return;
  }
  waiters.push(run);
  // 닫힘이 화면에 반영되기를(effect cleanup) 기다리지 않고 지금 걷기 시작한다
  closing.reverse().forEach((entry) => entry.close());
  queueSettle();
}

/**
 * 열린 **오버레이**(시트·다이얼로그)를 닫고, 쌓아 둔 기록 칸이 걷힌 **뒤에** `run`을 실행한다 — 오버레이 안에서 주소를 바꾸거나
 * 바깥으로 넘기는 동작이 쓴다(`router.push`·`navigateBoard`·바깥 앱으로 넘기는 공유).
 *
 * 화면 안에 열린 상태(이름 찾기·답글 칸)는 닫지 않는다 — 공유 한 번에 찾던 이름이나 쓰던 답글이 사라지면 안 된다.
 * 걷을 칸이 없으면(안드로이드가 아니다 · 열린 오버레이가 없다) 곧바로 실행한다 — 닫기는 호출부가 하던 대로 한다.
 * ⚠ 클릭 핸들러에서만 부른다(브라우저 전용).
 */
export function dismissOverlaysThen(run: () => void) {
  dismissThen(
    run,
    stack.findIndex((entry) => entry.kind === "overlay"),
  );
}

/**
 * 뒤로 가기용 칸을 **전부** 걷고(오버레이와 화면 안의 상태를 모두 닫고) `run`을 실행한다.
 *
 * - 화면의 뒤로가기 버튼처럼 **이 화면을 떠나는** 동작 — 칸을 남긴 채 `router.back()`을 부르면 화면을 떠나지 않고 그 칸만 걷힌다.
 * - 열린 상태를 **가리게 되는** 동작(딜 상세의 탭 전환) — 가려진 답글 칸이 다음 뒤로 가기를 받지 않게 먼저 닫는다.
 * 걷을 칸이 없으면 곧바로 실행한다. ⚠ 클릭 핸들러에서만 부른다(브라우저 전용).
 */
export function clearBackEntriesThen(run: () => void) {
  dismissThen(run, stack.length > 0 ? 0 : -1);
}

/**
 * 화면은 그대로 두고 **주소만 바꿔 끼운다**(탭·구역·고른 항목 — 기록을 쌓지 않는다). `history.replaceState`를 직접 부르지 않고 이것을 쓴다.
 *
 * 안드로이드에서 맨 위가 우리 칸일 때(찾는 중의 2분할에서 딜을 골랐다) 표지를 함께 옮겨 적고, 그 칸이 걷힐 때 바뀐 주소를 아래 칸이
 * 물려받게 적어 둔다(`carry`). 다른 환경에서는 `replaceState` 그대로다.
 * ⚠ 브라우저에서만 부른다(이벤트 핸들러 · effect).
 */
export function replaceAddress(href: string) {
  const depth = markDepth(window.history.state);
  replaceKeepingMark(href);
  if (depth === 0) return;
  const navigation = navigationApi();
  const index = navigation?.currentEntry?.index ?? -1;
  if (!navigation || index < depth) return;
  const keys = navigation
    .entries()
    .slice(index - depth, index)
    .map((entry) => entry.key);
  carry = { url: window.location.href, keys };
}
