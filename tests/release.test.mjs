import test from "node:test";
import assert from "node:assert/strict";
import { RELEASE } from "../www/js/release.js";
import { APP } from "../www/js/config.js";

test("새 소식 버전이 앱 버전과 같고, 항목은 짧은 쉬운 말", () => {
  assert.equal(RELEASE.version, APP.version);
  for (const [k, v] of [...RELEASE.member, ...RELEASE.staff]) {
    assert.ok(k.length <= 16, `제목이 길어요: ${k}`);
    assert.ok(v.length <= 120, `설명이 길어요: ${k}`);
  }
});
