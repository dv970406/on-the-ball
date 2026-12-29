"use client";

import { usePathname } from "next/navigation";
import { useEffect, type RefObject } from "react";
import { isFreshArrival } from "./in-app-history";
import { screenScroller, scrollEventTarget } from "./screen-scroll";

/**
 * 화면의 스크롤 위치를 sessionStorage에 저장/복원한다. 굴리는 것은 `ref`의 `<main>`이 스스로 스크롤하면 그것, 아니면 문서다
 * (`screenScroller` — 좁은 화면은 문서가 스크롤한다).
 * 디테일 화면이 별도 라우트라 탭 레이아웃이 unmount되므로,
 * 리스트 → 디테일 → 뒤로가기 왕복 시 스크롤 위치를 유지하기 위해 필요하다.
 *
 * 복원은 콘텐츠(데이터)가 로드되어 스크롤 높이가 충분해질 때까지 재시도하고,
 * 저장 리스너는 복원이 끝난 뒤에 붙인다 — 로드 전 클램프된 scrollTop이
 * 저장값을 덮어써 원래 위치를 잃는 문제 방지.
 *
 * ⚠ **되살리는 것은 돌아온 화면뿐이다**(뒤로·앞으로 · 새로 고침 · 칸을 바꿔 끼운 이동 — `isFreshArrival`). 링크를 눌러 새로 들어간
 *   화면은 맨 위에서 시작하고 저장값도 0으로 덮는다 — 안 덮으면 한 번도 굴리지 않고 떠났다 돌아올 때 지난 방문의 자리가 되살아난다.
 * ⚠ 재시도는 rAF **와 타이머 양쪽**에 건다. 이유는 아래 `schedule` 주석에.
 * ⚠ 저장은 스크롤이 멎은 뒤 한 번이다(`SAVE_DEBOUNCE_MS`) — 프레임마다 쓰면 스크롤하는 동안 sessionStorage 쓰기(동기 I/O)가
 *   초당 수십 번 나간다. 대신 아직 쓰지 않은 값은 화면을 떠날 때(cleanup)와 문서를 떠날 때(`pagehide`) 마저 쓴다.
 */
/** 스크롤이 이만큼 멎으면 저장한다 */
const SAVE_DEBOUNCE_MS = 150;

/** 저장 키의 단일 소스 */
function scrollKey(pathname: string) {
  return `otb-scroll:${pathname}`;
}

/**
 * @param screen 저장 자리의 이름 — 기본은 지금 경로다. **화면이 그대로인데 경로가 바뀌는 화면**은 고정된 이름을 준다
 *   (이적 보드는 딜을 고르면 주소가 그 딜의 상세 경로가 된다 — 경로를 키로 두면 고를 때마다 이 effect가 다시 돌아
 *   새 키의 저장값(없으면 0)으로 목록을 맨 위로 올린다).
 */
