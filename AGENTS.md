<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## Project conventions

아래는 이 프로젝트에서 확립한 코딩 컨벤션이다. 코드 작성 전 관련 토픽을 따른다.

@docs/conventions/architecture.md
@docs/conventions/nextjs.md
@docs/conventions/data-and-state.md
@docs/conventions/styling.md
@docs/conventions/code-quality.md

아래 문서는 **작업 성격에 따라 그때 읽는다.** `@import`한 문서는 매 세션 통째로 컨텍스트에 실리므로(나눠도 줄지 않는다) 늘 필요한 원칙만 위에 싣는다. Claude Code에서는 `.claude/rules/`가 해당 파일을 열 때 읽을 문서를 다시 알려 준다 — 문서를 더하거나 옮기면 그 규칙의 `paths`도 함께 고친다.

- **`docs/conventions/server-data.md`** — 서버 page의 조회(`app/**/page.tsx`)·익명 캐시·프리페치(`initialData`)·쿼리 키의 사용자 스코프를 만지기 전에 읽는다.
- **`docs/conventions/seo.md`** — 메타데이터·OG 이미지·`sitemap.ts`·`robots.ts`·분석 이벤트(`track`)·광고·매니페스트를 만지기 전에 읽는다.
- **`docs/conventions/board.md`** — 이적 보드(`src/views/transfer-board`)·딜 판(`src/widgets/deal-panel`)과 목록의 필터 주소를 만지기 전에 읽는다.
- **`docs/conventions/mutations.md`** — 쓰기 훅(`src/features/**`)이나 그것을 조립하는 화면의 `model/`을 만지기 전에 읽는다. 무효화·중복 제출 가드·낙관적 업데이트의 규약이다.
- **`docs/conventions/reuse.md`** — 새 유틸·훅·컴포넌트를 만들거나 `shared`·`entities`·`features`·`widgets`의 배럴을 건드리기 전에 읽는다. 이미 있는 헬퍼의 목록과 각 헬퍼의 함정이 거기 있다 — 읽지 않고 만들면 같은 로직이 두 벌 생긴다.
- **`docs/conventions/api-and-db.md`** — 마이그레이션·RLS·`security definer` 함수·`entities/*/api`의 조회 조립·`supabase/tests`·supabase 클라이언트 호출을 만지기 전에 읽는다. 쓰기 경로·정책·컬럼 권한·길이 한도의 규약과 테이블별 계약이 거기 있다.
- **이적 파이프라인**(`scripts/sync-transfer-news.mjs` · `scripts/lib/transfer/**` · `scripts/test-transfer-*.mjs` · `scripts/eval-transfer.mjs` · `scripts/bench-transfer-judge.mjs`)을 만지기 전에는 **`docs/conventions/transfer-pipeline.md`를 읽는다.** 그 규칙은 앱 작업에 쓰이지 않는다 — 앱이 읽는 파생 데이터의 계약은 `api-and-db.md`에 있다.

### 하네스 — 작업을 마치기 전에 반드시 통과시킨다

코드를 고쳤으면 "끝났다"고 말하기 전에, 그리고 푸시하기 전에 아래를 직접 돌린다. `main`에 바로 푸시하므로 CI(`.github/workflows/ci.yml`)는 막아 주지 않고 **올라간 뒤에** 실패를 알린다.

| 언제 | 명령 |
|---|---|
| 항상 | `pnpm check:conventions`(레이어·배럴·스타일 예외·문서 경로) |
| 항상 | `pnpm exec next typegen && pnpm exec tsc --noEmit` |
| 항상 | `pnpm lint --max-warnings 0` |
| 항상 | `pnpm test:transfer` |
| 마이그레이션·RLS·함수 권한을 고쳤을 때 | `bash supabase/tests/run-rls.sh`(로컬 Supabase 필요 — CI가 돌리지 않는다) |
| 라우트·메타데이터·렌더 방식(`○`/`ƒ`)·`next.config.ts`를 고쳤을 때 | `pnpm build`(CI가 돌리지 않는다) |

- **실패를 우회하지 않는다.** 예외 목록에 더하거나 린트를 끄거나 테스트를 지워서 통과시키지 않는다 — 예외가 정당하면 그 사유를 해당 규약 문서와 목록에 함께 적는다.
- **돌리지 않은 검사는 돌리지 않았다고 보고한다.** 화면을 고쳤는데 브라우저로 보지 않았으면 그것도 말한다.
- CI의 검사를 더하거나 빼면 이 표도 함께 고친다.

아래는 위 검사가 다 잡아 주지 못하고, 어기면 조용히 사고가 난다. 상세와 근거는 괄호의 문서가 갖는다.

