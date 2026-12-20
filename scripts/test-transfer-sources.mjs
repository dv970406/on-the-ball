/**
 * 수집 어댑터의 회귀 테스트 — **글자만 읽는다**는 성질을 고정한다(네트워크 없이 돈다).
 * 사진·영상을 읽기 시작하면 저장·요약(LLM)이 그만큼 무거워진다.
 *
 *   node scripts/test-transfer-sources.mjs
 */
import { cleanByline, resolveAttribution } from "./lib/transfer/attribution.mjs";
import { SourceFetchError, bylineOf, canonicalGuid, collectorUserAgent, createAdapter, parseTelegram, stripHtml } from "./lib/transfer/sources.mjs";
import { citedOutlet, itemExternalId, parseRoundupItems } from "./lib/transfer/roundup.mjs";
import { sourceHost, splitFailures, syncSources } from "./lib/transfer/pipeline.mjs";

let pass = 0;
let fail = 0;
function check(name, ok, detail = "") {
  if (ok) pass += 1;
  else fail += 1;
  console.log(`${ok ? "✅" : "❌"} ${name}${ok ? "" : ` — ${detail}`}`);
}

// ── User-Agent — `Mozilla/5.0 (compatible; …)`를 막는 호스트(가디언 403)는 피드·기사 모두 머리를 뗀 값을 받는다 ──
check("UA — 가디언 피드는 Mozilla 머리를 뗀다", collectorUserAgent("https://www.theguardian.com/football/rss") === "on-the-ball-transfer-sync/0.1");
check("UA — 가디언 기사 본문도 같은 값이다", collectorUserAgent("https://www.theguardian.com/football/2026/sep/23/x") === "on-the-ball-transfer-sync/0.1");
check("UA — 다른 호스트는 기본값 그대로", collectorUserAgent("https://www.bbc.co.uk/sport/football/rss.xml") === "Mozilla/5.0 (compatible; on-the-ball-transfer-sync/0.1)");
check("UA — 깨진 URL도 던지지 않는다", collectorUserAgent("not a url") === "Mozilla/5.0 (compatible; on-the-ball-transfer-sync/0.1)");

// ── RSS guid — BBC가 고칠 때마다 올리는 개정 번호를 걷는다(같은 기사가 새 행이 됐다) ──
check("guid — 끝의 #숫자(개정 번호)를 걷는다", canonicalGuid("https://www.bbc.co.uk/sport/football/articles/c6r7dy2yyx2xo#3") === "https://www.bbc.co.uk/sport/football/articles/c6r7dy2yyx2xo");
check("guid — 숫자가 아닌 조각은 그대로 둔다", canonicalGuid("https://a.test/x#comments") === "https://a.test/x#comments");
check("guid — URL이 아닌 guid도 그대로 둔다", canonicalGuid("tag:site,2026:123") === "tag:site,2026:123");

// ── RSS 링크 — 엔티티를 풀어 저장한다(BBC 링크의 `&amp;`가 그대로 저장돼 화면에서 `&amp;amp;`가 됐다) ──
{
  const feed = `<?xml version="1.0"?><rss><channel><item><title>Alaba joins Udinese</title>
    <link>https://www.bbc.co.uk/sport/football/articles/abc?at_medium=RSS&amp;at_campaign=rss</link>
    <guid>https://www.bbc.co.uk/sport/football/articles/abc#2</guid>
    <pubDate>Mon, 19 Oct 2026 09:00:00 GMT</pubDate></item></channel></rss>`;
  const realFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response(feed, { status: 200 });
  try {
    const { items } = await createAdapter({ id: "rss:test", kind: "rss", config: { url: "https://feed.test/rss" } })(null);
    const url = items[0]?.url;
    check("RSS 링크 — `&amp;`를 풀어 저장한다", url === "https://www.bbc.co.uk/sport/football/articles/abc?at_medium=RSS&at_campaign=rss", url);
    check("RSS 링크 — 원저자 주소도 같은 값이다", items[0]?.provenanceUrl === url, items[0]?.provenanceUrl);
  } finally {
    globalThis.fetch = realFetch;
  }
}

