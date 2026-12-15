/*
 * AI 비서실 대시보드 설정 — 이 파일에서만 값을 바꾸면 됩니다.
 *
 * ⚠️ 여기에 절대 넣으면 안 되는 것: RELAY_SHARED_KEY(공용 키), SESSION_SECRET.
 *    브라우저 코드는 누구나 볼 수 있습니다. 공용 키는 Render 환경변수와
 *    메타 뮤즈 보안 저장소에만 넣으세요.
 */
window.AI_OFFICE_CONFIG = {
  // 1) Google Cloud → API 및 서비스 → 사용자 인증 정보 → OAuth 클라이언트 ID
  //    유형: "웹 애플리케이션" / 승인된 JavaScript 원본에 이 사이트 주소를 추가
  //    예) 123456789012-abc123def456.apps.googleusercontent.com
  GOOGLE_CLIENT_ID: "748445535685-oel6i2fe3ndrs8g8ea6jcovc8209hkiv.apps.googleusercontent.com",

  // 2) Render에 배포한 릴레이 서버 주소 (끝에 / 없이)
  //    예) https://ai-office-relay.onrender.com
  RELAY_URL: "https://ai-office-relay-3emj.onrender.com",
};
