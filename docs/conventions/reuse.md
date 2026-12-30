# 재사용 헬퍼 (중복 구현 금지 · DRY)

새 유틸·계산·포맷을 만들기 전에 **여기 있는 것부터 확인**한다. 같은 로직을 여러 곳에 복붙하지 않는다. 공통 로직이 필요하면 아래 위치에 추가하고 배럴로 노출한다.

## `@/shared/lib/format` (순수 함수 — 서버·클라 공용)
- `formatCount` — 숫자 → `"28,412"`
- **`formatClockTime(iso)`** — 한국 시각의 시:분(`"14:05"`). **날짜가 이미 정해진 자리**(날짜별 소식의 하루)에서 그 날 안의 시각만 말한다 — 기준 시각이 필요 없는 절대 표기라 서버 HTML과 하이드레이션이 같다. 보도 항목은 `ReportItem`의 `clock`으로 켠다. ⚠ 날짜를 말하지 않으므로 날짜가 화면 제목에 없는 자리에는 쓰지 않는다(`formatRelativeTime`을 쓴다).
- `formatRelativeTime(iso, nowMs)` — 과거 시각 → `"방금 전"`/`"3분 전"`/`"2시간 전"`/`"5일 전"`, 7일↑은 `"7월 30일"`, **해가 다르면 `"2025년 7월 30일"`**.
  - 연도를 붙이는 이유: 전에는 무조건 `"7월 30일"`이라 **작년 항목이 올해 항목과 구분되지 않았다**(`<time dateTime>`은 정확한데 화면 텍스트만 거짓말).
  - ⚠ **`nowMs`를 인자로 받는다**(`trackedTransferWindow`와 같은 형태·같은 이유 — 렌더 중에 시계를 읽으면 서버 렌더와 하이드레이션이 갈린다). 호출부는 `serverNowMs ?? useNowMs()`를 넘긴다(순서의 근거는 `data-and-state.md` 하이드레이션 절).
  - ⚠ **`nowMs`가 `null`이면 절대시각을 돌려준다**(연도 포함). 기준 시각 없이 상대시각을 추측하면 그 순간이 불일치다. 연도를 빼는 쪽이 거짓이 될 수 있어, 모를 때는 붙이는 쪽으로 기운다.
  - ⚠ **미래 시각에 쓰지 않는다** — `nowMs - date`로 과거를 전제해서 **미래 시각이 전부 "방금 전"** 이 된다. 미래 시각(마감·일정)은 절대 날짜나 카운트다운으로 그린다.
  - ⚠ **공유·색인되는 페이지의 본문 날짜를 "오늘"·"내일" 같은 상대 표기로 굳히지 않는다** — 크롤 시점에 굳어 거짓이 된다. 문서로 읽히는 날짜는 연도까지 붙인 절대 날짜로 쓴다.

## `@/shared/lib` (배럴 — 클라이언트 훅 포함)
- `cn` — Tailwind 클래스 병합
- **`parsePostId`** — URL의 `[id]` → 엄격한 십진수 id. 이름은 첫 호출자를 기록할 뿐이고 **모든 동적 `[id]` 라우트가 이것을 쓴다**. **새로 정규식을 만들지 말 것** — 파서가 갈리면 같은 리소스의 별칭 URL이 생긴다(사례는 `nextjs.md` 라우팅 절). 서버에서는 `@/shared/lib/post-id` 직접 경로로.
- **`hasVisibleChar`** — 보이는 글자가 하나라도 있는지. **`.trim()` 대신 이걸 쓴다** — `.trim()`은 제로폭 문자·BOM을 못 거른다(사례는 `api-and-db.md` 문자 검증 절). DB의 `public.has_visible_char`와 **문자 집합이 같아야 한다**(한쪽만 고치지 말 것).
- **`normalizeNickname`** — **보이는 텍스트의 정규형**(보이지 않는 문자 제거 · NBSP·전각공백을 보통 공백으로 · 연속 공백 접기 · **NFC**). 이름은 첫 호출자를 기록할 뿐이고 닉네임 전용이 아니다 — **화면에서 구분되어야 하는 값**은 이걸로 접는다. 접지 않으면 `.trim()`을 통과한 '찬성'·'찬성 '·'찬'+제로폭공백+'성'이 서로 다른 값으로 저장되어 똑같이 생긴 항목이 여럿 뜬다. **DB의 `public.normalize_nickname`과 같은 결과를 내야 한다** — 두 문자 집합(`INVISIBLE`/`BLANK`)의 합집합이 `hasVisibleChar`의 클래스와 같아야 한다는 제약까지 한 쌍이다(한쪽만 고치지 말 것).
  ⚠ **닉네임 길이는 원본이 아니라 정규형으로 잰다.** DB 트리거가 쓰기 직전에 정규화하므로 원본으로 재면 화면과 저장값이 갈린다 — 꼬리 공백·제로폭이 정규형에서 사라지기 때문이다.
  ⚠ **마지막 단계 NFC를 빼거나 NFKC로 바꾸지 말 것** — 사유는 `api-and-db.md` 닉네임 정규형 절.
- **`isPlainNickname`** — 닉네임 허용 문자(한글 음절 · 한글 자모 · 영문 · 숫자). **공백도 허용하지 않는다.** DB의 `public.is_plain_nickname`(`profiles_nickname_plain` CHECK)과 **글자 하나까지 같아야 한다** — 갈리면 클라가 통과시킨 값이 23514가 되어 사용자는 한국어 안내 대신 "입력한 내용을 다시 확인해 주세요."를 본다.
  - ⚠ **정규형에 적용한다**(`normalizeNickname`의 결과). 원본으로 판정하면 NFD 한글이 거부되고 꼬리 공백까지 에러가 된다.
  - ⚠ **정규식을 호출부에 다시 적지 말 것**(`parsePostId`·`safeNextPath`와 같은 이유) — 자모 범위 상한 `ㅣ`(U+3163)처럼 글자 하나가 규약이다(사유는 `api-and-db.md` 허용 문자 절).
- **`clamp(text, max)`** — 코드포인트 단위 말줄임(넘치면 끝에 `…`). **`.slice()`로 직접 자르지 말 것** — UTF-16 코드유닛이라 이모지가 반쪽으로 잘린다. `generateMetadata`의 `<title>`·description 길이 방어가 이 함수를 쓴다. 소비자가 서버뿐이라 배럴에 없다 — `@/shared/lib/text` 직접 경로로.
- **`TextLimit` / `lengthOverflow`** — 길이 한도 **한 쌍**(그래핌=화면 · 코드포인트=DB 정합)과 그 판정. **길이 제한은 이걸로만 건다.**
  - ⚠ **그래핌 길이만 재서 비교하지 말 것.** 그래핌 한도는 DB `char_length` 한도를 함의하지 못하고, 코드포인트 검사를 빠뜨려도 **컴파일·린트·rls 검사 어느 것도 안 잡아준다**(근거는 `api-and-db.md` 길이 한도 절). `parsePostId`·`safeNextPath`와 같은 이유로 규약을 함수 하나가 소유한다.
  - 길이 측정 함수(`codePointLength`·`graphemeLength`)는 `text.ts` 안에 있고 **배럴에 올리지 않았다** — 호출부가 직접 재면 위 함정으로 돌아가기 때문이다. `<input maxLength>`·`.length`도 길이 제한에 쓰지 않는다(UTF-16 코드유닛이라 이모지가 2로 세어진다).
  - 짝이 되는 상수는 features가 갖는다 — `NICKNAME_LIMIT`(`update-profile`). 값 표와 K=10 근거는 `api-and-db.md`.
- **`kstDateKey(ms)` / `parseKstDateKey(value)` / `kstDateLabel(key, { weekday })` / `kstDayNumber(ms)` / `DAY_MS`**(`date-key.ts`) — 한국 시각 날짜 키(`YYYY-MM-DD`)와 그 하루의 경계·읽는 날짜(`"2026년 10월 7일 (수)"`). 날짜별 소식의 주소·404 판정·조회 경계·날짜 목록이 전부 이것을 쓴다. ⚠ **키를 정규식이나 `new Date(key)`로 다시 해석하지 말 것** — `parsePostId`와 같은 이유로 엄격한 한 표기만 받는다(`2026-10-7`·`2026-02-30`은 키가 아니다 → 같은 날의 별칭 URL이 생기지 않는다). ⚠ 하루의 경계는 고정 오프셋(UTC+9)이다 — `Date`의 지역 시각 메서드로 날짜를 묶지 않는다(`data-and-state.md` 하이드레이션 절). 키가 `YYYY-MM-DD`라 **문자열 비교가 곧 날짜 비교**다(미래 판정·다음 날 링크). 서버에서는 `@/shared/lib/date-key` 직접 경로로.
- **`userScope(userId)`** — 쿼리 키의 사용자 스코프 조각(`undefined` → `"guest"`). ⚠ `"guest"` 리터럴을 호출부가 각자 적지 말 것 — 갈리면 **캐시 키가 조용히 어긋나** 빌드도 린트도 못 잡고 화면만 스켈레톤이 되거나 남의 데이터가 남는다. `transferKeys`·`commentKeys`·`predictionKeys`가 쓴다. 소비자가 서버 안전한 `api/keys.ts`뿐이라 배럴에 없다. ⚠ `userId: string`인 키(`identityKeys`·`profileKeys`)에는 쓰지 않는다. `api/keys.ts`는 서버 소비자라 **직접 경로**로 가져온다.
- **`currentReturnPath()` / `RETURN_PATH_ATTR`** — 로그인 뒤 돌아올 주소. 화면이 그 속성에 단 값이 있으면 그것, 없으면 지금 주소(경로 + 쿼리)다. 상단 바 "로그인"(`SignInLink`)과 `next` 없는 `SignInDialog`가 쓴다. ⚠ **화면이 그대로인데 주소가 다른 화면을 가리키는 자리**는 그 속성을 단다 — 이적 보드는 고른 딜이 상세 경로로 실려, 지금 주소로 돌아오면 상세가 뜬다(`board.md` 2분할 절). ⚠ 누르는 순간에만 부른다(렌더 중에 부르면 서버 HTML과 갈린다).
- **`useNextParam`** — 현재 URL의 `?next=`. `useSearchParams` 대신 쓴다(그걸 쓰면 화면 프리렌더가 CSR로 떨어진다).
  - ⚠ **읽은 값을 렌더에 쓰는 화면**용이다(로그인 화면의 `redirectTo` 조립). 값이 필요한 시점이 **effect 안뿐**이라면 이걸 쓰지 말고 거기서 직접 읽는다 — 이 훅은 `useSyncExternalStore`로 렌더 중에 읽으므로 렌더타임 의존이 새로 생긴다. 라우트 가드(`use-auth-redirect`)가 그 경우이고, 사유는 그 훅 주석에 있다.
- **`useDuplicateGuard(mutation)`** — 렌더를 기다리지 않는 중복 실행 가드. `{ isLocked, lock }`을 돌려준다. **`ref` + 해제 effect를 직접 짜지 말 것** — `disabled={isPending}`가 왜 부족한지(같은 tick의 두 번째 클릭)가 이 훅의 주석에 모여 있다. 소비자는 `useOAuthSignIn`·`useLinkIdentity`·`useUnlinkIdentity`·댓글 입력칸(`views/transfer-detail/model/use-comment-composer`)이다.
  - ⚠ **`isPending`(boolean)이 아니라 뮤테이션을 통째로 넘긴다.** 해제가 `status`+`submittedAt`에 걸려 있어서다 — boolean은 "아직 시작 전"과 "이미 끝남"을 구분하지 못해, 마이크로태스크만으로 끝나는 실패(동기 `throw`)에서 deps가 `false → false`가 되어 **자물쇠가 영영 풀리지 않았다.**
  - ⚠ `isPending`을 prop으로 받는 컴포넌트에는 둘 수 없고(뮤테이션을 조립하는 쪽이 갖는다), 목록의 **항목별** 가드는 아래 `useItemGuard`다 — 자리·예외·검증 실패를 잠그지 않는 이유는 `mutations.md`의 가드 절.
- **`useNowMs`** — 클라이언트 시계. 마운트 전에는 `null`.
  - ⚠ **"현재 시각"이 아니다.** 값이 **모듈 스코프에 세션당 한 번** 고정되어(앱을 처음 연 화면에서 굳는다) SPA 세션 내내 그대로다 — `useSyncExternalStore` 계약상 스냅샷이 매번 달라지면 무한 렌더가 되기 때문이다(그 훅 주석).
  - ⚠ **그래서 서버 시각이 있으면 그쪽이 우선이다** — `serverNowMs ?? useNowMs()`(순서를 뒤집은 실측 사고는 `data-and-state.md`).
  - ⚠ **서버 프리페치가 없는 화면**에서는 세션 고정 시계가 유일한 기준이 되어 **방금 만든 것이 과거 시계로 판정된다.** 그런 화면에서 시각 판정이 필요하면 TanStack Query의 `dataUpdatedAt`(그 데이터를 받은 순간)을 기준으로 쓴다 — 무효화가 곧 리페치라 판정이 함께 따라온다.
  렌더 중 `Date.now()`를 부르지 않기 위한 훅이다. **시간에 따라 달라지는 표시는 이걸로 판정한다** — `null`인 첫 렌더에서는 그 표시를 그리지 않으면 서버·클라 출력이 같아진다.
