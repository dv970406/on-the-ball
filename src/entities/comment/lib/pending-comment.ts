import type { Comment, CommentList } from "../model/types";

/*
 * 등록 중인 댓글 — 서버 응답을 기다리지 않고 목록에 먼저 그리는 임시 댓글과, 그것을 목록에 넣고 빼는 계산.
 * 순수 계산이다. 뮤테이션 캐시를 읽는 쪽(`api/pending-writes`)과 갈라 둔다(`apply-vote` ↔ `pending-votes`와 같은 분업).
 */

/** 임시 id의 일련번호 — 음수라 서버의 id(양수)와 겹치지 않는다 */
let pendingSeq = 0;

/**
 * 아직 서버에 없는 댓글인가(임시 id는 음수다).
 * ⚠ 그런 댓글에는 **id로 가는 쓰기를 걸지 않는다**(표·답글·삭제) — 서버에 그 id가 없다. 화면이 그 자리의 컨트롤을 그리지 않는다.
 */
export function isPendingComment(comment: Pick<Comment, "id">): boolean {
  return comment.id < 0;
}

/**
 * 등록 중인 댓글을 만든다. ⚠ 이벤트 핸들러에서만 부른다 — 부를 때마다 id가 새로 나온다(렌더 중에 부르면 렌더마다 다른 댓글이 된다).
 * 작성 시각은 호출부가 준다(이 파일은 시계를 읽지 않는다).
 */
export function buildPendingComment(
  input: Pick<Comment, "dealId" | "userId" | "authorNickname" | "authorAvatarPath" | "content" | "parentId" | "createdAt">,
): Comment {
  pendingSeq += 1;
  return { ...input, id: -pendingSeq, upCount: 0, downCount: 0, myVote: 0, fetchedVote: 0 };
}

/** 목록 끝(가장 최신)에 댓글을 붙인다 — 이미 있으면 그대로 돌려준다(멱등) */
export function withComment(list: CommentList, comment: Comment): CommentList {
  if (list.comments.some((c) => c.id === comment.id)) return list;
  return { ...list, comments: [...list.comments, comment] };
}

/**
 * 등록 중이던 댓글의 끝맺음 — 임시 댓글을 빼고, 서버가 돌려준 댓글이 있으면 그 자리에 넣는다.
 * 실패면 `settled` 없이 불러 임시 댓글만 뺀다. 그 사이 다시 받은 목록에 서버 댓글이 이미 있으면 한 번만 남는다.
 */
export function settleComment(list: CommentList, pendingId: number | null, settled: Comment | null): CommentList {
  const add = settled !== null && !list.comments.some((c) => c.id === settled.id) ? settled : null;
  const hasPending = pendingId !== null && list.comments.some((c) => c.id === pendingId);
  if (!hasPending) return add ? { ...list, comments: [...list.comments, add] } : list;
  // 임시 댓글이 있던 자리에 넣는다 — 답글은 작성순이라 자리가 곧 순서다
  return { ...list, comments: list.comments.flatMap((c) => (c.id !== pendingId ? [c] : add ? [add] : [])) };
}
