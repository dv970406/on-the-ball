/**
 * LLM 판정 단계(`scripts/lib/transfer/judge.mjs`) 회귀 테스트 — API를 부르지 않는다
 * (모델 출력은 비결정적이라 **해석·조립·저장 흐름만** 검사한다).
 *
 *   node scripts/test-transfer-judge.mjs
 */
import { createNameBook } from "./lib/transfer/names-ko.mjs";
import { subjectKey } from "./lib/transfer/player-key.mjs";
import { JUDGE_CONFIGS, judgeFingerprint, prepareJudgeInput } from "./lib/transfer/judge-prompt.mjs";
import { evidenceIn, fullNameFor, koNameOf, sourceFingerprint, judgeFee, localizeSummary, moneyMentions, replayJudgements, isEnumeratedWith, loneOtherClub, normalizeDestination,
  ARTICLE_MAX_CHARS,
  BODY_MAX_CHARS,
  EVIDENCE_MAX_CHARS,
  JUDGE_MODEL,
  JUDGE_SCHEMA,
  JUDGE_STAGES,
  SUMMARY_MAX_CHARS,
  applyCorrections,
  buildGlossary,
  buildJudgeRequest,
  buildSystem,
  composeText,
  extractArticleText,
  fetchArticleText,
  isKoName,
  judgeSummary,
  mentionIn,
  normalizeQuote,
  parseJudgement,
  resolveClubs,
  runJudgements,
  stripLinks,
  wantsArticle,
} from "./lib/transfer/judge.mjs";

let pass = 0;
let fail = 0;
function check(name, ok, detail = "") {
  if (ok) pass += 1;
  else fail += 1;
  console.log(`${ok ? "✅" : "❌"} ${name}${ok ? "" : ` — ${detail}`}`);
}
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const NO_FIX = { corrections: {} };
const J = (o) => JSON.stringify({ player: null, player_ko: null, stage: null, from: null, to: null, suitors: [], summary_ko: null, ...o });
const ALABA = { ...NO_FIX, player: "David Alaba" };

// ── 행선지 정규화 — 지시문을 모델이 양방향으로 어긴다(감사) ──────────────────
{
  const T1 = "Tottenham, Newcastle and Chelsea are interested in Giorgio Scalvini.";
  check("행선지 — to가 관심 구단들과 같은 나열이면 suitors 맨 앞으로 내린다", eq(normalizeDestination({ to: "Tottenham", suitors: ["Newcastle", "Chelsea"] }, T1), { to: null, suitors: ["Tottenham", "Newcastle", "Chelsea"] }));
  check("행선지 — 'as well as' 나열도 같다", eq(normalizeDestination({ to: "Arsenal", suitors: ["Real Madrid"] }, "Arsenal, as well as Real Madrid, have made contact with Haaland's representatives."), { to: null, suitors: ["Arsenal", "Real Madrid"] }));
  check("행선지 — 나열 밖의 주된 구단은 그대로 둔다(competition from …)", eq(normalizeDestination({ to: "Chelsea", suitors: ["Manchester United", "Liverpool"] }, "Chelsea are monitoring Tyrick Mitchell but may face competition from Manchester United and Liverpool."), { to: "Chelsea", suitors: ["Manchester United", "Liverpool"] }));
  check("행선지 — to가 없고 관심 구단이 하나뿐이면 그 구단이 행선지다", eq(normalizeDestination({ to: null, suitors: ["Liverpool"] }, "Liverpool have some interest in Lamine Camara."), { to: "Liverpool", suitors: [] }));
  check("행선지 — 하나뿐이어도 '여럿 중 하나'로 언급됐으면 올리지 않는다(among the sides · also attracting)",
    eq(normalizeDestination({ to: null, suitors: ["Besiktas"] }, "Besiktas were among the sides interested in signing Willock in the summer."), { to: null, suitors: ["Besiktas"] }) &&
    eq(normalizeDestination({ to: null, suitors: ["Barcelona"] }, "The same three Premier League clubs are keeping an eye on Alessandro Bastoni, who is also attracting interest from Barcelona."), { to: null, suitors: ["Barcelona"] }));
  check("행선지 — 이름 없는 구단 무리와 함께 나온 하나는 올리지 않는다(Championship clubs and Celtic)", eq(normalizeDestination({ to: null, suitors: ["Celtic"] }, "Championship clubs and Celtic are eyeing a move for Liverpool defender Luke Chambers."), { to: null, suitors: ["Celtic"] }));
  check("행선지 — to도 없고 관심 구단이 여럿이면 그대로", eq(normalizeDestination({ to: null, suitors: ["Real Madrid", "Barcelona"] }, "Real Madrid and Barcelona are ready to pounce."), { to: null, suitors: ["Real Madrid", "Barcelona"] }));
  check("행선지 — 공백만으로 이어진 이름은 나열이 아니다", !isEnumeratedWith("Chelsea Liverpool", "Chelsea", ["Liverpool"]));
}

// ── 근거 대조 — 줄인 인용은 받고, 지어낸 인용은 받지 않는다 ──────────────────────
{
  const AMP = "Leeds United have no plans to sell Wales defender Ethan Ampadu, 26, despite links with his former club Chelsea. (Football Insider)";
  check("근거 — 나이 표기를 뺀 인용을 받는다", evidenceIn(AMP, "Leeds United have no plans to sell Wales defender Ethan Ampadu, despite links with his former club Chelsea"));
  const ALA = "🚨⚪️⚫️ EXCLUSIVE: Udinese have reached a verbal agreement with David Alaba! Austrian star, a dream signing for the Italian club. Formal steps needed ahead of the here we go.";
  check("근거 — '...'로 가운데를 건너뛴 인용을 받는다(조각이 순서대로 있다)", evidenceIn(ALA, "Udinese have reached a verbal agreement with David Alaba! ... Formal steps needed ahead of the here we go"));
  check("근거 — 말줄임표(…)도 같다", evidenceIn(ALA, "Udinese have reached a verbal agreement with David Alaba… Formal steps needed ahead"));
  check("근거 — 조각마다 원문에 있으면 순서가 달라도 받는다(모델은 뒤 문단의 문장을 먼저 적는다)", evidenceIn(ALA, "Formal steps needed ahead ... Udinese have reached a verbal agreement"));
  {
    const PORTO = "FC Porto agree deal to sign Chris Smalling, here we go!\n\nDeal done for the English centre back joining as free agent.\n\nMedical underway right now for English defender joining Porto.";
    check("근거 — \"...\" 없이 이어 적은 두 문장도 문장마다 원문에 있으면 받는다", evidenceIn(PORTO, "FC Porto agree deal to sign Chris Smalling, here we go! Medical underway right now"));
    check("근거 — ⚠ 문장 하나라도 원문에 없으면 받지 않는다", !evidenceIn(PORTO, "FC Porto agree deal to sign Chris Smalling, here we go! He signs a five year contract"));
    check("근거 — ⚠ 짧은 조각만으로는 받지 않는다", !evidenceIn(PORTO, "Deal done. Here we go!"));
  }
  check("근거 — 낱말 하나를 바꾼 인용은 받지 않는다(he ↔ they)", !evidenceIn("Falk suggesting they could well return in a year's time.", "he could well return in a year's time"));
  check("근거 — 원문에 없는 낱말이 끼면 받지 않는다", !evidenceIn(AMP, "Leeds United have agreed to sell Wales defender Ethan Ampadu"));
  check("근거 — 멀리 떨어진 낱말을 이어 붙인 인용은 받지 않는다(건너뛰기 한도)", !evidenceIn("Chelsea are keen. Many weeks later and after a long saga involving several other clubs and agents, Arsenal finally sign John Doe.", "Chelsea sign John Doe"));
  check("근거 — 한두 낱말짜리 조각은 받지 않는다", !evidenceIn(ALA, "Udinese ... Alaba"));
  check("이름 대조는 그대로 통째 일치다(건너뛰어 맞추지 않는다)", parseJudgement(J({ move: true, from: "Real Madrid", evidence: "Sociedad and Atletico Madrid are keen", summary_ko: "요약." }), "Real Sociedad and Atletico Madrid are keen on John Doe.", { ...NO_FIX, player: "John Doe" }).from === null);
}

// ── 행선지 후처리 — 모델이 비워 보낸 행선지 · '여럿 중 하나'로 확정한 행선지 ──────────
{
  check("행선지 — 하나만 적었어도 원문이 '여러 구단 중 하나'라 하면 관심 구단으로 내린다", eq(normalizeDestination({ to: "Manchester United", suitors: [] }, "Manchester United are one of the clubs interested in Real Madrid forward Endrick."), { to: null, suitors: ["Manchester United"] }) && eq(normalizeDestination({ to: "Real Madrid", suitors: [] }, "Real Madrid and several Premier League clubs are tracking Jarrad Branthwaite."), { to: null, suitors: ["Real Madrid"] }));
  check("행선지 — also는 내리는 표지가 아니다(다른 선수 얘기일 수 있다)", eq(normalizeDestination({ to: "Bayern Munich", suitors: [] }, "Bayern Munich are also eyeing a move for French defender Jules Kounde."), { to: "Bayern Munich", suitors: [] }));
  check("행선지 — 짧은 글에 출발 말고 구단이 하나뿐이고 영입 관심 글이면 그 구단", loneOtherClub("Tottenham are interested in Galatasaray striker Mauro Icardi, 33.", "Galatasaray") === "Tottenham Hotspur" && loneOtherClub("AS Roma are expected to double their asking price for Chelsea target Manu Kone, 25, to £86m in January.", "AS Roma") === "Chelsea");
  check("행선지 — 떠나온 구단(joined from X)·전 소속(former X)은 행선지가 아니다", loneOtherClub("Benfica forward John Doe, who joined from Porto last year, is a target for a move.", "Benfica") === null && loneOtherClub("Former Chelsea winger John Doe wants to leave Juventus and is a target.", "Juventus") === null);
  check("행선지 — 구단이 둘 이상이거나 긴 기사면 짐작하지 않는다", loneOtherClub("Arsenal and Tottenham are monitoring Bayer Leverkusen's Ibrahim Maza.", "Bayer Leverkusen") === null && loneOtherClub(`Tottenham are interested in Galatasaray striker Mauro Icardi.\n\n[기사 본문]\n…`, "Galatasaray") === null);
  check("행선지 — 이름 없는 구단 무리가 함께 나오면 하나로 확정하지 않는다(Championship clubs)", loneOtherClub("Celtic and Championship clubs want to sign Liverpool defender Luke Chambers on loan.", "Liverpool") === null);
  check("행선지 — 출발 구단을 모르면 짐작하지 않는다", loneOtherClub("Tottenham are interested in Mauro Icardi.", null) === null);
}

// ── 재계약 가드 — 지금 구단과의 계약 합의를 이적 단계로 읽지 않는다(케인) ──────────────
{
  const KANE = "Harry Kane makes feelings clear on Tottenham return as agreement 'close'. Kane is now on the verge of agreeing a new contract to extend his time with Bayern, which would see rumours of a potential return to Tottenham come to an end.";
  const opt = { ...NO_FIX, player: "Harry Kane" };
  const r = parseJudgement(J({ move: true, stage: "agreement", evidence: "Kane is now on the verge of agreeing a new contract to extend his time with Bayern", summary_ko: "요약." }), KANE, opt);
  check("재계약 — 근거가 재계약이고 행선지 없는 '합의'는 이동 아님(재계약)", r.kind === "not_move" && r.renewal === true);
  check("재계약 — 같은 근거라도 부인으로 읽은 판정은 그대로(복귀설을 끝내는 보도)", parseJudgement(J({ move: true, stage: "denied", from: "Bayern", suitors: ["Tottenham"], evidence: "Kane is now on the verge of agreeing a new contract to extend his time with Bayern", summary_ko: "요약." }), KANE, opt).kind === "move");
  check("재계약 — 행선지가 있으면 가드가 걸리지 않는다(이적하며 새 계약)", parseJudgement(J({ move: true, stage: "agreement", to: "Tottenham", evidence: "rumours of a potential return to Tottenham come to an end", summary_ko: "요약." }), KANE, opt).kind === "move");
  const COLE = "Leeds midfielder Tom Cole has rejected a new contract. Bids from Everton and Fulham have been submitted.";
  const coleOpt = { ...NO_FIX, player: "Tom Cole" };
  check("재계약 — 관심 구단이 여럿인 제안은 근거가 그 구단을 말하면 이동이다(재계약 거절 + 제안)",
    parseJudgement(J({ move: true, stage: "offer", from: "Leeds", suitors: ["Everton", "Fulham"], evidence: "Leeds midfielder Tom Cole has rejected a new contract. Bids from Everton and Fulham have been submitted.", summary_ko: "요약." }), COLE, coleOpt).kind === "move");
  const KANE_INT = "Harry Kane is on the verge of agreeing a new contract with Bayern despite interest from Tottenham and Arsenal.";
  check("재계약 — 관심 구단만 있는 '합의'는 여전히 재계약이다(상대가 하나여야 합의다)",
    parseJudgement(J({ move: true, stage: "agreement", suitors: ["Tottenham", "Arsenal"], evidence: KANE_INT, summary_ko: "요약." }), KANE_INT, opt).renewal === true);
  const KANE_BENCH = "Kane is now on the verge of agreeing a new contract to extend his time with Bayern, which would see rumours of a potential return to Tottenham come to an end. Tottenham hold matching rights on any offer, and Arsenal are monitoring.";
  check("재계약 — 재계약 문장 안에서만 말한 구단은 관심 구단으로 세지 않는다(끝난 복귀설)",
    parseJudgement(J({ move: true, stage: "offer", from: "Bayern", suitors: ["Tottenham", "Arsenal"], evidence: "Kane is now on the verge of agreeing a new contract to extend his time with Bayern, which would see rumours of a potential return to Tottenham come to an end.", summary_ko: "요약." }), KANE_BENCH, opt).renewal === true);
  check("재계약 — 협상은 관심 구단을 따로 말해도 재계약으로 접는다(재계약 협상과 가를 수 없다 — 벤치의 케인 기사)",
    parseJudgement(J({ move: true, stage: "talks", from: "Bayern", suitors: ["Tottenham", "Arsenal"], evidence: KANE_BENCH, summary_ko: "요약." }), KANE_BENCH, opt).renewal === true);
  check("재계약 — 근거가 관심 구단을 말하지 않는 제안은 재계약이다",
    parseJudgement(J({ move: true, stage: "offer", from: "Leeds", suitors: ["Everton", "Fulham"], evidence: "Leeds midfielder Tom Cole has rejected a new contract.", summary_ko: "요약." }), COLE, coleOpt).renewal === true);
}

// ── 임대 ────────────────────────────────────────────────────────────────
{
  const opt = { ...NO_FIX, player: "Alejandro Garnacho" };
  const GARN = "Alejandro Garnacho joined Aston Villa on loan from Chelsea in the summer with an obligation to buy. The obligation is worth £42.5m and looks easily achievable.";
  const standing = parseJudgement(J({ move: true, on_loan: { owner: "Chelsea", at: "Aston Villa" }, form: "loan_standing", loan_clause: "obligation", stage: "agreement", from: "Chelsea", to: "Aston Villa", fee: { text: "£42.5m", amount: 42.5, currency: "GBP", kind: "buy_clause" }, evidence: "joined Aston Villa on loan from Chelsea", summary_ko: "요약." }), GARN, opt);
  check("임대 — 진행 중 임대는 형태·보유 구단·임대 구단·의무 조항·조항 금액을 받고 단계는 버린다(새 움직임이 아니다)",
    eq([standing.kind, standing.form, standing.stage, standing.loanOwner, standing.loanClub, standing.loanClause, standing.fee?.kind], ["move", "loan_standing", null, "Chelsea", "Aston Villa", "obligation", "buy_clause"]), JSON.stringify(standing));
  const NOLOAN = "Chelsea have agreed a £40m fee with Aston Villa for Alejandro Garnacho.";
  const noLoan = parseJudgement(J({ move: true, on_loan: { owner: "Chelsea", at: "Aston Villa" }, form: "loan", loan_clause: "option", stage: "agreement", from: "Chelsea", to: "Aston Villa", fee: { text: "£40m", amount: 40, currency: "GBP", kind: "buy_clause" }, evidence: "agreed a £40m fee", summary_ko: "요약." }), NOLOAN, opt);
  check("임대 — 원문에 임대 낱말이 없으면 완전 이적으로 접고 임대 상태·조항·임대 금액을 버린다(판정은 남긴다)",
    eq([noLoan.kind, noLoan.form, noLoan.loanOwner, noLoan.loanClub, noLoan.loanClause, noLoan.fee], ["move", "permanent", null, null, null, null]), JSON.stringify(noLoan));
  const NOCLAUSE = "Napoli have agreed a loan deal with Chelsea for Alejandro Garnacho.";
  const noClause = parseJudgement(J({ move: true, form: "loan", loan_clause: "option", stage: "agreement", from: "Chelsea", to: "Napoli", evidence: "agreed a loan deal with Chelsea", summary_ko: "요약." }), NOCLAUSE, opt);
  check("임대 — 원문이 조항을 말하지 않으면 조항을 버린다", noClause.form === "loan" && noClause.loanClause === null && noClause.stage === "agreement", JSON.stringify(noClause));
  check("임대 — 형태를 묻기 전의 옛 원출력은 형태가 없다(모른다 — 완전 이적으로 짐작하지 않는다)", parseJudgement(J({ move: true, stage: "agreement", from: "Chelsea", to: "Napoli", evidence: "agreed a loan deal with Chelsea", summary_ko: "요약." }), NOCLAUSE, opt).form === null);
  const EXT = "Juventus have extended Alejandro Garnacho's loan from Chelsea until the end of next season.";
  const ext = parseJudgement(J({ move: true, form: "loan_extend", stage: "agreement", from: "Chelsea", evidence: "Juventus have extended Alejandro Garnacho's loan from Chelsea", summary_ko: "요약." }), EXT, opt);
  check("임대 — 임대 연장은 \"extended\"를 말해도 재계약 가드에 걸리지 않는다", ext.kind === "move" && ext.form === "loan_extend", JSON.stringify(ext));
  const same = parseJudgement(J({ move: true, on_loan: { owner: "Chelsea", at: "Chelsea" }, form: "permanent", stage: "rumour", from: "Chelsea", suitors: ["Napoli"], evidence: "Napoli have agreed a loan deal with Chelsea", summary_ko: "요약." }), NOCLAUSE, opt);
  check("임대 — 보유 구단과 임대 구단이 같으면 임대 구단을 버린다", same.loanOwner === "Chelsea" && same.loanClub === null, JSON.stringify(same));
  const permClause = parseJudgement(J({ move: true, form: "permanent", stage: "rumour", from: "Chelsea", suitors: ["Napoli"], fee: { text: "£42.5m", amount: 42.5, currency: "GBP", kind: "buy_clause" }, evidence: "joined Aston Villa on loan from Chelsea", summary_ko: "요약." }), GARN, opt);
  check("임대 — 완전 이적 판정의 조항 금액은 받지 않는다(이적료처럼 그려진다)", permClause.fee === null, JSON.stringify(permClause.fee));
  // 진행 중 임대라면서 원문에 임대 낱말이 없다 — 완전 이적으로 접으면 단계가 비어 파생이 규칙 단계로 딜을 움직인다(가르나초 사고 경로)
  const PERM_ONLY = "Alejandro Garnacho will join Aston Villa permanently for £42.5m if conditions are met.";
  const standingNoLoan = parseJudgement(J({ move: true, form: "loan_standing", stage: null, from: "Chelsea", to: "Aston Villa", fee: { text: "£42.5m", amount: 42.5, currency: "GBP", kind: "buy_clause" }, evidence: "will join Aston Villa permanently", summary_ko: "요약." }), PERM_ONLY, opt);
  check("임대 — 원문에 임대 낱말이 없는 진행 중 임대 판정은 이동 아님이다(완전 이적으로 접어 단계를 비우지 않는다)", standingNoLoan.kind === "not_move" && standingNoLoan.standingWithoutLoan === true, JSON.stringify(standingNoLoan));
  // 행선지를 못 읽은 이적설 — 지금 임대로 뛰는 구단은 "하나뿐인 다른 구단"이 아니다
  const DIG = "There is interest in Michele Di Gregorio, who is on loan at Bournemouth from Juventus.";
  const dig = parseJudgement(J({ move: true, form: "permanent", on_loan: { owner: "Juventus", at: "Bournemouth" }, stage: "rumour", from: "Juventus", to: null, suitors: [], evidence: "There is interest in Michele Di Gregorio", summary_ko: "요약." }), DIG, { ...NO_FIX, player: "Michele Di Gregorio" });
  check("임대 — 행선지를 못 읽은 보도에서 임대 구단을 행선지로 올리지 않는다(디 그레고리오 → 본머스가 아니다)", dig.kind === "move" && dig.to === null && dig.loanClub === "Bournemouth", JSON.stringify(dig));
  const CONV = "Atletico Madrid want to keep John Doe, on loan from Juventus, and are interested in a permanent deal.";
  const conv = parseJudgement(J({ move: true, form: "loan_convert", on_loan: { owner: "Juventus", at: "Atletico Madrid" }, stage: "rumour", from: "Juventus", to: null, suitors: [], evidence: "Atletico Madrid want to keep John Doe", summary_ko: "요약." }), CONV, { ...NO_FIX, player: "John Doe" });
  check("임대 — 완전 영입 전환에서 행선지가 비면 지금 임대로 뛰는 구단이 행선지다", conv.to === "Atletico Madrid", JSON.stringify(conv));
  check("임대 — 일반어 \"options\"는 조항 낱말이 아니다", parseJudgement(J({ move: true, form: "loan", loan_clause: "option", stage: "agreement", from: "Chelsea", to: "Napoli", evidence: "agreed a loan deal with Chelsea", summary_ko: "요약." }), "Napoli have agreed a loan deal with Chelsea for Alejandro Garnacho. United have other options in attack.", opt).loanClause === null);
}