- **`useItemGuard<K>()`** — 목록의 **항목별** 중복 실행 가드(`run(id, task)` · `isBusy(id)`). 뮤테이션 하나를 여러 항목이 나눠 쓰는 자리(댓글 삭제)용이다. ⚠ `ref` + `state` + `.finally()`를 호출부마다 다시 짜지 말 것 — 사유는 그 파일 주석과 `mutations.md`. ⚠ "항목 수 자체가 불변조건"인 목록(로그인 수단 해제)에는 쓰지 않는다.
- **`serverToClientTime(serverMs)`** — 서버 시각을 **이 기기 시계** 기준으로 옮긴다(잰 오차의 최솟값을 쓴다 — 지연은 늘 양수라 최솟값이 참 오차에 가깝다). TanStack `initialDataUpdatedAt`처럼 기기 시계와 빼서 신선도를 재는 자리에 쓴다 — 서버 시각을 그대로 넣으면 기기 시계 오차만큼 방금 그린 SSR이 stale이 되거나 옛 페이로드가 신선해진다. ⚠ **화면에 그리는 값에는 쓰지 않는다** — 잰 오차가 기기마다 달라 서버 HTML과 갈린다. 신선도처럼 그려지지 않는 값에만 쓰고, 부르는 자리는 옵션 함수(`initialDataUpdatedAt: () => …` — Query가 만들어질 때 한 번)다. ⚠ **예외는 하이드레이션 뒤에만 도는 시계**다 — 마감 카운트다운(`views/transfer-board`의 `useDeadline`)은 첫 렌더를 서버 시각으로 그리고, 구독이 시작된 뒤의 틱부터 이 오차를 빼 기기 시계를 서버 시계로 옮긴다. 서버 HTML이 그 값을 담지 않으므로 갈릴 것이 없다 — 렌더 중에는 여전히 부르지 않는다.
- **`preferredScrollBehavior()`** — 코드로 굴리는 스크롤(`scrollTo`·`scrollBy`)의 `behavior`. 동작 줄이기를 켰으면 `auto`, 아니면 `smooth`. ⚠ `matchMedia("(prefers-reduced-motion: reduce)")`를 호출부가 다시 적지 말 것 — CSS 전역 블록은 JS가 넘기는 `behavior`에 닿지 않아, 한 곳만 빠뜨려도 그 스크롤만 미끄러진다. 브라우저에서만 부른다(이벤트 핸들러·effect).
- **`screenScroller(from?)` · `scrollerView(scroller)` · `observerRoot(scroller)`** — 화면의 스크롤 영역과 그것을 다루는 값. **`lg` 미만은 문서가, 그 이상은 화면의 `<main>`이 스크롤한다**(`app/layout.tsx` — 좁은 화면에서 문서가 스크롤해야 iOS의 당겨서 새로 고침·주소창 접힘·화면 전체의 튕김·상태 표시줄 탭이 산다). ⚠ **스크롤을 코드로 다루는 자리는 `<main>`을 직접 굴리지 않는다** — `main.scrollTop`은 좁은 화면에서 아무 일도 하지 않고, `main.getBoundingClientRect()`는 화면이 아니라 내용 전체의 상자를 주며, `IntersectionObserver`의 `root`로 `<main>`을 주면 내용 전체가 보이는 것이 되어 무한 스크롤이 장을 끝까지 받는다. 굴리는 요소는 `screenScroller`, 화면에서의 범위는 `scrollerView`, 관찰 기준은 `observerRoot`로 얻는다. 브라우저에서만 부른다(이벤트 핸들러·effect).
- **`scrollScreenToTop()`** — 지금 화면의 스크롤 영역(`screenScroller`)을 맨 위로 굴린다. 활성 탭을 다시 누를 때(`BottomTabBar`)와 서브헤더의 화면 이름을 누를 때(`SubHeader`)가 쓴다 — 홈 화면 앱·안드로이드에는 "상태 표시줄을 누르면 맨 위로"가 없다. ⚠ **`lg`+에서 화면의 스크롤 영역은 `<main>` 하나여야 한다** — 다른 요소가 스크롤하는 화면을 만들면 이 지름길이 듣지 않는다.
- **`useReferenceNowMs(serverNowMs)`** — 화면의 기준 시각(`serverNowMs ?? useNowMs()`). ⚠ 호출부가 두 줄을 다시 짜지 말 것 — 순서를 뒤집은 실측 사고와 조건부 훅, 두 함정을 이 훅이 갖는다.
- **`serverUpdatedAt(serverNowMs)`** — 쿼리의 `initialDataUpdatedAt` 옵션 값(함수). ⚠ 서버 시각을 그대로 넣지 말 것 — 기기 시계로 옮기는 것까지 이 함수가 한다.
- **`isPlainClick(e)`** — 앱이 가로채도 되는 일반 클릭인가(수정 키·가운데 버튼 제외). ⚠ 조건을 호출부가 다시 적지 말 것 — 하나만 빠져도 그 링크의 새 탭 열기가 깨진다.
- **`hasPendingMutation(queryClient, mutationKey, matches?)`** — 낙관적 쓰기의 중복 실행 가드. 같은 대상의 쓰기가 끝나기 전이면 `true`이고 호출부가 조기 반환한다. 뮤테이션 캐시를 **동기로** 읽어 같은 tick의 연타도 걸리고, 끝나면 스스로 풀려 해제 코드가 없다. 소비자는 `useToggleTransferWatch`·`useToggleClubFollow`·`useVoteComment`·`usePredictDeal` — 네 훅 모두 맨 `mutate`를 내보내지 않고 가드를 거친 함수만 돌려준다. ⚠ 여러 항목이 키 하나를 나눠 쓰면 `matches`로 대상을 좁힌다(안 좁히면 다른 항목까지 막힌다). ⚠ 렌더 중에 읽지 않는다. 행을 만들거나 지우는 쓰기는 `useDuplicateGuard`·`useItemGuard`다(`mutations.md` 가드 표).
- **`createPendingOverlay({ isEntry, apply })`** — 줄 세운 낙관적 쓰기의 조회 쪽 덮어 넣기(아직 끝나지 않은 쓰기 + 조회 뒤 커밋된 쓰기). 도메인은 엔티티의 래퍼가 갖는다(`applyPendingVotes`·`applyPendingPicks`). 뮤테이션 옵션은 묶지 않는다(`code-quality.md`).
- `useScrollRestore(ref, screen?)` — 목록 스크롤 위치 저장/복원(`ref`는 화면의 `<main>` — 굴리는 요소는 훅이 `screenScroller`로 정한다). 키는 기본이 경로이고, **화면이 그대로인데 경로가 바뀌는 화면**(이적 보드 — 고른 딜이 상세 경로로 실린다)은 고정된 이름을 넘긴다(`TabScrollArea`의 `screen`) — 경로를 키로 두면 고를 때마다 목록이 맨 위로 튄다. 저장은 스크롤이 멎은 뒤 한 번이고(프레임마다 sessionStorage에 쓰지 않는다), 남은 값은 화면을 떠날 때·`pagehide`에 마저 쓴다. ⚠ 위치는 **스크롤 이벤트 때** 읽어 둔다 — 쓰는 시점에 엘리먼트를 다시 읽으면 떠난 뒤의 detached 엘리먼트가 0을 준다. ⚠ **복원은 "돌아온 것"일 때만 한다**(뒤로·앞으로·새로 고침·`router.replace`로 온 것 — 로그인 복귀가 여기다). 링크를 눌러 새로 들어온 화면은 저장값이 있어도 맨 위에서 시작한다 — 같은 경로라고 지난번 자리로 보내면 방금 누른 화면이 중간부터 그려진다. 판정은 훅이 갖는다(`in-app-history.ts`의 `isFreshArrival`) — 화면이 `navigation.type`을 다시 읽지 않는다. 뒤로 돌아왔을 때 자리를 잃으면 안 되는 화면은 스크롤 영역에 이 훅을 단다(서브헤더 화면은 `RestoringSubScrollArea`).
- **`hasInAppHistory()` / `useInAppNavigationTracker()`** — 이 탭에 앱 안의 이동으로 쌓인 기록이 있는가. 화면의 뒤로가기(`SubHeader`)가 `router.back()`을 써도 되는지를 이것으로만 가른다. ⚠ **`window.history.length`로 판정하지 말 것** — 탭 전체의 기록이라, 검색 결과에서 같은 탭으로 들어온 사용자를 `back()`이 사이트 밖으로 내보낸다. 추적 훅은 루트(`AppProviders`)에 한 번만 마운트한다 — `history.pushState` 호출을 센다(Next의 이동도, 이적 보드의 `navigateBoard`도 이 메서드를 지난다). ⚠ **경로 변화로 세지 말 것** — `router.replace`(가드의 이동·OAuth 복귀 뒤 목적지)는 경로를 바꾸지만 기록을 쌓지 않아, 세면 복귀 화면의 `back()`이 프로바이더 페이지로 간다. ⚠ **오버레이가 쌓은 표지 칸(`useBackDismiss`)은 세지 않는다** — 세면 주소로 바로 들어온 화면에서 시트를 한 번 열었다 닫은 것만으로 헤더의 뒤로가 사이트 밖으로 나간다. `history.pushState`를 직접 부르는 자리를 더하면 그것이 "화면 이동"인지부터 가른다.
- `useFocusTrap` — 오버레이(`Dialog`·`Sheet`) 안에 포커스를 가둔다. ⚠ 초기 포커스는 **`preventScroll: true`** 로 준다(사유는 `styling.md` — 화면 밖에서 올라오는 요소에 그냥 `focus()`하면 화면이 밀린다 — `lg`+는 앱 프레임이 되돌릴 수 없게 밀린다). 닫을 때의 복귀 포커스도 `preventScroll: true`다 — 트리거가 sticky 바·하단 띠 아래에 있으면 브라우저가 그것을 보이게 하려고 본문을 굴려 읽던 자리가 튄다
  - ⚠ **복귀점은 "열기 직전 포커스"만이 아니다.** 사파리는 마우스 클릭으로 버튼에 포커스를 주지 않아 그 순간 `activeElement`가 `body`다 — 트랩이 문서의 마지막 `pointerdown`(1초 안)에서 포커스 가능한 조상을 찾아 복귀점으로 삼는다. 호출부가 트리거 ref를 넘기지 않는다. 그 리스너가 여는 클릭보다 먼저 있어야 하므로 **트랩을 쓰는 오버레이는 닫힌 채로도 마운트해 둔다**(`Sheet`·`Dialog`는 훅을 부른 뒤 `null`을 돌려준다 — 조건부 렌더로 감싸지 않는다).
- **`track(name, params)`** — 분석 이벤트(GA4). **이벤트는 이것으로만 보낸다** — 이름·파라미터는 같은 파일의 `AnalyticsEvents`가 단일 소스라 없는 이름·빠진 파라미터가 컴파일 에러다. 어디서 세는지·싣지 않는 값은 `seo.md` 분석 절.
- **`useInstallApp()` / `useInstallPromptCapture()`** — 홈 화면에 추가하는 방법(`mode`)과 동작. 듣는 훅은 루트(`AppProviders`)에 한 번만 마운트한다 — `beforeinstallprompt`를 화면에서 들으면 이미 지나가 있다. 규칙은 `seo.md` 홈 화면 앱 절.
- **`useIosKeyboardGuard()`** — iOS에서 입력칸을 누를 때 자판이 화면을 통째로 밀어 올리는 것을 막는다(누르는 순간 칸을 투명하게 했다가 자판이 올라온 뒤 되돌리고, 자판에 가려진 칸은 그 칸의 스크롤 영역만 굴려 자판 위로 들인다). 루트(`AppProviders`)에 한 번만 마운트한다 — 입력칸을 새로 만들어도 따로 할 일이 없다. ⚠ **코드로 주는 포커스는 여기 걸리지 않는다** — `focus({ preventScroll: true })`로 준다. ⚠ 공식 API가 아니라 WebKit의 구현에 기댄 우회다 — iOS 메이저 버전이 바뀌면 실제 기기에서 다시 본다. ⚠ 입력칸에 인라인 `opacity`를 주지 않는다(이 훅이 되돌리며 지운다). 사유는 `src/shared/lib/ios-keyboard.ts` 주석.
- `useToast` / `useToastStore` — 토스트 발행. **표시 영역(`ToastViewport`)은 `@/shared/ui`에 있고 루트에 하나만 둔다** — 상태와 UI가 레이어를 달리한다
- **`useBackDismiss(open, onClose, kind?)`**(`overlay-history.ts`) — **안드로이드의 뒤로 가기가 화면에 떠 있는 것만 닫고, 뒤에 깔린 화면은 남긴다.** 열려 있는 동안 주소 없는 기록 칸을 하나 쌓아 두었다가, 뒤로 가기가 그 칸을 걷으면 닫는다. `kind`는 화면을 덮는 **`"overlay"`**(기본 — `Sheet`·`Dialog`가 이미 부른다. 오버레이를 새로 만들 때만 직접 쓴다)이거나 화면 안에 열린 **`"state"`**(보드의 이름 찾기 · 구단 목록의 찾던 이름 · 딜 상세의 답글 칸)다.
  - ⚠ **안드로이드에서만 쌓는다**(UA 판정). iOS는 가장자리를 밀면 화면을 떠나는 것이 플랫폼의 동작이고, 데스크톱은 Escape가 있다. 그 밖의 환경에서는 이 절의 함수가 아무것도 쌓지 않는다(`replaceAddress`는 `replaceState` 그대로다).
  - ⚠ **자판은 다루지 않는다 — 운영체제가 먼저 받는다.** 자판이 떠 있는 동안의 뒤로 가기는 자판만 내리고 페이지에 오지 않는다. `"state"`를 거는 것은 **자판이 내려간 뒤에도 화면에 남는 것**이 있는 자리다(찾던 이름·열린 답글 칸). 남는 것이 없는 입력칸(닉네임·댓글 루트 칸)에는 걸지 않는다 — 걸면 뒤로 가기가 한 번 헛돈다. 포커스에 묶지도 않는다(blur 직후의 링크 탭이 칸을 걷는 `history.go(-1)`에 되돌려진다).
  - ⚠ **`onClose`는 취소다** — 뒤로 가기가 확인(삭제 등)을 실행하지 않고, 쓰던 글을 버리지 않는다(답글 칸은 초안으로 남기고 닫는다).
  - ⚠ **`"state"`는 화면에 보이는 동안만 연다.** 가려진 채 열려 있으면 뒤로 가기가 아무것도 닫지 않은 것처럼 보인다 — 열린 상태를 가리게 되는 동작(딜 상세의 탭 전환)은 `clearBackEntriesThen`으로 먼저 닫는다.
  - ⚠ **화면의 조작으로 닫아도(딤·그래버·버튼·항목 선택·`취소`) 그 칸은 걷힌다** — 남기면 다음 뒤로 가기가 아무 일도 하지 않는다. 걷는 일은 훅이 한다(호출부가 `history.back()`을 부르지 않는다).
  - ⚠ 같은 커밋에서 하나가 닫히고 다른 하나가 열리면 칸을 **물려준다**(걷고 다시 쌓지 않는다) — 크롬은 사용자의 조작 없이 쌓인 칸을 뒤로 가기에서 건너뛴다.
- **`dismissOverlaysThen(run)` / `clearBackEntriesThen(run)`**(`overlay-history.ts`) — 쌓아 둔 칸을 걷은 **뒤에** `run`을 실행한다. 칸이 걷히기 전에 주소를 바꾸면 그 이동이 걷는 `history.go(-1)`에 되돌려지거나, 새 화면 아래에 표지 칸이 남아 뒤로 가기가 한 번 헛돈다. 걷을 칸이 없으면 곧바로 실행한다.
  - **`dismissOverlaysThen`** — 오버레이(시트·다이얼로그)만 닫는다. **오버레이 안에서 주소를 바꾸거나 바깥으로 넘기는 동작**이 쓴다(`router.push`·`navigateBoard`·외부 공유 창). 화면 안의 상태(찾던 이름·답글 칸)는 건드리지 않는다 — 공유 한 번에 쓰던 답글이 닫히면 안 된다. 닫는 `setState`는 그 앞에 그대로 둔다.
  - **`clearBackEntriesThen`** — 화면 안의 상태까지 전부 닫는다. **이 화면을 떠나는 버튼**(`SubHeader`의 뒤로가기 — 칸을 남긴 채 `router.back()`을 부르면 그 칸만 걷히고 화면에 남는다)과 **열린 상태를 가리게 되는 동작**(딜 상세의 탭 전환)이 쓴다.
  - 화면 안의 상태를 연 채로 누르는 **`push` 이동**(찾는 중의 정렬·리그·딜 링크)은 감싸지 않는다 — 그 칸 위에 쌓이고, 뒤로 가기는 이동을 먼저 되돌린 다음 상태를 닫는다.
- **`replaceAddress(href)`**(`overlay-history.ts`) — 화면은 그대로 두고 **주소만 바꿔 끼운다**(탭·구역·고른 딜·목차의 해시). ⚠ **`history.replaceState`를 직접 부르지 않는다** — 안드로이드에서 맨 위가 뒤로 가기용 칸일 때 그 표지를 지워, 칸이 걷히지 않고 남는다(빌드도 화면도 멀쩡하다). 이 함수는 표지를 옮겨 적고, 그 칸이 걷힐 때 바뀐 주소를 아래 칸이 물려받게 한다(찾는 중에 고른 딜이 찾기를 닫아도 남는다). 주소 없이 상태만 적는 자리까지 포함해 직접 부르는 파일은 `check:conventions`의 `REPLACE_STATE_ALLOWED`가 전부다. `router.replace`(가드·폴백)는 대상이 아니다 — 다른 화면으로 가는 이동이라 표지를 버리는 것이 맞다.
- **`useOfflineNotice()`** — 연결이 끊기고 돌아오는 순간을 토스트로 알린다. 루트(`AppProviders`)에 한 번만 마운트한다. ⚠ `navigator.onLine`으로 "오프라인" 상태를 화면에 그리지 않는다 — 인터페이스가 있다는 뜻일 뿐이라 `true`여도 연결이 안 될 수 있다. 이벤트만 알린다.

> ⚠ **이 배럴에는 호출부가 0인 export를 두지 않는다.** 검증은 `pnpm check:conventions`가 한다(화이트리스트 없이 전수 판정).
> 순수 함수는 git 이력에서 그대로 복원되고, 배럴 export가 **재사용 목록을 오염시키는 비용**이 더 크다.
> 호출부가 사라진 헬퍼는 그 자리에서 지운다 — 되살릴 일이 생기면 이력에서 꺼내고 여기 다시 적는다.

## `@/types/database.types` (생성 파일 — `pnpm db:types`)
- `Database` — supabase 스키마 전체. **DB 행 타입을 손으로 적지 말고 여기서 뽑는다.**
  ```ts
  export type TransferDealRow = Database["public"]["Tables"]["transfer_deal"]["Row"];
  ```
- 이미 뽑아 둔 것: `ProfileRow`(`entities/profile/model/types`), `TransferDealRow`·`TransferClubRow`·`TransferNewsRow`·`TransferDealWatchRow`(`entities/transfer/model/types` — 슬라이스 내부).

## `@/shared/api`
- `requireBrowserSupabase` — 브라우저 supabase 클라이언트(**Promise다** — `await`한다. 설정이 없거나 청크를 못 받으면 한국어 에러 throw). **쿼리·뮤테이션 훅은 이걸 쓴다** — null 가드를 각자 반복하지 않는다. ⚠ **이 클라이언트는 조회의 자동 재시도를 꺼 둔다**(`withoutQueryRetry`) — 다시 시도하는 일은 TanStack의 `retry` 한 곳이 한다. 둘이 겹치면 곱해져 실패가 화면에 닿기까지 15초가 걸린다. 쿼리별 `retry`를 올릴 때도 같은 셈을 한다.
- `getBrowserSupabase` — null을 그대로 받아 분기해야 할 때만(세션 훅 둘). 역시 Promise다.
  ⚠ **supabase-js를 클라이언트 코드에서 값으로 import하지 않는다** — 두 함수가 라이브러리를 동적으로 불러와 첫 JS에서 빼 두었는데(gzip 약 61KB),
  `import { AuthError } from "@supabase/supabase-js"` 한 줄이면 통째로 되돌아온다. 에러는 `code`·`name`으로 가르고, 타입은 `import type`으로만 가져온다.
