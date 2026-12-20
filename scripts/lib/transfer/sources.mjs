/**
 * 소스 어댑터 — Bluesky · 텔레그램 · RSS.
 *
 * 어댑터의 계약은 `fetch(since)` 하나다: since 이후의 항목을 **가능한 만큼** 가져온다.
 * 소스는 언젠가 죽으므로 경계를 최소로 두고, 그 바깥(추출·귀속·저장)은 전부 파이프라인이 진다.
 *
 * 항목의 모양:
 *   { externalId, url, authorHandle, text, publishedAt(ISO), provenanceUrl }
 */
import * as cheerio from "cheerio";
import { XMLParser } from "fast-xml-parser";
import { clampCp } from "../sync-db.mjs";
import { sha1Hex } from "./util.mjs";

/** 수집기의 User-Agent. 브라우저로 위장하지 않는다 */
const COLLECTOR_UA = "Mozilla/5.0 (compatible; on-the-ball-transfer-sync/0.1)";

/**
 * `Mozilla/5.0 (compatible; …)` 꼴을 막는 호스트에는 그 머리를 뗀 같은 이름을 보낸다 — 더 정직한 값이지 위장이 아니다.
 * - `www.theguardian.com`: 피드·기사 모두 위 값에 403, 머리를 떼면 200이다(2026-12-05 실측 — 가정용 IP에서도 같아
 *   IP 차단이 아니라 UA 판정이다). 러너 IP 차단이면 이 목록이 아니라 소스를 끈다(`rss:sempreinter`).
 */
const PLAIN_UA_HOSTS = new Set(["www.theguardian.com"]);
const PLAIN_UA = "on-the-ball-transfer-sync/0.1";

/**
 * 그 URL에 보낼 User-Agent — 피드·기사 본문(`judge.mjs`)·가십 칼럼(`pipeline.mjs`)을 받는 자리가 전부 이것을 쓴다.
 * ⚠ 상수를 직접 쓰지 않는다 — 소스 피드만 고치면 같은 매체의 기사 본문은 조용히 못 받은 채로 판정된다.
 */
export function collectorUserAgent(url) {
  let host = "";
  try {
    host = new URL(url).hostname;
  } catch {
    // 깨진 URL은 기본값 — 요청 자체가 실패해 같은 자리에서 드러난다
  }
  return PLAIN_UA_HOSTS.has(host) ? PLAIN_UA : COLLECTOR_UA;
}

/**
 * ⚠ 타임아웃을 건다 — 없으면 응답 없는 호스트 하나가 undici 기본값(300초)까지 워커를 붙잡아
 *   정기 실행 한 번이 다음 실행과 겹친다.
 */
const FETCH_TIMEOUT_MS = 20_000;

/**
 * 소스를 못 받은 실패 — `transient`면 다시 받으면 될 수 있는 실패(429 · 408 · 5xx · 시간 초과 · 연결 실패)다.
 * 차단·없는 주소(403·404 등)는 다시 받아도 같으므로 `transient`가 아니다. 재시도와 종료 코드(`syncSources`·정기 실행)가 이 값으로 갈린다.
 */
export class SourceFetchError extends Error {
  constructor(message, { transient = false, cause } = {}) {
    super(message, { cause });
    this.name = "SourceFetchError";
    this.transient = transient;
  }
}

