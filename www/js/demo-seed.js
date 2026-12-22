// 간담회 시연용 가상 자료 (실제 참가자 정보 없음, 이름은 모두 "가상 참가자 nn")
// 시연 시각은 2027. 5. 15.(토) 14:20 (3강 진행 중)으로 고정해 출석·현황 화면을 보여 줌
import { prelimResult } from "./awards.js";
import { APP, LECTURES, TEAMS, CRITERIA } from "./config.js";
import { REGION_COUNCILS } from "./councils.js";
import { fromPairs, isDialogueMember, planTables, tallyVotes } from "./dialogue.js";

export const DEMO_NOW = Date.parse("2027-05-15T14:20:00+09:00");
export const DEMO_ACCOUNTS = {
  p: { uid: "demo_participant", email: "participant@demo.invalid", name: "" }, // 예약된 가상 주소(.invalid) dept-check: ignore
  a: { uid: "demo_admin", email: "admin@demo.invalid", name: "" }, // 예약된 가상 주소(.invalid) dept-check: ignore
  j: { uid: "demo_judge", email: "judge@demo.invalid", name: "" } // 예약된 가상 주소(.invalid) dept-check: ignore
};

const REGIONS = ["부산", "부산", "부산", "서울", "경기", "대구", "경남", "광주", "대전", "울산", "제주", "강원"];
// 2.0.0 사회적 대화는 자문위원 대상: 가상 참가자 대부분을 자문위원으로 둠
const TYPES = ["자문위원", "자문위원", "청년 서포터즈·추천 청년", "자문위원"];
const pick = (list, i) => list[i % list.length];
const firstCouncil = region => (REGION_COUNCILS[region] || [""])[0];

function person(i, extra = {}) {
  const region = pick(REGIONS, i);
  const memberType = pick(TYPES, i);
  return {
    name: `가상 참가자 ${String(i).padStart(2, "0")}`,
    birthYear: String(1990 + (i % 15)),
    region, orgRegion: region, orgCouncil: firstCouncil(region),
    memberType, memberTerm: memberType === "자문위원" ? "제22기" : "", memberNo: "",
    memberVerified: memberType === "자문위원" ? (i % 5 ? "verified" : "pending") : "",
    org: "", phone: "", mode: i % 3 === 0 ? "online" : "onsite",
    optionalConsent: false, photoConsent: i % 2 === 0, termsAgreed: true,
    privacyVersion: APP.privacyVersion, termsVersion: APP.termsVersion,
    no: `BS27-DEMO${String(i).padStart(2, "0")}`, email: `p${i}@demo.invalid`,
    consent: true, consentAt: DEMO_NOW - 40 * 86_400_000, createdAt: DEMO_NOW - (40 - i) * 86_400_000,
    approvalStatus: "approved", approvedAt: DEMO_NOW - (39 - i) * 86_400_000, approvedBy: "demo_admin",
    ...extra
  };
}

