import test from "node:test";
import assert from "node:assert/strict";
import { programMinutes, programSchedule, PROGRAMS, tallyVotes, pickTopics, planTables, remainingMs, fmtRemain, summaryFlags, isDialogueMember, sortTopics, DIALOGUE, splitNote, joinNote, summaryCard, dialogueNow, DLG_STEPS, timeCue, nextAfterDiscussion } from "../www/js/dialogue.js";

const CHOICE = ["c1", "c2", "c3", "c4", "c5"];

test("투표 집계는 선택 주제만, 한 표의 중복은 한 번만 셈", () => {
  const counts = tallyVotes([{ picks: ["c1", "c2", "c3"] }, { picks: ["c1", "c1", "f1"] }, { picks: ["c5"] }], CHOICE);
  assert.deepEqual(counts, { c1: 2, c2: 1, c3: 1, c4: 0, c5: 1 });
});

test("상위 3개 확정, 경계 동점이면 진행자 선택으로 넘김", () => {
  assert.deepEqual(pickTopics({ c1: 9, c2: 7, c3: 5, c4: 2, c5: 1 }), { chosen: ["c1", "c2", "c3"], tie: [], need: 0 });
  const tie = pickTopics({ c1: 9, c2: 5, c3: 5, c4: 5, c5: 1 });
  assert.deepEqual(tie.chosen, ["c1"]);
  assert.deepEqual([...tie.tie].sort(), ["c2", "c3", "c4"]);
  assert.equal(tie.need, 2);
});

test("테이블 배정: 모두 한 테이블에만, 10명 넘는 주제는 나눔, 같은 입력은 같은 결과", () => {
  const topics = ["f1", "f2", "f3", "c1", "c2", "c3"];
  const members = Array.from({ length: 70 }, (_, i) => ({ uid: "u" + i, picks: i % 2 ? ["c1", "c2", "c3"] : [] }));
  const a = planTables(members, topics);
  const b = planTables([...members].reverse(), topics);
  assert.deepEqual(a, b);
  assert.equal(Object.keys(a.assign).length, 70);
  for (const t of a.tables) assert.ok(t.uids.length <= DIALOGUE.tableMax, `테이블 ${t.n} 인원 ${t.uids.length}`);
  for (const t of topics) assert.ok(a.tables.some(x => x.topicId === t), `${t} 테이블 없음`);
  const seen = a.tables.flatMap(t => t.uids);
  assert.equal(new Set(seen).size, seen.length, "두 테이블에 앉은 사람 없음");
  // 투표한 사람은 자기가 고른 주제에 우선 배정
  const voter = members.find(m => m.picks.length);
  const topic = a.tables.find(t => t.n === a.assign[voter.uid]).topicId;
  assert.ok(voter.picks.includes(topic));
});

test("테이블 배정: 인원이 적어도 주제마다 테이블 1개", () => {
  const { tables } = planTables([{ uid: "a", picks: [] }], ["f1", "f2"]);
  assert.equal(tables.length, 2);
  assert.throws(() => planTables(Array.from({ length: 200 }, (_, i) => ({ uid: "x" + i })), ["f1"]), /상한/);
});

test("남은 시간과 표시", () => {
  assert.equal(remainingMs(null), null);
  assert.equal(remainingMs(0 + 1, 1 + 31 * 60_000), 0);
  assert.equal(fmtRemain(remainingMs(1000, 1000 + 60_500)), "29:00");
});

test("공개 전 자동 점검은 번호·주소·정당명을 표시", () => {
  assert.deepEqual(summaryFlags("물류 허브 의견이 많았음"), []);
  const f = summaryFlags("010-1234-5678로 연락, a@b.kr, 국민의힘 입장"); // dept-check: ignore (가상 주소로 점검 동작 시험)
  assert.equal(f.length, 3);
});

test("참여 자격: 승인·인증된 자문위원만", () => {
  assert.equal(isDialogueMember({ approvalStatus: "approved", memberType: "자문위원", memberVerified: "verified" }), true);
  assert.equal(isDialogueMember({ approvalStatus: "approved", memberType: "자문위원", memberVerified: "pending" }), false);
  assert.equal(isDialogueMember({ approvalStatus: "pending", memberType: "자문위원", memberVerified: "verified" }), false);
  assert.equal(isDialogueMember({ approvalStatus: "approved", memberType: "일반 청년", memberVerified: "" }), false);
});

test("주제 정렬: 고정 먼저, 순서대로", () => {
  assert.deepEqual(sortTopics([{ id: "b", kind: "choice", order: 1 }, { id: "a", kind: "fixed", order: 2 }, { id: "c", kind: "fixed", order: 1 }]).map(t => t.id), ["c", "a", "b"]);
});

