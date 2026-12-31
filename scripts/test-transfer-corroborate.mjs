/**
 * 확정 문턱(`scripts/lib/transfer/corroborate.mjs`) 회귀 테스트 — 결렬·부인·합의 임박은 서로 다른 세 곳이 말했을 때만 딜의 단계가 된다.
 *
 *   node scripts/test-transfer-corroborate.mjs
 *
 * DB·API 없이 합성 행으로 돈다. 앞쪽은 운영에서 한 매체의 한 줄이 딜을 뒤집었던 실제 보도 순서이고, 뒤쪽은 규칙이 지켜야 할 불변식이다
 * (행 순서와 무관 · 다시 돌려도 같음 · 문턱을 못 채운 보도는 단계에 영향이 없음).
 */
import { readFileSync } from "node:fs";
import { CONFIRM_MIN_REPORTERS, IMMINENT, OUTLET_OF, citedForms, corroborated, countReporters, reporterKey } from "./lib/transfer/corroborate.mjs";
import { deriveDeals } from "./lib/transfer/derive-deals.mjs";
import { createNameBook } from "./lib/transfer/names-ko.mjs";
import { SOURCES } from "./lib/transfer/registry.mjs";
import { ITEM_MARK, RANK, isDead } from "./lib/transfer/story.mjs";

let pass = 0;
let fail = 0;
function check(name, got, want) {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (ok) pass += 1;
  else fail += 1;
  console.log(`${ok ? "✅" : "❌"} ${name}${ok ? "" : `\n   기대 ${JSON.stringify(want)}\n   실제 ${JSON.stringify(got)}`}`);
}

const NOW = Date.parse("2026-12-31T00:00:00Z");
const WINDOWS = [
  { key: "2026-summer", label: "2026 여름", opensAt: "2026-06-01T00:00:00Z", closesAt: "2026-09-01T18:00:00Z" },
  { key: "2027-winter", label: "2027 겨울", opensAt: "2027-01-01T00:00:00Z", closesAt: "2027-02-01T19:00:00Z" },
];
// 보도 주체의 표기 — RSS는 소스, 가십 칼럼의 항목은 인용한 신문이다
const FROM = {
  romano: { source_id: "tg:romano", attribution: "linked_mirror", attributed_to: "fabrizioromanotg" },
  romanoTitle: { source_id: "gnews:romano", attribution: "outlet", attributed_to: "Fabrizio Romano" },
  standard: { source_id: "rss:standard-football", attribution: "outlet", attributed_to: null },
  mirror: { source_id: "rss:mirror-football", attribution: "outlet", attributed_to: null },
  mirrorCited: { source_id: "rss:bbc-gossip", attribution: "cited", attributed_to: "Mirror" },
  mirrorByline: { source_id: "rss:mirror-football", attribution: "outlet", attributed_to: "John Cross" },
  fl: { source_id: "rss:fl-arsenal", attribution: "outlet", attributed_to: null },
  gffn: { source_id: "rss:gffn", attribution: "outlet", attributed_to: null },
  guardian: { source_id: "rss:guardian-football", attribution: "outlet", attributed_to: "Ed Aarons" },
  sky: { source_id: "rss:sky-transfers", attribution: "outlet", attributed_to: null },
  marca: { source_id: "rss:bbc-gossip", attribution: "cited", attributed_to: "Marca – in Spanish" },
};
let n = 0;
/** 보도 한 건 — `at`은 12월의 일(소수면 시각) */
const report = (who, at, stage, to = "Arsenal", extra = {}) => {
  n += 1;
  return {
    // 가십 칼럼의 행은 항목 표지가 있어야 한 보도다 — 없으면 칼럼 전체(가십 모음)로 보고 거른다
    id: n, ...FROM[who], external_id: FROM[who].attribution === "cited" ? `column-${n}${ITEM_MARK}1` : `r-${n}`, stage: "rumour", players: ["Antonio Nusa"], relevance: 0.8, body: `Report ${n}: ${to ?? "clubs"} and Antonio Nusa of RB Leipzig.`,
    published_at: new Date(Date.UTC(2026, 11, 1) + (at - 1) * 86_400_000).toISOString(),
    verdict: "move", verdict_player: "antonio nusa", verdict_player_name: "Antonio Nusa", verdict_at: "2026-12-30T00:00:00Z", verdict_raw: "{}", summary_ko: `요약 ${n}`,
    verdict_stage: stage, verdict_from: "RB Leipzig", verdict_to: to, verdict_suitors: [], verdict_form: "permanent", ...extra,
  };
};
const names = createNameBook({ players: { "antonio nusa": { ko: "안토니오 누사" } } });
const derive = (rows, existingKeys = new Map()) => deriveDeals(rows, { nowMs: NOW, windows: WINDOWS, names, requireVerified: true, requireVerdict: true, existingKeys });
const deal = (rows, existing) => derive(rows, existing).deals[0] ?? {};
const stage = (rows) => deal(rows).stage;

