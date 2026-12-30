/**
 * 선별 — 규칙이 **단계도 선수도 못 읽은 보도**가 이름 있는 선수의 이적 이야기인지 싼 모델로 먼저 거른다. 통과한 것만 판정자(`judge.mjs`)에게 간다.
 *
 * 규칙의 문형은 좁아서 "X will be sold to Estudiantes"·"clubs have expressed an interest in X" 같은 진짜 이적 보도가 아무에게도 묻지 않은 채
 * 빠졌다(운영 14일 표본). 전부 판정자에게 물으면 셋 중 둘이 이적 이야기가 아니라 비용만 든다.
 * ⚠ 선별은 **문을 열 뿐이다** — 선수·단계·구단은 판정자가 다시 읽는다. 여기서 읽은 이름을 딜에 쓰지 않는다.
 * ⚠ 읽을 수 없는 답(거절·깨진 출력)은 판정자에게 넘기고, 호출이 실패한 보도는 아무것도 쓰지 않아 다음 실행이 다시 묻는다 — 선별의 실패가 누락이 되지 않게.
 * "아니다"로 걸러진 보도는 `not_move`로 저장한다(`verdict_model`이 선별 모델이다) — 매시 같은 글을 다시 묻지 않게.
 */
import Anthropic from "@anthropic-ai/sdk";
import { stripLinks } from "./judge-prompt.mjs";
import { orderJudgeNeeds, SCREEN_MODEL, SCREEN_PRINT_PREFIX } from "./judge-queue.mjs";
import { sha1Hex } from "./util.mjs";

/** 한 실행이 선별하는 보도 수 — 평소에는 몇 건이고, 처음 켠 날의 밀린 보도만 많다 */
const SCREEN_MAX_PER_RUN = 200;
const SCREEN_CONCURRENCY = 6;
/** 연달아 이만큼 실패하면 그 실행의 선별을 멈춘다(API 장애·설정 오류) */
const SCREEN_FAIL_STREAK_MAX = 3;
/** 선별에 보내는 글의 상한 — 앞부분만으로 갈린다(기사 본문은 받지 않는다) */
const SCREEN_TEXT_MAX = 900;

const SCREEN_SYSTEM = `You screen football news items for a men's transfer board. Decide whether the item reports, as current news, a possible or actual change of club of at least one NAMED male player.

transfer = true: interest, link, monitoring, enquiry, talks, bid, agreement, medical, signing, loan, recall, a deal collapsing, a denied link, a club ready to sell, a player (or his agent) wanting to leave.
transfer = false: contract renewals with no move angle, managers and staff, match reports, injuries, a pundit's or fan's wish ("should sign", "urged to"), looking back at a finished move, women's football, other sports, live blogs and round-ups that only list names.

players: the players whose move is reported, exactly as printed. A description is not a name ("Tottenham striker", "£26m player", "Brazilian star") - if the item never prints a name, return an empty list. If transfer is true but players is empty, the item is useless to us.`;

const SCREEN_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["transfer", "players"],
  properties: { transfer: { type: "boolean" }, players: { type: "array", items: { type: "string" } } },
};

/** 선별 지시문의 지문 — 걸러진 행의 `verdict_prompt` */
const SCREEN_PRINT = `${SCREEN_PRINT_PREFIX}${sha1Hex(SCREEN_SYSTEM, 12)}`;

/** 선별 요청 — 생각을 끄고 짧은 답만 받는다 */
export function buildScreenRequest(n) {
  return {
    model: SCREEN_MODEL,
    max_tokens: 300,
    thinking: { type: "disabled" },
    output_config: { effort: "low", format: { type: "json_schema", schema: SCREEN_SCHEMA } },
    system: SCREEN_SYSTEM,
    messages: [{ role: "user", content: `[${String(n.published_at ?? "").slice(0, 10)}] ${[...stripLinks(n.body ?? "")].slice(0, SCREEN_TEXT_MAX).join("")}` }],
  };
}

/** 선별 답 → 판정자에게 넘길까. 읽을 수 없는 답은 넘긴다 */
export function passesScreen(message) {
  if (message?.stop_reason !== "end_turn") return true;
  try {
    const v = JSON.parse(message.content.filter((b) => b.type === "text").map((b) => b.text).join(""));
    return v.transfer !== true ? false : v.players.some((p) => typeof p === "string" && /[\p{Lu}\p{Lo}]/u.test(p));
  } catch {
    return true;
  }
}

/**
 * 대기열에서 선별할 보도(`screen`)를 먼저 묻고, 통과한 것만 남긴 대기열을 돌려준다. 걸러진 보도는 `not_move`로 저장한다.
 * 묻지 못한 보도(호출 실패·상한)는 대기열에서 빼기만 한다 — 판정이 없는 채라 다음 실행이 다시 고른다.
 * @param {object[]} needs 판정 대기열(우선순위 순) · @param {{ limit: number }} opts 판정 상한 — 걸러 낸 뒤 순서를 다시 세운다
 */
export async function screenNeeds(supabase, api, needs, { limit }) {
  const targets = needs.filter((n) => n.screen);
  const out = { needs, asked: 0, dropped: 0, failed: 0, inputTokens: 0, outputTokens: 0, warnings: [] };
  if (!targets.length) return out;
  const queue = targets.slice(0, SCREEN_MAX_PER_RUN);
  const passed = new Set();
  const dropped = [];
  let streak = 0;
  let lastError = null;
  let denied = null;
  const worker = async () => {
    while (queue.length && streak < SCREEN_FAIL_STREAK_MAX && !denied) {
      const n = queue.shift();
      try {
        const res = await api.messages.create(buildScreenRequest(n));
        out.inputTokens += res.usage?.input_tokens ?? 0;
        out.outputTokens += res.usage?.output_tokens ?? 0;
        out.asked += 1;
        streak = 0;
        if (passesScreen(res)) passed.add(n.id);
        else dropped.push(n.id);
      } catch (e) {
        if (e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.PermissionDeniedError) { denied ??= e; return; }
        out.failed += 1;
        streak += 1;
        lastError = e instanceof Error ? e.message : String(e);
      }
    }
  };
  await Promise.all(Array.from({ length: SCREEN_CONCURRENCY }, worker));
  // 인증 오류는 판정도 같은 결과다 — 경고로 묻지 않고 호출부가 종료 코드를 올리게 던진다(`runJudgements`와 같다)
  if (denied) throw new Error(`판정 API 인증 실패(${denied.status}) — ANTHROPIC_API_KEY를 확인하세요`);
  if (targets.length > SCREEN_MAX_PER_RUN) out.warnings.push(`선별 상한(${SCREEN_MAX_PER_RUN}) — 남은 ${targets.length - SCREEN_MAX_PER_RUN}건은 다음 실행이 잇는다`);
  if (out.failed) out.warnings.push(`선별 실패 ${out.failed}건 — 다음 실행이 다시 묻는다: ${String(lastError).slice(0, 160)}`);
  if (dropped.length) {
    const update = { verdict: "not_move", verdict_player: null, verdict_at: new Date().toISOString(), verdict_attempts: 0, verdict_model: SCREEN_MODEL, verdict_prompt: SCREEN_PRINT };
    const { error } = await supabase.from("transfer_news").update(update).in("id", dropped);
    if (error) out.warnings.push(`선별 결과 저장 실패: ${error.message}`);
    else out.dropped = dropped.length;
  }
  out.needs = orderJudgeNeeds(needs.filter((n) => !n.screen || passed.has(n.id)), { limit });
  return out;
}
