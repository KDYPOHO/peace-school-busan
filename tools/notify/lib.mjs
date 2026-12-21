// 휴대폰 알림·예약 공지 발송 공통 함수(Node 기본 기능만, 추가 패키지 없음)
// 근거: 앱 세부 계획서 4장 4·9번, 2026. 12. 21. 총괄 결정(비공개 저장소에서 30분마다)
// 알림 문구에는 이름·문의 내용 같은 개인정보를 넣지 않음

export const LINK = "https://kdypoho.github.io/peace-school-busan/";
const ts = v => (v?.timestampValue ? Date.parse(v.timestampValue) : 0);
const str = v => v?.stringValue ?? "";

// Firestore REST 문서 → { id, ...필드(문자열·시각·불리언만) }
export function plain(d) {
  const out = { id: d.name.split("/").pop(), path: d.name.slice(d.name.indexOf("/documents/") + 11) };
  for (const [k, v] of Object.entries(d.fields || {})) out[k] = v.timestampValue ? ts(v) : v.booleanValue ?? v.stringValue ?? (v.integerValue != null ? Number(v.integerValue) : null);
  return out;
}

// 예약 시각이 지난 예약 공지
export const dueScheduled = (list, now) => list.filter(s => s.publishAt && s.publishAt <= now);

// 지난번 실행(since) 뒤 생긴 일 → 보낼 알림 목록
export function planMessages({ notices = [], questions = [], users = [], devices = [], since, now }) {
  const fresh = t => t && t > since && t <= now;
  const approved = new Set(users.filter(u => (u.approvalStatus || "approved") === "approved").map(u => u.id));
  const byUid = devices.reduce((m, d) => ((m[d.uid] ||= []).push(d), m), {});
  const out = [], seen = new Set();
  const push = (uid, title, body) => {
    for (const d of byUid[uid] || []) { const key = `${d.id}|${title}`; if (!seen.has(key)) { seen.add(key); out.push({ deviceId: d.id, token: d.token, platform: d.platform || "web", title, body, link: LINK }); } }
  };
  const newNotices = notices.filter(n => fresh(n.at) && (n.audience || "all") === "all");
  if (newNotices.length) {
    const title = newNotices.length === 1 ? `새 공지: ${String(newNotices[0].title).slice(0, 40)}` : `새 공지 ${newNotices.length}건`;
    for (const uid of approved) push(uid, title, "한반도 평화 학교 앱 공지함에서 확인해 주세요.");
  }
  for (const q of questions) if (fresh(q.answeredAt) && q.uid) push(q.uid, "문의에 답변이 왔어요", "앱의 문의함에서 확인해 주세요.");
  for (const u of users) if (fresh(u.approvedAt)) push(u.id, "가입 심사 결과가 나왔어요", "앱에서 결과를 확인해 주세요.");
  return out;
}

// FCM v1 웹 알림(데이터만 보내고, 앱의 sw.js가 알림을 그림)
// 웹: 데이터만 보내고 sw.js가 그림. 앱(안드로이드·iOS): 기기가 직접 그리도록 notification을 함께 보냄
export const fcmBody = m => m.platform === "android" || m.platform === "ios"
  ? { message: { token: m.token, notification: { title: m.title, body: m.body }, android: { priority: "NORMAL", ttl: "86400s" }, apns: { headers: { "apns-priority": "5" } } } }
  : { message: { token: m.token, webpush: { headers: { TTL: "86400", Urgency: "normal" }, data: { title: m.title, body: m.body, link: m.link } } } };

// 실행 한 번: 예약 공지 게시 → 알림 보내기 → 기준 시각 저장
export async function runOnce({ base, project, token, now = Date.now(), fetchFn = fetch, log = console.log }) {
  const H = { Authorization: `Bearer ${token}`, "Content-Type": "application/json" };
  const list = async col => {
    const out = []; let pageToken = "";
    do {
      const q = new URLSearchParams({ pageSize: "300" }); if (pageToken) q.set("pageToken", pageToken);
      const r = await fetchFn(`${base}/${col}?${q}`, { headers: H });
      if (!r.ok) throw new Error(`${col} 읽기 실패 (${r.status})`);
      const j = await r.json(); out.push(...(j.documents || []).map(plain)); pageToken = j.nextPageToken || "";
    } while (pageToken);
    return out;
  };
  const write = async (path, fields) => { const r = await fetchFn(`${base}/${path}`, { method: "PATCH", headers: H, body: JSON.stringify({ fields }) }); if (!r.ok) throw new Error(`${path} 쓰기 실패 (${r.status})`); };
  const remove = async path => { const r = await fetchFn(`${base}/${path}`, { method: "DELETE", headers: H }); if (!r.ok && r.status !== 404) throw new Error(`${path} 지우기 실패 (${r.status})`); };
  const iso = t => ({ timestampValue: new Date(t).toISOString() });

  const stateR = await fetchFn(`${base}/pushState/cursor`, { headers: H });
  const since = stateR.ok ? ts((await stateR.json()).fields?.since) : 0;
  // 처음 실행이면 밀린 알림을 보내지 않고 기준 시각만 잡음
  if (!since) { await write("pushState/cursor", { since: iso(now) }); log("처음 실행: 기준 시각만 저장"); return { first: true, published: 0, sent: 0 }; }

  // ① 예약 공지 게시(문서 ID sched_원래ID로 한 번만, 운영진 앱이 먼저 올렸어도 같은 문서)
  const due = dueScheduled(await list("scheduledNotices"), now);
  for (const s of due) {
    await write(`notices/sched_${s.id}`, { title: { stringValue: s.title }, body: { stringValue: s.body }, audience: { stringValue: "all" }, at: iso(now), by: { stringValue: s.by || "" }, scheduled: { booleanValue: true } });
    await remove(`scheduledNotices/${s.id}`);
  }
  // ② 알림
  const [notices, questions, users, devices] = await Promise.all(["notices", "questions", "users", "pushDevices"].map(list));
  const msgs = planMessages({ notices, questions, users, devices, since, now });
  let sent = 0, gone = 0;
  for (const m of msgs) {
    const r = await fetchFn(`https://fcm.googleapis.com/v1/projects/${project}/messages:send`, { method: "POST", headers: H, body: JSON.stringify(fcmBody(m)) });
    if (r.ok) sent++;
    else if (r.status === 404 || r.status === 410) { await remove(`pushDevices/${m.deviceId}`); gone++; } // 앱 지움·알림 끔
    else log(`알림 실패 ${r.status}`);
  }
  await write("pushState/cursor", { since: iso(now) });
  log(`예약 공지 ${due.length}건 게시, 알림 ${sent}건 보냄, 끊긴 기기 ${gone}개 정리`);
  return { first: false, published: due.length, sent, gone };
}
