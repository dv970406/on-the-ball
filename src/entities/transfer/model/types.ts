import type { Database } from "@/types/database.types";

export type TransferDealRow = Database["public"]["Tables"]["transfer_deal"]["Row"];
export type TransferClubRow = Database["public"]["Tables"]["transfer_club"]["Row"];
export type TransferNewsRow = Database["public"]["Tables"]["transfer_news"]["Row"];
export type TransferDealWatchRow = Database["public"]["Tables"]["transfer_deal_watch"]["Row"];

/**
 * 'rumour' | 'talks' | … | 'collapsed' | 'denied' | 'unknown' — DB enum에서 생성된 타입이라 손으로 적지 않는다.
 * ⚠ `unknown`은 `transfer_news`에만 있는 값이다 — `transfer_deal.stage`는 CHECK가 그 값을 거부한다.
 *   그래도 타입은 enum 그대로라 `Record<TransferStage, …>` 맵이 그 키를 **`null`로** 채운다
 *   (`never`로 막으면 enum에 값이 늘 때 컴파일 에러가 나는 장치가 함께 죽는다).
 */
export type TransferStage = Database["public"]["Enums"]["transfer_stage"];

/**
 * 보드의 구간 — 순서·라벨은 `lib/stage.ts`가 갖는다.
 * ⚠ 단계(`TransferStage`)와 다르다. 단계 9개를 화면의 다섯 구간으로 접은 것이다.
 */
export type TransferGroupKey = "official" | "hwg" | "prog" | "rumor" | "dead";

/**
 * 상태 뱃지의 톤 — 단계를 화면의 표시로 접은 것(`합의 임박`·`협상 중`이 여러 단계를 담는다).
 * DB에 저장되지 않는 화면의 값이다. 톤을 늘리면 `Record<TransferStatus, …>` 맵(라벨·뱃지 클래스·공유 카드의 톤)이 컴파일 에러로
 * 누락을 드러낸다. 단계 → 톤의 매핑은 `lib/stage.ts`가 갖는다.
 * ⚠ 구간(`TransferGroupKey`)과도 다르다 — `prog` 구간 안에 `imminent`·`talks` 두 톤, `dead` 구간 안에 `dead`(결렬)·`denied`(부인) 두 톤이 있다.
 */
export type TransferStatus = "official" | "hwg" | "imminent" | "talks" | "rumor" | "dead" | "denied";

/**
 * 딜의 형태 — 완전 이적 · 임대 · 완전 영입 전환 · 진행 중 임대 · 조기 복귀 · 임대 연장. DB enum(`transfer_move_form`)에서 생성된 타입이다.
 * ⚠ 진행 중 임대(`loan_standing`)는 보도의 형태이고 딜에는 오지 않는다(DB CHECK) — 그래도 타입은 enum 그대로라 `Record<TransferDealForm, …>`
 *   맵이 그 키를 채운다(`TransferStage`의 `unknown`과 같은 판단 — 값이 늘면 맵이 컴파일 에러로 누락을 드러낸다).
 * 단계(`TransferStage`)와 직교한다 — 단계는 진전, 형태는 거래의 모양이다. 라벨·표지는 `lib/deal-form.ts`가 갖는다.
 */
export type TransferDealForm = Database["public"]["Enums"]["transfer_move_form"];
/** 임대에 붙은 완전 이적 조항 — 옵션 · 의무. DB enum(`transfer_loan_clause`)에서 생성된 타입이다 */
export type TransferLoanClause = Database["public"]["Enums"]["transfer_loan_clause"];

/** 보드 정렬 — URL `?sort=`가 소유한다. 해석은 `lib/league.ts`의 `parseTransferSort` */
export type TransferSort = "latest" | "fee";

/**
 * 보드 목록의 조건 — 구간 탭 · 리그 · 구단 · 관심 · 형태 · 정렬 · 이름 검색. **서버가 이 조건으로 거르고 정렬해 한 페이지씩 준다**
 * (`buildBoardDealsQuery`). 주소가 소유하는 것은 검색어를 뺀 나머지다(`views/transfer-board`의 `BoardQuery`).
 * ⚠ 필드를 더하면 쿼리 키(`boardFilterKey`)·조건(`boardQuery`)·주소(`boardHref`)가 함께 넓어져야 한다 — 전부 필수 필드라
 *   리터럴로 만드는 자리는 컴파일 에러로 드러나지만, 키·조건은 그 함수들이 직접 챙긴다.
 */
