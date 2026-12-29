# Next.js 16 컨벤션

이 버전은 학습 데이터와 API·구조가 다를 수 있다. **코드 작성 전 `node_modules/next/dist/docs/`의 관련 가이드를 먼저 읽는다.** deprecation 주의.

## 라우팅

- 페이지(`app/**/page.tsx`)는 **view만 마운트하는 얇은 서버 컴포넌트**로 둔다. 실제 UI는 `src/views`에.
- `params`는 **Promise**다. 타입은 **`PageProps<'/transfers/[id]'>` 전역 헬퍼**를 쓴다 — import가 필요 없고 `next dev`/`next build`/`next typegen`이 생성한다.
  ```tsx
  export default async function Page(props: PageProps<"/transfers/[id]">) {
    const { id } = await props.params;
    return <SomeView id={id} />;
  }
  ```
  ⚠ 새 동적 라우트를 만든 직후에는 `npx next typegen`을 돌려야 타입이 생긴다.
- URL의 `[id]`는 **문자열**이다. **`@/shared/lib`의 `parsePostId`로만 판정**하고, 실패하면 조회 없이 `notFound()`.
  이름은 첫 호출자를 기록할 뿐이고 하는 일은 "URL의 `[id]` → 엄격한 십진수 id"다 — 새 동적 라우트도 새 파서를 만들지 않고 이것을 쓴다(`app/transfers/[id]/page.tsx`).
  ⚠ `Number()`로 직접 검증하지 말 것 — `1e3`·`0x10`·`1.0`을 받아들여 `/transfers/2`·`/transfers/002`·`/transfers/2.0`이 전부 같은 리소스의 별칭 URL이 된다(전에 proxy와 판정이 갈려 가드가 뚫린 적도 있다).
- ⚠ **`useSearchParams`는 프리렌더를 CSR로 떨어뜨린다.** `<Suspense>`로 감싸는 게 정석이지만, **경계가 children까지 감싸면 페이지 본문 전체가 빈 껍데기가 된다** — 인증 화면이 실제로 그렇게 됐다(서버 HTML에 `BAILOUT_TO_CLIENT_SIDE_RENDERING`만 남았다).
  effect 안에서만 쿼리 값이 필요하다면 **`useSearchParams`를 쓰지 말고** `@/shared/lib`의 `useNextParam`처럼 `useSyncExternalStore`로 읽는다. 그러면 경계 자체가 필요 없다.
  렌더에 필요한 쿼리 값은 **서버 page가 `searchParams` prop으로 읽어** 내린다(`app/(auth)/sign-in/page.tsx`의 복귀 파라미터).
  - ⚠ **예외: 화면 안에서 주소만 바꾸는 필터**(`history.pushState` — `board.md` 필터 절)는 `useSearchParams`로 읽는다
    (`views/transfer-board`의 `useBoardFilters`). 서버 prop은 첫 렌더 뒤로 따라오지 않고, 브라우저 주소를 직접 구독하면
    **Next가 직접 한 이동을 놓친다** — 필터가 걸린 보드에서 탭바의 목록 링크를 누르면 Next가 캐시된 화면을 재사용해
    주소만 바뀌고 필터된 목록이 남았다(실측). 조건은 **동적 라우트(`ƒ`)이고 Suspense로 감싸지 않는 것**이다 — 그러면
    서버 첫 렌더에서도 값이 있고, 라우트가 정적이 되면 빌드가 실패한다(조용히 CSR로 떨어지지 않는다).
    `scripts/check-conventions.mjs`의 `SEARCH_PARAMS_ALLOWED`에 사유와 함께 적는다. 같은 화면의 **고른 항목**(상세 경로·`?deal=` —
    `board.md` 2분할 절)도 같은 훅이 읽는다(경로는 `usePathname`) — 주소를 읽는 자리를 하나로 둔다.
  - **화면 안의 탭·구역도 같은 조건으로 주소에 싣는다**(딜 상세의 `?tab=` — `useDetailTab`, 구단 화면의 `?side=` — `useClubSide`).
    딜을 열었다 돌아오거나 새로 고쳐도 보던 탭이 남아야 하는 자리다. 읽기는 `useSearchParams`, 바꾸기는 **`replaceAddress`**(`@/shared/lib` — `history.replaceState`를 직접 부르지 않는다. `reuse.md`)다 —
    탭 전환이 기록을 쌓으면 뒤로 가기가 탭을 하나씩 되짚고, `router.replace`는 동적 라우트라 누를 때마다 서버를 왕복한다.
    서버 page가 prop으로 내리지 않는다(뒤로 가기가 되살린 페이로드의 값은 처음 들어올 때의 것이다). 기본값은 주소에 적지 않고,
    canonical은 쿼리 없는 주소로 둔다. 공유 주소에 실을지는 `reuse.md`의 `SubHeader` 절이 정한다.
