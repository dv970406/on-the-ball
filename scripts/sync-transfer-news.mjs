/**
 * 이적 소식을 `transfer_news`에 동기화하고 보드(`transfer_deal`)를 파생한다. 소스는 Bluesky · 텔레그램 · 매체 RSS
 * (목록과 선정 근거는 `scripts/lib/transfer/registry.mjs`).
 *
 *   node scripts/sync-transfer-news.mjs                          # 수집 → 가십 칼럼 나누기 → 딜 파생(LLM 판정·요약 포함)
 *   node scripts/sync-transfer-news.mjs --only tg:romano,bsky:ornstein
 *   node scripts/sync-transfer-news.mjs --dry-run                # 수집·추출만 하고 쓰지 않는다
 *   node scripts/sync-transfer-news.mjs --reprocess              # 재수집 없이 저장분을 다시 추출한다(뒤에 파생도 돈다)
 *   node scripts/sync-transfer-news.mjs --derive-only            # 수집 없이 딜 파생만 돈다
 *   node scripts/sync-transfer-news.mjs --derive-only --dry-run  # 파생 결과 요약만 찍고 쓰지 않는다(LLM도 부르지 않는다)
 *   node scripts/sync-transfer-news.mjs --derive-only --rejudge  # 저장된 판정을 무시하고 전부 다시 묻는다(지시문·사전을 고친 뒤)
 *   node scripts/sync-transfer-news.mjs --derive-only --rejudge-stale  # 지금 지시문과 다른 지문으로 난 판정만 다시 묻는다(상한 안에서 — 남으면 다시 돌린다)
 *   node scripts/sync-transfer-news.mjs --derive-only --rejudge-stale --linked-only  # 그중 딜에 묶인 보도만 다시 묻는다(화면에 나가는 판정만)
 *   node scripts/sync-transfer-news.mjs --derive-only --rejudge-stale --loan-only  # 그중 임대를 말하는 보도만 다시 묻는다(임대 필드를 더한 지시문 변경용)
 *   node scripts/sync-transfer-news.mjs --derive-only --rejudge-stale --opinion-only  # 그중 사람의 말·의견을 근거로 루머라 판정한 보도만 다시 묻는다(말하는 주체를 묻는 지시문 변경용)
 *   node scripts/sync-transfer-news.mjs --derive-only --rejudge-stale --dry-run    # 다시 물을 대상 수만 찍는다(API를 부르지 않는다)
 *   node scripts/sync-transfer-news.mjs --derive-only --replay   # 저장된 원출력을 지금의 해석으로 다시 읽는다(API를 부르지 않는다 — 해석만 고친 뒤)
 *   node scripts/sync-transfer-news.mjs --verify                 # 계정 인증·채널 출처를 점검한다
 *   node scripts/sync-transfer-news.mjs --remote                 # 원격 프로젝트에 쓴다(명시적일 때만). 대상은 환경변수다 —
 *                                                                #   로컬에서는 `set -a; source .env.prod; set +a` 뒤에 붙인다(.env.local은 로컬 값)
 *
 * 단계: 수집 → 가십 칼럼을 항목 행으로 → 이적 창 사본 맞추기 → 딜 파생 → 예측 채점.
 * 창 사본(`transfer_window`)은 예측의 회차를 DB 트리거가 정하는 데 쓰고, 채점(`predictions.mjs`)은 파생이 새로 쓴 딜의
 * 결과 시각(`settled_at`)으로 모든 예측을 다시 매겨 랭킹(`transfer_prediction_score`)을 쓴다 — 드라이런이 아니면 늘 돈다. 파생 안에서 이름 조회(위키데이터)와 **LLM 판정·요약**(`judge.mjs` —
 * 보도 한 건에 한 번, 이동 여부·출발·행선지·한국어 요약)이 돈다. `ANTHROPIC_API_KEY`가 없으면 판정 없이 파생한다 —
 * 판정을 받지 못한 **새** 딜은 열리지 않고 이미 있는 딜은 남는다(원격 실행은 키가 없으면 실패다).
 *
 * ⚠ 정기 실행 주기는 `maxRunIntervalMinutes()`(registry.mjs) 이하여야 한다 — 그보다 느리면 보관시간이 짧은 피드에서
 *   항목이 밀려나 유실된다. 스케줄은 `.github/workflows/sync-transfer-news.yml`(매시, `--remote`)이다.
 * ⚠ 고쳐야 하는 소스 실패(`splitFailures`) · 행 단위 저장 실패 · 판정이 통째로 멈춘 실행은 종료 코드 1이다 — 메일이 가는 신호는 종료 코드뿐이다.
 *   요약은 `$GITHUB_STEP_SUMMARY`에 남는다.
 */
