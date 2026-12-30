/**
 * 이름 사전(선수·구단 한국어 표기)의 회귀 테스트 — 위키데이터를 부르지 않는다(응답은 픽스처다).
 *
 *   node scripts/test-transfer-names.mjs
 */
import { WIKIDATA_API, getWikiJson } from "./lib/transfer/wiki-api.mjs";
import { CLUB_RECHECK_MS, RECHECK_MS, cacheLlmNames, clubFromWikidataLabel, createNameBook, formatNewNameLog, lookupAndCache, lookupCurrentClubs, missingNames, overlayNameRows, pickConsensusKo, pickNamesake, renameInSummary, shortClubName, shortKoClubName, syncDictionaryNames } from "./lib/transfer/names-ko.mjs";
import { parseInfobox } from "./lib/transfer/wikipedia.mjs";
import { currentClubsOf, koLabel, lookupKo, lookupKoMany, normalizeName, pickCurrentClub, pickEntity, pickNamedClub, toHits } from "./lib/transfer/wikidata.mjs";

let pass = 0;
let fail = 0;
function check(name, ok, detail = "") {
  if (ok) pass += 1;
  else fail += 1;
  console.log(`${ok ? "✅" : "❌"} ${name}${ok ? "" : ` — ${detail}`}`);
}
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// ── 위키데이터 응답 판정 ──────────────────────────────────────────────────
const claim = (id) => ({ mainsnak: { datavalue: { value: { id } } } });
const ENT = {
  Q1: { labels: { ko: { value: "왓퍼드" } }, claims: { P31: [claim("Q515")] } }, // 도시
  Q2: { labels: { ko: { value: "왓퍼드 FC" } }, claims: { P31: [claim("Q476028")] } }, // 구단
  Q3: { labels: { ko: { value: "페데리코 키에사" } }, claims: { P106: [claim("Q937857")] } }, // 축구 선수
  Q4: { labels: { ko: { value: "Federico Chiesa" } }, claims: { P106: [claim("Q937857")] } }, // 한글 없는 레이블
  Q5: { labels: {}, claims: { P106: [claim("Q937857")] } }, // 한국어 레이블 없음
  Q6: { labels: { ko: { value: "페데리코 키에사" } }, claims: { P106: [claim("Q33999")] } }, // 동명이인(배우)
};
const hit = (id, ...texts) => ({ id, texts });
check("구단 — 검색 첫 결과가 도시여도 축구 클럽 항목을 고른다", eq(pickEntity([hit("Q1", "Watford"), hit("Q2", "Watford F.C.")], ENT, "club", "Watford"), { wikidataId: "Q2", nameKo: "왓퍼드 FC" }));
check("구단 — 이름의 앞글자만 같은 다른 구단은 고르지 않는다(Al-Ahl ≠ Al Ahly)", eq(pickEntity([hit("Q2", "Al Ahly SC", "Al Ahly")], ENT, "club", "Al-Ahl"), { wikidataId: null, nameKo: null }));
check("구단 — 별칭에 이름의 낱말이 모두 있으면 받는다(Wolves)", pickEntity([hit("Q2", "Wolverhampton Wanderers F.C.", "Wolves")], ENT, "club", "Wolves").wikidataId === "Q2");
check("선수 — 직업이 축구 선수가 아닌 동명이인은 건너뛴다", eq(pickEntity([hit("Q6", "Federico Chiesa"), hit("Q3", "Federico Chiesa")], ENT, "player", "Federico Chiesa"), { wikidataId: "Q3", nameKo: "페데리코 키에사" }));
check("한글이 없는 한국어 레이블은 없는 것으로 본다(영문 복사본)", eq(pickEntity([hit("Q4", "Federico Chiesa")], ENT, "player", "Federico Chiesa"), { wikidataId: "Q4", nameKo: null }));
check("한국어 레이블이 없으면 항목만 남는다", eq(pickEntity([hit("Q5", "Federico Chiesa")], ENT, "player", "Federico Chiesa"), { wikidataId: "Q5", nameKo: null }));
check("종류가 맞는 항목이 없으면 둘 다 null", eq(pickEntity([hit("Q1", "Watford")], ENT, "club", "Watford"), { wikidataId: null, nameKo: null }));

