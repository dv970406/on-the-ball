import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { env, isSupabaseConfigured, SHARED_DATA_TTL_SECONDS } from "@/shared/config";
import type { Database } from "@/types/database.types";
import { SERVER_QUERY_TIMEOUT_MS, withoutQueryRetry } from "./server-timeout";

/**
 * 익명 응답의 Data Cache 수명(초).
 *
 * `src/app/providers.tsx`의 TanStack `staleTime`과 **같은 값**이다 — 두 캐시가 서로 다른 나이를
 * 약속하면 같은 목록이 어느 캐시를 거쳤느냐에 따라 다르게 보인다.
 *
 * ⚠ 여기에 Next Router Cache(`staleTimes.dynamic`)를 합류시키지 않는다 — 그건 URL로만 키가
 *   잡혀 세션 데이터가 샌다(`server-data.md`의 "Router Cache는 열지 않는다").
 */
export const ANON_REVALIDATE = SHARED_DATA_TTL_SECONDS;

/**
 * 캐시된 익명 응답의 **나이 상한**(초).
 *
 * `revalidate`는 나이 상한이 아니다 — Next는 수명이 지난 값을 **그대로 돌려주고** 갱신은 뒤에서 돌린다. 요청이 이어질 때는 30초쯤
 * 늦는 것으로 그치지만, 한산한 시간의 첫 방문자·크롤러·공유 카드는 직전 요청 시점의 값(몇 시간 전 보드)을 받는다. 화면은 그 값을 방금
 * 읽은 것으로 여기므로 다시 받지도 않는다.
 * → 캐시 키에 이 길이의 시간 칸을 섞는다(`cacheWindow`). 칸이 바뀌면 키가 달라져 옛 값이 나올 수 없고, 그 칸의 첫 요청만 DB를 기다린다.
 * ⚠ 줄일수록 그 기다림이 잦아진다 — 데이터는 많아야 매시 한 번 바뀌므로 분 단위면 충분하다.
 */
const ANON_MAX_AGE_SECONDS = 300;

/** 지금이 속한 시간 칸 — 요청 헤더로 실어 Data Cache의 키만 가른다(Supabase는 모르는 헤더를 무시한다) */
const cacheWindow = () => String(Math.floor(Date.now() / (ANON_MAX_AGE_SECONDS * 1000)));

/**
 * 세션 없는 서버용 supabase 클라이언트 — **응답이 모든 익명 요청에 동일할 때만** 쓴다.
 *
 * 쿠키를 읽지 않으므로 `auth.uid()`가 null이다. 그러면 "내 행만" 정책의 임베딩
 * (`transfer_deal_watch` 등)은 빈 배열이라, 이 클라이언트가 받는 응답은 **크롤러가 받는 것과 같다.**
 * 요청마다 다시 조회할 이유가 없으므로 fetch를 Next Data Cache에 태운다.
 *
 * 갈림길의 근거: SSR이 필요한 요청(크롤러)과 응답이 사용자별인 요청(로그인)은 **같은 요청이
 * 아니다.** 크롤러는 로그인하지 않으므로 색인 대상 렌더는 언제나 익명 렌더이고, 익명 렌더는
 * 사용자별이 아니라서 통째로 캐시할 수 있다.
 *
 * ⚠ **브라우저 클라이언트를 이것으로 바꾸지 말 것.** `api-and-db.md`가 금지하는 것은
 *   *브라우저에서* `createClient`를 쓰는 것이다(세션이 localStorage로 가서 `proxy.ts`가
 *   쿠키를 읽지 못해 서버 가드가 통째로 무력화된다). 여기는 서버이고 **세션이 없는 것이
 *   목적**이라 사정이 정반대다.
 * ⚠ `next/headers`에 의존하지는 않지만 Data Cache가 서버 전용이라 배럴에 싣지 않는다 —
 *   `supabase-server`와 같은 이유로 직접 경로(`@/shared/api/supabase-anon`)로 가져간다.
 */
export function createSupabaseAnonClient(): SupabaseClient<Database> | null {
  if (!isSupabaseConfigured()) return null;

  const client = createClient<Database>(env.supabaseUrl, env.supabaseAnonKey, {
    // 서버에는 저장소가 없다 — 세션을 만들지도 갱신하지도 않는다
    auth: { persistSession: false, autoRefreshToken: false },
    db: { timeout: SERVER_QUERY_TIMEOUT_MS },
    global: {
      // Next가 패치한 전역 fetch가 `next.revalidate`를 읽어 Data Cache에 태운다.
      // ⚠ 키는 URL·메서드·헤더·본문이다 — 요청마다 바뀌는 값(ms 시각)을 조회 조건에 실으면
      //   그 조회만 매번 미스가 되고 엔트리가 요청 수만큼 쌓인다(`server-data.md`).
      fetch: (input, init) => {
        const headers = new Headers(init?.headers);
        headers.set("x-cache-window", cacheWindow());
        return fetch(input, { ...init, headers, next: { revalidate: ANON_REVALIDATE } });
      },
    },
  });
  return withoutQueryRetry(client);
}
