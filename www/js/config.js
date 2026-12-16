// ─────────────────────────────────────────────────────────────
// 한반도 평화학교 앱 설정
// Firebase 연결 설정은 빌드 모드로 주입합니다.
// ─────────────────────────────────────────────────────────────
export const APP = {
  displayName: "한반도 평화학교",
  name: "한반도 평화학교",
  cohortName: "부산 청년 과정",
  org: "민주평화통일자문회의 사무처",          // 주최·주관 (계획서 v5)
  partner: "민주평화통일자문회의 부산지역회의", // 운영 협력
  certIssuer: "민주평화통일자문회의",           // 수료증 발급 기관 (항상 이 명칭, 총괄 지시 2026-12-16)
  version: "2.0.0",
  year: 2027,
  privacyVersion: "2027-04",          // 개인정보 처리방침 버전 (바꾸면 재동의 안내)
  termsVersion: "2027-01",            // 이용약관 버전
  legalEffective: "2027-01-01",       // 처리방침·약관 시행일
  archiveUrl: "https://youtharchive.kr/",
  // 시험용 앱 설치 링크 (안드로이드 APK는 main에 올릴 때마다 자동 갱신)
  androidApk: "https://github.com/KDYPOHO/peace-school-busan/releases/download/test-latest/peace-school.apk",
  testGuide: "https://github.com/KDYPOHO/peace-school-busan/blob/main/docs/TESTING.md",
  accountDeletionUrl: "https://kdypoho.github.io/peace-school-busan/?account=delete",
  verifyUrl: "https://kdypoho.github.io/peace-school-busan/?verify=",   // 수료증 진위 확인 주소
  contact: "민주평통 사무처 (운영 협력: 부산지역회의)"
};

// 기본과정 (계획서 기준, 날짜는 KST)
// 기능 켜기·끄기. 답사·숙박형 심화(선발·팀·방 배정·안전 점호)는 사무처가 새 일정을 정할 때까지 보류(2026. 12. 16.)
// false면 메뉴에서만 숨기고 자료·보안 규칙은 그대로 둠
export const FEATURES = { deep: false };