// 운영 사고: "Joao Pedro"가 별칭 앞부분만 맞는 주앙 칸셀루로 풀렸다 — 검색 응답을 그대로 옮긴 픽스처
const JP = {
  Q109982356: { labels: {}, claims: {} }, // 박물관 인물(축구 선수 아님)
  Q6298063: { labels: { ko: { value: "주앙 칸셀루" } }, claims: { P106: [claim("Q937857")] } },
  Q64005114: { labels: { ko: { value: "주앙 페드루" } }, claims: { P106: [claim("Q937857")] } },
  Q96384789: { labels: {}, claims: { P106: [claim("Q937857")] } }, // 동명의 다른 선수(한국어 레이블 없음)
};
const JP_HITS = toHits([
  { id: "Q109982356", label: "Joao Pedro", match: { type: "label", text: "Joao Pedro" } },
  { id: "Q6298063", label: "João Cancelo", match: { type: "alias", text: "Joao Pedro Cavaco Cancelo" } },
  { id: "Q64005114", label: "João Pedro", match: { type: "label", text: "João Pedro" } },
  { id: "Q96384789", label: "João Pedro", match: { type: "label", text: "João Pedro" } },
]);
check("선수 — 별칭 앞부분만 맞는 다른 선수(칸셀루)를 고르지 않는다", eq(pickEntity(JP_HITS, JP, "player", "Joao Pedro"), { wikidataId: "Q64005114", nameKo: "주앙 페드루" }));
check("선수 — 별칭만 앞부분이 같은 후보는 하나뿐이어도 고르지 않는다(칸셀루)", eq(pickEntity([hit("Q6298063", "João Cancelo", "Joao Pedro Cavaco Cancelo")], JP, "player", "Joao Pedro"), { wikidataId: null, nameKo: null }));
check("선수 — 레이블이 찾는 이름으로 시작하는 후보가 하나뿐이면 받는다(Valentin Atangana ↔ Valentin Atangana Edoa)", eq(pickEntity([hit("Q6298063", "Valentin Atangana Edoa")], JP, "player", "Valentin Atangana"), { wikidataId: "Q6298063", nameKo: "주앙 칸셀루" }));
check("선수 — 찾는 이름이 레이블로 시작하고 별칭이 찾는 이름으로 시작하면 받는다(Estevao Willian ↔ Estevão + 긴 별칭)", eq(pickEntity([hit("Q6298063", "Estevão", "Estêvão Willian Almeida de Oliveira Gonçalves")], JP, "player", "Estevao Willian"), { wikidataId: "Q6298063", nameKo: "주앙 칸셀루" }));
check("선수 — 앞부분 일치 후보가 둘이면 비운다", eq(pickEntity([hit("Q6298063", "Valentin Atangana Edoa"), hit("Q64005114", "Valentin Atangana Nkosi")], JP, "player", "Valentin Atangana"), { wikidataId: null, nameKo: null }));
check("선수 — 별칭이 통째로 같으면 받는다", eq(pickEntity([hit("Q6298063", "João Cancelo", "Joao Cancelo")], JP, "player", "Joao Cancelo"), { wikidataId: "Q6298063", nameKo: "주앙 칸셀루" }));
check(
  "선수 — 같은 이름의 선수가 서로 다른 한국어 표기로 여럿이면 고르지 않는다(틀린 칸보다 빈 칸)",
  eq(pickEntity([hit("Q6298063", "Joao Pedro"), hit("Q64005114", "João Pedro")], JP, "player", "Joao Pedro"), { wikidataId: null, nameKo: null }),
);
// 동명이인 중 압도적으로 유명한 한 명(브루누 페르난드스)은 고르고, 비슷하면 비운다
const links = (n) => Object.fromEntries(Array.from({ length: n }, (_, i) => [`w${i}`, {}]));
const BF = {
  Q1: { labels: { ko: { value: "브루누 페르난드스" } }, sitelinks: links(60), claims: { P106: [claim("Q937857")] } },
  Q2: { labels: { ko: { value: "브루누 주앙 난딩가 보르즈스 페르난드스" } }, sitelinks: links(8), claims: { P106: [claim("Q937857")] } },
  Q3: { labels: { ko: { value: "다른 페르난드스" } }, sitelinks: links(40), claims: { P106: [claim("Q937857")] } },
};
check("선수 — 동명이인 중 언어판 수가 2배 이상인 한 명은 고른다", eq(pickEntity([hit("Q2", "Bruno Fernandes"), hit("Q1", "Bruno Fernandes")], BF, "player", "Bruno Fernandes"), { wikidataId: "Q1", nameKo: "브루누 페르난드스" }));
check("선수 — 동명이인의 유명도가 비슷하면 비운다", eq(pickEntity([hit("Q1", "Bruno Fernandes"), hit("Q3", "Bruno Fernandes")], BF, "player", "Bruno Fernandes"), { wikidataId: null, nameKo: null }));
{
  let calls = 0;
  const r = await lookupKo("Joao", "player", async () => {
    calls += 1;
    throw new Error("불리면 안 된다");
  });
  check("선수 — 이름 한 토큰(Joao)은 위키데이터를 부르지도 않는다", eq(r, { wikidataId: null, nameKo: null }) && calls === 0);
}
{
  // 선수 출신 감독 — 직업에 "축구 선수"와 "축구 감독"이 함께 붙어 있다(투헬)
  const TT = { Q1: { labels: { ko: { value: "토마스 투헬" } }, claims: { P106: [claim("Q937857"), claim("Q628099")] } } };
  check("선수 — 직업에 축구 감독이 함께 붙은 사람은 선수로 보지 않는다", eq(pickEntity([hit("Q1", "Thomas Tuchel")], TT, "player", "Thomas Tuchel"), { wikidataId: null, nameKo: null }));
}
{
  // 이름이 통째로 같은 은퇴 선수(1969년생) — 칼리아리 유망주 "Alessandro Romano"가 이 사람으로 확인됐다
  const born = (y) => ({ P569: [{ mainsnak: { datavalue: { value: { time: `+${y}-09-30T00:00:00Z` } } } }] });
  const AR = {
    Q1: { labels: {}, claims: { P106: [claim("Q937857")], ...born(1969) } },
    Q2: { labels: { ko: { value: "젊은 로마노" } }, claims: { P106: [claim("Q937857")], ...born(2008) } },
    Q3: { labels: {}, claims: { P106: [claim("Q937857")] } },
  };
  check("선수 — 40세를 넘은 동명이인은 받지 않는다(은퇴 선수)", eq(pickEntity([hit("Q1", "Alessandro Romano")], AR, "player", "Alessandro Romano", 2026), { wikidataId: null, nameKo: null }));
  check("선수 — 같은 이름이라도 나이가 맞는 쪽을 고른다", eq(pickEntity([hit("Q1", "Alessandro Romano"), hit("Q2", "Alessandro Romano")], AR, "player", "Alessandro Romano", 2026), { wikidataId: "Q2", nameKo: "젊은 로마노" }));
  check("선수 — 출생일이 없으면 나이로 거르지 않는다", pickEntity([hit("Q3", "Alessandro Romano")], AR, "player", "Alessandro Romano", 2026).wikidataId === "Q3");
}
{
  // 묶음 조회 — 이름마다 검색 한 번, 후보 항목은 모든 이름의 것을 모아 한 번에 받는다
  const calls = [];
  const SEARCH = {
    "Federico Chiesa": [{ id: "Q3", label: "Federico Chiesa" }],
    Watford: [{ id: "Q1", label: "Watford" }, { id: "Q2", label: "Watford F.C." }],
    "Broken Name": "fail",
    "Nobody Here": [],
  };
  const fakeFetch = (failEntities = false) => async (url) => {
    const q = new URL(url).searchParams;
    calls.push(q.get("action"));
    if (q.get("action") === "wbsearchentities") {
      const r = SEARCH[q.get("search")];
      if (r === "fail") return { ok: false, status: 503 };
      return { ok: true, json: async () => ({ search: r }) };
    }
    if (failEntities) return { ok: false, status: 500 };
    const ids = q.get("ids").split("|");
    return { ok: true, json: async () => ({ entities: Object.fromEntries(ids.filter((id) => ENT[id]).map((id) => [id, ENT[id]])) }) };
  };
  const items = [{ name: "Federico Chiesa", kind: "player" }, { name: "Watford", kind: "club" }, { name: "Broken Name", kind: "player" }, { name: "Nobody Here", kind: "player" }, { name: "Joao", kind: "player" }];
  const { results } = await lookupKoMany(items, fakeFetch());
  check(
    "묶음 조회 — 검색은 이름마다(한 토큰 선수는 빼고), 항목은 한 번에 받아 이름마다 따로 판정한다",
    eq(calls.filter((c) => c === "wbsearchentities").length, 4) && eq(calls.filter((c) => c === "wbgetentities").length, 1) &&
      eq(results.map((r) => (r.ok ? r.value : "실패")), [{ wikidataId: "Q3", nameKo: "페데리코 키에사" }, { wikidataId: "Q2", nameKo: "왓퍼드 FC" }, "실패", { wikidataId: null, nameKo: null }, { wikidataId: null, nameKo: null }]),
    JSON.stringify([calls, results]),
  );
  calls.length = 0;
  const failed = await lookupKoMany(items.slice(0, 2), fakeFetch(true));
  check("묶음 조회 — 항목 묶음이 실패하면 그 묶음에 후보가 든 이름만 실패다(캐시하지 않고 다음 실행이 찾는다)", failed.results.every((r) => !r.ok), JSON.stringify(failed.results));
  {
    // 잠깐의 끊김 — 첫 묶음 요청만 실패하면 한 번 다시 받아 메운다(무관한 이름까지 실패로 남지 않게)
    let entityCalls = 0;
    const flaky = async (url) => {
      const q = new URL(url).searchParams;
      if (q.get("action") === "wbgetentities" && ++entityCalls === 1) return { ok: false, status: 503 };
      return fakeFetch()(url);
    };
    const r = await lookupKoMany(items.slice(0, 2), flaky);
    check("묶음 조회 — 묶음 요청이 한 번 실패해도 다시 받아 이름들이 실패로 남지 않는다", entityCalls === 2 && r.results.every((x) => x.ok), JSON.stringify(r.results));
  }
  {
    // 다시 받기는 호출당 한 번 — 장애 중이면 묶음마다 두 번씩 기다리지 않는다
    let entityCalls = 0;
    const down = async (url) => {
      const q = new URL(url).searchParams;
      if (q.get("action") === "wbgetentities") { entityCalls += 1; return { ok: false, status: 503 }; }
      return fakeFetch()(url);
    };
    await lookupKoMany(items.slice(0, 2), down);
    check("묶음 조회 — 장애 중의 다시 받기는 호출당 한 번뿐이다", entityCalls === 2, String(entityCalls));
  }

  // 현 소속 — 선수 항목과 소속팀 항목을 각각 한 번에. 이미 받은 선수 항목은 다시 받지 않는다
  const p54 = (id) => ({ mainsnak: { datavalue: { value: { id } } }, qualifiers: {} });
  const PLAYERS = { Q10: { claims: { P54: [p54("Q2")] } }, Q11: { claims: { P54: [p54("Q2"), p54("Q1")] } }, Q13: { claims: { P54: [p54("Q2")] }, sitelinks: { enwiki: { title: "Moved Player" } } }, Q14: { claims: { P54: [p54("Q2")] }, sitelinks: { enwiki: { title: "Free Agent" } } }, Q15: { claims: { P54: [p54("Q2")] }, sitelinks: { enwiki: { title: "Broken Page" } } } };
  const TEAMS = { Q1: ENT.Q1, Q2: { ...ENT.Q2, labels: { ...ENT.Q2.labels, en: { value: "Watford F.C." } } }, Q5: { labels: { en: { value: "S.S.C. Napoli" } }, claims: { P31: [claim("Q476028")] } } };
  const box = (body) => `{{Infobox football biography\n${body}\n}}`;
  const PAGES = { "Moved Player": box("| years1 = 2020–2024\n| clubs1 = [[Watford F.C.|Watford]]\n| years2 = 2024–\n| clubs2 = [[SSC Napoli|Napoli]]"), "Free Agent": box("| years1 = 2020–2026\n| clubs1 = [[Watford F.C.|Watford]]") };
  const asked = [];
  const clubFetch = async (url) => {
    const u = new URL(url);
    const q = u.searchParams;
    const json = (v) => ({ ok: true, json: async () => v });
    if (u.host === "en.wikipedia.org") {
      const titles = q.get("titles").split("|");
      asked.push(`${q.get("prop")}:${titles.join("|")}`);
      if (titles.includes("Broken Page")) return { ok: false, status: 503 };
      if (q.get("prop") === "pageprops") return json({ query: { pages: titles.map((title) => ({ title, pageprops: { wikibase_item: "Q5" } })) } });
      return json({ query: { pages: titles.map((title) => ({ title, revisions: [{ slots: { main: { content: PAGES[title] } } }] })) } });
    }
    asked.push(q.get("ids"));
    const src = q.get("props").startsWith("claims") ? PLAYERS : TEAMS;
    return json({ entities: Object.fromEntries(q.get("ids").split("|").filter((id) => src[id]).map((id) => [id, src[id]])) });
  };
  const clubs = await currentClubsOf(["Q10", "Q11", "Q12"], clubFetch, { known: { Q12: { claims: {} } } });
  check(
    "현 소속 묶음 — 선수 한 번 · 소속팀 한 번, 이미 받은 선수(Q12)는 다시 받지 않는다",
    eq(asked, ["Q10|Q11", "Q2|Q1"]) && clubs.get("Q10").club?.wikidataId === "Q2" && clubs.get("Q11").club?.wikidataId === "Q2" && clubs.get("Q12").ok && clubs.get("Q12").club === null,
    JSON.stringify([asked, [...clubs]]),
  );
  asked.length = 0;
  const moved = await currentClubsOf(["Q13", "Q14"], clubFetch);
  check(
    "현 소속 — 정보상자가 위키데이터의 소속 기록(옮긴 뒤에도 열려 있는 옛 구단)을 이기고, 열린 칸이 없으면 소속이 없는 것이다",
    moved.get("Q13").club?.nameEn === "S.S.C. Napoli" && eq(moved.get("Q13").former, ["Watford F.C."]) && moved.get("Q13").since === 2024 && moved.get("Q14").ok && moved.get("Q14").club === null,
    JSON.stringify([...moved]),
  );
  check("현 소속 — 정보상자를 받지 못한 선수는 실패다(옛 소속이 든 소속 기록으로 넘어가지 않는다)", (await currentClubsOf(["Q15"], clubFetch)).get("Q15").ok === false);
}
check("normalizeName — 악센트·대소문자·기호를 접는다", normalizeName("João  Pedro-") === normalizeName("joao pedro"));
check("normalizeName — NFD로 분해되지 않는 글자도 접는다(보도 Hojbjerg · 후보 표기 Højbjerg)", normalizeName("Pierre-Emile Højbjerg") === normalizeName("Pierre-Emile Hojbjerg"));
check("koLabel — 한글이 있어야 한다", koLabel(ENT.Q3) === "페데리코 키에사" && koLabel(ENT.Q4) === null);

