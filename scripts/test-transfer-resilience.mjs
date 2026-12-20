/**
 * 파이프라인의 실패 경로 회귀 — 소스 장애 · 긴 공백 · 저장 도중 끊김 · 읽기 필터. DB·네트워크는 전부 가짜다.
 *   node scripts/test-transfer-resilience.mjs
 */
import { fakeSupabase, memoryBackend } from "./lib/fake-postgrest.mjs";
import { lastPublishedAt, splitFailures, syncSources } from "./lib/transfer/pipeline.mjs";
import { enabledSources } from "./lib/transfer/registry.mjs";
import { ROW_COLUMNS, runDerivation, writeDeals } from "./lib/transfer/deal-store.mjs";

let failed = 0;
let passed = 0;
const check = (name, ok, got) => { if (ok) passed++; else failed++; console.log(`${ok ? "✅" : "❌"} ${name}${ok ? "" : ` — ${JSON.stringify(got)}`}`); };
const quiet = { log() {}, warn() {}, error() {} };
const now = Date.now();
const iso = (ms) => new Date(ms).toISOString();
const rss = enabledSources().find((s) => s.id === "rss:bbc-football");
const tg = enabledSources().find((s) => s.id === "tg:romano");
async function collect(def, fetchImpl, rows = []) {
  const real = globalThis.fetch;
  globalThis.fetch = fetchImpl;
  try {
    const db = { transfer_news: rows };
    const { client } = fakeSupabase(memoryBackend(db));
    const results = await syncSources(client, [def], { log: quiet, retryDelayMs: 0 });
    // 소스 하나만 돌리면 "함께 실패" 비율에 걸린다 — 성공한 소스 아홉을 곁에 둔다(정기 실행은 마흔 남짓이 함께 돈다)
    const all = [...results, ...Array.from({ length: 9 }, (_, i) => ({ sourceId: `ok${i}`, ok: true }))];
    return { r: results[0], db, broken: splitFailures(all, { lastPublished: await lastPublishedAt(client, [def.id]), nowMs: now }).broken.length };
  } finally {
    globalThis.fetch = real;
  }
}
const stored = (source_id, days) => [{ id: 1, source_id, external_id: "old", url: "https://x/old", fetched_at: iso(now - days * 864e5), published_at: iso(now - days * 864e5) }];
const status = (s) => async () => new Response("", { status: s });

// ── 소스 장애 — 저절로 낫는 실패와 아닌 것 ──
{
  const a = await collect(rss, status(429), stored(rss.id, 1));
  check("429 — 실패지만 지나간다(최근 글이 있다)", !a.r.ok && a.broken === 0, a);
  const b = await collect(rss, status(429), stored(rss.id, 9));
  check("429 — 새 글이 9일째 없으면 고쳐야 할 실패다", !b.r.ok && b.broken === 1, b);
  const c = await collect(rss, status(403), stored(rss.id, 1));
  check("403 — 고쳐야 할 실패다", !c.r.ok && c.broken === 1, c);
  const d = await collect(rss, async () => new Response("<html><head><meta http-equiv='refresh' content='0;/captcha'></head></html>"), stored(rss.id, 1));
  check("200 + 봇 확인 페이지 — 성공으로 세지 않는다", !d.r.ok && d.broken === 0, d.r);
  const e = await collect(rss, async () => new Response("<rss><channel><title>x</title></channel></rss>"), stored(rss.id, 1));
  check("200 + 글이 없는 피드 — 경고로 남긴다", e.r.ok && e.r.warnings.length > 0, e.r);
  const f = await collect(tg, async () => new Response("<html></html>"), stored(tg.id, 1));
  check("텔레그램 메시지 0건 — 고쳐야 할 실패다", !f.r.ok && f.broken === 1, f.r);
}

