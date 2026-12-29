import { env } from "@/shared/config";
import { cn } from "@/shared/lib/cn";
import { Crest } from "@/shared/ui";
import type { TransferClub } from "../model/types";

/**
 * 엠블럼 자산의 위치 — **파일명이 곧 구단 코드다**(`/crests/{code}.png`).
 * ⚠ 자산은 `scripts/fetch-team-crests.mjs`가 만든다 — 프리미어리그는 `--team <id> --code <code>`,
 *   해외 리그는 `--league <id>`(`api-and-db.md`).
 *   프리셋 밖 구단은 `slugify(정규 영문명)`이라 파일이 없다 → `Crest`의 404 폴백(모노그램).
 * ⚠ `code`는 DB CHECK(`^[a-z0-9-]{1,60}$`)가 슬러그로 강제해 인코딩이 필요 없다.
 */
const CREST_DIR = "/crests";
/**
 * 엠블럼 폴더의 지문(`env.crestVersion`) — 엠블럼을 더하거나 바꾸면 주소가 바뀐다. 엠블럼 응답의 30일 캐시가 404에도 붙어, 없던
 * 파일을 나중에 넣어도 한 번 404를 받은 브라우저는 옛 404를 쓰고 모노그램을 그렸다(`next.config.ts`의 `crestVersion`).
 */
const CREST_QUERY = env.crestVersion ? `?v=${env.crestVersion}` : "";

/**
 * 그림이 흰색이라 흰 바탕에서 보이지 않는 엠블럼 — 잉크 판 위에 그린다(768px 미만). 판은 엠블럼의 일부(콘텐츠)이지 크롬이 아니다.
 * ⚠ 흰 바탕에 놓아 윤곽이 사라지는 것만 적는다 — 흰 면이 있어도 테두리·색이 형태를 지면 대상이 아니다.
 */
const WHITE_CRESTS: ReadonlySet<string> = new Set(["juventus"]);
const WHITE_CREST_PLATE = "max-md:rounded-[3px] max-md:bg-ink";

interface TransferCrestProps {
  /** `null`이면 방향을 못 읽은 자리다 — 라벨 `—`인 모노그램을 그린다 */
  club: TransferClub | null;
  /** px. 목록 행 16 · 소식 카드 16 · 미니 카드 28 · 상세 경로 카드 24 */
  size: number;
  /** 첫 화면에 보이는 자리면 `true`(`Crest`의 같은 prop) */
  priority?: boolean;
  className?: string;
}

/**
 * 이적 구단 엠블럼 — 메커니즘(이미지 + 하이드레이션 전 실패 감지 + 모노그램 폴백)은
 * `@/shared/ui`의 `Crest`가 갖고, 여기는 **코드로 경로를 조립하는 도메인 지식뿐**이다.
 */
export function TransferCrest({ club, size, priority, className }: TransferCrestProps) {
  if (club === null) return <Crest src={null} label="—" size={size} className={className} />;
  return (
    <Crest
      src={`${CREST_DIR}/${club.code}.png${CREST_QUERY}`}
      label={club.shortName}
      size={size}
      priority={priority}
      className={cn(WHITE_CRESTS.has(club.code) && WHITE_CREST_PLATE, className)}
    />
  );
}
