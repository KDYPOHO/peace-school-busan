// 시제품 시작 파일: 고른 장면에 맞게 가상 자료를 넣고 앱을 엶. 서버에는 연결하지 않음
const want = (() => { try { return JSON.parse(window.name) || {}; } catch (e) { return {}; } })();
// 저장소를 쓸 수 없는 브라우저에서는 이 화면 안에서만 기억
try { localStorage.setItem("psb_probe", "1"); localStorage.removeItem("psb_probe"); }
catch (e) {
  const m = new Map();
  Object.defineProperty(window, "localStorage", { value: { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => { m.set(k, String(v)); }, removeItem: k => { m.delete(k); } } });
}
const { demoSeed, DEMO_NOW, DEMO_ACCOUNTS } = await import("./js/demo-seed.js");
const { scene = "discussion", role = "member", left = 18 } = want;
const D = demoSeed(), g = D.dlg, me = DEMO_ACCOUNTS.p.uid;
const admin = role === "admin";
D.me = { ...DEMO_ACCOUNTS[admin ? "a" : "p"] };
g.state.phase = scene;
g.checkins = g.checkins || {};
if (scene === "setup" || scene === "voting") { g.tables = []; g.assign = {}; g.notes = {}; g.sums = {}; g.opinions = {}; g.state.startAt = null; g.state.chosen = []; g.state.tally = {}; delete g.votes[me]; g.checkinCode = "2715"; if (scene === "voting") g.checkins[me] = { code: "2715", at: DEMO_NOW }; }
if (scene === "closed") { g.notes = {}; g.sums = {}; g.opinions = {}; g.state.startAt = null; }
if (scene === "discussion") g.state.startAt = DEMO_NOW - (30 - left) * 60_000 + (left ? 20_000 : 0);
if (g.tables.length) {
  const t = g.tables.find(x => x.n === g.assign[me]), others = Object.keys(g.assign).filter(u => g.assign[u] === t.n && u !== me);
  if (role === "scribe") { t.facilitator = others[0]; t.scribe = me; }
  if (role === "member") { t.facilitator = others[0]; t.scribe = others[1] || ""; }
}
if (scene === "done") {
  const sum = (issue, all, same, other) => ({ text: `○ 핵심 쟁점\n- ${issue}\n○ 모인 의견\n${all.map(x => "- " + x).join("\n")}\n○ 함께 동의한 점\n${same.map(x => "- " + x).join("\n")}\n○ 다른 의견(소수 의견)\n${other.map(x => "- " + x).join("\n")}`, status: "published", source: "ai", model: "", flags: [], at: DEMO_NOW, by: "demo_staff", checkedBy: "demo_u1", publishedBy: "demo_admin" });
  const text = {
    f1: sum("법의 범위와 실제 적용 사례를 어디까지 볼지", ["지역 평화 조례 제안(2건)"], ["어려운 법 이야기는 쉬운 사례와 함께 알려야 한다는 점"], ["법 제정보다 교육·교류 제도 마련이 먼저라는 의견"]),
    f2: sum("해양 관문의 뜻을 물류와 사람 교류 중 어디에 둘지", ["북항에 평화 기록관을 두자는 제안"], ["청년이 직접 오가는 교류를 먼저 늘리자는 점"], ["안보 시설과의 조화를 먼저 검토하자는 의견"]),
    f3: sum("전환 시기와 조건을 어떻게 볼지", ["용어부터 쉽게 풀어 달라는 의견"], ["서로 다른 자료를 함께 놓고 이야기하자는 점"], ["전제로 보는 의견과 결과로 보는 의견이 나뉨"]),
    c1: sum("도시마다 관심이 다른 점", ["공동 역사 기록 사업 제안"], ["해마다 한 번은 청년이 만나는 자리를 두자는 점"], ["기후 협력을 첫 의제로 하자는 의견"]),
    c2: sum("물류와 지역 개발의 관계", ["항만 현장 견학 제안"], ["주민 의견을 먼저 듣자는 점"], ["경제 효과 검증이 먼저라는 의견"]),
    c3: sum("평화가 일자리로 이어지는 길", ["단계별 시범 사업 제안"], ["지역 기업이 처음부터 함께해야 한다는 점"], ["인구 유출은 주거·교육 문제가 더 크다는 의견"]),
    c4: sum("상설 개최에 필요한 것", ["통역 봉사단 제안"], ["시민이 참여하는 행사를 함께 열자는 점"], ["새 시설보다 있는 시설을 쓰자는 의견"]),
    c5: sum("의견을 정책으로 잇는 방법", ["분기별 원탁회의 제안"], ["제안의 처리 결과를 꼭 알려 주자는 점"], ["온라인 참여를 더 늘리자는 의견"])
  };
  // 한 테이블은 '아직 공개 전' 모습도 보이게 남겨 둠
  g.tables.forEach((t, i) => { g.sums[t.n] = i === g.tables.length - 1 ? { ...text[t.topicId], status: "checked", publishedBy: "" } : text[t.topicId]; });
  g.sums.all = { ...sum("", [], [], []), text: "○ 개요\n- 참여 테이블 5개, 토론 주제 5개\n○ 여러 주제에 공통으로 나온 의견\n- 청년이 직접 만나고 오가는 기회를 늘리자는 의견\n- 어려운 내용은 쉬운 사례로 풀어 달라는 의견\n○ 다른 의견(소수 의견)\n- 제도보다 교육·교류가 먼저라는 의견\n- 새 시설보다 있는 시설을 쓰자는 의견" };
  if (role === "member") g.surveys = { [me]: { a: [5, 4, 5, 4], at: DEMO_NOW } };
}
localStorage.setItem("psb_demo_seed_v1", JSON.stringify(D));
localStorage.setItem("psb_lang", "ko");
localStorage.setItem("psb_role", JSON.stringify(admin ? "a" : "p"));
try { history.replaceState(null, "", location.pathname + "#" + (admin ? "course:dlg" : "dlg")); } catch (e) {}
await import("./js/app.js");
if (want.big) {
  for (let i = 0; i < 60; i++) {
    const b = document.querySelector("#dlgScreen");
    if (b) { b.click(); break; }
    await new Promise(r => setTimeout(r, 100));
  }
}
if (want.view) {
  for (let i = 0; i < 60; i++) {
    const b = document.querySelector(`[data-dlg-view="${want.view}"]`);
    if (b) {
      b.click();
      setTimeout(() => document.querySelector(".dlg-result")?.scrollIntoView({ block: "start" }), 900);
      break;
    }
    await new Promise(r => setTimeout(r, 100));
  }
}