// ── 구단 약칭 ──────────────────────────────────────────────────────────
check("약칭 — 뒤 FC를 걷는다", shortClubName("왓퍼드 FC") === "왓퍼드");
check("약칭 — 뒤 CF", shortClubName("인터 마이애미 CF") === "인터 마이애미");
check("약칭 — 앞 VfL", shortClubName("VfL 볼프스부르크") === "볼프스부르크");
check("약칭 — 걷을 게 없으면 그대로", shortClubName("리버풀") === "리버풀");
check("약칭 — 다 걷어 비면 원래 이름", shortClubName("FC") === "FC");
check("요약용 짧은 이름 — 뒤 AFC·JK·FC를 걷는다", shortKoClubName("헐 시티 AFC") === "헐 시티" && shortKoClubName("베식타시 JK") === "베식타시" && shortKoClubName("알파이하 FC") === "알파이하");
check("요약용 짧은 이름 — 앞 SK, 앞뒤 둘 다, S.p.A.", shortKoClubName("SK 슈투름 그라츠") === "슈투름 그라츠" && shortKoClubName("FC 바젤 1893 AG") === "바젤 1893 AG" && shortKoClubName("AC 몬차 S.p.A.") === "몬차");
check("요약용 짧은 이름 — 프리셋 구단은 프리셋 약칭(파리 FC는 파리가 되지 않는다)", shortKoClubName("파리 FC") === "파리 FC" && shortKoClubName("AC 밀란") === "밀란" && shortKoClubName("함부르크 SV") === "함부르크");
check("요약용 짧은 이름 — 걷을 게 없으면 그대로, 다 걷어 비면 원래 이름", shortKoClubName("리버풀") === "리버풀" && shortKoClubName("FC") === "FC");
check("다수결 — 많은 쪽, 공백 차이는 같은 표기", eq(pickConsensusKo(["주앙 고메스", "조앙 고메스", "주앙고메스"], null), { ko: "주앙 고메스", split: false, variants: 2 }));
check("다수결 — 동률이면 참고값과 같은 쪽", eq(pickConsensusKo(["곤살루 이나시우", "곤살로 이나시오"], "곤살루 이나시우"), { ko: "곤살루 이나시우", split: false, variants: 2 }));
check("다수결 — 동률이고 참고값도 없으면 고르지 않는다", eq(pickConsensusKo(["마누 코네", "마뉴 코네"], "에마누엘 코네"), { ko: null, split: true, variants: 2 }));
check("다수결 — 하나뿐이면 그것, 비면 null", eq(pickConsensusKo(["코디 각포"], null), { ko: "코디 각포", split: false, variants: 1 }) && eq(pickConsensusKo([], null), { ko: null, split: false, variants: 0 }));

// ── 우선순위: 사람 > 캐시 ─────────────────────────────────────────────────
const NOW = Date.parse("2026-09-25T00:00:00Z");
const fresh = "2026-09-20T00:00:00Z";
const stale = new Date(NOW - RECHECK_MS - 1).toISOString();
const book = createNameBook({
  players: { "david alaba": { ko: "다비드 알라바", position: "CB" } },
  clubs: { Watford: "왓퍼드" },
  cache: [
    { kind: "player", key: "david alaba", name_ko: "다비트 알라바", checked_at: fresh },
    { kind: "player", key: "federico chiesa", name_ko: "페데리코 키에사", checked_at: fresh },
    { kind: "player", key: "andria bartishvili", name_ko: null, checked_at: fresh },
    { kind: "player", key: "isaac konde", name_ko: null, checked_at: stale },
    { kind: "club", key: "Watford", name_ko: "왓퍼드 FC", checked_at: fresh },
    { kind: "club", key: "Wolfsburg", name_ko: "VfL 볼프스부르크", checked_at: fresh },
  ],
});
check("사람이 고친 선수 표기가 캐시를 이긴다(다비트 → 다비드)", book.playerKo("david alaba") === "다비드 알라바");
check("사람 사전에 없으면 캐시", book.playerKo("federico chiesa") === "페데리코 키에사");
check("캐시에 '없음'이면 null(영문 그대로)", book.playerKo("andria bartishvili") === null);
check("사람이 고친 구단 표기가 캐시를 이긴다", eq(book.club("Watford"), { name: "왓퍼드", short: "왓퍼드" }));
check("구단 캐시 — 약칭은 앞 VfL을 걷는다", eq(book.club("Wolfsburg"), { name: "VfL 볼프스부르크", short: "볼프스부르크" }));
check("5대 리그는 프리셋이 이긴다(엠블럼·리그와 한 쌍)", eq(book.club("Arsenal"), { name: "아스날", short: "아스날" }));
check("사전 어디에도 없으면 null", book.club("Kolkheti 1913") === null);