export const LECTURES = [
  { n: 1, date: "2027-04-10", start: "13:00", end: "17:00", title: "입학식 및 「피란수도 부산이 말하는 평화」", tag: "입학식" },
  { n: 2, date: "2027-05-01", start: "13:00", end: "17:00", title: "분단체제와 한반도 정세 쉽게 읽기" },
  { n: 3, date: "2027-05-15", start: "13:00", end: "17:00", title: "북한 바로알기: 북한이탈 청년과의 대화" },
  { n: 4, date: "2027-05-29", start: "13:00", end: "17:00", title: "급변하는 국제정세와 한반도" },
  { n: 5, date: "2027-06-05", start: "13:00", end: "17:00", title: "청년이 만드는 평화: 아이디어 라운드 테이블", tag: "수료식" }
];
export const VENUE = "협력 대학 강당(안) · 온라인 동시 중계";
// 기본과정 회차 진행 순서(안): 강연 80분 + 라운드 테이블 80분 (운영계획(안) v5)
export const LECTURE_FLOW = [
  ["12:30~13:00", "현장 접수 · QR 출석"],
  ["13:00~13:10", "개회 · 안내"],
  ["13:10~14:30", "강연 (80분)"],
  ["14:30~14:50", "휴식"],
  ["14:50~16:10", "라운드 테이블 (80분)"],
  ["16:10~16:50", "조별 결과 공유"],
  ["16:50~17:00", "마무리 · 다음 회차 안내"]
];
// 강의 만족도 조사(안): 5점 척도 5문항, 출석한 강의만 한 번 응답
export const SURVEY_QUESTIONS = [
  "강의 내용이 이해하기 쉬웠어요",
  "평화·통일 문제를 생각하는 데 도움이 됐어요",
  "라운드 테이블(토론)이 유익했어요",
  "운영(시간·장소·중계)이 원활했어요",
  "다음 강의에도 참여하고 싶어요"
];
export const SURVEY_SCALE = ["전혀 아니에요", "아니에요", "보통이에요", "그래요", "매우 그래요"];
// 개인정보 보관 기한: 처리방침 제3조(심화과정 종료일 2027. 8. 15. 후 1년)
export const RETENTION_UNTIL = "2028-08-15";
export const LECTURE_BRING = "앱 QR 수강증, 필기구 (온라인은 중계 링크와 확인 코드)";
export const LECTURER_NOTE = "강사는 섭외 중이며 확정되면 공지로 안내해요 (확인 필요).";
export const PASS_COUNT = 4;          // 5강 중 4강 이상 수료
export const ONSITE_CAP = 150;        // 현장 정원 (계획서 v4, 선착순)
export const DEEP = {
  title: "심화과정 · 부산 2박3일",
  dates: "2027. 8. 13.(금) ~ 8. 15.(일)",
  cap: 50,
  teams: 10,
  days: [
    { d: "1일차 8. 13.(금)", items: ["11:00 부산역 집결·등록", "13:00 현장교육 (2개 반 순환, 반별 2곳)", "16:30 숙소 이동·입실 및 휴식", "19:30 개회식 · 20:00~ 자유시간"] },
    { d: "2일차 8. 14.(토)", items: ["오전 1차 팀별 모임 (10팀)", "오후 2차 팀별 모임 · 16:00 예선 (본선 4팀 선정)", "저녁 만찬 · 레크리에이션 자율 참여"] },
    { d: "3일차 8. 15.(일)", items: ["09:30 본선 발표·시상 · 청년 평화 선언", "11:30 기념촬영 · 중식", "13:30 부산역 해산"] }
  ]
};
// 심화과정 안전 점호(안): 일자별 집결·취침 확인 (선발자만, 미확인자는 운영진이 개별 확인)
export const ROLLCALLS = [
  { id: "d1a", day: "2027-08-13", label: "1일차 11:00 부산역 집결" },
  { id: "d1n", day: "2027-08-13", label: "1일차 취침 점호" },
  { id: "d2a", day: "2027-08-14", label: "2일차 아침 집결" },
  { id: "d2n", day: "2027-08-14", label: "2일차 취침 점호" },
  { id: "d3a", day: "2027-08-15", label: "3일차 아침 집결" }
];
export const ROOM_MAX = 20;           // 방 이름 최대 글자 수 (예: "701호")
export const JUDGE_INVITE_DAYS = 14;  // 외부 심사위원 초대 코드 유효 기간(일)
export const TEAMS = Array.from({ length: 10 }, (_, i) => `${i + 1}팀`);
// 심화과정 해커톤 진행 방식 (계획서 v5): 예선 2개 조(각 5팀) → 조별 상위 2팀, 본선 4팀
export const PRELIM_GROUPS = [{ name: "A조", teams: [0, 1, 2, 3, 4] }, { name: "B조", teams: [5, 6, 7, 8, 9] }];
export const FINALISTS_PER_GROUP = 2;
// 심화과정 시상 체계(안) — 상 명칭·수여 가능 여부·상금은 사무처·통일부 확인 필요(추정), 상금은 원천징수 후 지급
export const AWARDS = [
  { name: "의장상", by: "민주평통 의장", round: "본선", rank: 1, teams: 1, prize: 300, note: "사무처 상신 절차 확인 필요" },
  { name: "통일부장관상", by: "통일부장관", round: "본선", rank: 2, teams: 1, prize: 200, note: "통일부 협의 필요" },
  { name: "수석부의장상", by: "민주평통 수석부의장", round: "본선", rank: 3, teams: 1, prize: 150 },
  { name: "사무처장상", by: "민주평통 사무처장", round: "본선", rank: 4, teams: 1, prize: 100 },
  { name: "부산지역회의 부의장상 (장려)", by: "부산지역회의 부의장", round: "예선", rank: 0, teams: 2, prize: 50, note: "본선에 오르지 못한 팀 중 예선 우수 2팀" }
];
export const AWARD_NOTE = "시상 명칭·수여 여부·상금은 사무처·통일부 확인 후 확정(안)이며, 상금은 관련 세법에 따라 원천징수 후 지급해요.";
export const CRITERIA = [
  { k: "독창성", w: 30 }, { k: "실현 가능성", w: 30 }, { k: "평화 가치", w: 25 }, { k: "발표", w: 15 }
];
export const REGIONS = ["서울", "부산", "대구", "인천", "광주", "대전", "울산", "세종", "경기", "강원", "충북", "충남", "전북", "전남", "경북", "경남", "제주", "해외"];
export const DEEP_APPLY_UNTIL = "2027-06-25"; // 심화 지원 마감 (KST, 실행계획 기준). 운영은 courseSchedule/deep.closesAt = 2027-06-26 00:00 KST
export const DEEP_STATUS = { submitted: "검토 중", selected: "선발", waitlist: "예비 선발", rejected: "미선발" };

// 개인정보 보호책임자 (개인정보 보호법 제31조) — 사무처 확정 후 반드시 실제 정보로 바꾸세요
export const PRIVACY_OFFICER = {
  title: "개인정보 보호책임자",
  name: "강동엽",
  dept: "민주평화통일자문회의 사무처 (지정 예정, 부산지역회의 운영 협력)",
  phone: "(사무처 대표 전화 확정 후 기재)",
  email: "todaklife@gmail.com"
};
