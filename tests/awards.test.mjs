import assert from 'node:assert/strict';
import { test } from 'node:test';
import { prelimResult, finalResult, awardBoard, prizeTotal, teamTotals, teamCriteria } from '../www/js/awards.js';
import { AWARDS, CRITERIA, TEAMS } from '../www/js/config.js';

// 팀 i, 라운드, 심사위원 j의 점수 합계가 total이 되도록 4개 항목을 만든다
const score = (team, round, judge, total) => ({ team, round, judge, crit: [Math.min(30, total), Math.max(0, total - 30), 0, 0] });

test('시상 체계(안)는 계획서 v5와 같다: 6팀, 상금 850만 원', () => {
  assert.equal(AWARDS.reduce((a, w) => a + w.teams, 0), 6);
  assert.equal(prizeTotal(), 850);
  assert.deepEqual(AWARDS.filter(a => a.round === '본선').map(a => a.name), ['의장상', '통일부장관상', '수석부의장상', '사무처장상']);
  assert.equal(TEAMS.length, 10);
});

test('예선은 조별 상위 2팀이 본선, 탈락 팀 중 상위 2팀이 장려', () => {
  const totals = [90, 80, 70, 60, 50, 85, 75, 65, 55, 45];
  const scores = totals.flatMap((t, i) => [score(i, '예선', 'j1', t), score(i, '예선', 'j2', t)]);
  const pre = prelimResult(scores);
  assert.deepEqual(pre.finalists, [0, 1, 5, 6]);
  assert.deepEqual(pre.honorable, [2, 7]);
});

test('점수 없는 팀은 본선에 오르지 않고, 본선 순위에 맞춰 상이 붙는다', () => {
  const scores = [score(0, '예선', 'j', 60), score(5, '예선', 'j', 50),
    score(0, '본선', 'j', 70), score(5, '본선', 'j', 90), score(3, '본선', 'j', 99)];
  const pre = prelimResult(scores);
  assert.deepEqual(pre.finalists, [0, 5]);
  const fin = finalResult(scores, pre.finalists);
  assert.deepEqual(fin.map(r => [r.i, r.award?.name]), [[5, '의장상'], [0, '통일부장관상']]);
  assert.equal(awardBoard(scores).length, 2);
});

test('옛 형식(팀 이름·항목 객체) 점수도 합계를 낸다', () => {
  const pre = prelimResult([{ team: '1팀', round: '예선', judge: 'x', crit: { 독창성: 20, 발표: 10 } }]);
  assert.equal(pre.groups[0].rows[0].avg, 30);
});

test('집계 표: 팀마다 항목별 평균과 합계 평균을 낸다 (라운드별, 옛 형식 포함)', () => {
  assert.deepEqual(CRITERIA.map(c => c.k), ['독창성', '실현 가능성', '평화 가치', '발표']);
  const scores = [
    { team: 0, round: '예선', judge: 'a', crit: [30, 20, 10, 5] },
    { team: 0, round: '예선', judge: 'b', crit: [20, 10, 20, 15] },
    { team: '2팀', round: '예선', judge: 'a', crit: { 독창성: 12, 발표: 8 } },
    { team: 0, round: '본선', judge: 'a', crit: [1, 2, 3, 4] }
  ];
  const rows = teamCriteria(scores, '예선');
  assert.equal(rows.length, TEAMS.length);
  assert.deepEqual(rows[0], { i: 0, name: '1팀', k: 2, crit: [25, 15, 15, 10], avg: 65 });
  assert.deepEqual(rows[1], { i: 1, name: '2팀', k: 1, crit: [12, 0, 0, 8], avg: 20 });
  assert.deepEqual(rows[2], { i: 2, name: '3팀', k: 0, crit: [0, 0, 0, 0], avg: 0 });
  assert.deepEqual(teamCriteria(scores, '본선')[0], { i: 0, name: '1팀', k: 1, crit: [1, 2, 3, 4], avg: 10 });
  // 항목별 평균을 더하면 합계 평균이고, 순위 계산에 쓰는 값(teamTotals)과 같다
  const totals = teamTotals(scores, '예선');
  rows.forEach((row, i) => {
    assert.ok(Math.abs(row.crit.reduce((a, b) => a + b, 0) - row.avg) < 1e-9, row.name);
    assert.equal(row.avg, totals[i].avg, row.name);
    assert.equal(row.k, totals[i].k, row.name);
  });
});
