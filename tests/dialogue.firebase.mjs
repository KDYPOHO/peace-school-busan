import { after, before, beforeEach, test } from 'node:test';
import { readFile } from 'node:fs/promises';
import { assertFails, assertSucceeds, initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { collection, deleteDoc, doc, getDoc, getDocs, query, serverTimestamp, setDoc, updateDoc, where, writeBatch } from 'firebase/firestore';

// 2.0.0 사회적 대화: 승인·인증 자문위원만 투표(1인 1회, 3개), 테이블 진행자·서기만 메모,
// 정리문은 진행자 확인 + 다른 운영진 공개 뒤에만 모두에게 보임
const projectId = 'demo-hanbando-school';
let env;
const db = uid => env.authenticatedContext(uid).firestore();
const fixture = callback => env.withSecurityRulesDisabled(async context => callback(context.firestore()));
const member = { name: '가상 자문위원', consent: true, approvalStatus: 'approved', memberType: '자문위원', memberVerified: 'verified' };
const stamp = uid => ({ at: serverTimestamp(), by: uid });
const setPhase = phase => fixture(admin => setDoc(doc(admin, 'dialogue', 'state'), { phase }));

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
    batch.set(doc(admin, 'staff', 'chief'), { label: '관리자', role: 'admin' });
    batch.set(doc(admin, 'staff', 'operator'), { label: '운영진', role: 'staff' });
    batch.set(doc(admin, 'staff', 'judge'), { label: '심사위원', role: 'judge' });
    for (const uid of ['m1', 'm2', 'fac', 'scr']) batch.set(doc(admin, 'users', uid), member);
    batch.set(doc(admin, 'users', 'unverified'), { ...member, memberVerified: 'pending' });
    batch.set(doc(admin, 'users', 'youth'), { ...member, memberType: '일반 청년', memberVerified: '' });
    batch.set(doc(admin, 'users', 'waiting'), { ...member, approvalStatus: 'pending' });
    for (const [id, kind, order] of [['f1', 'fixed', 1], ['f2', 'fixed', 2], ['f3', 'fixed', 3], ['c1', 'choice', 1], ['c2', 'choice', 2], ['c3', 'choice', 3], ['c4', 'choice', 4], ['c5', 'choice', 5]]) {
      batch.set(doc(admin, 'topics', id), { title: `주제 ${id}`, kind, order, at: new Date(), by: 'chief' });
    }
    batch.set(doc(admin, 'dialogue', 'state'), { phase: 'setup' });
    await batch.commit();
  });
});

test('주제와 진행 상태는 운영진만 쓰고, 승인·인증 자문위원만 읽음', async () => {
  const op = db('operator');
  await assertSucceeds(setDoc(doc(op, 'topics', 'c6'), { title: '새 선택 주제', kind: 'choice', order: 6, note: '', ...stamp('operator') }));
  await assertFails(setDoc(doc(op, 'topics', 'c7'), { title: '', kind: 'choice', order: 7, ...stamp('operator') }));
  await assertFails(setDoc(doc(op, 'topics', 'c7'), { title: '종류 오류', kind: 'vote', order: 7, ...stamp('operator') }));
  await assertFails(setDoc(doc(db('m1'), 'topics', 'c7'), { title: '참가자가 씀', kind: 'choice', order: 7, ...stamp('m1') }));
  await assertFails(setDoc(doc(db('judge'), 'topics', 'c7'), { title: '심사위원이 씀', kind: 'choice', order: 7, ...stamp('judge') }));
  await assertSucceeds(getDocs(collection(db('m1'), 'topics')));
  await assertSucceeds(getDoc(doc(db('m1'), 'dialogue', 'state')));
  for (const uid of ['unverified', 'youth', 'waiting', 'judge']) {
    await assertFails(getDocs(collection(db(uid), 'topics')));
    await assertFails(getDoc(doc(db(uid), 'dialogue', 'state')));
  }
  await assertSucceeds(setDoc(doc(op, 'dialogue', 'state'), { phase: 'voting', ...stamp('operator') }));
  await assertFails(setDoc(doc(op, 'dialogue', 'state'), { phase: 'party', ...stamp('operator') }));
  await assertSucceeds(setDoc(doc(op, 'dialogue', 'state'), { phase: 'voting', program: '4h', ...stamp('operator') }));
  await assertFails(setDoc(doc(op, 'dialogue', 'state'), { phase: 'voting', program: '5h', ...stamp('operator') }));
  await assertFails(setDoc(doc(db('m1'), 'dialogue', 'state'), { phase: 'done', ...stamp('m1') }));
  // 투표가 시작되면 주제 삭제 불가
  await assertFails(deleteDoc(doc(op, 'topics', 'c6')));
});

