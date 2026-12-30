/**
 * 영어 위키백과의 축구 선수 정보상자 — 선수의 **지금 소속·보유 구단**의 1차 원천(`wikidata.mjs`의 `currentClubsOf`).
 *
 * 위키데이터의 소속 기록(P54)은 옮긴 뒤에도 옛 소속의 종료일이 빈 채 남는 일이 잦다 — 91명 중 19명의 현 소속이 옛 구단이었고
 * (2026-12 실측), 그 구단이 출발 구단으로 나가면 없는 이적이 된다. 같은 선수들의 정보상자는 전부 맞았다.
 */
import { ENWIKI_API, BATCH_TIMEOUT_MS, getWikiJson, inWikiBatches } from "./wiki-api.mjs";

/** 각주·주석을 걷는다 — 각주 안의 링크가 구단으로 읽히지 않게 */
const stripRefs = (v) => v.replace(/<ref[^>]*\/>/giu, "").replace(/<ref[\s\S]*?<\/ref>/giu, "").replace(/<!--[\s\S]*?-->/gu, "");

/** 줄표를 그리는 틀 · 안의 글자를 그대로 보이는 틀 */
const DASH_TEMPLATE = /^(?:[nm]?dash|en ?dash|em ?dash|spaced ?(?:[nm]dash|en ?dash)|sp?nd|–|—)$/iu;
const PLAIN_TEMPLATE = /^(?:nowrap|nobr|no ?wrap|small|nobold|nowraplinks)$/iu;
/**
 * 틀을 푼다(안쪽부터) — 줄표 틀은 줄표로, 감싸기만 하는 틀은 그 글자로, 나머지(각주·국기)는 지운다. ⚠ 모르는 틀을 줄표로 읽지 않는다 —
 * "2015–2019{{efn|…}}"가 끝나지 않은 소속이 돼 옛 구단이 지금 소속이 된다.
 */
function unwrapTemplates(text) {
  let out = text;
  for (let i = 0; i < 4; i++) {
    out = out.replace(/\{\{([^{}]*)\}\}/gu, (whole, body) => {
      const [name, ...args] = body.split(/\|(?![^[\]]*\]\])/u);
      if (/^\s*infobox/iu.test(name)) return whole;
      if (DASH_TEMPLATE.test(name.trim())) return "–";
      return PLAIN_TEMPLATE.test(name.trim()) ? (args.at(-1) ?? "") : "";
    });
  }
  return out.replace(/&(?:ndash|mdash|#8211|#8212|#x2013|#x2014);|[−‒―]/giu, "–").replace(/&(?:nbsp|thinsp|#160);/giu, " ");
}

/** 구단이 아닌 칸 — 링크 없이 적은 "Free agent" */
const NO_CLUB = /^(?:free agent|unattached|without (?:a )?club|retired)$/iu;
/** 2군·유스 팀의 문서 제목 — 1군과 함께 열려 있으면 소속은 1군이다 */
const RESERVE_PAGE = /(?<!Willem )\b(?:II|III|B|C|U-?\d\d|Next Gen|Futuro|Castilla|Mestalla|Atl[eè]tic|Jong \p{L}+|Reserves?|Academy|Under-\d\d)\b(?:\s*\([^)]*\))?$|^Jong\b|\b(?:Reserves|Academy)\b/u;

