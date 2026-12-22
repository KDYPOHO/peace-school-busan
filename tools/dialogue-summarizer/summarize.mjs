#!/usr/bin/env node
// 사회적 대화 AI 정리 프로그램 (운영진 노트북에서 실행)
// - 앱에 모이는 테이블별 서기 메모를 지켜보다가 AI로 정리해 '초안'으로 올림
// - 토론 중에는 테이블마다 10분 간격 중간 정리(진행자·운영진만 봄), 토론 종료 뒤 최종 정리와 한 장 종합
// - 공개는 앱에서 진행자 확인 + 다른 운영진 승인 뒤에만 됨(이 프로그램은 초안만 씀)
// - AI 열쇠는 이 노트북에만 있음(앱·저장소에 넣지 않음). Firebase 무료 요금제 그대로 사용
//
// 무료 원칙(CLAUDE.md 6): AI(Claude API)는 유료라서 기본은 꺼 둠. 총괄 결재 뒤에만 --ai로 켬
// 실행: npm start            지켜보기(행사 당일). AI 없이 메모를 형식에 맞춰 옮김(0원)
//       npm run start:ai     지켜보기 + AI 정리(유료, 총괄 결재 후)
//       npm run once         지금 한 번 전부 정리하고 끝냄('지금 정리 만들기')
//       npm run sample       앱 자료 없이 sample-notes.json으로 AI 정리만 시험(유료)
//       --emulator           Firebase 에뮬레이터(시험용)에 연결
import { readFile } from "node:fs/promises";
import { createInterface } from "node:readline";
import { ask, combinedRequest, tableRequest } from "./prompt.mjs";
import { summaryFlags, DIALOGUE, splitNote } from "../../www/js/dialogue.js";

const MID_MS = 10 * 60_000;      // 토론 중 중간 정리 간격
const QUIET_MS = 45_000;         // 메모가 멈춘 뒤 이만큼 지나면 정리(입력 중 잦은 호출 방지)
const RETRY_MS = 2 * 60_000;     // 오류 뒤 다시 시도
const args = process.argv.slice(2);
const flag = name => args.includes(name);
const opt = name => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : undefined; };
const log = (...m) => console.log(new Date().toLocaleTimeString("ko-KR", { hour12: false }), ...m);

export function hash(s) { let h = 2166136261; for (const c of String(s)) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return (h >>> 0).toString(36); }
// 이미 사람이 손댄 정리문(직접 작성·확인·공개)은 덮어쓰지 않음
export const overwritable = s => !s || (s.status === "draft" && s.source === "ai");

function prompt(question, { hidden = false } = {}) {
  return new Promise(res => {
    const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    if (hidden) rl._writeToOutput = s => { if (s.includes(question)) rl.output.write(s); };
    rl.question(question, a => { rl.close(); if (hidden) process.stdout.write("\n"); res(a.trim()); });
  });
}

async function sampleRun(client) {
  const file = opt("--sample");
  const data = JSON.parse(await readFile(new URL(file, `file://${process.cwd()}/`), "utf8"));
  const done = [];
  for (const t of data.tables) {
    const { text, model } = await ask(client, tableRequest({ topic: data.topics[t.topicId], notes: t.notes }));
    log(`[${t.n}번 테이블] ${model}\n${text}\n점검: ${summaryFlags(text).join(" · ") || "없음"}\n`);
    done.push({ n: t.n, topic: data.topics[t.topicId], summary: text });
  }
  const all = await ask(client, combinedRequest({ tables: done }));
  log(`[전체 종합] ${all.model}\n${all.text}`);
}

