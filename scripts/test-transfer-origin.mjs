/**
 * 출발 구단 확인(`scripts/lib/transfer/origin-check.mjs`) 회귀 테스트 — 위키백과를 부르지 않는다(응답은 픽스처다).
 * 지키는 것: 이미 떠난 구단이 화면의 출발(FROM)에 서지 않는다. 확인할 수 없는 것은 건드리지 않는다.
 *
 *   node scripts/test-transfer-origin.mjs
 */
import { createNameBook } from "./lib/transfer/names-ko.mjs";
import { correctedOrigin, pendingOrigin, verifyOrigins } from "./lib/transfer/origin-check.mjs";

let pass = 0;
let fail = 0;
function check(name, ok, detail = "") {
  if (ok) pass += 1;
  else fail += 1;
  console.log(`${ok ? "✅" : "❌"} ${name}${ok ? "" : ` — ${detail}`}`);
}

const WINDOWS = [
  { key: "s", label: "2026 여름", opensAt: "2026-06-14T23:00:00Z", closesAt: "2026-09-01T22:00:00Z" },
  { key: "w", label: "2027 겨울", opensAt: "2026-12-31T23:00:00Z", closesAt: "2027-02-02T22:59:00Z" },
];
const NOW = Date.parse("2026-12-30T00:00:00Z");
const move = (over = {}) => ({ id: 1, verdict: "move", verdict_player: "declan rice", verdict_from: "West Ham United", verdict_to: null, verdict_suitors: ["Real Madrid"], verdict_form: "permanent", published_at: "2026-12-20T10:00:00Z", ...over });
const RICE = { ok: true, club: { nameEn: "Arsenal F.C.", owner: null }, former: ["West Ham United F.C."], since: 2023 };
const at = (row, career) => correctedOrigin(row, career, { nowMs: NOW, windows: WINDOWS });

check("옛 소속을 출발로 읽었으면 지금 소속으로 고친다", at(move(), RICE) === "Arsenal", String(at(move(), RICE)));
check("지금 소속이면 그대로 둔다", at(move({ verdict_from: "Arsenal" }), RICE) === null);
check("이력에 없는 구단은 그대로 둔다(같은 이름의 다른 선수일 수 있다)", at(move({ verdict_from: "Everton" }), RICE) === null);
check("출발이 없거나 이동이 아니면 보지 않는다", at(move({ verdict_from: null }), RICE) === null && at(move({ verdict: "not_move" }), RICE) === null);
check("임대 복귀의 출발은 임대로 뛰던 구단이라 보지 않는다", at(move({ verdict_form: "loan_recall" }), RICE) === null);
check("행선지·관심 구단이 지금 소속이면 그대로 둔다(문서가 그 이적을 먼저 반영했다)", at(move({ verdict_to: "Arsenal" }), RICE) === null && at(move({ verdict_suitors: ["Arsenal"] }), RICE) === null);
check("소속이나 온 해를 모르면 그대로 둔다", at(move(), { ...RICE, club: null }) === null && at(move(), { ...RICE, since: null }) === null && at(move(), undefined) === null);

const REID = { ok: true, club: { nameEn: "Arbroath F.C.", owner: null }, former: ["Crystal Palace F.C."], since: 2025 };
check("⚠ 행선지의 표기가 문서와 달라도(F.C. · 하이픈) 지금 소속으로 알아본다 — 행선지를 출발로 적지 않는다", at(move({ verdict_from: "Crystal Palace", verdict_to: "Arbroath" }), REID) === null && at(move({ verdict_from: "Al Ahli", verdict_to: "Al Shamal SC" }), { ...REID, club: { nameEn: "Al-Shamal SC", owner: null }, former: ["Al-Ahli Saudi FC"] }) === null);
check("⚠ 끝나지 않은 칸에 있는 구단은 옛 소속이 아니다", at(move(), { ...RICE, open: ["Arsenal F.C.", "West Ham United F.C."] }) === null);
const LENT = (end) => ({ ok: true, club: { nameEn: "Chelsea F.C.", owner: null }, former: ["RC Strasbourg Alsace"], borrowed: [{ page: "RC Strasbourg Alsace", end }], since: 2022 });
check("⚠ 임대로 뛴 구단은 임대가 끝나고 한 해가 지나야 옛 소속이다(완전 영입을 문서가 아직 안 실었을 수 있다)", at(move({ verdict_from: "Strasbourg" }), LENT(2026)) === null && at(move({ verdict_from: "Strasbourg" }), LENT(2024)) === "Chelsea", String(at(move({ verdict_from: "Strasbourg" }), LENT(2024))));
check("⚠ 2군 이력은 1군의 옛 소속이 아니다", at(move({ verdict_from: "Juventus" }), { ...RICE, former: ["Juventus Next Gen"] }) === null);