- `toDbErrorMessage` — PostgREST/RPC 에러 → 한국어. `P0001`(우리가 띄운 메시지)은 그대로 통과시킨다. 작성자 FK(`…_user_id_fkey`) 위반 23503은 "계정 정보를 찾을 수 없어요"로 접는다(탈퇴·삭제된 계정의 세션이 남은 채 쓴 경우).
- **`SIGN_IN_REQUIRED_MESSAGE`** — 로그인해야만 성립하는 조회·쓰기를 세션 없이(또는 다른 사람 명의로) 부를 때 훅이 던지는 문구(이중 방어 — 실제 차단은 RLS). `"로그인이 필요해요."`를 훅마다 다시 적지 않는다. 세션이 만료돼 서버가 거부한 쓰기는 이것이 아니라 아래 `toWriteErrorMessage`의 "만료" 문구다.
- **`toWriteErrorMessage(supabase, error)`** — 로그인이 필요한 쓰기의 에러 → 한국어. 42501이면 세션을 확인해 세션이 없을 때 "로그인이 만료됐어요"로 바꾸고, 나머지는 `toDbErrorMessage`와 같다. 로그인 필수 쓰기 훅은 이것을 쓴다(`data-and-state.md`). ⚠ 세션이 없다고 판정하면 **화면도 비로그인으로 맞춘다**(`signOut({ scope: "local" })`) — 저장소에서만 세션이 사라진 경우 화면이 로그인 상태로 남아 "다시 로그인해 주세요"에서 갈 길이 없다. 맞추면 가드와 로그인 안내가 길을 연다.
- **`prefetchedRows(label, result)`**(`@/shared/api/prefetch` 직접 경로) — 서버 프리페치의 목록 결과 접기(실패면 로그 + `undefined`, 성공이면 행 배열). ⚠ `error ? undefined : (data ?? [])`를 다시 짜지 말 것 — PostgREST 에러는 `catch`에 닿지 않아 로그를 빠뜨리기 쉽고, `[]`로 접으면 "없다"가 된다.
- ⚠ `createSupabaseServerClient`는 배럴에 없다 — `@/shared/api/supabase-server`를 직접 import(`next/headers` 의존).
- **`createSupabaseAnonClient` / `ANON_REVALIDATE`** (`@/shared/api/supabase-anon` 직접 경로) — 쿠키를 읽지 않는 서버 클라이언트. fetch가 Next Data Cache를 타므로 **응답이 모든 익명 요청에 동일한 조회에만** 쓴다. 새로 만들지 말 것 — 수명 상수가 TanStack `staleTime`과 한 값으로 묶여 있다. 캐시의 한계·함정은 `server-data.md` 익명 조회 절.
- **`hasSessionCookie()`** (`supabase-server`) — 이 요청에 세션이 있는지를 **네트워크 없이** 판정. 위 두 클라이언트를 고르는 데만 쓴다. ⚠ `getUser()`로 바꾸거나 판정을 **좁히지 말 것** — 사유는 같은 절.

## `@/entities/session`
- `useSessionStore` — zustand 세션 스토어. 셀렉터로 구독한다.
- `AuthProvider` — 세션 동기화의 마운트 지점. `QueryClientProvider` 안쪽에 둔다.
  로직은 `use-session-sync`(`onAuthStateChange` ↔ 스토어 + 유저 전환 시 캐시 리싱크)와
  `use-server-session-check`(로그인 시 1회 서버 검증)가 나눠 갖는다.
- **`useQueryScope(initialUserId)`** — 쿼리 키의 사용자와 `status`·`ownsPrefetch`(`server-data.md`). ⚠ `status === "loading" ? initialUserId : storeUserId`를 호출부가 다시 짜지 말 것.
- `AuthRequired` / `GuestOnly` — 클라이언트 라우트 가드. 렌더 분기만 갖고,
  **이동은 `use-auth-redirect`가 소유한다** — 로그인 후 목적지를 정하는 곳은 앱에서 거기 하나다.
- **`useLastAuthProvider()`** — 마지막으로 로그인에 성공한 소셜 프로바이더(로그인 화면의 "최근 사용" 배지). ⚠ 순수 리더가 아니라 **훅**을 노출한다 — 그대로 내보내면 호출부마다 "렌더 중에 부르면 하이드레이션이 깨진다"를 기억해야 하는데 그런 방어는 방어가 아니다(`useNextParam`과 같은 형태).
- **`markSignOutIntent()` / `clearSignOutIntent()`** — "사용자가 직접 로그아웃했다"는 1회성 신호. `features/sign-out`이 **`signOut()`을 부르기 전에** 찍고, 실패하면 버린다. 가드가 이걸 보고 목적지를 가른다(직접 로그아웃 → 이적시장 목록 / 세션 만료·비로그인 진입 → 로그인 화면 + `?next=`).
  ⚠ **로그아웃 후 이동을 호출부에서 하지 말 것** — 목적지는 가드가 소유하고 호출부는 신호만 남긴다(성공 콜백·`router.replace`가 왜 안 되는지는 `data-and-state.md` 로그아웃 절).
  ⚠ **신호는 전역이고 가드는 여럿이다** — 가드가 쓰지 않을 때도 읽어서 버리고, "이 화면에서 세션이 사라졌는가"를 함께 본다. 안 그러면 남은 신호를 다른 가드가 먹어 비로그인 사용자가 로그인 화면 대신 목록으로 되튕긴다.
- `toAuthErrorMessage` / `authErrorMessageFor` — supabase `AuthError` → 한국어. **`toDbErrorMessage`와 합치지 않는다**(데이터가 다르다).
  ⚠ `authErrorMessageFor`는 URL의 `error_code`를 받는다 — 표는 **자기 키만** 찾는다(`Object.hasOwn`). 그냥 인덱싱하면 `?error_code=__proto__`가 `Object.prototype`을 돌려줘 로그인 화면 렌더가 깨졌다. URL 값으로 객체 표를 찾는 자리를 새로 만들면 같은 판정을 쓴다.
  ⚠ 새 인증 흐름을 붙이면 **여기 커버리지부터 확인한다** — identity 코드를 빠뜨렸더니 "이미 다른 계정에 연결됨"처럼 재시도로 절대 안 풀리는 실패가 "잠시 후 다시 시도"로 접혔다.
- **`useLinkedIdentitiesQuery(userId)` / `identityKeys`** — 연결된 로그인 수단 조회. 조회는 여기, 쓰기(연결·해제)는 `features/link-identity`다(`entities/transfer` ↔ `features/watch-transfer`와 같은 분업). ⚠ 키를 **userId로 스코프**한다 — 계정 전환 시 이전 사용자의 목록이 노출되지 않게.

- **`useProviderDeparture(mutation)`** — 프로바이더(카카오·구글)로 떠나는 뮤테이션의 "떠나는 중" 표시와 재시작 차단. 그 뮤테이션은 `location.assign` 직후 성공으로 끝나 화면이 넘어가기 전에 `isPending`이 풀린다 — 표시와 가드를 `isPending`에 걸지 않는다. 뒤로 돌아오면(bfcache) 푼다. 로그인과 계정 연결이 함께 쓴다.
- **`useBrowsePath()`** — 로그인하지 않고 둘러볼 때의 목적지(보던 화면이 있으면 그리로). ⚠ `AuthRequired`로 감싼 화면을 늘리면 `lib/sign-in-destination`의 `browsePathFromSignIn` 판정에도 더한다 — 빠뜨리면 그 화면에서 온 "둘러보기"가 로그인 화면으로 되튕긴다. 로그인 뒤 목적지(`afterSignInPath`)는 로그인 화면 자신을 가리키는 `next`를 버린다.
- **`authErrorCodeNote(...codes)`** — 프로바이더가 돌려준 오류를 화면에 실을 때 영어 설명(`error_description`)은 싣지 않고 한국어 문구와 코드만 남긴다.

## `@/entities/profile`
- `useProfileQuery(userId)` / `profileKeys` — 닉네임·아바타 조회. 결과 타입 `MyProfile`의 `avatarPath`는 **경로**다(전체 URL이 아니다).
- ⚠ `MyProfile`·`ProfileRow`·`PROFILE_SELECT`·`buildProfile`은 배럴에 없다 — 슬라이스 밖 소비자가 0이다(서버가 필요하면 `model/types`·`api/mappers` 직접 경로).
- ⚠ **`userId`를 인자로 받는다.** 세션을 직접 읽지 않는 이유는 `entities`끼리 서로 import할 수 없기 때문이다 — 세션을 아는 **상위 레이어**(`views/profile`이 선례)가 `user?.id`를 넘긴다.
- ⚠ **`avatarUrl`은 여기 없다 → `@/shared/config`.** 작성자 아바타를 그리는 엔티티가 다시 생기면 entities끼리는 import할 수 없어서다(`OAUTH_PROVIDERS`와 같은 사정).
- ⚠ **profiles 컬럼을 다른 엔티티의 select에 임베딩하면 `features/update-profile`의 무효화 대상도 함께 늘려야 한다.** 프로필을 바꿔도 그 캐시는 저절로 갱신되지 않아 옛 값이 남는다.
- 서버에서는 배럴 대신 `model/types`·`api/keys`·`api/mappers`를 직접 import.

## `@/features/update-profile`
- `useUpdateNickname` / `validateNickname` / `NICKNAME_LIMIT` — 닉네임 변경과 그 검증. 검증은 **정규형**으로 재고(`normalizeNickname` → `lengthOverflow` → `isPlainNickname`) 뷰는 문구만 받는다.
- `useUpdateAvatar` / `ACCEPTED_IMAGE_TYPES` — 아바타 업로드(정사각 crop + webp 리사이즈는 슬라이스 내부 `resizeToAvatar` — WebP를 만들지 못하는 브라우저(iOS 사파리)에서는 JPEG로 다시 만든다. ⚠ `canvas.toBlob`에 준 형식을 믿지 않는다: 결과의 `blob.type`으로 `contentType`과 확장자를 정한다). ⚠ 받는 형식·원본 상한은 **기능마다 다르므로** 각 feature가 갖는다 — 이미지를 받는 기능이 또 생기면 리사이즈 메커니즘만 `shared`로 올리고 형식·상한은 각자 둔다(정사각 crop은 본문 사진에 쓰면 내용이 날아가 형태가 같지 않다).

## `@/entities/transfer`
- `useSeededDealListQuery({ userId, scopeStartIso, clubCode, sessionRestored, ownsPrefetch, initialDeals, initialDataUpdatedAt })` / `useTransferDealQuery({ dealId, userId, enabled, initialData, initialDataUpdatedAt })` / `useTransferReportsQuery({ dealId, enabled, initialData, initialDataUpdatedAt })` — 구단 하나가 걸린 딜 전부(구단 화면) · 딜 단건 · 상세 보도 타임라인. 인자 형태는 `useCommentListQuery`와 같다.
  ⚠ `initialData`를 넣으면 `initialDataUpdatedAt`(서버가 읽은 시각 → `serverToClientTime`)도 함께 넣는다 — 빼면 뒤로가기가 되살린 옛 서버 페이로드가 신선한 것으로 앉는다(`server-data.md`).
  ⚠ 목록은 서버가 본 사용자와 지금 사용자가 다르면 `initialData`가 아니라 관심 표시를 지운 사본(`withoutWatches`)을 `placeholderData`로 넘긴다(행마다 관심 표시가 붙는 목록이다). 구단 화면의 목록(`useSeededDealListQuery` — 키는 `transferKeys.clubDeals`)과 보드의 목록(`useBoardDealsQuery`)이 같은 규칙을 쓴다. 딜 단건은 개인화 값이 하나뿐이라 이 규칙 밖이다.
  ⚠ **목록·상세는 `userId`로 스코프된다**(관심 임베딩이 "내 행만"이라 응답 자체가 "나"에 종속된다). **타임라인은 스코프되지 않는다**("나"에 종속된 값이 없다).
- **보드의 조회**(`api/board-queries.ts`) — `useBoardDealsQuery`(지금 조건의 딜 목록 — `TRANSFER_BOARD_PAGE`건씩 이어 받는 무한 조회) · `useBoardStatsQuery`(구간 탭의 건수 — 구간 탭·정렬을 뺀 조건) · `useBoardClubsQuery`(구단 칩 재료 — 리그만 건다, "나"와 무관) · `useSpotlightDealsQuery`("지금 주목할 소식") · `useMyDealsQuery`("내 소식" — 내가 담은 딜 + 응원 구단이 걸린 딜) · `useWatchedDealsQuery`(내가 담은 딜 — 왼쪽 레일). 규약은 `board.md`의 "구간 탭과 목록" 절이 갖는다.
  ⚠ **조건(`TransferBoardFilter`)이 키에 들어간다** — 키에 싣는 문자열은 `boardFilterKey`·`boardStatsFilterKey`가 만들고, 서버 프리페치는 그 함수로 조건이 같은지 견준 뒤에만 초깃값이 된다(`server-data.md`).
  ⚠ 목록은 한 건 더 받아 "더 있는가"를 가린다(`boardPageHasMore`) — 화면에 싣는 것은 `boardPageDeals`가 자른 앞의 장이다. 장을 직접 세지 않는다.
  ⚠ 비로그인의 관심 필터·내 소식·내가 담은 딜은 요청을 보내지 않는다(정책상 늘 비거나 권한이 없다 — `data-and-state.md`).
  ⚠ `initialData`의 `undefined`(프리페치 안 함·실패)와 `[]`(받았는데 없다)는 다른 뜻이다.
