"use client";

import { useEffect, useState } from "react";
import { useToastStore } from "@/shared/lib";

/**
 * 목적격 조사 — 받침이 있으면 `을`, 없으면 `를`.
 *
 * ⚠ 호출부가 "딜", "보드"처럼 **명사만** 넘길 수 있게 하려고 둔다. 조사를 prop에
 *   섞으면(`noun="보드를"`) 다음 화면이 "딜를"이라고 적어도 아무도 못 잡는다.
 * ⚠ 이 파일 밖으로 내보내지 않는다 — 소비처가 하나뿐이라 공용화 기준(3회)에 못 미친다.
 *   한글 음절이 아니면(영문·숫자) 판정할 근거가 없으므로 `를`로 둔다.
 */
function objectParticle(noun: string): "을" | "를" {
  const last = noun.codePointAt(noun.length - 1) ?? 0;
  if (last < 0xac00 || last > 0xd7a3) return "를";
  // 한글 음절 = ((초성 * 21) + 중성) * 28 + 종성 → 나머지가 0이면 받침이 없다
  return (last - 0xac00) % 28 === 0 ? "를" : "을";
}

interface StaleBannerProps {
  /** 화면이 그리고 있는 것의 이름 — 조사 없이 명사만("딜"·"보드") */
  noun: string;
  /** 다시 받기 — Promise를 돌려주면(`() => refetch()`) 끝날 때까지 진행 중으로 표시한다 */
  onRetry: () => void | Promise<unknown>;
}

/** 재시도가 끝났다는 신호가 없을 때(Promise를 돌려주지 않는 핸들러) 진행 표시를 거두는 시간 */
const FALLBACK_MS = 800;

/**
 * 리페치가 실패했지만 **보여줄 데이터는 있을 때** 목록 위에 얹는 배너.
 *
 * ⚠ 이 배너의 존재 이유가 규약이다(`data-and-state.md`) — TanStack Query는 성공 후 리페치가
 *   실패해도 `data`를 유지하므로, `error`를 데이터 렌더보다 먼저 보고 화면을 갈아치우면
 *   관심 토글 한 번에 네트워크가 잠깐 끊겨도 **읽고 있던 목록이 통째로 사라진다.**
 *   전체 대체는 `error && !data`일 때뿐이다 → **호출부의 조건은 반드시 `error && data`다.**
 *
 * ⚠ 라이브 리전(`role="status"`)을 붙이지 않는다 — 알림 채널은 `ToastViewport` 하나가
 *   소유한다(`code-quality.md`). 게다가 리전과 내용이 같은 순간에 마운트되면 발화가
 *   불안정하다. 이건 뮤테이션 실패가 아니라 조회 실패의 지속 표시다.
 * ⚠ 다만 **뜰 때 한 번은 토스트로도 알린다.** 배너는 목록 맨 위에 놓여, 아래를 읽고 있던 사용자는 지금 보는 내용이
 *   옛것이라는 것을 알 길이 없다. 지속 표시(다시 시도)는 배너가, 그 순간의 알림은 토스트가 진다.
 * ⚠ 글자는 `ink-mute`다 — 읽어야 하는 12px 글자라 `ink-mute-2`(2.8:1)로는 대비가 모자란다.
 */
export function StaleBanner({ noun, onRetry }: StaleBannerProps) {
  const [pending, setPending] = useState(false);
  const message = `최신 ${noun}${objectParticle(noun)} 불러오지 못했어요.`;

  // 배너가 뜬 순간(= 재조회가 실패한 순간) 한 번 — 성공해 사라졌다가 다시 실패하면 다시 알린다.
  // ⚠ 이미 떠 있는 알림은 덮지 않는다 — 방금 누른 동작의 실패(뮤테이션의 `onError`)가 더 구체적인 문구다
  useEffect(() => {
    const { message: showing, show } = useToastStore.getState();
    if (showing === null) show(message);
  }, [message]);

  const handleRetry = () => {
    if (pending) return;
    const result = onRetry();
    setPending(true);
    if (result instanceof Promise) {
      result.then(
        () => setPending(false),
        () => setPending(false),
      );
      return;
    }
    window.setTimeout(() => setPending(false), FALLBACK_MS);
  };

  return (
    <p className="break-keep px-5 py-3 text-center text-[12px] text-ink-mute">
      {message}{" "}
      <button
        type="button"
        onClick={handleRetry}
        disabled={pending}
        className="hit-area underline underline-offset-2 disabled:no-underline"
      >
        {pending ? "다시 시도 중…" : "다시 시도"}
      </button>
    </p>
  );
}