/** 구단 칸 → 문서 제목. 링크가 없으면(문서 없는 구단) 적힌 글자 */
function clubPage(cell) {
  const link = /\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/u.exec(cell);
  if (link) return link[1].replace(/#.*$/u, "").replace(/_/gu, " ").trim() || null;
  const plain = cell.replace(/[→'[\]]/gu, "").replace(/\((?:loan|dual)[^)]*\)/giu, "").trim();
  return plain && !NO_CLUB.test(plain) ? plain : null;
}

/**
 * 정보상자 → 지금 소속(순수 함수). 성인 경력(`yearsN`·`clubsN`)만 본다 — 유스·국가대표·지도자 칸은 이름이 다르다.
 * 지금 소속은 **끝 연도가 없는** 칸이다("2023–"). 임대("→ [[구단]] (loan)")와 보유 구단이 함께 열려 있으면 둘을 가른다.
 * @param {string} wikitext 문서의 첫 절
 * 아직 시작하지 않은 칸(내년 연도로 미리 적은 이적)은 세지 않는다.
 * @param {number} [year] 올해
 * @returns {{ current: string | null, owner: string | null, since: number | null, former: string[], open: string[], borrowed: { page: string, end: number | null }[] } | null}
 *   `current` 지금 뛰는 구단(임대 중이면 임대 구단) · `owner` 임대 중일 때만 보유 구단 · `since` 지금 구단의 시작 연도 ·
 *   `former` 끝난 소속(지금 소속과 같은 구단은 뺀다). 전부 문서 제목이다.
 *   `open` 끝나지 않은 칸 전부 · `borrowed` `former` 중 임대로만 뛴 구단과 끝난 해.
 *   축구 정보상자나 성인 경력 칸이 없으면 null(모른다). 경력은 있는데 열린 칸이 없으면 `current: null`(소속이 없다 — 은퇴·자유계약)
 */
export function parseInfobox(wikitext, year = new Date().getUTCFullYear()) {
  if (!/\{\{\s*infobox football biography/iu.test(wikitext)) return null;
  const text = unwrapTemplates(stripRefs(wikitext));
  const cells = new Map();
  // 한 줄에 여러 칸을 적는 문서도 있다("| years1 = 2012– | clubs1 = [[A|B]]") — 링크 안의 `|`는 칸의 끝이 아니다
  for (const m of text.matchAll(/\|\s*((?:years|clubs)\d+)\s*=[ \t]*((?:\[\[[^\]]*\]\]|\{\{[^{}]*\}\}|[^|\n])*)/giu)) {
    const key = m[1].toLowerCase();
    if (!cells.has(key)) cells.set(key, m[2].trim());
  }
  const spells = [...cells.keys()]
    .filter((k) => k.startsWith("years"))
    .map((k) => Number(k.slice(5)))
    .sort((a, b) => a - b)
    .flatMap((i) => {
      const cell = cells.get(`clubs${i}`);
      const page = cell ? clubPage(cell) : null;
      if (!page) return [];
      const years = cells.get(`years${i}`).trim();
      const start = Number(/\d{4}/u.exec(years)?.[0]) || null;
      if (start !== null && start > year) return [];
      return [{ page, start, end: Number(/[–—-]\s*(\d{4})/u.exec(years)?.[1]) || start, open: /(?:[–—-]|present)\s*$/iu.test(years), loan: /→|\bloan\b/iu.test(cell) }];
    });
  if (!spells.length) return null;
  const openAll = spells.filter((s) => s.open);
  const firstTeams = openAll.filter((s) => !RESERVE_PAGE.test(s.page));
  const open = firstTeams.length ? firstTeams : openAll;
  const own = open.filter((s) => !s.loan).at(-1) ?? null;
  // 임대 칸 뒤에 더 늦게 시작한 소유 칸이 열려 있으면 임대는 끝난 것이다(닫는 것을 잊은 칸)
  const lent = open.filter((s) => s.loan).at(-1) ?? null;
  const loan = lent && own && open.indexOf(own) > open.indexOf(lent) && (own.start ?? 0) > (lent.start ?? 0) ? null : lent;
  const now = loan ?? own;
  const nowPages = new Set([loan?.page, own?.page].filter(Boolean));
  const former = [...new Set(spells.filter((s) => !nowPages.has(s.page)).map((s) => s.page))];
  return {
    current: now?.page ?? null,
    owner: loan && own && own.page !== loan.page ? own.page : null,
    since: now?.start ?? null,
    former,
    open: [...new Set(openAll.map((s) => s.page))],
    borrowed: former.filter((p) => spells.every((s) => s.page !== p || s.loan)).map((p) => ({ page: p, end: spells.filter((s) => s.page === p).at(-1).end })),
  };
}

/** 묻는 제목 → 답의 제목(정규화·넘겨주기를 따라간다) */
function titleResolver(query) {
  const next = new Map([...(query?.normalized ?? []), ...(query?.redirects ?? [])].map((m) => [m.from, m.to]));
  return (title) => {
    let cur = title;
    for (let i = 0; i < 4 && next.has(cur); i++) cur = next.get(cur);
    return cur;
  };
}

/**
 * 문서 제목들 → 정보상자. 문서가 없거나 축구 정보상자가 없으면 값이 null이다. 받지 못한 제목은 `failed`에 담는다.
 * @param {string[]} titles
 * @returns {Promise<{ boxes: Map<string, ReturnType<typeof parseInfobox>>, failed: Map<string, Error> }>}
 */
export async function infoboxesOf(titles, fetchImpl = fetch) {
  const boxes = new Map();
  const partial = new Map();
  const failed = await inWikiBatches(
    titles,
    (part) => getWikiJson(ENWIKI_API, { action: "query", formatversion: "2", prop: "revisions", rvprop: "content", rvslots: "main", rvsection: "0", redirects: "1", titles: part.join("|") }, fetchImpl, BATCH_TIMEOUT_MS),
    (got, part) => {
      // 오류 응답은 200으로 온다 — "문서가 없다"로 읽으면 옛 소속이 든 위키데이터로 넘어간다
      if (!got?.query) throw new Error(`위키백과 응답 오류: ${got?.error?.code ?? "본문 없음"}`);
      const resolve = titleResolver(got.query);
      const pageOf = new Map((got.query.pages ?? []).map((p) => [p.title, p]));
      for (const t of part) {
        const page = pageOf.get(resolve(t));
        const text = page?.revisions?.[0]?.slots?.main?.content;
        // 문서는 있는데 본문이 오지 않았다(나눠 온 응답) — "문서가 없다"가 아니라 받지 못한 것이다
        if (page && !page.missing && typeof text !== "string") partial.set(t, new Error("위키백과 응답에 본문이 없다"));
        else boxes.set(t, text ? parseInfobox(text) : null);
      }
    },
  );
  return { boxes, failed: new Map([...failed, ...partial]) };
}

/**
 * 문서 제목들 → 위키데이터 항목 id(넘겨주기를 따라간다 — "FC Nuremberg" → 1. FC 뉘른베르크). 항목이 없으면 담지 않는다.
 * @returns {Promise<{ ids: Map<string, string>, failed: Map<string, Error> }>}
 */
export async function itemIdsOf(titles, fetchImpl = fetch) {
  const ids = new Map();
  const failed = await inWikiBatches(
    titles,
    (part) => getWikiJson(ENWIKI_API, { action: "query", formatversion: "2", prop: "pageprops", ppprop: "wikibase_item", redirects: "1", titles: part.join("|") }, fetchImpl, BATCH_TIMEOUT_MS),
    (got, part) => {
      if (!got?.query) throw new Error(`위키백과 응답 오류: ${got?.error?.code ?? "본문 없음"}`);
      const resolve = titleResolver(got.query);
      const idOf = new Map((got.query.pages ?? []).map((p) => [p.title, p.pageprops?.wikibase_item]));
      for (const t of part) {
        const id = idOf.get(resolve(t));
        if (typeof id === "string") ids.set(t, id);
      }
    },
  );
  return { ids, failed };
}

/** 본문 검색 → 문서들(제목·항목 id), 검색 순서대로 */
export async function searchArticles(query, fetchImpl = fetch, limit = 5) {
  const got = await getWikiJson(ENWIKI_API, { action: "query", formatversion: "2", generator: "search", gsrsearch: query, gsrlimit: String(limit), gsrnamespace: "0", prop: "pageprops", ppprop: "wikibase_item" }, fetchImpl);
  if (got?.error) throw new Error(`위키백과 응답 오류: ${got.error.code}`);
  return (got?.query?.pages ?? [])
    .sort((a, b) => (a.index ?? 0) - (b.index ?? 0))
    .flatMap((p) => (typeof p.pageprops?.wikibase_item === "string" ? [{ title: p.title, id: p.pageprops.wikibase_item }] : []));
}
