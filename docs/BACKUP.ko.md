# 앱 자료 암호화 백업 운영 안내 (2.1.0)

근거: 앱 세부 계획서 4장 12번(전체 자료 백업), 2026. 12. 21.(월) 총괄 결정(자동 암호화 백업, 비공개 저장소 보관)

## 1. 구조

| 구분 | 내용 |
| --- | --- |
| 언제 | 매주 월요일 09:00(한국 시각) 자동, 필요하면 손으로 실행(GitHub 수십 분 지연 가능) |
| 어디서 | 비공개 저장소 `KDYPOHO/peace-school-backup`의 GitHub Actions(무료 한도 안, 1회 약 1~2분 추정) |
| 무엇을 | 앱 자료(Firestore) 전 모음과 하위 모음(의견 쪽지 등). 로그인 계정(비밀번호)은 Firebase 인증에 따로 있어 들어가지 않음 |
| 어떻게 | 파일마다 새 AES-256-GCM 열쇠로 암호화하고, 그 열쇠를 사무처 공개 열쇠(RSA-4096, OAEP-SHA256)로 감쌈 |
| 보관 | 비공개 저장소의 **`backups` 가지**에 `backups/날짜.backup.json` 최근 8주 치. 저장할 때마다 이전 기록을 지워 오래된 자료가 남지 않음. main 가지에는 설정(워크플로)만 둠(백업이 main을 덮어쓰면 30분 알림 같은 예약 실행이 멈출 수 있어 2026. 12. 21. 나눔) |
| 여는 곳 | 비밀 열쇠와 암호가 있는 사무처 PC에서만 |
| 비용 | 0원(추가 패키지 없음, Node 기본 기능만 사용) |

- ○ 관리자 화면(과정 > 운영진 > 자료 백업)의 「전체 자료 백업 내려받기」는 암호화하지 않은 파일을 바로 받는 보조 수단임. 사무처 PC에만 보관

## 2. 처음 한 번 준비(총괄·관리자)

① **백업 열쇠 만들기(사무처 PC)**: 저장소를 받은 폴더에서 `node tools/backup/keygen.mjs` 실행 → 암호(12자 이상) 두 번 입력
  - `backup-public.pem`: 다음 단계에서 GitHub에 넣음
  - `backup-private.pem`과 암호: 사무처 PC와 보관용 USB에만. 저장소·메신저·메일에 올리지 않음. 잃으면 백업을 열 수 없음

② **읽기 전용 서비스 계정 만들기(Google Cloud 콘솔, 사용자 몫)**
  - Firebase 프로젝트 → IAM 및 관리자 → 서비스 계정 → 새로 만들기(이름 예: `weekly-backup`)
  - 역할: **Cloud Datastore 뷰어**(읽기 전용)만. 기본 `firebase-adminsdk` 계정(모든 권한)은 쓰지 않음
  - 키 → JSON 키 만들기 → 받은 파일 내용 전체를 다음 단계에 넣고, 파일은 바로 지움

③ **비공개 저장소에 비밀 값 넣기(사용자 몫)**: `KDYPOHO/peace-school-backup` → Settings → Secrets and variables → Actions → New repository secret
  - `FIREBASE_SERVICE_ACCOUNT`: ②의 JSON 내용
  - `BACKUP_PUBLIC_KEY`: ①의 `backup-public.pem` 내용
  - 비밀 값이 없으면 백업은 오류 없이 건너뜀

④ **첫 실행 확인**: Actions → 주간 암호화 백업 → Run workflow → 기록에 모음별 문서 수만 보이는지, `backups` 가지의 `backups/`에 파일이 생겼는지 확인

## 3. 백업 열기(필요할 때)

```bash
node tools/backup/decrypt.mjs 2027-04-12.backup.json --key backup-private.pem            # 연 파일 만들기
node tools/backup/decrypt.mjs 2027-04-12.backup.json --key backup-private.pem --summary  # 문서 수만 보기
```

- 연 파일(`.opened.json`)에는 개인정보가 들어 있으니 확인 뒤 지움

## 4. 복구 시험

- ○ 자동(분기, 0원): `.github/workflows/backup-drill.yml`이 1·4·7·10월 1일에 가상 자료로 받기 → 암호화 → 열기 → 되살리기를 시험함
- ○ 사무처(분기 1회, 권고): 최신 백업을 `--summary`로 열어 문서 수가 앱 현황판과 맞는지 확인하고, 필요하면 에뮬레이터에 되살려 봄
  ```bash
  FIRESTORE_EMULATOR_HOST=127.0.0.1:8182 node tools/backup/restore.mjs 2027-04-12.opened.json
  ```

## 5. 실제 서비스 복구(사고 때만)

- ① 총괄 결재 → ② 관리자 2인이 복구할 백업 날짜·모음 확인 → ③ 쓰기 권한 계정으로 복구(이 저장소 프로그램은 에뮬레이터에만 쓰도록 막아 둠, 실제 복구 방법은 확인 필요) → ④ 운영진 작업 기록·주간 요약으로 결과 확인
- 미확인: 실제 프로젝트 복구용 절차와 권한은 사고 대응 계획 수립 때 정보화팀이 따로 정함

## 6. 파기

- 보관 기간(처리방침 제3조) 경과 파기 때 비공개 저장소의 `backups` 가지(백업 파일)도 함께 지우고, 열쇠 한 쌍을 폐기함
- 서비스 계정 키는 분기 1회 새로 만들고 옛 키는 지움(세부 계획서 6장)

## 7. 개인정보 처리방침

- 백업 보관 장소(GitHub 비공개 저장소, 미국 소재 사업자)·보관 기간(최근 8주)은 처리방침에 적어야 함 → 법무·감사팀 검수, 사무처 결정 후 `privacyVersion` 변경(재동의) 필요. **확인 필요**
