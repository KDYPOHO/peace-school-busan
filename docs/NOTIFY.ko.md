# 휴대폰 알림·예약 공지 운영 안내 (2.1.0)

근거: 앱 세부 계획서 4장 4·9번, 2026. 12. 21.(월) 총괄 결정(웹 먼저, 열쇠는 비공개 저장소, 30분마다)

## 1. 구조

| 구분 | 내용 |
| --- | --- |
| 무엇을 | ① 예약 공지 게시 ② 새 공지·문의 답변·가입 심사 결과 휴대폰 알림 |
| 언제 | 30분마다(GitHub 사정으로 더 늦을 수 있음). 급한 안내는 앱 공지로 바로 올림 |
| 어디서 | 공개 저장소 `KDYPOHO/peace-school-busan`의 GitHub Actions `30분 알림`(공개 저장소라 실행 시간 무료). 2026. 12. 21. 이 계정의 GitHub 예약 실행이 몇 시간씩 늦어 "이어 돌기"로 바꿈: 한 번 시작하면 약 5시간 40분 동안 매시 7분·37분에 보내고 끝날 때 스스로 다음 회차를 시작 |
| 받는 곳 | 웹(안드로이드 크롬·PC 브라우저). 아이폰은 사파리에서 '홈 화면에 추가'한 앱에서만(iOS 16.4 이상). 앱 설치판(안드로이드·iOS) 알림은 다음 판 |
| 알림 문구 | "새 공지: 제목", "문의에 답변이 왔어요", "가입 심사 결과가 나왔어요"처럼 이름·문의 내용 없이 |
| 기기 정보 | 알림 주소(토큰)만 `pushDevices`에 저장. 본인만 쓰고 지우며 운영진도 못 봄. 알림을 끄거나 탈퇴하면 지움 |
| 비용 | 0원(추가 패키지 없음) |

- ○ 예약 공지: 소통 탭 「공지 올리기」에서 게시를 '예약'으로 고르고 시각을 정함. 발송 프로그램이 멈춰 40분 넘게 늦으면 운영진 앱이 열릴 때 대신 올림(같은 공지가 두 번 올라가지 않음)
- ○ 행사 안내: 과정 > 사회적 대화(준비 단계) 「행사 안내 자동 알림」에 날짜를 넣으면 7일 전·전날 10:00 공지 초안이 나옴. 문구 확인 뒤 저장 = 1회 승인

## 2. 처음 한 번 준비(사용자 몫)

① **웹 알림 공개 열쇠(공개해도 되는 값)**: Firebase 콘솔 → 프로젝트 설정 → 클라우드 메시징 → 웹 구성 → 웹 푸시 인증서 '키 쌍 생성' → 키 복사 → 공개 저장소 `KDYPOHO/peace-school-busan` → Settings → Secrets and variables → Actions → **Variables** → `PSB_WEB_PUSH_KEY`
  - 넣기만 해서는 단추가 보이지 않음. ③까지 넣은 뒤 ④에서 켬

② **알림 전용 서비스 계정**: Google Cloud 콘솔 → IAM 및 관리자 → 서비스 계정 → 새로 만들기(이름 예: `push-notify`)
  - 역할: **Cloud Datastore 사용자**, **Firebase Cloud Messaging API 관리자** 두 가지만
  - 백업용 읽기 전용 계정과 따로 만듦(한 열쇠가 새도 피해를 줄임)
  - 키 → JSON 키 만들기 → 내용 전체를 다음 단계에 넣고 받은 파일은 바로 지움

③ **발송 비밀 값**: 공개 저장소 `KDYPOHO/peace-school-busan` → Settings → Secrets and variables → Actions → **Secrets** → `FIREBASE_NOTIFY_ACCOUNT`
  - Secrets 값은 저장소가 공개여도 밖에 보이지 않고, 남이 보낸 PR(포크)에서는 쓰이지 않음
  - 옮기기 전 비공개 저장소 `KDYPOHO/peace-school-backup`에 넣었던 값은 새 열쇠가 잘 돌면 지우고, 옛 키도 Google Cloud에서 지움
  - 비밀 값이 없으면 발송은 오류 없이 건너뜀(그동안 예약 공지는 운영진 앱이 대신 올림)

④ **알림 켜기 단추 보이기**: 공개 저장소 `KDYPOHO/peace-school-busan` → Settings → Secrets and variables → Actions → **Variables** → `PSB_PUSH_READY` 값 `true` → 다음 웹 배포부터 '나' 탭에 「휴대폰 알림」이 보임
  - 2026. 12. 21. 결정: 발송 열쇠(③)는 나중에 넣음. 그때까지 `PSB_PUSH_READY`를 만들지 않아 단추를 숨김(켜도 알림이 오지 않는 상태 방지)

