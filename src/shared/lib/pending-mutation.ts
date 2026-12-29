/** 뮤테이션 캐시에서 이 판정이 보는 것뿐 — TanStack을 import하지 않는다(`createPendingOverlay`와 같은 구조적 타입) */
interface PendingMutationClient {
  getMutationCache(): {
    findAll(filters: { mutationKey: readonly unknown[]; status: "pending" }): readonly { state: { variables?: unknown } }[];
  };
}

/**
 * 같은 대상의 쓰기가 **아직 끝나지 않았는가** — 낙관적 쓰기의 중복 실행 가드다. 진행 중이면 호출부가 조기 반환한다.
 *
 * ⚠ **낙관적 갱신이어도 진행 중에는 다시 보내지 않는다.** 화면이 이미 정답을 그렸더라도 요청이 끝나기 전의 탭은
 *   같은 쓰기를 한 번 더 만들거나(담기 3연타 → insert 3건 중 2건이 409) 방금 누른 것을 곧바로 뒤집는다.
 * ⚠ **판정은 뮤테이션 캐시로 한다 — `isPending`도 ref도 아니다.** `mutate()`는 캐시에 뮤테이션을 넣고 **동기로** pending을
 *   찍으므로(query-core `Mutation.execute`의 첫 `await` 앞) 같은 tick의 두 번째 클릭도 걸린다. `isPending`은 렌더 뒤에야
 *   바뀌고(`use-duplicate-guard.ts`), ref는 풀어 줄 effect가 필요한데 이 쓰기들은 옵저버 하나를 여러 항목이 나눠 쓴다.
 *   캐시는 끝나는 순간 스스로 pending이 아니게 되어 **풀어 줄 코드가 없다** — 무증상 잠금이 생길 자리가 없다.
 * ⚠ 줄 세운 쓰기(`scope`)의 **대기 중인 것도 pending이다** — 줄 서 있는 동안의 탭도 막힌다.
 * ⚠ **대상을 좁혀 본다**(`matches`) — 여러 항목이 뮤테이션 키 하나를 나눠 쓰는 자리(응원 구단·댓글 표)에서 키만 보면
 *   한 항목이 날아가는 동안 다른 항목까지 눌리지 않는다. 변수의 형태는 그 훅이 안다.
 * ⚠ 이벤트 핸들러 안에서만 부른다 — 렌더 중에 읽으면 캐시 변화에 다시 그려지지 않는다(표시는 `isPending`·낙관적 값이 한다).
 *
 * 행을 만들거나 지우는 쓰기(작성·삭제)는 `useDuplicateGuard`·`useItemGuard`다 — 어느 것을 쓰는지는 `mutations.md`의 가드 표.
 */
export function hasPendingMutation(
  client: PendingMutationClient,
  mutationKey: readonly unknown[],
  matches?: (variables: unknown) => boolean,
): boolean {
  const pending = client.getMutationCache().findAll({ mutationKey, status: "pending" });
  return matches ? pending.some((mutation) => matches(mutation.state.variables)) : pending.length > 0;
}