test('투표: 투표 중에만, 서로 다른 선택 주제 3개, 1인 1회', async () => {
  const vote = (uid, picks) => setDoc(doc(db(uid), 'votes', uid), { picks, at: serverTimestamp() });
  await assertFails(vote('m1', ['c1', 'c2', 'c3']));            // 아직 준비 중
  await setPhase('voting');
  await assertFails(vote('m1', ['c1', 'c2']));                  // 2개
  await assertFails(vote('m1', ['c1', 'c1', 'c2']));            // 중복
  await assertFails(vote('m1', ['c1', 'c2', 'f1']));            // 고정 주제
  await assertFails(vote('m1', ['c1', 'c2', 'zz']));            // 없는 주제
  await assertFails(setDoc(doc(db('m1'), 'votes', 'm2'), { picks: ['c1', 'c2', 'c3'], at: serverTimestamp() }));
  for (const uid of ['unverified', 'youth', 'waiting']) await assertFails(vote(uid, ['c1', 'c2', 'c3']));
  await assertSucceeds(vote('m1', ['c1', 'c2', 'c3']));
  await assertFails(vote('m1', ['c3', 'c4', 'c5']));            // 고쳐 쓰기 불가
  await assertFails(deleteDoc(doc(db('m1'), 'votes', 'm1')));   // 지우고 다시 투표 불가
  await assertSucceeds(getDoc(doc(db('m1'), 'votes', 'm1')));
  await assertFails(getDoc(doc(db('m2'), 'votes', 'm1')));      // 남의 표
  await assertFails(getDocs(collection(db('m2'), 'votes')));
  await assertSucceeds(getDocs(collection(db('operator'), 'votes')));
  await setPhase('closed');
  await assertFails(vote('m2', ['c1', 'c2', 'c3']));            // 마감 뒤
  // 계정 삭제(신청서와 함께)일 때는 투표 중에도 본인 표를 지울 수 있음
  await setPhase('voting');
  const m1 = db('m1');
  const batch = writeBatch(m1);
  batch.delete(doc(m1, 'votes', 'm1'));
  batch.delete(doc(m1, 'users', 'm1'));
  await assertSucceeds(batch.commit());
});

test('테이블·배정: 운영진이 자문위원에게만, 참가자는 자기 배정만 봄', async () => {
  const op = db('operator');
  const table = (n, data) => setDoc(doc(op, 'tables', n), { topicId: 'f1', facilitator: '', scribe: '', ...data, ...stamp('operator') });
  await assertSucceeds(table('1', { facilitator: 'fac', scribe: 'scr' }));
  await assertFails(table('13', {}));
  await assertFails(table('2', { facilitator: 'youth' }));
  await assertFails(table('2', { topicId: 'zz' }));
  await assertFails(setDoc(doc(db('fac'), 'tables', '2'), { topicId: 'f1', facilitator: 'fac', scribe: '', ...stamp('fac') }));
  await assertSucceeds(setDoc(doc(op, 'tableAssign', 'm1'), { table: 1, ...stamp('operator') }));
  await assertFails(setDoc(doc(op, 'tableAssign', 'youth'), { table: 1, ...stamp('operator') }));
  await assertFails(setDoc(doc(op, 'tableAssign', 'm2'), { table: 13, ...stamp('operator') }));
  await assertSucceeds(getDoc(doc(db('m1'), 'tableAssign', 'm1')));
  await assertFails(getDoc(doc(db('m2'), 'tableAssign', 'm1')));
  await assertFails(getDocs(collection(db('m1'), 'tableAssign')));
  await assertSucceeds(getDocs(collection(db('m1'), 'tables')));
});

