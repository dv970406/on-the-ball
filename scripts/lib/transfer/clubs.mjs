/**
 * 구단 사전.
 * 완전할 필요는 없다 — 못 찾으면 clubs 가 비는 것뿐이고, 원문은 그대로 보존된다.
 * 표기 흔들림(Man Utd / Manchester United / #MUFC)을 정규 명칭으로 모으는 게 목적이다.
 */
import { escapeRe } from "./util.mjs";

const CLUB_ALIASES = {
  "Arsenal": ["Arsenal", "#AFC", "Gunners"],
  "Aston Villa": ["Aston Villa", "Villa", "#AVFC"],
  "Bournemouth": ["Bournemouth", "#AFCB"],
  "Brentford": ["Brentford", "#BFC"],
  "Burnley": ["Burnley", "#BurnleyFC"],
  "Brighton": ["Brighton", "Brighton & Hove Albion", "#BHAFC"],
  "Chelsea": ["Chelsea", "#CFC"],
  "Crystal Palace": ["Crystal Palace", "Palace", "#CPFC"],
  "Everton": ["Everton", "#EFC"],
  "Fulham": ["Fulham", "#FFC"],
  "Leeds United": ["Leeds United", "Leeds", "#LUFC"],
  "Liverpool": ["Liverpool", "#LFC"],
  "Manchester City": ["Manchester City", "Man City", "#MCFC"],
  "Manchester United": ["Manchester United", "Man Utd", "Man United", "#MUFC"],
  "Newcastle United": ["Newcastle United", "Newcastle", "#NUFC"],
  "Nottingham Forest": ["Nottingham Forest", "Forest", "#NFFC"],
  "Sunderland": ["Sunderland", "#SAFC"],
  "Tottenham Hotspur": ["Tottenham Hotspur", "Tottenham", "Spurs", "#THFC"],
  "West Ham United": ["West Ham United", "West Ham", "#WHUFC"],
  "Wolves": ["Wolves", "Wolverhampton", "#WWFC"],
  "Ipswich Town": ["Ipswich Town", "Ipswich"],
  "Southampton": ["Southampton", "#SaintsFC"],
  "Coventry City": ["Coventry City", "Coventry"],
  // "Hull" 단독도 이적 보도에서는 헐 시티다 — 없으면 판정자가 읽은 "Hull"이 위키데이터 조회로 넘어가 같은 구단이 두 코드
  //   (`hull-city`·`hull`)로 갈렸다(관심 구단에 헐 시티가 두 번 실렸다). 럭비 리그 구단(`ALIAS_NOT_FOLLOWED`)은 뺀다.
  "Hull City": ["Hull City", "Hull"],
  "West Bromwich Albion": ["West Bromwich Albion", "West Brom", "#WBA"],

  "Real Madrid": ["Real Madrid", "#RealMadrid"],
  "Barcelona": ["Barcelona", "Barca", "Barça", "#FCB"],
  "Atletico Madrid": ["Atletico Madrid", "Atlético Madrid", "Atletico"],
  "Sevilla": ["Sevilla"],
  "Valencia": ["Valencia"],
  "Villarreal": ["Villarreal"],
  "Celta Vigo": ["Celta Vigo", "Celta"],
  "Real Sociedad": ["Real Sociedad"],
  "Athletic Club": ["Athletic Club", "Athletic Bilbao"],
  "Real Betis": ["Real Betis", "Betis"],
  "Getafe": ["Getafe"],
  "Osasuna": ["Osasuna"],
  "Espanyol": ["Espanyol"],
  "Levante": ["Levante"],
  "Alaves": ["Alaves", "Alavés", "Deportivo Alavés", "Deportivo Alaves"],
  "Rayo Vallecano": ["Rayo Vallecano", "Rayo"],
  "Elche": ["Elche"],
  "Malaga": ["Malaga", "Málaga"],
  // ⚠ "Deportivo" 단독은 싣지 않는다 — Deportivo Cali·Saprissa 같은 다른 구단과 스페인어 일반어("director deportivo")를 잡는다
  "Deportivo La Coruna": ["Deportivo La Coruna", "Deportivo La Coruña", "Deportivo de La Coruña", "RC Deportivo", "Depor"],
  // ⚠ "Racing" 단독은 아르헨티나 Racing Club과 겹친다
  "Racing Santander": ["Racing Santander", "Racing de Santander"],

  "AC Milan": ["AC Milan", "Milan"],
  "Inter": ["Inter Milan", "Internazionale", "Inter"],
  "Juventus": ["Juventus", "Juve"],
  "Napoli": ["Napoli"],
  "Roma": ["AS Roma", "Roma"],
  "Lazio": ["Lazio"],
  "Atalanta": ["Atalanta"],
  "Fiorentina": ["Fiorentina"],
  "Udinese": ["Udinese"],
  "Bologna": ["Bologna"],
  "Torino": ["Torino"],
  "Genoa": ["Genoa"],
  "Sassuolo": ["Sassuolo"],
  "Cagliari": ["Cagliari"],
  "Parma": ["Parma"],
  "Lecce": ["Lecce"],
  "Como": ["Como 1907", "Como"],
  "Monza": ["Monza"],
  "Venezia": ["Venezia"],
  "Frosinone": ["Frosinone"],

  "Bayern Munich": ["Bayern Munich", "Bayern", "#FCBayern"],
  "Borussia Dortmund": ["Borussia Dortmund", "Dortmund", "#BVB"],
  "RB Leipzig": ["RB Leipzig", "Leipzig"],
  "Bayer Leverkusen": ["Bayer Leverkusen", "Leverkusen"],
  "Eintracht Frankfurt": ["Eintracht Frankfurt", "Frankfurt"],
  "VfB Stuttgart": ["VfB Stuttgart", "Stuttgart"],
  "SC Freiburg": ["SC Freiburg", "Freiburg"],
  "Werder Bremen": ["Werder Bremen", "Bremen"],
  "Borussia Monchengladbach": ["Borussia Mönchengladbach", "Borussia Monchengladbach", "Mönchengladbach", "Monchengladbach", "Gladbach"],
  "Mainz": ["FSV Mainz 05", "Mainz 05", "Mainz"],
  "Hoffenheim": ["TSG Hoffenheim", "1899 Hoffenheim", "Hoffenheim"],
  "FC Augsburg": ["FC Augsburg", "Augsburg"],
  "Schalke": ["FC Schalke 04", "Schalke 04", "Schalke"],
  "Hamburger SV": ["Hamburger SV", "Hamburg", "HSV"],
  "Union Berlin": ["Union Berlin"],
  "SC Paderborn": ["SC Paderborn 07", "SC Paderborn", "Paderborn"],
  "FC Koln": ["1. FC Köln", "FC Köln", "FC Koln", "Köln", "Koln", "Cologne"],
  "SV Elversberg": ["SV Elversberg", "Elversberg"],

  "Paris Saint-Germain": ["Paris Saint-Germain", "Paris Saint Germain", "Paris St-Germain", "Paris St Germain", "PSG", "#PSG"],
  "Marseille": ["Olympique de Marseille", "Marseille", "OM"],
  "Lyon": ["Olympique Lyonnais", "Lyon", "OL"],
  "Monaco": ["AS Monaco", "Monaco"],
  "Lille": ["Lille", "LOSC"],
  "Rennes": ["Stade Rennais", "Rennes"],
  "Nice": ["OGC Nice"],
  // ⚠ 일반 영단어와 같은 이름은 풀네임만 싣는다 — 매칭이 대소문자를 무시해 "lens"·"angers"가 구단이 된다
  "Lens": ["RC Lens"],
  "Angers": ["Angers SCO"],
  "Strasbourg": ["RC Strasbourg", "Strasbourg"],
  "Toulouse": ["Toulouse"],
  "Lorient": ["Lorient"],
  "Brest": ["Stade Brestois", "Brest"],
  "Auxerre": ["Auxerre"],
  "Troyes": ["ESTAC Troyes", "Troyes"],
  "Le Havre": ["Le Havre"],
  "Paris FC": ["Paris FC"],
  "Le Mans": ["Le Mans"],

  "Ajax": ["Ajax"],
  "PSV": ["PSV Eindhoven", "PSV"],
  "Feyenoord": ["Feyenoord"],
  "Benfica": ["Benfica"],
  "Porto": ["FC Porto", "Porto"],
  // ⚠ 홀로 쓴 "Sporting"은 이적 보도에서 스포르팅 CP다 — 사전에 없으면 위키데이터 조회로 넘어가 스포르팅 히혼으로 풀렸다(재실행:
  //   "Sporting 소속 이나시우"가 "스포르팅 히혼 소속"이 됐다). 직함·다른 구단(`ALIAS_NOT_FOLLOWED`)은 뺀다.
  "Sporting CP": ["Sporting CP", "Sporting Lisbon", "Sporting"],
  "Sporting Gijon": ["Sporting Gijon", "Sporting Gijón", "Sporting de Gijón"],
  "Sporting Kansas City": ["Sporting Kansas City", "Sporting KC"],
  "Club Brugge": ["Club Brugge", "Brugge"],
  "Galatasaray": ["Galatasaray"],
  "Fenerbahce": ["Fenerbahce", "Fenerbahçe"],
  // 사전 밖이면 위키데이터 레이블("베식타시 JK")로 그려진다 — 한국어 표기는 glossary-ko.json의 clubs가 정한다
  "Besiktas": ["Besiktas", "Beşiktaş", "Besiktas JK", "Beşiktaş JK"],
  "Trabzonspor": ["Trabzonspor"],
  // ⚠ "Braga" 단독도 이적 보도에서는 SC 브라가다 — "Sporting Braga"가 스포르팅 CP로 잡히지 않게 긴 별칭을 함께 둔다.
  //   도시를 가리키는 문형("born in Braga"·"in Braga")은 뺀다(`ALIAS_NOT_PRECEDED`)
  "Braga": ["SC Braga", "Sporting Braga", "Sporting de Braga", "Braga"],
  "Celtic": ["Celtic"],
  "Rangers": ["Rangers"],
  // 사우디 구단은 하이픈 표기("Al-Hilal")가 흔하다 — 없으면 판정자가 읽은 "Al-Hilal"이 위키데이터로 넘어가 같은 구단이
  //   두 코드로 갈린다("Hull"과 같은 사고)
  "Al Hilal": ["Al Hilal", "Al-Hilal"],
  "Al Nassr": ["Al Nassr", "Al-Nassr"],
  // ⚠ "Ittihad" 단독은 싣지 않는다 — Ittihad Kalba·Ittihad Tanger 같은 다른 구단의 머리다.
  //   "Al Ittihad" 뒤에 도시가 붙은 다른 나라 구단("Al-Ittihad Kalba"·"Al Ittihad Tripoli")은 `ALIAS_NOT_FOLLOWED`가 뺀다
  "Al Ittihad": ["Al Ittihad", "Al-Ittihad", "Al Ittihad Jeddah"],
  // ⚠ 이집트의 알아흘리는 철자가 "Al Ahly"라 여기 걸리지 않는다(낱말 경계 — 아래 가로채기 항목도 둔다).
  //   카타르·바레인·UAE의 동명 구단("Al Ahli Doha"·"Shabab Al Ahli")은 `ALIAS_NOT_FOLLOWED`·`ALIAS_NOT_PRECEDED`가 뺀다
  "Al Ahli": ["Al Ahli", "Al-Ahli", "Al Ahli Saudi", "Al-Ahl"], // "Al-Ahl" — BBC 칼럼이 이렇게 적는다
  "Al Ettifaq": ["Al Ettifaq", "Al-Ettifaq", "Ettifaq"],
  "Al Qadsiah": ["Al Qadsiah", "Al-Qadsiah", "Al Qadisiyah", "Al-Qadisiyah"],
  "Philadelphia Union": ["Philadelphia Union"],

  // ── 잉글랜드 하부 리그 ─────────────────────────────────────────────────
  // 프리셋이 없다 — 원문 영문명으로, 엠블럼 없이 표시된다. 사전에 두는 이유는 글의 소속팀·행선지를
  // 알아보기 위해서다(없으면 "Watford confirm X"의 행선지를 읽지 못한다).
  // ⚠ 일반 영단어와 같은 이름은 풀네임만 — "reading"·"derby"·"boro"는 구단이 아닐 때가 더 많다.
  "Watford": ["Watford"],
  "Norwich City": ["Norwich City", "Norwich"],
  "Middlesbrough": ["Middlesbrough"],
  "Sheffield United": ["Sheffield United"],
  "Sheffield Wednesday": ["Sheffield Wednesday"],
  "Leicester City": ["Leicester City", "Leicester"],
  "Stoke City": ["Stoke City", "Stoke"],
  "Swansea City": ["Swansea City", "Swansea"],
  "Cardiff City": ["Cardiff City", "Cardiff"],
  "Millwall": ["Millwall"],
  "Bristol City": ["Bristol City"],
  "Preston North End": ["Preston North End", "Preston"],
  "Derby County": ["Derby County"],
  "Blackburn Rovers": ["Blackburn Rovers", "Blackburn"],
  "Portsmouth": ["Portsmouth"],
  "Oxford United": ["Oxford United"],
  "Charlton Athletic": ["Charlton Athletic", "Charlton"],
  "Wrexham": ["Wrexham"],
  "Birmingham City": ["Birmingham City"],
  "Luton Town": ["Luton Town", "Luton"],
  "Plymouth Argyle": ["Plymouth Argyle", "Plymouth"],
  "Reading": ["Reading FC"],
  "Boca Juniors": ["Boca Juniors", "Boca Junior"],
  "Corinthians": ["SC Corinthians Paulista", "Sport Club Corinthians Paulista", "Corinthians Paulista", "Corinthians"],
  "Estudiantes": ["Estudiantes de La Plata", "Estudiantes La Plata", "Estudiantes"],
  "Union Saint-Gilloise": ["Royale Union Saint-Gilloise", "Union Saint-Gilloise", "Union St.-Gilloise", "Union St Gilloise", "Union SG"],
  "Willem II": ["Willem II Tilburg", "Willem II"],
  "FC Copenhagen": ["FC Copenhagen", "FC København"],

  // ── 동명 구단(가로채기용) ────────────────────────────────────────────
  // 위 구단의 짧은 별칭을 품은 **다른** 구단들이다. 긴 별칭이 먼저 매칭되어 자리를 지우므로
  // "Inter Miami"가 인테르로, "Queens Park Rangers"가 레인저스로 잡히지 않는다.
  // ⚠ 프리셋(club-presets.json)에 올리지 않는다 — 이름은 원문 영문 그대로, 엠블럼 없이 표시된다.
  "Inter Miami": ["Inter Miami"],
  "Atletico Mineiro": ["Atletico Mineiro", "Atlético Mineiro"],
  "Atletico Nacional": ["Atletico Nacional", "Atlético Nacional"],
  // 판정자가 읽은 구단 이름도 이 사전으로 풀린다 — 항목이 없으면 프랑스 3부 구단으로 간 선수가 "아틀레티코 마드리드행"이 된다(운영)
  "Paris 13 Atletico": ["Paris 13 Atletico", "Paris 13 Atlético"],
  "Cercle Brugge": ["Cercle Brugge"],
  "Defensor Sporting": ["Defensor Sporting"],
  "Queens Park Rangers": ["Queens Park Rangers", "QPR"],
  "Forest Green Rovers": ["Forest Green Rovers", "Forest Green"],
  "Newcastle Jets": ["Newcastle Jets"],
  "Arsenal de Sarandi": ["Arsenal de Sarandí", "Arsenal de Sarandi"],
  "Liverpool Montevideo": ["Liverpool Montevideo", "Liverpool FC Montevideo"],
  "Everton de Vina del Mar": ["Everton de Viña del Mar", "Everton de Vina del Mar", "Everton de Viña", "Everton de Vina"],
  "Barcelona SC": ["Barcelona SC", "Barcelona Sporting Club"],
  "Deportivo Cali": ["Deportivo Cali"],
  "Deportivo Saprissa": ["Deportivo Saprissa"],
  "Rayo Majadahonda": ["Rayo Majadahonda"],
  "Dinamo Brest": ["Dinamo Brest"],
  "OL Reign": ["OL Reign"],
  "Viktoria Koln": ["Viktoria Köln", "Viktoria Koln"],
  "Fortuna Koln": ["Fortuna Köln", "Fortuna Koln"],
  // 이집트 구단 — 사우디 "Al Ahli"와 다른 구단이다
  "Al Ahly": ["Al Ahly", "Al-Ahly"],
  // 카타르·이집트·리비아에도 같은 이름이 있다 — 나라가 붙은 표기는 사우디 알이티하드가 아니다
  "Al Ittihad Alexandria": ["Al Ittihad Alexandria", "Al-Ittihad Alexandria"],
};

