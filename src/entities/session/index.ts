// ⚠ 이 배럴은 "use client" 모듈을 포함한다.
//    서버 컴포넌트가 AuthRequired·GuestOnly·AuthProvider를 **렌더**하는 것은 정상이다
//    (클라이언트 컴포넌트를 서버에서 렌더하는 것은 합법 — app/(auth)/layout.tsx 등).
//    금지되는 것은 서버에서 이 모듈의 export를 **함수로 호출**하는 것이다
//    (클라이언트 참조라 "Attempted to call X() from the server"가 난다).
// ⚠ `SessionUser`는 올리지 않는다 — 소비처가 이 슬라이스 안뿐이다
//   (`check:conventions`는 상대 경로 소비를 "현역"으로 세어 이 유형을 못 잡는다).
// `SessionStatus`는 상태를 prop으로 받아 3분기하는 컴포넌트(댓글 섹션)가 쓴다 — 유니온을 다시 적으면 상태가 늘 때 컴파일이 잡지 못한다
export type { SessionStatus } from "./model/types";
export { useSessionStore } from "./model/session-store";
export { useQueryScope } from "./model/use-query-scope";
export { AuthProvider } from "./model/auth-provider";
export { AuthRequired, GuestOnly } from "./model/guards";
export { authErrorCodeNote, authErrorMessageFor, toAuthErrorMessage } from "./lib/auth-error-message";
export { clearSignOutIntent, markSignOutIntent } from "./lib/sign-out-intent";
// ⚠ 순수 함수(read/remember)는 올리지 않는다 — 쓰는 쪽이 이 슬라이스 안뿐이고,
//   읽기는 "렌더 중 호출 금지"라는 함정을 훅이 감싸서 내보낸다.
export { useLastAuthProvider } from "./model/use-last-auth-provider";
// 로그인 화면의 "먼저 둘러볼게요" 목적지 — 순수 함수(`lib/sign-in-destination`)는 위와 같은 이유로 올리지 않는다
export { useBrowsePath } from "./model/use-browse-path";
// 프로바이더 화면으로 떠나는 중인가 — 로그인(`features/sign-in`)과 계정 연결(`features/link-identity`)이 함께 쓴다
export { useProviderDeparture } from "./model/use-provider-departure";
export { useLinkedIdentitiesQuery } from "./api/queries";
export { identityKeys } from "./api/keys";