// ── 긴 공백 — 커서까지 거슬러 간다 ──
{
  const msgs = Array.from({ length: 301 }, (_, i) => ({ id: 1000 + i, at: iso(now - (301 - i) * 12 * 60_000) }));
  const page = (before) => msgs.filter((m) => !before || m.id < before).slice(-20).map((m) => `<div class="tgme_widget_message" data-post="${tg.config.channel}/${m.id}"><div class="tgme_widget_message_text">Player ${m.id} to Chelsea, here we go! <a href="https://twitter.com/FabrizioRomano/status/${m.id}00000">x</a></div><a class="tgme_widget_message_date"><time datetime="${m.at}"></time></a></div>`).join("");
  const { r, db } = await collect(tg, async (u) => new Response(page(Number(new URL(u).searchParams.get("before")) || null)), [{ id: 1, source_id: tg.id, external_id: "old", url: "x", published_at: msgs[0].at, fetched_at: msgs[0].at }]);
  check("텔레그램 — 이틀 반 공백의 300건을 다 받는다", r.inserted === 300 && db.transfer_news.length === 301, [r.inserted, r.warnings]);
}

// ── 딜 합치기 — 어느 요청에서 끊겨도 관심을 잃지 않고 다음 실행이 같은 상태로 끝낸다 ──
{
  const DEAL = { from_club_code: null, to_club_code: null, stage: "rumour", report_count: 1, suitorCodes: ["arsenal"] };
  const derived = { clubs: [], deals: [{ deal_key: "new", player: "A B", ...DEAL, rowIds: [1, 2], mergedKeys: ["old"] }] };
  const fresh = () => ({
    transfer_news: [{ id: 1, deal_id: 10 }, { id: 2, deal_id: 20 }],
    transfer_deal: [{ id: 10, deal_key: "new", player: "A B", stage: "rumour" }, { id: 20, deal_key: "old", player: "A", stage: "rumour" }],
    transfer_deal_watch: [...Array.from({ length: 150 }, (_, i) => ({ user_id: `u${String(i).padStart(3, "0")}`, deal_id: 20, created_at: "2026-10-01T00:00:00Z" })), { user_id: "u000", deal_id: 10, created_at: "2026-09-01T00:00:00Z" }],
    transfer_deal_suitor: [], transfer_deal_comment: [], transfer_deal_prediction: [], transfer_club: [],
  });
  const run = async (db, hook) => {
    const { client, stat } = fakeSupabase(memoryBackend(db), { hook });
    const rows = db.transfer_news.map((r) => ({ ...r }));
    let threw = false;
    const s = await writeDeals(client, derived, rows, { log: quiet }).catch(() => { threw = true; return null; });
    return { n: stat.n, loud: threw || s.failed > 0 };
  };
  const state = (db) => JSON.stringify([db.transfer_news.map((r) => r.deal_id), db.transfer_deal.map((d) => d.deal_key), db.transfer_deal_watch.map((w) => `${w.deal_id}:${w.user_id}:${w.created_at}`).sort(), db.transfer_deal_suitor]);
  const clean = fresh();
  const { n } = await run(clean);
  check("합치기 — 관심 150명이 남는 딜로 옮겨지고 이미 담은 사람의 담은 시각은 그대로다", clean.transfer_deal.length === 1 && clean.transfer_deal_watch.length === 150 && clean.transfer_deal_watch.find((w) => w.user_id === "u000").created_at.startsWith("2026-09"), clean.transfer_deal_watch.length);
  const bad = [];
  for (let k = 1; k <= n; k++) for (const [mode, hook] of [["끊김", (_a, i) => (i >= k ? "drop" : null)], ["한 번 실패", (_a, i) => (i === k ? { status: 500, body: "<html>" } : null)], ["응답 유실", (_a, i) => (i === k ? "after:drop" : null)]]) {
    const db = fresh();
    const first = await run(db, hook);
    const people = new Set(db.transfer_deal_watch.map((w) => w.user_id)).size;
    if (people !== 150) bad.push(`${mode}#${k} 관심 ${people}명`);
    if (!first.loud && state(db) !== state(clean)) bad.push(`${mode}#${k} 조용한 실패`);
    await run(db);
    if (state(db) !== state(clean)) bad.push(`${mode}#${k} 다음 실행이 복구하지 못함`);
  }
  check(`합치기 — 요청 ${n}개 × 실패 3종 어디서 끊겨도 관심 유실 0 · 다음 실행이 복구한다`, bad.length === 0, bad);
}

