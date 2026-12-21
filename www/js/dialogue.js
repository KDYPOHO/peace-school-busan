// 사회적 대화(안) 계산 모음: 투표 집계, 주제 확정, 테이블 자동 배정, 남은 시간
// 화면·저장과 떼어 두어 node --test로 바로 시험함 (tests/dialogue.test.mjs)
// 기준: 앱 세부 계획서 9장(2026. 12. 16.) — 고정 3 + 선택 5 중 투표 3 = 토론 6개, 한 테이블 10명 넘으면 나눔

// Android 7(Chrome 69) 웹뷰에는 Object.fromEntries가 없어 직접 만듦
export const fromPairs = pairs => pairs.reduce((o, [k, v]) => { o[k] = v; return o; }, {});

export const DIALOGUE = {
  pick: 3,            // 한 사람이 고르는 선택 주제 수 = 투표로 확정하는 선택 주제 수
  minutes: 30,        // 라운드테이블 1회 토론 시간
  tableMax: 10,       // 한 테이블 최대 인원(넘으면 같은 주제를 테이블 2개로 나눔)
  maxTables: 12,      // 보안 규칙의 테이블 번호 상한(1~12)
  noteMax: 20000,     // 서기 메모 최대 글자 수
  summaryMax: 8000,   // 정리문 최대 글자 수
  phases: ["setup", "voting", "closed", "discussion", "done"]
};

// 행사 시간표(안): 3시간·4시간 중 운영진이 고름(2026. 12. 16. 사용자 "3~4시간 둘 다").
// 토론은 어느 쪽이든 6개 테이블 동시 30분 1회, 1인 1테이블. 실제 시각은 사무처 일정 확인 필요
export const PROGRAMS = {
  "3h": { label: "3시간", items: [
    ["개회·인사, 진행 방식 안내", 10], ["주제 소개(고정 3·선택 5)", 20], ["현장 투표(선택 주제 3개)", 15],
    ["휴식·테이블 배정·착석", 15], ["라운드테이블 토론(6개 테이블 동시)", 30, "discussion"], ["휴식", 10],
    ["AI 정리 초안 진행자 확인", 20], ["주제별 결과 공유·종합 토론", 40], ["폐회·만족도 조사", 20]
  ] },
  "4h": { label: "4시간", items: [
    ["개회·인사, 진행 방식 안내", 10], ["주제 소개·발제(고정 3·선택 5)", 40], ["현장 투표(선택 주제 3개)", 15],
    ["휴식·테이블 배정·착석", 15], ["라운드테이블 토론(6개 테이블 동시)", 30, "discussion"], ["휴식", 15],
    ["AI 정리 초안 진행자 확인", 20], ["테이블별 결과 발표", 45], ["종합 토론", 30], ["폐회·만족도 조사", 20]
  ] }
};
export const programMinutes = key => (PROGRAMS[key] || PROGRAMS["3h"]).items.reduce((s, [, m]) => s + m, 0);
// 시작 시각("13:00")부터 항목별 시각을 붙임
export function programSchedule(key, start = "13:00") {
  let [h, m] = start.split(":").map(Number), t = h * 60 + m;
  const hm = x => `${String(Math.floor(x / 60) % 24).padStart(2, "0")}:${String(x % 60).padStart(2, "0")}`;
  return (PROGRAMS[key] || PROGRAMS["3h"]).items.map(([title, min, tag]) => { const row = { from: hm(t), to: hm(t + min), title, min, tag: tag || "" }; t += min; return row; });
}

export const PHASE_LABEL = {
  setup: "준비 중", voting: "투표 중", closed: "투표 마감·배정", discussion: "토론 중", done: "토론 종료"
};

// 운영진이 앱에서 승인한 자문위원만 사회적 대화에 참여(투표·배정·메모)
export function isDialogueMember(p) {
  return !!p && (p.approvalStatus || "approved") === "approved" && p.memberType === "자문위원" && p.memberVerified === "verified";
}