⑤ **확인**: Actions → 30분 알림 → Run workflow. 처음 실행은 기준 시각만 저장하고 밀린 알림은 보내지 않음

⑥ **멈추기·다시 켜기**: 멈추려면 Settings → Secrets and variables → Actions → **Variables** → `PSB_NOTIFY_LOOP` 값 `off`(도는 회차는 끝까지 돌고 다음 회차부터 멈춤, 바로 멈추려면 Actions에서 도는 실행을 Cancel). 다시 켜려면 값을 지우고 Actions → 30분 알림 → Run workflow
  - 회차가 끊겨도 예비 예약(매시 7분·37분)이 늦게나마 다시 시작함. 동시에 두 회차가 돌지 않음

## 3. 주의

- 서비스 계정 키는 분기 1회 새로 만들고 옛 키는 지움(세부 계획서 6장)
- 알림을 받으려면 각자 '나' 탭에서 켜야 함(브라우저가 허용 여부를 물음)
- 개인정보 처리방침에 '휴대폰 알림용 기기 정보(알림 주소)'를 적어야 함 → 법무·감사팀 검수, 사무처 결정 뒤 `privacyVersion` 변경. **확인 필요**

## 4. 앱(안드로이드·아이폰) 휴대폰 알림

| 구분 | 상태 |
| --- | --- |
| 안드로이드 앱 | 앱 안 작은 플러그인(`PsbPushPlugin`)으로 Firebase 클라우드 메시징 알림 주소를 받음. 발송 프로그램이 앱 기기에는 안드로이드가 직접 그리는 알림을 보냄(앱이 꺼져 있어도 표시) |
| 아이폰 앱 | 안드로이드와 같은 이름의 플러그인(`PsbPushPlugin.swift`)이 애플 알림 주소(APNs)를 받아 Firebase 알림 주소로 바꿈. 아래 준비가 끝나기 전에는 알림 켜기 단추를 숨김. 그동안 아이폰은 사파리 '홈 화면에 추가' 웹앱에서 알림을 받음(iOS 16.4 이상) |
| 비용 | 0원 |

### 안드로이드 앱 준비(사용자 몫, 한 번)

① Firebase 콘솔 → 프로젝트 설정 → 일반 → 「앱 추가」 → 안드로이드 → 패키지 이름 `kr.busan.peaceschool` → 등록
② `google-services.json` 내려받기 → 저장소 `android/app/google-services.json`에 넣음(공개해도 되는 앱 설정 값, 웹 설정과 같은 종류)
③ 새 설치 파일을 만들어 배포 → '나' 탭 「휴대폰 알림」 켜기
- google-services.json이 없으면 앱은 알림 켜기 단추를 숨기고 다른 기능은 그대로 동작

### 아이폰 앱 준비(사용자 몫, 한 번)

① Apple Developer → Certificates, IDs & Profiles → Keys → 「+」 → 「Apple Push Notifications service (APNs)」를 켜고 만들기 → `.p8` 파일 내려받기(한 번만 받을 수 있음). Key ID와 Team ID(`9SHB5A798K`)를 적어 둠
② Firebase 콘솔 → 프로젝트 설정 → 일반 → 「앱 추가」 → Apple → 번들 ID `kr.busan.peaceschool` → 등록 → `GoogleService-Info.plist` 내려받기 → 저장소 `ios/App/App/`에 넣고 Xcode 프로젝트의 App 대상에 추가(공개해도 되는 앱 설정 값)
③ Firebase 콘솔 → 프로젝트 설정 → 클라우드 메시징 → Apple 앱 구성 → APNs 인증 키에 ①의 `.p8`, Key ID, Team ID를 올림. `.p8`은 비밀 열쇠라 채팅·저장소에 넣지 않음
④ 맥북 Xcode에서 서명(Signing & Capabilities)에 「Push Notifications」가 보이는지 확인(저장소의 `App.entitlements`가 켬) → 실기기에서 '나' 탭 「휴대폰 알림」 켜기 → 시험 알림 확인. 시뮬레이터는 실제 알림을 받지 못할 수 있음
- GoogleService-Info.plist가 없으면 앱은 알림 켜기 단추를 숨기고 다른 기능은 그대로 동작
- 스토어 제출용 빌드는 Xcode 자동 서명이 알림 환경을 운영(production)으로 맞춤. **확인 필요**
