import assert from 'node:assert/strict';
import { test } from 'node:test';
import { decrypt, dumpAll, encrypt, makeKeys, restore, summarize } from '../tools/backup/lib.mjs';

// 2.1.0 백업 되살리기 시험(분기마다 자동 실행): 에뮬레이터 자료 → 받기 → 암호화 → 열기 → 비운 뒤 되살리기 → 수가 같음
// 실제 서비스·실제 열쇠는 쓰지 않음(시험용 열쇠를 그 자리에서 만듦)
const host = process.env.FIRESTORE_EMULATOR_HOST;
const project = 'demo-hanbando-school';
const base = `http://${host}/v1/projects/${project}/databases/(default)/documents`;
const owner = { Authorization: 'Bearer owner', 'Content-Type': 'application/json' };
const put = async (path, fields) => {
  const r = await fetch(`${base}/${path}`, { method: 'PATCH', headers: owner, body: JSON.stringify({ fields }) });
  assert.ok(r.ok, `${path} 준비 실패 (${r.status})`);
};
const clear = async () => {
  const r = await fetch(`http://${host}/emulator/v1/projects/${project}/databases/(default)/documents`, { method: 'DELETE' });
  assert.ok(r.ok, `에뮬레이터 비우기 실패 (${r.status})`);
};

test('백업 되살리기: 하위 모음까지 받아 암호화하고, 열어서 되살리면 문서 수가 같음', async () => {
  assert.ok(host, 'FIRESTORE_EMULATOR_HOST 없음');
  await clear();
  const s = v => ({ stringValue: v });
  await put('users/u1', { name: s('가상 자문위원'), approvalStatus: s('approved'), createdAt: { timestampValue: '2027-04-01T00:00:00Z' } });
  await put('users/u2', { name: s('가상 청년'), approvalStatus: s('pending') });
  await put('users/u1/inboxReads/n1', { at: { timestampValue: '2027-04-02T00:00:00Z' } });
  await put('attendance/1_u1', { uid: s('u1'), lecture: { integerValue: '1' }, method: s('qr') });
  await put('tableOpinions/1/opinions/u1_1', { text: s('가상 쪽지') });  // 부모 문서 없음
  await put('dlgSurveys/u1', { a: { arrayValue: { values: [5, 4, 4, 5].map(n => ({ integerValue: String(n) })) } } });
  const dump = await dumpAll({ base, token: 'owner' });
  assert.deepEqual(summarize(dump), { users: 2, 'users/*/inboxReads': 1, attendance: 1, 'tableOpinions/*/opinions': 1, dlgSurveys: 1 });

  const pass = '분기-되살리기-시험-암호';
  const { publicKey, privateKey } = makeKeys(pass);
  const file = encrypt({ v: 1, data: dump }, publicKey);
  assert.ok(!file.includes('가상'));
  const opened = decrypt(file, privateKey, pass);

  await clear();
  assert.deepEqual(summarize(await dumpAll({ base, token: 'owner' })), {});
  assert.equal(await restore(opened.data, base), 6);
  const again = await dumpAll({ base, token: 'owner' });
  assert.deepEqual(summarize(again), summarize(dump));
  assert.equal(again['users'].find(d => d.id === 'users/u1').fields.name.stringValue, '가상 자문위원');
  await clear();
});