export const sortTopics = list => [...list].sort((a, b) => (a.kind === b.kind ? 0 : a.kind === "fixed" ? -1 : 1) || (a.order || 0) - (b.order || 0) || String(a.id).localeCompare(String(b.id)));

// 투표 집계: 선택 주제만 셈. 한 표에 같은 주제가 두 번 있거나 없는 주제는 셈하지 않음
export function tallyVotes(votes, choiceIds) {
  const counts = fromPairs(choiceIds.map(id => [id, 0]));
  for (const v of votes) {
    for (const id of new Set(v.picks || [])) if (id in counts) counts[id]++;
  }
  return counts;
}

// 득표 상위 k개 확정. 경계에서 동점이면 tie에 후보를 돌려주고 진행자가 고름
export function pickTopics(counts, k = DIALOGUE.pick) {
  const ids = Object.keys(counts).sort((a, b) => counts[b] - counts[a]);
  if (ids.length <= k) return { chosen: ids, tie: [], need: 0 };
  const edge = counts[ids[k - 1]];
  const above = ids.filter(id => counts[id] > edge);
  const atEdge = ids.filter(id => counts[id] === edge);
  if (above.length + atEdge.length === k) return { chosen: [...above, ...atEdge], tie: [], need: 0 };
  return { chosen: above, tie: atEdge, need: k - above.length };
}

// 결정적 순서(같은 입력이면 같은 결과)를 위한 간단한 해시
function hash(s) { let h = 2166136261; for (const c of String(s)) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; }

// 테이블 자동 배정: 투표한 주제 우선, 주제별 인원 균형, 10명 넘으면 테이블 나눔
// members: [{ uid, picks: [topicId…] }], topics: 토론 주제 id 6개(고정 먼저)
// 결과: { tables: [{ n, topicId, uids }], assign: { uid: n } }
export function planTables(members, topics, { tableMax = DIALOGUE.tableMax, maxTables = DIALOGUE.maxTables } = {}) {
  if (!topics.length) return { tables: [], assign: {} };
  const order = [...members].sort((a, b) => hash(a.uid) - hash(b.uid) || String(a.uid).localeCompare(String(b.uid)));
  const cap = Math.max(1, Math.ceil(order.length / topics.length));
  const by = fromPairs(topics.map(t => [t, []]));
  const fewest = list => list.reduce((best, t) => by[t].length < by[best].length ? t : best, list[0]);
  // 1차: 투표한 주제 중 자리가 남은 곳 / 2차: 가장 적은 주제
  for (const m of order) {
    const wanted = (m.picks || []).filter(t => t in by && by[t].length < cap);
    by[wanted.length ? fewest(wanted) : fewest(topics)].push(m.uid);
  }
  const tables = [];
  let n = 1;
  for (const t of topics) {
    const uids = by[t];
    const parts = Math.max(1, Math.ceil(uids.length / tableMax));
    for (let i = 0; i < parts; i++) tables.push({ n: n++, topicId: t, uids: uids.filter((_, j) => j % parts === i) });
  }
  if (tables.length > maxTables) throw Object.assign(new Error(`테이블이 ${tables.length}개로 상한 ${maxTables}개를 넘음`), { code: "too-many-tables" });
  const assign = {};
  for (const tb of tables) for (const u of tb.uids) assign[u] = tb.n;
  return { tables, assign };
}