- ⚠ **목록 딜의 최신 보도(`latestReport`)는 좁은 타입이다**(`TransferLatestReport` — 출처 표기·공신력·게시 시각·요지만). 목록은 딜마다 한 건씩 상한만큼 실려 컬럼 하나가 응답 전체에 곱해지므로, select(`LATEST_REPORT_COLUMNS`)와 타입이 목록이 그리는 필드만 갖는다. 링크·단계·이적료가 필요한 자리는 타임라인(`useTransferReportsQuery`)을 쓴다 — 목록에서 넓혀야 하면 select·행 타입·도메인 타입을 함께 넓힌다. ⚠ **요지(`gist`)는 목록이 그리는 딜에만 실린다**(`listShowsGist` — 결렬·부인 행). 나머지의 `null`은 "요지가 없다"가 아니다 — 목록에서 요지를 그리는 자리를 새로 만들면 그 판정부터 넓힌다.
- `transferKeys` — 쿼리 키. 목록 키는 `userId`·`scopeStartIso`(범위 시작 ISO, **분 단위로 내린 값**)를 함께 받는다. ⚠ **담은 값의 모양으로 가지가 갈린다** — `lists()` 아래는 딜 배열, `boardDealsAll()` 아래는 장으로 나뉜 딜이다. 관심 토글의 낙관적 갱신이 가지째 고치므로 다른 모양을 같은 가지에 두지 않는다. 관심 토글로 **구성원이 바뀌는** 캐시(관심 필터가 켜진 보드 · 내가 담은 딜 · 내 소식)는 접두어로 집을 수 있는 가지에 둔다(`mutations.md`).
- **`buildBoardDealsQuery` / `queryBoardStats` / `queryBoardClubs` / `querySpotlightDeals` / `buildMyDealsQuery` / `buildWatchedDealsQuery` / `buildClubDealsQuery` / `buildDealQuery` / `buildReportsQuery` / `buildRelatedDealsQuery`**(`api/list-query.ts` — 서버 안전) — 보드의 목록 한 장·구간 건수·구단 칩 재료·머리의 소식·내 소식·내가 담은 딜, 구단 하나가 걸린 딜·단건·타임라인·같은 구단의 다른 딜(상한 `RELATED_DEAL_LIMIT`) 조립의 단일 소스. 훅과 SSR 페이지가 **같은 함수**를 부른다 — 서버가 조건·정렬·상한·select를 다시 짜면 하이드레이션 직후 목록이 재배열된다. ⚠ 보드의 조건은 그 파일의 `boardQuery` 하나가 건다(목록·건수 공용) — 조건을 호출부에서 덧붙이지 않는다. ⚠ `query…`로 시작하는 것은 여러 장을 모아 **던지는** 함수다(서버 page는 `catch`에서 `unstable_rethrow` 뒤 접는다). ⚠ `buildMyDealsQuery`는 세션 클라이언트 전용이다 — 익명에는 응원 구단 표의 권한이 없다.
- `TRANSFER_BOARD_PAGE` / `TRANSFER_DEAL_LIMIT` — 보드가 한 번에 받는 딜 수 · 구단 화면이 한 번에 받는 딜 상한(`api/mappers.ts` — SSR과 공유해야 해서 `"use client"`가 아닌 파일에 있다). ⚠ 상한으로 **조용히 자르는** 목록은 화면이 잘림을 안내해야 한다 — 그 뒤 항목은 URL을 아는 사람 말고는 도달할 방법이 없다(이어 받는 목록은 끝에 닿았음을 적는다).
- **`headlineReports(reports, count)`** — 딜을 대표하는 보도(한국어 요약 있는 보도 중 최신 `count`건, 없으면 최신 `count`건). 상세 og description과 보드 판의 "최신 보도"가 함께 쓰고, 서버는 `api/mappers` 직접 경로로 가져간다. ⚠ 대표 문구를 고를 때 `reports[0]`을 직접 쓰지 말 것. ⚠ 목록(최신 보도 1건 임베딩)은 이 판정을 쓰지 않는다 — 행의 기자·등급과 요지가 같은 보도여야 한다.
- **보드 머리의 소식**(카드 `TRANSFER_SPOTLIGHT_LIMIT`장) — **"내 소식"**(`buildMyDealsQuery` — 내가 담은 딜 + 응원 구단이 걸린 딜, 최신 보도순. 결렬·부인도 싣는다: 담아 둔 딜이 깨진 것은 그 사람에게 소식이다)과 **"지금 주목할 소식"**(`querySpotlightDeals` — 창(`TRANSFER_SPOTLIGHT_WINDOW_MS`) 안에 보도가 나온 살아 있는 딜을 보도 많은 순으로, 모자라면 그 밖의 딜을 최신순으로 채운다 — 조용한 주에도 구역을 비우지 않는다). 보드는 내 딜이 하나라도 있으면 앞의 것을, 없으면(비로그인 포함) 뒤의 것을 그린다(`useTransferBoard`의 `spotlight` — 필터를 타지 않고, 필터가 걸린 보드에서는 조회도 열지 않는다). ⚠ 응원 구단이 걸리는 자리는 구단 필터와 같아야 한다(출발·행선지·임대 구단·관심 구단). ⚠ 창 시작은 `spotlightSinceIso(nowMs, …)`가 **시간 단위로 내린** 값이다 — 조회 조건이자 쿼리 키라 서버와 클라이언트가 같은 문자열을 써야 한다. ⚠ 카드는 요지를 그리지 않는다(`listShowsGist`가 싣지 않는다).
- **`FeeValue`** — 이적료 칸의 값. 금액이면 `€95M`(mono), 자유계약이 **확인된** 딜이면 `FA(자유 계약)`, 아니면 `미공개`(흐리게). 실제 이적료가 아닌 금액에는 성격을 작게 붙인다(`£86M 요구액` · 임대의 조항 금액은 `£42.5M 의무`) — 금액만 두면 그 값에 이적한 것으로 읽힌다. 칸의 제목이 성격을 말하는 자리(상세 카드 — **`feeKindLabel(deal.feeKind, deal.loanClause)`** — 조항 금액은 조항으로 옵션·의무를 가른다)만 `caption={false}`로 끈다. ⚠ 성격 라벨을 호출부가 다시 적지 말 것 — `Record<transfer_fee_kind, string>` 한 곳이 갖는다(`lib/fee.ts`). ⚠ **빈 이적료를 FA로 추정하지 않는다** — 판정은 `feeLabel`이 단독으로 갖고 근거는 파생기의 `is_free_agent`다(`api-and-db.md`). 이적료 칸을 새로 그릴 때 `formatFee(...) ?? "—"`를 직접 짜지 말 것.
- **`formatFee({amount, currency})`** — 이적료 표기(`€95M`). 백만 미만은 **천 단위**다(`£250K`) — 백만 단위 소수 1자리로 그리면 `0.25`·`0.3`이 둘 다 `0.3M`이 되고 그 차이가 `0.0M`이 된다. 변동폭(`FeeDelta`)·범위·계약 조건이 전부 이 함수를 지나므로 단위를 호출부가 따로 정하지 않는다. 서버(메타데이터·공유 카드)도 쓰는 순수 함수다. **`formatFeeRange(deal)`** 은 그 딜의 보도 이적료 최소–최대(`€58–95M`, 같으면 `null`, 두 끝의 단위가 다르면 끝마다 — `€500K–1.5M`). 백만 이상은 **저장된 정밀도 그대로**(소수 둘째 자리까지, 꼬리 0은 걷는다 — `€95M`·`€12.5M`·`€1.25M`)다. 자리수를 반올림해 줄이지 않는다 — 줄이면 서로 다른 금액이 같은 글자가 되어 범위 바의 양 끝·헤드라인 금액·범위·변동폭이 서로 다른 말을 한다(`1.25`·`1.3` → 둘 다 `1.3M`). ⚠ `min(prev,fee)–(fee+add)` 공식을 쓰지 않는다 — 하락 딜에서 `€58–58M`로 퇴화한다. 직전 보도 대비 변동폭은 `FeeDelta`가 그린다 — 통화 변환은 하지 않는다(파생기가 `prevFeeAmount`에 같은 통화 값만 넣는다).
- **`reporterName(report)`**(`lib/reporter.ts`) — 보도 주체의 한국어 표기(기자는 전체 이름 "벤 제이콥스", 매체는 매체명 "BBC"). 목록·타임라인이 **이것 하나**를 쓴다. 같은 출처의 보도를 묶을 때는 `groupReportsBySource(sorted, deal)`(`lib/sort.ts`)를 쓴다 — ⚠ 표기만으로 묶지 않는다(같은 표기를 등급이 다른 소스가 함께 쓴다 — 열쇠는 표기 + 등급이다) — 소스 등록용 영어 라벨을 화면에 따로 그리면 같은 기자가 화면마다 "Fabrizio Romano"·"파브리지오 로마노"로 갈린다. ⚠ **단일 소스는 `scripts/lib/transfer/reporters.json`** 이다(파이프라인이 TS를 못 읽어 JSON이 원본이다). 우선순위는 `bylines → sources → journalists → attributed_to 원문 → source_id`다. ⚠ **가십 칼럼이 인용한 신문의 보도(`attribution = 'cited'`)는 그보다 먼저 `cited` 표기(없으면 칼럼이 적은 원문 표기)다** — 소스가 BBC Sport 피드여도 BBC의 보도가 아니라서, 소스 표기로 떨어뜨리면 팀토크의 이적설이 "BBC"로 그려진다(운영 실측). 접는 규칙(`citedKey`)은 `reporter.ts` 하나가 갖는다.
- **`TRANSFER_LEAGUES`** — 리그 시트의 노출 순서(5대 리그). `TransferLeague` 유니온과 `as const satisfies` + 망라성 가드로 서로 대조한다 — DB `transfer_club.league`가 enum이 아니라 `text + check`라 생성 타입에서 못 뽑아 손으로 적었기 때문이다.
- **`dealHasClub(deal, code)` / `dealClubs(deal)` / `parseTransferStage(value)` / `parseTransferLeague(value)` / `parseTransferSort(value)` / `parseTransferClub(value)` / `parseTransferWatch(value)`** — 딜에 그 구단이 걸렸는가(출발·행선지·관심 구단·**지금 임대로 뛰는 구단** 어느 자리든 — 빌라에서 임대로 뛰는 선수의 제3구단 이적설은 빌라 팬의 일이다) · URL `?stage=`·`?league=`·`?sort=`·`?club=`·`?watch=` 해석. ⚠ 보드의 리그·구단 조건(서버 — `boardQuery`)과 구단 화면이 걸리는 자리는 같아야 한다 — 구단 칩을 리그 안의 딜에서 만들므로 갈리면 칩을 눌러도 딜이 나오지 않는다. 구단은 형식만 검사한다 — 소식이 없는 구단의 코드는 보드가 빈 상태로 말한다(`board.md`). ⚠ **모르는 구간·리그는 `null`(전체로 폴백), 모르는 정렬은 `latest`로 폴백** — 파라미터 오염이 404를 양산하면 안 된다(`board.md`의 필터 절). 링크를 만드는 곳과 URL을 해석하는 곳이 갈리면 조용히 어긋나므로 **역방향 판정을 호출부가 직접 짜지 말 것**. 보드는 뷰(`views/transfer-board`의 `useBoardFilters`)와 서버 page(`app/transfers/page.tsx`)가 **같은 파서**로 주소를 읽는다. 구단 화면(`app/transfers/club/[code]/page.tsx`)의 `[code]`도 같은 `parseTransferClub`으로 판정한다 — 같은 리소스는 라우트마다 같은 판정이다(`nextjs.md`).
- **`isSettledStage(stage)`** — 결과가 나온 딜(합의 완료·오피셜)인가. 성사 예측 카드의 `settled`가 이것을 본다(딜 상세·보드의 오른쪽 판). ⚠ DB의 `settled_at` CHECK·예측 트리거가 투표를 닫는 단계와 같은 판정이다 — `here_we_go`·`official`을 호출부가 각자 비교하지 않는다.
- **`groupDeals(deals)` / `sortDeals(deals, sort)`** — 정렬 → 구간 분류(구단 화면·날짜 화면의 구역 — 받은 딜 전부를 화면이 나누는 자리). `sortDeals`가 **먼저**다(안정 정렬 — 같은 값끼리는 서버가 준 순서를 유지한다). `groupDeals`는 **빈 구간을 뺀다**(보드의 구간 탭은 `GROUP_ORDER`·`GROUP_LABEL`을 직접 돌아 빈 구간도 0건으로 그린다). ⚠ 보드의 목록에는 쓰지 않는다 — 한 장씩 받는 목록을 화면에서 다시 정렬하면 다음 장이 올 때마다 행이 자리를 바꾼다.
- **`sortReports(reports, sort, deal)`** — 상세 보도 타임라인 정렬(`ReportSort`: `credibility` 공신력순 — 🎖️ > 🌕 … 🌑 > 등재되지 않은 출처, 같은 등급은 최신순 · `latest` 최신순). 등급은 배지와 같은 `credibilityOf`다(그래서 보도들이 붙은 딜을 함께 받는다) — 정렬과 배지가 다른 등급을 말하면 안 된다. 정렬은 쿼리 키에 넣지 않는다(댓글 정렬과 같은 이유).
- `GROUP_LABEL` / `GROUP_ORDER` — 보드 구간(오피셜·합의 완료·진행 중·루머·결렬·부인)의 라벨·고정 순서. 결렬(`collapsed`)과 부인(`denied`)은 같은 구간이고 뱃지·아이콘(⊗/⊘)이 가른다 — 판정은 `isDeadStage`와 `stage === "denied"` 둘뿐이다.
- **`CredibilityBadge`**(`ui/credibility-badge.tsx` — 배럴에 없다. 슬라이스 밖 소비자가 0이다). 등급 하나를 그리는 `CredibilityMark`만 배럴에 있다 — 읽는 법 시트(`GuideSheet` — 보드와 딜 상세가 함께 연다)가 범례를 뱃지와 같은 모양으로 그린다. 등급을 그리는 모양을 다른 곳에 다시 만들지 않는다 — 출처 공신력: 🎖️(오피셜에 육박하는 매체에만) 또는 🌑~🌕(그 밖의 매체와 기자 — 5단계). 등급의 단일 소스는 `scripts/lib/transfer/reporters.json`의 `credibility`다 — 매체는 **소스 id**로(같은 "BBC" 표기를 BBC Sport와 BBC 이적 가십이 함께 쓴다), 기자는 보도 주체 표기로 매긴다. 가십 칼럼이 인용한 신문의 보도(`cited`)는 소스 id보다 먼저 **`cited`의 등급(1~5, 🎖️ 없음)** 이다 — 칼럼 소스의 🎖️는 칼럼의 것이지 옮겨 적은 타블로이드의 것이 아니다. 등재되지 않은 출처는 그리지 않는다. ⚠ **등급은 딜에 따라 달라질 수 있다**(범위 등급 — 구단·리그마다 다른 등급, `default`는 범위 밖). 그래서 배지는 **보도와 그 보도가 붙은 딜을 함께 받는다**(`credibilityOf(report, deal)`) — 딜의 구단(출발·행선지·임대 중인 구단 — 관심 구단은 행선지가 없는 루머에서만)마다 구단 → 그 리그 → `default` 순으로 찾고 그중 가장 높은 등급을 쓴다. ⚠ 필터의 `dealClubs`(관심 구단 전부)를 쓰지 않는다 — "가장 높은 쪽"을 고르므로 관심 구단 하나가 행선지가 정해진 딜의 등급까지 끌어올린다. 배지·공신력순 정렬·보도 흐름·루머 열기가 모두 이 판정 하나다 — 딜 없이 등급을 고르는 자리를 만들지 않는다. ⚠ 🎖은 **U+FE0F를 붙여야** Windows에서 컬러로 그려진다(기본 표시가 글자다). ⚠ 이모지는 `aria-hidden`이고 뜻은 `sr-only` 글자가 진다 — 스크린리더는 이모지를 모양 이름("보름달")으로 읽는다. DB의 `tier`(1·2)는 수집기의 귀속 판정용이라 화면에 쓰지 않는다.
- **`GuideSheet`의 `lead`** — 여는 자리에서 궁금한 범례를 맨 앞에 세운다(딜 상세는 출처 공신력, 보드는 단계).
- **`isLikelyDestination(deal)`** — 행선지 자리를 "유력"이라 말할 수 있는가(살아 있는 루머의 관심 구단뿐). 목록 행과 상세 히어로가 함께 쓴다.
- **`dealClubs(deal)`** — 딜에 걸린 구단 전부. 리그·구단 필터와 구단 칩이 같은 자리를 보게 하는 단일 소스다(자리마다 뜻이 다른 `clubDealSide`는 대상이 아니다).
- **`addOnTerms(deal)`** — 옵션 줄의 판정(`null`이면 줄 없음 — 저장값이 비면 "없음"이 아니라 모르는 것이다). 이적료 카드와 `ContractTerms`가 함께 쓴다.
- **`newestReportId(reports)`** — 레일의 잉크 점이 찍힐 가장 최근 보도.
- **`routeLabels(deal, { full })` / `destinationClubs(deal)`** — 경로 두 칸의 글자와 행선지 자리의 구단들. 빈 칸의 문구(자유계약 출발 `FA` · 모르는 출발 `미확인` · 아직 정해지지 않은 행선지 `미정`)를 **여기 하나가** 정하고, 관심 구단이 여럿이면 앞 `ROUTE_CLUB_LIMIT`개를 `·`로 잇고 나머지를 `외 N`으로 센다(전부 이으면 목록 행이 세 줄로 부풀어 이적료 칸을 밀어냈다). 엠블럼은 슬라이스 내부의 `CrestStack`이 같은 수만큼 겹치고 나머지를 `+N`으로 접는다 — 이름과 엠블럼이 같은 구단을 가리켜야 한다. ⚠ **경로 카드(`DealRouteCard`)는 `CLUB_LIST_LIMIT`곳까지 적는다**(나머지는 `외 N곳`) — 폭을 이름에 전부 내줄 수 있는 자리라 `·`로 잇는 대신 **한 줄에 엠블럼 하나 + 정식명 하나**로 세운다. 넓은 화면의 상세 히어로는 가장 유력한 하나만 크게 그리고 `외 N곳`을 단다(그 밖의 구단은 곁 칸의 `SuitorList`가 적는다). 그 밖의 자리(목록 행·미니 카드·소식 카드)는 이 글자를 그대로 쓴다. `full`이면 정식명, 아니면 약칭.
- `DealRow` / `DealMiniCard` / `SpotlightCard` / `StatusBadge` / `FeeDelta` / `TransferCrest` — 목록 행 · 미니 카드(딜 상세의 같은 구단 딜) · 보드 머리의 소식 카드 · 상태 뱃지 · 변동폭 · 구단 엠블럼(`Crest`의 얇은 래퍼 — 코드로 경로를 조립하는 도메인 지식만 갖는다). ⚠ **`DealRow`는 md+에서 두 줄 행이고, `DealTable` 안에서만 그린다** — 칸(상태 · 엠블럼 쌍 · 이름/경로 · 이적료/변동 · 출처/시각·보도 수)의 폭·행 사이 디바이더·md+ 행 상자는 **`DealTable`(범위)이 한 번** 건다(행은 표지 `data-deal-row`만 단다 — 행마다 같은 클래스를 싣지 않는다). 열 폭의 리터럴은 `ui/deal-table.tsx` 한 곳뿐이고, 폭 구간으로 가르지 않는다(하한이 있는 비율 — 목록 폭이 화면 폭을 따라 단조롭게 늘지 않는다). **칸 배치도 범위가 건다** — 행은 칸 표지(`data-col`)와 모바일 묶음 표지(`data-g` — 범위가 묶음 안의 순서로 이적료·변동폭·상태 뱃지를 찾는다)만 달고 md+ 전용 클래스를 갖지 않는다. 열이나 묶음 안 순서를 바꾸면 `deal-table.tsx`를 함께 고친다. 모바일 묶음은 범위가 풀어 같은 요소를 칸에 놓는다(md+에만 그리는 것은 엠블럼 쌍·보도 수뿐이다). ⚠ **행은 값이 없는 칸을 비운다** — 이적료를 모르면 `미공개`를 적지 않고, 변동이 없으면 변동폭 줄이 없고, 보도 수는 둘부터 적는다(행의 대부분이 같은 빈 말로 차면 값이 있는 행이 묻힌다). 소식 카드도 같다. ⚠ **보드의 구간은 어느 폭에서든 같은 행이다** — 구간마다 카드 트랙과 행 목록을 섞지 않는다(가로 트랙은 머리의 소식 하나). ⚠ **머리가 상태를 말하는 목록은 `data-status-head`를 달고 그 머리에 상태 뱃지를 그린다**(보드의 구간·소구간 — `BoardSections`) — lg+에서 그 목록의 행은 상태 칸을 접는다. 둘은 함께 간다(표지만 달면 상태가 화면에서 사라진다). 머리가 상태가 아닌 것을 말하는 목록(구단 화면의 영입·방출)은 달지 않는다 — 행이 상태를 그린다. ⚠ 접는 폭(lg+)은 **보드의 구간 탭 줄이 스크롤 영역 위에 붙는 폭**과 같다(`GroupTabs`) — 긴 구간 한가운데에서 상태를 말하는 것이 그 줄이라, 한쪽을 바꾸면 다른 쪽도 바꾼다. ⚠ **표에서는 이름을 자르지 않는다** — 선수명·출발·행선지 약칭(`data-name`)은 md+에서 말줄임 대신 낱말 단위로 줄을 바꾸고, 경로 칸은 행선지 덩어리를 다음 줄로 넘긴다(약칭도 잘리면 어느 구단인지 알 수 없다 — `api-and-db.md`). 행선지가 여럿이면 표에서는 가장 유력한 하나 + `외 N곳`만 적고, 확실한 행선지가 없는 루머면 그 앞에 `유력`을 단다(`ClubRoute` — 그 밖의 구단은 판·상세의 관심 구단 목록이 적는다). ⚠ 보드가 그리는 항목 컴포넌트(`DealRow`·`SpotlightCard`)의 링크는 `data-deal-id`를 단다 — 2분할 폭에서 보드가 클릭을 위임으로 가로채는 표지다(`board.md` 2분할 절). ⚠ 그 항목 컴포넌트는 `memo`다(그래서 `"use client"`다 — `architecture.md`) — 보드는 행을 고를 때마다 다시 그려지므로 넘기는 값은 원시값이거나 목록 캐시의 같은 참조로 둔다. 링크는 `prefetch={false}`다(loading 경계 없는 동적 상세라 뷰포트 프리페치가 받아 오는 것이 거의 없고, 2분할 폭에서는 클릭이 선택으로 가로채진다). ⚠ `CrestStack`(엠블럼 겹치기)은 배럴에 없다 — 슬라이스 밖 소비자가 0이다. `TransferCrest`는 흰 바탕에서 윤곽이 사라지는 엠블럼을 좁은 화면에서 잉크 판 위에 그린다 — 그런 엠블럼이 더 생기면 그 파일의 `WHITE_CRESTS`에 적는다.
  ⚠ **엠블럼을 직접 `<img>`로 그리지 말 것** — 폴백이 두 갈래인데 둘 다 필요하다: 코드가 비었을 때와, **파일이 없어 404일 때**(새 구단이 생기면 반드시 겪는다). 메커니즘은 `@/shared/ui`의 `Crest`가 갖는다.