// ── 관심 구단 바꾸기 — 어느 요청에서 끊겨도 관심 구단이 없는 딜로 남지 않는다 ──
{
  const derived = { clubs: [], deals: [{ deal_key: "new", player: "A B", from_club_code: null, to_club_code: null, stage: "rumour", report_count: 1, suitorCodes: ["chelsea", "arsenal"], rowIds: [1], mergedKeys: [] }] };
  const fresh = () => ({
    transfer_news: [{ id: 1, deal_id: 10 }],
    transfer_deal: [{ id: 10, deal_key: "new", player: "A B", stage: "rumour" }],
    transfer_deal_suitor: [{ deal_id: 10, club_code: "arsenal", position: 0 }, { deal_id: 10, club_code: "fulham", position: 1 }],
    transfer_deal_watch: [], transfer_deal_comment: [], transfer_deal_prediction: [], transfer_club: [],
  });
  const run = async (db, hook) => {
    const { client, stat } = fakeSupabase(memoryBackend(db), { hook });
    await writeDeals(client, derived, db.transfer_news.map((r) => ({ ...r })), { log: quiet }).catch(() => null);
    return stat.n;
  };
  const suitors = (db) => JSON.stringify(db.transfer_deal_suitor.slice().sort((a, b) => a.position - b.position).map((r) => r.club_code));
  const clean = fresh();
  const n = await run(clean);
  check("관심 구단 — 새 순서로 바뀌고 빠진 구단은 지워진다", suitors(clean) === '["chelsea","arsenal"]', suitors(clean));
  const bad = [];
  for (let k = 1; k <= n; k++) for (const [mode, hook] of [["끊김", (_a, i) => (i >= k ? "drop" : null)], ["한 번 실패", (_a, i) => (i === k ? { status: 500, body: "<html>" } : null)]]) {
    const db = fresh();
    await run(db, hook);
    if (!db.transfer_deal_suitor.some((r) => r.club_code === "arsenal")) bad.push(`${mode}#${k} 남아야 할 관심 구단이 사라짐`);
    await run(db);
    if (suitors(db) !== suitors(clean)) bad.push(`${mode}#${k} 다음 실행이 복구하지 못함`);
  }
  check(`관심 구단 — 요청 ${n}개 어디서 끊겨도 비지 않고 다음 실행이 복구한다`, bad.length === 0, bad);
}

// ── 읽기 — DB에서 거른 행이 파생의 후보를 빠뜨리지 않는다 ──
{
  const base = { source_id: "rss:bbc-football", url: "https://x/1", clubs: [], relevance: 0.1, attribution: "outlet", published_at: iso(now - 864e5), fetched_at: iso(now - 864e5), deal_id: null };
  const row = (b, i) => ({ ...base, id: i + 1, external_id: `e${i}`, url: `https://x/${i}`, stage: "unknown", players: ["Viktor Gyokeres"], body: b });
  const texts = ["Arsenal keen on Viktor Gyokeres.", "Viktor Gyokeres: €70m", "Viktor Gyokeres éyeing nothing, dealership news", "ARSENAL WANT VIKTOR GYOKERES", "Viktor Gyokeres ran 10km", "Gyokeres is a free agent"];
  const db = { transfer_news: texts.map(row), transfer_name_ko: [], transfer_deal: [], transfer_club: [], transfer_deal_comment: [], transfer_deal_prediction: [] };
  const seen = [];
  const backend = memoryBackend(db);
  const { client } = fakeSupabase(async (a) => { const r = await backend(a); if (a.table === "transfer_news" && a.method === "GET" && a.cols.includes("body")) seen.push(...r.body); return r; });
  await runDerivation(client, { dryRun: true, nowMs: now, log: quiet });
  check("읽기 — 이적 낱말이 있는 글만 받는다(대소문자·금액·낱말 경계)", JSON.stringify(seen.map((r) => r.id)) === "[1,2,4,6]", seen.map((r) => r.id));
  check("읽기 — 값이 없는 컬럼은 싣지 않는다", seen.length > 0 && !seen.some((r) => "verdict_raw" in r), Object.keys(seen[0] ?? {}));
  check("읽기 — 재생 전용 컬럼은 평소 읽지 않는다", !/verdict_input|verdict_model/.test(ROW_COLUMNS), ROW_COLUMNS);
}

console.log(`\n${passed} 통과 · ${failed} 실패`);
process.exit(failed ? 1 : 0);