// ── 무엇을 찾을까 ────────────────────────────────────────────────────────
check("사람 사전에 있으면 찾지 않는다", !book.needsLookup("player", "david alaba", NOW));
check("캐시에 있으면 찾지 않는다", !book.needsLookup("player", "federico chiesa", NOW));
check("최근에 못 찾은 이름은 다시 찾지 않는다(매시간 검색하지 않게)", !book.needsLookup("player", "andria bartishvili", NOW));
check("못 찾은 지 30일이 지나면 다시 찾는다", book.needsLookup("player", "isaac konde", NOW));
check("처음 보는 이름은 찾는다", book.needsLookup("player", "john doe", NOW));
check("프리셋 구단은 찾지 않는다", !book.needsLookup("club", "Arsenal", NOW));
const need = missingNames([
  { player: "John Doe", playerKey: "john doe", fromCanonical: "Kolkheti 1913", toCanonical: "Arsenal" },
  { player: "John Doe", playerKey: "john doe", fromCanonical: "Kolkheti 1913", toCanonical: null },
], book, NOW);
check("딜의 선수·구단 중 빠진 것만, 중복 없이",
  eq(need, [{ kind: "player", key: "john doe", name: "John Doe" }, { kind: "club", key: "Kolkheti 1913", name: "Kolkheti 1913" }]), JSON.stringify(need));

// ── 현 소속 구단(P54) — 종료일 없는 축구 클럽 중 시작이 가장 늦은 것 ────────────────────
const team = (id, en, ko, p31 = "Q476028") => ({ labels: { en: { value: en }, ko: { value: ko } }, claims: { P31: [claim(p31)] } });
const p54 = (id, { start, end, rank, loan } = {}) => ({
  rank: rank ?? "normal",
  mainsnak: { datavalue: { value: { id } } },
  qualifiers: {
    ...(start ? { P580: [{ datavalue: { value: { time: start } } }] } : {}),
    ...(end === undefined ? {} : { P582: [end ? { datavalue: { value: { time: end } } } : {}] }),
    // 취득 방식(P1642) = 임대(Q2914547)
    ...(loan ? { P1642: [{ datavalue: { value: { id: "Q2914547" } } }] } : {}),
  },
});
const TEAMS = { Q10: team("Q10", "Tottenham Hotspur F.C.", "토트넘 홋스퍼 FC"), Q11: team("Q11", "FC Bayern Munich", "FC 바이에른 뮌헨"), Q12: team("Q12", "England national football team", "잉글랜드 축구 국가대표팀", "Q6979593"), Q13: team("Q13", "Loan Town", "론 타운") };
const kane = { claims: { P54: [p54("Q10", { start: "+2009-01-01T00:00:00Z", end: "+2023-08-12T00:00:00Z" }), p54("Q11", { start: "+2023-08-12T00:00:00Z" }), p54("Q12", { start: "+2015-03-27T00:00:00Z" })] } };
check("현 소속 — 종료된 소속·국가대표팀을 빼고 남은 클럽", eq(pickCurrentClub(kane, TEAMS), { wikidataId: "Q11", nameEn: "FC Bayern Munich", nameKo: "FC 바이에른 뮌헨", owner: null }));
{
  // 가르나초형 — 임대 한정자가 붙은 현 소속(빌라 자리) + 종료일 없는 다른 클럽(첼시 자리) + 국가대표팀
  const onLoan = { claims: { P54: [p54("Q11", { start: "+2025-08-30T00:00:00Z" }), p54("Q12", { start: "+2023-01-01T00:00:00Z" }), p54("Q13", { start: "+2026-07-23T00:00:00Z", rank: "preferred", loan: true })] } };
  const r = pickCurrentClub(onLoan, TEAMS);
  check("보유 구단 — 현 소속에 임대 한정자가 있으면 열린 다른 클럽이 보유 구단이다(국가대표팀은 빼고)", r?.wikidataId === "Q13" && r?.owner?.wikidataId === "Q11", JSON.stringify(r));
  check("보유 구단 — 임대 한정자가 없으면 보유 구단을 짐작하지 않는다", pickCurrentClub({ claims: { P54: [p54("Q11", { start: "+2023-08-12T00:00:00Z" }), p54("Q13", { start: "+2026-01-10T00:00:00Z" })] } }, TEAMS)?.owner === null);
  // 종료일이 빠진 옛 소속 기록이 남아 보유 구단 후보가 둘이다 — 시작일 없는 진짜 보유 구단 대신 옛 구단을 뽑지 않는다
  check("보유 구단 — 열린 다른 클럽이 둘 이상이면 짐작하지 않는다", pickCurrentClub({ claims: { P54: [p54("Q10", { start: "+2020-01-01T00:00:00Z" }), p54("Q11", {}), p54("Q13", { start: "+2026-07-23T00:00:00Z", loan: true })] } }, TEAMS)?.owner === null);
  check("보유 구단 — 임대 기록뿐이고 열린 다른 클럽이 없으면 null", pickCurrentClub({ claims: { P54: [p54("Q13", { start: "+2026-07-23T00:00:00Z", loan: true })] } }, TEAMS)?.owner === null);
}
check("현 소속 — 임대 중이면 시작이 더 늦은 임대 구단", pickCurrentClub({ claims: { P54: [p54("Q11", { start: "+2023-08-12T00:00:00Z" }), p54("Q13", { start: "+2026-01-10T00:00:00Z" })] } }, TEAMS)?.wikidataId === "Q13");
check("현 소속 — 값 없는 종료일(somevalue)도 끝난 소속이다", pickCurrentClub({ claims: { P54: [p54("Q11", { start: "+2023-08-12T00:00:00Z", end: null })] } }, TEAMS) === null);
check("현 소속 — 종료일 없는 클럽이 하나도 없으면 null(지어내지 않는다)", pickCurrentClub({ claims: { P54: [p54("Q10", { end: "+2023-08-12T00:00:00Z" })] } }, TEAMS) === null && pickCurrentClub({ claims: {} }, TEAMS) === null);
check("현 소속 — 우선 순위(preferred)가 시작일보다 먼저다", pickCurrentClub({ claims: { P54: [p54("Q11", { start: "+2020-01-01T00:00:00Z", rank: "preferred" }), p54("Q13", { start: "+2026-01-10T00:00:00Z" })] } }, TEAMS)?.wikidataId === "Q11");
{
  const page = (body) => `{{short description|Footballer}}\n{{Infobox football biography\n| name = X\n${body}\n}}`;
  const loaned = parseInfobox(page("| youth_years1 = 2015–\n| youth_clubs1 = [[Old Academy]]\n| years1 = 2023–\n| clubs1 = [[Chelsea F.C.|Chelsea]]<ref>[[Daily Mail]]</ref>\n| years2 = 2025–2026\n| clubs2 = → [[Arsenal F.C.|Arsenal]] (loan)\n| years3 = 2026–\n| clubs3 = → [[Aston Villa F.C.|Aston Villa]] (loan)\n| nationalyears1 = 2024–\n| nationalteam1 = [[Argentina national football team|Argentina]]"));
  check("정보상자 — 임대 중이면 임대 구단과 보유 구단을 가르고, 끝난 임대는 옛 소속이다(유스·국가대표 칸은 보지 않는다)", eq(loaned, { current: "Aston Villa F.C.", owner: "Chelsea F.C.", since: 2026, former: ["Arsenal F.C."], open: ["Chelsea F.C.", "Aston Villa F.C."], borrowed: [{ page: "Arsenal F.C.", end: 2026 }] }), JSON.stringify(loaned));
  check("정보상자 — 한 줄에 여러 칸을 적은 문서와 `present`·`&ndash;`도 읽는다", eq(parseInfobox(page("| years1 = 2012–2019 | clubs1 = [[Real Sociedad|Sociedad]] | caps1 = 3\n| years2 = 2019&ndash; | clubs2 = [[Atlético Madrid]]")), { current: "Atlético Madrid", owner: null, since: 2019, former: ["Real Sociedad"], open: ["Atlético Madrid"], borrowed: [] }) && parseInfobox(page("| years1 = 2021–present\n| clubs1 = [[SSC Napoli]]"))?.current === "SSC Napoli");
  {
    const box = (...cells) => { const b = parseInfobox(page(cells.map(([y, c], i) => `| years${i + 1} = ${y}\n| clubs${i + 1} = ${c}`).join("\n")), 2026); return [b?.current ?? null, b?.owner ?? null].join(); };
    const ARS = "[[Arsenal F.C.|Arsenal]]", WH = "[[West Ham United F.C.|West Ham]]", STR = "→ [[RC Strasbourg Alsace|Strasbourg]] (loan)";
    check("정보상자 — ⚠ 닫힌 연도 뒤의 각주를 '끝나지 않았다'로 읽지 않는다", box(["2015–2019{{efn|a note {{cite web|x}}}}", WH], ["2019–2026", ARS]) === "," && box(["2017–2018{{efn|x}}", `→ ${WH} (loan)`], ["2023–", ARS]) === "Arsenal F.C.,");
    check("정보상자 — ⚠ 아직 시작하지 않은 이적은 지금 소속이 아니다", box(["2020–", "[[Chelsea F.C.]]"], ["2027–", "[[Real Madrid CF]]"]) === "Chelsea F.C.,");
    check("정보상자 — ⚠ 닫는 것을 잊은 임대 뒤에 새 구단이 열려 있으면 새 구단이다", box(["2025–", STR], ["2026–", ARS]) === "Arsenal F.C.,");
    check("정보상자 — ⚠ 2군 칸이 함께 열려 있어도 소속은 1군이다", box(["2026–", "[[FC Bayern Munich|Bayern]]"], ["2026–", "[[FC Bayern Munich II|Bayern II]]"]) === "FC Bayern Munich,");
    check("정보상자 — 줄표·빈칸의 여러 표기와 감싸는 틀을 읽는다", ["2023–&nbsp;", "2023&#8211;", "2023−", "2023{{ndash}}", "{{nowrap|2023–}}"].every((y) => box([y, ARS]) === "Arsenal F.C.,") && box(["2020–", ARS], ["2026–", "{{nowrap|→ {{flagicon|FRA}} [[RC Strasbourg Alsace|Strasbourg]] (loan)}}"]) === "RC Strasbourg Alsace,Arsenal F.C.");
    check("정보상자 — 링크 없이 적은 무소속은 구단이 아니다", box(["2020–2026", ARS], ["2026–", "Free agent"]) === ",");
    check("구단 레이블 — ⚠ 2군·다른 나라의 동명 구단은 1군이 아니다", ["Jong Ajax", "Juventus Next Gen", "Milan Futuro", "Villarreal CF B", "Valencia CF Mestalla", "Sevilla Atlético", "Liverpool Fútbol Club", "Liverpool F.C. (Montevideo)", "Al Ahli SC (Doha)", "Estudiantes de Mérida"].every((l) => clubFromWikidataLabel(l) === l) && clubFromWikidataLabel("Arsenal F.C.") === "Arsenal" && clubFromWikidataLabel("Willem II") === "Willem II" && clubFromWikidataLabel("Estudiantes de La Plata") === "Estudiantes");
  }
  check("정보상자 — 열린 칸이 없으면 소속이 없고, 축구 정보상자나 경력 칸이 없으면 모른다(null)", parseInfobox(page("| years1 = 2020–2026\n| clubs1 = [[Watford F.C.]]"))?.current === null && parseInfobox(page("| youth_years1 = 2020–\n| youth_clubs1 = [[Watford F.C.]]")) === null && parseInfobox("{{Infobox politician}}") === null);
}
check("정규명 — 위키데이터 레이블이 구단 사전 별칭으로 풀리면 정규명, 아니면 레이블 그대로", clubFromWikidataLabel("FC Bayern Munich") === "Bayern Munich" && clubFromWikidataLabel("Kolkheti 1913") === "Kolkheti 1913");
const clubBook = createNameBook({ cache: [
  { kind: "player_club", key: "harry kane", name_en: "Bayern Munich", name_ko: null, wikidata_id: "Q11", checked_at: new Date(NOW - 86_400_000).toISOString() },
  { kind: "player_club", key: "finn jeltsch", name_en: "Finn Jeltsch", name_ko: null, wikidata_id: null, checked_at: new Date(NOW - 86_400_000).toISOString() },
  { kind: "player_club", key: "old man", name_en: "Old Club", name_ko: null, wikidata_id: "Q99", checked_at: new Date(NOW - CLUB_RECHECK_MS - 1).toISOString() },
  { kind: "player_owner_club", key: "harry kane", name_en: "Harry Kane", name_ko: null, wikidata_id: null, checked_at: new Date(NOW - 86_400_000).toISOString() },
  // 보유 구단 행이 생기기 전에 찾은 현 소속 — 그 행을 채우러 한 번 다시 본다
  { kind: "player_club", key: "jamie gittens", name_en: "Chelsea", name_ko: null, wikidata_id: "Q9616", checked_at: new Date(NOW - 86_400_000).toISOString() },
] });
check("사전 — 현 소속은 찾은 행만 값이고, 못 찾은 행·없는 행은 null", clubBook.currentClub("harry kane") === "Bayern Munich" && clubBook.currentClub("finn jeltsch") === null && clubBook.currentClub("nobody") === null);
check("사전 — 조회 대상: 없는 행·재확인 주기가 지난 행(찾았어도 소속은 바뀐다), 최근 행은 아니다", clubBook.needsClubLookup("nobody", NOW) && clubBook.needsClubLookup("old man", NOW) && !clubBook.needsClubLookup("harry kane", NOW) && !clubBook.needsClubLookup("finn jeltsch", NOW));
check("사전 — 현 소속은 찾았는데 보유 구단 행이 없으면(그 행이 생기기 전의 조회) 다시 본다", clubBook.needsClubLookup("jamie gittens", NOW));