const LOANED = { ok: true, club: { nameEn: "Aston Villa F.C.", owner: { nameEn: "Chelsea F.C." } }, former: ["Manchester United F.C."], since: 2025 };
check("임대 중이면 파는 쪽인 보유 구단으로 고친다", at(move({ verdict_from: "Manchester United" }), LOANED) === "Chelsea");
check("임대로 뛰는 구단·보유 구단은 옛 소속이 아니다", at(move({ verdict_from: "Aston Villa" }), LOANED) === null && at(move({ verdict_from: "Chelsea" }), LOANED) === null);

const MOVED = { ...RICE, since: 2026 };
check("올해 옮겼으면 창이 닫힌 최근 보도만 고친다", at(move(), MOVED) === "Arsenal");
check("올해 옮겼고 창 안의 보도면 그대로 둔다(옮기기 전 보도일 수 있다)", at(move({ published_at: "2026-08-01T00:00:00Z" }), MOVED) === null);
check("올해 옮겼고 오래된 보도면 그대로 둔다", at(move({ published_at: "2026-10-01T00:00:00Z" }), MOVED) === null);
check("보도보다 뒤에 옮겼으면 그대로 둔다", at(move({ published_at: "2022-10-01T00:00:00Z" }), RICE) === null);

// 아직 가지 않은 구단 — 합류가 정해진 선수의 그다음 임대 소식
{
  const HOME = { ok: true, club: { nameEn: "Philadelphia Union", owner: null }, former: [], since: null };
  const loan = (over = {}) => move({ id: 2, verdict_from: "Manchester City", verdict_suitors: ["Celtic"], verdict_form: "loan", published_at: "2026-12-19T00:00:00Z", ...over });
  const deal = (over = {}) => move({ id: 3, verdict_from: "Philadelphia Union", verdict_to: "Manchester City", verdict_suitors: [], published_at: "2026-09-29T00:00:00Z", ...over });
  const p = (row, siblings, career = HOME) => pendingOrigin(row, career, siblings, { windows: WINDOWS });
  check("⚠ 합류가 정해졌을 뿐인 구단을 출발로 읽었으면 지금 소속으로 고친다", p(loan(), [loan(), deal()]) === "Philadelphia Union", String(p(loan(), [loan(), deal()])));
  check("⚠ 두 보도 사이에 창이 열렸으면 그대로 둔다(그 사이에 옮겼을 수 있다)", p(loan(), [deal({ published_at: "2026-08-20T00:00:00Z" })]) === null && p(loan({ published_at: "2027-01-10T00:00:00Z" }), [deal()]) === null);
  check("그 이적을 말한 다른 보도가 없으면 그대로 둔다", p(loan(), []) === null && p(loan(), [deal({ verdict_to: "Chelsea" })]) === null && p(loan(), [deal({ verdict_from: null })]) === null);
  check("행선지가 지금 소속이거나 소속을 모르면 그대로 둔다", p(loan({ verdict_to: "Philadelphia Union" }), [deal()]) === null && p(loan(), [deal()], { ...HOME, club: null }) === null);
}