test('서기 메모: 그 테이블 진행자·서기와 운영진만, 토론 단계에서만', async () => {
  await fixture(admin => setDoc(doc(admin, 'tables', '1'), { topicId: 'f1', facilitator: 'fac', scribe: 'scr' }));
  const note = (uid, n = '1') => setDoc(doc(db(uid), 'tableNotes', n), { text: '물류 허브 관련 의견 3건', ...stamp(uid) });
  await assertFails(note('scr'));                               // 준비 중
  await setPhase('discussion');
  await assertSucceeds(note('scr'));
  await assertSucceeds(note('fac'));
  await assertSucceeds(note('operator'));
  await assertFails(note('m1'));
  await assertFails(note('scr', '2'));
  await assertFails(setDoc(doc(db('scr'), 'tableNotes', '1'), { text: 'x'.repeat(20001), ...stamp('scr') }));
  await assertSucceeds(getDoc(doc(db('fac'), 'tableNotes', '1')));
  await assertFails(getDoc(doc(db('m1'), 'tableNotes', '1')));
  await assertFails(getDocs(collection(db('m1'), 'tableNotes')));
});

test('정리문: 초안은 진행자·운영진만, 진행자 확인 + 다른 운영진 공개 뒤에만 모두 열람', async () => {
  await fixture(admin => setDoc(doc(admin, 'tables', '1'), { topicId: 'f1', facilitator: 'fac', scribe: 'scr' }));
  const draft = uid => ({ text: '핵심 쟁점 ○ …', status: 'draft', source: 'ai', model: 'claude-opus-5-5', flags: [], ...stamp(uid) });
  const ref = uid => doc(db(uid), 'summaries', '1');
  await assertSucceeds(setDoc(ref('operator'), draft('operator')));   // 노트북 정리 프로그램(운영진 계정)
  await assertFails(setDoc(ref('scr'), draft('scr')));                // 서기는 정리문 수정 불가
  await assertFails(setDoc(ref('m1'), draft('m1')));
  await assertFails(setDoc(ref('fac'), { ...draft('fac'), status: 'published' })); // 초안을 건너뛸 수 없음
  await assertSucceeds(setDoc(ref('fac'), { ...draft('fac'), source: 'manual' }));
  await assertSucceeds(getDoc(ref('scr')));
  await assertFails(getDoc(ref('m1')));                               // 공개 전
  // 운영진은 확인 전 공개 불가
  await assertFails(updateDoc(ref('operator'), { status: 'published', publishedBy: 'operator', publishedAt: serverTimestamp() }));
  await assertSucceeds(updateDoc(ref('fac'), { status: 'checked', checkedBy: 'fac', checkedAt: serverTimestamp() }));
  await assertFails(updateDoc(ref('fac'), { status: 'published', publishedBy: 'fac', publishedAt: serverTimestamp() }));
  await assertSucceeds(updateDoc(ref('operator'), { status: 'published', publishedBy: 'operator', publishedAt: serverTimestamp() }));
  await assertSucceeds(getDoc(ref('m1')));
  await assertSucceeds(getDocs(query(collection(db('m2'), 'summaries'), where('status', '==', 'published'))));
  await assertFails(getDocs(collection(db('m2'), 'summaries')));       // 초안까지 묻는 조회
  await assertFails(getDoc(ref('youth')));
  // 공개 뒤 진행자는 못 고치고, 운영진은 초안으로 되돌릴 수 있음
  await assertFails(setDoc(ref('fac'), draft('fac')));
  await assertSucceeds(setDoc(ref('operator'), draft('operator')));
  // 종합본: 운영진 A 확인 → 같은 사람 공개 불가 → 운영진 B 공개
  const all = uid => doc(db(uid), 'summaries', 'all');
  await assertFails(setDoc(all('fac'), draft('fac')));
  await assertSucceeds(setDoc(all('operator'), draft('operator')));
  await assertSucceeds(updateDoc(all('operator'), { status: 'checked', checkedBy: 'operator', checkedAt: serverTimestamp() }));
  await assertFails(updateDoc(all('operator'), { status: 'published', publishedBy: 'operator', publishedAt: serverTimestamp() }));
  await assertSucceeds(updateDoc(all('chief'), { status: 'published', publishedBy: 'chief', publishedAt: serverTimestamp() }));
});

test('2.1.0 리허설 표시: 운영진만 켜고 끄며, 참/거짓만', async () => {
  const op = db('operator');
  await assertSucceeds(setDoc(doc(op, 'dialogue', 'state'), { phase: 'setup', rehearsal: true, ...stamp('operator') }));
  await assertFails(setDoc(doc(op, 'dialogue', 'state'), { phase: 'setup', rehearsal: 'yes', ...stamp('operator') }));
  await assertFails(setDoc(doc(db('m1'), 'dialogue', 'state'), { phase: 'setup', rehearsal: false, ...stamp('m1') }));
});

