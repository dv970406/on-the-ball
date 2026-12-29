"use client";

import Link from "next/link";
import { OAUTH_PROVIDERS, OAUTH_PROVIDER_LABEL, ROUTES } from "@/shared/config";
import { useBrowsePath } from "@/entities/session";
import { LinkPending, Skeleton } from "@/shared/ui";
import { AuthShell } from "@/widgets/auth-shell";
import { useSignInFlow } from "../model/use-sign-in-flow";
import { ProviderButton } from "./provider-button";

interface SignInViewProps {
  /** 프로바이더에서 `?code=`를 들고 돌아왔는지 — 서버가 판정해 내려준다(page.tsx 주석 참고) */
  hasCode: boolean;
  /** PKCE verifier가 남아 있는지. false면 교환이 성립할 수 없으므로 기다리지 않는다 */
  canExchange: boolean;
  /** 프로바이더가 거부한 경우의 **상위 분류** (`?error=` — access_denied·server_error 등) */
  errorKind: string | null;
  /** 그 실패의 **구체 코드** (`?error_code=`) — 한국어 문구가 여기에 붙는다 */
  errorCode: string | null;
}

/**
 * 소셜 로그인 화면. **로그인과 가입이 같은 동작**이라 가입 화면을 따로 두지 않는다.
 *
 * 시작·대기·실패 판정은 전부 `use-sign-in-flow`가 갖는다.
 */
export function SignInView({
  hasCode,
  canExchange,
  errorKind,
  errorCode,
}: SignInViewProps) {
  const flow = useSignInFlow(hasCode, canExchange, errorKind, errorCode);
  const browsePath = useBrowsePath();

  if (flow.waiting) {
    return (
      <AuthShell title="로그인 중" description="잠시만 기다려 주세요.">
        <div className="flex flex-col gap-3">
          <Skeleton className="h-[50px] w-full" />
          <Skeleton className="h-[50px] w-full" />
        </div>
      </AuthShell>
    );
  }

  return (
    <AuthShell
      // 서비스 이름과 한 줄 소개만 — 인증 화면은 로그인이라는 목적 하나만 드러낸다
      title="온더볼"
      description="유럽 5대 리그 이적 소식을 한곳에서"
      // 게스트 진입 — 로그인 없이 보던 화면(`?next=`)으로 돌아가거나 목록을 둘러본다(읽기는 RLS가 공개로 허용한다)
      belowForm={
        <div className="mt-5 text-center">
          {/*
            떠나는 중에는 진행 문구가 이 줄을 대신한다 — 같은 높이라 버튼이 밀리지 않고, 이동을 취소시키는 링크도 함께 치운다.
            ⚠ 버튼의 문구는 바꾸지 않는다(브랜드 가이드가 강제한다 — `provider-button.tsx`).
            ⚠ `replace` — 로그인 화면을 기록에 남기지 않는다. 보던 화면의 스크롤도 되살아난다(`isFreshArrival`).
          */}
          {flow.departingTo ? (
            <span className="text-[13px] font-medium text-ink-mute">
              {OAUTH_PROVIDER_LABEL[flow.departingTo]} 로그인 화면으로 이동하고 있어요…
            </span>
          ) : (
            <Link
              href={browsePath}
              replace
              className="hit-area text-[13px] font-medium text-ink-mute underline decoration-hairline-strong underline-offset-[3px] active:text-ink"
            >
              먼저 둘러볼게요
              <LinkPending className="rounded-sm" />
            </Link>
          )}
          {/*
            처리 고지 — 로그인하면 소셜 로그인 정보를 받는다. 무엇을 받는지는 개인정보처리방침이 갖는다(이 화면은 목적 하나만 드러낸다 —
            안내는 한 줄로 둔다).
          */}
          <p className="mt-6 break-keep text-[12px] leading-[1.6] text-ink-mute">
            로그인하면{" "}
            <Link
              href={ROUTES.privacy}
              prefetch={false}
              className="hit-area font-semibold text-ink-secondary underline decoration-hairline-strong underline-offset-[3px]"
            >
              개인정보처리방침
            </Link>
            에 따라 개인정보를 처리해요.
          </p>
        </div>
      }
    >
      {/* ⚠ gap이 2.5(10px)가 아니라 3.5(14px)인 이유: "최근 사용" 배지가 버튼 위로 8px
          걸쳐 올라온다 — 10px이면 위 버튼과 2px까지 붙어 배지가 끼인 것처럼 보인다 */}
      <ul className="flex flex-col gap-3.5">
        {OAUTH_PROVIDERS.map((provider) => (
          <li key={provider}>
            <ProviderButton
              provider={provider}
              recent={provider === flow.lastProvider}
              disabled={flow.departingTo !== null}
              departing={provider === flow.departingTo}
              onClick={() => flow.start(provider)}
            />
          </li>
        ))}
      </ul>

      {flow.errorMessage && (
        <p className="mt-4 text-center text-[13px] leading-[1.5] text-crimson">
          {flow.errorMessage}
        </p>
      )}
    </AuthShell>
  );
}