- **딜 상세와 보드의 오른쪽 판(`widgets/deal-panel`)이 함께 그리는 조각** — views와 widgets는 서로 import할 수 없어 여기 둔다. 데이터를 받아 그리기만 하고 features를 모른다(토글·예측은 호출부가 옆에 놓는다). 같은 내용을 새로 짜지 말고 이것을 쓴다.
  - `DealStatusLine` — 머리 첫 줄(상태 뱃지 · 형태 표지 · 업데이트 · 보도 수).
  - `DealInfoLine` — 정보줄(`영문 대문자 이름 · 포지션 · 출생연도 · 국기 국적`, 있는 항목만). `englishName={false}`는 영문 이름을 제목 옆에 따로 그리는 자리만.
  - `DealRouteCard` — FROM/TO 경로 카드(엠블럼 + 정식명 + 리그, 행선지 자리의 구단은 `CLUB_LIST_LIMIT`곳까지).
  - `ReportItem` — 보도 타임라인의 항목 하나(`<li>` — 부모는 `<ol>`). 레일의 잉크 점(`latest`)은 **가장 최근 보도** 하나에만. 접어 둔 항목은 조건부 렌더로 빼지 않고 `hidden`으로 가린다(색인 대상 화면 — 딜 상세의 타임라인이 같은 출처의 앞선 보도를 그렇게 접는다).
    `clock`이면 시각을 상대 표기 대신 한국 시각 시:분으로 그린다(날짜별 소식 — 날짜는 화면 제목이 말한다).
  - `FeeHighlight` — 금액의 성격 · 큰 금액 · 직전 보도 대비 · 보도 범위 바. 범위 바는 범위가 없거나 한 값이면 그리지 않는다.
  - `ContractTerms` — 이적료 성격 · 옵션 · 주급 · 계약 · 직전 보도 금액(`<dl>`). ⚠ 직전 보도는 **금액만**이다 — 그 보도의 시각은 딜에 없다. 제목까지 단 구역·상자로 감싸는 자리는 `hasContractTerms(deal)`로 빈 구역을 걷는다(대부분의 딜에 보도된 조건이 없다).
  - `SuitorList` — 행선지 + 관심 구단을 유력한 순으로. `CLUB_LIST_LIMIT`곳까지 적고 나머지는 `외 N곳`으로 센다(경로 카드와 같은 상한). ⚠ 비중(%)·막대를 그리지 않는다 — 저장된 것은 순서뿐이다.
  - `ReportFlowChart` — 보도 흐름(하루 보도 수, 믿을 만한 출처는 채운 막대 · 그 밖은 빈 막대, 기간 1주·3주·전체).
    "전체"가 그리는 날 수에 상한(`MAX_DAYS`)이 있고, 넘으면 **끝을 가장 최근 보도의 날로 당긴다**(기준 시각에 묶으면 오래 조용한 딜의 막대가 전부 빈다). 1주·3주는 "최근"이라 기준 시각에서 끝난다. 날짜는 한국 시각으로 묶는다(서버·클라이언트가 같은 날로 묶어야 한다 — `Date`의 지역 시각 메서드 금지).
    스크린리더에는 그림 전체를 `reportFlowSummary`의 한 문장으로 준다 — 기간 이름이 아니라 실제로 그린 날짜를 말한다("최근 3주 동안 …", "6월 2일부터 9월 30일까지 …"). 보도가 없는 날은 칸을 그리지 않는다(서버 HTML이 날 수만큼 무거워진다).
    ⚠ **보도별 단계·이적료를 그리지 않는다** — 공개된 `transfer_news.stage`·`fee_amount`는 규칙 판정이고 딜 단계는 비공개 LLM 판정이라 뱃지와 갈린다.
    출처 등급은 배지와 같은 `credibilityOf`·`isTopCredibility`다.
- ⚠ **한국어로는 "이적시장"·"딜"로 부른다.** URL(`/transfers`)·테이블(`transfer_deal`)·식별자(`transfer`)는 그대로 두고 화면·주석의 한국어만 통일한다.
- **`useTransferClubListQuery({ enabled, initialData, initialDataUpdatedAt })` / `useFollowedClubsQuery({ userId, enabled, initialData, initialDataUpdatedAt })`** — 5대 리그 구단 전부(정식명순, "나"와 무관) · 내 응원 구단(`userId`로 스코프 — 로그인해야만 성립해 비로그인이면 조회하지 않는다). 쓰기는 `features/follow-club`. ⚠ 보드는 응원 구단으로 구단 칩의 순서를 정하므로 **보드 page가 쿠키 세션으로 함께 읽어 `initialData`로 내린다** — 클라이언트에서만 받으면 하이드레이션 뒤에 칩이 자리를 바꾼다. 조립은 `buildClubListQuery`·`buildFollowedClubsQuery`(`api/list-query.ts`)가 갖고, 순서는 **`compareClubs`** 하나가 정한다(낙관적 갱신이 조회와 같은 순서로 끼워 넣어야 항목이 튀지 않는다). ⚠ `buildFollowedClubsQuery`는 유저 필터를 걸지 않는다 — SELECT 정책이 "내 행만"이다. anon에는 그 표의 grant가 없어 세션이 실린 클라이언트로만 부른다.
  구단 목록은 구단별 화면(`app/transfers/club/**`)이 익명으로 받아 `initialData`로 내린다("나"와 무관 — 키에 유저가 없다).
- **`searchTerm(typed)` / `searchPatterns(term)` / `clubMatchesSearch(club, term)`**(`lib/deal-search.ts`) — 이름 검색. 보드는 **서버가** 건다: 선수 이름(한국어·영문)과 딜에 걸린 구단(구단 필터와 같은 자리)의 이름 일부로 맞추고, `searchPatterns`가 접기 규칙(악센트·띄어쓰기·대소문자)과 치는 도중의 한글("가비"를 칠 때의 "갑")을 DB의 원문 이름에 거는 정규식으로 옮긴다. 화면 표기와 다른 구단 이름("아스널"·"인터 밀란")은 이 파일의 `CLUB_ALIASES`가 갖는다. ⚠ 친 글을 그대로 넘기지 말고 `searchTerm`으로 다듬는다 — 홑자모나 빈칸만 친 것은 검색이 아니다. ⚠ 정규식의 길이에 한도가 있다(`MAX_PATTERN_UNITS` — 조건이 주소에 실린다). 그 뒤의 글자는 견주지 않는다. 받아 둔 구단 목록을 이름으로 거를 때는 `clubMatchesSearch`를 쓴다 — 같은 별칭 표·한글 조합 규칙이다(구단 목록 화면·프로필의 구단 고르기).
- **`splitClubDeals(deals, code)` / `dealLeagueClubs(deal)`**(`lib/club-deals.ts`) — 구단 화면의 구역(영입 · 방출 · 임대로 뛰는 선수 — 빈 구역은 뺀다, 구역 안은 보드의 구간 순서 → 최신순)과 딜에 걸린 5대 리그 구단(딜 상세가 구단 화면으로 잇는 링크). ⚠ 구단이 걸리는 자리(출발·행선지·관심 구단·임대 구단)는 보드의 구단 필터(`dealHasClub`)와 **같고**, 결렬·부인된 딜은 싣지 않는다 — 판정은 `clubDealSide` 하나가 갖는다(사이트맵의 구단 lastModified도 이 판정으로 센다 — 화면에 없는 딜의 시각이 lastmod를 움직이지 않게). 구단 화면은 그 구단이 걸린 딜만 받아(`buildClubDealsQuery`) 이 함수로 구역을 가른다 — ⚠ 조회의 조건과 `clubDealSide`가 보는 자리가 **같아야** 한다(조건이 좁으면 딜이 조용히 빠진다). 서버(description)는 `lib/club-deals` 직접 경로로. 구역은 `deals`(건수로 세는 딜)와 `elsewhere`(이 구단이 노렸지만 다른 구단행이 정해진 딜 — 영입 구역만)를 갖는다. `elsewhere`를 `deals`에 섞지 않는다 — 단계순 정렬이 그 딜을 맨 위로 올려 이 구단이 데려온 선수로 읽힌다. `deals`가 빈 구역도 올 수 있다. 같은 파일의 `countClubDeals(deals)`(서버 직접 경로)는 구단 코드 → 구단 화면에 실리는 딜 수이고, 구단 목록이 소식 있는 구단을 앞에 세우는 데 쓴다.
- **`useTransferDayQuery({ dateKey, initialData, initialDataUpdatedAt })` / `useTransferDayListQuery({ startKey, initialData, initialDataUpdatedAt })`** — 하루의 소식(딜마다 묶은 그 날의 보도 + 소식이 있는 이전·다음 날)과 최근 날짜 목록. "나"와 무관한 공개 화면이라 키에 유저가 없고 관심 표시가 없다(`TransferDayDeal` — `isWatched`를 필드째 뺐다). 조립은 **`queryTransferDay`·`queryDaySummaries`**(`api/list-query.ts` — 서버 안전, 실패하면 PostgREST 에러를 그대로 던진다)가 갖고 훅과 SSR이 같은 함수를 부른다. 목록의 시작 날은 `daySummaryStartKey(nowMs)`(쿼리 키 — 서버가 정해 내린다). ⚠ 하루의 상한은 `TRANSFER_DAY_REPORT_LIMIT`(한 건 더 받아 잘림을 정확히 판정한다 — 화면이 잘림을 말한다). 그 값은 **응답 크기**가 정한다 — 보도마다 딜을 임베딩해 Data Cache의 항목 한도(2MB)를 넘으면 익명 요청마다 DB로 간다(사유는 그 상수 주석). ⚠ 날짜 목록은 보도 시각을 `max_rows` 크기 **페이지로 넘겨** 받는다 — 한 번에 받으면 성수기에 목록이 조용히 짧아진다. ⚠ 둘 다 `nowMs`보다 늦은 보도를 매퍼가 거른다(조건에 싣지 않는다 — 두 화면의 셈이 같아야 한다).
- **`groupDayEntries(entries)` / `DayEntry`** — 하루의 소식을 보드의 구간으로(딜의 **지금** 단계 — 그 날의 단계가 아니다) · 딜 하나(머리 + 그 날의 보도, `article` + h3 — 선수 이름이 상세 링크다).
- ⚠ **`STAGE_GROUP`·`isDeadStage`·`ClubRoute`·`WatchMark`는 배럴에 없다** — 슬라이스 밖 소비자가 0이라 올리지 않았다. `STAGE_STATUS`는 배럴에 있다 — 보드의 구간 머리(클라이언트)가 구간 안의 상태가 하나인지 본다. 딜 공유 카드(`opengraph-image`)는 배럴이 아니라 `lib/stage` 직접 경로로 쓴다. `check:conventions`는 상대 경로 소비를 현역으로 세어 이 유형을 잡지 못하므로 손으로 지킨다.
- **딜 형태(임대) — `lib/deal-form.ts`가 단일 소스다.** 형태(진전과 직교하는 축)를 상태 뱃지에 곱하지 않고 **글자 표지 하나**로 따로 그린다.
  - `DEAL_FORM`(`Record<형태, { mark, label, noun }>`) · **`dealFormMark(deal)`**(표지 `임대·의무` + 스크린리더 문구 — 완전 이적·모름은 `null`) ·
    `dealFormLabel(deal)`(상세의 "형태" 줄) · `dealNoun(form)`(제목의 "임대"/"이적") · **`loanNote(deal, { full })`**("빌라 임대 중" —
    출발 아래 한 줄. 임대 구단이 출발·행선지와 같으면 `null`) · **`clauseNote(deal)`**(조항 금액 아래 "조건이 맞으면 완전 이적") ·
    `isLoanForm(form)` · `parseTransferType(value)`(보드의 `?type=loan` — 조건은 서버가 건다).
  - **`DealFormMark`** — 표지 컴포넌트(6px 사각형 · 잉크 테두리 — 알약인 상태 뱃지와 모양으로 갈린다, 에메랄드 아님). `ClubRoute`가 출발 앞에,
    상세·판 머리가 뱃지 옆에, 읽는 법 시트가 범례로 그린다. 표지를 다른 곳에 다시 만들지 않는다.
  - ⚠ **형태를 모르는 딜(`form` null)을 완전 이적으로 짐작하지 않는다** — 표지를 그리지 않을 뿐 "완전 이적"이라 말하지 않는다.
  - ⚠ **출발(`fromClub`)은 늘 보유 구단이다** — 지금 임대로 뛰는 구단(`loanClub`)은 경로 밖 한 줄이다. 세 구단을 화살표로 이으면 연쇄 이적으로 읽힌다.
- **`dealMetaTitle(deal)` / `dealMetaDescription(deal, reports)` / `dealCardImage(dealId)` / `dealShareCard(deal, reports, images?)`**(`lib/deal-meta.ts` — 배럴에 없다. 서버 라우트(page·`opengraph-image`)만 쓴다) — 딜의 공유 제목·설명과 카드 이미지(`app/transfers/[id]/opengraph-image.tsx`의 주소·치수·대체 문구 — 그 파일도 치수·대체 문구를 `DEAL_CARD_SIZE`·`DEAL_CARD_ALT`에서 가져간다). 딜 상세와 보드의 `?deal=` 공유가 **같은 함수**를 쓴다 — 같은 딜이 어느 주소로 공유되든 같은 카드여야 한다(`seo.md` 딜 카드 절). ⚠ 딜 상세 자신은 `dealCardImage`를 쓰지 않는다(메타데이터의 `images`가 파일 컨벤션을 이긴다).
- 서버 소비자의 직접 경로 목록은 `architecture.md`가 갖는다(단일 소스는 `scripts/check-conventions.mjs`의 `DEEP_IMPORT_ALLOWED`).

## `@/entities/comment`
- `useCommentListQuery({ dealId, userId, enabled, initialData, initialDataUpdatedAt, placeholderData })` / `commentKeys` — 딜의 댓글(최신 `COMMENT_LIST_LIMIT`건, 화면에는 오래된 순). ⚠ **userId로 스코프된다**(내 표 `my_vote` 임베딩이 "내 행만"). 쓰기 뒤 무효화는 사용자 무관 prefix `commentKeys.deal(dealId)`로 잡고, 표의 낙관적 갱신은 **내 키**(`commentKeys.list(dealId, userId)`)만 고친다. ⚠ `initialDataUpdatedAt`에 서버가 읽은 시각을 넣는다(`server-data.md` 서버 프리페치 절). 서버가 **다른 사용자**로 그린 목록은 `initialData`가 아니라 내 표를 지운 `placeholderData`로 넘긴다(`withoutMyVotes`).
- **`buildCommentListQuery` / `buildCommentList`**(`api/list-query.ts`·`api/mappers.ts` — 서버 안전) — 조립(최신순 + 상한+1건)과 자르기·뒤집기의 단일 소스. 훅과 상세 SSR이 **같은 함수**를 부른다. ⚠ 한 건 더 받아 `truncated`를 **정확히** 판정한다 — 상한과 같은 수로 "잘렸다"고 하면 정확히 상한만큼인 딜에서 거짓말이다.
- **`buildCommentThreads(comments)`** — 평면 목록 → 깊이 1 스레드. ⚠ 부모가 잘려 나간 답글은 **버리지 않고 루트로 승격**한다.
- **`sortThreads(threads, sort)`** — 루트만 정렬(인기순 = 좋아요−싫어요, 동점은 최신 · 최신순). 답글은 작성순 그대로. ⚠ 인기순 점수에서 **이번에 누른 변화분**(`myVote − fetchedVote`)을 뺀다 — 누르는 순간 그 댓글이 손가락 밑에서 튀지 않게. 받아 올 때 이미 있던 내 표는 점수에 남는다(다시 열었을 때 순서가 바뀌지 않게). 정렬은 쿼리 키에 넣지 않는다.
- `CommentItem` — 댓글 한 개(`article`). 표·답글·삭제 줄(`actions`)과 답글 목록(`children`)은 **뷰가 조립해 넘긴다**(쓰기는 features다). `"use client"`가 없다.
- `COMMENT_LIST_LIMIT` — 목록 상한(서버 안전한 `api/mappers.ts`). 화면이 잘림을 안내한다.
- **`applyVote(list, commentId, next)`** — 목록에 목표 표를 입히는 계산(멱등). 표의 낙관적 갱신과 목록 조회(`applyPendingVotes` — 아직 끝나지 않은 표와 **그 조회가 시작된 뒤 커밋된 표**(`recordSettledVote`)를 덮는다)가 **같은 함수**를 쓴다. 표 뮤테이션 키는 `commentKeys.voteMutation(dealId)`.
- **`isPendingComment(comment)` · `buildPendingComment` · `withComment` · `settleComment`** — 등록 중인 댓글(임시 id는 음수)과 그것을 목록에 넣고 끝맺는 계산. 작성 훅의 낙관적 갱신과 목록 조회(`applyPendingWrites` — 등록 중인 댓글과 **그 조회가 시작된 뒤 등록된 댓글**(`recordSettledWrite`)을 다시 넣는다)가 같은 함수를 쓴다. ⚠ 등록 중인 댓글에는 표·답글·삭제를 걸지 않는다 — 댓글마다 컨트롤을 그리는 자리는 `isPendingComment`로 가른다. 작성 뮤테이션 키는 `commentKeys.writeMutation(dealId)`.
- **`refreshCommentLists(queryClient, dealId)`** — 쓰기(삭제) 뒤 목록을 다시 받을 때까지 기다린다(성공 토스트는 그 뒤 — 토스트와 목록 변경이 같은 순간). ⚠ 기다림에 **상한**(3초)이 있다 — 쓰기는 성공했는데 목록 조회가 계속 실패하면 재시도가 끝날 때까지 버튼 잠금·성공 토스트가 묶인다. ⚠ 이 리페치를 **되돌리며 취소**(`cancelQueries`)하는 호출부를 두지 않는다 — 취소되면 await가 받지도 않은 채 끝나 "등록했어요" 뒤 1초 넘게 새 댓글이 없다(실측). 겹친 리페치가 `cancelRefetch`로 새로 시작되는 것은 괜찮다(먼저 건 await가 새 조회에 얹힌다).
- 서버에서는 배럴 대신 `model/types`·`api/mappers`·`api/list-query`를 직접 import.

