/**
 * 테스트용 가짜 PostgREST — supabase-js의 fetch를 가로채 메모리 표로 답한다. 왕복·바이트를 세고(`stat`) 요청 하나를 골라 실패시킨다(`hook`).
 * 쿼리 빌더를 흉내 내는 대신 HTTP 요청을 풀어, 필터 문자열·`stripNulls`·충돌 처리까지 실제 클라이언트가 보낸 그대로 본다.
 */
import { gzipSync } from "node:zlib";
import { createClient } from "@supabase/supabase-js";

const splitTop = (s) => { const out = []; let d = 0, q = false, cur = ""; for (let i = 0; i < s.length; i++) { const c = s[i]; if (q) { cur += c; if (c === "\\") cur += s[++i]; else if (c === '"') q = false; continue; } if (c === '"') q = true; if ("({".includes(c)) d++; if (")}".includes(c)) d--; if (c === "," && d === 0) { out.push(cur); cur = ""; } else cur += c; } if (cur) out.push(cur); return out; };
const unq = (s) => (s.startsWith('"') ? s.slice(1, -1).replace(/\\(.)/g, "$1") : s);
function cond(col, expr) {
  let not = false; if (expr.startsWith("not.")) { not = true; expr = expr.slice(4); }
  const i = expr.indexOf("."); const op = expr.slice(0, i); let v = expr.slice(i + 1);
  if (op === "in") v = splitTop(v.slice(1, -1)).map(unq);
  return { col, op, v: op === "in" ? v : unq(v), not };
}
function logic(s) { // and(...) | or(...) | col.op.v
  const m = /^(and|or)\((.*)\)$/s.exec(s);
  if (m) return { [m[1]]: splitTop(m[2]).map(logic) };
  const i = s.indexOf("."); return cond(s.slice(0, i), s.slice(i + 1));
}
export function parseRequest(url, init) {
  const u = new URL(url), h = new Headers(init.headers), p = [...u.searchParams];
  const ast = { method: init.method ?? "GET", table: u.pathname.replace("/rest/v1/", ""), where: [], embeds: [], cols: null, order: [], limit: null, offset: 0, urlLen: String(url).length, stripNulls: /nulls=stripped/.test(h.get("accept") ?? ""), prefer: h.get("prefer") ?? "", body: init.body ? JSON.parse(init.body) : null };
  const lim = {};
  for (const [k, v] of p) {
    if (k === "select") { ast.cols = []; for (const c of splitTop(v)) { const m = /^(\w+):(\w+)!(\w+)\((.*)\)$/.exec(c); if (m) ast.embeds.push({ as: m[1], table: m[2], fk: m[3], cols: m[4].split(",") }); else ast.cols.push(c); } }
    else if (k === "order") ast.order = v.split(",").map((o) => { const [c, dir] = o.split("."); return { c, desc: dir === "desc" }; });
    else if (k === "limit") ast.limit = Number(v); else if (k === "offset") ast.offset = Number(v);
    else if (k === "on_conflict") ast.conflict = v.split(","); else if (k === "columns") { /* supabase-js가 보낸다 */ }
    else if (k.endsWith(".limit")) lim[k.slice(0, -6)] = Number(v);
    else if (k === "or" || k === "and") ast.where.push(logic(`${k}${v}`));
    else ast.where.push(cond(k, v));
  }
  for (const e of ast.embeds) e.limit = lim[e.as] ?? null;
  return ast;
}
// ── 메모리 백엔드 ──
const TIME = /_at$/;
const cmp = (col, a, b) => TIME.test(col) ? Date.parse(a) - Date.parse(b) : typeof a === "number" ? a - Number(b) : a < b ? -1 : a > b ? 1 : 0;
function test(w, r) {
  if (w.and) return w.and.every((x) => test(x, r)); if (w.or) return w.or.some((x) => test(x, r));
  const a = r[w.col] ?? null; let ok;
  if (w.op === "is") ok = a === null; else if (a === null) return false;
  else if (w.op === "in") ok = (w.set ??= new Set(w.v)).has(String(a));
  else if (Array.isArray(a) && w.v === "{}") ok = w.op === "eq" ? !a.length : Boolean(a.length);
  else if (w.op === "imatch") ok = (w.re ??= new RegExp(w.v, "i")).test(a);
  else { const c = cmp(w.col, a, w.v); ok = { eq: c === 0, neq: c !== 0, gt: c > 0, gte: c >= 0, lt: c < 0, lte: c <= 0 }[w.op]; }
  return w.not ? !ok : ok;
}
export function memoryBackend(db) { // db: { table: rows[] }
  let nextId = 1e6;
  const T = (t) => (db[t] ??= []);
  return async (a) => {
    const rows = T(a.table), hit = (r) => a.where.every((w) => test(w, r));
    if (a.method === "GET") {
      let out = rows.filter(hit);
      if (a.order.length) out.sort((x, y) => { for (const o of a.order) { const c = cmp(o.c, x[o.c], y[o.c]); if (c) return o.desc ? -c : c; } return 0; });
      out = out.slice(a.offset, a.limit == null ? undefined : a.offset + Math.min(a.limit, 1000)).slice(0, 1000);
      const idx = a.embeds.map((e) => { const m = new Map(); for (const r of T(e.table)) if (r[e.fk] != null) { const l = m.get(r[e.fk]) ?? m.set(r[e.fk], []).get(r[e.fk]); if (e.limit == null || l.length < e.limit) l.push(Object.fromEntries(e.cols.map((c) => [c, r[c] ?? null]))); } return m; });
      return { status: 200, body: out.map((r) => { const o = {}; for (const c of a.cols) if (!(a.stripNulls && r[c] == null)) o[c] = r[c] ?? null; a.embeds.forEach((e, i) => { o[e.as] = idx[i].get(r.id) ?? []; }); return o; }) };
    }
    if (a.method === "DELETE") { const gone = rows.filter(hit); db[a.table] = rows.filter((r) => !gone.includes(r)); if (a.table === "transfer_deal") for (const g of gone) { for (const t of ["transfer_deal_watch", "transfer_deal_suitor"]) db[t] = T(t).filter((r) => r.deal_id !== g.id); for (const n of T("transfer_news")) if (n.deal_id === g.id) n.deal_id = null; } return { status: 204 }; }
    if (a.method === "PATCH") { for (const r of rows) if (hit(r)) Object.assign(r, a.body); return { status: 204 }; }
    for (const b of [a.body].flat()) { // POST
      const old = a.conflict && rows.find((r) => a.conflict.every((c) => r[c] === b[c]));
      if (old) { if (!/ignore-duplicates/.test(a.prefer)) Object.assign(old, b); } else rows.push(/^(transfer_deal|transfer_news)$/.test(a.table) ? { id: nextId++, ...b } : { ...b });
    }
    return { status: 201 };
  };
}
/** hook(ast, n) → { status, body } | "drop" | null — 요청을 보내기 전에 가로챈다. "after:drop"이면 서버는 처리했는데 응답만 잃는다 */
export function fakeSupabase(backend, { hook } = {}) {
  const stat = { n: 0, raw: 0, gz: 0, sent: 0, maxUrl: 0, byTable: {}, log: [] };
  const fetchImpl = async (url, init = {}) => {
    const ast = parseRequest(url, init); stat.n++; stat.maxUrl = Math.max(stat.maxUrl, ast.urlLen); stat.sent += init.body?.length ?? 0;
    stat.log.push(`${ast.method} ${ast.table}`);
    const inj = hook?.(ast, stat.n);
    if (inj === "drop") throw new TypeError("fetch failed");
    if (inj && inj !== "after:drop") return new Response(typeof inj.body === "string" ? inj.body : JSON.stringify(inj.body), { status: inj.status });
    const r = await backend(ast); if (inj === "after:drop") throw new TypeError("fetch failed");
    const text = r.body === undefined ? null : JSON.stringify(r.body);
    if (text) { const b = Buffer.byteLength(text), g = stat.gzip === false ? 0 : gzipSync(text).length; stat.raw += b; stat.gz += g; const t = (stat.byTable[`${ast.method} ${ast.table}`] ??= { n: 0, raw: 0, gz: 0 }); t.n++; t.raw += b; t.gz += g; }
    return new Response(text, { status: r.status, headers: { "content-type": "application/json" } });
  };
  const client = createClient("http://fake.local", "k", { auth: { persistSession: false }, global: { fetch: fetchImpl } });
  client.rest.retry = false; // postgrest-js는 끊긴 GET을 1·2·4초 쉬며 다시 묻는다 — 실패를 하나씩 훑는 시험에서는 그 대기만 걷는다
  return { client, stat };
}