- **실제 차단은 RLS와 함수 권한이 한다** — 화면에서 막는 것은 안내다(`api-and-db.md`).
- **`proxy.ts`의 세션 갱신을 없애지 않고, 거기에 라우트 가드를 되돌리지 않는다**(`nextjs.md`).
- **`staleTimes.dynamic`·`cacheComponents`를 켜지 않는다** — 이전 세션의 화면이 새거나 렌더 모델이 통째로 바뀐다(`server-data.md`).
- **사용자별 값을 익명 캐시(`createSupabaseAnonClient`)에 싣지 않는다**(`server-data.md`).
- **요청 API(`cookies()` 등)를 감싼 `catch`는 `unstable_rethrow`를 먼저 부른다** — 빠뜨리면 조용히 정적 프리렌더된다(`server-data.md`).
- **로그인 필수 화면의 `robots: { index: false }`를 지우지 않는다** — 유일한 색인 차단이다(`seo.md`).
- **분석 이벤트에 사람을 가리키는 값·사용자가 쓴 글을 싣지 않는다**(`seo.md`).
- **렌더 중에 시계를 읽지 않는다** — SSR 화면은 서버 시각을 인자로 흘려보낸다(`data-and-state.md`).
- **쓰기는 진행 중에 다시 실행하지 않는다 — 낙관적 업데이트여도 조기 반환한다.** 가드는 동기여야 한다(`disabled`는 막지 못한다 — `mutations.md`).

사용자의 승인이 필요한 것:

- **커밋·푸시는 사용자가 요청할 때만 한다.** 그때는 브랜치를 파지 않고 `main`에 바로 한다.
- **원격 Supabase 반영과 운영 데이터 재판정(`--remote` + `--rejudge` 계열)은 매번 승인을 받는다.** 로컬에서 유료 API를 부르는 검증은 예상 비용이 한 번에 1달러를 넘으면 먼저 묻는다.

### 규약 문서의 "목록"은 손으로 세지 않는다

위 문서들은 원칙만이 아니라 **목록**을 담고 있다(예외 화이트리스트 · 재사용 헬퍼 · 현역 UI · deep import 허용 경로). 목록은 코드가 움직이면 조용히 틀려진다 — 손으로 세면 반드시 갈린다.

→ 목록은 검사가 코드와 대조한다: **DB(RLS·권한·`security definer`)는 `run-rls.sh`**, **프론트(레이어·배럴·스타일 화이트리스트)는 `check:conventions`**. 목록만 고쳤어도 돌린다.

### 규약 문서는 규칙만 담는다 — 수정 이력은 커밋이 갖는다

이 문서들의 모든 문장은 **"지금부터 무엇을 하라"** 에 복무해야 한다. 무엇을 언제 지웠고 어떤 목록이 틀렸었는지는 읽는 사람의 판단을 돕지 않는다.

- **사고 사례는 남긴다 — 단 그것이 "코드·시스템의 실패"일 때만.**
  "`startsWith("/")`는 `/\evil.com`을 통과시킨다"는 독자가 **반복할 수 있는 실패**라 규칙의 근거다.
  "이 표에 3건이 잘못 올라와 있었다"는 **문서를 잘못 썼던 이야기**라 근거가 아니다.
- **판정법: 그 문장을 지웠을 때 규칙이 약해지는가.** 약해지지 않으면 이력이다.
- **사라진 심볼·파일을 규칙의 주어로 삼지 않는다.** 독자가 열어볼 수 없는 이름에 규칙을 묶으면 규칙째 죽는다. 경로의 실재 여부는 `check:conventions`가 대조한다(`doc-dead-path`).
- **개수를 적지 않는다.** "예외 4곳"·"전량 8개"는 행을 더하는 순간 거짓이 된다 → "아래 표가 전부다"로 쓴다. 개수 **자체가 규칙의 내용**인 경우만 예외다(예: "화이트리스트 중 definer는 몇 개"처럼 개수를 빼면 문장이 성립하지 않는 자리). ⚠ 그런 자리는 **값이 바뀌면 인용하는 쪽까지 함께 고친다** — 예외를 쓰는 순간 두 문서가 한 숫자로 묶인다.
- **일회성 상태 스냅샷을 규칙 자리에 두지 않는다.** "지금은 X 하나뿐"·"아직 라우트가 없다"는 코드가 움직이면 조용히 거짓이 된다. 그 상태에 걸린 주의사항이 있다면 **조건문 규칙으로** 쓴다("이 링크를 없애려면 대체 진입점을 먼저 만든다").
- **이력의 행선지**: 왜 이렇게 됐는지는 **커밋 메시지**, 코드 한 지점의 사연은 **그 자리의 주석**, 큰 스냅샷은 **`docs/legacy/`**(작성일을 박는다).

## React·Next 성능 (Vercel 스킬)

React·Next 컴포넌트·데이터패칭·번들·렌더링·성능 작업을 작성/리뷰할 때는 `react-best-practices` 스킬(`.claude/skills/react-best-practices/`, Vercel 공식 70규칙)을 참조한다. 내부 FSD 슬라이스 배럴은 `architecture.md`의 배럴 규칙이 우선한다(`bundle-barrel-imports`는 서드파티 라이브러리 대상).

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