export function demoSeed() {
  const users = {}, attendance = {};
  for (let i = 1; i <= 30; i++) users[`demo_u${i}`] = person(i);
  // 신청 대기 3명, 보류 1명
  for (let i = 31; i <= 34; i++) users[`demo_u${i}`] = person(i, { approvalStatus: i === 34 ? "hold" : "pending", approvalNote: i === 34 ? "소속 확인 필요" : "", approvedAt: undefined, approvedBy: undefined, createdAt: DEMO_NOW - (35 - i) * 3_600_000 });
  // 시연 참가자 본인: 1·2강 출석, 3강은 시연 중 QR로 출석
  users[DEMO_ACCOUNTS.p.uid] = person(0, { name: "시연 참가자", region: "부산", orgRegion: "부산", orgCouncil: "북구협의회", memberType: "자문위원", memberTerm: "제22기", memberVerified: "verified", mode: "onsite", no: "BS27-DEMO00", email: DEMO_ACCOUNTS.p.email });
  const at = n => Date.parse(`${LECTURES[n - 1].date}T${LECTURES[n - 1].start}:00+09:00`) + 10 * 60_000;
  for (const [uid, u] of Object.entries(users)) {
    if (u.approvalStatus !== "approved") continue;
    const k = Number(uid.replace(/\D/g, "")) || 0;
    for (const n of [1, 2]) if (uid === DEMO_ACCOUNTS.p.uid || (k + n) % 7 !== 0) attendance[`${n}_${uid}`] = { uid, lecture: n, method: u.mode === "online" ? "online" : "qr", at: at(n), by: u.mode === "online" ? undefined : "demo_admin" };
    if (uid !== DEMO_ACCOUNTS.p.uid && k % 2 === 0) attendance[`3_${uid}`] = { uid, lecture: 3, method: u.mode === "online" ? "online" : "qr", at: at(3), by: "demo_admin" };
  }
  const scores = {};
  // 예선 10팀(심사위원 2명), 조별 상위 2팀은 본선 점수까지 — 시상 결과(안) 화면 시연용
  const crit = (team, judge, round) => CRITERIA.map((c, j) => Math.min(c.w, Math.round(c.w * (0.55 + (((team * 7 + j * 3 + judge * 5 + (round === "본선" ? 2 : 0)) % 9) * 0.05)))));
  TEAMS.forEach((_, team) => ["demo_judge", "demo_judge2"].forEach((judge, jn) => {
    scores[`예선_${team}_${judge}`] = { round: "예선", team, judge, at: DEMO_NOW, crit: crit(team, jn, "예선") };
  }));
  prelimResult(Object.values(scores)).finalists.forEach(team => ["demo_judge", "demo_judge2"].forEach((judge, jn) => {
    scores[`본선_${team}_${judge}`] = { round: "본선", team, judge, at: DEMO_NOW, crit: crit(team, jn, "본선") };
  }));
  // 시연용 만족도 응답(가상): 1·2강 출석자 일부. 시연 참가자는 1강만 응답해 2강 조사가 보이게 둠
  const surveys = {};
  Object.values(attendance).forEach((x, i) => {
    if (x.lecture > 2 || i % 3 === 2) return;
    if (x.uid === DEMO_ACCOUNTS.p.uid && x.lecture === 2) return;
    surveys[`${x.lecture}_${x.uid}`] = { uid: x.uid, lecture: x.lecture, a: [4 + (i % 2), 4 + ((i >> 1) % 2), 3 + (i % 3 ? 1 : 0) + (i % 5 ? 0 : 1), 4 - (i % 4 ? 0 : 1), 5 - (i % 3 ? 0 : 1)], at: DEMO_NOW };
  });
  return {
    me: null,
    dlg: dialogueSeed(users),
    surveys,
    links: { 1: { material: "https://example.org/peace-school/1", replay: "https://example.org/peace-school/1/replay" }, 2: { material: "https://example.org/peace-school/2", replay: "" } },
    staff: {
      [DEMO_ACCOUNTS.a.uid]: { label: "시연 관리자", role: "admin" },
      demo_staff: { label: "시연 운영진", role: "staff" },
      [DEMO_ACCOUNTS.j.uid]: { label: "시연 심사위원", role: "judge" }
    },
    users, attendance, deepApps: {}, scores,
    notices: [
      { id: "n1", title: "[내일 3강] 북한 바로알기: 북한이탈 청년과의 대화", body: "내일 13:00 시작입니다(12:30부터 접수). 앱의 QR 수강증을 준비해 주세요.", audience: "all", at: DEMO_NOW - 19 * 3_600_000 },
      { id: "n2", title: "[다시보기] 2강 요약 자료 안내", body: "지난 강의 요약 자료가 올라왔어요. 다시보기는 출석으로 인정되지 않아요.", audience: "all", at: DEMO_NOW - 9 * 86_400_000 }
    ],
    questions: [
      { id: "demo_u4_q1", uid: "demo_u4", text: "심화과정 교통비는 어떻게 지원되나요?", status: "open", at: DEMO_NOW - 2 * 3_600_000 },
      { id: "demo_u7_q1", uid: "demo_u7", text: "온라인 출석은 언제부터 누를 수 있나요?", status: "answered", answer: "강의 시작 30분 전부터 끝난 뒤 1시간까지 누를 수 있어요.", answeredBy: "demo_admin", at: DEMO_NOW - 30 * 3_600_000, answeredAt: DEMO_NOW - 28 * 3_600_000 }
    ],
    onsiteStats: null,
    seeded: true
  };
}

