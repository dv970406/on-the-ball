/**
 * supabase 인증 에러 → 사용자에게 보여줄 한국어 문구.
 *
 * ErrorCode 유니온에는 80개가 넘게 있지만(@supabase/auth-js의 lib/error-codes.d.ts)
 * **이 앱이 실제로 도달할 수 있는 흐름**의 것만 추린다 — 소셜 로그인, 계정 연결/해제, 세션.
 * 나머지는 일반 문구로 덮는다(MFA·SAML·SSO·전화번호는 이 앱에 없다).
 *
 * ⚠ **커버리지가 곧 기능이다.** identity 코드를 빠뜨렸더니 "이미 다른 계정에 연결된 구글"처럼
 *   **재시도로는 구조적으로 절대 성공할 수 없는** 실패가 "잠시 후 다시 시도해 주세요"로 접혔다.
 *   사용자는 일시 장애로 읽고 계속 눌렀다. 새 흐름을 붙이면 여기부터 확인한다.
 *
 * ⚠ 순수 함수다("use client" 없음). 데이터·로깅은 features의 훅이, 노출은 컴포넌트가 맡는다.
 */
const AUTH_ERROR_MESSAGE: Record<string, string> = {
  // 계정 상태 — 소셜 로그인으로 돌아온 계정이 서버에서 거부되는 경우
  user_banned: "이용이 제한된 계정이에요.",
  user_not_found: "가입 정보를 찾을 수 없어요.",
  validation_failed: "입력값을 다시 확인해 주세요.",

  // PKCE 교환 — 프로바이더에서 `?code=`로 돌아왔는데 이 브라우저의 code_verifier와 맞지 않을 때.
  // ⚠ 이메일·비밀번호 흐름(가입·재설정·재인증)의 코드는 두지 않는다 — 이 앱에 그 호출이 없다.
  flow_state_expired: "로그인 정보가 만료됐어요. 다시 시도해 주세요.",
  flow_state_not_found: "로그인 정보가 만료됐어요. 다시 시도해 주세요.",
  // code_verifier가 이 브라우저에 없을 때 — 로그인을 시작한 브라우저에서 돌아와야 한다
  bad_code_verifier: "로그인을 시작한 브라우저에서 다시 시도해 주세요.",

  // 계정 연결 (features/link-identity)
  // ⚠ 이 셋은 **재시도로 풀리지 않는다.** 그런데 문구가 "잠시 후 다시" 계열이면 사용자는
  //   계속 누른다 → 원인과 다음 행동을 문장 안에 담는다.
  identity_already_exists:
    "이미 다른 계정에 연결된 로그인 수단이에요. 그 계정으로 로그인해 주세요.",
  single_identity_not_deletable: "마지막 로그인 수단은 해제할 수 없어요.",
  email_conflict_identity_not_deletable:
    "계정 이메일이 연결된 수단이라 해제할 수 없어요.",
  identity_not_found: "이미 해제된 로그인 수단이에요.",
  manual_linking_disabled: "지금은 계정을 연결할 수 없어요.",

  // 소셜 로그인
  provider_disabled: "지금은 이 방법으로 로그인할 수 없어요.",
  provider_email_needs_verification: "카카오·구글 계정에서 이메일 인증을 먼저 마쳐 주세요.",
  bad_oauth_state: "로그인 정보가 만료됐어요. 다시 시도해 주세요.",
  bad_oauth_callback: "로그인을 마치지 못했어요. 다시 시도해 주세요.",

  // 세션
  session_expired: "로그인이 만료됐어요. 다시 로그인해 주세요.",
  session_not_found: "로그인이 만료됐어요. 다시 로그인해 주세요.",
  refresh_token_not_found: "로그인이 만료됐어요. 다시 로그인해 주세요.",

  // 요청 제한
  over_request_rate_limit: "요청이 너무 많아요. 잠시 후 다시 시도해 주세요.",
};

/**
 * 코드 하나를 문구로 — 모르는 코드면 `null`.
 *
 * ⚠ **OAuth 복귀 화면이 이걸 쓴다.** 프로바이더에서 돌아오는 실패는 예외 객체가 아니라
 *   **URL의 `error_code`** 로 오므로 `toAuthErrorMessage(error)`로는 닿을 수 없다 —
 *   그래서 위 표가 `identity_already_exists`·`bad_oauth_state` 같은 문구를 갖고 있는데도
 *   화면에는 영어 원문이 나갔다. 표는 하나로 두고 입구만 둘로 연다.
 * ⚠ `null`을 돌려주는 것이 계약이다 — 호출부가 자기 맥락에 맞는 폴백을 갖는다
 *   (로그인은 "로그인하지 못했어요", 연결은 "계정을 연결하지 못했어요").
 * ⚠ **표의 자기 키만 본다**(`Object.hasOwn`). 코드는 URL에서 온다 — 그냥 인덱싱하면 `?error_code=__proto__`가
 *   `Object.prototype`(객체)을, `constructor`·`toString`이 함수를 돌려줘 문구 자리에 렌더되고 로그인 화면이 통째로 깨진다.
 */
export function authErrorMessageFor(code: string | null | undefined): string | null {
  return code && Object.hasOwn(AUTH_ERROR_MESSAGE, code) ? AUTH_ERROR_MESSAGE[code] : null;
}

/**
 * 표에 없는 복귀 실패의 문구 뒤에 붙일 오류 코드 — ` (오류 코드: server_error)`. 붙일 것이 없으면 빈 문자열이다.
 *
 * ⚠ 프로바이더가 준 설명(`error_description`)은 영어 문장이라 화면에 싣지 않는다. 대신 코드만 남긴다 — 통째로 삼키면 문의가 와도
 *   단서가 없다.
 * ⚠ 코드 모양일 때만 싣는다 — 주소에서 온 값이라, 그대로 그리면 링크를 만든 사람이 쓴 문장이 우리 안내처럼 뜬다.
 */
export function authErrorCodeNote(...codes: (string | null)[]): string {
  const code = codes.find((c) => c !== null && /^[a-z0-9_]{1,40}$/.test(c));
  return code ? ` (오류 코드: ${code})` : "";
}

/**
 * ⚠ `instanceof AuthError`로 가르지 않는다 — 그 클래스를 import하는 순간 supabase-js가 첫 JS에 실린다(`supabase-browser.ts`).
 *   위 표에 인증 코드만 있어 `code`만 봐도 판정이 같다(PostgREST·그 밖의 에러 코드는 표에 없어 일반 문구가 된다).
 */
export function toAuthErrorMessage(error: unknown): string {
  const code = (error as { code?: unknown } | null | undefined)?.code;
  const message = typeof code === "string" ? authErrorMessageFor(code) : null;
  if (message) return message;
  return "요청을 처리하지 못했어요. 잠시 후 다시 시도해 주세요.";
}
