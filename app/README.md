# 영양제 앱 MVP (개발 폴더)

기획서 `영양제관리앱_서비스기획서_v0.1.md`(v2.19)를 바탕으로 한 MVP 코드 폴더예요.

- 앱 이름은 아직 미확정이라 코드에 직접 쓰지 않아요. `shared/config/app.json`의 `appName` 한 곳만 바꾸면 돼요.
- 화면 기술은 Expo(React Native)로 정했어요 (2026-11-30). 앱 코드는 `mobile/`, 공통 자료는 `shared/`에 있어요.

## 폴더

| 경로 | 내용 |
|---|---|
| `MVP_범위.md` | 첫 버전에 넣는 것과 빼는 것 |
| `shared/config/app.json` | 앱 이름, 마스코트 이름, 색, 연령 제한 등 설정값 |
| `shared/copy/ko.json` | 화면 문구. 말투 규칙(듀 반말, 안내 해요체, 경고·면책 해요체)을 키 앞부분으로 구분 |
| `shared/data/slots.json` | 하루 5개 섭취 시간대와 기본 알림 시각 |
| `shared/data/profile_options.json` | 성별·나이 구간·임신 여부 선택지 |
| `shared/schema/*.schema.json` | 기기에 저장할 데이터 구조 (건강정보는 기기에만 저장) |
| `tools/check_copy.mjs` | 문구 검사기: 효능 암시 표현, 말투 규칙, 앱 이름 하드코딩을 잡아내요 |
| `mobile/` | Expo 앱 코드. 실행 방법은 `mobile/README.md` |

## 문구 검사 실행

```
node app/tools/check_copy.mjs
```