// ── 운영 사고의 보도 순서 ─────────────────────────────────────────────────
const NUSA = () => [
  report("mirror", 17.1, "personal_terms"), report("guardian", 17.2, "denied"), report("mirrorCited", 17.3, "personal_terms"),
  report("gffn", 18.1, "denied", null), report("fl", 18.2, "denied"), report("mirror", 18.3, "personal_terms"), report("standard", 18.4, "personal_terms"),
  report("romano", 30.1, "talks"), report("romanoTitle", 30.2, "agreement"), report("standard", 30.5, "denied", null),
];
check("누사 — 로마노의 접촉 보도 뒤 한 매체의 '1월엔 안 판다'로 결렬되지 않는다(합의도 두 곳뿐이라 협상 중)", [stage(NUSA()), deal(NUSA()).to_club_code, deal(NUSA()).report_count], ["talks", "arsenal", 10]);
check("페르난데스 — 다른 구단 하나가 거절당했다는 보도가 진행 중인 제안을 덮지 않는다", ((d) => [d.stage, d.to_club_code])(deal([report("mirror", 28, "talks", "Everton"), report("standard", 29, "talks", "Everton"), report("romano", 30.1, "offer", "Everton"), report("marca", 30.5, "collapsed", "Newcastle United")])), ["offer", "everton"]);
check("모스케라 — 두 매체의 잔류 보도 뒤 협상이 이어지면 그 앞의 부인은 새로 세는 데 들지 않는다", stage([report("fl", 9.1, "denied", null), report("mirror", 9.2, "denied", null), report("sky", 19, "talks"), report("gffn", 23, "denied", null)]), "talks");
check("비르츠 — 바이에른을 부인한 두 곳과 첼시를 부인한 한 곳은 합치지 않는다", stage([report("mirror", 18.1, "denied", "Bayern Munich"), report("fl", 18.2, "denied", "Bayern Munich"), report("marca", 18.5, "denied", "Chelsea")]), "rumour");

// ── 몇 곳인가 ─────────────────────────────────────────────────────────────
const RUMOUR = () => report("sky", 5, "rumour");
const DEAD3 = (to = "Arsenal", at = 20) => [report("mirror", at, "denied", to), report("standard", at + 0.1, "denied", to), report("romano", at + 0.2, "denied", to)];
check("부인 — 세 곳이 말하면 부인이다", stage([RUMOUR(), ...DEAD3()]), "denied");
check("부인 — 두 곳이면 루머를 지킨다", stage([RUMOUR(), ...DEAD3().slice(0, 2)]), "rumour");
check("부인 — 로마노 혼자 세 번 말해도 한 곳이다", stage([RUMOUR(), report("romano", 20, "denied"), report("romano", 21, "denied"), report("romano", 22, "denied")]), "rumour");
check("부인 — 미러의 기사·미러를 인용한 가십·미러 기자의 글은 한 곳이다", stage([RUMOUR(), report("mirror", 20, "denied"), report("mirrorCited", 20.1, "denied"), report("mirrorByline", 20.2, "denied")]), "rumour");
check("부인 — 제목만 온 보도는 세지 않는다", stage([RUMOUR(), report("mirror", 20, "denied"), report("standard", 20.1, "denied"), report("romanoTitle", 20.2, "denied")]), "rumour");
check("부인 — 구단을 말하지 않은 보도는 어느 구단의 부인과도 합친다", stage([RUMOUR(), report("mirror", 20, "denied", null), report("standard", 20.1, "denied"), report("romano", 20.2, "denied", null)]), "denied");
check("부인 — 세 매체가 같은 문장을 옮겨 한 건으로 접혀도 세 곳이다", ((d) => [d.stage, d.report_count])(deal([RUMOUR(), ...DEAD3().map((r) => ({ ...r, verdict_evidence: "RB Leipzig have confirmed that Antonio Nusa will not be sold in January" }))])), ["denied", 2]);
check("부인 — 세 곳이 확정한 뒤 살아 있는 보도가 나오면 되살아난다", stage([RUMOUR(), ...DEAD3(), report("sky", 25, "rumour")]), "rumour");
check("부인 — 되살아난 뒤의 부인은 다시 세 곳이 있어야 한다", [stage([RUMOUR(), ...DEAD3(), report("sky", 25, "rumour"), report("fl", 26, "denied")]), stage([RUMOUR(), ...DEAD3(), report("sky", 25, "rumour"), ...DEAD3("Arsenal", 26)])], ["rumour", "denied"]);
check("부인 보도뿐인 딜 — 한 곳이면 없애지 않고 루머로 둔다", ((d) => [d.stage, d.from_club_code, d.to_club_code])(deal([report("mirror", 20, "denied")])), ["rumour", "rb-leipzig", "arsenal"]);

