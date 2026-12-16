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
