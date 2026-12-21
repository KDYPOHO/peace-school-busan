#!/usr/bin/env node
// 사무처 PC에서: 백업 파일 열기
// 사용: node tools/backup/decrypt.mjs 2027-04-12.backup.json --key backup-private.pem [--summary]
//   --summary 를 붙이면 모음별 문서 수만 보여 주고 파일을 만들지 않음(복구 시험용)
import { readFile, writeFile } from "node:fs/promises";
import { createInterface } from "node:readline";
import { decrypt } from "./lib.mjs";

const [file] = process.argv.slice(2).filter(a => !a.startsWith("--"));
const arg = (k, d = "") => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
if (!file) { console.error("백업 파일 이름을 적어 주세요."); process.exit(1); }
const ask = q => new Promise(res => { const rl = createInterface({ input: process.stdin, output: process.stdout }); rl.question(q, a => { rl.close(); res(a); }); });
const pass = process.env.BACKUP_PASSPHRASE || await ask("비밀 열쇠 암호: ");
const json = decrypt(await readFile(file, "utf8"), await readFile(arg("--key", "backup-private.pem"), "utf8"), pass);
console.log(`백업 시각 ${json.at}`);
for (const [k, v] of Object.entries(json.counts || {})) console.log(` - ${k}: ${v}건`);
if (!process.argv.includes("--summary")) {
  const outName = file.replace(/\.backup\.json$/, "") + ".opened.json";
  await writeFile(outName, JSON.stringify(json, null, 1), { mode: 0o600 });
  console.log(`열었어요: ${outName} (개인정보가 들어 있으니 확인 뒤 지워 주세요)`);
}