// ── RSS 설명 — 태그째 걷는다 ──────────────────────────────────────────────
const rss = stripHtml('<p>Alaba joins Udinese.</p><img src="https://cdn.example.com/alaba.jpg" alt="Alaba signs"><figure><img src="x.png"></figure>');
check("RSS — <img>를 걷어낸다(주소·alt 모두)", rss === "Alaba joins Udinese.", rss);
const encoded = stripHtml("&lt;img src=&quot;https://cdn.example.com/a.jpg&quot;&gt;Deal agreed.");
check("RSS — 인코딩된 <img>도 걷어낸다(엔티티를 먼저 푼다)", encoded === "Deal agreed.", encoded);

// ── 텔레그램 — 본문 영역만 ────────────────────────────────────────────────
const html = `
<div class="tgme_widget_message" data-post="FabrizioRomanoTG/1234">
  <a class="tgme_widget_message_photo_wrap" href="https://t.me/x/1234" style="background-image:url('https://cdn4.telesco.pe/file/photo.jpg')"></a>
  <div class="tgme_widget_message_text">🚨 David Alaba to Udinese, here we go!<br>One year deal.</div>
  <time datetime="2026-09-24T10:00:00+00:00"></time>
</div>`;
const first = parseTelegram(html).msgs[0] ?? null;
check("텔레그램 — 본문 글자를 읽는다", first?.text === "🚨 David Alaba to Udinese, here we go!\nOne year deal.", JSON.stringify(first));
check("텔레그램 — 사진 주소가 본문에 섞이지 않는다", first && !/telesco\.pe|photo\.jpg/.test(first.text));

// ── 기사 byline — 지역지 RSS의 기자 귀속 근거 ────────────────────────────
check("byline — Reach plc 형식 '메일 (이름)'", bylineOf({ author: "football.london@trinitymirror.com (Alasdair Gold)" }) === "Alasdair Gold");
check("byline — dc:creator", bylineOf({ "dc:creator": "Susy Campanale" }) === "Susy Campanale");
check("byline — Atom author.name", bylineOf({ author: { name: "Lee Ryder" } }) === "Lee Ryder");
check("byline — 메일 주소뿐이면 이름이 아니다", bylineOf({ author: "newsdesk@example.com" }) === null);
check("byline — 없으면 null", bylineOf({}) === null);

// ── RSS byline 정리 — 발신지·공동 저자·Exclusive 접두어를 걷어 등재 표기와 맞춘다 ────────────
check("byline 정리 — 가디언 발신지를 걷는다", cleanByline("Jacob Steinberg in Prague") === "Jacob Steinberg" && cleanByline("David Hytner at the Fortuna Arena") === "David Hytner");
check("byline 정리 — Exclusive by 접두어", cleanByline("Exclusive by Nick Ames in Copenhagen") === "Nick Ames");
check("byline 정리 — 공동 byline은 첫 이름", cleanByline("Bobby Vincent, Jake Stokes") === "Bobby Vincent" && cleanByline("Reuters and Guardian sport") === "Reuters");
check("byline 정리 — 이름 안의 소문자 in·van은 건드리지 않는다", cleanByline("Jim van Wijk") === "Jim van Wijk" && cleanByline("Tashan Deniran-Alleyne") === "Tashan Deniran-Alleyne");
check("byline 정리 — null은 null", cleanByline(null) === null);
check("RSS 귀속 — 정리된 byline이 attributed_to다", resolveAttribution({ kind: "rss", tier: 2 }, { externalId: "g1", authorHandle: "Jacob Steinberg at Anfield", text: "…" })?.attributedTo === "Jacob Steinberg");

// ── Bluesky 본인 확인 — 배지가 없어도 확인 근거가 기록돼 있으면 귀속한다 ─────────────
const manual = { kind: "bluesky", tier: 2, defaultAttribution: "verified_author", verification: { issuerHandle: null, method: "byline-links" } };
check("수동 확인 계정 — 본인 글로 귀속", resolveAttribution(manual, { authorHandle: "leeryder.bsky.social" })?.attribution === "verified_author");
check("확인 기록이 없으면 저장하지 않는다(이름만 보고 등록한 계정)", resolveAttribution({ ...manual, verification: undefined }, { authorHandle: "x.bsky.social" }) === null);

