"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { SIGN_IN_REQUIRED_MESSAGE, requireBrowserSupabase, toWriteErrorMessage } from "@/shared/api";
import { AVATAR_BUCKET } from "@/shared/config";
import { useToast } from "@/shared/lib";
import {
  ACCEPTED_IMAGE_TYPES,
  MAX_SOURCE_BYTES,
  MAX_UPLOAD_BYTES,
  resizeToAvatar,
} from "../lib/resize-image";
import { invalidateProfileConsumers } from "../lib/invalidate-profile-consumers";

/**
 * 아바타 교체 — **1계정 : 1프로필사진**을 지킨다.
 *
 * 순서: 내 폴더 훑기 → 새 사진 업로드 → `profiles.avatar_path` 갱신 → 훑어 둔 옛 파일 삭제.
 *
 * ⚠ **옛 사진은 마지막에 지운다.** 먼저 지우면 업로드가 실패했을 때(약한 망에서 흔하다) 쓰던 사진까지 사라진다. 이 순서에서는
 *   어디서 실패해도 쓰던 사진이 그대로다.
 *   대가는 마지막 삭제가 실패하면 옛 파일이 남는 것인데, 다음 교체가 폴더를 통째로 훑어 함께 지우므로 쌓이지 않는다.
 *   그래서 삭제 실패는 교체의 실패로 올리지 않는다(사진은 이미 바뀌었다).
 *
 * ⚠ **지울 대상을 캐시에서 받지 않는다.** 화면이 들고 있는 `avatarPath`는 리페치가 실패하면
 *   옛 경로에 머문다 — 매번 `list()`로 실제 폴더를 훑는다.
 * ⚠ **훑기는 올리기 전에 한다.** 올린 뒤에 훑어 "방금 것만 빼고" 지우면, 다른 탭·기기가 그새 올린 사진까지 지워
 *   DB가 없는 파일을 가리킨다.
 *
 * ⚠ 파일명은 업로드마다 새로 만든다(uuid). 같은 이름을 덮어쓰면 공개 URL이 그대로라
 *   브라우저·CDN 캐시 때문에 옛 사진이 계속 보인다.
 * ⚠ 경로는 `{userId}/{uuid}.{확장자}` **두 세그먼트**여야 한다 — Storage 정책과 profiles의
 *   `profiles_avatar_path_own` CHECK가 둘 다 그 형태를 요구한다(2중 방어). 형식·확장자는 실제로 만들어진 것을 쓴다(`resizeToAvatar`).
 */
export function useUpdateAvatar(userId: string | undefined) {
  const queryClient = useQueryClient();
  const toast = useToast();

  return useMutation({
    mutationFn: async (file: File) => {
      const supabase = await requireBrowserSupabase();
      if (!userId) throw new Error(SIGN_IN_REQUIRED_MESSAGE);

      if (!ACCEPTED_IMAGE_TYPES.includes(file.type)) {
        throw new Error("JPG·PNG·WebP 이미지만 올릴 수 있어요.");
      }
      if (file.size > MAX_SOURCE_BYTES) {
        // 리사이즈 전 원본이 지나치게 크면 브라우저 메모리를 먼저 지킨다
        throw new Error("이미지가 너무 커요. 20MB 이하로 올려 주세요.");
      }

      // 변환과 크기 검사를 먼저 끝낸다 — 여기서 실패하면 기존 사진을 건드리지 않은 채 끝난다
      const { blob, extension } = await resizeToAvatar(file);
      if (blob.size > MAX_UPLOAD_BYTES) {
        throw new Error("이미지를 충분히 줄이지 못했어요. 다른 사진을 골라 주세요.");
      }

      const bucket = supabase.storage.from(AVATAR_BUCKET);
      const { data: existing, error: listError } = await bucket.list(userId);
      if (listError) {
        console.error("[profile] 기존 아바타 조회 실패:", listError);
        throw new Error("기존 사진을 확인하지 못했어요. 잠시 후 다시 시도해 주세요.");
      }

      const path = `${userId}/${crypto.randomUUID()}.${extension}`;
      const { error: uploadError } = await bucket.upload(path, blob, { contentType: blob.type });
      if (uploadError) {
        console.error("[profile] 아바타 업로드 실패:", uploadError);
        throw new Error(uploadRejectionMessage(uploadError));
      }

      const { data, error } = await supabase
        .from("profiles")
        .update({ avatar_path: path })
        .eq("id", userId)
        .select("avatar_path");

      if (error) {
        console.error("[profile] 아바타 경로 저장 실패:", error);
        // ⚠ 서버가 **거부한 것이 확실할 때만**(에러 코드가 있다) 방금 올린 파일을 되돌린다. 응답을 못 받은 실패는 DB에 이미
        //   반영됐을 수 있어, 지우면 DB가 없는 파일을 가리킨다 — 남겨 두면 다음 교체가 치운다
        if (error.code) await bucket.remove([path]);
        throw new Error(await toWriteErrorMessage(supabase, error));
      }
      // RLS 위반은 에러가 아니라 0행이다
      if (data.length === 0) {
        await bucket.remove([path]);
        throw new Error("변경 권한이 없어요.");
      }

      if (existing.length > 0) {
        const { error: removeError } = await bucket.remove(existing.map((item) => `${userId}/${item.name}`));
        if (removeError) console.error("[profile] 옛 아바타 삭제 실패:", removeError);
      }

      return path;
    },
    /**
     * 무효화 대상은 `invalidateProfileConsumers`가 단독으로 갖는다(닉네임 훅과 같은 목록).
     * 낙관적 업데이트가 없으므로 Promise를 반환해 리페치까지 isPending을 유지한다.
     *
     * ⚠ **`onSuccess`가 아니라 `onSettled`다.** 경로 저장의 응답을 못 받은 실패는 서버에 반영됐을 수도 있다 —
     *   실패해도 다시 받아 화면을 서버의 사실에 맞춘다.
     */
    onSettled: () =>
      invalidateProfileConsumers(queryClient),
    // 실패를 앱의 유일한 알림 채널로 — 사진 아래 문구는 조건부 평문이라 낭독되지 않는다
    onError: (error) => toast(error.message),
  });
}

/**
 * 버킷이 거부한 경우와 일시 장애를 구분한다.
 *
 * ⚠ `file_size_limit`·`allowed_mime_types` 거부는 **재시도로 절대 풀리지 않는다**
 *   (api-and-db.md — 버킷 설정이 실제 방어선이다). "잠시 후 다시 시도"로 뭉뚱그리면
 *   사용자는 같은 파일로 계속 시도한다.
 */
function uploadRejectionMessage(error: unknown): string {
  const status = (error as { statusCode?: string | number; status?: number }) ?? {};
  const code = Number(status.statusCode ?? status.status);
  if (code === 413) return "사진 용량이 커서 올리지 못했어요. 다른 사진을 골라 주세요.";
  if (code === 415) return "지원하지 않는 이미지 형식이에요. JPG·PNG·WebP로 올려 주세요.";
  return "사진을 올리지 못했어요. 쓰던 사진은 그대로예요. 잠시 후 다시 시도해 주세요.";
}