// ── 결렬과 부인 ───────────────────────────────────────────────────────────
check("결렬 — 협상을 두 곳이 전했던 딜을 세 곳이 부인하면 결렬이다", stage([report("sky", 5, "talks"), report("gffn", 6, "talks"), ...DEAD3()]), "collapsed");
check("부인 — 협상을 한 곳만 전했으면 결렬이라 부르지 않는다", stage([report("sky", 5, "talks"), ...DEAD3()]), "denied");

// ── 합의 임박 ─────────────────────────────────────────────────────────────
const AGREED3 = (to = "Arsenal", at = 20) => [report("mirror", at, "agreement", to), report("standard", at + 0.1, "personal_terms", to), report("sky", at + 0.2, "agreement", to)];
check("합의 임박 — 세 곳이 말하면 합의 임박이다(합의·개인 조건은 서로를 뒷받침한다)", IMMINENT.has(stage([RUMOUR(), ...AGREED3()])), true);
check("합의 임박 — 두 곳이면 협상 중이다", stage([RUMOUR(), ...AGREED3().slice(0, 2)]), "talks");
check("합의 임박 — 로마노 혼자면 협상 중이다", stage([report("romano", 20, "agreement")]), "talks");
check("합의 임박 — 메디컬도 한 곳이면 협상 중이다", stage([RUMOUR(), report("romano", 20, "medical")]), "talks");
check("합의 임박 — 못 채워도 제안 보도가 있으면 제안이다", stage([report("sky", 10, "offer"), report("mirror", 20, "agreement")]), "offer");
check("합의 임박 — 구단이 갈리면 합치지 않는다", stage([report("mirror", 20, "agreement", "Arsenal"), report("standard", 20.1, "agreement", "Arsenal"), report("sky", 20.2, "agreement", "Chelsea")]), "talks");
check("합의 임박 — 깨지기 전의 합의가 되살아난 이적설의 합의를 뒷받침하지 않는다", stage([...AGREED3("Arsenal", 5), ...DEAD3("Arsenal", 10), report("fl", 15, "agreement")]), "talks");
check("합의 완료·오피셜은 이 문턱을 보지 않는다", [stage([RUMOUR(), report("romano", 20, "here_we_go")]), stage([RUMOUR(), report("sky", 20, "official")])], ["here_we_go", "official"]);
check("오피셜 — 뒤이은 부인 세 곳도 뒤집지 못한다", stage([report("sky", 5, "official"), ...DEAD3()]), "official");

// ── 보도 주체 ─────────────────────────────────────────────────────────────
check("보도 주체 — 언어·경로 꼬리와 'via'를 걷는다", ["Marca", "Marca – in Spanish", "Marca, external", "Marca via Goal", "Marca, external, via Goal"].map((o) => reporterKey({ source_id: "rss:bbc-gossip", attribution: "cited", attributed_to: o })), Array(5).fill("마르카"));
check("보도 주체 — 등재되지 않은 신문도 표기 차이를 접는다", new Set(["The Open Goal", "Open Goal", "open-goal"].map((o) => reporterKey({ source_id: "rss:bbc-gossip", attribution: "cited", attributed_to: o }))).size, 1);