test('2.1.0 의견 쪽지: 배정된 자기 테이블에만, 토론 중·뒤에만, 1인 3장, 진행자·서기와 운영진만 읽음', async () => {
  await fixture(async admin => {
    const b = writeBatch(admin);
    b.set(doc(admin, 'tables', '1'), { topicId: 'f1', facilitator: 'fac', scribe: 'scr' });
    b.set(doc(admin, 'tables', '2'), { topicId: 'f2', facilitator: '', scribe: '' });
    for (const uid of ['m1', 'fac', 'scr']) b.set(doc(admin, 'tableAssign', uid), { table: 1 });
    b.set(doc(admin, 'tableAssign', 'm2'), { table: 2 });
    await b.commit();
  });
  const slip = (uid, n, k, text = '청년 일자리 이야기를 더 듣고 싶어요') => setDoc(doc(db(uid), 'tableOpinions', n, 'opinions', `${uid}_${k}`), { text, at: serverTimestamp() });
  await assertFails(slip('m1', '1', 1));                         // 준비 중
  await setPhase('discussion');
  await assertSucceeds(slip('m1', '1', 1));
  await assertFails(slip('m1', '1', 1, '고쳐 쓰기'));             // 보낸 쪽지는 고칠 수 없음
  await assertSucceeds(slip('m1', '1', 3));
  await assertFails(slip('m1', '1', 4));                         // 4장째
  await assertFails(slip('m1', '2', 2));                         // 다른 테이블
  await assertFails(setDoc(doc(db('m1'), 'tableOpinions', '1', 'opinions', 'm2_1'), { text: '남의 이름으로', at: serverTimestamp() }));
  await assertFails(slip('m1', '1', 2, ''));
  await assertFails(slip('m1', '1', 2, 'x'.repeat(301)));
  await assertFails(setDoc(doc(db('m1'), 'tableOpinions', '1', 'opinions', 'm1_2'), { text: '이름 붙이기', name: '가상', at: serverTimestamp() }));
  await assertFails(slip('youth', '1', 1));
  await assertSucceeds(getDocs(collection(db('fac'), 'tableOpinions', '1', 'opinions')));
  await assertSucceeds(getDocs(collection(db('scr'), 'tableOpinions', '1', 'opinions')));
  await assertSucceeds(getDocs(collection(db('operator'), 'tableOpinions', '1', 'opinions')));
  await assertFails(getDocs(collection(db('m1'), 'tableOpinions', '1', 'opinions')));  // 다른 사람 쪽지 목록
  await assertFails(getDocs(collection(db('fac'), 'tableOpinions', '2', 'opinions')));  // 다른 테이블
  await assertSucceeds(getDoc(doc(db('m1'), 'tableOpinions', '1', 'opinions', 'm1_1')));
  await assertSucceeds(getDoc(doc(db('m1'), 'tableOpinions', '1', 'opinions', 'm1_2')));  // 아직 없는 내 쪽지(남은 장 수 확인)
  await assertFails(getDoc(doc(db('m2'), 'tableOpinions', '1', 'opinions', 'm1_1')));
  await assertSucceeds(deleteDoc(doc(db('m1'), 'tableOpinions', '1', 'opinions', 'm1_1'))); // 계정 삭제 때 본인 것
  await assertFails(deleteDoc(doc(db('m2'), 'tableOpinions', '1', 'opinions', 'm1_3')));
  await setPhase('done');
  await assertSucceeds(slip('m1', '1', 2));
});