/**
 * 대소문자를 구분해 매칭하는 별칭 — 영어·스페인어 일반어와 같은 철자다.
 * ⚠ 나머지는 대소문자를 무시한다(해시태그·소문자 표기를 받으려고). 이 목록은 "소문자로 쓰이면 구단이 아닌" 것만이다:
 *   "spurs"(동사), "villa"(별장), "palace"·"forest", "hull"(선체), 스페인어 "como"·"rayo"·"levante", "om"·"ol".
 */
const CASE_SENSITIVE = new Set(["Como", "Rayo", "Levante", "Spurs", "OM", "OL", "Villa", "Forest", "Palace", "Sporting", "Hull", "Estudiantes"]);
/**
 * 별칭 바로 뒤에 오면 그 구단이 아닌 낱말 — "Sporting director"(직함)·"Sporting Club de …"(다른 구단 이름의 머리),
 * "Hull KR"·"Hull FC"(럭비 리그 구단 — 헐 시티는 "Hull City"로 먼저 잡힌다)
 */
const ALIAS_NOT_FOLLOWED = {
  Sporting: String.raw`(?!\s+(?:[Dd]irectors?|[Cc]lub|Charleroi|Cristal|Braga|Life|News|[Cc]hief|[Dd]epartment))`,
  Hull: String.raw`(?!\s+(?:KR\b|FC\b|Kingston|Rovers))`,
  // 아랍 구단 이름은 나라마다 겹친다 — 뒤에 도시가 붙으면 사우디 구단이 아니다(Al-Ittihad Kalba는 UAE, Al Ahli Doha는 카타르,
  //   Al-Hilal Omdurman은 수단). 하이픈 표기와 띄어쓴 표기에 같은 규칙을 건다(아래 `sameRule`)
  ...sameRule(["Al Ittihad", "Al-Ittihad"], String.raw`(?![\s-]+(?:Kalba|Tripoli|Alexandria|Aleppo|Misrata|Benghazi|Doha|Manama)\b)`),
  // "de Mérida" · "de Río Cuarto"는 다른 구단이다
  Estudiantes: String.raw`(?!\s+de\s+(?!La\s+Plata))`,
  ...sameRule(["Al Ahli", "Al-Ahli", "Al-Ahl"], String.raw`(?![\s-]+(?:Doha|Manama|Tripoli|Benghazi|Amman|Dubai|Sanaa|Aleppo|Bahrain|Qatar)\b)`),
  ...sameRule(["Al Hilal", "Al-Hilal"], String.raw`(?![\s-]+(?:Omdurman|Benghazi|Port\s+Sudan|Kadougli)\b)`),
  ...sameRule(["Al Nassr", "Al-Nassr"], String.raw`(?![\s-]+(?:Dubai|Benghazi|Oman)\b)`),
};
/**
 * 별칭 바로 앞에 오면 그 구단이 아닌 낱말 — 다른 구단 이름의 꼬리("Shabab Al Ahli"는 UAE 구단)이거나,
 * 도시 이름으로 쓰인 자리("born in Braga").
 * ⚠ "from Braga"·"to Braga"·"at Braga"는 구단이다(이적 문형) — 도시로 읽히는 전치사만 막는다.
 */
