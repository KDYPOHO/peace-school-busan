#!/usr/bin/env node
// 매주 자동 암호화 백업 (비공개 저장소 KDYPOHO/peace-school-backup의 GitHub Actions에서 실행)
// 필요한 비밀 값: FIREBASE_SERVICE_ACCOUNT(읽기 전용 서비스 계정 JSON), BACKUP_PUBLIC_KEY(사무처 공개 열쇠)
// 사용: node tools/backup/backup.mjs --out backups/   (에뮬레이터 시험: --emulator 127.0.0.1:8080 --project demo-hanbando-school)
import { mkdir, readdir, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { accessToken, dumpAll, encrypt, keepLatest, readPublicKey, summarize } from "./lib.mjs";

const arg = (k, d = "") => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const out = arg("--out", "backups");
const emulator = arg("--emulator");
const keep = Number(arg("--keep", "8"));
if (!process.env.BACKUP_PUBLIC_KEY) { console.error("BACKUP_PUBLIC_KEY 비밀 값이 없어요. docs/BACKUP.ko.md 1단계를 확인해 주세요."); process.exit(2); }
let pub;
try { pub = readPublicKey(process.env.BACKUP_PUBLIC_KEY); } catch (e) { console.error(e.message); process.exit(2); }

let base, token;
if (emulator) {
  const project = arg("--project", "demo-hanbando-school");
  base = `http://${emulator}/v1/projects/${project}/databases/(default)/documents`; token = "owner";
} else {
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT;
  if (!raw) { console.error("FIREBASE_SERVICE_ACCOUNT 비밀 값이 없어요. docs/BACKUP.ko.md 2단계를 확인해 주세요."); process.exit(2); }
  const sa = JSON.parse(raw);
  base = `https://firestore.googleapis.com/v1/projects/${sa.project_id}/databases/(default)/documents`;
  token = await accessToken(sa);
}
const dump = await dumpAll({ base, token });
const day = new Date(Date.now() + 9 * 3600_000).toISOString().slice(0, 10); // 한국 날짜
const sum = summarize(dump);
await mkdir(out, { recursive: true });
await writeFile(join(out, `${day}.backup.json`), encrypt({ v: 1, at: new Date().toISOString(), counts: sum, data: dump }, pub));
const { drop } = keepLatest(await readdir(out), keep);
for (const f of drop) await rm(join(out, f));
// 기록에는 모음별 문서 수만 남김(개인정보 없음)
console.log(`백업 ${day}: ${Object.entries(sum).map(([k, v]) => `${k} ${v}`).join(", ") || "자료 없음"}`);
console.log(`보관: 최근 ${keep}개, 지운 파일 ${drop.length}개`);