test('2.1.0 사회적 대화 만족도: 토론 종료 뒤 1인 1회, 4문항 1~5점, 개별 응답은 본인·운영진만', async () => {
  const answer = (uid, a) => setDoc(doc(db(uid), 'dlgSurveys', uid), { a, at: serverTimestamp() });
  await setPhase('discussion');
  await assertFails(answer('m1', [5, 4, 4, 5]));                 // 토론 중
  await setPhase('done');
  await assertFails(answer('m1', [5, 4, 4]));
  await assertFails(answer('m1', [5, 4, 4, 6]));
  await assertFails(answer('m1', [5, 4, 4, 0]));
  await assertFails(answer('youth', [5, 4, 4, 5]));
  await assertFails(setDoc(doc(db('m1'), 'dlgSurveys', 'm2'), { a: [5, 4, 4, 5], at: serverTimestamp() }));
  await assertSucceeds(answer('m1', [5, 4, 4, 5]));
  await assertFails(answer('m1', [1, 1, 1, 1]));                 // 고쳐 쓰기 불가
  await assertSucceeds(getDoc(doc(db('m1'), 'dlgSurveys', 'm1')));
  await assertFails(getDoc(doc(db('m2'), 'dlgSurveys', 'm1')));
  await assertFails(getDocs(collection(db('m1'), 'dlgSurveys')));
  await assertSucceeds(getDocs(collection(db('operator'), 'dlgSurveys')));
});

test('2.1.0 작업 기록은 운영진이 쓰고 관리자만 읽으며 고치거나 지울 수 없음, 오류 기록은 로그인한 사람만 남김', async () => {
  const log = (uid, data = {}) => setDoc(doc(db(uid), 'auditLog', `x_${uid}`), { action: 'decideProfile', target: 'm1', at: serverTimestamp(), by: uid, ...data });
  await assertSucceeds(log('operator'));
  await assertFails(log('m1'));
  await assertFails(log('judge'));
  await assertFails(setDoc(doc(db('chief'), 'auditLog', 'y'), { action: 'decide profile', target: '', at: serverTimestamp(), by: 'chief' }));
  await assertFails(setDoc(doc(db('chief'), 'auditLog', 'y'), { action: 'addStaff', target: '', name: '이름', at: serverTimestamp(), by: 'chief' }));
  await assertFails(setDoc(doc(db('operator'), 'auditLog', 'z'), { action: 'addStaff', target: '', at: serverTimestamp(), by: 'chief' })); // 남의 이름으로
  await assertSucceeds(getDocs(collection(db('chief'), 'auditLog')));
  await assertFails(getDocs(collection(db('operator'), 'auditLog')));
  await assertFails(updateDoc(doc(db('chief'), 'auditLog', 'x_operator'), { target: '바꿈' }));
  await assertFails(deleteDoc(doc(db('chief'), 'auditLog', 'x_operator')));

  const err = (uid, data = {}) => setDoc(doc(db(uid), 'errorLog', `e_${uid}`), { msg: 'TypeError: x', where: 'dlg', ver: '2.1.0', at: serverTimestamp(), by: uid, ...data });
  await assertSucceeds(err('m1'));
  await assertFails(setDoc(doc(env.unauthenticatedContext().firestore(), 'errorLog', 'anon'), { msg: 'x', where: '', ver: '', at: serverTimestamp(), by: '' }));
  await assertFails(err('m2', { msg: 'x'.repeat(301) }));
  await assertFails(err('m2', { email: 'a@b.kr' }));
  await assertFails(getDocs(collection(db('m1'), 'errorLog')));
  await assertSucceeds(getDocs(collection(db('operator'), 'errorLog')));
  await assertFails(deleteDoc(doc(db('operator'), 'errorLog', 'e_m1')));
  await assertSucceeds(deleteDoc(doc(db('chief'), 'errorLog', 'e_m1')));
});

test('2.1.0 현장 입장 확인: 코드는 운영진만 보고, 자문위원은 맞는 코드로 토론 전에만 1회', async () => {
  const op = db('operator');
  const code = (uid, c) => setDoc(doc(db(uid), 'dlgCheckinCode', 'current'), { code: c, ...stamp(uid) });
  const ci = (uid, c) => setDoc(doc(db(uid), 'dlgCheckin', uid), { code: c, at: serverTimestamp() });
  await assertFails(ci('m1', '1234'));                           // 코드 없음
  await assertSucceeds(code('operator', '1234'));
  await assertFails(code('operator', '12a4'));
  await assertFails(code('m1', '5555'));
  await assertFails(getDoc(doc(db('m1'), 'dlgCheckinCode', 'current')));
  await assertSucceeds(getDoc(doc(op, 'dlgCheckinCode', 'current')));
  await assertFails(ci('m1', '9999'));                           // 틀린 코드
  await assertFails(ci('youth', '1234'));
  await assertFails(setDoc(doc(db('m1'), 'dlgCheckin', 'm2'), { code: '1234', at: serverTimestamp() }));
  await assertSucceeds(ci('m1', '1234'));
  await assertFails(ci('m1', '1234'));                           // 다시 쓰기 불가
  await assertSucceeds(getDoc(doc(db('m1'), 'dlgCheckin', 'm1')));
  await assertFails(getDocs(collection(db('m1'), 'dlgCheckin')));
  await assertSucceeds(getDocs(collection(op, 'dlgCheckin')));
  await setPhase('discussion');
  await assertFails(ci('m2', '1234'));                           // 토론 시작 뒤
});