import { appendFileSync } from "node:fs";
import { clampCp, connectFromEnv, flag } from "./lib/sync-db.mjs";
import { REPEATED_FAILURE_ATTEMPTS } from "./lib/transfer/derive-deals.mjs";
import { runDerivation } from "./lib/transfer/deal-store.mjs";
import * as judgeLib from "./lib/transfer/judge.mjs";
import { runScoring, syncWindows } from "./lib/transfer/predictions.mjs";
import { loadNameCache, verifiedPlayerKeys } from "./lib/transfer/names-ko.mjs";
import { expandRoundups, lastPublishedAt, reprocessAll, splitFailures, syncSources } from "./lib/transfer/pipeline.mjs";
import { SOURCES, enabledSources, findSource, maxRunIntervalMinutes } from "./lib/transfer/registry.mjs";
import { scheduledWindow, trackedWindowKey } from "./lib/transfer/windows.mjs";
import { inspectTelegramChannel, verifyBlueskyAccount } from "./lib/transfer/sources.mjs";

const argv = process.argv.slice(2);
const allowRemote = argv.includes("--remote");
const dryRun = argv.includes("--dry-run");
const reprocess = argv.includes("--reprocess");
const deriveOnly = argv.includes("--derive-only");
const rejudge = argv.includes("--rejudge");
const replay = argv.includes("--replay");
const rejudgeStale = argv.includes("--rejudge-stale");
const loanOnly = argv.includes("--loan-only");
const opinionOnly = argv.includes("--opinion-only");
const linkedOnly = argv.includes("--linked-only");
const onlyArg = flag(argv, "only");
/**
 * 판정 불가 비율의 경고 문턱(`reportJudgeMetrics`). ⚠ 이 파일은 최상위에서 곧바로 실행을 기다린다(`await derive(…)`) — 그 실행이 부르는 함수가
 * 쓰는 상수는 **그 줄보다 위에** 선언한다. 아래에 두면 판정이 한 건이라도 있는 실행마다 초기화 전 접근(TDZ)으로 파생이 죽는다(운영에서 이틀간 그랬다).
 */
const INVALID_WARN_RATIO = 0.2;

// 모르는 플래그와 뜻이 겹치는 조합은 거부한다 — 조용히 무시하면 의도와 다른 일이 원격에 일어난다
const KNOWN = new Set(["--remote", "--dry-run", "--reprocess", "--derive-only", "--rejudge", "--rejudge-stale", "--loan-only", "--opinion-only", "--linked-only", "--replay", "--verify", "--only"]);
const unknownFlags = argv.filter((a, i) => a.startsWith("--") ? !KNOWN.has(a) : argv[i - 1] !== "--only");
if (unknownFlags.length) usage(`알 수 없는 인자: ${unknownFlags.join(" ")}`);
if (argv.includes("--only") && !onlyArg) usage("--only 뒤에 소스 id가 필요합니다");
if ([dryRun && !deriveOnly, reprocess, deriveOnly, argv.includes("--verify")].filter(Boolean).length > 1) {
  usage("--dry-run · --reprocess · --derive-only · --verify 는 함께 쓸 수 없습니다(--derive-only 와 --dry-run 만 예외)");
}
if (replay && (!deriveOnly || dryRun || rejudge)) usage("--replay 는 --derive-only 와 함께만 씁니다(--dry-run·--rejudge 와는 함께 쓸 수 없습니다)");
// --dry-run과는 함께 쓸 수 있다 — 묻지 않고 대상 수만 찍는다(최대 1000건의 비용을 미리 본다)
if (rejudge && !deriveOnly) usage("--rejudge 는 --derive-only 와 함께만 씁니다");
// --dry-run과는 함께 쓸 수 있다 — 드라이런은 판정을 부르지 않고 다시 물을 대상 수만 찍는다(비용을 미리 본다)
if (rejudgeStale && (!deriveOnly || rejudge || replay)) usage("--rejudge-stale 는 --derive-only 와 함께만 씁니다(--rejudge·--replay 와는 함께 쓸 수 없습니다)");
if (loanOnly && !rejudgeStale) usage("--loan-only 는 --rejudge-stale 과 함께만 씁니다");
if (opinionOnly && !rejudgeStale) usage("--opinion-only 는 --rejudge-stale 과 함께만 씁니다");
if (linkedOnly && !rejudgeStale) usage("--linked-only 는 --rejudge-stale 과 함께만 씁니다");
if (reprocess && onlyArg) usage("--reprocess 는 저장분 전체를 다시 추출합니다 — --only 와 함께 쓸 수 없습니다");
if (deriveOnly && onlyArg) usage("--derive-only 는 소스를 읽지 않습니다 — --only 와 함께 쓸 수 없습니다");