// ── 해석 ────────────────────────────────────────────────────────────────
const BODY = "Udinese have reached a verbal agreement with David Alaba! Austrian star leaves Real Madrid as a free agent.";
{
  const r = parseJudgement(J({ move: true, player: "David Alaba", player_ko: "다비드 알라바", stage: "agreement", from: "Real Madrid", to: "Udinese", evidence: "reached a verbal agreement with David Alaba", summary_ko: "다비드 알라바가 우디네세와 구두 합의했다." }), BODY, ALABA);
  check("이동 + 근거 + 선수·단계·구단·요약 → move", eq(r, { kind: "move", rawClubs: ["Real Madrid", "Udinese"], unsourcedClubs: [], player: "David Alaba", playerKo: "다비드 알라바", stage: "agreement", evidence: "reached a verbal agreement with David Alaba", from: "Real Madrid", to: "Udinese", suitors: [], form: null, loanOwner: null, loanClub: null, loanClause: null, fee: null, summary: "다비드 알라바가 우디네세와 구두 합의했다.", summaryIssue: null }), JSON.stringify(r));
}
// ── 다른 사람·없는 구단·없는 금액 ────────────────────────────────────────
{
  const known = (list) => createNameBook({ players: {}, clubs: {}, cache: list.map(([key, name_en, name_ko, wikidata_id]) => ({ kind: "player", key, name_en, name_ko, wikidata_id, source: "wikidata", checked_at: "2026-12-29T00:00:00Z" })) });
  const book = known([["dusan vlahovic", "Dusan Vlahovic", "두샨 블라호비치", "Q1"], ["gianluca scamacca", "Gianluca Scamacca", "잔루카 스카마카", "Q2"], ["bruno fernandes", "Bruno Fernandes", "브루누 페르난데스", "Q3"], ["jude bellingham", "Jude Bellingham", "주드 벨링엄", "Q4"], ["rodri", "Rodri", "로드리", "Q5"], ["nico paz", "Nico Paz", "니코 파스", "Q6"]]);
  const read = (body, o, player) => parseJudgement(J({ move: true, evidence: body.slice(0, 40), summary_ko: "요약.", stage: "talks", ...o }), body, { ...NO_FIX, player, names: book });
  check("다른 사람 — ⚠ 원문은 성만, 답은 확인되지 않은 전체 이름이면 물은 선수의 딜로 만들지 않는다", read("Milan open talks with Galatasaray over Zitolo as Dusan Vlahovic stays.", { player: "Marco Zitolo" }, "Dusan Vlahovic").unnamed === true);
  check("다른 사람 — 원문은 성만이어도 확인된 선수면 그 선수다", read("Juventus eye Scamacca from Atalanta to replace Dusan Vlahovic.", { player: "Gianluca Scamacca" }, "Dusan Vlahovic").player === "Gianluca Scamacca");
  check("다른 사람 — 악센트만 다른 이름도 원문에 있는 이름이다", read("Fenerbahce in talks for Orkun Kokcu, a friend of Dusan Vlahovic.", { player: "Orkun Kökçü" }, "Dusan Vlahovic").player === "Orkun Kökçü");
  check("다른 사람 — ⚠ 이름 하나가 겹쳐도 다른 선수다", read("Arsenal in talks to sign Bruno Guimaraes, with Bruno Fernandes staying.", { player: "Bruno Guimaraes" }, "Bruno Fernandes").player === "Bruno Guimaraes" && read("Dortmund in talks to sign Jobe Bellingham, brother of Jude Bellingham.", { player: "Jobe Bellingham" }, "Jude Bellingham").player === "Jobe Bellingham" && read("Atalanta open talks for Rodrigo Muniz. Rodri is injured.", { player: "Rodrigo Muniz" }, "Rodri").player === "Rodrigo Muniz");
  const inter = read("Arsenal have shown interest in Nico Paz, says Fabrizio Romano.", { player: "Nico Paz", from: "Inter", suitors: ["Roma", "Arsenal"] }, "Nico Paz");
  check("없는 구단 — ⚠ 다른 낱말의 조각(interest · Romano)은 구단이 아니다", inter.from === null && !inter.suitors.includes("Roma") && inter.to !== "Roma" && inter.unsourcedClubs.join() === "Inter,Roma", JSON.stringify(inter));
  const bid = (summary_ko, fee) => read("Arsenal bid £60m for Nico Paz.", { player: "Nico Paz", to: "Arsenal", stage: "offer", summary_ko, fee }, "Nico Paz");
  check("없는 금액 — ⚠ 원문에 없는 금액이 든 요약은 버리고, 있는 금액은 둔다", bid("아스날이 니코 파스에게 £65m을 제안했다.").summary === null && bid("아스날이 니코 파스에게 £60m을 제안했다.").summary !== null);
  check("없는 금액 — 숫자가 없는 표기에 붙은 금액은 받지 않는다", read("Arsenal agree an undisclosed fee for Nico Paz.", { player: "Nico Paz", to: "Arsenal", fee: { text: "undisclosed fee", amount: 60, currency: "GBP", kind: "fee" } }, "Nico Paz").fee === null);
  check("요약 — 무엇이 의무인지 적는다", judgeSummary("유벤투스는 의무 조항이 포함된 임대를 원한다.", {}).text === "유벤투스는 완전 이적 의무 조항이 포함된 임대를 원한다." && judgeSummary("유벤투스는 완전 이적 의무 조항이 포함된 임대를 원한다.", {}).text === "유벤투스는 완전 이적 의무 조항이 포함된 임대를 원한다.");
  const loan = (s, loanOwner, ko) => localizeSummary(s, { player: null, playerKoByModel: null, ko: null, loanOwner, clubKo: () => ko });
  check("요약 임대 — ⚠ 이름이 겹치는 다른 구단(레알 소시에다드)은 보유 구단이 아니다", loan("레알 소시에다드에서 임대 중인 니코 파스", "Real Madrid", "레알") === "레알 소시에다드에서 임대 중인 니코 파스" && loan("인터 마이애미에서 임대 중인 니코 파스", "Inter", "인터") === "인터 마이애미에서 임대 중인 니코 파스");
}
// ── 시점·금액·한 토큰 이름·요약 문자 ────────────────────────────────────
{
  const GAKPO = "Cody Gakpo reflects on tough summer after collapse of Manchester City move. He was an £80m target for City in August before talks stalled.";
  const past = parseJudgement(J({ move: true, timing: "past", stage: "collapsed", evidence: "collapse of Manchester City move", summary_ko: "요약." }), GAKPO, { ...NO_FIX, player: "Cody Gakpo" });
  check("시점 — 지난 일의 회고(past)는 이동이라 해도 이동 아님으로 접는다(다시 묻지 않는다)", past.kind === "not_move" && past.retrospective === true, JSON.stringify(past));
  check("시점 — 회고는 근거가 원문과 어긋나도 이동 아님이다(판정 불가로 두고 다시 묻지 않는다)", parseJudgement(J({ move: true, timing: "past", evidence: "지어낸 근거", summary_ko: "요약." }), GAKPO, { ...NO_FIX, player: "Cody Gakpo" }).kind === "not_move");
  {
    const JELTSCH = "Real Madrid are interested in Stuttgart's 20-year-old centre-back Finn Jeltsch. (AS)";
    const r = parseJudgement(J({ move: true, from: "VfB Stuttgart", to: "Real Madrid", evidence: "Real Madrid are interested in Stuttgart's", summary_ko: "요약." }), JELTSCH, { ...NO_FIX, player: "Finn Jeltsch" });
    check("구단 — 모델이 다듬어 적은 이름도 원문에서 잡히는 구단이면 정규명으로 받는다(VfB Stuttgart ← Stuttgart's)", r.from === "VfB Stuttgart" && r.to === "Real Madrid", JSON.stringify(r));
    check("구단 — ⚠ 원문에 없는 구단은 사전에 있어도 받지 않는다", parseJudgement(J({ move: true, from: "Bayern Munich", to: "Real Madrid", evidence: "Real Madrid are interested in Stuttgart's", summary_ko: "요약." }), JELTSCH, { ...NO_FIX, player: "Finn Jeltsch" }).from === null);
  }
  check("시점 — current·없음은 그대로 이동", parseJudgement(J({ move: true, timing: "current", evidence: "collapse of Manchester City move", summary_ko: "요약." }), GAKPO, { ...NO_FIX, player: "Cody Gakpo" }).kind === "move");

  const MINTEH = "Liverpool had a £60m bid for Yankuba Minteh rejected, with Brighton wanting £80m. Ronald Araujo's option is €47m. His wage is £100,000 a week.";
  const fee = (f) => parseJudgement(J({ move: true, evidence: "£60m bid for Yankuba Minteh rejected", summary_ko: "요약.", fee: f }), MINTEH, { ...NO_FIX, player: "Yankuba Minteh" }).fee;
  check("금액 — 원문에 있는 금액·통화면 성격과 함께 받는다", eq(fee({ amount: 60, currency: "GBP", kind: "bid" }), { amount: 60, currency: "GBP", kind: "bid" }));
  check("금액 — ⚠ 원문에 없는 금액은 받지 않는다(판정은 그대로)", fee({ amount: 65, currency: "GBP", kind: "bid" }) === null);
  check("금액 — ⚠ 통화가 다르면 받지 않는다", fee({ amount: 60, currency: "EUR", kind: "bid" }) === null);
  check("금액 — 모르는 성격·범위 밖 금액은 받지 않는다", fee({ amount: 60, currency: "GBP", kind: "wage" }) === null && fee({ amount: 0, currency: "GBP", kind: "fee" }) === null && fee({ amount: 900, currency: "GBP", kind: "fee" }) === null);
  check("금액 — 원문 표기 읽기(£60m · €30.57m · £500k · €500,000 · 60 million euros)", eq(moneyMentions("£60m, €30.57m, £500k, €500,000, 60 million euros").map((m) => `${m.amount}${m.currency}`), ["60GBP", "30.57EUR", "0.5GBP", "0.5EUR", "60EUR"]));
  check("금액 — 단위 없는 작은 수(주급·등번호)는 금액이 아니다", moneyMentions("£80 shirt").length === 0);
  check("금액 — 범위는 두 끝을 모두 금액으로 읽는다(€20-25m · £40m-£50m)", ["20EUR", "25EUR", "40GBP", "50GBP"].every((k) => moneyMentions("a valuation of €20-25m, or £40m-£50m").some((m) => `${m.amount}${m.currency}` === k)));
  check("금액 — 자릿수만 말한 금액(seven-figure)은 값이 아니다", judgeFee({ amount: 1, currency: "GBP", kind: "fee" }, "Manchester United expected to receive seven-figure fee for JJ Gabriel") === null);
  check("금액 — 범위의 높은 값을 판정자가 적으면 받는다", eq(judgeFee({ amount: 25, currency: "EUR", kind: "valuation" }, "a valuation of €20-25m"), { amount: 25, currency: "EUR", kind: "valuation" }));

  const HAALAND = "Chelsea, Arsenal and Bayern Munich are among the teams interested in Haaland.";
  const book = { playersBySurname: (t) => (t === "haaland" ? [{ key: "erling haaland", name: "Erling Haaland" }] : t === "silva" ? [{ key: "bernardo silva", name: "Bernardo Silva" }, { key: "thiago silva", name: "Thiago Silva" }] : []) };
  check("한 토큰 이름 — 아는 선수 한 명의 성이면 전체 이름으로 받는다", parseJudgement(J({ move: true, player: "Haaland", evidence: "interested in Haaland", summary_ko: "요약." }), HAALAND, { ...NO_FIX, names: book }).player === "Erling Haaland");
  check("한 토큰 이름 — 원문에 전체 이름이 있으면 그것", fullNameFor("Alaba", "Alaba: Ex-Real Madrid defender agrees. David Alaba has reached", null) === "David Alaba");
  {
    const one = { playersByOneName: (t) => (t === "andre" ? [{ name: "André Luiz", club: "Corinthians" }] : []) };
    const ask = (text, from, names = one) => parseJudgement(J({ move: true, player: "André", from, to: "Napoli", stage: "medical", evidence: "André will undergo his Napoli medical", summary_ko: "요약." }), text, { player: null, names });
    const body = "Corinthians midfielder André will undergo his Napoli medical tomorrow.";
    check("한 낱말로 불리는 선수 — 출발이 사전의 구단이면 그 선수다", ask(body, "Corinthians").player === "André Luiz");
    check("한 낱말로 불리는 선수 — 출발을 못 읽었으면 원문에 그 구단이 있을 때만", ask(body, null).player === "André Luiz" && ask("André will undergo his Napoli medical tomorrow.", null).unnamed === true);
    check("한 낱말로 불리는 선수 — ⚠ 다른 구단에서 떠나는 동명이인은 받지 않는다", ask("Wolves midfielder André will undergo his Napoli medical. He faced Corinthians once.", "Wolves").unnamed === true);
    check("한 낱말로 불리는 선수 — 기사 본문이 그 낱말로만 불러도 제목뿐인 글로 접지 않는다", parseJudgement(J({ move: true, player: "André", from: "Corinthians", to: "Napoli", stage: "medical", evidence: "André will undergo his Napoli medical", summary_ko: "요약." }), body, { player: null, names: one, article: body }).kind === "move");
    check("한 낱말로 불리는 선수 — 사전에 없으면 받지 않는다", ask(body, "Corinthians", {}).unnamed === true);
  }
  check("한 토큰 이름 — ⚠ 같은 성의 아는 선수가 둘이면 풀지 않는다", fullNameFor("Silva", "City want Silva.", book) === null);
  const patric = parseJudgement(J({ move: true, player: "Zitolo", evidence: "Lazio have sold Zitolo", summary_ko: "요약." }), "Official: Lazio have sold Zitolo to Al-Ettifaq.", { ...NO_FIX, names: book });
  check("한 토큰 이름 — ⚠ 못 풀면 이동 아님(선수 미특정)이고 그 이름을 남긴다(사람이 사전에 넣는다)", patric.kind === "not_move" && patric.unnamed === true && patric.mention === "Zitolo", JSON.stringify(patric));

  {
    const LIVE = "Transfer news LIVE: Arsenal target Alexander-Arnold; Man Utd triple deal\n\nFollow all the latest";
    const body = "Liverpool have appointed Julian Ward as sporting director.";
    const opt = { ...NO_FIX, player: "Trent Alexander-Arnold" };
    const j = J({ move: true, to: "Arsenal", evidence: "Arsenal target Alexander-Arnold", summary_ko: "요약." });
    check("제목뿐 — ⚠ 받은 기사 본문에 그 선수가 없으면 이동 아님(라이브 블로그·모음의 제목)", parseJudgement(j, `${LIVE}\n\n[기사 본문]\n${body}`, { ...opt, article: body }).titleOnly === true);
    check("제목뿐 — 본문에 성이 나오면 그대로 이동", parseJudgement(j, `${LIVE}\n\n[기사 본문]\nArsenal want Alexander-Arnold.`, { ...opt, article: "Arsenal want Alexander-Arnold." }).kind === "move");
    check("제목뿐 — 기사 본문을 받지 않는 글(SNS·가십 항목)은 보지 않는다", parseJudgement(j, LIVE, opt).kind === "move");
  }
  {
    // 확인된 선수만 아는 사전 — 성만 나온 글·틀린 이름으로 물은 글
    const known = new Set(["tyrick mitchell", "estevao willian"]);
    const names = { ...book, isVerifiedPlayer: (k) => known.has(k) };
    const read = (over, text, opt = {}) => parseJudgement(J({ move: true, stage: "rumour", to: "Chelsea", summary_ko: "요약.", ...over }), text, { ...NO_FIX, names, ...opt });
    const MITCHELL = "Chelsea are keen on Crystal Palace left-back Mitchell.";
    check("이름 대조 — 성만 나온 글에 모델이 확인된 선수의 전체 이름을 적으면 받는다", read({ player: "Tyrick Mitchell", evidence: MITCHELL }, MITCHELL).player === "Tyrick Mitchell");
    check("이름 대조 — ⚠ 확인되지 않은 전체 이름은 받지 않는다", read({ player: "Marlon Mitchell", evidence: MITCHELL }, MITCHELL).kind === "not_move");
    const YAYA = "Chelsea are keen on Reims' Yaya Fofana.";
    check("틀린 이름으로 물은 글 — 물은 이름이 미확인이면 모델이 읽은 이름을 따른다", read({ player: "Yaya Fofana", evidence: YAYA }, YAYA, { player: "Reims’ Yaya Fofana" }).player === "Yaya Fofana");
    check("틀린 선수로 물은 글 — 확인된 선수로 물었어도 모델이 원문의 다른 사람을 당사자로 적으면 그 사람이다", read({ player: "Yaya Fofana", evidence: YAYA }, YAYA, { player: "Tyrick Mitchell" }).player === "Yaya Fofana");
    const SINGO = "Milan are considering Galatasaray defender Singo as cover for Tyrick Mitchell.";
    const lost = read({ player: "Singo", evidence: SINGO }, SINGO, { player: "Tyrick Mitchell" });
    check("틀린 선수로 물은 글 — ⚠ 바로잡은 이름을 한 사람으로 풀지 못하면 접는다(물은 선수의 딜로 만들지 않는다)", lost.kind === "not_move" && lost.unnamed === true && lost.mention === "Singo", JSON.stringify(lost));
    const LONG = "Chelsea are keen on Mitchell of Palace.";
    check("틀린 선수로 물은 글 — 성만 적은 답은 물은 선수다", read({ player: "Mitchell", evidence: LONG }, LONG, { player: "Tyrick Mitchell" }).player === "Tyrick Mitchell");
    const KV = "PSG to compete with Barca to sign Tornike Kvaratskhelia, brother of Khvicha Kvaratskhelia.";
    const withKv = { ...names, isVerifiedPlayer: (k) => k === "khvicha kvaratskhelia" };
    check("틀린 선수로 물은 글 — 형제는 이름이 다르면 다른 사람이다(흐비차 ≠ 토르니케)", read({ player: "Tornike Kvaratskhelia", evidence: KV }, KV, { player: "Khvicha Kvaratskhelia", names: withKv }).player === "Tornike Kvaratskhelia");
    const VINI = "Arsenal want Vini Jr this winter.";
    check("틀린 선수로 물은 글 — 줄여 쓴 이름은 새 선수가 아니다", read({ player: "Vini Jr", evidence: VINI }, VINI, { player: "Vinicius Junior", names: { ...names, isVerifiedPlayer: (k) => k === "vinicius junior" } }).player === "Vinicius Junior");
    const OPTION = "Chelsea want Yaya Fofana until June with an option to buy.";
    check("임대 낱말 — 붙임표 없는 option to buy도 임대다", read({ player: "Yaya Fofana", form: "loan", evidence: OPTION }, OPTION).form === "loan");
  }
  check("요약 이름 — 영문 이름과 모델의 제 표기를 사전 표기로, 영문으로 남은 구단을 한국어로", localizeSummary("맨유의 JJ Gabriel과 JJ 개브리얼을 Sporting CP가 원한다.", { player: "JJ Gabriel", playerKoByModel: "JJ 개브리얼", ko: "JJ 가브리엘", rawClubs: ["Sporting CP"], clubKo: (raw) => (raw === "Sporting CP" ? "스포르팅 CP" : null) }) === "맨유의 JJ 가브리엘과 JJ 가브리엘을 스포르팅 CP가 원한다.");
  {
    const club = { Chelsea: "첼시", PSV: "PSV 에인트호번" };
    const loc = (s, rawClubs) => localizeSummary(s, { player: null, playerKoByModel: null, ko: null, rawClubs, clubKo: (raw) => club[raw] ?? null, personKo: (n) => (n === "Alex Scott" ? "알렉스 스콧" : null) });
    check("요약 이름 — 같은 구단이 한국어와 영문으로 함께 남으면 영문도 바꾼다", loc("Chelsea 소속 에스테방을 두고 첼시가 거부했다.", ["Chelsea"]) === "첼시 소속 에스테방을 두고 첼시가 거부했다.");
    check("요약 이름 — ⚠ 영문을 품은 한국어 이름이 이미 있으면 겹쳐 바꾸지 않는다", loc("PSV 에인트호번이 원한다.", ["PSV"]) === "PSV 에인트호번이 원한다.");
    check("요약 이름 — 괄호로 병기한 영문을 바꾸면 되풀이를 걷는다", loc("첼시(Chelsea)가 원한다.", ["Chelsea"]) === "첼시가 원한다.");
    const loan = (s, loanOwner) => localizeSummary(s, { player: null, playerKoByModel: null, ko: null, loanOwner, clubKo: (raw) => (raw === "Tottenham" ? "토트넘" : null) });
    check("요약 임대 — 보유 구단에서 '임대 중인'은 '임대로 온'으로, 보유 구단이 아니면 그대로", loan("토트넘 홋스퍼에서 임대 중인 비카리오", "Tottenham") === "토트넘 홋스퍼에서 임대로 온 비카리오" && loan("토트넘에서 임대 중인 비카리오", null) === "토트넘에서 임대 중인 비카리오" && loan("유벤투스에서 임대 중인 비카리오", "Tottenham") === "유벤투스에서 임대 중인 비카리오");
    check("요약 이름 — 소문자 전치사가 낀 매체 이름도 통째로 바꾼다", localizeSummary("La Gazzetta dello Sport가 전했다.", { player: null, playerKoByModel: null, ko: null, personKo: (n) => (n === "La Gazzetta dello Sport" ? "가제타 델로 스포르트" : null) }) === "가제타 델로 스포르트가 전했다.");
    check("요약 이름 — 보도의 선수가 아닌 사람도 사전에 있는 전체 이름이면 바꾼다", loc("첼시는 Alex Scott을 본다.", []) === "첼시는 알렉스 스콧을 본다.");
  }
  {
    const sum = (s, fixes = {}) => judgeSummary(s, fixes).text;
    check("교정표 — 바꾼 낱말 뒤의 조사를 맞춘다", sum("인터 밀란이 원한다. 인터 밀란과 협상한다.", { "인터 밀란": "인테르" }) === "인테르가 원한다. 인테르와 협상한다.");
    check("교정표 — ⚠ 이미 새 표기인 자리는 겹쳐 바꾸지 않는다", sum("트렌트가 원한다.", { 트렌: "트렌트" }) === "트렌트가 원한다.");
    check("메타 — 앞 절의 사실은 남기고 정보 부재 절만 걷는다", sum("첼시가 원한다. 그는 한 경기만 출전했고 구체적인 행선지나 금액은 나오지 않았다.") === "첼시가 원한다. 그는 한 경기만 출전했다." && sum("첼시가 원한다. 아직 제안 단계는 아니며 금액은 나오지 않았다.") === "첼시가 원한다. 아직 제안 단계는 아니다." && sum("첼시가 원한다. 처우가 거론되지만 구체적인 금액은 나오지 않았다.") === "첼시가 원한다. 처우가 거론된다.");
    check("메타 — 제목만 봤다는 문장과 출처뿐인 문장을 걷는다", sum("첼시가 원한다. 제목만 있어 구체적인 이적료나 조건은 확인되지 않는다.") === "첼시가 원한다." && sum("첼시가 원한다. 영국 매체 The Sun의 보도이며 금액은 나오지 않았다.") === "첼시가 원한다.");
    check("메타 — ⚠ 비공개 이적료(보도가 말한 사실)는 남긴다", sum("첼시가 영입했고 이적료는 공개되지 않았다.") === "첼시가 영입했고 이적료는 공개되지 않았다.");
    check("금액 — 통화 낱말을 기호로 접는다(범위 포함)", sum("80m euro 바이아웃과 12m-15m euros가 거론된다.") === "€80m 바이아웃과 €12m-15m가 거론된다." && sum("€80m euros다.") === "€80m euros다.");
    check("구단 — 이름 뒤의 법인 약어를 걷고 조사를 맞춘다", sum("셀틱 FC가 클뤼프 브뤼허 KV와 CR 플라멩구를 본다.") === "셀틱이 클뤼프 브뤼허와 플라멩구를 본다.");
    check("금액 — 범위의 million과 한글 통화 낱말도 접는다", sum("평가액은 £90-100million이다. €60-70 million에도 팔지 않는다.") === "평가액은 £90-100m이다. €60-70m에도 팔지 않는다." && sum("제안액은 40m 유로(£33m)였다.") === "제안액은 €40m(£33m)였다." && sum("€25m 유로다.") === "€25m 유로다.");
    check("금액 — \"£350,000만\"(뿐)이 35억으로 읽히지 않게 접는다", sum("해외로 가면 £350,000만 받게 된다.") === "해외로 가면 £350k만 받게 된다." && sum("이적료는 £350,000다.") === "이적료는 £350,000다.");
    check("금액 — ⚠ 한 자리 천만(\"£6,000만\" = 60m)은 접지 않는다", sum("이적료는 £6,000만 수준이다.") === "이적료는 £6,000만 수준이다.");
    check("메타 — 마지막 이음말에서 끊는다(앞의 사실 두 개를 남긴다)", sum("리버풀이 원한다. 첼시가 관심을 보이고 맨유도 주시했지만 구체적인 금액은 나오지 않았다.") === "리버풀이 원한다. 첼시가 관심을 보이고 맨유도 주시했다.");
    check("메타 — 형용사 어간은 '-하다'로 맺는다", sum("리버풀이 원한다. 첼시행이 유력하지만 금액은 나오지 않았다.") === "리버풀이 원한다. 첼시행이 유력하다." && sum("리버풀이 원한다. 제안 단계는 아니고 관심 수준이며 금액은 언급되지 않았다.") === "리버풀이 원한다. 제안 단계는 아니고 관심 수준이다.");
    check("메타 — ⚠ 이음말만 남는 문장은 걷고, 동사 어간은 '-한다'로 맺는다", sum("첼시가 관심을 보이고 있다. 하지만 이적료는 알려지지 않았다.") === "첼시가 관심을 보이고 있다." && sum("첼시가 원한다. 영입 의지가 강하지만 이적료는 알려지지 않았다.") === "첼시가 원한다. 영입 의지가 강하다." && sum("첼시가 원한다. 수비를 보강하며 금액은 나오지 않았다.") === "첼시가 원한다. 수비를 보강한다." && !/불구한다/.test(sum("첼시가 원한다. 거절에도 불구하고 이적료는 알려지지 않았다.")));
    check("금액·구단 — ⚠ 두 자리 '€15,000만'은 접지 않고, '1. FC'는 통째로 걷는다", /€15,000만/.test(sum("이적료는 €15,000만 이상이다.")) && sum("존 도가 1. FC 쾰른으로 이적한다.") === "존 도가 쾰른으로 이적한다.");
    check("한자 — 代表·發은 버리지 않고 한글로 바꾼다(그 밖의 한자는 버린다)", sum("독일 U-21 代표팀 소속이다.") === "독일 U-21 대표팀 소속이다." && sum("여름 토리노發 이적이 무산됐다.") === "여름 토리노발 이적이 무산됐다." && judgeSummary("첼시가 選手를 원한다.", {}).text === undefined);
    check("메타 — 문장 첫머리의 금액 부재 절만 걷고 뒤의 사실은 남긴다", sum("첼시가 원한다. 금액은 언급되지 않았고 아스날도 주시하고 있다.") === "첼시가 원한다. 아스날도 주시하고 있다." && sum("다음 행선지는 공식적으로 언급되지 않았고 새 에이전시가 정해졌다.") === "다음 행선지는 공식적으로 언급되지 않았고 새 에이전시가 정해졌다.");
    check("구단 — 조사가 겹쳐도 앞 조사를 맞춘다(셀틱 FC와의 → 셀틱과의)", sum("셀틱 FC와의 협상이 이어진다.") === "셀틱과의 협상이 이어진다.");
    check("구단 — FF도 법인 약어다", sum("말뫼 FF는 붙잡길 원한다.") === "말뫼는 붙잡길 원한다.");
    check("구단 — ⚠ 걷으면 다른 구단이 되는 이름은 둔다", sum("파리 FC 소속 선수와 스포르팅 CP를 본다.") === "파리 FC 소속 선수와 스포르팅 CP를 본다.");
  }
  check("요약 이름 — ⚠ 이미 한국어 이름이 적힌 구단은 다시 바꾸지 않는다(PSV 에인트호번 에인트호번)", localizeSummary("PSV 에인트호번 소속 미드필더", { player: "X Y", playerKoByModel: null, ko: null, rawClubs: ["PSV"], clubKo: () => "PSV 에인트호번" }) === "PSV 에인트호번 소속 미드필더");
  check("요약 이름 — 영문 성만 남은 자리도 사전 표기의 성으로(Gakpo는 → 각포는)", localizeSummary("리버풀이 Cody Gakpo를 원한다. Gakpo는 남는다.", { player: "Cody Gakpo", playerKoByModel: null, ko: "코디 각포" }) === "리버풀이 코디 각포를 원한다. 각포는 남는다.");
  check("요약 이름 — ⚠ 성은 라틴 낱말 경계에서만, 3자 미만 성은 바꾸지 않는다", localizeSummary("Gakposon과 Gakpo", { player: "Cody Gakpo", ko: "코디 각포" }) === "Gakposon과 각포" && localizeSummary("Sá와 Lu가", { player: "José Sá", ko: "주제 사" }) === "Sá와 Lu가");
  check("요약 이름 — 사전 표기가 없으면 그대로 둔다", localizeSummary("Dany Freire가 이적했다.", { player: "Dany Freire", playerKoByModel: null, ko: null }) === "Dany Freire가 이적했다.");
  check("요약 — ⚠ 한자가 섞이면 버린다", judgeSummary("각포는 英 언론의 관심을 받았다.", {}).reason?.includes("英"));
  check("요약 — ⚠ 아랍 문자가 섞이면 버린다", Boolean(judgeSummary("알라바가 메دي컬을 진행한다.", {}).reason));
  check("요약 — 낱말 끝의 行은 '행'으로 고쳐 받는다", judgeSummary("맨체스터 시티行 이적이 무산됐다.", {}).text === "맨체스터 시티행 이적이 무산됐다.");
  check("요약 — 용어를 괄호로 되풀이한 것을 걷는다", judgeSummary("알라바가 우디네세로 이적이 확정되었으며(이적 확정), 1년 계약을 맺는다.", {}).text === "알라바가 우디네세로 이적이 확정되었으며, 1년 계약을 맺는다.");
  check("요약 — 통화 기호·영문 고유명사·악센트는 통과한다", judgeSummary("JJ Gabriel이 €30.57m에 Pavel Šulc와 함께 이적했다.", {}).text != null);
}
check("코드 블록으로 감싸도 읽는다", parseJudgement('```json\n' + J({ move: true, evidence: "Austrian star", summary_ko: "요약." }) + "\n```", BODY, ALABA).kind === "move");
check("근거의 공백·따옴표·대소문자 차이는 접는다", parseJudgement(J({ move: true, evidence: "Udinese have  reached a VERBAL agreement", summary_ko: "요약." }), BODY, ALABA).kind === "move");
check("⚠ 이동이라면서 원문에 없는 근거 → 판정 불가(지어낸 근거로 딜을 열지 않는다)",
  eq(parseJudgement(J({ move: true, evidence: "Alaba completes his medical at Udinese", summary_ko: "요약." }), BODY, ALABA), { kind: "invalid", reason: "근거가 원문에 없다", quote: "Alaba completes his medical at Udinese" }));
