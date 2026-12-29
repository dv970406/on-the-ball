import Link from "next/link";
import { Compass } from "lucide-react";
import { ROUTES } from "@/shared/config";
import { EmptyState, LinkPending, buttonClassName } from "@/shared/ui";

/**
 * 날짜 화면의 404 — 소식이 없는 지난 날 · 미래 · 틀린 날짜 표기다. 무엇이 없는지 말하고 날짜 목록으로 잇는다.
 * ⚠ main을 직접 두고 제목을 h1로 그린다(`app/not-found.tsx`와 같은 이유 — 이 화면에는 뷰가 없다).
 */
export default function NotFound() {
  return (
    <main className="flex min-h-0 flex-1 items-center justify-center bg-canvas">
      <EmptyState
        icon={Compass}
        title="이 날짜의 소식이 없어요"
        titleAs="h1"
        description="보도가 없던 날이거나 아직 오지 않은 날이에요. 날짜 목록에서 골라 주세요."
        action={
          <div className="flex flex-wrap items-center justify-center gap-x-2 gap-y-3.5">
            <Link href={ROUTES.transferDays} className={buttonClassName({ size: "sm" })}>
              날짜 목록 보기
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