async function liveRun(client) {
  const { initializeApp } = await import("firebase/app");
  const A = await import("firebase/auth");
  const F = await import("firebase/firestore");
  const emulator = flag("--emulator");
  const config = emulator
    ? { projectId: opt("--project") || "demo-hanbando-school", apiKey: "demo-api-key" }
    : JSON.parse(await readFile(new URL("../../scripts/firebase-web-production.json", import.meta.url), "utf8"));
  const app = initializeApp(config);
  const auth = A.getAuth(app), db = F.getFirestore(app);
  if (emulator) {
    // 에뮬레이터 주소: firebase emulators:exec가 넣는 환경 변수, 없으면 firebase.json 기본값
    const authHost = process.env.FIREBASE_AUTH_EMULATOR_HOST || "127.0.0.1:9182";
    const [fsHost, fsPort] = (process.env.FIRESTORE_EMULATOR_HOST || "127.0.0.1:8182").split(":");
    A.connectAuthEmulator(auth, `http://${authHost}`, { disableWarnings: true });
    F.connectFirestoreEmulator(db, fsHost, Number(fsPort));
  }

  // 운영진 계정으로 로그인(비밀번호는 저장하지 않음)
  const email = process.env.PSB_STAFF_EMAIL || await prompt("운영진 이메일: ");
  const password = process.env.PSB_STAFF_PASSWORD || await prompt("비밀번호(화면에 보이지 않음): ", { hidden: true });
  const { user } = await A.signInWithEmailAndPassword(auth, email, password);
  const staff = await F.getDoc(F.doc(db, "staff", user.uid));
  const role = staff.exists() ? staff.data().role || "admin" : "";
  if (!["admin", "staff"].includes(role)) throw new Error("이 계정은 운영진(관리자·운영진)이 아니어서 정리문을 올릴 수 없음");
  log(`로그인: 운영진 계정 확인(${role}). AI 모델 ${tableRequest({ topic: "", notes: "" }).model}`);

  const S = { phase: "setup", topics: {}, tables: new Map(), notes: new Map(), sums: new Map() };
  const T = new Map(); // 테이블별 { doneHash, lastAt, timer, busy }
  let allHash = "", allBusy = false, ready = 0;
  const once = flag("--once");

  const write = (id, text, model) => F.setDoc(F.doc(db, "summaries", String(id)), {
    text: text.slice(0, DIALOGUE.summaryMax), status: "draft", source: "ai", model, flags: summaryFlags(text).slice(0, 10), at: F.serverTimestamp(), by: user.uid
  });

  async function runTable(n, reason) {
    const t = S.tables.get(n), note = S.notes.get(n), st = T.get(n) || {};
    T.set(n, st);
    if (!t || !note?.text?.trim() || st.busy) return;
    const h = hash(note.text + "|" + t.topicId);
    if (h === st.doneHash) return;
    if (!overwritable(S.sums.get(String(n)))) { log(`${n}번 테이블: 진행자가 손댄 정리문이 있어 덮어쓰지 않음`); st.doneHash = h; return; }
    st.busy = true;
    try {
      log(`${n}번 테이블 정리 시작(${reason}, 메모 ${note.text.length}자)`);
      const { text, model } = await ask(client, tableRequest({ topic: S.topics[t.topicId] || "", notes: note.text }));
      if (!overwritable(S.sums.get(String(n)))) { log(`${n}번 테이블: 정리 중에 진행자가 고쳐 올림 — 덮어쓰지 않음`); return; }
      await write(n, text, model);
      Object.assign(st, { doneHash: h, lastAt: Date.now() });
      log(`${n}번 테이블 초안 올림(${text.length}자, ${model})${summaryFlags(text).length ? " · 점검 표시: " + summaryFlags(text).join(", ") : ""}`);
    } catch (e) {
      log(`${n}번 테이블 정리 실패: ${e.status ? `AI 오류 ${e.status} ${e.message}` : e.message}. ${RETRY_MS / 60000}분 뒤 다시 시도`);
      clearTimeout(st.timer); st.timer = setTimeout(() => runTable(n, "다시 시도"), RETRY_MS);
    } finally { st.busy = false; }
    if (S.phase === "done" || once) maybeCombine();
  }
  function schedule(n) {
    const st = T.get(n) || {}; T.set(n, st);
    clearTimeout(st.timer);
    if (S.phase === "discussion") {
      // 중간 정리: 메모가 잠시 멈추고, 지난 정리에서 10분이 지났을 때
      const wait = Math.max(QUIET_MS, (st.lastAt || 0) + MID_MS - Date.now());
      st.timer = setTimeout(() => runTable(n, "중간 정리"), wait);
    } else if (S.phase === "done") {
      st.timer = setTimeout(() => runTable(n, "최종 정리"), QUIET_MS / 3);
    }
  }
  async function maybeCombine() {
    const ns = [...S.tables.keys()].filter(n => S.notes.get(n)?.text?.trim());
    const parts = ns.map(n => ({ n, topic: S.topics[S.tables.get(n).topicId] || "", summary: S.sums.get(String(n))?.text || "" }));
    if (!parts.length && once) { log("정리할 서기 메모가 없음"); process.exit(0); }
    if (!parts.length || parts.some(p => !p.summary) || [...T.values()].some(s => s.busy)) return;
    const h = hash(parts.map(p => p.n + p.summary).join("|"));
    if (h === allHash || allBusy) return;
    if (!overwritable(S.sums.get("all"))) { allHash = h; log("전체 종합: 사람이 손댄 종합본이 있어 덮어쓰지 않음"); return; }
    allBusy = true;
    try {
      log(`전체 종합 시작(테이블 ${parts.length}개)`);
      const { text, model } = await ask(client, combinedRequest({ tables: parts }));
      await write("all", text, model);
      allHash = h;
      log(`전체 종합 초안 올림(${text.length}자). 앱 '과정 > 사회적 대화'에서 운영진 2명이 확인·공개해 주세요`);
    } catch (e) {
      log(`전체 종합 실패: ${e.message}`);
    } finally { allBusy = false; }
    if (once) { log("한 번 정리를 마침"); process.exit(0); }
  }

  const started = () => { if (++ready < 5) return; log(`지켜보기 시작: 단계 ${S.phase}, 테이블 ${S.tables.size}개`); if (once) { for (const n of S.tables.keys()) runTable(n, "지금 정리"); setTimeout(maybeCombine, 1000); } };
  const first = new Set();
  const onFirst = key => { if (!first.has(key)) { first.add(key); started(); } };
  F.onSnapshot(F.doc(db, "dialogue", "state"), s => {
    const prev = S.phase; S.phase = s.data()?.phase || "setup";
    if (prev !== S.phase && first.has("state")) { log(`단계 바뀜: ${prev} → ${S.phase}`); if (S.phase === "done") for (const n of S.tables.keys()) schedule(n); }
    onFirst("state");
  }, e => log("진행 상태를 읽지 못함:", e.message));
  F.onSnapshot(F.collection(db, "topics"), s => { S.topics = Object.fromEntries(s.docs.map(d => [d.id, d.data().title])); onFirst("topics"); });
  F.onSnapshot(F.collection(db, "tables"), s => { S.tables = new Map(s.docs.map(d => [Number(d.id), d.data()])); onFirst("tables"); });
  F.onSnapshot(F.collection(db, "summaries"), s => { S.sums = new Map(s.docs.map(d => [d.id, d.data()])); onFirst("sums"); if (S.phase === "done" && !once) maybeCombine(); });
  F.onSnapshot(F.collection(db, "tableNotes"), s => {
    for (const ch of s.docChanges()) {
      const n = Number(ch.doc.id);
      S.notes.set(n, ch.doc.data());
      if (first.has("notes") && !once) schedule(n);
    }
    onFirst("notes");
  }, e => log("서기 메모를 읽지 못함:", e.message));
  process.on("SIGINT", () => { log("끝냄"); process.exit(0); });
}

