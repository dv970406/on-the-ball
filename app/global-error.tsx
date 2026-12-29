"use client"; // 에러 바운더리는 클라이언트 컴포넌트여야 한다 (Next 규약)

import "@/app/styles/globals.css";
import { ROUTES } from "@/shared/config";

/**
 * 최후의 안전망 — 루트 layout/template 렌더가 실패했을 때 그 자리를 대체한다.
 * 활성화되면 루트 layout이 사라지므로 html·body와 전역 스타일을 직접 갖춰야 한다.
 * 이 화면마저 깨지면 남는 게 없으므로, 공용 UI 컴포넌트에 기대지 않고 마크업을 직접 쓴다.
 */
export default function GlobalError({
  error,
  retry,
}: {
  error: Error & { digest?: string };
  retry: () => void;
}) {
  return (
    <html lang="ko">
      <body>
        {/*
          ⚠ 여기서는 metadata/generateMetadata가 동작하지 않는다(루트 layout이 대체된 상태다).
            React의 <title>을 직접 써야 탭 제목이 빈 채로 남지 않는다 — Next 16 error 문서 명시.
        */}
        {/* ⚠ 접미사를 손으로 적는 유일한 자리 — layout의 title.template이 닿지 않는다 */}
        <title>앱을 불러오지 못했어요 | 온더볼</title>
        <main className="flex h-dvh flex-col items-center justify-center gap-2 bg-canvas px-8 text-center">
          <h1 className="text-[15px] font-medium text-ink">
            앱을 불러오지 못했어요
          </h1>
          <p className="break-keep text-[13px] leading-relaxed text-ink-mute">
            잠시 후 다시 시도해 주세요. 그대로면 이적시장을 새로 열어 주세요.
            {/* 프로덕션에서는 message가 가려지므로 서버 로그 대조용 digest를 노출한다 */}
            {error.digest && (
              <>
                <br />
                <span className="text-[11px]">오류 코드 {error.digest}</span>
              </>
            )}
          </p>
          <div className="mt-3 flex items-center gap-2">
            <button
              type="button"
              onClick={() => retry()}
              className="inline-flex min-h-11 items-center justify-center rounded-sm bg-ink px-4 text-[13px] font-medium leading-none text-white active:bg-[#2a2a2a]"
            >
              다시 시도
            </button>
            {/* ⚠ `<Link>`가 아니라 `<a>`다 — 루트 layout이 깨진 상태라 문서를 새로 받아야 빠져나간다 */}
            <a
              href={ROUTES.transferList}
              className="inline-flex min-h-11 items-center justify-center rounded-sm border border-hairline-strong bg-canvas px-4 text-[13px] font-medium leading-none text-ink active:bg-ink/[0.08]"
            >
              이적시장 새로 열기
            </a>
          </div>
        </main>
      </body>
    </html>
  );
}
