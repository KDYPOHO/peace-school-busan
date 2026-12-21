import { AUDIT_LABEL, auditTarget, scrubError } from "./ops.js";
import { APP, DEEP, DEEP_APPLY_UNTIL, FEATURES, LECTURES } from "./config.js";
import { deleteAccountInOrder } from "./account-deletion.js";
import { lectureWindow } from "./course.js";
import { DEMO_ACCOUNTS, DEMO_NOW, demoSeed } from "./demo-seed.js";
import { fromPairs } from "./dialogue.js";

const VERSION = APP.version;

const unavailable = () => Object.assign(new Error("Firebase configuration or connection unavailable"), { code: "unavailable" });
export function isApprovedProfile(profile) {
  return profile != null && (profile.approvalStatus === undefined || profile.approvalStatus === "approved");
}
export function newRequestId() {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), n => n.toString(16).padStart(2, "0")).join("");
}
export async function keepFirstAnswer(save, readCurrent) {
  try {
    return await save();
  } catch (error) {
    if (error.code === "permission-denied" && (await readCurrent()).data()?.answer) return false;
    throw error;
  }
}
// 운영진 역할: admin(관리자) / staff(운영진) / judge(심사위원). role이 없는 기존 문서는 관리자
export const STAFF_ROLES = { admin: "관리자", staff: "운영진", judge: "심사위원" };
export function staffRoleOf(record) {
  if (!record) return "";
  return Object.prototype.hasOwnProperty.call(STAFF_ROLES, record.role || "admin") ? record.role || "admin" : "";
}
export const isNative = typeof window !== "undefined" && window.Capacitor?.isNativePlatform?.() === true;
// 2.1.0 앱 휴대폰 알림: 앱 안 플러그인(안드로이드 PsbPushPlugin). 없으면 null
const nativePush = () => (isNative && window.Capacitor?.Plugins?.PsbPush) || null;

// 수강번호 = 계정 ID 앞 6자리 (보안 규칙이 같은 값만 허용해 남의 번호를 쓸 수 없다)
// 초대 코드: 헷갈리는 글자(0·O·1·I)를 뺀 8자리
const INVITE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export function inviteCode() {
  const r = new Uint8Array(8); crypto.getRandomValues(r);
  return [...r].map(b => INVITE_CHARS[b % INVITE_CHARS.length]).join("");
}
function makeNo(uid) {
  return `BS27-${String(uid || "").slice(0, 6).toUpperCase()}`;
}