// 리허설용 가짜 AI: 메모 줄을 형식에 맞춰 옮김(외부 전송·비용 없음)
export const offlineClient = {
  beta: { messages: { stream: req => ({ finalMessage: async () => {
    // 세 칸 메모(2.1.0)는 칸 그대로 옮김: 동의한 점과 다른 의견이 섞이지 않게
    const memo = /<서기_메모>\n([\s\S]*?)\n<\/서기_메모>/.exec(String(req.messages[0].content));
    const part = memo ? splitNote(memo[1]) : null;
    if (part && (part.agree || part.differ)) {
      const list = (body, none) => (body ? body.split("\n").map(l => l.trim()).filter(Boolean).map(l => l.startsWith("-") ? l : "- " + l).join("\n") : none);
      const text = `○ 모인 의견(AI 없이 옮김)\n${list(part.ideas, "- 메모에 적힌 내용 없음")}\n○ 함께 동의한 점\n${list(part.agree, "- 메모상 확인되지 않음")}\n○ 다른 의견(소수 의견)\n${list(part.differ, "- 메모에 따로 적힌 다른 의견 없음")}\n○ 진행자 확인 필요\n- 리허설용 자동 옮김이며 AI 정리가 아님`;
      return { model: "no-ai", stop_reason: "end_turn", content: [{ type: "text", text }], usage: {} };
    }
    const src = String(req.messages[0].content).match(/<(?:서기_메모|테이블[^>]*)>\n([\s\S]*?)\n<\//g) || [];
    const lines = src.flatMap(b => b.split("\n").slice(1, -1)).map(l => l.trim()).filter(Boolean).slice(0, 12);
    const text = `○ 모인 의견(AI 없이 옮김)\n${lines.map(l => l.startsWith("-") || l.startsWith("○") ? l : "- " + l).join("\n")}\n○ 다른 의견(소수 의견)\n- 진행자가 메모를 보고 채워 주세요\n○ 진행자 확인 필요\n- 리허설용 자동 옮김이며 AI 정리가 아님`;
    return { model: "no-ai", stop_reason: "end_turn", content: [{ type: "text", text }], usage: {} };
  } }) } }
};

if (import.meta.url === `file://${process.argv[1]}`) {
  // 자격 증명: 이 노트북에서 'ant auth login'(권장) 또는 ANTHROPIC_API_KEY
  const useAi = flag("--ai") || flag("--sample");
  if (useAi) log("AI 정리 켜짐: Claude API 사용료가 듭니다(추정 소액, 요금 확인 필요). 총괄 결재 뒤에만 쓰세요.");
  else log("AI 없이 메모를 형식에 맞춰 옮깁니다(0원). AI 정리는 --ai");
  const client = useAi ? new (await import("@anthropic-ai/sdk")).default() : offlineClient;
  (flag("--sample") ? sampleRun(client) : liveRun(client)).catch(e => { console.error("중단:", e.message); process.exit(1); });
}