function usage(message) {
  console.error(message);
  process.exit(1);
}

// ── 점검 모드 — DB를 쓰지 않는다 ────────────────────────────────────────
if (argv.includes("--verify")) {
  await verify();
  process.exit(process.exitCode ?? 0);
}

// ── 대상 소스 ──────────────────────────────────────────────────────────
let targets = enabledSources();
if (onlyArg) {
  const ids = onlyArg.split(",").map((s) => s.trim()).filter(Boolean);
  const unknown = ids.filter((id) => !findSource(id));
  if (unknown.length) usage(`알 수 없는 소스: ${unknown.join(", ")}`);
  targets = ids.map(findSource);
}

// ── 드라이런 — 수집·추출만 ──────────────────────────────────────────────
if (dryRun && !deriveOnly) {
  const results = await syncSources(null, targets, { dryRun: true });
  printResults(results);
  reportFailures(results, new Map());
  for (const r of results) {
    for (const row of (r.preview ?? []).filter((x) => x.relevance >= 0.8).slice(0, 3)) {
      console.log(`  [${row.stage}] ${row.attributed_to ?? r.sourceId} ${row.fee_text ?? ""} — ${clampCp(row.body.replace(/\s+/g, " "), 90)}`);
    }
  }
  process.exit(process.exitCode ?? 0);
}

// ── DB ────────────────────────────────────────────────────────────────
const { env, url, supabase } = connectFromEnv(argv, ["ANTHROPIC_API_KEY"]);

if (deriveOnly) {
  await derive({ dryRun, rejudge, replay, rejudgeStale, loanOnly, opinionOnly, linkedOnly });
  console.log(`\n대상: ${url}`);
  process.exit(process.exitCode ?? 0);
}

// 확인된 선수 이름 — 단계도 선수도 못 읽은 글에서 찾는다(`pipeline.mjs`의 `derive`). 캐시를 못 읽어도 수집은 한다(문을 더 열지 못할 뿐이다)
// ⚠ 아래 `expand`가 두 경로(재처리·수집)에서 함께 쓴다 — 재처리 분기보다 먼저 만든다
let verified;
try {
  verified = verifiedPlayerKeys(await loadNameCache(supabase));
} catch (e) {
  console.warn(`⚠ 이름 캐시를 읽지 못했습니다 — ${e.message}`);
}

if (reprocess) {
  // ⚠ 재처리는 전 행의 추출 컬럼을 다시 쓴다 — 확인된 이름 없이 돌리면 그 이름으로 채워 둔 선수가 지워진다(운영 사본에서 1,195행)
  if (!verified) {
    console.error("✗ 이름 캐시 없이는 재처리하지 않습니다 — 채워 둔 선수가 지워집니다. 다시 실행하세요");
    process.exit(1);
  }
  try {
    const s = await reprocessAll(supabase, { verified });
    console.log(`재처리: 읽음 ${s.read} · 갱신 ${s.updated} · 실패 ${s.failed}`);
    if (s.lostAttribution.length) {
      // 실패로 알린다 — 그 행들은 옛 저자 표기를 단 채 공개돼 있다(pipeline.mjs의 reprocessAll)
      console.error(`✗ 규칙 변경으로 귀속을 잃은 행 ${s.lostAttribution.length}건 — 지우지 않고 남겼습니다. 확인 후 삭제하세요`);
      console.error(`  id: ${s.lostAttribution.join(", ")}`);
    }
    if (s.unknownSource) console.warn(`⚠ 레지스트리에 없는 소스의 행 ${s.unknownSource}건 — 건드리지 않았습니다`);
    if (s.failed || s.lostAttribution.length) process.exitCode = 1;
  } catch (e) {
    console.error(`✗ ${e.message}`);
    process.exitCode = 1;
  }
  await expand();
  await derive({ dryRun: false }); // 추출 컬럼(players·stage)이 바뀌었으니 딜도 다시 만든다
  console.log(`\n대상: ${url}`);
  process.exit(process.exitCode ?? 0);
}