// ── 가십 칼럼 → 항목 — 출처 신문 표기로 끝나는 문단만 항목이다(합성 HTML — 실제 기사 문장을 커밋하지 않는다) ──
const bbcColumn = `<html><body><article>
  <p>Chelsea lead race for John Doe, Bayern interested in Jack Roe, and more.</p>
  <p>Chelsea are leading the race to sign Bournemouth midfielder John Doe, 22. (Mail), external</p>
  <p>Bayern Munich are interested in Barcelona forward Jack Roe, 28. (Sport - in Spanish), external</p>
  <p>Newcastle are keeping an eye on Rennes defender Tom Poe, 20. (Marca - in Spanish, external)</p>
  <p>Short one. (Mail), external</p>
  <p>Hibs take winger on trial - Sunday's Scottish gossip</p>
</article></body></html>`;
const bbcItems = parseRoundupItems(bbcColumn);
check("가십 — BBC 문단을 항목으로 나누고 출처 신문을 괄호로 남긴다", JSON.stringify(bbcItems) === JSON.stringify([
  "Chelsea are leading the race to sign Bournemouth midfielder John Doe, 22. (Mail)",
  "Bayern Munich are interested in Barcelona forward Jack Roe, 28. (Sport)",
  "Newcastle are keeping an eye on Rennes defender Tom Poe, 20. (Marca)",
]), JSON.stringify(bbcItems));
const skyBody = "The top stories... <h3>PREMIER LEAGUE</h3><p><strong>Chelsea</strong> have made <strong>John Doe</strong> their top target for January - <em>Daily Mirror</em></p><ul><li><a href=\"x\">Transfer Centre LIVE!</a></li></ul><p><strong>Arsenal</strong> are monitoring <strong>Jack Roe</strong> ahead of the winter window - <em>The Sun</em></p><p>Barcelona are closely monitoring Tom Poe's situation at Chelsea - <em>Sport </em>(Spanish).</p><p>Raul Roe rejected interest from Liverpool and Chelsea this summer - <em>Marca (Spanish)</em></p>";
const skyColumn = `<html><head><script type="application/ld+json">${JSON.stringify({ "@type": "NewsArticle", articleBody: skyBody })}</script></head><body></body></html>`;
const skyItems = parseRoundupItems(skyColumn);
check("가십 — 스카이 articleBody의 HTML 문단을 항목으로 나눈다", JSON.stringify(skyItems) === JSON.stringify([
  "Chelsea have made John Doe their top target for January (Daily Mirror)",
  "Arsenal are monitoring Jack Roe ahead of the winter window (The Sun)",
  "Barcelona are closely monitoring Tom Poe's situation at Chelsea (Sport)",
  "Raul Roe rejected interest from Liverpool and Chelsea this summer (Marca)",
]), JSON.stringify(skyItems));
check("가십 — 칼럼이 아닌 기사에서는 항목이 없다", parseRoundupItems("<article><p>Chelsea have completed the signing of John Doe from Benfica for a fee of £40m.</p></article>").length === 0);
check("가십 — 항목 키는 칼럼 키 + 본문 해시(같은 본문은 같은 키)", itemExternalId("abc", "x y z") === itemExternalId("abc", "x y z") && itemExternalId("abc", "x y z").startsWith("abc#item-") && itemExternalId("abc", "x") !== itemExternalId("abc", "y"));

