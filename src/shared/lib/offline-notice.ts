"use client";

import { useEffect } from "react";
import { useToastStore } from "./toast-store";

/**
 * 연결이 끊기면 그 순간에 알린다 — 끊긴 채 누른 링크는 응답이 없다가 브라우저의 오프라인 화면으로 넘어가고,
 * 누른 버튼은 한참 뒤에야 실패 문구가 뜬다. 무엇이 문제인지 먼저 말해 둔다. 다시 연결되면 그것도 알린다.
 * **늘 마운트된 자리에 한 번** 둔다(루트의 `AppProviders`).
 *
 * ⚠ `navigator.onLine`은 "네트워크 인터페이스가 있다"일 뿐이라 `true`여도 연결이 안 될 수 있다 — 그래서 상태를 화면에
 *   그리지 않고(믿을 수 없는 표시가 된다) 끊김·복구 **이벤트**만 알린다.
 */
export function useOfflineNotice() {
  useEffect(() => {
    const show = useToastStore.getState().show;
    const onOffline = () => show("인터넷 연결이 끊겼어요. 연결을 확인해 주세요.");
    const onOnline = () => show("다시 연결됐어요.");
    window.addEventListener("offline", onOffline);
    window.addEventListener("online", onOnline);
    return () => {
      window.removeEventListener("offline", onOffline);
      window.removeEventListener("online", onOnline);
    };
  }, []);
}
