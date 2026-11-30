import { after, before, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { assertFails, assertSucceeds, initializeTestEnvironment } from '@firebase/rules-unit-testing';
import {
  Timestamp, collection, deleteDoc, deleteField, doc, getDoc, getDocs, query,
  runTransaction, serverTimestamp, setDoc, updateDoc, where, writeBatch
} from 'firebase/firestore';

import { keepFirstAnswer } from '../www/js/backend.js';

const projectId = 'demo-hanbando-school';
let env;
const db = uid => env.authenticatedContext(uid).firestore();
const fromNow = minutes => Timestamp.fromMillis(Date.now() + minutes * 60_000);
const inquiryId = 'alice_' + '0'.repeat(32);

async function fixture(callback) {
  await env.withSecurityRulesDisabled(async context => callback(context.firestore()));
}

before(async () => {
  env = await initializeTestEnvironment({
    projectId,
    firestore: { rules: await readFile(new URL('../firestore.rules', import.meta.url), 'utf8') }
  });
});
after(async () => env?.cleanup());
beforeEach(async () => {
  await env.clearFirestore();
  await fixture(async admin => {
    const batch = writeBatch(admin);
    for (const uid of ['alice', 'bob']) batch.set(doc(admin, 'users', uid), { name: '가상 참가자', consent: true });
    for (const uid of ['operator-one', 'operator-two']) batch.set(doc(admin, 'staff', uid), { label: '가상 운영진' });
    for (const [n, opens, closes] of [[1, -30, 30], [2, 2, 60], [3, -60, -2]]) {
      batch.set(doc(admin, 'courseSchedule', String(n)), { opensAt: fromNow(opens), closesAt: fromNow(closes) });
    }
    batch.set(doc(admin, 'courseSchedule', 'deep'), { closesAt: fromNow(30) });
    await batch.commit();
  });
});

const attend = (store, uid, lecture, method = 'online', by) => setDoc(doc(store, 'attendance', lecture + '_' + uid), {
  uid, lecture, method, at: serverTimestamp(), ...(by ? { by } : {})
});

test('새 가입은 운영진이 한 번 승인할 때까지 과정 데이터에 접근할 수 없다', async () => {
  const uid = 'new-applicant', applicant = db(uid), staff = db('operator-one');
  const profile = doc(applicant, 'users', uid);
  const ownQuestion = doc(applicant, 'questions', uid + '_' + '1'.repeat(32));
  const inquiry = { uid, text: '승인 확인 문의', status: 'open', at: serverTimestamp() };
  const approve = (store, by) => updateDoc(doc(store, 'users', uid), {
    approvalStatus: 'approved', approvedBy: by, approvedAt: serverTimestamp()
  });

  await assertFails(getDoc(doc(applicant, 'courseSchedule', '1')));
  await assertFails(setDoc(profile, { name: '가상 신규 참가자', consent: true }));
  await assertFails(setDoc(profile, { name: '가상 신규 참가자', consent: true, approvalStatus: 'approved' }));
  // 수강번호는 계정 ID에서 정해진 값만, 허용 목록 밖의 항목과 동의 없는 연락처는 거부
  await assertFails(setDoc(profile, { name: '가상 신규 참가자', consent: true, approvalStatus: 'pending', no: 'BS27-ALICE1' }));
  await assertFails(setDoc(profile, { name: '가상 신규 참가자', consent: true, approvalStatus: 'pending', role: 'admin' }));
  await assertFails(setDoc(profile, { name: '가상 신규 참가자', consent: true, approvalStatus: 'pending', optionalConsent: false, phone: '010-0000-0000' }));
  await assertSucceeds(setDoc(profile, { name: '가상 신규 참가자', consent: true, approvalStatus: 'pending', no: 'BS27-' + uid.slice(0, 6).toUpperCase() }));
  await assertFails(updateDoc(profile, { name: '' }));
  assert.equal((await getDoc(profile)).data().approvalStatus, 'pending');
  await assertFails(approve(applicant, uid));
  await assertFails(deleteDoc(doc(applicant, 'staff', uid)));
  await assertFails(setDoc(doc(applicant, 'staff', uid), { label: '가상 운영진' }));
  await assertFails(setDoc(doc(staff, 'staff', uid), { label: '가입 승인 전' }));
  await assertFails(getDocs(collection(applicant, 'notices')));
  await assertFails(getDoc(doc(applicant, 'deepApps', uid)));
  await assertFails(setDoc(ownQuestion, inquiry));
  await assertFails(attend(applicant, uid, 1));
  await assertFails(attend(staff, uid, 1, 'manual', 'operator-one'));
  await assertFails(approve(staff, 'operator-two'));
  await assertSucceeds(approve(staff, 'operator-one'));
  await assertFails(approve(db('operator-two'), 'operator-two'));
  const approved = (await getDoc(profile)).data();
  assert.equal(approved.approvalStatus, 'approved');
  assert.equal(approved.approvedBy, 'operator-one');
  await assertSucceeds(getDoc(doc(applicant, 'courseSchedule', '1')));
  await assertSucceeds(setDoc(ownQuestion, inquiry));
  await assertSucceeds(attend(applicant, uid, 1));
});

test('출석은 서버 시각과 회차를 검사하고 본인과 운영진에게만 보여준다', async () => {
  const alice = db('alice'), bob = db('bob');
  await assertFails(attend(alice, 'alice', 2));
  await assertFails(attend(alice, 'alice', 3));
  await assertFails(attend(alice, 'alice', 6));
  await assertFails(attend(bob, 'alice', 1));
  await assertFails(setDoc(doc(alice, 'attendance', '1_alice'), {
    uid: 'alice', lecture: 1, method: 'online', at: fromNow(-2)
  }));
  await assertSucceeds(attend(alice, 'alice', 1));
  await assertFails(getDoc(doc(bob, 'attendance', '1_alice')));
  await assertFails(getDocs(collection(alice, 'attendance')));
  const own = query(collection(alice, 'attendance'), where('uid', '==', 'alice'));
  assert.equal((await assertSucceeds(getDocs(own))).size, 1);
  await assertFails(setDoc(doc(alice, 'courseSchedule', '1'), { opensAt: fromNow(-60), closesAt: fromNow(90) }));
});

test('운영진이 켠 온라인 확인 코드는 참가자가 읽을 수 없고, 맞는 코드가 있어야 온라인 출석이 된다', async () => {
  const alice = db('alice'), bob = db('bob'), staff = db('operator-one');
  const code = store => doc(store, 'onlineCodes', '1');
  const withCode = (store, uid, c) => setDoc(doc(store, 'attendance', '1_' + uid), { uid, lecture: 1, method: 'online', at: serverTimestamp(), code: c });
  await assertFails(setDoc(code(alice), { code: '1234', at: serverTimestamp(), by: 'alice' }));
  await assertFails(setDoc(code(staff), { code: '12a4', at: serverTimestamp(), by: 'operator-one' }));
  await assertFails(setDoc(doc(staff, 'onlineCodes', '9'), { code: '1234', at: serverTimestamp(), by: 'operator-one' }));
  await assertSucceeds(setDoc(code(staff), { code: '4821', at: serverTimestamp(), by: 'operator-one' }));
  await assertFails(getDoc(code(alice)));
  await assertSucceeds(getDoc(code(staff)));
  await assertFails(attend(alice, 'alice', 1));
  await assertFails(withCode(alice, 'alice', '0000'));
  await assertSucceeds(withCode(alice, 'alice', '4821'));
  await assertSucceeds(deleteDoc(code(staff)));
  await assertSucceeds(attend(bob, 'bob', 1));
});

test('강의 자료 링크는 운영진만 https 주소로 등록하고 승인된 참가자가 본다', async () => {
  const alice = db('alice'), staff = db('operator-one');
  const link = (store, data) => setDoc(doc(store, 'lectureLinks', '1'), { at: serverTimestamp(), by: 'operator-one', ...data });
  await assertFails(setDoc(doc(alice, 'lectureLinks', '1'), { material: 'https://example.org/a', replay: '', at: serverTimestamp(), by: 'alice' }));
  await assertFails(link(staff, { material: 'http://example.org/a', replay: '' }));
  await assertFails(link(staff, { material: 'javascript:alert(1)', replay: '' }));
  await assertFails(setDoc(doc(staff, 'lectureLinks', '7'), { material: '', replay: '', at: serverTimestamp(), by: 'operator-one' }));
  await assertSucceeds(link(staff, { material: 'https://example.org/a', replay: 'https://example.org/r' }));
  assert.equal((await assertSucceeds(getDoc(doc(alice, 'lectureLinks', '1')))).data().replay, 'https://example.org/r');
  await assertFails(getDoc(doc(db('stranger'), 'lectureLinks', '1')));
});

test('만족도 조사는 출석한 강의에 본인이 한 번만 내고 운영진만 모아 본다', async () => {
  const alice = db('alice'), bob = db('bob'), staff = db('operator-one');
  const answer = (store, uid, n, a = [5, 4, 3, 4, 5]) => setDoc(doc(store, 'surveys', n + '_' + uid), { uid, lecture: n, a, at: serverTimestamp() });
  await assertFails(answer(alice, 'alice', 1));
  await assertSucceeds(attend(alice, 'alice', 1));
  await assertFails(answer(alice, 'alice', 1, [5, 4, 3, 4]));
  await assertFails(answer(alice, 'alice', 1, [6, 4, 3, 4, 5]));
  await assertFails(answer(bob, 'alice', 1));
  await assertSucceeds(answer(alice, 'alice', 1));
  await assertFails(answer(alice, 'alice', 1, [1, 1, 1, 1, 1]));
  await assertFails(getDoc(doc(bob, 'surveys', '1_alice')));
  await assertFails(getDocs(collection(alice, 'surveys')));
  assert.equal((await assertSucceeds(getDocs(query(collection(alice, 'surveys'), where('uid', '==', 'alice'))))).size, 1);
  assert.equal((await assertSucceeds(getDocs(collection(staff, 'surveys')))).size, 1);
});

test('수료증 발급 대장은 번호로 누구나 한 건만 확인하고 운영진만 등록한다', async () => {
  const staff = db('operator-one'), alice = db('alice'), guest = env.unauthenticatedContext().firestore();
  const cert = (store, no, by = 'operator-one') => setDoc(doc(store, 'certs', no), { name: '김*늘', course: '기본과정 (5강)', year: 2027, issuedAt: serverTimestamp(), by });
  await assertFails(cert(alice, 'BS27-ALICE1', 'alice'));
  await assertFails(cert(staff, 'bad-number'));
  await assertSucceeds(cert(staff, 'BS27-ALICE1'));
  assert.equal((await assertSucceeds(getDoc(doc(guest, 'certs', 'BS27-ALICE1')))).data().name, '김*늘');
  await assertSucceeds(getDoc(doc(guest, 'certs', 'BS27-NONE00')));
  await assertFails(getDocs(collection(guest, 'certs')));
  await assertFails(getDocs(collection(alice, 'certs')));
});

test('파기 기록은 관리자만 남기고 운영진만 본다', async () => {
  await fixture(admin => setDoc(doc(admin, 'staff', 'operator-staff'), { label: '가상 운영진', role: 'staff' }));
  const log = (store, by) => setDoc(doc(collection(store, 'purgeLog')), { at: serverTimestamp(), by, counts: { users: 1 }, until: '2028-08-15' });
  await assertFails(log(db('alice'), 'alice'));
  await assertFails(log(db('operator-staff'), 'operator-staff'));
  await assertSucceeds(log(db('operator-one'), 'operator-one'));
  await assertSucceeds(getDocs(collection(db('operator-staff'), 'purgeLog')));
  await assertFails(getDocs(collection(db('alice'), 'purgeLog')));
});

test('두 기기와 운영진이 같은 출석을 처리해도 회차 문서는 하나만 남는다', async () => {
  const clients = [['alice', 'online'], ['alice', 'online'], ['operator-one', 'qr']];
  const results = await Promise.all(clients.map(([account, method]) => {
    const store = db(account), ref = doc(store, 'attendance', '1_alice');
    return runTransaction(store, async transaction => {
      if ((await transaction.get(ref)).exists()) return 'existing';
      transaction.set(ref, {
        uid: 'alice', lecture: 1, method, at: serverTimestamp(),
        ...(method === 'qr' ? { by: account } : {})
      });
      return 'created';
    });
  }));
  assert.deepEqual(results.sort(), ['created', 'existing', 'existing']);
});

test('문의 재전송은 같은 문서를 사용하고 답변 동시 저장은 첫 운영진만 성공한다', async () => {
  const alice = db('alice'), inquiry = doc(alice, 'questions', inquiryId);
  const send = () => runTransaction(alice, async transaction => {
    if (!(await transaction.get(inquiry)).exists()) {
      transaction.set(inquiry, { uid: 'alice', text: '가상 문의', status: 'open', at: serverTimestamp() });
      return true;
    }
    return false;
  });
  assert.ok(await send());
  assert.equal(await send(), false);
  await assertFails(getDoc(doc(db('bob'), 'questions', inquiryId)));
  await assertFails(getDoc(doc(db('bob'), 'questions', 'alice_' + '1'.repeat(32))));
  await assertFails(getDocs(collection(alice, 'questions')));
  const own = query(collection(alice, 'questions'), where('uid', '==', 'alice'));
  assert.equal((await assertSucceeds(getDocs(own))).size, 1);
  const answers = await Promise.all(['operator-one', 'operator-two'].map(uid => {
    const staff = db(uid), ref = doc(staff, 'questions', inquiryId);
    return keepFirstAnswer(() => runTransaction(staff, async transaction => {
      if ((await transaction.get(ref)).data().answer) return null;
      transaction.update(ref, { answer: uid, answeredAt: serverTimestamp(), answeredBy: uid, status: 'answered' });
      return uid;
    }), () => getDoc(ref));
  }));
  const [winner] = answers.filter(Boolean);
  assert.equal(answers.filter(Boolean).length, 1);
  assert.equal((await getDoc(inquiry)).data().answer, winner);
});

test('이전 앱은 전체 공지를 조회하고 심화 공지는 선발자와 운영진만 읽는다', async () => {
  await fixture(async admin => {
    await setDoc(doc(admin, 'notices', 'legacy'), { title: '가상 기존 공지' });
    await setDoc(doc(admin, 'deepApps', 'alice'), { uid: 'alice', status: 'selected', seat: 1 });
  });
  const alice = db('alice'), bob = db('bob'), staff = db('operator-one');
  await assertSucceeds(setDoc(doc(staff, 'notices', 'public'), { audience: 'all' }));
  await assertSucceeds(setDoc(doc(staff, 'deepNotices', 'private'), { audience: 'deep' }));
  await assertFails(setDoc(doc(staff, 'notices', 'misrouted-private'), { audience: 'deep' }));
  await assertFails(setDoc(doc(staff, 'deepNotices', 'misrouted-public'), { audience: 'all' }));
  await assertFails(setDoc(doc(bob, 'notices', 'public'), { audience: 'all' }));
  const guest = env.unauthenticatedContext().firestore();
  await assertFails(getDocs(collection(guest, 'notices')));
  await assertFails(getDocs(collection(guest, 'deepNotices')));
  const publicNotices = collection(bob, 'notices');
  assert.deepEqual((await assertSucceeds(getDocs(publicNotices))).docs.map(item => item.id).sort(), ['legacy', 'public']);
  const privateNotices = store => collection(store, 'deepNotices');
  assert.equal((await assertSucceeds(getDocs(privateNotices(alice)))).size, 1);
  assert.equal((await assertSucceeds(getDocs(privateNotices(staff)))).size, 1);
  await assertFails(getDocs(privateNotices(bob)));
  await assertFails(getDoc(doc(bob, 'deepNotices', 'private')));
  const marker = store => doc(store, 'users', 'alice', 'inboxReads', 'd_private');
  await assertSucceeds(setDoc(marker(alice), { at: serverTimestamp() }));
  assert.equal((await assertSucceeds(getDoc(marker(db('alice'))))).exists(), true);
  await assertFails(getDoc(marker(bob)));
  await assertFails(deleteDoc(marker(bob)));
  await assertSucceeds(deleteDoc(marker(alice)));
});

test('50번째 좌석 경쟁에서 한 명만 선발되고 취소와 탈퇴는 같은 작업에서 좌석을 해제한다', async () => {
  await fixture(async admin => {
    const batch = writeBatch(admin);
    for (let n = 1; n < 50; n++) batch.set(doc(admin, 'deepSeats', String(n)), { uid: 'dummy-' + n, seat: n });
    for (const uid of ['alice', 'bob']) batch.set(doc(admin, 'deepApps', uid), { uid, status: 'submitted' });
    await batch.commit();
  });
  const selectLast = (staff, uid) => runTransaction(staff, async transaction => {
    const seat = doc(staff, 'deepSeats', '50');
    if ((await transaction.get(seat)).exists()) return false;
    transaction.set(seat, { uid, seat: 50 });
    transaction.update(doc(staff, 'deepApps', uid), { status: 'selected', seat: 50, decidedAt: serverTimestamp() });
    return true;
  });
  const staff = db('operator-one');
  const results = await Promise.all([selectLast(staff, 'alice'), selectLast(db('operator-two'), 'bob')]);
  assert.equal(results.filter(Boolean).length, 1);
  const [winner, other] = results[0] ? ['alice', 'bob'] : ['bob', 'alice'];
  await assertFails(deleteDoc(doc(db(winner), 'deepApps', winner)));
  await assertFails(deleteDoc(doc(staff, 'deepSeats', '50')));
  const cancel = writeBatch(staff);
  cancel.update(doc(staff, 'deepApps', winner), { status: 'rejected', seat: deleteField(), decidedAt: serverTimestamp() });
  cancel.delete(doc(staff, 'deepSeats', '50'));
  await assertSucceeds(cancel.commit());
  assert.ok(await selectLast(staff, other));
  const participant = db(other), withdraw = writeBatch(participant);
  withdraw.delete(doc(participant, 'deepApps', other));
  withdraw.delete(doc(participant, 'deepSeats', '50'));
  await assertSucceeds(withdraw.commit());
  assert.equal((await getDoc(doc(staff, 'deepSeats', '50'))).exists(), false);
});

test('심화 팀·방 배정은 운영진이 선발자에게만 하고 참가자는 본인 것만 본다', async () => {
  await fixture(async admin => {
    await setDoc(doc(admin, 'deepApps', 'alice'), { uid: 'alice', status: 'selected', seat: 1 });
    await setDoc(doc(admin, 'deepApps', 'bob'), { uid: 'bob', status: 'submitted' });
  });
  const staff = db('operator-one'), alice = db('alice'), bob = db('bob');
  const assign = (store, uid, extra = {}) => setDoc(doc(store, 'deepAssign', uid), { team: 2, room: '701호', at: serverTimestamp(), by: 'operator-one', ...extra });
  await assertSucceeds(assign(staff, 'alice'));
  await assertFails(assign(staff, 'bob'));
  await assertFails(assign(staff, 'alice', { team: 10 }));
  await assertFails(assign(staff, 'alice', { room: 'x'.repeat(21) }));
  await assertFails(assign(alice, 'alice', { by: 'alice' }));
  assert.equal((await assertSucceeds(getDoc(doc(alice, 'deepAssign', 'alice')))).data().room, '701호');
  await assertFails(getDoc(doc(bob, 'deepAssign', 'alice')));
  await assertFails(getDocs(collection(alice, 'deepAssign')));
  await assertSucceeds(getDocs(collection(staff, 'deepAssign')));
  await assertSucceeds(deleteDoc(doc(alice, 'deepAssign', 'alice')));
});

test('안전 점호는 선발자가 본인만 응답하고 운영진은 다른 선발자를 확인한다', async () => {
  await fixture(async admin => {
    await setDoc(doc(admin, 'deepApps', 'alice'), { uid: 'alice', status: 'selected', seat: 1 });
    await setDoc(doc(admin, 'deepApps', 'bob'), { uid: 'bob', status: 'waitlist' });
  });
  const staff = db('operator-one'), alice = db('alice'), bob = db('bob');
  const self = (store, uid, slot = 'd1a') => setDoc(doc(store, 'rollcall', slot + '_' + uid), { uid, slot, at: serverTimestamp(), method: 'self' });
  await assertSucceeds(self(alice, 'alice'));
  await assertFails(self(bob, 'bob'));
  await assertFails(self(bob, 'alice', 'd1n'));
  await assertFails(self(alice, 'alice', 'd9a'));
  await assertFails(setDoc(doc(alice, 'rollcall', 'd2a_alice'), { uid: 'alice', slot: 'd2a', at: serverTimestamp(), method: 'staff', by: 'alice' }));
  await assertSucceeds(setDoc(doc(staff, 'rollcall', 'd2a_alice'), { uid: 'alice', slot: 'd2a', at: serverTimestamp(), method: 'staff', by: 'operator-one' }));
  await assertFails(setDoc(doc(staff, 'rollcall', 'd2a_bob'), { uid: 'bob', slot: 'd2a', at: serverTimestamp(), method: 'staff', by: 'operator-one' }));
  assert.equal((await assertSucceeds(getDocs(query(collection(alice, 'rollcall'), where('uid', '==', 'alice'))))).size, 2);
  await assertFails(getDocs(collection(alice, 'rollcall')));
  await assertFails(getDoc(doc(bob, 'rollcall', 'd1a_alice')));
  await assertSucceeds(getDocs(collection(staff, 'rollcall')));
  await assertFails(deleteDoc(doc(bob, 'rollcall', 'd1a_alice')));
  await assertSucceeds(deleteDoc(doc(staff, 'rollcall', 'd1a_alice')));
});

test('외부 심사위원 초대 코드는 관리자가 만들고 한 번만 심사위원 등록에 쓰인다', async () => {
  await fixture(async admin => {
    await setDoc(doc(admin, 'staff', 'plain-staff'), { label: '가상 운영진', role: 'staff' });
    await setDoc(doc(admin, 'judgeInvites', 'OLDCODE2'), { label: '지난 코드', at: Timestamp.now(), by: 'operator-one', used: false, exp: fromNow(-1) });
  });
  const admin = db('operator-one'), code = 'ABCD2345';
  const invite = (store, extra = {}) => setDoc(doc(store, 'judgeInvites', code), { label: '외부 심사위원 1', at: serverTimestamp(), by: 'operator-one', used: false, exp: fromNow(60 * 24 * 14), ...extra });
  await assertFails(setDoc(doc(db('plain-staff'), 'judgeInvites', code), { label: 'x', at: serverTimestamp(), by: 'plain-staff', used: false, exp: fromNow(60) }));
  await assertFails(invite(admin, { exp: fromNow(60 * 24 * 40) }));
  await assertFails(setDoc(doc(admin, 'judgeInvites', 'abcd0001'), { label: 'x', at: serverTimestamp(), by: 'operator-one', used: false, exp: fromNow(60) }));
  await assertSucceeds(invite(admin));
  await assertFails(getDocs(collection(db('judge-a'), 'judgeInvites')));
  const redeem = (uid, c = code, label = '외부 심사위원 1', role = 'judge') => {
    const store = db(uid), b = writeBatch(store);
    b.update(doc(store, 'judgeInvites', c), { used: true, usedBy: uid, usedAt: serverTimestamp() });
    b.set(doc(store, 'staff', uid), { label, role, invite: c, at: serverTimestamp() });
    return b.commit();
  };
  await assertFails(redeem('judge-a', code, '외부 심사위원 1', 'admin'));
  await assertFails(redeem('judge-a', code, '다른 이름'));
  await assertFails(setDoc(doc(db('judge-a'), 'staff', 'judge-a'), { label: '외부 심사위원 1', role: 'judge', invite: code, at: serverTimestamp() }));
  await assertSucceeds(redeem('judge-a'));
  assert.equal((await getDoc(doc(db('judge-a'), 'staff', 'judge-a'))).data().role, 'judge');
  await assertFails(redeem('judge-b'));
  await assertFails(redeem('judge-c', 'OLDCODE2', '지난 코드'));
  await assertFails(getDocs(collection(db('judge-a'), 'users')));
  await assertSucceeds(getDocs(collection(admin, 'judgeInvites')));
  await assertSucceeds(deleteDoc(doc(admin, 'judgeInvites', code)));
});