const ALIAS_NOT_PRECEDED = {
  ...sameRule(["Al Ahli", "Al-Ahli"], String.raw`(?<!Shabab[\s-]+)`),
  Braga: String.raw`(?<!\b(?:[Ii]n|[Nn]ear|[Oo]utside|[Bb]orn|[Cc]ity\s+of|[Tt]own\s+of|[Dd]istrict\s+of)\s+)`,
};
function sameRule(aliases, re) {
  return Object.fromEntries(aliases.map((a) => [a, re]));
}

/**
 * 구단명 바로 뒤에 오면 **그 구단이 아니다** — 여자팀·2군·유스팀이다.
 * ⚠ 남자 1군으로 잡으면 글에 남자팀 엠블럼과 한국어명이 붙어 사실과 다른 표기가 된다.
 *   구단으로 세지 않되 자리는 지워서, 짧은 별칭이 다시 잡지 못하게 한다.
 */
const NOT_FIRST_TEAM = /^[\s-]*(?:Women|Ladies|Femenino|Feminino|Féminines|Frauen|WFC|II\b|B\b|U-?\d{2}\b|Castilla|Atl[eè]tic|Mestalla|Next\s+Gen|Futuro|Futures|Academy|Youth|Reserves)/;


/**
 * 낱말 경계 — 유니코드 글자·숫자·결합 문자가 이어지지 않는 자리.
 * ⚠ `\b`를 쓰지 않는다 — JS의 `\b`는 `u` 플래그에서도 ASCII 낱말 문자만 본다. 그래서 비ASCII 글자로 끝나는 별칭
 *   ("Beşiktaş"·"Arsenal de Sarandí")은 단독 표기에서 끝 경계가 성립하지 않아 못 잡고(짧은 별칭 "Arsenal"이 대신 잡혔다),
 *   ASCII 별칭은 악센트 글자 앞에서 낱말이 끝난 것으로 보여 "Interés"가 인테르가 된다.
 */