test("행사 시간표(안): 3시간·4시간, 어느 쪽이든 토론 30분 1회", () => {
  assert.equal(programMinutes("3h"), 180);
  assert.equal(programMinutes("4h"), 240);
  for (const k of Object.keys(PROGRAMS)) {
    const rows = programSchedule(k, "13:00");
    assert.equal(rows.filter(r => r.tag === "discussion").length, 1);
    assert.equal(rows.find(r => r.tag === "discussion").min, 30);
    assert.equal(rows.at(-1).to, k === "3h" ? "16:00" : "17:00");
  }
});

test("Android 7(Chrome 69)에서 없는 Object.fromEntries를 화면·시연 코드에 쓰지 않음", async () => {
  const { readFile } = await import("node:fs/promises");
  for (const f of ["www/js/dialogue.js", "www/js/app.js", "www/js/demo-seed.js", "www/js/backend.js"]) {
    const src = await readFile(new URL(`../${f}`, import.meta.url), "utf8");
    assert.ok(!/Object\.fromEntries\(/.test(src), `${f}에 Object.fromEntries`);
  }
});

test("2.1.0 만족도 평균: 1~5점만 세고 소수 첫째 자리", async () => {
  const { surveyAverages } = await import("../www/js/dialogue.js");
  assert.deepEqual(surveyAverages([{ a: [5, 4, 3, 4] }, { a: [4, 4, 4, 5] }, { a: [9, 0] }]), [4.5, 4, 3.5, 4.5]);
  assert.deepEqual(surveyAverages([]), [null, null, null, null]);
});

test("2.1.0 결과보고서: 공개된 정리문만 본문에, 리허설 표시, 득표순·확정 표시", async () => {
  const { dialogueReport, SUMMARY_NOTICE, AI_NOTICE } = await import("../www/js/dialogue.js");
  const t = dialogueReport({
    title: "2027 한반도 평화학교 사회적 대화", date: "2027. 5. 1.(토)",
    state: { rehearsal: true, chosen: ["f1", "c2"], tally: { c1: 1, c2: 4 }, voters: 5 },
    topics: [{ id: "f1", title: "고정 주제", kind: "fixed", order: 1 }, { id: "c1", title: "선택 가", kind: "choice", order: 1 }, { id: "c2", title: "선택 나", kind: "choice", order: 2 }],
    tables: [{ n: 1, topicId: "f1" }, { n: 2, topicId: "c2" }], assign: { a: 1, b: 1, c: 2 }, members: 10,
    summaries: [{ id: "1", text: "○ 공개된 쟁점", status: "published", source: "ai" }, { id: "2", text: "아직 초안", status: "draft", source: "manual" }],
    opinions: { 1: [{ text: "가" }, { text: "나" }] }, surveys: [{ a: [5, 5, 4, 4] }], notes: { 2: { text: "메모" } }
  });
  assert.match(t, /리허설 기록\(실제 행사 아님\)/);
  assert.match(t, /현장 투표 참여: 5명 \(참여율 50%\)/);
  assert.ok(t.indexOf("선택 나: 4표 (확정)") < t.indexOf("선택 가: 1표"));
  assert.match(t, /1번 테이블 「고정 주제」: 2명, 서기 메모 없음, 의견 쪽지 2건, 정리문 공개/);
  assert.match(t, /2번 테이블 「선택 나」: 1명, 서기 메모 2자, 의견 쪽지 0건, 정리문 초안/);
  assert.match(t, /○ 공개된 쟁점/);
  assert.ok(!t.includes("아직 초안"));
  assert.ok(t.includes(AI_NOTICE) && t.includes(SUMMARY_NOTICE));
  assert.match(t, /① 토론 주제가 의미 있었다: 5\.0점/);
  assert.match(t, /응답 1명 \(배정 인원 대비 33%\)/);
});

test("2.1.0 입장 인원으로 예상 테이블 수: 주제당 1개, 10명 넘으면 나눔", async () => {
  const { tableForecast, checkinCodeOk } = await import("../www/js/dialogue.js");
  assert.equal(tableForecast(0), 0);
  assert.equal(tableForecast(36), 6);
  assert.equal(tableForecast(60), 6);
  assert.equal(tableForecast(61), 12);
  assert.ok(checkinCodeOk("0412") && !checkinCodeOk("12a4") && !checkinCodeOk("123"));
});

// ───── 대화 화면 네 개(지금 할 일·세 칸 메모·대형 화면·결과 카드) ─────
test("세 칸 메모: 나누고 합쳐도 같은 글이고, 예전 메모는 모두 '나온 의견'에 남음", () => {
  const parts = { ideas: "- 첫째\n- 둘째", agree: "- 함께", differ: "- 달리" };
  const text = joinNote(parts);
  assert.equal(text, "○ 나온 의견\n- 첫째\n- 둘째\n○ 함께 동의한 점\n- 함께\n○ 다른 의견\n- 달리");
  assert.deepEqual(splitNote(text), parts);
  assert.equal(joinNote(splitNote(text)), text);
  // 예전 한 칸 메모: 앱이 동의·반대를 짐작하지 않음
  assert.deepEqual(splitNote("- 의견 A\n- 소수 의견: B"), { ideas: "- 의견 A\n- 소수 의견: B", agree: "", differ: "" });
  // 예전 안내 글처럼 칸 이름을 직접 적은 메모도 읽음
  assert.deepEqual(splitNote("- 나온 의견\nA\n- 함께 동의한 점\nB\n- 다른 의견(소수 의견)\nC"), { ideas: "A", agree: "B", differ: "C" });
  // 비어 있으면 빈 글(AI 정리 프로그램이 빈 메모를 건너뜀)
  assert.equal(joinNote({ ideas: " \n ", agree: "", differ: "" }), "");
  assert.equal(joinNote({ differ: "- 하나" }), "○ 다른 의견\n- 하나");
  assert.deepEqual(splitNote(undefined), { ideas: "", agree: "", differ: "" });
});

test("결과 카드: 동의한 점이 없으면 '모인 의견'을 제 이름으로 보여 주고, 형식이 없으면 글 그대로", () => {
  const a = summaryCard("○ 핵심 쟁점\n- 쟁점\n○ 모인 의견\n- 가\n○ 함께 동의한 점\n- 나\n○ 다른 의견(소수 의견)\n- 다\n- 라\n○ 진행자 확인 필요\n- 마");
  assert.deepEqual(a, { left: { label: "함께 동의한 점", items: ["나"] }, differ: ["다", "라"] });
  assert.deepEqual(summaryCard("○ 모인 의견\n- 가\n○ 다른 의견(소수 의견)\n- 다"), { left: { label: "모인 의견", items: ["가"] }, differ: ["다"] });
  assert.deepEqual(summaryCard("○ 여러 주제에 공통으로 나온 의견\n- 공\n○ 다른 의견(소수 의견)\n- 다").left, { label: "공통으로 나온 의견", items: ["공"] });
  assert.equal(summaryCard("자유롭게 쓴 글"), null);
  assert.equal(summaryCard(""), null);
});

test("지금 할 일: 단계·역할마다 하나만 고르고, 입장 코드가 없어도 투표를 막지 않음", () => {
  const at = (phase, more = {}) => dialogueNow({ phase, topics: 8, ...more });
  assert.equal(dialogueNow({ phase: "setup", topics: 0 }).key, "wait");
  assert.equal(at("setup").key, "checkin");
  assert.equal(at("setup", { checkedIn: true }).go, "topics");
  assert.equal(at("voting").key, "vote");
  assert.equal(at("voting", { checkedIn: true }).key, "vote");
  assert.equal(at("voting", { voted: true }).key, "checkin");
  assert.equal(at("voting", { voted: true, checkedIn: true }).key, "voted");
  assert.match(at("closed", { table: 3 }).title, /^3번 테이블/);
  assert.equal(at("closed", { checkedIn: true }).key, "seating");
  assert.equal(at("closed").key, "checkin");
  assert.equal(at("discussion", { table: 3 }).go, "opinion");
  assert.equal(at("discussion", { table: 3, role: "scribe" }).go, "note");
  assert.equal(at("discussion", { table: 3, role: "facilitator", summaryStatus: "draft" }).go, "note");
  assert.equal(at("discussion").go, undefined);
  assert.equal(at("done", { table: 3, role: "facilitator", summaryStatus: "draft" }).go, "check");
  assert.equal(at("done", { table: 3 }).go, "survey");
  assert.equal(at("done", { table: 3, surveyed: true, published: 1 }).go, "result");
  assert.equal(at("done", { surveyed: true }).key, "wrap");
  for (const phase of DIALOGUE.phases) for (const role of ["", "scribe", "facilitator"]) for (const table of [0, 2]) {
    const now = at(phase, { role, table });
    assert.ok(now.title && now.text && now.step >= 0 && now.step < DLG_STEPS.length, `${phase}·${role}·${table}`);
    assert.equal(!!now.go, !!now.button, `${phase}·${role}: 단추 이름과 갈 곳은 함께`);
  }
});

test("대형 화면: 5분부터 알림 글이 붙고, 다음 순서는 시간표의 토론 바로 뒤", () => {
  assert.equal(timeCue(null), "");
  assert.equal(timeCue(5 * 60_000 + 1), "");
  assert.match(timeCue(5 * 60_000), /^5분/);
  assert.match(timeCue(30_000), /곧 끝나요/);
  assert.match(timeCue(0), /끝났어요/);
  for (const key of Object.keys(PROGRAMS)) {
    const items = PROGRAMS[key].items, i = items.findIndex(x => x[2] === "discussion");
    assert.equal(nextAfterDiscussion(key), items[i + 1][0]);
  }
  assert.equal(nextAfterDiscussion("없음"), nextAfterDiscussion("3h"));
});
