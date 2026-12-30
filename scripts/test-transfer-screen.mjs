#!/usr/bin/env node
/** 선별(`judge-screen.mjs`) — 무엇을 넘기고 무엇을 저장하는가. API·DB는 가짜다 */
import Anthropic from "@anthropic-ai/sdk";
import { SCREEN_MODEL, judgeMode, judgeNeed } from "./lib/transfer/judge-queue.mjs";
import { buildScreenRequest, passesScreen, screenNeeds } from "./lib/transfer/judge-screen.mjs";

let total = 0;
let failed = 0;
const check = (name, ok, detail = "") => {
  total += 1;
  if (!ok) failed += 1;
  console.log(`${ok ? "✅" : "❌"} ${name}${ok || !detail ? "" : ` — ${detail}`}`);
};
const reply = (v, stop = "end_turn") => ({ stop_reason: stop, content: [{ type: "text", text: typeof v === "string" ? v : JSON.stringify(v) }], usage: { input_tokens: 100, output_tokens: 20 } });

check("답 읽기 — 이적이고 이름이 있으면 넘긴다", passesScreen(reply({ transfer: true, players: ["Guglielmo Vicario"] })));
check("답 읽기 — 이적이 아니면 넘기지 않는다", !passesScreen(reply({ transfer: false, players: ["Guglielmo Vicario"] })));
check("답 읽기 — 이름이 없거나 묘사뿐이면 넘기지 않는다", !passesScreen(reply({ transfer: true, players: [] })) && !passesScreen(reply({ transfer: true, players: ["£26m player"] })));
check("답 읽기 — ⚠ 거절·잘린 답·깨진 답은 넘긴다(선별의 실패로 보도를 버리지 않는다)", passesScreen(reply("", "refusal")) && passesScreen(reply('{"transfer":', "max_tokens")) && passesScreen(reply("???")));
const req = buildScreenRequest({ published_at: "2026-12-28T10:00:00Z", body: `Vicario to Juventus https://x.test/a ${"가".repeat(2000)}` });
check("요청 — 링크를 걷고 앞부분만 보낸다", !req.messages[0].content.includes("https://") && req.messages[0].content.length < 1000 && req.messages[0].content.startsWith("[2026-12-28]"));

check("답 읽기 — ⚠ 소문자·기호로 시작하거나 대소문자가 없는 이름도 이름이다", ["de Ligt", "#Griezmann", "이강인"].every((p) => passesScreen(reply({ transfer: true, players: [p] }))));
{
  const now = Date.parse("2026-12-30T12:00:00Z");
  const row = { id: 1, stage: "unknown", players: [], body: "x", clubs: ["Arsenal"], verdict: null, verdict_player: null, verdict_at: null, verdict_attempts: 0, published_at: "2026-12-30T00:00:00Z" };
  const opts = { playerKey: null, player: null, clubs: [], mode: "full", tier: 4 };
  check("다시 묻기 — ⚠ 선별을 지나 판정을 못 받은 행은 다시 거르지 않는다", judgeNeed(row, opts).screen === true && judgeNeed({ ...row, verdict_attempts: 1, verdict_at: "2026-12-29T00:00:00Z" }, opts).screen === false && judgeNeed({ ...row, verdict_attempts: 1 }, opts).screen === false);
  const dropped = { ...row, verdict: "not_move", verdict_at: "2026-12-30T01:00:00Z", verdict_prompt: "screen:x" };
  check("다시 묻기 — ⚠ 선별이 접은 행에서 단계·선수가 새로 읽히면 판정자에게 묻는다", judgeMode(dropped, null, now) === null && judgeMode({ ...dropped, stage: "official" }, null, now) === "full" && judgeMode({ ...dropped, stage: "official", verdict_prompt: "abc" }, null, now) === null);
  check("다시 묻기 — 딜에 묶인 행만", ["full", null].every((want, i) => judgeMode({ ...row, verdict: "move", verdict_at: "2026-12-30T01:00:00Z", summary_ko: "요약", has_raw: true, verdict_prompt: "old", deal_id: i ? null : 7 }, null, now, { stalePrompt: "new", linkedOnly: true }) === want));
}

const fakeDb = () => {
  const writes = [];
  return { writes, from: () => ({ update: (v) => ({ in: async (_c, ids) => { writes.push({ ids, ...v }); return { error: null }; } }) }) };
};
const need = (id, screen, priority = id) => ({ id, screen, playerKey: screen ? null : "john doe", body: `news ${id}.`, priority });
{
  const db = fakeDb();
  const sent = [];
  const api = { messages: { create: async (r) => { const id = Number(/news (\d+)/.exec(r.messages[0].content)[1]); sent.push(id); return reply({ transfer: id === 2, players: id === 2 ? ["John Doe"] : [] }); } } };
  const r = await screenNeeds(db, api, [need(1, false), need(2, true), need(3, true), need(4, true)], { limit: 10 });
  check("선별 — 표지가 있는 보도만 묻고, 통과한 것과 원래 물을 것만 남는다", sent.sort().join() === "2,3,4" && r.needs.map((n) => n.id).join() === "1,2" && r.asked === 3 && r.dropped === 2, JSON.stringify([sent, r]));
  check("선별 — 걸러진 보도는 이동 아님으로 저장해 다시 묻지 않는다(어느 모델이 걸렀는지 남긴다)", db.writes.length === 1 && [...db.writes[0].ids].sort().join() === "3,4" && db.writes[0].verdict === "not_move" && db.writes[0].verdict_model === SCREEN_MODEL && Boolean(db.writes[0].verdict_at), JSON.stringify(db.writes));
}
{
  const db = fakeDb();
  let calls = 0;
  const api = { messages: { create: async () => { calls += 1; throw new Error("overloaded"); } } };
  const r = await screenNeeds(db, api, [need(1, false), ...Array.from({ length: 50 }, (_, i) => need(i + 2, true))], { limit: 10 });
  check("선별 — ⚠ 호출이 실패한 보도는 아무것도 쓰지 않고 이번 대기열에서만 뺀다(다음 실행이 다시 묻는다)", db.writes.length === 0 && r.needs.map((n) => n.id).join() === "1" && r.warnings.length === 1, JSON.stringify(r));
  check("선별 — 연달아 실패하면 나머지를 부르지 않는다", calls < 15, String(calls));
}
{
  const r = await screenNeeds(fakeDb(), { messages: { create: async () => { throw new Error("부르면 안 된다"); } } }, [need(1, false)], { limit: 10 });
  check("선별 — 선별할 보도가 없으면 부르지 않는다", r.asked === 0 && r.needs.length === 1);
}
{
  let thrown = null;
  await screenNeeds(fakeDb(), { messages: { create: async () => { throw new Anthropic.AuthenticationError(401, {}, "invalid", new Headers()); } } }, [need(1, true)], { limit: 10 }).catch((e) => { thrown = e; });
  check("선별 — ⚠ 인증 오류는 경고로 묻지 않고 던진다", /인증 실패/u.test(thrown?.message ?? ""));
}
console.log(`\n선별 ${total - failed}/${total} 통과`);
process.exit(failed ? 1 : 0);