const WORD_START = String.raw`(?<![\p{L}\p{N}\p{M}_])`;
const WORD_END = String.raw`(?![\p{L}\p{N}\p{M}_])`;

/** 긴 별칭부터 매칭해야 "Manchester United" 가 "Manchester City" 로 오인되지 않는다 */
const ALIAS_INDEX = Object.entries(CLUB_ALIASES)
  .flatMap(([canonical, aliases]) => aliases.map((alias) => ({ alias, canonical })))
  .sort((a, b) => b.alias.length - a.alias.length)
  // 정규식은 한 번만 만든다 — 호출마다 별칭 수백 개를 컴파일하면 원본보다 1.5배 느려졌다
  .map(({ alias, canonical }) => ({
    canonical,
    alias,
    // ⚠ 해시태그는 끝 경계를 따로 둔다 — 없으면 "#FCBayern"이 "#FCB"(바르셀로나)에 걸린다(실제 수집 글 2건)
    re: new RegExp(
      alias.startsWith("#")
        ? `${escapeRe(alias)}(?![A-Za-z0-9_])`
        : `${ALIAS_NOT_PRECEDED[alias] ?? ""}${WORD_START}${escapeRe(alias)}${WORD_END}${ALIAS_NOT_FOLLOWED[alias] ?? ""}`,
      CASE_SENSITIVE.has(alias) ? "gu" : "giu",
    ),
  }));

