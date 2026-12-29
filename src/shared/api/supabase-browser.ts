import type { SupabaseClient } from "@supabase/supabase-js";
import { env, isSupabaseConfigured } from "@/shared/config";
import type { Database } from "@/types/database.types";
import { withoutQueryRetry } from "./server-timeout";

// SupabaseClient에 Database를 붙여야 .from("transfer_deal_watch").insert({...})의
// 테이블명·컬럼명·인자가 컴파일 타임에 검증된다.
let client: Promise<SupabaseClient<Database>> | null = null;

/**
 * 브라우저용 Supabase 클라이언트 (싱글턴).
 *
 * 인증과 데이터 쿼리를 모두 이 클라이언트로 수행한다(Route Handler 경유 없음).
 * 단 컴포넌트가 직접 부르지 않고 entities/{*}/api의 TanStack Query 훅만 이 클라이언트를 만진다.
 *
 * ⚠ @supabase/ssr의 createBrowserClient는 세션을 **쿠키**에 저장한다.
 *   proxy.ts의 토큰 리프레시와 SSR이 같은 쿠키를 읽어야 하므로,
 *   localStorage에 저장하는 @supabase/supabase-js의 createClient로 바꾸지 않는다.
 *
 * ⚠ **라이브러리를 동적으로 불러온다**(그래서 이 함수가 Promise를 돌려준다). supabase-js는 gzip 약 61KB로 첫 JS의 5분의 1인데,
 *   첫 화면은 서버가 데이터를 실어 보내므로 하이드레이션에 필요하지 않다. 정적으로 import하면 쿼리 훅을 쓰는 모든 화면이 그
 *   무게를 다 받은 뒤에야 눌린다. 세션 복원(`useSessionSync`)이 하이드레이션 직후 곧바로 부르므로 청크는 늘 한 번만 받는다.
 * ⚠ 청크를 받지 못했으면 다음 호출이 다시 받는다 — 실패한 Promise를 쥐고 있으면 그 문서에서는 영영 조회할 수 없다.
 *
 * ⚠ **조회의 자동 재시도를 끈다**(`withoutQueryRetry`). postgrest-js가 GET의 503·연결 끊김을 세 번 더 시도하는데(대기 1·2·4초),
 *   TanStack의 `retry: 1`이 그 묶음을 한 번 더 돌려 실패가 화면에 닿기까지 약 15초가 걸렸다(실측 — 그동안 스켈레톤이고,
 *   프로필에서는 로그아웃도 누를 수 없었다). 다시 시도하는 일은 TanStack 한 곳이 한다.
 *
 * env 미설정이면 null을 반환한다 — 호출부에서 가드.
 */
export async function getBrowserSupabase(): Promise<SupabaseClient<Database> | null> {
  if (!isSupabaseConfigured()) return null;
  client ??= import("@supabase/ssr")
    .then(({ createBrowserClient }) =>
      withoutQueryRetry(createBrowserClient<Database>(env.supabaseUrl, env.supabaseAnonKey)),
    )
    .catch((e) => {
      client = null;
      throw e;
    });
  return client;
}

/**
 * 클라이언트가 반드시 있어야 하는 자리(쿼리 훅·뮤테이션 훅)용.
 * 모든 호출부가 똑같은 null 가드를 반복하는 대신 여기서 한 번에 한국어 에러로 바꾼다.
 */
export async function requireBrowserSupabase(): Promise<SupabaseClient<Database>> {
  const supabase = await getBrowserSupabase().catch((e) => {
    // 청크를 받지 못했다(오프라인·배포로 바뀐 파일) — 브라우저의 영어 문구를 화면에 흘리지 않는다
    console.error("[supabase] 클라이언트 로드 실패:", e);
    throw new Error("연결이 원활하지 않아요. 잠시 후 다시 시도해 주세요.");
  });
  if (!supabase) {
    throw new Error("서비스 설정이 완료되지 않았어요. 잠시 후 다시 시도해 주세요.");
  }
  return supabase;
}