- **화면 안의 앵커 이동(목차)은 브라우저의 기본 이동에 맡기지 않는다** — 기본 이동이 만든 기록 칸은 `history.state`가 비어, 그 칸으로
  돌아올 때 Next 라우터가 무시한다(주소만 바뀌고 화면은 그대로인 헛걸음). `replaceAddress`로 해시만 바꾸고 `scrollIntoView` +
  제목 포커스로 옮긴다(선례 `views/privacy`의 `PrivacyToc`). 앵커(`href="#…"`)는 그대로 둔다 — 새 탭 열기와 해시로 바로 들어온 진입이 쓴다.
- 로그인 후 복귀 경로(`?next=`)는 **`safeNextPath`로만 검증한다**(`@/shared/config`). 직접 문자열 검사를 짜지 말 것 — 뚫린 사례는 `reuse.md`의 그 항목에.
  - 복귀 경로는 **`signInWithNext`·`withNext`로만 만든다** — 실을 때 OAuth 복귀 파라미터(`code`·`error`·`error_code`·`error_description`·`state`)를 걷는다. 복귀 화면(`/sign-in`·`/profile`)에서 비로그인이 관심 담기·로그인을 누르면 그 값이 `next`에 감싸여 `seo.md` 분석 절의 `code` 걷어내기를 피해 가고, 로그인 뒤 끝난 복귀를 다시 읽는다. `safeNextPath`는 검증(origin) 뒤 같은 판정으로 한 번 더 걷는다 — 손으로 만든 `next`도 그 값을 싣고 돌아오지 못한다.

## 에러 안전망 (파일 컨벤션)

쿼리 에러는 화면이 `EmptyState`로 처리하지만, 그 **바깥의 렌더 오류**는 파일 컨벤션이 받는다.

- `app/error.tsx` — 모든 화면의 렌더 오류. 활성화되면 화면 셸까지 대체되므로 **재시도 + "홈으로" 탈출 경로**를 함께 둔다.
- `app/global-error.tsx` — 루트 layout이 깨졌을 때의 최후 안전망. `html`·`body`와 전역 스타일을 직접 갖추고, 공용 UI 컴포넌트에 기대지 않는다.
- `app/not-found.tsx` — 없는 경로·`notFound()`.
- 재시도 prop은 **`retry`** 다(`reset`은 재조회 없이 상태만 초기화하는 특수 케이스용).

## Route Handler를 두지 않는다

이 앱에는 Route Handler(`app/**/route.ts`)가 없다. 데이터 접근은 클라이언트가 supabase를 직접
부르고 방어선은 RLS다(`api-and-db.md`).

- 예외가 필요해지는 것은 **데이터 접근이 아니라 외부 API를 서버 비밀로 불러야 하는 자리**뿐이다
  (키를 브라우저에 내려보낼 수 없다). 그때는 사유를 `scripts/check-conventions.mjs`의
  `ROUTE_HANDLER_ALLOWED`에 적는다 — 검사가 **양방향으로** 대조한다(목록 밖 route.ts도, 목록에만
  있고 사라진 파일도 실패다).
- ⚠ 그런 핸들러를 만들면 **인가가 먼저, service_role은 그 뒤다**(Origin → `getUser()` → 권한 판정 →
  그 뒤에야 service_role 클라이언트). 정기 실행(크론)이라면 비밀값을 상수 시간으로 대조하고,
  비밀값이 비어 있으면 **닫는다**(설정 누락 하나로 누구나 외부 API 예산을 태운다).
- ⚠ `/api`는 proxy matcher에서 이미 제외돼 있다. 그래도 **Route Handler는 쿠키를 쓸 수
  있으므로** `getUser()`와 세션 갱신이 정상 동작한다(`supabase-server.ts`의 `setAll`이
  throw를 삼키는 것은 *서버 컴포넌트 렌더 중*일 때다).

## 라우트 그룹

- `app/(auth)/` — 비로그인 전용 화면. layout이 `<GuestOnly>`로 감싼다.
  **소셜 로그인은 로그인과 가입이 같은 동작**이라 가입 화면이 따로 없다.
- `/`는 화면이 아니라 **`/transfers`로의 리다이렉트**다(`next.config.ts`의 `redirects`). 진입 화면을 바꾸면 이 목적지와
  로그인·로그아웃 후 목적지(`use-auth-redirect`), 홈 화면 앱의 첫 화면(`app/manifest.ts`의 `start_url`)을 함께 고친다.
  - ⚠ **이 리다이렉트를 page의 `redirect()`로 옮기지 않는다.** 설정 리다이렉트는 proxy보다 먼저 판정돼 함수 없이 답한다 —
    page에 두면 proxy 함수를 먼저 타서, 함수가 식어 있을 때 첫 진입이 그 콜드 스타트만큼 늦다(실측: 식은 상태 742ms).
    쿼리는 목적지로 그대로 넘어간다.