// 사회적 대화 시연(가상): 주제 8개(사용자 제시 주제안, 2026. 12. 16.), 투표 마감, 토론 18분 남음
// 시연 참가자는 1번 테이블 진행자 — 서기 메모와 AI 정리 초안 확인을 보여 줌. 2번 테이블은 공개 완료
const TOPICS = [
  ["f1", "fixed", "분단체제를 상징하는 법과 평화체제를 상징하는 법, 평화체제를 활성화하는 법을 상상한다면?"],
  ["f2", "fixed", "부산이 한반도 평화의 해양 관문이 되기 위한 방법이 무엇일까?"],
  ["f3", "fixed", "군사주권이란 무엇인가: 전작권 환수는 평화체제의 전제인가, 결과인가"],
  ["c1", "choice", "동북아 도시 간 평화 네트워크(부산·상하이·후쿠오카·블라디보스토크)를 만든다면 무엇을 의제로 삼아야 하는가?"],
  ["c2", "choice", "가덕신공항과 부산항을 잇는 육·해·공 물류 허브는 평화경제의 기반인가, 지역 개발 논리인가?"],
  ["c3", "choice", "평화는 지역 경제에 어떤 이익을 주는가? 평화경제가 부산 청년 일자리와 인구 유출 문제에 줄 수 있는 해법은?"],
  ["c4", "choice", "부산이 국제 평화 행사와 회담의 상설 개최지가 되려면 무엇이 필요한가?"],
  ["c5", "choice", "시민이 만드는 평화 도시: 부산시민 평화 의제를 정책으로 연결하는 거버넌스와 시민참여 모델을 상상해본다면?"]
];
function dialogueSeed(users) {
  const topics = fromPairs(TOPICS.map(([id, kind, title], i) => [id, { title, kind, order: kind === "fixed" ? i + 1 : i - 2, note: "" }]));
  const members = Object.entries(users).filter(([, u]) => isDialogueMember(u)).map(([uid]) => uid);
  const choice = TOPICS.filter(t => t[1] === "choice").map(t => t[0]);
  const votes = {};
  members.forEach((uid, i) => { votes[uid] = [choice[i % 5], choice[(i + 2) % 5 === 1 ? 0 : 2], choice[4 - (i % 2)]].filter((v, j, a) => a.indexOf(v) === j); });
  for (const [uid, picks] of Object.entries(votes)) while (picks.length < 3) picks.push(choice.find(c => !picks.includes(c)));
  const tally = tallyVotes(Object.values(votes).map(picks => ({ picks })), choice);
  const chosen = ["f1", "f2", "f3", ...Object.keys(tally).sort((a, b) => tally[b] - tally[a]).slice(0, 3)];
  const plan = planTables(members.map(uid => ({ uid, picks: votes[uid] })), chosen);
  // 시연 참가자를 1번 테이블 진행자로
  const me = DEMO_ACCOUNTS.p.uid, mine = plan.assign[me];
  if (mine !== 1) {
    const t1 = plan.tables[0], from = plan.tables.find(t => t.n === mine);
    const swap = t1.uids[0];
    t1.uids[0] = me; from.uids[from.uids.indexOf(me)] = swap;
    plan.assign[me] = 1; plan.assign[swap] = mine;
  }
  const tables = plan.tables.map(t => ({ n: t.n, topicId: t.topicId, facilitator: t.n === 1 ? me : t.uids[0] || "", scribe: t.uids.find(u => u !== me && u !== t.uids[0]) || "" }));
  const notes = {
    1: { text: "○ 나온 의견\n- 분단을 상징하는 법으로 여러 법률을 예로 든 의견과, 먼저 실제 적용 사례를 살펴야 한다는 의견이 함께 나옴\n- 평화체제를 상징하는 법으로 남북관계 발전에 관한 법률의 실효성 보완 의견\n- 지역 차원의 평화 조례(부산 평화도시 조례안) 제안 2건\n○ 함께 동의한 점\n- 어려운 법 이야기는 쉬운 사례와 함께 알려야 한다는 점\n○ 다른 의견\n- 법보다 교육·교류 제도가 먼저라는 의견", at: DEMO_NOW - 2 * 60_000 },
    2: { text: "○ 나온 의견\n- 북항 재개발 부지에 평화 기록관 설치 제안\n- 해양 관문 기능은 물류보다 사람 교류(크루즈·청년 교류선)가 먼저라는 의견\n○ 함께 동의한 점\n- 청년이 직접 오가는 교류를 먼저 늘리자는 점\n○ 다른 의견\n- 안보 시설과의 조화 검토 필요", at: DEMO_NOW - 20 * 60_000 }
  };
  const sums = {
    1: { text: "○ 핵심 쟁점\n- 분단체제를 상징하는 법의 범위와 실제 적용 사례 확인 필요성\n○ 모인 의견\n- 평화체제 관련 법률의 실효성 보완\n- 지역 평화 조례 제안(2건)\n○ 함께 동의한 점\n- 어려운 법 이야기는 쉬운 사례와 함께 알려야 한다는 점\n○ 다른 의견(소수 의견)\n- 법 제정보다 교육·교류 제도 마련이 먼저라는 의견", status: "draft", source: "ai", model: "claude-opus-5-5", flags: [], at: DEMO_NOW - 60_000, by: "demo_staff", checkedBy: "", publishedBy: "" },
    2: { text: "○ 핵심 쟁점\n- 해양 관문의 의미를 물류와 사람 교류 중 어디에 둘지\n○ 모인 의견\n- 북항 재개발 부지 평화 기록관 설치 제안\n- 크루즈·청년 교류선 등 사람 교류 우선\n○ 함께 동의한 점\n- 청년이 직접 오가는 교류를 먼저 늘리자는 점\n○ 다른 의견(소수 의견)\n- 안보 시설과의 조화 검토 필요", status: "published", source: "ai", model: "claude-opus-5-5", flags: [], at: DEMO_NOW - 10 * 60_000, by: "demo_staff", checkedBy: tables[1]?.facilitator || "demo_u1", publishedBy: "demo_admin" }
  };
  // 2.1.0 의견 쪽지(이름 없이, 1번 테이블 2장)
  const others = (plan.tables[0]?.uids || []).filter(u => u !== me);
  const opinions = { 1: fromPairs([["청년이 참여할 수 있는 평화 조례 공청회가 있으면 좋겠어요", 9], ["법 이야기가 어려웠어요. 쉬운 사례를 먼저 들려주시면 좋겠어요", 4]].map(([text, ago], i) => [`${others[i] || `demo_x${i}`}_1`, { text, at: DEMO_NOW - ago * 60_000 }])) };
  return { state: { phase: "discussion", program: "3h", rehearsal: false, chosen, tally, voters: members.length, startAt: DEMO_NOW - 12 * 60_000 }, topics, votes, tables, assign: plan.assign, notes, sums, opinions, surveys: {} };
}
