import test from "node:test";
import assert from "node:assert/strict";
import { planMessages, dueScheduled, runOnce, fcmBody } from "./lib.mjs";

const NOW = Date.parse("2027-04-09T01:00:00Z"), SINCE = NOW - 30 * 60_000;

test("지난번 뒤 생긴 공지·답변·가입 결과만, 승인된 사람에게, 개인정보 없이", () => {
  const msgs = planMessages({
    since: SINCE, now: NOW,
    notices: [{ id: "n1", title: "내일 1강 안내", audience: "all", at: NOW - 60_000 }, { id: "n0", title: "옛 공지", at: SINCE - 1 }, { id: "d", title: "심화", audience: "deep", at: NOW - 1 }],
    questions: [{ id: "q", uid: "u1", answeredAt: NOW - 1000 }, { id: "q2", uid: "u2", answeredAt: SINCE - 5 }],
    users: [{ id: "u1", approvalStatus: "approved" }, { id: "u2", approvalStatus: "pending" }, { id: "u3", approvalStatus: "approved", approvedAt: NOW - 10 }],
    devices: [{ id: "a", uid: "u1", token: "t1" }, { id: "b", uid: "u2", token: "t2" }, { id: "c", uid: "u3", token: "t3" }]
  });
  const by = tok => msgs.filter(m => m.token === tok).map(m => m.title).sort();
  assert.deepEqual(by("t1"), ["문의에 답변이 왔어요", "새 공지: 내일 1강 안내"]);
  assert.deepEqual(by("t2"), []);                                  // 승인 전: 공지 알림 없음
  assert.deepEqual(by("t3"), ["가입 심사 결과가 나왔어요", "새 공지: 내일 1강 안내"]);
  for (const m of msgs) assert.ok(!/u1|u2|u3/.test(m.title + m.body));
  assert.equal(fcmBody(msgs[0]).message.webpush.data.title, msgs[0].title);
});

test("예약 시각이 지난 예약 공지만 게시", () => {
  assert.deepEqual(dueScheduled([{ id: "a", publishAt: NOW - 1 }, { id: "b", publishAt: NOW + 1 }], NOW).map(s => s.id), ["a"]);
});

test("실행 한 번: 처음에는 기준 시각만, 다음에는 예약 공지 게시·알림·끊긴 기기 정리", async () => {
  const base = "https://fs/v1/projects/p/databases/(default)/documents";
  const store = {
    "pushState/cursor": null,
    "scheduledNotices/s1": { title: { stringValue: "행사 7일 전 안내" }, body: { stringValue: "본문" }, publishAt: { timestampValue: new Date(NOW - 60_000).toISOString() }, by: { stringValue: "op" } },
    "users/u1": { approvalStatus: { stringValue: "approved" } },
    "pushDevices/a": { uid: { stringValue: "u1" }, token: { stringValue: "ok" } },
    "pushDevices/b": { uid: { stringValue: "u1" }, token: { stringValue: "gone" } }
  };
  const calls = [];
  const fetchFn = async (url, opt = {}) => {
    const method = opt.method || "GET"; calls.push(`${method} ${url.replace(base + "/", "").split("?")[0]}`);
    if (url.startsWith("https://fcm")) { const tok = JSON.parse(opt.body).message.token; return { ok: tok === "ok", status: tok === "ok" ? 200 : 404 }; }
    const path = url.slice(base.length + 1).split("?")[0];
    if (method === "PATCH") { store[path] = JSON.parse(opt.body).fields; return { ok: true }; }
    if (method === "DELETE") { delete store[path]; return { ok: true }; }
    if (path.includes("/")) return store[path] ? { ok: true, json: async () => ({ name: `x/documents/${path}`, fields: store[path] }) } : { ok: false, status: 404 };
    const docs = Object.entries(store).filter(([k, v]) => v && k.startsWith(path + "/") && k.split("/").length === 2).map(([k, v]) => ({ name: `projects/p/databases/(default)/documents/${k}`, fields: v }));
    return { ok: true, json: async () => ({ documents: docs }) };
  };
  const first = await runOnce({ base, project: "p", token: "t", now: NOW - 10 * 60_000, fetchFn, log: () => {} });
  assert.equal(first.first, true);
  assert.ok(!calls.some(c => c.startsWith("POST https://fcm")));
  const r = await runOnce({ base, project: "p", token: "t", now: NOW, fetchFn, log: () => {} });
  assert.deepEqual([r.published, r.sent, r.gone], [1, 1, 1]);
  assert.equal(store["notices/sched_s1"].title.stringValue, "행사 7일 전 안내");
  assert.ok(!store["scheduledNotices/s1"] && !store["pushDevices/b"] && store["pushDevices/a"]);
  assert.equal(store["pushState/cursor"].since.timestampValue, new Date(NOW).toISOString());
});

test("앱 기기(안드로이드·iOS)에는 기기가 직접 그리는 알림을, 웹에는 데이터만 보냄", () => {
  const users = [{ id: "u1", approvalStatus: "approved" }];
  const devices = [{ id: "a".repeat(40), uid: "u1", token: "web-t", platform: "web" }, { id: "b".repeat(40), uid: "u1", token: "and-t", platform: "android" }, { id: "c".repeat(40), uid: "u1", token: "old-t" }];
  const msgs = planMessages({ notices: [{ id: "n1", title: "공지", body: "내용", audience: "all", at: 2000 }], users, devices, since: 1000, now: 3000 });
  const by = Object.fromEntries(msgs.map(m => [m.token, fcmBody(m).message]));
  assert.ok(by["web-t"].webpush && !by["web-t"].notification);
  assert.ok(by["and-t"].notification && !by["and-t"].webpush);
  assert.ok(by["old-t"].webpush, "플랫폼 표시 없는 예전 기기는 웹으로 봄");
  assert.equal(by["and-t"].notification.title.includes("공지"), true);
});