### 소셜 로그인 콜백 — 전용 라우트를 만들지 않는다

프로바이더에서 돌아오는 주소는 **`/sign-in?code=…` 자기 자신**이다. `createBrowserClient`의
`detectSessionInUrl`이 코드를 교환하고, 세션이 생기면 `GuestOnly`가 목적지를 정한다.

→ 전용 `/auth/callback`을 만들면 **목적지 계산이 두 곳으로 갈린다.** "로그인 후 이동은 가드가
  단독으로 소유한다"(`data-and-state.md`)를 지키려면 복귀 지점을 `/sign-in`으로 두는 편이 맞다.
  `?next=`도 `redirectTo`에 실어 보내 같은 경로로 되돌아온다.

- ⚠ **`GuestOnly`가 복귀를 가로막지 않는다.** 복귀 시점에는 세션이 아직 없어(교환이 브라우저에서
  일어난다) 화면이 정상적으로 그려지고, 교환이 끝나면 그때 목적지로 보낸다. 이 순서에 기대는
  구조이므로 가드에 `/sign-in` 예외를 파 넣지 않는다.
- ⚠ 복귀 화면은 **세 가지를 모두** 처리해야 한다 — `?code=` 동안의 대기 표시, 교환이 끝나지
  않을 때의 **상한**(supabase는 교환에 실패해도 조용히 빠져나간다 — 교환이 끝난 실패는 세션이 `guest`로 확정되는 것으로 알고 곧바로 표시한다. 상한은 응답이 끝내 오지 않을 때의 것이다), 프로바이더가 돌려준
  `?error=`·`error_description=`(사용자가 동의를 취소한 경우가 여기로 온다).