export interface TransferBoardFilter {
  /** 구간 탭 — `null`은 전체(구간을 가르지 않는다) */
  stage: TransferGroupKey | null;
  league: TransferLeague | null;
  /** 구단 코드 — `null`은 전체 구단 */
  club: string | null;
  /** 관심 딜만 */
  watch: boolean;
  /** 형태 — `loan`이면 임대 계열만 */
  type: "loan" | null;
  sort: TransferSort;
  /** 이름 검색(`searchTerm`이 다듬은 값) — 빈 문자열이면 걸지 않는다 */
  search: string;
}

/**
 * 상세 보도 타임라인의 정렬 — 화면 안 토글이라 URL에 싣지 않는다(댓글 정렬과 같은 성격). 계산은 `lib/sort.ts`의 `sortReports`
 * - `credibility`: 출처의 공신력이 높은 순, 같은 등급끼리는 최신순
 * - `latest`: 게시 시각 최신순(서버가 준 순서와 같다)
 */
export type ReportSort = "credibility" | "latest";

/**
 * 5대 리그 — `transfer_club.league`의 CHECK와 **글자 하나까지 같아야 한다**
 * (마이그레이션 20260925000001). DB 컬럼이 enum이 아니라 `text + check`라 생성 타입에서
 * 뽑을 수 없어 여기 손으로 적는다 — 그래서 아래 배열과 이 유니온을 서로 대조한다.
 */
export type TransferLeague = "프리미어리그" | "분데스리가" | "라리가" | "세리에 A" | "리그 1";

/**
 * 리그 시트에 노출하는 순서.
 * ⚠ `as const satisfies`가 **없는 값**을 막고, 아래 망라성 가드가 **빠뜨린 값**을 막는다
 *   (`api-and-db.md`의 노출 순서 배열 + 망라성 가드 형태).
 */
export const TRANSFER_LEAGUES = [
  "프리미어리그",
  "라리가",
  "분데스리가",
  "세리에 A",
  "리그 1",
] as const satisfies readonly TransferLeague[];

/** ⚠ **타입 별칭만 선언하면 아무것도 검사하지 못한다** — 실제 값에 할당해야 컴파일러가 대조한다 */
const _LEAGUES_EXHAUSTIVE: Exclude<TransferLeague, (typeof TRANSFER_LEAGUES)[number]> extends never
  ? true
  : never = true;

export interface TransferClub {
  /** 엠블럼 파일명(`/crests/{code}.png`)이 이 값에서 유도된다 — `team.code`와 같은 판단 */
  code: TransferClubRow["code"];
  /** 정식명 — 한국어 표기가 있으면 한국어, 없으면 영문(`team.name`과 같은 규약) */
  name: TransferClubRow["name"];
  /** 약칭 — 목록 행·미니 카드·경로 블록이 쓴다. 정식명은 상세의 경로 카드만 */
  shortName: TransferClubRow["short_name"];
  /** 5대 리그 밖은 `null` — 리그 필터는 출발·행선지·관심 구단·임대 구단 중 하나가 일치하면 통과시킨다(`boardQuery`) */
  league: TransferLeague | null;
}

/**
 * 보도 한 건 — `transfer_news`의 공개 컬럼만 담는다.
 * ⚠ `body`(원문 전문)는 없다. anon·authenticated에 grant된 컬럼이 아니라 select에 실을 수 없다
 *   (`api-and-db.md` 이적 소식 절). 화면이 쓰는 요지는 `body_excerpt`(280자)다.
 */
