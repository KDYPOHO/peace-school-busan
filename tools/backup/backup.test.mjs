import test from "node:test";
import assert from "node:assert/strict";
import { createPublicKey, createVerify, generateKeyPairSync } from "node:crypto";
import { decrypt, dumpAll, encrypt, keepLatest, makeKeys, readPublicKey, signJwt, summarize } from "./lib.mjs";

test("암호화한 백업은 맞는 비밀 열쇠·암호로만 열림", () => {
  const { publicKey, privateKey } = makeKeys("시험용-암호-1234567");
  const json = { v: 1, data: { users: [{ id: "users/u1", fields: { name: { stringValue: "가상" } } }] } };
  const file = encrypt(json, publicKey);
  assert.ok(!file.includes("가상"));
  assert.deepEqual(decrypt(file, privateKey, "시험용-암호-1234567"), json);
  assert.throws(() => decrypt(file, privateKey, "틀린-암호-000000"));
  const other = makeKeys("다른-열쇠-암호-9999");
  assert.throws(() => decrypt(file, other.privateKey, "다른-열쇠-암호-9999"));
  const t = JSON.parse(file); t.data = Buffer.from("변조").toString("base64");
  assert.throws(() => decrypt(JSON.stringify(t), privateKey, "시험용-암호-1234567"));
  assert.throws(() => makeKeys("짧음"));
});

test("서비스 계정 토큰 요청 서명이 맞음", () => {
  const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048, privateKeyEncoding: { type: "pkcs8", format: "pem" }, publicKeyEncoding: { type: "spki", format: "pem" } });
  const jwt = signJwt({ client_email: "weekly-backup-test-account", private_key: privateKey }, 1000);
  const [h, b, s] = jwt.split(".");
  assert.deepEqual(JSON.parse(Buffer.from(b, "base64url")), { iss: "weekly-backup-test-account", scope: "https://www.googleapis.com/auth/datastore", aud: "https://oauth2.googleapis.com/token", iat: 1000, exp: 4600 });
  assert.ok(createVerify("RSA-SHA256").update(`${h}.${b}`).verify(createPublicKey(publicKey), Buffer.from(s, "base64url")));
});

test("모음과 하위 모음(빈 부모 문서 포함)을 쪽마다 받음", async () => {
  const base = "http://x/v1/projects/p/databases/(default)/documents";
  const name = id => `projects/p/databases/(default)/documents/${id}`;
  const pages = {
    "users": [{ documents: [{ name: name("users/u1"), fields: { a: { integerValue: "1" } }, createTime: "t" }], nextPageToken: "n2" }, { documents: [{ name: name("users/u2"), fields: {}, createTime: "t" }] }],
    "users/u1/inboxReads": [{ documents: [{ name: name("users/u1/inboxReads/k"), fields: {}, createTime: "t" }] }],
    "tableOpinions": [{ documents: [{ name: name("tableOpinions/1") }] }],
    "tableOpinions/1/opinions": [{ documents: [{ name: name("tableOpinions/1/opinions/u1_1"), fields: { text: { stringValue: "쪽지" } }, createTime: "t" }] }]
  };
  const fetchFn = async (url, opt = {}) => {
    const path = decodeURIComponent(url.slice(base.length + 1).split("?")[0]);
    const tok = new URL(url).searchParams.get("pageToken");
    if (path.endsWith(":listCollectionIds")) {
      const doc = path.slice(0, -":listCollectionIds".length);
      return { ok: true, json: async () => ({ collectionIds: doc === "users/u1" ? ["inboxReads"] : doc === "tableOpinions/1" ? ["opinions"] : [] }) };
    }
    const p = pages[path] || [{}];
    return { ok: true, json: async () => p[tok ? 1 : 0] };
  };
  const dump = await dumpAll({ base, token: "t", fetchFn, collections: ["users", "tableOpinions", "votes"] });
  assert.deepEqual(Object.keys(dump).sort(), ["tableOpinions/1/opinions", "users", "users/u1/inboxReads"]);
  assert.equal(dump.users.length, 2);
  assert.deepEqual(summarize(dump), { users: 2, "users/*/inboxReads": 1, "tableOpinions/*/opinions": 1 });
});

test("최근 8개만 남기고 오래된 백업을 지움", () => {
  const names = Array.from({ length: 10 }, (_, i) => `2027-0${Math.floor(i / 5) + 1}-1${i % 5}.backup.json`).concat(["README.md"]);
  const { keep, drop } = keepLatest(names, 8);
  assert.equal(keep.length, 8); assert.deepEqual(drop, ["2027-01-10.backup.json", "2027-01-11.backup.json"]);
});

test("공개 열쇠는 줄바꿈이 빠져도 읽고, 비밀 열쇠나 엉뚱한 값은 백업 전에 막음", () => {
  const { publicKey, privateKey } = makeKeys("correct horse battery");
  const oneLine = publicKey.replace(/\n/g, " ");
  const bodyOnly = publicKey.replace(/-----[A-Z ]+-----/g, "").trim();
  for (const v of [publicKey, oneLine, bodyOnly, publicKey.replace(/\n/g, "\r\n")]) {
    const txt = decrypt(encrypt({ ok: 1 }, v), privateKey, "correct horse battery");
    assert.deepEqual(txt, { ok: 1 });
  }
  assert.throws(() => readPublicKey(privateKey), /비밀 열쇠/);
  assert.throws(() => readPublicKey('{"type":"service_account"}'), /공개 열쇠 모양이 아니에요/);
  assert.throws(() => readPublicKey(""), /비어/);
});
