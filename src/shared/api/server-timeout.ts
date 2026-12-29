import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database.types";

/**
 * 서버 렌더가 DB 조회 하나를 기다리는 상한 — supabase 클라이언트의 `db.timeout`에 준다.
 *
 * page가 조회를 다 기다린 뒤에야 첫 바이트를 보내므로, 상한이 없으면 DB가 멈춘 동안 화면도 함수 시간 한도까지 빈 채로 멈춘다.
 * 넘으면 조회 실패로 돌아와 이미 있는 폴백(클라이언트 조회)으로 이어진다. 평소 왕복은 수십 ms라 느린 응답은 기다린다.
 *
 * ⚠ `global.fetch`에 `AbortSignal.timeout()`을 거는 방식으로 바꾸지 않는다 — 그 오류(`TimeoutError`)는 postgrest-js가 네트워크 장애로 보고
 *   세 번 더 시도해 상한이 네 배가 되고, 인증 요청까지 끊어 새로 발급된 토큰을 받지 못한 채 세션을 잃는다. `db.timeout`은 DB 조회에만
 *   걸리고, 시간 초과는 다시 시도하지 않는다.
 * ⚠ 이 상한은 **요청 한 번**의 것이다 — 503·연결 끊김은 재시도가 쌓이므로 `withoutQueryRetry`를 함께 쓴다.
 */
export const SERVER_QUERY_TIMEOUT_MS = 5_000;

/**
 * 조회의 자동 재시도를 끈다 — postgrest-js는 GET의 503·연결 끊김을 세 번 더 시도하고(대기 1·2·4초) `Retry-After`는 상한 없이 따른다.
 * 그동안 화면이 빈 채로 멈춘다(실측: 503에 7초, `Retry-After: 8`이면 24초). 서버는 곧바로 실패로 접고, 다시 시도하는 일은 화면을
 * 먼저 받은 브라우저가 한다 — 브라우저 클라이언트도 이것을 쓴다(거기서는 TanStack의 `retry`가 다시 시도한다. 둘이 겹치면 곱해진다).
 *
 * ⚠ supabase-js의 `db` 옵션에는 이 값이 없어 만들어진 조회 클라이언트에 직접 적는다. 대괄호 접근은 protected만 풀고 타입은 그대로라,
 *   라이브러리가 이름을 바꾸면 타입 검사가 잡는다.
 */
export function withoutQueryRetry(client: SupabaseClient<Database>): SupabaseClient<Database> {
  client["rest"].retry = false;
  return client;
}