// ── 표기의 기준은 팬들이 쓰는 표기다 — 사람 사전 → 판정자의 통용 표기 → 위키데이터 레이블 ──
{
  const cache = [
    { kind: "player", key: "cody gakpo", name_en: "Cody Gakpo", name_ko: "코디 가크포", wikidata_id: "Q1", source: "wikidata", checked_at: "2026-09-01T00:00:00Z" },
    { kind: "player", key: "isaac konde", name_en: "Isaac Konde", name_ko: "아이작 콘데", wikidata_id: null, source: "llm", checked_at: "1970-01-01T00:00:00.000Z" },
    { kind: "player", key: "bernardo silva", name_en: "Bernardo Silva", name_ko: "베르나르두 실바", wikidata_id: "Q2", source: "wikidata", checked_at: "2026-09-01T00:00:00Z" },
    { kind: "player", key: "thiago silva", name_en: "Thiago Silva", name_ko: null, wikidata_id: "Q3", source: "wikidata", checked_at: "2026-09-01T00:00:00Z" },
  ];
  const book = createNameBook({ players: { "erling haaland": { ko: "엘링 홀란드" } }, cache });
  check("표기 — 믿는 표기는 사람 사전과 통용 표기뿐이다(위키데이터 레이블은 판정자에게 넘기지 않는다)", book.playerKoTrusted("erling haaland") === "엘링 홀란드" && book.playerKoTrusted("isaac konde") === "아이작 콘데" && book.playerKoTrusted("cody gakpo") === null && book.playerKo("cody gakpo") === "코디 가크포");
  check("참고값 — 위키데이터 레이블만 있을 때 그 값, 사람 사전·통용 표기가 있거나 레이블이 없으면 null", book.playerKoReference("cody gakpo") === "코디 가크포" && book.playerKoReference("erling haaland") === null && book.playerKoReference("isaac konde") === null && book.playerKoReference("thiago silva") === null && book.playerKoReference("nobody") === null);
  check("성으로 찾기 — 아는 선수(사전 · 확인된 캐시) 중 그 성을 가진 선수", eq(book.playersBySurname("haaland"), [{ key: "erling haaland", name: "Erling Haaland" }]) && book.playersBySurname("silva").length === 2 && book.playersBySurname("konde").length === 0);

  check("요약 표기 — 전체 이름과 성 부분을 함께 바꾼다", renameInSummary("리버풀의 판 데이크가 떠난다. 버질 판 데이크는", "버질 판 데이크", "버질 반 다이크") === "리버풀의 반 다이크가 떠난다. 버질 반 다이크는");
  check("요약 표기 — 받침이 달라지면 조사를 맞추고, 이미 바뀐 글자를 또 늘리지 않는다", renameInSummary("엘링 홀란과 홀란드, 홀란은", "엘링 홀란", "엘링 홀란드") === "엘링 홀란드와 홀란드, 홀란드는");
  check("요약 표기 — 조사 뒤에 조사가 더 붙어도 받침을 맞춘다(홀란과의 → 홀란드와의)", renameInSummary("맨시티는 엘링 홀란과의 재계약, 홀란과도 논의", "엘링 홀란", "엘링 홀란드") === "맨시티는 엘링 홀란드와의 재계약, 홀란드와도 논의", renameInSummary("맨시티는 엘링 홀란과의 재계약, 홀란과도 논의", "엘링 홀란", "엘링 홀란드"));
  check("요약 표기 — 새 이름이 옛 이름을 품어도 두 번 바꾸지 않는다(마누 코네 → 에마누엘 마누 코네)", renameInSummary("마누 코네가 떠난다. 코네는 로마행, 에마누엘 마누 코네", "마누 코네", "에마누엘 마누 코네") === "에마누엘 마누 코네가 떠난다. 마누 코네는 로마행, 에마누엘 마누 코네", renameInSummary("마누 코네가 떠난다. 코네는 로마행, 에마누엘 마누 코네", "마누 코네", "에마누엘 마누 코네"));
  check("요약 표기 — 두 글자 성은 낱말 경계에서만 바꾼다(네투어 ≠ 네투)", renameInSummary("페드루 네투가 독일 네투어 매체에 말했다. 네투의 이적", "페드루 네투", "페드루 네토") === "페드루 네토가 독일 네투어 매체에 말했다. 네토의 이적", renameInSummary("페드루 네투가 독일 네투어 매체에 말했다. 네투의 이적", "페드루 네투", "페드루 네토"));
  check("요약 표기 — 가크포를 → 각포를", renameInSummary("코디 가크포의 이적, 가크포를 원한다", "코디 가크포", "코디 각포") === "코디 각포의 이적, 각포를 원한다");

  // 쓰기 흐름 — 가짜 DB(쓴 것을 모은다)
  const fake = (summaries = []) => {
    const log = { upserts: [], updates: [] };
    const news = { select: () => news, eq: () => news, not: async () => ({ data: summaries, error: null }), update: (v) => ({ eq: async (_c, id) => { log.updates.push({ table: "transfer_news", id, ...v }); return { error: null }; } }) };
    const names = { upsert: async (rows) => { log.upserts.push(...rows); return { error: null }; }, update: (v) => ({ eq: () => ({ eq: async (_c, key) => { log.updates.push({ table: "transfer_name_ko", key, ...v }); return { error: null }; } }) }) };
    return { log, from: (t) => (t === "transfer_news" ? news : names) };
  };
  const db1 = fake([{ id: 7, summary_ko: "코디 가크포의 이적이 무산됐다." }]);
  const wrote = await cacheLlmNames(db1, [{ key: "cody gakpo", name: "Cody Gakpo", ko: "코디 각포" }, { key: "erling haaland", name: "Erling Haaland", ko: "엘링 홀란" }, { key: "isaac konde", name: "Isaac Konde", ko: "이삭 콘데" }], book);
  check("통용 표기 — 위키데이터 레이블을 덮고 항목 id는 남긴다(사람 사전·앞선 통용 표기는 건드리지 않는다)", wrote.written === 1 && eq(db1.log.upserts.map((r) => [r.key, r.name_ko, r.wikidata_id, r.source]), [["cody gakpo", "코디 각포", "Q1", "llm"]]), JSON.stringify(db1.log.upserts));
  check("통용 표기 — 레이블을 덮으면 이미 쓴 요약도 바꾼다", eq(db1.log.updates, [{ table: "transfer_news", id: 7, summary_ko: "코디 각포의 이적이 무산됐다." }]), JSON.stringify(db1.log.updates));

  check("통용 표기 — 새로 쓴 표기를 참고값(위키데이터 레이블)과 함께 돌려준다", eq(wrote.added, [{ key: "cody gakpo", ko: "코디 각포", reference: "코디 가크포" }]), JSON.stringify(wrote.added));
  check("통용 표기 — 로그 한 줄", formatNewNameLog(wrote.added[0]) === "신규 통용 표기: cody gakpo = 코디 각포 (위키데이터: 코디 가크포)" && formatNewNameLog({ key: "x", ko: "엑스", reference: null }) === "신규 통용 표기: x = 엑스 (위키데이터: 없음)");

  // 한 실행에서 같은 선수에게 표기가 여럿 — 먼저 온 값이 아니라 다수결
  const db4 = fake();
  const many = await cacheLlmNames(db4, [
    { key: "joao gomes", name: "Joao Gomes", ko: "조앙 고메스" }, { key: "joao gomes", name: "Joao Gomes", ko: "주앙 고메스" }, { key: "joao gomes", name: "Joao Gomes", ko: "주앙 고메스" },
    { key: "manu kone", name: "Manu Kone", ko: "마누 코네" }, { key: "manu kone", name: "Manu Kone", ko: "마뉴 코네" },
  ], book);
  check("통용 표기 — 같은 선수의 여러 표기는 다수결로 한 행만 쓰고, 동률로 갈리면 쓰지 않는다", eq(db4.log.upserts.map((r) => [r.key, r.name_ko]), [["joao gomes", "주앙 고메스"]]) && eq(many.split, [{ key: "manu kone", candidates: ["마누 코네", "마뉴 코네"] }]), JSON.stringify([db4.log.upserts, many.split]));

  const db2 = fake();
  const found = async () => ({ ok: true, json: async () => ({}) });
  await lookupAndCache(db2, [{ kind: "player", key: "isaac konde", name: "Isaac Konde" }], { book, fetchImpl: found }).catch(() => null);
  check("조회 — 통용 표기가 있는 행은 위키데이터가 표기를 덮지 않는다", db2.log.upserts.every((r) => r.key !== "isaac konde" || (r.name_ko === "아이작 콘데" && r.source === "llm")), JSON.stringify(db2.log.upserts));

  // 사람 사전에만 있고 항목이 없는 선수 — 항목 없는 표기 하나를 DB 제약이 거부하면 같은 묶음의 이름이 모두 저장되지 않는다
  const dbNone = fake();
  const dictBook = createNameBook({ players: { "nobody known": { ko: "노바디 노운" } }, clubs: {}, cache: [] });
  const none = async () => ({ ok: true, status: 200, json: async () => ({ search: [], query: { search: [] }, entities: {} }) });
  const missed = await lookupAndCache(dbNone, [{ kind: "player", key: "nobody known", name: "Nobody Known" }], { book: dictBook, fetchImpl: none });
  check("조회 — ⚠ 항목을 못 찾은 선수는 사전 표기를 싣지 않는다(제약이 묶음째 거부한다)", missed.notFound === 1 && eq(dbNone.log.upserts.map((r) => [r.key, r.name_ko, r.wikidata_id]), [["nobody known", null, null]]), JSON.stringify([missed, dbNone.log.upserts]));

  const db3 = fake([{ id: 9, summary_ko: "리버풀이 가크포를 판다." }]);
  const sync = await syncDictionaryNames(db3, book, { "cody gakpo": { ko: "코디 각포" }, "erling haaland": { ko: "엘링 홀란드" } });
  check("사전 맞춤 — 사람 사전과 다른 캐시 표기를 사전 표기로 고치고 요약도 바꾼다(요약이 먼저, 캐시에 없는 선수는 대상이 아니다)", sync.synced === 1 && sync.summariesFixed === 1 && eq(db3.log.updates, [{ table: "transfer_news", id: 9, summary_ko: "리버풀이 각포를 판다." }, { table: "transfer_name_ko", key: "cody gakpo", name_ko: "코디 각포" }]) && eq(sync.written, [{ key: "cody gakpo", name_ko: "코디 각포" }]) && sync.warnings.length === 0, JSON.stringify([sync, db3.log.updates]));

  // 요약을 못 고치면 캐시를 두고 경고한다 — 캐시를 먼저 고치면 그 선수는 다시 대상이 되지 않아 옛 표기의 요약이 영구히 남는다
  const db5 = fake([{ id: 11, summary_ko: "리버풀이 가크포를 판다." }]);
  db5.from = ((orig) => (t) => {
    const q = orig(t);
    return t === "transfer_news" ? { ...q, update: () => ({ eq: async () => ({ error: { message: "쓰기 거부" } }) }) } : q;
  })(db5.from);
  const sync2 = await syncDictionaryNames(db5, book, { "cody gakpo": { ko: "코디 각포" } });
  check("사전 맞춤 — 요약 고치기가 실패하면 캐시를 그대로 두고(다음 실행이 다시 맞춘다) 경고를 남긴다", sync2.synced === 0 && db5.log.updates.length === 0 && sync2.warnings.some((w) => w.includes("쓰기 거부")) && sync2.warnings.some((w) => w.includes("보류")), JSON.stringify([sync2, db5.log.updates]));

  // 조회 결과를 덧입힌다 — 표를 다시 읽지 않는다
  const merged = overlayNameRows([{ kind: "player", key: "a b", name_ko: "에이 비", wikidata_id: "Q1", source: "wikidata", checked_at: fresh }], [{ kind: "player", key: "a b", name_ko: "에이비" }, { kind: "club", key: "X", name_ko: null, wikidata_id: null, checked_at: fresh }]);
  check("덧입히기 — 같은 키는 준 컬럼만 덮고 새 키는 더한다", eq(merged, [{ kind: "player", key: "a b", name_ko: "에이비", wikidata_id: "Q1", source: "wikidata", checked_at: fresh }, { kind: "club", key: "X", name_ko: null, wikidata_id: null, checked_at: fresh }]), JSON.stringify(merged));
}

