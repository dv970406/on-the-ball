import type { Metadata } from "next";
import Link from "next/link";
import { Compass } from "lucide-react";
import { EmptyState, LinkPending, buttonClassName } from "@/shared/ui";
import { NOT_FOUND_TITLE, ROUTES } from "@/shared/config";

export const metadata: Metadata = { title: NOT_FOUND_TITLE };

/**
 * 404 — 존재하지 않는 경로이거나 notFound()가 호출된 세그먼트. 어느 쪽인지 여기서는 알 수 없어(경로를 받지 않는다) 문구가 둘을
 * 함께 말하고, 다음에 갈 곳(목록·구단)을 둔다.
 *
 * ⚠ main을 직접 두고 제목은 h1로 그린다(`titleAs`) — EmptyState의 title은 기본이 <p>라
 *   그대로 두면 문서에 heading도 랜드마크도 0개가 된다.
 */
export default function NotFound() {
  return (
    <main className="flex min-h-0 flex-1 items-center justify-center bg-canvas">
      <EmptyState
        icon={Compass}
        title={NOT_FOUND_TITLE}
        titleAs="h1"
        description="주소가 잘못됐거나, 찾던 딜·화면이 지금은 없어요. 선수와 구단은 이적시장에서 다시 찾을 수 있어요."
        action={
          <div className="flex flex-wrap items-center justify-center gap-x-2 gap-y-3.5">
            <Link href={ROUTES.transferList} className={buttonClassName({ size: "sm" })}>
              이적시장 보기
              <LinkPending className="rounded-sm" />
            </Link>
            <Link href={ROUTES.transferClubs} className={buttonClassName({ variant: "secondary", size: "sm" })}>
              구단별로 보기
              <LinkPending className="rounded-sm" />
            </Link>
          </div>
        }
      />
    </main>
  );
}
