// 심화과정 해커톤 순위와 시상(안) 계산 — 화면과 분리해 시험할 수 있게 둔다
import { TEAMS, PRELIM_GROUPS, FINALISTS_PER_GROUP, AWARDS, CRITERIA } from "./config.js";

const teamIndex = t => (typeof t === "number" ? t : TEAMS.indexOf(t));
const total = crit => (Array.isArray(crit) ? crit : Object.values(crit || {})).reduce((a, b) => a + (+b || 0), 0);

// 라운드별 팀 평균 (심사위원별 합계의 평균). 점수가 없는 팀은 k = 0
export function teamTotals(scores, round) {
  return TEAMS.map((name, i) => {
    const sc = scores.filter(s => s.round === round && teamIndex(s.team) === i);
    return { i, name, k: sc.length, avg: sc.length ? sc.reduce((a, s) => a + total(s.crit), 0) / sc.length : 0 };
  });
}

// 라운드별 팀의 항목별 평균(심사 기준 순서)과 합계 평균. 집계 표에 쓴다. 점수가 없는 팀은 k = 0
export function teamCriteria(scores, round) {
  const values = crit => (Array.isArray(crit) ? CRITERIA.map((_, c) => +crit[c] || 0) : CRITERIA.map(c => +(crit || {})[c.k] || 0));
  return TEAMS.map((name, i) => {
    const sc = scores.filter(s => s.round === round && teamIndex(s.team) === i);
    const crit = CRITERIA.map((_, c) => (sc.length ? sc.reduce((a, s) => a + values(s.crit)[c], 0) / sc.length : 0));
    return { i, name, k: sc.length, crit, avg: sc.length ? sc.reduce((a, s) => a + total(s.crit), 0) / sc.length : 0 };
  });
}

const byAvg = (a, b) => b.avg - a.avg || b.k - a.k || a.i - b.i;

// 예선: 조별 순위, 조별 상위 팀이 본선, 본선에 못 오른 팀 중 상위 팀이 장려
export function prelimResult(scores) {
  const rows = teamTotals(scores, "예선");
  const groups = PRELIM_GROUPS.map(g => ({ name: g.name, rows: g.teams.map(i => rows[i]).filter(Boolean).sort(byAvg) }));
  const finalists = groups.flatMap(g => g.rows.filter(r => r.k).slice(0, FINALISTS_PER_GROUP).map(r => r.i));
  const honor = AWARDS.find(a => a.round === "예선");
  const honorable = rows.filter(r => r.k && !finalists.includes(r.i)).sort(byAvg).slice(0, honor ? honor.teams : 0).map(r => r.i);
  return { groups, finalists, honorable };
}

// 본선: 본선 진출 팀만 순위를 매기고 순위별 상을 붙인다
export function finalResult(scores, finalists) {
  const rows = teamTotals(scores, "본선").filter(r => finalists.includes(r.i)).sort(byAvg);
  return rows.map((r, k) => ({ ...r, award: r.k ? AWARDS.find(a => a.round === "본선" && a.rank === k + 1) || null : null }));
}

// 발표용 시상 결과(안): 본선 1~4위와 예선 장려 팀
export function awardBoard(scores) {
  const pre = prelimResult(scores);
  const fin = finalResult(scores, pre.finalists).filter(r => r.award);
  const honor = AWARDS.find(a => a.round === "예선");
  return [
    ...fin.map(r => ({ award: r.award, team: r.name, avg: r.avg })),
    ...(honor ? pre.honorable.map(i => ({ award: honor, team: TEAMS[i], avg: teamTotals(scores, "예선")[i].avg })) : [])
  ];
}

export const prizeTotal = () => AWARDS.reduce((a, w) => a + w.prize * w.teams, 0);
export const prizeLabel = man => `${man.toLocaleString("ko-KR")}만 원`;