// ── 조회·저장 ────────────────────────────────────────────────────────
{
  const claim = (id) => ({ mainsnak: { datavalue: { value: { id } } } });
  const E = { Q10: { labels: { en: { value: "Declan Rice" } }, sitelinks: { enwiki: { title: "Declan Rice" } }, claims: { P106: [claim("Q937857")] } } };
  const BOX = "{{Infobox football biography\n| name = Declan Rice\n| years1 = 2017–2023 | clubs1 = [[West Ham United F.C.|West Ham United]]\n| years2 = 2023– | clubs2 = [[Arsenal F.C.|Arsenal]]\n}}";
  const ITEMS = { "Arsenal F.C.": "Q9617", "West Ham United F.C.": "Q18747" };
  for (const [title, id] of Object.entries(ITEMS)) E[id] = { labels: { en: { value: title } }, sitelinks: { enwiki: { title } }, claims: { P31: [claim("Q476028")] } };
  let asked = 0;
  const RAW = JSON.stringify({ move: true, player: "Declan Rice", from: "West Ham" });
  const wiki = (broken = false) => async (url) => {
    asked += 1;
    if (broken) return { ok: false, status: 503, headers: new Headers(), json: async () => ({}) };
    const q = new URL(url).searchParams;
    const titles = (q.get("titles") ?? "").split("|").filter(Boolean);
    const body = q.get("action") === "wbgetentities"
      ? { entities: Object.fromEntries((q.get("ids") ?? "").split("|").filter((id) => E[id]).map((id) => [id, E[id]])) }
      : { query: { pages: titles.map((t, i) => ({ pageid: i + 1, title: t, pageprops: { wikibase_item: ITEMS[t] ?? "Q10" }, revisions: [{ slots: { main: { content: t === "Declan Rice" ? BOX : "" } } }] })) } };
    return { ok: true, status: 200, headers: new Headers(), json: async () => body };
  };
  const book = createNameBook({ cache: [{ kind: "player", key: "declan rice", name_en: "Declan Rice", name_ko: "데클란 라이스", wikidata_id: "Q10", source: "wikidata" }, { kind: "club", key: "West Ham United", name_en: "West Ham United", name_ko: "웨스트햄", wikidata_id: "Q18747", source: "wikidata" }] });
  const dbOf = (error = null) => { const writes = []; return { writes, from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { verdict_raw: RAW } }) }) }), update: (v) => ({ eq: async (_c, id) => { if (!error) writes.push({ id, ...v }); return { error }; } }) }) }; };
  const opts = { names: book, windows: WINDOWS, nowMs: NOW };

  const db = dbOf();
  const row = move();
  const r = await verifyOrigins(db, [row], { ...opts, fetchImpl: wiki() });
  check("확인 — 틀린 출발을 저장하고 메모리의 행에도 입힌다", r.fixed.length === 1 && row.verdict_from === "Arsenal" && db.writes.length === 1 && db.writes[0].verdict_from === "Arsenal" && r.warnings.length === 1, JSON.stringify([r, db.writes]));

  check("확인 — ⚠ 고친 것을 원출력에 적어 둔다(재생이 옛 소속으로 되돌리지 않게)", JSON.stringify(JSON.parse(db.writes[0].verdict_raw).origin_fix) === JSON.stringify({ from: "West Ham United", to: "Arsenal" }) && !("summary_ko" in db.writes[0]), JSON.stringify(db.writes));
  const told = move({ summary_ko: "레알 마드리드가 웨스트햄의 데클란 라이스를 노린다." });
  await verifyOrigins(dbOf(), [told], { ...opts, fetchImpl: wiki() });
  const before = move({ summary_ko: "레알 마드리드가 전 웨스트햄 소속 데클란 라이스를 노린다." });
  await verifyOrigins(dbOf(), [before], { ...opts, fetchImpl: wiki() });
  check("확인 — ⚠ 요약이 옛 소속을 지금 소속처럼 말하면 함께 고치고, 전 소속이라 말한 것은 둔다", told.summary_ko === "레알 마드리드가 아스날의 데클란 라이스를 노린다." && before.summary_ko.includes("전 웨스트햄"), JSON.stringify([told.summary_ko, before.summary_ko]));

  // 여자 축구 — 구단 이름이 같아 글로는 갈리지 않는다. 출발을 못 읽은 행도 본다
  const women = async (url) => { const res = await wiki()(url); const body = await res.json(); if (body.entities?.Q10) body.entities.Q10 = { ...body.entities.Q10, claims: { ...body.entities.Q10.claims, P21: [{ mainsnak: { datavalue: { value: { id: "Q6581072" } } } }] } }; return { ...res, json: async () => body }; };
  const wdb = dbOf();
  const her = move({ verdict_from: null, summary_ko: "요약." });
  const folded = await verifyOrigins(wdb, [her], { ...opts, fetchImpl: women });
  check("여자 축구 — ⚠ 여자 선수의 보도는 이동 아님으로 접고, 재생이 되살리지 않게 적어 둔다", folded.womens === 1 && her.verdict === "not_move" && her.summary_ko === null && her.verdict_to === null && her.verdict_player === "declan rice" && JSON.parse(wdb.writes[0].verdict_raw).womens === true, JSON.stringify([folded, wdb.writes]));

  // 물은 이름과 판정이 읽은 선수가 다른 행 — 물은 선수(라이스)의 이력으로 남의 출발을 고치지 않는다
  asked = 0;
  const other = move({ verdict_player_name: "Luis Suarez" });
  const skipped = await verifyOrigins(dbOf(), [other], { ...opts, fetchImpl: wiki() });
  check("확인 — ⚠ 판정이 다른 선수로 바로잡은 행은 물은 선수의 이력으로 보지 않는다", asked === 0 && skipped.fixed.length === 0 && other.verdict_from === "West Ham United", JSON.stringify([asked, skipped, other.verdict_from]));

  asked = 0;
  const none = await verifyOrigins(dbOf(), [move({ verdict: "not_move" }), move({ verdict_player: "someone unknown" })], { ...opts, fetchImpl: wiki() });
  check("확인 — 볼 행이 없으면 요청을 보내지 않는다", asked === 0 && none.checked === 0);

  const down = move();
  const failed = await verifyOrigins(dbOf(), [down], { ...opts, fetchImpl: wiki(true) });
  check("확인 — 조회에 실패하면 판정 그대로 두고 경고한다", down.verdict_from === "West Ham United" && failed.fixed.length === 0 && failed.warnings.length === 1, JSON.stringify(failed));

  const unsaved = move();
  const saveFail = await verifyOrigins(dbOf({ message: "denied" }), [unsaved], { ...opts, fetchImpl: wiki() });
  check("확인 — 저장에 실패하면 메모리의 행도 고치지 않는다", unsaved.verdict_from === "West Ham United" && saveFail.fixed.length === 0 && saveFail.warnings.some((w) => w.includes("고치기 실패")), JSON.stringify(saveFail));
}

console.log(`\n출발 구단 확인 ${pass}/${pass + fail} 통과`);
if (fail) process.exit(1);