const t0 = Date.now();
const results = await syncSources(supabase, targets, { verified });
printResults(results);
reportFailures(results, await lastPublishedAt(supabase, results.filter((r) => !r.ok && r.transient).map((r) => r.sourceId)));
await expand();
// 소스가 실패해도 파생은 돈다 — 성공한 소스의 새 보도가 보드에 닿아야 한다. 종료 코드는 둘 중 하나라도 실패면 1이다.
await derive({ dryRun: false });
console.log(`\n${((Date.now() - t0) / 1000).toFixed(1)}초 · 대상: ${url}`);
process.exit(process.exitCode ?? 0);

// ─────────────────────────────────────────────────────────────────────

/** 가십 칼럼 → 항목 행. 파생보다 먼저 돈다. 칼럼을 받지 못한 것은 경고(다음 실행이 다시 받는다), 저장 실패만 종료 코드 1 */
async function expand() {
  try {
    const r = await expandRoundups(supabase, { verified });
    console.log(`\n가십 칼럼: 최근 ${r.columns}편 · 이번에 나눔 ${r.fetched}편 → 항목 ${r.items}건(새로 저장 ${r.inserted})${r.deferred ? ` · 다음 실행으로 ${r.deferred}편` : ""}`);
    for (const u of r.failed) console.warn(`⚠ 가십 칼럼을 받지 못했습니다(다음 실행에 다시): ${u}`);
  } catch (e) {
    console.error(`✗ 가십 칼럼 나누기 실패: ${e.message}`);
    process.exitCode = 1;
  }
}

/**
 * 딜 파생(+ LLM 판정·요약) — 결과 요약을 찍고, 행 단위 실패가 하나라도 있으면 종료 코드 1.
 * 키가 없으면 판정 없이 파생한다. 원격 실행에서 키가 없으면 실패다 — 조용히 지나가면 새 딜이 영영 열리지 않고 화면이 영문으로 남는다.
 * 판정이 계통적으로 실패해도(인증) 파생은 끝까지 쓴다(새 딜은 닫힘·기존 딜은 유지) — 종료 코드만 올린다.
 */