check("⚠ 이동이라면서 근거가 비었다 → 판정 불가", parseJudgement(J({ move: true, evidence: "", summary_ko: "요약." }), BODY, ALABA).kind === "invalid");
check("이동 아님은 근거가 없어도 받는다", eq(parseJudgement(J({ move: false, evidence: "" }), BODY, ALABA), { kind: "not_move", evidence: null }));
check("이동 아님의 근거가 원문에 없으면 근거만 버린다", eq(parseJudgement(J({ move: false, evidence: "지어낸 말" }), BODY, ALABA), { kind: "not_move", evidence: null }));
check("JSON이 없으면 판정 불가", parseJudgement("이 기사는 이적 보도입니다.", BODY, ALABA).kind === "invalid");
check("깨진 JSON은 판정 불가", parseJudgement('{"move": true, "evidence": ', BODY, ALABA).kind === "invalid");
check('move가 불리언이 아니면 판정 불가("yes")', parseJudgement(JSON.stringify({ move: "yes", evidence: "Austrian star" }), BODY, ALABA).kind === "invalid");
{
  const long = "a ".repeat(400).trim();
  const r = parseJudgement(J({ move: false, evidence: long }), long, NO_FIX);
  // ⚠ 정확히 상한이다 — 전에는 `…`를 붙여 301코드포인트가 됐고 CHECK(`between 1 and 300`)가 그 행의 판정 저장을 거부했다
  check(`근거는 ${EVIDENCE_MAX_CHARS}자로 자른다(DB CHECK와 같은 값)`, r.kind === "not_move" && [...r.evidence].length === EVIDENCE_MAX_CHARS && !r.evidence.endsWith("…"));
}
{
  // 모델이 두 문장을 이으며 사이 이모지를 떨어뜨렸다(글자는 그대로)
  const src = "🚨⚪️⚫️ David Alaba to Udinese, exclusive story confirmed and here we go! 💣🇦🇹\n\nFormer Real Madrid and FC Bayern centre back signs a one year deal until June 2027 with the Italian club.";
  check("근거 — 사이의 이모지를 떨어뜨린 인용도 받는다", parseJudgement(J({ move: true, to: "Udinese", evidence: "David Alaba to Udinese, exclusive story confirmed and here we go! Former Real Madrid and FC Bayern centre back signs a one year deal until June 2027", summary_ko: "요약." }), src, ALABA).kind === "move");
  check("근거 — 이모지를 접어도 글자가 다르면 받지 않는다", parseJudgement(J({ move: true, evidence: "David Alaba to Juventus, here we go!", summary_ko: "요약." }), src, ALABA).kind === "invalid");
}
check("normalizeQuote — 굽은 따옴표·말줄임을 접는다", normalizeQuote("It’s “done”…") === normalizeQuote("it's \"done\"..."));

// ── 선수 — 규칙이 못 뽑은 보도는 모델이 읽되 원문에 있는 이름만 ──────────────
const MANZAMBI = "Johan Manzambi addresses rumours after €70m Aston Villa transfer. He has spoken about his move from Freiburg to Aston Villa.";
{
  const r = parseJudgement(J({ move: true, player: "Johan Manzambi", from: "Freiburg", to: "Aston Villa", stage: "official", evidence: "his move from Freiburg to Aston Villa", summary_ko: "요약." }), MANZAMBI, NO_FIX);
  check("선수 — <선수>가 비면 모델이 읽은 이름을 받는다(원문에 있다)", r.kind === "move" && r.player === "Johan Manzambi" && r.from === "Freiburg" && r.to === "Aston Villa" && r.stage === "official");
  check("선수 — ⚠ 모델이 원문에 없는 다른 사람을 적었으면 물은 선수로 되돌리지 않는다", parseJudgement(J({ move: true, player: "Someone Else", evidence: "his move from Freiburg", summary_ko: "요약." }), MANZAMBI, { ...NO_FIX, player: "Johan Manzambi" }).unnamed === true);
  const unnamed = (r) => r.kind === "not_move" && r.unnamed === true;
  check("⚠ 선수 — 원문에 없는 이름은 받지 않는다 → 이동 아님(선수 미특정, 다시 묻지 않는다)", unnamed(parseJudgement(J({ move: true, player: "Erling Haaland", evidence: "his move from Freiburg", summary_ko: "요약." }), MANZAMBI, NO_FIX)));
  check("⚠ 선수 — 이동이라면서 선수가 null이면 이동 아님(선수 미특정)", unnamed(parseJudgement(J({ move: true, player: null, evidence: "his move from Freiburg", summary_ko: "요약." }), MANZAMBI, NO_FIX)));
  const ARG = "Fabrizio Romano denies rumours of Barcelona being interested in Argentine international. Left-Back Target named.";
  check("⚠ 선수 — 국적·역할어 덩어리는 이름이 아니다(Argentine international · Left-Back Target) → 이동 아님(선수 미특정)", unnamed(parseJudgement(J({ move: true, player: "Argentine international", evidence: "denies rumours", summary_ko: "요약." }), ARG, NO_FIX)) && unnamed(parseJudgement(J({ move: true, player: "Left-Back Target", evidence: "denies rumours", summary_ko: "요약." }), ARG, NO_FIX)));
  check("선수 — 수식어가 붙은 이름은 다듬어 받는다(Brazilian wonderkid Endrick → Endrick, 사전에 있는 한 토큰)", parseJudgement(J({ move: true, player: "Brazilian wonderkid Endrick", evidence: "Real Madrid star", summary_ko: "요약." }), "Real Madrid star Brazilian wonderkid Endrick is wanted by Milan.", NO_FIX).player === "Endrick");
}
check("단계 — 목록 밖 값은 null", parseJudgement(J({ move: true, stage: "done", evidence: "Austrian star", summary_ko: "요약." }), BODY, ALABA).stage === null && JUDGE_STAGES.includes("here_we_go") && !JUDGE_STAGES.includes("unknown"));
check("한글 표기 — 한글 낱말만 받는다", isKoName("다비드 알라바") && isKoName("응골로 캉테") && !isKoName("David Alaba") && !isKoName("알라바!") && !isKoName("가".repeat(41)));
check("한글 표기 — 라틴 대문자 머리글자(1~3자)는 받는다(JJ 가브리엘 — 거부했더니 요약마다 표기가 갈렸다)", isKoName("JJ 가브리엘") && isKoName("CJ 이건") && isKoName("에밀 스미스-로우"));
check("한글 표기 — ⚠ 머리글자만·4자 이상·소문자·다른 문자는 받지 않는다", !isKoName("JJ") && !isKoName("ABCD 가브리엘") && !isKoName("Jj 가브리엘") && !isKoName("빅토르 עיוケレス") && !isKoName("빅토르 ケレス"));
check("한글 표기 — 교정표를 적용하고 받는다(요약은 각포인데 제목은 가크포로 남았다)", koNameOf("코디 가크포", { "가크포": "각포" }) === "코디 각포" && koNameOf("Cody Gakpo", {}) === null);
check("한글 표기 — 형식이 틀리면 null", parseJudgement(J({ move: true, player_ko: "Alaba", evidence: "Austrian star", summary_ko: "요약." }), BODY, ALABA).playerKo === null);

