#!/usr/bin/env node
/**
 * 규약 문서의 "목록"이 조용히 썩는 것을 막는 검사.
 *
 * 원칙(FSD 단방향·배럴 공개 API·알약/그림자 예외)은 사람이 읽고 지키지만,
 * **목록**은 코드가 움직이면 자동으로 틀려진다. 실제로 세 번 되돌아 고쳤고
 * 그중 한 번은 보안 표면 목록이 3건 거짓이었다.
 *
 * 그래서 `supabase/tests/run-rls.sh`가 DB에 대해 하는 일을 프론트 규약에 대해 한다 —
 * **양방향으로** 본다. ① 목록에 없는 새 위반 ② 목록에는 있는데 실제로는 사라진 항목.
 * ②를 안 보면 검사가 죽은 채로 로그만 깨끗해진다.
 *
 * 판정은 이 파일이 **단독으로 소유**한다(`parsePostId`·`lengthOverflow`와 같은 이유).
 * 규약 문서의 표는 설명이고, 진짜 목록은 아래 상수들이다.
 */

import { readdirSync, readFileSync, statSync, existsSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const p = (...xs) => join(ROOT, ...xs);
const rel = (abs) => relative(ROOT, abs).split(sep).join("/");

// ─────────────────────────────────────────────────────────────
// 목록 (= 규약 문서의 표가 설명하는 그 목록. 여기가 단일 소스다)
// ─────────────────────────────────────────────────────────────

/** 배럴을 거치지 않아도 되는 경로. 서버 소비자(또는 서버 렌더 여지를 남기는 모듈)의 탈출구다. */
const DEEP_IMPORT_ALLOWED = new Set([
  "@/shared/api/supabase-server",
  // 익명 서버 클라이언트 — Data Cache가 서버 전용이라 supabase-server와 같은 취급이다
  "@/shared/api/supabase-anon",
  // 프리페치 결과 접기 — 서버 page들이 같은 판정(`[]` ≠ 실패)·같은 로그로 접는다
  "@/shared/api/prefetch",
  "@/shared/lib/cn",
  "@/shared/lib/format",
  "@/shared/lib/post-id",
  "@/shared/lib/text",
  // 쿼리 키 조각 — `api/keys.ts`는 서버 소비자라 "use client"를 담은 배럴을 거칠 수 없다
  "@/shared/lib/query-scope",
  // searchParams 첫 값 — 서버 page들이 같은 판정으로 읽는다
  "@/shared/lib/search-params",
  // 한국 시각 날짜 키 — 날짜별 소식 page(404 판정)·조립(`list-query`·`mappers`, 서버 안전)이 화면과 같은 하루 경계로 자른다
  "@/shared/lib/date-key",
  "@/entities/transfer/api/list-query",
  // 딜 상세 SSR이 예측(집계·내 표)을 클라이언트 훅과 같은 조립으로 미리 받는다
  "@/entities/prediction/api/list-query",
  // 댓글 조립 — 상세 SSR이 클라이언트 훅과 같은 select·정렬·상한으로 댓글을 프리페치한다
  "@/entities/comment/api/list-query",
  // 단계 → 상태 뱃지 톤·라벨 — 상세 SSR이 화면과 같은 매핑으로 상태 문구를 그린다
  "@/entities/transfer/lib/stage",
  // 경로 문구·선수 표시명 — 상세 SSR의 og description·`<title>`이 화면과 같은 말을 한다
  "@/entities/transfer/lib/route-label",
  "@/entities/transfer/lib/player-name",
  // 이적료 표기·성격 라벨 — 딜 공유 카드(opengraph-image)가 상세의 이적료 카드와 같은 판정으로 그린다
  "@/entities/transfer/lib/fee",
  // 딜의 공유 제목·설명·카드 이미지 — 상세와 보드의 `?deal=` 공유가 같은 카드를 낸다
  "@/entities/transfer/lib/deal-meta",
  // 딜 형태(임대) 표지·임대 중 문구 — 딜 공유 카드(opengraph-image)가 화면의 형태 표지와 같은 글자로 그린다
  "@/entities/transfer/lib/deal-form",
  // 구단 코드 형식 판정 — 구단 page가 보드의 `?club=`과 같은 판정으로 404를 가른다
  "@/entities/transfer/lib/league",
  // 구단의 영입·방출 구역 — 구단 page의 description이 화면과 같은 구역·건수를 말한다
  "@/entities/transfer/lib/club-deals",
  "@/features/sign-in/lib/pkce-verifier",
]);
/** `@/entities/<slice>/...` 형태로 모든 엔티티에 공통 허용되는 서버 안전 경로 */
const DEEP_IMPORT_ALLOWED_ENTITY_SUFFIX = ["model/types", "api/mappers"];


/**
 * 배럴이 공개하지만 **아직 호출부가 없는** export. "잊고 안 지운 것"과 구분하기 위해
 * 하나하나 사유를 적는다. ⚠ 양방향으로 검사한다 — 여기 없는데 미사용이면 실패,
 * 여기 있는데 현역이 돼도 실패한다(그래야 목록이 죽지 않는다).
 */
const DOCUMENTED_UNUSED = new Map([
  // 호출부 없이 남길 export가 생기면 [이름, 사유]로 여기 적는다.
]);

/**
 * Route Handler 금지의 **예외 목록**. 사유를 하나하나 적는다.
 *
 * 금지의 근거는 "중간 검증층 없이 RLS가 방어선"인데(`api-and-db.md`), 아래 경로는
 * 데이터 접근이 아니라 **외부 API를 서버 비밀로 부르는 자리**라 그 근거가 닿지 않는다.
 *
 * ⚠ **양방향으로 본다** — 목록에 없는 route.ts가 나타나면 실패하고, 목록에 있는데 파일이
 *   사라져도 실패한다(그래야 목록이 죽지 않는다). 다른 화이트리스트와 같은 장치다.
 */
const ROUTE_HANDLER_ALLOWED = new Map([]);

/**
 * `useSearchParams` 금지의 **예외 목록**. 사유를 하나하나 적는다.
 *
 * 금지의 근거는 "정적 프리렌더가 Suspense 경계까지 CSR로 떨어져 서버 HTML이 빈 껍데기가 된다"인데,
 * 아래 파일은 **동적 라우트(`ƒ`)에서만** 쓰이고 Suspense로 감싸지 않는다. 동적 라우트에서는 서버 첫 렌더에서도
 * 값이 있고, 라우트가 정적이 되면 Suspense가 없어 **빌드가 실패한다**(Next 16 문서) — 조용히 망가질 길이 없다.
 *
 * ⚠ **양방향으로 본다** — 목록 밖에서 쓰면 실패하고, 목록에 있는데 그 파일이 더는 쓰지 않아도 실패한다.
 */
const SEARCH_PARAMS_ALLOWED = new Map([
  [
    "src/views/transfer-board/model/use-board-filters.ts",
    "이적 보드 필터는 화면 안에서 주소만 바꾼다(`history.pushState`). Next가 직접 한 이동(탭바의 목록 링크)까지 " +
      "따라가려면 Next 라우터의 주소를 읽어야 하고, 그 통로가 이 훅뿐이다. `/transfers`는 쿠키를 읽는 동적 라우트다. " +
      "목록·상세 2분할의 고른 딜(`?deal=`)도 같은 이유로 같은 훅이 읽는다(주소를 읽는 자리를 하나로 둔다)",
  ],
  [
    "src/views/transfer-club/model/use-club-side.ts",
    "구단 화면의 고른 구역(`?side=`)은 화면 안에서 주소만 바꾼다(`replaceAddress`). 딜을 열었다 돌아오면 Next가 되살린 " +
      "페이로드의 prop은 처음 들어올 때의 값이라, 지금 주소를 읽어야 보던 구역이 남는다. `/transfers/club/[code]`는 쿠키를 읽는 동적 라우트다",
  ],
  [
    "src/views/transfer-detail/model/use-detail-tab.ts",
    "딜 상세의 탭(`?tab=`)은 화면 안에서 주소만 바꾼다(`replaceAddress`). 서버 prop으로 받으면 뒤로 가기가 옛 페이로드를 " +
      "되살려 주소와 탭이 갈린다. `/transfers/[id]`는 쿠키를 읽는 동적 라우트이고 Suspense로 감싸지 않는다",
  ],
]);

/**
 * `history.replaceState`를 **직접 부르는** 자리. 그 밖의 파일은 `replaceAddress`(`@/shared/lib`)를 쓴다.
 *
 * 안드로이드에서는 열린 시트·찾기·답글 칸이 뒤로 가기용 기록 칸을 쌓아 두는데(`overlay-history.ts`), 맨 `replaceState`는
 * 그 칸의 표지를 지운다 — 표지를 잃은 칸은 걷히지 않고 남아 뒤로 가기가 한 번 헛돈다. 빌드도 화면도 멀쩡해 조용히 난다.
 *
 * ⚠ **양방향으로 본다** — 목록 밖에서 부르면 실패하고, 목록에 있는데 그 파일이 더는 부르지 않아도 실패한다.
 */
const REPLACE_STATE_ALLOWED = new Map([
  ["src/shared/lib/overlay-history.ts", "`replaceAddress`의 구현 — 칸의 표지를 옮겨 적는 자리다"],
  [
    "src/views/transfer-club-list/model/use-club-search.ts",
    "주소는 그대로 두고 지금 칸의 상태에 검색어만 적는다 — 지금 상태(Next의 라우터 상태·칸의 표지)를 통째로 옮겨 적는다",
  ],
]);
/** 호출만 잡는다 — 메서드를 감싸려고 읽거나 대입하는 자리(`in-app-history.ts`)는 호출이 아니다 */
const REPLACE_STATE_CALL = /\bhistory\s*\.\s*replaceState\s*\(/;

/** styling.md가 못박은 예외 위치. 여기 없는 파일에 나타나면 실패한다. */
const STYLE_ALLOWED = {
  "rounded-full": [
    // 알약 예외 — 지금은 없다(styling.md의 알약 예외 표와 한 쌍이다)
    // "대상이 아닌 것" — 원형 히트 영역
    "src/widgets/sub-header/ui/sub-header.tsx",
    "src/views/profile/ui/profile-view.tsx",
    // "대상이 아닌 것" — 원형 아이콘 컨테이너
    "src/shared/ui/empty-state.tsx",
    // "대상이 아닌 것" — 표시 요소
    "src/shared/ui/avatar.tsx",
    "src/shared/ui/pill.tsx",
    "src/shared/ui/wordmark.tsx",
    // "대상이 아닌 것" — 바텀시트 그래버(드래그 어포던스, 클릭 대상이 아니다)
    "src/shared/ui/sheet.tsx",
    // "대상이 아닌 것" — 이적시장 상태 뱃지·관심 표시 원·결렬 X 원·타임라인 점(전부 컨트롤이 아니다)
    "src/entities/transfer/ui/status-badge.tsx",
    "src/entities/transfer/ui/watch-mark.tsx",
    "src/entities/transfer/ui/club-route.tsx",
    "src/entities/transfer/ui/report-item.tsx",
  ],
  // 그림자는 "떠 있는 레이어"만 — resting 카드·목록·헤더는 flat + 1px 헤어라인
  "shadow-": [
    "src/shared/ui/sheet.tsx",
    "src/shared/ui/dialog.tsx",
    "src/widgets/bottom-tab-bar/ui/bottom-tab-bar.tsx",
  ],
  "backdrop-blur": ["src/widgets/bottom-tab-bar/ui/bottom-tab-bar.tsx"],
  // 에메랄드가 나타나는 자리 — styling.md의 표와 한 쌍이다.
  // ⚠ 원칙("눌러야 할 곳 하나")으로는 경계가 갈리지 않아(활성 탭 아이콘 ↔ 활성 구간 칩은
  //   둘 다 선택 상태를 그린다) 자리를 센다. 새 에메랄드는 여기와 표에 함께 적는다.
  "bg-primary": [
    "src/shared/ui/button-class.ts", // primary 버튼 — 그 화면의 CTA
    "src/shared/ui/dialog.tsx", // confirmTone="primary"
    "src/shared/ui/wordmark.tsx", // 워드마크의 볼 — 브랜드 마크
    "src/shared/ui/pill.tsx", // green 배지
    "src/entities/transfer/ui/status-badge.tsx", // 오피셜 뱃지 — 글자를 담은 상태 표시
    "src/entities/transfer/ui/watch-mark.tsx", // 관심 표시 원 — 종 아이콘이 형태를 진다
  ],
  /*
   * ⚠ **에메랄드는 리터럴로만 오지 않는다.** `Pill variant="green"`은 `bg-primary`를
   *   간접으로 쓰므로 위 리터럴 대조를 **구조적으로 통과할 수 없다** — 실제로 그 경로로
   *   목록 카드에 에메랄드가 카드 수만큼 들어왔는데 검사도 표도 알지 못했다.
   *   `Pill`은 v1 자산에만 쓰이던 정의라 아무도 그 자리를 세지 않고 있었다.
   */
  /*
   * ⚠ **동적 variant는 검사가 볼 수 없다.** `variant={ok ? "green" : "crimson"}`은 리터럴
   *   대조를 그대로 통과한다(실측 — 주입 테스트에서 잡히지 않았다). 그래서 `Pill`의
   *   variant는 **리터럴이어야 한다**는 규칙 자체를 검사로 만든다(허용 목록이 비어 있다).
   *   `Button variant={…}`는 에메랄드와 무관해 대상이 아니다.
   */
  // 에메랄드 확인 버튼을 동적 값으로 넘기면 아래 리터럴 대조를 비켜 간다 — `Pill variant={`와 같은 이유
  "confirmTone={": [],
  // 에메랄드 확인 버튼 — `bg-primary` 리터럴이 아니라 위 대조에 걸리지 않던 자리
  'confirmTone="primary"': ["src/shared/ui/sign-in-dialog.tsx"],
  'variant="green"': [
    "src/entities/comment/ui/comment-item.tsx", // 댓글의 `나` 뱃지 — 글자를 담은 상태 표시
  ],
  "text-primary": [
    "src/widgets/bottom-tab-bar/ui/bottom-tab-bar.tsx", // 활성 탭 아이콘
    // 이적료 상승 화살표 — 리터럴은 `text-primary-deep`이고 부분 문자열로 이 대조에 걸린다
    "src/entities/transfer/ui/fee-delta.tsx",
    // 댓글 좋아요 활성(`text-primary-deep`) — 누른 쪽 아이콘을 채워 형태로도 구분한다
    "src/features/vote-comment/ui/comment-vote-buttons.tsx",
  ],
};

/**
 * 문자열 하나로 잡히지 않는 스타일 대조 — 속성 순서·줄바꿈이 끼어도 잡아야 하는 형태다(`STYLE_ALLOWED`와 같은 양방향 검사).
 */
const STYLE_PATTERN_ALLOWED = [
  // `Pill`의 variant는 리터럴이어야 한다 — `<Pill className="x" variant={v}>`도 같다
  { label: "Pill의 동적 variant", re: /<Pill\b[^>]*\bvariant=\{/, allowed: [] },
  // 에메랄드의 다른 표면(`bg-`·`text-`는 위 표가 센다). dialog.tsx의 `border-primary`는 확인 버튼의 테두리다
  {
    label: "에메랄드의 다른 표면",
    re: /\b(?:border|fill|stroke|ring|outline|decoration|accent|caret)-primary\b/,
    allowed: ["src/shared/ui/dialog.tsx"],
  },
];

/** FSD 레이어 서열. 하위는 상위를 import할 수 없다. */
const LAYER_RANK = { shared: 0, entities: 1, features: 2, widgets: 3, views: 4, app: 5 };
/** 슬라이스 개념이 없는 레이어(세그먼트 간 참조가 정상) */
const NO_SLICE_LAYERS = new Set(["shared", "app"]);

// ─────────────────────────────────────────────────────────────
// 유틸
// ─────────────────────────────────────────────────────────────

function walk(dir, out = []) {
  if (!existsSync(dir)) return out;
  for (const name of readdirSync(dir)) {
    const abs = join(dir, name);
    if (statSync(abs).isDirectory()) walk(abs, out);
    else if (/\.(ts|tsx)$/.test(name)) out.push(abs);
  }
  return out;
}

/**
 * 주석만 걷어내고 문자열은 그대로 남긴다.
 * ⚠ 순진하게 `//`를 자르면 `https://`가 잘린다 — 따옴표·템플릿 상태를 따라가야 한다.
 * (문자열을 남기는 이유: className 검사가 문자열 안을 봐야 한다)
 */
function stripComments(src) {
  let out = "";
  let i = 0;
  let quote = null; // ' " `
  while (i < src.length) {
    const c = src[i];
    const next = src[i + 1];
    if (quote) {
      out += c;
      if (c === "\\") {
        out += next ?? "";
        i += 2;
        continue;
      }
      if (c === quote) quote = null;
      i += 1;
      continue;
    }
    if (c === "'" || c === '"' || c === "`") {
      quote = c;
      out += c;
      i += 1;
      continue;
    }
    if (c === "/" && next === "/") {
      while (i < src.length && src[i] !== "\n") i += 1;
      continue;
    }
    if (c === "/" && next === "*") {
      i += 2;
      while (i < src.length && !(src[i] === "*" && src[i + 1] === "/")) i += 1;
      i += 2;
      continue;
    }
    out += c;
    i += 1;
  }
  return out;
}

/** `import ... from "X"` / `export ... from "X"` 의 X 목록 */
function importSpecifiers(code) {
  const specs = [];
  const re = /(?:^|\n)\s*(?:import|export)[\s\S]*?from\s*["']([^"']+)["']/g;
  let m;
  while ((m = re.exec(code))) specs.push(m[1]);
  // `import "x"` 부수효과 import
  const bare = /(?:^|\n)\s*import\s*["']([^"']+)["']/g;
  while ((m = bare.exec(code))) specs.push(m[1]);
  // 동적 `import("x")`도 레이어·deep 검사의 대상이다 — 지연 로드라고 경계가 달라지지 않는다
  const dynamic = /\bimport\(\s*["']([^"']+)["']\s*\)/g;
  while ((m = dynamic.exec(code))) specs.push(m[1]);
  return specs;
}

/**
 * `import { a, b as c } from "X"` 를 [{name, from}]으로. **이름이 아니라 바인딩을 본다.**
 * ⚠ 단어 매칭으로 사용 여부를 세면 안 된다 — `lucide-react`의 `Flag`가
 *   `shared/ui`의 `Flag`를 살아 있는 것처럼 보이게 만든다(실측).
 */
function namedImports(code) {
  const out = [];
  const re = /import\s+(?:type\s+)?\{([^}]*)\}\s*from\s*["']([^"']+)["']/g;
  let m;
  while ((m = re.exec(code))) {
    for (const rawName of m[1].split(",")) {
      const piece = rawName.replace(/\btype\b/g, "").trim();
      if (!piece) continue;
      out.push({ name: piece.split(" as ")[0].trim(), from: m[2] });
    }
  }
  return out;
}

/** import specifier → 확장자 없는 절대 모듈 경로. 외부 패키지는 null. */
function resolveSpecifier(spec, fromFile) {
  if (spec.startsWith("@/")) return p("src", spec.slice(2));
  if (spec.startsWith(".")) return join(fromFile, "..", spec);
  return null;
}

/** 배럴의 `export { a, b as c, type D } from "./src"` 를 [{name, from}] 으로 */
function barrelExports(code) {
  const out = [];
  const re = /export\s+(?:type\s+)?\{([^}]*)\}\s*from\s*["']([^"']+)["']/g;
  let m;
  while ((m = re.exec(code))) {
    for (const raw of m[1].split(",")) {
      const piece = raw.replace(/\btype\b/g, "").trim();
      if (!piece) continue;
      const name = piece.includes(" as ") ? piece.split(" as ").pop().trim() : piece;
      if (name) out.push({ name, from: m[2] });
    }
  }
  return out;
}

const findings = [];
const fail = (rule, message) => findings.push({ rule, message });

// ─────────────────────────────────────────────────────────────
// 파일 수집
// ─────────────────────────────────────────────────────────────

const files = [...walk(p("src")), ...walk(p("app"))];
if (existsSync(p("proxy.ts"))) files.push(p("proxy.ts"));

const code = new Map(); // abs -> 주석 제거된 소스
const raw = new Map(); // abs -> 원본
for (const f of files) {
  const text = readFileSync(f, "utf8");
  raw.set(f, text);
  code.set(f, stripComments(text));
}

// ─────────────────────────────────────────────────────────────
// 1. 배럴 export 중 아무도 쓰지 않는 것 (화이트리스트 없이 전수 판정)
//    reuse.md가 세 번 틀린 바로 그 항목이다.
// ─────────────────────────────────────────────────────────────

// (모듈 경로, 이름) → 그 바인딩을 import하는 파일이 있는가
const importedFrom = new Map(); // 모듈 절대경로 → Set<name>
for (const f of files) {
  for (const { name, from } of namedImports(code.get(f))) {
    const mod = resolveSpecifier(from, f);
    if (!mod) continue;
    if (!importedFrom.has(mod)) importedFrom.set(mod, new Set());
    importedFrom.get(mod).add(name);
  }
}
const isImported = (mod, name) => importedFrom.get(mod)?.has(name) ?? false;

const barrels = files.filter((f) => /\/index\.ts$/.test(rel(f)) && rel(f).startsWith("src/"));
const exportedNames = new Set();

for (const barrel of barrels) {
  const dir = barrel.slice(0, -"/index.ts".length);
  for (const { name } of barrelExports(code.get(barrel))) {
    exportedNames.add(name);
    // **배럴을 통해** 쓰는 소비자가 있어야 현역이다. 서버의 직접 경로·슬라이스 안 상대 경로 소비는 배럴이 공개할 이유가 아니다(`architecture.md`)
    const used = isImported(dir, name);
    const documented = DOCUMENTED_UNUSED.get(name);

    if (used && documented) {
      fail(
        "barrel-list-stale",
        `\`${name}\`는 미사용으로 등재돼 있는데 실제로는 쓰이고 있다 — DOCUMENTED_UNUSED와 reuse.md를 함께 고친다 (${rel(barrel)})`,
      );
    } else if (!used && !documented) {
      fail(
        "barrel-unused-export",
        `\`${name}\`를 배럴이 공개하는데 호출부가 0이다 — 지우거나, 남길 이유를 DOCUMENTED_UNUSED에 적는다 (${rel(barrel)})`,
      );
    }
  }
}
for (const name of DOCUMENTED_UNUSED.keys()) {
  if (!exportedNames.has(name))
    fail("barrel-list-stale", `\`${name}\`가 미사용 목록에 있는데 배럴에서 사라졌다 — 목록을 정리한다`);
}

// ─────────────────────────────────────────────────────────────
// 2·3. 레이어 단방향 + 동일 레이어 간 import
// ─────────────────────────────────────────────────────────────

for (const f of files) {
  const r = rel(f);
  const parts = r.split("/");
  if (parts[0] !== "src") continue;
  const layer = parts[1];
  if (!(layer in LAYER_RANK)) continue;
  const slice = parts[2];

  for (const spec of importSpecifiers(code.get(f))) {
    const m = /^@\/([^/]+)(?:\/([^/]+))?/.exec(spec);
    if (!m) continue;
    const [, targetLayer, targetSlice] = m;
    if (!(targetLayer in LAYER_RANK)) continue;

    if (LAYER_RANK[targetLayer] > LAYER_RANK[layer]) {
      fail("layer-direction", `${r} → ${spec} (하위 레이어가 상위를 import한다)`);
    } else if (
      targetLayer === layer &&
      !NO_SLICE_LAYERS.has(layer) &&
      targetSlice &&
      targetSlice !== slice
    ) {
      fail("same-layer-import", `${r} → ${spec} (동일 레이어의 다른 슬라이스)`);
    }
  }
}

// ─────────────────────────────────────────────────────────────
// 4. deep import 화이트리스트 + 클라이언트 파일의 deep import 금지
// ─────────────────────────────────────────────────────────────

const deepUsed = new Set();
const deepSuffixUsed = new Set();
for (const f of files) {
  const r = rel(f);
  const isClient = /^\s*["']use client["']/.test(raw.get(f));
  for (const spec of importSpecifiers(code.get(f))) {
    if (spec.endsWith(".css")) continue;
    const parts = spec.split("/");
    if (parts[0] !== "@") continue;
    const layer = parts[1];
    if (!(layer in LAYER_RANK)) continue; // @/types 등은 레이어가 아니다
    if (layer === "app") continue; // FSD app 레이어는 슬라이스가 아니라 배럴을 두지 않는다
    // 배럴 경로 깊이: shared/app은 `@/<layer>/<seg>`, 나머지는 `@/<layer>/<slice>`
    if (parts.length <= 3) continue;

    const suffix = parts.slice(3).join("/");
    const allowed =
      DEEP_IMPORT_ALLOWED.has(spec) ||
      (layer === "entities" && DEEP_IMPORT_ALLOWED_ENTITY_SUFFIX.includes(suffix));

    if (allowed) {
      deepUsed.add(spec);
      if (layer === "entities") deepSuffixUsed.add(suffix);
    }

    if (!allowed) {
      fail("deep-import", `${r} → ${spec} (배럴을 거치거나 화이트리스트에 등재한다)`);
    } else if (isClient) {
      fail(
        "deep-import-client",
        `${r} → ${spec} (deep import는 **서버 소비자**의 탈출구다. "use client" 파일은 배럴을 쓴다)`,
      );
    }
  }
}

// 탈출구는 줄어들 길이 있어야 한다 — 소비자가 사라진 경로가 남으면 쓰지 않는 탈출구가 열린 채로 있다
for (const spec of DEEP_IMPORT_ALLOWED) {
  if (!deepUsed.has(spec)) fail("deep-import-stale", `${spec}가 DEEP_IMPORT_ALLOWED에 있는데 소비자가 없다 — 목록에서 뺀다`);
}
for (const suffix of DEEP_IMPORT_ALLOWED_ENTITY_SUFFIX) {
  if (!deepSuffixUsed.has(suffix)) fail("deep-import-stale", `엔티티 공통 접미사 ${suffix}의 소비자가 없다 — 목록에서 뺀다`);
}

// ─────────────────────────────────────────────────────────────
// 5. 금지 API
// ─────────────────────────────────────────────────────────────

for (const f of files) {
  const r = rel(f);
  const c = code.get(f);
  if (/\buseSearchParams\b/.test(c) && !SEARCH_PARAMS_ALLOWED.has(r))
    fail(
      "banned-api",
      `${r}: useSearchParams — 프리렌더가 CSR로 떨어진다. useNextParam을 쓴다(예외는 SEARCH_PARAMS_ALLOWED에 사유를 적는다)`,
    );
  if (REPLACE_STATE_CALL.test(c) && !REPLACE_STATE_ALLOWED.has(r))
    fail(
      "banned-api",
      `${r}: history.replaceState — 뒤로 가기용 칸의 표지를 지운다. replaceAddress(@/shared/lib)를 쓴다(예외는 REPLACE_STATE_ALLOWED에 사유를 적는다)`,
    );
  if (/\)\s*:\s*CSSProperties/.test(c))
    fail("banned-api", `${r}: CSSProperties를 반환하는 헬퍼 — className 문자열을 반환한다`);
  if (r.startsWith("src/") && /^\s*export\s+default\b/m.test(c))
    fail("banned-api", `${r}: src/ 안에서는 named export만 쓴다`);
  if (/\bprose(-\w+)?\b/.test(c))
    fail("banned-api", `${r}: Tailwind Typography(prose)는 도입하지 않는다 — Markdown의 components 맵을 쓴다`);
  // 연산자 `void`(값 버리기)만 잡는다 — 타입 자리의 void(`() => void`·`Promise<void>`)는
  // 뒤에 `;`·`>`·`,`·`)`가 오므로 이 패턴에 걸리지 않는다.
  if (/\bvoid\s+[A-Za-z_$(]/.test(c))
    fail("banned-api", `${r}: 연산자 \`void\` — 붙여도 실패를 잡아주지 않는다(code-quality.md)`);
  // `continue;`·`continue label;` — 문장으로만 잡는다(주석은 걷어낸 소스라 설명문에 걸리지 않는다)
  if (/\bcontinue\s*(?:[A-Za-z_$][\w$]*\s*)?;/.test(c))
    fail("banned-api", `${r}: \`continue\` — 건너뛸 항목은 filter·flatMap이나 조건으로 거른다(code-quality.md)`);
  // 글자 크기 하한 — 클래스로 쓴 px만 본다(CSS 파일의 `@utility`·인라인 style은 보지 않는다 — styling.md "글자 크기 하한")
  const tinyText = c.match(/\btext-\[(?:\d|10)(?:\.\d+)?px\]/);
  if (tinyText) fail("banned-api", `${r}: ${tinyText[0]} — 화면 글자는 11px 미만으로 쓰지 않는다(styling.md "글자 크기 하한")`);
}

const routeFiles = files.map(rel).filter((r) => /^app\/.*\/route\.tsx?$/.test(r));
for (const r of routeFiles) {
  if (!ROUTE_HANDLER_ALLOWED.has(r)) {
    fail(
      "banned-api",
      `${r} — Route Handler를 두지 않는다(클라이언트가 supabase를 직접 호출한다). ` +
        "예외는 ROUTE_HANDLER_ALLOWED에 사유를 적는다",
    );
  }
}
for (const r of SEARCH_PARAMS_ALLOWED.keys()) {
  const f = files.find((x) => rel(x) === r);
  if (!f || !/\buseSearchParams\b/.test(code.get(f)))
    fail("banned-api", `${r}가 SEARCH_PARAMS_ALLOWED에 있는데 useSearchParams를 쓰지 않는다 — 목록을 정리한다`);
}
for (const r of REPLACE_STATE_ALLOWED.keys()) {
  const f = files.find((x) => rel(x) === r);
  if (!f || !REPLACE_STATE_CALL.test(code.get(f)))
    fail("banned-api", `${r}가 REPLACE_STATE_ALLOWED에 있는데 history.replaceState를 부르지 않는다 — 목록을 정리한다`);
}
for (const r of ROUTE_HANDLER_ALLOWED.keys()) {
  if (!routeFiles.includes(r)) {
    fail("banned-api", `${r}가 ROUTE_HANDLER_ALLOWED에 있는데 파일이 없다 — 목록을 정리한다`);
  }
}
if (existsSync(p("src/pages")))
  fail("banned-api", "src/pages — Next Pages Router로 오감지된다. src/views를 쓴다");

// ─────────────────────────────────────────────────────────────
// 6. 스타일 예외 화이트리스트 (양방향)
// ─────────────────────────────────────────────────────────────

for (const [needle, allowed] of Object.entries(STYLE_ALLOWED)) {
  const seen = new Set();
  for (const f of files) {
    if (!code.get(f).includes(needle)) continue;
    const r = rel(f);
    seen.add(r);
    if (!allowed.includes(r))
      fail("style-exception", `${r}: \`${needle}\` — styling.md의 예외 목록에 없다`);
  }
  for (const r of allowed) {
    if (!seen.has(r))
      fail("style-exception", `${r}: \`${needle}\`가 사라졌다 — 예외 목록에서 뺀다(목록이 실물과 갈렸다)`);
  }
}

for (const { label, re, allowed } of STYLE_PATTERN_ALLOWED) {
  const seen = new Set();
  for (const f of files) {
    if (!re.test(code.get(f))) continue;
    const r = rel(f);
    seen.add(r);
    if (!allowed.includes(r)) fail("style-exception", `${r}: ${label} — styling.md의 예외 목록에 없다`);
  }
  for (const r of allowed) {
    if (!seen.has(r)) fail("style-exception", `${r}: ${label}가 사라졌다 — 예외 목록에서 뺀다`);
  }
}

// ─────────────────────────────────────────────────────────────
// 7. 규약 문서가 가리키는 경로가 실재하는가 (양방향)
//    AGENTS.md "사라진 심볼·파일을 규칙의 주어로 삼지 않는다"를 기계가 대조한다 —
//    독자가 열어볼 수 없는 이름에 규칙이 묶이면 규칙째 죽는다.
//    ⚠ walk()는 .ts|.tsx만 모으므로(위 "파일 수집") 마크다운은 여기서 직접 읽는다.
// ─────────────────────────────────────────────────────────────

const DOC_FILES = [
  "AGENTS.md",
  ...readdirSync(p("docs/conventions"))
    .filter((f) => f.endsWith(".md"))
    .map((f) => `docs/conventions/${f}`),
  // 파일을 열 때 읽을 문서를 알려 주는 경로별 규칙 — 문서 이름을 바꾸면 여기가 조용히 끊긴다
  ...readdirSync(p(".claude/rules"))
    .filter((f) => f.endsWith(".md"))
    .map((f) => `.claude/rules/${f}`),
];

/** 백틱 토큰 중 **경로꼴**만 판정한다. 라우트 문자열·Tailwind 유틸·SQL 식별자는 대상이 아니다. */
const DOC_PATH_PREFIX = /^(@\/|src\/|app\/|supabase\/|scripts\/|docs\/|\.claude\/|shared\/|entities\/|features\/|widgets\/|views\/)/;
const DOC_PATH_EXT = /\.(ts|tsx|mjs|md|sql|sh|css|json)$/;
/**
 * 판정 대상에서 빼는 것 — 애초에 실물을 가리키지 않는 표기다.
 * 글로브(별표를 낀 경로) · 마이그레이션 파일명 템플릿(YYYY…) · 명령문(공백 포함) · 외부 패키지.
 */
const DOC_PATH_SKIP = /[*?\s]|YYYY|^node_modules\//;

/** 문서가 예시로만 쓰는 가상 경로. 실물이 없어도 되는 사유를 적는다(양방향 검사). */
const DOC_PATH_EXEMPT = new Map([
  ["supabase/.temp/project-ref", "supabase CLI가 로컬에 만드는 파일(gitignore) — 새로 받은 저장소(CI)에는 없다"],
]);

/** 저장소 전체 파일 목록 — 문서의 생략형을 접미사로 맞추기 위해 필요하다. */
function walkAll(dir, out = []) {
  if (!existsSync(dir)) return out;
  for (const name of readdirSync(dir)) {
    if (name === "node_modules" || name === ".git" || name === ".next") continue;
    const abs = join(dir, name);
    if (statSync(abs).isDirectory()) walkAll(abs, out);
    else out.push(rel(abs));
  }
  return out;
}
const allPaths = walkAll(ROOT);

/**
 * 문서가 쓰는 표기 변형을 전부 흡수한다:
 * `@/` 별칭 · `src/` 생략(`shared/ui/sheet.tsx`) · 파일명만(`post-card.tsx`) ·
 * 문서끼리 상대 참조(`styling.md`) · `supabase/tests/` 생략(`rls.sql`) · 디렉터리 → `index.ts`.
 * ⚠ 접미사로 맞추되 **경계(`/`)를 지킨다** — 그래야 `src/없는/경로/post-card.tsx`가 통과하지 않는다.
 */
function docPathResolves(token) {
  const t = (token.startsWith("@/") ? `src/${token.slice(2)}` : token).replace(/\/$/, "");
  for (const cand of [t, `${t}.ts`, `${t}.tsx`, `${t}/index.ts`]) {
    if (existsSync(p(cand))) return true;
    if (allPaths.some((f) => f === cand || f.endsWith(`/${cand}`))) return true;
  }
  return false;
}

const docExemptSeen = new Set();
for (const doc of DOC_FILES) {
  readFileSync(p(doc), "utf8")
    .split("\n")
    .forEach((line, i) => {
      for (const m of line.matchAll(/`([^`\n]+)`/g)) {
        const token = m[1];
        if (!DOC_PATH_PREFIX.test(token) && !DOC_PATH_EXT.test(token)) continue;
        if (DOC_PATH_SKIP.test(token)) continue;
        if (DOC_PATH_EXEMPT.has(token)) {
          docExemptSeen.add(token);
          continue;
        }
        if (!docPathResolves(token))
          fail(
            "doc-dead-path",
            `${doc}:${i + 1} \`${token}\` — 규약 문서가 없는 경로를 가리킨다(고치거나 DOC_PATH_EXEMPT에 사유를 적는다)`,
          );
      }
    });
}
for (const token of DOC_PATH_EXEMPT.keys()) {
  if (!docExemptSeen.has(token))
    fail("doc-dead-path", `\`${token}\`가 DOC_PATH_EXEMPT에 있는데 문서에서 사라졌다 — 목록을 정리한다`);
}

// ─────────────────────────────────────────────────────────────
// 결과
// ─────────────────────────────────────────────────────────────

if (findings.length === 0) {
  console.log(`✅ 규약 검사 통과 (${files.length}개 파일)`);
  process.exit(0);
}

const byRule = new Map();
for (const { rule, message } of findings) {
  if (!byRule.has(rule)) byRule.set(rule, []);
  byRule.get(rule).push(message);
}
console.error(`❌ 규약 위반 ${findings.length}건\n`);
for (const [rule, messages] of byRule) {
  console.error(`[${rule}] ${messages.length}건`);
  for (const m of messages) console.error(`  · ${m}`);
  console.error("");
}
process.exit(1);
