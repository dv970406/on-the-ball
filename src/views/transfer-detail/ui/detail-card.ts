/**
 * 넓은 화면의 구역 — **상자가 아니라 위쪽 헤어라인 한 줄**로 가른다. 좁은 화면에는 구역 표시가 없다(그냥 흐른다).
 * ⚠ 구역마다 테두리 상자 + 회색 바탕을 두지 않는다 — 한 화면에 상자가 일곱 개 서면 무엇이 본문인지 읽히지 않는다. 바탕은 하나이고
 *   구역은 선과 제목이 가른다.
 */
export const WIDE_CARD = "lg:border-t lg:border-hairline-cool lg:pt-6";
/** 그 구역의 제목 — `section-title`(15px)과 뜻이 다르다(상세 본문의 큰 절 제목이다) */
export const WIDE_CARD_TITLE = "text-[17px] font-semibold tracking-[-0.4px] text-ink";
