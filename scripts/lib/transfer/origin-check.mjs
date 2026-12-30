/**
 * 출발 구단 확인 — 판정(LLM)이 읽은 출발(`verdict_from`)이 그 선수의 **옛 소속**이면 지금 소속으로 바로잡는다.
 *
 * 기사는 선수를 옛 구단으로 소개하는 일이 많다("former West Ham midfielder Rice") — 판정자가 그 구단을 출발로 읽으면 이미 떠난 구단이 화면의
 * FROM에 선다. 지시문이 막아도 드물게 남는 오류라, 위키백과 정보상자(`currentClubsOf`)의 소속 이력과 **코드로** 대조한다.
 *
 * ⚠ **옛 소속이라는 것이 이력으로 확인될 때만** 고친다. 이력에 없는 구단은 그대로 둔다 — 문서가 늦거나 같은 이름의 다른 선수일 수 있다(이력에 그 구단이
 *   있다는 것이 곧 사람을 맞게 찾았다는 확인이다).
 *
 * 반대로 합류가 정해졌을 뿐 **아직 가지 않은 구단**을 출발로 읽은 것도 고친다(`pendingOrigin`).
 *
 * 같은 조회로 **여자 축구 보도**도 거른다 — 구단 이름이 남자 팀과 같아 글만으로는 갈리지 않는 일이 있다("Davidson to join Tottenham").
 */
import { clubFromWikidataLabel, shortKoClubName } from "./names-ko.mjs";
import { subjectKey } from "./player-key.mjs";
import { DAY_MS, escapeRe } from "./util.mjs";
import { VERDICT_VALUE_COLUMNS } from "./verdict-columns.mjs";
import { currentClubsOf } from "./wikidata.mjs";

/** 올해 옮긴 선수의 보도를 고치는 폭 — 그보다 오래된 보도는 옮기기 전에 쓴 것일 수 있다(이력에는 연도만 있다) */
const SAME_YEAR_MS = 14 * DAY_MS;

/** 조회에 실패한 행을 다음 실행이 다시 볼 기간 — 판정된 지 이만큼 안의 행은 늘 대조한다(고친 행은 다시 고칠 것이 없다) */
export const ORIGIN_RECHECK_MS = DAY_MS;

/**
 * 구단 이름의 대조용 꼴 — 법인 약어·기호·악센트를 뺀다("Al-Shamal SC" = "Al Shamal" · "Arbroath F.C." = "Arbroath"). 사전 밖 구단은 판정(원문 표기)과
 * 문서 제목이 이만큼 갈리는데, 글자 그대로 대조하면 행선지를 지금 소속으로 알아보지 못해 **행선지를 출발로 적는다**.
 */
const clubSame = (name) => name.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().replace(/\./gu, "").replace(/[^\p{L}\p{N}]+/gu, " ").replace(/\b(?:a?fc|cf|sc|ac|ssc|cd|ud|sv|fk|sk|kv|if|bk|jk|club|the)\b/gu, " ").replace(/\s+/gu, " ").trim() || name.toLowerCase();

/**
 * 고칠 출발 구단 — 고칠 것이 없으면 `null`. 순수 함수다.
 * - 완전 이적이 아닌 임대 복귀(`loan_recall`)의 출발은 임대로 뛰던 구단이라 보지 않는다.
 * - 행선지·관심 구단에 지금 구단이 있으면 보지 않는다 — 문서가 그 이적을 먼저 반영했다(출발은 옛 구단이 맞다).
 * - 끝나지 않은 칸 중에 그 구단이 있으면 보지 않는다(1군과 2군이 함께 열린 문서).
 * - 임대로만 뛴 구단은 임대가 끝나고 한 해가 지나야 옛 소속이다 — 임대 뒤 완전 영입한 것을 문서가 아직 싣지 않았을 수 있다.
 * - 지금 구단에 온 해가 보도보다 앞서야 한다. 같은 해면 최근 보도이고 창이 닫혀 있을 때만(창 안에서는 어느 쪽이 먼저인지 알 수 없다).
 * @param {object} row 판정이 붙은 보도 행
 * @param {{ club: { nameEn: string, owner?: { nameEn: string } | null } | null, former: string[], since: number | null, open?: string[], borrowed?: { page: string, end: number | null }[] }} career
 */