{
  // 현 소속 캐시 — 이름으로 먼저 찾은 선수의 항목은 다시 받지 않고, 같은 사전 밖 구단은 한 행만 쓴다(한 upsert에 같은 키가 둘이면 거부된다)
  const claim = (id) => ({ mainsnak: { datavalue: { value: { id } } } });
  const E = {
    Q20: { labels: { ko: { value: "아무개 선수" } }, claims: { P106: [claim("Q937857")], P54: [{ mainsnak: { datavalue: { value: { id: "Q30" } } }, qualifiers: {} }] } },
    Q21: { claims: { P54: [{ mainsnak: { datavalue: { value: { id: "Q30" } } }, qualifiers: {} }] } },
    Q30: { labels: { en: { value: "Kolkheti 1913" }, ko: { value: "콜헤티 1913" } }, claims: { P31: [claim("Q476028")] } },
  };
  const seen = [];
  const f = async (url) => {
    const q = new URL(url).searchParams;
    seen.push(`${q.get("action")}:${q.get("ids") ?? q.get("search")}`);
    if (q.get("action") === "wbsearchentities") return { ok: true, json: async () => ({ search: q.get("search") === "Amu Gae" ? [{ id: "Q20", label: "Amu Gae" }] : [] }) };
    return { ok: true, json: async () => ({ entities: Object.fromEntries(q.get("ids").split("|").filter((id) => E[id]).map((id) => [id, E[id]])) }) };
  };
  const upserts = [];
  const db = { from: () => ({ upsert: async (rows) => { upserts.push(...rows); return { error: null }; } }) };
  const r = await lookupCurrentClubs(db, [{ playerKey: "amu gae", player: "Amu Gae", wikidataId: null }, { playerKey: "dul gae", player: "Dul Gae", wikidataId: "Q21" }], { fetchImpl: f });
  check(
    "현 소속 캐시 — 이름은 저장된 항목이 있어도 찾는다(같은 이름의 다른 선수 확인) · 선수 항목은 한 번씩 · 구단 행은 한 번",
    eq(seen, ["wbsearchentities:Amu Gae", "wbsearchentities:Dul Gae", "wbgetentities:Q20", "wbgetentities:Q21", "wbgetentities:Q30"]) && r.found === 2 && upserts.filter((x) => x.kind === "club").length === 1 && eq(r.written, upserts),
    JSON.stringify([seen, upserts, r]),
  );
  check("현 소속 캐시 — 임대 중이 아닌 선수는 보유 구단 행을 비운다(옛 보유 구단이 남지 않게)", upserts.filter((x) => x.kind === "player_owner_club").length === 2 && upserts.filter((x) => x.kind === "player_owner_club").every((x) => x.wikidata_id === null), JSON.stringify(upserts));
}
{
  // 임대 중인 선수 — 현 소속(임대 구단)과 보유 구단을 함께 쓴다
  const claim = (id) => ({ mainsnak: { datavalue: { value: { id } } } });
  const loanQ = { P1642: [{ datavalue: { value: { id: "Q2914547" } } }], P580: [{ datavalue: { value: { time: "+2026-07-23T00:00:00Z" } } }] };
  const E = {
    Q40: { claims: { P54: [{ mainsnak: { datavalue: { value: { id: "Q9616" } } }, qualifiers: { P580: [{ datavalue: { value: { time: "+2025-08-30T00:00:00Z" } } }] } }, { rank: "preferred", mainsnak: { datavalue: { value: { id: "Q18711" } } }, qualifiers: loanQ }] } },
    Q9616: { labels: { en: { value: "Chelsea F.C." } }, claims: { P31: [claim("Q476028")] } },
    Q18711: { labels: { en: { value: "Aston Villa F.C." } }, claims: { P31: [claim("Q476028")] } },
  };
  const f = async (url) => {
    const q = new URL(url).searchParams;
    if (q.get("action") === "wbsearchentities") return { ok: true, json: async () => ({ search: [] }) };
    return { ok: true, json: async () => ({ entities: Object.fromEntries(q.get("ids").split("|").filter((id) => E[id]).map((id) => [id, E[id]])) }) };
  };
  const upserts = [];
  const db = { from: () => ({ upsert: async (rows) => { upserts.push(...rows); return { error: null }; } }) };
  await lookupCurrentClubs(db, [{ playerKey: "alejandro garnacho", player: "Alejandro Garnacho", wikidataId: "Q40" }], { fetchImpl: f });
  const club = upserts.find((x) => x.kind === "player_club");
  const owner = upserts.find((x) => x.kind === "player_owner_club");
  check("현 소속 캐시 — 임대 중이면 현 소속은 임대 구단, 보유 구단을 함께 쓴다(가르나초)", club?.name_en === "Aston Villa" && owner?.name_en === "Chelsea" && owner?.wikidata_id === "Q9616", JSON.stringify(upserts));
  const book = createNameBook({ cache: upserts });
  check("이름 사전 — 보유 구단은 ownerClub, 현 소속은 currentClub", book.ownerClub("alejandro garnacho") === "Chelsea" && book.currentClub("alejandro garnacho") === "Aston Villa");
}