export function detectClubs(text) {
  const found = new Set();
  let masked = text;
  for (const { canonical, re } of ALIAS_INDEX) {
    re.lastIndex = 0;
    let hit = false;
    let any = false;
    for (const m of masked.matchAll(re)) {
      any = true;
      if (!NOT_FIRST_TEAM.test(masked.slice(m.index + m[0].length))) hit = true;
    }
    if (!any) continue;
    if (hit) found.add(canonical);
    // 매칭된 부분을 지워 짧은 별칭이 같은 자리를 다시 잡지 않게 한다
    masked = masked.replace(re, " ");
  }
  return [...found];
}

/**
 * 별칭 하나를 통째로 받아 정규 영문명으로 바꾼다 — 별칭이 아니면 그대로 돌려준다.
 * 저장된 판정의 구단 이름(`verdict_from`·`verdict_to`·`verdict_suitors`)은 판정한 날의 사전으로 정규화돼 있다 →
 * 사전에 별칭을 더한 뒤에도 옛 판정이 옛 이름으로 남아 같은 구단이 두 코드로 갈린다. 딜 파생이 읽을 때 이것으로 다시 맞춘다.
 * ⚠ 대소문자 구분 별칭("Hull"·"Villa")은 그 철자 그대로일 때만 바꾼다(`detectClubs`와 같은 판정).
 */
