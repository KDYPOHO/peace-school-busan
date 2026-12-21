import test from "node:test";
import assert from "node:assert/strict";
import { overdueQuestions, weeklySummary, purgeNotice, scrubError, auditTarget, AUDIT_LABEL } from "../www/js/ops.js";

const H = 3600_000, NOW = Date.parse("2027-04-20T00:00:00Z");

test("답변 없이 48시간 지난 문의만 경고", () => {
  const qs = [{ at: NOW - 49 * H }, { at: NOW - 47 * H }, { at: NOW - 100 * H, answer: "답" }, { at: 0 }];
  assert.equal(overdueQuestions(qs, NOW).length, 1);
});

test("주간 요약은 최근 7일 숫자만", () => {
  const s = weeklySummary({
    users: [{ createdAt: NOW - 2 * 24 * H }, { createdAt: NOW - 9 * 24 * H }], pending: [{ createdAt: NOW - H }],
    attendance: [{ at: NOW - H }, { at: NOW - 8 * 24 * H }], questions: [{ at: NOW - 50 * H }, { at: NOW - H, answer: "네" }],
    errors: [{ at: NOW - H }], now: NOW
  });
  assert.deepEqual(s, { signups: 2, attendance: 1, asked: 2, answered: 1, overdue: 1, errors: 1 });
});

test("파기 예고는 30일 전부터, 지나면 파기 필요", () => {
  assert.equal(purgeNotice(31).show, false);
  assert.match(purgeNotice(30).label, /D-30/);
  assert.match(purgeNotice(0).label, /파기 필요/);
});

test("오류 기록에서 전자우편·전화번호·긴 숫자를 지우고 300자로 자름", () => {
  assert.equal(scrubError("TypeError at a@b.kr 010-1234-5678 id 12345678"), "TypeError at (전자우편) (전화번호) id (숫자)");
  assert.equal(scrubError("x".repeat(400)).length, 300);
});

test("작업 기록 대상에는 이름·내용 없이 ID·건수·단계만", () => {
  assert.equal(auditTarget("createJudgeInvite", ["외부 심사위원 이름", 14]), "14일");
  assert.equal(auditTarget("issueCerts", [[{ name: "가상" }, { name: "가상2" }]]), "2건");
  assert.equal(auditTarget("setDialogue", [{ phase: "voting", tally: {} }]), "voting");
  assert.equal(auditTarget("addNotice", [{ title: "제목", body: "본문", audience: "deep" }]), "deep");
  assert.equal(auditTarget("recordAttendance", ["uid1", 2, "qr"]), "uid1 · 2강");
  for (const k of Object.keys(AUDIT_LABEL)) assert.match(k, /^[a-zA-Z]{3,30}$/);
});

test("행사 안내 예약 공지: 7일 전·전날 오전 10시, 이미 지난 시각은 빼기", async () => {
  const { eventNoticeDrafts } = await import("../www/js/ops.js");
  const d = eventNoticeDrafts({ date: "2027-05-15", time: "13:00", place: "부산시민공원", now: Date.parse("2027-05-01T00:00:00Z") });
  assert.deepEqual(d.map(x => [x.id, new Date(x.publishAt).toISOString()]), [["event7", "2027-05-08T01:00:00.000Z"], ["event1", "2027-05-14T01:00:00.000Z"]]);
  assert.match(d[0].body, /2027\. 5\. 15\.\(토\) 13:00/);
  assert.match(d[1].body, /장소: 부산시민공원/);
  assert.equal(eventNoticeDrafts({ date: "2027-05-15", now: Date.parse("2027-05-10T00:00:00Z") }).length, 1);
  assert.equal(eventNoticeDrafts({ date: "" }).length, 0);
});

test("강의 일정 입력: 끝이 시작보다 앞이면 다음 날, 12시간 넘으면 거절", async () => {
  const { parseLectureForm } = await import("../www/js/ops.js");
  assert.deepEqual(parseLectureForm({ date: "2027-04-10", start: "13:00", end: "17:00" }), { start: Date.parse("2027-04-10T04:00:00Z"), end: Date.parse("2027-04-10T08:00:00Z") });
  assert.equal(parseLectureForm({ date: "2027-04-10", start: "22:00", end: "01:00" }).end, Date.parse("2027-04-10T16:00:00Z"));
  assert.equal(parseLectureForm({ date: "2027-04-10", start: "06:00", end: "19:00" }), null);
  assert.equal(parseLectureForm({ date: "4월 10일", start: "13:00", end: "17:00" }), null);
});

test("앱에서 고친 제목·장소가 강의 목록에 반영되고, 없으면 기본값", async () => {
  const { scheduledLectures, lectureWindow } = await import("../www/js/course.js");
  const { LECTURES } = await import("../www/js/config.js");
  const w = lectureWindow(LECTURES[1]);
  const ls = scheduledLectures({ 2: { ...w, title: "바뀐 제목", place: "부산시민공원 다솜관" }, 3: { ...lectureWindow(LECTURES[2]), title: "", place: "" } });
  assert.equal(ls[1].title, "바뀐 제목");
  assert.equal(ls[1].place, "부산시민공원 다솜관");
  assert.equal(ls[2].title, LECTURES[2].title);
  assert.equal(ls[2].place, "");
});