## `@/features/write-comment` · `delete-comment` · `vote-comment`
- **`commentLengthNotice(text)`** — 한도에 가까워지면(50자 전부터) 글자 수 표시를 준다. 입력칸이 길이를 다시 세지 않는다(`TextLimit`·`lengthOverflow`의 함정은 `@/shared/lib` 절).
- `useWriteComment(dealId)` / `validateComment` / `isReplyTargetMissing(error)` — 댓글·답글 작성과 검증(`hasVisibleChar` → `lengthOverflow`, 한도 `COMMENT_LIMIT` — 값은 `api-and-db.md`의 길이 한도 표). ⚠ **낙관적 업데이트다** — 누르는 순간 등록 중인 댓글을 목록에 그리고 응답으로 받은 댓글로 바꾼다(`mutations.md` 낙관적 업데이트 절). 훅이 돌려주는 `mutate`가 뮤테이션 변수(등록 중인 댓글)를 스스로 채우며, 작성자 표기는 `useProfileQuery`에서 얻는다. `isReplyTargetMissing`은 실패 사유가 "답글 대상이 지워졌다"(트리거의 P0001 문구)인지 판정한다 — 답글 칸이 같은 안내를 겹쳐 내지 않는 데만 쓰고, 문구는 마이그레이션과 글자 하나까지 같아야 한다. ⚠ **가드는 여기 없다** — 실패 시 입력창·답글 대상을 되돌리는 것은 화면의 상태라 `views/transfer-detail/model/use-comment-composer`가 조립한다.
- `useDeleteComment(dealId)` — 본인 댓글 hard delete. 0행이면 "이미 삭제된 댓글이에요."(실패해도 다시 받아 유령 행을 걷는다). 확인 다이얼로그·항목별 가드는 뷰 model(`use-comment-deletion`)이 갖는다. ⚠ 확인 문구의 답글 수는 **누르는 순간 목록을 다시 받아** 최신 캐시로 세고, 받는 동안에는 확인 버튼을 막는다(`Dialog`의 `confirmDisabled`) — 받기 전 문구로 확정하면 알리지 않은 남의 답글이 cascade로 지워진다.
- `useCommentVote(dealId, onSignInRequired)` / `CommentVoteButtons({ comment, vote })` — 좋아요·싫어요. **목록이 `useCommentVote`로 표 보내기를 한 벌 만들어**(안정된 참조 — 세션 3분기와 비로그인 안내 호출을 누르는 순간에 한다) 행마다 버튼에 내려보낸다. ⚠ 버튼마다 뮤테이션·세션 구독을 두지 않는다 — 댓글 수만큼 옵저버가 생기고 행 `memo`가 깨진다. 같은 tick 연타를 막는 "마지막으로 요청한 표" ref는 버튼(행)이 갖는다. 뮤테이션 훅(`useVoteComment`)은 배럴에 없다(`useCommentVote`가 유일한 호출부). 낙관적 갱신 + 같은 딜의 표를 `scope`로 직렬화 + "목표 표로 수렴"하는 요청 + 실패·0행만 줄 끝에서 한 번 재동기화(그때는 진행 중인 조회가 있어도 새로 받는다 — 표 때문에 조회를 취소하지는 않는다)(`mutations.md` 낙관적 업데이트 절). 가드도 `disabled`도 없다.
- ⚠ 세 슬라이스 모두 비로그인 안내를 직접 띄우지 않는다 — `onSignInRequired`로 올리고 **뷰가 `SignInDialog` 한 벌**을 문구만 바꿔 쓴다.

## `@/entities/prediction`
- `useDealPredictionQuery({ dealId, userId, enabled, initialData, initialDataUpdatedAt, placeholderData })` / `predictionKeys` — 한 딜의 성사 예측(회차별 집계 + 내 표). ⚠ **userId로 스코프된다**(내 표가 "내 행만"). 서버가 다른 사용자로 그린 예측은 `withoutMyPredictions` 사본을 `placeholderData`로 넘긴다(댓글과 같은 규약). 조립은 `buildTallyQuery`·`buildMyPredictionsQuery`·`buildDealPrediction`(서버 안전)이 갖는다. ⚠ **비로그인이면 내 표를 묻지 않는다** — `buildMyPredictionsQuery(…, signedIn)`이 요청 없이 빈 결과를 돌려준다(정책상 늘 빈 배열). 훅은 키의 `userId`로, SSR은 세션 쿠키 유무로 판정해 결과 모양이 갈리지 않는다.
- `useRankingQuery({ initialData, initialDataUpdatedAt })` / `useMyScoreQuery(userId, { initialData, initialDataUpdatedAt })` — 예측 랭킹 상위 `RANKING_LIMIT`줄과 한 사람의 점수(채점된 표가 없으면 `null`). ⚠ 점수의 `initialData`는 `null`(표 없음)과 `undefined`(프리페치 안 함)가 다르고, 서버가 본 사용자와 `userId`가 같을 때만 넘긴다(`views/ranking`). 점수·순위는 파생 스크립트가 매시 쓴다 — 화면은 읽기만 한다.
- **`RANKING_LIMIT`** — 랭킹이 보여 주는 줄 수. 화면이 "몇 명까지"를 말할 때 조회 한도와 같은 이 값을 쓴다.
- **`tallyOf` / `myPickOf` / `latestVotedRound` / `yesShare` / `applyPick`** — 집계 읽기와 낙관적 갱신이 **같은 계산**을 쓴다.
- `useMyPredictionsQuery(userId)` — 내가 고른 예측 목록(최근 순 · 딜 이름과 지금 단계). 프로필이 쓴다. ⚠ 맞았는지를 담지 않는다 — 채점은 파생 스크립트의 것이고(`api-and-db.md` 딜 성사 예측 절) 화면이 다시 계산하면 적중 수와 갈린다. 예측 훅이 고를 때마다 `predictionKeys.mineAll()`을 stale로 찍는다.
- **`recordSettledPick`** — 예측 훅의 `onSuccess`가 커밋된 표를 기억한다. 조회는 받은 결과에 아직 끝나지 않은 표와 **그 조회가 시작된 뒤 커밋된 표**를 다시 입힌다(`applyPendingPicks` — 슬라이스 내부, 댓글의 `applyPendingVotes`와 같은 장치). ⚠ 예측은 조회를 취소하지 않는다 — 데이터가 없는 첫 조회를 되돌리며 취소하면 카드가 데이터 없이 멈춘다. 비율은 표가 `MIN_VOTES_FOR_SHARE`(슬라이스 내부)보다 적으면 `null`이다 — 세 표 중 두 표를 "67%"로 그리면 팬 다수의 의견처럼 읽힌다.
- ⚠ 랭킹 select가 profiles를 임베딩한다 → `invalidateProfileConsumers`가 `predictionKeys.ranking()`·`scores()`를 함께 무효화한다.
- 서버에서는 배럴 대신 `model/types`·`api/mappers`·`api/list-query`를 직접 import.

## `@/features/predict-deal`
- `PredictionCard({ dealId, settled, prediction, error, onRetry, userId, nowMs, onSignInRequired, headingLevel, className })` — 딜 상세(와 보드의 오른쪽 판)의 성사 예측 카드. 제목 단계는 놓인 자리를 따른다 — 기본 `h2`, 판 안은 `h3`. 고르기 전에는 참여 수만, 고른 뒤(또는 결과가 나온 뒤)에 비율을 보여 준다(먼저 본 비율을 따라 고르면 예측이 아니라 쏠림이다). 결과가 나오면(`settled` — 합의 완료·오피셜) 버튼을 걷는다. 다음 창 일정이 없으면 그리지 않는다.
- ⚠ 훅(`usePredictDeal`·`usePredictionChoice`)은 배럴에 없다 — 카드가 유일한 호출부다. 낙관적 갱신 + 같은 딜의 요청을 `scope`로 한 줄 + "목표 표로 수렴"하는 요청 + 실패만 줄 끝에서 재동기화 + 조회 쪽 덮어 넣기(`useVoteComment`와 같은 형태). 가드는 없고 거두기도 없다(DB에 DELETE 경로가 없다 — `api-and-db.md` 딜 성사 예측 절).
- ⚠ 회차는 DB 트리거가 정한다 — 화면의 `predictionRound(nowMs)`는 그릴 자리와 낙관적 갱신의 자리를 고를 뿐이다.

## `@/features/follow-club`
- `useToggleClubFollow()` — 응원 구단 고르기·풀기(`mutate({ club, following, userId })`). 낙관적 갱신 + 요청을 `scope`로 한 줄 세우기 + 실패는 그 구단 하나만 되돌리기 + 줄 끝에서 한 번 재동기화(`mutations.md`). 가드도 `disabled`도 없고 성공 토스트도 없다 — 누른 줄의 체크가 곧 성공 표시다.
- ⚠ **`userId`를 호출부가 넘긴다** — 낙관적 갱신이 그 사용자의 캐시 하나만 건드리고, 실행하는 순간의 세션과 대조해 줄 서 있는 동안 바뀐 계정의 요청을 보내지 않는다.
- ⚠ RPC가 없다 — 카운터가 없어 지킬 불변조건이 `(user_id, club_code)` 기본키 하나뿐이다. 23505는 흡수한다(멱등).
- `ClubFollowButton({ club, initialFollowedClubs, initialUserId, serverNowMs, onSignInRequired, className })` — 구단 화면 머리의 토글 하나와 안내 한 줄. 세션 3분기와 "내 목록을 받기 전에는 누를 수 없다"를 버튼이 갖는다. 글자("응원 중")가 상태를 말하므로 `aria-pressed`를 달지 않는다.
- 여러 구단을 고르는 화면은 `views/profile`의 구단 시트이고, 고른 구단은 보드의 구단 칩 맨 앞에 놓인다(`views/transfer-board`).

## `@/features/watch-transfer`
- `WatchToggle({ dealId, watched, onSignInRequired })` — 상세 하단의 관심 토글 하나. 조회는 `@/entities/transfer`다.
- ⚠ **훅(`useToggleTransferWatch`)은 배럴에 없다** — 토글은 상세 하나뿐이라 슬라이스 밖 호출부가 0이다(목록 행의 관심 표시는 표시일 뿐 토글이 아니다 — `WatchMark`는 `entities/transfer` 내부에서만 쓰인다).
- ⚠ 세션 `status`를 **3분기**한다(`loading`을 비로그인과 같이 다루면 콜드 로드 직후 로그인 사용자가 안내를 본다).
- ⚠ **비로그인에게도 버튼을 그대로 연결한다** — 눌러야 로그인 안내가 뜬다. 안내는 **뷰가 소유한다**(`onSignInRequired` 콜백). 컨트롤을 죽이고 옆에 "로그인하고 …하기" 링크를 다는 형태로 되돌리지 말 것: 사용자가 실제로 누르는 것은 컨트롤이라 **눌러도 아무 반응이 없는 UI**가 된다.
- ⚠ **가드가 없다** — 낙관적 업데이트의 목적이 즉시 반응이고, 연타해도 행은 복합 PK 하나뿐이다. `disabled`도 두지 않는다.
- ⚠ RPC가 없다 — 카운터가 없어 지킬 불변조건이 `(user_id, deal_id)` 기본키 하나뿐이다(`api-and-db.md`).
- ⚠ 이미 담긴 딜을 다시 담으면 **23505를 성공으로 흡수한다**(멱등 — `api-and-db.md`의 "설명과 흡수" 표).

## `@/features/sign-in` · `sign-out` · `link-identity`
- `useOAuthSignIn` — 소셜 로그인 시작. ⚠ **`start()` 안에 중복 실행 가드가 있다** — `signInWithOAuth`는 호출마다 새 PKCE code_verifier를 덮어쓰므로 두 호출이 겹치면 돌아온 code를 교환할 수 없다(`mutations.md`). `hasPkceVerifier`(`@/features/sign-in/lib/pkce-verifier` 직접 경로 — 소비자가 서버뿐이라 배럴에 없다)는 복귀 화면이 교환 대기를 판정하는 데 쓴다.
- `useSignOut` — 로그아웃. ⚠ `scope: "local"`을 명시한다(기본값이 `global`이라 다른 기기까지 revoke된다). 이동은 가드가 한다(`markSignOutIntent`).
- `useLinkIdentity` / `useUnlinkIdentity` — 로그인 수단 연결·해제. ⚠ **맨 `mutate`를 내보내지 않는다** — 가드가 훅 안에 있고 `start`/`remove`만 노출해야 호출자가 가드를 복제할 필요가 없다. ⚠ 해제는 **boolean 전역 잠금**이다 — 지켜야 하는 것이 "목록이 0개가 되지 않는다"라 항목별 가드로는 못 지킨다(`mutations.md`).

## `@/shared/config`
- `ROUTES` — 경로 헬퍼. **경로 문자열 하드코딩 금지**(`"/transfers"` ❌ → `ROUTES.transferList`).
  ⚠ 구단별·날짜별 화면은 `ROUTES.transferClubs`(`/transfers/club`) · `ROUTES.transferClub(code)` · `ROUTES.transferDays`(`/transfers/daily`) · `ROUTES.transferDay(dateKey)`다 — 정적 세그먼트(`club`·`daily`)를 끼워 딜 상세(`/transfers/[id]`)와 같은 깊이에 슬러그를 두지 않는다. 서브헤더 화면이라 탭바가 없다(`activeTabHref`가 세지 않는다).
  ⚠ 서비스 소개·개인정보처리방침은 `ROUTES.about`(`/about`)·`ROUTES.privacy`(`/privacy`)다 — 조회 없는 정적 문서 화면(서브헤더 화면, 탭바 없음)이다. 개인정보처리방침은 **실제로 수집하는 항목만** 적는다 — 수집 항목·외부 서비스(위탁사)가 바뀌는 작업을 하면 그 문서(`views/privacy`)도 함께 고치고 시행일을 올린다.
  ⚠ 예측 랭킹은 `ROUTES.ranking`(`/ranking`)이다 — 탭이 아니라 서브헤더 화면이라 `activeTabHref`·`hasBottomBar`에 없다(데스크톱 상단 바의 내비에는 있다 — `activeNavHref`).
  ⚠ 이적시장은 **`ROUTES.transferList`**(`/transfers`) · `ROUTES.transfer(id)`(`/transfers/[id]`)다. 상세에는 탭바가 없다 — `activeTabHref`가 목록 경로만 센다.
  ⚠ `ROUTES.home`(`/`)은 화면이 아니라 이적시장으로의 리다이렉트다(`next.config.ts`의 `redirects`) — 링크 목적지로 쓰지 말고 실제 화면 경로를 쓴다.