// ── 구단 — 원문에 있는 이름만, 사전 → 위키데이터 확인 ──────────────────────────
check("구단 언급 — 원문에 없으면 null, 있으면 다듬은 표기", mentionIn("Arsenal", BODY) === null && mentionIn("  real   madrid ", BODY) === "real madrid" && mentionIn(null, BODY) === null);
{
  const r = parseJudgement(J({ move: true, from: "Udinese", to: "Udinese", evidence: "Austrian star", summary_ko: "요약." }), BODY, ALABA);
  check("구단 — 같은 구단이 양쪽에 오면 어느 쪽도 믿지 않는다", r.from === null && r.to === null);
  const s = parseJudgement(J({ move: true, from: "Real Madrid", to: "Udinese", suitors: ["Udinese", "Real Madrid", "Juventus", "Austrian"], evidence: "Austrian star", summary_ko: "요약." }), BODY, ALABA);
  check("관심 구단 — 출발·행선지·원문에 없는 이름을 빼고 남긴다", eq(s.suitors, ["Austrian"]));
}
{
  const lookups = [];
  const lookup = async (name) => { lookups.push(name); return name === "Sturm Graz" ? { wikidataId: "Q1", nameKo: "SK 슈투름 그라츠" } : { wikidataId: null, nameKo: null }; };
  const book = createNameBook({ cache: [{ kind: "club", key: "Philadelphia Union", name_ko: "필라델피아 유니언", wikidata_id: "Q2", checked_at: "2026-09-27T00:00:00Z" }, { kind: "club", key: "Austria", name_ko: null, wikidata_id: null, checked_at: "2026-09-27T00:00:00Z" }] });
  const rows = [];
  const r = await resolveClubs({ from: "Man Utd", to: "Sturm Graz", suitors: ["Philadelphia Union", "Austria", "Norway", "Man United"] }, book, { lookup, cacheRows: rows, nowMs: Date.parse("2026-09-28T00:00:00Z") });
  check("구단 — 사전 별칭은 정규명으로(Man Utd → Manchester United)", r.from === "Manchester United");
  check("구단 — 사전 밖 이름은 위키데이터가 축구 클럽으로 확인하면 원문 표기로 받는다", r.to === "Sturm Graz");
  check("구단 — 캐시에 확인된 이름은 다시 찾지 않고 받는다", r.suitors.includes("Philadelphia Union") && !lookups.includes("Philadelphia Union"));
  check("구단 — 최근에 찾아봤지만 클럽이 아니었던 이름은 다시 찾지 않고 버린다", !r.suitors.includes("Austria") && !lookups.includes("Austria"));
  check("구단 — 위키데이터에 없는 이름은 버리고 캐시에 '없음'으로 남긴다", !r.suitors.includes("Norway") && rows.some((x) => x.key === "Norway" && x.wikidata_id === null) && rows.some((x) => x.key === "Sturm Graz" && x.name_ko === "SK 슈투름 그라츠"));
  check("구단 — 관심 구단이 출발·행선지와 같은 정규명이면 뺀다(Man United = from)", !r.suitors.includes("Manchester United") && eq(lookups, ["Sturm Graz", "Norway"]));
  const loan = await resolveClubs({ from: "Man Utd", to: null, suitors: [], loanOwner: "Man Utd", loanClub: "Sturm Graz" }, book, { lookup, cacheRows: rows, nowMs: Date.parse("2026-09-28T00:00:00Z") });
  check("구단 — 임대 상태(보유 구단·임대 구단)도 같은 정규화·확인을 지난다", loan.loanOwner === "Manchester United" && loan.loanClub === "Sturm Graz");
  check("구단 — 임대 상태가 없는 호출은 둘 다 null이다", (await resolveClubs({ from: null, to: null, suitors: [] }, book, { lookup, cacheRows: rows })).loanOwner === null);
  // 일반어와 철자가 같아 별칭이 풀네임뿐인 프리셋 구단 — 정규명 그대로 적으면 그 구단이다(전에는 매칭도 위키데이터 확인도 건너뛰어 버렸다)
  const before = lookups.length;
  const ligue1 = await resolveClubs({ from: "Chelsea", to: "Lens", suitors: ["Nice", "Angers", "RC Lens"], loanOwner: "Nice", loanClub: "Angers" }, book, { lookup, cacheRows: rows, nowMs: Date.parse("2026-09-28T00:00:00Z") });
  check("구단 — 리그 1의 Lens·Nice·Angers(정규명)를 받는다 · 같은 구단의 별칭(RC Lens)은 하나로 접힌다 · 위키데이터를 부르지 않는다",
    eq([ligue1.to, ligue1.suitors, ligue1.loanOwner, ligue1.loanClub], ["Lens", ["Nice", "Angers"], "Nice", "Angers"]) && lookups.length === before,
    JSON.stringify(ligue1));
  check("구단 — 정규명은 철자 그대로만 받는다(소문자 'lens'는 사전의 정규명이 아니다)", !(await resolveClubs({ from: null, to: "lens", suitors: [] }, book, { lookup: async () => ({ nameKo: null, wikidataId: null }), cacheRows: [], nowMs: Date.parse("2026-09-28T00:00:00Z") })).to);
}

// ── 요약 검증 ─────────────────────────────────────────────────────────
check("요약 — 공백을 하나로 접고 둘러싼 따옴표를 걷는다", eq(judgeSummary(" “다비드 알라바가\n우디네세와 계약을 맺었다.” ", {}), { text: "다비드 알라바가 우디네세와 계약을 맺었다." }));
check("요약 — 한글이 없으면 버린다(번역하지 않고 원문을 되돌려 준 경우)", "reason" in judgeSummary("Alaba joins Udinese.", {}));
check(`요약 — ${SUMMARY_MAX_CHARS}자 초과는 버린다(DB CHECK보다 먼저 거른다)`, "reason" in judgeSummary("가".repeat(SUMMARY_MAX_CHARS + 1), {}) && "text" in judgeSummary("가".repeat(SUMMARY_MAX_CHARS), {}));
check("요약 — 이모지는 코드포인트로 센다", "text" in judgeSummary("가".repeat(SUMMARY_MAX_CHARS - 1) + "⚽", {}));
check("요약 — null·빈 문자열은 버린다", "reason" in judgeSummary(null, {}) && "reason" in judgeSummary("  ", {}));
check("요약 — 교정표(그루지야·터키·스포팅 디렉터)는 저장 전에 바로잡힌다",
  eq(judgeSummary("그루지야 대표 선수가 터키 구단 스포팅 디렉터와 만났다.", undefined), { text: "조지아 대표 선수가 튀르키예 구단 스포츠 디렉터와 만났다." }));
check("교정은 긴 키부터 — 스포팅 디렉터가 한 번만 바뀐다", applyCorrections("스포팅 디렉터", { "스포팅": "스포르팅", "스포팅 디렉터": "스포츠 디렉터" }) === "스포츠 디렉터");
{
  const r = parseJudgement(J({ move: true, to: "Udinese", evidence: "Austrian star", summary_ko: "Alaba joins Udinese." }), BODY, ALABA);
  check("요약이 틀려도 판정은 move로 남고 사유만 붙는다", r.kind === "move" && r.summary === null && r.summaryIssue === "한글이 없다");
}

// ── 요청 조립 ─────────────────────────────────────────────────────────
const names = createNameBook({ players: { "david alaba": { ko: "다비드 알라바" } }, cache: [{ kind: "club", key: "Watford", name_ko: "왓퍼드 FC", checked_at: "2026-09-25T00:00:00Z" }] });
{
  const need = { player: "David Alaba", playerKey: "david alaba", body: "🚨 Alaba joins Udinese https://t.co/DOzpNRhhbi pic.twitter.com/abc123 — here we go!", clubs: ["Real Madrid", "Udinese", "Watford", "Kolkheti 1913"] };
  const req = buildJudgeRequest(need, names, "system");
  check("요청 — 사용자가 고른 모델", req.model === JUDGE_MODEL);
  check("요청 — 생각 설정은 운영 설정을 따른다", eq(req.thinking, (await import("./lib/transfer/judge-prompt.mjs")).JUDGE_CONFIG.thinking));
  check("요청 — 출력을 JSON 스키마로 고정하고 effort를 낮춘다", req.output_config.effort === "low" && eq(req.output_config.format, { type: "json_schema", schema: JUDGE_SCHEMA }));
  check("요청 — 지시문에 캐시 표식이 있다(모든 호출이 같은 문자열)", req.system[0].cache_control.type === "ephemeral" && req.system[0].text === "system");
  check("요청 — 도구가 없다(웹 검색·열기 금지)", !("tools" in req) && !("tool_choice" in req));
  check("요청 — 사용자 메시지는 글자 하나(이미지 블록 없음)", req.messages.length === 1 && typeof req.messages[0].content === "string");
  check("요청 — 원문의 링크 주소를 걷는다", !/https?:\/\/|t\.co\/|pic\.twitter/.test(req.messages[0].content) && req.messages[0].content.includes("here we go!"));
  check("요청 — 선수 이름을 싣는다(없으면 빈 태그)", req.messages[0].content.includes("<선수>David Alaba</선수>") && buildJudgeRequest({ ...need, player: null, playerKey: null }, names, "s").messages[0].content.includes("<선수></선수>"));
  check("요청 — 표기는 그 보도의 구단·선수 중 표기가 있는 것만(프리셋 · 자동 캐시 · 사람 사전)",
    eq(buildGlossary(need, names), ["Real Madrid = 레알 마드리드", "Udinese = 우디네세", "Watford = 왓퍼드 FC", "David Alaba = 다비드 알라바"]), JSON.stringify(buildGlossary(need, names)));
  check("요청 — 같은 입력이면 같은 요청(변동값이 없다)", JSON.stringify(req) === JSON.stringify(buildJudgeRequest(need, names, "system")));
  check("요청 — 스키마는 모든 필드를 요구하고 다른 필드를 막는다", JUDGE_SCHEMA.additionalProperties === false && eq(JUDGE_SCHEMA.required, ["evidence_ids", "timing", "voice", "player", "on_loan", "why", "move", "form", "loan_clause", "stage", "from", "to", "suitors", "fee", "player_ko", "summary_ko"]));
}
{
  const sys = buildSystem({ "pre-contract": "사전 계약" });
  check("지시문 — 재계약·인터뷰·감독 인사·회고·입단 테스트는 이동이 아니라고 적는다", ["재계약", "인터뷰", "감독", "돌아보는", "입단 테스트"].every((w) => sys.includes(w)));
  check('지시문 — 관용구 "in agreement with"을 경고한다', sys.includes("in agreement with"));
  check("지시문 — 구단은 원문 표기 그대로, 관심만 보인 구단이 여럿이면 to는 null이고 전부 suitors, 요약은 이동일 때만", sys.includes("글자 그대로 옮긴다") && sys.includes("to는 null이고 그 구단들을 전부 suitors") && sys.includes("move가 true일 때만"));
  check("지시문 — 선수가 비면 원문에서 읽고, 특정하지 못하면 false", sys.includes("<선수>가 비어 있거나 당사자가 아닌데") && sys.includes("특정할 수 없으면 null"));
  check("지시문 — 용어 사전이 실린다", sys.includes("<용어>\npre-contract → 사전 계약\n</용어>"));
  check("지시문 — 같은 용어면 같은 지시문", sys === buildSystem({ "pre-contract": "사전 계약" }));
}
check("원문 상한 — 길면 뒤를 자른다(핵심은 첫 문장에 있다)", [...composeText("가".repeat(BODY_MAX_CHARS + 50))].length === BODY_MAX_CHARS + 1 && composeText("short") === "short");
check("원문 + 기사 본문을 함께 싣는다", composeText("title", "long article").endsWith("[기사 본문]\nlong article"));
check("stripLinks — 줄바꿈은 살린다", stripLinks("a https://x.y/z\nb") === "a\nb");

// ── 기사 본문 ─────────────────────────────────────────────────────────
{
  const ld = `<html><head><script type="application/ld+json">{"@type":"NewsArticle","articleBody":"Arsenal's assistant admits the Brazilian was a target in the summer. He has since signed a new deal at Real Madrid."}</script></head><body><p>짧다</p></body></html>`;
  check("본문 — JSON-LD의 articleBody를 읽는다", extractArticleText(ld).startsWith("Arsenal's assistant admits"));
  check("본문 — @graph 안의 articleBody도 찾는다", extractArticleText(`<script type="application/ld+json">{"@graph":[{"@type":"WebPage"},{"@type":"NewsArticle","articleBody":"Nested body text here."}]}</script>`) === "Nested body text here.");
  const paras = `<article><p>${"Chelsea are preparing a bid for the striker ahead of January. ".repeat(2)}</p><p>short</p></article>`;
  check("본문 — JSON-LD가 없으면 기사 문단을 읽는다(짧은 문단은 뺀다)", extractArticleText(paras).startsWith("Chelsea are preparing") && !extractArticleText(paras).includes("short"));
  check("본문 — 깨진 JSON-LD는 건너뛴다", extractArticleText(`<script type="application/ld+json">{깨짐</script><main><p>${"x".repeat(50)}</p></main>`) === "x".repeat(50));
  check(`본문 — ${ARTICLE_MAX_CHARS}자에서 자른다`, [...extractArticleText(`<script type="application/ld+json">{"articleBody":"${"a".repeat(ARTICLE_MAX_CHARS + 500)}"}</script>`)].length === ARTICLE_MAX_CHARS + 1);
  check("본문 — articleBody 안의 HTML 태그를 걷고 문단 사이를 띄운다", extractArticleText(`<script type="application/ld+json">${JSON.stringify({ articleBody: "<p><strong>Chelsea</strong> want Doe - <em>Mirror</em></p><p>Arsenal eye Roe</p>" })}</script>`) === "Chelsea want Doe - Mirror Arsenal eye Roe");
  check("받기 — HTTP 실패는 빈 문자열(판정은 저장된 글로)", (await fetchArticleText("https://x.test/a", async () => ({ ok: false, status: 403, text: async () => "" }))) === "");
  check("받기 — 네트워크 오류도 던지지 않는다", (await fetchArticleText("https://x.test/a", async () => { throw new Error("timeout"); })) === "");
  check("대상 — 매체 RSS만 받는다", wantsArticle({ source_id: "rss:fl-arsenal", url: "https://www.football.london/a" }) && !wantsArticle({ source_id: "tg:romano", url: "https://t.me/x" }) && !wantsArticle({ source_id: "gnews:romano", url: "https://news.google.com/x" }) && !wantsArticle({ source_id: "rss:bbc", url: null }));
  check("대상 — 가십 칼럼의 항목 행은 받지 않는다(URL이 칼럼 전체다)", !wantsArticle({ source_id: "rss:bbc-gossip", external_id: "abc#item-1a2b", url: "https://www.bbc.co.uk/sport/football/articles/x" }));
}