export interface TransferReport {
  id: TransferNewsRow["id"];
  dealId: TransferNewsRow["deal_id"];
  /** 소스 id(`tg:romano`·`rss:bbc-football`…) — 보도 주체·매체 표기는 `lib/reporter.ts`가 푼다 */
  sourceId: TransferNewsRow["source_id"];
  /**
   * 귀속 등급 — 화면은 `cited`(가십 칼럼이 인용한 신문의 보도)만 가른다. 그때 보도 주체는 소스(칼럼 매체)가
   * 아니라 `attributedTo`의 신문이다(`lib/reporter.ts`). 나머지 값은 수집기의 판정 기록이라 화면이 읽지 않는다.
   */
  attribution: TransferNewsRow["attribution"];
  /** 계정·핸들(`fabrizioromano`) — 확증된 저자, `cited`면 칼럼이 적은 신문 표기(원문 그대로). 없으면 매체 피드다 */
  attributedTo: TransferNewsRow["attributed_to"];
  /** 수집기의 소스 등급 1·2(귀속·미러 판정에 쓴다). 화면의 출처 표시는 이 값이 아니라 `credibilityOf`다 */
  tier: TransferNewsRow["tier"];
  stage: TransferStage;
  feeAmount: TransferNewsRow["fee_amount"];
  feeCurrency: TransferNewsRow["fee_currency"];
  feeText: TransferNewsRow["fee_text"];
  publishedAt: TransferNewsRow["published_at"];
  /**
   * "원문" 링크 — **원저자의 주소를 우선한다**(`provenance_url` → 없으면 `url`).
   * 미러 채널(`tg:romano`)의 `url`은 미러 게시물이고 `provenance_url`이 기자의 원글이다.
   * 판정은 매퍼가 한 곳에서 한다 — 화면이 두 컬럼을 각자 고르지 않는다.
   */
  originalUrl: string | null;
  /**
   * 요지 — 한국어 요약(`summary_ko`, LLM)이 있으면 그것, 없으면 영문 원문 앞 280자(`body_excerpt`).
   * 둘 다 없으면 `null`. **고르는 판정은 매퍼 한 곳이 한다**(`originalUrl`과 같은 이유) — 화면은
   * `lang`을 그대로 붙여 스크린리더가 영문 발췌를 영어로 읽게 한다.
   */
  gist: ReportGist | null;
}

export interface ReportGist {
  text: string;
  lang: "ko" | "en";
}