// ── 가십 항목의 귀속 — 칼럼 매체가 아니라 칼럼이 인용한 신문이다(BBC Sport 피드의 항목이 "BBC 🎖️"로 그려졌다) ──
check("가십 — 항목 끝의 괄호에서 인용 매체를 되읽는다(원문 표기 그대로)", citedOutlet(bbcItems[0]) === "Mail" && citedOutlet("… (Mundo Deportivo) ") === "Mundo Deportivo" && citedOutlet("… (Sport)") === "Sport");
check("가십 — 괄호가 없으면 인용 매체가 없다", citedOutlet("Chelsea have completed the signing of John Doe.") === null);
check("가십 — 괄호가 겹친 표기는 바깥 괄호를 받고 언어 표기를 뗀다(운영 #12136)", citedOutlet("Raul Asencio rejected interest from Liverpool (Marca (Spanish))") === "Marca");
const rssDef = { kind: "rss", tier: 1 };
const cited = resolveAttribution(rssDef, { externalId: itemExternalId("col", bbcItems[0]), authorHandle: null, text: bbcItems[0] });
check("가십 — 항목 행은 cited로 인용 매체에 귀속된다(칼럼 소스의 등급을 물려받지 않는다)", cited?.attribution === "cited" && cited.attributedTo === "Mail" && cited.tier === 2);
check("가십 — 칼럼 행·일반 기사는 그대로 매체 귀속이다", resolveAttribution(rssDef, { externalId: "col", authorHandle: "Susy Campanale", text: "… (Mail)" })?.attribution === "outlet");
check("가십 — 괄호를 되읽지 못한 항목만 칼럼 매체로 남는다", resolveAttribution(rssDef, { externalId: "col#item-x", authorHandle: null, text: "no tail" })?.attribution === "outlet");

// ── 소스 동시성 — 같은 호스트는 SOURCE_PER_HOST개까지, 전체는 SOURCE_CONCURRENCY개까지 ──
{
  const defs = [
    ...Array.from({ length: 5 }, (_, i) => ({ id: `bsky:${i}`, kind: "bluesky", config: { handle: `h${i}` } })),
    { id: "rss:a", kind: "rss", config: { url: "https://a.example/rss" } },
    { id: "rss:b", kind: "rss", config: { url: "https://b.example/rss" } },
    { id: "rss:a2", kind: "rss", config: { url: "https://a.example/other" } },
    { id: "tg:x", kind: "telegram", config: { channel: "x" } },
  ];
  check("호스트 — Bluesky·텔레그램은 한 호스트, RSS는 주소의 호스트", sourceHost(defs[0]) === sourceHost(defs[4]) && sourceHost(defs[5]) === sourceHost(defs[7]) && sourceHost(defs[5]) !== sourceHost(defs[6]));
  const live = new Map();
  let peak = 0;
  let peakHost = 0;
  const runSource = async (_db, def) => {
    const h = sourceHost(def);
    live.set(h, (live.get(h) ?? 0) + 1);
    peak = Math.max(peak, [...live.values()].reduce((a, b) => a + b, 0));
    peakHost = Math.max(peakHost, live.get(h));
    await new Promise((r) => setTimeout(r, 5));
    live.set(h, live.get(h) - 1);
    return { sourceId: def.id };
  };
  const results = await syncSources(null, defs, { runSource, concurrency: 4, perHost: 2 });
  check("동시성 — 모든 소스를 한 번씩 돌리고, 전체·호스트별 상한을 넘지 않는다", results.length === defs.length && new Set(results.map((r) => r.sourceId)).size === defs.length && peak <= 4 && peak >= 3 && peakHost === 2, JSON.stringify({ peak, peakHost, n: results.length }));
}