/* ───────────────────────── Firebase ───────────────────────── */
async function firebaseBackend(settings, emulator) {
  const { initializeApp, Auth: A, Firestore: F, Messaging: M } = await import("../vendor/firebase.js");
  const app = initializeApp(settings.firebase);
  const auth = isNative ? A.initializeAuth(app, { persistence: [A.indexedDBLocalPersistence, A.inMemoryPersistence] }) : A.getAuth(app);
  if (emulator) A.connectAuthEmulator(auth, `http://${emulator}:9182`, { disableWarnings: true });
  if (!isNative) await A.setPersistence(auth, A.browserLocalPersistence);
  auth.languageCode = "ko";
  const db = F.initializeFirestore(app, { localCache: F.memoryLocalCache() });
  if (emulator) F.connectFirestoreEmulator(db, emulator, 8182);
  const { doc, setDoc, updateDoc, deleteDoc, collection, query, where, onSnapshot, serverTimestamp } = F;
  const ts = () => serverTimestamp();
  const toMs = v => (v && v.toMillis ? v.toMillis() : (typeof v === "number" ? v : Date.now()));
  const rows = snap => snap.docs.map(d => ({ ...d.data(), id: d.id }));
  const questions = snap => rows(snap).map(row => ({
    ...row, at: row.at ? toMs(row.at) : 0, answeredAt: row.answeredAt ? toMs(row.answeredAt) : 0
  })).sort((a, b) => b.at - a.at);

  const read = ref => F.getDocFromServer(ref);
  const transaction = fn => F.runTransaction(db, fn);
  const ensureOnline = () => { if (!navigator.onLine) throw unavailable(); };
  const record = (uid, lecture, method, by, code) => {
    ensureOnline();
    const ref = doc(db, "attendance", `${lecture}_${uid}`);
    return transaction(async tx => {
      if ((await tx.get(ref)).exists()) return { duplicate: true };
      tx.set(ref, { uid, lecture, method, at: ts(), ...(by ? { by } : {}), ...(code ? { code } : {}) });
      return { duplicate: false };
    });
  };
  const readRef = (uid, key) => doc(db, "users", uid, "inboxReads", key);
  const seatRef = seat => doc(db, "deepSeats", String(seat));
  const summaryRow = (id, d) => ({ id, text: d.text || "", status: d.status || "draft", source: d.source || "manual", model: d.model || "", flags: d.flags || [], at: toMs(d.at), by: d.by || "", checkedBy: d.checkedBy || "", publishedBy: d.publishedBy || "" });
  // 테이블별 의견 쪽지 모음(테이블 번호 1~12, 보안 규칙 tableNo와 같음)
  const opinionCols = () => Array.from({ length: 12 }, (_, i) => collection(db, "tableOpinions", String(i + 1), "opinions"));
  const noticeCollection = audience => audience === "deep" ? "deepNotices" : "notices";

  const api = {
    mode: "firebase",
    environment: settings.mode,
    user: null,
    onAuth(cb) {
      return A.onAuthStateChanged(auth, u => {
        api.user = u ? { uid: u.uid, email: u.email || "", name: u.displayName || "" } : null;
        cb(api.user);
      });
    },
    canGoogle: !isNative,
    async signInGoogle() {
      const p = new A.GoogleAuthProvider();
      p.setCustomParameters({ prompt: "select_account" });
      try { await A.signInWithPopup(auth, p); }
      catch (e) {
        if (e.code === "auth/popup-blocked" || e.code === "auth/operation-not-supported-in-this-environment") await A.signInWithRedirect(auth, p);
        else throw e;
      }
    },
    async signInEmail(email, pw) { await A.signInWithEmailAndPassword(auth, email, pw); },
    async signUpEmail(email, pw) { await A.createUserWithEmailAndPassword(auth, email, pw); },
    async resetPassword(email) { await A.sendPasswordResetEmail(auth, email); },
    async signOut() { await A.signOut(auth); },
    accountDeletionMethod() {
      return auth.currentUser?.providerData.some(p => p.providerId === 'password') ? 'password' : 'google';
    },
    async deleteAccount(password) {
      const user = auth.currentUser;
      if (!user) throw Object.assign(new Error('Sign in again'), { code: 'auth/requires-recent-login' });
      const uid = user.uid;
      const method = api.accountDeletionMethod();
      await deleteAccountInOrder({
        async reauthenticate() {
          if (method === 'password') {
            await A.reauthenticateWithCredential(user, A.EmailAuthProvider.credential(user.email, password));
          } else {
            await A.reauthenticateWithPopup(user, new A.GoogleAuthProvider());
          }
        },
        async deleteRecords() {
          const profile = await api.getProfile();
          if (!isApprovedProfile(profile) && !(await api.isStaff())) {
            await deleteDoc(doc(db, "users", uid));
            return;
          }
          const application = doc(db, "deepApps", uid);
          await transaction(async tx => {
            const existing = (await tx.get(application)).data();
            if (!existing) return;
            if (Number.isInteger(existing.seat)) tx.delete(seatRef(existing.seat));
            tx.delete(application);
          });
          const snapshots = await Promise.all([
            ...['attendance', 'questions', 'surveys', 'rollcall', 'pushDevices'].map(name =>
              F.getDocsFromServer(query(collection(db, name), where('uid', '==', uid)))),
            F.getDocsFromServer(collection(db, 'users', uid, 'inboxReads'))
          ]);
          const refs = snapshots.reduce((refs, snap) => refs.concat(snap.docs.map(item => item.ref)), []);
          // 의견 쪽지는 어느 테이블이든 본인 문서 ID(uid_1~3)로만 있으므로 12개 테이블 모두 지움
          for (let n = 1; n <= 12; n++) for (const k of [1, 2, 3]) refs.push(doc(db, 'tableOpinions', String(n), 'opinions', `${uid}_${k}`));
          refs.push(doc(db, 'deepAssign', uid), doc(db, 'votes', uid), doc(db, 'tableAssign', uid), doc(db, 'dlgSurveys', uid), doc(db, 'dlgCheckin', uid), doc(db, 'users', uid));
          for (let offset = 0; offset < refs.length; offset += 400) {
            const batch = F.writeBatch(db);
            for (const ref of refs.slice(offset, offset + 400)) batch.delete(ref);
            await batch.commit();
          }
        },
        deleteLogin: () => A.deleteUser(user)
      });
    },

    async staffRole() {
      const snap = await read(doc(db, "staff", api.user.uid));
      return snap.exists() ? staffRoleOf(snap.data()) : "";
    },
    async isStaff() { return ["admin", "staff"].includes(await api.staffRole()); },
    async getProfile() {
      const s = await read(doc(db, "users", api.user.uid));
      return s.exists() ? { id: s.id, ...s.data() } : null;
    },
    watchOwnProfile(cb, onError) {
      return onSnapshot(doc(db, "users", api.user.uid), { includeMetadataChanges: true }, snap => {
        if (!snap.metadata.fromCache && !snap.metadata.hasPendingWrites) cb(snap.data() || null);
      }, onError);
    },
    async createProfile(p) {
      const ref = doc(db, "users", api.user.uid);
      const data = { ...p, no: makeNo(api.user.uid), email: api.user.email, consent: true, consentAt: ts(), createdAt: ts(), approvalStatus: "pending" };
      ensureOnline();
      return transaction(async tx => {
        const existing = (await tx.get(ref)).data();
        if (existing) return existing;
        tx.set(ref, data);
        return { ...data, consentAt: Date.now(), createdAt: Date.now() };
      });
    },
    // 가입 결정: approved(승인) / rejected(반려) / hold(보류). 대기·보류 상태에서만 바꿀 수 있음
    async decideProfile(uid, status, { note = "", waitlist = false } = {}) {
      ensureOnline();
      const ref = doc(db, "users", uid), approvedBy = api.user.uid;
      return transaction(async tx => {
        const profile = (await tx.get(ref)).data();
        if (!["pending", "hold"].includes(profile?.approvalStatus)) return false;
        const change = { approvalStatus: status, approvedAt: ts(), approvedBy, approvalNote: String(note).slice(0, 100) };
        if (status === "approved" && waitlist) change.onsiteWaitlist = true;
        tx.update(ref, change);
        return true;
      });
    },
    approveProfile(uid) { return api.decideProfile(uid, "approved"); },
    async setOnsiteWaitlist(uid, waitlist) { await updateDoc(doc(db, "users", uid), { onsiteWaitlist: waitlist }); },
    async setParticipantMode(uid, mode) { await updateDoc(doc(db, "users", uid), { mode, onsiteWaitlist: false }); },
    watchOnsiteStats(cb) {
      return onSnapshot(doc(db, "stats", "onsite"), snap => cb(snap.data() || null), () => cb(null));
    },
    async publishOnsiteStats(stat) { await setDoc(doc(db, "stats", "onsite"), { ...stat, at: ts() }); },
    async updateProfile(p) { await updateDoc(doc(db, "users", api.user.uid), { ...p, updatedAt: ts() }); },

    watchMyAttendance(cb) {
      return onSnapshot(query(collection(db, "attendance"), where("uid", "==", api.user.uid)),
        s => cb(rows(s).map(r => ({ ...r, at: toMs(r.at) }))), () => cb([]));
    },
    async checkInOnline(n, code) { return record(api.user.uid, n, "online", null, code); },
    // 운영진: 강의별 온라인 확인 코드 (참가자는 읽을 수 없음)
    async setOnlineCode(n, code) { const ref = doc(db, "onlineCodes", String(n)); if (code) await setDoc(ref, { code, at: ts(), by: api.user.uid }); else await deleteDoc(ref); },
    watchOnlineCodes(cb, onError) { return onSnapshot(collection(db, "onlineCodes"), s => cb(fromPairs(s.docs.map(d => [Number(d.id), d.data().code]))), () => onError && onError()); },
    async recordAttendance(uid, n, method) { return record(uid, n, method, api.user.uid); },
    async removeAttendance(uid, n) { await deleteDoc(doc(db, "attendance", `${n}_${uid}`)); },
    watchAllAttendance(cb) {
      return onSnapshot(collection(db, "attendance"), s => cb(rows(s).map(r => ({ ...r, at: toMs(r.at) }))), () => cb([]));
    },
    watchUsers(cb) {
      return onSnapshot(collection(db, "users"), s => cb(rows(s).map(r => ({ ...r, uid: r.id, createdAt: toMs(r.createdAt) }))), () => cb([]));
    },
    async getUser(uid) { const s = await read(doc(db, "users", uid)); return s.exists() ? { uid, ...s.data() } : null; },
    async setMemberVerified(uid, v) { await updateDoc(doc(db, "users", uid), { memberVerified: v, verifiedBy: api.user.uid, verifiedAt: ts() }); },

    watchCourseSchedule(cb, onError) {
      return onSnapshot(collection(db, "courseSchedule"), { includeMetadataChanges: true }, snapshot => {
        if (snapshot.metadata.fromCache) return;
        const toTime = value => value instanceof F.Timestamp ? value.toMillis() : null;
        const lectures = {};
        let deepDeadline = null;
        snapshot.forEach(record => {
          const { start, end, opensAt, closesAt, title, place } = record.data();
          if (record.id === "deep") deepDeadline = toTime(closesAt);
          else if (/^[1-5]$/.test(record.id)) {
            lectures[record.id] = { start: toTime(start), end: toTime(end), opensAt: toTime(opensAt), closesAt: toTime(closesAt), title: title || "", place: place || "" };
          }
        });
        cb({ lectures, deepDeadline });
      }, onError);
    },
    async getDeepApp() { const s = await read(doc(db, "deepApps", api.user.uid)); return s.exists() ? s.data() : null; },
    async submitDeepApp(d) { await setDoc(doc(db, "deepApps", api.user.uid), { ...d, uid: api.user.uid, status: "submitted", at: ts() }); },
    async updateDeepApp(d) { await updateDoc(doc(db, "deepApps", api.user.uid), { essay: d.essay, arrival: d.arrival, updatedAt: ts() }); },
    watchDeepApps(cb) { return onSnapshot(collection(db, "deepApps"), s => cb(rows(s).map(r => ({ ...r, uid: r.id, at: toMs(r.at) }))), () => cb([])); },
    watchMyDeepApp(cb, onError) {
      return onSnapshot(doc(db, "deepApps", api.user.uid), snap => cb(snap.data() || null), onError);
    },
    async setDeepStatus(uid, status) {
      ensureOnline();
      const ref = doc(db, "deepApps", uid);
      return transaction(async tx => {
        const application = (await tx.get(ref)).data();
        if (!application) throw new Error("Application is no longer available");
        if (application.status === status) return;
        if (status === "selected") {
          let seat;
          for (let n = 1; n <= DEEP.cap; n++) {
            if (!(await tx.get(seatRef(n))).exists()) { seat = n; break; }
          }
          if (seat === undefined) throw Object.assign(new Error("All seats are full"), { code: "capacity-full" });
          tx.set(seatRef(seat), { uid, seat });
          tx.update(ref, { status, seat, decidedAt: ts() });
        } else {
          if (Number.isInteger(application.seat)) tx.delete(seatRef(application.seat));
          tx.update(ref, { status, seat: F.deleteField(), decidedAt: ts() });
        }
      });
    },

    watchNotices({ staff, selected }, cb, onError) {
      const audiences = staff || selected ? ["all", "deep"] : ["all"];
      const items = audiences.map(() => []);
      const publish = () => cb([].concat(...items).sort((a, b) => b.at - a.at));
      const unsubs = audiences.map((audience, index) => {
        const source = collection(db, noticeCollection(audience));
        return onSnapshot(source, snapshot => {
          items[index] = rows(snapshot).map(row => ({ ...row, audience, at: toMs(row.at) }));
          publish();
        }, error => {
          items[index] = [];
          publish();
          onError?.(error);
        });
      });
      return () => unsubs.forEach(unsub => unsub());
    },
    async addNotice(notice) {
      ensureOnline();
      await F.addDoc(collection(db, noticeCollection(notice.audience)), { ...notice, at: ts(), by: api.user.uid });
    },
    async deleteNotice(id, audience) {
      ensureOnline();
      await deleteDoc(doc(db, noticeCollection(audience), id));
    },

    async askQuestion(text, requestId) {
      ensureOnline();
      const uid = api.user.uid, ref = doc(db, "questions", `${uid}_${requestId}`);
      return transaction(async tx => {
        const previous = await tx.get(ref);
        if (previous.exists()) {
          if (previous.data().text !== text) throw new Error("The current draft has a different request ID");
          return;
        }
        tx.set(ref, { uid, text, at: ts(), status: "open" });
      });
    },
    watchInboxReads(cb, onError) {
      return onSnapshot(collection(db, "users", api.user.uid, "inboxReads"), s => cb(s.docs.map(d => d.id)), onError);
    },
    async markInboxRead(key) {
      ensureOnline();
      const ref = readRef(api.user.uid, key);
      return transaction(async tx => {
        if (!(await tx.get(ref)).exists()) tx.set(ref, { at: ts() });
      });
    },
    watchMyQuestions(cb, onError) {
      return onSnapshot(query(collection(db, "questions"), where("uid", "==", api.user.uid)), snap => cb(questions(snap)), onError);
    },
    watchQuestions(cb, onError) {
      return onSnapshot(collection(db, "questions"), snap => cb(questions(snap)), onError);
    },
    async answerQuestion(id, answer) {
      ensureOnline();
      const ref = doc(db, "questions", id), answeredBy = api.user.uid;
      return keepFirstAnswer(() => transaction(async tx => {
        const existing = await tx.get(ref);
        if (!existing.exists()) throw new Error("Inquiry is no longer available");
        if (existing.data().answer) return false;
        tx.update(ref, { answer, status: "answered", answeredAt: ts(), answeredBy });
        return true;
      }), () => read(ref));
    },

    watchScores(round, cb) { return onSnapshot(query(collection(db, "scores"), where("round", "==", round)), s => cb(rows(s)), () => cb([])); },
    async saveScore(round, team, crit) {
      await setDoc(doc(db, "scores", `${round}_${team}_${api.user.uid}`), { round, team, crit, judge: api.user.uid, at: ts() });
    },

    watchStaff(cb) { return onSnapshot(collection(db, "staff"), s => cb(rows(s)), () => cb([])); },
    async addStaff(uid, label, role = "staff") { await setDoc(doc(db, "staff", uid), { label, role, at: ts(), by: api.user.uid }); },
    async setStaffRole(uid, role) { await updateDoc(doc(db, "staff", uid), { role }); },
    async removeStaff(uid) { await deleteDoc(doc(db, "staff", uid)); },
    // F5 강의 자료·다시보기 링크
    watchLectureLinks(cb, onError) { return onSnapshot(collection(db, "lectureLinks"), s => cb(fromPairs(s.docs.map(d => [Number(d.id), { material: d.data().material || "", replay: d.data().replay || "" }]))), () => onError && onError()); },
    async setLectureLinks(n, { material = "", replay = "" }) { const ref = doc(db, "lectureLinks", String(n)); if (!material && !replay) await deleteDoc(ref); else await setDoc(ref, { material, replay, at: ts(), by: api.user.uid }); },
    // F6 만족도 조사
    watchMySurveys(cb) { return onSnapshot(query(collection(db, "surveys"), where("uid", "==", api.user.uid)), s => cb(s.docs.map(d => d.data().lecture)), () => cb([])); },
    async submitSurvey(n, a) { await setDoc(doc(db, "surveys", `${n}_${api.user.uid}`), { uid: api.user.uid, lecture: n, a, at: ts() }); },
    watchSurveys(cb) { return onSnapshot(collection(db, "surveys"), s => cb(s.docs.map(d => ({ lecture: d.data().lecture, a: d.data().a }))), () => cb([])); },
    // F7 수료증 발급 대장
    watchCerts(cb) { return onSnapshot(collection(db, "certs"), s => cb(s.docs.map(d => d.id)), () => cb([])); },
    async issueCerts(list) {
      for (let i = 0; i < list.length; i += 400) {
        const batch = F.writeBatch(db);
        for (const c of list.slice(i, i + 400)) batch.set(doc(db, "certs", c.no), { name: c.name, course: c.course, year: c.year, issuedAt: ts(), by: api.user.uid });
        await batch.commit();
      }
    },
    async getCert(no) { const s = await F.getDoc(doc(db, "certs", no)); return s.exists() ? s.data() : null; },
    // F9 심화 팀 편성·방 배정
    watchDeepAssign(cb) { return onSnapshot(collection(db, "deepAssign"), s => cb(fromPairs(s.docs.map(d => [d.id, { team: d.data().team, room: d.data().room || "" }]))), () => cb({})); },
    watchMyAssign(cb) { return onSnapshot(doc(db, "deepAssign", api.user.uid), s => cb(s.exists() ? { team: s.data().team, room: s.data().room || "" } : null), () => cb(null)); },
    async setDeepAssign(list) {
      for (let i = 0; i < list.length; i += 400) {
        const batch = F.writeBatch(db);
        for (const a of list.slice(i, i + 400)) batch.set(doc(db, "deepAssign", a.uid), { team: a.team, room: a.room, at: ts(), by: api.user.uid });
        await batch.commit();
      }
    },
    // F10 심화 안전 점호
    watchRollcall(cb) { return onSnapshot(collection(db, "rollcall"), s => cb(rows(s).map(r => ({ uid: r.uid, slot: r.slot, method: r.method, at: toMs(r.at) }))), () => cb([])); },
    watchMyRollcall(cb) { return onSnapshot(query(collection(db, "rollcall"), where("uid", "==", api.user.uid)), s => cb(s.docs.map(d => d.data().slot)), () => cb([])); },
    async rollcallCheck(slot, uid = api.user.uid) {
      const self = uid === api.user.uid;
      await setDoc(doc(db, "rollcall", `${slot}_${uid}`), self ? { uid, slot, at: ts(), method: "self" } : { uid, slot, at: ts(), method: "staff", by: api.user.uid });
    },
    async rollcallUndo(slot, uid) { await deleteDoc(doc(db, "rollcall", `${slot}_${uid}`)); },
    // F11 외부 심사위원 초대 코드 (관리자 발급, 1회용)
    watchJudgeInvites(cb) { return onSnapshot(collection(db, "judgeInvites"), s => cb(rows(s).map(r => ({ code: r.id, label: r.label, used: !!r.used, usedBy: r.usedBy || "", at: toMs(r.at), exp: toMs(r.exp), usedAt: r.usedAt ? toMs(r.usedAt) : 0 })).sort((a, b) => b.at - a.at)), () => cb([])); },
    async createJudgeInvite(label, days) {
      const code = inviteCode();
      await setDoc(doc(db, "judgeInvites", code), { label, at: ts(), by: api.user.uid, used: false, exp: F.Timestamp.fromMillis(Date.now() + days * 86_400_000) });
      return code;
    },
    async deleteJudgeInvite(code) { await deleteDoc(doc(db, "judgeInvites", code)); },
    async redeemJudgeInvite(code) {
      ensureOnline();
      const ref = doc(db, "judgeInvites", code), snap = await F.getDoc(ref);
      if (!snap.exists()) throw Object.assign(new Error("Invite not found"), { code: "invite-not-found" });
      const d = snap.data();
      if (d.used || toMs(d.exp) <= Date.now()) throw Object.assign(new Error("Invite used or expired"), { code: "invite-used" });
      const batch = F.writeBatch(db);
      batch.update(ref, { used: true, usedBy: api.user.uid, usedAt: ts() });
      batch.set(doc(db, "staff", api.user.uid), { label: d.label, role: "judge", invite: code, at: ts() });
      await batch.commit();
    },
    // 2.0.0 사회적 대화(세부 계획서 9장): 주제·투표·테이블·서기 메모·정리문
    watchDialogue(cb) {
      return onSnapshot(doc(db, "dialogue", "state"), s => {
        const d = s.exists() ? s.data() : {};
        cb({ phase: d.phase || "setup", program: d.program || "3h", rehearsal: d.rehearsal === true, chosen: d.chosen || [], tally: d.tally || {}, voters: d.voters || 0, startAt: d.startAt ? toMs(d.startAt) : null });
      }, () => cb(null));
    },
    async setDialogue(state) {
      ensureOnline();
      const { phase, program = "3h", rehearsal = false, chosen = [], tally = {}, voters = 0, startAt = null } = state;
      await setDoc(doc(db, "dialogue", "state"), {
        phase, program, rehearsal: rehearsal === true, chosen, tally, voters,
        startAt: startAt === "now" ? ts() : startAt ? F.Timestamp.fromMillis(startAt) : null,
        at: ts(), by: api.user.uid
      });
    },
    watchTopics(cb) { return onSnapshot(collection(db, "topics"), s => cb(rows(s).map(r => ({ id: r.id, title: r.title, kind: r.kind, order: r.order || 0, note: r.note || "" }))), () => cb([])); },
    async saveTopic(id, { title, kind, order, note = "" }) {
      await setDoc(doc(db, "topics", id || `t${Date.now().toString(36)}`), { title, kind, order, note, at: ts(), by: api.user.uid });
    },
    async deleteTopic(id) { await deleteDoc(doc(db, "topics", id)); },
    watchMyVote(cb) { return onSnapshot(doc(db, "votes", api.user.uid), s => cb(s.exists() ? s.data().picks : null), () => cb(null)); },
    async castVote(picks) { await setDoc(doc(db, "votes", api.user.uid), { picks, at: ts() }); },
    watchVotes(cb) { return onSnapshot(collection(db, "votes"), s => cb(rows(s).map(r => ({ uid: r.id, picks: r.picks || [] }))), () => cb([])); },
    watchTables(cb) { return onSnapshot(collection(db, "tables"), s => cb(rows(s).map(r => ({ n: Number(r.id), topicId: r.topicId, facilitator: r.facilitator || "", scribe: r.scribe || "" })).sort((a, b) => a.n - b.n)), () => cb([])); },
    watchMyTable(cb) { return onSnapshot(doc(db, "tableAssign", api.user.uid), s => cb(s.exists() ? s.data().table : null), () => cb(null)); },
    watchTableAssign(cb) { return onSnapshot(collection(db, "tableAssign"), s => cb(fromPairs(s.docs.map(d => [d.id, d.data().table]))), () => cb({})); },
    // 배정 저장: 테이블과 1인 1테이블 배정을 한꺼번에 바꾸고, 빠진 테이블·배정은 지움
    async saveTables(tables, assign) {
      ensureOnline();
      const [oldT, oldA] = await Promise.all([F.getDocsFromServer(collection(db, "tables")), F.getDocsFromServer(collection(db, "tableAssign"))]);
      const ops = [];
      for (const t of tables) ops.push(b => b.set(doc(db, "tables", String(t.n)), { topicId: t.topicId, facilitator: t.facilitator || "", scribe: t.scribe || "", at: ts(), by: api.user.uid }));
      for (const [uid, n] of Object.entries(assign)) ops.push(b => b.set(doc(db, "tableAssign", uid), { table: n, at: ts(), by: api.user.uid }));
      const keepT = new Set(tables.map(t => String(t.n)));
      for (const d of oldT.docs) if (!keepT.has(d.id)) ops.push(b => b.delete(d.ref));
      for (const d of oldA.docs) if (!(d.id in assign)) ops.push(b => b.delete(d.ref));
      for (let i = 0; i < ops.length; i += 400) { const b = F.writeBatch(db); ops.slice(i, i + 400).forEach(f => f(b)); await b.commit(); }
    },
    // 서기 메모는 기기에 먼저 저장되고(오프라인 대기열), 다시 연결되면 올라감
    watchNote(n, cb) { return onSnapshot(doc(db, "tableNotes", String(n)), s => cb(s.exists() ? { text: s.data().text || "", at: toMs(s.data().at) } : { text: "", at: 0 }), () => cb(null)); },
    async saveNote(n, text) { await setDoc(doc(db, "tableNotes", String(n)), { text, at: ts(), by: api.user.uid }); },
    watchSummary(id, cb) { return onSnapshot(doc(db, "summaries", String(id)), s => cb(s.exists() ? summaryRow(s.id, s.data()) : null), () => cb(null)); },
    watchSummaries(cb) { return onSnapshot(collection(db, "summaries"), s => cb(s.docs.map(d => summaryRow(d.id, d.data()))), () => cb([])); },
    watchPublishedSummaries(cb) { return onSnapshot(query(collection(db, "summaries"), where("status", "==", "published")), s => cb(s.docs.map(d => summaryRow(d.id, d.data()))), () => cb([])); },
    async saveSummary(id, text, { source = "manual", model = "", flags = [] } = {}) {
      ensureOnline();
      await setDoc(doc(db, "summaries", String(id)), { text, status: "draft", source, model, flags: flags.slice(0, 10), at: ts(), by: api.user.uid });
    },
    async checkSummary(id) { ensureOnline(); await updateDoc(doc(db, "summaries", String(id)), { status: "checked", checkedBy: api.user.uid, checkedAt: ts() }); },
    async publishSummary(id) { ensureOnline(); await updateDoc(doc(db, "summaries", String(id)), { status: "published", publishedBy: api.user.uid, publishedAt: ts() }); },
    // 2.1.0 의견 쪽지(테이블별)·사회적 대화 만족도
    watchOpinions(n, cb) { return onSnapshot(collection(db, "tableOpinions", String(n), "opinions"), s => cb(s.docs.map(d => ({ id: d.id, text: d.data().text || "", at: toMs(d.data().at) })).sort((a, b) => a.at - b.at)), () => cb(null)); },
    // 본인 쪽지 3장(문서 ID uid_1~3)만 지켜봄: 남은 장 수 계산용
    watchMyOpinions(n, cb) {
      const have = {};
      const subs = [1, 2, 3].map(k => onSnapshot(doc(db, "tableOpinions", String(n), "opinions", `${api.user.uid}_${k}`), s => { have[k] = s.exists() ? { k, text: s.data().text || "" } : null; cb(Object.values(have).filter(Boolean)); }, () => {}));
      return () => subs.forEach(u => u());
    },
    async sendOpinion(n, k, text) { ensureOnline(); await setDoc(doc(db, "tableOpinions", String(n), "opinions", `${api.user.uid}_${k}`), { text, at: ts() }); },
    watchMyDlgSurvey(cb) { return onSnapshot(doc(db, "dlgSurveys", api.user.uid), s => cb(s.exists()), () => cb(false)); },
    // 2.1.0 행사 당일 입장 확인
    watchCheckinCode(cb) { return onSnapshot(doc(db, "dlgCheckinCode", "current"), s => cb(s.exists() ? s.data().code : ""), () => cb("")); },
    async setCheckinCode(code) { ensureOnline(); if (code) await setDoc(doc(db, "dlgCheckinCode", "current"), { code, at: ts(), by: api.user.uid }); else await deleteDoc(doc(db, "dlgCheckinCode", "current")); },
    watchCheckins(cb) { return onSnapshot(collection(db, "dlgCheckin"), s => cb(s.docs.map(d => d.id)), () => cb([])); },
    watchMyCheckin(cb) { return onSnapshot(doc(db, "dlgCheckin", api.user.uid), s => cb(s.exists()), () => cb(false)); },
    async checkIn(code) { ensureOnline(); await setDoc(doc(db, "dlgCheckin", api.user.uid), { code, at: ts() }); },
    async submitDlgSurvey(a) { ensureOnline(); await setDoc(doc(db, "dlgSurveys", api.user.uid), { a, at: ts() }); },
    watchDlgSurveys(cb) { return onSnapshot(collection(db, "dlgSurveys"), s => cb(s.docs.map(d => ({ a: d.data().a || [] }))), () => cb([])); },
    // 리허설 뒤 초기화(운영진): 표·배정·메모·정리문·의견 쪽지·만족도를 지우고 준비 단계로(리허설 표시는 그대로)
    async resetDialogue() {
      ensureOnline();
      const names = ["votes", "tables", "tableAssign", "tableNotes", "summaries", "dlgSurveys", "dlgCheckin", "dlgCheckinCode"];
      const snaps = await Promise.all([...names.map(n => F.getDocsFromServer(collection(db, n))), ...opinionCols().map(c => F.getDocsFromServer(c))]);
      const refs = snaps.flatMap(s => s.docs.map(d => d.ref));
      for (let i = 0; i < refs.length; i += 400) { const b = F.writeBatch(db); refs.slice(i, i + 400).forEach(r => b.delete(r)); await b.commit(); }
      const cur = (await F.getDoc(doc(db, "dialogue", "state"))).data() || {};
      await api.setDialogue({ phase: "setup", program: cur.program || "3h", rehearsal: cur.rehearsal === true });
    },
    // F8 보관 기간 경과 파기 (관리자)
    watchPurgeLog(cb) { return onSnapshot(collection(db, "purgeLog"), s => cb(rows(s).map(r => ({ ...r, at: toMs(r.at) })).sort((a, b) => b.at - a.at)), () => cb([])); },
    async purgeAll(until) {
      const get = name => F.getDocsFromServer(collection(db, name));
      const [users, att, qs, apps, seats, surveys, certs, links, codes, assign, roll, invites, votes, tables, tAssign, notes, sums, dlgSurveys, checkins] = await Promise.all(["users", "attendance", "questions", "deepApps", "deepSeats", "surveys", "certs", "lectureLinks", "onlineCodes", "deepAssign", "rollcall", "judgeInvites", "votes", "tables", "tableAssign", "tableNotes", "summaries", "dlgSurveys", "dlgCheckin"].map(get));
      const slips = await Promise.all(opinionCols().map(c => F.getDocsFromServer(c)));
      const devices = await get("pushDevices");
      const staff = new Set((await get("staff")).docs.map(d => d.id));
      const refs = [];
      // 심화 좌석과 지원서는 같은 묶음에서 함께 지움(좌석이 먼저 사라져야 지원서 삭제 허용)
      const seatPairs = [...assign.docs.map(d => d.ref), ...seats.docs.map(d => d.ref), ...apps.docs.map(d => d.ref)];
      for (const u of users.docs) {
        if (staff.has(u.id)) continue; // 운영진 계정 정보는 남김
        const reads = await F.getDocsFromServer(collection(db, "users", u.id, "inboxReads"));
        refs.push(...reads.docs.map(d => d.ref), u.ref);
      }
      refs.push(...att.docs.map(d => d.ref), ...qs.docs.map(d => d.ref), ...surveys.docs.map(d => d.ref), ...certs.docs.map(d => d.ref), ...links.docs.map(d => d.ref), ...codes.docs.map(d => d.ref), ...roll.docs.map(d => d.ref), ...invites.docs.map(d => d.ref), ...[votes, tables, tAssign, notes, sums, dlgSurveys, checkins, devices, ...slips].flatMap(x => x.docs.map(d => d.ref)));
      for (let i = 0; i < seatPairs.length; i += 400) { const b = F.writeBatch(db); seatPairs.slice(i, i + 400).forEach(r => b.delete(r)); await b.commit(); }
      for (let i = 0; i < refs.length; i += 400) { const b = F.writeBatch(db); refs.slice(i, i + 400).forEach(r => b.delete(r)); await b.commit(); }
      const counts = { users: users.docs.filter(u => !staff.has(u.id)).length, attendance: att.size, questions: qs.size, deepApps: apps.size, surveys: surveys.size, certs: certs.size, rollcall: roll.size, votes: votes.size, tableNotes: notes.size, summaries: sums.size, opinions: slips.reduce((s, x) => s + x.size, 0), dlgSurveys: dlgSurveys.size };
      await setDoc(doc(collection(db, "purgeLog")), { at: ts(), by: api.user.uid, counts, until });
      return counts;
    },
    // 2.1.0 운영 안전장치: 작업 기록·오류 기록·전체 자료 백업(관리자 내려받기)
    watchAuditLog(cb) { return onSnapshot(query(collection(db, "auditLog"), F.orderBy("at", "desc"), F.limit(100)), s => cb(rows(s).map(r => ({ ...r, at: toMs(r.at) }))), () => cb([])); },
    watchErrors(cb) { return onSnapshot(query(collection(db, "errorLog"), F.orderBy("at", "desc"), F.limit(50)), s => cb(rows(s).map(r => ({ ...r, at: toMs(r.at) }))), () => cb([])); },
    // 2.1.0 강의 일정·제목·장소와 강사 소개를 앱에서 고침(새 버전 없이)
    async saveLectureSchedule(n, { start, end, title = "", place = "" }) {
      ensureOnline();
      const T = ms => F.Timestamp.fromMillis(ms);
      await setDoc(doc(db, "courseSchedule", String(n)), { start: T(start), end: T(end), opensAt: T(start - 30 * 60_000), closesAt: T(end + 60 * 60_000), title, place, at: ts(), by: api.user.uid });
    },
    watchLecturers(cb) { return onSnapshot(collection(db, "lecturers"), s => cb(fromPairs(s.docs.map(d => [Number(d.id), { name: d.data().name || "", bio: d.data().bio || "", photo: d.data().photo || "" }]))), () => cb({})); },
    async saveLecturer(n, { name, bio = "", photo = "" }) {
      ensureOnline();
      if (!name) { await deleteDoc(doc(db, "lecturers", String(n))); return; }
      await setDoc(doc(db, "lecturers", String(n)), { name, bio, photo, consent: true, at: ts(), by: api.user.uid });
    },
    // 2.1.0 예약 공지(30분마다 도는 발송 프로그램이 게시, 늦으면 운영진 앱이 대신 게시)
    watchScheduled(cb) { return onSnapshot(collection(db, "scheduledNotices"), s => cb(rows(s).map(r => ({ ...r, publishAt: toMs(r.publishAt) })).sort((a, b) => a.publishAt - b.publishAt)), () => cb([])); },
    async addScheduledNotice({ id, title, body, publishAt, kind = "" }) {
      ensureOnline();
      await setDoc(doc(db, "scheduledNotices", id || `s${Date.now().toString(36)}`), { title, body, audience: "all", publishAt: F.Timestamp.fromMillis(publishAt), kind, at: ts(), by: api.user.uid });
    },
    async deleteScheduled(id) { await deleteDoc(doc(db, "scheduledNotices", id)); },
    async publishScheduled(id) {
      ensureOnline();
      const ref = doc(db, "scheduledNotices", id);
      return transaction(async tx => {
        const s = await tx.get(ref); if (!s.exists()) return false;
        const d = s.data();
        tx.set(doc(db, "notices", `sched_${id}`), { title: d.title, body: d.body, audience: "all", at: ts(), by: d.by || api.user.uid });
        tx.delete(ref);
        return true;
      });
    },
    watchPushState(cb) { return onSnapshot(doc(db, "pushState", "cursor"), s => cb(s.exists() ? toMs(s.data().since) : 0), () => cb(0)); },
    // 2.1.0 휴대폰 알림(웹): 공개 열쇠가 설정된 웹에서만
    async pushSupport() {
      // 앱(안드로이드): 앱 안 플러그인이 Firebase 설정(google-services.json)을 찾을 때만
      const NP = nativePush();
      if (NP) { try { const s = await NP.status(); return !s.supported ? "none" : s.permission === "denied" ? "denied" : "ok"; } catch (e) { return "none"; } }
      if (isNative || !settings.webPushKey || !M || !("serviceWorker" in navigator) || typeof Notification === "undefined") return "none";
      try { if (!(await M.isSupported())) return "none"; } catch (e) { return "none"; }
      return Notification.permission === "denied" ? "denied" : "ok";
    },
    async pushEnabled() { return localStorage.getItem("psb_push_id") || ""; },
    async enablePush() {
      if ((await api.pushSupport()) !== "ok") throw Object.assign(new Error("push unsupported"), { code: "unsupported" });
      const NP = nativePush();
      let token, platform = "web";
      if (NP) {
        try { token = (await NP.enable()).token; } catch (e) { throw Object.assign(new Error("native push"), { code: /denied/.test(String(e?.code || e?.message)) ? "denied" : "unsupported" }); }
        platform = window.Capacitor.getPlatform() === "ios" ? "ios" : "android";
      } else {
        if ((await Notification.requestPermission()) !== "granted") throw Object.assign(new Error("denied"), { code: "denied" });
        token = await M.getToken(M.getMessaging(app), { vapidKey: settings.webPushKey, serviceWorkerRegistration: await navigator.serviceWorker.ready });
      }
      const hash = [...new Uint8Array(await crypto.subtle.digest("SHA-1", new TextEncoder().encode(token)))].map(b => b.toString(16).padStart(2, "0")).join("");
      await setDoc(doc(db, "pushDevices", hash), { uid: api.user.uid, token, platform, at: ts() });
      localStorage.setItem("psb_push_id", hash);
      return hash;
    },
    async disablePush() {
      const id = localStorage.getItem("psb_push_id");
      const NP = nativePush();
      try { if (NP) await NP.disable(); else await M.deleteToken(M.getMessaging(app)); } catch (e) {}
      if (id) await deleteDoc(doc(db, "pushDevices", id)).catch(() => {});
      localStorage.removeItem("psb_push_id");
    },
    async logError(msg, where = "") {
      if (!api.user) return;
      await F.addDoc(collection(db, "errorLog"), { msg: scrubError(msg) || "(내용 없음)", where: String(where).slice(0, 40), ver: VERSION, at: ts(), by: api.user.uid });
    },
    // 관리자가 PC로 내려받는 전체 백업(암호화 안 됨: 사무처 PC에만 보관). 자동 암호화 백업은 tools/backup
    async exportAll() {
      ensureOnline();
      const names = ["staff", "judgeInvites", "stats", "users", "onlineCodes", "lectureLinks", "surveys", "certs", "purgeLog", "attendance", "courseSchedule", "deepApps", "deepSeats", "deepAssign", "rollcall", "notices", "deepNotices", "questions", "scores", "dialogue", "topics", "votes", "tables", "tableAssign", "tableNotes", "summaries", "dlgSurveys", "auditLog", "errorLog"];
      const plain = v => v && typeof v.toMillis === "function" ? new Date(v.toMillis()).toISOString() : Array.isArray(v) ? v.map(plain) : v && typeof v === "object" ? fromPairs(Object.entries(v).map(([k, x]) => [k, plain(x)])) : v;
      const out = {};
      for (const n of names) { const snap = await F.getDocsFromServer(collection(db, n)); out[n] = fromPairs(snap.docs.map(d => [d.id, plain(d.data())])); }
      const slips = await Promise.all(opinionCols().map(c => F.getDocsFromServer(c)));
      slips.forEach((snap, i) => { if (snap.size) out[`tableOpinions/${i + 1}/opinions`] = fromPairs(snap.docs.map(d => [d.id, plain(d.data())])); });
      return { v: 1, app: VERSION, at: new Date().toISOString(), counts: fromPairs(Object.entries(out).map(([k, v]) => [k, Object.keys(v).length])), data: out };
    }
  };
  // 운영진이 한 일은 자동으로 작업 기록에 남김(실패해도 본래 일은 그대로). 이름·글 내용은 남기지 않음
  for (const m of Object.keys(AUDIT_LABEL)) {
    const f = api[m]; if (typeof f !== "function") continue;
    api[m] = async (...args) => {
      const r = await f.apply(api, args);
      if (api.user) F.addDoc(collection(db, "auditLog"), { action: m, target: auditTarget(m, args), at: ts(), by: api.user.uid }).catch(() => {});
      return r;
    };
  }
  return api;
}