export interface TransferDeal {
  id: TransferDealRow["id"];
  /** 추출된 영문 선수명 */
  player: TransferDealRow["player"];
  /** 한국어 표기 — 운영 사전(`players-ko.json`)에 있을 때만. 표시명은 `lib/player-name.ts`의 `playerName`이 단독으로 정한다 */
  playerKo: TransferDealRow["player_ko"];
  position: TransferDealRow["position"];
  birthYear: TransferDealRow["birth_year"];
  /** `^[A-Z]{3}$` */
  nationality: TransferDealRow["nationality"];
  /**
   * 출발·행선지 — 빈 칸의 문구(`FA`·`미확인`·`미정`·`외 N`)는 `lib/route-label.ts`가 단독으로 정한다.
   * ⚠ 출발은 **선수를 보유한 구단**이다(파는 쪽·빌려주는 쪽) — 임대 중인 선수도 임대 구단이 아니다. 조기 복귀만 임대 구단이 출발이다.
   */
  fromClub: TransferClub | null;
  toClub: TransferClub | null;
  /**
   * 딜의 형태 — `null`은 모른다(형태를 묻기 전의 판정만 있다). 화면은 그때 형태 표지를 그리지 않는다 — 완전 이적으로 짐작하지 않는다
   * (빈 이적료를 FA로 짐작하지 않는 것과 같은 원칙). 라벨·표지는 `lib/deal-form.ts`.
   */
  form: TransferDealRow["form"];
  /**
   * 선수가 **지금 임대로 뛰는 구단** — 임대 중인 선수의 제3구단 이적설에서 출발(보유 구단) 아래 "○○ 임대 중"을 그린다
   * (`lib/deal-form.ts`의 `loanNote`). 출발·행선지와 같은 구단이면 경로가 이미 말하므로 그 줄을 그리지 않는다.
   */
  loanClub: TransferClub | null;
  /** 임대에 붙은 완전 이적 조항 — 옵션·의무. 임대 형태(임대·전환·연장)에만 있다(DB CHECK) */
  loanClause: TransferDealRow["loan_clause"];
  /** 임대료의 원문 표기("£5m") — 대표 금액(`fee*`)이 조항 금액일 때 계약 조건 줄에 따로 그린다 */
  loanFeeText: TransferDealRow["loan_fee_text"];
  /**
   * 행선지 밖의 관심 구단(유력한 순 — 파생의 `rankSuitors`, `transfer_deal_suitor.position`) — 여러 구단이 노리는 루머에서 화면이 전부 엠블럼·이름으로 그린다.
   * `toClub`이 있으면 확실한 행선지 하나 + 그 밖의 관심 구단, 없으면 관심 구단들뿐인 루머(행선지 미정)다.
   */
  suitors: TransferClub[];
  stage: TransferStage;
  /** 최신 보도의 이적료 — 단위는 **백만**(`€95M`의 95). 셋은 함께 있거나 함께 없다(DB CHECK) */
  feeAmount: TransferDealRow["fee_amount"];
  feeCurrency: TransferDealRow["fee_currency"];
  feeText: TransferDealRow["fee_text"];
  /**
   * 그 금액의 성격 — 이적료 · 제안액 · 요구액 · 바이아웃 · 평가액 · 임대료 · 완전 이적 조항 금액. 보도가 말하는 금액의 대부분은 실제 이적료가 아니라서
   * 화면이 성격을 함께 그린다(`feeKindLabel`). 판정자가 읽지 못한 금액은 `null`("추정 이적료").
   */
  feeKind: TransferDealRow["fee_kind"];
  /** 같은 통화의 **직전 다른** 보도 이적료 — 변동폭(`FeeDelta`)의 기준. 없으면 `null` */
  prevFeeAmount: TransferDealRow["prev_fee_amount"];
  /** 같은 통화 보도의 최소·최대 — 상세의 "보도 범위" */
  feeLowAmount: TransferDealRow["fee_low_amount"];
  feeHighAmount: TransferDealRow["fee_high_amount"];
  addOnAmount: TransferDealRow["add_on_amount"];
  /** `'2030.06'` 또는 `'5년'` */
  contractText: TransferDealRow["contract_text"];
  /** `'£250k'` — 원문 표기 그대로(원화 환산은 하지 않는다) */
  wageText: TransferDealRow["wage_text"];
  /** 정렬·범위 기준 — "N분 전"도 이 값이다 */
  latestReportedAt: TransferDealRow["latest_reported_at"];
  reportCount: TransferDealRow["report_count"];
  /**
   * 보도 문장에서 **자유계약을 확인했다**(이적료가 있으면 늘 false — DB CHECK).
   * ⚠ 이적료가 비었다는 것만으로 FA가 아니다 — 대개 금액이 보도되지 않은 것이다(`feeLabel`).
   */
  isFreeAgent: TransferDealRow["is_free_agent"];
  /**
   * 내가 관심 등록했는가.
   * ⚠ `transfer_deal_watch`의 SELECT 정책이 "내 행만"이라 **임베딩 배열 길이가 곧 이 값**이다
   *   (남의 관심이 새는 사고가 구조적으로 불가능하다).
   *   비로그인은 정책이 `to authenticated`라 빈 배열 → `false`.
   * ⚠ 목록과 상세 **둘 다** 이 값을 갖는다 — 상세의 토글이 이 값을 읽고 낙관적으로 뒤집는다.
   */
  isWatched: boolean;
}

/**
 * 목록의 딜 — 최신 보도 1건이 함께 온다.
 * ⚠ `latestReport`는 목록 select의 임베딩(`order published_at desc limit 1`)이라 상세에는 없다 —
 *   상세는 타임라인 전체(`useTransferReportsQuery`)를 따로 받는다.
 * ⚠ `null`일 수 있다 — 딜은 보도에서 파생되므로 원칙적으로 항상 있지만, 재파생이 `deal_id`를
 *   되돌린 뒤 딜 행이 남는 창이 있다(딜은 삭제하지 않고 다시 파생한다 — `api-and-db.md`).
 */
export interface TransferDealListItem extends TransferDeal {
  latestReport: TransferLatestReport | null;
}

/**
 * "내 소식"의 딜 — 내가 담았거나 내 응원 구단이 걸린 딜이다. `followedClub`은 그 딜에 걸린 내 응원 구단이고, 담아 두기만 한
 * 딜이면 `null`이다. 목록 항목과 같은 모양이라 관심 토글의 낙관적 갱신이 함께 닿는다.
 */
