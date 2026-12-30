"use client";

import { useMutation, useQueryClient, type MutateOptions } from "@tanstack/react-query";
import { SIGN_IN_REQUIRED_MESSAGE, requireBrowserSupabase, toWriteErrorMessage } from "@/shared/api";
import { hasVisibleChar, lengthOverflow, track, useToast, type TextLimit } from "@/shared/lib";
import {
  COMMENT_SELECT,
  buildComment,
  buildPendingComment,
  commentKeys,
  recordSettledWrite,
  settleComment,
  withComment,
  type Comment,
  type CommentList,
  type WriteMutationVariables,
} from "@/entities/comment";
import { useProfileQuery } from "@/entities/profile";
import { useSessionStore } from "@/entities/session";

/**
 * 댓글 한도 — 화면 300그래핌 / DB 3,000코드포인트(`transfer_deal_comment_content_length`와 같은 값).
 * ⚠ 두 값은 **함께** 검사해야 한다. 판정은 `lengthOverflow`가 소유한다.
 *   규약은 `docs/conventions/api-and-db.md`의 "길이 한도는 두 단위로 겹쳐 건다".
 */
const COMMENT_LIMIT: TextLimit = { grapheme: 300, codePoint: 3000 };

/**
 * 댓글 입력 검증 — 통과하면 `null`, 아니면 사용자에게 보일 한국어 문구.
 *
 * ⚠ **검증을 뷰에 두지 않는다.** 닉네임(`validateNickname`)과 같은 형태를 지켜야 "같은 종류는
 *   같은 형태"가 유지되고, 뷰가 한도 상수를 알 이유도 없다.
 * ⚠ 제출 시점에만 부른다 — 렌더 중에 부르면 그래핌 계산이 매 키 입력마다 돈다.
 * ⚠ `<input maxLength>`로 대신하지 않는다 — UTF-16 코드유닛을 세어 이모지 댓글이 한도의 절반에서
 *   **아무 안내 없이 잘린다.**
 */
export function validateComment(value: string): string | null {
  // 제로폭 문자만 있는 댓글도 걸러낸다(화면에 아무것도 안 보이는 댓글이 등록됐다).
  if (!hasVisibleChar(value)) return "내용을 입력해 주세요.";

  const over = lengthOverflow(value, COMMENT_LIMIT);
  if (over === "grapheme") return `댓글은 ${COMMENT_LIMIT.grapheme}자까지 쓸 수 있어요.`;
  // 코드포인트 초과는 결합 문자를 쌓지 않는 한 도달할 수 없다 → 길이로만 말한다.
  if (over === "codePoint") return "댓글이 너무 길어요.";
  return null;
}

/** 한도까지 이만큼 남으면 글자 수를 보여 준다 */
const LENGTH_NOTICE_WITHIN = 50;

/**
 * 그래핌 수 — `lengthOverflow`에 한도를 바꿔 가며 물어 찾는다. 세는 함수를 여기 다시 짜면 판정(폴백 포함)이 제출 검증과 갈린다.
 * 그래핌 수는 `String.length`를 넘지 않으므로 그 사이를 반씩 좁힌다.
 */
function graphemeCount(value: string): number {
  let low = 0;
  let high = value.length;
  while (low < high) {
    const mid = Math.floor((low + high) / 2);
    if (lengthOverflow(value, { grapheme: mid, codePoint: Infinity }) === null) high = mid;
    else low = mid + 1;
  }
  return low;
}

/**
 * 한도에 가까워졌을 때 입력칸 아래에 보일 글자 수 — 아직 멀면 `null`.
 * 재는 글은 제출과 같은 앞뒤 공백을 뺀 글이다. 짧은 글(`String.length`가 문턱 아래)은 세지 않고 끝나 렌더 중에 불러도 된다.
 */
export function commentLengthNotice(value: string): { count: number; max: number; over: boolean } | null {
  const trimmed = value.trim();
  const from = COMMENT_LIMIT.grapheme - LENGTH_NOTICE_WITHIN;
  if (trimmed.length < from) return null;
  const count = graphemeCount(trimmed);
  if (count < from) return null;
  return { count, max: COMMENT_LIMIT.grapheme, over: count > COMMENT_LIMIT.grapheme };
}

