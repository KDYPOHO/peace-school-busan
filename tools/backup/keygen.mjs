#!/usr/bin/env node
// 사무처 PC에서 한 번만: 백업 열쇠 한 쌍 만들기
// 공개 열쇠(backup-public.pem)는 GitHub 비밀 값 BACKUP_PUBLIC_KEY에 넣고,
// 비밀 열쇠(backup-private.pem)와 암호는 사무처 PC·USB에만 보관(저장소·메신저에 올리지 않음)
import { writeFile, access } from "node:fs/promises";
import { createInterface } from "node:readline";
import { makeKeys } from "./lib.mjs";

const ask = q => new Promise(res => { const rl = createInterface({ input: process.stdin, output: process.stdout }); rl.question(q, a => { rl.close(); res(a); }); });
for (const f of ["backup-private.pem", "backup-public.pem"]) if (await access(f).then(() => true, () => false)) { console.error(`${f}이(가) 이미 있어요. 덮어쓰지 않아요.`); process.exit(1); }
const pass = await ask("비밀 열쇠 암호(12자 이상, 잊으면 백업을 열 수 없음): ");
const again = await ask("암호 다시 입력: ");
if (pass !== again) { console.error("두 암호가 달라요."); process.exit(1); }
const { publicKey, privateKey } = makeKeys(pass);
await writeFile("backup-private.pem", privateKey, { mode: 0o600 });
await writeFile("backup-public.pem", publicKey);
console.log("만들었어요: backup-public.pem(GitHub에 넣을 것), backup-private.pem(사무처만 보관)");
