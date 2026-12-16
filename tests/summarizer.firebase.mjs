import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { doc, getDoc, setDoc, writeBatch } from 'firebase/firestore';

// 운영진 노트북 정리 프로그램(AI 끔 기본값, 비용 0원)이 운영진 계정으로 로그인해
// 서기 메모를 테이블별 초안과 전체 종합 초안으로 올리고, 진행자가 고친 정리문은 덮어쓰지 않는지 확인
const projectId = 'demo-hanbando-school';
let env;
before(async () => {
  env = await initializeTestEnvironment({ projectId, firestore: { rules: await readFile(new URL('../firestore.rules', import.meta.url), 'utf8') } });
});
after(async () => env?.cleanup());

async function makeStaffUser() {
  const host = process.env.FIREBASE_AUTH_EMULATOR_HOST || '127.0.0.1:9099';
  const res = await fetch(`http://${host}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=demo-api-key`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'laptop@demo.invalid', password: 'demo-password-1', returnSecureToken: true }) // 시험용 가상 계정 dept-check: ignore
  });
  const body = await res.json();
  assert.ok(body.localId, JSON.stringify(body));
  return body.localId;
}

test('노트북 정리 프로그램: 테이블 초안 + 전체 종합, 사람이 고친 정리문은 그대로', async () => {
  await env.clearFirestore();
  const uid = await makeStaffUser();
  await env.withSecurityRulesDisabled(async ctx => {
    const db = ctx.firestore(), b = writeBatch(db);
    b.set(doc(db, 'staff', uid), { label: '정리 노트북', role: 'staff' });
    b.set(doc(db, 'dialogue', 'state'), { phase: 'done' });
    for (const [id, title] of [['f1', '고정 주제'], ['c1', '선택 주제'], ['c2', '선택 주제 2']]) b.set(doc(db, 'topics', id), { title, kind: id[0] === 'f' ? 'fixed' : 'choice', order: 1 });
    b.set(doc(db, 'tables', '1'), { topicId: 'f1', facilitator: '', scribe: '' });
    b.set(doc(db, 'tables', '2'), { topicId: 'c1', facilitator: '', scribe: '' });
    b.set(doc(db, 'tables', '3'), { topicId: 'c2', facilitator: '', scribe: '' });
    b.set(doc(db, 'tableNotes', '1'), { text: '- 의견 가\n- 의견 나' });
    b.set(doc(db, 'tableNotes', '2'), { text: '- 의견 다' });
    b.set(doc(db, 'tableNotes', '3'), { text: '- 의견 라' });
    b.set(doc(db, 'summaries', '3'), { text: '진행자가 직접 쓴 정리', status: 'draft', source: 'manual' });
    await b.commit();
  });
  const out = await new Promise((resolve, reject) => {
    const p = spawn(process.execPath, ['tools/dialogue-summarizer/summarize.mjs', '--emulator', '--once'], {
      env: { ...process.env, PSB_STAFF_EMAIL: 'laptop@demo.invalid', PSB_STAFF_PASSWORD: 'demo-password-1' }, // dept-check: ignore
      stdio: ['ignore', 'pipe', 'pipe']
    });
    let log = '';
    p.stdout.on('data', d => (log += d)); p.stderr.on('data', d => (log += d));
    const timer = setTimeout(() => { p.kill(); reject(new Error('시간 초과\n' + log)); }, 60_000);
    p.on('exit', code => { clearTimeout(timer); code === 0 ? resolve(log) : reject(new Error(`종료 코드 ${code}\n${log}`)); });
  });
  await env.withSecurityRulesDisabled(async ctx => {
    const db = ctx.firestore();
    const s1 = (await getDoc(doc(db, 'summaries', '1'))).data();
    assert.equal(s1.status, 'draft'); assert.equal(s1.source, 'ai'); assert.equal(s1.by, uid);
    assert.match(s1.text, /- 의견 가\n- 의견 나/);
    assert.equal((await getDoc(doc(db, 'summaries', '3'))).data().text, '진행자가 직접 쓴 정리', out);
    const all = (await getDoc(doc(db, 'summaries', 'all'))).data();
    assert.equal(all?.status, 'draft', out);
    assert.match(all.text, /의견 다/);
  });
});
