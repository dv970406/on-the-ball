import { ROUTES, safeNextPath } from "@/shared/config";

/**
 * 로그인 화면에서 **떠날 때의 목적지** — 로그인을 마쳤을 때(가드)와 로그인하지 않고 둘러볼 때(로그인 화면의 링크) 둘이다.
 *
 * ⚠ 순수 함수다("use client" 없음). `window`를 읽지 않고 origin을 인자로 받는다(`safeNextPath`와 같은 이유).
 * ⚠ 외부 주소는 `safeNextPath`가 걸러낸다 — 여기는 그 결과에서 **이 앱 안의 "갈 수 없는 자리"** 만 더 걷는다.
 */

/** 경로(+쿼리·조각)의 pathname이 주어진 화면인가 — 끝의 슬래시와 퍼센트 인코딩은 같은 화면으로 본다 */
function isScreen(path: string, origin: string, screen: string): boolean {
  let pathname = new URL(path, origin).pathname;
  try {
    // 퍼센트 인코딩한 경로(`/sign%2Din`)는 문자열 비교를 그냥 통과한다 — 풀어서 대조한다
    pathname = decodeURIComponent(pathname);
  } catch {
    // 깨진 인코딩은 풀지 않고 그대로 대조한다(어차피 그 화면이 아니다)
  }
  return pathname.replace(/\/+$/, "") === screen;
}

/**
 * `?next=` → 로그인 화면 **밖의** 안전한 경로. 없거나 로그인 화면 자신이면 `null`.
 *
 * ⚠ 로그인 화면 자신(`/sign-in`·`/sign-in?x=1`)을 목적지로 받지 않는다. 가드가 그리로 `router.replace`하면 주소만 바뀌고
 *   가드의 effect는 다시 돌지 않아(`status`가 그대로다), 로그인한 사용자가 **스켈레톤에 갇힌다** — `/sign-in?next=/sign-in`에서
 *   실제로 그랬다(iOS 실측). 빠져나오는 길이 없으므로 값을 버리고 기본 목적지로 보낸다.
 */
function nextOutsideSignIn(next: string | null | undefined, origin: string): string | null {
  const path = safeNextPath(next, origin);
  if (path === null || isScreen(path, origin, ROUTES.signIn)) return null;
  return path;
}

/** 로그인을 마친 뒤의 목적지 — `?next=`가 쓸 수 있으면 그리로, 아니면 목록. 가드(`useRedirectAfterSignIn`)가 쓴다 */
export function afterSignInPath(next: string | null | undefined, origin: string): string {
  return nextOutsideSignIn(next, origin) ?? ROUTES.transferList;
}

/**
 * 로그인하지 않고 둘러볼 때의 목적지 — 로그인 화면의 "먼저 둘러볼게요"가 쓴다. 보던 화면(`?next=`)이 있으면 그리로 돌아간다.
 *
 * ⚠ **로그인 필수 화면으로는 보내지 않는다.** 비로그인으로 그 화면에 가면 `AuthRequired`가 곧바로 이 로그인 화면으로 되돌려
 *   링크가 아무 일도 하지 않은 것처럼 보인다 — 그때는 목록으로 보낸다.
 *   `AuthRequired`로 감싼 화면을 늘리면 아래 판정에도 더한다(빠뜨리면 그 화면에서 온 "둘러보기"가 제자리로 되튕긴다).
 */
export function browsePathFromSignIn(next: string | null | undefined, origin: string): string {
  const path = nextOutsideSignIn(next, origin);
  if (path === null || isScreen(path, origin, ROUTES.profile)) return ROUTES.transferList;
  return path;
}
