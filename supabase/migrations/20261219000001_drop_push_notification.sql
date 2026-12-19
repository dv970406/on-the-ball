-- 웹 푸시 알림을 걷는다 — 기기 구독과 발송 기록.
--
-- 왜: 알림 기능을 앱·수집 스크립트에서 지웠다. 구독 행에는 브라우저의 푸시 주소와 암호화 키가 들어 있어, 쓰지 않으면서 남겨 둘
-- 이유가 없다(개인정보처리방침에서도 수집 항목을 뺐다).
--
-- ⚠ 순서 — **코드 배포가 먼저다.** 옛 수집 스크립트(매시)가 발송 기록을, 옛 앱 번들이 구독을 아직 쓰는 동안 표를 지우면 그쪽이 에러를 낸다.
-- ⚠ 표가 사라지면 정책·grant·인덱스·트리거도 함께 사라진다. 트리거 함수와 enum은 따로 지운다.

drop table public.transfer_deal_push_log;
drop table public.profiles_push_subscription;

drop function public.profiles_push_subscription_prune();

-- 발송 기록만 쓰던 타입이다 — 화면의 상태 톤(`TransferStatus`)은 TS가 갖는다
drop type public.transfer_status_tone;
