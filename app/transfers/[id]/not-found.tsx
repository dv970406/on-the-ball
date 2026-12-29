import Link from "next/link";
import { Compass } from "lucide-react";
import { ROUTES } from "@/shared/config";
import { EmptyState, LinkPending, buttonClassName } from "@/shared/ui";

/**
 * 딜 상세의 404 — 없는 딜이거나 주소의 번호가 틀렸다. 무엇이 없는지 말하고 구단별 목록으로 잇는다.
 * ⚠ main을 직접 두고 제목을 h1로 그린다(`app/not-found.tsx`와 같은 이유 — 이 화면에는 뷰가 없다).
 */
export default function NotFound() {
  return (
    <main className="flex min-h-0 flex-1 items-center justify-center bg-canvas">
      <EmptyState
        icon={Compass}
        title="딜을 찾을 수 없어요"
        titleAs="h1"
        description="주소가 잘못됐거나 지금은 볼 수 없는 딜이에요. 선수와 구단은 이적시장에서 다시 찾을 수 있어요."
        action={
          <div className="flex flex-wrap items-center justify-center gap-x-2 gap-y-3.5">
            <Link href={ROUTES.transferClubs} className={buttonClassName({ size: "sm" })}>
              구단별로 보기
              <LinkPending className="rounded-sm" />
            </Link>
            <Link href={ROUTES.transferList} className={buttonClassName({ variant: "secondary", size: "sm" })}>
              이적시장으로
              <LinkPending className="rounded-sm" />
            </Link>
          </div>
        }
      />
    </main>
  );
}