export function useScrollRestore(ref: RefObject<HTMLElement | null>, screen?: string) {
  const pathname = usePathname();
  const place = screen ?? pathname;

  useEffect(() => {
    if (!ref.current) return;
    // 굴리는 요소와 그 스크롤 이벤트가 오는 곳 — 문서면 이벤트는 `window`에 온다
    const el = screenScroller(ref.current);
    const scrollTarget = scrollEventTarget(el);
    // 아래 함수 선언들은 호이스팅되어 TS가 좁힘을 잃는다 — 값을 따로 잡는다
    const node = el;

    const key = scrollKey(place);
    /**
     * ⚠ sessionStorage 접근은 실패할 수 있다 — 사파리의 쿠키·사이트 데이터 차단이나
     *   일부 임베드 환경에서 접근 자체가 throw한다. effect에서 터지면 목록 화면이
     *   통째로 app/error.tsx로 떨어지므로, 스크롤 복원 실패는 조용히 넘긴다
     *   (기능이 아니라 편의다).
     */
    const readSaved = () => {
      try {
        return Number(sessionStorage.getItem(key) ?? 0);
      } catch {
        return 0;
      }
    };
    const writeSaved = (value: number) => {
      try {
        sessionStorage.setItem(key, String(value));
      } catch {
        // 저장 불가 환경 — 복원을 포기할 뿐 화면은 정상 동작한다
      }
    };

    const fresh = isFreshArrival();
    if (fresh) writeSaved(0);
    const saved = fresh ? 0 : readSaved();

    let disposed = false;
    let raf = 0;
    let retryTimer = 0;
    let saveTimer = 0;
    /** 아직 쓰지 않은 위치 — `null`이면 쓸 것이 없다 */
    let pending: number | null = null;
    const startedAt = performance.now();

    const flush = () => {
      clearTimeout(saveTimer);
      if (pending === null) return;
      writeSaved(pending);
      pending = null;
    };
    const onScroll = () => {
      // ⚠ 화면을 떠난 뒤의 스크롤은 세지 않는다. 문서는 다음 화면과 함께 쓰는 스크롤 영역이라, 이동하며 맨 위로 올라간 것(0)이
      //   cleanup보다 먼저 도착하면 그 값이 이 화면의 자리로 저장돼 뒤로 가기가 맨 위로 튄다
      if (!ref.current) return;
      // ⚠ 위치는 **스크롤 이벤트 시점에** 읽어 둔다. 쓰는 시점(타이머·cleanup)에 읽으면 화면을 떠난 뒤
      //   **detached 엘리먼트의 scrollTop(0)이 저장되어** 뒤로가기 시 맨 위로 튄다(실제로 그랬다).
      pending = el.scrollTop;
      clearTimeout(saveTimer);
      saveTimer = window.setTimeout(flush, SAVE_DEBOUNCE_MS);
    };
    let saverAttached = false;
    const attachSaver = () => {
      if (disposed) return;
      scrollTarget.addEventListener("scroll", onScroll, { passive: true });
      // 새로고침·다른 사이트로 떠날 때는 cleanup이 돌지 않는다 — 문서를 떠나는 순간 남은 값을 쓴다
      window.addEventListener("pagehide", flush);
      saverAttached = true;
    };

    /**
     * 다음 시도를 **rAF와 타이머 양쪽에** 건다 — 먼저 도착하는 쪽이 이긴다.
     *
     * ⚠ **rAF만 쓰면 백그라운드 탭에서 영영 돌지 않는다**(실측: `visibilityState:"hidden"`인
     *   탭에서 800ms 동안 0프레임). 그러면 복원이 안 되는 것으로 끝나지 않고
     *   **`attachSaver()`까지 실행되지 않아 그 탭에서는 스크롤 저장도 멈춘다.**
     *   1200ms 상한도 rAF 콜백 안에서 재는 값이라 함께 죽는다.
     *   `Sheet`가 `animationend`에 폴백 타이머를 함께 둔 것과 같은 이유다.
     */
    function schedule() {
      raf = requestAnimationFrame(tryRestore);
      retryTimer = window.setTimeout(tryRestore, 100);
    }
    function unschedule() {
      cancelAnimationFrame(raf);
      clearTimeout(retryTimer);
    }

    function tryRestore() {
      if (disposed) return;
      // 둘 중 하나가 도착했으므로 나머지 예약은 거둔다 — 같은 프레임에 두 번 돌지 않게
      unschedule();
      const canReach = node.scrollHeight - node.clientHeight >= saved - 2;
      const timedOut = performance.now() - startedAt > 1200;
      if (canReach || timedOut) {
        if (saved > 0) node.scrollTop = saved;
        attachSaver();
        return;
      }
      schedule();
    }

    if (saved > 0) {
      schedule();
    } else {
      // 문서는 화면이 바뀌어도 그대로라 직전 화면의 오프셋이 남아 있을 수 있어 0으로 리셋
      el.scrollTop = 0;
      attachSaver();
    }

    return () => {
      disposed = true;
      unschedule();
      // 멎기 전에 화면을 떠났으면 마지막 위치를 지금 쓴다(이벤트 때 읽어 둔 값이다 — 엘리먼트를 다시 읽지 않는다)
      if (saverAttached) flush();
      scrollTarget.removeEventListener("scroll", onScroll);
      window.removeEventListener("pagehide", flush);
    };
  }, [place, ref]);
}