- **`boardScopeStartIso(nowMs)`** — 보드 범위 시작(분 단위 ISO). 보드와 구단 화면의 쿼리 키·조회 조건이 이 값 하나를 본다 — page가 각자 내리지 않는다.
- **`LG_MEDIA_QUERY`** — `lg:`와 같은 단위의 미디어 쿼리 문자열. **`SHARED_DATA_TTL_SECONDS`** — 익명 Data Cache와 TanStack `staleTime`이 함께 쓰는 수명.
- **`trackedTransferWindow(nowMs)` / `transferWindowCountdown(nowMs)` / `boardScopeStartMs(nowMs)`**(`transfer-window.ts`) — 이적 창 일정. 창의 기간은 리그별 일정을 합친 것이다(개장 = 가장 먼저 여는 리그, 마감 = 가장 늦게 닫는 리그). `trackedTransferWindow`는 보드가 추적하는 창 — 직전 창이 **마감된 순간부터** 다음 창이다(예측 회차와 같은 창). ⚠ 다음 창이 공식 공표 전이면 이름만 있고 `opensAt`·`closesAt`이 `null`이다. `transferWindowCountdown`은 열리기 전이면 `개장까지`, 열려 있으면 `마감까지`(일정이 없으면 `null`), `boardScopeStartMs`는 **직전 창의 마감 시각**(보드에 실을 딜의 하한)이다. ⚠ **단일 소스는 `scripts/lib/transfer/windows.json`** 이다 — 딜 파생 스크립트(Node)가 이 TS를 import할 수 없어 JSON이 원본이고, 이 파일은 그 JSON을 그대로 읽는다. 판정은 `scripts/lib/transfer/windows.mjs`와 같아야 한다. **공식 공표된 일정만 사람이 적는다**(`transfer-pipeline.md`의 이적 창 항목).
- **`predictionRound(nowMs)` / `transferWindowByKey(key)`** — 예측의 회차(`closesAt > now`인 가장 이른 창 — 창 사이에는 다음 창, 일정이 없으면 `null`)와 키로 창 찾기. ⚠ 회차 판정은 DB 트리거(`transfer_deal_prediction_open`)와 **같은 규칙**이다 — 저장되는 회차는 DB가 정하고 화면은 그릴 자리를 고른다. DB 사본(`transfer_window`)은 파생 스크립트가 같은 JSON에서 맞춘다.
- **`isDealDetailPath(pathname)`** — 딜 상세 경로인가(토스트 위치와 공유 분석이 함께 쓴다).
- **`hasBottomBar(pathname)` / `activeTabHref(pathname)`** — 화면 아래에 고정 바(탭바 또는 딜 상세의 관심 토글 바)가 있는지와 활성인 탭. 탭바(`widgets`)는 `activeTabHref`를, 토스트(`shared/ui`)는 `hasBottomBar`를 본다. ⚠ 하단 고정 바를 새로 두는 화면이 생기면 `hasBottomBar`에 더한다 — 빠뜨리면 토스트가 그 바의 CTA를 덮는다. 딜 상세는 **경로 모양**(`/transfers/<십진수>`)으로 센다 — `/transfers/` 접두로 넓히면 같은 접두의 서브헤더 화면(구단별·날짜별)에서 토스트가 없는 바 자리만큼 떠서 뜬다. ⚠ 새 목록 경로가 생기면 여기부터 고친다 — 빠뜨리면 그 화면에서 **탭바가 사라지고 토스트가 탭바 자리로 내려간다.** 값이 유한하지 않은 경로(`/…/category/[slug]` 같은)가 생기면 정확 일치 배열이 아니라 접두 판정으로 둔다.
- **`activeNavHref(pathname)`** — 데스크톱 상단 바(`TopBar`)에서 활성인 내비 항목. 탭바 판정(`activeTabHref`)과 다르다 — 딜 상세(`/transfers/[id]`)도 "이적시장"이다(상세는 이적시장 안의 화면이고, 상단 바는 상세에서도 남는다). 내비 항목을 더하면 여기도 함께 고친다.
- ⚠ **`hasBottomBar`는 폭을 모른다.** 하단 고정 바는 `lg`(1024px)부터 없으므로(탭바는 상단 바로 올라가고 딜 상세의 하단 바도 숨는다) 폭 조건은 소비자가 클래스로 건다(`ToastViewport`의 `lg:` 위치). 경로 판정에 폭을 섞지 않는다 — 서버 렌더에는 폭이 없다.
- `signInWithNext(pathname)` / `withNext(path, next)` — 복귀 경로를 붙인 URL. 이 형태를 만드는 곳이 가드·`SignInDialog`·`AuthStatus`로 여럿이라 여기로 모았다. ⚠ **OAuth 복귀 파라미터(`code`·`error`·`error_code`·`error_description`·`state`)는 실을 때 걷는다**(`withoutAuthReturnParams` — 나머지 쿼리는 그대로). `next` 안에 감싸인 `code`는 분석의 `code` 걷어내기를 피해 가고, 로그인 뒤 끝난 복귀를 화면이 다시 읽는다. `safeNextPath`도 돌려줄 때 같은 함수로 한 번 더 걷는다 — 파라미터 목록을 호출부에 다시 적지 않는다. ⚠ 액션 컨트롤에서 이걸로 **직접 이동하지 않는다** — `SignInDialog`가 안내를 끼고 그 안에서 부른다(예외는 라벨이 "로그인"인 컨트롤).
- **`withoutAuthReturnParams(path)`** — 경로 + 쿼리에서 OAuth 복귀 파라미터만 걷는다(나머지 표기는 그대로). `withNext`·`safeNextPath`와 공유 주소(`widgets/sub-header`의 `shareUrl`)가 같은 판정을 쓴다 — 파라미터 목록을 호출부에 다시 적지 않는다.
- **`safeNextPath(next, origin)`** — `?next=` 값을 앱 내부 경로로만 통과시킨다. **직접 문자열 검사를 짜지 말 것** — `startsWith("/") && !startsWith("//")`로는 `/\evil.com`도 `/..//evil.com`도 못 막는다(둘 다 실제로 뚫렸다).
- **`OAUTH_PROVIDERS` / `OAUTH_PROVIDER_LABEL`** — 지원 소셜 프로바이더의 단일 소스. `supabase/config.toml`의 `[auth.external.*]`와 갈리면 안 된다. ⚠ `shared`에 있는 이유는 로그인(`features/sign-in`)과 계정 연결(`features/link-identity`)이 같은 목록을 써야 하는데 features끼리는 import할 수 없어서다.
- **`avatarUrl(path)` / `AVATAR_BUCKET`** — 아바타 **경로** → 공개 URL. ⚠ DB에는 전체 URL이 아니라 경로만 저장한다(호스트가 환경마다 다르다: 로컬 `127.0.0.1:64321` ↔ 원격 `*.supabase.co`). 조립은 이 함수 한 곳에서만. 버킷명 문자열도 여기서 가져다 쓴다(`features/update-profile`이 선례).
- **`publicStorageUrl(bucket, path)`**(`shared/config/storage.ts` — 배럴에 없다) — 공개 버킷 경로 → URL 조립의 **단일 소스**. 새 공개 버킷이 생기면 이 함수를 감싸는 버킷별 함수를 `shared/config`에 두고 그것을 배럴로 노출한다(`avatarUrl`이 선례). 호출부가 버킷 URL을 직접 조립하지 않는다.
- **`pageMetadata({ title, description, path })` / `NOT_FOUND_METADATA` / `NOT_FOUND_TITLE` / `OG_SITE` / `absoluteUrl(path)`** — 색인 대상 화면의 메타데이터 조립(공유 카드까지), 없는 리소스의 메타데이터·제목(404 화면과 같아야 한다), 사이트 공통 값, 그리고 앱 경로 → 절대 URL. ⚠ `openGraph`를 페이지마다 다시 짜지 말 것 — 하나를 빠뜨려도 빌드는 통과하고 공유 프리뷰에서만 드러난다. ⚠ `new URL(path, env.siteUrl)`을 호출부가 각자 짜지 말 것 — 사이트맵·`robots.txt`·`og:url` 셋이 **같은 URL**을 가리켜야 검색엔진·공유 플랫폼이 한 주소를 대표로 본다(canonical과도 같은 경로여야 한다).
- **`env`** — `NEXT_PUBLIC_*` 환경변수의 단일 소스(`supabaseUrl`·`supabaseAnonKey`·`siteUrl`·`googleSiteVerification`·`naverSiteVerification`·`gaId`·`kakaoJsKey`·`adsenseClient`·`adsenseSlots`·`contactEmail`·`crestVersion`). **`process.env`를 호출부에서 다시 읽지 말 것** — `proxy.ts`가 화면·훅과 같은 supabase 인스턴스를 봐야 세션 쿠키가 어긋나지 않는다.
  - `siteUrl`은 `og:image`를 절대 URL로 만드는 `metadataBase`(루트 layout)용이다. `NEXT_PUBLIC_SITE_URL` → Vercel 주소(운영 배포는 `VERCEL_PROJECT_PRODUCTION_URL`, 프리뷰는 `VERCEL_URL`) → `localhost:3000` 순으로 폴백한다. ⚠ 운영에서 `VERCEL_URL`로 떨어뜨리지 않는다 — 배포마다 바뀌는 주소라 canonical·사이트맵이 배포마다 다른 URL을 가리킨다.
  - `gaId`는 GA4 측정 ID다 — 형식(`G-…`)이 아니면 빈 값으로 접힌다(깨진 스크립트를 싣느니 측정을 끈다).
  - `contactEmail`은 운영자 연락처다 — 개인정보처리방침(보호책임자 연락처)과 서비스 소개(문의처)에 그대로 실린다. 법정 기재 사항이라 운영 빌드에는 반드시 채운다(비면 두 화면이 "준비 중"을 그린다).
  - `kakaoJsKey`는 카카오 **JavaScript 키**다(공유 버튼의 "카카오톡으로 공유") — 비어 있으면 그 항목을 그리지 않는다. ⚠ 소셜 로그인의 REST API 키와 다른 키이고, 카카오 개발자 콘솔에 등록한 사이트 도메인에서만 동작한다.
- **`TOKEN_COLORS`** — 디자인 토큰과 같은 값의 JS 색 상수. **CSS를 읽지 못하는 자리 전용**이다(딜 공유 카드 이미지 · 웹 앱 매니페스트 · 뷰포트의 `themeColor`). 화면 컴포넌트의 `style`에 쓰지 않는다. 단일 소스는 `globals.css`의 `@theme`이고 이건 그 사본이다 — 토큰 값을 바꾸면 함께 고친다.
- **`isSupabaseConfigured()`** — env가 채워졌는지. 값이 비어도 빌드는 성공해야 하므로 `env`는 throw하지 않는다 → **가드는 호출부의 책임**이고, 그 가드를 각자 짜지 말고 이걸 쓴다(`proxy.ts`가 선례).

## `@/shared/ui`
**현역(지금 화면이 실제로 쓰는 것)** — 새로 만들기 전 여기부터 확인:
`Button`·`buttonClassName`·`Icon`·`Skeleton`·`EmptyState`·`chipClassName`·`textLinkClassName`·`Dialog`·`SignInDialog`·`SignInLink`·`Sheet`·`SheetItem`·`ToastViewport`·`Pill`·`Avatar`·`Wordmark`·`TextField`·`StaleBanner`·`LinkPending`·`Crest`·`AdSlot`·`SiteInfoLinks`

**현재 미사용인 자산은 두지 않는다** — 호출부가 0인 export는 `pnpm check:conventions`가 막는다. 남겨야 할 이유가 있으면 사유와 함께 `scripts/check-conventions.mjs`의 `DOCUMENTED_UNUSED`에 적는다.

> ⚠ 이 목록은 **실사용 여부로만 판정한다** — 손으로 세지 말고 **`pnpm check:conventions`** 를 돌린다(호출부 0인 export를 전수로 뽑아 준다).
> **이 문서의 존재 이유가 "새로 만들기 전 확인"이라 목록이 틀리면 문서가 없느니만 못하다.** UI를 추가·제거하면 여기부터 고친다.

- **`Crest`** — 엠블럼류 이미지 + 하이드레이션 전 실패 감지 + 모노그램 폴백의 **공통 메커니즘**. `entities/transfer`의 `TransferCrest`가 이걸 감싼다(도메인 지식은 호출부가 `src`·`label`로 넘긴다). `"use client"` — 실패 감지가 `useEffect` + `onError`를 함께 쓴다. ⚠ `onError`만으로는 부족하다 — SSR HTML의 `<img>`는 **하이드레이션 전에** 실패할 수 있고 그러면 이벤트가 지나가 버린다(마운트 시 `complete && naturalWidth === 0`을 함께 확인하는 이유). `next/image`가 아니라 `<img>`다(`avatar.tsx`와 같은 판단 — 자산이 이미 목표 크기라 최적화 파이프라인이 줄 이득이 없다). ⚠ `Avatar`로 대신하지 말 것 — `rounded-full` + `object-cover`라 방패 모양 엠블럼의 모서리가 잘린다.
- **`AdSlot({ slot, className })`** — 애드센스 수동 광고 자리 하나("광고" 라벨 + 높이 예약 + 스크립트 로드). `slot`은 `env.adsenseSlots`의 값이고, 게시자 ID나 `slot`이 비면 아무것도 그리지 않는다. ⚠ 광고 스크립트를 직접 싣거나 `adsbygoogle.push`를 호출부가 다시 짜지 말 것 — 경로가 바뀔 때 새 요소를 만드는 것과 이중 요청 방어가 이 컴포넌트에 있다. 둘 곳·두지 않을 곳은 `seo.md` 광고 절.
- **`SiteInfoLinks`** — 사이트 정보 링크(서비스 소개 · 개인정보처리방침). 사이트 공통 푸터가 없어 화면마다 둔다 — 끝이 있는 화면은 자기 스크롤 영역 끝에(프로필 · 두 문서 화면), **끝없이 이어 받는 보드는 목록 위에**(머리의 링크 줄 · 넓은 화면의 창 이름 줄 · 왼쪽 레일 — `dense`는 한 줄에 다른 링크와 나란히 서는 자리용이다). 로그인 화면은 처리 고지 한 줄이 대신한다. ⚠ 개인정보처리방침은 **비로그인도 닿는 자리**에서 링크해야 한다(개인정보 보호법 제30조 · 애드센스 심사) — 보드에서 걷어내려면 비로그인이 닿는 다른 자리를 먼저 만든다.
- **`buttonClassName` / `Button`의 `size="sm"`** — 겉 높이가 44px에 못 미쳐 `hit-area`로 누르는 영역을 넓힌다(`position: relative`를 함께 준다). ⚠ sm 버튼에 `absolute`·`sticky` 같은 다른 position 유틸이나 `after:*`를 얹지 않는다 — 위치는 감싸는 요소에 준다. 위아래로 6px쯤 넓어지므로 세로로 붙여 쌓지 않는다.
- **`LinkPending({ className })`** — 누른 링크가 다음 화면을 기다리는 동안 그 링크를 덮는 옅은 면(`useLinkStatus`). **`<Link>`(또는 `BoardLink`)의 자식으로 두고 링크에 `relative`를 준다.** 화면을 옮기는 링크는 이것을 단다 — 느린 망에서는 누른 뒤 응답까지 화면이 그대로라 여러 번 누르게 된다. 어두운 바탕(탭바)에서는 `className`으로 색을 바꾼다. ⚠ `"use client"`다 — 서버에서 그리는 링크(문서 화면·`SiteInfoLinks`)에 넣어도 되지만(렌더는 합법), 링크 자체를 클라이언트로 만들 이유는 되지 않는다.
- **`EmptyState`의 `onRetry`** — Promise를 돌려주는 핸들러를 넘긴다(`onRetry={() => refetch()}`). 다시 받는 동안 버튼이 `다시 시도 중…`으로 바뀌고 다시 눌리지 않는다 — TanStack은 재조회 중에도 `error`를 유지해 화면이 오류 그대로라, 표시가 없으면 눌렸는지 알 수 없다. ⚠ `() => { refetch(); }`처럼 Promise를 버리면 표시가 짧게 깜빡이고 만다. `StaleBanner`의 `onRetry`도 같다. 화면의 제목이 이 컴포넌트의 제목뿐인 자리(404·오류 화면)는 `titleAs="h1"`을 준다 — 같은 문장의 `sr-only` h1을 따로 두면 두 번 읽힌다.
- **`TextField`** — 글자가 768px 미만에서 16px이다. ⚠ **입력칸(`input`·`textarea`)을 새로 만들 때도 16px 아래로 내리지 않는다** — iOS 사파리가 포커스 때 화면을 확대하고 자판을 내려도 되돌리지 않는다(`styling.md`). `autoComplete`·`enterKeyHint` 같은 입력 속성은 그대로 넘긴다.
- `chipClassName(selected, className?)` — 칩의 클래스만. 겉 33px에 누르는 영역은 `hit-area`로 44px다. **`rounded-sm`(6px)** 이다 — 칩이라고 알약이 아니다(`styling.md`). 이동이면 링크(`<Link>`, 이적 보드 필터는 `BoardLink`)에, 선택이면 `button`에 이 클래스를 입힌다(앵커 안에 `button`을 넣지 않는다). 분리 사유는 `Button`↔`buttonClassName`과 같다.
- `Dialog` / `Sheet`(+`SheetItem`) — 확인 대화상자 / 하단 시트. 포커스 가둠은 `@/shared/lib`의 `useFocusTrap`. 안드로이드의 뒤로 가기는 둘 다 닫고 아래 화면은 남는다(`useBackDismiss` — `Dialog`는 취소로 친다).
  - `Sheet`는 화면 하단에 붙는 **edge-to-edge** 시트다(`styling.md`). "닫기" 행을 두지 않는다. 넓은 프레임(768px~)에서는 하단 가운데 최대폭 패널이 된다(`Dialog`도 가운데 최대폭 카드).
  - ⚠ 그래버는 `button aria-label="닫기"`다 — 터치 스크린리더·키보드의 유일한 탈출구라 `div`로 되돌리지 말 것(사유는 `styling.md` 바텀시트 절).
  - ⚠ 진입·퇴장 애니메이션은 **바깥 요소**, 드래그 오프셋은 **안쪽 래퍼**가 갖는다. 한 요소에 겹치면 CSS animation이 캐스케이드에서 inline style을 이겨 드래그가 통째로 무시된다. 새 오버레이에 드래그를 붙일 때 같은 함정을 밟지 말 것.
  - ⚠ 시트 위에 시트를 겹치지 않는다 — `useFocusTrap`이 이중이 되어 Escape·Tab 가둠이 둘이 되고 `aria-modal` 노드도 둘이 된다. 한 시트의 **children만 바꾼다**(한 상태로 `"none" | "menu" | …`를 갖는다).
  - ⚠ 시트 안 스크롤 영역은 `overscroll-contain`이고, 오버레이가 열린 동안에는 문서의 스크롤과 당김을 끈다(`globals.css`의 `html:has([aria-modal="true"])`) — 안 그러면 스크림 뒤의 화면이 손가락을 따라 굴러가고, 시트 안 목록을 당길 때 당겨서 새로 고침이 걸린다. **오버레이를 새로 만들면 `aria-modal="true"`를 단다** — 그 규칙이 이 속성을 듣는다.
  - ⚠ **항목·확인 버튼이 주소를 바꾸면 `dismissOverlaysThen`으로 감싼다**(`@/shared/lib` — 사유는 그 항목). 닫기만 하는 동작은 감쌀 것이 없다.
