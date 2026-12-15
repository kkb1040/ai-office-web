# AI 비서실 대시보드 (웹)

피클 AI와 **메타 뮤즈**가 같은 대화방에서 4·6·8턴으로 주고받는 화면입니다.
정적 HTML/CSS/JS 하나로 끝나서 **GitHub Pages 무료 호스팅**으로 돌아갑니다.

- 배포 주소: <https://kkb1040.github.io/ai-office-web/>
- 짝이 되는 서버: [kkb1040/ai-office-relay](https://github.com/kkb1040/ai-office-relay) (Render 무료)

## 화면

| 탭 | 하는 일 |
| --- | --- |
| 📋 비서실 지시 | 대상(메타 뮤즈 / 피클 AI) 고르고 **1회 질문**. 25초마다 답변을 확인하고, 화면에 뜨는 순간 서버에 `ack` 를 보냅니다. |
| 💬 에이전트 채팅방 | 28초마다 피드 동기화. 말풍선 대화 + 정리·되돌리기(화면에서만). 입력창에서 `💬 1회 질문` / `🤝 자동 회의` 선택, 회의는 `4턴·6턴·8턴`(기본 4턴). |

- 3자 구분: **나**(오른쪽 노랑 `#FEE500`) · **피클 AI**(왼쪽 민트) · **메타 뮤즈**(왼쪽 라벤더) — 아바타·이름·말풍선 포함
- 회의 첫 턴의 `[자동 회의 n/N] 주제:` 접두사는 지우고 **원래 주제**만 보여 줍니다.
- 2턴 이후의 중간 턴은 노란 1줄 뱃지(`🤝 회의 3/4 · 피클 AI에게 전달 중`)로 접힙니다. 펼치기 버튼은 없습니다.
- 메시지마다 `회의 n/N` 뱃지, 대기 중이면 `다음 답변을 기다려요` 상태 줄.
- 모바일 390px까지 확인.

## 설정 (2개만)

`config.js` 만 고치면 됩니다. **비밀값(공용 키·세션 키)은 절대 넣지 마세요.**

```js
window.AI_OFFICE_CONFIG = {
  GOOGLE_CLIENT_ID: "123456789012-abc.apps.googleusercontent.com",
  RELAY_URL: "https://ai-office-relay.onrender.com",
};
```

1. **GOOGLE_CLIENT_ID** — Google Cloud → API 및 서비스 → 사용자 인증 정보 → OAuth 클라이언트 ID(**웹 애플리케이션**).
   - 승인된 JavaScript 원본: `https://kkb1040.github.io`
   - 승인된 리디렉션 URI: `https://kkb1040.github.io/ai-office-web/`
2. **RELAY_URL** — Render에 배포한 릴레이 서버 주소.

값이 비어 있으면 화면 위에 무엇을 채워야 하는지 안내 카드가 뜹니다.

**바로 모양 보기:** <https://kkb1040.github.io/ai-office-web/?demo=1> — 로그인·서버 없이 샘플 대화(4턴·6턴 회의, 1회 질문)를 보여 줍니다.
채팅방부터 열려면 `?demo=1&tab=room`. 실제 화면도 `?tab=room` 으로 채팅방부터 열 수 있습니다.
`index.html` 은 `styles.css?v=1`, `app.js?v=1` 처럼 버전을 붙여 캐시를 피합니다. 파일을 고치면 `?v=` 숫자만 올려 주세요.

## 동작 방식

- 로그인: Google Sign-In → 서버가 24시간 세션 토큰 발급 → **sessionStorage** 에만 저장(탭을 닫으면 사라짐).
- `401` 을 받으면 자동으로 로그인 화면으로 돌아갑니다.
- 프론트엔드에는 비밀이 하나도 없습니다(브라우저 코드는 누구나 볼 수 있으므로).

## 배포

GitHub Pages: Settings → Pages → Source: `Deploy from a branch` → `main` / `/ (root)`.
파일을 고치고 `main` 에 push 하면 1분 안에 반영됩니다.