// ── 저장 흐름(가짜 API·가짜 DB·가짜 위키데이터) ────────────────────────────
function fakeDb() {
  const writes = [];
  const upserts = [];
  return {
    writes, upserts,
    from: (table) => ({
      update: (v) => ({ eq: async (_c, id) => { writes.push({ id, ...v }); return { error: null }; } }),
      upsert: async (rows) => { upserts.push({ table, rows }); return { error: null }; },
    }),
  };
}
const fakeClient = (answers, sent = []) => ({
  messages: {
    create: async (req) => {
      const body = req.messages[0].content;
      sent.push(body);
      const a = answers.find(([needle]) => body.includes(needle));
      if (a?.[1] instanceof Error) throw a[1];
      return { stop_reason: "end_turn", content: [{ type: "text", text: a ? a[1] : "{}" }], usage: { input_tokens: 10, output_tokens: 5, cache_read_input_tokens: 7, cache_creation_input_tokens: 0 } };
    },
  },
});
const noLookup = async () => ({ wikidataId: null, nameKo: null });
{
  const db = fakeDb();
  const needs = [
    { id: 1, playerKey: "david alaba", player: "David Alaba", body: BODY, clubs: ["Udinese", "Real Madrid"] },
    { id: 2, playerKey: "thomas tuchel", player: "Thomas Tuchel", body: "Alan Shearer in agreement with Thomas Tuchel after brutal Cole Palmer blast" },
    { id: 3, playerKey: "joao pedro", player: "Joao Pedro", body: "Joao Pedro agreement reached after bold Xabi Alonso verdict" },
    { id: 4, playerKey: "rayan cherki", player: "Rayan Cherki", body: "Rayan Cherki on dreaming to win the Ballon d'Or" },
    { id: 5, playerKey: "david alaba", player: "David Alaba", body: BODY + " Second report here.", summary_ko: "옛 요약." },
    { id: 6, playerKey: null, player: null, body: MANZAMBI, clubs: ["Aston Villa"] },
    { id: 7, playerKey: null, player: null, body: "Liverpool confirm a £47m agreement to sign a South American star." },
  ];
  const r = await runJudgements(db, needs, {
    names, corrections: {}, lookup: noLookup,
    client: fakeClient([
      ["Second report here.", J({ move: true, from: "Real Madrid", to: "Udinese", evidence: "Austrian star", summary_ko: "English only" })],
      ["David Alaba", J({ move: true, from: "Real Madrid", to: "Udinese", stage: "agreement", evidence: "reached a verbal agreement with David Alaba", summary_ko: "다비드 알라바가 우디네세와 구두 합의했다." })],
      ["Thomas Tuchel", J({ move: false, evidence: "Alan Shearer in agreement with Thomas Tuchel" })],
      ["Joao Pedro", J({ move: true, to: "Arsenal", evidence: "Joao Pedro completes move to Arsenal", summary_ko: "요약." })],
      ["Rayan Cherki", new Error("일시 오류")],
      ["Johan Manzambi", J({ move: true, player: "Johan Manzambi", player_ko: "요한 만잠비", stage: "official", from: "Freiburg", to: "Aston Villa", evidence: "his move from Freiburg to Aston Villa", summary_ko: "요한 만잠비가 프라이부르크에서 애스턴 빌라로 이적했다." })],
      ["South American star", J({ move: true, player: null, evidence: "agreement to sign a South American star", summary_ko: "요약." })],
    ]),
  });
  // 판정은 동시에 돌아 DB에 닿는 순서는 끝나는 순서다 — 보도 순서로 맞춰 본다(돌려주는 updates·경고는 이미 보도 순서다)
  db.writes.sort((a, b) => a.id - b.id);
  check("집계 — 이동 3(요약 2 · 버림 1) · 아님 2(그중 선수 미특정 1) · 판정 불가 1 · 실패 1 · 모델이 읽은 선수 1", eq([r.move, r.summarized, r.summaryInvalid, r.notMove, r.unnamed, r.invalid, r.failed, r.extractedPlayers], [3, 2, 1, 2, 1, 1, 1, 1]), JSON.stringify(r));
  check("집계 — 캐시 읽은 토큰을 센다", r.cacheReadTokens === 42 && r.inputTokens === 60);
  check("저장 — 이동·아님·판정 불가는 쓰고, 일시 실패는 쓰지 않는다(다음 실행이 다시 묻는다)", eq(db.writes.map((w) => w.id), [1, 2, 3, 5, 6, 7]));
  const w1 = db.writes[0];
  check("저장 — 이동은 판정·선수·근거·구단·단계·관심 구단·요약·시각을 쓴다",
    eq(Object.keys(w1).sort(), ["id", "summary_ko", "verdict", "verdict_article_chars", "verdict_at", "verdict_attempts", "verdict_evidence", "verdict_fee_amount", "verdict_fee_currency", "verdict_fee_kind", "verdict_form", "verdict_from", "verdict_input", "verdict_loan_clause", "verdict_loan_club", "verdict_loan_owner", "verdict_model", "verdict_player", "verdict_player_name", "verdict_prompt", "verdict_raw", "verdict_stage", "verdict_suitors", "verdict_to"]) && typeof w1.verdict_raw === "string" && JSON.parse(w1.verdict_raw).move === true && w1.verdict_from === "Real Madrid" && w1.verdict_to === "Udinese" && w1.verdict_stage === "agreement" && w1.verdict_player_name === "David Alaba" && w1.summary_ko === "다비드 알라바가 우디네세와 구두 합의했다.", JSON.stringify(w1));
  check("저장 — 아님은 요약을 비우고 근거를 남긴다", db.writes[1].verdict === "not_move" && db.writes[1].summary_ko === null && db.writes[1].verdict_evidence === "Alan Shearer in agreement with Thomas Tuchel" && db.writes[1].verdict_from === null);
  check("저장 — 옛 판정 없는 판정 불가는 값 없이 선수·시각·실패 횟수만, 요약은 비운다(재계약·회고 요약이 남지 않게)", db.writes[2].verdict === null && db.writes[2].verdict_player === "joao pedro" && db.writes[2].verdict_at && db.writes[2].summary_ko === null && db.writes[2].verdict_attempts === 1);
  check("저장 — 성공은 실패 횟수를 0으로, 출처(모델·지시문 지문·원문 지문)를 남긴다", w1.verdict_attempts === 0 && w1.verdict_model === JUDGE_MODEL && w1.verdict_prompt === judgeFingerprint(buildSystem()) && w1.verdict_input === sourceFingerprint(prepareJudgeInput(needs[0]).numbered.text) && w1.verdict_article_chars === null);
  check("저장 — 요약이 버려졌는데 옛 요약이 있으면 둔다(영문으로 되돌리지 않는다)", db.writes[3].verdict === "move" && !("summary_ko" in db.writes[3]));
  check("저장 — 선수 없는 보도는 모델이 읽은 선수를 정규형 키와 원문 표기로 남긴다", db.writes[4].verdict === "move" && db.writes[4].verdict_player === "johan manzambi" && db.writes[4].verdict_player_name === "Johan Manzambi" && db.writes[4].verdict_to === "Aston Villa");
  check("저장 — 선수 없는 보도에서 선수를 못 특정하면 이동 아님으로 접는다(선수 null · 근거는 남긴다 · 다시 묻지 않는다)", db.writes[5].verdict === "not_move" && db.writes[5].verdict_player === null && db.writes[5].verdict_evidence === "agreement to sign a South American star");
  check("저장 — 사전 밖 구단(Freiburg는 사전에 있다)·기사 본문은 DB에 쓰지 않는다", db.writes[4].verdict_from === "SC Freiburg" && db.writes.every((w) => !("body" in w)));
  check("음역 — 표기가 없는 선수의 한글 표기를 이름 캐시에 llm 출처로 쓴다", r.namesWritten === 1 && db.upserts.some((u) => u.table === "transfer_name_ko" && u.rows[0].key === "johan manzambi" && u.rows[0].name_ko === "요한 만잠비" && u.rows[0].source === "llm"));
  check("updates — 파생이 메모리에 입힐 값을 돌려준다", eq(r.updates.map((u) => [u.id, u.verdict, u.verdict_to ?? null]), [[1, "move", "Udinese"], [2, "not_move", null], [3, null, null], [5, "move", "Udinese"], [6, "move", "Aston Villa"], [7, "not_move", null]]));
  check("경고 — 요약 버림·판정 불가는 사유를 남긴다", r.warnings.some((w) => w.includes("#5 요약 버림") && w.includes("한글이 없다")) && r.warnings.some((w) => w.includes("#3 판정 불가") && w.includes("근거가 원문에 없다")));
}
{
  // 위키데이터로 확인한 사전 밖 구단은 캐시에 남고 판정에 실린다
  const db = fakeDb();
  const body = "Arsenal, Brighton and Aston Villa are all monitoring Sturm Graz midfielder Luca Weinhandl, 17.";
  const r = await runJudgements(db, [{ id: 9, playerKey: "luca weinhandl", player: "Luca Weinhandl", body }], {
    names, corrections: {},
    lookup: async (name) => (name === "Sturm Graz" ? { wikidataId: "Q1", nameKo: "SK 슈투름 그라츠" } : { wikidataId: null, nameKo: null }),
    client: fakeClient([["Weinhandl", J({ move: true, from: "Sturm Graz", to: "Arsenal", suitors: ["Brighton", "Aston Villa"], stage: "rumour", evidence: "monitoring Sturm Graz midfielder Luca Weinhandl", summary_ko: "요약." })]]),
  });
  check("구단 확인 — 사전 밖 출발 구단을 위키데이터로 확인해 받고 캐시에 쓴다", db.writes[0].verdict_from === "Sturm Graz" && r.clubsVerified === 1 && db.upserts.some((u) => u.rows.some((x) => x.kind === "club" && x.key === "Sturm Graz" && x.wikidata_id === "Q1")));
  {
    const db2 = fakeDb();
    const text = "Roma want Luca Weinhandl, according to The Sun and Thomas Frank.";
    await runJudgements(db2, [{ id: 10, playerKey: "luca weinhandl", player: "Luca Weinhandl", body: text }], { names, corrections: {}, lookup: noLookup, client: fakeClient([["Weinhandl", J({ move: true, from: null, to: "Roma", stage: "rumour", evidence: "Roma want Luca Weinhandl", summary_ko: "AS 로마가 그를 원한다고 The Sun이 전했다. Thomas Frank는 말을 아꼈다." })]]) });
    check("요약 이름 — 매체·감독은 사전 표기로 바꾸고, 구단 약자(AS)는 같은 철자의 매체로 읽지 않는다", db2.writes[0].summary_ko === "AS 로마가 그를 원한다고 더 선이 전했다. 토마스 프랭크는 말을 아꼈다.", db2.writes[0].summary_ko);
  }
  check("관심 구단 — 정규명으로 저장되고, 나열된 세 구단이 다 관심 구단이라 to는 비고 아스날은 suitors 맨 앞이다", eq(db.writes[0].verdict_suitors, ["Arsenal", "Brighton", "Aston Villa"]) && db.writes[0].verdict_to === null);
}
{
  const db = fakeDb();
  const needs = Array.from({ length: 5 }, (_, i) => ({ id: i + 1, playerKey: "david alaba", player: "David Alaba", body: BODY }));
  const r = await runJudgements(db, needs, { names, corrections: {}, limit: 2, lookup: noLookup, client: fakeClient([["David Alaba", J({ move: true, evidence: "Austrian star", summary_ko: "요약." })]]) });
  check("상한 — 실행당 상한까지만 묻고 경고한다", db.writes.length === 2 && r.warnings.some((w) => w.includes("상한")));
}
{
  // 매체 RSS는 기사 본문을 받아 싣고, 근거는 본문에서 인용해도 받는다
  const db = fakeDb();
  const fetched = [];
  const fakeFetch = async (url) => {
    fetched.push(url);
    if (url.includes("blocked")) return { ok: false, status: 403, text: async () => "" };
    return { ok: true, status: 200, text: async () => `<script type="application/ld+json">{"articleBody":"Arsenal's assistant admits the Brazilian was a target in the summer."}</script>` };
  };
  const sent = [];
  const r = await runJudgements(db, [
    { id: 1, playerKey: "vinicius jr", player: "Vinicius Jr", body: "Vinicius Jr to Arsenal truth emerges", source_id: "rss:fl-arsenal", url: "https://www.football.london/a" },
    { id: 2, playerKey: "vinicius jr", player: "Vinicius Jr", body: "Vinicius Jr to Arsenal truth emerges", source_id: "rss:fl-arsenal", url: "https://blocked.test/b" },
    { id: 3, playerKey: "david alaba", player: "David Alaba", body: "admits the Brazilian was a target in the summer", source_id: "tg:romano", url: "https://t.me/x" },
  ], { names, corrections: {}, lookup: noLookup, fetchImpl: fakeFetch, client: fakeClient([["Vinicius", J({ move: false, evidence: "admits the Brazilian was a target in the summer" })], ["Brazilian", J({ move: false, evidence: "" })]], sent) });
  db.writes.sort((a, b) => a.id - b.id);
  check("흐름 — 받은 본문을 요청에 싣는다", sent[0].includes("[기사 본문]") && sent[0].includes("was a target in the summer"));
  check("흐름 — 본문에서 인용한 근거를 받는다", db.writes[0].verdict === "not_move" && db.writes[0].verdict_evidence === "admits the Brazilian was a target in the summer");
  check("흐름 — 못 받으면 저장된 글만으로 판정한다(근거가 없으면 근거만 비운다)", !sent[1].includes("[기사 본문]") && db.writes[1].verdict === "not_move" && db.writes[1].verdict_evidence === null);
  check("흐름 — 텔레그램은 받지 않는다", fetched.length === 2 && !fetched.some((u) => u.includes("t.me")));
  check("흐름 — 받은/못 받은 수를 센다", r.articles === 1 && r.articleMissing === 1);
  check("흐름 — 본문을 받은 판정은 글자 수와 실패 0, 못 받은 판정은 0자·실패 1, 텔레그램은 null", db.writes[0].verdict_article_chars > 0 && db.writes[0].verdict_attempts === 0 && db.writes[1].verdict_article_chars === 0 && db.writes[1].verdict_attempts === 1 && db.writes[2].verdict_article_chars === null);
}
{
  // 계정 사용 한도 — 첫 거부에서 멈춘다(남은 호출이 전부 곧바로 거부된다)
  const Anthropic = (await import("@anthropic-ai/sdk")).default;
  let calls = 0;
  const client = { messages: { create: async () => { calls += 1; throw new Anthropic.BadRequestError(400, { type: "error", error: { type: "invalid_request_error", message: "You have reached your specified API usage limits." } }, "You have reached your specified API usage limits.", new Headers()); } } };
  const db = fakeDb();
  const r = await runJudgements(db, [1, 2, 3].map((id) => ({ id, playerKey: "david alaba", player: "David Alaba", body: BODY })), { names, corrections: {}, lookup: noLookup, client });
  check("사용 한도 — 첫 거부에서 멈추고 나머지를 부르지 않는다", calls === 1 && db.writes.length === 0 && r.warnings.some((w) => w.includes("사용 한도")));
  // 크레딧 소진도 같은 취급이다(문구만 다르다)
  let creditCalls = 0;
  const broke = { messages: { create: async () => { creditCalls += 1; throw new Anthropic.BadRequestError(400, { type: "error", error: { type: "invalid_request_error", message: "Your credit balance is too low to access the Anthropic API." } }, "Your credit balance is too low to access the Anthropic API.", new Headers()); } } };
  const r2 = await runJudgements(fakeDb(), [1, 2, 3].map((id) => ({ id, playerKey: "david alaba", player: "David Alaba", body: BODY })), { names, corrections: {}, lookup: noLookup, client: broke });
  check("크레딧 소진 — 첫 거부에서 멈춘다", creditCalls === 1 && r2.warnings.some((w) => w.includes("사용 한도")));
}

// ── 새 출력 형식 — 근거는 문장 번호(evidence_ids) ─────────────────────────────
const N = (o) => JSON.stringify({ evidence_ids: [], timing: "current", player: null, why: "짧은 설명", move: false, stage: null, from: null, to: null, suitors: [], fee: null, player_ko: null, summary_ko: null, ...o });
{
  const { sentText, numbered } = prepareJudgeInput({ body: BODY });
  const opt = { ...ALABA, sentences: numbered.sentences };
  const r = parseJudgement(N({ evidence_ids: [1], move: true, stage: "agreement", from: "Real Madrid", to: "Udinese", summary_ko: "다비드 알라바가 우디네세와 구두 합의했다." }), sentText, opt);
  check("번호 근거 — 번호의 문장이 근거가 된다(대조할 인용이 없다)", r.kind === "move" && r.evidence === "Udinese have reached a verbal agreement with David Alaba!" && r.to === "Udinese", JSON.stringify(r));
  check("번호 근거 — 여러 번호는 문장을 이어 붙이고 중복은 접는다", parseJudgement(N({ evidence_ids: [1, 2, 1], move: true, summary_ko: "요약." }), sentText, opt).evidence === numbered.sentences.join(" "));
  const out = parseJudgement(N({ evidence_ids: [1, 9], move: true, summary_ko: "요약." }), sentText, opt);
  check("번호 근거 — 범위 밖 번호가 있으면 이동은 판정 불가(사유에 번호)", out.kind === "invalid" && out.reason.includes("범위 밖") && out.reason.includes("9"), JSON.stringify(out));
  check("번호 근거 — 0·소수·문자도 범위 밖", ["0", 1.5, "1"].every((x) => parseJudgement(N({ evidence_ids: [x], move: true, summary_ko: "요약." }), sentText, opt).kind === "invalid"));
  check("번호 근거 — 이동인데 빈 배열이면 판정 불가", parseJudgement(N({ evidence_ids: [], move: true, summary_ko: "요약." }), sentText, opt).reason === "이동이라면서 근거가 없다");
  check("번호 근거 — 이동 아님은 빈 배열이어도 받고 근거를 비운다", eq(parseJudgement(N({}), sentText, opt), { kind: "not_move", evidence: null }));
  check("번호 근거 — 이동 아님의 범위 밖 번호는 근거만 버린다(다시 묻지 않는다)", eq(parseJudgement(N({ evidence_ids: [7] }), sentText, opt), { kind: "not_move", evidence: null }));
  check("번호 근거 — 회고(past)는 번호와 무관하게 이동 아님", parseJudgement(N({ evidence_ids: [], move: true, timing: "past" }), sentText, opt).retrospective === true);
  check("번호 근거 — 번호표 없이 번호 근거는 읽지 못한다(판정 불가)", parseJudgement(N({ evidence_ids: [1], move: true, summary_ko: "요약." }), sentText, ALABA).kind === "invalid");
  {
    const s4 = ["A.", "B.", "C.", "D."];
    check("번호 근거 — 서로 다른 번호 4개면 앞 3개만", parseJudgement(N({ evidence_ids: [1, 2, 3, 4], move: true, summary_ko: "요약." }), "x", { ...NO_FIX, player: "X Y", sentences: s4 }).evidence === "A. B. C.");
  }
  check("옛 형식 — evidence 문자열 원출력도 지금처럼 인용 대조로 읽는다(재생 호환)", parseJudgement(J({ move: true, evidence: "reached a verbal agreement with David Alaba", summary_ko: "요약." }), sentText, opt).kind === "move");
  // 금액 — 모델이 옮긴 원문 표기
  const M = "Brighton want 60 million pounds plus add-ons for Yankuba Minteh. Liverpool bid £50m.";
  const fee = (f) => parseJudgement(N({ evidence_ids: [1], move: true, summary_ko: "요약.", fee: f }), M, { ...NO_FIX, player: "Yankuba Minteh", sentences: ["Brighton want 60 million pounds plus add-ons for Yankuba Minteh.", "Liverpool bid £50m."] }).fee;
  check("금액 — 원문 표기(text)가 원문에 그대로 있으면 받는다", eq(fee({ amount: 50, currency: "GBP", kind: "bid", text: "£50m" }), { amount: 50, currency: "GBP", kind: "bid" }));
  check("금액 — ⚠ 표기가 원문에 있어도 읽히는 금액과 어긋나면 받지 않는다(£50m인데 55)", fee({ amount: 55, currency: "GBP", kind: "bid", text: "£50m" }) === null);
  check("금액 — 표기가 원문에 없으면 원문 금액 읽기로 대조한다", eq(fee({ amount: 60, currency: "GBP", kind: "asking_price", text: "£60 million" }), { amount: 60, currency: "GBP", kind: "asking_price" }) && fee({ amount: 70, currency: "GBP", kind: "bid", text: "£70m" }) === null);
}

// ── 저장 — 옛 판정 지키기 · 요약만 다시 받기 · 출력 잘림 · 출처 · 통용 표기 다수결 ─────────
{
  const db = fakeDb();
  const sys = "system";
  const prevMove = { verdict: "move", verdict_player: "david alaba", verdict_stage: "agreement", verdict_to: "Udinese", verdict_attempts: 2, verdict_raw: "{}" };
  const needs = [
    // 판정 불가 + 같은 선수의 옛 판정 → 옛 판정을 지키고 시각·실패 횟수만
    { id: 1, playerKey: "david alaba", player: "David Alaba", body: "Case one. " + BODY, prev: prevMove },
    // 판정 불가 + 다른 선수의 옛 판정 → 판정을 비운다
    { id: 2, playerKey: "david alaba", player: "David Alaba", body: "Case two. " + BODY, prev: { ...prevMove, verdict_player: "someone else" } },
    // 요약만 다시 받기 — 새 답이 단계를 다르게 읽어도 판정은 그대로, 요약만 쓴다
    { id: 3, playerKey: "david alaba", player: "David Alaba", body: "Case three. " + BODY, mode: "summary", prev: prevMove, summary_ko: null },
    // 요약만 다시 받기 실패 — 요약·판정 그대로, 실패 횟수만 +1
    { id: 4, playerKey: "david alaba", player: "David Alaba", body: "Case four. " + BODY, mode: "summary", prev: { ...prevMove, verdict_attempts: 0 }, summary_ko: null },
    // 출력 상한에 잘림 — 옛 판정이 없으면 판정 불가로 비우고 원출력은 남기지 않는다
    { id: 5, playerKey: "david alaba", player: "David Alaba", body: "Case five. " + BODY },
    // 매체 RSS인데 본문을 못 받음 — 본문 글자 수 0
    { id: 6, playerKey: "david alaba", player: "David Alaba", body: "Case six. " + BODY, source_id: "rss:bbc", url: "https://blocked.test/x" },
    // 요약만 다시 받기 — 판정이 이름을 바로잡은 행(키는 틀린 이름 그대로)도 같은 선수다
    { id: 7, playerKey: "udinese david alaba", player: "Udinese David Alaba", body: "Case three. " + BODY, mode: "summary", prev: { ...prevMove, verdict_player: "udinese david alaba", verdict_player_name: "David Alaba" }, summary_ko: null },
  ];
  const client = {
    messages: {
      create: async (req) => {
        const body = req.messages[0].content;
        const reply = (text, stop = "end_turn") => ({ stop_reason: stop, content: [{ type: "text", text }], usage: {} });
        if (body.includes("Case one") || body.includes("Case two")) return reply(N({ evidence_ids: [99], move: true, summary_ko: "요약." }));
        if (body.includes("Case three")) return reply(N({ evidence_ids: [2], move: true, stage: "official", to: "Udinese", summary_ko: "David Alaba가 우디네세로 간다." }));
        if (body.includes("Case four")) return reply(N({ evidence_ids: [2], move: false }));
        if (body.includes("Case five")) return reply('{"evidence_ids":[1],"timing":"cur', "max_tokens");
        return reply(N({ evidence_ids: [2], move: true, to: "Udinese", summary_ko: "요약." }));
      },
    },
  };
  const fetchImpl = async () => ({ ok: false, status: 403, text: async () => "" });
  const r = await runJudgements(db, needs, { names, corrections: {}, lookup: noLookup, client, fetchImpl, system: sys, config: JUDGE_CONFIGS["s55-adaptive"] });
  const w = (id) => db.writes.find((x) => x.id === id);
  check("옛 판정 지키기 — 같은 선수의 판정이 있으면 판정 불가가 지우지 않는다(시각·실패 횟수만)", eq(Object.keys(w(1)).sort(), ["id", "verdict_at", "verdict_attempts"]) && w(1).verdict_attempts === 3 && r.kept >= 1, JSON.stringify(w(1)));
  check("옛 판정 지키기 — ⚠ 다른 선수의 판정은 지킬 판정이 아니다(비운다)", w(2).verdict === null && w(2).summary_ko === null && w(2).verdict_attempts === 3);
  check("요약만 — 판정 컬럼·원출력은 건드리지 않고 요약·시각만 쓴다(요약 하나 때문에 단계가 흔들리지 않는다)", eq(Object.keys(w(3)).sort(), ["id", "summary_ko", "verdict_at", "verdict_attempts"]) && w(3).summary_ko === "다비드 알라바가 우디네세로 간다." && w(3).verdict_attempts === 0, JSON.stringify(w(3)));
  check("요약만 — 판정이 이름을 바로잡은 행도 요약을 받고, 이름은 읽은 선수의 표기다", w(7).summary_ko === "다비드 알라바가 우디네세로 간다." && w(7).verdict_attempts === 0, JSON.stringify(w(7)));
  check("요약만 — 요약을 못 받으면 요약은 그대로 두고 실패 횟수만 +1", eq(Object.keys(w(4)).sort(), ["id", "verdict_at", "verdict_attempts"]) && w(4).verdict_attempts === 1 && r.warnings.some((x) => x.includes("#4 요약 재시도 실패")));
  check("출력 잘림 — 형식 깨짐이 아니라 출력 상한으로 알리고 원출력을 남기지 않는다", w(5).verdict === null && w(5).verdict_raw === null && r.truncated === 1 && r.warnings.some((x) => x.includes("#5") && x.includes("출력 상한")) && !r.warnings.some((x) => x.includes("#5") && x.includes("JSON")));
  check("출처 — 모델은 설정의 모델, 지시문 지문은 그 설정 기준", w(6).verdict_model === "claude-sonnet-5-5" && w(6).verdict_prompt === judgeFingerprint(sys, JUDGE_CONFIGS["s55-adaptive"]) && w(6).verdict_prompt !== judgeFingerprint(sys, JUDGE_CONFIGS["s5-off"]));
  check("출처 — 매체 RSS인데 본문을 못 받으면 0, 본문 소스가 아니면 null", w(6).verdict_article_chars === 0 && w(5).verdict_article_chars === null);
  check("본문 못 받음 — 판정이 성공해도 실패 횟수 +1(파생이 본문 재시도를 센다)", w(6).verdict === "move" && w(6).verdict_attempts === 1);
  check("출처 — 옛 판정을 지킨 행·요약만 받은 행은 출처 컬럼을 바꾸지 않는다", !("verdict_model" in w(1)) && !("verdict_model" in w(3)));
}
{
  // 같은 실행에서 모델이 같은 선수를 갈라 적는다 — 첫 값이 차지하지 않고 다수결로 정한 뒤, 다른 표기로 쓴 요약을 맞춘다
  const db = fakeDb();
  const book = createNameBook({});
  const body = (i) => `Report ${i}: Arsenal have agreed a deal for Joao Silva from Benfica.`;
  const kos = { 1: "조앙 시우바", 2: "주앙 실바", 3: "주앙 실바" };
  const sentBodies = [];
  const client = { messages: { create: async (req) => {
    sentBodies.push(req.messages[0].content);
    const i = Number(req.messages[0].content.match(/Report (\d)/)[1]);
    return { stop_reason: "end_turn", usage: {}, content: [{ type: "text", text: N({ evidence_ids: [1], move: true, stage: "agreement", to: "Arsenal", player_ko: kos[i], summary_ko: `${kos[i]}가 아스날로 간다.` }) }] };
  } } };
  const r = await runJudgements(db, [1, 2, 3].map((i) => ({ id: i, playerKey: "joao silva", player: "Joao Silva", body: body(i) })), { names: book, corrections: {}, lookup: noLookup, client });
  const cached = db.upserts.flatMap((u) => u.rows).filter((x) => x.kind === "player");
  check("다수결 — 통용 표기는 실행 끝에 다수결로 한 번 쓴다(첫 값이 차지하지 않는다)", cached.length === 1 && cached[0].name_ko === "주앙 실바", JSON.stringify(cached));
  check("다수결 — 다른 표기로 쓴 이번 실행의 요약을 확정 표기로 맞춘다(DB와 updates 모두)", db.writes.some((x) => x.id === 1 && x.summary_ko === "주앙 실바가 아스날로 간다." && Object.keys(x).length === 2) && r.updates.find((u) => u.id === 1).summary_ko === "주앙 실바가 아스날로 간다." && r.summariesRenamed === 1, JSON.stringify(r.updates.map((u) => u.summary_ko)));
  check("다수결 — 새 통용 표기를 로그로 남긴다", r.warnings.some((x) => x.includes("신규 통용 표기") && x.includes("주앙 실바")));
  check("다수결 — 요청의 <표기>에 이번 실행의 첫 값을 싣지 않는다(뒤의 답이 첫 값을 따라가지 않게)", sentBodies.length === 3 && sentBodies.every((b) => !b.includes("조앙") && !b.includes("주앙")));
}
{
  // 갈린 표기는 쓰지 않는다
  const db = fakeDb();
  let k = 0;
  const kos = ["마누 코네", "마뉴 코네"];
  const client = { messages: { create: async () => ({ stop_reason: "end_turn", usage: {}, content: [{ type: "text", text: N({ evidence_ids: [1], move: true, to: "Roma", player_ko: kos[k++ % 2], summary_ko: "요약." }) }] }) } };
  const r = await runJudgements(db, [1, 2].map((id) => ({ id, playerKey: "manu kone", player: "Manu Kone", body: `Roma want Manu Kone now ${id}.` })), { names: createNameBook({}), corrections: {}, lookup: noLookup, client });
  check("다수결 — 표기가 반반으로 갈리면 쓰지 않고 경고한다", !db.upserts.some((u) => u.rows.some((x) => x.kind === "player")) && r.warnings.some((x) => x.includes("표기가 갈려") && x.includes("manu kone")));
}
{
  // 요약의 구단은 짧은 이름 — "SK 슈투름 그라츠"가 문장에 그대로 들어가지 않게
  const db = fakeDb();
  const book = createNameBook({ cache: [{ kind: "club", key: "Sturm Graz", name_ko: "SK 슈투름 그라츠", wikidata_id: "Q1", checked_at: "2026-09-25T00:00:00Z" }] });
  const client = { messages: { create: async () => ({ stop_reason: "end_turn", usage: {}, content: [{ type: "text", text: N({ evidence_ids: [1], move: true, from: "Sturm Graz", to: "Arsenal", summary_ko: "아스날이 Sturm Graz의 루카 바인한들을 원한다." }) }] }) } };
  await runJudgements(db, [{ id: 1, playerKey: "luca weinhandl", player: "Luca Weinhandl", body: "Arsenal want Sturm Graz midfielder Luca Weinhandl." }], { names: book, corrections: {}, lookup: noLookup, client });
  check("요약 구단 — 법인 접미를 걷은 짧은 이름으로 바꾼다", db.writes[0].summary_ko === "아스날이 슈투름 그라츠의 루카 바인한들을 원한다.", db.writes[0].summary_ko);
}