// ── 같은 이름의 다른 사람·다른 구단 ─────────────────────────────────────────
{
  const c = (id, ...clubs) => ({ id, clubs });
  check("동명이인 — 지금 구단이 있는 후보가 하나면 그 사람이다(은퇴 선수를 고르지 않는다)", pickNamesake([c("Q1"), c("Q2", "Wrexham")]) === "Q2");
  check("동명이인 — 보도가 말한 구단에서 뛰는 사람이다", pickNamesake([c("Q1", "Wrexham"), c("Q2", "Brighton")], ["Wrexham"]) === "Q1");
  check("동명이인 — 보도에 단서가 없으면 5대 리그 구단에서 뛰는 사람이다", pickNamesake([c("Q1", "Kolkheti 1913"), c("Q2", "Brighton")]) === "Q2");
  check("동명이인 — 그래도 둘이면 고르지 않는다(틀린 소속보다 빈 소속)", pickNamesake([c("Q1", "Fulham"), c("Q2", "Brighton")]) === null && pickNamesake([c("Q1"), c("Q2")]) === null);
  check("동명이인 — 후보가 하나뿐이면 소속이 없어도 그 사람이다", pickNamesake([c("Q1")]) === "Q1");

  // 저장된 항목이 은퇴한 동명이인이면 지금 뛰는 선수의 항목으로 고친다
  const claim = (id) => ({ mainsnak: { datavalue: { value: { id } } } });
  const E = {
    Q50: { labels: { en: { value: "Josh King" } }, claims: { P106: [claim("Q937857")] } },
    Q51: { labels: { en: { value: "Josh King" } }, claims: { P106: [claim("Q937857")], P54: [{ mainsnak: { datavalue: { value: { id: "Q18708" } } }, qualifiers: {} }] } },
    Q18708: { labels: { en: { value: "Fulham F.C." } }, claims: { P31: [claim("Q476028")] } },
  };
  const f = async (url) => {
    const q = new URL(url).searchParams;
    if (q.get("action") === "wbsearchentities") return { ok: true, json: async () => ({ search: [{ id: "Q50", label: "Josh King" }, { id: "Q51", label: "Josh King" }] }) };
    return { ok: true, json: async () => ({ entities: Object.fromEntries((q.get("ids") ?? "").split("|").filter((id) => E[id]).map((id) => [id, E[id]])) }) };
  };
  const upserts = [];
  const db = { from: () => ({ upsert: async (rows) => { upserts.push(...rows); return { error: null }; } }) };
  const book = createNameBook({ cache: [{ kind: "player", key: "josh king", name_en: "Josh King", name_ko: "조시 킹", wikidata_id: "Q50", source: "llm" }] });
  const r = await lookupCurrentClubs(db, [{ playerKey: "josh king", player: "Josh King", wikidataId: "Q50", mentioned: ["Fulham"] }], { fetchImpl: f, book });
  const player = upserts.find((x) => x.kind === "player");
  // 사람 사전이 항목을 정해 두면 이름 검색(동명이인 둘)과 무관하게 그 항목이다 — 한 낱말 이름은 검색으로 찾을 수 없다
  for (const [playerKey, name] of [["josh king", "Josh King"], ["pedri", "Pedri"]]) {
    const rows = [];
    const fixed = createNameBook({ players: { [playerKey]: { ko: "표기", wikidataId: "Q51" } }, cache: [] });
    await lookupCurrentClubs({ from: () => ({ upsert: async (x) => { rows.push(...x); return { error: null }; } }) }, [{ playerKey, player: name, wikidataId: null, mentioned: ["Wrexham"] }], { fetchImpl: f, book: fixed });
    check(`현 소속 — 사전이 정한 항목으로 찾는다(${name})`, rows.find((x) => x.kind === "player_club")?.name_en === "Fulham" && fixed.playerId(playerKey) === "Q51", JSON.stringify(rows));
  }
  {
    // 저장된 선수(유망주 — 문서에 성인 경력이 없다)와 다른 구단의 동명이인 — 보도가 말한 구단이 그 사람의 구단이 아니면 바꾸지 않는다
    const rows = [];
    const save = { from: () => ({ upsert: async (x) => { rows.push(...x); return { error: null }; } }) };
    await lookupCurrentClubs(save, [{ playerKey: "josh king", player: "Josh King", wikidataId: "Q50", mentioned: ["Arsenal"] }], { fetchImpl: f, book });
    check("동명이인 — ⚠ 보도의 구단과 맞지 않으면 저장된 선수를 다른 사람으로 바꾸지 않는다", !rows.some((x) => x.kind === "player") && rows.find((x) => x.kind === "player_club")?.wikidata_id === null, JSON.stringify(rows));
    rows.length = 0;
    const byLabel = createNameBook({ cache: [{ kind: "player", key: "josh king", name_en: "Josh King", name_ko: "앞사람 표기", wikidata_id: "Q50", source: "wikidata" }] });
    await lookupCurrentClubs(save, [{ playerKey: "josh king", player: "Josh King", wikidataId: "Q50", mentioned: ["Fulham"] }], { fetchImpl: f, book: byLabel });
    check("동명이인 — ⚠ 사람을 바꾸면 앞사람의 위키데이터 표기를 물려받지 않는다", rows.find((x) => x.kind === "player")?.wikidata_id === "Q51" && rows.find((x) => x.kind === "player").name_ko === null, JSON.stringify(rows));
    // 오류가 200으로 와도 "없다"로 읽지 않는다
    rows.length = 0;
    const limited = async (url) => (new URL(url).searchParams.get("action") === "wbgetentities" ? { ok: true, json: async () => ({ error: { code: "ratelimited" } }) } : f(url));
    const denied = await lookupCurrentClubs(save, [{ playerKey: "josh king", player: "Josh King", wikidataId: "Q50", mentioned: ["Fulham"] }], { fetchImpl: limited, book });
    check("현 소속 — ⚠ 200으로 온 오류 응답은 실패다(저장된 소속을 지우지 않는다)", denied.failed === 1 && rows.length === 0, JSON.stringify([denied, rows]));
    // 지워진 항목 하나가 묶음을 막지 않는다
    const gone = async (url) => { const q = new URL(url).searchParams; return q.get("action") === "wbgetentities" && q.get("ids").split("|").includes("Q404") ? { ok: true, json: async () => ({ error: { code: "no-such-entity", id: "Q404" } }) } : f(url); };
    const both = await currentClubsOf(["Q51", "Q404"], gone);
    check("현 소속 — 지워진 항목이 섞여도 나머지는 찾는다", both.get("Q51").club?.nameEn === "Fulham F.C." && both.get("Q404").club === null, JSON.stringify([...both]));
  }
  check("동명이인 — 다른 사람으로 저장된 항목을 고치고 표기는 지킨다", player?.wikidata_id === "Q51" && player.name_ko === "조시 킹" && player.source === "llm" && upserts.find((x) => x.kind === "player_club")?.name_en === "Fulham" && r.warnings.some((w) => w.includes("고쳤다")), JSON.stringify([upserts, r.warnings]));
}
{
  const club = (en, links, extra = {}) => ({ labels: { en: { value: en } }, claims: { P31: [{ mainsnak: { datavalue: { value: { id: "Q476028" } } } }] }, sitelinks: Object.fromEntries(Array.from({ length: links }, (_, i) => [`x${i}wiki`, { title: en }])), ...extra });
  const E = { Q1: club("Red Bull Bragantino", 40, { aliases: { en: [{ value: "Braga" }] } }), Q2: club("S.C. Braga", 60), Q3: club("S.C. Braga (women)", 9), Q4: club("Granada CF", 50), Q5: club("Granada Atlético", 3), Q6: club("Rovers F.C.", 12), Q7: club("Rovers A.F.C.", 10) };
  check("구단 이름 대조 — 별칭만 같은 구단은 고르지 않는다(Braga ≠ Red Bull Bragantino)", pickNamedClub("Braga", ["Q1"], E) === null && pickNamedClub("Braga", ["Q1", "Q2", "Q3"], E) === "Q2");
  check("구단 이름 대조 — 여럿이면 압도적으로 알려진 쪽, 아니면 고르지 않는다", pickNamedClub("Granada", ["Q5", "Q4"], E) === "Q4" && pickNamedClub("Rovers", ["Q6", "Q7"], E) === null);
}
{
  // 잠깐 막혔다는 응답(429)은 서버가 말한 만큼 기다렸다 한 번 더 받는다
  const seq = (...steps) => { let i = 0; const f = async () => { const s = steps[Math.min(i, steps.length - 1)]; i += 1; return { ok: s.status === 200, status: s.status, headers: new Headers(s.after ? { "retry-after": s.after } : {}), json: async () => ({ ok: 1 }) }; }; f.count = () => i; return f; };
  const waits = [];
  const sleep = async (ms) => { waits.push(ms); };
  const a = seq({ status: 429, after: "3" }, { status: 200 });
  check("위키 요청 한도 — 기다렸다 한 번 더 받는다", (await getWikiJson(WIKIDATA_API, {}, a, undefined, sleep)).ok === 1 && a.count() === 2 && eq(waits, [3000]));
  const b = seq({ status: 429, after: "600" }, { status: 200 });
  const c = seq({ status: 429, after: "1" });
  const fails = async (f) => { try { await getWikiJson(WIKIDATA_API, {}, f, undefined, sleep); return false; } catch (e) { return /429/u.test(e.message); } };
  check("위키 요청 한도 — 오래 기다리라면 다음 실행으로 넘기고, 두 번은 기다리지 않는다", (await fails(b)) && b.count() === 1 && (await fails(c)) && c.count() === 2);
}

console.log(`\n이름 사전 ${pass}/${pass + fail} 통과`);
if (fail) process.exit(1);