async function getText(url, label) {
  let res;
  let body;
  try {
    res = await fetch(url, { headers: { "User-Agent": collectorUserAgent(url) }, signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
    if (res.ok) body = await res.text(); // 본문을 받다 끊기는 것도 연결 실패다
  } catch (e) {
    throw new SourceFetchError(`${label} ${e instanceof Error ? e.message : String(e)}`, { transient: true, cause: e });
  }
  if (!res.ok) {
    throw new SourceFetchError(`${label} ${res.status} ${res.statusText}`, { transient: res.status === 429 || res.status === 408 || res.status >= 500 });
  }
  return body;
}

/** 피드의 끝 — 뒤에 붙는 주석(캐시 플러그인의 생성 시각)은 허용한다 */
const FEED_END = /<\/(?:rss|feed|rdf:RDF)>\s*(?:<!--[\s\S]*?-->\s*)*$/u;

/** 받은 글을 읽는다 — 읽지 못하면(중간에 잘린 피드, 200으로 온 차단 화면) 다음 요청에 풀릴 수 있는 일시 실패다 */
function parseBody(body, label, parse) {
  try {
    return parse(body);
  } catch (e) {
    const head = clampCp(body.replace(/\s+/g, " ").trim(), 120);
    throw new SourceFetchError(`${label} 응답을 읽지 못했다(${body.length}B: ${head}) — ${e instanceof Error ? e.message : String(e)}`, { transient: true, cause: e });
  }
}

export function createAdapter(def) {
  switch (def.kind) {
    case "bluesky":
      return (since) => fetchBluesky(def.config, since);
    case "telegram":
      return (since) => fetchTelegram(def.config, since);
    case "rss":
      return (since) => fetchRss(def, since);
    default:
      throw new Error(`알 수 없는 소스 종류: ${def.kind}`);
  }
}

// ─────────────────────────────────────────────────────────────────────
// Bluesky — 공개 AppView API
//
// ⚠ 이 엔드포인트는 레이트리밋 헤더를 노출하지 않는다. 상한을 알 수 없으므로 보수적으로
//   부르고 429를 관측해야 한다.
// ─────────────────────────────────────────────────────────────────────
const BSKY_API = "https://public.api.bsky.app/xrpc";

async function bskyApi(path, params) {
  const qs = new URLSearchParams(Object.entries(params).map(([k, v]) => [k, String(v)]));
  const label = `bluesky ${path}`;
  return parseBody(await getText(`${BSKY_API}/${path}?${qs}`, label), label, JSON.parse);
}

/** at://did/app.bsky.feed.post/<rkey> → https://bsky.app/profile/<handle>/post/<rkey> */
function bskyWebUrl(handle, uri) {
  const rkey = uri.split("/").pop();
  return rkey ? `https://bsky.app/profile/${handle}/post/${rkey}` : null;
}

async function fetchBluesky(cfg, since) {
  const items = [];
  let badDates = 0;
  let cursor;
  // 커서가 없는 최초 수집은 과하게 긁지 않는다
  const maxPages = since ? 10 : 3;

  for (let page = 0; page < maxPages; page++) {
    const params = { actor: cfg.handle, limit: 100, filter: "posts_and_author_threads" };
    if (cursor) params.cursor = cursor;
    const data = await bskyApi("app.bsky.feed.getAuthorFeed", params);
    if (!data.feed?.length) break;

    let reachedSince = false;
    for (const it of data.feed) {
      // `reason`이 있으면 리포스트다 — 본인 글이 아니다
      if (it.reason) continue;
      // ⚠ createdAt은 클라이언트가 정하는 값이다 — 파싱이 안 되면 그 글만 건너뛴다
      //   (그대로 두면 toISOString()이 RangeError로 소스 전체를 죽인다)
      const at = new Date(it.post.record.createdAt);
      if (Number.isNaN(at.getTime())) {
        badDates++;
        continue;
      }
      if (since && at <= since) {
        reachedSince = true;
        continue;
      }
      items.push({
        externalId: it.post.uri,
        url: bskyWebUrl(it.post.author.handle, it.post.uri),
        authorHandle: it.post.author.handle,
        text: it.post.record.text ?? "",
        publishedAt: at.toISOString(),
        // 본인 계정 직접 게시라 별도 출처 링크가 필요 없다
        provenanceUrl: null,
      });
    }
    cursor = data.cursor;
    if (!cursor || reachedSince) break;
  }
  return { items, warnings: badDates ? [`작성 시각을 읽지 못한 글 ${badDates}건을 건너뜀`] : [] };
}

/**
 * 계정 진위 확인. Bluesky 프로필은 검증 가능한 verification 필드를 준다 —
 * 오른스테인은 소속사 The Athletic이 직접 발급한 인증을 갖는다.
 * ⚠ 소스를 새로 등록할 때 반드시 이걸 통과시켜 사칭·미러봇을 걸러낸다.
 */
export async function verifyBlueskyAccount(handle) {
  const p = await bskyApi("app.bsky.actor.getProfile", { actor: handle });
  const v = p.verification;
  return {
    handle: p.handle,
    followersCount: p.followersCount,
    verifiedStatus: v?.verifiedStatus ?? null,
    issuerHandle: v?.verifications?.find((x) => x.isValid)?.issuerHandle ?? null,
  };
}

// ─────────────────────────────────────────────────────────────────────
// 텔레그램 — 공개 채널 미리보기(t.me/s/<channel>)
//
// 자격증명도 채널 가입도 필요 없다. 한 페이지에 최근 20건이 실리고 ?before=<id>로 과거로 간다.
// ⚠ 원본 트윗 퍼머링크는 대소문자가 계정 표기를 따른다(x.com/FabrizioRomano).
//   반드시 대소문자 무시로 매칭할 것 — 놓치면 출처 링크 보유율을 0%로 오판한다.
// ─────────────────────────────────────────────────────────────────────
const TWEET_PERMALINK = /https?:\/\/(?:x|twitter)\.com\/([A-Za-z0-9_]+)\/status\/(\d+)/i;

function telegramPage(channel, before) {
  const url = `https://t.me/s/${channel}${before ? `?before=${before}` : ""}`;
  return getText(url, `telegram ${channel}`);
}

/** @returns {{ msgs: object[], badDates: number }} */
/**
 * ⚠ **글자만 읽는다 — 사진·영상은 읽지 않는다.** 메시지 본문 영역(`.tgme_widget_message_text`)만 고르므로
 *   사진 영역(`.tgme_widget_message_photo_wrap` 등)은 애초에 선택되지 않는다. 테스트가 이 성질을 고정한다.
 */
export function parseTelegram(html) {
  const $ = cheerio.load(html);
  const out = [];
  let badDates = 0;

  $(".tgme_widget_message").each((_, el) => {
    const $el = $(el);
    const id = Number($el.attr("data-post")?.split("/").pop());
    if (!Number.isFinite(id)) return;

    const time = $el.find("time[datetime]").attr("datetime");
    if (!time) return;
    // ⚠ 파싱되지 않는 시각은 그 메시지만 버린다 — 그대로 두면 toISOString()이 RangeError로
    //   채널 전체를 죽인다(Bluesky의 createdAt과 같은 방어)
    const at = new Date(time);
    if (Number.isNaN(at.getTime())) {
      badDates++;
      return;
    }

    // <br>을 줄바꿈으로 보존하며 본문 추출
    const $text = $el.find(".tgme_widget_message_text").first();
    $text.find("br").replaceWith("\n");
    const text = $text.text().trim();
    if (!text) return;

    // 원본 게시물 퍼머링크 — 귀속 증거이자 안정적인 중복 키다
    let provenanceUrl = null;
    let provenanceAuthor = null;
    $el.find("a[href]").each((_, a) => {
      if (provenanceUrl) return;
      const href = $(a).attr("href") ?? "";
      const m = href.match(TWEET_PERMALINK);
      if (m) {
        provenanceUrl = href;
        provenanceAuthor = m[1].toLowerCase();
      }
    });

    out.push({ id, publishedAt: at.toISOString(), text, provenanceUrl, provenanceAuthor });
  });

  return { msgs: out.sort((a, b) => a.id - b.id), badDates };
}

async function fetchTelegram(cfg, since) {
  const warnings = [];
  const seen = new Map();
  let before;
  let badDates = 0;
  // 한 쪽이 20건 안팎이다. 8쪽(160건)이면 이적 창의 긴 공백에 앞쪽 글이 커서 밖으로 밀려 영영 빠진다 — 저장된 글에 닿으면 멈추므로 평소 왕복은 그대로다
  const maxPages = since ? 30 : 3;
  let reachedSince = !since;

  for (let page = 0; page < maxPages; page++) {
    const parsed = parseTelegram(await telegramPage(cfg.channel, before));
    const msgs = parsed.msgs;
    badDates += parsed.badDates;
    if (!msgs.length) {
      reachedSince = true; // 채널의 첫 글까지 읽었다
      break;
    }
    for (const m of msgs) seen.set(m.id, m);

    const oldest = msgs[0];
    if (since && new Date(oldest.publishedAt) <= since) {
      reachedSince = true;
      break;
    }
    if (before !== undefined && oldest.id >= before) {
      warnings.push("페이지네이션이 진행되지 않아 중단했다");
      break;
    }
    before = oldest.id;
  }

  // 공개 채널 화면은 늘 최근 글을 준다 — 하나도 못 읽었으면 화면 구조가 바뀌었거나 비공개가 된 것이다
  if (!seen.size) throw new SourceFetchError(`텔레그램 ${cfg.channel} 메시지를 찾지 못했다 — 화면 구조 변경 또는 비공개일 수 있다`);
  // 커서는 저장한 가장 최신 글이라, 여기서 못 읽은 글은 다음 실행도 읽지 않는다
  if (!reachedSince) warnings.push(`저장된 글까지 거슬러 가지 못했다(${seen.size}건까지 읽음) — 그 사이 글이 빠졌다`);

  const items = [];
  for (const m of [...seen.values()].sort((a, b) => b.id - a.id)) {
    if (since && new Date(m.publishedAt) <= since) continue;
    items.push({
      // 퍼머링크가 있으면 원본 트윗 id를 키로 쓴다 — 채널이 지웠다 다시 올려도 같은 키다
      externalId: m.provenanceUrl ? `tweet:${m.provenanceUrl.match(TWEET_PERMALINK)[2]}` : `${cfg.channel}/${m.id}`,
      url: `https://t.me/${cfg.channel}/${m.id}`,
      authorHandle: m.provenanceAuthor ?? (cfg.official ? cfg.channel : null),
      text: m.text,
      publishedAt: m.publishedAt,
      provenanceUrl: m.provenanceUrl,
    });
  }
  if (badDates) warnings.push(`게시 시각을 읽지 못한 메시지 ${badDates}건을 건너뜀`);
  return { items, warnings };
}

/**
 * 채널 출처 신뢰도 점검.
 * 실측(2026-08-29): fabrizioromanotg → 퍼머링크 94% / David_Ornstein → 0%, 소개에 "*Unofficial".
 */
export async function inspectTelegramChannel(channel) {
  const html = await telegramPage(channel);
  const $ = cheerio.load(html);
  const description = $(".tgme_channel_info_description").first().text().trim() || null;
  const { msgs } = parseTelegram(html);
  return {
    channel,
    title: $(".tgme_channel_info_header_title").first().text().trim() || null,
    declaresUnofficial: /unofficial/i.test(description ?? ""),
    permalinkRatio: msgs.length ? msgs.filter((m) => m.provenanceUrl).length / msgs.length : 0,
  };
}

// ─────────────────────────────────────────────────────────────────────
// RSS / Atom
// ─────────────────────────────────────────────────────────────────────
const xml = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: "@_",
  textNodeName: "#text",
  trimValues: true,
  // ⚠ Guardian 피드는 엔티티가 2,700개를 넘어 파서의 기본 확장 한도(1,000)에 걸린다.
  //   엔티티 확장은 XML 폭탄 벡터이기도 하므로 파서에 맡기지 않고 직접 디코딩한다.
  processEntities: false,
});

