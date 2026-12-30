import type { QueryClient } from "@tanstack/react-query";
import { createPendingOverlay } from "@/shared/lib";
import { isPendingComment, withComment } from "../lib/pending-comment";
import type { CommentList, WriteMutationVariables } from "../model/types";
import { commentKeys } from "./keys";

/*
 * 조회 결과에 **아직 반영되지 않았을 수 있는 내 댓글**을 다시 넣는다(`createPendingOverlay` — 표의 `pending-votes`와 같은 장치).
 * 등록이 날아가는 동안 도착한 조회(다른 앱에 다녀온 재조회·표의 재동기화)는 커밋 전의 DB를 읽어, 방금 그린 댓글을 목록에서 지운다.
 */

function isWriteVariables(v: unknown): v is WriteMutationVariables {
  if (typeof v !== "object" || v === null) return false;
  const { content, userId, afterId, optimistic } = v as Partial<Record<keyof WriteMutationVariables, unknown>>;
  return (
    typeof content === "string" &&
    typeof userId === "string" &&
    typeof afterId === "number" &&
    (optimistic === null || typeof optimistic === "object")
  );
}

const overlay = createPendingOverlay<CommentList, WriteMutationVariables>({
  isEntry: isWriteVariables,
  apply: (list, write) => {
    const comment = write.optimistic;
    if (!comment) return list;
    /**
     * ⚠ 임시 댓글은 **응답에 그 댓글의 서버 행이 이미 있으면** 넣지 않는다 — 커밋된 뒤에 시작한 조회가 등록 응답보다 먼저 도착하면
     *   같은 댓글이 두 번 그려진다. 서버 행은 임시 id를 모르므로 "등록을 누를 때의 마지막 id보다 뒤에 생긴, 같은 사람·같은 자리·같은 글"로 알아본다.
     */
    const committed =
      isPendingComment(comment) &&
      list.comments.some(
        (c) =>
          c.id > write.afterId &&
          c.userId === write.userId &&
          c.parentId === write.parentId &&
          c.content === write.content,
      );
    return committed ? list : withComment(list, comment);
  },
});

/** 방금 받은 목록에 등록 중인 내 댓글과 이 조회가 시작된 뒤 등록된 내 댓글을 넣는다. 비로그인 목록(`userId` 없음)에는 아무것도 넣지 않는다 */
export function applyPendingWrites(
  list: CommentList,
  queryClient: QueryClient,
  dealId: number,
  userId: string | undefined,
  /** 이 조회가 요청을 보낸 시각(`performance.now()`) */
  fetchStartedAt: number,
): CommentList {
  const pending = queryClient.getMutationCache().findAll({ mutationKey: commentKeys.writeMutation(dealId), status: "pending" });
  return overlay.applyTo(list, pending, dealId, userId, fetchStartedAt);
}

/** 작성 훅의 `onSuccess`만 부른다 — `optimistic`에 **서버가 돌려준 댓글**을 실어 넘긴다 */
export function recordSettledWrite(dealId: number, write: WriteMutationVariables) {
  overlay.record(dealId, write);
}
