// ─────────────────────────────────────────────────────────────
// 한반도 평화학교 앱 설정
// Firebase 연결 설정은 빌드 모드로 주입합니다.
// ─────────────────────────────────────────────────────────────
export const APP = {
  displayName: "한반도 평화학교",
  name: "한반도 평화학교",
  cohortName: "부산 청년 과정",
  org: "민주평화통일자문회의 부산지역회의",
  version: "1.5.1",
  year: 2027,
  privacyVersion: "2027-01",          // 개인정보 처리방침 버전 (바꾸면 재동의 안내)
  termsVersion: "2027-01",            // 이용약관 버전
  legalEffective: "2027-01-01",       // 처리방침·약관 시행일
  archiveUrl: "https://youtharchive.kr/",
  // 시험용 앱 설치 링크 (안드로이드 APK는 main에 올릴 때마다 자동 갱신)
  androidApk: "https://github.com/KDYPOHO/peace-school-busan/releases/download/test-latest/peace-school.apk",
  testGuide: "https://github.com/KDYPOHO/peace-school-busan/blob/main/docs/TESTING.md",
  accountDeletionUrl: "https://kdypoho.github.io/peace-school-busan/?account=delete",
  contact: "민주평통 부산지역회의 사무처"
};

// 기본과정 (계획서 기준, 날짜는 KST)
export const LECTURES = [
  { n: 1, date: "2027-04-10", start: "13:00", end: "17:00", title: "입학식 및 「피란수도 부산이 말하는 평화」", tag: "입학식" },
  { n: 2, date: "2027-05-01", start: "13:00", end: "17:00", title: "분단체제와 한반도 정세 쉽게 읽기" },
  { n: 3, date: "2027-05-15", start: "13:00", end: "17:00", title: "북한 바로알기: 북한이탈 청년과의 대화" },
  { n: 4, date: "2027-05-29", start: "13:00", end: "17:00", title: "급변하는 국제정세와 한반도" },
  { n: 5, date: "2027-06-05", start: "13:00", end: "17:00", title: "청년이 만드는 평화: 아이디어 라운드 테이블", tag: "수료식" }
];
export const VENUE = "협력 대학 강당(안) · 온라인 동시 중계";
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
export const TEAMS = Array.from({ length: 10 }, (_, i) => `${i + 1}팀`);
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
  dept: "민주평화통일자문회의 부산지역회의 사무처",
  phone: "(사무처 대표 전화 확정 후 기재)",
  email: "todaklife@gmail.com"
};