function asArray(v) {
  if (v == null) return [];
  return Array.isArray(v) ? v : [v];
}

/**
 * ⚠ 텍스트 노드가 없는 요소(`<source url="…"/>`, `<title><b>x</b></title>`)는 파서가 객체로 준다 —
 *   `String(객체)`는 `"[object Object]"`라 그 문자열이 저자·본문으로 저장된다(원본 크롤러의 결함).
 */
function textOf(v) {
  if (v == null) return "";
  if (typeof v === "string") return v;
  if (typeof v === "object") return "#text" in v ? String(v["#text"] ?? "") : "";
  return String(v);
}

const NAMED_ENTITIES = {
  amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ",
  hellip: "…", mdash: "—", ndash: "–",
  lsquo: "‘", rsquo: "’", ldquo: "“", rdquo: "”",
  eacute: "é", egrave: "è", uuml: "ü", ouml: "ö", auml: "ä",
  ccedil: "ç", ntilde: "ñ", oslash: "ø", aring: "å",
};

/** 파서의 processEntities를 껐으므로 엔티티를 직접 디코딩한다 */
function decodeEntities(s) {
  return s
    .replace(/&#x([0-9a-f]+);/gi, (m, h) => safeCodePoint(parseInt(h, 16)) ?? m)
    .replace(/&#(\d+);/g, (m, d) => safeCodePoint(Number(d)) ?? m)
    .replace(/&([a-z]+);/gi, (m, name) => NAMED_ENTITIES[name.toLowerCase()] ?? m);
}

/**
 * ⚠ 범위 밖 코드포인트(`&#99999999;`)는 `String.fromCodePoint`가 RangeError로 던져 피드 전체가 죽는다.
 * ⚠ `&#0;`도 풀지 않는다 — Postgres text는 NUL을 받지 않아(22P05) 그 행이 통째로 거부된다.
 */
function safeCodePoint(n) {
  return Number.isInteger(n) && n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : null;
}

/**
 * HTML 태그와 엔티티를 걷어낸 평문. `<img>`도 여기서 사라진다 — RSS 설명에 붙은 사진을 읽지 않는다.
 *
 * ⚠ **엔티티를 먼저 풀고 태그를 지운다.** Google News·Guardian의 description은 HTML이
 *   `&lt;a href=…&gt;`로 **인코딩되어** 온다 — 태그를 먼저 지우면 걸리는 것이 없고, 디코딩이
 *   그 뒤에 `<a href=…>`를 되살려 본문에 마크업이 그대로 남는다(크롤러가 그 상태로 저장했다).
 */
export function stripHtml(s) {
  return decodeEntities(s).replace(HTML_TAG, " ").replace(/\s+/g, " ").trim();
}

/**
 * ⚠ `<` 바로 뒤에 글자(또는 `/`·`!--`)가 와야 태그로 본다. `<[^>]+>`로 두면 평문 피드의
 *   `Fee &lt; £50m but &gt; £40m`이 디코딩 뒤 `<` ~ `>` 구간째 지워져 **"Fee £40m"** 이
 *   된다 — 본문도 이적료도 바뀌는데, 원문은 트리거가 고정하므로 되살릴 수 없다.
 */
const HTML_TAG = /<!--[\s\S]*?-->|<\/?[a-z][^<>]*>/gi;

/**
 * RSS에 실제로 등장하는 타임존 약어 → 오프셋.
 * ⚠ JS Date는 GMT/UTC 외의 약어를 파싱하지 못한다. Sky Sports가 "… 19:00:00 BST"를 쓰는데
 *   이걸 처리하지 않으면 피드 전량이 조용히 버려진다(크롤러에서 20건이 실제로 유실됐다).
 */
const TZ_ABBR = {
  GMT: "+0000", UTC: "+0000", UT: "+0000", Z: "+0000",
  BST: "+0100", IST: "+0100",
  CET: "+0100", CEST: "+0200", MET: "+0100", MEST: "+0200",
  EET: "+0200", EEST: "+0300",
  EST: "-0500", EDT: "-0400", CST: "-0600", CDT: "-0500",
  MST: "-0700", MDT: "-0600", PST: "-0800", PDT: "-0700",
};

function parseFeedDate(s) {
  if (!s) return null;
  const raw = s.trim();
  const direct = new Date(raw);
  if (!Number.isNaN(direct.getTime())) return direct;

  const m = raw.match(/\s([A-Z]{1,4})$/);
  const offset = m && TZ_ABBR[m[1].toUpperCase()];
  if (offset) {
    const retry = new Date(raw.replace(/\s[A-Z]{1,4}$/, ` ${offset}`));
    if (!Number.isNaN(retry.getTime())) return retry;
  }
  return null;
}

function entryLink(e) {
  const raw = e.link;
  if (typeof raw === "string") return raw;
  // Atom은 link가 속성으로 온다
  if (Array.isArray(raw)) {
    const alt = raw.find((l) => l && typeof l === "object" && l["@_rel"] !== "self");
    return alt ? String(alt["@_href"] ?? "") || null : null;
  }
  if (raw && typeof raw === "object") {
    if (raw["@_href"]) return String(raw["@_href"]);
    if (raw["#text"]) return String(raw["#text"]);
  }
  return null;
}

/**
 * 기사 byline — `<dc:creator>`, RSS `<author>`("메일 (이름)" 또는 이름), Atom `<author><name>`. 없으면 `null`.
 * 지역지(Reach plc — Manchester Evening News·Liverpool Echo·football.london·Chronicle 등)는 기사마다
 * 기자 이름을 매체가 직접 붙여 내보낸다 — 그 기자의 글로 **귀속할 근거**가 된다(`reporters.json`의 `bylines`).
 * ⚠ 메일 주소만 있고 이름이 없으면 버린다 — 주소는 이름이 아니다.
 */
export function bylineOf(e) {
  const a = e.author;
  const raw =
    textOf(e["dc:creator"]) ||
    (a && typeof a === "object" && !("#text" in a) ? textOf(a.name) : textOf(a));
  if (!raw) return null;
  const s = stripHtml(raw);
  const paren = s.match(/\(([^()]+)\)\s*$/); // "football.london@trinitymirror.com (Alasdair Gold)"
  const name = (paren ? paren[1] : s).trim();
  if (!name || name.includes("@")) return null;
  return clampCp(name, 200);
}

/**
 * RSS guid → 항목 키의 원천. **끝의 개정 번호(`#0`·`#1`…)를 걷는다.**
 * ⚠ BBC는 기사를 고칠 때마다 guid 끝의 번호를 올린다(`…/articles/c6r7dy2yyx2xo#0` → `#1`). 그대로 해시하면
 *   같은 기사가 고쳐질 때마다 새 행이 됐다(운영: 같은 URL 136건이 516행 — 판정·요약 호출과 딜의 보도 수가 함께 부풀었다).
 */
export function canonicalGuid(guid) {
  return String(guid).replace(/#\d+$/u, "");
}

/** 워드프레스 피드의 n쪽 주소 — 첫 쪽은 원래 주소 그대로다 */
function feedPageUrl(url, page) {
  if (page <= 1) return url;
  const u = new URL(url);
  u.searchParams.set("paged", String(page));
  return u.href;
}

/**
 * 피드 한 벌 — `config.pages`가 2 이상이면 과거 쪽까지 이어 받는다(워드프레스 `?paged=N`). 한 쪽에 10건만 싣는 매체는 실행 간격이
 * 벌어지면 기사가 피드에서 밀려나 영영 저장되지 않는다(Get French Football News — 5주 330건 중 26건).
 * ⚠ 둘째 쪽부터의 실패는 경고다 — 첫 쪽에서 받은 새 기사까지 버리지 않는다.
 */
async function fetchRss(def, since) {
  const pages = Math.max(1, def.config.pages ?? 1);
  const first = await fetchRssPage(def, since, def.config.url);
  const byId = new Map(first.items.map((i) => [i.externalId, i]));
  const warnings = [...first.warnings];
  for (let page = 2; page <= pages && first.items.length; page += 1) {
    try {
      const more = await fetchRssPage(def, since, feedPageUrl(def.config.url, page));
      // 쪽을 넘기는 사이 새 글이 올라오면 같은 글이 두 쪽에 걸친다
      for (const i of more.items) if (!byId.has(i.externalId)) byId.set(i.externalId, i);
      warnings.push(...more.warnings);
    } catch (e) {
      warnings.push(`${page}쪽을 받지 못했다: ${e instanceof Error ? e.message : String(e)}`);
    }
  }
  return { items: [...byId.values()], warnings };
}

async function fetchRssPage(def, since, pageUrl) {
  const warnings = [];
  const body = await getText(pageUrl, `rss ${def.id}`);
  const doc = parseBody(body, `rss ${def.id}`, (text) => {
    // 글자 중간에서 잘린 피드는 파서가 오류 없이 앞부분만 돌려준다 — 닫는 태그로 온전한지 본다
    if (!FEED_END.test(text)) throw new Error("피드가 닫히지 않았다");
    return xml.parse(text);
  });
  const entries = [
    ...asArray(doc?.rss?.channel?.item),
    ...asArray(doc?.feed?.entry),
    ...asArray(doc?.["rdf:RDF"]?.item),
  ];
  if (!entries.length) {
    // ⚠ 응답 앞부분을 함께 남긴다 — 로컬에선 멀쩡한 피드가 GitHub 러너(데이터센터 IP)에서만 0건이었다.
    //   피드 구조 변경인지, 봇 차단 페이지(200 + HTML)인지는 응답을 봐야 가를 수 있다.
    const head = clampCp(body.replace(/\s+/g, " ").trim(), 120);
    const message = `항목을 찾지 못했다 — 피드 구조 변경 또는 차단일 수 있다(${body.length}B: ${head})`;
    // ⚠ 피드가 아닌 응답(봇 확인 페이지 — 200 + HTML)은 실패다. "OK 0건"으로 두면 막힌 소스가 성공으로 세어진다. 다음 요청에 풀리기도 해 일시
    //   실패로 치고(실행 끝에 다시 받는다), 오래가면 `splitFailures`가 고쳐야 할 실패로 올린다. 검색 결과가 없는 빈 피드는 피드라서 경고로 남는다.
    if (!doc?.rss && !doc?.feed && !doc?.["rdf:RDF"]) throw new SourceFetchError(`rss ${def.id} ${message}`, { transient: true });
    warnings.push(message);
  }

  const items = [];
  for (const e of entries) {
    const link = entryLink(e);
    const rawGuid = textOf(e.guid) || textOf(e.id) || link;
    if (!rawGuid) continue;
    const guid = canonicalGuid(rawGuid);
    // ⚠ 링크도 엔티티를 푼다 — 파서의 processEntities를 꺼 두어 BBC 링크의 `&amp;`가 그대로 저장됐고, 화면이 그 값을
    //   다시 이스케이프해 원문 링크가 `&amp;amp;`로 나갔다. ⚠ guid 폴백(`rawGuid`)은 푼 값이 아니라 원래 값을 쓴다 —
    //   guid 없는 피드의 키가 바뀌면 같은 기사가 새 행으로 다시 저장된다.
    const url = link && decodeEntities(link);

    const published = parseFeedDate(textOf(e.pubDate)) ?? parseFeedDate(textOf(e.published)) ?? parseFeedDate(textOf(e.updated));
    if (!published) {
      warnings.push(`날짜 없는 항목 건너뜀: ${clampCp(textOf(e.title), 40)}`);
      continue;
    }
    if (since && published <= since) continue;

    const title = stripHtml(textOf(e.title));
    const body = stripHtml(textOf(e.description) || textOf(e.summary) || textOf(e.content));
    // 제목이 곧 본문인 피드가 많다 — 같으면 제목만 남긴다
    const text = body && body !== title ? `${title}\n\n${body}` : title;

    items.push({
      // guid가 URL이든 임의 문자열이든 길이가 들쭉날쭉해 해시로 고정한다
      externalId: sha1Hex(guid, 20),
      url,
      // Google News는 <source>에 원 매체명이 온다("The Times &amp; The Sunday Times"처럼 인코딩돼서).
      // 그 밖의 매체는 기사 byline(기자 이름)이 온다 — 없으면 매체 단위 귀속으로 남는다
      authorHandle: stripHtml(textOf(e.source)) || bylineOf(e) || null,
      text,
      publishedAt: published.toISOString(),
      provenanceUrl: url,
    });
  }
  return { items, warnings };
}