const cite = (o) => ({ source_id: "rss:bbc-gossip", attribution: "cited", attributed_to: o });
check("보도 주체 — 구독 표시·띄어 쓴 언어 꼬리도 걷는다", ["L'Equipe in French", "La Repubblica – in Italian, subscription required", "Diario Sport"].map((o) => reporterKey(cite(o))), ["레키프", "라 레푸블리카", "스포르트"]);
const bsky = (handle) => ({ source_id: "bsky:x", attribution: "verified_author", attributed_to: handle });
check("보도 주체 — 기자 개인 계정과 소속 매체는 한 곳이다", [reporterKey(bsky("alasdairgold.bsky.social")), reporterKey(bsky("david-ornstein.bsky.social")), reporterKey(cite("Chronicle"))], ["풋볼 런던", reporterKey(cite("The Athletic")), reporterKey({ source_id: "rss:chronicle-nufc" })]);
check("보도 주체 — 같은 기자의 기사가 자매지에 실리면 한 곳이다", countReporters(["rss:men-manutd", "rss:echo-liverpool", "rss:gffn"].map((source_id, i) => ({ row: { source_id, attribution: "outlet", attributed_to: i < 2 ? "Mark Whiley" : null } }))), 2);
const reporters = JSON.parse(readFileSync(new URL("./lib/transfer/reporters.json", import.meta.url), "utf8"));
check("보도 주체 — 소속 매체가 적힌 기자 계정은 전부 OUTLET_OF에 있다", SOURCES.filter((x) => x.kind === "bluesky" && x.defaultAttribution === "verified_author" && /\(.+\)$/u.test(x.label)).map((x) => reporters.journalists[x.config.handle]).filter((ko) => !OUTLET_OF[ko]), []);
const tailTs = readFileSync(new URL("../src/entities/transfer/lib/reporter.ts", import.meta.url), "utf8").match(/function citedTailVariants\(outlet: string\): string\[\] \{([\s\S]*?)\n\}/u);
const tails = ["Marca", "Marca – in Spanish", "Marca, external", "L'Equipe in French", "Alan Nixon on Patreon", "La Repubblica – in Italian, subscription required"];
check("꼬리 걷기 — 화면(reporter.ts)과 같은 값을 낸다", tails.map((x) => new Function("outlet", tailTs[1])(x)), tails.map(citedForms));

// ── 구간·구단이 섞일 때 ───────────────────────────────────────────────────
const L = (who, at, st, form, to = "Arsenal", extra = {}) => report(who, at, st, to, { verdict_form: form, ...extra });
check("합의 임박 — 끝난 임대의 오피셜이 새 완전 이적 합의를 뒷받침하지 않는다", stage([L("romano", 1, "here_we_go", "loan"), L("sky", 1.1, "official", "loan"), L("standard", 1.2, "official", "loan"), L("mirror", 28, "agreement", "permanent", "Arsenal", { body: "Arsenal agree permanent deal to buy Antonio Nusa." })]), "talks");
check("합의 임박 — 확정된 구단이 있어도 다른 구단의 단독 메디컬은 확정되지 않는다", ((d) => [d.stage, d.to_club_code])(deal([...AGREED3(), report("fl", 21, "medical", "Chelsea")])), ["personal_terms", "arsenal"]);
check("합의 임박 — 접힌 같은 문장의 보도도 센다", IMMINENT.has(stage([RUMOUR(), ...AGREED3().map((r) => ({ ...r, verdict_stage: "agreement", verdict_evidence: "Arsenal have reached a full agreement with RB Leipzig to sign Antonio Nusa" }))])), true);
check("부인 — 서로 다른 구단들을 말한 부인은 행선지가 비어도 합치지 않는다", stage([RUMOUR(), ...[["mirror", ["Arsenal", "Chelsea"]], ["standard", ["Real Madrid", "Barcelona"]], ["romano", ["Juventus", "AC Milan"]]].map(([who, s], i) => report(who, 20 + i / 10, "denied", null, { verdict_suitors: s }))]), "rumour");
check("부인 — 확정된 구간에 섞인 다른 구단의 단독 부인은 행선지를 가져가지 않는다", ((d) => [d.stage, d.to_club_code])(deal([report("sky", 5, "rumour", "Bayern Munich"), ...DEAD3("Bayern Munich"), report("fl", 20.5, "denied", "Chelsea")])), ["denied", "bayern-munchen"]);
check("부인 — 제목만 온 보도는 부인 구간을 끊지 않는다", stage([RUMOUR(), ...DEAD3().slice(0, 2), report("romanoTitle", 20.15, "rumour"), DEAD3()[2]]), "denied");
check("부인 — 첫 부인과 같은 시각의 루머는 구간을 끊지 않는다", stage([report("sky", 20, "rumour"), ...DEAD3()]), "denied");
check("부인 — 매체와 그 매체 기자의 기사는 한 곳이다(두 곳뿐)", stage([RUMOUR(), report("mirror", 20, "denied"), report("mirrorByline", 20.1, "denied"), report("standard", 20.2, "denied")]), "rumour");
check("결렬 — 깨졌다고 말한 곳이 하나면 부인이다", stage([RUMOUR(), ...DEAD3().map((r, i) => (i ? r : { ...r, verdict_stage: "collapsed" }))]), "denied");