/* ───────────────────────── Demo (localStorage) ───────────────────────── */
// seeded = 간담회 시연용(가상 자료 + 시연 시각 고정). 아니면 빈 체험 모드
function demoBackend({ seeded = false } = {}) {
  const KEY = seeded ? "psb_demo_seed_v1" : "psb_demo_v1";
  const listeners = new Set();
  let D;
  const blank = () => seeded ? demoSeed() : ({ me: null, staff: {}, users: {}, attendance: {}, deepApps: {}, notices: [], questions: [], scores: {} });
  try { D = JSON.parse(localStorage.getItem(KEY)) || blank(); } catch (e) { D = blank(); }
  if (seeded) {
    // 시연 시각: 2027. 5. 15. 14:20(3강 진행 중)부터 실제 시간만큼 흐름
    const realNow = Date.now.bind(Date), began = realNow();
    Date.now = () => DEMO_NOW + (realNow() - began);
  }
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(D)); } catch (e) {} listeners.forEach(f => f()); };
  const sub = fn => { listeners.add(fn); fn(); return () => listeners.delete(fn); };
  const dlg = () => (D.dlg ||= { state: { phase: "setup", program: "3h" }, topics: {}, votes: {}, tables: [], assign: {}, notes: {}, sums: {} });
  let authCb = null;
  const api = {
    mode: "demo",
    environment: seeded ? "demo" : "development",
    seeded,
    // 시연: 역할별 가상 계정으로 바로 들어감
    async enterDemo(role) {
      const account = DEMO_ACCOUNTS[role]; if (!account) return;
      D.me = { ...account }; api.user = D.me; save(); authCb && authCb(api.user);
    },
    resetDemo() { try { localStorage.removeItem(KEY); } catch (e) {} D = blank(); D.me = null; api.user = null; save(); authCb && authCb(null); },
    user: null,
    canGoogle: false,
    onAuth(cb) { authCb = cb; api.user = D.me; setTimeout(() => cb(api.user), 0); return () => {}; },
    async signInEmail(email) { D.me = { uid: "u_" + btoa(unescape(encodeURIComponent(email))).replace(/[^a-z0-9]/gi, "").slice(0, 16), email, name: "" }; if (!Object.keys(D.staff).length) D.staff[D.me.uid] = { label: "체험 운영진" }; api.user = D.me; save(); authCb && authCb(api.user); },
    async signUpEmail(email, pw) { return api.signInEmail(email, pw); },
    async resetPassword() {},
    async signOut() { D.me = null; api.user = null; save(); authCb && authCb(null); },
    accountDeletionMethod() { return 'demo'; },
    async deleteAccount() { for (const k of Object.keys(D.attendance)) if (D.attendance[k].uid === D.me.uid) delete D.attendance[k]; D.questions = D.questions.filter(q => q.uid !== D.me.uid); if (D.surveys) for (const k of Object.keys(D.surveys)) if (D.surveys[k].uid === D.me.uid) delete D.surveys[k]; delete D.users[D.me.uid]; delete D.deepApps[D.me.uid]; if (D.assign) delete D.assign[D.me.uid]; if (D.rollcall) for (const k of Object.keys(D.rollcall)) if (D.rollcall[k].uid === D.me.uid) delete D.rollcall[k]; if (D.reads) delete D.reads[D.me.uid]; if (D.dlg) { delete D.dlg.votes[D.me.uid]; delete D.dlg.assign[D.me.uid]; if (D.dlg.surveys) delete D.dlg.surveys[D.me.uid]; if (D.dlg.checkins) delete D.dlg.checkins[D.me.uid]; for (const t of Object.values(D.dlg.opinions || {})) for (const id of Object.keys(t)) if (id.startsWith(`${D.me.uid}_`)) delete t[id]; } return api.signOut(); },
    async staffRole() { return staffRoleOf(D.staff[api.user.uid]); },
    async isStaff() { return ["admin", "staff"].includes(await api.staffRole()); },
    async getProfile() { return D.users[api.user.uid] || null; },
    watchOwnProfile(cb) {
      const uid = api.user.uid;
      const refresh = () => cb(D.users[uid] || null);
      listeners.add(refresh);
      Promise.resolve().then(() => { if (listeners.has(refresh)) refresh(); });
      return () => listeners.delete(refresh);
    },
    async createProfile(p) {
      const data = { ...p, no: makeNo(api.user.uid), email: api.user.email, consent: true, consentAt: Date.now(), createdAt: Date.now(), approvalStatus: "pending" };
      D.users[api.user.uid] ||= data;
      save();
      return D.users[api.user.uid];
    },
    async decideProfile(uid, status, { note = "", waitlist = false } = {}) {
      if (!["admin", "staff"].includes(staffRoleOf(D.staff[api.user.uid])) || !["pending", "hold"].includes(D.users[uid]?.approvalStatus)) return false;
      Object.assign(D.users[uid], { approvalStatus: status, approvedAt: Date.now(), approvedBy: api.user.uid, approvalNote: String(note).slice(0, 100) }, status === "approved" && waitlist ? { onsiteWaitlist: true } : {});
      save();
      return true;
    },
    approveProfile(uid) { return api.decideProfile(uid, "approved"); },
    async setOnsiteWaitlist(uid, waitlist) { D.users[uid].onsiteWaitlist = waitlist; save(); },
    async setParticipantMode(uid, mode) { Object.assign(D.users[uid], { mode, onsiteWaitlist: false }); save(); },
    watchOnsiteStats(cb) { return sub(() => cb(D.onsiteStats || null)); },
    async publishOnsiteStats(stat) { D.onsiteStats = { ...stat, at: Date.now() }; save(); },
    async updateProfile(p) { Object.assign(D.users[api.user.uid], p, { updatedAt: Date.now() }); save(); },
    watchMyAttendance(cb) { return sub(() => cb(Object.entries(D.attendance).filter(([, a]) => a.uid === api.user?.uid).map(([id, a]) => ({ id, ...a })))); },
    async checkInOnline(n, code) {
      const need = (D.onlineCodes || {})[n];
      if (need && need !== code) { const e = new Error("코드 불일치"); e.code = "permission-denied"; throw e; }
      D.attendance[`${n}_${api.user.uid}`] = { uid: api.user.uid, lecture: n, method: "online", at: Date.now() }; save();
    },
    async setOnlineCode(n, code) { D.onlineCodes = D.onlineCodes || {}; if (code) D.onlineCodes[n] = code; else delete D.onlineCodes[n]; save(); },
    watchOnlineCodes(cb) { return sub(() => cb({ ...(D.onlineCodes || {}) })); },
    async recordAttendance(uid, n, method) { const id = `${n}_${uid}`; if (D.attendance[id]) return { duplicate: true }; D.attendance[id] = { uid, lecture: n, method, at: Date.now(), by: api.user.uid }; save(); return { duplicate: false }; },
    async removeAttendance(uid, n) { delete D.attendance[`${n}_${uid}`]; save(); },
    watchAllAttendance(cb) { return sub(() => cb(Object.entries(D.attendance).map(([id, a]) => ({ id, ...a })))); },
    watchUsers(cb) { return sub(() => cb(Object.entries(D.users).map(([uid, u]) => ({ uid, ...u })))); },
    async getUser(uid) { return D.users[uid] ? { uid, ...D.users[uid] } : null; },
    async setMemberVerified(uid, v) { Object.assign(D.users[uid], { memberVerified: v, verifiedBy: api.user.uid, verifiedAt: Date.now() }); save(); },
    async getDeepApp() { return D.deepApps[api.user.uid] || null; },
    async submitDeepApp(d) { D.deepApps[api.user.uid] = { ...d, uid: api.user.uid, status: "submitted", at: Date.now() }; save(); },
    async updateDeepApp(d) { Object.assign(D.deepApps[api.user.uid], d); save(); },
    watchDeepApps(cb) { return sub(() => cb(Object.entries(D.deepApps).map(([uid, a]) => ({ uid, ...a })))); },
    async setDeepStatus(uid, status) { D.deepApps[uid].status = status; save(); },
    watchMyDeepApp(cb) { return sub(() => cb(D.deepApps[api.user?.uid] || null)); },
    watchCourseSchedule(cb) {
      // 시연·체험: 기본 일정에 운영진이 앱에서 고친 일정(D.schedule)을 덮어씀
      return sub(() => cb({
        lectures: LECTURES.reduce((windows, lecture) => {
          windows[lecture.n] = { ...lectureWindow(lecture), ...((D.schedule || {})[lecture.n] || {}) };
          return windows;
        }, {}),
        deepDeadline: Date.parse(DEEP_APPLY_UNTIL + "T00:00:00+09:00") + 86_400_000
      }));
    },
    watchNotices({ staff, selected }, cb) { return sub(() => cb(D.notices.filter(n => staff || n.audience !== "deep" || selected).sort((a, b) => b.at - a.at))); },
    watchInboxReads(cb) { return sub(() => cb(D.reads?.[api.user?.uid] || [])); },
    async markInboxRead(key) {
      D.reads ||= {};
      const reads = D.reads[api.user.uid] ||= [];
      if (!reads.includes(key)) { reads.push(key); save(); }
    },
    async addNotice(n) { D.notices.push({ id: "n" + Date.now(), ...n, at: Date.now() }); save(); },
    async deleteNotice(id) { D.notices = D.notices.filter(n => n.id !== id); save(); },
    async askQuestion(text, requestId) {
      const id = `${api.user.uid}_${requestId}`;
      if (D.questions.some(q => q.id === id)) return;
      D.questions.push({ id, uid: api.user.uid, text, at: Date.now(), status: "open" });
      save();
    },
    watchMyQuestions(cb) { return sub(() => cb(D.questions.filter(q => q.uid === api.user?.uid).sort((a, b) => b.at - a.at))); },
    watchQuestions(cb) { return sub(() => cb([...D.questions].sort((a, b) => b.at - a.at))); },
    async answerQuestion(id, answer) {
      if (!D.staff[api.user.uid]) throw new Error("Only staff can answer");
      const q = D.questions.find(question => question.id === id);
      if (!q) throw new Error("Inquiry is no longer available");
      if (q.answer) return false;
      Object.assign(q, { answer, status: "answered", answeredAt: Date.now(), answeredBy: api.user.uid });
      save();
      return true;
    },
    watchScores(round, cb) { return sub(() => cb(Object.entries(D.scores).filter(([, s]) => s.round === round).map(([id, s]) => ({ id, ...s })))); },
    async saveScore(round, team, crit) { D.scores[`${round}_${team}_${api.user.uid}`] = { round, team, crit, judge: api.user.uid, at: Date.now() }; save(); },
    watchStaff(cb) { return sub(() => cb(Object.entries(D.staff).map(([id, s]) => ({ id, ...s })))); },
    async addStaff(uid, label, role = "staff") { D.staff[uid] = { label, role }; save(); },
    async setStaffRole(uid, role) { D.staff[uid].role = role; save(); },
    async removeStaff(uid) { delete D.staff[uid]; save(); },
    watchLectureLinks(cb) { return sub(() => cb({ ...(D.links || {}) })); },
    async setLectureLinks(n, { material = "", replay = "" }) { D.links = D.links || {}; if (!material && !replay) delete D.links[n]; else D.links[n] = { material, replay }; save(); },
    watchMySurveys(cb) { return sub(() => cb(Object.values(D.surveys || {}).filter(x => x.uid === api.user?.uid).map(x => x.lecture))); },
    async submitSurvey(n, a) { if (!D.attendance[`${n}_${api.user.uid}`]) { const e = new Error("출석 후 응답"); e.code = "permission-denied"; throw e; } D.surveys = D.surveys || {}; D.surveys[`${n}_${api.user.uid}`] = { uid: api.user.uid, lecture: n, a, at: Date.now() }; save(); },
    watchSurveys(cb) { return sub(() => cb(Object.values(D.surveys || {}).map(x => ({ lecture: x.lecture, a: x.a })))); },
    watchCerts(cb) { return sub(() => cb(Object.keys(D.certs || {}))); },
    async issueCerts(list) { D.certs = D.certs || {}; for (const c of list) D.certs[c.no] = { name: c.name, course: c.course, year: c.year, issuedAt: Date.now() }; save(); },
    async getCert(no) { return (D.certs || {})[no] || null; },
    watchDeepAssign(cb) { return sub(() => cb({ ...(D.assign || {}) })); },
    watchMyAssign(cb) { return sub(() => cb((D.assign || {})[api.user?.uid] || null)); },
    async setDeepAssign(list) { D.assign = D.assign || {}; for (const a of list) D.assign[a.uid] = { team: a.team, room: a.room }; save(); },
    watchRollcall(cb) { return sub(() => cb(Object.values(D.rollcall || {}))); },
    watchMyRollcall(cb) { return sub(() => cb(Object.values(D.rollcall || {}).filter(r => r.uid === api.user?.uid).map(r => r.slot))); },
    async rollcallCheck(slot, uid = api.user.uid) { D.rollcall = D.rollcall || {}; D.rollcall[`${slot}_${uid}`] = { uid, slot, at: Date.now(), method: uid === api.user.uid ? "self" : "staff" }; save(); },
    async rollcallUndo(slot, uid) { if (D.rollcall) delete D.rollcall[`${slot}_${uid}`]; save(); },
    watchJudgeInvites(cb) { return sub(() => cb(Object.entries(D.invites || {}).map(([code, v]) => ({ code, ...v })).sort((a, b) => b.at - a.at))); },
    async createJudgeInvite(label, days) { const code = inviteCode(); D.invites = D.invites || {}; D.invites[code] = { label, at: Date.now(), used: false, exp: Date.now() + days * 86_400_000 }; save(); return code; },
    async deleteJudgeInvite(code) { if (D.invites) delete D.invites[code]; save(); },
    async redeemJudgeInvite(code) {
      const d = (D.invites || {})[code];
      if (!d) throw Object.assign(new Error("Invite not found"), { code: "invite-not-found" });
      if (d.used || d.exp <= Date.now()) throw Object.assign(new Error("Invite used or expired"), { code: "invite-used" });
      Object.assign(d, { used: true, usedBy: api.user.uid, usedAt: Date.now() });
      D.staff[api.user.uid] = { label: d.label, role: "judge", invite: code }; save();
    },
    // 2.0.0 사회적 대화(시연·체험: 기기 안 저장)
    watchDialogue(cb) { return sub(() => cb({ phase: "setup", program: "3h", rehearsal: false, chosen: [], tally: {}, voters: 0, startAt: null, ...(dlg().state || {}) })); },
    async setDialogue(state) { dlg().state = { ...state, startAt: state.startAt === "now" ? Date.now() : state.startAt || null }; save(); },
    watchTopics(cb) { return sub(() => cb(Object.entries(dlg().topics).map(([id, t]) => ({ id, ...t })))); },
    async saveTopic(id, t) { dlg().topics[id || `t${Date.now().toString(36)}`] = { title: t.title, kind: t.kind, order: t.order, note: t.note || "" }; save(); },
    async deleteTopic(id) { delete dlg().topics[id]; save(); },
    watchMyVote(cb) { return sub(() => cb(dlg().votes[api.user?.uid] || null)); },
    async castVote(picks) {
      const g = dlg();
      if (g.state?.phase !== "voting" || g.votes[api.user.uid]) throw Object.assign(new Error("투표할 수 없음"), { code: "permission-denied" });
      g.votes[api.user.uid] = [...picks]; save();
    },
    watchVotes(cb) { return sub(() => cb(Object.entries(dlg().votes).map(([uid, picks]) => ({ uid, picks })))); },
    watchTables(cb) { return sub(() => cb([...dlg().tables].sort((a, b) => a.n - b.n))); },
    watchMyTable(cb) { return sub(() => cb(dlg().assign[api.user?.uid] || null)); },
    watchTableAssign(cb) { return sub(() => cb({ ...dlg().assign })); },
    async saveTables(tables, assign) { Object.assign(dlg(), { tables: tables.map(t => ({ n: t.n, topicId: t.topicId, facilitator: t.facilitator || "", scribe: t.scribe || "" })), assign: { ...assign } }); save(); },
    watchNote(n, cb) { return sub(() => cb(dlg().notes[n] || { text: "", at: 0 })); },
    async saveNote(n, text) { dlg().notes[n] = { text, at: Date.now() }; save(); },
    watchSummary(id, cb) { return sub(() => cb(dlg().sums[id] ? { id: String(id), ...dlg().sums[id] } : null)); },
    watchSummaries(cb) { return sub(() => cb(Object.entries(dlg().sums).map(([id, x]) => ({ id, ...x })))); },
    watchPublishedSummaries(cb) { return sub(() => cb(Object.entries(dlg().sums).filter(([, x]) => x.status === "published").map(([id, x]) => ({ id, ...x })))); },
    async saveSummary(id, text, { source = "manual", model = "", flags = [] } = {}) { dlg().sums[id] = { text, status: "draft", source, model, flags, at: Date.now(), by: api.user.uid, checkedBy: "", publishedBy: "" }; save(); },
    async checkSummary(id) { Object.assign(dlg().sums[id], { status: "checked", checkedBy: api.user.uid }); save(); },
    async publishSummary(id) {
      const x = dlg().sums[id];
      if (x.status !== "checked" || x.checkedBy === api.user.uid) throw Object.assign(new Error("확인한 사람과 공개하는 사람은 달라야 함"), { code: "permission-denied" });
      Object.assign(x, { status: "published", publishedBy: api.user.uid }); save();
    },
    watchOpinions(n, cb) { return sub(() => cb(Object.entries((dlg().opinions || {})[n] || {}).map(([id, x]) => ({ id, ...x })).sort((a, b) => a.at - b.at))); },
    watchMyOpinions(n, cb) { return sub(() => cb(Object.entries((dlg().opinions || {})[n] || {}).filter(([id]) => id.startsWith(`${api.user?.uid}_`)).map(([id, x]) => ({ k: Number(id.split("_").pop()), text: x.text })))); },
    async sendOpinion(n, k, text) {
      const g = dlg(), id = `${api.user.uid}_${k}`;
      g.opinions = g.opinions || {}; g.opinions[n] = g.opinions[n] || {};
      if (!["discussion", "done"].includes(g.state?.phase) || g.assign[api.user.uid] !== n || g.opinions[n][id] || k < 1 || k > 3) throw Object.assign(new Error("보낼 수 없음"), { code: "permission-denied" });
      g.opinions[n][id] = { text, at: Date.now() }; save();
    },
    watchMyDlgSurvey(cb) { return sub(() => cb(!!(dlg().surveys || {})[api.user?.uid])); },
    async submitDlgSurvey(a) {
      const g = dlg(); g.surveys = g.surveys || {};
      if (g.state?.phase !== "done" || g.surveys[api.user.uid]) throw Object.assign(new Error("응답할 수 없음"), { code: "permission-denied" });
      g.surveys[api.user.uid] = { a: [...a], at: Date.now() }; save();
    },
    watchDlgSurveys(cb) { return sub(() => cb(Object.values(dlg().surveys || {}).map(x => ({ a: x.a })))); },
    watchCheckinCode(cb) { return sub(() => cb(dlg().checkinCode || "")); },
    async setCheckinCode(code) { dlg().checkinCode = code || ""; save(); },
    watchCheckins(cb) { return sub(() => cb(Object.keys(dlg().checkins || {}))); },
    watchMyCheckin(cb) { return sub(() => cb(!!(dlg().checkins || {})[api.user?.uid])); },
    async checkIn(code) {
      const g = dlg();
      if (!g.checkinCode || code !== g.checkinCode || !["setup", "voting", "closed"].includes(g.state?.phase)) throw Object.assign(new Error("입장 코드가 맞지 않음"), { code: "permission-denied" });
      g.checkins = { ...(g.checkins || {}), [api.user.uid]: Date.now() }; save();
    },
    async resetDialogue() { const g = dlg(); Object.assign(g, { state: { phase: "setup", program: g.state?.program || "3h", rehearsal: g.state?.rehearsal === true }, votes: {}, tables: [], assign: {}, notes: {}, sums: {}, opinions: {}, surveys: {}, checkins: {}, checkinCode: "" }); save(); },
    watchPurgeLog(cb) { return sub(() => cb([...(D.purgeLog || [])])); },
    watchAuditLog(cb) { return sub(() => cb([...(D.audit || [])].reverse().slice(0, 100))); },
    async saveLectureSchedule(n, { start, end, title = "", place = "" }) { D.schedule = { ...(D.schedule || {}), [n]: { start, end, opensAt: start - 30 * 60_000, closesAt: end + 60 * 60_000, title, place } }; save(); },
    watchLecturers(cb) { return sub(() => cb({ ...(D.lecturers || {}) })); },
    async saveLecturer(n, { name, bio = "", photo = "" }) { D.lecturers = { ...(D.lecturers || {}) }; if (name) D.lecturers[n] = { name, bio, photo }; else delete D.lecturers[n]; save(); },
    watchScheduled(cb) { return sub(() => cb(Object.entries(D.scheduled || {}).map(([id, x]) => ({ id, ...x })).sort((a, b) => a.publishAt - b.publishAt))); },
    async addScheduledNotice({ id, title, body, publishAt, kind = "" }) { D.scheduled = { ...(D.scheduled || {}), [id || `s${Date.now().toString(36)}`]: { title, body, audience: "all", publishAt, kind, by: api.user.uid } }; save(); },
    async deleteScheduled(id) { if (D.scheduled) delete D.scheduled[id]; save(); },
    async publishScheduled(id) { const x = (D.scheduled || {})[id]; if (!x) return false; D.notices.unshift({ id: `sched_${id}`, title: x.title, body: x.body, audience: "all", at: Date.now() }); delete D.scheduled[id]; save(); return true; },
    watchPushState(cb) { return sub(() => cb(0)); },
    async pushSupport() { return "none"; },
    async pushEnabled() { return ""; },
    async enablePush() { throw Object.assign(new Error("push unsupported"), { code: "unsupported" }); },
    async disablePush() {},
    watchErrors(cb) { return sub(() => cb([...(D.errors || [])].reverse().slice(0, 50))); },
    async logError(msg, where = "") { if (!api.user) return; D.errors = [...(D.errors || []), { msg: scrubError(msg), where, ver: VERSION, at: Date.now(), by: api.user.uid }].slice(-50); save(); },
    async exportAll() { const data = JSON.parse(JSON.stringify(D)); return { v: 1, app: VERSION, at: new Date().toISOString(), demo: true, counts: fromPairs(Object.entries(data).map(([k, v]) => [k, v && typeof v === "object" ? Object.keys(v).length : 1])), data }; },
    async purgeAll(until) {
      const keep = new Set(Object.keys(D.staff));
      const counts = { users: Object.keys(D.users).filter(u => !keep.has(u)).length, attendance: Object.keys(D.attendance).length, questions: D.questions.length, deepApps: Object.keys(D.deepApps).length, surveys: Object.keys(D.surveys || {}).length, certs: Object.keys(D.certs || {}).length, rollcall: Object.keys(D.rollcall || {}).length };
      for (const u of Object.keys(D.users)) if (!keep.has(u)) delete D.users[u];
      Object.assign(D, { attendance: {}, questions: [], deepApps: {}, surveys: {}, certs: {}, links: {}, onlineCodes: {}, reads: {}, assign: {}, rollcall: {}, invites: {} });
      if (D.dlg) Object.assign(D.dlg, { votes: {}, tables: [], assign: {}, notes: {}, sums: {}, opinions: {}, surveys: {}, checkins: {}, checkinCode: "" });
      D.purgeLog = [{ at: Date.now(), by: api.user.uid, counts, until }, ...(D.purgeLog || [])]; save();
      return counts;
    }
  };
  return api;
}