/**
 * 답글 대상이 그 사이 지워져 DB 트리거(`transfer_deal_comment_check_depth`)가 거부했을 때의 문구.
 * ⚠ 마이그레이션의 P0001 문구와 **글자 하나까지 같아야 한다** — 한쪽만 고치면 아래 판정이 조용히 거짓이 된다.
 */
const REPLY_TARGET_MISSING_MESSAGE = "답글을 달 댓글을 찾을 수 없어요. 삭제됐을 수 있어요.";

/**
 * 이 작성 실패가 "답글 대상이 지워졌다"는 사유인가 — 답글 칸이 대상 소실 안내를 겹쳐 내지 않는 데 쓴다.
 * 다른 실패(검증·네트워크·권한)는 대상이 지워졌다는 말을 하지 않았으므로 안내가 따로 필요하다.
 */
export function isReplyTargetMissing(error: Error | null): boolean {
  return error?.message === REPLY_TARGET_MISSING_MESSAGE;
}

type WriteCommentInput = Pick<WriteMutationVariables, "content" | "parentId">;

/**
 * 댓글·답글 작성 — **낙관적 업데이트다.** 누르는 순간 목록에 등록 중인 댓글(임시 id)을 그리고, 응답이 오면 서버가 돌려준
 * 댓글로 바꾸며, 실패하면 그 댓글만 뺀다(`mutations.md` 낙관적 업데이트 절의 "행을 만드는 쓰기").
 *
 * ⚠ **연타 방어는 이 훅이 아니라 조립하는 쪽의 동기 가드다**(`use-comment-composer`의 `useDuplicateGuard`) — 요청이 끝나기
 *   전의 제출은 거기서 조기 반환한다. 낙관적이어도 행이 생기는 쓰기라 가드는 그대로 필요하다.
 * ⚠ **`mutate`는 변수를 스스로 채운다** — 등록 중인 댓글을 뮤테이션 변수에 실어야 목록 조회가 그것을 다시 넣을 수 있다
 *   (`applyPendingWrites` — 등록이 날아가는 동안 도착한 조회가 방금 그린 댓글을 지우지 않게). 맨 뮤테이션은 내보내지 않는다.
 * ⚠ **조회를 취소하지 않는다**(`cancelQueries` 없음) — 이 목록의 규약이다(표와 같다). 덮어 넣기가 취소의 목적을 대신한다.
 * ⚠ 낙관적 갱신·끝맺음은 **쓴 사람의 목록 키 하나만** 고친다 — 다른 사용자 스코프 캐시에 등록 중인 댓글을 넣지 않는다.
 * ⚠ 작성자 표기(닉네임·아바타)는 프로필 조회에서 온다 — 아직 받지 못했으면 목록의 내 댓글에서 찾고, 그래도 없으면 먼저
 *   그리지 않는다(응답이 온 뒤에 목록에 넣는다). 이름 없는 댓글을 그렸다가 바꾸지 않는다.
 * ⚠ 성공 뒤 목록은 **stale로만 찍는다** — 응답으로 받은 댓글이 이미 정답이라 누를 때마다 목록을 다시 받지 않는다.
 *   실패하면 다시 받는다(아래 `onError`).
 * ⚠ 성공 토스트는 **루트 댓글에만** 낸다 — 답글은 입력칸이 닫히고 그 자리에 답글이
 *   붙는 것이 곧 성공 표시다. 실패는 언제나 토스트로 보낸다(앱의 유일한 알림 채널).
 */