// ── 저장된 딜 ─────────────────────────────────────────────────────────────
const storedAs = (rows, st) => new Map([[deal(rows).deal_key, { id: 1, stage: st, settled_at: null }]]);
const pending = () => [report("romano", 20, "agreement"), report("sky", 21, null, null, { verdict: null, verdict_at: null, verdict_player: null, stage: "rumour" })];
check("저장된 딜 — 근거가 한 곳인 합의 임박·결렬은 판정을 기다리는 보도가 있어도 풀린다", ["medical", "agreement", "collapsed"].map((st) => { const rows = pending(); return deal(rows, storedAs(rows, st)).stage; }), ["talks", "talks", "talks"]);
const outside = () => [report("sky", 5, "rumour", "Benfica", { verdict_from: "Ajax", body: "Benfica want Antonio Nusa of Ajax." }), report("mirror", 20, "denied", "Arsenal", { verdict_from: "Ajax", body: "Arsenal are not in for Antonio Nusa of Ajax." })];
check("저장된 딜 — 5대 리그 구단이 걷힌 부인에만 있어도 지우지 않는다", ((rows) => { const key = deal([report("sky", 5, "rumour")]).deal_key; return derive(rows, new Map([[key, { id: 1, stage: "denied", settled_at: null }]])).deals.map((d) => d.stage); })(outside()), ["rumour"]);

check("보도 주체 — 통신사 기사가 함께 실려도 저마다 취재한 세 매체는 세 곳이다", ((own) => { const pa = own.map((it) => ({ row: { ...it.row, attributed_to: "Press Association" } })); return [countReporters([...own, ...pa]), countReporters(pa)]; })([["rss:mirror-football", "John Cross"], ["rss:men-manutd", "Tyrone Marshall"], ["rss:guardian-football", "Ed Aarons"]].map(([source_id, attributed_to]) => ({ row: { source_id, attribution: "outlet", attributed_to } }))), [3, 1]);
check("보도 주체 — 이름으로 인용된 기자와 그 매체의 기사는 한 곳이다", countReporters([{ row: cite("John Cross") }, { row: { ...FROM.mirror } }]), 1);
check("보도 주체 — 표기를 아는 기자(bylines)는 소속도 적혀 있다(확인하지 못한 기자 제외)", Object.values(reporters.bylines).filter((ko) => !OUTLET_OF[ko]), ["사이먼 콜링스"]);
check("저장된 딜 — 다른 구단의 부인이 확정돼도 5대 리그 구단이 걷힌 부인에 있으면 지우지 않는다", ((key) => derive([report("sky", 5, "talks", "Benfica", { verdict_from: "Ajax" }), ...DEAD3("Benfica").map((r) => ({ ...r, verdict_from: "Ajax" })), report("gffn", 21, "denied", "Arsenal", { verdict_from: "Ajax" })].map((r) => ({ ...r, body: `Report ${r.id} on Antonio Nusa of Ajax.` })), new Map([[key, { id: 1, stage: "talks", settled_at: null }]])).deals.length)(deal([RUMOUR()]).deal_key), 1);
check("저장된 딜 — 합의 임박 딜은 판정을 기다리는 동안 결렬로 떨어지지 않는다", ((rows) => deal(rows, storedAs(rows, "agreement")).stage)([...AGREED3("Arsenal", 10), ...DEAD3(), report("romano", 21, null, null, { verdict: null, verdict_at: null, verdict_player: null })]), "talks");
check("합의 임박 — 같은 구단과의 합의가 임대로 한 번 읽혀도 풀리지 않는다", IMMINENT.has(stage([...AGREED3("Arsenal", 10), L("fl", 11, "agreement", "loan")])), true);
check("합의 임박 — 다른 구단의 결렬이 이 구단의 합의를 끊지 않는다", IMMINENT.has(stage([...AGREED3("Arsenal", 10).slice(0, 2), ...DEAD3("Chelsea", 15), report("fl", 20, "agreement")])), true);
check("부인 — 루머 뒤의 세 곳이 앞의 부인과 같은 문장이라 접혀도 부인이다", stage([["mirror", 20], ["standard", 21], ["guardian", 21.1], ["gffn", 21.2]].map(([w, at]) => report(w, at, "denied", "Arsenal", { verdict_evidence: "RB Leipzig have confirmed that Antonio Nusa will not be sold in January" })).concat(report("sky", 20.5, "rumour"))), "denied");