export async function createBackend() {
  const { default: settings } = await import("../vendor/runtime.js").catch(() => ({ default: { mode: "locked" } }));
  if (settings.mode === "production" && settings.firebase?.projectId === "kdypoho"
      && settings.firebase.appId === "1:701264486422:web:a6a02a8e45d5a610fb5537") {
    return firebaseBackend(settings);
  }
  if (settings.mode === "staging" && settings.firebase?.projectId && settings.firebase.projectId !== "kdypoho") {
    return firebaseBackend(settings);
  }
  if (settings.mode === "demo") return demoBackend({ seeded: true });
  if (settings.mode === "development") {
    const query = new URLSearchParams(location.search);
    // 개발용 빌드에서만: 보류 중인 심화과정 화면(FEATURES.deep)을 켜 볼 수 있다. 자동 시험이 그 화면의 배치를 계속 확인하는 데 쓴다.
    // 운영·시험 운영·시연 빌드는 이 줄에 오지 않는다(주소로 켤 수 없다).
    if (query.get("deep") === "1") FEATURES.deep = true;
    const target = query.get("emulator");
    if (["localhost", "127.0.0.1", "10.0.2.2"].includes(target)) {
      return firebaseBackend({
        mode: "development", firebase: { projectId: settings.emulatorProject, apiKey: "demo-api-key" }
      }, target);
    }
    if (query.get("demo") === "1") return demoBackend();
    if (query.get("demo") === "seed") return demoBackend({ seeded: true });
  }
  throw unavailable();
}