- ⚠ **복귀 지점은 `/sign-in` 하나가 아니다.** 계정 연결(`linkIdentity`)이 `/profile`로 돌아오므로
  그 화면도 같은 규약을 진다 — 실제로 빠뜨려서 **동의를 취소하면 화면이 아무 말도 하지 않았다.**
  `redirectTo`를 새로 지정하는 곳이 생기면 그 화면을 복귀 화면으로 취급한다.
  판정은 **서버에서** 하고 props로 내린다(클라 effect로 URL을 읽으면 React #418이 난다).
  단 상한은 화면 성격에 따라 다르다 — `/profile`은 교환이 실패해도 화면 자체가 정상 동작하므로
  배너만 걷어내면 되고, `/sign-in`처럼 화면 전체가 대기 상태가 되는 곳에만 타임아웃이 필요하다.
- 설정·트러블슈팅은 [`docs/oauth-setup.md`](../oauth-setup.md).

## 같은 리소스는 라우트마다 **같은 판정**을 내려야 한다

상세는 없는 리소스에 404를 주는데 그 리소스에 딸린 다른 라우트(수정 화면 등)가 id 형식만 보고
있으면 **없는 리소스·삭제된 리소스의 URL이 200을 반환한다**(실측). 클라이언트가 화면에서 안내하더라도
HTTP 상태가 200이면 색인·공유에서 정상 페이지로 취급된다.
→ 딸린 라우트도 서버에서 존재를 확인하고 `notFound()`한다. 요청 API를 try/catch로 감쌌으니
  `unstable_rethrow`도 함께 간다(안 그러면 조용히 정적 프리렌더된다).

## Proxy (구 middleware)

**`proxy.ts`가 하는 일은 세션 쿠키 갱신 하나다.** 라우트 가드는 여기 없다.

- **존재 이유는 "서버가 쿠키를 쓸 수 있는 자리가 여기뿐"이다.** access token은 만료되고 갱신하면
  새 쿠키를 **저장**해야 하는데, 서버 컴포넌트는 쿠키를 쓸 수 없다(`supabase-server.ts`의 `setAll`이
  throw를 삼킨다). 쓸 수 있는 곳은 proxy · Server Action · Route Handler 셋인데 Server Action과
  Route Handler는 두지 않는다(`api-and-db.md`) → 남는 것이 proxy다.
- ⚠ **없애면 조용히 간헐적으로 로그아웃된다.** 오래 떠나 있다 돌아오면 서버 렌더가 만료 토큰을
  보고 스스로 리프레시하는데 저장을 못 해 쿠키에는 **회전된 옛 refresh token**이 남는다.
  브라우저의 갱신이 `refresh_token_reuse_interval`을 놓치면 재사용 탐지로 세션이 무효화된다 —
  화면은 멀쩡히 그려지므로 **재현도 로그도 없이** 터진다.
- 비로그인 요청은 **네트워크를 타지 않는다** — 쿠키에 access_token이 없으면 auth-js가
  `AuthSessionMissingError`로 바로 빠져나간다. 크롤러 비용이 0인 이유다.
- 브라우저 세션이 **쿠키**에 있어야 proxy가 읽을 수 있다. `@supabase/ssr`의 `createBrowserClient`를
  `@supabase/supabase-js`의 `createClient`(localStorage)로 바꾸면 **서버 토큰 갱신이 통째로 죽는다.**
- **matcher는 빌드타임에 정적 분석되므로 상수여야 한다.**
- ⚠ **사용자와 무관한 응답은 matcher에서 뺀다** — 정적 자산 확장자에 더해 매니페스트(`/manifest.webmanifest`) · 광고 판매자
  목록(`/ads.txt`) · `/robots.txt` · `/sitemap.xml` · 딜 공유 카드(`/transfers/<id>/opengraph-image` — 확장자가 없어 따로 적는다)다.
- ⚠ **프리페치 요청은 matcher에서 제외한다**(`missing: [{ type: "header", key: "next-router-prefetch" }]`).
  `<Link>`가 뷰포트에 들어오면 프리페치가 나가는데, 이 앱에는 loading 경계가 없어 **빈 라우터 트리**만
  돌려주면서(실측 75~252B, 서버 조회 없음) proxy는 그대로 타서 **로그인 사용자에게 링크당
  세션 확인이 하나씩** 붙는다. 프리페치가 갱신을 놓쳐도 실제 이동이 곧바로 갱신한다.
- **세션 확인은 `getClaims()`다 — `getUser()`가 아니다.** 둘 다 먼저 세션을 읽어 만료가 가까우면 리프레시하고 그 쿠키를
  `setAll`로 싣는다(이 파일의 일은 그것뿐이다). 차이는 그 뒤다 — `getUser()`는 **매 요청 GoTrue에 왕복**하고, `getClaims()`는
  서명 키(JWKS — auth-js가 모듈 전역에 10분 캐시)로 토큰을 **로컬 검증**한다. 원격 프로젝트의 서명 키가 비대칭(ES256)이라
  로그인 사용자의 화면 이동마다 붙던 왕복이 빠진다. 대칭 키(HS256)로 서명된 토큰이면 auth-js가 스스로 `getUser()`로 떨어진다.
  - ⚠ **이것은 판정이 아니다.** `getClaims()`는 서버가 세션을 지웠는지(다른 기기의 로그아웃 등)를 보지 않는다 — proxy는 원래
    그 판정을 하지 않고, 그 정리는 클라이언트의 1회 서버 확인(`use-server-session-check`)이 갖는다(`data-and-state.md`).
    서버 page가 쿼리 스코프(`userId`)를 얻을 때도 같은 이유로 `getClaims()`를 쓴다(`app/transfers/page.tsx`).
  - ⚠ 서명 키를 대칭으로 되돌리면 빌드도 화면도 멀쩡하고 왕복만 돌아온다 — 확인은 `<supabase url>/auth/v1/.well-known/jwks.json`이
    비대칭 키(`kty: EC`/`RSA`)를 내는지로 한다.

### ⚠ 인증 가드를 proxy에 되돌리지 않는다

한때 여기에 낙관적 가드를 함께 뒀다(로그인 필수 화면 → 307, `/sign-in` → 목록). 걷어낸 이유는
비용이 아니라 — 가드는 `getUser()` 결과를 재사용해 실제로 공짜였다 — **판정자가 둘이 되는 것** 자체다.

- 서버는 GoTrue(`getUser()`)나 서명 키(`getClaims()`)로 **검증**하고 클라이언트는 쿠키의 `expires_at`만 **로컬 검사**한다.
  두 판정이 갈리면 **무한 리다이렉트**가 된다(`data-and-state.md`) — 그걸 막으려고
  `use-server-session-check`라는 대응 코드를 따로 두어야 했다.
- 가드를 빼도 **방어선이 얇아지지 않는다.** 인증 판정은 `AuthRequired`/`GuestOnly`(화면)와
  **RLS**(실차단)가 갖고, 로그인 필수 화면의 서버 렌더는 **개인 데이터를 내려주지 않는다**
  (`/profile`의 서버 page가 내리는 것은 OAuth 복귀 파라미터뿐이다). 색인도 그 화면의
  `robots: { index: false }`가 막는다.
- 잃은 것은 하드 진입 시 307 대신 **스켈레톤 한 프레임**이다.
- ⚠ 되돌린다면 갱신된 쿠키를 리다이렉트 응답에 **손으로 옮겨 실어야 한다** —
  `NextResponse.redirect`는 새 응답이라 `Set-Cookie`가 통째로 사라진다. 그리고 경로 판정은
  `parsePostId`·`safeNextPath`를 그대로 쓰고, 비교 전에 `decodeURIComponent`한다
  (퍼센트 인코딩한 경로가 문자열 비교를 그냥 통과한다 — 실측).