export function correctedOrigin(row, career, { nowMs, windows, repOf = (c) => c } = {}) {
  const from = row.verdict_from;
  if (row.verdict !== "move" || !from || row.verdict_form === "loan_recall" || !career?.club?.nameEn || career.since == null) return null;
  const canonical = (name) => repOf(clubFromWikidataLabel(name));
  const same = (a, b) => clubSame(repOf(a)) === clubSame(b);
  const now = [career.club, career.club.owner].filter((c) => c?.nameEn).map((c) => canonical(c.nameEn));
  const has = (pages, club) => pages.some((p) => same(club, canonical(p)));
  if (now.some((c) => same(from, c)) || has(career.open ?? [], from) || !has(career.former, from)) return null;
  if ([row.verdict_to, ...(row.verdict_suitors ?? [])].some((c) => c && now.some((x) => same(c, x)))) return null;
  const at = Date.parse(row.published_at);
  const year = new Date(at).getUTCFullYear();
  if ((career.borrowed ?? []).some((b) => same(from, canonical(b.page)) && (b.end === null || b.end >= year - 1))) return null;
  const settled = career.since < year || (career.since === year && nowMs - at <= SAME_YEAR_MS && !windows.some((w) => at >= Date.parse(w.opensAt) && at <= Date.parse(w.closesAt)));
  return settled ? now.at(-1) : null; // 임대 중이면 보유 구단(뒤)이 파는 쪽이다
}

/**
 * 출발로 읽은 구단이 **아직 가지 않은 구단**이면 지금 소속 — 아니면 `null`. 순수 함수다.
 * 합류가 정해진 선수의 그다음 임대 소식("once he moves from Philadelphia Union, Celtic want him on loan from Man City")은 판정이 합류할 구단을 출발로 읽는다.
 *
 * ⚠ 이력에 없는 구단이라는 것만으로는 고치지 않는다(문서가 늦을 수 있다). **같은 선수의 다른 보도가 "지금 소속 → 그 구단"을 말하고, 그 보도와 이 보도 사이에
 *   이적 창이 열린 적이 없을 때만** 고친다 — 그 사이에는 옮길 수 없었다. 그 보도가 더 뒤의 것이면 창과 무관하게 이때는 아직 가지 않았다.
 * @param {object[]} siblings 같은 선수의 보도 행
 */
export function pendingOrigin(row, career, siblings, { windows, repOf = (c) => c } = {}) {
  const from = row.verdict_from;
  if (row.verdict !== "move" || !from || row.verdict_form === "loan_recall" || !career?.club?.nameEn) return null;
  const same = (a, b) => Boolean(a && b) && clubSame(repOf(a)) === clubSame(repOf(b));
  const now = [career.club, career.club.owner].filter((c) => c?.nameEn).map((c) => repOf(clubFromWikidataLabel(c.nameEn)));
  const isNow = (club) => now.some((c) => same(club, c));
  if (isNow(from) || [row.verdict_to, ...(row.verdict_suitors ?? [])].some(isNow)) return null;
  const at = Date.parse(row.published_at);
  const closedSince = (then) => !windows.some((w) => Date.parse(w.opensAt) <= at && Date.parse(w.closesAt) >= then);
  const heading = siblings.some((s) => s.id !== row.id && s.verdict === "move" && isNow(s.verdict_from) && same(s.verdict_to, from) && (Date.parse(s.published_at) > at || closedSince(Date.parse(s.published_at))));
  return heading ? now.at(-1) : null;
}

/**
 * 원출력에 고친 것(`origin_fix` · `womens`)을 함께 적는다 — 재생(`--replay`)은 원출력을 다시 읽으므로, 적어 두지 않으면 고친 출발이 옛 소속으로 되돌아간다
 * (`replayJudgements`가 `keptOrigin`으로 읽는다). 원출력이 JSON이 아니면 그대로 둔다.
 */
function noteRaw(raw, note) {
  try {
    const next = JSON.stringify({ ...JSON.parse(raw), ...note });
    return next.length <= RAW_MAX ? next : raw;
  } catch {
    return raw;
  }
}
/** 원출력 길이 상한 — DB의 CHECK와 같다 */
const RAW_MAX = 2000;

/** 요약이 옛 소속을 지금 소속처럼 말하면("웨스트햄의 라이스" · "웨스트햄 소속") 고친 구단으로 바꾼다. 새 구단의 표기를 모르면 비운다(요약만 다시 받는다) */
function fixSummary(text, from, to, names) {
  const ko = (c) => { const n = names.club(c)?.name; return n ? shortKoClubName(n) : null; };
  const [a, b] = [ko(from), ko(to)];
  if (!text || !a) return text;
  // "전 웨스트햄 소속"은 옛 소속이라고 말한 것이다 — 두고 간다
  const asCurrent = new RegExp(`(?<![가-힣])(?<!전 )${escapeRe(a)}(?=(?:의| 소속)(?![가-힣]))`, "gu");
  if (text.search(asCurrent) < 0) return text;
  return b ? text.replace(asCurrent, () => b) : null;
}