// 토론 남은 시간(밀리초). 시작 전이면 null, 끝나면 0
export function remainingMs(startAt, now = Date.now(), minutes = DIALOGUE.minutes) {
  if (!startAt) return null;
  return Math.max(0, startAt + minutes * 60_000 - now);
}
export function fmtRemain(ms) {
  if (ms == null) return "";
  const s = Math.ceil(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

// 공개 전 자동 점검(표시만): 연락처·전자우편·정당명·실명 추정 표현
const PARTY = /(더불어민주당|민주당|국민의힘|조국혁신당|개혁신당|진보당|정의당|기본소득당|사회민주당|녹색당)/g;
export function summaryFlags(text = "") {
  const flags = [];
  if (/01[016789][-\s.]?\d{3,4}[-\s.]?\d{4}/.test(text)) flags.push("휴대전화 번호로 보이는 글자");
  if (/[\w.+-]+@[\w-]+\.[\w.]+/.test(text)) flags.push("전자우편 주소로 보이는 글자");
  const parties = [...new Set(text.match(PARTY) || [])];
  if (parties.length) flags.push(`정당명 언급: ${parties.join(", ")}`);
  if (/[가-힣]{2,4}\s?(의원|위원님|씨|님)(?=[\s,.)]|$)/.test(text)) flags.push("사람 이름으로 보이는 표현");
  return flags;
}

export const SUMMARY_NOTICE = "자문위원 의견을 정리한 것이며 기관 입장이 아님";
export const AI_NOTICE = "AI로 정리한 초안을 진행자가 확인함";

// ───────── 2.1.0 행사 마무리: 의견 쪽지·만족도·리허설·결과보고서 ─────────
// 의견 쪽지: 말하기 어려운 자문위원이 자기 테이블에 짧은 의견을 보냄(1인 3장, 300자, 이름 없이)
export const OPINION = { max: 3, len: 300 };
// 사회적 대화 만족도(5점, 토론 종료 뒤 1인 1회). 문항 수를 바꾸면 보안 규칙(dlgSurveys)도 함께 바꿈
export const DLG_SURVEY = [
  "토론 주제가 의미 있었다",
  "내 의견을 충분히 말할 수 있었다",
  "진행이 공정하고 원활했다",
  "앱(투표·테이블 안내)이 쓰기 편했다"
];
export const REHEARSAL_NOTICE = "리허설이에요. 이 투표·메모·정리 결과는 실제 행사 기록이 아니에요";

// 문항별 평균(소수 첫째 자리). 응답이 없으면 null
export function surveyAverages(surveys, k = DLG_SURVEY.length) {
  return Array.from({ length: k }, (_, i) => {
    const xs = surveys.map(s => s.a?.[i]).filter(v => Number.isInteger(v) && v >= 1 && v <= 5);
    return xs.length ? Math.round(xs.reduce((a, b) => a + b, 0) / xs.length * 10) / 10 : null;
  });
}

const CIRCLED = ["①", "②", "③", "④", "⑤", "⑥", "⑦", "⑧", "⑨", "⑩", "⑪", "⑫"];
const pct = (a, b) => (b ? Math.round(a / b * 100) : 0);

// 사회적 대화 결과보고서 초안(공문서체 개조식). 앱에 쌓인 숫자로 채우고 담당자가 검토 후 확정
// 공개(published)된 정리문만 본문에 넣음. 초안·확인 단계 정리문은 상태만 적음
export function dialogueReport({ title = "사회적 대화", date = "", state = {}, topics = [], tables = [], assign = {}, members = 0, checkins = 0, summaries = [], opinions = {}, surveys = [], notes = {} }) {
  const byId = fromPairs(topics.map(t => [t.id, t]));
  const name = id => byId[id]?.title || "(삭제된 주제)";
  const sorted = sortTopics(topics), fixed = sorted.filter(t => t.kind === "fixed"), choice = sorted.filter(t => t.kind === "choice");
  const chosen = new Set(state.chosen || []);
  const tally = state.tally || {};
  const seated = Object.keys(assign).length;
  const sumOf = id => summaries.find(s => s.id === String(id));
  const STATUS = { draft: "초안", checked: "진행자 확인", published: "공개" };
  const opCount = n => (opinions[n] || []).length;
  const opTotal = Object.keys(opinions).reduce((s, n) => s + opCount(n), 0);
  const avg = surveyAverages(surveys);
  const lines = [];
  lines.push(`${title} 결과보고(초안)${state.rehearsal ? " — 리허설 기록(실제 행사 아님)" : ""}`);
  lines.push(`작성 기준일: ${date} / 앱 집계 자동 작성, 담당자 검토 후 확정`);
  lines.push("");
  lines.push("1. 참가 현황");
  lines.push(` - 참여 자격(승인·인증 자문위원): ${members}명`);
  lines.push(` - 현장 입장 확인: ${checkins ? `${checkins}명` : "기록 없음"}`);
  lines.push(` - 현장 투표 참여: ${state.voters || 0}명 (참여율 ${pct(state.voters || 0, members)}%)`);
  lines.push(` - 테이블 배정: ${seated}명, 테이블 ${tables.length}개`);
  lines.push("");
  lines.push("2. 토론 주제");
  lines.push(` - 고정 주제 ${fixed.length}개(투표 없이 토론)`);
  fixed.forEach((t, i) => lines.push(`   ${CIRCLED[i] || "-"} ${t.title}`));
  lines.push(` - 선택 주제 ${choice.length}개 중 투표로 ${[...chosen].filter(id => byId[id]?.kind === "choice").length}개 확정`);
  [...choice].sort((a, b) => (tally[b.id] || 0) - (tally[a.id] || 0)).forEach((t, i) => lines.push(`   ${CIRCLED[i] || "-"} ${t.title}: ${tally[t.id] || 0}표${chosen.has(t.id) ? " (확정)" : ""}`));
  lines.push("");
  lines.push("3. 테이블 운영");
  if (!tables.length) lines.push(" - 배정 기록 없음");
  tables.forEach(t => {
    const k = Object.values(assign).filter(n => n === t.n).length, note = notes[t.n]?.text || "", s = sumOf(t.n);
    lines.push(` - ${t.n}번 테이블 「${name(t.topicId)}」: ${k}명, 서기 메모 ${note.length ? `${note.length.toLocaleString("ko-KR")}자` : "없음"}, 의견 쪽지 ${opCount(t.n)}건, 정리문 ${s ? STATUS[s.status] || s.status : "없음"}`);
  });
  lines.push(` - 의견 쪽지 합계: ${opTotal}건`);
  lines.push("");
  lines.push("4. 정리 결과(공개본)");
  const pub = ["all", ...tables.map(t => String(t.n))].map(sumOf).filter(s => s?.status === "published");
  if (!pub.length) lines.push(" - 공개된 정리문 없음(진행자 확인·운영진 공개 승인 전)");
  for (const s of pub) {
    const tb = tables.find(t => String(t.n) === s.id);
    lines.push(` ○ ${s.id === "all" ? "전체 종합" : `${s.id}번 테이블 「${name(tb?.topicId)}」`}${s.source === "ai" ? ` — ${AI_NOTICE}` : ""}`);
    for (const l of String(s.text).split("\n")) if (l.trim()) lines.push(`   ${l.trim()}`);
  }
  lines.push(` ※ ${SUMMARY_NOTICE}`);
  lines.push("");
  lines.push("5. 만족도 조사(5점 척도)");
  lines.push(` - 응답 ${surveys.length}명 (배정 인원 대비 ${pct(surveys.length, seated)}%)`);
  DLG_SURVEY.forEach((q, i) => lines.push(` - ${CIRCLED[i]} ${q}: ${avg[i] == null ? "응답 없음" : `${avg[i].toFixed(1)}점`}`));
  lines.push("");
  lines.push("※ 정성 평가, 사진, 개선 사항은 담당자가 덧붙여 주세요. 발언자 이름·소속은 적지 않음");
  return lines.join("\n");
}

// 2.1.0 행사 당일 자동화: 현장 입장 인원으로 테이블 수 미리 계산(주제당 1개, 한 테이블 10명 넘으면 나눔)
export function tableForecast(count, topics = 6, tableMax = DIALOGUE.tableMax) {
  if (!count || !topics) return 0;
  return topics * Math.max(1, Math.ceil(Math.ceil(count / topics) / tableMax));
}
export const checkinCodeOk = c => /^\d{4}$/.test(String(c || ""));