export interface TransferMyDeal extends TransferDealListItem {
  followedClub: TransferClub | null;
}

/** 보드의 건수 — 구간 탭과 임대 필터가 읽는다(`buildBoardStats`). 조건은 구간 탭을 뺀 지금 필터다 */
export interface TransferBoardStats {
  counts: Record<TransferGroupKey, number>;
  /** 구간을 가르지 않은 전체 건수("전체" 탭) */
  total: number;
  /** 그 조건 안에 임대 계열 딜이 있는가 */
  hasLoan: boolean;
  /** 조회가 행 상한에 닿았다 — 센 값이 실제보다 작으므로 건수를 말하지 않는다 */
  truncated: boolean;
}

/** 보드의 구단 칩 재료 — 구단 하나에 걸린 딜 수(`buildBoardClubs`) */
export interface TransferBoardClub {
  code: string;
  /** 칩에 적는 약칭 */
  label: string;
  /** 그 구단이 걸린 딜 수(출발 · 행선지 · 임대 구단 · 관심 구단) */
  deals: number;
  /** 출발·행선지로 걸린 딜이 있는가 — 아니면 응원 구단·고른 구단일 때만 칩이 된다 */
  onRoute: boolean;
}

/**
 * 목록의 최신 보도 — 목록이 그리는 필드(출처 표기·공신력 · 게시 시각 · 요지)만 있다(`LATEST_REPORT_COLUMNS`).
 * ⚠ `gist`는 목록이 요지를 그리는 딜(결렬·부인 행)에만 있고 나머지는 `null`이다(`listShowsGist`) — 요지가 없는 보도라는
 *   뜻이 아니다. 보도의 요지가 필요하면 타임라인(`TransferReport`)에서 읽는다.
 * ⚠ 타임라인의 `TransferReport`보다 좁다 — 목록에서 링크·단계·이적료를 읽으려 하면 컴파일 에러가 난다. 필요해지면
 *   select 컬럼과 함께 넓힌다(목록 응답의 무게가 딜 수만큼 곱해진다는 것을 먼저 따진다).
 */
export type TransferLatestReport = Pick<TransferReport, "sourceId" | "attribution" | "attributedTo" | "publishedAt" | "gist">;

/**
 * 날짜별 소식의 딜 — 딜에서 **관심 표시(`isWatched`)를 뺀** 모양이다.
 * ⚠ 날짜별 화면은 누가 열든 같은 공개 화면이라 익명으로 받는다(관심 임베딩이 없다). `isWatched: false`로 채워 두면 "담지 않았다"는
 *   거짓 값이 `TransferDeal`인 척 다른 화면으로 흘러갈 수 있어 필드째 뺀다.
 */
export type TransferDayDeal = Omit<TransferDeal, "isWatched">;

/** 날짜별 소식의 한 딜 — 그 딜과 **그 날** 나온 보도(최신순) */
export interface TransferDayEntry {
  deal: TransferDayDeal;
  reports: TransferReport[];
}

/** 하루(한국 시각)의 이적 소식 */
export interface TransferDay {
  /** `YYYY-MM-DD`(`@/shared/lib`의 `kstDateKey`) */
  dateKey: string;
  /** 딜마다 묶은 그 날의 보도 — 순서는 화면이 정한다(`groupDayEntries`) */
  entries: TransferDayEntry[];
  /** 그 날 받은 보도 수(상한 안) */
  reportCount: number;
  /** 상한(`TRANSFER_DAY_REPORT_LIMIT`)에 걸려 그 날의 보도가 잘렸는가 — 화면이 잘림을 말한다 */
  truncated: boolean;
  /** 소식이 있는 바로 앞 날 · 바로 뒤 날 — 없으면 `null`. 뒤 날이 미래인지는 화면이 기준 시각으로 거른다 */
  prevKey: string | null;
  nextKey: string | null;
}

/** 날짜 목록의 하루 — 날짜별 소식 목록(`/transfers/daily`)과 사이트맵이 쓴다 */
export interface TransferDaySummary {
  dateKey: string;
  reportCount: number;
  dealCount: number;
  /** 그 날 가장 늦은 보도 시각 — 사이트맵의 `lastModified` */
  latestAt: string;
}