/** 원출력 — 파생은 평소 이 컬럼을 읽지 않는다(표지만) */
const rawOf = async (supabase, row) => ("verdict_raw" in row ? row.verdict_raw : ((await supabase.from("transfer_news").select("verdict_raw").eq("id", row.id).maybeSingle()).data?.verdict_raw ?? null));

/** 여자 축구 보도를 "이동 아님"으로 접는다 — 값 컬럼은 비우고 물은 선수·근거만 남긴다(같은 글을 다시 묻지 않게) */
async function foldWomens(supabase, row, out) {
  const fields = { ...Object.fromEntries(VERDICT_VALUE_COLUMNS.map((c) => [c, null])), verdict: "not_move", verdict_player: row.verdict_player, verdict_evidence: row.verdict_evidence ?? null, verdict_suitors: [], summary_ko: null };
  const raw = await rawOf(supabase, row);
  if (raw) fields.verdict_raw = noteRaw(raw, { womens: true });
  const { error } = await supabase.from("transfer_news").update(fields).eq("id", row.id);
  if (error) {
    out.warnings.push(`여자 축구 보도 접기 실패(#${row.id}): ${error.message}`);
    return;
  }
  out.womens += 1;
  Object.assign(row, fields);
}

/**
 * 이번에 판정·재생한 행의 출발을 확인하고 틀린 것을 고쳐 쓴다. 조회·저장 실패는 경고다 — 그 행은 판정 그대로 남는다.
 * @param {object[]} rows 이번에 판정이 바뀐 행과 최근 판정된 행(메모리의 행 — 고친 값을 그 자리에 입힌다)
 * @param {{ pool?: object[] }} opts `pool`은 같은 선수의 다른 보도를 찾을 행 전부(`pendingOrigin`)
 * @returns {Promise<{ checked: number, fixed: { id: number, player: string, from: string, to: string }[], womens: number, warnings: string[] }>}
 */
export async function verifyOrigins(supabase, rows, { names, windows, nowMs, fetchImpl = fetch, pool = rows }) {
  const out = { checked: 0, fixed: [], womens: 0, warnings: [] };
  const qidOf = (row) => (row.verdict === "move" && row.verdict_player ? names.playerId(subjectKey(row.verdict_player, row.verdict_player_name, names)) : null);
  const targets = rows.flatMap((row) => {
    const qid = qidOf(row);
    return qid ? [{ row, qid }] : [];
  });
  if (!targets.length) return out;
  const careers = await currentClubsOf([...new Set(targets.map((t) => t.qid))], fetchImpl);
  const reports = Map.groupBy(pool, qidOf);
  for (const { row, qid } of targets) {
    const career = careers.get(qid);
    if (!career?.ok) {
      out.warnings.push(`출발 구단 확인 실패(#${row.id} ${row.verdict_player}): ${career?.error?.message ?? "답 없음"}`);
      continue;
    }
    out.checked += 1;
    if (career.woman) {
      await foldWomens(supabase, row, out);
      continue;
    }
    const repOf = names.clubRepresentative;
    const from = correctedOrigin(row, career, { nowMs, windows, repOf }) ?? pendingOrigin(row, career, reports.get(qid) ?? [], { windows, repOf });
    if (!from) continue;
    const fields = { verdict_from: from };
    const raw = await rawOf(supabase, row);
    if (raw) fields.verdict_raw = noteRaw(raw, { origin_fix: { from: row.verdict_from, to: from } });
    const summary = fixSummary(row.summary_ko, row.verdict_from, from, names);
    if (summary !== row.summary_ko) fields.summary_ko = summary;
    const { error } = await supabase.from("transfer_news").update(fields).eq("id", row.id);
    if (error) {
      out.warnings.push(`출발 구단 고치기 실패(#${row.id}): ${error.message}`);
      continue;
    }
    out.fixed.push({ id: row.id, player: row.verdict_player, from: row.verdict_from, to: from });
    out.warnings.push(`지금 소속이 아닌 구단을 출발로 읽은 판정을 고쳤다: #${row.id} ${row.verdict_player} ${row.verdict_from} → ${from}`);
    Object.assign(row, fields);
  }
  return out;
}
