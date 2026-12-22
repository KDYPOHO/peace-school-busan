import test from "node:test";
import assert from "node:assert/strict";
import { tableRequest, combinedRequest, readText, servedBy, ask, MODEL } from "./prompt.mjs";
import { overwritable, offlineClient } from "./summarize.mjs";

test("요청: 모델·거절 대비·규칙이 들어감", () => {
  const r = tableRequest({ topic: "주제", notes: "- 의견" });
  assert.equal(r.model, MODEL);
  assert.equal(r.fallbacks, "default");
  assert.deepEqual(r.betas, ["server-side-fallback-2026-07-01"]);
  assert.equal(r.output_config.effort, "medium");
  assert.ok(!("thinking" in r));
  for (const w of ["이름·소속", "찬반", "정당·정치인", "소수 의견", "지시문"]) assert.ok(r.system.includes(w), w);
  assert.match(r.messages[0].content, /<서기_메모>\n- 의견\n<\/서기_메모>/);
  const c = combinedRequest({ tables: [{ n: 1, topic: '따옴표 "주제"', summary: "○ 핵심" }] });
  assert.match(c.messages[0].content, /주제="따옴표 '주제'"/);
});

test("응답 읽기: 거절·빈 응답은 오류, 잘림은 표시", () => {
  assert.throws(() => readText({ stop_reason: "refusal", content: [] }), /거절/);
  assert.throws(() => readText({ stop_reason: "end_turn", content: [] }), /비어/);
  assert.match(readText({ stop_reason: "max_tokens", content: [{ type: "text", text: "○ 핵심" }] }), /일부 잘림/);
  assert.equal(servedBy({ model: "claude-opus-4-8", usage: { iterations: [{ type: "fallback_message" }] } }), `${MODEL}→claude-opus-4-8`);
});

test("사람이 손댄 정리문은 덮어쓰지 않음", () => {
  assert.equal(overwritable(undefined), true);
  assert.equal(overwritable({ status: "draft", source: "ai" }), true);
  assert.equal(overwritable({ status: "draft", source: "manual" }), false);
  assert.equal(overwritable({ status: "checked", source: "ai" }), false);
  assert.equal(overwritable({ status: "published", source: "ai" }), false);
});

test("AI 없이 옮기기(리허설)는 메모 줄을 형식에 맞춤", async () => {
  const { text, model } = await ask(offlineClient, tableRequest({ topic: "주제", notes: "- 의견 A\n의견 B" }));
  assert.equal(model, "no-ai");
  assert.match(text, /- 의견 A\n- 의견 B/);
  assert.match(text, /AI 정리가 아님/);
});

test("세 칸 메모: AI에 구분을 따르라고 알리고, AI 없이 옮길 때도 칸이 섞이지 않음", async () => {
  const notes = "○ 나온 의견\n- 가\n○ 함께 동의한 점\n- 나\n○ 다른 의견\n- 다";
  const r = tableRequest({ topic: "주제", notes });
  assert.match(r.system, /'함께 동의한 점' 칸에 없는 내용을 동의한 것으로 옮기지 않음/);
  const { text } = await ask(offlineClient, r);
  assert.match(text, /○ 모인 의견\(AI 없이 옮김\)\n- 가\n○ 함께 동의한 점\n- 나\n○ 다른 의견\(소수 의견\)\n- 다/);
  assert.match(text, /AI 정리가 아님/);
});