// ── 불변식 — 무작위 보도 묶음(씨앗 고정) ───────────────────────────────────
let seed = 20261231;
const rand = (k) => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor((seed / 2147483648) * k); };
const WHO = Object.keys(FROM);
const STAGES = ["rumour", "rumour", "talks", "offer", "agreement", "agreement", "agreement", "personal_terms", "medical", "here_we_go", "denied", "denied", "denied", "denied", "collapsed"];
const shuffled = (a) => { const b = [...a]; for (let i = b.length - 1; i > 0; i--) { const j = rand(i + 1); [b[i], b[j]] = [b[j], b[i]]; } return b; };
const broken = { order: 0, rerun: 0, dead: 0, imminent: 0, lost: 0, count: 0, mutated: 0 };
const seen = {};
const SHOWN = (d) => JSON.stringify([d.stage, d.from_club_code, d.to_club_code, d.settled_at, d.report_count, d.suitorCodes, d.fee_text, d.form]);
for (let t = 0; t < 1500; t++) {
  const rows = Array.from({ length: 1 + rand(9) }, () => report(WHO[rand(WHO.length)], 1 + rand(29), STAGES[rand(STAGES.length)], ["Arsenal", "Arsenal", "Chelsea", null][rand(4)]));
  const items = rows.map((row) => ({ row, stage: row.verdict_stage }));
  const before = JSON.stringify(items);
  corroborated(items);
  if (JSON.stringify(items) !== before) broken.mutated += 1;
  const d = deal(rows);
  if (!d.stage) { broken.lost += 1; continue; }
  seen[d.stage] = (seen[d.stage] ?? 0) + 1;
  // 같은 신문을 인용한 가십 항목끼리는 한 보도로 접힌다(`foldEchoes`) — 그 밖의 보도는 단계에 쓰이지 않아도 보도 수에 남는다
  if (d.report_count > rows.length || d.report_count < rows.filter((r) => r.attribution !== "cited").length) broken.count += 1;
  if (SHOWN(deal(shuffled(rows))) !== SHOWN(d)) broken.order += 1;
  // 저장된 딜을 물려받아 다시 돌려도 같다 — 매시 크론에서 단계가 왕복하지 않는다
  if (SHOWN(deal(rows, new Map([[d.deal_key, { id: 1, stage: d.stage, settled_at: d.settled_at, form: d.form, to_club_code: d.to_club_code }]]))) !== SHOWN(d)) broken.rerun += 1;
  const sources = (test) => countReporters(rows.filter((r) => test(r.verdict_stage)).map((row) => ({ row })));
  if (isDead(d.stage) && sources(isDead) < CONFIRM_MIN_REPORTERS) broken.dead += 1;
  if (IMMINENT.has(d.stage) && sources((s) => RANK.indexOf(s) >= RANK.indexOf("agreement")) < CONFIRM_MIN_REPORTERS) broken.imminent += 1;
}
check("불변식 — 무작위 1,500묶음: 순서 무관 · 재실행 동일 · 세 곳 미만의 결렬·부인·합의 임박 없음 · 사라지는 딜 없음 · 보도 수 보존 · 입력을 고치지 않음", broken, { order: 0, rerun: 0, dead: 0, imminent: 0, lost: 0, count: 0, mutated: 0 });
check("불변식 — 무작위 묶음이 모든 갈래를 지난다", ["rumour", "talks", "offer", "agreement", "personal_terms", "medical", "here_we_go", "denied", "collapsed"].filter((s) => !seen[s]), []);

// ── 화면과 같은 단계 묶음인가 ─────────────────────────────────────────────
const stageTs = readFileSync(new URL("../src/entities/transfer/lib/stage.ts", import.meta.url), "utf8");
check("합의 임박 단계는 화면(stage.ts)이 '합의 임박'으로 접는 단계와 같다", [...stageTs.matchAll(/^ {2}(\w+): "imminent",/gmu)].map((m) => m[1]).sort(), [...IMMINENT].sort());

console.log(`\n확정 문턱 ${pass}/${pass + fail} 통과 — 무작위 묶음의 단계 ${JSON.stringify(seen)}`);
if (fail) process.exit(1);
