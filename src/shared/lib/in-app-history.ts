"use client";

import { useEffect } from "react";
import { isOverlayHistoryState, noteHistoryPush } from "./overlay-history";

/**
 * 이 탭에서 **앱 안의 이동으로 쌓인 기록이 있는가** — 뒤로가기 버튼이 `router.back()`을 써도 되는지의 판정이다.
 *
 * ⚠ `window.history.length`로 판정하지 않는다 — 그 값은 탭 전체의 기록이라, 검색 결과에서 같은 탭으로 들어온 사용자도
 *   2 이상이다. 그 값을 믿으면 화면의 뒤로가기가 사이트를 빠져나가 검색 결과로 돌아간다.
 * ⚠ 값은 **모듈 스코프**다 — 문서를 새로 받으면(새로고침·직접 진입·OAuth 복귀) 초기화되어 그 진입점이 기록의 첫 칸이 된다.
 *   SPA 이동은 모듈을 다시 읽지 않으므로 값이 남는다.
 * ⚠ 한 번 세우면 내리지 않는다 — 브라우저 뒤로가기로 첫 칸까지 돌아온 뒤 화면의 뒤로가기를 누르면 사이트를 나간다.
 *   popstate만으로는 뒤로/앞으로를 가르지 못해 칸 수를 셀 수 없다(수용한 한계 — 첫 칸에서 바로 누르는 흔한 경로는 막는다).
 */
let navigated = false;
let installed = false;

/**
 * 지금 화면에 **어떻게 왔는가** — 가장 최근의 주소 변화다. `null`이면 이 문서를 받은 뒤 주소가 바뀐 적이 없다(문서 진입).
 * - `push`: 링크·`router.push`로 새 칸을 쌓았다(새로 들어간 화면)
 * - `replace`: 지금 칸의 주소를 바꿨다(가드의 이동 · 로그인 복귀 뒤 목적지 · 뒤로가기 폴백)
 * - `traverse`: 브라우저의 뒤로·앞으로
 */
let lastMove: "push" | "replace" | "traverse" | null = null;

/** 클릭 핸들러에서만 읽는다 — 렌더 중에 읽으면 서버(늘 `false`)와 갈린다 */
export function hasInAppHistory(): boolean {
  return navigated;
}

/**
 * 지금 화면이 **새로 들어온 화면**인가 — 링크를 눌러 새 칸을 쌓고 왔거나, 주소를 쳐서(링크를 타고) 문서를 새로 받았다.
 * 스크롤 복원(`useScrollRestore`)이 이것으로 가른다 — 새로 들어온 화면은 맨 위에서 시작하고, 돌아온 화면(뒤로·앞으로 ·
 * 새로 고침 · 로그인 복귀처럼 칸을 바꿔 끼운 이동)만 보던 자리로 간다.
 *
 * ⚠ effect·핸들러에서만 읽는다. Next는 새 화면을 커밋하는 insertion effect에서 기록을 쓰므로, 그 화면의 effect가 읽을 때는
 *   이미 이번 이동의 값이다.
 */
export function isFreshArrival(): boolean {
  if (lastMove !== null) return lastMove === "push";
  const [entry] = performance.getEntriesByType("navigation");
  // 문서 진입 — 새로 고침·뒤로 앞으로(다른 문서에서 돌아왔다)만 "돌아온 화면"이다
  if (!(entry instanceof PerformanceNavigationTiming)) return true;
  return entry.type !== "reload" && entry.type !== "back_forward";
}

/** 주소(경로 + 쿼리)가 실제로 바뀌는 호출인가 — 해시만 바뀌거나 주소 없이 상태만 적는 호출은 이동이 아니다 */
function changesAddress(url: string | URL | null | undefined): boolean {
  if (url === null || url === undefined) return false;
  const here = window.location;
  const to = new URL(url, here.href);
  return to.origin === here.origin && (to.pathname !== here.pathname || to.search !== here.search);
}

/**
 * `history.pushState`가 불리면 기록이 한 칸 쌓인 것이다 — 그 호출을 센다. **늘 마운트된 자리에 한 번** 둔다(루트의 `AppProviders`).
 *
 * ⚠ 경로 변화로 세지 않는다 — `router.replace`(가드의 로그인 화면 보내기·OAuth 복귀 뒤 목적지 이동·뒤로가기 폴백)도 경로를
 *   바꾸지만 기록을 쌓지 않는다. 그것까지 세면 OAuth 복귀 화면에서 `back()`이 프로바이더 페이지로 돌아간다.
 * ⚠ Next의 `<Link>`·`router.push`도, 이적 보드의 필터(`navigateBoard`)도 결국 `window.history.pushState`를 부른다 —
 *   Next 자신이 이 메서드를 감싸 두지만 감싼 쪽을 다시 감싸도 순서와 무관하게 모든 호출이 여기를 지난다.
 * ⚠ **오버레이가 쌓는 칸은 세지 않는다**(`overlay-history` — 안드로이드에서 시트·다이얼로그가 뒤로 가기를 받으려고 쌓는다).
 *   세면 공유 링크로 바로 들어온 화면에서 시트를 한 번 열었다 닫은 것만으로 화면의 뒤로가기가 사이트를 나간다.
 * ⚠ `replaceState`는 Next가 라우터 상태를 적을 때마다 부른다(주소가 그대로인 호출이 대부분이다) — 주소가 바뀌는 호출만 이동으로 본다.
 */
export function useInAppNavigationTracker() {
  useEffect(() => {
    if (installed) return;
    installed = true;
    const history = window.history;
    const originalPush = history.pushState;
    const originalReplace = history.replaceState;
    history.pushState = function pushState(...args: Parameters<History["pushState"]>) {
      if (!isOverlayHistoryState(args[0])) {
        navigated = true;
        lastMove = "push";
        // 뒤로 가기용 칸 위에 쌓이는 이동이다 — 그 칸들이 묻혔음을 알린다
        noteHistoryPush();
      }
      return originalPush.apply(this, args);
    };
    history.replaceState = function replaceState(...args: Parameters<History["replaceState"]>) {
      if (changesAddress(args[2])) lastMove = "replace";
      return originalReplace.apply(this, args);
    };
    window.addEventListener("popstate", () => {
      lastMove = "traverse";
    });
  }, []);
}