export function canonicalClubName(name) {
  const t = name.trim();
  const hit = ALIAS_INDEX.find((a) => (CASE_SENSITIVE.has(a.alias) ? a.alias === t : a.alias.toLowerCase() === t.toLowerCase()));
  return hit ? hit.canonical : name;
}

/**
 * 모델이 구단으로 옮겨 적은 말이 가리키는 사전 구단 — 해시태그 약자("#NUFC")에서 "#"을 떼고 옮긴 것("NUFC")까지 읽는다.
 * 약자만으로는 본문에서 구단으로 세지 않으므로(`detectClubs`), 구단이라고 이미 정해진 자리에서만 쓴다.
 * ⚠ 뜻이 갈리는 약자는 "#" 없이 받지 않는다 — FCB는 독일 기자의 글에서 바이에른이고, AFC는 아시아축구연맹이다.
 */
const AMBIGUOUS_SHORT = new Set(["AFC", "BFC", "CFC", "EFC", "FFC", "FCB", "WBA"]);
export function namedClub(name) {
  const t = String(name ?? "").trim();
  return detectClubs(t)[0] ?? (AMBIGUOUS_SHORT.has(t) ? null : ALIAS_INDEX.find((a) => a.alias === `#${t}`)?.canonical) ?? null;
}

export function isClubName(s) {
  const t = s.trim().toLowerCase();
  return ALIAS_INDEX.some((a) => a.alias.toLowerCase() === t);
}

/** 사전에 오른 정규 영문명 전부 — 엠블럼 스크립트가 API의 줄인 이름("Derby")을 정규명("Derby County")으로 풀 때 쓴다 */
export function knownClubNames() {
  return Object.keys(CLUB_ALIASES);
}

/** 사전에 오른 정규 영문명인가(검사용) — 별칭이 풀네임뿐인 구단("Angers SCO")도 있어 매칭으로는 판정할 수 없다 */
export function isKnownClub(canonical) {
  return Object.hasOwn(CLUB_ALIASES, canonical);
}