- **`SignInDialog`** — "로그인이 필요해요" 안내. **로그인이 필요한 액션을 비로그인이 눌렀을 때 `router.push(signInWithNext(...))`로 곧바로 화면을 갈아치우지 않는다** — 무엇 때문에 화면을 잃는지 모른 채 이동하게 되고, 되돌아올 길도 없다. 문구는 `action`(`"관심 목록에 담으려면"`처럼 **`~하려면`으로 끝나는 구절**) 하나만 받고 나머지 문장은 컴포넌트가 갖는다.
  - ⚠ **예외는 대놓고 "로그인"이라고 쓰인 컨트롤이다** — `AuthStatus`·`TopBar`의 로그인 버튼은 목적지가 라벨에 적혀 있어 한 단계 더 묻는 것이 방해다. 곧바로 보낸다(`SignInLink`).
  - 기본 복귀 경로(`next` 미지정)는 **쿼리까지 포함한** 지금 주소다 — 이적 보드의 필터·고른 딜은 주소에만 있다. 주소는 누르는 순간에 읽는다.
  - ⚠ **화면을 떠나는 동작에는 `next`를 준다**(프로필 탭 → `/profile`). 기본값(지금 화면)으로 두면 로그인하고 돌아와서 그 동작을 처음부터 다시 눌러야 한다.
  - ⚠ **열림 상태는 호출부가 갖고, 렌더 자리는 프레임 직속이다.** 액션 컴포넌트마다 두면 목록에서는 항목 수만큼 생기고, `Dialog`(`fixed`)는 `transform`·`backdrop-filter`가 걸린 조상 안에서 그 조상을 기준으로 뜬다 → 액션 컴포넌트(`WatchToggle`)는 `onSignInRequired` 콜백만 올리고 **뷰가 한 벌** 렌더한다. 한 화면의 여러 액션은 **문구만 다른 한 벌**을 공유한다.
  - ⚠ **앵커는 앵커로 남긴다.** 크롤 가능한 링크(프로필 탭)는 `<Link>`를 유지하고 `onClick`에서 비로그인일 때만 `preventDefault`한다 — 그 앵커가 크롤러의 발견 경로이고 `robots.txt`가 아무것도 막지 않는 근거다(`seo.md`).
  - ⚠ 세션 `status`는 **3분기**한다 — `loading`에 가로채면 복원 중인 로그인 사용자가 안내를 본다.
- **`SignInLink`** — 라벨이 "로그인"인 링크(`AuthStatus`·`TopBar`). 로그인 후 **쿼리까지 포함한** 지금 주소로 돌아온다. ⚠ `href`는 경로만 싣고(서버 HTML과 같게) 쿼리는 클릭 순간에 `location.search`로 더한다 — href에 쿼리를 넣으려고 `useSearchParams`를 쓰면 프리렌더가 CSR로 떨어지고, 렌더 중 `location`을 읽으면 하이드레이션이 갈린다. ⚠ 그 보정은 일반 클릭만이 아니라 **브라우저가 href를 그대로 쓰는 모든 길**(수정 키 클릭·가운데 클릭 = `auxclick`·우클릭 복사·hover)에서, **쿼리 유무와 무관하게** 한다 — React는 prop이 같으면 DOM 속성을 되돌리지 않아 한 번 고친 href가 남는다. 로그인 링크를 새로 그릴 때 `signInWithNext(pathname)` 링크를 직접 짜지 말 것.
- `StaleBanner` — 리페치 실패를 **데이터를 유지한 채** 알리는 배너. ⚠ 호출부의 조건은 반드시 `error && data`다 — `error`를 데이터 렌더보다 먼저 보면 네트워크가 잠깐 끊겨도 읽고 있던 목록이 통째로 사라진다(`data-and-state.md`). 목적격 조사(을/를)는 컴포넌트가 받침으로 판정하므로 **명사만** 넘긴다. 뜨는 순간 같은 문구를 토스트로도 한 번 알린다(배너는 목록 맨 위라 아래를 읽던 사용자에게 보이지 않는다) — 호출부가 따로 토스트를 띄우지 않는다.
- `ToastViewport` — 루트(`AppProviders`)에 **하나만** 둔다. 발행 API(`useToast`)는 `@/shared/lib`에 있다.
  - ⚠ **앱의 유일한 라이브 리전이다.** 문구가 없어도 언마운트하지 않는다(리전과 내용이 함께 마운트되면 발화가 불안정하다) — `if (!message) return null`로 되돌리지 말 것. 화면마다 `role="status"`를 새로 만들지 않는 이유는 `code-quality.md`에.
  - 긴 문구는 줄을 바꾸고(낱말 단위) 길이에 맞춰 더 오래 떠 있는다. 자판이 올라와 있으면 그 위로 올라가고, 그 자리에 지금 쓰는 칸이 걸려 있으면 칸 위로 비킨다(`visualViewport` — 자판 바로 위는 대개 쓰던 칸의 자리다) — 호출부가 문구를 줄이거나 위치를 손대지 않는다.
- ⚠ `Link` 안에 `Button`을 넣지 않는다(`<a>` 안의 `<button>`). 버튼형 링크는 `buttonClassName({...})`을 `Link`의 className에 준다.

## `@/widgets`
- **`TopBar`** — 데스크톱 상단 바(워드마크 · 내비 · 로그인/프로필 링크). 루트 layout이 프레임의 첫 자식으로 렌더하고 **`lg`(1024px)부터만 보인다** — 그 폭에서 `AppBar`·`BottomTabBar`를 대신한다(둘은 `lg:hidden`).
  - ⚠ **높이는 `calc(56px + env(safe-area-inset-top))`이다**(내용 줄 56px + 위 safe-area — 보통 브라우저에서는 0) — 이적 보드의 sticky 판·레일이 `100dvh`에서 같은 식을 빼고 잡는다. 바꾸면 그쪽도 함께 바꾼다(딜 상세의 곁 칸은 스크롤 영역 높이(`100cqh`)를 재서 이 식과 무관하다).
  - ⚠ **모든 폭에서 마운트되고 CSS로만 숨는다** → 조회 훅(`useProfileQuery` 등)을 부르지 않는다(부르면 바가 보이지 않는 모바일에서도 요청이 나간다). 세션 스토어만 본다.
  - ⚠ 그 폭에서 **유일한 `banner` 랜드마크**다 — 그래서 `SubHeader`는 `<header>`가 아니라 `<div>`다(둘 다 프레임 직속이라 banner가 둘이 된다).
  - ⚠ 로그인 화면(`/sign-in`)에서는 그리지 않는다 — 인증 화면은 목적 하나만 드러낸다(`AuthShell`).
  - 활성 내비는 **잉크 밑줄**이다(에메랄드 자리 표 밖). 판정은 `activeNavHref`(`@/shared/config`).
  - 비로그인의 로그인 링크는 `AuthStatus`와 같은 `SignInLink`다(라벨이 "로그인"이라 곧바로 이동한다).
- `AppBar` — 목록 화면 상단(워드마크 + `leading` 슬롯). `lg`부터 숨는다(`TopBar`가 대신한다).
- `BottomTabBar` — 하단 탭바. **`backdrop-blur`가 허용된 유일한 요소**다(`styling.md`). 그림자는 얹지 않는다(`styling.md` 그림자 예외 절). 화면 바닥에 `fixed`로 뜨는 가운데 최대폭 알약이고, `lg`부터 숨는다(`TopBar`의 내비가 대신한다).
  - ⚠ 탭바를 렌더하는 화면은 본문 하단을 탭바 몫만큼 비우는데, 그 여백도 `lg`에서 걷는다(`TabScrollArea`가 선례).
  - 탭 목록은 이적시장(`ROUTES.transferList`, 아이콘 `ArrowLeftRight`)·프로필 순이다.
  - ⚠ **로그인해야 열리는 탭을 추가하면 `signInAction` 문구를 함께 적는다.** 그 값이 있는 탭만 비로그인의 이동을 가로채 `SignInDialog`를 띄운다 — 앵커는 그대로 두고 `preventDefault`만 한다. 빠뜨리면 그 탭은 안내 없이 이동했다가 `AuthRequired`에 막혀 로그인 화면으로 떨궈진다.
  - ⚠ 그 다이얼로그는 `<nav>`의 **형제**여야 한다. 탭바의 `backdrop-filter`가 자기 안의 `Dialog`(`fixed`)에게 컨테이닝 블록이 되어, 안에 두면 알약 한가운데에 뜬다.
  - **지금 화면의 탭을 다시 누르면 맨 위로 굴린다**(`scrollScreenToTop`). 주소가 탭의 주소 그대로면 이동은 막고, 필터가 걸린 보드처럼 주소가 다르면 이동도 그대로 한다. 탭에는 `LinkPending`이 달려 있다 — 탭을 더할 때 `relative`와 함께 유지한다.
  - **아래로 굴리는 동안 숨고, 조금이라도 위로 굴리면 다시 보인다**(위젯 안의 `useHideOnScrollDown` — 함정은 그 파일 주석). ⚠ 숨길 때 화면 밖으로 밀어내지 않는다 — 제자리에서 흐려진다(밖으로 나간 탭에 포커스가 가면 브라우저가 그것을 보이려고 화면을 굴린다). 숨은 동안 바는 `data-tab-bar="hidden"`을 단다 — **탭바 위에 띄우는 것**(`InstallBanner`)은 그 표지를 듣고 함께 숨는다.
- `SubHeader` — 상세 화면 상단(뒤로가기 + 공유). 공유는 카카오 키(`env.kakaoJsKey`)가 있으면 시트(카카오톡 · 링크 복사 · OS 공유 시트가 있으면 "다른 앱으로")를 열고, 없으면 곧바로 OS 공유(없으면 복사)로 간다. 화면 이름을 누르면 맨 위로 굴린다(`scrollScreenToTop` — 버튼으로 만들지 않는다. 터치의 지름길일 뿐이라 화면 이름이 버튼으로 읽히면 뜻을 알 수 없다). OS 공유에 싣는 제목은 헤더의 화면 이름이 아니라 **문서 제목**(`document.title`)이다 — 받는 사람이 보는 글자다.
  - ⚠ **공유하는 주소에는 UTM을 붙인다**(`model/share-url`의 `shareUrl` — `utm_medium=share` + 경로별 `utm_source`) — GA4가 공유로 들어온 방문을 채널로 센다. 이미 붙은 UTM·OAuth 복귀 파라미터는 걷고 다시 붙인다. 공유 주소를 만드는 자리가 새로 생기면 이 함수를 쓴다.
    `utm_medium`의 값은 배럴의 **`SHARE_UTM_MEDIUM`** 이 갖는다 — 딜 상세의 공유 담기 안내(`useShareWelcome`)가 같은 값으로 공유 방문을 알아본다. 문자열 `"share"`를 따로 적지 않는다.
  - ⚠ **화면 안의 자리만 뜻하는 쿼리는 공유 주소에서 걷는다**(딜 상세의 `?tab=` — `share-url.ts`의 `IN_SCREEN_KEYS`). 무엇을 보여 줄지 고르는 쿼리(보드 필터·구단 화면의 `?side=`)는 남긴다. 화면 안 상태를 주소에 새로 실으면 어느 쪽인지 정해 그 목록에 적는다.
  - ⚠ 카카오 SDK는 **시트를 열 때 미리 받는다**(`model/kakao-share`의 `preloadKakao` — 버전·SRI 고정). 누른 뒤에 받으면 데스크톱의 공유 창이 팝업 차단에 걸린다. 버전을 올리면 무결성 해시도 함께 바꾼다.
  - ⚠ 시트는 도구 줄의 **형제**로 렌더한다 — 도구 줄이 `sticky`라 안에 두면 시트의 기준이 그 줄이 된다.
- `TabScrollArea` — 목록 화면의 본문(`<main>` 제공 + 스크롤 복원). 스스로 스크롤하는 것은 `lg`부터다.
- `InstallBanner` · `InstallGuideSheet` — 홈 화면에 추가 안내와 iOS 방법 시트. 안내는 흐름에 끼우지 않고 탭바 위에 `fixed`로 띄운다.
- `AuthShell` — 인증 화면의 공통 껍데기.
- `AuthStatus` — **비로그인일 때의 로그인 링크**만 그린다(로그인 상태에서는 `null`). ⚠ 라벨이 "로그인"이라 `SignInDialog`를 거치지 않고 곧바로 이동한다 — 목적지가 라벨에 적혀 있어 한 단계 더 묻는 것이 방해다.
  ⚠ 계정 관련 동작(닉네임 표시·로그아웃)을 여기 되넣지 않는다 — 프로필 화면과 두 곳으로 갈린다. 프로필 진입은 하단 탭바(`lg`부터는 `TopBar`)가 상시 제공하고, **로그아웃은 `views/profile`이 단독으로 갖는다.**
- **`SubScrollArea` / `RestoringSubScrollArea`**(`@/widgets/sub-header`) — 서브헤더 화면의 본문(`<main>` — 스스로 스크롤하는 것은 `lg`부터다). 항목을 눌렀다 돌아오는 목록은 복원 변형을 쓴다. ⚠ 목차 앵커가 있는 문서 화면에는 복원을 켜지 않는다.
- `DealPanel({ deal, userId, nowMs, active, onSignInRequired })` — 넓은 화면의 이적 보드에서 고른 딜을 오른쪽에 펼치는 판. 부모 높이를 채우고 본문은 스스로 스크롤(스크롤바를 숨기지 않는다), 아래에 "전체 화면" 링크와 관심 토글을 고정한다.
  - 상세로 가는 링크("전체 보기"·"전체 화면")는 `prefetch={false}`다 — 보드 행(`DealRow`)과 같은 사유(loading 경계 없는 동적 상세라 뷰포트 프리페치가 받아 오는 것이 없다).
  - `deal`은 **보드 목록 캐시의 딜**이다 — 관심 토글의 낙관적 갱신이 목록 캐시를 고치므로 판이 곧바로 따라온다. 판이 딜을 다시 받지 않는다.
  - **보드가 판을 늘 렌더한다(SSR 포함 — 좁은 화면은 CSS로 숨긴다).** 그래서 판의 머리(뱃지·이름·정보줄·경로·이적료·계약·관심 구단)는 `deal`만으로 그리고, 렌더 중에 창 폭·미디어 쿼리·시계를 읽지 않는다 — 시각은 `nowMs` prop뿐이다. 판에 무엇을 더하든 서버 HTML과 첫 클라이언트 렌더가 같아야 한다.
  - 판 안의 조회(보도 타임라인·성사 예측)는 프리페치 없는 **클라이언트 조회**이고, **`active`가 참인 채 같은 딜에 잠깐 머문 뒤에만** 연다(`DWELL_MS` — 판 옆 `useDwell`). `active`는 "판이 실제로 보이는가"(2분할 폭)다 — 거짓이면 조회가 하나도 나가지 않는다. 머무는 시간은 목록을 키보드로 훑을 때 지나가는 딜마다 조회가 쌓이지 않게 하는 장치다. 열리기 전에는 Skeleton이고, 받아 둔 캐시가 있으면 기다리지 않고 그린다. ⚠ 판에 조회를 더하면 같은 `enabled`에 묶는다.
  - 판 안 제목은 판 제목(h2) 아래 단계(h3)다 — 제목을 갖는 조각을 넣으면 단계를 맞춘다(`PredictionCard`의 `headingLevel`).
  - ⚠ 로그인 안내를 판 안에 그리지 않는다 — `onSignInRequired`로 올리고 보드 뷰가 `SignInDialog` 한 벌을 연다(판마다 두면 판 수만큼 생긴다).
  - 판의 에메랄드는 관심 토글 하나다 — 다른 CTA를 더하면 잉크로 둔다.