// ── 재생 — 저장된 원출력을 지금의 해석으로 다시 읽는다(API 없음) ──
{
  const db = fakeDb();
  const names = createNameBook({ players: { "david alaba": { ko: "다비드 알라바" } } });
  const raw = (o) => JSON.stringify({ move: true, timing: "current", player: "David Alaba", player_ko: null, stage: "agreement", from: "Real Madrid", to: "Udinese", suitors: [], fee: null, evidence: "reached a verbal agreement with David Alaba", summary_ko: "David Alaba가 Udinese와 구두 합의했다.", ...o });
  const stored = (id, extra) => ({ id, body: BODY, source_id: "tg:romano", external_id: `x${id}`, url: null, verdict_at: "2026-09-30T00:00:00.000Z", verdict_player: "david alaba", verdict_suitors: [], ...extra });
  const r = await replayJudgements(db, [
    // 옛 해석으로는 판정 불가였던 행(근거의 순서) — 지금의 해석으로는 이동이다
    stored(1, { verdict: null, verdict_raw: raw({ evidence: "Austrian star leaves Real Madrid ... reached a verbal agreement with David Alaba" }) }),
    // 지금의 해석으로도 같은 값이면 쓰지 않는다
    stored(2, { verdict: "move", verdict_player_name: "David Alaba", verdict_evidence: "reached a verbal agreement with David Alaba", verdict_from: "Real Madrid", verdict_to: "Udinese", verdict_stage: "agreement", summary_ko: "다비드 알라바가 우디네세와 구두 합의했다.", verdict_raw: raw({}) }),
    // 원출력이 없는 행(옛 형식)은 재생 대상이 아니다
    stored(3, { verdict: "move", verdict_raw: null }),
  ], { names, lookup: async () => ({ nameKo: null, wikidataId: null }) });
  check("재생 — 원출력이 있는 행만 다시 읽고, 달라진 행만 쓴다", r.read === 2 && r.changed === 1 && eq(db.writes.map((w) => w.id), [1]), JSON.stringify([r.read, r.changed, db.writes.map((w) => w.id)]));
  check("재생 — 판정 시각은 그대로 두고(새 시도가 아니다) 요약의 이름을 사전 표기로 맞춘다", db.writes[0]?.verdict === "move" && db.writes[0]?.verdict_at === "2026-09-30T00:00:00.000Z" && db.writes[0]?.summary_ko === "다비드 알라바가 우디네세와 구두 합의했다.", JSON.stringify(db.writes[0]));
}

{
  // 새 형식 원출력의 재생 — 원문 지문이 같아야 번호가 같은 문장을 가리킨다
  const db = fakeDb();
  const names = createNameBook({ players: { "david alaba": { ko: "다비드 알라바" } } });
  const print = sourceFingerprint(prepareJudgeInput({ body: BODY }).numbered.text);
  const raw = N({ evidence_ids: [1], move: true, player: "David Alaba", stage: "agreement", to: "Udinese", summary_ko: "David Alaba가 Udinese와 합의했다." });
  const row = (id, extra) => ({ id, body: BODY, source_id: "tg:romano", url: null, verdict_at: "2026-09-30T00:00:00.000Z", verdict_player: "david alaba", verdict_suitors: [], verdict_raw: raw, verdict: null, verdict_input: print, ...extra });
  const r = await replayJudgements(db, [
    row(1, {}),
    // 원문이 바뀌었다(기사가 고쳐졌다) — 번호가 다른 문장을 가리킬 수 있어 건드리지 않는다
    row(2, { verdict_input: "0000000000000000", verdict: "move" }),
    // 지금의 해석으로 판정 불가인데 옛 판정이 있으면 지우지 않는다
    row(3, { verdict: "move", verdict_raw: N({ evidence_ids: [42], move: true, summary_ko: "요약." }) }),
    // 판정 없는 행에 남은 요약은 판정 불가 재생에서 걷는다
    row(4, { verdict: null, summary_ko: "재계약 요약.", verdict_raw: N({ evidence_ids: [], move: true, summary_ko: "요약." }) }),
  ], { names, corrections: {}, lookup: noLookup });
  check("재생(새 형식) — 번호 근거를 같은 원문의 문장으로 읽는다", db.writes.find((w) => w.id === 1)?.verdict_evidence === "Udinese have reached a verbal agreement with David Alaba!" && db.writes.find((w) => w.id === 1)?.summary_ko === "다비드 알라바가 우디네세와 합의했다.", JSON.stringify(db.writes));
  check("재생 — 원문 지문이 다르면 건드리지 않는다", r.inputChanged === 1 && !db.writes.some((w) => w.id === 2));
  check("재생 — 판정 불가로 읽혀도 옛 판정을 지우지 않는다", r.kept === 1 && !db.writes.some((w) => w.id === 3));
  check("재생 — 판정 없는 행에 남은 요약은 걷는다", db.writes.find((w) => w.id === 4)?.summary_ko === null);
  check("재생 — 시도 횟수·출처 컬럼은 쓰지 않는다(새 시도가 아니다)", db.writes.every((w) => !("verdict_attempts" in w) && !("verdict_model" in w)));
}

{
  // 옛 소속이라 고친 출발(`origin-check.mjs`)은 재생이 되돌리지 않는다
  const db = fakeDb();
  const names = createNameBook({ players: { "david alaba": { ko: "다비드 알라바" } } });
  const verdict_raw = JSON.stringify({ move: true, timing: "current", player: "David Alaba", stage: "agreement", from: "Real Madrid", to: "Udinese", suitors: [], fee: null, evidence: "reached a verbal agreement with David Alaba", summary_ko: "요약.", origin_fix: { from: "Real Madrid", to: "Chelsea" } });
  await replayJudgements(db, [{ id: 1, body: BODY, source_id: "tg:romano", url: null, verdict_at: "2026-09-30T00:00:00.000Z", verdict_player: "david alaba", verdict_player_name: "David Alaba", verdict: "move", verdict_from: "Chelsea", verdict_to: "Udinese", verdict_stage: "rumour", verdict_suitors: [], summary_ko: "고친 요약.", verdict_raw }], { names, corrections: {}, lookup: noLookup });
  check("재생 — ⚠ 옛 소속이라 고친 출발을 되돌리지 않는다", db.writes[0]?.verdict_from === "Chelsea" && db.writes[0].verdict_stage === "agreement" && db.writes[0].summary_ko === "고친 요약.", JSON.stringify(db.writes));
}

{
  // 기사 본문을 받는 소스 — 판정 때도 본문 없이 물은 행(verdict_article_chars 0)은 저장된 글만으로 재생하고, 본문을 보고 판정한 행은
  // 본문을 다시 못 받으면 건드리지 않는다(번호가 다른 원문을 가리킨다)
  const db = fakeDb();
  const names = createNameBook({ players: { "david alaba": { ko: "다비드 알라바" } } });
  const print = sourceFingerprint(prepareJudgeInput({ body: BODY }).numbered.text);
  const raw = N({ evidence_ids: [1], move: true, player: "David Alaba", stage: "agreement", to: "Udinese", summary_ko: "David Alaba가 Udinese와 합의했다." });
  const row = (id, extra) => ({ id, body: BODY, source_id: "rss:bbc", url: `https://example.com/${id}`, verdict_at: "2026-09-30T00:00:00.000Z", verdict_player: "david alaba", verdict_suitors: [], verdict_raw: raw, verdict: null, verdict_input: print, ...extra });
  const r = await replayJudgements(db, [row(1, { verdict_article_chars: 0 }), row(2, { verdict_article_chars: 1800 })], { names, corrections: {}, lookup: noLookup, fetchImpl: async () => ({ ok: false, status: 403, text: async () => "" }) });
  check("재생 — 본문 없이 판정한 행은 본문을 다시 못 받아도 저장된 글로 재생하고, 본문을 보고 판정한 행은 건드리지 않는다", eq(db.writes.map((w) => w.id), [1]) && r.skipped === 1, JSON.stringify([db.writes.map((w) => w.id), r.skipped]));
  // 지금은 본문이 받아져도 싣지 않는다 — 실으면 원문 지문이 갈려 그 행의 재생이 영영 막힌다
  const db2 = fakeDb();
  let fetched = 0;
  const r2 = await replayJudgements(db2, [row(3, { verdict_article_chars: 0 })], { names, corrections: {}, lookup: noLookup, fetchImpl: async () => { fetched += 1; return { ok: true, status: 200, text: async () => "<html><body><article><p>지금은 받아지는 본문이다.</p></article></body></html>" }; } });
  check("재생 — 본문 없이 판정한 행은 지금 본문이 받아져도 받지 않고 재생한다", fetched === 0 && eq(db2.writes.map((w) => w.id), [3]) && r2.inputChanged === 0, JSON.stringify([fetched, db2.writes.map((w) => w.id), r2.inputChanged]));
}

{
  // 본문을 다시 못 받거나 원문이 고쳐진 행 — 판정은 두고 요약의 표기·조사만 고친다
  const db = fakeDb();
  const names = createNameBook({ players: { "david alaba": { ko: "다비드 알라바" } } });
  const raw = N({ evidence_ids: [1], move: true, player: "David Alaba", stage: "agreement", to: "Udinese", summary_ko: "인터 밀란이 David Alaba를 원한다." });
  const row = (id, extra) => ({ id, body: BODY, source_id: "rss:bbc", url: `https://example.com/${id}`, verdict: "move", verdict_at: "2026-09-30T00:00:00.000Z", verdict_player: "david alaba", verdict_player_name: "David Alaba", verdict_suitors: [], verdict_raw: raw, verdict_input: "0000000000000000", verdict_article_chars: 1800, summary_ko: "인테르이 다비드 알라바를 원한다.", ...extra });
  const r = await replayJudgements(db, [row(1, {}), row(2, { source_id: "tg:romano", url: null }), row(3, { summary_ko: "인테르가 다비드 알라바를 원한다." }), row(4, { verdict: "not_move", summary_ko: null })], { names, corrections: { "인터 밀란": "인테르" }, lookup: noLookup, fetchImpl: async () => ({ ok: false, status: 403, text: async () => "" }) });
  check("요약만 재생 — 본문을 못 받은 행·원문이 달라진 행도 요약만 고친다(판정 컬럼은 쓰지 않는다)", eq(db.writes.map((w) => w.id), [1, 2]) && db.writes.every((w) => w.summary_ko === "인테르가 다비드 알라바를 원한다." && !("verdict" in w) && !("verdict_at" in w)) && r.summaryOnly === 2 && r.changed === 0, JSON.stringify(db.writes));
}

{
  // 물은 이름이 확인된 선수인데 판정이 다른 사람으로 바로잡은 행 — 물은 선수의 표기로 요약을 덮지 않는다(운영 재생 직전에 잡힌 오류)
  const people = [["michael keane", "Michael Keane", "마이클 킨", "Q1"], ["luis suarez", "Luis Suarez", "루이스 수아레스", "Q2"], ["khvicha kvaratskhelia", "Khvicha Kvaratskhelia", "흐비차 크바라츠헬리아", "Q3"]];
  const wide = createNameBook({ cache: people.map(([key, name_en, name_ko, wikidata_id]) => ({ kind: "player", key, name_en, name_ko, wikidata_id, source: "llm" })) });
  check("판정된 행의 선수 — 다른 사람으로 바로잡았으면 읽은 선수, 줄여 쓴 이름이면 물은 선수", subjectKey("michael keane", "Luis Suarez", wide) === "luis suarez" && subjectKey("khvicha kvaratskhelia", "Tornike Kvaratskhelia", wide) === "tornike kvaratskhelia" && subjectKey("luis suarez", "Suarez", wide) === "luis suarez" && subjectKey("luis suarez", null, wide) === "luis suarez" && subjectKey(null, "Luis Suarez", wide) === "luis suarez");
  {
    const db3 = fakeDb();
    const row = (id, asked, name, ko, body) => ({ id, body, verdict: "move", verdict_player: asked, verdict_player_name: name, summary_ko: "옛 요약.", verdict_at: "2026-09-30T00:00:00.000Z",
      verdict_raw: J({ move: true, player: name, player_ko: ko, from: null, to: "Everton", stage: "rumour", evidence: body, summary_ko: `에버턴이 ${ko}를 원한다.` }) });
    await replayJudgements(db3, [row(1, "michael keane", "Luis Suarez", "루이스 수아레스", "Everton want Luis Suarez"), row(2, "khvicha kvaratskhelia", "Tornike Kvaratskhelia", "토르니케 크바라츠헬리아", "Everton want Tornike Kvaratskhelia")], { names: wide, corrections: {}, lookup: noLookup });
    check("재생 — ⚠ 판정이 다른 선수로 바로잡은 행의 요약에 물은 선수의 이름을 쓰지 않는다", db3.writes.find((w) => w.id === 1)?.summary_ko === "에버턴이 루이스 수아레스를 원한다." && db3.writes.find((w) => w.id === 2)?.summary_ko === "에버턴이 토르니케 크바라츠헬리아를 원한다.", JSON.stringify(db3.writes.map((w) => [w.id, w.summary_ko])));
  }
  // 틀린 키("italy under")에 모델이 읽은 이름이 저장된 행 — 다시 재생해도 같은 요약이고, 틀린 키에 한국어 이름을 쌓지 않는다
  const db = fakeDb();
  const names = createNameBook({ players: { "david alaba": { ko: "다비드 알라바" } } });
  const print = sourceFingerprint(prepareJudgeInput({ body: BODY }).numbered.text);
  const raw = N({ evidence_ids: [1], move: true, player: "David Alaba", player_ko: "데이비드 알라바", stage: "agreement", to: "Udinese", summary_ko: "David Alaba가 Udinese와 합의했다." });
  const r = await replayJudgements(db, [{ id: 1, body: BODY, source_id: "tg:romano", url: null, verdict: "move", verdict_at: "2026-09-30T00:00:00.000Z", verdict_player: "italy under", verdict_player_name: "David Alaba", verdict_suitors: [], verdict_raw: raw, verdict_input: print, summary_ko: null }], { names, corrections: {}, lookup: noLookup });
  check("재생 — 키만 틀린 행도 모델이 읽은 선수의 표기로 요약을 맞추고 틀린 키에 이름을 쌓지 않는다", db.writes.find((w) => w.id === 1)?.summary_ko === "다비드 알라바가 우디네세와 합의했다." && !r.namesWritten, JSON.stringify([db.writes, r.namesWritten]));
}