test('2.1.0 예약 공지는 운영진만, 알림 기기는 본인만(운영진도 못 봄)', async () => {
  const at = new Date(Date.now() + 86_400_000);
  const sched = (uid, data = {}) => setDoc(doc(db(uid), 'scheduledNotices', 'ev7'), { title: '[사회적 대화] 7일 전 안내', body: '본문', audience: 'all', publishAt: at, kind: 'event7', ...stamp(uid), ...data });
  await assertSucceeds(sched('operator'));
  await assertFails(sched('m1'));
  await assertFails(sched('operator', { audience: 'deep' }));
  await assertFails(sched('operator', { kind: 'spam' }));
  await assertFails(sched('operator', { title: 'x'.repeat(61) }));
  await assertFails(getDocs(collection(db('m1'), 'scheduledNotices')));
  await assertSucceeds(getDocs(collection(db('operator'), 'scheduledNotices')));

  const id = 'a'.repeat(40), id2 = 'b'.repeat(40);
  const dev = (uid, docId = id, data = {}) => setDoc(doc(db(uid), 'pushDevices', docId), { uid, token: 'fcm-token', platform: 'web', at: serverTimestamp(), ...data });
  await assertSucceeds(dev('m1'));
  await assertFails(dev('m2'));                                  // 남의 기기 덮어쓰기
  await assertFails(dev('m2', id2, { uid: 'm1' }));              // 남의 이름으로
  await assertFails(dev('m2', 'short'));
  await assertFails(dev('m2', id2, { platform: 'tv' }));
  await assertSucceeds(getDocs(query(collection(db('m1'), 'pushDevices'), where('uid', '==', 'm1'))));
  await assertFails(getDocs(collection(db('operator'), 'pushDevices')));
  await assertFails(getDoc(doc(db('operator'), 'pushDevices', id)));
  await assertSucceeds(getDocs(collection(db('chief'), 'pushDevices')));   // 관리자: 보관 기간 파기용
  await assertFails(deleteDoc(doc(db('m2'), 'pushDevices', id)));
  await assertSucceeds(deleteDoc(doc(db('m1'), 'pushDevices', id)));
  await assertFails(setDoc(doc(db('chief'), 'pushState', 'cursor'), { since: new Date() }));
});

test('2.1.0 강의 일정·강사 소개는 운영진만, 시각 순서·게시 동의 확인', async () => {
  const t = ms => new Date(ms), s = Date.parse('2027-04-10T04:00:00Z'), e = s + 4 * 3600_000;
  const sched = (uid, n = '1', data = {}) => setDoc(doc(db(uid), 'courseSchedule', n), { start: t(s), end: t(e), opensAt: t(s - 1800_000), closesAt: t(e + 3600_000), title: '바뀐 제목', place: '부산시민공원', ...stamp(uid), ...data });
  await assertSucceeds(sched('operator'));
  await assertFails(sched('m1'));
  await assertFails(sched('operator', 'deep'));                     // 심화 마감은 앱에서 못 바꿈
  await assertFails(sched('operator', '2', { end: t(s - 1) }));      // 끝이 시작보다 앞
  await assertFails(sched('operator', '2', { title: 'x'.repeat(81) }));
  const lec = (uid, data = {}) => setDoc(doc(db(uid), 'lecturers', '1'), { name: '가상 강사', bio: '소개', photo: 'https://example.invalid/a.jpg', consent: true, ...stamp(uid), ...data });
  await assertSucceeds(lec('operator'));
  await assertFails(lec('m1'));
  await assertFails(lec('operator', { consent: false }));
  await assertFails(lec('operator', { photo: 'http://example.invalid/a.jpg' }));
  await assertSucceeds(getDoc(doc(db('m1'), 'lecturers', '1')));
});
