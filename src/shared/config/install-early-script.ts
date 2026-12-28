/**
 * 설치 이벤트(`beforeinstallprompt`)를 하이드레이션 전에 받아 두는 인라인 스크립트 — 루트 layout의 `<head>`가 싣는다.
 *
 * ⚠ 이벤트는 다시 오지 않는데, 느린 기기(CPU 6배 감속)에서는 앱의 리스너가 `load`보다 약 0.4초 늦게 붙었다(실측) — 그 사이에 온
 *   이벤트를 놓치면 설치 안내가 조용히 사라진다. 받아 둔 값은 `useInstallPromptCapture`(`@/shared/lib`)가 꺼내 쓴다.
 * ⚠ 데스크톱(마우스)은 브라우저의 설치 버튼에 맡긴다 — 조건은 그 훅의 `onPrompt`와 같아야 한다.
 */
export const INSTALL_EARLY_SCRIPT = `addEventListener("beforeinstallprompt",function(e){if(matchMedia("(pointer: coarse)").matches){e.preventDefault();window.__otbInstallPrompt=e}})`;
