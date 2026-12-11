# 영양제 앱 MVP (Expo)

기획서 v2.19의 첫 버전 범위(`../MVP_범위.md`)를 Expo(React Native)로 만든 앱이에요. 하나의 코드로 iOS·Android·웹이 함께 돌아가요.

## 휴대폰에서 써보기

1. 컴퓨터에 [Node.js](https://nodejs.org) LTS를 설치해요.
2. 휴대폰에 **Expo Go** 앱을 설치해요 (앱스토어·플레이스토어).
3. 컴퓨터 터미널에서:
   ```
   cd app/mobile
   npm install
   npx expo start
   ```
4. 화면에 나온 QR 코드를 휴대폰 카메라(iOS) 또는 Expo Go(Android)로 찍으면 앱이 열려요.

웹 브라우저로 보려면 `npx expo start` 뒤 `w` 키를 눌러요. 웹에서는 알림과 내보내기가 동작하지 않아요.

## 확인 명령

```
npm test            # 계산 로직 테스트 (연속 기록, 쉬어가기, 알림 대상 등)
npm run typecheck   # 타입 검사
npm run check-copy  # 문구 검사 (효능 표현, 말투, 앱 이름 하드코딩)
```

## 구조

| 경로 | 내용 |
|---|---|
| `src/app/` | 화면 (Expo Router). `onboarding` 시작 동의·기본 정보, `(tabs)/today` 오늘, `(tabs)/supplements` 내 영양제, `(tabs)/settings` 설정, `supplement/[id]` 등록·수정 |
| `src/lib/logic.ts` | 화면과 무관한 계산 (테스트: `logic.test.ts`) |
| `src/lib/storage.ts` | 기기 안 저장. 서버 전송 코드 없음 |
| `src/lib/notifications.ts` | 시간대별 로컬 알림. 알림 내용에 영양제 이름을 넣지 않음 |
| `src/lib/copy.ts` | `../shared/copy/ko.json` 문구를 불러오고 앱 이름과 조사를 채움 |
| `src/components/Dew.tsx` | 마스코트 듀 임시 그림. 컷 이미지가 오면 교체 |
| `app.config.js` | 앱 이름을 `../shared/config/app.json`에서 가져옴 |

## 앱 이름 바꾸기

`../shared/config/app.json`의 `appName`, `appNameEn`, `mascotName`만 고치면 화면 문구, 알림, 홈 화면 앱 이름이 모두 바뀌어요. 조사(은/는, 이/가)도 받침에 맞춰 자동으로 붙어요.

## 출시 전에 남은 일

- 건강정보 저장을 **암호화 저장소**로 바꾸기 (지금은 기기 안 일반 저장소, 기획서 §30-2). 개발 빌드가 필요해요.
- 알림은 Expo Go에서 제한될 수 있어요. 정확히 확인하려면 개발 빌드(`npx eas-cli build --profile development`)로 테스트해요. 안드로이드 제조사별 절전 정책에 따른 알림 누락도 확인 항목이에요 (§30-2).
- 실제 듀 컷 이미지 적용, 앱 아이콘·스플래시 교체.
- 번들 ID(`com.example.supplementapp`)를 실제 값으로 바꾸기.
