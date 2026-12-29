import Link from "next/link";
import { Compass } from "lucide-react";
import { ROUTES } from "@/shared/config";
import { EmptyState, LinkPending, buttonClassName } from "@/shared/ui";

/**
 * 구단 화면의 404 — 5대 리그에 없는 구단 코드다. 무엇이 없는지 말하고 구단 목록으로 잇는다.
 * ⚠ main을 직접 두고 제목을 h1로 그린다(`app/not-found.tsx`와 같은 이유 — 이 화면에는 뷰가 없다).
 */
export default function NotFound() {
  return (
    <main className="flex min-h-0 flex-1 items-center justify-center bg-canvas">
      <EmptyState
        icon={Compass}
        title="구단을 찾을 수 없어요"
        titleAs="h1"
        description="유럽 5대 리그 구단의 이적시장만 볼 수 있어요. 구단 목록에서 골라 주세요."
        action={
          <div className="flex flex-wrap items-center justify-center gap-x-2 gap-y-3.5">
            <Link href={ROUTES.transferClubs} className={buttonClassName({ size: "sm" })}>
              구단 목록 보기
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
