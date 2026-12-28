/**
 * iOS·iPadOS의 브라우저인가(사파리와 그 엔진을 쓰는 인앱 브라우저·홈 화면 앱 모두).
 * ⚠ iPadOS의 UA는 맥과 같아 터치 지점 수로 가른다.
 * ⚠ 브라우저에서만 부른다(이벤트 핸들러 · effect).
 */
export function isIos(): boolean {
  const ua = navigator.userAgent;
  return /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
}