export function useWriteComment(dealId: number) {
  const queryClient = useQueryClient();
  const user = useSessionStore((s) => s.user);
  const toast = useToast();
  // 등록 중인 댓글에 적을 작성자 표기 — 프로필 화면과 같은 캐시다(로그인 사용자만 받는다)
  const profile = useProfileQuery(user?.id).data;

  const mutation = useMutation<Comment, Error, WriteMutationVariables>({
    mutationKey: commentKeys.writeMutation(dealId),
    mutationFn: async ({ content, parentId, userId }) => {
      const supabase = await requireBrowserSupabase();
      if (!userId) throw new Error(SIGN_IN_REQUIRED_MESSAGE);

      // ⚠ 목록과 **같은 select**로 돌려받는다 — 임시 댓글을 바꿔 끼울 댓글이 목록의 댓글과 같은 모양이어야 한다
      const { data, error } = await supabase
        .from("transfer_deal_comment")
        .insert({ deal_id: dealId, user_id: userId, content, parent_id: parentId })
        .select(COMMENT_SELECT)
        .single();

      if (error) {
        console.error("[comment] 작성 실패:", error);
        throw new Error(await toWriteErrorMessage(supabase, error));
      }
      return buildComment(data);
    },
    onMutate: ({ userId, optimistic }) => {
      if (!optimistic) return;
      queryClient.setQueryData<CommentList>(commentKeys.list(dealId, userId), (old) =>
        old ? withComment(old, optimistic) : old,
      );
    },
    onSuccess: (comment, variables) => {
      // 이 등록보다 먼저 시작해 나중에 도착하는 조회가 이 댓글을 빠뜨려도 다시 넣을 수 있게 기억한다
      recordSettledWrite(dealId, { ...variables, optimistic: comment });
      queryClient.setQueryData<CommentList>(commentKeys.list(dealId, variables.userId), (old) =>
        old ? settleComment(old, variables.optimistic?.id ?? null, comment) : old,
      );
      track("comment_write", { deal_id: dealId, is_reply: variables.parentId !== null });
      queryClient.invalidateQueries({ queryKey: commentKeys.deal(dealId), refetchType: "none" });
      if (variables.parentId === null) toast("댓글을 등록했어요");
    },
    /**
     * 등록 중이던 댓글 **하나만** 뺀다(목록 스냅샷으로 되돌리지 않는다 — 그 사이 새로 받은 목록까지 옛 것이 된다).
     * ⚠ 실패하면 목록을 다시 받는다 — 가장 흔한 실패가 "답글을 달 댓글이 그 사이 지워졌다"(P0001)인데,
     *   다시 받지 않으면 지워진 루트와 되살아난 답글 칸이 그대로 남아 재전송이 같은 실패만 반복한다.
     *   반환하지 않는다 — 실패 문구·입력값 복원을 리페치 뒤로 미룰 이유가 없다.
     */
    onError: (error, { userId, optimistic }) => {
      if (optimistic) {
        queryClient.setQueryData<CommentList>(commentKeys.list(dealId, userId), (old) =>
          old ? settleComment(old, optimistic.id, null) : old,
        );
      }
      toast(error.message);
      queryClient.invalidateQueries({ queryKey: commentKeys.deal(dealId) });
    },
  });

  /** 제출 — 이벤트 핸들러에서만 부른다(등록 중인 댓글의 id·작성 시각을 이 순간에 만든다) */
  const mutate = (
    { content, parentId }: WriteCommentInput,
    options?: MutateOptions<Comment, Error, WriteMutationVariables>,
  ) => {
    const userId = user?.id ?? "";
    const comments = queryClient.getQueryData<CommentList>(commentKeys.list(dealId, user?.id))?.comments ?? [];
    const mine = comments.find((c) => c.userId === userId);
    const nickname = profile?.nickname ?? mine?.authorNickname;
    const optimistic =
      user && nickname !== undefined
        ? buildPendingComment({
            dealId,
            userId,
            authorNickname: nickname,
            authorAvatarPath: profile ? profile.avatarPath : (mine?.authorAvatarPath ?? null),
            content,
            parentId,
            createdAt: new Date().toISOString(),
          })
        : null;
    const afterId = comments.reduce((max, c) => Math.max(max, c.id), 0);
    mutation.mutate({ content, parentId, userId, optimistic, afterId }, options);
  };

  // ⚠ 맨 `mutation.mutate`·`mutateAsync`는 내보내지 않는다 — 변수를 채우지 않은 호출은 등록 중인 댓글 없이 나간다
  return {
    mutate,
    reset: mutation.reset,
    error: mutation.error,
    isPending: mutation.isPending,
    // 가드(`useDuplicateGuard`)가 읽는 둘
    status: mutation.status,
    submittedAt: mutation.submittedAt,
  };
}
