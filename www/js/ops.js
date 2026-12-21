// 2.1.0 운영 안전장치·운영 자동화 계산 모음(화면과 떼어 node --test로 시험: tests/ops.test.mjs)
// 근거: 앱 세부 계획서 4장 8·10·13·14번, 2026. 12. 21. 총괄 결정(네 묶음 모두, 자동화 네 가지 모두)

export const QUESTION_OVERDUE_H = 48;   // 문의 미답변 경고(접수 후 48시간)
export const PURGE_NOTICE_D = 30;       // 보관 기간 경과 파기 예고(30일 전부터)
export const ERROR_LIMIT = 5;           // 한 번 켤 때 오류 기록 최대 건수(무료 쓰기 한도 보호)

// 답변 없이 48시간이 지난 문의
export function overdueQuestions(questions, now = Date.now(), hours = QUESTION_OVERDUE_H) {
  return questions.filter(q => !q.answer && q.at && now - q.at >= hours * 3600_000);
}

// 최근 7일 운영 요약(개인정보 없이 숫자만)
export function weeklySummary({ users = [], pending = [], attendance = [], questions = [], errors = [], now = Date.now() }) {
  const since = now - 7 * 86_400_000, inWeek = t => t && t >= since && t <= now;
  return {
    signups: [...users, ...pending].filter(u => inWeek(u.createdAt)).length,
    attendance: attendance.filter(a => inWeek(a.at)).length,
    asked: questions.filter(q => inWeek(q.at)).length,
    answered: questions.filter(q => q.answer && inWeek(q.answeredAt || q.at)).length,
    overdue: overdueQuestions(questions, now).length,
    errors: errors.filter(e => inWeek(e.at)).length
  };
}

// 보관 기간 파기 예고: 30일 전부터 할 일에 띄우고, 지나면 파기 필요로 바꿈
export function purgeNotice(daysLeft, notice = PURGE_NOTICE_D) {
  if (daysLeft <= 0) return { show: true, label: "보관 기간 지남: 자료 파기 필요", hint: "관리자가 과정 > 운영진에서 파기하고, 비공개 백업 저장소도 함께 지워요" };
  if (daysLeft <= notice) return { show: true, label: `자료 파기 예고 D-${daysLeft}`, hint: "보관 기한이 다가와요. 결과보고 자료를 먼저 정리해요" };
  return { show: false };
}

// 오류 기록에 넣기 전 개인정보처럼 보이는 글자를 지움(전자우편·전화번호·긴 숫자)
export function scrubError(msg = "") {
  return String(msg)
    .replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, "(전자우편)")
    .replace(/01[016789][-\s.]?\d{3,4}[-\s.]?\d{4}/g, "(전화번호)")
    .replace(/\d{6,}/g, "(숫자)")
    .replace(/\s+/g, " ").trim().slice(0, 300);
}

// 운영진 작업 기록에 남기는 일(앱 기능 이름 → 화면 표시)
export const AUDIT_LABEL = {
  decideProfile: "가입 심사", setOnsiteWaitlist: "현장 대기 변경", setParticipantMode: "참여 방식 변경",
  recordAttendance: "출석 처리", removeAttendance: "출석 취소", setMemberVerified: "자문위원 인증",
  setDeepStatus: "심화 선발 상태", addNotice: "공지 게시", deleteNotice: "공지 삭제", answerQuestion: "문의 답변",
  addStaff: "운영진 추가", setStaffRole: "운영진 역할 변경", removeStaff: "운영진 해제", issueCerts: "수료증 발급 등록",
  setDeepAssign: "심화 배정", createJudgeInvite: "심사위원 초대", deleteJudgeInvite: "초대 코드 삭제",
  setDialogue: "사회적 대화 단계", saveTables: "테이블 배정", publishSummary: "정리문 공개",
  resetDialogue: "사회적 대화 초기화", setCheckinCode: "입장 확인 코드", purgeAll: "보관 기간 경과 파기", exportAll: "전체 자료 백업 내려받기",
  addScheduledNotice: "공지 예약", deleteScheduled: "예약 공지 삭제", publishScheduled: "예약 공지 바로 게시",
  saveLectureSchedule: "강의 일정 수정", saveLecturer: "강사 소개 수정"
};
// 기록 대상: 계정 ID·문서 ID·건수·단계만(이름·글 내용은 남기지 않음)
export function auditTarget(method, args = []) {
  const a = args[0];
  if (method === "createJudgeInvite") return `${args[1] || ""}일`;
  if (method === "setDialogue") return String(a?.phase || "");
  if (method === "addNotice") return String(a?.audience || "all");
  if (method === "recordAttendance" || method === "removeAttendance") return `${String(a || "").slice(0, 60)} · ${args[1]}강`;
  if (Array.isArray(a)) return `${a.length}건`;
  if (typeof a === "string" || typeof a === "number") return String(a).slice(0, 80);
  return "";
}

// 2.1.0 행사 안내 자동 알림: 행사 7일 전·전날 10:00 예약 공지 초안(운영진이 문구 확인 뒤 저장 = 1회 승인)
export function eventNoticeDrafts({ date, time = "13:00", place = "", title = "사회적 대화", now = Date.now() }) {
  const at = Date.parse(`${date}T${time}:00+09:00`);
  if (!at) return [];
  const day = t => { const d = new Date(t + 9 * 3600_000); return `${d.getUTCFullYear()}. ${d.getUTCMonth() + 1}. ${d.getUTCDate()}.(${"일월화수목금토"[d.getUTCDay()]})`; };
  const ten = days => Date.parse(`${new Date(at + 9 * 3600_000 - days * 86_400_000).toISOString().slice(0, 10)}T10:00:00+09:00`);
  const where = place ? `\n장소: ${place}` : "";
  return [
    { id: "event7", kind: "event7", publishAt: ten(7), title: `[${title}] 일주일 뒤 열려요`, body: `${title}가 ${day(at)} ${time}에 열려요.${where}\n앱의 '대화' 탭에서 토론 주제를 미리 살펴봐 주세요. 당일에는 입장 확인 뒤 투표와 테이블 토론을 해요.` },
    { id: "event1", kind: "event1", publishAt: ten(1), title: `[${title}] 내일 열려요`, body: `내일 ${day(at)} ${time}에 ${title}가 열려요.${where}\n도착하면 대형 화면의 QR이나 입장 코드로 입장을 확인해 주세요. 휴대폰을 충전해 오시면 좋아요.` }
  ].filter(d => d.publishAt > now);
}

// 2.1.0 강의 일정 입력 검사: 날짜 YYYY-MM-DD, 시각 HH:MM, 끝이 시작보다 뒤(자정 넘기면 다음 날)
export function parseLectureForm({ date, start, end }) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date || "") || !/^\d{2}:\d{2}$/.test(start || "") || !/^\d{2}:\d{2}$/.test(end || "")) return null;
  const s = Date.parse(`${date}T${start}:00+09:00`);
  let e = Date.parse(`${date}T${end}:00+09:00`);
  if (!Number.isFinite(s) || !Number.isFinite(e)) return null;
  if (e <= s) e += 86_400_000;
  if (e - s > 12 * 3600_000) return null;
  return { start: s, end: e };
}