// ── 일시 실패(시간 초과·연결·서버 오류)는 빠짐없이 다시 묻는다 ───────────────────────
{
  const Anthropic = (await import("@anthropic-ai/sdk")).default;
  const { isTransientApiError } = await import("./lib/transfer/judge.mjs");
  const timeout = () => new Anthropic.APIConnectionTimeoutError({ message: "Request timed out." });
  const server = () => new Anthropic.InternalServerError(503, { type: "error", error: { type: "overloaded_error", message: "Overloaded" } }, "Overloaded", new Headers());
  const bad = () => new Anthropic.BadRequestError(400, { type: "error", error: { type: "invalid_request_error", message: "messages: too long" } }, "messages: too long", new Headers());
  check("일시 실패 판정 — 시간 초과·5xx는 일시 실패, 400은 아니다", isTransientApiError(timeout()) && isTransientApiError(server()) && !isTransientApiError(bad()) && !isTransientApiError(new Error("x")));
  const OK = N({ evidence_ids: [1], player: "David Alaba", move: true, stage: "agreement", from: "Real Madrid", to: "Udinese", summary_ko: "다비드 알라바가 레알 마드리드를 떠나 우디네세와 구두 합의했다. 자유계약으로 옮기는 것으로 전해졌다." });
  // failures: 보도 id → 그 행이 앞에서부터 겪을 실패 목록
  const flaky = (failures) => {
    const calls = [];
    return { calls, messages: { create: async (req) => {
      const id = Number(/#id(\d+)/u.exec(req.messages[0].content)?.[1]);
      calls.push(id);
      const queue = failures[id] ?? [];
      if (queue.length) throw queue.shift()();
      return { stop_reason: "end_turn", content: [{ type: "text", text: OK }], usage: { input_tokens: 1, output_tokens: 1 } };
    } } };
  };
  const needOf = (id, prev = {}) => ({ id, playerKey: "david alaba", player: "David Alaba", body: `${BODY} #id${id}`, prev: { verdict_attempts: 0, ...prev } });

  // 한 번 시간 초과 → 실행 끝에 다시 물어 판정받는다
  {
    const db = fakeDb();
    const client = flaky({ 1: [timeout] });
    const r = await runJudgements(db, [needOf(1), needOf(2)], { names, corrections: {}, lookup: noLookup, client });
    check("일시 실패 — 시간 초과한 행을 실행 끝에 다시 물어 판정받는다", client.calls.join(",") === "1,2,1" && r.updates.filter((u) => u.verdict === "move").map((u) => u.id).sort().join(",") === "1,2" && r.transient.length === 0 && r.failed === 0, JSON.stringify({ calls: client.calls, transient: r.transient }));
  }
  // 두 번 다 일시 실패 → 이월. 판정한 적 없는 행은 verdict_attempts만 올리고(판정 시각·판정 컬럼은 쓰지 않는다), 옛 판정이 있는 행은 건드리지 않는다
  {
    const db = fakeDb();
    const client = flaky({ 1: [timeout, server], 2: [server, timeout] });
    const r = await runJudgements(db, [needOf(1), needOf(2, { verdict: "move", verdict_player: "david alaba", verdict_at: "2026-09-20T00:00:00Z", verdict_attempts: 1 })], { names, corrections: {}, lookup: noLookup, client });
    const w1 = db.writes.filter((w) => w.id === 1);
    check("일시 실패 — 두 번 다 실패하면 이월하고, 판정 없던 행에 연속 실패 수만 남긴다", r.transient.join(",") === "1,2" && w1.length === 1 && w1[0].verdict_attempts === 1 && !("verdict" in w1[0]) && !("verdict_at" in w1[0]) && !db.writes.some((w) => w.id === 2), JSON.stringify(db.writes));
    check("일시 실패 — 이월한 행을 경고로 알린다", r.warnings.some((w) => w.includes("일시 실패") && w.includes("#1") && w.includes("#2")));
  }
  // 영구 오류(400)는 다시 묻지 않는다 — 같은 요청은 같은 거부를 받는다
  {
    const client = flaky({ 1: [bad] });
    const r = await runJudgements(fakeDb(), [needOf(1)], { names, corrections: {}, lookup: noLookup, client });
    check("영구 오류 — 실행 끝 재시도에 넣지 않는다", client.calls.join(",") === "1" && r.failed === 1 && r.transient.length === 0);
  }
  // 사용 한도로 멈추면 남은 일시 실패 행도 보내지 않고 이월한다
  {
    const limit = () => new Anthropic.BadRequestError(400, { type: "error", error: { type: "invalid_request_error", message: "You have reached your specified API usage limits." } }, "You have reached your specified API usage limits.", new Headers());
    const db = fakeDb();
    const client = flaky({ 1: [timeout], 2: [limit] });
    const r = await runJudgements(db, [needOf(1), needOf(2), needOf(3)], { names, corrections: {}, lookup: noLookup, client, concurrency: 1 });
    check("사용 한도 — 멈춘 뒤에는 일시 실패 행을 다시 보내지 않고 이월한다", client.calls.join(",") === "1,2" && r.transient.join(",") === "1" && db.writes.some((w) => w.id === 1 && w.verdict_attempts === 1));
    check("사용 한도 — 실행 화면 경고용 표지를 남긴다", r.usageLimited === true);
  }
  // 장애 차단기 — 일시 실패가 연달아 나면 남은 행을 보내지 않는다(장애 중에 호출마다 시간 상한을 다 쓰지 않게)
  {
    const db = fakeDb();
    const client = flaky({ 1: [timeout], 2: [timeout], 3: [timeout] });
    const r = await runJudgements(db, [1, 2, 3, 4, 5].map((id) => needOf(id)), { names, corrections: {}, lookup: noLookup, client, concurrency: 1 });
    check("차단기 — 일시 실패 3연속이면 멈추고 실패 행만 이월한다(4·5는 다음 실행이 묻는다)", client.calls.join(",") === "1,2,3" && r.transient.join(",") === "1,2,3" && !db.writes.some((w) => w.id >= 4) && r.warnings.some((w) => w.includes("연달아")), JSON.stringify({ calls: client.calls, t: r.transient }));
  }
  {
    const client = flaky({ 1: [bad], 2: [bad], 3: [bad], 4: [bad], 5: [bad] });
    const r = await runJudgements(fakeDb(), [1, 2, 3, 4, 5, 6, 7].map((id) => needOf(id)), { names, corrections: {}, lookup: noLookup, client, concurrency: 1 });
    check("차단기 — 영구 실패 5연속이면 멈춘다(모델 id·요청 형식 오류)", client.calls.length === 5 && r.failStreakStopped === true);
  }
  // ── 동시 판정 — 일꾼 수 상한 · 첫 건 홀로 · 차단기·예산·한도는 새로 보내기를 멈추고 보낸 것은 끝낸다 ─────────────
  // failures: 보도 id → 실패 목록, delay: 보도 id → 응답까지 걸리는 ms(끝나는 순서를 뒤섞는다)
  const slow = (failures = {}, delay = () => 3) => {
    const calls = [];
    const events = [];
    let inFlight = 0;
    let maxInFlight = 0;
    return { calls, events, max: () => maxInFlight, messages: { create: async (req) => {
      const id = Number(/#id(\d+)/u.exec(req.messages[0].content)?.[1]);
      calls.push(id);
      events.push(`+${id}`);
      inFlight += 1;
      maxInFlight = Math.max(maxInFlight, inFlight);
      try {
        await new Promise((res) => setTimeout(res, delay(id)));
        const queue = failures[id] ?? [];
        if (queue.length) throw queue.shift()();
        return { stop_reason: "end_turn", content: [{ type: "text", text: OK }], usage: { input_tokens: 1, output_tokens: 1 } };
      } finally {
        inFlight -= 1;
        events.push(`-${id}`);
      }
    } } };
  };
  const ids = (n) => Array.from({ length: n }, (_, k) => k + 1);
  const leftIn = (warnings, needle) => Number(/남은 (\d+)건/u.exec(warnings.find((w) => w.includes(needle)) ?? "")?.[1] ?? NaN);
  {
    const db = fakeDb();
    // 뒤 보도일수록 빨리 끝난다 — 끝나는 순서가 보도 순서와 거꾸로다
    const client = slow({ 4: [bad] }, (id) => 30 - id * 2);
    const r = await runJudgements(db, ids(10).map((id) => needOf(id)), { names, corrections: {}, lookup: noLookup, client, concurrency: 3 });
    check("동시 — 한 번에 묻는 수가 상한(3)을 넘지 않고, 실제로 겹쳐 묻는다", client.max() === 3 && client.calls.length === 10, JSON.stringify({ max: client.max() }));
    check("동시 — 첫 건은 홀로 묻는다(지시문 캐시를 데운 뒤에 나머지를 보낸다)", client.events.slice(0, 3).join(",") === "+1,-1,+2", client.events.join(","));
    check("동시 — 끝나는 순서가 뒤집혀도 updates·보도별 경고는 보도 순서다", eq(r.updates.map((u) => u.id), [1, 2, 3, 5, 6, 7, 8, 9, 10]) && r.warnings.findIndex((w) => w.startsWith("#4 판정 실패")) >= 0 && r.failed === 1, JSON.stringify(r.updates.map((u) => u.id)));
  }
  {
    // 차단기 — 끝난 순서로 센다. 멈추면 새로 보내지 않고, 이미 보낸 것은 끝까지 기다려 이월한다. 남은 수는 보내지 않은 행의 수다
    const db = fakeDb();
    const all = Object.fromEntries(ids(10).map((id) => [id, [timeout, timeout]]));
    const client = slow(all);
    const r = await runJudgements(db, ids(10).map((id) => needOf(id)), { names, corrections: {}, lookup: noLookup, client, concurrency: 3 });
    const sent = [...client.calls].sort((x, y) => x - y);
    check("동시 차단기 — 일시 실패가 연달아 나면 새로 보내지 않는다", client.calls.length < 10 && new Set(client.calls).size === client.calls.length, client.calls.join(","));
    check("동시 차단기 — 보낸 행은 전부 이월하고(다시 묻지 않는다) 보내지 않은 행은 건드리지 않는다", eq(r.transient, sent) && !db.writes.some((w) => !sent.includes(w.id)), JSON.stringify({ t: r.transient, sent }));
    check("동시 차단기 — 경고의 남은 수 = 보내지 않은 행의 수", leftIn(r.warnings, "연달아") === 10 - sent.length, r.warnings.join(" | "));
  }
  {
    // 차단기 — 동시에 나가 있던 보도가 한 번의 끊김에 함께 실패하면 한 번으로 센다(앞선 실패를 본 뒤에 보낸 보도만 연속이다)
    const db = fakeDb();
    // 첫 건(1) 뒤에 함께 나가는 2·3·4가 같은 순간 한 번씩 시간 초과 — 나머지는 성공
    const client = slow({ 2: [timeout], 3: [timeout], 4: [timeout] }, () => 5);
    const r = await runJudgements(db, ids(10).map((id) => needOf(id)), { names, corrections: {}, lookup: noLookup, client, concurrency: 3 });
    check("동시 차단기 — 함께 나간 보도의 동시 실패는 한 번이다(멈추지 않고 끝까지 보낸다)", !r.warnings.some((w) => w.includes("연달아")) && ids(10).every((id) => client.calls.includes(id)), r.warnings.join(" | "));
    check("동시 차단기 — 그 실패들은 실행 끝에 다시 물어 저장된다", r.transient.length === 0 && [2, 3, 4].every((id) => db.writes.some((w) => w.id === id && w.verdict)), JSON.stringify({ t: r.transient }));
  }
  {
    // 시간 예산 — 새로 보내기 직전에만 본다. 남은 수는 보내지 않은 행의 수
    let t = 0;
    const client = slow();
    const counted = { messages: { create: async (req) => { const res = await client.messages.create(req); t += 400; return res; } } };
    const db = fakeDb();
    const r = await runJudgements(db, ids(10).map((id) => needOf(id)), { names, corrections: {}, lookup: noLookup, client: counted, concurrency: 3, timeBudgetMs: 1000, now: () => t });
    check("동시 예산 — 예산을 넘기면 새로 보내지 않고, 보낸 것은 저장까지 마친다", client.calls.length < 10 && db.writes.length === client.calls.length, JSON.stringify({ calls: client.calls, writes: db.writes.length }));
    check("동시 예산 — 경고의 남은 수 = 보내지 않은 행의 수", leftIn(r.warnings, "시간 예산") === 10 - client.calls.length, r.warnings.join(" | "));
  }
  {
    // 사용 한도 — 한 번 닿으면 새로 보내지 않는다. 이미 보낸 다른 보도는 끝내고 저장한다. 경고는 한 번
    const limit = () => new Anthropic.BadRequestError(400, { type: "error", error: { type: "invalid_request_error", message: "You have reached your specified API usage limits." } }, "You have reached your specified API usage limits.", new Headers());
    const db = fakeDb();
    const client = slow({ 3: [limit], 4: [limit] }, (id) => (id === 3 ? 1 : 10));
    const r = await runJudgements(db, ids(8).map((id) => needOf(id)), { names, corrections: {}, lookup: noLookup, client, concurrency: 3 });
    const ok = client.calls.filter((id) => id !== 3 && id !== 4);
    check("동시 사용 한도 — 새로 보내지 않는다(8건 중 일부만 묻는다)", client.calls.length < 8 && r.usageLimited === true, client.calls.join(","));
    check("동시 사용 한도 — 이미 보낸 다른 보도는 끝까지 묻고 저장한다", ok.length > 0 && ok.every((id) => db.writes.some((w) => w.id === id && w.verdict === "move")), JSON.stringify({ calls: client.calls, w: db.writes.map((w) => w.id) }));
    check("동시 사용 한도 — 경고는 한 번, 남은 수 = 보내지 않은 행의 수", r.warnings.filter((w) => w.includes("사용 한도")).length === 1 && leftIn(r.warnings, "사용 한도") === 8 - client.calls.length, r.warnings.join(" | "));
  }
  {
    // 레이트 리밋도 같은 멈춤이다
    const rate = () => new Anthropic.RateLimitError(429, { type: "error", error: { type: "rate_limit_error", message: "rate" } }, "rate", new Headers());
    const client = slow({ 2: [rate] }, (id) => (id === 2 ? 1 : 10));
    const r = await runJudgements(fakeDb(), ids(8).map((id) => needOf(id)), { names, corrections: {}, lookup: noLookup, client, concurrency: 3 });
    check("동시 레이트 리밋 — 새로 보내지 않고 남은 수를 알린다", client.calls.length < 8 && leftIn(r.warnings, "한도 초과") === 8 - client.calls.length, r.warnings.join(" | "));
  }
  {
    // 같은 사전 밖 구단을 두 보도가 동시에 확인해도 위키데이터는 한 번, 캐시 행도 하나
    const body = "Arsenal, Brighton and Aston Villa are all monitoring Sturm Graz midfielder Luca Weinhandl, 17.";
    const W = N({ evidence_ids: [1], player: "Luca Weinhandl", move: true, stage: "rumour", from: "Sturm Graz", suitors: ["Arsenal", "Brighton", "Aston Villa"], summary_ko: "아스날·브라이턴·애스턴 빌라가 슈투름 그라츠의 루카 바인한들을 지켜보고 있다. 아직 제안은 없다." });
    let lookups = 0;
    const lookup = async (name) => { if (name === "Sturm Graz") { lookups += 1; await new Promise((res) => setTimeout(res, 5)); return { wikidataId: "Q1", nameKo: "SK 슈투름 그라츠" }; } return { wikidataId: null, nameKo: null }; };
    const client = { messages: { create: async (req) => {
      const text = req.messages[0].content.includes("Weinhandl") ? W : OK;
      return { stop_reason: "end_turn", content: [{ type: "text", text }], usage: { input_tokens: 1, output_tokens: 1 } };
    } } };
    const db = fakeDb();
    const needs = [needOf(1), { id: 2, playerKey: "luca weinhandl", player: "Luca Weinhandl", body }, { id: 3, playerKey: "luca weinhandl", player: "Luca Weinhandl", body: `${body} Again.` }];
    await runJudgements(db, needs, { names: createNameBook({}), corrections: {}, lookup, client, concurrency: 3 });
    const rows = db.upserts.flatMap((u) => u.rows).filter((x) => x.kind === "club" && x.key === "Sturm Graz");
    check("동시 구단 확인 — 같은 이름은 한 번만 찾고 한 행만 쌓는다", lookups === 1 && rows.length === 1, JSON.stringify({ lookups, rows: rows.length }));
  }

  // 시간 예산 — 다 쓰면 남은 행을 묻지 않는다
  {
    let t = 0;
    const client = flaky({});
    const r = await runJudgements(fakeDb(), [1, 2, 3].map((id) => needOf(id)), { names, corrections: {}, lookup: noLookup, client, timeBudgetMs: 1000, now: () => (t += 600) });
    check("시간 예산 — 예산을 넘기면 남은 행은 다음 실행으로", client.calls.join(",") === "1" && r.warnings.some((w) => w.includes("시간 예산")), client.calls.join(","));
  }
  // 저장 실패 — 판정 시각·실패 횟수만이라도 남겨 매시 다시 물리지 않게 한다
  {
    const writes = [];
    let first = true;
    const db = { writes, from: () => ({
      update: (v) => ({ eq: async (_c, id) => { if (first && "verdict" in v) { first = false; return { error: { message: "violates check constraint" } }; } writes.push({ id, ...v }); return { error: null }; } }),
      upsert: async () => ({ error: null }),
    }) };
    const r = await runJudgements(db, [needOf(1)], { names, corrections: {}, lookup: noLookup, client: flaky({}) });
    check("저장 실패 — 시각·실패 횟수만 남긴다", r.failed === 1 && writes.length === 1 && writes[0].verdict_attempts === 1 && typeof writes[0].verdict_at === "string" && !("verdict" in writes[0]), JSON.stringify(writes));
  }
  // 본문 재시도 — 또 못 받으면 묻지 않고 시각·횟수만 올린다(옛 판정을 지킨다)
  {
    const db = fakeDb();
    const client = flaky({});
    const need = { ...needOf(1, { verdict: "move", verdict_player: "david alaba", verdict_at: "2026-09-20T00:00:00Z", verdict_attempts: 1, verdict_article_chars: 0 }), mode: "article", source_id: "rss:fl-arsenal", url: "https://www.football.london/a" };
    const r = await runJudgements(db, [need], { names, corrections: {}, lookup: noLookup, client, fetchImpl: async () => ({ ok: false, status: 403, text: async () => "" }) });
    check("본문 재시도 — 본문을 또 못 받으면 API를 부르지 않는다", client.calls.length === 0 && db.writes.length === 1 && db.writes[0].verdict_attempts === 2 && !("verdict" in db.writes[0]) && r.articleSkipped === 1, JSON.stringify(db.writes));
  }
  // 배치 — 답이 온 보도는 그 답을 쓰고, 오지 않은 보도만 하나씩 묻는다
  {
    const reply = { stop_reason: "end_turn", content: [{ type: "text", text: OK }], usage: { input_tokens: 1, output_tokens: 1 } };
    // answered: 답이 오는 보도 id · endsAfter: 몇 번째 조회에서 끝나는가 · createError: 만들기 실패
    const withBatch = ({ answered = [], endsAfter = 1, createError = null, replies = {} } = {}) => {
      const client = flaky({});
      const log = { created: [], polls: 0, cancelled: 0 };
      client.messages.batches = {
        create: async ({ requests }) => { if (createError) throw createError; log.created.push(requests.map((r) => r.custom_id)); return { id: "b1" }; },
        retrieve: async () => { log.polls += 1; return { processing_status: log.cancelled || log.polls >= endsAfter ? "ended" : "in_progress" }; },
        cancel: async () => { log.cancelled += 1; },
        results: async () => (async function* () {
          for (const id of log.created[0]) yield { custom_id: id, result: answered.includes(Number(id)) ? { type: "succeeded", message: replies[id] ?? reply } : { type: "canceled" } };
        })(),
      };
      return { client, log };
    };
    const run = (client, needs, extra = {}) => { const db = fakeDb(); let t = 0; return runJudgements(db, needs, { names, corrections: {}, lookup: noLookup, client, batch: true, sleep: async (ms) => { t += ms; }, now: () => t, ...extra }).then((r) => ({ r, db })); };
    const judgedIds = (db) => db.writes.filter((w) => w.verdict === "move").map((w) => w.id).sort((a, b) => a - b).join();

    const all = withBatch({ answered: [1, 2, 3] });
    const a = await run(all.client, [1, 2, 3].map((id) => needOf(id)));
    check("배치 — 답이 다 오면 하나씩 묻지 않는다", all.client.calls.length === 0 && a.r.batched === 3 && judgedIds(a.db) === "1,2,3" && !a.r.warnings.length, JSON.stringify([all.client.calls, a.r.batched, a.r.warnings]));

    const some = withBatch({ answered: [1, 3] });
    const b = await run(some.client, [1, 2, 3].map((id) => needOf(id)));
    check("배치 — 답이 없는 보도만 하나씩 묻는다", some.client.calls.join() === "2" && b.r.batched === 2 && judgedIds(b.db) === "1,2,3", JSON.stringify([some.client.calls, b.r.batched]));

    // 받은 답은 남은 보도의 호출이 막혀도 저장한다
    const limited = withBatch({ answered: [2, 3, 4] });
    limited.client.messages.create = async () => { throw new Anthropic.RateLimitError(429, {}, "rate", new Headers()); };
    const kept = await run(limited.client, [1, 2, 3, 4].map((id) => needOf(id)));
    check("배치 — ⚠ 남은 보도의 호출이 한도에 걸려도 받은 답은 저장한다", judgedIds(kept.db) === "2,3,4" && kept.r.batched === 3, JSON.stringify([kept.db.writes.length, kept.r.warnings]));
    const flakyPoll = withBatch({ answered: [1, 2, 3], endsAfter: 2 });
    const poll = flakyPoll.client.messages.batches.retrieve;
    let polled = 0;
    flakyPoll.client.messages.batches.retrieve = async (id) => { polled += 1; if (polled === 1) throw server(); return poll(id); };
    const patient = await run(flakyPoll.client, [1, 2, 3].map((id) => needOf(id)));
    check("배치 — ⚠ 상태 조회가 한 번 실패해도 배치를 버리지 않는다", patient.r.batched === 3 && flakyPoll.log.cancelled === 0 && flakyPoll.client.calls.length === 0, JSON.stringify([patient.r.batched, flakyPoll.log]));

    const slow = withBatch({ answered: [2], endsAfter: Infinity });
    const c = await run(slow.client, [1, 2, 3].map((id) => needOf(id)));
    check("배치 — 제때 안 끝나면 취소하고 끝난 것만 쓴다", slow.log.cancelled === 1 && slow.client.calls.sort().join() === "1,3" && judgedIds(c.db) === "1,2,3" && c.r.warnings.some((w) => w.includes("취소했다")), JSON.stringify([slow.log, slow.client.calls, c.r.warnings]));

    const broken = withBatch({ createError: server() });
    const d = await run(broken.client, [1, 2, 3].map((id) => needOf(id)));
    check("배치 — 만들지 못하면 전부 하나씩 묻는다", broken.client.calls.length === 3 && d.r.batched === 0 && judgedIds(d.db) === "1,2,3" && d.r.warnings.some((w) => w.includes("판정 배치 실패")), JSON.stringify([broken.client.calls, d.r.warnings]));

    const few = withBatch({ answered: [1, 2] });
    await run(few.client, [1, 2].map((id) => needOf(id)));
    check("배치 — 몇 건뿐이면 배치를 만들지 않는다", few.log.created.length === 0 && few.client.calls.length === 2);

    // 출력 형식을 못 맞춘 답은 버리고 새로 묻는다 — 배치의 답을 두 번 쓰지 않는다
    const unshaped = withBatch({ answered: [1, 2, 3], replies: { 2: { ...reply, stop_reason: "schema_enforcement_failed", content: [] } } });
    const e = await run(unshaped.client, [1, 2, 3].map((id) => needOf(id)));
    check("배치 — 형식 실패한 답은 버리고 한 번 더 묻는다", unshaped.client.calls.join() === "2" && judgedIds(e.db) === "1,2,3", JSON.stringify([unshaped.client.calls, e.r.warnings]));

    // 본문을 또 못 받은 재시도 행은 배치에도 싣지 않는다
    const noBody = withBatch({ answered: [1, 2, 3] });
    const again = { ...needOf(2, { verdict: "move", verdict_player: "david alaba", verdict_at: "2026-09-20T00:00:00Z", verdict_attempts: 1, verdict_article_chars: 0 }), mode: "article", source_id: "rss:fl-arsenal", url: "https://www.football.london/a" };
    const g = await run(noBody.client, [needOf(1), again, needOf(3)], { fetchImpl: async () => ({ ok: false, status: 403, text: async () => "" }) });
    check("배치 — 본문을 못 받은 재시도 행은 묻지 않는다", noBody.log.created[0]?.join() === "1,3" && noBody.client.calls.length === 0 && g.r.articleSkipped === 1, JSON.stringify([noBody.log.created, g.r.articleSkipped]));
  }
  // 기사 본문 — 일시 실패(시간 초과·5xx·429)는 한 번 더 받고, 403·404는 다시 받지 않는다
  {
    const html = '<html><script type="application/ld+json">{"articleBody":"Arsenal agree fee for John Doe."}</script></html>';
    const seq = (...steps) => { let i = 0; const f = async () => { const s = steps[Math.min(i, steps.length - 1)]; i += 1; if (s === "throw") throw new Error("timeout"); return { ok: s === 200, status: s, text: async () => html }; }; f.count = () => i; return f; };
    const t1 = seq("throw", 200);
    check("본문 — 시간 초과 뒤 한 번 더 받는다", (await fetchArticleText("https://x.test/a", t1, { retryDelayMs: 0 })) === "Arsenal agree fee for John Doe." && t1.count() === 2);
    const t2 = seq(503, 200);
    check("본문 — 5xx 뒤 한 번 더 받는다", (await fetchArticleText("https://x.test/a", t2, { retryDelayMs: 0 })) !== "" && t2.count() === 2);
    const t3 = seq(404, 200);
    check("본문 — 404는 다시 받지 않는다", (await fetchArticleText("https://x.test/a", t3, { retryDelayMs: 0 })) === "" && t3.count() === 1);
    const t4 = seq("throw", "throw", 200);
    check("본문 — 다시 받기는 한 번뿐이다(그다음은 발췌로 판정하고 파생이 본문 재시도를 맡는다)", (await fetchArticleText("https://x.test/a", t4, { retryDelayMs: 0 })) === "" && t4.count() === 2);
  }
}

check("요약 — 문장 끝 뒤의 JSON 꼬리를 걷는다", judgeSummary("첼시는 내년 여름 재도전을 고려하고 있다.”}, ", {}).text === "첼시는 내년 여름 재도전을 고려하고 있다.", JSON.stringify(judgeSummary("첼시는 내년 여름 재도전을 고려하고 있다.”}, ", {})));
check("요약 — 본문에 괄호가 섞이면 버린다(다시 묻는다)", Boolean(judgeSummary('첼시가 {"move": true} 영입을 노린다.', {}).reason));
check("요약 — 괄호 없는 정상 요약은 그대로", judgeSummary("아스날이 £60m 제안을 했다. 협상은 이어지고 있다.", {}).text === "아스날이 £60m 제안을 했다. 협상은 이어지고 있다.");

check("요약 — 금액 단위 낱말을 기호로 접는다(€45million·£64 million → €45m·£64m)", judgeSummary("평가액은 €45million, 제안은 £64 million이었다. 요구액은 €1.2billion이다.", {}).text === "평가액은 €45m, 제안은 £64m이었다. 요구액은 €1.2bn이다.", judgeSummary("평가액은 €45million, 제안은 £64 million이었다. 요구액은 €1.2billion이다.", {}).text);
{
  const { detectClubs } = await import("./lib/transfer/clubs.mjs");
  const clubKo = (raw) => ({ "Sporting CP": "스포르팅 CP", "West Bromwich Albion": "웨스트 브로미치" })[detectClubs(raw)[0]] ?? null;
  const out = localizeSummary("Sporting CP 소속 곤살루 이나시우를 두고 €40m 제안을 Sporting이 수락했다. David Alaba와 City는 그대로.", { clubKo });
  check("요약 — 원출력 구단 칸 밖의 영문 구단명도 사전으로 풀리면 한국어로", out === "스포르팅 CP 소속 곤살루 이나시우를 두고 €40m 제안을 스포르팅 CP가 수락했다. David Alaba와 City는 그대로.", out);
}

{
  const { stripMetaSentences } = await import("./lib/transfer/judge.mjs");
  check("요약 — 원문을 두고 하는 문장(\"원문에는 … 나와 있지 않다\")을 걷는다", stripMetaSentences("알라바가 우디네세와 합의했다. 원문 제목에는 이적료나 계약 기간은 나와 있지 않다.") === "알라바가 우디네세와 합의했다.");
  check("요약 — 쉼표 뒤 메타 절은 걷고 앞 절을 맺는다", stripMetaSentences("맨유로 돌아가지 않을 수 있다는 분석이 나왔고, 금액은 언급되지 않았다.") === "맨유로 돌아가지 않을 수 있다는 분석이 나왔다.");
  check("요약 — 비공개 이적료·다른 정보가 섞인 절은 남긴다", stripMetaSentences("이적료는 공개되지 않았다. 특정 구단은 언급되지 않았고, 레알은 제외한다고 밝혔다.") === "이적료는 공개되지 않았다. 특정 구단은 언급되지 않았고, 레알은 제외한다고 밝혔다.");
  check("요약 — 전부 메타 문장이면 원래 글을 둔다(검증이 판단한다)", stripMetaSentences("원문에는 정보가 없다.") === "원문에는 정보가 없다.");
  check("요약 — \"기사에 따르면\"으로 시작하는 본문 문장은 남긴다", stripMetaSentences("BBC 기사에 따르면 첼시가 제안을 했다. 금액은 £40m이다.") === "BBC 기사에 따르면 첼시가 제안을 했다. 금액은 £40m이다.");
  check("요약 — 보도된 사실(\"공식 발표는 아직 나오지 않았다\")은 남긴다", stripMetaSentences("첼시가 합의에 이르렀다. 공식 발표는 아직 나오지 않았다.") === "첼시가 합의에 이르렀다. 공식 발표는 아직 나오지 않았다.");
  check("요약 — 사실 절(\"…합의했고, 공식 발표는 아직 나오지 않았다\")도 남긴다", stripMetaSentences("첼시가 합의했고, 공식 발표는 아직 나오지 않았다.") === "첼시가 합의했고, 공식 발표는 아직 나오지 않았다.");
  check("요약 — 주어가 기사인 \"나오지 않았다\"는 걷는다", stripMetaSentences("첼시가 합의했다. 기사에는 금액이 나오지 않았다.") === "첼시가 합의했다.");
}
{
  const { detectClubs } = await import("./lib/transfer/clubs.mjs");
  const clubKo = (raw) => ({ Everton: "에버턴", Bologna: "볼로냐" })[detectClubs(raw)[0]] ?? null;
  const out = localizeSummary("첼시가 Everton Soares 영입에 나섰다. Bologna Rangers와 Everton도 관심.", { clubKo });
  check("요약 — 영문 약칭으로 끝나는 이름 뒤의 조사를 맞춘다", localizeSummary("Paris Saint-Germain이 제안했다.", { rawClubs: ["Paris Saint-Germain"], clubKo: () => "PSG" }) === "PSG가 제안했다.");
  check("요약 — HTML 태그를 걷는다", judgeSummary("첼시가 <b>존 도</b> 영입에 나섰다.", {}).text === "첼시가 존 도 영입에 나섰다.", judgeSummary("첼시가 <b>존 도</b> 영입에 나섰다.", {}).text);
  check("요약 — 구단 이름을 품은 다른 구절(선수 이름)은 바꾸지 않는다", out === "첼시가 Everton Soares 영입에 나섰다. Bologna Rangers와 에버턴도 관심.", out);
}
{
  const r = parseJudgement(N({ evidence_ids: [1], player: "Сергей Иванов", move: true, stage: "rumour", to: "Chelsea", summary_ko: "첼시가 관심을 보였다." }), "Chelsea are interested in Сергей Иванов of Zenit.", { corrections: {}, player: null, names: createNameBook({}), sentences: ["Chelsea are interested in Сергей Иванов of Zenit."] });
  check("판정 — 딜 키를 만들 수 없는 이름(키릴 문자)은 선수 미특정으로 접는다", r.kind === "not_move" && r.unnamed === true, JSON.stringify(r));
}
{
  const { resolveClubs } = await import("./lib/transfer/judge.mjs");
  let lookups = 0;
  const lookup = async () => { lookups += 1; return { wikidataId: "Q1", nameKo: "가짜 FC" }; };
  const cacheRows = [];
  const book = createNameBook({});
  await resolveClubs({ from: "Fakeclub United", to: null, suitors: [] }, book, { lookup, cacheRows });
  await resolveClubs({ from: null, to: "Fakeclub United", suitors: [] }, book, { lookup, cacheRows });
  check("구단 확인 — 같은 실행에서 같은 이름은 한 번만 찾고 한 행만 쌓는다", lookups === 1 && cacheRows.length === 1, JSON.stringify({ lookups, n: cacheRows.length }));
}

// ── 당사자가 아닌 사람의 권유·전망은 이동이 아니다 ─────────────────────────
{
  const { outsiderAdviceOnly } = await import("./lib/transfer/judge-parse.mjs");
  const DOE = { ...NO_FIX, player: "John Doe" };
  // 라이스(운영 보도 54353 · 딜 2321) — 전 동료의 권유뿐인 가십 항목이 루머 딜이 됐다
  const URGED = "John Doe has been urged by former Benfica team-mate Richard Roe to join either Real Madrid or Barcelona in the summer in order to take his game to another level (Daily Mirror)";
  const told = parseJudgement(J({ move: true, stage: "rumour", suitors: ["Real Madrid", "Barcelona"], evidence: URGED, summary_ko: "요약." }), URGED, DOE);
  check("권유 — 전 동료가 옮기라고 권한 말뿐인 루머는 이동 아님으로 접는다(옛 원출력의 재생)", told.kind === "not_move" && told.outsider === true, JSON.stringify(told));

  // 새 출력 — 모델이 outsider라 적어 놓고 이동으로 내면 코드가 접는다
  const { sentText, numbered } = prepareJudgeInput({ body: "Neville tips Doe for Madrid\nGary Neville believes John Doe will be at Real Madrid within 18 months." });
  const opt = { ...DOE, sentences: numbered.sentences };
  const voiced = parseJudgement(N({ evidence_ids: [2], voice: "outsider", move: true, stage: "rumour", suitors: ["Real Madrid"], summary_ko: "요약." }), sentText, opt);
  check("권유 — voice가 outsider면 이동이라 해도 이동 아님이다", voiced.kind === "not_move" && voiced.outsider === true, JSON.stringify(voiced));
  check("권유 — outsider는 근거 번호가 어긋나도 이동 아님이다(판정 불가로 두고 다시 묻지 않는다)", parseJudgement(N({ evidence_ids: [42], voice: "outsider", move: true, summary_ko: "요약." }), sentText, opt).kind === "not_move");
  check("권유 — voice가 report·party면 그대로 이동이다", ["report", "party"].every((voice) => parseJudgement(N({ evidence_ids: [2], voice, move: true, stage: "rumour", suitors: ["Real Madrid"], summary_ko: "요약." }), sentText, opt).kind === "move"));
  {
    const a = prepareJudgeInput({ body: URGED });
    const o = { ...DOE, sentences: a.numbered.sentences };
    check("권유 — 모델이 보도(report)로 읽어도 근거가 권유뿐이면 접는다(번호 근거)", parseJudgement(N({ evidence_ids: [1], voice: "report", move: true, stage: "rumour", suitors: ["Real Madrid"], summary_ko: "요약." }), a.sentText, o).outsider === true);
    check("권유 — 모델이 당사자의 말(party)로 읽은 판정은 문형으로 접지 않는다", parseJudgement(N({ evidence_ids: [1], voice: "party", move: true, stage: "rumour", suitors: ["Real Madrid"], summary_ko: "요약." }), a.sentText, o).kind === "move");
    check("권유 — 루머가 아닌 단계(협상·부인)는 접지 않는다", ["talks", "denied"].every((stage) => parseJudgement(N({ evidence_ids: [1], move: true, stage, suitors: ["Real Madrid"], summary_ko: "요약." }), a.sentText, o).kind === "move"));
  }

  const only = (...ss) => outsiderAdviceOnly(ss);
  check("권유 문형 — 구단에 영입을 권한 수동태(주체 없음)", only("Arsenal told to sign 'perfect' Man City star") && only("Chelsea have been instructed to try and sign John Doe from Real Madrid as his struggles in Spain continue.") && only("Liverpool have been urged to explore a sensational return for John Doe."));
  check("권유 문형 — 전 선수·해설가가 구단에 권한 능동태", only("Former Chelsea striker Richard Roe has urged Arsenal to sign John Doe in January."));
  check("권유 문형 — 권유 내용 속의 낱말(interest)은 움직임이 아니다", only("Former United midfielder Richard Roe has urged Manchester United to reignite their long-standing interest in John Doe."));
  check("권유 문형 — 권유 문장과 이적과 무관한 문장만 있으면 권유뿐이다", only("Arsenal told to sign John Doe", "The winger has scored ten goals this season."));
  // ⚠ 아래는 전부 남긴다 — 잘못 접으면 진짜 이적설이 숨는다
  check("권유 유지 — 같은 문장의 뒤 절이 구단의 관심·보도를 전한다",
    !only("John Doe has been urged to go on loan by his former head coach at Club Brugge, Richard Roe, amid reports in Spain claiming Rangers and Ajax are battling it out to land the 18-year-old.")
    && !only("Defender Richard Roe has urged Celtic to reject any approaches for John Doe, with the striker's form attracting interest from clubs including Leeds United."));
  check("권유 유지 — 다른 근거 문장이 구단의 움직임을 전한다", !only("Arsenal have been urged to sign John Doe in January whatever the cost.", "Standard Sport understands that Doe is among Arsenal's priority targets in January."));
  check("권유 유지 — 가격이 오간 글은 권유가 아니다(파는 구단의 요구)", !only("Arsenal have been told to make an offer of £60m by Benfica for John Doe.") && !only("Arsenal told to pay €100m for top winter target John Doe"));
  check("권유 유지 — 선수가 주어인 수동태는 소속 구단의 통보일 수 있다", !only("John Doe has been told to leave Benfica in January.") && !only("John Doe told he can leave Chelsea"));
  check("권유 유지 — 선수 본인의 이적 요구(팔아 달라)는 권유가 아니다", !only("The former Chelsea striker has urged his club to sell him in January."));
  check("권유 유지 — 구단 사전에 없는 주어는 구단으로 보지 않는다", !only("Sterling told to sign new deal or leave"));
  check("권유 유지 — 권유 문형이 없으면 권유뿐인 글이 아니다", !only("Real Madrid are interested in John Doe.") && !only());
  // 말한 사람·들은 쪽이 당사자일 수 있는 문형 — 문형만으로는 가를 수 없어 접지 않는다(지시문의 voice가 맡는다)
  check("권유 유지 — '전 X 선수'가 선수 본인이고 자기 뜻을 전한다(he wants · sign him · his agent)",
    !only("Former Barcelona forward John Doe has told Al-Hilal he wants to leave in January.")
    && !only("Former Chelsea striker John Doe has told Atletico Madrid to sign him.")
    && !only("Former Liverpool midfielder John Doe has urged his agent to secure a return to Europe.")
    && !only("Ex-Liverpool striker John Doe has urged his representatives to explore a move back to Europe."));
  check("권유 유지 — 구단에 요구한 쪽이 적혀 있고 전 선수·해설가가 아니다(파는 구단 · 감독 · 기한)",
    !only("Manchester United told to trigger John Doe's release clause by Wolves.")
    && !only("Barcelona have been told to activate the buy option for John Doe by Manchester United.")
    && !only("Newcastle told to sign John Doe by Eddie Howe.")
    && !only("Juventus have been told to sign John Doe by the striker's agent."));
  check("권유 유지 — 전 감독·전 구단은 영입하려는 쪽일 수 있다(join him · former boss · former club)",
    !only("John Doe has been urged by former boss Richard Roe to join him at Bayer Leverkusen.")
    && !only("Former Arsenal boss Richard Roe has urged Aston Villa to sign John Doe.")
    && !only("John Doe has been told by former team-mate and Barcelona sporting director Richard Roe to join the Catalan club."));
  check("권유 유지 — 뒤 절이 파는 구단의 가격을 전한다", !only("Inter told to sign John Doe as Atalanta lower their asking price."));
  check("권유 문형 — 전 선수·해설가가 권한 것이 적혀 있으면 접는다(by former … · legend · pundit)",
    only("Manchester United have been urged to sign John Doe by former Red Devils captain Richard Roe.")
    && only("Liverpool legend Richard Roe has urged the Reds to sign John Doe.")
    && only("John Doe has been told by former Manchester United defender Richard Roe to leave Old Trafford.")
    && only("Former Liverpool winger Richard Roe has urged his old club to make a move to re-sign John Doe from Real Madrid."));
}

console.log(`\nLLM 판정 ${pass}/${pass + fail} 통과`);
if (fail) process.exit(1);