async function derive({ dryRun: summaryOnly, rejudge: again = false, replay: reread = false, rejudgeStale: stale = false, loanOnly: loansOnly = false, opinionOnly: opinionsOnly = false, linkedOnly: linkedRowsOnly = false }) {
  try {
    // --rejudge는 사람이 한 번에 끝내려고 돌리는 명령이다 — 실행당 상한을 크게 연다(비용은 호출부가 안다). 파생의 정렬도 같은 상한을 본다
    // 딜에 묶인 보도만 다시 묻는 것(--linked-only)도 같다 — 새로 판정된 행은 지문이 바뀌어 다음 실행의 대상에서 빠지므로 멈춰도 이어진다
    const byHand = again || linkedRowsOnly;
    const limit = byHand ? 1000 : judgeLib.JUDGE_MAX_PER_RUN;
    // 지금 지시문의 지문 — 이 값과 다른 지문으로 난 판정만 다시 묻는다(`--rejudge-stale`)
    let stalePrompt = null;
    if (stale) {
      if (typeof judgeLib.judgeFingerprint !== "function") throw new Error("judge-prompt.mjs에 judgeFingerprint가 없습니다 — --rejudge-stale을 쓸 수 없습니다");
      stalePrompt = judgeLib.judgeFingerprint(judgeLib.buildSystem(), judgeLib.JUDGE_CONFIG);
      console.log(`\n지시문 지문 ${stalePrompt}과 다른 판정${loansOnly ? " 중 임대를 말하는 보도" : ""}${opinionsOnly ? " 중 사람의 말·의견을 근거로 루머라 판정한 보도" : ""}만 다시 묻는다(상한 ${limit}건 — 남으면 다시 돌린다)`);
    }
    const apiKey = env.ANTHROPIC_API_KEY;
    if (!apiKey && !summaryOnly) {
      const msg = "ANTHROPIC_API_KEY가 없어 LLM 판정·요약을 건너뜁니다 — 판정 없는 새 딜은 열리지 않습니다";
      if (allowRemote) { console.error(`✗ ${msg}`); process.exitCode = 1; } else console.log(`\n${msg}`);
    }
    const judge = apiKey
      ? async (needs, names) => {
          try {
            console.log(`\nLLM 판정 시작: ${Math.min(needs.length, limit)}건(대상 ${needs.length} — 배치로 묻고 몇 분 기다린다. 끝날 때까지 결과는 찍히지 않는다)`);
            // ⚠ --rejudge는 시간 예산을 풀어 준다 — 5분 예산에 앞줄만 묻고 멈추면, 다시 돌려도 같은 앞줄을 또 과금하고 뒤쪽 행에는 닿지 못한다
            const result = await judgeLib.runJudgements(supabase, needs, { apiKey, names, limit, log: console, batch: true, ...(byHand ? { timeBudgetMs: Infinity } : {}) });
            // 정기 실행은 다음 실행이 잇지만, --rejudge의 남은 행은 판정이 이미 있어 아무도 다시 묻지 않는다 — 실패로 끝낸다
            if (again && result.halted) {
              console.error("✗ --rejudge가 끝까지 돌지 못했다 — 남은 행은 옛 판정 그대로다(원인은 아래 경고). 다시 돌리면 앞줄부터 다시 과금된다");
              process.exitCode = 1;
            }
            return result;
          } catch (e) {
            console.error(`✗ LLM 판정 실패: ${e instanceof Error ? e.message : String(e)}`);
            process.exitCode = 1;
            return { warnings: [], updates: [] };
          }
        }
      : null;
    // 창 사본을 먼저 맞춘다 — 예측의 회차를 DB 트리거가 이 표로 정한다(windows.json을 갱신한 첫 실행에 곧바로 반영되게)
    if (!summaryOnly) {
      try {
        const w = await syncWindows(supabase, { log: console });
        if (w.written) console.log(`\n이적 창 사본: ${w.written}개 갱신(전체 ${w.total})`);
        if (!scheduledWindow(Date.now())) console.warn(`  ⚠ ${trackedWindowKey(Date.now())} 창의 공식 일정이 windows.json에 없다 — 리그가 공표했는지 확인한다(그때까지 성사 예측이 닫혀 있다)`);
      } catch (e) {
        console.error(`✗ 이적 창 사본 맞추기 실패: ${e instanceof Error ? e.message : String(e)}`);
        process.exitCode = 1;
      }
    }
    const r = await runDerivation(supabase, { dryRun: summaryOnly, rejudge: again, replay: reread, judge, judgeLimit: limit, rejudgeStalePrompt: stalePrompt, loanOnly: loansOnly, opinionOnly: opinionsOnly, linkedOnly: linkedRowsOnly });
    const s = r.summary;
    const stages = Object.entries(s.stages).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${v}`).join(" · ") || "—";
    console.log(`\n딜 파생${summaryOnly ? "(드라이런)" : ""}: 딜 ${s.deals} · 구단 ${s.clubs} · 연결된 보도 ${s.linkedRows}건`);
    console.log(`  단계: ${stages}`);
    console.log(`  방향 채움 ${s.withDirection}(한쪽이라도 ${s.withAnyClub}, 출발은 현 소속 폴백 ${s.fromFallback}건) · 이적료 채움 ${s.withFee}`);
    const skipped = Object.entries(r.skipped).map(([k, v]) => `${k} ${v}`).join(" · ");
    if (skipped) console.log(`  건너뜀: ${skipped}`);
    if (r.lookup) console.log(`  이름 사전(위키데이터): 조회 ${r.lookup.tried} · 찾음 ${r.lookup.found} · 없음 ${r.lookup.notFound} · 실패 ${r.lookup.failed}`);
    if (r.clubLookup) console.log(`  현 소속(위키백과 정보상자): 조회 ${r.clubLookup.tried} · 찾음 ${r.clubLookup.found} · 없음 ${r.clubLookup.notFound} · 실패 ${r.clubLookup.failed}`);
    if (r.replayed) console.log(`  원출력 재생(API 호출 없음): 대상 ${r.replayed.read} · 달라져 다시 쓴 것 ${r.replayed.changed} · 기사를 못 받아 건너뜀 ${r.replayed.skipped} · 원문이 달라져 건너뜀 ${r.replayed.inputChanged} · 그중 요약만 고침 ${r.replayed.summaryOnly} · 지금 해석으로 이동 ${r.replayed.move} · 아님 ${r.replayed.notMove}(회고 ${r.replayed.retrospective} · 권유뿐 ${r.replayed.outsider} · 제목뿐 ${r.replayed.titleOnly}) · 불가 ${r.replayed.invalid}`);
    if (r.nameSync?.synced) console.log(`  이름 사전 맞춤(사람 사전 → 캐시): 표기 ${r.nameSync.synced}건 · 요약 ${r.nameSync.summariesFixed}건`);
    const j = r.judged;
    if (j && "read" in j) {
      console.log(`  LLM 판정·요약 · ${judgeLib.JUDGE_MODEL}: 대상 ${j.read} · 이동 ${j.move}(요약 ${j.summarized}, 요약 버림 ${j.summaryInvalid}) · 아님 ${j.notMove}(회고 ${j.retrospective ?? 0} · 권유뿐 ${j.outsider ?? 0} · 제목뿐 ${j.titleOnly ?? 0} · 선수 미특정 ${j.unnamed ?? 0}) · 판정 불가 ${j.invalid} · 실패 ${j.failed} · 기사 본문 ${j.articles}(못 받음 ${j.articleMissing}) · 배치(반값) ${j.batched}`);
    }
    reportJudgeMetrics(r);
    for (const w of r.warnings) console.warn(`  ⚠ ${w}`);
    if (summaryOnly) {
      for (const d of r.deals.slice(0, 20)) {
        console.log(`  [${d.stage}] ${d.player}${d.player_ko ? `(${d.player_ko})` : ""} ${d.from_club_code ?? "?"} → ${d.to_club_code ?? "?"} ${d.fee_text ?? ""} ${d.wage_text ?? ""} ${d.contract_text ?? ""} · 보도 ${d.report_count}`);
      }
    } else {
      const w = r.write;
      console.log(`  저장(값이 바뀐 것만): 구단 ${w.clubs} · 딜 ${w.deals}(그대로 ${w.unchanged}) · 배정 ${w.linked} · 해제 ${w.unlinked} · 삭제 ${w.deleted}${w.failed ? ` · 실패 ${w.failed}` : ""}`);
      summarize("딜", `${s.deals}건 · 저장 ${w.deals} · 배정 ${w.linked} · 삭제 ${w.deleted}${w.failed ? ` · **실패 ${w.failed}**` : ""}`);
      if (w.failed) process.exitCode = 1;
      await score();
    }
  } catch (e) {
    console.error(`✗ 딜 파생 실패: ${e.message}`);
    process.exitCode = 1;
  }
}

/**
 * 판정 지표 한 줄 — 물을 대상(요약만 다시 · 탐색 · 다음 실행으로 넘긴 것) · 판정 결과 · 반복 실패 · 토큰. 드라이런도 대상까지는 찍는다.
 * GitHub Actions에서는 판정 불가 비율이 `INVALID_WARN_RATIO`를 넘거나 반복 실패 행이 있으면 `::warning::` 줄을 낸다(실행 화면에 뜬다) —
 * 몇 건이 실패한 것은 종료 코드를 바꾸지 않는다(보드는 저장된 판정으로 그려진다). ⚠ 판정이 통째로 멈춘 실행(사용 한도·연속 실패)은 1이다 —
 * 새 딜이 열리지 않는 채로 초록이면 아무에게도 알림이 가지 않는다.
 */
function reportJudgeMetrics(r) {
  const n = r.needStats;
  const j = r.judged && "read" in r.judged ? r.judged : null;
  const parts = [];
  if (n) parts.push(`대상 ${n.asked}${n.total > n.asked ? `/${n.total}` : ""}(요약만 다시 ${n.summaryOnly} · 탐색 ${n.explore}${(j?.deferred ?? n.deferred) ? ` · 다음 실행으로 ${j?.deferred ?? n.deferred}` : ""})`);
  if (n?.screen) parts.push(`선별 대상 ${n.screen}${j ? `(물음 ${j.screened} · 걸러 냄 ${j.screenDropped} · 토큰 입력 ${j.screenInputTokens}·출력 ${j.screenOutputTokens})` : ""}`);
  if (j) parts.push(`이동 ${j.move} · 아님 ${j.notMove} · 판정 불가 ${j.invalid} · 실패 ${j.failed} · 일시 실패 이월 ${j.transient?.length ?? 0}${j.articleSkipped ? ` · 본문 재시도 건너뜀 ${j.articleSkipped}` : ""}`);
  parts.push(`반복 실패(${REPEATED_FAILURE_ATTEMPTS}회 이상) ${r.repeatedFailures ?? 0}`);
  if (j) parts.push(`토큰 입력 ${j.inputTokens}(캐시 읽음 ${j.cacheReadTokens} · 캐시 씀 ${j.cacheWriteTokens}) · 출력 ${j.outputTokens}`);
  console.log(`  판정 지표: ${parts.join(" · ")}`);
  summarize("판정", parts.join(" · "));
  if (j?.usageLimited || j?.failStreakStopped) process.exitCode = 1;
  if (process.env.GITHUB_ACTIONS !== "true") return;
  const decided = j ? j.move + j.notMove + j.invalid : 0;
  if (decided && j.invalid / decided > INVALID_WARN_RATIO) {
    console.log(`::warning title=LLM 판정::판정 불가 비율 ${Math.round((j.invalid / decided) * 100)}%(${j.invalid}/${decided}) — 경고 목록의 사유를 확인하세요`);
  }
  // 일시 실패(시간 초과·연결·서버 오류)로 이번 실행에서 판정을 못 받은 보도 — 다음 실행이 먼저 다시 묻지만, 매시 되풀이되면 API나 네트워크를 봐야 한다
  if (j?.transient?.length) {
    console.log(`::warning title=LLM 판정::일시 실패로 판정을 못 받은 보도 ${j.transient.length}건 — 다음 실행이 먼저 다시 묻는다(${j.transient.map((id) => `#${id}`).join(" ")})`);
  }
  if (r.repeatedFailures) {
    console.log(`::warning title=LLM 판정::같은 보도가 연달아 ${REPEATED_FAILURE_ATTEMPTS}번 이상 판정에 실패했습니다(${r.repeatedFailures}건) — 실패 사유를 확인하세요`);
  }
  // 계정 사용 한도·연속 실패는 판정이 통째로 멈춘 상태다 — 새 딜이 열리지 않는데 작업은 초록으로 끝나므로 실행 화면에 띄운다
  if (j?.rateLimited) console.log("::warning title=LLM 판정::레이트 리밋(429)에 걸려 남은 판정을 다음 실행으로 넘겼습니다");
  if (j?.usageLimited) console.log("::warning title=LLM 판정::Anthropic 계정 사용 한도(또는 크레딧)에 닿아 판정을 멈췄습니다 — 콘솔에서 한도를 확인하세요");
  if (j?.failStreakStopped) console.log("::warning title=LLM 판정::판정이 연달아 실패해 멈췄습니다(모델 id·요청 형식을 확인하세요)");
  else if (j?.failed) console.log(`::warning title=LLM 판정::판정 호출·저장 실패 ${j.failed}건 — 경고 목록의 사유를 확인하세요`);
}

/**
 * 예측 채점 — 파생이 쓴 딜의 결과 시각으로 모든 예측을 다시 매겨 랭킹을 쓴다(바뀐 행만). 실패는 종료 코드 1이다 —
 * 랭킹이 멎어도 화면은 옛 점수를 그대로 그려 아무도 알아채지 못한다.
 */
async function score() {
  try {
    const s = await runScoring(supabase, { log: console });
    if (s.predictions) console.log(`  예측 채점: 표 ${s.predictions} · 랭킹 ${s.users}명(갱신 ${s.written} · 제외 ${s.removed})${s.frozen ? ` · 회차 결과 굳힘 ${s.frozen}` : ""}`);
  } catch (e) {
    console.error(`✗ 예측 채점 실패: ${e instanceof Error ? e.message : String(e)}`);
    process.exitCode = 1;
  }
}

function printResults(results) {
  console.log(`\n${"소스".padEnd(22)} ${"결과".padEnd(4)} ${"수집".padStart(5)} ${"대상".padStart(5)} ${"신규".padStart(5)} ${"ms".padStart(6)}  건너뜀`);
  console.log("─".repeat(80));
  for (const r of results) {
    const skipped = Object.entries(r.skipped).map(([k, v]) => `${k} ${v}`).join(" · ");
    console.log(
      `${r.sourceId.padEnd(22)} ${(r.ok ? "OK" : "실패").padEnd(4)} ${String(r.fetched).padStart(5)} ${String(r.rows).padStart(5)} ${String(r.inserted).padStart(5)} ${String(r.ms).padStart(6)}  ${skipped}`,
    );
    for (const w of r.warnings) console.log(`   ⚠ ${w}`);
    if (r.error) console.log(`   ✗ ${r.error}`);
  }
  const failed = results.filter((r) => !r.ok);
  console.log(`\n${results.length}개 소스 중 ${results.length - failed.length}개 성공 · 신규 ${results.reduce((s, r) => s + r.inserted, 0)}건`);
}

/**
 * 실행 요약(`$GITHUB_STEP_SUMMARY`)에 한 줄 — 실행 화면 첫 장에 뜬다. 로그를 열지 않고도 "돌았는데 아무것도 안 들어온" 실행을 본다.
 * 로컬에서는 아무것도 하지 않는다.
 */
function summarize(label, value) {
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `- **${label}** ${String(value).replace(/\s+/g, " ")}\n`);
}

/** 소스 실패의 종료 코드 — 사람이 고쳐야 하는 실패만 1이고, 일시 실패는 경고다(판정은 `splitFailures`) */
function reportFailures(results, lastPublished) {
  const { broken, passing } = splitFailures(results, { lastPublished, nowMs: Date.now() });
  if (broken.length) process.exitCode = 1;
  summarize("소스", `${results.filter((r) => r.ok).length}/${results.length} 성공 · 새 보도 ${results.reduce((s, r) => s + r.inserted, 0)}건${broken.length ? ` · **고쳐야 함** ${broken.map((b) => b.sourceId).join(", ")}` : ""}${passing.length ? ` · 일시 실패 ${passing.map((r) => r.sourceId).join(", ")}` : ""}`);
  for (const r of results) for (const w of r.warnings) summarize(`⚠ ${r.sourceId}`, w);
  for (const { sourceId, why } of broken) console.error(`✗ ${sourceId}: ${why}`);
  // `::warning` — GitHub Actions 실행 요약에 주석으로 뜬다(로컬에서는 그냥 한 줄이다)
  for (const r of passing) console.log(`::warning title=소스 일시 실패::${r.sourceId} — ${r.error}`);
}

/** 등록된 소스가 여전히 "그 사람 본인"인지, 미러가 출처를 밝히는지 확인한다 — 빈도가 높다고 좋은 소스가 아니다 */
async function verify() {
  console.log(`정기 실행 주기 상한: ${maxRunIntervalMinutes()}분 (가장 짧은 피드 보관시간 ÷ 3)\n`);
  for (const s of SOURCES.filter((x) => x.kind === "bluesky")) {
    try {
      const v = await verifyBlueskyAccount(s.config.handle);
      // 배지 없이 사람이 확인해 등록한 계정 — 배지를 기대하지 않는다. 계정이 살아 있는지와 배지가 새로 붙었는지만 알린다
      if (s.verification?.method) {
        console.log(`${s.id.padEnd(20)} ○ 수동 확인(${s.verification.method}, ${s.verification.checkedAt})  배지 ${v.issuerHandle ?? "—"}  팔로워 ${v.followersCount}`);
        continue;
      }
      const ok = v.verifiedStatus === "valid";
      const drift = s.verification && v.issuerHandle && s.verification.issuerHandle !== v.issuerHandle;
      console.log(`${s.id.padEnd(20)} ${ok ? "✓ 인증" : "✗ 인증 없음"}  발급자 ${v.issuerHandle ?? "—"}  팔로워 ${v.followersCount}`);
      if (!ok || drift) {
        console.log(`   ⚠ ${drift ? `발급자가 바뀌었다(등록: ${s.verification.issuerHandle})` : "사칭·미러봇 가능성"} — tier를 낮추거나 끈다`);
        process.exitCode = 1;
      }
    } catch (e) {
      console.log(`${s.id.padEnd(20)} ✗ 조회 실패: ${e.message}`);
      process.exitCode = 1;
    }
  }
  for (const s of SOURCES.filter((x) => x.kind === "telegram")) {
    try {
      const c = await inspectTelegramChannel(s.config.channel);
      console.log(`${s.id.padEnd(20)} 퍼머링크 ${(c.permalinkRatio * 100).toFixed(0)}% · unofficial 표기 ${c.declaresUnofficial ? "예" : "아니오"}`);
      if (c.declaresUnofficial && s.config.official) {
        console.log("   ⚠ 레지스트리는 공식인데 채널은 unofficial을 표기한다");
        process.exitCode = 1;
      }
      // 퍼머링크를 달지 않는 채널(`permalinks: false` — 본인 사이트 글을 옮기는 채널)은 이 경고 대상이 아니다
      if (s.config.official && s.config.permalinks !== false && c.permalinkRatio < 0.5) {
        console.log("   ⚠ 퍼머링크가 절반 미만인데 공식 채널로 귀속 중이다 — 근거가 약하다");
        process.exitCode = 1;
      }
    } catch (e) {
      console.log(`${s.id.padEnd(20)} ✗ 조회 실패: ${e.message}`);
      process.exitCode = 1;
    }
  }
}
