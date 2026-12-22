import qrcode from "qrcode-generator";
// 한반도 평화학교 앱 (참가자 + 운영진)
import { APP, LECTURES, VENUE, PASS_COUNT, ONSITE_CAP, DEEP, TEAMS, CRITERIA, REGIONS, DEEP_STATUS, AWARDS, AWARD_NOTE, PRELIM_GROUPS, FINALISTS_PER_GROUP, LECTURE_FLOW, LECTURE_BRING, LECTURER_NOTE, SURVEY_QUESTIONS, SURVEY_SCALE, RETENTION_UNTIL, ROLLCALLS, ROOM_MAX, JUDGE_INVITE_DAYS, FEATURES } from "./config.js";
import { prelimResult, finalResult, awardBoard, prizeTotal, prizeLabel, teamCriteria } from "./awards.js";
import { createBackend, isApprovedProfile, isNative, newRequestId, STAFF_ROLES } from "./backend.js";
import { countedLectures, deepDeadlineLabel, lectureWindow, onlineOpenAt, scheduledLectures } from "./course.js";
import { faqAnswer, FAQ_CHIPS } from "./faq.js";
import { remindersAvailable, enableReminders, disableReminders, syncReminders } from "./reminders.js";
import { ORG_ROOT, REGION_COUNCILS, DOMESTIC, OVERSEAS, NONE as ORG_NONE, affiliationLabel, affiliationFull } from "./councils.js";
const MEMBER_TYPES = ["자문위원", "청년 서포터즈·추천 청년", "일반 청년"];
const TERMS = ["제22기", "제21기"];
// 자문위원은 운영진 인증 후에만 '인증됨'으로 표시 (인증 전: 인증 대기)
const memberLabel = u => !u || !u.memberType ? "-" : u.memberType !== "자문위원" ? u.memberType : u.memberVerified === "verified" ? ("자문위원 " + (u.memberTerm || "") + " · 인증됨").replace("  ", " ") : u.memberVerified === "rejected" ? "자문위원 · 인증 반려" : "자문위원 · 인증 대기";
const isPendingMember = u => u.memberType === "자문위원" && u.memberVerified !== "verified" && u.memberVerified !== "rejected";
const memberFields = (d, px) => d.memberType !== "자문위원" ? "" : `<div class="row pair"><label class="f" style="flex:1">자문위원 기수<select id="${px}Term">${TERMS.map(t => `<option ${d.memberTerm === t ? "selected" : ""}>${t}</option>`).join("")}</select></label><label class="f" style="flex:1.4">위촉 번호 (선택)<input id="${px}MemNo" maxlength="20" value="${esc(d.memberNo || "")}" placeholder="위촉장 번호"></label></div><p class="small muted" style="margin:-4px 0 4px">자문위원은 운영진이 명단과 대조해 인증한 뒤 '인증됨'으로 표시돼요. 그전까지는 '인증 대기'예요.</p>`;
import { initCompat, refreshCompat } from "./compat.js";
import { watchSize } from "./layout.js";
import { RELEASE } from "./release.js";
import { overdueQuestions, weeklySummary, purgeNotice, AUDIT_LABEL, ERROR_LIMIT, QUESTION_OVERDUE_H, eventNoticeDrafts, parseLectureForm } from "./ops.js";
import { fromPairs, DIALOGUE, PHASE_LABEL, PROGRAMS, programMinutes, programSchedule, isDialogueMember, sortTopics, tallyVotes, pickTopics, planTables, remainingMs, fmtRemain, summaryFlags, SUMMARY_NOTICE, AI_NOTICE, OPINION, DLG_SURVEY, REHEARSAL_NOTICE, surveyAverages, dialogueReport, tableForecast, checkinCodeOk, WARN_MS, timeCue, nextAfterDiscussion, NOTE_PARTS, splitNote, joinNote, summaryCard, DLG_STEPS, dialogueNow } from "./dialogue.js";
import { initI18n, langChips, toHelperQuery, currentLang } from "./i18n.js";
import { privacyHtml, termsHtml, permissionsHtml, consentTable, CONSENT_REQUIRED, CONSENT_OPTIONAL, CONSENT_PHOTO } from "./legal.js";

/* ───────── 공통 도구 ───────── */
const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];
const deletionPage = !isNative && new URLSearchParams(location.search).get('account') === 'delete';
// 수료증 진위 확인 주소(?verify=BS27-XXXXXX): 로그인 없이 발급 여부만 보여 줌
// 외부 심사위원 초대 주소(?judge=코드): 로그인 뒤 코드 입력 창을 미리 채워 엶
let judgeInviteParam = isNative ? "" : String(new URLSearchParams(location.search).get('judge') || "").trim().toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 8);
// 2.1.0 행사장 대형 화면 QR(?checkin=1234)로 들어오면 입장 코드를 미리 채움
const checkinParam = isNative ? "" : String(new URLSearchParams(location.search).get('checkin') || "").replace(/\D/g, "").slice(0, 4);
const verifyNo = isNative ? "" : String(new URLSearchParams(location.search).get('verify') || "").trim().toUpperCase();
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const RM = matchMedia("(prefers-reduced-motion: reduce)").matches;
const LS = {
  get(k, d) { try { const v = localStorage.getItem("psb_" + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem("psb_" + k, JSON.stringify(v)); } catch (e) {} }
};
const ICON = {
  home: '<path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z"/>',
  cal: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>',
  qr: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><path d="M14 14h3v3h-3zM20 14v.01M14 20h.01M17 20h4v-3"/>',
  ai: '<path d="M12 3l1.8 4.7L18.5 9.5 13.8 11.3 12 16l-1.8-4.7L5.5 9.5l4.7-1.8z"/><path d="M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z"/>',
  me: '<circle cx="12" cy="8" r="4"/><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6"/>',
  dash: '<rect x="3" y="3" width="8" height="10" rx="1.5"/><rect x="13" y="3" width="8" height="6" rx="1.5"/><rect x="13" y="11" width="8" height="10" rx="1.5"/><rect x="3" y="15" width="8" height="6" rx="1.5"/>',
  users: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c1-3.5 3.5-5 6.5-5s5.5 1.5 6.5 5"/><path d="M16 4.5a3.5 3.5 0 0 1 0 7M18 15c2 .6 3.2 2.2 3.8 5"/>',
  send: '<path d="M3 11l18-8-8 18-2-8z"/>',
  award: '<circle cx="12" cy="9" r="6"/><path d="M8.5 14L7 22l5-3 5 3-1.5-8"/>',
  star: '<path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z"/>',
  book: '<path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v15H6.5A2.5 2.5 0 0 0 4 20.5z"/><path d="M4 20.5A2.5 2.5 0 0 0 6.5 23H20v-5"/><path d="M8 7h8M8 11h6"/>',
  news: '<path d="M4 5h13v14a2 2 0 0 0 2 2H6a2 2 0 0 1-2-2z"/><path d="M17 9h3v10a2 2 0 0 1-2 2"/><path d="M8 9h5M8 13h5M8 17h3"/>',
  todo: '<rect x="3" y="4" width="18" height="17" rx="2"/><path d="M8 10l2 2 4-4M8 16h8"/>',
  chat: '<path d="M4 5h16v11H9l-5 4z"/><path d="M8 9h8M8 12h5"/>',
  chev: '<path d="M9 6l6 6-6 6"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  pin: '<path d="M12 21s7-6.2 7-11.5A7 7 0 0 0 5 9.5C5 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/>',
  bag: '<rect x="4" y="7" width="16" height="13" rx="2"/><path d="M9 7V5a3 3 0 0 1 6 0v2"/>',
  mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/>',
  file: '<path d="M7 3h7l5 5v13H7z"/><path d="M14 3v5h5"/>',
  cert: '<rect x="3" y="4" width="18" height="13" rx="2"/><circle cx="12" cy="17" r="3"/><path d="M10.5 19.5L10 23l2-1 2 1-.5-3.5M7 8h10M7 11h6"/>',
  bell: '<path d="M6 16V11a6 6 0 1 1 12 0v5l1.5 2h-15z"/><path d="M10 20a2 2 0 0 0 4 0"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 0 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 0 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 0 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 0 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/>',
  inbox: '<path d="M3 13l3-8h12l3 8v6a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1z"/><path d="M3 13h5l1 3h6l1-3h5"/>',
  alert: '<path d="M12 3l10 18H2z"/><path d="M12 10v5M12 18v.01"/>',
  key: '<circle cx="8" cy="15" r="4"/><path d="M11 12l9-9M17 6l3 3M15 8l2 2"/>'
};
const chev = () => `<span class="chev">${ic("chev")}</span>`;
// 빈 화면: 아이콘 + 한 줄 설명 + 다음 할 일
const empty = (icon, title, text, action = "") => `<div class="empty">${icon ? `<span class="ico">${ic(icon)}</span>` : ""}<b>${esc(title)}</b>${text ? `<p>${esc(text)}</p>` : ""}${action}</div>`;
// 카드 머리줄
const cardH = (title, right = "") => `<div class="card-h"><h2>${title}</h2>${right}</div>`;
const ic = (n, sz) => `<svg viewBox="0 0 24 24" ${sz ? `width="${sz}" height="${sz}"` : ""} fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICON[n]}</svg>`;

function toast(m, ms = 2600) {
  const h = $("#toastHost");
  h.innerHTML = `<div class="toast" role="status">${esc(m)}</div>`;
  clearTimeout(toast.t); toast.t = setTimeout(() => (h.innerHTML = ""), ms);
}
// detail: 이 창이 무엇을 보여 주는지({ kind, id }). 강의·공지·참가자 상세와 알림함처럼 화면 단계가 바뀌면 이어서 보여 줄 창에만 준다.
// cls: 창에 더할 모양 이름 (넓은 알림함의 "wide")
function sheet(html, onClose, detail, cls) {
  noteDetail(detail || null);
  $("#sheetHost").innerHTML = `<div class="sheet-bg" id="sbg"><div class="sheet${cls ? " " + cls : ""}" role="dialog" aria-modal="true">${html}<button class="btn ghost block" style="margin-top:14px" id="sclose">닫기</button></div></div>`;
  const close = () => { closeSheet(); onClose && onClose(); };
  $("#sclose").onclick = close;
  $("#sbg").onclick = e => { if (e.target.id === "sbg") close(); };
  const first = $("#sheetHost .sheet input, #sheetHost .sheet textarea, #sheetHost .sheet button");
  first && first.focus({ preventScroll: true });
}
function closeSheet() {
  $("#sheetHost").innerHTML = "";
  noteDetail(null);
  // 창이 열려 있는 동안 미뤄 둔 화면 단계 전환을 마저 한다
  if (layoutPending) { layoutPending = false; setTimeout(() => { if ($("#sbg")) layoutPending = true; else relayout(); }, 0); }
}
document.addEventListener("keydown", e => {
  if (e.key !== "Escape") return;
  if ($("#sbg")) return closeSheet();
  // 상세 칸에서 Esc: 목록의 고른 항목으로 돌아간다
  const pane = $("#detailPane"), row = pane && pane.contains(document.activeElement) ? $('.split [aria-current="true"]') : null;
  const target = row && (row.tagName === "BUTTON" ? row : row.querySelector("button"));
  if (target) target.focus();
});

// 같은 화면 안에서 "확인" 단계 (브라우저 confirm 대신)
function confirmSheet(title, body, okLabel, danger) {
  return new Promise(res => {
    sheet(`<h2 style="margin:0 0 6px;font-size:1.05rem">${esc(title)}</h2><p class="small muted" style="margin:0 0 14px">${esc(body)}</p><button class="btn block ${danger ? "danger" : ""}" id="cok">${esc(okLabel)}</button>`, () => res(false));
    $("#cok").onclick = () => { closeSheet(); res(true); };
  });
}

/* ───────── 날짜 (한국 시간 기준) ───────── */
const DOW = ["일", "월", "화", "수", "목", "금", "토"];
// 참가자 신청서가 없는 운영진·심사위원 계정은 '내 정보' 탭이 없으므로 운영 화면에 로그아웃을 둠
const consoleOutCard = () => S.profile ? "" : `<section class="card console-out"><div class="row between"><span class="small muted shrink">${esc(S.user?.email || "")}</span><button class="btn ghost mini" type="button" data-console-out>로그아웃</button></div></section>`;
document.addEventListener("click", async e => {
  if (!e.target.closest?.("[data-console-out]")) return;
  if (await confirmSheet("로그아웃할까요?", B.seeded ? "시연 첫 화면으로 돌아가요." : "다시 들어오려면 이메일과 비밀번호가 필요해요.", "로그아웃")) B.signOut();
});
// 반려·보류 사유 고르기 (자유 입력 대신 정해진 문구: 개인정보·표현 점검 부담을 줄임)
function pickReason(title, reasons) {
  return new Promise(resolve => {
    let done = false;
    const finish = v => { if (done) return; done = true; closeSheet(); resolve(v); };
    sheet(`<h2 style="margin:0 0 8px;font-size:1.05rem">${esc(title)}</h2><p class="small muted" style="margin:0 0 10px">신청자 화면에 보일 사유를 골라 주세요.</p><div class="list">${reasons.map((r, i) => `<button class="li" type="button" data-reason="${i}" style="width:100%;text-align:left;background:none;border-left:0;border-right:0;border-top:0;cursor:pointer"><div class="body">${esc(r)}</div></button>`).join("")}</div><button class="btn ghost block" type="button" id="reasonCancel" style="margin-top:10px">취소</button>`, () => finish(null));
    $$("[data-reason]").forEach(b => (b.onclick = () => finish(reasons[+b.dataset.reason])));
    $("#reasonCancel").onclick = () => finish(null);
  });
}
const kstNow = () => new Date(Date.now() + 9 * 3600e3);
const todayStr = () => kstNow().toISOString().slice(0, 10);
function fmtDate(iso) { const [y, m, d] = iso.split("-").map(Number); const w = new Date(Date.UTC(y, m - 1, d)).getUTCDay(); return `${y}. ${m}. ${d}.(${DOW[w]})`; }
const staffName = uid => S.staffList?.find(x => x.id === uid)?.label || (uid === S.user?.uid ? "나" : "운영진");
function fmtTime(ms) { if (!ms) return ""; const d = new Date(ms + 9 * 3600e3); return `${d.getUTCMonth() + 1}. ${d.getUTCDate()}. ${String(d.getUTCHours()).padStart(2, "0")}:${String(d.getUTCMinutes()).padStart(2, "0")}`; }
// 해외 참가자: 기기 시간대가 한국과 다르면 현지 시각을 함께 보여 줌
function localTimeNote(l) {
  try {
    const start = lectureWindow(l).start;
    if (-new Date(start).getTimezoneOffset() === 540) return "";
    const d = new Date(start), hm = `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
    return currentLang() === "en" ? ` (local ${d.getMonth() + 1}/${d.getDate()} ${hm})` : ` (현지 ${d.getMonth() + 1}. ${d.getDate()}. ${hm})`;
  } catch { return ""; }
}
function lectureState(l) { const t = todayStr(); return l.date < t ? "past" : l.date === t ? "today" : "future"; }
const todayLecture = () => S.lectures.find(l => l.date === todayStr());
const nextLecture = () => {
  const now = Date.now();
  return S.lectures.filter(l => lectureWindow(l).start > now)
    .sort((a, b) => lectureWindow(a).start - lectureWindow(b).start)[0];
};
const onlineLecture = () => S.lectures.find(l => onlineOpenAt(l, Date.now()));
const onlineOpen = l => onlineOpenAt(l, Date.now());
const lastCourseLecture = () => S.lectures.reduce((last, next) => lectureWindow(last).end > lectureWindow(next).end ? last : next);
const courseEnded = () => todayStr() >= lastCourseLecture().date;
const remainingFor = attended => S.lectures.filter(l => lectureState(l) !== "past" && !attended.includes(l.n)).length;

/* ───────── 상태 ───────── */
let B, noticeUnsub, noticeEpoch = 0, courseTimer;
const testLabel = () => B.environment === "staging" ? '<span class="pill p-warn">시험용</span>'
  : B.environment === "development" ? '<span class="pill p-warn">개발용</span>'
  : B.environment === "demo" ? '<span class="pill p-warn">시연용 · 가상 자료</span>' : "";
const S = {
  user: null, profile: null, staff: false, role: "p",
  lectures: scheduledLectures(),
  tab: { p: "home", a: "dash" },
  myAtt: [], notices: [], deepApp: null, myQs: [], reads: new Set(), inboxError: false, links: {}, mySurveys: [], myCert: null, surveys: [], certs: [], purgeLog: [], assign: {}, myAssign: null, rollcall: [], myRoll: [], invites: [],
  users: [], pendingApprovals: [], allAtt: [], deepApps: [], questions: [], scores: [], staffList: [],
  myQuestionsError: false, staffQuestionsError: false, helpDraft: "", helpSending: false, answerDrafts: {}, answerErrors: {}, answerSending: new Set(), helpFilter: "open", helpLimit: 25,
  judge: { round: "예선", team: 0 }, scanLecture: null, chat: [], authMode: "login", onboardStep: 0, draft: {},
  // 목록·상세 2분할: 고른 항목(sel), 사용자가 직접 골랐는지(picked), 좁은 화면에서 창으로 보고 있는 상세(detail)
  sel: freshSel(), picked: {}, detail: null, inboxSel: null, inboxSeen: new Set(), peopleSort: null
};
function freshSel() { return { lec: null, notice: null, user: null, q: null, cert: null }; }
let unsubs = [], staffUnsubs = [];
const myAttended = () => countedLectures(S.myAtt.map(a => a.lecture));
const attOf = uid => countedLectures(S.allAtt.filter(a => a.uid === uid).map(a => a.lecture));

/* ───────── 표시 설정 ───────── */
function applyPrefs() {
  const th = LS.get("theme", "system");
  if (th === "system") document.documentElement.removeAttribute("data-theme"); else document.documentElement.setAttribute("data-theme", th);
  document.documentElement.classList.toggle("large", !!LS.get("large", false));
}
applyPrefs();

/* ───────── 화면 그리기 ───────── */
const TABS = {
  p: [["home", "홈", "home"], ["sched", "과정", "book"], ["att", "수강증", "qr"], ["ai", "소식", "news"], ["me", "나", "me"]],
  a: [["dash", "할 일", "todo"], ["people", "참가자", "users"], ["scan", "출석", "qr"], ["noti", "소통", "chat"], ["course", "과정", "star"]]
};
const JUDGE_TABS = [["judge", "심사", "award"]];
// 운영진 '과정' 탭 안의 구분: 심화 선발 · 해커톤 심사 · 운영진 설정
// 답사·숙박형 심화는 보류(2026. 12. 16. 사용자 확인): FEATURES.deep이 false면 메뉴에서만 숨김(기능·자료는 그대로)
const COURSE_SUBS = () => [["dlg", "사회적 대화"], ["lec", "강의"], ...(FEATURES.deep ? [["deep", "심화 선발"], ["deepops", "심화 운영"]] : []), ["judge", "해커톤 심사"], ["staffs", "운영 설정"]];
// 심사위원은 심사 탭만 (참가자 개인정보 화면 없음)
// 사회적 대화 탭은 승인·인증된 자문위원에게만(세부 계획서 9장)
const DLG_TAB = ["dlg", "대화", "users"];
const tabList = () => S.role === "a" && !S.staff ? JUDGE_TABS : S.role === "p" && amMember() ? [TABS.p[0], DLG_TAB, ...TABS.p.slice(1)] : TABS[S.role];
const courseSub = () => COURSE_SUBS().some(([k]) => k === S.courseSub) ? S.courseSub : "dlg";
// 참가자 '과정' 탭 안의 구분: 심화과정이 보류(FEATURES.deep이 false)인 동안은 늘 기본과정
const schedSub = () => (FEATURES.deep && S.schedSub === "deep" ? "deep" : "basic");
const viewKey = () => S.role === "a" && S.tab.a === "course" ? courseSub() : S.tab[S.role];
const isAdmin = () => S.staffRole === "admin";
// 현장 정원: 현장 참여로 승인된 사람 중 대기자가 아닌 인원
const onsiteSeated = () => S.users.filter(u => u.mode !== "online" && !u.onsiteWaitlist).length;
const onsiteWaiting = () => S.users.filter(u => u.mode !== "online" && u.onsiteWaitlist).sort((a, b) => (a.approvedAt || a.createdAt || 0) - (b.approvedAt || b.createdAt || 0));
const modeLabel = u => u.mode === "online" ? "온라인" : u.onsiteWaitlist ? "현장 대기" : "현장";
let lastInd = null, pending = false;

function shell() {
  $("#root").innerHTML = `
  <header class="top">
    <div class="top-row">
      <div class="mark"><img src="img/symbol.png" alt="민주평통 심벌"></div>
      <div class="top-title"><b>${esc(APP.displayName)}</b><span id="topOrg">${esc(ORG_ROOT)}</span></div>
      ${testLabel()}
      <button class="bell" id="bellBtn" aria-label="앱 알림함">${ic("bell")}<i id="bellDot" hidden></i></button>
    </div>
    <div class="seg" id="seg" role="group" aria-label="화면 구분" hidden>
      <button id="roleP" aria-pressed="true">참가자</button><button id="roleA" aria-pressed="false">${S.staff ? "운영진" : "심사"}</button>
    </div>
  </header>
  <main id="view" tabindex="-1"></main>
  <nav class="tabs" id="tabs" aria-label="메뉴"></nav>`;
  $("#roleP").onclick = () => setRole("p");
  $("#roleA").onclick = () => setRole("a");
  $("#bellBtn").onclick = openNotices;
  lastInd = null;
}
function setRole(r) {
  if (S.role === r) return;
  if (r === "p" && !S.staff && !isApprovedProfile(S.profile)) { toast("참가자 화면은 가입 승인 후에 쓸 수 있어요"); return; }
  if (S.role === "a") stopScanner();
  S.role = r; LS.set("role", r);
  startNotices();
  if (r === "a") startStaffData();
  render(r === "a" ? "fwd" : "back");
}
// 그리는 동안(drawing) 화면 단계가 바뀐 것을 알게 되어도 다시 그리기를 겹쳐 시작하지 않는다
function render(anim) {
  drawing++;
  try { screenSize(); return draw(anim); } finally { drawing--; }
}
function draw(anim) {
  if (!S.user) return renderAuth();
  if (B && S.profile && amMember() && !S._dlgMember) startDialogue(false);
  if (!S.console && !isApprovedProfile(S.profile)) return S.profile ? renderApprovalPending() : renderOnboard();
  if (!$("#view")) shell();
  $("#seg").hidden = !S.console || (!S.staff && !isApprovedProfile(S.profile));
  $("#seg").classList.toggle("a", S.role === "a");
  $("#roleP").setAttribute("aria-pressed", S.role === "p");
  $("#roleA").setAttribute("aria-pressed", S.role === "a");
  const tabs = tabList(); if (!tabs.some(([k]) => k === S.tab[S.role])) S.tab[S.role] = tabs[0][0];
  const cur = S.tab[S.role], vk = viewKey();
  const nav = $("#tabs");
  nav.innerHTML = '<span class="ind"></span>' + tabs.map(([k, l, i]) => `<button data-tab="${k}" ${k === cur ? 'aria-current="page"' : ""}>${ic(i)}<span>${l}</span></button>`).join("");
  const v = $("#view");
  v.dataset.view = cur;
  v.dataset.sub = vk;
  v.dataset.layout = layoutOf();
  v.onscroll = null;
  if (S.role === "p") updateInquiryBadge();
  if (S.role === "p" && !S.profile) v.innerHTML = onboardCard();
  else v.innerHTML = VIEWS[cur]();
  if (cur === "course" && vk === "judge") S.scores = (S.scoreBy || {})[S.judge.round] || [];
  [...v.children].forEach((c, i) => c.style.setProperty("--i", i));
  v.classList.remove("enter", "back");
  if (anim && !RM && cur !== "scan") {
    void v.offsetWidth;
    v.classList.add("enter");
    if (anim === "back") v.classList.add("back");
  }
  placeInd();
  if (S.role === "p" && !S.profile) bindOnboard(); else BIND[cur] && BIND[cur]();
  bindCommon(v);
  if (anim && cur !== "scan") animateIn(v);
  updateBell();
  fitPanes();
  syncHash();
  pending = false;
}
// 데이터가 바뀌면 다시 그림. 입력 중이면 입력이 끝난 뒤에.
function refresh() {
  if (!S.user || !$("#view") || (S.role === "p" && !S.profile)) return;
  updateBell();
  if (S.helpSending && S.role === "p" && S.tab.p === "ai") {
    pending = true;
    return;
  }
  const a = document.activeElement;
  if (a && $("#view").contains(a) && /INPUT|TEXTAREA|SELECT/.test(a.tagName)) { pending = true; return; }
  if ($("#sbg")) { pending = true; return; }
  if (PARTIAL[viewKey()] && S.role === "a") { PARTIAL[viewKey()](); updateBell(); return; }
  redraw();
}
// 지금 화면을 다시 그리되 보던 자리와 누르고 있던 곳(초점)은 그대로 둔다.
// (알림을 눌러 간 문의 답변처럼 초점을 옮겨 둔 곳이, 읽음 처리로 화면이 다시 그려져도 남는다)
// focus: 다시 그린 뒤 초점을 둘 곳(선택자). 주면 상세 칸은 맨 위부터 보여 준다(새 항목을 골랐을 때).
function redraw(focus) {
  const v = $("#view");
  if (!v) return render();
  const top = v.scrollTop, pane = $(".pane-scroll"), paneTop = pane ? pane.scrollTop : 0;
  const key = focus || focusKey(document.activeElement);
  render();
  const now = $("#view");
  if (!now) return;
  now.scrollTop = top;
  const pane2 = $(".pane-scroll");
  if (pane2 && !focus) pane2.scrollTop = paneTop;
  if (key) { const el = pick1(key); if (el && el !== document.activeElement) el.focus({ preventScroll: true }); }
}
// 화면 안에서 초점이 있던 곳을 다시 찾을 수 있는 선택자 (id, 없으면 첫 data-* 속성)
function focusKey(el) {
  const v = $("#view");
  if (!el || !v || el === v || !v.contains(el)) return "";
  if (el.id) return "#" + CSS.escape(el.id);
  for (let i = 0; i < el.attributes.length; i++) {
    const a = el.attributes[i];
    if (a.name.startsWith("data-") && !a.name.startsWith("data-gap")) return `${el.tagName.toLowerCase()}[${a.name}="${a.value.replace(/["\\]/g, "\\$&")}"]`;
  }
  return "";
}
// 선택자에 맞는 것이 화면에 하나뿐일 때만 돌려준다
function pick1(selector) {
  try { const found = $("#view").querySelectorAll(selector); return found.length === 1 ? found[0] : null; } catch (e) { return null; }
}
document.addEventListener("focusout", () => setTimeout(() => { if (pending) refresh(); }, 200));
function go(t) {
  const tabs = tabList().map(x => x[0]);
  if (!tabs.includes(t)) return;
  const dir = tabs.indexOf(t) < tabs.indexOf(S.tab[S.role]) ? "back" : "fwd";
  if (S.tab[S.role] === "scan") { if (t === "scan") return; stopScanner(); }
  S.tab[S.role] = t; render(dir); $("#view").scrollTop = 0; $("#view").focus({ preventScroll: true });
}
document.addEventListener("click", e => {
  const b = e.target.closest("[data-tab]"); if (b) go(b.dataset.tab);
  const g = e.target.closest("[data-go]"); if (g) go(g.dataset.go);
});
// 메뉴의 현재 위치 표시: 하단 메뉴에서는 단추 아래 가로 줄, 왼쪽 메뉴(중간·넓은 화면)에서는 단추 옆 세로 줄
function placeInd() {
  const ind = $("nav.tabs .ind"), a = $('nav.tabs [aria-current="page"]'); if (!ind || !a) return;
  const side = wide(), len = 28;
  const at = side ? a.offsetTop + a.offsetHeight / 2 - len / 2 : a.offsetLeft + a.offsetWidth / 2 - len / 2;
  const [pos, size, pos2, size2] = side ? ["top", "height", "left", "width"] : ["left", "width", "top", "height"];
  ind.style[pos2] = ""; ind.style[size2] = "";
  if (lastInd !== null) { ind.style.transition = "none"; ind.style[pos] = lastInd + "px"; ind.style[size] = len + "px"; void ind.offsetWidth; ind.style.transition = ""; }
  ind.style[pos] = at + "px"; ind.style[size] = len + "px"; lastInd = at;
}
// 화면 단계(좁은·중간·넓은 화면)는 <html data-size>에 적히고, 회전·창 크기 변경으로 단계가 바뀌면 다시 맞춘다
let tier = "compact", drawing = 0, layoutPending = false;
const screenSize = watchSize(next => { tier = next; refreshCompat(); lastInd = null; if (!drawing) relayout(); });
tier = screenSize();
window.addEventListener("resize", () => { screenSize(); lastInd = null; placeInd(); fitPanes(); });
// 좁은 화면(휴대폰)은 1.9.0과 같은 화면을 그리고, 중간·넓은 화면에서만 목록과 상세를 나란히 그린다
const wide = () => tier !== "compact";
const xwide = () => tier === "expanded";

/* ───────── 화면 단계 전환 (회전·창 크기 변경) ───────── */
// 화면 단계에 따라 그리는 내용이 달라지는 화면과 그 갈래. 여기에 없는 화면은 화면 규칙(css/layout.css)만으로 자리가 바뀐다.
const LAYOUTS = {
  home: () => (xwide() ? "x" : ""),     // 넓은 화면: 새 소식을 오른쪽 세로 칸에 5건까지
  sched: () => (wide() ? "w" : ""),     // 강의 목록 | 강의 안내
  ai: () => (wide() ? "w" : ""),        // 공지 목록 | 공지 내용
  me: () => (xwide() ? "x" : ""),       // 넓은 화면: 왼쪽에 묶음 메뉴
  people: () => tier,                   // 카드 목록 → 목록 | 상세 → 표 | 상세
  noti: () => (wide() ? "w" : ""),      // 문의 목록 | 문의 내용·답변
  deepops: () => (xwide() ? "x" : ""),  // 넓은 화면: 팀 편성·방 배정을 표로
  judge: () => tier,                    // 팀 고르기 → 팀 목록 | 채점표 → 팀 목록 | 채점표 | 순위
  staffs: () => tier                    // 수료증 발급 대장: 요약 → 표 → 표 | 미리보기
};
const layoutOf = () => (S.role === "p" && !S.profile ? "" : LAYOUTS[viewKey()] ? LAYOUTS[viewKey()]() : "");
// 로그인 화면의 갈래: 넓은 화면에서만 왼쪽에 과정 소개를 둔다 (계정 삭제 안내 화면은 한 줄 그대로)
const authLayout = () => (xwide() && !deletionPage ? "x" : "");
const peopleSub = () => S.peopleSub || (S.pendingApprovals.length ? "approvals" : "list");
// 지금 화면이 나란히 보여 주는 상세의 종류
function splitKind() {
  if (S.role === "p") return !S.profile ? "" : S.tab.p === "sched" && schedSub() === "basic" ? "lec" : S.tab.p === "ai" ? "notice" : "";
  const k = viewKey();
  return k === "people" && peopleSub() === "list" ? "user" : k === "noti" ? "q" : k === "staffs" && xwide() ? "cert" : "";
}
// 상세 칸(--pane-h)과 머리글 고정 표(--table-h)의 높이를 본문 높이에 맞춘다.
// 처음 자리에서 화면 아래로 넘치지 않게 하고, 화면이 낮아 그럴 수 없으면 PANE_MIN까지만 줄인다(그때는 본문을 밀어서 본다).
const PANE_MIN = 360;
// 본문 칸이 이 폭(px) 이상일 때만 3열 배치를 쓴다. 넓은 화면 단계(840px 이상)라도 창이 좁으면(약 1,100px 미만) 중간 화면처럼 2열로 놓는다.
// 화면 규칙(css/layout.css)은 <main data-roomy> 표시를 보고 3열 배치를 고른다.
const ROOMY = 820;
function fitPanes() {
  const v = $("#view");
  if (!v || v.tagName !== "MAIN") return;
  let style = getComputedStyle(v);
  const roomy = v.clientWidth - (parseFloat(style.paddingLeft) || 0) - (parseFloat(style.paddingRight) || 0) >= ROOMY;
  // 3열 표시가 바뀌면 줄의 방향이 달라지는 곳이 있으므로(출석의 강의 선택 줄), 오래된 WebView용 간격 보정도 다시 넣는다
  if (roomy !== v.hasAttribute("data-roomy")) { if (roomy) v.setAttribute("data-roomy", ""); else v.removeAttribute("data-roomy"); style = getComputedStyle(v); refreshCompat(); }
  const padTop = parseFloat(style.paddingTop) || 0, padBottom = parseFloat(style.paddingBottom) || 0;
  const frame = v.getBoundingClientRect(), room = v.clientHeight - padTop - padBottom;
  const fit = (name, el, stuck) => {
    if (!el) return;
    const card = el.closest(".split > *, #view > *") || el, box = el.getBoundingClientRect(), outer = card.getBoundingClientRect();
    // 처음 자리(본문을 밀지 않았을 때)에서 이 칸 아래에 남는 높이
    const rest = v.clientHeight - (box.top - frame.top + v.scrollTop) - (outer.bottom - box.bottom) - padBottom;
    // 가장 클 때: 밀어 올려 화면 위에 붙은 상세 칸(stuck)은 카드의 안쪽 여백만큼 덜 쓴다
    const most = stuck ? room - (outer.height - box.height) : room;
    v.style.setProperty(name, Math.round(Math.max(Math.min(most, PANE_MIN), rest)) + "px");
  };
  fit("--pane-h", $("#detailPane"), true);
  fit("--table-h", v.querySelector(".sticky-table"), false);
}
// 창(sheet)이 보여 주는 상세를 적어 둔다. 창을 닫으면 '직접 고른 항목' 표시를 지운다.
function noteDetail(detail) {
  const prev = S.detail;
  if (prev && prev.id != null && !(detail && detail.kind === prev.kind && detail.id === prev.id)) S.picked[prev.kind] = false;
  S.detail = detail;
  if (detail && detail.id != null) { S.sel[detail.kind] = detail.id; S.picked[detail.kind] = true; }
  if (prev || detail) syncHash();
}
// 넓은 화면의 상세 칸에서 항목을 고른다
function pickDetail(kind, id) { S.sel[kind] = id; S.picked[kind] = true; }
// 직접 고른 항목의 번호. 고르지 않았거나 목록에서 사라진 항목(답변이 끝난 문의, 지운 공지 등)이면 null
const PICKABLE = {
  lec: id => S.lectures.some(l => l.n === id),
  notice: id => visibleNotices().some(n => n.id === id),
  user: id => S.users.some(u => u.uid === id),
  q: id => helpQuestions().some(q => q.id === id),
  cert: id => S.users.some(u => u.uid === id)
};
const chosen = kind => (S.picked[kind] && S.sel[kind] != null && PICKABLE[kind] && PICKABLE[kind](S.sel[kind]) ? S.sel[kind] : null);
// 소통 화면에서 지금 보는 갈래(답변 대기 / 답변 완료)의 문의
const helpQuestions = () => S.questions.filter(q => (S.helpFilter === "open") === !q.answer);
function focusPane() { const p = $("#detailPane"); if (p) p.focus({ preventScroll: true }); }
// 좁은 화면: 고른 항목을 창으로 연다
function openDetail(kind, id) {
  if (kind === "lec") lectureSheet(id);
  else if (kind === "user") userSheet(id);
  else if (kind === "notice") { const n = visibleNotices().find(x => x.id === id); if (n) noticeSheet(noticeItem(n)); }
  else if (kind === "q") { const form = $$("[data-ans]").find(f => f.dataset.ans === id) || document.getElementById("q-" + id); form && form.scrollIntoView({ block: "center" }); }
}
function relayout() {
  if (!S.user) {
    // 로그인 화면: 넓은 화면에서만 왼쪽에 과정 소개를 둔다
    const box = $(".auth[data-layout]");
    if (box && $("#authForm") && box.dataset.layout !== authLayout()) keepState(renderAuth);
    return;
  }
  const v = $("#view");
  if (!v || !$("#tabs")) return;   // 신청서·승인 대기 화면은 화면 규칙만으로 바뀐다
  const d = S.detail;
  if (d && d.kind === "inbox") {
    // 알림함 창: 새 단계의 모양으로 다시 연다. 넓은 화면에서 읽던 공지는 좁은 화면에서 공지 창으로 잇는다.
    const item = !wide() && S.inboxSel ? inboxItems().find(i => i.key === S.inboxSel) : null;
    if (!wide()) S.inboxSel = null;
    if (item) noticeSheet(item); else openNotices();
  } else if (d && d.id != null && wide() && splitKind() === d.kind) {
    // 창으로 보던 상세는 오른쪽 상세 칸으로 잇는다
    S.detail = null; $("#sheetHost").innerHTML = "";
    pickDetail(d.kind, d.id);
  }
  if (v.dataset.layout === layoutOf()) { placeInd(); fitPanes(); return; }
  if ($("#sbg")) { layoutPending = true; placeInd(); return; }
  // 답변을 쓰던 문의는 넓은 화면의 상세 칸에서 이어서 쓴다
  const writing = document.activeElement && document.activeElement.closest ? document.activeElement.closest("form[data-ans]") : null;
  if (writing && v.contains(writing)) pickDetail("q", writing.dataset.ans);
  keepState(() => render());
  // 넓은 화면의 상세 칸에서 보던 항목은 좁은 화면에서 창으로 이어서 보여 준다
  if (!wide() && !$("#sbg")) { const k = splitKind(), id = k ? chosen(k) : null; if (id != null) openDetail(k, id); }
}
// 화면을 다시 그리는 동안 쓰던 값·열어 둔 접는 글·보던 자리·초점을 지킨다
function fieldKey(el) {
  if (el.id) return "#" + el.id;
  const form = el.closest("form"), d = el.dataset;
  if (form && form.dataset.ans) return "ans:" + form.dataset.ans;
  if (form && form.dataset.linkform) return `link:${form.dataset.linkform}:${el.name}`;
  if (d.ci != null) return "ci:" + d.ci;
  if (d.asRoom) return "room:" + d.asRoom;
  if (d.asTeam) return "team:" + d.asTeam;
  if (d.staffRole) return "role:" + d.staffRole;
  if (el.classList.contains("ap-pick")) return "pick:" + el.value;
  return "";
}
function keepState(drawAgain) {
  const root = $("#root"), active = document.activeElement;
  const fields = [...root.querySelectorAll("input,textarea,select")].map(el => ({ key: fieldKey(el), value: el.value, checked: el.checked, box: el.type === "checkbox" || el.type === "radio" })).filter(f => f.key);
  const opened = [...root.querySelectorAll("details")].map(el => el.open);
  const view = $("#view"), top = view ? view.scrollTop : 0;
  const inRoot = active && root.contains(active);
  const focusField = inRoot && /^(INPUT|TEXTAREA|SELECT)$/.test(active.tagName) ? fieldKey(active) : "";
  const focusOther = inRoot && !focusField ? focusKey(active) : "";
  let range = null;
  try { if (focusField && active.selectionStart != null) range = [active.selectionStart, active.selectionEnd]; } catch (e) { /* 선택 범위가 없는 입력 칸 */ }
  drawAgain();
  const byKey = new Map([...root.querySelectorAll("input,textarea,select")].map(el => [fieldKey(el), el]));
  for (const f of fields) {
    const el = byKey.get(f.key);
    if (!el) continue;
    if (f.box) { if (el.checked !== f.checked) { el.checked = f.checked; el.dispatchEvent(new Event("change", { bubbles: true })); } continue; }
    if (el.value === f.value) continue;
    el.value = f.value;
    // 값에 따라 화면 글자가 바뀌는 칸(채점 막대, 초안)은 입력한 것처럼 알린다. 고르는 칸(select)은 조용히 되돌린다.
    if (el.tagName !== "SELECT") el.dispatchEvent(new Event("input", { bubbles: true }));
  }
  const details = [...root.querySelectorAll("details")];
  if (details.length === opened.length) details.forEach((el, i) => { el.open = opened[i]; });
  const view2 = $("#view");
  if (view2) view2.scrollTop = top;
  const target = focusField ? byKey.get(focusField) : focusOther ? pick1(focusOther) : null;
  if (target) {
    target.focus({ preventScroll: true });
    try { if (range) target.setSelectionRange(range[0], range[1]); } catch (e) { /* 선택 범위가 없는 입력 칸 */ }
    const b = target.getBoundingClientRect();
    if (b.top < 0 || b.bottom > window.innerHeight) target.scrollIntoView({ block: "center" });
  }
}

/* ───────── 주소(#화면:구분/항목): 새로 고치거나 다시 열어도 보던 자리로 돌아온다 ───────── */
// 주소에는 화면 이름과 항목 번호(강의 번호, 공지·문의·계정의 내부 번호)만 적는다. 이름·수강번호 같은 개인정보는 적지 않는다.
let lastHash = null;
function hashNow() {
  if (!S.user || !$("#tabs") || (S.role === "p" && !S.profile)) return "";
  const tab = S.tab[S.role], k = splitKind();
  const sub = tab === "course" ? courseSub() : tab === "sched" ? (schedSub() === "deep" ? "deep" : "") : tab === "people" ? (S.peopleSub || "") : "";
  const id = k ? chosen(k) : null, item = id != null ? String(id) : "";
  return tab + (sub ? ":" + sub : "") + (item ? "/" + encodeURIComponent(item) : "");
}
function writeHash(next) {
  if (next === lastHash) return;
  lastHash = next;
  try { history.replaceState(history.state, "", location.pathname + location.search + (next ? "#" + next : "")); } catch (e) { /* 주소를 바꿀 수 없는 환경에서는 건너뛴다 */ }
}
// 뒤로 가기 기록은 늘리지 않는다(휴대폰의 뒤로 가기는 1.9.0과 같게 동작)
function syncHash() { writeHash(hashNow()); }
// 주소에 적힌 자리로 상태를 맞춘다. 지금 역할의 메뉴에 없는 화면이면 아무것도 하지 않는다.
function applyHash() {
  let m = null;
  try { m = /^([a-z]+)(?::([a-z]+))?(?:\/(.{1,160}))?$/.exec(decodeURIComponent(location.hash.slice(1))); } catch (e) { /* 깨진 주소 */ }
  if (!m || !tabList().some(([k]) => k === m[1])) return false;
  const [, tab, sub, item] = m;
  S.tab[S.role] = tab;
  if (tab === "course" && COURSE_SUBS().some(([k]) => k === sub)) S.courseSub = sub;
  if (tab === "sched") S.schedSub = sub === "deep" && FEATURES.deep ? "deep" : "basic";
  if (tab === "people" && (sub === "approvals" || sub === "list")) S.peopleSub = sub;
  const k = splitKind();
  // 항목은 넓은 화면의 상세 칸에만 되살린다 (좁은 화면에서 창을 저절로 띄우지 않는다)
  if (item && k && wide()) pickDetail(k, k === "lec" ? Number(item) : item);
  return true;
}
window.addEventListener("hashchange", () => {
  if (!S.user || !$("#tabs")) return;
  let now = ""; try { now = decodeURIComponent(location.hash.slice(1)); } catch (e) { /* 깨진 주소 */ }
  if (now === hashNow()) return;
  if (S.tab[S.role] === "scan") stopScanner();
  // 주소가 밖에서 바뀌었으므로, 그 주소가 열 수 없는 자리(보류 중인 심화과정 등)였더라도 지금 화면의 주소로 다시 적는다
  lastHash = null;
  if (applyHash()) render(); else syncHash();
});
function animateIn(root) {
  root.querySelectorAll(".bar i").forEach(i => { const w = i.style.width; i.style.transition = "none"; i.style.width = "0%"; void i.offsetWidth; i.style.transition = ""; requestAnimationFrame(() => (i.style.width = w)); });
  root.querySelectorAll(".ring").forEach(r => { const p = r.dataset.p; if (RM) { r.style.setProperty("--p", p); return; } r.style.setProperty("--p", 0); requestAnimationFrame(() => requestAnimationFrame(() => r.style.setProperty("--p", p))); });
  if (RM) return;
  root.querySelectorAll("[data-count]").forEach(el => {
    const to = +el.dataset.count, suf = el.dataset.suf || "", t0 = performance.now();
    const step = t => { const k = Math.max(0, Math.min(1, (t - t0) / 800)), e = 1 - Math.pow(1 - k, 3); el.textContent = Math.round(to * e).toLocaleString("ko-KR") + suf; if (k < 1) requestAnimationFrame(step); };
    requestAnimationFrame(step);
  });
}
function celebrate(title, sub, big) {
  const d = document.createElement("div");
  d.className = "success"; d.setAttribute("role", "status");
  d.innerHTML = `<canvas></canvas><svg class="ok" viewBox="0 0 120 120" aria-hidden="true"><circle cx="60" cy="60" r="54"/><path d="M38 62l15 15 30-32"/></svg><h3>${esc(title)}</h3><p>${esc(sub)}</p>${big ? `<div class="big">${esc(big)}</div>` : ""}`;
  document.body.appendChild(d);
  setTimeout(() => confetti(d.querySelector("canvas")), 650);
  const close = () => { d.classList.add("out"); setTimeout(() => d.remove(), 400); };
  d.onclick = close; setTimeout(close, 2600);
}
function confetti(cv) {
  if (RM || !cv) return;
  const ctx = cv.getContext("2d"), dpr = devicePixelRatio || 1; cv.width = cv.offsetWidth * dpr; cv.height = cv.offsetHeight * dpr; ctx.scale(dpr, dpr);
  const W = cv.offsetWidth, H = cv.offsetHeight, cols = ["#D9B774", "#FFFFFF", "#7FA6E6", "#F3DFA8"];
  const ps = Array.from({ length: 100 }, () => ({ x: W / 2, y: H * .38, vx: (Math.random() - .5) * 11, vy: -Math.random() * 11 - 3, s: Math.random() * 6 + 3, r: Math.random() * 6, vr: (Math.random() - .5) * .3, c: cols[Math.random() * 4 | 0] }));
  let f = 0;
  (function tick() { ctx.clearRect(0, 0, W, H); ps.forEach(p => { p.vy += .32; p.vx *= .985; p.x += p.vx; p.y += p.vy; p.r += p.vr; ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.r); ctx.fillStyle = p.c; ctx.globalAlpha = Math.max(0, 1 - f / 120); ctx.fillRect(-p.s / 2, -p.s / 4, p.s, p.s / 2); ctx.restore(); }); if (++f < 130) requestAnimationFrame(tick); })();
}
function qrSvg(text) {
  try { const q = qrcode(0, "M"); q.addData(text); q.make(); return q.createSvgTag({ cellSize: 4, margin: 0, scalable: true }); }
  catch (e) { return `<div style="color:#14213D;font-size:.8rem;text-align:center;padding:20px">QR을 표시하지 못했어요.<br>아래 수강번호를 운영진에게 알려 주세요.</div>`; }
}
// 민주평통 심벌: CI 원본(투명 PNG) 그대로, 배지·테두리·그림자·움직임 없음
const coin = () => `<img class="seal" src="img/symbol.png" alt="" aria-hidden="true">`;
const archiveCard = () => `<section class="card" data-sec="archive"><a class="arch" href="${APP.archiveUrl}" target="_blank" rel="noopener noreferrer"><span class="cube"><i>청</i></span><span style="min-width:0"><span class="eyebrow">민주평통 청년운영위원회</span><b style="display:block;font-size:1rem">청년아카이브 바로가기</b><span class="small muted">행사 기록, 토론, 멤버 활동을 한곳에서 볼 수 있어요</span></span><span class="go" aria-hidden="true">›</span></a></section>`;

/* ───────── 공지 ───────── */
function visibleNotices() {
  return S.notices;
}
const noticeItem = n => ({ key: (n.audience === "deep" ? "d_" : "n_") + n.id, id: n.id, title: n.title, body: n.body, at: n.at, type: "공지" });
const replyItem = q => ({ key: "q_" + q.id, id: q.id, title: q.text, at: q.answeredAt, type: "문의 답변" });
const attItem = a => ({ key: "a_" + a.lecture, id: String(a.lecture), title: `${a.lecture}강 ${a.method === "online" ? "온라인" : "현장"} 출석이 기록됐어요`, at: a.at, type: "출석" });
function inboxItems() {
  const deep = S.deepApp && S.deepApp.status !== "submitted" && S.deepApp.decidedAt ? [{ key: "dr_" + S.deepApp.status, id: "deep", title: `심화과정 결과: ${DEEP_STATUS[S.deepApp.status] || S.deepApp.status}`, at: S.deepApp.decidedAt, type: "심화" }] : [];
  return [...visibleNotices().map(noticeItem), ...S.myQs.filter(q => q.answer).map(replyItem), ...(S.profile ? S.myAtt.map(attItem) : []), ...deep]
    .sort((a, b) => (b.at || 0) - (a.at || 0));
}
function updateBell() {
  const dot = $("#bellDot");
  if (!dot) return;
  const unread = inboxItems().filter(item => !S.reads.has(item.key)).length;
  dot.hidden = !unread;
  $("#bellBtn").setAttribute("aria-label", unread ? `앱 알림함, 읽지 않은 알림 ${unread}건` : "앱 알림함");
}
async function readInboxItem(item) {
  if (S.reads.has(item.key)) return;
  const uid = S.user?.uid;
  try {
    await B.markInboxRead(item.key);
  } catch {
    if (S.user?.uid === uid) toast("읽음 상태를 저장하지 못했어요. 연결 후 다시 열어 주세요.");
  }
}
// 홈의 새 소식에 보여 줄 알림: 넓은 화면은 오른쪽 세로 칸이 길어 5건까지, 그 밖에는 1.9.0과 같이 2건
const homeItems = () => inboxItems().slice(0, xwide() ? 5 : 2);
// 공지 내용 (창과 상세 칸이 같이 쓴다)
const noticeBody = item => `<h2><span data-noi18n>${esc(item.title)}</span></h2><p class="small muted">${fmtTime(item.at)}</p><p class="inquiry-text" data-noi18n>${esc(item.body)}</p>`;
function noticeSheet(item) { sheet(noticeBody(item), null, { kind: "notice", id: item.id }); }
// 알림을 눌러 연다. 좁은 화면에서는 상세 창, 중간·넓은 화면의 참가자 화면에서는 소식 탭의 오른쪽 상세 칸.
function openInboxItem(item) {
  closeSheet();
  if (item.type === "공지") {
    if (wide() && S.role === "p" && S.profile) {
      pickDetail("notice", item.id);
      // 목록에 아직 펼쳐지지 않은 공지라면 그 공지까지 펼친다
      S.newsLimit = Math.max(S.newsLimit || 5, visibleNotices().findIndex(n => n.id === item.id) + 1);
      if (S.tab.p === "ai") redraw("#detailPane"); else { go("ai"); focusPane(); }
    } else noticeSheet(item);
  } else if (item.type === "출석") {
    if (S.role !== "p") setRole("p");
    go("att");
  } else if (item.type === "심화") {
    if (S.role !== "p") setRole("p");
    S.schedSub = "deep"; go("sched");
  } else {
    if (S.role !== "p") setRole("p");
    go("ai");
    const article = document.getElementById("reply-" + item.id);
    article?.focus();
    article?.scrollIntoView({ block: "center" });
  }
  void readInboxItem(item);
}
// 알림함. 중간·넓은 화면에서는 왼쪽 목록 | 오른쪽 내용으로 나눠, 공지는 창을 닫지 않고 오른쪽에서 읽는다.
function openNotices() {
  const items = inboxItems();
  const f = S.inboxF || "all";
  const shownItems = items.filter(item => f === "all" || item.type === f);
  const two = wide();
  const cur = two ? shownItems.find(item => item.key === S.inboxSel && item.type === "공지") : null;
  if (!cur) S.inboxSel = null;
  const head = `<h2>알림함</h2>
    <div class="chips scroll" style="margin:6px 0 10px">${[["all", "전체"], ["공지", "공지"], ["문의 답변", "답변"], ["출석", "출석"]].map(([k, l]) => `<button class="chip" type="button" data-inbox-f="${k}" aria-pressed="${f === k}">${l}</button>`).join("")}</div>
    ${(S.noticesError || S.inboxError || S.myQuestionsError) ? '<p class="small muted">일부 알림을 불러오지 못했어요.</p><button class="btn ghost mini" id="inboxRetry">다시 시도</button>' : ""}`;
  const list = shownItems.length ? `<div class="list">${shownItems.map((item, i) => `<button type="button" class="inbox-item" data-inbox-index="${i}"${cur && cur.key === item.key ? ' aria-current="true"' : ""}><span class="small muted">${item.type} · ${fmtTime(item.at)}${S.reads.has(item.key) || S.inboxSeen.has(item.key) ? "" : " · 읽지 않음"}</span><strong><span data-noi18n>${esc(item.title)}</span></strong></button>`).join("")}</div>` : empty("inbox", "받은 알림이 없어요", "");
  if (two) sheet(`${head}<div class="inbox-split"><div class="inbox-list">${list}</div><div class="inbox-pane" id="inboxPane" tabindex="-1" aria-label="알림 내용">${cur ? noticeBody(cur) : empty("inbox", "알림을 골라 주세요", "공지를 누르면 여기에서 내용을 볼 수 있어요.")}</div></div>`, null, { kind: "inbox" }, "wide");
  else sheet(`${head}
    ${list}`, null, { kind: "inbox" });
  $$("#sbg [data-inbox-index]").forEach(button => {
    button.onclick = () => {
      const item = shownItems[Number(button.dataset.inboxIndex)];
      if (!two || item.type !== "공지") return openInboxItemFromBell(item);
      S.inboxSel = item.key; S.inboxSeen.add(item.key);
      void readInboxItem(item);
      openNotices();
      $("#inboxPane").focus({ preventScroll: true });
    };
  });
  $$("#sbg [data-inbox-f]").forEach(button => { button.onclick = () => { S.inboxF = button.dataset.inboxF; openNotices(); const again = $$("#sbg [data-inbox-f]").find(b => b.dataset.inboxF === S.inboxF); again && again.focus({ preventScroll: true }); }; });
  const retry = $("#inboxRetry");
  if (retry) retry.onclick = () => location.reload();
}
// 좁은 화면의 알림함에서 고른 알림: 공지는 창으로(운영진 화면에서도 화면을 바꾸지 않는다), 그 밖에는 해당 화면으로
function openInboxItemFromBell(item) {
  if (item.type !== "공지") return openInboxItem(item);
  closeSheet();
  noticeSheet(item);
  void readInboxItem(item);
}

/* ───────── 로그인 ───────── */
const AUTH_ERR = {
  "auth/invalid-email": "이메일 형식을 확인해 주세요.",
  "auth/missing-password": "비밀번호를 입력해 주세요.",
  "auth/weak-password": "비밀번호는 6자 이상으로 정해 주세요.",
  "auth/email-already-in-use": "이미 가입된 이메일이에요. 로그인해 주세요.",
  "auth/invalid-credential": "이메일 또는 비밀번호가 맞지 않아요.",
  "auth/wrong-password": "이메일 또는 비밀번호가 맞지 않아요.",
  "auth/user-not-found": "가입되지 않은 이메일이에요. 회원가입을 눌러 주세요.",
  "auth/too-many-requests": "시도가 너무 많아요. 잠시 뒤 다시 해 주세요.",
  "auth/network-request-failed": "인터넷 연결을 확인해 주세요.",
  "auth/popup-closed-by-user": "로그인 창이 닫혔어요.",
  "auth/requires-recent-login": "보안을 위해 다시 로그인한 뒤 시도해 주세요."
};
const authMsg = e => AUTH_ERR[e && e.code] || "문제가 생겼어요. 잠시 뒤 다시 시도해 주세요.";

function renderAuth() {
  stopScanner();
  const signup = !deletionPage && S.authMode === "signup";
  const layout = authLayout();
  const logo = `<div class="logo"><img class="signature" src="img/puac-signature-ko.jpg" alt="민주평화통일자문회의"><b>${esc(APP.displayName)}</b><span>${esc(APP.cohortName)}</span>${testLabel()}</div>`;
  const body = `
    <div style="display:flex;justify-content:center;margin:-4px 0 12px">${langChips()}</div>
    ${B.seeded && !deletionPage ? `<section class="card" id="demoCard"><h2 style="margin:0 0 4px">시연 화면 들어가기</h2><p class="small muted" style="margin:0 0 12px">모든 이름과 기록은 가상 자료이며 이 기기에만 저장돼요. 시연 시각은 2027. 5. 15.(토) 3강 진행 중으로 맞춰져 있어요.</p><div class="form"><button class="btn block" type="button" data-demo="p">참가자로 보기</button><button class="btn block" type="button" data-demo="a">관리자로 보기</button><button class="btn ghost block" type="button" data-demo="j">심사위원으로 보기</button><button class="btn ghost mini" type="button" id="demoReset">시연 자료 처음 상태로</button></div></section>` : ""}
    <section class="card" ${B.seeded && !deletionPage ? "hidden" : ""}>
      <h2 style="margin:0 0 4px">${deletionPage ? "계정 및 데이터 삭제" : signup ? "회원가입" : "로그인"}</h2>
      <p class="small muted" style="margin:0 0 12px">${deletionPage ? "삭제하려는 계정으로 로그인한 뒤 삭제를 확인해 주세요." : signup ? "이메일과 비밀번호로 계정을 만든 뒤 수강 신청서를 작성해요." : "수강 신청, QR 출석, 수료증을 앱 하나로 관리해요."}</p>
      <form class="form" id="authForm" novalidate>
        <label class="f">이메일<input type="email" id="aEmail" autocomplete="email" inputmode="email" required></label>
        <label class="f">비밀번호${signup ? " (6자 이상)" : ""}<input type="password" id="aPw" autocomplete="${signup ? "new-password" : "current-password"}" minlength="6" required></label>
        ${signup ? '<label class="f">비밀번호 확인<input type="password" id="aPw2" autocomplete="new-password" required></label>' : ""}
        <p class="err" id="aErr" role="alert"></p>
        <button class="btn block" type="submit" id="aBtn">${signup ? "가입하기" : "로그인"}</button>
      </form>
      ${B.canGoogle ? '<button class="btn ghost block" style="margin-top:10px" id="gBtn">Google 계정으로 계속하기</button>' : ""}
      <div class="row between small" style="margin-top:12px">
        ${deletionPage ? '<a class="btn ghost mini" href="./">앱으로 돌아가기</a>' : `<button class="btn ghost mini" id="swBtn">${signup ? "이미 계정이 있어요" : "처음이에요 · 회원가입"}</button>`}
        ${signup ? "" : '<button class="btn ghost mini" id="rsBtn">비밀번호 찾기</button>'}
      </div>
    </section>
    ${B.mode === "demo" && !B.seeded ? `<p class="note">${deletionPage ? "서버에 연결할 수 없어요. 연결을 확인한 뒤 페이지를 다시 열어 주세요." : "체험 모드: 이 기기에만 저장돼요. 아무 이메일로나 들어가 볼 수 있어요."}</p>` : ""}
    <p class="note"><button class="btn ghost mini" id="pvBtn"><b>개인정보 처리방침</b></button> <button class="btn ghost mini" id="tmBtn">이용약관</button> <button class="btn ghost mini" id="pmBtn">앱 접근권한</button></p>`;
  // 넓은 화면: 왼쪽 과정 소개 | 오른쪽 입력 양식. 좁은·중간 화면은 한 줄로 쌓는다(휴대폰 화면은 그대로)
  $("#root").innerHTML = `
  <div class="auth" data-layout="${layout}">${layout === "x" ? `<div class="auth-pair"><div class="auth-side">${logo}${courseIntro()}</div><div class="auth-main">${body}</div></div>` : logo + body}
  </div>`;
  const err = m => ($("#aErr").textContent = m || "");
  $$("[data-demo]").forEach(b => (b.onclick = () => B.enterDemo(b.dataset.demo)));
  const dr = $("#demoReset"); if (dr) dr.onclick = () => { B.resetDemo(); toast("시연 자료를 처음 상태로 되돌렸어요"); };
  if (!deletionPage) $("#swBtn").onclick = () => { S.authMode = signup ? "login" : "signup"; renderAuth(); };
  if (deletionPage && B.mode === 'demo') $("#aBtn").disabled = true;
  $("#pvBtn").onclick = privacySheet; $("#tmBtn").onclick = termsSheet; $("#pmBtn").onclick = permSheet;
  const rs = $("#rsBtn");
  rs && (rs.onclick = async () => {
    const em = $("#aEmail").value.trim();
    if (!em) return err("비밀번호를 재설정할 이메일을 먼저 적어 주세요.");
    try { await B.resetPassword(em); toast("재설정 메일을 보냈어요. 메일함을 확인해 주세요."); } catch (e) { err(authMsg(e)); }
  });
  const g = $("#gBtn");
  g && (g.onclick = async () => { err(); try { await B.signInGoogle(); } catch (e) { err(authMsg(e)); } });
  $("#authForm").onsubmit = async e => {
    e.preventDefault(); err();
    if (deletionPage && B.mode === 'demo') return err('서버 연결이 필요해요.');
    const em = $("#aEmail").value.trim(), pw = $("#aPw").value;
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(em)) return err("이메일 형식을 확인해 주세요.");
    if (pw.length < 6) return err("비밀번호는 6자 이상이에요.");
    if (signup && pw !== $("#aPw2").value) return err("비밀번호 확인이 일치하지 않아요.");
    const btn = $("#aBtn"); btn.disabled = true; btn.textContent = "잠시만요…";
    try { signup ? await B.signUpEmail(em, pw) : await B.signInEmail(em, pw); }
    catch (e2) { err(authMsg(e2)); btn.disabled = false; btn.textContent = signup ? "가입하기" : "로그인"; }
  };
}

// 넓은 화면의 로그인 화면 왼쪽에 놓는 과정 소개. 일정·장소·정원·수료 기준은 config.js의 값을 그대로 보여 준다(새 자료 없음)
function courseIntro() {
  const by0 = APP.year - 39, by1 = APP.year - 19;
  return `<section class="card auth-intro" aria-label="과정 소개">
    <div class="eyebrow">과정 소개</div>
    ${cardH("기본과정 일정", '<span class="small muted">한국 시간 기준</span>')}
    <p class="lead">${esc(VENUE)} · 두 방식 모두 출석으로 인정돼요.</p>
    <div class="list" role="list">${LECTURES.map(l => `<div class="li" role="listitem"><div class="dot">${l.n}강</div><div class="body"><div class="k">${esc(l.title)}</div><div class="small muted">${fmtDate(l.date)} ${l.start}~${l.end}${localTimeNote(l)}${l.tag ? " · " + l.tag : ""}</div></div></div>`).join("")}</div>
    <ul class="intro-facts small muted">
      <li>대상: 만 19세~39세 청년 (${by0}~${by1}년생)</li>
      <li>${LECTURES.length}강 중 ${PASS_COUNT}강 이상 출석하면 수료예요.</li>
      <li>전국 어디서나 참여할 수 있어요. 현장 정원은 ${ONSITE_CAP}명이에요.</li>
    </ul>
  </section>`;
}

function legalSheet(html) { sheet(`${currentLang() === "en" ? `<p class="small muted" style="margin:0 0 12px">This document is provided in Korean, which is the official version. If anything is unclear, ask staff from the Attendance tab.</p>` : ""}<div class="legal" data-noi18n>${html}</div>`); }
function privacySheet() { legalSheet(privacyHtml()); }
function termsSheet() { legalSheet(termsHtml()); }
function permSheet() { legalSheet(`<h1>앱 접근권한 안내</h1>${permissionsHtml()}`); }

function accountRemovalSheet() {
  const method = B.accountDeletionMethod();
  if (isNative && method === 'google') {
    sheet(`<h2>계정 및 데이터 삭제</h2><p>Google 계정으로 가입하셨다면 웹에서 본인 확인을 마쳐 주세요.</p><a class="btn block" href="${esc(APP.accountDeletionUrl)}" target="_blank" rel="noopener">웹에서 계정 삭제</a>`);
    return;
  }
  const verify = method === 'password' ? '<label class="f">현재 비밀번호<input id="deletePassword" type="password" autocomplete="current-password" required></label>' : '';
  sheet(`<h2>계정 및 데이터 삭제</h2><p>로그인 계정과 수강 신청, 출결, 문의, 알림 읽음 상태, 심화과정 지원 기록을 삭제합니다. 삭제한 기록은 되돌릴 수 없습니다.</p><form class="form" id="deleteAccountForm">${verify}<p class="err" id="deleteError" role="alert"></p><button class="btn danger block" id="confirmDeletion" type="submit">${method === 'google' ? 'Google 본인 확인 후 삭제' : '계정 삭제'}</button></form>`);
  $('#deleteAccountForm').onsubmit = async event => {
    event.preventDefault();
    const button = $('#confirmDeletion');
    button.disabled = true;
    try {
      await B.deleteAccount($('#deletePassword')?.value);
      closeSheet();
      toast('계정과 해당 기록을 삭제했어요.');
    } catch (error) {
      const message = $('#deleteError');
      if (message) message.textContent = AUTH_ERR[error.code] || '삭제 완료를 확인하지 못했어요. 연결을 확인한 뒤 다시 시도해 주세요.';
      button.disabled = false;
    }
  };
}

function approvalStatusHtml(p) {
  const note = p?.approvalNote ? `<p class="small" data-noi18n>${esc(p.approvalNote)}</p>` : "";
  if (p?.approvalStatus === "rejected") return `<h2 id="approvalHeading">가입이 반려되었어요</h2><p class="small muted" role="status">운영진이 신청서를 확인한 결과 이번 기수에는 참여가 어려워요. 궁금한 점은 사무처로 문의해 주세요.</p>${note}<p class="small muted">계정을 삭제하면 신청서도 함께 지워져요.</p>`;
  if (p?.approvalStatus === "hold") return `<h2 id="approvalHeading">가입 확인 중 (보류)</h2><p class="small muted" role="status">운영진이 신청 내용을 확인하고 있어요. 확인이 끝나면 승인 여부가 이 화면에 표시돼요.</p>${note}`;
  return `<h2 id="approvalHeading">가입 승인 대기</h2><p class="small muted" role="status">신청서를 접수했어요. 운영진이 승인하면 평화학교를 이용할 수 있어요.</p>`;
}
function renderApprovalPending() {
  $("#root").innerHTML = `<div class="auth">
    <div class="logo"><img class="signature" src="img/puac-signature-ko.jpg" alt="민주평화통일자문회의"><b>${esc(APP.displayName)}</b>${testLabel()}</div>
    <section class="card" id="approvalPending" aria-labelledby="approvalHeading">
      ${approvalStatusHtml(S.profile)}
      <p class="small muted" id="approvalError" role="status" hidden></p>
      <button class="btn block" id="refreshApproval" type="button">승인 상태 확인</button>
      <button class="btn ghost block" id="leaveApproval" type="button">다른 계정으로 로그인</button>
      <button class="btn ghost block" id="deletePending" type="button">계정 삭제</button>
    </section>
  </div>`;
  $("#refreshApproval").onclick = () => onSignedIn(S.user);
  $("#leaveApproval").onclick = () => B.signOut();
  $("#deletePending").onclick = accountRemovalSheet;
}

/* ───────── 수강 신청 (3단계) ───────── */
function renderOnboard() {
  $("#root").innerHTML = `<div class="auth from-top">
    <div class="logo"><div class="tile"><img src="img/symbol.png" alt=""></div><b>수강 신청</b><span>${esc(APP.year)} ${esc(APP.cohortName)} 기본과정</span></div>
    <div id="view" style="display:flex;flex-direction:column;gap:14px">${onboardCard()}</div>
    <button class="btn ghost mini" id="obJudge" style="align-self:center">심사위원 초대 코드가 있어요</button>
    <button class="btn ghost mini" id="obOut" style="align-self:center">다른 계정으로 로그인</button>
    <button class="btn ghost mini" id="obDelete" style="align-self:center">계정 삭제</button>
  </div>`;
  $("#obOut").onclick = () => B.signOut();
  $("#obJudge").onclick = () => judgeInviteSheet();
  if (judgeInviteParam) { const c = judgeInviteParam; judgeInviteParam = ""; judgeInviteSheet(c); }
  $("#obDelete").onclick = accountRemovalSheet;
  bindOnboard();
}
function onboardCard() {
  const st = S.onboardStep, d = S.draft;
  const by0 = APP.year - 39, by1 = APP.year - 19;
  const steps = `<div class="steps" aria-label="${st + 1} / 3단계">${[0, 1, 2].map(i => `<i class="${i <= st ? "on" : ""}"></i>`).join("")}</div>`;
  let body = "";
  if (st === 0) body = `
    <h2 style="margin:0 0 4px">1. 기본 정보</h2><p class="small muted" style="margin:0 0 12px">수료증에 이 이름이 그대로 들어가요.</p>
    <label class="f">이름<input id="oName" maxlength="40" autocomplete="name" value="${esc(d.name || (S.user.name || ""))}" required></label>
    <label class="f">출생연도<select id="oBirth"><option value="">선택</option>${Array.from({ length: by1 - by0 + 1 }, (_, i) => by1 - i).map(y => `<option ${+d.birthYear === y ? "selected" : ""}>${y}</option>`).join("")}</select></label>
    <p class="small muted" style="margin:-4px 0 0">대상: 만 19세~39세 청년 (${by0}~${by1}년생)</p>
    <label class="f">휴대폰 번호 (선택)<input id="oPhone" inputmode="tel" autocomplete="tel" placeholder="010-0000-0000" value="${esc(d.phone || "")}"></label>`;
  else if (st === 1) body = `
    <h2 style="margin:0 0 4px">2. 소속과 참여 방식</h2><p class="small muted" style="margin:0 0 12px">전국 어디서나 참여할 수 있어요. 현장 정원은 ${ONSITE_CAP}명이에요.</p>
    <label class="f">거주 지역<select id="oRegion"><option value="">선택</option>${REGIONS.map(r => `<option ${d.region === r ? "selected" : ""}>${r}</option>`).join("")}</select></label>
    <label class="f">민주평통 소속 지역회의<select id="oOrgR"><option value="">선택</option><optgroup label="국내">${DOMESTIC.map(r => `<option value="${r}" ${d.orgRegion === r ? "selected" : ""}>${r}지역회의</option>`).join("")}</optgroup><optgroup label="해외">${OVERSEAS.map(r => `<option value="${r}" ${d.orgRegion === r ? "selected" : ""}>${r}지역회의</option>`).join("")}</optgroup><option value="${ORG_NONE}" ${d.orgRegion === ORG_NONE ? "selected" : ""}>${ORG_NONE}</option></select></label>
    <div id="oOrgCWrap">${orgCouncilField(d.orgRegion, d.orgCouncil, "oOrgC")}</div>
    <label class="f">참가 구분<select id="oType"><option value="">선택</option>${MEMBER_TYPES.map(t => `<option ${d.memberType === t ? "selected" : ""}>${t}</option>`).join("")}</select></label>
    <div id="oMemWrap">${memberFields(d, "o")}</div>
    <label class="f">소속 (학교·직장, 선택)<input id="oOrg" maxlength="40" value="${esc(d.org || "")}" placeholder="예: 부산대학교"></label>
    <div class="f" role="radiogroup" aria-label="참여 방식"><span class="small" style="font-weight:600">참여 방식</span>
      <div class="chips" style="margin-top:6px">${[["onsite", "부산 현장"], ["online", "온라인"]].map(([k, l]) => `<button type="button" class="chip" data-mode="${k}" aria-pressed="${(d.mode || "onsite") === k}">${l}</button>`).join("")}</div></div>
    <p class="small muted" style="margin:0">${esc(VENUE)} · 두 방식 모두 출석으로 인정돼요.</p>${S.onsiteStats?.full ? `<p class="small" style="margin:6px 0 0"><span class="pill p-warn">현장 정원 마감</span> 현장 ${ONSITE_CAP}명이 모두 찼어요. 현장으로 신청하면 대기자로 접수되고, 자리가 나면 순서대로 안내해 드려요.</p>` : ""}`;
  else body = `
    <h2 style="margin:0 0 4px">3. 동의와 확인</h2><p class="small muted" style="margin:0 0 12px">아래 내용으로 신청해요.</p>
    <dl class="kv"><dt>이름</dt><dd>${esc(d.name)}</dd><dt>출생연도</dt><dd>${esc(d.birthYear)}년</dd><dt>지역</dt><dd>${esc(d.region)}</dd><dt>민주평통</dt><dd>${esc(affiliationLabel(d))}</dd><dt>구분</dt><dd>${esc(d.memberType)}${d.memberType === "자문위원" ? ` ${esc(d.memberTerm || "")} (가입 후 운영진 인증)` : ""}</dd><dt>소속</dt><dd>${esc(d.org || "-")}</dd><dt>참여</dt><dd>${(d.mode || "onsite") === "online" ? "온라인" : "부산 현장"}</dd></dl>
    <label class="check all" style="margin-top:12px"><input type="checkbox" id="oAll"> <b>아래 내용에 모두 동의합니다</b></label>
    <label class="check"><input type="checkbox" class="oc" id="oT"> [필수] 이용약관 동의 <button type="button" class="btn ghost mini" id="oTv">보기</button></label>
    <label class="check"><input type="checkbox" class="oc" id="oC1"> [필수] 개인정보 수집·이용 동의</label>
    <details class="legal-d"><summary>필수 동의 내용 보기</summary>${consentTable(CONSENT_REQUIRED)}</details>
    <label class="check"><input type="checkbox" class="oc" id="oC2"> [필수] 만 19세~39세 청년이며, 입력한 정보가 사실입니다.</label>
    <label class="check"><input type="checkbox" class="oc" id="oC4" ${d.opt ? "checked" : ""}> [선택] 휴대폰 번호·소속 수집·이용 동의</label>
    <details class="legal-d"><summary>선택 동의 내용 보기</summary>${consentTable(CONSENT_OPTIONAL)}</details>
    <label class="check"><input type="checkbox" class="oc" id="oC3" ${d.photo ? "checked" : ""}> [선택] 행사 사진·영상 촬영 및 활용 동의</label>
    <details class="legal-d"><summary>사진 동의 내용 보기</summary>${consentTable(CONSENT_PHOTO)}</details>
    <p class="small muted" style="margin:6px 0 0">선택 항목은 동의하지 않아도 신청과 모든 기능을 이용할 수 있어요. 국외 이전(로그인 인증 서버, 미국) 등 자세한 내용은 <button type="button" class="btn ghost mini" id="oPv">개인정보 처리방침</button>에 있어요.</p>`;
  return `<section class="card">${steps}<form class="form" id="obForm" novalidate>${body}
    <p class="err" id="oErr" role="alert"></p>
    <div class="row" style="gap:8px">${st > 0 ? '<button type="button" class="btn ghost" id="oBack">이전</button>' : ""}<button class="btn" style="flex:1" type="submit" id="oNext">${st < 2 ? "다음" : "신청 완료"}</button></div>
  </form></section>`;
}
function bindOnboard() {
  const d = S.draft, err = m => ($("#oErr").textContent = m || "");
  const redraw = () => { const v = $("#view"); v.innerHTML = onboardCard(); bindOnboard(); };
  const oty = $("#oType"); oty && (oty.onchange = () => { $("#oMemWrap").innerHTML = memberFields({ ...S.draft, memberType: oty.value }, "o"); });
  const orr = $("#oOrgR"); orr && (orr.onchange = () => { $("#oOrgCWrap").innerHTML = orgCouncilField(orr.value, "", "oOrgC"); });
  $$("[data-mode]").forEach(b => (b.onclick = () => { d.mode = b.dataset.mode; $$("[data-mode]").forEach(x => x.setAttribute("aria-pressed", x === b)); }));
  const pv = $("#oPv"); pv && (pv.onclick = e => { e.preventDefault(); privacySheet(); });
  const tv = $("#oTv"); tv && (tv.onclick = e => { e.preventDefault(); termsSheet(); });
  const all = $("#oAll"); all && (all.onchange = () => $$(".oc").forEach(c => (c.checked = all.checked)));
  $$(".oc").forEach(c => (c.onchange = () => { all.checked = $$(".oc").every(x => x.checked); }));
  const back = $("#oBack"); back && (back.onclick = () => { S.onboardStep--; redraw(); });
  $("#obForm").onsubmit = async e => {
    e.preventDefault(); err();
    if (S.onboardStep === 0) {
      d.name = $("#oName").value.trim(); d.birthYear = $("#oBirth").value; d.phone = $("#oPhone").value.trim();
      if (!d.name) return err("이름을 적어 주세요.");
      if (!d.birthYear) return err("출생연도를 골라 주세요.");
      if (d.phone && !/^01[016789]-?\d{3,4}-?\d{4}$/.test(d.phone)) return err("휴대폰 번호 형식을 확인해 주세요. 예: 010-1234-5678");
    } else if (S.onboardStep === 1) {
      d.region = $("#oRegion").value; d.org = $("#oOrg").value.trim(); d.mode = d.mode || "onsite";
      d.orgRegion = $("#oOrgR").value; d.orgCouncil = ($("#oOrgC") ? $("#oOrgC").value.trim() : ""); d.memberType = $("#oType").value; d.memberTerm = $("#oTerm") ? $("#oTerm").value : ""; d.memberNo = $("#oMemNo") ? $("#oMemNo").value.trim() : "";
      if (!d.orgRegion) return err("민주평통 소속 지역회의를 골라 주세요. 소속이 없으면 '해당 없음'을 고르면 돼요.");
      if (d.orgRegion !== ORG_NONE && !d.orgCouncil) return err("소속 협의회를 골라 주세요.");
      if (!d.memberType) return err("참가 구분을 골라 주세요.");
      if (!d.region) return err("거주 지역을 골라 주세요.");
    } else {
      if (!$("#oT").checked || !$("#oC1").checked || !$("#oC2").checked) return err("[필수] 항목 세 가지에 동의해 주세요.");
      d.photo = $("#oC3").checked; d.opt = $("#oC4").checked;
      const btn = $("#oNext"); btn.disabled = true; btn.textContent = "신청 중…";
      try {
        const user = S.user;
        const profile = await B.createProfile({ name: d.name, birthYear: +d.birthYear, phone: d.opt ? d.phone : "", region: d.region, orgRegion: d.orgRegion, orgCouncil: d.orgRegion === ORG_NONE ? "" : d.orgCouncil, memberType: d.memberType, memberVerified: d.memberType === "자문위원" ? "pending" : "", memberTerm: d.memberType === "자문위원" ? d.memberTerm : "", memberNo: d.memberType === "자문위원" ? d.memberNo : "", org: d.opt ? d.org : "", mode: d.mode, optionalConsent: d.opt, photoConsent: d.photo, termsAgreed: true, privacyVersion: APP.privacyVersion, termsVersion: APP.termsVersion });
        if (S.user?.uid !== user.uid) return;
        S.profile = profile;
        S.draft = {}; S.onboardStep = 0;
        await onSignedIn(user);
        if (S.user?.uid === user.uid && !d.opt && (d.phone || d.org)) toast("선택 동의를 하지 않아 휴대폰 번호와 소속은 저장하지 않았어요");
      } catch (e2) { console.error(e2); err("신청서를 저장하지 못했어요. 인터넷 연결을 확인하고 다시 눌러 주세요."); btn.disabled = false; btn.textContent = "신청 완료"; }
      return;
    }
    S.onboardStep++; redraw();
  };
}

function orgCouncilField(region, val, id) {
  if (!region || region === ORG_NONE) return "";
  if (REGION_COUNCILS[region]) return `<label class="f">소속 협의회<select id="${id}"><option value="">선택</option>${REGION_COUNCILS[region].map(c => `<option ${val === c ? "selected" : ""}>${c}</option>`).join("")}</select></label>`;
  return `<label class="f">소속 협의회 (예: 뉴욕협의회)<input id="${id}" maxlength="40" value="${esc(val || "")}"></label>`;
}
const orgKey = u => (u.orgRegion && u.orgRegion !== ORG_NONE ? u.orgRegion : ORG_NONE);

/* ───────── 참가자 화면 ───────── */
function lectureCard(l, tag) {
  return `<h2>${esc(l.title)}</h2><p>${fmtDate(l.date)} ${l.start}~${l.end}${localTimeNote(l)} · ${esc(l.place || VENUE)}</p>`;
}
function updateInquiryBadge() {
  const tab = $('[data-tab="ai"]');
  if (!tab || !S.myQs.some(q => q.answer && !S.reads.has("q_" + q.id))) return;
  tab.classList.add("new-reply");
  tab.setAttribute("aria-label", "도우미, 새 문의 답변 있음");
}

function inquiryReply(q) {
  if (!q.answer) return "";
  return `<div class="ai-box inquiry-reply"><b>운영진 답변</b><div class="inquiry-text" data-noi18n>${esc(q.answer)}</div>${q.answeredAt ? `<div class="small muted">${fmtTime(q.answeredAt)}</div>` : ""}</div>`;
}

// 강의 상세: 진행 순서·장소·준비물·내 출석. 좁은 화면에서는 아래에서 올라오는 창, 중간·넓은 화면의 과정 탭에서는 오른쪽 상세 칸.
function lectureParts(l) {
  const att = myAttended(), st = lectureState(l), a = att.includes(l.n);
  return {
    head: `<div class="eyebrow">기본과정 ${l.n}강${l.tag ? " · " + esc(l.tag) : ""}</div><h2>${esc(l.title)}</h2>
    <p class="small muted" style="margin:0">${fmtDate(l.date)} ${l.start}~${l.end}${localTimeNote(l)}</p>
    <div style="margin-top:8px">${a ? `<span class="pill p-ok">${ic("check")}출석</span>` : st === "past" ? '<span class="pill p-bad">결석</span>' : st === "today" ? '<span class="pill p-warn">오늘</span>' : '<span class="pill p-mute">예정</span>'}</div>`,
    flow: `<h3 style="margin:16px 0 4px">진행 순서(안)</h3>
    <ol class="timeline">${LECTURE_FLOW.map(([t, w]) => `<li><b>${esc(t)}</b>${esc(w)}</li>`).join("")}</ol>`,
    facts: `<dl class="facts"><dt>장소</dt><dd>${esc(l.place || VENUE)}</dd><dt>강사</dt><dd>${lecturerHtml(l.n)}</dd><dt>준비물</dt><dd>${esc(LECTURE_BRING)}</dd><dt>자료</dt><dd>${linkHtml(l.n) || (st === "past" ? "강의 자료와 다시보기는 공지로 안내해요. 다시보기는 출석으로 인정되지 않아요." : "강의가 끝나면 자료와 다시보기를 공지로 안내해요.")}</dd></dl>`,
    survey: a && !S.mySurveys.includes(l.n) ? '<button class="btn block" type="button" id="surveyBtn" style="margin-top:14px">만족도 조사 참여 (1분)</button>' : a ? '<p class="small muted" style="margin:14px 0 0">만족도 조사에 응답해 주셔서 고마워요.</p>' : ""
  };
}
function lectureSheet(n) {
  const l = S.lectures.find(x => x.n === n); if (!l) return;
  const p = lectureParts(l);
  sheet(`${p.head}
    ${p.flow}
    ${p.facts}
    ${p.survey}`, null, { kind: "lec", id: n });
  const sb = $("#surveyBtn"); if (sb) sb.onclick = () => { closeSheet(); surveySheet(l.n); };
}
// 넓은 화면의 상세 칸에 보여 줄 강의: 직접 고른 강의, 없으면 오늘·다음 강의
const shownLecture = () => S.lectures.find(l => l.n === chosen("lec")) || todayLecture() || nextLecture() || S.lectures[0];
function lecturePane(l) {
  const p = lectureParts(l);
  return `${p.head}<div class="detail-cols"><div>${p.flow}</div><div>${p.facts}${p.survey}</div></div>`;
}
// 강의 안내 열기: 중간·넓은 화면의 참가자 화면에서는 과정 탭의 상세 칸, 그 밖에는 창
function openLecture(n) {
  if (!wide() || S.role !== "p" || !S.profile) return lectureSheet(n);
  pickDetail("lec", n);
  if (S.tab.p === "sched" && schedSub() === "basic") return redraw("#detailPane");
  S.schedSub = "basic";
  if (S.tab.p === "sched") render(); else go("sched");
  focusPane();
}
// 목록·상세 2분할 틀. 왼쪽 목록 카드와 오른쪽 상세 칸을 나란히 둔다 (자리 배치는 css/layout.css)
// 상세 칸은 길면 그 안에서 밀기 때문에, 안쪽 칸(#detailPane)이 초점을 받아 화살표 키로 밀 수 있게 한다
const paneBox = (label, detail, cls = "") => `<section class="card pane-detail${cls}"><div class="pane-scroll" id="detailPane" tabindex="0" role="region" aria-label="${label}">${detail}</div></section>`;
const split = (kind, listCard, label, detail, cls) => `<div class="split" data-split="${kind}">${listCard}${paneBox(label, detail, cls)}</div>`;
// 강의 자료·다시보기 링크(운영진 등록). https 주소만, 새 창으로 열림
function linkHtml(n) {
  const k = (S.links || {})[n]; if (!k || (!k.material && !k.replay)) return "";
  const a = (u, t) => /^https:\/\//.test(u) ? `<a href="${esc(u)}" target="_blank" rel="noopener noreferrer">${t}</a>` : "";
  return [a(k.material, "강의 자료 열기"), a(k.replay, "다시보기 열기")].filter(Boolean).join(" · ") + (k.replay ? '<br><span class="small muted">다시보기는 출석으로 인정되지 않아요.</span>' : "");
}
// 출석했지만 아직 응답하지 않은 강의(가장 최근 것)
const pendingSurvey = () => myAttended().filter(n => !S.mySurveys.includes(n)).sort((x, y) => y - x)[0];
// 2.1.0 강사 소개(운영진이 강사 게시 동의를 받은 뒤 입력). 없으면 '섭외 중' 안내
function lecturerHtml(n) {
  const x = (S.lecturers || {})[n];
  if (!x?.name) return esc(LECTURER_NOTE);
  return `<span data-noi18n><b>${esc(x.name)}</b>${x.bio ? `<br><span class="small muted">${esc(x.bio)}</span>` : ""}</span>${x.photo ? `<br><img src="${esc(x.photo)}" alt="${esc(x.name)} 사진" loading="lazy" referrerpolicy="no-referrer" style="max-width:120px;border-radius:10px;margin-top:6px">` : ""}`;
}
function surveySheet(n) {
  const l = S.lectures.find(x => x.n === n); if (!l) return;
  sheet(`<div class="eyebrow">${n}강 만족도 조사</div><h2>${esc(l.title)}</h2><p class="small muted" style="margin:0 0 12px">5문항, 1분이면 끝나요. 응답은 이름 없이 통계로만 쓰여요.</p>
    <form class="form survey" id="svForm">${SURVEY_QUESTIONS.map((q, i) => `<fieldset class="sv"><legend>${i + 1}. ${esc(q)}</legend><div class="sv-scale">${SURVEY_SCALE.map((t, v) => `<label><input type="radio" name="q${i}" value="${v + 1}" required><span class="num">${v + 1}</span><small>${esc(t)}</small></label>`).join("")}</div></fieldset>`).join("")}
    <p class="err" id="svErr" role="alert" hidden></p><button class="btn" type="submit">응답 보내기</button></form>`);
  $("#svForm").onsubmit = async e => {
    e.preventDefault();
    const a = SURVEY_QUESTIONS.map((_, i) => Number((e.target.querySelector(`input[name=q${i}]:checked`) || {}).value || 0));
    const er = $("#svErr");
    if (a.some(v => !v)) { er.textContent = "모든 문항에 답해 주세요."; er.hidden = false; return; }
    const btn = e.target.querySelector("button[type=submit]"); btn.disabled = true;
    try { await B.submitSurvey(n, a); closeSheet(); toast("응답을 보냈어요. 고마워요"); }
    catch (err) { btn.disabled = false; er.textContent = err.code === "permission-denied" ? "이미 응답했거나 출석 기록이 없어 보낼 수 없어요." : "보내지 못했어요. 연결을 확인해 주세요."; er.hidden = false; }
  };
}
// 목록에 보여 줄 글의 앞부분 (글자 단위로 자른다. 화면 규칙으로 자르면 글자 크기를 키웠을 때 잘려 보인다)
const preview = (text, max = 60) => { const c = [...String(text || "").replace(/\s+/g, " ").trim()]; return c.length > max ? c.slice(0, max).join("") + "…" : c.join(""); };
// 이름 일부 가림: 김하늘 → 김*늘, 김하 → 김*
const maskName = n => { const c = [...String(n || "").trim()]; return c.length <= 1 ? c.join("") + "*" : c.length === 2 ? c[0] + "*" : c[0] + "*".repeat(c.length - 2) + c[c.length - 1]; };
// 운영진: 강의별 온라인 확인 코드
function codeArea(n) {
  const c = (S.onlineCodes || {})[n];
  if (S.onlineCodesError) return '<p class="err" role="status">코드를 불러오지 못했어요.</p>';
  return c ? `<div class="code-big num" aria-label="확인 코드 ${esc(c.split("").join(" "))}">${esc(c)}</div><div class="row wrap" style="gap:8px;justify-content:center"><button class="btn ghost mini" type="button" id="codeNew">새 코드</button><button class="btn ghost mini" type="button" id="codeOff">코드 끄기</button></div>`
    : '<button class="btn block" type="button" id="codeNew">확인 코드 만들기</button>';
}
function bindCodeArea() {
  const n = S.scanLecture;
  const make = $("#codeNew"), off = $("#codeOff");
  if (make) make.onclick = async () => {
    const buf = new Uint32Array(1); crypto.getRandomValues(buf);
    const code = String(buf[0] % 10000).padStart(4, "0");
    try { await B.setOnlineCode(n, code); toast(`${n}강 확인 코드를 만들었어요`); } catch { toast("코드를 만들지 못했어요"); }
  };
  if (off) off.onclick = async () => {
    if (!(await confirmSheet("확인 코드를 끌까요?", "코드 없이 버튼만 눌러도 온라인 출석이 인정돼요.", "끄기"))) return;
    try { await B.setOnlineCode(n, null); toast("확인 코드를 껐어요"); } catch { toast("끄지 못했어요"); }
  };
}
// 참가자: 확인 코드 입력 창
function askOnlineCode(n) {
  return new Promise(resolve => {
    let done = false;
    const finish = v => { if (done) return; done = true; closeSheet(); resolve(v); };
    sheet(`<h2>${n}강 확인 코드</h2><p class="small muted" style="margin:0 0 12px">운영진이 중계 화면에 띄운 4자리 숫자를 입력해 주세요.</p>
      <form class="form" id="codeForm"><input class="code-input" id="codeIn" inputmode="numeric" pattern="[0-9]{4}" maxlength="4" autocomplete="one-time-code" aria-label="확인 코드 4자리" required><p class="err" id="codeErr" role="alert" hidden></p><button class="btn" type="submit">출석하기</button></form>`, () => finish(null));
    $("#codeForm").onsubmit = e => { e.preventDefault(); const v = $("#codeIn").value.trim(); if (!/^\d{4}$/.test(v)) { const er = $("#codeErr"); er.textContent = "숫자 4자리를 입력해 주세요."; er.hidden = false; return; } finish(v); };
  });
}

// '나' 화면의 묶음 (넓은 화면의 왼쪽 메뉴 순서)
const ME_SECTIONS = [["profile", "내 정보"], ["cert", "수료증"], ["settings", "설정"], ["legal", "개인정보와 약관"], ["archive", "청년아카이브"], ["app", "앱 정보"], ["account", "계정"]];
const VIEWS = {
  home() {
    const att = myAttended(), c = att.length, need = Math.max(0, PASS_COUNT - c), rem = remainingFor(att);
    const active = onlineLecture();
    const today = todayLecture();
    const tl = active || (today && lectureWindow(today).closesAt >= Date.now() ? today : null);
    const l = tl || nextLecture();
    const online = S.profile.mode === "online";
    const done = l && att.includes(l.n);
    const items = homeItems();
    const reach = c + rem >= PASS_COUNT;
    const unreadReply = S.myQs.some(q => q.answer && !S.reads.has("q_" + q.id));
    const passPill = c >= PASS_COUNT ? `<span class="pill p-ok">${ic("check")}수료 요건 충족</span>` : reach ? `<span class="pill p-warn">${need}강 더 필요</span>` : '<span class="pill p-bad">이번 기수 수료 어려움</span>';
    const survey = pendingSurvey();
    const hero = `
    <section class="card hero has-coin">${coin()}
      ${l ? `<div class="eyebrow">${l.date === todayStr() ? "오늘" : active ? "출석 가능" : "다음 강의"} · 기본과정 ${l.n}강${l.tag ? " · " + l.tag : ""}</div>${lectureCard(l)}
      ${S.lecturers?.[l.n]?.name ? `<p class="course-lecturer">강사 <b data-noi18n>${esc(S.lecturers[l.n].name)}</b></p>` : ""}
      <p class="course-mode">${online ? "온라인 참여" : "현장 참여"} · ${done ? "출석 완료" : tl ? "출석 기록 없음" : "출석 예정"}</p>
      <div class="row wrap home-course-actions">${online
        ? `<button class="btn" id="homeOnline" ${done || !active || S.onlineSending ? "disabled" : ""}>${done ? "출석 완료" : active ? "온라인 출석" : l.schedule ? "온라인 출석 대기" : "출석 일정 확인 중"}</button>`
        : '<button class="btn" data-go="att">QR 수강증</button>'}
        <button class="btn ghost" data-lec="${l.n}">강의 안내</button></div>
      <p id="onlineStatus" class="small" role="status" ${S.onlineStatus ? "" : "hidden"}>${esc(S.onlineStatus || "")}</p>`
        : `<div class="eyebrow">기본과정 종료</div><h2>${esc(S.profile.name)}님, 수고 많으셨어요</h2><p>${c >= PASS_COUNT ? "수료증은 '나' 탭에서 볼 수 있어요." : "다음 기수에서 다시 만나요."}</p>`}
    </section>`;
    const progress = `
    <section class="card home-progress${survey ? "" : " solo"}">
      ${cardH("수료까지", passPill)}
      ${wide() ? `<div class="progress-ring"><div class="ring" role="img" aria-label="${LECTURES.length}강 중 ${c}강 출석" style="--p:${Math.round(c / LECTURES.length * 100)}"><b>${c}/${LECTURES.length}</b></div><p class="small muted" style="margin:0">${need ? `수료까지 출석 ${need}회 더` : "수료 출석을 채웠어요"}<br>다시보기는 출석이 아니에요</p></div>`
        : `<div class="progress-line"><div class="bar"><i style="width:${c / LECTURES.length * 100}%"></i></div><b>${c}<span class="small muted"> / ${LECTURES.length}강</span></b></div>`}
      <p class="small muted" style="margin:8px 0 0">${LECTURES.length}강 중 ${PASS_COUNT}강 이상 출석하면 수료예요. 남은 강의 ${rem}회${c < PASS_COUNT && reach && rem === need ? " · 남은 강의를 모두 들어야 해요" : ""}.</p>
    </section>`;
    const surveyCard = `
    ${survey ? `<section class="card home-survey">${cardH(`${survey}강 만족도 조사`, '<span class="pill p-warn">1분</span>')}<p class="small muted" style="margin:0 0 10px">들은 강의는 어땠나요? 다음 강의를 다듬는 데 쓰여요.</p><button class="btn ghost block" type="button" id="homeSurvey">응답하기</button></section>` : ""}`;
    const quick = `
    <nav class="quick" aria-label="바로가기">
      <button type="button" data-quick="att">${ic("qr")}수강증</button>
      <button type="button" data-quick="sched">${ic("cal")}전체 일정</button>
      <button type="button" data-quick="ai"><span class="${unreadReply ? "badge" : ""}">${ic("chat")}</span>문의</button>
      <button type="button" data-quick="me">${ic("cert")}수료증</button>
    </nav>`;
    const news = `
    <section class="card news">
      ${cardH("새 소식", '<button class="more" type="button" id="allNoti">알림함' + ic("chev") + "</button>")}
      ${items.length ? `<div class="list">${items.map((item, i) => `<button type="button" class="li" data-home-inbox="${i}"><div class="dot">${ic(item.type === "공지" ? "send" : item.type === "출석" ? "check" : "chat", 16)}</div><div class="body"><div class="small k"><span data-noi18n>${esc(item.title)}</span>${S.reads.has(item.key) ? "" : '<span class="unread" aria-label="읽지 않음"></span>'}</div><div class="small muted">${item.type} · ${fmtTime(item.at)}</div></div>${chev()}</button>`).join("")}</div>` : empty("bell", "아직 소식이 없어요", "새 공지나 답변이 오면 여기와 종 모양에 표시돼요.")}
    </section>`;
    const rest = `
    ${S.profile.privacyVersion !== APP.privacyVersion || S.profile.termsVersion !== APP.termsVersion ? `<section class="card">${cardH("처리방침·약관이 바뀌었어요", '<span class="pill p-warn">확인 필요</span>')}<p class="small muted" style="margin:0 0 10px">바뀐 내용을 확인해 주세요. 동의하지 않으면 '나' 탭에서 탈퇴할 수 있어요.</p><div class="row wrap" style="gap:8px"><button class="btn ghost mini" id="vPv">처리방침</button><button class="btn ghost mini" id="vTm">이용약관</button><button class="btn mini" id="vOk">확인했어요</button></div></section>` : ""}
    ${deepCard()}`;
    // 사회적 대화(승인·인증된 자문위원만): 지금 단계와 할 일을 홈에서 바로 보이게
    const dlgHome = amMember() ? `
    <section class="card home-dlg">${cardH("사회적 대화", phasePill())}
      <p class="small muted" style="margin:0 0 10px">${{ setup: "운영진이 토론 주제를 준비하고 있어요.", voting: `선택 주제 투표가 열렸어요. ${DIALOGUE.pick}개까지 골라 주세요.`, closed: "투표가 끝났어요. 내 테이블을 확인해 주세요.", discussion: `테이블별로 ${DIALOGUE.minutes}분 토론 중이에요. 의견 쪽지도 보낼 수 있어요.`, done: "토론이 끝났어요. 정리 결과와 만족도 조사를 볼 수 있어요." }[S.dlg.phase] || "운영진이 토론 주제를 준비하고 있어요."}</p>
      <button class="btn${S.dlg.phase === "voting" ? "" : " ghost"} block" type="button" data-go="dlg">${S.dlg.phase === "voting" ? "투표하러 가기" : "대화 탭 열기"}</button>
    </section>` : "";
    // 좁은·중간 화면은 1.9.0과 같은 순서. 넓은 화면은 3열: 오늘 강의(2칸) | 수료까지, 그 아래 왼쪽 묶음(2칸) | 새 소식(오른쪽 세로 칸)
    if (!xwide()) return hero + progress + surveyCard + dlgHome + quick + news + rest;
    return `${hero}${progress}<div class="home-main">${dlgHome}${surveyCard}${quick}${rest}</div>${news}`;
  },
  sched() {
    const att = myAttended();
    const sub = schedSub();
    const two = wide() && sub === "basic", cur = two ? shownLecture() : null;
    const basic = `<section class="card${two ? " pane-list" : ""}">
      ${cardH(`기본과정 ${LECTURES.length}강`, '<span class="small muted">한국 시간 기준</span>')}
      <p class="lead">${esc(VENUE)} · 강의를 누르면 진행 순서와 준비물을 볼 수 있어요.</p>
      <div class="list">${S.lectures.map(l => {
        const st = lectureState(l), a = att.includes(l.n);
        const pill = a ? `<span class="pill p-ok">${ic("check")}출석</span>` : st === "past" ? '<span class="pill p-bad">결석</span>' : st === "today" ? '<span class="pill p-warn">오늘</span>' : '<span class="pill p-mute">예정</span>';
        return `<button type="button" class="li" data-lec="${l.n}"${cur && cur.n === l.n ? ' aria-current="true"' : ""}><div class="dot ${a ? "done" : st === "today" ? "now" : ""}">${l.n}강</div><div class="body"><div class="k">${esc(l.title)}</div><div class="small muted">${fmtDate(l.date)} ${l.start}~${l.end}${localTimeNote(l)}${l.tag ? " · " + l.tag : ""}</div><div style="margin-top:6px">${pill}</div></div>${chev()}</button>`;
      }).join("")}</div>
      <p class="small muted" style="margin:12px 0 0">결석한 강의는 다시보기로 복습할 수 있지만 출석으로 인정되지는 않아요.</p>
    </section>`;
    return `
    <div class="subseg" role="group" aria-label="과정 구분">${[["basic", `기본과정 ${LECTURES.length}강`], ...(FEATURES.deep ? [["deep", "심화과정"]] : [])].map(([k, l]) => `<button type="button" data-ssub="${k}" aria-pressed="${sub === k}">${l}</button>`).join("")}</div>
    ${sub === "basic" ? (two ? split("lec", basic, "강의 안내", cur ? lecturePane(cur) : "") : basic) : `<section class="card">
      ${cardH(esc(DEEP.title), `<span class="pill p-gold">정원 ${DEEP.cap}명 · ${DEEP.teams}팀</span>`)}
      <p class="lead">${esc(DEEP.dates)}</p>
      <ol class="timeline${wide() ? " days" : ""}">${DEEP.days.map(d => `<li><b>${esc(d.d)}</b><ul class="small muted" style="margin:4px 0 0;padding-left:1.1em">${d.items.map(i => `<li style="padding:0;list-style:disc">${esc(i)}</li>`).join("")}</ul></li>`).join("")}</ol>
    </section>
    ${deepCard()}`}`;
  },
  att() {
    const tl = onlineLecture() || todayLecture(), att = myAttended(), p = S.profile;
    const done = tl && att.includes(tl.n);
    const open = onlineOpen(tl);
    return `
    <section class="card att-pass" style="text-align:center">
      <div class="eyebrow">${tl ? `${tl.n}강 현장 출석 · 개인 QR` : "개인 QR 수강증"}</div>
      <h2 style="margin:6px 0 2px"><span data-noi18n>${esc(p.name)}</span></h2>
      <div class="small muted">수강번호 ${esc(p.no)}</div>
      <div class="qr qr-pass" role="img" aria-label="출석용 QR 수강증">${qrSvg("PSB1:" + S.user.uid)}</div>
      <button class="btn ghost mini" id="copyEnrollmentNo" type="button">수강번호 복사</button>
      <p class="small muted" style="margin:12px 0">입구에서 운영진에게 이 QR을 보여 주세요. 찍는 순간 출석이 기록돼요. 화면을 밝게 하면 더 잘 찍혀요. 인터넷이 없어도 QR은 보여요.</p>
      ${done ? `<span class="pill p-ok" style="font-size:.85rem;padding:6px 12px">${ic("check")}오늘 출석 완료</span>` : ""}
    </section>
    <section class="card att-stamps">
      ${cardH("출석 도장", `<span class="pill ${att.length >= PASS_COUNT ? "p-ok" : "p-mute"} num">${att.length} / ${LECTURES.length}</span>`)}
      <div class="stamps-wrap"><div class="stamps">${S.lectures.map(l => { const a = att.includes(l.n), st = lectureState(l); return `<div class="stamp ${a ? "done" : st === "today" ? "now" : st === "past" ? "miss" : ""}" role="img" aria-label="${l.n}강 ${a ? "출석" : st === "past" ? "결석" : st === "today" ? "오늘" : "예정"}">${a ? '<img src="img/symbol.png" alt="">' : l.n}<small>${fmtDate(l.date).replace(/^\d+\. /, "").replace(/\(.\)$/, "")}</small></div>`; }).join("")}</div></div>
      <p class="small muted" style="margin:0">${att.length >= PASS_COUNT ? "수료 요건을 채웠어요." : `수료까지 ${PASS_COUNT - att.length}강 남았어요.`}</p>
      <button class="btn ghost block" style="margin-top:12px" id="attendanceHelp" type="button">출석 문의하기</button>
    </section>
    <section class="card att-online">
      <h2>온라인으로 듣는 경우</h2>
      <p class="small muted" style="margin:0 0 10px">강의 당일 ${tl ? `시작(${tl.start}) 30분 전부터 종료 1시간 뒤까지` : "시작 30분 전부터"} 아래 버튼을 누르면 온라인 출석이 기록돼요. 운영진이 중계 화면에 확인 코드를 띄우면 그 4자리를 함께 입력해요.</p>
      <button class="btn ghost block" id="onlineBtn" ${done || !open || S.onlineSending ? "disabled" : ""}>${done ? "출석 완료" : open ? "온라인 출석하기" : tl && !tl.schedule ? "출석 일정 확인 중" : "강의 시간에 열려요"}</button>
      <p id="onlineStatus" class="small" role="status" ${S.onlineStatus ? "" : "hidden"}>${esc(S.onlineStatus || "")}</p>
    </section>`;
  },
  ai() {
    if (!S.chat.length) S.chat.push({ who: "ai", text: `안녕하세요, ${S.profile.name}님. 수료, 일정, 출석, 심화과정처럼 궁금한 것을 물어보세요. 공식 안내 범위 안에서 답하고, 답이 없으면 운영진에게 바로 전달해 드려요.` });
    const notices = visibleNotices().slice(0, S.newsLimit || 5);
    const two = wide(), cur = two ? visibleNotices().find(n => n.id === chosen("notice")) : null;
    const news = `<section class="card news${two ? " pane-list" : ""}">
      ${cardH("공지", `<span class="small muted">${visibleNotices().length}건</span>`)}
      ${S.noticesError ? '<p class="err" role="status">공지를 불러오지 못했어요. 연결을 확인해 주세요.</p>' : ""}
      ${notices.length ? `<div class="list">${notices.map(n => { const it = noticeItem(n); return `<button type="button" class="li" data-notice="${esc(n.id)}"${cur && cur.id === n.id ? ' aria-current="true"' : ""}><div class="dot">${ic("send", 16)}</div><div class="body"><div class="k small"><span data-noi18n>${esc(n.title)}</span>${S.reads.has(it.key) ? "" : '<span class="unread" aria-label="읽지 않음"></span>'}</div><div class="small muted">${fmtTime(n.at)}</div></div>${chev()}</button>`; }).join("")}</div>${visibleNotices().length > notices.length ? '<button class="btn ghost block" style="margin-top:10px" id="moreNews">공지 더 보기</button>' : ""}` : empty("send", "아직 공지가 없어요", "새 공지가 오면 종 모양에 점이 생겨요.")}
    </section>`;
    return `
    ${two ? split("notice", news, "공지 내용", cur ? noticeBody(noticeItem(cur)) : empty("send", "공지를 골라 주세요", "왼쪽 목록에서 공지를 누르면 여기에 내용이 보여요.")) : news}
    <section class="card helper-card">
      ${cardH("무엇이 궁금하세요?", '<span class="small muted">공식 안내 기반 · 무료</span>')}
      <div class="chips scroll" style="margin:0 0 10px">${FAQ_CHIPS.map(q => `<button class="chip" data-q="${esc(q)}">${esc(q)}</button>`).join("")}</div>
      <div class="chat" id="chat">${S.chat.map((m, k) => `<div class="msg ${m.who}" ${m.who === "me" ? "data-noi18n" : ""} ${k < S.chat.length - 1 ? 'style="animation:none"' : ""}>${esc(m.text)}${m.src ? `<small>근거: ${esc(m.src)}</small>` : ""}${m.ask ? `<div style="margin-top:8px"><button class="btn mini" data-askq="${k}">운영진에게 물어보기</button></div>` : ""}</div>`).join("")}</div>
      <form class="composer" id="chatForm" style="margin-top:12px"><input id="chatIn" maxlength="300" placeholder="예: 수료 기준이 뭐예요?" autocomplete="off" aria-label="질문"><button class="btn" type="submit" aria-label="질문 보내기">${ic("search")}</button></form>
    </section>
    <section class="card inquiry-card">
      <h2>운영진에게 직접 문의</h2>
      <p class="small muted" style="margin:0 0 10px">위에서 답을 찾지 못했다면 적어 주세요. 답변이 오면 알림함과 아래 '내 문의'에 보여요.</p>
      <form class="form" id="helpForm">
        <label class="f">문의 내용<textarea id="helpText" rows="3" maxlength="500" required placeholder="예: 2강 온라인 출석 내역을 확인해 주세요.">${esc(S.helpDraft)}</textarea></label>
        <p class="small muted">문의는 본인과 운영진만 볼 수 있어요. 비밀번호나 주민등록번호는 적지 마세요.</p>
        <p class="err" id="helpError" role="alert" hidden></p>
        <button class="btn" type="submit" ${S.helpSending ? "disabled" : ""}>${S.helpSending ? "보내는 중…" : "문의 보내기"}</button>
      </form>
    </section>
    <section class="card inquiry-card">
      ${cardH("내 문의", `<span class="small muted">${S.myQs.length}건</span>`)}
      ${S.myQuestionsError ? '<p class="err" role="status">문의 내역을 불러오지 못했어요. 연결을 확인한 뒤 앱을 다시 열어 주세요.</p>' : ""}
      <div class="list">${S.myQs.map(q => `<article class="li" id="reply-${esc(q.id)}" tabindex="-1"><div class="body"><div class="row between"><span class="small muted">${fmtTime(q.at)}</span><span class="pill ${q.answer ? "p-ok" : "p-mute"}">${q.answer ? "답변 완료" : "답변 대기"}</span></div><div class="inquiry-text" data-noi18n>${esc(q.text)}</div>${inquiryReply(q)}</div></article>`).join("") || empty("chat", "보낸 문의가 없어요", "보낸 문의와 운영진 답변이 여기에 쌓여요.")}</div>
    </section>`;
  },
  me() {
    const p = S.profile, att = myAttended(), ok = att.length >= PASS_COUNT, issued = ok && courseEnded();
    const facts = [["이메일", p.email || S.user.email], ["민주평통", `${affiliationLabel(p)} · ${memberLabel(p)}`], ["거주 지역", p.region], ["소속", p.org], ["연락처", p.phone], ["참여", p.mode === "online" ? "온라인" : "부산 현장"], ["선택 동의", `연락처·소속 ${p.optionalConsent ? "동의" : "미동의"} · 사진 ${p.photoConsent ? "동의" : "미동의"}`]].filter(([, v]) => v);
    const body = `
    <section class="card" data-sec="profile">
      <div class="profile-head"><span class="avatar" aria-hidden="true" data-noi18n>${esc(String(p.name || "?").slice(0, 1))}</span><div style="min-width:0;flex:1"><h2 style="margin:0"><span data-noi18n>${esc(p.name)}</span></h2><div class="small muted">${esc(p.no)} · ${p.mode === "online" ? "온라인" : "현장"}</div></div></div>
      <dl class="kv-tidy">${facts.map(([k, v]) => `<dt>${k}</dt><dd>${esc(v)}</dd>`).join("")}</dl>
      <button class="btn ghost block" style="margin-top:14px" id="editBtn">정보 수정 · 동의 변경</button>
    </section>
    <section class="card" data-sec="cert">
      ${cardH("수료증", issued ? '<span class="pill p-ok">발급 완료</span>' : ok ? '<span class="pill p-ok">발급 예정</span>' : '<span class="pill p-mute">미리보기</span>')}
      <p class="small muted" style="margin:0 0 12px">${issued ? "인쇄하거나 PDF로 저장할 수 있어요." : ok ? `수료식(${fmtDate(lastCourseLecture().date)}) 날 자동으로 발급돼요.` : `${PASS_COUNT}강 이상 출석하면 이 수료증이 발급돼요.`}</p>
      ${certHtml(p, !issued)}
      ${issued && S.myCert ? `<div class="verify-box"><div class="small"><b>진위 확인</b><br><span class="muted">아래 주소에서 발급 여부를 확인할 수 있어요.</span><br><span class="muted" style="overflow-wrap:anywhere">${esc(APP.verifyUrl + p.no)}</span></div></div>` : ""}
      ${issued ? '<button class="btn gold block" style="margin-top:12px" id="printBtn">수료증 인쇄 · PDF 저장</button>' : ""}
    </section>
    <section class="card" data-sec="settings">
      <h2>설정</h2>
      <div class="list settings">
        ${S.pushSupport && S.pushSupport !== "none" ? `<div class="li"><div class="body"><div class="k">휴대폰 알림</div><div class="small muted">${S.pushSupport === "denied" ? "브라우저 설정에서 이 사이트 알림이 막혀 있어요" : "새 공지·문의 답변·가입 결과를 알려 드려요(최대 30분쯤 늦을 수 있어요)"}</div></div><label class="toggle" aria-label="휴대폰 알림"><input type="checkbox" id="pushT" ${S.pushOn ? "checked" : ""} ${S.pushSupport === "denied" ? "disabled" : ""}><span></span></label></div>` : ""}
        ${remindersAvailable() ? `<div class="li"><div class="body"><div class="k">강의 알림</div><div class="small muted">강의 전날 저녁 7시와 시작 1시간 전</div></div><label class="toggle" aria-label="강의 알림"><input type="checkbox" id="remT" ${LS.get("remind", false) ? "checked" : ""}><span></span></label></div>` : ""}
        <button type="button" class="li" id="relBtn" style="border:0;background:none;text-align:left;font:inherit;color:inherit;width:100%"><div class="body"><div class="k">새 소식 · ${esc(RELEASE.version)}</div><div class="small muted">이번 업데이트에서 바뀐 점</div></div>${chev()}</button>
        <div class="li"><div class="body"><div class="k">큰 글씨</div><div class="small muted">글자를 키워 읽기 편하게</div></div><label class="toggle" aria-label="큰 글씨"><input type="checkbox" id="lgT" ${LS.get("large", false) ? "checked" : ""}><span></span></label></div>
        <div class="li"><div class="body"><div class="k">화면 테마</div></div><div class="chips">${[["system", "자동"], ["light", "밝게"], ["dark", "어둡게"]].map(([k, l]) => `<button class="chip" data-theme-set="${k}" aria-pressed="${LS.get("theme", "system") === k}">${l}</button>`).join("")}</div></div>
        <div class="li"><div class="body"><div class="k">언어 · Language</div></div>${langChips()}</div>
      </div>
    </section>
    <section class="card" data-sec="legal">
      <h2>개인정보와 약관</h2>
      <div class="link-list">
        <button type="button" id="pvBtn2"><b>개인정보 처리방침</b>${ic("chev")}</button>
        <button type="button" id="tmBtn2">이용약관${ic("chev")}</button>
        <button type="button" id="pmBtn2">앱 접근권한${ic("chev")}</button>
        <button type="button" id="dlBtn">내 정보 내려받기${ic("chev")}</button>
      </div>
    </section>
    ${archiveCard()}
    <section class="card" data-sec="app">
      ${isNative ? "" : `<h2>휴대폰 앱으로 시험하기</h2>
      <p class="small muted" style="margin:0 0 8px">안드로이드는 아래 파일을 받아 설치하면 돼요. 아이폰은 운영진이 TestFlight로 초대해 드려요.</p>
      <div class="row" style="gap:8px;flex-wrap:wrap"><a class="btn mini" href="${esc(APP.androidApk)}" target="_blank" rel="noopener">안드로이드 APK 받기</a><a class="btn ghost mini" href="${esc(APP.testGuide)}" target="_blank" rel="noopener">설치 방법</a></div>
      <hr style="border:0;border-top:1px solid var(--line, #e5e7eb);margin:14px 0">`}
      <h2>앱 정보</h2>
      <dl class="kv-tidy"><dt>버전</dt><dd>${esc(APP.version)}${isNative ? " (앱)" : " (웹)"}${B.mode === "demo" ? " · 체험 모드" : ""}</dd><dt>주관</dt><dd>${esc(APP.org)}</dd><dt>운영 협력</dt><dd>${esc(APP.partner)}</dd><dt>계정 ID</dt><dd><code style="font-size:.75rem">${esc(S.user.uid)}</code> <button class="btn ghost mini" id="cpUid">복사</button></dd></dl>
    </section>
    <section class="card" data-sec="account">
      <h2>계정</h2>
      <div class="link-list">
        <button type="button" id="outBtn">로그아웃${ic("chev")}</button>
        <button type="button" id="delBtn" class="danger">회원 탈퇴${ic("chev")}</button>
      </div>
    </section>`;
    // 넓은 화면: 왼쪽 묶음 메뉴 + 오른쪽 내용 (메뉴를 누르면 그 묶음으로 간다)
    if (!xwide()) return body;
    return `<nav class="card side-menu" aria-label="내 정보 묶음">${ME_SECTIONS.map(([k, l], i) => `<button type="button" data-jump="${k}"${i ? "" : ' aria-current="true"'}>${l}</button>`).join("")}</nav><div class="side-body">${body}</div>`;
  },

  /* ───────── 운영진 화면 ───────── */
  dash() {
    const st = stats(), l = todayLecture() || nextLecture() || lastCourseLecture();
    const lc = S.allAtt.filter(a => a.lecture === l.n);
    const verify = S.users.filter(isPendingMember).length;
    const openQs = S.questions.filter(q => !q.answer).length;
    const deepNew = S.deepApps.filter(a => a.status === "submitted").length;
    const late = overdueQuestions(S.questions).length;
    const daysLeft = Math.ceil((Date.parse(RETENTION_UNTIL + "T00:00:00+09:00") - Date.now()) / 86400000), purge = purgeNotice(daysLeft);
    const todos = [
      ["가입 승인 대기", S.pendingApprovals.length, "people", "approvals", "신청서를 확인하고 승인·보류·반려해요"],
      ["답변 대기 문의", openQs, "noti", "", late ? `${late}건은 ${QUESTION_OVERDUE_H}시간이 넘었어요. 먼저 답해 주세요` : "참가자 문의에 답해요"],
      ...(S.dlg.phase === "done" ? [["사회적 대화 결과보고서", 1, "course", "dlg", "토론이 끝났어요. 결과보고서 초안을 만들어 검토해요"]] : []),
      ...(purge.show ? [[purge.label, 1, "course", "staffs", purge.hint]] : []),
      ["자문위원 인증 대기", verify, "people", "verify", "명단과 대조해 인증해요"],
      ["심화 지원서 검토", deepNew, "course", "deep", `정원 ${DEEP.cap}명 선발`],
      ["수료 위험 참가자", st.risk.length, "risk", "", "남은 강의를 모두 들어야 수료해요"]
    ];
    const maxAtt = Math.max(1, st.n);
    const wk = weeklySummary({ users: S.users, pending: S.pendingApprovals, attendance: S.allAtt, questions: S.questions, errors: S.errors });
    return `
    <section class="card hero has-coin">${coin()}
      <div class="eyebrow">운영 현황 · ${fmtDate(todayStr())}</div>
      <h2>${todayLecture() ? `기본과정 ${l.n}강 진행일` : nextLecture() ? `다음 강의 ${l.n}강 · ${fmtDate(l.date)}` : "기본과정 종료"}</h2>
      <p>${l.n}강 출석 <b class="num" data-count="${lc.length}">${lc.length}</b>명 (현장 ${lc.filter(a => a.method !== "online").length} · 온라인 ${lc.filter(a => a.method === "online").length})</p>
    </section>
    <section class="card dash-todo">
      ${cardH("처리할 일", `<span class="pill ${todos.some(t => t[1]) ? "p-warn" : "p-ok"}">${todos.reduce((a, t) => a + t[1], 0)}건</span>`)}
      <div class="list todo">${todos.map(([label, n, go, subKey, hint]) => `<button type="button" class="li" data-todo="${go}" data-todo-sub="${subKey}"><span class="n ${n ? "hot" : "zero"}">${n}</span><div class="body"><div class="k">${label}</div><div class="small muted">${hint}</div></div>${chev()}</button>`).join("")}</div>
    </section>
    <section class="card dash-week">
      ${cardH("이번 주 운영 요약", '<span class="small muted">최근 7일 · 숫자만</span>')}
      <div class="grid2">
        <div class="stat"><b>${wk.signups}</b><span>새 신청</span></div>
        <div class="stat"><b>${wk.attendance}</b><span>출석 처리</span></div>
        <div class="stat"><b>${wk.asked}</b><span>새 문의 (답변 ${wk.answered})</span></div>
        <div class="stat"><b class="${wk.overdue ? "warn" : ""}">${wk.overdue}</b><span>${QUESTION_OVERDUE_H}시간 넘은 문의</span></div>
      </div>
      <p class="small muted" style="margin:10px 0 0">운영 오류 기록 ${wk.errors}건${wk.errors ? ' <button class="btn ghost mini" type="button" id="errBtn">보기</button>' : ""}. 월요일마다 사무처 주간 보고에 쓰세요.</p>
    </section>
    <section class="card dash-chart">
      ${cardH("강의별 출석", `<span class="small muted">신청 ${st.n}명 기준</span>`)}
      <div class="mini-bars" role="img" aria-label="${S.lectures.map(x => `${x.n}강 ${S.allAtt.filter(a => a.lecture === x.n).length}명`).join(", ")}">${S.lectures.map(x => { const k = S.allAtt.filter(a => a.lecture === x.n).length, stt = lectureState(x); return `<div class="col ${stt === "future" ? "future" : stt === "today" ? "today" : ""}"><b>${stt === "future" ? "-" : k}</b><i style="height:${stt === "future" ? 3 : Math.max(3, k / maxAtt * 88)}px"></i><span>${x.n}강</span></div>`; }).join("")}</div>
    </section>
    <div class="grid2 dash-stats">
      <div class="stat"><b data-count="${st.n}">${st.n}</b><span>기본과정 신청 (${st.regions}개 시·도)</span></div>
      <div class="stat"><b data-count="${st.rate}" data-suf="%">${st.rate}%</b><span>지난 강의 평균 출석률</span></div>
      <div class="stat"><b data-count="${st.passed}">${st.passed}</b><span>수료 요건 충족</span></div>
      <div class="stat"><b data-count="${S.deepApps.length}">${S.deepApps.length}</b><span>심화 지원 / 정원 ${DEEP.cap}</span></div>
    </div>
    <section class="card dash-org">
      ${cardH("소속별 신청", '<span class="small muted">지역회의 기준</span>')}
      <div class="list small">${[...DOMESTIC, ...OVERSEAS, ORG_NONE].map(r => { const us = S.users.filter(u => orgKey(u) === r); return { r, k: us.length, p: us.filter(u => attOf(u.uid).length >= PASS_COUNT).length }; }).filter(x => x.k).sort((a, b) => b.k - a.k).map(x => `<div class="li"><div class="body"><div class="row between"><span>${esc(x.r === ORG_NONE ? x.r : x.r + "지역회의")}</span><span class="num">${x.k}명 · 수료 요건 ${x.p}명</span></div></div></div>`).join("") || empty("users", "아직 신청자가 없어요", "")}</div>
    </section>
    <section class="card dash-export">
      <h2>자료 내보내기</h2>
      <p class="small muted" style="margin:0 0 10px">엑셀에서 바로 열리는 명단과, 숫자가 채워진 결과보고서 초안을 만들어요.</p>
      <div class="row wrap" style="gap:8px"><button class="btn" id="csvBtn">참가자·출결 명단 (CSV)</button><button class="btn ghost" id="reportBtn">결과보고서 초안</button></div>
    </section>${consoleOutCard()}`;
  },
  lec() {
    const sv = S.surveys || [];
    return S.lectures.map(l => {
      const k = (S.links || {})[l.n] || {}, rs = sv.filter(x => x.lecture === l.n), n = rs.length;
      const avg = i => n ? (rs.reduce((t, r) => t + (r.a?.[i] || 0), 0) / n).toFixed(1) : "-";
      const att = S.allAtt.filter(a => a.lecture === l.n).length;
      return `<section class="card">
        ${cardH(`${l.n}강 · ${fmtDate(l.date)}`, `<span class="pill ${lectureState(l) === "past" ? "p-mute" : lectureState(l) === "today" ? "p-warn" : "p-mute"}">${lectureState(l) === "past" ? "종료" : lectureState(l) === "today" ? "오늘" : "예정"}</span>`)}
        <p class="small" style="margin:0 0 10px">${esc(l.title)}${l.place ? ` · ${esc(l.place)}` : ""}</p>
        <details><summary class="small"><b>일정·제목·장소 고치기</b></summary>
          <form class="form" data-schedform="${l.n}" style="margin-top:8px">
            <div class="row wrap" style="gap:8px"><label class="f mini">날짜<input type="date" name="date" value="${esc(l.date)}" required></label><label class="f mini">시작<input type="time" name="start" value="${esc(l.start)}" required></label><label class="f mini">끝<input type="time" name="end" value="${esc(l.end)}" required></label></div>
            <label class="f">제목<input name="title" maxlength="80" value="${esc(l.title)}"></label>
            <label class="f">장소(비우면 기본 장소)<input name="place" maxlength="80" value="${esc(l.place || "")}" placeholder="${esc(VENUE)}"></label>
            <label class="li check-li" style="margin:0"><input type="checkbox" name="notify" checked><div class="body small">바뀐 내용을 참가자 공지로 함께 올리기</div></label>
            <button class="btn ghost" type="submit">일정 저장</button>
          </form>
          <p class="small muted" style="margin:6px 0 0">저장하면 새 버전 없이 모든 앱에 바로 바뀌고, 기기 강의 알림도 앱을 열 때 다시 맞춰져요. 온라인 출석은 시작 30분 전부터 끝난 뒤 1시간까지 열려요.</p>
        </details>
        <details style="margin-top:8px"><summary class="small"><b>강사 소개</b> ${(S.lecturers || {})[l.n]?.name ? `<span class="pill p-ok">${esc(S.lecturers[l.n].name)}</span>` : '<span class="pill p-mute">섭외 중</span>'}</summary>
          <form class="form" data-lecturerform="${l.n}" style="margin-top:8px">
            <label class="f">이름<input name="name" maxlength="40" value="${esc((S.lecturers || {})[l.n]?.name || "")}"></label>
            <label class="f">소개(300자)<textarea name="bio" rows="3" maxlength="300">${esc((S.lecturers || {})[l.n]?.bio || "")}</textarea></label>
            <label class="f">사진 주소(https, 선택)<input name="photo" type="url" inputmode="url" maxlength="480" value="${esc((S.lecturers || {})[l.n]?.photo || "")}"></label>
            <label class="li check-li" style="margin:0"><input type="checkbox" name="consent" required><div class="body small">강사 본인에게 이름·소개·사진 게시 동의를 받았어요</div></label>
            <div class="row wrap" style="gap:8px"><button class="btn ghost" type="submit">강사 소개 저장</button>${(S.lecturers || {})[l.n]?.name ? `<button class="btn ghost danger" type="button" data-lecturer-del="${l.n}">지우기</button>` : ""}</div>
          </form>
        </details>
        <form class="form" data-linkform="${l.n}" style="margin-top:10px">
          <label class="f">강의 자료 링크 (https)<input type="url" name="material" inputmode="url" placeholder="https://" value="${esc(k.material || "")}" maxlength="490"></label>
          <label class="f">다시보기 링크 (https)<input type="url" name="replay" inputmode="url" placeholder="https://" value="${esc(k.replay || "")}" maxlength="490"></label>
          <button class="btn ghost" type="submit">링크 저장</button>
        </form>
        <h3 style="margin:16px 0 6px">만족도 <span class="small muted" style="font-weight:400">응답 ${n}명${att ? ` / 출석 ${att}명` : ""}</span></h3>
        ${n ? `<div class="sv-stats">${SURVEY_QUESTIONS.map((q, i) => `<div class="row between small"><span>${esc(q)}</span><b class="num">${avg(i)}</b></div><div class="bar"><i style="width:${n ? (Number(avg(i)) / 5 * 100) : 0}%"></i></div>`).join("")}</div><p class="small muted" style="margin:8px 0 0">5점 만점 평균. 개인별 응답은 보지 않아요.</p>` : '<p class="small muted" style="margin:0">아직 응답이 없어요. 출석한 참가자에게 강의 상세와 홈에서 조사가 보여요.</p>'}
      </section>`;
    }).join("");
  },
  staffs() {
    const passed = S.users.filter(u => attOf(u.uid).length >= PASS_COUNT), issuedSet = new Set(S.certs || []);
    const notIssued = passed.filter(u => !issuedSet.has(u.no));
    const daysLeft = Math.ceil((Date.parse(RETENTION_UNTIL + "T00:00:00+09:00") - Date.now()) / 86400000);
    const last = (S.purgeLog || [])[0];
    // 중간·넓은 화면: 수료 요건을 채운 참가자를 표로 보여 준다. 넓은 화면은 고른 참가자의 수료증을 오른쪽에 미리 보여 준다.
    const two = wide(), preview = xwide(), cur = preview ? passed.find(u => u.uid === chosen("cert")) : null;
    const ledger = !two ? "" : passed.length ? `
      <div class="table-wrap sticky-table" style="margin-top:12px" tabindex="0" role="region" aria-label="수료증 발급 대장"><table class="pick-table"><caption class="sr-only">수료증 발급 대장</caption>
      <thead><tr><th scope="col">이름</th><th scope="col">수강번호</th><th scope="col" class="r">출석</th><th scope="col">대장</th></tr></thead>
      <tbody id="certList">${[...passed].sort((a, b) => String(a.name).localeCompare(String(b.name), "ko")).map(u => `<tr${cur && cur.uid === u.uid ? ' aria-current="true"' : ""}><th scope="row">${preview ? `<button type="button" class="row-pick" data-cert="${esc(u.uid)}"><span data-noi18n>${esc(u.name)}</span></button>` : `<span data-noi18n>${esc(u.name)}</span>`}</th><td class="num">${esc(u.no)}</td><td class="r num">${attOf(u.uid).length}/${LECTURES.length}</td><td>${issuedSet.has(u.no) ? '<span class="pill p-ok">등록됨</span>' : '<span class="pill p-mute">미등록</span>'}</td></tr>`).join("")}</tbody></table></div>` : '<p class="small muted" style="margin:12px 0 0">아직 수료 요건을 채운 참가자가 없어요.</p>';
    const certBox = `<section class="card${preview ? " pane-list" : ""}">
      ${cardH("수료증 발급 대장", `<span class="pill ${notIssued.length ? "p-warn" : "p-ok"}">${issuedSet.size}건 등록</span>`)}
      <p class="small muted" style="margin:0 0 10px">수료 요건 충족 ${passed.length}명 중 미등록 ${notIssued.length}명. 등록하면 누구나 수강번호로 발급 여부(이름 일부 가림)를 확인할 수 있어요.</p>
      <button class="btn block" type="button" id="issueCerts" ${notIssued.length && courseEnded() ? "" : "disabled"}>${courseEnded() ? `미등록 ${notIssued.length}명 발급 등록` : `수료식(${fmtDate(lastCourseLecture().date)}) 후 등록할 수 있어요`}</button>${ledger}
    </section>`;
    const certCard = !preview ? certBox : split("cert", certBox, "수료증 미리보기", cur
      ? `<h2><span data-noi18n>${esc(cur.name)}</span></h2><p class="small muted" style="margin:0 0 12px"><span class="num">${esc(cur.no)}</span> · <span>${issuedSet.has(cur.no) ? "발급 대장에 등록됨" : courseEnded() ? "발급 대장 미등록" : "수료식 뒤 발급 예정"}</span></p>${certHtml(cur, !courseEnded())}`
      : empty("cert", "참가자를 골라 주세요", "표에서 이름을 누르면 여기에 수료증이 미리 보여요."));
    const purgeCard = `<section class="card">
      ${cardH("보관 기간과 파기", `<span class="pill ${daysLeft > 0 ? "p-mute" : "p-bad"}">${daysLeft > 0 ? `D-${daysLeft}` : "기한 지남"}</span>`)}
      <p class="small muted" style="margin:0 0 10px">파기할 때 비공개 백업 저장소의 백업 파일도 함께 지워요. 처리방침 제3조에 따라 ${fmtDate(RETENTION_UNTIL)}까지 보관한 뒤 참가자 정보·출결·문의·지원서·만족도·발급 대장을 한꺼번에 파기해요. 운영진 명단과 파기 기록은 남아요. 로그인 계정 삭제는 Firebase 콘솔에서 따로 해야 해요(확인 필요).</p>
      ${last ? `<p class="small" style="margin:0 0 10px">최근 파기: ${fmtTime(last.at)} · 참가자 ${last.counts?.users ?? 0}명, 출결 ${last.counts?.attendance ?? 0}건</p>` : ""}
      <button class="btn danger block" type="button" id="purgeBtn" ${isAdmin() && daysLeft <= 0 ? "" : "disabled"}>${isAdmin() ? (daysLeft > 0 ? "보관 기한 전에는 파기할 수 없어요" : "보관 기간 지난 자료 파기") : "파기는 관리자만 할 수 있어요"}</button>
    </section>`;
    const inv = S.invites || [], now = Date.now();
    const invState = i => i.used ? ["p-ok", "사용됨"] : i.exp <= now ? ["p-mute", "만료"] : ["p-gold", `${fmtDate(new Date(i.exp + 9 * 3600000).toISOString().slice(0, 10))}까지`];
    const inviteCard = isAdmin() ? `<section class="card">
      ${cardH("외부 심사위원 초대", `<span class="small muted">${inv.filter(i => !i.used && i.exp > now).length}개 사용 가능</span>`)}
      <p class="small muted" style="margin:0 0 10px">심사위원이 앱에 가입한 뒤 이 1회용 코드를 넣으면 심사 화면만 열려요(참가자 정보 열람 불가). 코드는 ${JUDGE_INVITE_DAYS}일 동안 쓸 수 있어요.</p>
      <form class="composer" id="inviteForm"><input id="inviteLabel" maxlength="40" required placeholder="표시 이름 (예: 외부 심사위원 1)" aria-label="심사위원 표시 이름"><button class="btn" type="submit">코드 만들기</button></form>
      <p class="small muted" style="margin:6px 0 0">표시 이름은 운영진 명단에 보여요. 실명 대신 직함이나 번호를 권해요.</p>
      ${inv.length ? `<div class="list small" style="margin-top:8px">${inv.map(i => { const [c, l] = invState(i); return `<div class="li"><div class="body"><div class="k"><span data-noi18n>${esc(i.label)}</span> <span class="pill ${c}">${l}</span></div><div class="num" style="letter-spacing:.12em">${esc(i.code)}</div></div>${!i.used && i.exp > now ? `<button class="btn ghost mini" type="button" data-inv-copy="${esc(i.code)}">링크 복사</button>` : ""}<button class="btn ghost mini" type="button" data-inv-del="${esc(i.code)}">삭제</button></div>`; }).join("")}</div>` : ""}
    </section>` : "";
    const audit = S.audit || [];
    const backupCard = isAdmin() ? `<section class="card">
      ${cardH("자료 백업", '<span class="pill p-ok">매주 자동</span>')}
      <p class="small muted" style="margin:0 0 10px">매주 월요일 09:00 비공개 저장소에 암호화 백업이 쌓여요(최근 8주). 지금 바로 받아 두려면 아래 단추를 눌러요. 내려받은 파일에는 개인정보가 들어 있어 사무처 PC에만 보관해요.</p>
      <button class="btn ghost block" type="button" id="exportBtn">전체 자료 백업 내려받기</button>
    </section>
    <section class="card">
      ${cardH("운영진 작업 기록", `<span class="small muted">최근 ${audit.length}건</span>`)}
      <p class="small muted" style="margin:0 0 10px">승인·출결 수정·발급·공지·공개·파기 같은 일을 누가 언제 했는지 자동으로 남아요. 고치거나 지울 수 없어요.</p>
      ${audit.length ? `<div class="list small">${audit.slice(0, 30).map(a => `<div class="li"><div class="body"><div class="k">${esc(AUDIT_LABEL[a.action] || a.action)}</div><div class="small muted">${fmtTime(a.at)} · <span data-noi18n>${esc(staffName(a.by))}</span>${a.target ? ` · <span data-noi18n>${esc(a.target)}</span>` : ""}</div></div></div>`).join("")}</div>` : '<p class="small muted" style="margin:0">아직 기록이 없어요.</p>'}
    </section>` : "";
    return certCard + purgeCard + backupCard + inviteCard + VIEWS._staffList();
  },
  _staffList() {
    return `
    <section class="card">
      ${cardH("운영진", `<span class="small muted">${S.staffList.length}명</span>`)}
      <div class="list small">${S.staffList.map(s => { const u = S.users.find(x => x.uid === s.id), r = s.role || "admin"; return `<div class="li"><div class="body"><div class="k">${esc(s.label || (u && u.name) || "운영진")} <span class="pill ${r === "admin" ? "p-gold" : r === "judge" ? "p-mute" : "p-ok"}">${STAFF_ROLES[r] || "운영진"}</span></div><div class="muted" style="font-size:.72rem;overflow-wrap:anywhere">${esc(s.id)}</div></div>${s.id === S.user.uid ? '<span class="pill p-mute">나</span>' : isAdmin() ? `<select data-staff-role="${esc(s.id)}" aria-label="역할 바꾸기" style="padding:4px 6px;border-radius:8px;border:1px solid var(--line);background:var(--surface)">${Object.entries(STAFF_ROLES).map(([k, l]) => `<option value="${k}" ${k === r ? "selected" : ""}>${l}</option>`).join("")}</select><button class="btn ghost mini" data-unstaff="${esc(s.id)}">해제</button>` : ""}</div>`; }).join("")}</div>
      <p class="small muted" style="margin:10px 0 0">관리자: 운영진 지정·해제와 모든 업무 · 운영진: 출석·공지·문의·선발·심사 · 심사위원: 심사 화면만 (참가자 정보 열람 불가)</p>
      ${isAdmin() ? `<p class="small muted" style="margin:6px 0 0">새 운영진은 그 사람이 앱에 먼저 가입한 뒤, 참가자 탭에서 이름을 눌러 지정해요. 외부 심사위원은 위 초대 코드를 쓰고, 그 밖에 가입서를 안 쓴 사람은 계정 ID로 추가해요.</p>
      <form class="composer" id="staffForm" style="margin-top:8px"><input id="staffUid" placeholder="계정 ID 붙여넣기" aria-label="운영진 계정 ID"><select id="staffRole" aria-label="역할" style="padding:6px 8px;border-radius:10px;border:1px solid var(--line);background:var(--surface)"><option value="judge">심사위원</option><option value="staff">운영진</option><option value="admin">관리자</option></select><button class="btn" type="submit">추가</button></form>` : '<p class="small muted" style="margin:6px 0 0">운영진 지정·해제는 관리자만 할 수 있어요.</p>'}
    </section>`;
  },
  course() {
    const sub = courseSub();
    const subs = COURSE_SUBS();
    return `<div class="subseg" role="group" aria-label="과정 운영 구분">${subs.map(([k, l]) => `<button type="button" data-csub="${k}" aria-pressed="${sub === k}">${l}${k === "deep" && S.deepApps.filter(a => a.status === "submitted").length ? `<span class="count">${S.deepApps.filter(a => a.status === "submitted").length}</span>` : ""}</button>`).join("")}</div>${VIEWS[sub === "dlg" ? "dlgops" : sub]()}`;
  },
  people() {
    const approvals = [...S.pendingApprovals].sort((a, b) => a.createdAt - b.createdAt);
    const q = (S.peopleQ || "").trim(), f = S.peopleF || "all";
    const rows = sortPeople(S.users.map(u => ({ ...u, att: attOf(u.uid) })).map(u => ({ ...u, rem: remainingFor(u.att) }))
      .filter(u => f === "all" || (f === "pass" && u.att.length >= PASS_COUNT) || (f === "risk" && u.att.length < PASS_COUNT && u.att.length + u.rem >= PASS_COUNT && u.att.length + u.rem - PASS_COUNT <= 0) || (f === "lost" && u.att.length + u.rem < PASS_COUNT) || (f === "online" && u.mode === "online") || (f === "verify" && isPendingMember(u)))
      .filter(u => !S.peopleC || orgKey(u) === S.peopleC)
      .filter(u => !q || [u.name, u.no, u.org, u.region, u.email, affiliationLabel(u)].some(x => String(x || "").toLowerCase().includes(q.toLowerCase())))
      .sort((a, b) => String(a.name).localeCompare(String(b.name), "ko")));
    const psub = peopleSub();
    const seg = `<div class="subseg" role="group" aria-label="참가자 구분">${[["approvals", "승인 대기", approvals.length + onsiteWaiting().length], ["list", "참가자 명단", 0]].map(([k, l, n]) => `<button type="button" data-psub="${k}" aria-pressed="${psub === k}">${l}${n ? `<span class="count">${n}</span>` : ""}</button>`).join("")}</div>`;
    if (psub === "list") return seg + peopleList(rows, q, f);
    return `${seg}
    <section class="card">
      <div class="row between"><h2 style="margin:0">가입 승인 대기</h2><span class="pill p-warn">${approvals.length}명</span></div>
      <p class="small muted" style="margin:6px 0 0">현장 ${onsiteSeated()} / ${ONSITE_CAP}명${onsiteWaiting().length ? ` · 현장 대기 ${onsiteWaiting().length}명` : ""}. 정원이 차면 현장 신청자는 대기자로 승인돼요.</p>
      ${approvalRows(approvals)}
      ${approvals.length ? `<div class="row wrap" style="gap:8px;margin-top:10px"><button class="btn mini" type="button" id="apOk" disabled>선택 승인</button><button class="btn ghost mini" type="button" id="apHold" disabled>선택 보류</button><button class="btn ghost mini" type="button" id="apNo" disabled>선택 반려</button></div>` : ""}
    </section>
    ${onsiteWaiting().length ? `<section class="card"><div class="row between"><h2 style="margin:0">현장 대기자</h2><span class="pill p-warn">${onsiteWaiting().length}명</span></div><p class="small muted" style="margin:6px 0 0">승인 순서대로 보여요. 현장 자리가 나면 '현장 확정'을 눌러 주세요.</p><div class="list small">${onsiteWaiting().map((u, i) => `<div class="li"><div class="dot">${i + 1}</div><div class="body"><div class="k"><span data-noi18n>${esc(u.name)}</span></div><div class="muted">${esc(u.no)}</div></div><button class="btn mini" type="button" data-seat="${esc(u.uid)}" ${onsiteSeated() >= ONSITE_CAP ? "disabled" : ""}>현장 확정</button><button class="btn ghost mini" type="button" data-to-online="${esc(u.uid)}">온라인 전환</button></div>`).join("")}</div></section>` : ""}
`;
  },
  scan() {
    const n = S.scanLecture || (todayLecture() || nextLecture() || S.lectures[0]).n;
    S.scanLecture = n;
    return `
    <section class="card scan-count">
      <div class="row between"><h2 style="margin:0">회차별 출석</h2><select id="scanL" aria-label="강의 선택" style="padding:6px 8px;border-radius:10px;border:1px solid var(--line);background:var(--surface)">${S.lectures.map(l => `<option value="${l.n}" ${l.n === n ? "selected" : ""}>${l.n}강 · ${fmtDate(l.date)}</option>`).join("")}</select></div>
      <p class="small muted" id="scanLectureTitle"></p>
      <div class="row between" style="margin:10px 0 6px"><span class="num"><b style="font-size:1.4rem" id="scanCount">0</b> / ${ONSITE_CAP}명 현장</span><span class="small muted" id="scanOnline"></span></div>
      <div class="bar"><i id="scanBar" style="width:0%"></i></div>
    </section>
    <section class="card scan-card">
      <h2>QR 출석</h2>
      <p class="small muted scan-hint">카메라를 켜고 참가자의 QR 수강증을 화면 중앙에 맞춰 주세요.</p>
      <div id="reader" hidden></div>
      <button class="btn block" id="camBtn" type="button" aria-controls="reader" aria-pressed="false">카메라 켜기</button>
      <p class="scan-result small" id="scanResult" role="status" aria-live="polite" hidden></p>
      <form class="composer" id="manualForm"><input id="manualNo" maxlength="24" required placeholder="수강번호 (예: BS27-AB12CD)" autocomplete="off" autocapitalize="characters" aria-label="수강번호"><button class="btn ghost" type="submit">직접 출석</button></form>
    </section>
    <section class="card scan-code">
      ${cardH("온라인 확인 코드", '<span class="small muted">대리 출석 방지</span>')}
      <p class="small muted" style="margin:0 0 10px">${n}강 중계 화면에 띄울 4자리 코드예요. 코드를 만들면 온라인 출석 때 이 코드를 넣어야 인정돼요. 코드가 없으면 버튼만 눌러도 출석돼요.</p>
      <div id="codeArea">${codeArea(n)}</div>
    </section>
    <section class="card scan-recent"><h2>최근 출석</h2><div class="list small" id="recent"></div></section>`;
  },
  noti() {
    const open = S.questions.filter(q => !q.answer).sort((a, b) => a.at - b.at);
    const answered = S.questions.filter(q => q.answer).sort((a, b) => (b.answeredAt || b.at) - (a.answeredAt || a.at));
    const shown = S.helpFilter === "open" ? open : answered;
    const two = wide(), page = shown.slice(0, S.helpLimit);
    // 중간·넓은 화면: 왼쪽은 문의 목록, 오른쪽은 고른 문의의 내용과 답변 칸 (고르지 않았으면 맨 위 문의)
    const cur = two ? shown.find(q => q.id === chosen("q")) || shown[0] : null;
    const who = q => { const u = S.users.find(x => x.uid === q.uid); return esc(u ? u.name + " · " + u.no : "참가자"); };
    const article = q => {
      const sending = S.answerSending.has(q.id);
      return `<article class="li"><div class="body"><div class="small muted">${who(q)} · ${fmtTime(q.at)}</div><div class="inquiry-text" data-noi18n>${esc(q.text)}</div>${q.answer ? inquiryReply(q) : `<form class="form inquiry-reply" data-ans="${esc(q.id)}"><label class="f">답변<textarea rows="3" maxlength="500" required>${esc(S.answerDrafts[q.id])}</textarea></label><p class="err" role="alert" ${S.answerErrors[q.id] ? "" : "hidden"}>${esc(S.answerErrors[q.id])}</p><button class="btn" data-send-ans="${esc(q.id)}" type="submit" ${sending ? "disabled" : ""}>${sending ? "보내는 중…" : S.answerErrors[q.id] ? "다시 보내기" : "답변 보내기"}</button></form>`}</div></article>`;
    };
    const none = `<p class="small muted">${S.helpFilter === "open" ? "답변을 기다리는 문의가 없어요." : "답변한 문의가 없어요."}</p>`;
    const inbox = `
    <section class="card inquiry-card${two ? " pane-list" : ""}">
      <h2>참가자 문의함</h2>
      ${S.staffQuestionsError ? '<p class="err" role="status">문의 목록을 불러오지 못했어요. 연결과 운영진 계정을 확인해 주세요.</p>' : ""}
      <div class="chips inquiry-filters">${[["open", "답변 대기", open.length], ["answered", "답변 완료", answered.length]].map(([id, label, count]) => `<button class="chip" data-help-filter="${id}" aria-pressed="${id === S.helpFilter}">${label} ${count}건</button>`).join("")}</div>
      <div class="list">${(two ? page.map(q => `<button type="button" class="li" data-q="${esc(q.id)}"${cur && cur.id === q.id ? ' aria-current="true"' : ""}><div class="body"><div class="small muted">${who(q)} · ${fmtTime(q.at)}</div><div class="inquiry-preview" data-noi18n>${esc(preview(q.text))}</div></div></button>`) : page.map(article)).join("") || none}</div>
      ${shown.length > S.helpLimit ? '<button class="btn ghost block" id="moreInquiries">문의 더 보기</button>' : ""}
    </section>`;
    return `${two ? `
    ${split("q", inbox, "문의 상세", cur ? `<div class="list">${article(cur)}</div>` : empty("chat", "문의를 골라 주세요", "왼쪽 목록에서 문의를 누르면 여기에서 읽고 답할 수 있어요."), " inquiry-card")}` : inbox}
    <section class="card">
      <h2>공지 올리기</h2>
      <form class="form" id="notiForm">
        <label class="f">받는 사람<select id="nAud"><option value="all">전체 참가자 (${S.users.length}명)</option><option value="deep">심화과정 선발자 (${S.deepApps.filter(a => a.status === "selected").length}명)</option></select></label>
        <label class="f">제목<input id="nTitle" maxlength="60" required value="${esc(S.notiDraft?.title || "")}"></label>
        <label class="f">내용<textarea id="nBody" rows="4" maxlength="1000" required>${esc(S.notiDraft?.body || "")}</textarea></label>
        <div class="chips">${[["강의 전날 안내", `[내일 ${(nextLecture() || LECTURES[0]).n}강] ${(nextLecture() || LECTURES[0]).title}\n${fmtDate((nextLecture() || LECTURES[0]).date)} ${(nextLecture() || LECTURES[0]).start} 시작 · ${VENUE}\n앱의 QR 수강증을 준비해 주세요.`], ["다시보기 안내", "[다시보기] 지난 강의 영상과 요약 자료가 올라왔어요. 다시보기는 출석으로 인정되지 않으니 남은 강의를 꼭 챙겨 주세요."], ["수료 독려", "[수료 안내] 남은 강의를 모두 들으면 수료할 수 있어요. 현장이 어렵다면 온라인 출석도 인정돼요."]].map(([k, v]) => `<button type="button" class="chip" data-tpl="${esc(v)}">${k}</button>`).join("")}</div>
        <div class="row wrap" style="gap:8px"><label class="f mini">게시<select id="nWhen"><option value="now">지금</option><option value="later">예약</option></select></label><label class="f mini" id="nAtWrap" hidden>게시 시각<input id="nAt" type="datetime-local"></label></div>
        <p class="small" id="nWarn" role="status" hidden></p>
        <button class="btn" type="submit">공지 올리기</button>
      </form>
      ${S.scheduled.length ? `<h3 style="margin:14px 0 6px;font-size:.9rem">예약된 공지 ${S.scheduled.length}건</h3><div class="list small">${S.scheduled.map(x => `<div class="li"><div class="body"><div class="k" data-noi18n>${esc(x.title)}</div><div class="muted">${fmtTime(x.publishAt)} 게시 예정 · 전체</div></div><button class="btn ghost mini" data-sched-now="${esc(x.id)}">지금 게시</button><button class="btn ghost mini" data-sched-del="${esc(x.id)}">취소</button></div>`).join("")}</div><p class="small muted" style="margin:6px 0 0">30분마다 도는 발송 프로그램이 예약 시각 뒤에 올려요${S.pushRun ? ` (마지막 확인 ${fmtTime(S.pushRun)})` : ""}. 40분 넘게 늦으면 운영진 앱이 대신 올려요.</p>` : ""}
      <p class="small muted" style="margin:10px 0 0">공지는 참가자 앱 첫 화면과 공지함에 바로 보여요. 앱을 설치한 참가자는 강의 전날 저녁과 시작 1시간 전에 휴대폰 알림도 받아요(기기 자체 알림).</p>
    </section>
    <section class="card">
      <h2>올린 공지</h2>
      <div class="list small">${S.notices.map(n => `<div class="li"><div class="body"><div class="k"><span data-noi18n>${esc(n.title)}</span></div><div class="muted">${fmtTime(n.at)} · ${n.audience === "deep" ? "심화 선발자" : "전체"}</div></div><button class="btn ghost mini" data-delnoti="${esc(n.id)}" data-audience="${n.audience === "deep" ? "deep" : "all"}">삭제</button></div>`).join("") || '<p class="muted">아직 올린 공지가 없어요.</p>'}</div>
    </section>`;
  },
  deep() {
    const f = S.deepF || "all";
    const sel = S.deepApps.filter(a => a.status === "selected").length;
    const rows = S.deepApps.map(a => ({ ...a, u: S.users.find(x => x.uid === a.uid) || {}, att: attOf(a.uid) }))
      .filter(a => f === "all" || a.status === f).sort((a, b) => b.att.length - a.att.length || a.at - b.at);
    const over = sel > DEEP.cap;
    return `
    <section class="card">
      <div class="row between"><h2 style="margin:0">심화과정 선발</h2><span class="pill ${over ? "p-bad" : sel === DEEP.cap ? "p-ok" : "p-gold"} num">${sel} / ${DEEP.cap}명</span></div>
      <div class="bar ${over ? "over" : "gold"}" style="margin:10px 0 6px"><i style="width:${Math.min(100, sel / DEEP.cap * 100)}%"></i></div>
      <p class="small muted" style="margin:0">정원 ${DEEP.cap}명을 넘겨 선발할 수 없어요. 지원 ${S.deepApps.length}건 · 예비 ${S.deepApps.filter(a => a.status === "waitlist").length}명. 선발은 운영위원회가 직접 하고, 앱은 출석과 지원서를 나란히 보여 주기만 해요.</p>
      <select id="pc" class="search" style="margin-top:8px" aria-label="소속 지역회의로 거르기"><option value="">모든 소속</option>${[...DOMESTIC, ...OVERSEAS, ORG_NONE].map(r => { const k = S.users.filter(u => orgKey(u) === r).length; return k || S.peopleC === r ? `<option value="${esc(r)}" ${S.peopleC === r ? "selected" : ""}>${r === ORG_NONE ? r : r + "지역회의"} (${k})</option>` : ""; }).join("")}</select>
      <div class="chips" style="margin-top:10px">${[["all", "전체"], ["submitted", "검토 중"], ["selected", "선발"], ["waitlist", "예비"], ["rejected", "미선발"]].map(([k, l]) => `<button class="chip" data-df="${k}" aria-pressed="${f === k}">${l}</button>`).join("")}</div>
    </section>
    <section class="card" style="padding-top:6px">
      <div class="list">${rows.map(a => `<div class="li"><div class="body">
        <div class="row between wrap"><span class="k">${esc(a.u.name || "탈퇴한 참가자")} <span class="small muted" style="font-weight:400">${esc(a.u.region || "")}${a.u.org ? " · " + esc(a.u.org) : ""}</span></span><span class="pill p-mute num">${a.att.length}/${LECTURES.length}강</span></div>
        <div class="ai-box" style="margin-top:6px"><b>지원 동기 · ${esc(a.theme || "분야 미선택")}</b><div style="white-space:pre-wrap">${esc(a.essay)}</div></div>
        <div class="small muted" style="margin-top:4px">부산 도착: ${esc(a.arrival || "-")} · ${fmtTime(a.at)} 제출</div>
        <div class="chips" style="margin-top:8px">${[["selected", "선발"], ["waitlist", "예비"], ["rejected", "미선발"], ["submitted", "보류"]].map(([k, l]) => `<button class="chip" data-dset="${esc(a.uid)}" data-st="${k}" aria-pressed="${a.status === k}">${l}</button>`).join("")}</div>
      </div></div>`).join("") || empty("file", "아직 지원서가 없어요", "수료 요건을 채운 참가자가 지원하면 여기에 보여요.")}</div>
    </section>`;
  },
  deepops() {
    const sel = S.deepApps.filter(a => a.status === "selected").map(a => ({ ...a, u: S.users.find(x => x.uid === a.uid) || {}, as: S.assign[a.uid] || null }))
      .sort((x, y) => (x.as?.team ?? 99) - (y.as?.team ?? 99) || String(x.u.name || "").localeCompare(String(y.u.name || ""), "ko"));
    const slot = ROLLCALLS.find(r => r.id === S.rollSlot) || rollToday()[0] || ROLLCALLS[0];
    S.rollSlot = slot.id;
    const done = new Map(S.rollcall.filter(r => r.slot === slot.id).map(r => [r.uid, r]));
    const missing = sel.filter(a => !done.has(a.uid)), here = sel.filter(a => done.has(a.uid));
    const perTeam = TEAMS.map((_, i) => sel.filter(a => a.as?.team === i).length), unassigned = sel.filter(a => !a.as || a.as.team < 0).length;
    const rollRow = (a, ok) => { const r = done.get(a.uid); return `<div class="li"><div class="body"><div class="k"><span data-noi18n>${esc(a.u.name || "탈퇴한 참가자")}</span> <span class="small muted" style="font-weight:400">${esc(teamLabel(a.as?.team))}${a.as?.room ? " · " + esc(a.as.room) : ""}</span></div><div class="muted">${ok ? `${fmtTime(r.at)} · ${r.method === "self" ? "본인 응답" : "운영진 확인"}` : "미확인"}</div></div>${ok ? `<button class="btn ghost mini" type="button" data-roll-undo="${esc(a.uid)}">취소</button>` : `<button class="btn mini" type="button" data-roll-mark="${esc(a.uid)}">확인</button>`}</div>`; };
    return `
    <section class="card ops-roll">
      ${cardH("안전 점호", `<span class="pill ${!sel.length ? "p-mute" : missing.length ? "p-bad" : "p-ok"} num">${here.length} / ${sel.length}명</span>`)}
      <select id="rollSlot" class="search" aria-label="점호 고르기">${ROLLCALLS.map(r => `<option value="${r.id}" ${r.id === slot.id ? "selected" : ""}>${esc(r.label)} (${fmtDate(r.day)})</option>`).join("")}</select>
      <p class="small muted" style="margin:8px 0 0">선발자가 앱에서 '여기 있어요'를 누르거나 운영진이 직접 확인해요. 미확인자는 팀 담당 운영진이 참가자 상세의 연락처로 바로 확인하고, 연락이 닿지 않으면 안전관리 계획의 비상 연락 절차를 따라요.</p>
    </section>
    <section class="card ops-rolllist" style="padding-top:6px">
      ${sel.length ? `${missing.length ? `<h3 class="small" style="margin:10px 0 4px;color:var(--bad)">미확인 ${missing.length}명</h3><div class="list small">${missing.map(a => rollRow(a, false)).join("")}</div>` : ""}${here.length ? `<h3 class="small muted" style="margin:12px 0 4px">확인 ${here.length}명</h3><div class="list small">${here.map(a => rollRow(a, true)).join("")}</div>` : ""}` : empty("users", "아직 선발자가 없어요", "심화 선발에서 선발하면 점호 명단이 생겨요.")}
    </section>
    <section class="card ops-assign">
      ${cardH("팀 편성·방 배정", `<span class="small muted num">미배정 ${unassigned}명</span>`)}
      <p class="small muted" style="margin:0 0 10px">해커톤 ${TEAMS.length}팀으로 나누고 숙소 방을 적어요. 참가자는 본인 팀과 방만 볼 수 있어요. 자동 편성은 같은 지역 참가자가 한 팀에 몰리지 않게 나눠요(방은 직접 입력).</p>
      ${sel.length ? `<p class="chips" style="margin:0">${TEAMS.map((t, i) => `<span class="chip">${esc(t)} <b class="num">${perTeam[i]}</b></span>`).join("")}</p>
      <button class="btn ghost block" type="button" id="autoTeams" style="margin-top:10px">자동 팀 편성 (${sel.length}명)</button>
      ${xwide() ? `<div class="table-wrap" style="margin-top:8px" tabindex="0" role="region" aria-label="팀 편성·방 배정"><table class="pick-table assign-table"><caption class="sr-only">팀 편성·방 배정</caption>
      <thead><tr><th scope="col">이름</th><th scope="col">지역</th><th scope="col">팀</th><th scope="col">방</th></tr></thead>
      <tbody>${sel.map(a => `<tr><th scope="row"><span data-noi18n>${esc(a.u.name || "탈퇴한 참가자")}</span></th><td>${esc(a.u.region || "")}</td><td><select data-as-team="${esc(a.uid)}" aria-label="${esc(a.u.name || "")} 팀"><option value="-1">미배정</option>${TEAMS.map((t, i) => `<option value="${i}" ${a.as?.team === i ? "selected" : ""}>${esc(t)}</option>`).join("")}</select></td><td><input data-as-room="${esc(a.uid)}" maxlength="${ROOM_MAX}" value="${esc(a.as?.room || "")}" placeholder="방" aria-label="${esc(a.u.name || "")} 방"></td></tr>`).join("")}</tbody></table></div>` : `<div class="list small" style="margin-top:8px">${sel.map(a => `<div class="li assign-row"><div class="body"><div class="k"><span data-noi18n>${esc(a.u.name || "탈퇴한 참가자")}</span> <span class="small muted" style="font-weight:400">${esc(a.u.region || "")}</span></div></div><select data-as-team="${esc(a.uid)}" aria-label="${esc(a.u.name || "")} 팀"><option value="-1">미배정</option>${TEAMS.map((t, i) => `<option value="${i}" ${a.as?.team === i ? "selected" : ""}>${esc(t)}</option>`).join("")}</select><input data-as-room="${esc(a.uid)}" maxlength="${ROOM_MAX}" value="${esc(a.as?.room || "")}" placeholder="방" aria-label="${esc(a.u.name || "")} 방"></div>`).join("")}</div>`}` : empty("users", "아직 선발자가 없어요", "선발이 끝나면 팀과 방을 배정할 수 있어요.")}
    </section>`;
  },
  judge() {
    const J = S.judge, mine = S.scores.find(s => s.team === J.team && s.judge === S.user.uid);
    const cur = mine ? mine.crit : CRITERIA.map(c => Math.round(c.w * .7));
    J.dirty = false;   // 채점표를 새로 그리면 저장된 값(없으면 기본값)에서 다시 시작한다
    const teamName = i => `${esc(TEAMS[i])}${J.round === "예선" && groupOf(i) ? " · " + groupOf(i) : ""}`;
    const scored = i => S.scores.some(s => s.team === i && s.judge === S.user.uid);
    const head = `<div class="row between"><h2 style="margin:0">해커톤 심사</h2><div class="chips">${["예선", "본선"].map(r => `<button class="chip" data-round="${r}" aria-pressed="${J.round === r}">${r}</button>`).join("")}</div></div>
      <p class="small muted" style="margin:6px 0 12px">${J.round === "예선" ? `예선은 ${PRELIM_GROUPS.map(g => g.name).join("·")} ${PRELIM_GROUPS.length}개 조(조별 ${PRELIM_GROUPS[0].teams.length}팀)로 심사하고, 조별 상위 ${FINALISTS_PER_GROUP}팀이 본선에 올라가요.` : `본선은 예선을 통과한 ${PRELIM_GROUPS.length * FINALISTS_PER_GROUP}팀만 심사해요.`} 심사위원 계정마다 한 표로 집계되고, 점수를 바꾸면 순위가 바로 다시 계산돼요.</p>`;
    const sheetRows = `<div class="form" style="margin-top:14px">${CRITERIA.map((c, ci) => `<div class="slider"><span>${c.k}</span><b class="num" id="sv${ci}">${cur[ci]} / ${c.w}</b><input type="range" min="0" max="${c.w}" value="${cur[ci]}" data-ci="${ci}" aria-label="${c.k}"></div>`).join("")}</div>
      <div class="row between" style="margin-top:10px"><span class="small muted">내 점수 합계</span><b class="num" id="jsum">${cur.reduce((a, b) => a + b, 0)} / 100</b></div>
      <button class="btn block" style="margin-top:10px" id="saveScore">${mine ? "점수 고쳐 저장" : "점수 저장"}</button>`;
    // 좁은 화면: 1.9.0과 같이 팀을 골라 하나씩 채점
    if (!wide()) return `
    <section class="card">
      ${head}
      <label class="f">팀<select id="tSel">${judgeTeams().map(i => `<option value="${i}" ${i === J.team ? "selected" : ""}>${teamName(i)}${scored(i) ? " ✓" : ""}</option>`).join("")}</select></label>
      ${sheetRows}
    </section>
    <section class="card" aria-live="polite"><div id="rankArea">${rankArea()}</div>
    </section>${consoleOutCard()}`;
    // 중간 화면: 팀 목록 | 채점표, 그 아래 순위. 넓은 화면: 팀 목록 | 채점표 | 순위, 운영진에게는 그 아래 심사 집계 표
    const list = `<section class="card pane-list">
      ${head.replace('<div class="row between">', '<div class="row between" style="flex-wrap:wrap">')}
      <div class="list">${judgeTeams().map(i => `<button type="button" class="li" data-jteam="${i}"${i === J.team ? ' aria-current="true"' : ""}><div class="body"><div class="k">${teamName(i)}</div></div>${judgedPill(scored(i))}</button>`).join("")}</div>
    </section>`;
    return `${split("jteam", list, "채점표", `<h2>${teamName(J.team)}</h2>${sheetRows}`)}
    <section class="card judge-rank" aria-live="polite"><div id="rankArea">${rankArea()}</div>
    </section>${S.staff && xwide() ? `
    <section class="card judge-tally">
      <div class="row between"><h2 style="margin:0">심사 집계 · ${J.round}</h2><button class="btn ghost mini" type="button" id="tallyBig">크게 보기</button></div>
      <p class="small muted" style="margin:6px 0 0">심사위원 점수의 항목별 평균이에요. 점수가 들어오면 바로 바뀌어요.</p>
      <div id="tallyArea">${tallyTable()}</div>
    </section>` : ""}${consoleOutCard()}`;
  }
};
// 팀 목록의 채점 표시
const judgedPill = done => (done ? `<span class="pill p-ok">${ic("check")}채점함</span>` : '<span class="pill p-mute">채점 전</span>');
// 심사 집계 표(넓은 화면의 운영진용): 팀마다 항목별 평균과 합계 평균. 본선은 본선 진출 팀만.
function tallyTable() {
  const J = S.judge, all = allScores(), pre = prelimResult(all), fin = J.round === "본선" ? finalResult(all, pre.finalists) : [];
  const rows = teamCriteria(all, J.round).filter(r => J.round !== "본선" || pre.finalists.includes(r.i)).sort((a, b) => b.avg - a.avg || b.k - a.k || a.i - b.i);
  if (!rows.length) return '<p class="small muted" style="margin:10px 0 0">예선 점수가 모이면 본선 진출 팀이 정해져요.</p>';
  const mark = r => { const f = fin.find(x => x.i === r.i); return J.round === "예선" ? (pre.finalists.includes(r.i) ? '<span class="pill p-ok">본선</span>' : pre.honorable.includes(r.i) ? '<span class="pill p-gold">장려(안)</span>' : "") : f && f.award ? `<span class="pill p-gold">${esc(f.award.name)}</span>` : ""; };
  const caption = `${J.round} 심사 집계`;
  return `<div class="table-wrap freeze-col" style="margin-top:8px" tabindex="0" role="region" aria-label="${caption}"><table class="pick-table tally-table"><caption class="sr-only">${caption}</caption>
      <thead><tr><th scope="col">팀</th>${J.round === "예선" ? '<th scope="col">조</th>' : ""}<th scope="col" class="r">심사</th>${CRITERIA.map(c => `<th scope="col" class="r">${c.k} (${c.w})</th>`).join("")}<th scope="col" class="r">합계 (100)</th><th scope="col">결과</th></tr></thead>
      <tbody>${rows.map((r, k) => `<tr data-team="${r.i}"><th scope="row"><span class="rank ${k === 0 && r.k ? "g1" : ""}">${r.k ? k + 1 : "-"}</span> ${esc(r.name)}</th>${J.round === "예선" ? `<td>${esc(groupOf(r.i))}</td>` : ""}<td class="r num">${r.k}</td>${r.crit.map(v => `<td class="r num">${r.k ? v.toFixed(1) : "-"}</td>`).join("")}<td class="r num"><b>${r.k ? r.avg.toFixed(1) : "-"}</b></td><td>${mark(r)}</td></tr>`).join("")}</tbody></table></div>`;
}
// 심사 집계를 화면 가득 크게 본다 (발표장 화면 등). 닫기 단추나 Esc로 닫는다.
function tallySheet() {
  sheet(`<h2>심사 집계 · ${S.judge.round}</h2><div id="tallyBigArea">${tallyTable()}</div>`, null, null, "full");
}
// 채점 막대 옆의 숫자와 합계를 막대 값에 맞춘다
function showScoreLabels() {
  const bars = $$("[data-ci]");
  bars.forEach(r => { const ci = +r.dataset.ci, out = $("#sv" + ci); if (out) out.textContent = r.value + " / " + CRITERIA[ci].w; });
  const sum = $("#jsum"); if (sum) sum.textContent = bars.reduce((a, r) => a + +r.value, 0) + " / 100";
}
// 점수가 들어오거나 다른 자료가 바뀌면 순위·집계·채점 표시만 바꾼다. 화면을 통째로 다시 그리지 않으므로 손대던 채점표가 그대로 남는다.
// 채점표는 손대던 값이 없을 때만 저장된 내 점수에 맞춘다 (저장한 직후, 점수를 늦게 받아 온 때).
function refreshScores() {
  const tb = $("#rankArea");
  if (!tb) { if (!$("#sbg")) redraw(); return; }
  tb.innerHTML = rankArea();
  for (const id of ["tallyArea", "tallyBigArea"]) { const el = document.getElementById(id); if (el) el.innerHTML = tallyTable(); }
  const scored = i => S.scores.some(s => s.team === i && s.judge === S.user.uid);
  $$("[data-jteam]").forEach(b => { const pill = b.querySelector(".pill"); if (pill) pill.outerHTML = judgedPill(scored(+b.dataset.jteam)); });
  // 좁은 화면의 팀 선택 상자: 채점한 팀 이름 뒤의 표시(✓)만 붙이거나 뗀다
  $$("#tSel option").forEach(o => { const had = / ✓$/.test(o.textContent), has = scored(+o.value); if (had !== has) o.textContent = has ? o.textContent + " ✓" : o.textContent.replace(/ ✓$/, ""); });
  const J = S.judge, mine = S.scores.find(s => s.team === J.team && s.judge === S.user.uid), save = $("#saveScore");
  if (save) save.textContent = mine ? "점수 고쳐 저장" : "점수 저장";
  if (mine && !J.dirty) { $$("[data-ci]").forEach(r => { r.value = mine.crit[+r.dataset.ci]; }); showScoreLabels(); }
}

// 가입 승인 대기 명단: 좁은·중간 화면은 카드 목록, 넓은 화면은 표 (고르는 칸·승인 단추는 같다)
function approvalRows(approvals) {
  if (!approvals.length) return `<div class="list">${empty("check", "확인할 가입 신청이 없어요", "새 신청이 오면 여기에 쌓여요.")}</div>`;
  const pick = u => `<label class="check" style="margin:0"><input type="checkbox" class="ap-pick" value="${esc(u.uid)}" aria-label="${esc(u.name)} 선택"></label>`;
  const hold = u => u.approvalStatus === "hold" ? ' <span class="pill p-mute">보류</span>' : "";
  const ok = u => `<button class="btn mini" type="button" data-approve-profile="${esc(u.uid)}">승인</button>`;
  if (!xwide()) return `<label class="check" style="margin-top:8px"><input type="checkbox" id="apAll"> 전체 선택</label>
      <div class="list">${approvals.map(u => `<article class="li">${pick(u)}<div class="body"><b><span data-noi18n>${esc(u.name)}</span></b>${hold(u)}<div class="small muted">${esc(u.email)} · ${esc(affiliationLabel(u))} · ${u.mode === "online" ? "온라인" : "현장"}</div><div class="small muted">${fmtTime(u.createdAt)}${u.approvalNote ? ` · <span data-noi18n>${esc(u.approvalNote)}</span>` : ""}</div></div>${ok(u)}</article>`).join("")}</div>`;
  return `<div class="table-wrap sticky-table" style="margin-top:8px" tabindex="0" role="region" aria-label="가입 승인 대기 명단"><table class="pick-table"><caption class="sr-only">가입 승인 대기 명단</caption>
      <thead><tr><th scope="col"><label class="check" style="margin:0"><input type="checkbox" id="apAll" aria-label="전체 선택"></label></th><th scope="col">이름</th><th scope="col">이메일</th><th scope="col">소속</th><th scope="col">참여</th><th scope="col">신청</th><th scope="col"><span class="sr-only">승인</span></th></tr></thead>
      <tbody>${approvals.map(u => `<tr><td>${pick(u)}</td><th scope="row"><span data-noi18n>${esc(u.name)}</span>${hold(u)}</th><td class="wrap">${esc(u.email)}</td><td class="wrap">${esc(affiliationLabel(u))}</td><td>${u.mode === "online" ? "온라인" : "현장"}</td><td class="wrap">${fmtTime(u.createdAt)}${u.approvalNote ? ` · <span data-noi18n>${esc(u.approvalNote)}</span>` : ""}</td><td class="r">${ok(u)}</td></tr>`).join("")}</tbody></table></div>`;
}
// 참가자 표(넓은 화면)의 열과 정렬. 정렬을 고르지 않으면 이름순.
const PEOPLE_COLS = [["name", "이름", u => u.name], ["no", "수강번호", u => u.no], ["org", "소속", u => affiliationLabel(u)], ["mode", "참여", u => modeLabel(u)], ["att", "출석", u => u.att.length]];
function sortPeople(rows) {
  const s = xwide() ? S.peopleSort : null, col = s && PEOPLE_COLS.find(c => c[0] === s.k);
  if (!col) return rows;
  const val = col[2];
  return [...rows].sort((a, b) => { const x = val(a), y = val(b); return s.d * (typeof x === "number" ? x - y : String(x || "").localeCompare(String(y || ""), "ko")); });
}
function peopleList(rows, q, f) {
  const two = wide(), cur = two ? S.users.find(u => u.uid === chosen("user")) : null;
  const now = u => (cur && cur.uid === u.uid ? ' aria-current="true"' : "");
  const pass = u => `<span class="pill ${u.att.length >= PASS_COUNT ? "p-ok" : u.att.length + u.rem < PASS_COUNT ? "p-bad" : "p-mute"} num">${u.att.length}/${LECTURES.length}</span>`;
  const none = empty("search", "조건에 맞는 참가자가 없어요", "검색어나 거르기를 바꿔 보세요.");
  const filters = `
    <section class="card${two ? " people-filters" : ""}">
      <div class="row between"><h2 style="margin:0">참가자</h2><span class="small muted num">${rows.length} / ${S.users.length}명</span></div>
      <input class="search" id="pq" style="margin-top:10px" placeholder="이름, 수강번호, 소속, 지역 검색" value="${esc(q)}" aria-label="참가자 검색">
      <select id="pc" class="search" style="margin-top:8px" aria-label="소속 지역회의로 거르기"><option value="">모든 소속</option>${[...DOMESTIC, ...OVERSEAS, ORG_NONE].map(r => { const k = S.users.filter(u => orgKey(u) === r).length; return k || S.peopleC === r ? `<option value="${esc(r)}" ${S.peopleC === r ? "selected" : ""}>${r === ORG_NONE ? r : r + "지역회의"} (${k})</option>` : ""; }).join("")}</select>
      <div class="chips scroll" style="margin-top:10px">${[["all", "전체"], ["pass", "수료 요건 충족"], ["risk", "수료 위험"], ["lost", "수료 불가"], ["online", "온라인"], ["verify", `자문위원 인증 대기 ${S.users.filter(isPendingMember).length}`]].map(([k, l]) => `<button class="chip" data-pf="${k}" aria-pressed="${f === k}">${l}</button>`).join("")}</div>
    </section>`;
  const cards = `
    <section class="card${two ? " pane-list" : ""}" style="padding-top:6px">
      <div class="list" id="pList">${rows.length ? rows.slice(0, 300).map(u => `<button type="button" class="li" data-user="${esc(u.uid)}"${now(u)}><div class="body"><div class="k"><span data-noi18n>${esc(u.name)}</span> <span class="small muted" style="font-weight:400">${esc(affiliationLabel(u))}${u.org ? " · " + esc(u.org) : ""}</span></div><div class="small muted">${esc(u.no)} · ${esc(memberLabel(u))} · ${modeLabel(u)}${S.staffList.some(s => s.id === u.uid) ? " · 운영진" : ""}</div></div>${pass(u)}</button>`).join("") : none}</div>
    </section>`;
  if (!two) return filters + cards;
  // 넓은 화면: 정렬할 수 있는 표. 머리글과 이름 열은 밀어도 자리에 남는다.
  const sort = S.peopleSort;
  const table = () => `
    <section class="card pane-list" style="padding-top:6px">${rows.length ? `
      <div class="table-wrap sticky-table" tabindex="0" role="region" aria-label="참가자 명단"><table class="pick-table"><caption class="sr-only">참가자 명단</caption>
      <thead><tr>${PEOPLE_COLS.map(([k, l]) => `<th scope="col"${k === "att" ? ' class="r"' : ""} aria-sort="${sort && sort.k === k ? (sort.d > 0 ? "ascending" : "descending") : "none"}"><button type="button" class="th-sort" data-sort="${k}">${l}<span aria-hidden="true">${sort && sort.k === k ? (sort.d > 0 ? " ▲" : " ▼") : ""}</span></button></th>`).join("")}</tr></thead>
      <tbody id="pList">${rows.slice(0, 300).map(u => `<tr${now(u)}><th scope="row"><button type="button" class="row-pick" data-user="${esc(u.uid)}"><span data-noi18n>${esc(u.name)}</span></button></th><td class="num">${esc(u.no)}</td><td class="wrap">${esc(affiliationLabel(u))}${u.org ? " · " + esc(u.org) : ""}</td><td>${modeLabel(u)}${S.staffList.some(s => s.id === u.uid) ? " · 운영진" : ""}</td><td class="r">${pass(u)}</td></tr>`).join("")}</tbody></table></div>` : `<div class="list" id="pList">${none}</div>`}
    </section>`;
  return filters + split("user", xwide() ? table() : cards, "참가자 상세", cur ? userDetailHtml(cur.uid) : empty("users", "참가자를 골라 주세요", "목록에서 이름을 누르면 여기에 신청 정보와 출결이 보여요."));
}

// F11 외부 심사위원 초대 코드 입력 (가입서 없이 심사 화면만 열림)
function judgeInviteSheet(prefill = "") {
  sheet(`<h2 style="margin:0 0 4px;font-size:1.05rem">심사위원 초대 코드</h2><p class="small muted" style="margin:0 0 12px">운영진에게 받은 8자리 코드를 넣으면 해커톤 심사 화면만 열려요. 참가자 신청서는 쓰지 않아도 되고, 참가자 개인정보는 볼 수 없어요.</p>
  <form class="form" id="jiForm"><label class="f">초대 코드<input id="jiCode" maxlength="8" autocomplete="off" autocapitalize="characters" spellcheck="false" value="${esc(prefill)}" required class="num" style="letter-spacing:.2em"></label><p class="err" id="jiErr" role="alert"></p><button class="btn" type="submit" id="jiBtn">심사위원으로 들어가기</button></form>`);
  $("#jiForm").onsubmit = async e => {
    e.preventDefault();
    const code = $("#jiCode").value.trim().toUpperCase().replace(/[^A-Z0-9]/g, ""), err = m => ($("#jiErr").textContent = m), btn = $("#jiBtn");
    if (!/^[A-HJ-NP-Z2-9]{8}$/.test(code)) return err("코드 8자리를 확인해 주세요.");
    btn.disabled = true; btn.textContent = "확인 중…";
    try { await B.redeemJudgeInvite(code); closeSheet(); toast("심사위원으로 등록됐어요"); void onSignedIn(S.user); }
    catch (e2) { err(e2.code === "invite-not-found" ? "없는 코드예요. 운영진에게 다시 확인해 주세요." : e2.code === "invite-used" ? "이미 쓰였거나 기간이 지난 코드예요. 새 코드를 받아 주세요." : "등록하지 못했어요. 연결을 확인한 뒤 다시 시도해 주세요."); btn.disabled = false; btn.textContent = "심사위원으로 들어가기"; }
  };
}
// F10 점호: 오늘 날짜의 점호(심화 기간에만 참가자 응답 버튼)
const rollToday = () => ROLLCALLS.filter(r => r.day === todayStr());
const teamLabel = t => Number.isInteger(t) && t >= 0 ? TEAMS[t] : "미배정";
function myDeepOps() {
  const a = S.myAssign, today = rollToday();
  const assign = `<div class="row between" style="margin-top:10px"><span class="small muted">내 팀 · 방</span><b>${a ? `${esc(teamLabel(a.team))} · ${esc(a.room || "방 배정 전")}` : "배정 준비 중"}</b></div>`;
  const roll = today.length ? `<div class="list small" style="margin-top:8px">${today.map(r => { const done = S.myRoll.includes(r.id); return `<div class="li"><div class="body"><div class="k">${esc(r.label)}</div><div class="muted">${done ? "응답 완료" : "현장에 있으면 눌러 주세요"}</div></div>${done ? '<span class="pill p-ok">확인</span>' : `<button class="btn mini" type="button" data-roll-self="${r.id}">여기 있어요</button>`}</div>`; }).join("")}</div>` : "";
  return assign + roll;
}
document.addEventListener("click", async e => {
  const b = e.target.closest?.("[data-roll-self]"); if (!b) return;
  b.disabled = true;
  try { await B.rollcallCheck(b.dataset.rollSelf); toast("점호에 응답했어요"); } catch (e2) { b.disabled = false; toast("응답하지 못했어요. 운영진에게 알려 주세요."); }
});
// F9 자동 팀 편성: 지역·소속이 한 팀에 몰리지 않도록 지역별로 묶어 돌아가며 배정
function autoTeams(uids) {
  const byRegion = {};
  uids.forEach(uid => { const u = S.users.find(x => x.uid === uid) || {}; (byRegion[u.region || "기타"] ||= []).push(uid); });
  const order = Object.values(byRegion).sort((x, y) => y.length - x.length).flat();
  return order.map((uid, i) => ({ uid, team: i % TEAMS.length }));
}
const inviteUrl = code => APP.verifyUrl.replace("?verify=", "?judge=") + encodeURIComponent(code);
function inviteShare(code, label) {
  const text = `한반도 평화학교 해커톤 심사위원 초대\n1) 앱 또는 누리집에서 회원가입\n2) '심사위원 초대 코드가 있어요'에 코드 입력: ${code}\n누리집 바로가기: ${inviteUrl(code)}\n(${JUDGE_INVITE_DAYS}일 안에 한 번만 쓸 수 있어요)`;
  sheet(`<h2 style="margin:0 0 4px;font-size:1.05rem">초대 코드</h2><p class="small muted" style="margin:0 0 10px"><span data-noi18n>${esc(label)}</span> · 1회용</p><p class="num" style="font-size:1.6rem;letter-spacing:.18em;text-align:center;margin:6px 0 12px">${esc(code)}</p><textarea id="invText" rows="5" readonly aria-label="안내 문구" style="width:100%;font-size:.8rem">${esc(text)}</textarea><button class="btn block" type="button" id="invCopy" style="margin-top:8px">안내 문구 복사</button><p class="small muted" style="margin:8px 0 0">문자·메일로 심사위원 본인에게만 보내 주세요.</p>`);
  $("#invCopy").onclick = () => copyText(text, "복사했어요", $("#invText"));
}
function deepCard() {
  if (!FEATURES.deep) return "";
  const att = myAttended(), elig = att.length >= PASS_COUNT, a = S.deepApp;
  const deadline = S.deepDeadline;
  const closed = !deadline || Date.now() >= deadline;
  let action;
  if (a) action = `<div class="row between"><span class="pill ${a.status === "selected" ? "p-ok" : a.status === "rejected" ? "p-bad" : a.status === "waitlist" ? "p-warn" : "p-mute"}">${DEEP_STATUS[a.status] || "검토 중"}</span>${a.status === "submitted" && !closed ? '<button class="btn ghost mini" id="editDeep">지원서 고치기</button>' : ""}</div>${a.status === "selected" ? '<p class="small" style="margin:8px 0 0">축하해요! 세부 일정과 준비물은 공지로 안내해 드려요.</p>' + myDeepOps() : ""}`;
  else if (!deadline) action = '<button class="btn block" disabled>지원 일정 확인 중</button>';
  else if (closed) action = '<button class="btn block" disabled>지원이 마감됐어요</button>';
  else if (elig) action = '<button class="btn gold block" id="applyBtn">심화과정 지원하기</button>';
  else action = `<button class="btn block" disabled>${PASS_COUNT}강 출석 후 지원 가능</button>`;
  return `<section class="card">
    <div class="row between"><h2 style="margin:0">${esc(DEEP.title)}</h2><span class="pill p-gold">정원 ${DEEP.cap}명</span></div>
    <p class="small muted" style="margin:6px 0 10px">${esc(DEEP.dates)} · ${deadline ? "지원 마감 " + deepDeadlineLabel(deadline) + " (한국 시간)" : "지원 일정 확인 중"}. 오후 자유시간과 자율 참여 저녁 프로그램으로 여유 있게 진행해요.</p>
    ${action}
    <details style="margin-top:10px"><summary class="small">시상(안) 보기 · ${AWARDS.length}개 상, 상금 총 ${prizeLabel(prizeTotal())}</summary>${awardsTable()}</details>
  </section>`;
}
function deepForm() {
  if (!S.deepDeadline || Date.now() >= S.deepDeadline) return toast("지원 일정을 확인해 주세요.");
  const a = S.deepApp || {};
  sheet(`<h2 style="margin:0 0 4px;font-size:1.05rem">심화과정 지원서</h2><p class="small muted" style="margin:0 0 12px">정원 ${DEEP.cap}명 · 운영위원회가 직접 읽고 선발해요.</p>
  <form class="form" id="deepForm">
    <label class="f">관심 분야<select id="dTheme">${["교육·콘텐츠", "지역 연계", "국제·외교", "미디어", "사회 통합", "기타"].map(t => `<option ${a.theme === t ? "selected" : ""}>${t}</option>`).join("")}</select></label>
    <label class="f">해커톤에서 해보고 싶은 것 (100~800자)<textarea id="dEssay" rows="5" maxlength="800" required>${esc(a.essay || "")}</textarea></label>
    <div class="small muted" id="dCnt" style="text-align:right;margin-top:-6px">0자</div>
    <label class="f">부산 도착 예정<select id="dArr">${["8. 13.(금) 11시 집결 전 도착", "8. 13.(금) 11시 이후 도착 (늦게 합류)", "부산·경남 거주 (직접 이동)", "아직 모름"].map(t => `<option ${a.arrival === t ? "selected" : ""}>${t}</option>`).join("")}</select></label>
    ${S.deepApp ? "" : '<label class="check"><input type="checkbox" id="dOk"> 2박3일 전 일정에 참여할 수 있으며, 선발 후 불참 시 다음 예비자에게 기회가 넘어가는 데 동의합니다.</label>'}
    <p class="err" id="dErr" role="alert"></p>
    <button class="btn" type="submit">${S.deepApp ? "고친 내용 저장" : "지원서 제출"}</button>
  </form>`);
  const cnt = () => ($("#dCnt").textContent = $("#dEssay").value.trim().length + "자");
  $("#dEssay").oninput = cnt; cnt();
  $("#deepForm").onsubmit = async e => {
    e.preventDefault();
    const essay = $("#dEssay").value.trim(), err = m => ($("#dErr").textContent = m);
    if (essay.length < 100) return err(`지원 동기를 100자 이상 써 주세요. (지금 ${essay.length}자)`);
    if (!S.deepApp && !$("#dOk").checked) return err("참여 확인에 동의해 주세요.");
    try {
      if (S.deepApp) await B.updateDeepApp({ essay, arrival: $("#dArr").value });
      else await B.submitDeepApp({ essay, theme: $("#dTheme").value, arrival: $("#dArr").value });
      S.deepApp = await B.getDeepApp(); closeSheet(); render();
      toast(S.deepApp && S.deepApp.status === "submitted" ? "지원서를 저장했어요. 결과는 앱 공지로 알려드려요." : "저장했어요");
    } catch (e2) { console.error(e2); err("저장하지 못했어요. 다시 시도해 주세요."); }
  };
}
function certHtml(p, locked) {
  const end = lastCourseLecture().date.split("-").map(Number);
  return `<div class="cert ${locked ? "locked" : ""}" data-noi18n>
    <div class="watermark"><img src="img/symbol.png" alt=""></div>
    <div class="no">제 ${APP.year}-부산청년-${esc(String(p.no).replace(/^BS\d+-/, ""))} 호</div>
    <h4>수료증</h4>
    <div class="who">성&emsp;&emsp;명 : <span data-noi18n>${esc(p.name)}</span><br>${p.org ? `소&emsp;&emsp;속 : ${esc(p.org)}<br>` : ""}과&emsp;&emsp;정 : 기본과정 (${LECTURES.length}강)</div>
    <p>위 사람은 ${esc(APP.org)}가 주관하고 ${esc(APP.partner)}가 운영에 협력한 「${APP.year} ${esc(APP.name)} · ${esc(APP.cohortName)}」 기본과정을 성실히 이수하였기에 이 증서를 수여합니다.</p>
    <div class="date">${end[0]}년 ${end[1]}월 ${end[2]}일</div>
    <div class="issuer"><img src="img/symbol.png" alt="">${esc(APP.certIssuer)}</div>
  </div>`;
}
function printCert(p) {
  $("#printHost").innerHTML = certHtml(p, false);
  setTimeout(() => { try { window.print(); } catch (e) { toast("이 기기에서는 인쇄를 열 수 없어요. 화면을 캡처해 보관해 주세요."); } }, 50);
}
function editProfileSheet() {
  const p = S.profile; let confirmedOpt = false;
  sheet(`<h2 style="margin:0 0 10px;font-size:1.05rem">정보 수정</h2><form class="form" id="pf">
    <label class="f">이름 (수료증 표기)<input id="eName" maxlength="40" value="${esc(p.name)}" required></label>
    <label class="check"><input type="checkbox" id="eOpt" ${p.optionalConsent ? "checked" : ""}> [선택] 휴대폰 번호·소속 수집·이용 동의 (끄면 두 정보가 즉시 지워져요)</label>
    <label class="f">소속<input id="eOrg" maxlength="40" value="${esc(p.org || "")}"></label>
    <label class="f">민주평통 소속 지역회의<select id="eOrgR">${[...DOMESTIC, ...OVERSEAS].map(r => `<option value="${r}" ${p.orgRegion === r ? "selected" : ""}>${r}지역회의</option>`).join("")}<option value="${ORG_NONE}" ${!p.orgRegion || p.orgRegion === ORG_NONE ? "selected" : ""}>${ORG_NONE}</option></select></label>
    <div id="eOrgCWrap">${orgCouncilField(p.orgRegion, p.orgCouncil, "eOrgC")}</div>
    <label class="f">참가 구분<select id="eType">${MEMBER_TYPES.map(t => `<option ${p.memberType === t ? "selected" : ""}>${t}</option>`).join("")}</select></label>
    <div id="eMemWrap">${memberFields(p, "e")}</div>
    <label class="f">거주 지역<select id="eRegion">${REGIONS.map(r => `<option ${p.region === r ? "selected" : ""}>${r}</option>`).join("")}</select></label>
    <label class="f">휴대폰 번호<input id="ePhone" inputmode="tel" value="${esc(p.phone || "")}"></label>
    <label class="check"><input type="checkbox" id="ePhoto" ${p.photoConsent ? "checked" : ""}> [선택] 행사 사진·영상 촬영 및 활용 동의</label>
    <label class="f">참여 방식<select id="eMode"><option value="onsite" ${p.mode !== "online" ? "selected" : ""}>부산 현장</option><option value="online" ${p.mode === "online" ? "selected" : ""}>온라인</option></select></label>
    <p class="err" id="eErr" role="alert"></p><button class="btn" type="submit">저장</button></form>`);
  $("#eType").onchange = () => { $("#eMemWrap").innerHTML = memberFields({ ...p, memberType: $("#eType").value }, "e"); };
  $("#eOrgR").onchange = () => { $("#eOrgCWrap").innerHTML = orgCouncilField($("#eOrgR").value, "", "eOrgC"); };
  $("#pf").onsubmit = async e => {
    e.preventDefault();
    const opt = $("#eOpt").checked;
    const d = { name: $("#eName").value.trim(), org: opt ? $("#eOrg").value.trim() : "", region: $("#eRegion").value, orgRegion: $("#eOrgR").value, orgCouncil: $("#eOrgR").value === ORG_NONE ? "" : ($("#eOrgC") ? $("#eOrgC").value.trim() : ""), memberType: $("#eType").value, memberTerm: $("#eTerm") ? $("#eTerm").value : "", memberNo: $("#eMemNo") ? $("#eMemNo").value.trim() : "", phone: opt ? $("#ePhone").value.trim() : "", mode: $("#eMode").value, optionalConsent: opt, photoConsent: $("#ePhoto").checked };
    if (!opt && ($("#eOrg").value.trim() || $("#ePhone").value.trim()) && !confirmedOpt) { confirmedOpt = true; return ($("#eErr").textContent = "선택 동의를 끄면 휴대폰 번호와 소속이 지워져요. 맞으면 저장을 한 번 더 눌러 주세요."); }
    if (!d.name) return ($("#eErr").textContent = "이름을 적어 주세요.");
    if (d.orgRegion !== ORG_NONE && !d.orgCouncil) return ($("#eErr").textContent = "소속 협의회를 골라 주세요.");
    // 자문위원 정보(기수·번호·소속)가 바뀌면 다시 인증 대기
    if (d.memberType !== "자문위원") { d.memberVerified = ""; d.memberTerm = ""; d.memberNo = ""; }
    else if (p.memberType !== "자문위원" || (p.memberTerm || "") !== d.memberTerm || (p.memberNo || "") !== d.memberNo || p.orgCouncil !== d.orgCouncil || p.orgRegion !== d.orgRegion) d.memberVerified = "pending";
    if (d.phone && !/^01[016789]-?\d{3,4}-?\d{4}$/.test(d.phone)) return ($("#eErr").textContent = "휴대폰 번호 형식을 확인해 주세요.");
    // 정원이 찬 뒤 온라인에서 현장으로 바꾸면 현장 대기자로 접수
    if (d.mode === "onsite" && p.mode === "online" && S.onsiteStats?.full) {
      if (!(await confirmSheet("현장 정원이 찼어요", `현장 ${ONSITE_CAP}명이 모두 찼어요. 현장으로 바꾸면 대기자로 접수되고, 자리가 나면 운영진이 안내해 드려요.`, "대기자로 바꾸기"))) return;
      d.onsiteWaitlist = true;
    }
    try { await B.updateProfile(d); Object.assign(S.profile, d); closeSheet(); render(); toast("저장했어요"); }
    catch (e2) { $("#eErr").textContent = "저장하지 못했어요. 다시 시도해 주세요."; }
  };
}

/* ───────── 도우미 ───────── */
let busy = false;
function ask(q) {
  q = q.trim(); if (!q || busy) return;
  busy = true; S.chat.push({ who: "me", text: q }); render();
  const c = $("#chat"); c.insertAdjacentHTML("beforeend", '<div class="msg ai typing"><i></i><i></i><i></i></div>'); c.lastElementChild.scrollIntoView({ block: "nearest" });
  const viewer = S.user;
  setTimeout(() => {
    busy = false;
    if (S.user !== viewer) return;
    const r = faqAnswer(toHelperQuery(q), { att: myAttended(), profile: S.profile, deepApp: S.deepApp, deepDeadline: S.deepDeadline, next: nextLecture(), fmtDate });
    S.chat.push({ who: "ai", text: r.a, src: r.src, ask: r.unknown ? q : null }); render();
    const c2 = $("#chat"); c2 && c2.lastElementChild.scrollIntoView({ block: "nearest", behavior: RM ? "auto" : "smooth" });
  }, RM ? 0 : 650);
}

/* ───────── 운영진 계산 ───────── */
function stats() {
  const n = S.users.length;
  const regions = new Set(S.users.map(u => u.region).filter(Boolean)).size;
  const past = S.lectures.filter(l => lectureState(l) !== "future");
  const rate = n && past.length ? Math.round(past.reduce((s, l) => s + S.allAtt.filter(a => a.lecture === l.n).length, 0) / (past.length * n) * 100) : 0;
  const per = S.users.map(u => { const att = attOf(u.uid); return { u, att, rem: remainingFor(att) }; });
  return {
    n, regions, rate,
    passed: per.filter(x => x.att.length >= PASS_COUNT).length,
    risk: per.filter(x => x.att.length < PASS_COUNT && x.att.length + x.rem === PASS_COUNT),
    lost: per.filter(x => x.att.length + x.rem < PASS_COUNT),
    per
  };
}
function allScores() { return [...((S.scoreBy || {}).예선 || []), ...((S.scoreBy || {}).본선 || [])]; }
function groupOf(i) { const g = PRELIM_GROUPS.find(x => x.teams.includes(i)); return g ? g.name : ""; }
function judgeTeams() {
  if (S.judge.round !== "본선") return TEAMS.map((_, i) => i);
  const f = prelimResult(allScores()).finalists;
  return f.length ? f : TEAMS.map((_, i) => i);
}
function rankTable(rows, mark, caption) {
  return `<div class="table-wrap" style="margin-top:8px" tabindex="0" role="region" aria-label="${esc(caption)}"><table><caption class="sr-only">${esc(caption)}</caption><thead><tr><th scope="col">순위</th><th scope="col">팀</th><th scope="col" class="r">심사</th><th scope="col" class="r">평균</th></tr></thead><tbody>${rows.map((r, k) => `<tr data-team="${r.i}"><td><span class="rank ${k === 0 && r.k ? "g1" : ""}">${k + 1}</span></td><td>${esc(r.name)}${mark(r, k)}</td><td class="r num">${r.k}</td><td class="r num">${r.k ? r.avg.toFixed(1) : "-"}</td></tr>`).join("")}</tbody></table></div>`;
}
function rankArea() {
  const all = allScores(), pre = prelimResult(all), J = S.judge;
  let body;
  if (J.round === "예선") {
    const cols = wide();   // 중간·넓은 화면: 조별 순위를 나란히 (순위가 오른쪽 좁은 칸으로 가는 3열 배치에서는 화면 규칙이 1열로 돌린다)
    body = pre.groups.map(g => `${cols ? "<div>" : ""}<h3 class="sub-h">${esc(g.name)}</h3>${rankTable(g.rows, r => pre.finalists.includes(r.i) ? ' <span class="pill p-ok">본선</span>' : pre.honorable.includes(r.i) ? ' <span class="pill p-gold">장려(안)</span>' : "", `예선 ${g.name} 순위`)}${cols ? "</div>" : ""}`).join("");
    if (cols) body = `<div class="rank-groups">${body}</div>`;
  } else {
    const fin = finalResult(all, pre.finalists);
    body = fin.length ? rankTable(fin, r => r.award ? ` <span class="pill p-gold">${esc(r.award.name)}</span>` : "", "본선 순위") : '<p class="small muted">예선 점수가 모이면 본선 진출 팀이 정해져요.</p>';
  }
  const board = awardBoard(all);
  return `<div class="row between"><h2 style="margin:0">실시간 순위 · ${J.round}</h2><span class="pill p-ok">자동 집계</span></div>${body}
    <h3 class="sub-h">시상 결과(안)</h3>
    ${board.length ? `<div class="list small">${board.map(b => `<div class="li"><div class="body"><div class="k">${esc(b.award.name)} · ${esc(b.team)}</div><div class="muted">${esc(b.award.round)} 평균 ${b.avg.toFixed(1)}점 · 상금 ${prizeLabel(b.award.prize)}(안)</div></div></div>`).join("")}</div>` : '<p class="small muted" style="margin:0">본선 점수가 모이면 상별 수상 팀이 자동으로 채워져요.</p>'}
    <p class="small muted" style="margin:10px 0 0"><span>${esc(AWARD_NOTE)}</span> <span>최종 수상은 심사위원회 의결로 확정해요.</span></p>`;
}
function awardsTable() {
  return `<div class="table-wrap" style="margin-top:8px" tabindex="0" role="region" aria-label="심화과정 시상 체계(안)"><table><caption class="sr-only">심화과정 시상 체계(안)</caption><thead><tr><th scope="col">상</th><th scope="col">대상</th><th scope="col" class="r">상금(팀당)</th></tr></thead><tbody>${AWARDS.map(a => `<tr><td>${esc(a.name)}</td><td>${a.round === "본선" ? `본선 ${a.rank}위` : `예선 우수 ${a.teams}팀`}</td><td class="r num">${prizeLabel(a.prize)}</td></tr>`).join("")}</tbody></table></div>
    <p class="small muted" style="margin:8px 0 0">${esc(AWARD_NOTE)}</p>`;
}
function csvExport() {
  const head = ["수강번호", "이름", "이메일", "출생연도", "지역", "민주평통 소속", "참가 구분", "자문위원 기수", "자문위원 인증", "소속", "연락처", "참여방식", ...LECTURES.map(l => `${l.n}강`), "출석 수", "수료", "심화 지원", "심화 결과", "선택 동의", "사진 동의", "신청일"];
  const lines = [head];
  S.users.forEach(u => {
    const att = attOf(u.uid), d = S.deepApps.find(a => a.uid === u.uid);
    const m = l => { const r = S.allAtt.find(a => a.uid === u.uid && a.lecture === l.n); return r ? (r.method === "online" ? "온라인" : r.method === "manual" ? "수동" : "현장") : ""; };
    lines.push([u.no, u.name, u.email, u.birthYear, u.region, affiliationLabel(u), u.memberType || "", u.memberType === "자문위원" ? u.memberTerm || "" : "", u.memberType === "자문위원" ? ({ verified: "인증", rejected: "반려" }[u.memberVerified] || "대기") : "", u.org, u.phone, u.mode === "online" ? "온라인" : "현장", ...LECTURES.map(m), att.length, att.length >= PASS_COUNT ? "Y" : "N", d ? "Y" : "N", d ? DEEP_STATUS[d.status] || "" : "", u.optionalConsent ? "Y" : "N", u.photoConsent ? "Y" : "N", u.createdAt ? fmtTime(u.createdAt) : ""]);
  });
  const csv = "﻿" + lines.map(r => r.map(v => { v = String(v ?? ""); if (/^[=+\-@]/.test(v)) v = "'" + v; return /[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v; }).join(",")).join("\r\n");
  const name = `평화학교_참가자_${todayStr()}.csv`;
  try {
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a"); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
    toast(`${S.users.length}명 명단을 내려받았어요`);
  } catch (e) { copyText(csv, "명단을 복사했어요. 엑셀에 붙여 넣으세요."); }
}
function reportDraft() {
  const st = stats(), sel = S.deepApps.filter(a => a.status === "selected").length;
  const byRegion = {}; S.users.forEach(u => (byRegion[u.region] = (byRegion[u.region] || 0) + 1));
  const top = Object.entries(byRegion).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([r, k]) => `${r} ${k}명`).join(", ");
  const online = S.users.filter(u => u.mode === "online").length;
  const byAff = {}; S.users.forEach(u => { const c = affiliationLabel(u); byAff[c] = (byAff[c] || 0) + 1; });
  const affLine = Object.entries(byAff).sort((a, b) => b[1] - a[1]).map(([c, k]) => `${c === ORG_ROOT ? "소속 없음(일반 청년)" : c} ${k}명`).join(", ");
  const byType = MEMBER_TYPES.map(t => `${t} ${S.users.filter(u => u.memberType === t).length}명`).join(", ") + ` (자문위원 인증 ${S.users.filter(u => u.memberType === "자문위원" && u.memberVerified === "verified").length}명, 대기 ${S.users.filter(isPendingMember).length}명)`;
  const t = `${APP.year} ${APP.name} 결과보고(초안)
작성 기준일: ${fmtDate(todayStr())} / 앱 집계 자동 작성, 담당자 검토 후 확정

1. 참가 현황
 - 기본과정 신청: ${st.n}명 (${st.regions}개 시·도, 온라인 희망 ${online}명)
 - 지역 분포 상위: ${top || "-"}
 - 민주평통 소속별: ${affLine || "-"}
 - 참가 구분: ${byType}

2. 출결 현황
${S.lectures.map(l => { const k = S.allAtt.filter(a => a.lecture === l.n); return ` - ${l.n}강 ${fmtDate(l.date)} 「${l.title}」: ${k.length}명 (현장 ${k.filter(a => a.method !== "online").length}, 온라인 ${k.filter(a => a.method === "online").length})`; }).join("\n")}
 - 지난 강의 평균 출석률: ${st.rate}%

3. 수료
 - 수료 요건(${LECTURES.length}강 중 ${PASS_COUNT}강) 충족: ${st.passed}명 (수료율 ${st.n ? Math.round(st.passed / st.n * 100) : 0}%)

4. 심화과정
 - 지원 ${S.deepApps.length}명 / 선발 ${sel}명 (정원 ${DEEP.cap}명) / 예비 ${S.deepApps.filter(a => a.status === "waitlist").length}명

5. 참가자 문의
 - 앱 문의 ${S.questions.length}건 (답변 완료 ${S.questions.filter(q => q.answer).length}건)

※ 만족도 조사 결과와 정성 평가는 담당자가 덧붙여 주세요.`;
  sheet(`<h2 style="margin:0 0 6px;font-size:1.05rem">결과보고서 초안</h2><p class="small muted" style="margin:0 0 10px">앱에 쌓인 숫자로 채운 초안이에요. 복사해서 한글 문서에 붙여 넣으세요.</p><textarea id="rpt" rows="16" style="width:100%;font-size:.8rem;padding:10px;border-radius:12px;border:1px solid var(--line);background:var(--surface)">${esc(t)}</textarea><button class="btn block" style="margin-top:10px" id="cpRpt">복사</button>`);
  $("#cpRpt").onclick = () => copyText(t, "복사했어요", $("#rpt"));
}
async function myDataExport() {
  const data = { 안내: `${APP.org} ${APP.name} 개인정보 열람 (개인정보 보호법 제35조)`, 내려받은_시각: fmtTime(Date.now()), 계정: { id: S.user.uid, 이메일: S.user.email }, 신청서: S.profile, 출결: S.myAtt.map(a => ({ 강: a.lecture, 방식: a.method, 일시: fmtTime(a.at) })), 심화과정_지원서: S.deepApp, 문의: S.myQs.map(q => ({ 내용: q.text, 답변: q.answer || "", 일시: fmtTime(q.at) })) };
  const json = JSON.stringify(data, (k, v) => (v && typeof v === "object" && typeof v.toMillis === "function" ? fmtTime(v.toMillis()) : v), 2);
  try {
    const url = URL.createObjectURL(new Blob([json], { type: "application/json" }));
    const a = document.createElement("a"); a.href = url; a.download = `내정보_${todayStr()}.json`; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000); toast("내 정보를 내려받았어요");
  } catch (e) { sheet(`<h2 style="margin:0 0 6px;font-size:1.05rem">내 정보</h2><textarea id="myj" rows="14" style="width:100%;font-size:.75rem">${esc(json)}</textarea>`); }
}
async function copyText(t, msg, el) {
  try { await navigator.clipboard.writeText(t); toast(msg); }
  catch (e) { if (el) { el.focus(); el.select(); } toast("길게 눌러 직접 복사해 주세요"); }
}
// 참가자 상세: 좁은 화면에서는 창, 중간·넓은 화면에서는 명단 옆 상세 칸 (내용과 동작은 같다)
function userDetailHtml(uid) {
  const u = S.users.find(x => x.uid === uid); if (!u) return "";
  const att = attOf(uid), isSt = S.staffList.some(s => s.id === uid), d = S.deepApps.find(a => a.uid === uid);
  return `<div class="row between"><h2 style="margin:0;font-size:1.05rem"><span data-noi18n>${esc(u.name)}</span></h2><span class="pill p-gold">${esc(u.no)}</span></div>
  <dl class="kv" style="margin-top:10px"><dt>이메일</dt><dd>${esc(u.email)}</dd><dt>출생</dt><dd>${esc(u.birthYear)}년</dd><dt>민주평통</dt><dd>${esc(affiliationLabel(u))}</dd><dt>구분</dt><dd>${esc(memberLabel(u))}${u.memberType === "자문위원" && u.memberNo ? ` · 위촉 번호 ${esc(u.memberNo)}` : ""}</dd><dt>지역</dt><dd>${esc(u.region)}</dd><dt>소속</dt><dd>${esc(u.org || "-")}</dd><dt>연락처</dt><dd>${esc(u.phone || "-")}</dd><dt>참여</dt><dd>${modeLabel(u)}</dd><dt>사진 동의</dt><dd>${u.photoConsent ? "동의" : "미동의"}</dd><dt>심화</dt><dd>${d ? DEEP_STATUS[d.status] : "미지원"}</dd></dl>
  <h3 style="margin:14px 0 6px;font-size:.9rem">출결 (눌러서 수동 처리)</h3>
  <div class="row" style="gap:6px">${LECTURES.map(l => `<button class="dot ${att.includes(l.n) ? "done" : ""}" style="flex:1;border:0;cursor:pointer" data-man="${l.n}" aria-pressed="${att.includes(l.n)}" aria-label="${l.n}강 ${att.includes(l.n) ? "출석 취소" : "출석 처리"}">${l.n}</button>`).join("")}</div>
  <p class="small muted" style="margin:8px 0 0">휴대폰 분실, 중계 접속 확인 등 예외 상황에만 쓰세요. 처리한 운영진이 함께 기록돼요.</p>
  ${u.memberType === "자문위원" ? `<h3 style="margin:14px 0 6px;font-size:.9rem">자문위원 인증</h3><p class="small muted" style="margin:0 0 8px">${esc(affiliationLabel(u))} ${esc(u.memberTerm || "")} 자문위원 명단과 이름·소속이 맞는지 확인한 뒤 눌러 주세요.</p><div class="row wrap" style="gap:8px">${u.memberVerified === "verified" ? '<button class="btn ghost mini" data-ver="pending">인증 취소</button>' : '<button class="btn mini" data-ver="verified">자문위원 인증</button><button class="btn ghost mini" data-ver="rejected">명단에 없음 (반려)</button>'}</div>` : ""}
  ${u.mode !== "online" ? `<div class="row wrap" style="gap:8px;margin-top:12px">${u.onsiteWaitlist ? '<span class="pill p-warn">현장 대기</span>' : ""}<button class="btn ghost mini" id="toOnline">온라인으로 전환</button></div>` : ""}
  <div class="row wrap" style="gap:8px;margin-top:12px">${isSt || !isAdmin() ? "" : '<button class="btn ghost mini" id="mkStaff">운영진으로 지정</button><button class="btn ghost mini" id="mkJudge">심사위원으로 지정</button>'}</div>`;
}
function bindUserDetail(uid, root, inSheet) {
  const u = S.users.find(x => x.uid === uid); if (!u || !root) return;
  const one = sel => root.querySelector(sel), all = sel => [...root.querySelectorAll(sel)];
  const tOn = one("#toOnline");
  tOn && (tOn.onclick = async () => { if (!(await confirmSheet("온라인 참여로 바꿀까요?", `${u.name}님의 참여 방식이 온라인으로 바뀌고 현장 자리가 하나 비어요.`, "바꾸기"))) return; try { await B.setParticipantMode(uid, "online"); toast("온라인 참여로 바꿨어요"); if (inSheet) closeSheet(); } catch { toast("처리하지 못했어요"); } });
  const mj = one("#mkJudge");
  mj && (mj.onclick = async () => { if (!(await confirmSheet("심사위원으로 지정할까요?", `${u.name}님은 해커톤 심사 화면만 쓸 수 있고, 참가자 개인정보는 볼 수 없어요.`, "지정하기"))) return; try { await B.addStaff(uid, u.name, "judge"); toast("심사위원으로 지정했어요"); } catch (e) { toast("지정하지 못했어요"); } });
  all("[data-ver]").forEach(b => (b.onclick = async () => {
    const v = b.dataset.ver;
    try { await B.setMemberVerified(uid, v); const t = S.users.find(x => x.uid === uid); if (t) t.memberVerified = v; toast(v === "verified" ? `${u.name}님을 자문위원으로 인증했어요` : v === "rejected" ? "인증을 반려했어요" : "인증을 취소했어요"); if (inSheet) { closeSheet(); render(); } else redraw(); }
    catch (e) { console.error(e); toast("처리하지 못했어요"); }
  }));
  all("[data-man]").forEach(b => (b.onclick = async () => {
    const n = +b.dataset.man, on = attOf(uid).includes(n);
    try { if (on) await B.removeAttendance(uid, n); else await B.recordAttendance(uid, n, "manual"); toast(`${u.name} ${n}강 ${on ? "출석 취소" : "출석 처리"}`); b.classList.toggle("done", !on); b.setAttribute("aria-pressed", !on); }
    catch (e) { toast("처리하지 못했어요"); }
  }));
  const mk = one("#mkStaff");
  mk && (mk.onclick = async () => { if (!(await confirmSheet("운영진으로 지정할까요?", `${u.name}님이 모든 참가자 정보와 출결을 보고 고칠 수 있게 돼요.`, "지정하기"))) return; try { await B.addStaff(uid, u.name, "staff"); toast("운영진으로 지정했어요"); } catch (e) { toast("지정하지 못했어요"); } });
}
function userSheet(uid) {
  const html = userDetailHtml(uid); if (!html) return;
  sheet(html, null, { kind: "user", id: uid });
  bindUserDetail(uid, $("#sheetHost .sheet"), true);
}
// 참가자 고르기: 좁은 화면은 창, 중간·넓은 화면은 오른쪽 상세 칸
function openUser(uid) {
  if (!wide()) return userSheet(uid);
  pickDetail("user", uid);
  redraw("#detailPane");
}

/* ───────── QR 스캐너 ───────── */
let camera = null, cameraClosing = Promise.resolve(), qrLibrary = null;
function loadQrLibrary() {
  if (!qrLibrary) qrLibrary = import("../vendor/qr.js").catch(error => { qrLibrary = null; throw error; });
  return qrLibrary;
}
function showScanResult(message, state = "info") {
  const status = $("#scanResult");
  if (!status) return;
  status.textContent = message;
  status.dataset.state = state;
  status.hidden = !message;
}
function setCameraButton(button, state) {
  button.disabled = state === "opening";
  button.setAttribute("aria-pressed", String(state === "on"));
  button.textContent = state === "on" ? "카메라 끄기" : state === "opening" ? "카메라 준비 중…" : "카메라 켜기";
}
async function startScanner() {
  const button = $("#camBtn"), reader = $("#reader");
  if (camera || !button || !reader || document.hidden || S.role !== "a" || S.tab.a !== "scan") return;
  if (!LS.get("camNotice", false)) {
    sheet(`<h2>카메라 접근권한 안내</h2><p class="small">참가자의 QR 수강증을 읽을 때만 카메라를 사용해요. 영상은 저장하거나 전송하지 않아요.</p><p class="small muted">수강번호로도 출석을 처리할 수 있어요. 카메라 권한은 휴대폰 설정에서 바꿀 수 있어요.</p><button class="btn block" id="camOk">확인하고 카메라 켜기</button>`);
    $("#camOk").onclick = () => { LS.set("camNotice", true); closeSheet(); void startScanner(); };
    return;
  }
  const session = { reader, button, scanner: null, started: false, lastCode: "", lastAt: 0, checking: false };
  camera = session;
  showScanResult("");
  setCameraButton(button, "opening");
  session.ready = (async () => {
    await cameraClosing;
    const Scanner = window.Html5Qrcode || (await loadQrLibrary()).Html5Qrcode;
    if (camera !== session) return;
    reader.hidden = false;
    session.scanner = new Scanner("reader", { verbose: false });
    await session.scanner.start({ facingMode: "environment" }, {
      fps: 10,
      qrbox(w, h) { const size = Math.floor(Math.min(w, h) * .7); return { width: size, height: size }; }
    }, text => void onScan(session, text), () => {});
    session.started = true;
  })();
  try {
    await session.ready;
    if (camera === session) setCameraButton(button, "on");
  } catch {
    if (camera === session) {
      stopScanner();
      showScanResult("카메라를 열지 못했어요. 연결과 카메라 권한을 확인하거나 수강번호를 입력해 주세요.", "warn");
    }
  }
}
function stopScanner() {
  const session = camera;
  if (!session) return;
  camera = null;
  // If permission is still pending, release its stream as soon as startup settles.
  const waitForRelease = session.ready.catch(() => {}).then(async () => {
    const stream = session.reader.querySelector("video")?.srcObject;
    try {
      if (session.started) await session.scanner.stop();
      session.scanner?.clear();
    } catch {
      session.reader.textContent = "";
    } finally {
      stream?.getTracks().forEach(track => track.stop());
    }
  });
  cameraClosing = waitForRelease;
  session.reader.hidden = true;
  setCameraButton(session.button, "off");
}
document.addEventListener("visibilitychange", () => { if (document.hidden) stopScanner(); });
window.addEventListener("pagehide", stopScanner);
async function onScan(session, rawText) {
  if (camera !== session || !session.started || session.checking) return;
  const text = rawText.trim(), now = Date.now();
  if (text === session.lastCode && now - session.lastAt < 4000) return;
  session.lastCode = text;
  session.lastAt = now;
  const match = /^PSB1:([A-Za-z0-9_-]{6,128})$/.exec(text);
  if (!match) { showScanResult("평화학교 QR 수강증을 화면 중앙에 맞춰 주세요.", "warn"); return; }
  session.checking = true;
  try { await checkIn(match[1], "qr"); }
  finally { session.checking = false; }
}
async function checkIn(uid, method) {
  const u = S.users.find(x => x.uid === uid);
  if (!u) { showScanResult("등록되지 않은 참가자예요. 수강 신청 여부를 확인해 주세요.", "warn"); return false; }
  const n = S.scanLecture, revision = S.scanRevision || 0, status = $("#scanResult");
  const current = () => status?.isConnected && (S.scanRevision || 0) === revision;
  showScanResult("출석 저장 중…");
  try {
    const r = await B.recordAttendance(uid, n, method);
    if (current()) {
      showScanResult(r.duplicate ? `${u.name}님은 ${n}강 출석이 이미 기록되어 있어요.` : `${u.name}님 · ${n}강 출석 완료${u.onsiteWaitlist ? " (현장 대기자: 좌석 확인 필요)" : u.mode === "online" ? " (온라인 신청자)" : ""}`, r.duplicate || u.onsiteWaitlist ? "warn" : "ok");
      navigator.vibrate?.(r.duplicate ? [40, 40, 40] : 80);
    }
    return true;
  } catch {
    if (current()) showScanResult("출석을 저장하지 못했어요. 인터넷에 연결한 뒤 다시 시도해 주세요.", "warn");
    return false;
  }
}
const PARTIAL = {
  // 심사: 다른 자료(공지·참가자 등)가 바뀌어도 채점표를 다시 그리지 않는다
  judge() { refreshScores(); },
  scan() {
    const n = S.scanLecture, list = S.allAtt.filter(a => a.lecture === n);
    const on = list.filter(a => a.method !== "online").length;
    const c = $("#scanCount"); if (!c) return;
    $("#scanLectureTitle").textContent = S.lectures.find(l => l.n === n)?.title || "";
    Array.from($("#scanL").options).forEach((option, index) => {
      const lecture = S.lectures[index];
      const label = `${lecture.n}강 · ${fmtDate(lecture.date)}`;
      if (option.textContent !== label) option.textContent = label;
    });
    const ca = $("#codeArea"); if (ca) { const html = codeArea(n); if (ca.dataset.h !== html) { ca.innerHTML = html; ca.dataset.h = html; bindCodeArea(); } }
    c.textContent = on; $("#scanBar").style.width = Math.min(100, on / ONSITE_CAP * 100) + "%";
    $("#scanOnline").textContent = `온라인 ${list.length - on}명 별도`;
    const rc = $("#recent");
    if (rc) {
      rc.innerHTML = list.sort((a, b) => b.at - a.at).slice(0, 8).map(a => { const u = S.users.find(x => x.uid === a.uid); return `<div class="li"><span class="pill p-ok">${fmtTime(a.at).split(" ").pop()}</span><div class="body">${esc(u ? u.name + " · " + u.no : "참가자")} · ${a.method === "online" ? "온라인" : a.method === "manual" ? "수동" : "현장"}</div></div>`; }).join("") || '<p class="small muted">아직 출석한 사람이 없어요.</p>';
    }
  }
};

function bindOnline(button) {
  if (!button) return;
  button.onclick = async () => {
    if (S.onlineSending) return;
    const l = onlineLecture();
    if (!l) { refresh(); return toast("현재 온라인 출석 가능 시간이 아니에요."); }
    const uid = S.user.uid;
    S.onlineSending = true;
    S.onlineStatus = "출석 저장 중…";
    refresh();
    try {
      let result;
      try { result = await B.checkInOnline(l.n); }
      catch (first) {
        // 운영진이 확인 코드를 켠 강의는 코드가 있어야 인정됨 → 코드를 받아 한 번 더
        if (first.code !== "permission-denied") throw first;
        S.onlineStatus = "확인 코드를 입력해 주세요."; refresh();
        const code = await askOnlineCode(l.n);
        if (!code) { if (S.user?.uid === uid) S.onlineStatus = "출석하지 않았어요. 확인 코드를 받은 뒤 다시 눌러 주세요."; return; }
        S.onlineStatus = "출석 저장 중…"; refresh();
        result = await B.checkInOnline(l.n, code);
      }
      if (S.user?.uid === uid) S.onlineStatus = result?.duplicate ? "이미 출석이 기록됐어요." : "출석 저장 완료";
    } catch (error) {
      if (S.user?.uid === uid) S.onlineStatus = error.code === "permission-denied"
        ? "출석이 인정되지 않았어요. 확인 코드와 강의 시간, 기기의 날짜·시간을 확인해 주세요."
        : "저장하지 못했어요. 연결을 확인한 뒤 다시 시도해 주세요.";
    } finally {
      if (S.user?.uid === uid) { S.onlineSending = false; refresh(); }
    }
  };
}

/* ───────── 이벤트 연결 ───────── */
function bindCommon(v) {
  v.querySelectorAll("[data-lec]").forEach(b => (b.onclick = () => openLecture(+b.dataset.lec)));
  v.querySelectorAll("[data-quick]").forEach(b => (b.onclick = () => go(b.dataset.quick)));
}
const BIND = {
  home() {
    $("#allNoti").onclick = openNotices;
    const hs = $("#homeSurvey"); if (hs) hs.onclick = () => surveySheet(pendingSurvey());
    const its = homeItems();
    $$("[data-home-inbox]").forEach(b => (b.onclick = () => openInboxItem(its[+b.dataset.homeInbox])));
    bindOnline($("#homeOnline"));
    const vOk = $("#vOk");
    if (vOk) { $("#vPv").onclick = privacySheet; $("#vTm").onclick = termsSheet; vOk.onclick = async () => { try { await B.updateProfile({ privacyVersion: APP.privacyVersion, termsVersion: APP.termsVersion }); Object.assign(S.profile, { privacyVersion: APP.privacyVersion, termsVersion: APP.termsVersion }); render(); } catch (e) { toast("저장하지 못했어요"); } }; }
    const a = $("#applyBtn"); a && (a.onclick = deepForm);
    const e = $("#editDeep"); e && (e.onclick = deepForm);
  },
  sched() {
    $$("[data-ssub]").forEach(b => (b.onclick = () => { S.schedSub = b.dataset.ssub; render(); }));
    const sb = $("#detailPane #surveyBtn"); if (sb) sb.onclick = () => surveySheet(shownLecture().n);
    const a = $("#applyBtn"); a && (a.onclick = deepForm);
    const e = $("#editDeep"); e && (e.onclick = deepForm);
  },
  att() {
    $("#copyEnrollmentNo").onclick = () => copyText(S.profile.no, "수강번호를 복사했어요");
    $("#attendanceHelp").onclick = () => { go("ai"); $("#helpText").focus(); };
    bindOnline($("#onlineBtn"));
  },
  ai() {
    const form = $("#helpForm"), field = $("#helpText");
    field.oninput = () => { S.helpDraft = field.value; };
    form.onsubmit = async event => {
      event.preventDefault();
      if (S.helpSending) return;
      const text = field.value.trim(), error = $("#helpError"), button = form.querySelector("button");
      error.hidden = true;
      if (!text) { error.textContent = "문의 내용을 적어 주세요."; error.hidden = false; return; }
      const uid = S.user.uid;
      S.helpSending = true;
      button.disabled = true;
      button.textContent = "보내는 중…";
      let sent = false;
      try {
        if (S.helpRequest?.text !== text) S.helpRequest = { id: newRequestId(), text };
        await B.askQuestion(text, S.helpRequest.id);
        if (S.user?.uid !== uid) return;
        S.helpRequest = null;
        sent = true;
        if (S.helpDraft.trim() === text) {
          S.helpDraft = "";
          const currentField = $("#helpText");
          if (currentField?.value.trim() === text) {
            currentField.value = "";
            currentField.blur();
          }
        }
        toast("문의가 접수됐어요. 내 문의에서 답변을 확인할 수 있어요.");
      } catch {
        if (S.user?.uid !== uid) return;
        const currentError = $("#helpError");
        if (currentError) {
          currentError.textContent = "문의를 보내지 못했어요. 인터넷을 확인하고 다시 보내 주세요.";
          currentError.hidden = false;
        }
      } finally {
        if (S.user?.uid === uid) {
          S.helpSending = false;
          if (sent && $("#helpForm")) refresh();
          const currentButton = $("#helpForm button");
          if (currentButton) {
            currentButton.disabled = false;
            currentButton.textContent = sent ? "문의 보내기" : "다시 보내기";
          }
        }
      }
    };
    $$("[data-q]").forEach(b => (b.onclick = () => ask(b.dataset.q)));
    $$("[data-notice]").forEach(b => (b.onclick = () => { const n = visibleNotices().find(x => x.id === b.dataset.notice); n && openInboxItem(noticeItem(n)); }));
    const mn = $("#moreNews"); if (mn) mn.onclick = () => { S.newsLimit = (S.newsLimit || 5) + 10; render(); };
    $("#chatForm").onsubmit = e => { e.preventDefault(); const v = $("#chatIn").value; $("#chatIn").value = ""; $("#chatIn").blur(); ask(v); };
    $$("[data-askq]").forEach(b => (b.onclick = async () => {
      const m = S.chat[+b.dataset.askq]; if (!m || !m.ask) return;
      b.disabled = true;
      const uid = S.user.uid;
      m.requestId ??= newRequestId();
      try { await B.askQuestion(m.ask.slice(0, 500), m.requestId); if (S.user?.uid !== uid) return; m.ask = null; S.chat.push({ who: "ai", text: "운영진에게 전달했어요. 답변이 오면 아래 '내 문의'에 보여요." }); render(); }
      catch (e) { b.disabled = false; toast("전달하지 못했어요"); }
    }));
  },
  me() {
    $("#editBtn").onclick = editProfileSheet;
    const pb = $("#printBtn"); pb && (pb.onclick = () => printCert(S.profile));
    $("#lgT").onchange = e => { LS.set("large", e.target.checked); applyPrefs(); };
    if ($("#relBtn")) $("#relBtn").onclick = releaseSheet;
    const pt = $("#pushT");
    if (pt) pt.onchange = async () => {
      try {
        if (pt.checked) { await B.enablePush(); S.pushOn = true; toast("휴대폰 알림을 켰어요"); }
        else { await B.disablePush(); S.pushOn = false; toast("휴대폰 알림을 껐어요"); }
      } catch (e) { pt.checked = false; S.pushOn = false; toast(e.code === "denied" ? "알림을 허용하지 않아 켜지 못했어요" : "이 브라우저에서는 알림을 켤 수 없어요"); }
      S.pushSupport = await B.pushSupport(); render();
    };
    const rem = $("#remT");
    if (rem) rem.onchange = async e => {
      if (e.target.checked) {
        const ok = await enableReminders(S.lectures).catch(() => false);
        LS.set("remind", ok); e.target.checked = ok;
        toast(ok ? "강의 알림을 켰어요" : "알림 권한이 없어 켜지 못했어요. 휴대폰 설정에서 알림을 허용해 주세요.", 3600);
      } else { LS.set("remind", false); await disableReminders(S.lectures).catch(() => {}); toast("강의 알림을 껐어요"); }
    };
    $$("[data-theme-set]").forEach(b => (b.onclick = () => { LS.set("theme", b.dataset.themeSet); applyPrefs(); render(); }));
    $("#cpUid").onclick = () => copyText(S.user.uid, "계정 ID를 복사했어요");
    $("#pvBtn2").onclick = privacySheet; $("#tmBtn2").onclick = termsSheet; $("#pmBtn2").onclick = permSheet; $("#dlBtn").onclick = myDataExport;
    $("#outBtn").onclick = async () => { if (await confirmSheet("로그아웃할까요?", B.seeded ? "시연 첫 화면으로 돌아가요." : "다시 들어오려면 이메일과 비밀번호가 필요해요.", "로그아웃")) B.signOut(); };
    $("#delBtn").onclick = accountRemovalSheet;
    // 넓은 화면의 묶음 메뉴: 누르면 그 묶음으로 가고, 본문을 밀면 지금 보는 묶음에 표시가 따라온다
    const jumps = $$("[data-jump]");
    if (!jumps.length) return;
    const v = $("#view"), secs = jumps.map(b => v.querySelector(`[data-sec="${b.dataset.jump}"]`));
    let hold = 0;
    const show = cur => jumps.forEach((b, i) => { if (i === cur) b.setAttribute("aria-current", "true"); else b.removeAttribute("aria-current"); });
    const mark = () => {
      if (Date.now() < hold) return;
      const line = v.getBoundingClientRect().top + 40;
      let cur = 0;
      secs.forEach((sec, i) => { if (sec && sec.getBoundingClientRect().top <= line) cur = i; });
      if (v.scrollTop > 0 && v.scrollTop + v.clientHeight >= v.scrollHeight - 2) cur = secs.length - 1;
      show(cur);
    };
    jumps.forEach((b, i) => (b.onclick = () => {
      const sec = secs[i]; if (!sec) return;
      hold = Date.now() + 800; show(i);
      sec.setAttribute("tabindex", "-1");
      sec.scrollIntoView({ block: "start", behavior: RM ? "auto" : "smooth" });
      sec.focus({ preventScroll: true });
    }));
    v.onscroll = mark;
    mark();
  },
  dash() {
    const st = stats();
    const riskSheet = () => sheet(`<h2 style="margin:0 0 8px;font-size:1.05rem">수료 위험 ${st.risk.length}명</h2><p class="small muted" style="margin:0 0 10px">남은 강의를 모두 출석해야 수료할 수 있어요.</p><div class="list small">${st.risk.map(x => `<div class="li"><div class="body"><div class="k"><span data-noi18n>${esc(x.u.name)}</span> · ${esc(x.u.no)}</div><div class="muted">${esc(x.u.phone || x.u.email)}</div></div><span class="pill p-warn">${x.att.length}/${LECTURES.length}</span></div>`).join("")}</div><button class="btn block" type="button" id="riskNudge" style="margin-top:12px">독려 공지 쓰기</button>`) || ($("#riskNudge").onclick = () => { closeSheet(); nudge(); });
    const nudge = () => { S.notiDraft = { title: "[수료 안내] 남은 강의를 꼭 챙겨 주세요", body: "남은 강의를 모두 들으면 수료할 수 있어요. 현장 참석이 어렵다면 온라인 출석도 인정돼요." }; go("noti"); };
    $("#csvBtn").onclick = csvExport;
    $("#reportBtn").onclick = reportDraft;
    if ($("#errBtn")) $("#errBtn").onclick = () => sheet(`<h2 style="margin:0 0 8px;font-size:1.05rem">운영 오류 기록</h2><p class="small muted" style="margin:0 0 10px">앱이 스스로 남긴 오류예요. 개인정보는 지운 뒤 저장돼요. 정보화 담당이 주 1회 확인해요.</p><div class="list small">${(S.errors || []).slice(0, 30).map(e => `<div class="li"><div class="body"><div class="k" data-noi18n>${esc(e.msg)}</div><div class="small muted">${fmtTime(e.at)} · ${esc(e.where || "-")} · ${esc(e.ver || "")}</div></div></div>`).join("") || '<p class="small muted">기록이 없어요.</p>'}</div>`);
    $$("[data-todo]").forEach(b => (b.onclick = () => {
      const t = b.dataset.todo, k = b.dataset.todoSub;
      if (t === "risk") return st.risk.length ? riskSheet() : toast("수료 위험 참가자가 없어요");
      if (t === "people") { S.peopleSub = k === "approvals" ? "approvals" : "list"; if (k === "verify") S.peopleF = "verify"; }
      if (t === "course") S.courseSub = k || "lec";
      go(t);
    }));
  },
  lec() {
    $$("[data-schedform]").forEach(f => (f.onsubmit = async e => {
      e.preventDefault();
      const n = +f.dataset.schedform, old = S.lectures.find(x => x.n === n);
      const t = parseLectureForm({ date: f.date.value, start: f.start.value, end: f.end.value });
      if (!t) return toast("날짜와 시각을 확인해 주세요(12시간 이내)");
      const title = f.title.value.trim(), place = f.place.value.trim();
      if (!(await confirmSheet(`${n}강 일정을 바꿀까요?`, `${fmtDate(f.date.value)} ${f.start.value}~${f.end.value} · ${title || old.title}${place ? ` · ${place}` : ""}`, "저장"))) return;
      try {
        await B.saveLectureSchedule(n, { ...t, title: title === LECTURES.find(x => x.n === n)?.title ? "" : title, place });
        if (f.notify.checked) await B.addNotice({ title: `[일정 변경] ${n}강 ${title || old.title}`.slice(0, 60), body: `${n}강 일정이 바뀌었어요.\n${fmtDate(f.date.value)} ${f.start.value}~${f.end.value} · ${place || VENUE}\n앱의 강의 알림도 새 일정으로 맞춰져요.`, audience: "all" });
        toast(`${n}강 일정을 저장했어요${f.notify.checked ? " · 공지도 올렸어요" : ""}`);
      } catch (e2) { toast("저장하지 못했어요"); }
    }));
    $$("[data-lecturerform]").forEach(f => (f.onsubmit = async e => {
      e.preventDefault();
      const n = +f.dataset.lecturerform, name = f.name.value.trim(), bio = f.bio.value.trim(), photo = f.photo.value.trim();
      if (!name) return toast("강사 이름을 적어 주세요");
      if (photo && !/^https:\/\/\S{1,480}$/.test(photo)) return toast("사진은 https:// 로 시작하는 주소만 넣을 수 있어요");
      if (!f.consent.checked) return toast("강사 게시 동의를 먼저 확인해 주세요");
      try { await B.saveLecturer(n, { name, bio, photo }); toast(`${n}강 강사 소개를 저장했어요`); } catch { toast("저장하지 못했어요"); }
    }));
    $$("[data-lecturer-del]").forEach(b => (b.onclick = async () => { if (!(await confirmSheet("강사 소개를 지울까요?", "참가자 화면에는 '섭외 중'으로 보여요.", "지우기", true))) return; try { await B.saveLecturer(+b.dataset.lecturerDel, { name: "" }); toast("지웠어요"); } catch { toast("지우지 못했어요"); } }));
    $$("[data-linkform]").forEach(f => (f.onsubmit = async e => {
      e.preventDefault();
      const n = +f.dataset.linkform, material = f.material.value.trim(), replay = f.replay.value.trim();
      if ([material, replay].some(v => v && !/^https:\/\/\S{1,490}$/.test(v))) return toast("https:// 로 시작하는 주소만 넣을 수 있어요");
      try { await B.setLectureLinks(n, { material, replay }); toast(`${n}강 링크를 저장했어요`); } catch { toast("저장하지 못했어요"); }
    }));
  },
  staffs() {
    const invf = $("#inviteForm");
    if (invf) invf.onsubmit = async e => {
      e.preventDefault(); const label = $("#inviteLabel").value.trim();
      if (!label) return;
      try { const code = await B.createJudgeInvite(label, JUDGE_INVITE_DAYS); $("#inviteLabel").value = ""; inviteShare(code, label); } catch (e2) { toast("코드를 만들지 못했어요"); }
    };
    $$("[data-inv-copy]").forEach(b => (b.onclick = () => { const i = (S.invites || []).find(x => x.code === b.dataset.invCopy); inviteShare(b.dataset.invCopy, i?.label || ""); }));
    $$("[data-inv-del]").forEach(b => (b.onclick = async () => {
      if (!(await confirmSheet("이 초대 코드를 지울까요?", "아직 쓰지 않은 코드는 더 이상 쓸 수 없게 돼요. 이미 등록된 심사위원은 운영진 명단에서 해제해 주세요.", "지우기", true))) return;
      try { await B.deleteJudgeInvite(b.dataset.invDel); toast("지웠어요"); } catch (e) { toast("지우지 못했어요"); }
    }));
    $$("[data-cert]").forEach(b => (b.onclick = () => { pickDetail("cert", b.dataset.cert); redraw("#detailPane"); }));
    const ex = $("#exportBtn");
    if (ex) ex.onclick = async () => {
      if (!(await confirmSheet("전체 자료를 내려받을까요?", "참가자 정보·출결·문의 같은 개인정보가 암호화 없이 들어 있어요. 사무처 PC에만 보관하고 메신저·메일로 보내지 마세요.", "내려받기"))) return;
      try {
        const data = await B.exportAll();
        const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 1)], { type: "application/json" }));
        const a = document.createElement("a"); a.href = url; a.download = `평화학교_백업_${todayStr()}.json`; document.body.appendChild(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 2000); toast(`백업을 내려받았어요 · ${Object.values(data.counts).reduce((x, y) => x + y, 0)}건`);
      } catch (e) { toast("백업하지 못했어요. 연결을 확인해 주세요"); }
    };
    const ic1 = $("#issueCerts");
    if (ic1) ic1.onclick = async () => {
      const issuedSet = new Set(S.certs || []);
      const list = S.users.filter(u => attOf(u.uid).length >= PASS_COUNT && !issuedSet.has(u.no) && /^BS27-[A-Z0-9]{6}$/.test(u.no || ""))
        .map(u => ({ no: u.no, name: maskName(u.name), course: `기본과정 (${LECTURES.length}강)`, year: APP.year }));
      if (!list.length) return toast("등록할 수료자가 없어요");
      if (!(await confirmSheet("수료증 발급 대장에 등록할까요?", `${list.length}명의 수강번호와 가린 이름(예: ${list[0].name})이 등록돼요.`, "등록"))) return;
      try { await B.issueCerts(list); toast(`${list.length}명 등록했어요`); } catch { toast("등록하지 못했어요"); }
    };
    const pb = $("#purgeBtn");
    if (pb) pb.onclick = () => {
      sheet(`<h2>보관 기간 지난 자료 파기</h2><p class="small muted" style="margin:0 0 12px">참가자 정보·출결·문의·심화 지원서·만족도·발급 대장이 모두 지워지고 되돌릴 수 없어요. 결과보고에 필요한 명단을 먼저 내려받았는지 확인해 주세요. 계속하려면 아래에 <b>파기</b>라고 입력해 주세요.</p>
        <form class="form" id="purgeForm"><input id="purgeIn" aria-label="확인 문구" autocomplete="off"><button class="btn danger" type="submit">파기 실행</button></form>`);
      $("#purgeForm").onsubmit = async e => {
        e.preventDefault(); if ($("#purgeIn").value.trim() !== "파기") return toast("'파기'라고 입력해 주세요");
        try { const c = await B.purgeAll(RETENTION_UNTIL); closeSheet(); toast(`파기 완료 · 참가자 ${c.users}명, 출결 ${c.attendance}건`, 4000); } catch { toast("파기 중 오류가 났어요. 다시 시도해 주세요"); }
      };
    };
    $$("[data-unstaff]").forEach(b => (b.onclick = async () => { if (!(await confirmSheet("운영진에서 해제할까요?", "이 계정은 더 이상 운영진 화면을 쓸 수 없어요.", "해제", true))) return; try { await B.removeStaff(b.dataset.unstaff); toast("해제했어요"); } catch (e) { toast("해제하지 못했어요"); } }));
    $$("[data-staff-role]").forEach(sel => (sel.onchange = async () => {
      const id = sel.dataset.staffRole, role = sel.value;
      if (role === "admin" && !(await confirmSheet("관리자로 바꿀까요?", "관리자는 다른 운영진을 지정하고 해제할 수 있어요.", "바꾸기"))) { render(); return; }
      try { await B.setStaffRole(id, role); toast(`${STAFF_ROLES[role]}(으)로 바꿨어요`); } catch { toast("바꾸지 못했어요"); render(); }
    }));
    const sf = $("#staffForm");
    if (sf) sf.onsubmit = async e => {
      e.preventDefault(); const id = $("#staffUid").value.trim(), role = $("#staffRole").value;
      if (!/^[A-Za-z0-9_-]{6,128}$/.test(id)) return toast("계정 ID 형식이 아니에요");
      try { await B.addStaff(id, STAFF_ROLES[role], role); $("#staffUid").value = ""; toast(`${STAFF_ROLES[role]}(으)로 추가했어요`); } catch (e2) { toast("추가하지 못했어요"); }
    };
  },
  course() {
    $$("[data-csub]").forEach(b => (b.onclick = () => { S.courseSub = b.dataset.csub; render(); }));
    const k = courseSub(); BIND[k === "dlg" ? "dlgops" : k] && BIND[k === "dlg" ? "dlgops" : k]();
  },
  people() {
    $$("[data-psub]").forEach(b => (b.onclick = () => { S.peopleSub = b.dataset.psub; render(); }));
    const q = $("#pq");
    if (q) q.oninput = () => { S.peopleQ = q.value; clearTimeout(q.t); q.t = setTimeout(() => { const pos = q.selectionStart; render(); const n = $("#pq"); n.focus(); n.setSelectionRange(pos, pos); }, 250); };
    const pc = $("#pc"); if (pc) pc.onchange = e => { S.peopleC = e.target.value; render(); };
    $$("[data-pf]").forEach(b => (b.onclick = () => { S.peopleF = b.dataset.pf; render(); }));
    $$("[data-user]").forEach(b => (b.onclick = () => openUser(b.dataset.user)));
    // 표(넓은 화면): 줄 어디를 눌러도 고르고, 머리글을 누르면 오름차순 → 내림차순 → 이름순으로 바뀐다
    $$("tbody#pList tr").forEach(tr => (tr.onclick = e => { if (!e.target.closest("button,a,input,label")) openUser(tr.querySelector("[data-user]").dataset.user); }));
    // 정렬: 오름차순 → 내림차순 → 기본(이름순). 누른 머리글 단추에 초점을 남긴다(단추를 눌러도 초점이 가지 않는 브라우저가 있다).
    $$("[data-sort]").forEach(b => (b.onclick = () => {
      const k = b.dataset.sort, s = S.peopleSort;
      S.peopleSort = s && s.k === k ? (s.d > 0 ? { k, d: -1 } : null) : { k, d: 1 };
      redraw();
      const again = pick1(`button[data-sort="${k}"]`);
      if (again) again.focus({ preventScroll: true });
    }));
    const pane = $("#detailPane"), shownUser = chosen("user"); if (pane && shownUser != null) bindUserDetail(shownUser, pane, false);
    $$("[data-approve-profile]").forEach(button => button.onclick = async () => {
      const applicant = S.pendingApprovals.find(profile => profile.uid === button.dataset.approveProfile);
      if (!applicant) return;
      const wait = applicant.mode !== "online" && onsiteSeated() >= ONSITE_CAP;
      if (!(await confirmSheet("가입을 승인할까요?", wait ? `현장 정원 ${ONSITE_CAP}명이 찼어요. ${applicant.name}님은 현장 대기자로 승인돼요.` : `${applicant.name}님이 평화학교를 이용할 수 있게 돼요.`, "승인하기"))) return;
      button.disabled = true;
      try {
        const changed = await B.decideProfile(applicant.uid, "approved", { waitlist: wait });
        toast(changed ? (wait ? "현장 대기자로 승인했어요" : "가입을 승인했어요") : "이미 처리된 신청이에요");
      } catch {
        button.disabled = false;
        toast("가입을 승인하지 못했어요. 연결을 확인한 뒤 다시 시도해 주세요.");
      }
    });
    const picks = () => $$(".ap-pick").filter(box => box.checked).map(box => box.value);
    const syncPicks = () => { const n = picks().length; ["#apOk", "#apHold", "#apNo"].forEach(id => { const b = $(id); if (b) b.disabled = !n; }); };
    $$(".ap-pick").forEach(box => (box.onchange = syncPicks));
    const all = $("#apAll"); if (all) all.onchange = () => { $$(".ap-pick").forEach(box => (box.checked = all.checked)); syncPicks(); };
    const decideMany = async (status, label) => {
      const uids = picks(); if (!uids.length) return;
      let note = "";
      if (status !== "approved") {
        const reasons = status === "rejected" ? ["참가 대상 연령이 아님", "신청 정보가 사실과 다름", "중복 신청", "기타 (사무처 문의)"] : ["소속 확인 필요", "연락처 확인 필요", "기타 확인 필요"];
        note = await pickReason(`${uids.length}명 ${label}`, reasons);
        if (note == null) return;
      } else if (!(await confirmSheet(`${uids.length}명을 승인할까요?`, `현장 정원 ${ONSITE_CAP}명을 넘는 현장 신청자는 신청 순서대로 대기자로 승인돼요.`, "승인하기"))) return;
      let seated = onsiteSeated(), done = 0, waited = 0, failed = 0;
      const ordered = uids.map(uid => S.pendingApprovals.find(u => u.uid === uid)).filter(Boolean).sort((a, b) => a.createdAt - b.createdAt);
      for (const u of ordered) {
        const wait = status === "approved" && u.mode !== "online" && seated >= ONSITE_CAP;
        try {
          if (await B.decideProfile(u.uid, status, { note, waitlist: wait })) { done++; if (wait) waited++; else if (status === "approved" && u.mode !== "online") seated++; }
        } catch { failed++; }
      }
      toast(`${done}명 ${label}${waited ? ` (현장 대기 ${waited}명)` : ""}${failed ? ` · ${failed}명 실패` : ""}`, 3600);
    };
    const ok = $("#apOk"); if (ok) ok.onclick = () => decideMany("approved", "승인");
    const hold = $("#apHold"); if (hold) hold.onclick = () => decideMany("hold", "보류");
    const no = $("#apNo"); if (no) no.onclick = () => decideMany("rejected", "반려");
    $$("[data-seat]").forEach(b => (b.onclick = async () => {
      if (onsiteSeated() >= ONSITE_CAP) return toast("현장 정원이 아직 차 있어요");
      try { await B.setOnsiteWaitlist(b.dataset.seat, false); toast("현장 참여로 확정했어요. 공지나 문의 답변으로 알려 주세요.", 3600); } catch { toast("처리하지 못했어요"); }
    }));
    $$("[data-to-online]").forEach(b => (b.onclick = async () => {
      try { await B.setParticipantMode(b.dataset.toOnline, "online"); toast("온라인 참여로 바꿨어요"); } catch { toast("처리하지 못했어요"); }
    }));
  },
  scan() {
    $("#scanL").onchange = e => {
      stopScanner();
      $("#manualNo").value = "";
      const manualButton = $("#manualForm button");
      manualButton.disabled = false;
      S.scanRevision = (S.scanRevision || 0) + 1;
      S.scanLecture = +e.target.value;
      showScanResult("");
      const ca = $("#codeArea"); if (ca) { ca.dataset.h = ""; }
      PARTIAL.scan();
    };
    $("#camBtn").onclick = () => { if (camera) stopScanner(); else void startScanner(); };
    bindCodeArea();
    $("#manualForm").onsubmit = async e => {
      e.preventDefault();
      const form = e.currentTarget, field = $("#manualNo"), button = form.querySelector("button");
      if (button.disabled) return;
      const no = field.value.trim().toUpperCase();
      const found = S.users.filter(x => String(x.no).toUpperCase() === no);
      if (found.length > 1) { showScanResult("같은 수강번호가 여러 명이에요. QR로 출석하거나 참가자 탭에서 이름을 눌러 처리해 주세요.", "warn"); return; }
      const u = found[0];
      if (!u) { showScanResult("수강번호를 찾지 못했어요. 번호를 확인해 주세요.", "warn"); return; }
      button.disabled = true;
      const revision = S.scanRevision || 0;
      const accepted = await checkIn(u.uid, "manual");
      if ((S.scanRevision || 0) !== revision) return;
      if (accepted && field.value.trim().toUpperCase() === no) field.value = "";
      button.disabled = false;
    };
    PARTIAL.scan();
  },
  noti() {
    const warnDraft = () => { const w = $("#nWarn"); if (!w) return; const tentative = /\(안\)|미정|확인 필요/.test($("#nBody").value + $("#nTitle").value); w.hidden = !tentative; w.innerHTML = tentative ? '<span class="pill p-warn">확인 필요</span> 장소·일정에 "(안)"이나 미정 표시가 있어요. 확정된 내용인지 확인한 뒤 올려 주세요.' : ""; };
    $$("[data-tpl]").forEach(b => (b.onclick = () => { const v = b.dataset.tpl; $("#nTitle").value = v.split("\n")[0].slice(0, 60); $("#nBody").value = v; warnDraft(); }));
    $("#nBody").addEventListener("input", warnDraft);
    $("#nWhen").onchange = e => { $("#nAtWrap").hidden = e.target.value !== "later"; };
    $$("[data-sched-del]").forEach(b => (b.onclick = async () => { if (!(await confirmSheet("예약을 취소할까요?", "이 공지는 올라가지 않아요.", "예약 취소", true))) return; try { await B.deleteScheduled(b.dataset.schedDel); toast("예약을 취소했어요"); } catch (e) { toast("취소하지 못했어요"); } }));
    $$("[data-sched-now]").forEach(b => (b.onclick = async () => { if (!(await confirmSheet("지금 바로 올릴까요?", "모든 참가자 공지함에 바로 보여요.", "지금 게시"))) return; try { await B.publishScheduled(b.dataset.schedNow); toast("공지를 올렸어요"); } catch (e) { toast("올리지 못했어요"); } }));
    $("#notiForm").onsubmit = async e => {
      e.preventDefault();
      const title = $("#nTitle").value.trim(), body = $("#nBody").value.trim();
      if (!title || !body) return toast("제목과 내용을 적어 주세요");
      if ($("#nWhen").value === "later") {
        const at = Date.parse(`${$("#nAt").value}:00+09:00`);
        if (!at || at <= Date.now()) return toast("게시 시각을 지금보다 뒤로 정해 주세요");
        if ($("#nAud").value !== "all") return toast("예약 게시는 전체 참가자 공지만 할 수 있어요");
        try { await B.addScheduledNotice({ title, body, publishAt: at }); S.notiDraft = null; $("#nTitle").value = ""; $("#nBody").value = ""; toast(`${fmtTime(at)}에 올리도록 예약했어요`); }
        catch (e2) { toast("예약하지 못했어요"); }
        return;
      }
      try { await B.addNotice({ title, body, audience: $("#nAud").value }); S.notiDraft = null; $("#nTitle").value = ""; $("#nBody").value = ""; toast("공지를 올렸어요"); }
      catch (e2) { toast("올리지 못했어요"); }
    };
    $$("[data-delnoti]").forEach(b => (b.onclick = async () => { if (!(await confirmSheet("공지를 지울까요?", "참가자 앱에서도 바로 사라져요.", "삭제", true))) return; try { await B.deleteNotice(b.dataset.delnoti, b.dataset.audience); toast("지웠어요"); } catch (e) { toast("지우지 못했어요"); } }));
    $$("[data-help-filter]").forEach(button => {
      button.onclick = () => { S.helpFilter = button.dataset.helpFilter; S.helpLimit = 25; render(); };
    });
    const more = $("#moreInquiries");
    if (more) more.onclick = () => { S.helpLimit += 25; refresh(); };
    $$("[data-q]").forEach(b => (b.onclick = () => { pickDetail("q", b.dataset.q); redraw("#detailPane"); }));
    $$("[data-ans]").forEach(form => {
      const id = form.dataset.ans, field = form.querySelector("textarea"), button = form.querySelector("button"), error = form.querySelector(".err");
      field.oninput = () => { S.answerDrafts[id] = field.value; };
      form.onsubmit = async event => {
        event.preventDefault();
        if (S.answerSending.has(id)) return;
        const text = field.value.trim();
        delete S.answerErrors[id];
        error.hidden = true;
        if (!text) { error.textContent = "답변 내용을 적어 주세요."; error.hidden = false; return; }
        const uid = S.user.uid;
        S.answerSending.add(id);
        button.disabled = true;
        button.textContent = "보내는 중…";
        try {
          const accepted = await B.answerQuestion(id, text);
          if (S.user?.uid !== uid) return;
          delete S.answerDrafts[id];
          delete S.answerErrors[id];
          field.blur();
          toast(accepted ? "참가자에게 답변을 보냈어요." : "다른 운영진이 먼저 답변했어요. 답변 완료 목록을 확인해 주세요.");
        } catch {
          if (S.user?.uid !== uid) return;
          S.answerErrors[id] = "답변을 보내지 못했어요. 입력한 답변을 확인하고 다시 시도해 주세요.";
          const currentForm = $$("[data-ans]").find(candidate => candidate.dataset.ans === id);
          const currentError = currentForm?.querySelector(".err");
          if (currentError) {
            currentError.textContent = S.answerErrors[id];
            currentError.hidden = false;
          }
        } finally {
          if (S.user?.uid === uid) {
            S.answerSending.delete(id);
            if (error.isConnected && error.hidden) refresh();
            const currentForm = $$("[data-ans]").find(candidate => candidate.dataset.ans === id);
            const currentButton = currentForm?.querySelector("button");
            if (currentButton) {
              currentButton.disabled = false;
              currentButton.textContent = S.answerErrors[id] ? "다시 보내기" : "답변 보내기";
            }
          }
        }
      };
    });
  },
  deep() {
    $$("[data-df]").forEach(b => (b.onclick = () => { S.deepF = b.dataset.df; render(); }));
    $$("[data-dset]").forEach(b => (b.onclick = async () => {
      const st = b.dataset.st, uid = b.dataset.dset, cur = S.deepApps.find(a => a.uid === uid);
      if (st === "selected" && cur.status !== "selected" && S.deepApps.filter(a => a.status === "selected").length >= DEEP.cap) return toast(`정원 ${DEEP.cap}명이 다 찼어요. 다른 사람을 예비로 바꾼 뒤 선발해 주세요.`, 3600);
      try { await B.setDeepStatus(uid, st); } catch (e) { toast("바꾸지 못했어요"); }
    }));
  },
  deepops() {
    const rs = $("#rollSlot"); if (rs) rs.onchange = e => { S.rollSlot = e.target.value; render(); };
    $$("[data-roll-mark]").forEach(b => (b.onclick = async () => { b.disabled = true; try { await B.rollcallCheck(S.rollSlot, b.dataset.rollMark); } catch (e) { b.disabled = false; toast("확인하지 못했어요"); } }));
    $$("[data-roll-undo]").forEach(b => (b.onclick = async () => { b.disabled = true; try { await B.rollcallUndo(S.rollSlot, b.dataset.rollUndo); } catch (e) { b.disabled = false; toast("취소하지 못했어요"); } }));
    const save = async uid => {
      const team = +$(`[data-as-team="${uid}"]`).value, room = $(`[data-as-room="${uid}"]`).value.trim().slice(0, ROOM_MAX);
      try { await B.setDeepAssign([{ uid, team, room }]); toast("배정을 저장했어요"); } catch (e) { toast("저장하지 못했어요"); }
    };
    $$("[data-as-team]").forEach(el => (el.onchange = () => save(el.dataset.asTeam)));
    $$("[data-as-room]").forEach(el => (el.onchange = () => save(el.dataset.asRoom)));
    const at = $("#autoTeams");
    if (at) at.onclick = async () => {
      const sel = S.deepApps.filter(a => a.status === "selected").map(a => a.uid);
      if (!(await confirmSheet("자동으로 팀을 나눌까요?", `선발자 ${sel.length}명을 ${TEAMS.length}팀으로 다시 나눠요. 지금 팀 배정은 바뀌고, 방은 그대로 둬요.`, "자동 편성"))) return;
      try { await B.setDeepAssign(autoTeams(sel).map(x => ({ ...x, room: S.assign[x.uid]?.room || "" }))); toast("팀을 나눴어요"); } catch (e) { toast("편성하지 못했어요"); }
    };
  },
  judge() {
    $$("[data-round]").forEach(b => (b.onclick = () => { S.judge.round = b.dataset.round; S.scores = (S.scoreBy || {})[S.judge.round] || []; const f = S.judge.round === "본선" ? prelimResult(allScores()).finalists : null; if (f && f.length && !f.includes(S.judge.team)) S.judge.team = f[0]; redraw(); }));
    const teamSel = $("#tSel");
    if (teamSel) teamSel.onchange = e => { S.judge.team = +e.target.value; render(); };
    $$("[data-jteam]").forEach(b => (b.onclick = () => { S.judge.team = +b.dataset.jteam; redraw("#detailPane"); }));
    const big = $("#tallyBig"); if (big) big.onclick = tallySheet;
    const vals = () => $$("[data-ci]").map(r => +r.value);
    $$("[data-ci]").forEach(r => (r.oninput = () => { S.judge.dirty = true; showScoreLabels(); }));
    $("#saveScore").onclick = async () => {
      try { await B.saveScore(S.judge.round, S.judge.team, vals()); S.judge.dirty = false; toast(`${TEAMS[S.judge.team]} 점수를 저장했어요`); }
      catch (e) { toast("저장하지 못했어요"); }
    };
  }
};

/* ───────── 사회적 대화(2.0.0, 2.1.0 의견 쪽지·만족도·리허설·결과보고서, 세부 계획서 9장) ─────────
   자문위원: 주제 → 투표(선택 3개) → 내 테이블·30분 → 공개 결과
   진행자·서기: 서기 메모(발언자 이름 없이), 진행자 정리문 확인
   운영진: 주제 관리, 투표 열기·마감, 자동 배정, 토론 시작, 공개 승인(확인한 사람과 다른 운영진) */
const amMember = () => isDialogueMember(S.profile);
const topicById = id => S.topics.find(t => t.id === id);
const topicTitle = id => topicById(id)?.title || "(삭제된 주제)";
const nameOf = uid => S.users.find(u => u.uid === uid)?.name || (uid === S.user?.uid ? S.profile?.name || "나" : "자문위원");
const myTableRow = () => S.tables.find(t => t.n === S.myTable) || null;
const myTableRole = () => { const t = myTableRow(); return !t ? "" : t.facilitator === S.user.uid ? "facilitator" : t.scribe === S.user.uid ? "scribe" : ""; };
const SUMMARY_STATUS = { draft: ["초안", "p-mute"], checked: ["진행자 확인", "p-warn"], published: ["공개", "p-ok"] };
const sumPill = x => x ? `<span class="pill ${SUMMARY_STATUS[x.status]?.[1] || "p-mute"}">${SUMMARY_STATUS[x.status]?.[0] || x.status}</span>` : '<span class="pill p-mute">정리 전</span>';
const phasePill = () => `<span class="pill ${S.dlg.phase === "voting" || S.dlg.phase === "discussion" ? "p-gold" : S.dlg.phase === "done" ? "p-ok" : "p-mute"}">${PHASE_LABEL[S.dlg.phase] || ""}</span>`;
const hot = ms => ms != null && ms <= WARN_MS;
const timerB = (cls = "", id = "") => { const ms = remainingMs(S.dlg.startAt); return `<b${id ? ` id="${id}"` : ""} class="${cls}${hot(ms) ? " warn" : ""}" data-dlg-timer>${fmtRemain(ms)}</b>`; };
const timerHtml = id => S.dlg.phase === "discussion" && S.dlg.startAt
  ? `<div class="dlg-timer" role="timer" aria-live="off"><span class="small muted">토론 남은 시간<em data-dlg-cue>${timeCue(remainingMs(S.dlg.startAt))}</em></span>${timerB("", id)}</div>` : "";
// 1초마다 타이머 글자만 바꿈(화면 전체를 다시 그리지 않아 입력 중에도 끊기지 않음)
setInterval(() => {
  const els = $$("[data-dlg-timer]"); if (!els.length) return;
  const ms = remainingMs(S.dlg.startAt);
  els.forEach(el => { el.textContent = fmtRemain(ms); el.classList.toggle("warn", hot(ms)); });
  $$("[data-dlg-cue]").forEach(el => { const t = timeCue(ms); if (el.textContent !== t) el.textContent = t; });
  $$(".dlg-timer,.big-clock").forEach(el => el.classList.toggle("hot", hot(ms)));
  if (ms === 0 && !S._dlgEndToast) { S._dlgEndToast = true; toast("토론 시간 30분이 끝났어요"); }
  if (ms != null && ms <= WARN_MS && ms > 0 && !S._dlg5Toast) { S._dlg5Toast = true; toast("토론이 5분 남았어요"); }
}, 1000);
const topicList = (list, mark = () => "") => `<div class="list">${list.map(t => `<div class="li"><div class="dot">${t.kind === "fixed" ? "고정" : "선택"}</div><div class="body"><div class="k" data-noi18n>${esc(t.title)}</div>${t.note ? `<div class="small muted" data-noi18n>${esc(t.note)}</div>` : ""}${mark(t)}</div></div>`).join("")}</div>`;
const tallyBars = (ids, big) => {
  const max = Math.max(1, ...ids.map(id => S.dlg.tally?.[id] || S.liveTally?.[id] || 0));
  return `<div class="bars${big ? " big" : ""}">${ids.map(id => { const v = S.dlg.tally?.[id] ?? S.liveTally?.[id] ?? 0; return `<div class="bar-row"><span class="small" data-noi18n>${esc(topicTitle(id))}</span><div class="bar"><i style="width:${v / max * 100}%"></i></div><b>${v}</b></div>`; }).join("")}</div>`;
};
const programLabel = () => PROGRAMS[S.dlg.program]?.label || "3시간";
const programBody = () => `<ol class="timeline small" style="margin-top:10px">${programSchedule(S.dlg.program, "13:00").map(r => `<li><b>${r.from}~${r.to}</b> ${esc(r.title)}${r.tag ? ' <span class="pill p-gold">30분</span>' : ""}</li>`).join("")}</ol><p class="small muted" style="margin:6px 0 0">시작 13:00 기준 예시예요. 실제 시각은 공지를 따라 주세요.</p>`;
const programCard = () => `<details class="card dlg-program"><summary><b>행사 시간표(안) · ${programLabel()}</b></summary>${programBody()}</details>`;
// 접어 두는 줄. 화면을 다시 그려도 펼친 채로 남음(S.folds)
const fold = (key, title, right, body, cls = "") => `<details class="dlg-fold${cls ? " " + cls : ""}" data-fold="${key}" ${S.folds[key] ? "open" : ""}><summary><b>${title}</b>${right ? `<span class="small muted">${right}</span>` : ""}</summary><div class="fold-body">${body}</div></details>`;
// 2.1.0 리허설 표시: 모든 사회적 대화 화면 맨 위
const rehearsalBar = () => S.dlg.rehearsal ? `<p class="dlg-rehearsal" role="status">${esc(REHEARSAL_NOTICE)}</p>` : "";
const slipList = list => list.length ? `<div class="list">${list.map(o => { const f = summaryFlags(o.text); return `<div class="li"><div class="body"><div class="dlg-sum small" data-noi18n>${esc(o.text).replace(/\n/g, "<br>")}</div>${f.length ? `<div class="small" style="color:var(--bad)">자동 점검: ${esc(f.join(" · "))}</div>` : ""}</div></div>`; }).join("")}</div>` : '<p class="small muted" style="margin:0">아직 받은 쪽지가 없어요.</p>';
const summaryBody = x => `<div class="dlg-sum" data-noi18n>${esc(x.text).replace(/\n/g, "<br>")}</div><p class="small muted" style="margin:8px 0 0">${x.source === "ai" ? esc(AI_NOTICE) + " · " : ""}${esc(SUMMARY_NOTICE)}</p>`;

Object.assign(VIEWS, {
  // 자문위원 화면: 맨 위에 '지금 할 일' 하나만 크게, 그 아래 역할에 맞는 칸, 주제·안내·시간표는 접어 둠
  dlg() {
    const st = S.dlg, t = myTableRow(), role = myTableRole(), now = nowState();
    let body = `${rehearsalBar()}${nowCard(now)}`;
    if (["closed", "discussion", "done"].includes(st.phase)) {
      if (role) body += noteCard(t.n, role);
      // 진행자는 서기 메모 | 정리문 확인이 두 칸으로 붙어 있게, 의견 쪽지는 그 다음 줄에
      if (role === "facilitator") body += mySummaryCard(t.n);
      if (t && ["discussion", "done"].includes(st.phase)) body += opinionCard(t.n, role);
      if (st.phase === "done" && t && !S.myDlgSurvey && now.key !== "survey") body += `<section class="card">${cardH("만족도 조사", '<span class="pill p-warn">1분</span>')}<p class="small muted" style="margin:0 0 10px">${DLG_SURVEY.length}문항이에요. 이름 없이 평균으로만 쓰여요.</p><button class="btn ghost block" data-dlg-go="survey">응답하기</button></section>`;
      if (S.published.length || st.phase === "done") body += resultCard();
    }
    return body + moreCard(now);
  },
  // 운영진 화면(과정 탭 > 사회적 대화)
  dlgops() {
    const st = S.dlg, sorted = sortTopics(S.topics), fixed = sorted.filter(t => t.kind === "fixed"), choice = sorted.filter(t => t.kind === "choice");
    const members = S.users.filter(isDialogueMember);
    const stepper = `<ol class="dlg-steps">${DIALOGUE.phases.map(p => `<li class="${p === st.phase ? "now" : DIALOGUE.phases.indexOf(p) < DIALOGUE.phases.indexOf(st.phase) ? "done" : ""}">${PHASE_LABEL[p]}</li>`).join("")}</ol>`;
    const action = {
      setup: `<button class="btn" id="dlgOpen">투표 열기</button>`,
      voting: `<button class="btn" id="dlgClose">투표 마감·주제 확정</button>`,
      closed: `<button class="btn ghost" id="dlgPlan">자동 배정</button><button class="btn" id="dlgStart" ${S.tables.length ? "" : "disabled"}>토론 시작(${DIALOGUE.minutes}분)</button>`,
      discussion: `<button class="btn" id="dlgEnd">토론 종료</button>`,
      done: ""
    }[st.phase];
    const live = st.phase === "voting" ? `<p class="small muted" style="margin:10px 0 6px">실시간 집계 · 투표 ${S.votes.length}명 / 참여 자격 ${members.length}명</p>${tallyBars(choice.map(t => t.id))}` : "";
    const plan = S.dlgPlan || { tables: S.tables.map(t => ({ ...t, uids: Object.entries(S.tableAssign).filter(([, n]) => n === t.n).map(([u]) => u) })), assign: S.tableAssign };
    const notesOf = n => S.notes[n];
    const sumOf = id => S.summaries.find(x => x.id === String(id));
    const tableRows = plan.tables.map(t => {
      const opts = sel => `<option value="">(미지정)</option>${t.uids.map(u => `<option value="${esc(u)}" ${u === sel ? "selected" : ""}>${esc(nameOf(u))}</option>`).join("")}`;
      const note = notesOf(t.n), sum = sumOf(t.n);
      return `<div class="li dlg-table"><div class="dot">${t.n}</div><div class="body"><div class="k" data-noi18n>${esc(topicTitle(t.topicId))}</div><div class="small muted">${t.uids.length}명 · 메모 ${note?.text ? `${note.text.length}자 · ${fmtTime(note.at)}` : "없음"} · 쪽지 ${(S.opinions[t.n] || []).length}건</div>
        <div class="row wrap" style="gap:6px;margin-top:6px"><label class="f mini">진행자<select data-fac="${t.n}">${opts(t.facilitator)}</select></label><label class="f mini">서기<select data-scr="${t.n}">${opts(t.scribe)}</select></label></div>
        <div class="row wrap" style="gap:6px;margin-top:6px">${sumPill(sum)}${S.tables.some(x => x.n === t.n) ? `<button class="btn ghost mini" data-dlg-note="${t.n}">메모·정리</button>` : ""}${sum?.status === "checked" ? `<button class="btn mini" data-dlg-pub="${t.n}" ${sum.checkedBy === S.user.uid ? "disabled title=\"확인한 사람과 다른 운영진이 공개해요\"" : ""}>공개 승인</button>` : ""}</div></div></div>`;
    }).join("");
    const all = sumOf("all");
    const slips = Object.values(S.opinions).reduce((n, l) => n + (l || []).length, 0);
    return `${rehearsalBar()}
    <section class="card dlgops-run">${cardH("사회적 대화 진행", phasePill())}${stepper}
      <div class="row wrap run-row" style="gap:8px;margin-top:10px"><label class="f mini">행사 시간<select id="dlgProgram">${Object.entries(PROGRAMS).map(([k, p]) => `<option value="${k}" ${st.program === k ? "selected" : ""}>${p.label}(${programMinutes(k)}분)</option>`).join("")}</select></label>${action}<button class="btn ghost" id="dlgScreen">대형 화면</button></div>
      ${timerHtml("dlgTimerA")}${live}
      ${st.phase !== "setup" && st.phase !== "voting" ? `<p class="small muted" style="margin:10px 0 0">확정 주제 ${(st.chosen || []).length}개 · 투표 ${st.voters || 0}명</p>` : ""}
    </section>
    ${programCard()}
    ${["setup", "voting", "closed"].includes(st.phase) ? `<section class="card">${cardH("현장 입장 확인", `<span class="small muted">입장 ${S.checkins.length}명 / 자격 ${members.length}명</span>`)}
      <p class="small muted" style="margin:0 0 10px">입장 코드를 만들어 대형 화면에 띄우면, 자문위원이 QR이나 4자리 코드로 입장을 확인해요. 입장한 분이 있으면 자동 배정은 입장한 분만으로 해요.</p>
      ${S.checkinCode ? `<p style="margin:0 0 8px">입장 코드 <b class="num" style="font-size:1.6rem;letter-spacing:.2em">${esc(S.checkinCode)}</b></p>` : ""}
      <p class="small" style="margin:0 0 10px">예상 테이블 <b>${tableForecast(S.checkins.length || members.length, (st.chosen || []).length || 6)}개</b> (${S.checkins.length ? "입장" : "자격"} 인원 기준, 주제당 1개·10명 넘으면 나눔)</p>
      <div class="row wrap" style="gap:8px"><button class="btn ghost" id="ciMake">${S.checkinCode ? "새 코드로 바꾸기" : "입장 코드 만들기"}</button>${S.checkinCode ? '<button class="btn ghost" id="ciStop">입장 확인 닫기</button>' : ""}</div></section>` : ""}
    ${st.phase === "setup" ? `<section class="card">${cardH("행사 안내 자동 알림", S.scheduled.some(x => x.kind) ? `<span class="pill p-ok">${S.scheduled.filter(x => x.kind).length}건 예약</span>` : "")}
      <p class="small muted" style="margin:0 0 10px">행사 날짜를 넣으면 7일 전과 전날 오전 10시에 올라갈 안내 공지(휴대폰 알림 함께)를 만들어요. 문구를 확인하고 저장하면 예약돼요.</p>
      <div class="row wrap" style="gap:8px"><label class="f mini">행사 날짜<input id="evDate" type="date"></label><label class="f mini">시작<input id="evTime" type="time" value="13:00"></label><label class="f mini" style="flex:1;min-width:140px">장소(선택)<input id="evPlace" maxlength="60"></label></div>
      <button class="btn ghost block" id="evMake" style="margin-top:8px">안내 공지 만들기</button></section>` : ""}
    <section class="card dlgops-topics">${cardH("토론 주제", `<span class="pill ${fixed.length === 3 && choice.length === 5 ? "p-ok" : "p-warn"}">고정 ${fixed.length} · 선택 ${choice.length}</span>`)}
      <p class="small muted" style="margin:0 0 8px">기준(안): 고정 3개 + 선택 5개. 특정 정책 찬반을 묻는 문장은 피하고 사무처 사전 검토를 거쳐요.</p>
      <div class="list">${sorted.map(t => `<div class="li"><div class="dot">${t.kind === "fixed" ? "고정" : "선택"}</div><div class="body"><div class="k" data-noi18n>${esc(t.title)}</div><div class="small muted">순서 ${t.order}${st.phase !== "setup" && t.kind === "choice" ? ` · ${(st.tally?.[t.id] ?? S.liveTally?.[t.id] ?? 0)}표` : ""}</div></div><button class="btn ghost mini" data-topic-edit="${esc(t.id)}">고치기</button></div>`).join("")}</div>
      <button class="btn ghost block" id="topicAdd" style="margin-top:10px">주제 추가</button>
    </section>
    <section class="card dlgops-tables">${cardH("테이블", `<span class="small muted">${plan.tables.length}개 · 참여 자격 ${members.length}명</span>`)}
      ${plan.tables.length ? `<div class="list">${tableRows}</div><button class="btn block" id="dlgSaveTables" style="margin-top:10px" ${S.dlgPlan || S.dlgDirty ? "" : "disabled"}>${S.dlgPlan ? "이 배정으로 저장" : "진행자·서기 저장"}</button>${S.dlgPlan ? '<p class="small muted" style="margin:6px 0 0">아직 저장되지 않은 자동 배정이에요. 진행자·서기를 고른 뒤 저장해 주세요.</p>' : ""}`
        : empty("users", "아직 배정 전이에요", "투표를 마감한 뒤 '자동 배정'을 누르면 투표한 주제 우선, 인원 균형으로 한 사람당 한 테이블씩 나눠요. 한 테이블이 10명을 넘으면 같은 주제를 두 테이블로 나눠요.")}
    </section>
    <section class="card dlgops-all">${cardH("전체 종합 정리", sumPill(all))}
      ${all ? summaryBody(all) : '<p class="small muted" style="margin:0">운영진 노트북의 AI 정리 프로그램이 테이블별 정리 뒤 한 장으로 종합해 올려요. 직접 써도 돼요.</p>'}
      <div class="row wrap" style="gap:8px;margin-top:10px"><button class="btn ghost mini" data-dlg-note="all">${all ? "고치기" : "직접 쓰기"}</button>${all?.status === "draft" ? '<button class="btn mini" id="allCheck">내용 확인</button>' : ""}${all?.status === "checked" ? `<button class="btn mini" data-dlg-pub="all" ${all.checkedBy === S.user.uid ? "disabled" : ""}>공개 승인</button>` : ""}</div>
      <p class="small muted" style="margin:8px 0 0">공개는 확인한 사람과 다른 운영진만 할 수 있어요(두 사람 확인).</p>
    </section>
    <section class="card">${cardH("행사 결과보고서", `<span class="small muted">만족도 ${S.dlgSurveys.length}명 · 쪽지 ${slips}건</span>`)}
      <p class="small muted" style="margin:0 0 10px">참가·투표·테이블·공개된 정리문·만족도 평균으로 결과보고 초안을 만들어요. 공개 전 정리문 본문과 발언자 이름은 넣지 않아요.</p>
      <button class="btn ghost block" id="dlgReportBtn">결과보고서 초안</button></section>
    <section class="card dlgops-reset">${cardH("리허설·초기화", S.dlg.rehearsal ? '<span class="pill p-warn">리허설 중</span>' : "")}
      <label class="li check-li" style="margin:0 0 10px"><input type="checkbox" id="dlgRehearsal" ${S.dlg.rehearsal ? "checked" : ""} ${st.phase === "setup" ? "" : "disabled"}><div class="body"><div class="k">리허설로 진행</div><div class="small muted">모든 화면과 보고서에 '리허설' 표시가 붙어요. 준비 단계에서만 바꿀 수 있어요.</div></div></label>
      <ol class="small muted" style="margin:0 0 10px;padding-left:1.2em"><li>운영진 10명 이상이 자문위원 계정으로 들어와요</li><li>투표 → 마감 → 자동 배정 → 토론 시작을 눌러 봐요</li><li>서기 메모·의견 쪽지·정리문 확인·공개 승인까지 해 봐요</li><li>결과보고서 초안과 만족도를 확인한 뒤 아래에서 초기화해요</li></ol>
      <p class="small muted" style="margin:0 0 10px">초기화하면 투표·배정·메모·정리문·의견 쪽지·만족도를 모두 지우고 준비 단계로 돌려요. 주제는 남아요.</p><button class="btn ghost danger block" id="dlgReset" ${isAdmin() ? "" : "disabled"}>${isAdmin() ? "초기화" : "초기화는 관리자만"}</button></section>`;
  }
});

// ───── 지금 할 일 ─────
const nowState = () => { const t = myTableRow(); return dialogueNow({ phase: S.dlg.phase, topics: S.topics.length, checkedIn: S.myCheckin, voted: !!S.myVote, table: t ? t.n : 0, role: myTableRole(), summaryStatus: S.mySummary?.status || "", surveyed: S.myDlgSurvey, published: S.published.length }); };
const choiceTopics = () => sortTopics(S.topics).filter(t => t.kind === "choice");
const fixedTopics = () => sortTopics(S.topics).filter(t => t.kind === "fixed");
const checkinForm = () => `<div class="checkin-row"><input id="ciCode" class="code-input" inputmode="numeric" maxlength="4" autocomplete="off" aria-label="입장 코드 4자리" placeholder="0000" value="${esc(S.ciDraft ?? checkinParam)}"><button class="btn" id="ciBtn">입장 확인</button></div>`;
function nowCard(now) {
  const st = S.dlg, t = myTableRow(), role = myTableRole(), seated = t && ["closed", "discussion", "done"].includes(st.phase);
  const after = p => DIALOGUE.phases.indexOf(st.phase) > DIALOGUE.phases.indexOf(p);
  const done = [S.myCheckin || (seated && after("closed")), after("voting") || !!S.myVote, after("discussion"), now.key === "result" && S.myDlgSurvey];
  const steps = `<ol class="now-steps" aria-label="오늘 순서" data-noi18n>${DLG_STEPS.map((name, i) => `<li class="${i === now.step ? "now" : done[i] ? "done" : ""}" ${i === now.step ? 'aria-current="step"' : ""}>${done[i] && i !== now.step ? ic("check") : ""}<span>${name}${done[i] && i !== now.step ? '<span class="sr-only"> 마침</span>' : ""}</span></li>`).join("")}</ol>`;
  let act = "";
  if (now.key === "vote") {
    const pick = S.dlgPick || [], left = DIALOGUE.pick - pick.length;
    act = `<div class="now-votes" role="group" aria-label="선택 주제">${choiceTopics().map(x => `<label class="vote"><input type="checkbox" data-vote="${esc(x.id)}" ${pick.includes(x.id) ? "checked" : ""} ${!pick.includes(x.id) && !left ? "disabled" : ""}><span data-noi18n>${esc(x.title)}</span></label>`).join("")}</div>
      <button class="btn block now-go" id="voteBtn" ${!left && !S.voteSending ? "" : "disabled"}>${S.voteSending ? "보내는 중…" : left ? `${["", "하나", "두 개", "세 개"][left] || left + "개"} 더 골라 주세요` : `이 ${DIALOGUE.pick}개로 투표하기`}</button>
      <p class="small muted now-foot">한 번 보내면 바꿀 수 없어요.</p>`;
  } else if (now.key === "checkin") act = checkinForm();
  else if (now.go) act = `<button class="btn block now-go" data-dlg-go="${now.go}">${now.button}</button>`;
  return `<section class="card dlg-now" data-now="${now.key}">${steps}
    ${seated ? `<p class="now-seat"><b>${t.n}번 테이블</b>${role ? `<span class="pill p-gold">${role === "facilitator" ? "진행자" : "서기"}</span>` : ""}</p>` : ""}
    <h2>${now.title}</h2><p class="now-text">${now.text}</p>
    ${seated && st.phase !== "done" ? `<p class="now-topic"><span class="small muted">우리 테이블 주제</span><span data-noi18n>${esc(topicTitle(t.topicId))}</span></p>` : ""}
    ${timerHtml("dlgTimerT")}${act}</section>`;
}
// 접어 두는 것: 입장 확인(아직이면), 내가 고른 주제, 토론 주제, 토론 안내, 행사 시간표
function moreCard(now) {
  const st = S.dlg, fixed = fixedTopics(), choice = choiceTopics(), rows = [];
  if (["setup", "voting", "closed"].includes(st.phase) && S.topics.length && !S.myCheckin && now.key !== "checkin") rows.push(fold("checkin", "현장 입장 확인", "아직", `<p class="small muted" style="margin:0 0 8px">행사장 대형 화면의 QR을 찍거나 4자리 입장 코드를 넣어 주세요.</p>${checkinForm()}`));
  if (st.phase === "voting" && S.myVote) rows.push(fold("mine", "내가 고른 주제", `${S.myVote.length}개`, topicList(S.myVote.map(topicById).filter(Boolean))));
  if (S.topics.length) rows.push(st.phase === "setup" || st.phase === "voting"
    ? fold("topics", "토론 주제(안)", `고정 ${fixed.length} · 선택 ${choice.length}`, `${topicList([...fixed, ...choice])}<p class="small muted" style="margin:10px 0 0">고정 주제 ${fixed.length}개는 투표 없이 토론하고, 선택 주제 ${choice.length}개 중 ${DIALOGUE.pick}개는 현장 투표로 정해요.</p>`)
    : fold("topics", "확정된 토론 주제", `투표 ${st.voters || 0}명`, topicList((st.chosen || []).map(topicById).filter(Boolean), x => x.kind === "choice" ? `<div class="small muted">${st.tally?.[x.id] || 0}표</div>` : "")));
  rows.push(fold("guide", "토론 안내", "", `<ul class="small muted" style="margin:0;padding-left:1.1em"><li>고정 주제 ${fixed.length || 3}개와 투표로 고른 주제 ${DIALOGUE.pick}개를 테이블별로 동시에 ${DIALOGUE.minutes}분 토론해요.</li><li>한 분은 한 테이블에만 앉아요(중간 이동 없음).</li><li>서로 존중하고, 발언 기회를 고르게 나눠요.</li><li>메모와 정리에는 발언자 이름·소속을 적지 않아요.</li></ul>`));
  rows.push(fold("program", "행사 시간표(안)", programLabel(), programBody()));
  return `<section class="card dlg-more" aria-label="주제와 안내">${rows.join("")}</section>`;
}

// ───── 정리 결과: 동의한 점과 다른 의견을 나란히 ─────
const resId = x => (x.id === "all" ? 0 : Number(x.id));
function resCard(x, head) {
  const c = summaryCard(x.text), list = (items, none) => items.length ? `<ul>${items.map(i => `<li>${esc(i)}</li>`).join("")}</ul>` : `<p class="small muted">${none}</p>`;
  return `<article class="res-card">${head}${c ? `<div class="res-two" data-noi18n><div class="res-col same"><h3>${c.left.label}</h3>${list(c.left.items, "적힌 내용이 없어요")}</div><div class="res-col"><h3>다른 의견</h3>${list(c.differ, "적힌 내용이 없어요")}</div></div>${fold("res_" + x.id, "정리문 모두 보기", "", summaryBody(x))}` : summaryBody(x)}</article>`;
}
function resultCard() {
  const pub = S.published.slice().sort((a, b) => resId(a) - resId(b)), mine = myTableRow();
  const views = [["all", "전체"], ["topic", "주제별"], ...(mine ? [["mine", "내 테이블"]] : [])], view = views.some(([k]) => k === S.dlgView) ? S.dlgView : "all";
  const tableOf = x => S.tables.find(t => String(t.n) === x.id);
  const wait = '<p class="small muted res-wait">아직 공개 전이에요. 진행자 확인과 운영진 승인을 거친 뒤 보여요.</p>';
  const full = x => resCard(x, x.id === "all" ? '<p class="res-h"><b>전체 종합</b></p>' : `<p class="res-h"><b>${x.id}번 테이블</b></p><p class="k res-topic" data-noi18n>${esc(topicTitle(tableOf(x)?.topicId))}</p>`);
  let list;
  if (view === "topic") list = (S.dlg.chosen || []).map(topicById).filter(Boolean).map(tp => {
    const got = pub.filter(x => tableOf(x)?.topicId === tp.id);
    return `<div class="res-group"><h3 class="k" data-noi18n>${esc(tp.title)}</h3>${got.length ? got.map(x => resCard(x, `<p class="res-h"><b>${x.id}번 테이블</b></p>`)).join("") : wait}</div>`;
  }).join("");
  else if (view === "mine") { const x = pub.find(p => p.id === String(mine.n)); list = x ? full(x) : `<p class="k res-topic" data-noi18n>${esc(topicTitle(mine.topicId))}</p>${wait}`; }
  else list = pub.map(full).join("");
  return `<section class="card dlg-result">${cardH("정리 결과", `<span class="small muted">${pub.length}건 공개</span>`)}
    ${pub.length ? `<div class="chips" role="group" aria-label="결과 나눠 보기" data-noi18n>${views.map(([k, l]) => `<button class="chip" type="button" data-dlg-view="${k}" aria-pressed="${k === view}">${l}</button>`).join("")}</div>
      <div class="res-list${view === "all" ? " grid" : ""}">${list}</div>
      <p class="small muted res-foot">${pub.some(x => x.source === "ai") ? esc(AI_NOTICE) + " · " : ""}${esc(SUMMARY_NOTICE)}</p>`
      : empty("", "아직 공개된 정리 결과가 없어요", "진행자 확인과 운영진 승인을 거친 뒤 공개돼요.")}</section>`;
}

// 의견 쪽지: 내 테이블에 이름 없이 짧은 의견(1인 3장). 진행자·서기는 메모가 먼저라 접어 둠
function opinionCard(n, role) {
  const sent = S.myOpinions.length, left = OPINION.max - sent;
  const wrap = inner => role ? `<section class="card dlg-opinion">${fold("opinion", "나도 쪽지 보내기", `${sent} / ${OPINION.max}`, inner)}</section>` : `<section class="card dlg-opinion">${cardH("의견 쪽지", `<span class="pill ${left ? "p-warn" : "p-mute"}">${sent} / ${OPINION.max}</span>`)}${inner}</section>`;
  return wrap(`
    <p class="small muted" style="margin:0 0 8px">말로 꺼내기 어려운 의견을 ${n}번 테이블 진행자·서기에게 이름 없이 보내요. 한 장에 ${OPINION.len}자, 보낸 뒤에는 고칠 수 없어요. 다른 사람 이름·연락처는 적지 않아요.</p>
    ${sent ? `<details class="small"><summary>보낸 쪽지 ${sent}장</summary>${S.myOpinions.slice().sort((a, b) => a.k - b.k).map(o => `<div class="dlg-sum small" data-noi18n>${esc(o.text)}</div>`).join("")}</details>` : ""}
    ${left ? `<textarea id="opText" rows="3" maxlength="${OPINION.len}" data-noi18n placeholder="예: 청년 일자리 이야기를 더 듣고 싶어요">${esc(S.opDraft || "")}</textarea>
      <button class="btn block" id="opSend" style="margin-top:8px" ${S.opSending ? "disabled" : ""}>${S.opSending ? "보내는 중…" : "쪽지 보내기"}</button>` : '<p class="small muted" style="margin:0">쪽지 3장을 모두 보냈어요.</p>'}`);
}
function dlgSurveySheet() {
  sheet(`<div class="eyebrow">사회적 대화 만족도 조사</div><h2>오늘 토론은 어떠셨어요?</h2><p class="small muted" style="margin:0 0 12px">${DLG_SURVEY.length}문항이에요. 응답은 이름 없이 평균으로만 쓰여요.</p>
    <form class="form survey" id="dsvForm">${DLG_SURVEY.map((q, i) => `<fieldset class="sv"><legend>${i + 1}. ${esc(q)}</legend><div class="sv-scale">${SURVEY_SCALE.map((t, v) => `<label><input type="radio" name="d${i}" value="${v + 1}" required><span class="num">${v + 1}</span><small>${esc(t)}</small></label>`).join("")}</div></fieldset>`).join("")}
    <p class="err" id="dsvErr" role="alert" hidden></p><button class="btn" type="submit">응답 보내기</button></form>`);
  $("#dsvForm").onsubmit = async e => {
    e.preventDefault();
    const a = DLG_SURVEY.map((_, i) => Number((e.target.querySelector(`input[name=d${i}]:checked`) || {}).value || 0));
    const er = $("#dsvErr");
    if (a.some(v => !v)) { er.textContent = "모든 문항에 답해 주세요."; er.hidden = false; return; }
    const btn = e.target.querySelector("button[type=submit]"); btn.disabled = true;
    try { await B.submitDlgSurvey(a); closeSheet(); toast("응답을 보냈어요. 고마워요"); }
    catch (err) { btn.disabled = false; er.textContent = err.code === "permission-denied" ? "이미 응답했거나 아직 토론이 끝나지 않았어요." : "보내지 못했어요. 연결을 확인해 주세요."; er.hidden = false; }
  };
}
// 사회적 대화 결과보고서 초안(운영진)
function dlgReportSheet() {
  const t = dialogueReport({
    title: `${APP.year} ${APP.name} 사회적 대화`, date: fmtDate(todayStr()), state: S.dlg, topics: S.topics, tables: S.tables,
    assign: S.tableAssign, members: S.users.filter(isDialogueMember).length, checkins: S.checkins.length, summaries: S.summaries,
    opinions: S.opinions, surveys: S.dlgSurveys, notes: S.notes
  });
  sheet(`<h2 style="margin:0 0 6px;font-size:1.05rem">사회적 대화 결과보고서 초안</h2><p class="small muted" style="margin:0 0 10px">앱에 쌓인 숫자와 공개된 정리문으로 채운 초안이에요. 복사해서 한글 문서에 붙여 넣고 담당자가 검토해 주세요.</p><textarea id="dRpt" rows="16" data-noi18n style="width:100%;font-size:.8rem;padding:10px;border-radius:12px;border:1px solid var(--line);background:var(--surface)">${esc(t)}</textarea><button class="btn block" style="margin-top:10px" id="cpDRpt">복사</button>`);
  $("#cpDRpt").onclick = () => copyText($("#dRpt").value, "보고서 초안을 복사했어요", $("#dRpt"));
}
function noteCard(n, role) {
  const note = S.notes[n] || { text: "", at: 0 };
  // 앱을 닫았다 열어도 기기에 남은 메모가 서버보다 새것이면 이어 씀
  const saved = LS.get(`dlgNote_${n}`, null);
  if (S.noteDraft[n] == null && saved?.text != null && saved.at > (note.at || 0) && saved.text !== note.text) S.noteDraft[n] = saved.text;
  const parts = splitNote(S.noteDraft[n] ?? note.text), slips = S.opinions[n] || [];
  return `<section class="card dlg-note${role === "facilitator" ? "" : " solo"}">${cardH(`${n}번 테이블 서기 메모`, S.dlg.phase === "discussion" && S.dlg.startAt ? `<span class="note-time small muted">남은 시간 ${timerB()}</span>` : "")}
    <p class="small muted" style="margin:0 0 10px">요점만 적어 주세요. 발언자 이름·소속·연락처는 적지 않아요.</p>
    <div class="note-parts">${NOTE_PARTS.map(p => `<label class="note-part" for="note_${p.key}"><b>${p.label}</b><textarea id="note_${p.key}" data-note="${p.key}" rows="${p.key === "ideas" ? 5 : 3}" data-noi18n placeholder="${p.hint}">${esc(parts[p.key])}</textarea></label>`).join("")}</div>
    ${fold("slips", "이름 없이 온 쪽지", `<span id="slipCount">${slips.length}장</span>`, `<p class="small muted" style="margin:0 0 8px">메모에 참고하고, 비방·개인정보는 옮기지 않아요.</p><div id="slipBody">${slipList(slips)}</div>`, "note-slips")}
    <div class="note-save"><span class="small muted" id="noteState" role="status">${noteStateText(note)}</span><button class="btn ghost mini" id="noteSave">지금 저장</button></div>
    ${role === "facilitator" ? "" : '<p class="small muted" style="margin:8px 0 0">정리문 확인은 진행자가 해요.</p>'}</section>`;
}
const noteStateText = note => S.noteSaving ? "올리는 중… 이 기기에는 남아 있어요" : S.noteError ? "아직 못 올렸어요. 이 기기에는 남아 있어요" : note?.at ? `저절로 저장됨 · ${fmtTime(note.at)}` : "적으면 저절로 저장돼요";
// 적는 중에 온 쪽지: 화면 전체를 다시 그리지 않고 쪽지 칸만 바꿈
function patchSlips(n) {
  if (S.role !== "p" || S.myTable !== n || !$("#slipBody")) return;
  const slips = S.opinions[n] || [];
  $("#slipBody").innerHTML = slipList(slips); $("#slipCount").textContent = `${slips.length}장`;
}
function mySummaryCard(n) {
  const x = S.mySummary;
  const flags = x ? summaryFlags(x.text) : [];
  return `<section class="card dlg-check">${cardH("정리문 확인(진행자)", sumPill(x))}
    ${x ? `<textarea id="sumText" rows="9" maxlength="${DIALOGUE.summaryMax}" data-noi18n ${x.status === "published" ? "disabled" : ""}>${esc(S.sumDraft ?? x.text)}</textarea>
      ${flags.length ? `<p class="small" style="margin:6px 0 0;color:var(--bad)">자동 점검: ${esc(flags.join(" · "))} — 확인해 주세요.</p>` : ""}
      <p class="small muted" style="margin:6px 0 0">${x.source === "ai" ? `AI 초안(${esc(x.model || "")}) · ` : "직접 작성 · "}평가·찬반 판정 없이 나온 의견만, 소수 의견은 한 줄 이상 남겨요.</p>
      ${x.status === "published" ? '<p class="small muted">공개되었어요. 고칠 일이 있으면 운영진에게 말씀해 주세요.</p>' : `<div class="row wrap" style="gap:8px;margin-top:8px"><button class="btn ghost" id="sumSave">고쳐서 저장</button>${x.status === "draft" ? '<button class="btn" id="sumCheck">확인 완료 · 공개 요청</button>' : '<span class="pill p-warn">운영진 공개 승인 대기</span>'}</div>`}`
      : `<p class="small muted" style="margin:0 0 8px">토론이 끝나면 AI 정리 초안이 여기에 와요. AI를 쓰지 않을 때는 직접 써도 돼요.</p><button class="btn ghost block" id="sumWrite">직접 쓰기</button>`}
  </section>`;
}
// 운영진: 테이블 메모와 정리문 편집 시트
function staffNoteSheet(id) {
  const note = id === "all" ? null : S.notes[id];
  const x = S.summaries.find(s => s.id === String(id));
  sheet(`<h2 style="margin:0 0 8px;font-size:1.05rem">${id === "all" ? "전체 종합 정리" : `${id}번 테이블`}</h2>
    ${note ? `<details><summary class="small">서기 메모 ${note.text.length}자</summary><div class="dlg-sum small" data-noi18n>${esc(note.text).replace(/\n/g, "<br>")}</div></details>` : ""}
    ${id === "all" ? "" : `<details><summary class="small">의견 쪽지 ${(S.opinions[id] || []).length}건</summary>${slipList(S.opinions[id] || [])}</details>`}
    <label class="f">정리문<textarea id="sSum" rows="10" maxlength="${DIALOGUE.summaryMax}" data-noi18n>${esc(x?.text || "")}</textarea></label>
    <p class="small muted" id="sFlags" style="margin:4px 0 8px">${x ? esc(summaryFlags(x.text).join(" · ")) : ""}</p>
    <button class="btn block" id="sSave">초안으로 저장</button>`);
  $("#sSum").oninput = () => { $("#sFlags").textContent = summaryFlags($("#sSum").value).join(" · "); };
  $("#sSave").onclick = async () => {
    const text = $("#sSum").value.trim(); if (!text) return toast("내용을 적어 주세요");
    try { await B.saveSummary(id, text, { source: "manual", flags: summaryFlags(text) }); closeSheet(); toast("초안으로 저장했어요. 확인 뒤 공개할 수 있어요"); }
    catch (e) { toast("저장하지 못했어요"); }
  };
}
function topicSheet(id) {
  const t = id ? topicById(id) : { title: "", kind: "choice", order: S.topics.length + 1, note: "" };
  sheet(`<h2 style="margin:0 0 8px;font-size:1.05rem">${id ? "주제 고치기" : "주제 추가"}</h2>
    <label class="f">주제 문장<textarea id="tTitle" rows="3" maxlength="200" data-noi18n>${esc(t.title)}</textarea></label>
    <div class="row" style="gap:8px"><label class="f" style="flex:1">구분<select id="tKind"><option value="fixed" ${t.kind === "fixed" ? "selected" : ""}>고정(투표 없이 토론)</option><option value="choice" ${t.kind === "choice" ? "selected" : ""}>선택(투표)</option></select></label><label class="f" style="flex:.6">순서<input id="tOrder" type="number" min="0" max="99" value="${t.order}"></label></div>
    <label class="f">짧은 설명(선택)<input id="tNote" maxlength="300" value="${esc(t.note)}"></label>
    <button class="btn block" id="tSave">저장</button>${id && S.dlg.phase === "setup" ? '<button class="btn ghost danger block" id="tDel" style="margin-top:8px">삭제</button>' : ""}`);
  $("#tSave").onclick = async () => {
    const title = $("#tTitle").value.trim(); if (!title) return toast("주제 문장을 적어 주세요");
    try { await B.saveTopic(id, { title, kind: $("#tKind").value, order: Math.max(0, Math.min(99, parseInt($("#tOrder").value, 10) || 0)), note: $("#tNote").value.trim() }); closeSheet(); toast("주제를 저장했어요"); }
    catch (e) { toast("저장하지 못했어요"); }
  };
  if ($("#tDel")) $("#tDel").onclick = async () => { try { await B.deleteTopic(id); closeSheet(); } catch (e) { toast("투표가 시작된 뒤에는 지울 수 없어요"); } };
}
// 대형 화면(행사장 송출): 투표 막대 또는 남은 시간
// 토론 중에는 남은 시간 옆에 테이블 번호와 주제, 다음 순서를 함께 보여 줌. 열어 둔 채로 자료가 바뀌면 그때그때 다시 그림
function bigBody() {
  const st = S.dlg, choice = choiceTopics().map(t => t.id);
  const ci = S.checkinCode && ["setup", "voting", "closed"].includes(st.phase)
    ? `<div class="big-checkin"><div class="big-qr">${qrSvg(`${location.origin}${location.pathname}?checkin=${S.checkinCode}`)}</div><div><p>입장 코드</p><b class="num">${esc(S.checkinCode)}</b><p>입장 ${S.checkins.length}명</p></div></div>` : "";
  const seats = S.tables.length ? `<ol class="big-tables${S.tables.length > 6 ? " many" : ""}" aria-label="테이블별 주제">${S.tables.map(t => `<li><b>${t.n}번</b><span data-noi18n>${esc(topicTitle(t.topicId))}</span></li>`).join("")}</ol>` : "";
  const next = nextAfterDiscussion(st.program);
  const ms = remainingMs(st.startAt);
  const main = {
    setup: `<p class="big-say">곧 시작해요. 휴대폰 '대화' 탭을 열어 주세요</p>`,
    voting: `<p class="big-say">함께 이야기할 주제 ${DIALOGUE.pick}개를 골라 주세요</p><p>투표 ${S.votes.length}명 · 결과는 마감 뒤 확정</p>${tallyBars(choice, true)}`,
    closed: seats ? `<p class="big-say">내 번호 테이블에 앉아 주세요</p><p>번호는 휴대폰 '대화' 탭에 보여요</p>${seats}` : `<p class="big-say">토론 주제가 정해졌어요</p><ol class="big-topics">${(st.chosen || []).map(id => `<li data-noi18n>${esc(topicTitle(id))}</li>`).join("")}</ol>`,
    discussion: `<div class="big-clock${hot(ms) ? " hot" : ""}"><p>남은 시간</p>${timerB("dlg-bigtime")}<p class="big-cue" data-dlg-cue>${timeCue(ms)}</p></div>${seats}${next ? `<p class="big-next">다음 순서 <b>${esc(next)}</b></p>` : ""}`,
    done: `<p class="big-say">토론이 끝났어요. 고맙습니다</p><p>휴대폰 '대화' 탭에서 만족도 조사에 답해 주세요</p>${next ? `<p class="big-next">다음 순서 <b>${esc(next)}</b></p>` : ""}`
  }[st.phase] || "";
  return `<h2>사회적 대화 · ${PHASE_LABEL[st.phase]}${st.rehearsal ? " (리허설)" : ""}</h2>${ci}${main}`;
}
function bigScreen() { sheet(`<div class="dlg-big" id="bigBody">${bigBody()}</div>`, null, null, "full"); }
async function setPhase(patch) {
  try { await B.setDialogue({ ...S.dlg, ...patch }); return true; }
  catch (e) { toast("바꾸지 못했어요. 연결을 확인해 주세요"); return false; }
}
async function closeVote() {
  const choice = sortTopics(S.topics).filter(t => t.kind === "choice").map(t => t.id);
  const fixed = sortTopics(S.topics).filter(t => t.kind === "fixed").map(t => t.id);
  const counts = tallyVotes(S.votes, choice);
  let { chosen, tie, need } = pickTopics(counts);
  if (need) {
    // 동점: 진행자(운영진)가 고름
    const picked = await new Promise(res => {
      let sel = [];
      sheet(`<h2 style="margin:0 0 6px;font-size:1.05rem">동점 주제에서 ${need}개 고르기</h2><p class="small muted" style="margin:0 0 10px">${tie.length}개 주제가 ${counts[tie[0]]}표로 같아요.</p><div class="list">${tie.map(id => `<label class="li check-li"><input type="checkbox" data-tie="${esc(id)}"><div class="body" data-noi18n>${esc(topicTitle(id))}</div></label>`).join("")}</div><button class="btn block" id="tieOk" style="margin-top:10px" disabled>확정</button>`, () => res(null));
      $$("[data-tie]").forEach(c => (c.onchange = () => { sel = $$("[data-tie]:checked").map(x => x.dataset.tie); $("#tieOk").disabled = sel.length !== need; }));
      $("#tieOk").onclick = () => { closeSheet(); res(sel); };
    });
    if (!picked) return;
    chosen = [...chosen, ...picked];
  }
  if (!await confirmSheet("투표를 마감할까요?", `투표 ${S.votes.length}명. 확정 주제: ${chosen.map(topicTitle).join(" / ")}`, "마감·확정")) return;
  if (await setPhase({ phase: "closed", chosen: [...fixed, ...chosen], tally: counts, voters: S.votes.length })) toast("주제가 확정됐어요. 이제 자동 배정을 눌러 주세요");
}
function autoPlan() {
  const all = S.users.filter(isDialogueMember), inRoom = new Set(S.checkins);
  // 행사 당일 자동화: 입장 확인한 분이 있으면 그분들만 배정
  const members = inRoom.size ? all.filter(u => inRoom.has(u.uid)) : all;
  if (!members.length) return toast("참여 자격이 있는 자문위원이 없어요");
  const picks = fromPairs(S.votes.map(v => [v.uid, v.picks]));
  try {
    const p = planTables(members.map(u => ({ uid: u.uid, picks: picks[u.uid] || [] })), S.dlg.chosen || []);
    // 진행자·서기 기본값: 테이블 앞 두 사람(운영진이 바꿀 수 있음)
    S.dlgPlan = { tables: p.tables.map(t => ({ ...t, facilitator: t.uids[0] || "", scribe: t.uids[1] || "" })), assign: p.assign };
    render();
    toast(`${inRoom.size ? `입장 ${members.length}명으로 ` : ""}${p.tables.length}개 테이블로 나눴어요. 진행자·서기를 확인하고 저장해 주세요`);
  } catch (e) { toast(e.message); }
}

// '지금 할 일' 단추가 데려가는 곳: 접힌 칸이면 펴고, 바로 적을 수 있게 첫 입력 칸에 초점을 둠
function dlgGo(to) {
  if (to === "survey") return dlgSurveySheet();
  const el = $({ note: ".dlg-note", opinion: ".dlg-opinion", check: ".dlg-check", result: ".dlg-result", topics: '[data-fold="topics"]' }[to]);
  if (!el) return;
  if (el.tagName === "DETAILS") el.open = true;
  el.scrollIntoView({ block: "start", behavior: RM ? "auto" : "smooth" });
  const field = el.querySelector("textarea:not(:disabled),button.chip,summary");
  if (field) field.focus({ preventScroll: true });
}

Object.assign(BIND, {
  dlg() {
    $$("[data-vote]").forEach(c => (c.onchange = () => {
      const id = c.dataset.vote, pick = new Set(S.dlgPick || []);
      if (c.checked) pick.add(id); else pick.delete(id);
      S.dlgPick = [...pick].slice(0, DIALOGUE.pick); redraw();
    }));
    $$("[data-fold]").forEach(d => (d.ontoggle = () => { S.folds[d.dataset.fold] = d.open; }));
    $$("[data-dlg-view]").forEach(b => (b.onclick = () => { S.dlgView = b.dataset.dlgView; redraw(); }));
    $$("[data-dlg-go]").forEach(b => (b.onclick = () => dlgGo(b.dataset.dlgGo)));
    if ($("#voteBtn")) $("#voteBtn").onclick = async () => {
      if ((S.dlgPick || []).length !== DIALOGUE.pick) return;
      S.voteSending = true; render();
      try { await B.castVote(S.dlgPick); toast("투표했어요"); S.dlgPick = []; }
      catch (e) { toast(e.code === "permission-denied" ? "투표할 수 없어요(마감됐거나 이미 투표함)" : "보내지 못했어요. 연결을 확인해 주세요"); }
      S.voteSending = false; render();
    };
    const n = S.myTable;
    const boxes = $$("[data-note]");
    if (boxes.length) {
      const state = () => { if ($("#noteState")) $("#noteState").textContent = noteStateText(S.notes[n]); };
      const compose = () => joinNote(fromPairs(boxes.map(b => [b.dataset.note, b.value])));
      // 세 칸을 합친 글자 수가 상한(보안 규칙)을 넘지 않게, 남은 만큼만 더 적을 수 있음
      const room = () => { const used = boxes.reduce((sum, b) => sum + b.value.length, 0); boxes.forEach(b => (b.maxLength = Math.max(b.value.length, DIALOGUE.noteMax - 100 - (used - b.value.length)))); };
      const save = async () => {
        clearTimeout(S.noteTimer);
        const text = S.noteDraft[n]; if (text == null) return state();
        S.noteSaving = true; S.noteError = false; state();
        // 기기 저장은 즉시, 서버는 연결되면(Firebase 오프라인 대기열)
        LS.set(`dlgNote_${n}`, { text, at: Date.now() });
        try { await B.saveNote(n, text); if (S.noteDraft[n] === text) delete S.noteDraft[n]; } catch (e) { S.noteError = true; toast("메모를 올리지 못했어요. 기기에는 남아 있어요"); }
        S.noteSaving = false; state();
      };
      boxes.forEach(b => {
        b.oninput = () => { const text = compose(); S.noteDraft[n] = text; LS.set(`dlgNote_${n}`, { text, at: Date.now() }); room(); clearTimeout(S.noteTimer); S.noteTimer = setTimeout(save, 4000); };
        b.onchange = save;
      });
      room();
      $("#noteSave").onclick = save;
    }
    if ($("#sumText")) $("#sumText").oninput = e => { S.sumDraft = e.target.value; };
    const saveSum = async () => {
      const text = (S.sumDraft ?? S.mySummary?.text ?? "").trim(); if (!text) { toast("내용을 적어 주세요"); return false; }
      try { await B.saveSummary(n, text, { source: S.mySummary.source || "manual", model: S.mySummary.model || "", flags: summaryFlags(text) }); S.sumDraft = null; return true; }
      catch (e) { toast("저장하지 못했어요"); return false; }
    };
    if ($("#sumSave")) $("#sumSave").onclick = async () => { if (await saveSum()) toast("고쳐서 저장했어요"); };
    if ($("#sumCheck")) $("#sumCheck").onclick = async () => {
      if (!await confirmSheet("정리문을 확인했나요?", "확인 뒤 운영진이 공개를 승인하면 모든 자문위원에게 보여요.", "확인 완료")) return;
      if (S.sumDraft != null && !await saveSum()) return;
      try { await B.checkSummary(n); toast("확인했어요. 운영진 승인 뒤 공개돼요"); } catch (e) { toast("처리하지 못했어요"); }
    };
    if ($("#ciCode")) $("#ciCode").oninput = e => { S.ciDraft = e.target.value.replace(/\D/g, "").slice(0, 4); e.target.value = S.ciDraft; };
    if ($("#ciBtn")) $("#ciBtn").onclick = async () => {
      const code = (S.ciDraft ?? checkinParam ?? "").trim();
      if (!checkinCodeOk(code)) return toast("입장 코드 4자리를 넣어 주세요");
      try { await B.checkIn(code); S.ciDraft = null; toast("입장을 확인했어요"); }
      catch (e) { toast(e.code === "permission-denied" ? "입장 코드가 맞지 않거나 입장 확인이 닫혔어요" : "보내지 못했어요. 연결을 확인해 주세요"); }
    };
    if ($("#opText")) $("#opText").oninput = e => { S.opDraft = e.target.value; };
    if ($("#opSend")) $("#opSend").onclick = async () => {
      const text = (S.opDraft || "").trim(); if (!text) return toast("쪽지 내용을 적어 주세요");
      const used = new Set(S.myOpinions.map(o => o.k)), k = [1, 2, 3].find(x => !used.has(x));
      if (!k) return toast("쪽지 3장을 모두 보냈어요");
      S.opSending = true; render();
      try { await B.sendOpinion(n, k, text.slice(0, OPINION.len)); S.opDraft = ""; toast("쪽지를 보냈어요"); }
      catch (e) { toast(e.code === "permission-denied" ? "지금은 보낼 수 없어요(토론 전이거나 다른 테이블)" : "보내지 못했어요. 연결을 확인해 주세요"); }
      S.opSending = false; render();
    };
    if ($("#sumWrite")) $("#sumWrite").onclick = () => { S.mySummary = { text: "", status: "draft", source: "manual" }; S.sumDraft = "○ 핵심 쟁점\n- \n○ 모인 의견\n- \n○ 함께 동의한 점\n- \n○ 다른 의견(소수 의견)\n- "; redraw(); };
  },
  dlgops() {
    $("#dlgProgram").onchange = e => setPhase({ program: e.target.value });
    $("#dlgScreen").onclick = bigScreen;
    $("#dlgReportBtn").onclick = dlgReportSheet;
    if ($("#evMake")) $("#evMake").onclick = () => {
      const drafts = eventNoticeDrafts({ date: $("#evDate").value, time: $("#evTime").value || "13:00", place: $("#evPlace").value.trim() });
      if (!drafts.length) return toast("앞으로 7일보다 뒤의 행사 날짜를 넣어 주세요");
      sheet(`<h2 style="margin:0 0 8px;font-size:1.05rem">행사 안내 공지 ${drafts.length}건</h2><p class="small muted" style="margin:0 0 10px">문구를 고친 뒤 저장하면 예약돼요. 특정 정책 찬반 표현은 넣지 않아요.</p>
        ${drafts.map((d, i) => `<fieldset class="sv"><legend>${fmtTime(d.publishAt)} 게시</legend><label class="f">제목<input data-ev-t="${i}" maxlength="60" value="${esc(d.title)}"></label><label class="f">내용<textarea data-ev-b="${i}" rows="4" maxlength="1000">${esc(d.body)}</textarea></label></fieldset>`).join("")}
        <button class="btn block" id="evSave">확인하고 예약</button>`);
      $("#evSave").onclick = async () => {
        try {
          for (const [i, d] of drafts.entries()) await B.addScheduledNotice({ id: d.id, kind: d.kind, publishAt: d.publishAt, title: $(`[data-ev-t="${i}"]`).value.trim() || d.title, body: $(`[data-ev-b="${i}"]`).value.trim() || d.body });
          closeSheet(); toast(`안내 공지 ${drafts.length}건을 예약했어요`);
        } catch (e) { toast("예약하지 못했어요"); }
      };
    };
    if ($("#ciMake")) $("#ciMake").onclick = async () => {
      const buf = new Uint32Array(1); crypto.getRandomValues(buf); const code = String(1000 + buf[0] % 9000);
      try { await B.setCheckinCode(code); toast(`입장 코드 ${code}를 만들었어요. 대형 화면에 띄워 주세요`); } catch (e) { toast("만들지 못했어요"); }
    };
    if ($("#ciStop")) $("#ciStop").onclick = async () => { try { await B.setCheckinCode(""); toast("입장 확인을 닫았어요"); } catch (e) { toast("닫지 못했어요"); } };
    if ($("#dlgRehearsal")) $("#dlgRehearsal").onchange = async e => {
      const on = e.target.checked;
      if (!await confirmSheet(on ? "리허설로 진행할까요?" : "실제 행사로 바꿀까요?", on ? "모든 화면과 결과보고서에 '리허설' 표시가 붙어요. 끝나면 초기화해 주세요." : "'리허설' 표시가 사라져요. 리허설 기록은 먼저 초기화해 주세요.", on ? "리허설로" : "실제 행사로")) { e.target.checked = !on; return; }
      if (await setPhase({ rehearsal: on })) toast(on ? "리허설로 진행해요" : "실제 행사로 바꿨어요");
    };
    if ($("#dlgOpen")) $("#dlgOpen").onclick = async () => {
      const choice = S.topics.filter(t => t.kind === "choice").length;
      if (choice < DIALOGUE.pick) return toast(`선택 주제가 ${DIALOGUE.pick}개 이상 있어야 해요`);
      if (await confirmSheet("투표를 열까요?", `참여 자격이 있는 자문위원이 선택 주제 ${choice}개 중 ${DIALOGUE.pick}개를 골라요. 1인 1회예요.`, "투표 열기")) setPhase({ phase: "voting", chosen: [], tally: {}, voters: 0, startAt: null });
    };
    if ($("#dlgClose")) $("#dlgClose").onclick = closeVote;
    if ($("#dlgPlan")) $("#dlgPlan").onclick = async () => { if (!S.tables.length || await confirmSheet("다시 배정할까요?", "지금 배정을 새 자동 배정으로 바꿔요. 저장하기 전까지는 바뀌지 않아요.", "자동 배정")) autoPlan(); };
    if ($("#dlgStart")) $("#dlgStart").onclick = async () => {
      if (S.dlgPlan) return toast("먼저 배정을 저장해 주세요");
      const empty = S.tables.filter(t => !t.facilitator || !t.scribe).map(t => t.n);
      if (await confirmSheet("토론을 시작할까요?", `${S.tables.length}개 테이블이 동시에 ${DIALOGUE.minutes}분 토론해요.${empty.length ? ` 진행자·서기가 비어 있는 테이블: ${empty.join(", ")}번` : ""}`, "시작")) { S._dlg5Toast = S._dlgEndToast = false; setPhase({ phase: "discussion", startAt: "now" }); }
    };
    if ($("#dlgEnd")) $("#dlgEnd").onclick = async () => { if (await confirmSheet("토론을 마칠까요?", "서기 메모는 계속 고칠 수 있고, AI 정리 프로그램이 정리를 시작해요.", "토론 종료")) setPhase({ phase: "done" }); };
    $$("[data-fac],[data-scr]").forEach(s => (s.onchange = () => {
      const n = +(s.dataset.fac || s.dataset.scr), key = s.dataset.fac ? "facilitator" : "scribe";
      if (!S.dlgPlan) { S.dlgEdit = S.dlgEdit || S.tables.map(t => ({ ...t })); const t = S.dlgEdit.find(x => x.n === n); t[key] = s.value; S.dlgDirty = true; $("#dlgSaveTables").disabled = false; return; }
      S.dlgPlan.tables.find(x => x.n === n)[key] = s.value;
    }));
    if ($("#dlgSaveTables")) $("#dlgSaveTables").onclick = async () => {
      const tables = S.dlgPlan ? S.dlgPlan.tables : (S.dlgEdit || S.tables);
      const bad = tables.find(t => t.facilitator && t.facilitator === t.scribe);
      if (bad) return toast(`${bad.n}번 테이블의 진행자와 서기가 같아요`);
      try { await B.saveTables(tables, S.dlgPlan ? S.dlgPlan.assign : S.tableAssign); S.dlgPlan = null; S.dlgEdit = null; S.dlgDirty = false; toast("배정을 저장했어요. 자문위원 화면에 테이블 번호가 보여요"); render(); }
      catch (e) { toast("저장하지 못했어요"); }
    };
    $$("[data-topic-edit]").forEach(b => (b.onclick = () => topicSheet(b.dataset.topicEdit)));
    $("#topicAdd").onclick = () => topicSheet(null);
    $$("[data-dlg-note]").forEach(b => (b.onclick = () => staffNoteSheet(b.dataset.dlgNote)));
    $$("[data-dlg-pub]").forEach(b => (b.onclick = async () => {
      const id = b.dataset.dlgPub;
      if (!await confirmSheet("공개를 승인할까요?", "모든 자문위원 화면에 공개돼요. 'AI로 정리한 초안을 진행자가 확인함', '기관 입장이 아님' 표시가 함께 붙어요.", "공개 승인")) return;
      try { await B.publishSummary(id); toast("공개했어요"); } catch (e) { toast("공개하지 못했어요(확인한 사람과 다른 운영진만 가능)"); }
    }));
    if ($("#allCheck")) $("#allCheck").onclick = async () => { try { await B.checkSummary("all"); toast("확인했어요. 다른 운영진이 공개를 승인해 주세요"); } catch (e) { toast("처리하지 못했어요"); } };
    if ($("#dlgReset")) $("#dlgReset").onclick = async () => {
      if (!isAdmin()) return;
      if (await confirmSheet("모두 초기화할까요?", "투표·배정·서기 메모·정리문이 지워지고 되돌릴 수 없어요. 주제는 남아요.", "초기화", true)) {
        try { await B.resetDialogue(); S.dlgPlan = null; toast("준비 단계로 돌렸어요"); } catch (e) { toast("초기화하지 못했어요"); }
      }
    };
  }
});

// 구독: 자문위원(본인 테이블만)과 운영진(전체)
let tableSubs = [], tableSubKey = "";
function syncTableSubs() {
  const staffSide = S.staff && S.console;
  const want = staffSide ? S.tables.map(t => t.n) : (myTableRole() ? [S.myTable] : []);
  const mine = !staffSide && S.myTable ? S.myTable : 0;
  const key = (staffSide ? "a" : "p") + want.join(",") + (myTableRole() === "facilitator" ? "f" : "") + `m${mine}`;
  if (key === tableSubKey) return;
  tableSubKey = key; tableSubs.forEach(u => u?.()); tableSubs = [];
  for (const n of want) tableSubs.push(B.watchNote(n, r => { if (r) { S.notes[n] = r; refreshDlg(); } }));
  for (const n of want) tableSubs.push(B.watchOpinions(n, r => { if (r) { S.opinions[n] = r; patchSlips(n); refreshDlg(); } }));
  S.myOpinions = [];
  if (mine) tableSubs.push(B.watchMyOpinions(mine, r => { S.myOpinions = r; refreshDlg(); }));
  if (!staffSide && myTableRole() === "facilitator") tableSubs.push(B.watchSummary(S.myTable, r => { S.mySummary = r; refreshDlg(); }));
}
// 사회적 대화 자료는 그 화면에서만 보이므로, 다른 화면일 때는 다시 그리지 않음(구형 Android 웹뷰 부담 줄임)
const dlgVisible = () => S.role === "p" ? S.tab.p === "dlg" : S.tab.a === "course" && courseSub() === "dlg";
const refreshDlg = () => { if ($("#bigBody")) $("#bigBody").innerHTML = bigBody(); if (dlgVisible()) refresh(); };
function startDialogue(staffSide) {
  const push = staffSide ? f => staffUnsubs.push(f) : f => unsubs.push(f);
  if (staffSide ? S._dlgStaff : S._dlgMember) return;
  if (staffSide) S._dlgStaff = true; else S._dlgMember = true;
  if (!S._dlgCommon) {
    S._dlgCommon = true;
    push(B.watchDialogue(r => { if (r) { if (r.startAt !== S.dlg.startAt) S._dlg5Toast = S._dlgEndToast = false; S.dlg = r; } refreshDlg(); }));
    push(B.watchTopics(r => { S.topics = r; refreshDlg(); }));
    push(B.watchTables(r => { S.tables = r; syncTableSubs(); refreshDlg(); }));
  }
  if (staffSide) {
    push(B.watchVotes(r => { S.votes = r; S.liveTally = tallyVotes(r, S.topics.filter(t => t.kind === "choice").map(t => t.id)); refreshDlg(); }));
    push(B.watchTableAssign(r => { S.tableAssign = r; refreshDlg(); }));
    push(B.watchSummaries(r => { S.summaries = r; refreshDlg(); }));
    push(B.watchDlgSurveys(r => { S.dlgSurveys = r; refreshDlg(); }));
    push(B.watchCheckins(r => { S.checkins = r; refreshDlg(); }));
    push(B.watchCheckinCode(r => { S.checkinCode = r; refreshDlg(); }));
  } else {
    push(B.watchMyVote(r => { S.myVote = r; refreshDlg(); }));
    push(B.watchMyTable(r => { S.myTable = r; syncTableSubs(); refreshDlg(); }));
    push(B.watchPublishedSummaries(r => { S.published = r; refreshDlg(); }));
    push(B.watchMyDlgSurvey(r => { S.myDlgSurvey = r; refreshDlg(); }));
    push(B.watchMyCheckin(r => { S.myCheckin = r; refreshDlg(); }));
  }
  push(() => { tableSubs.forEach(u => u?.()); tableSubs = []; tableSubKey = ""; S._dlgCommon = S._dlgStaff = S._dlgMember = false; });
}
const DLG_BLANK = () => ({ scheduled: [], pushRun: 0, checkins: [], checkinCode: "", myCheckin: false, ciDraft: null, opinions: {}, myOpinions: [], opDraft: "", opSending: false, dlgSurveys: [], myDlgSurvey: false, dlg: { phase: "setup", program: "3h", rehearsal: false, chosen: [], tally: {}, voters: 0, startAt: null }, topics: [], tables: [], votes: [], liveTally: {}, tableAssign: {}, summaries: [], published: [], notes: {}, noteDraft: {}, myVote: null, myTable: null, mySummary: null, sumDraft: null, folds: {}, dlgView: "all", noteSaving: false, noteError: false, noteTimer: 0, dlgPick: [], dlgPlan: null, dlgEdit: null, dlgDirty: false });
Object.assign(S, DLG_BLANK());

/* ───────── 데이터 구독 ───────── */
function stopAll() {
  clearTimeout(courseTimer);
  S._profSubs = false;
  noticeEpoch++;
  noticeUnsub?.();
  noticeUnsub = null;
  unsubs.forEach(unsub => unsub?.());
  staffUnsubs.forEach(unsub => unsub?.());
  unsubs = [];
  staffUnsubs = [];
}
let reminderKey = "";
function refreshReminders() {
  if (!remindersAvailable() || !LS.get("remind", false) || !isApprovedProfile(S.profile)) return;
  const key = JSON.stringify(S.lectures.map(l => [l.n, l.date, l.start, l.schedule ? l.schedule.start : 0]));
  if (key === reminderKey) return;
  reminderKey = key;
  syncReminders(S.lectures).catch(() => { reminderKey = ""; });
}
function refreshCourse() {
  clearTimeout(courseTimer);
  refreshReminders();
  if (!S.user || document.hidden) return;
  if ((S.profile && S.role === "p" && ["home", "sched", "att", "me"].includes(S.tab.p))
      || (S.role === "a" && ["dash", "scan"].includes(S.tab.a))) refresh();
  const now = Date.now();
  const nextMidnight = Date.parse(`${todayStr()}T00:00:00+09:00`) + 86_400_000;
  const boundaries = S.lectures.reduce((times, lecture) => {
    const { start, opensAt, closesAt } = lectureWindow(lecture);
    times.push(start, opensAt, closesAt + 1);
    return times;
  }, [nextMidnight]);
  courseTimer = setTimeout(refreshCourse, Math.min(...boundaries.filter(time => time > now)) - now);
}
document.addEventListener("visibilitychange", refreshCourse);

function startNotices() {
  noticeUnsub?.();
  const epoch = ++noticeEpoch;
  S.notices = [];
  S.noticesError = false;
  noticeUnsub = B.watchNotices({ staff: S.staff && S.role === "a", selected: S.deepApp?.status === "selected" }, rows => {
    if (epoch !== noticeEpoch) return;
    S.notices = rows;
    refresh();
  }, () => {
    if (epoch !== noticeEpoch) return;
    S.noticesError = true;
    refresh();
  });
}
function restartScores() {
  if (S._scoreUnsub) S._scoreUnsub();
  S.scoreBy = S.scoreBy || { 예선: [], 본선: [] };
  const subs = ["예선", "본선"].map(round => B.watchScores(round, r => {
    S.scoreBy[round] = r; S.scores = S.scoreBy[S.judge.round] || [];
    if (viewKey() === "judge" && S.role === "a") refreshScores();
  }));
  S._scoreUnsub = () => subs.forEach(u => u && u());
  staffUnsubs.push(() => S._scoreUnsub && S._scoreUnsub());
}
function startStaffData() {
  if (staffUnsubs.length || !S.console) return;
  if (!S.staff) { restartScores(); return; } // 심사위원: 점수만
  staffUnsubs.push(B.watchUsers(r => {
    S.users = r.filter(isApprovedProfile);
    S.pendingApprovals = r.filter(profile => ["pending", "hold"].includes(profile.approvalStatus));
    publishOnsite();
    refresh();
  }));
  staffUnsubs.push(B.watchAllAttendance(r => { S.allAtt = r; refresh(); }));
  staffUnsubs.push(B.watchDeepApps(r => { S.deepApps = r; refresh(); }));
  staffUnsubs.push(B.watchQuestions(
    r => { S.questions = r; S.staffQuestionsError = false; refresh(); },
    () => { S.staffQuestionsError = true; refresh(); }
  ));
  staffUnsubs.push(B.watchStaff(r => { S.staffList = r; refresh(); }));
  staffUnsubs.push(B.watchLectureLinks(r => { S.links = r; refresh(); }, () => {}));
  staffUnsubs.push(B.watchSurveys(r => { S.surveys = r; refresh(); }));
  staffUnsubs.push(B.watchCerts(r => { S.certs = r; refresh(); }));
  staffUnsubs.push(B.watchPurgeLog(r => { S.purgeLog = r; refresh(); }));
  staffUnsubs.push(B.watchErrors(r => { S.errors = r; refresh(); }));
  staffUnsubs.push(B.watchPushState(r => { S.pushRun = r; }));
  staffUnsubs.push(B.watchScheduled(r => {
    S.scheduled = r; refresh();
    // 발송 프로그램이 40분 넘게 늦으면(열쇠를 아직 안 넣었거나 멈춤) 운영진 앱이 대신 올림. 같은 문서 ID라 두 번 올라가지 않음
    for (const x of r) if (x.publishAt && x.publishAt + 40 * 60_000 < Date.now()) B.publishScheduled(x.id).catch(() => {});
  }));
  if (isAdmin()) staffUnsubs.push(B.watchAuditLog(r => { S.audit = r; refresh(); }));
  staffUnsubs.push(B.watchDeepAssign(r => { S.assign = r; refresh(); }));
  staffUnsubs.push(B.watchRollcall(r => { S.rollcall = r; refresh(); }));
  startDialogue(true);
  if (isAdmin()) staffUnsubs.push(B.watchJudgeInvites(r => { S.invites = r; refresh(); }));
  staffUnsubs.push(B.watchOnlineCodes(r => { S.onlineCodes = r; S.onlineCodesError = false; refresh(); }, () => { S.onlineCodesError = true; refresh(); }));
  restartScores();
}
// 가입 화면의 "현장 정원 마감" 안내용 현황을 운영진 앱이 갱신 (바뀔 때만 씀)
function publishOnsite() {
  if (!S.staff || !S.onsiteStatsLoaded) return;
  const count = onsiteSeated(), full = count >= ONSITE_CAP, cur = S.onsiteStats;
  if (cur && cur.count === count && cur.full === full && cur.cap === ONSITE_CAP) return;
  B.publishOnsiteStats({ count, cap: ONSITE_CAP, full }).catch(() => {});
}
let prevAttCount = null;
// 2.1.0 새 소식: 새 버전을 처음 열 때 한 번(로그인한 뒤), '나' 탭에서 다시 보기
function releaseSheet() {
  const list = rows => `<div class="list">${rows.map(([k, v]) => `<div class="li"><div class="body"><div class="k">${esc(k)}</div><div class="small muted">${esc(v)}</div></div></div>`).join("")}</div>`;
  sheet(`<div class="eyebrow">새 소식 · ${esc(RELEASE.version)}</div><h2>앱이 새로워졌어요</h2>
    <h3 style="margin:12px 0 6px;font-size:.9rem">${S.staff ? "참가자 화면" : "이렇게 바뀌었어요"}</h3>${list(RELEASE.member)}
    ${S.staff ? `<h3 style="margin:14px 0 6px;font-size:.9rem">운영진 화면</h3>${list(RELEASE.staff)}` : ""}`);
  LS.set("seenRelease", RELEASE.version);
}
function maybeShowRelease() {
  if (LS.get("seenRelease", "") === RELEASE.version) return;
  // 처음 설치한 사람에게는 띄우지 않고 본 것으로 둠
  if (!LS.get("seenAnyRelease", false)) { LS.set("seenAnyRelease", true); LS.set("seenRelease", RELEASE.version); return; }
  setTimeout(() => { if (!document.querySelector("#sheetHost .sheet")) releaseSheet(); }, 1200);
}
async function onSignedIn(u) {
  maybeShowRelease();
  B.pushSupport?.().then(v => { S.pushSupport = v; }).catch(() => {});
  B.pushEnabled?.().then(v => { S.pushOn = !!v; }).catch(() => {});
  if (!u || (S.user && S.user.uid !== u.uid)) return;
  stopAll();
  S.user = u;
  if (deletionPage && B.mode !== 'demo') {
    $('#root').innerHTML = `<div class="auth"><section class="card"><h2>계정 및 데이터 삭제</h2><p>${esc(u.email)} 계정으로 로그인했습니다.</p><button class="btn danger block" id="webDelete">삭제 계속하기</button><button class="btn ghost block" id="webOut">다른 계정으로 로그인</button><a href="./">앱으로 돌아가기</a></section></div>`;
    $('#webDelete').onclick = accountRemovalSheet;
    $('#webOut').onclick = () => B.signOut();
    return;
  }
  if (deletionPage) return renderAuth();
  $("#root").innerHTML = '<div class="auth"><p class="note" style="text-align:center">불러오는 중…</p></div>';
  try {
    const [profile, staffRole] = await Promise.all([B.getProfile(), B.staffRole()]);
    if (S.user?.uid !== u.uid) return;
    const staff = staffRole === "admin" || staffRole === "staff";
    const deepApp = isApprovedProfile(profile) ? await B.getDeepApp() : null;
    if (S.user?.uid !== u.uid) return;
    Object.assign(S, { profile, staff, staffRole, console: !!staffRole, deepApp });
    // 통신이 약한 현장에서도 QR 수강증을 띄울 수 있도록 이름과 수강번호만 기기에 남긴다
    try { if (isApprovedProfile(profile)) localStorage.setItem("psb_pass", JSON.stringify({ uid: u.uid, name: profile.name, no: profile.no })); } catch (e) {}
  } catch {
    if (S.user?.uid === u.uid) connectionError(() => onSignedIn(u));
    return;
  }
  unsubs.push(B.watchOnsiteStats(stat => {
    if (S.user?.uid !== u.uid) return;
    S.onsiteStats = stat; S.onsiteStatsLoaded = true;
    publishOnsite();
    if (!S.profile && $("#obForm")) { const v = $("#view"); if (v && S.onboardStep === 1) { v.innerHTML = onboardCard(); bindOnboard(); } }
  }));
  if (!S.console && !isApprovedProfile(S.profile)) {
    render();
    if (S.profile) unsubs.push(B.watchOwnProfile(profile => {
      if (S.user?.uid !== u.uid) return;
      if (isApprovedProfile(profile)) { void onSignedIn(u); return; }
      if (profile && profile.approvalStatus !== S.profile?.approvalStatus) { S.profile = { ...S.profile, ...profile }; render(); }
    }, () => {
      const error = $("#approvalError");
      if (error) { error.hidden = false; error.textContent = "연결을 확인한 뒤 승인 상태를 다시 확인해 주세요."; }
    }));
    return;
  }
  if (S.profile && S.profile.largeText != null && LS.get("large", null) == null) { LS.set("large", !!S.profile.largeText); applyPrefs(); }
  S.role = S.console ? LS.get("role", S.profile ? "p" : "a") : "p";
  if (!S.profile && S.console) S.role = "a";
  if (S.role === "p" && !S.staff && !isApprovedProfile(S.profile)) S.role = "a";
  const updateCourse = ({ lectures, deepDeadline }) => {
    if (S.user?.uid !== u.uid) return;
    S.lectures = scheduledLectures(lectures);
    S.deepDeadline = deepDeadline;
    refreshCourse();
  };
  unsubs.push(B.watchCourseSchedule(updateCourse, () => updateCourse({ lectures: {}, deepDeadline: null })));
  if (B.watchLecturers) unsubs.push(B.watchLecturers(r => { S.lecturers = r; refresh(); }));
  startNotices();
  unsubs.push(B.watchInboxReads(keys => { S.reads = new Set(keys); S.inboxError = false; refresh(); }, () => { S.inboxError = true; refresh(); }));
  if (S.profile && (S.staff || isApprovedProfile(S.profile))) startProfileData();
  if (S.role === "a") startStaffData();
  if (S.profile || S.console) { applyHash(); shell(); render("fwd"); } else render();
}
function startProfileData() {
  if (S._profSubs) return; S._profSubs = true;
  {
    unsubs.push(B.watchMyAttendance(r => {
      const before = prevAttCount; S.myAtt = r; const now = myAttended().length; prevAttCount = now;
      // 운영진이 QR을 찍으면 참가자 화면에서 바로 축하
      if (before !== null && now > before && S.role === "p") { const l = todayLecture(); celebrate("출석 완료", l ? `${l.n}강 · ${fmtDate(l.date)}` : "출석이 기록됐어요", `${now} / ${LECTURES.length}강`); }
      refresh();
    }));
    unsubs.push(B.watchLectureLinks(r => { S.links = r; refresh(); }, () => {}));
    unsubs.push(B.watchMySurveys(r => { S.mySurveys = r; refresh(); }));
    unsubs.push(B.watchMyAssign(r => { S.myAssign = r; refresh(); }));
    unsubs.push(B.watchMyRollcall(r => { S.myRoll = r; refresh(); }));
    if (S.profile?.no) B.getCert(S.profile.no).then(c => { S.myCert = c; refresh(); }).catch(() => {});
    unsubs.push(B.watchMyDeepApp(app => {
      const changed = (app?.status === "selected") !== (S.deepApp?.status === "selected");
      S.deepApp = app;
      if (changed) startNotices();
      refresh();
    }));
    unsubs.push(B.watchMyQuestions(
      r => { S.myQs = r; S.myQuestionsError = false; refresh(); },
      () => { S.myQuestionsError = true; refresh(); }
    ));
  }
}

/* ───────── 시작 ───────── */
function offlineBanner() {
  let b = $("#offline");
  if (navigator.onLine) { b && b.remove(); return; }
  if (!b) {
    b = document.createElement("div");
    b.id = "offline";
    b.className = "offline";
    b.setAttribute("role", "status");
    b.textContent = "오프라인 · 저장하려면 연결 후 다시 시도해 주세요.";
    document.body.appendChild(b);
  }
}
window.addEventListener("online", offlineBanner); window.addEventListener("offline", offlineBanner);

function connectionError(retry) {
  $("#splash")?.remove();
  let pass = null;
  try { pass = JSON.parse(localStorage.getItem("psb_pass") || "null"); } catch (e) {}
  if (!pass || !S.user || pass.uid !== S.user.uid) pass = null;
  $("#root").innerHTML = `<div class="auth"><section class="card"><h2>서버에 연결하지 못했어요</h2>
    <p class="small muted">인터넷 연결을 확인한 뒤 다시 시도해 주세요.</p>
    <button class="btn block" id="retryConnection">다시 시도</button></section>
    ${pass ? `<section class="card" style="text-align:center"><h2 style="margin:0 0 4px">QR 수강증</h2><p class="small muted" style="margin:0 0 10px">인터넷이 없어도 입구에서 이 QR을 보여 주면 돼요.</p>
      <div class="qr qr-pass" role="img" aria-label="출석용 QR 수강증">${qrSvg("PSB1:" + pass.uid)}</div>
      <p style="margin:10px 0 0"><b data-noi18n>${esc(pass.name)}</b> · ${esc(pass.no)}</p></section>` : ""}</div>`;
  $("#retryConnection").onclick = retry;
}

// 수료증 진위 확인 화면(로그인 없음). 발급 대장에 번호가 있으면 가린 이름과 과정만 보여 줌
async function renderVerify() {
  document.documentElement.dataset.page = "verify";   // 인쇄 규칙(css/layout.css)이 이 화면에서는 확인 결과 카드를 그대로 찍는다
  const box = (cls, title, body) => `<div class="auth"><section class="card verify ${cls}"><div class="eyebrow">${esc(APP.certIssuer)}</div><h2>수료증 진위 확인</h2><p class="small muted" style="margin:0 0 12px">번호 <b class="num">${esc(verifyNo)}</b></p><div class="verify-result"><b>${title}</b>${body}</div><a class="btn ghost block" href="./" style="margin-top:14px">앱으로 가기</a></section></div>`;
  $("#root").innerHTML = box("", "확인 중…", "");
  if (!/^BS27-[A-Z0-9]{6}$/.test(verifyNo)) { $("#root").innerHTML = box("bad", "번호 형식이 맞지 않아요", '<p class="small">수료증의 QR을 다시 찍어 주세요.</p>'); return; }
  try {
    const c = await B.getCert(verifyNo);
    $("#root").innerHTML = c
      ? box("ok", "발급 기록이 있어요", `<dl class="facts"><dt>성명</dt><dd data-noi18n>${esc(c.name)}</dd><dt>과정</dt><dd>${esc(APP.year + " " + APP.name + " · " + APP.cohortName)} ${esc(c.course)}</dd><dt>발급</dt><dd>${esc(APP.certIssuer)}</dd></dl><p class="small muted" style="margin:8px 0 0">이름 일부는 개인정보 보호를 위해 가렸어요.</p>`)
      : box("bad", "발급 기록이 없어요", '<p class="small">번호를 다시 확인하거나 발급 기관에 문의해 주세요. 보관 기간이 지나 기록을 파기했을 수도 있어요.</p>');
  } catch { $("#root").innerHTML = box("bad", "확인하지 못했어요", '<p class="small">연결을 확인한 뒤 다시 열어 주세요.</p>'); }
}
// 2.1.0 운영 오류 기록: 로그인한 사람의 앱에서 난 오류를 개인정보 지운 뒤 남김(한 번 켤 때 5건까지, 실패해도 조용히)
let errCount = 0;
function reportError(msg) {
  if (!B?.logError || !S.user || errCount >= ERROR_LIMIT) return;
  errCount++;
  let where = ""; try { where = viewKey(); } catch (e) {}
  B.logError(msg, where).catch(() => {});
}
window.addEventListener("error", e => reportError(`${e.message || "오류"} @${String(e.filename || "").split("/").pop()}:${e.lineno || 0}`));
window.addEventListener("unhandledrejection", e => reportError(String(e.reason?.message || e.reason || "처리되지 않은 오류")));
async function boot() {
  initCompat();
  initI18n();
  $("#root").innerHTML = '<div class="auth"><p class="note" role="status">서버 연결 중…</p></div>';
  try {
    B = await createBackend();
  } catch {
    connectionError(boot);
    const runtime = await import("../vendor/runtime.js").catch(() => null);
    if (runtime?.default.mode === "development" && $("#retryConnection")) {
      const panel = $("#retryConnection").parentElement;
      const localAddress = window.Capacitor?.getPlatform?.() === "android" ? "10.0.2.2" : "localhost";
      panel.insertAdjacentHTML("beforeend", `<p class="small muted">개발용</p><a class="btn ghost block" href="?emulator=${localAddress}">로컬 Firebase 연결</a><a class="btn ghost block" href="?demo=1">이 기기에서 체험</a>`);
    }
    return;
  }
  if (verifyNo) { $("#splash")?.remove(); return renderVerify(); }
  let first = true;
  const finishSplash = () => {
    if (!first) return;
    first = false;
    setTimeout(() => $("#splash")?.remove(), RM ? 0 : 600);
  };
  B.onAuth(async u => {
    closeSheet(); stopAll(); stopScanner(); prevAttCount = null;
    Object.assign(S, {
      user: null, profile: null, staff: false, lectures: scheduledLectures(), deepDeadline: null, onlineStatus: "", onlineSending: false,
      myAtt: [], notices: [], deepApp: null, myQs: [], reads: new Set(), inboxError: false, noticesError: false, links: {}, mySurveys: [], myCert: null, surveys: [], certs: [], purgeLog: [], assign: {}, myAssign: null, rollcall: [], myRoll: [], invites: [],
      users: [], pendingApprovals: [], allAtt: [], deepApps: [], questions: [], scores: [], staffList: [], chat: [], scanLecture: null,
      myQuestionsError: false, staffQuestionsError: false, helpDraft: "", helpRequest: null, helpSending: false,
      answerDrafts: {}, answerErrors: {}, answerSending: new Set(), helpFilter: "open", helpLimit: 25,
      sel: freshSel(), picked: {}, detail: null, inboxSel: null, inboxSeen: new Set(), peopleSort: null,
      ...DLG_BLANK()
    });
    if (u) await onSignedIn(u); else { try { localStorage.removeItem("psb_pass"); } catch (e) {} renderAuth(); syncHash(); }
    finishSplash();
  });
  offlineBanner();
  if ("serviceWorker" in navigator && location.protocol === "https:" && !isNative && B.environment !== "development") {
    navigator.serviceWorker.register("sw.js").catch(() => {});
  }
}
void boot();