// ── 일시 실패 — 실행 끝에 한 번 다시 받고, 같은 피드가 이어서 실패할 때만 빨강으로 끝낸다 ──
{
  const item = (n) => `<item><title>Story number ${n} about a transfer</title><link>https://x.test/${n}</link><guid>g${n}</guid><pubDate>Sat, 19 Dec 2026 10:00:00 +0000</pubDate></item>`;
  const feed = (...ns) => new Response(`<rss><channel>${ns.map(item).join("")}</channel></rss>`);
  const withFetch = async (fake, run) => {
    const real = globalThis.fetch;
    globalThis.fetch = fake;
    try {
      return await run();
    } finally {
      globalThis.fetch = real;
    }
  };
  const def = (id, url) => ({ id, kind: "rss", config: { url }, defaultAttribution: "outlet" });
  const defs = [...["a", "b", "c"].map((id) => def(id, `https://news.google.com/rss/${id}`)), ...["blocked", "down", "cut", "fine"].map((id) => def(id, `https://${id}.test/feed`))];
  const hits = {};
  const starts = [];
  let live = 0;
  let peak = 0;
  const results = await withFetch(async (u) => {
    const url = String(u);
    hits[url] = (hits[url] ?? 0) + 1;
    const google = url.includes("google");
    if (google) {
      live += 1;
      peak = Math.max(peak, live);
      starts.push(Date.now());
    }
    await new Promise((r) => setTimeout(r, 20));
    if (google) live -= 1;
    if (url.endsWith("/b") && hits[url] === 1) return new Response("", { status: 429 });
    if (url.includes("blocked")) return new Response("", { status: 403 });
    if (url.includes("down")) return new Response("", { status: 503 });
    if (url.includes("cut") && hits[url] === 1) throw new TypeError("fetch failed");
    return feed(1);
  }, () => syncSources(null, defs, { dryRun: true, retryDelayMs: 10, hostPace: { "news.google.com": { perHost: 1, gapMs: 60 } } }));
  const by = Object.fromEntries(results.map((r) => [r.sourceId, r]));
  check("재시도 — 한 번 실패한 피드(429·연결 끊김)는 끝에서 다시 받아 성공한다", results.length === defs.length && by.b.ok && by.cut.ok);
  check("재시도 — 거부(403)는 다시 받지 않고, 계속 실패한 피드는 일시 실패로 표시한다", by.blocked.transient === false && hits["https://blocked.test/feed"] === 1 && by.down.transient === true && hits["https://down.test/feed"] === 2 && hits["https://fine.test/feed"] === 1);
  check("간격 — 구글 뉴스는 한 번에 하나씩, 요청 사이를 띄운다", peak === 1 && starts[1] - starts[0] >= 60);

  const paged = def("p", "https://p.test/feed/");
  paged.config.pages = 2;
  const seen = [];
  const two = await withFetch(async (u) => (seen.push(String(u)), String(u).includes("paged=2") ? feed(2, 3) : feed(1, 2)), () => createAdapter(paged)(null));
  check("여러 쪽 — 다음 쪽까지 받고 겹친 글은 하나다", two.items.map((i) => i.url.at(-1)).join() === "1,2,3" && seen.join(" ") === "https://p.test/feed/ https://p.test/feed/?paged=2");
  const half = await withFetch(async (u) => (String(u).includes("paged=2") ? new Response("", { status: 500 }) : feed(1, 2)), () => createAdapter(paged)(null));
  check("여러 쪽 — 둘째 쪽 실패는 경고다(첫 쪽은 저장한다)", half.items.length === 2 && half.warnings.length === 1);
  const thrown = await withFetch(async () => new Response("", { status: 500 }), () => createAdapter(paged)(null)).catch((e) => e);
  check("여러 쪽 — 첫 쪽 실패는 일시 실패로 던진다", thrown instanceof SourceFetchError && thrown.transient === true);

  // 200으로 온 깨진 응답 — 파서의 예외를 그대로 던지면 일시 실패로 세지 못해 종료 코드가 1이 된다
  const failsWith = (body, d) => withFetch(async () => new Response(body), () => createAdapter(d)(null)).catch((e) => e);
  const broken = [await failsWith("<rss><channel><item><title>a</title", def("x", "https://x.test/feed")), await failsWith("<rss><channel><item><title>a</title><description>this is a long desc", def("x", "https://x.test/feed")), await failsWith("<html>blocked</html>", { id: "bsky:x", kind: "bluesky", config: { handle: "x.test" } })];
  check("깨진 응답 — 읽지 못한 피드·JSON은 일시 실패다", broken.every((e) => e instanceof SourceFetchError && e.transient === true), broken.map((e) => String(e?.message)).join(" | "));

  const nowMs = Date.parse("2026-12-20T00:00:00Z");
  const fine = Array.from({ length: 9 }, (_, i) => ({ sourceId: `ok${i}`, ok: true }));
  const bad = (sourceId, transient = true) => ({ sourceId, ok: false, transient, error: "e" });
  const split = (failed, last = {}) => {
    const r = splitFailures([...fine, ...failed], { lastPublished: new Map(Object.entries(last)), nowMs });
    return [r.broken.length, r.passing.length].join();
  };
  check("종료 코드 — 한 피드의 일시 실패는 경고로 넘긴다", split([bad("gnews:a")]) === "0,1" && split([bad("gnews:a")], { "gnews:a": "2026-12-08T00:00:00Z" }) === "0,1" && split([]) === "0,0");
  check("종료 코드 — ⚠ 거부·오래 끊긴 매체·여러 피드의 동시 실패는 실패다", split([bad("rss:a", false)]) === "1,0" && split([bad("rss:a")], { "rss:a": "2026-12-16T00:00:00Z" }) === "1,0" && split([1, 2, 3].map((i) => bad(`rss:${i}`))) === "3,0");
}

