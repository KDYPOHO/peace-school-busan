import test from "node:test";
import assert from "node:assert/strict";
import { programMinutes, programSchedule, PROGRAMS, tallyVotes, pickTopics, planTables, remainingMs, fmtRemain, summaryFlags, isDialogueMember, sortTopics, DIALOGUE } from "../www/js/dialogue.js";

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