// ── 선수 채우기 — 단계도 선수도 못 읽은 글에 확인된 선수의 전체 이름이 있으면 판정자에게 보낸다 ──
{
  const texts = [
    "Andrea Cambiaso wants a fresh start: Juventus open to a sale in January",
    "Andrea Cambiaso scored twice for Juventus on Saturday",
    "Andrea Cambiaso wants a fresh start: Elfsborg open to a sale in January",
    "Endrick announces he wants to leave Real Madrid. His desire for January, priority to Milan",
    "Antony Robinson is a target for Real Madrid, says his agent",
  ];
  const feed = `<rss><channel>${texts.map((t, i) => `<item><title>${t}</title><link>https://x.test/${i}</link><guid>k${i}</guid><pubDate>Sat, 19 Dec 2026 10:00:00 +0000</pubDate></item>`).join("")}</channel></rss>`;
  const real = globalThis.fetch;
  globalThis.fetch = async () => new Response(feed);
  try {
    const def = { id: "rss:test", kind: "rss", tier: 2, config: { url: "https://f.test/feed" }, defaultAttribution: "outlet" };
    const run = async (verified) => (await syncSources(null, [def], { dryRun: true, nowMs: Date.parse("2026-12-20T00:00:00Z"), verified }))[0].preview.map((r) => r.players.join("/"));
    const [on, off] = [await run(new Set(["andrea cambiaso"])), await run(undefined)];
    check("선수 채우기 — 5대 리그 구단 · 이적 낱말 · 확인된 이름이 모두 있을 때만(한 이름 선수는 이름이 홀로 설 때만)", on.join() === "Andrea Cambiaso,,,Endrick," && off.join() === ",,,,", JSON.stringify({ on, off }));
  } finally {
    globalThis.fetch = real;
  }
}

// ── 정기 수집 스크립트 — 최상위 실행 줄보다 아래에 상수를 선언하지 않는다 ──
{
  // 스크립트가 최상위에서 곧바로 실행을 기다린다(`await derive(…)`). 그 실행이 부르는 함수가 쓰는 상수를 그 줄보다 아래에 두면
  // 초기화 전 접근(TDZ)으로 파생이 죽는다 — 판정이 있는 실행에만 걸려 로컬 테스트를 통과한 채 운영이 이틀간 멈췄다
  const { readFileSync } = await import("node:fs");
  const lines = readFileSync(new URL("./sync-transfer-news.mjs", import.meta.url), "utf8").split("\n");
  const firstRun = lines.findIndex((l) => /^(?:await |if \(deriveOnly\))/.test(l));
  const late = lines.flatMap((l, i) => (i > firstRun && /^(?:const|let) [A-Z][A-Z0-9_]*\b/.test(l) ? [`${i + 1}: ${l}`] : []));
  check("정기 수집 — 최상위 실행보다 아래에 대문자 상수를 선언하지 않는다(TDZ)", firstRun > 0 && late.length === 0, late.join(" | "));
}

console.log(`\n수집 어댑터 ${pass}/${pass + fail} 통과`);
if (fail) process.exit(1);
