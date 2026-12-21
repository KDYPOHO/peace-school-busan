#!/usr/bin/env node
// 복구 시험: 연 백업(.opened.json)을 Firebase 에뮬레이터에 되살림 (실제 서비스에는 쓰지 않음)
// 사용: FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 node tools/backup/restore.mjs 2027-04-12.opened.json
// 실제 서비스 복구는 docs/BACKUP.ko.md 5장 절차(총괄 결재 + 관리자 2인 확인)를 따름
import { readFile } from "node:fs/promises";
import { restore } from "./lib.mjs";

const host = process.env.FIRESTORE_EMULATOR_HOST;
if (!host || !/^(127\.0\.0\.1|localhost):\d+$/.test(host)) { console.error("에뮬레이터(FIRESTORE_EMULATOR_HOST=127.0.0.1:포트)에만 되살려요."); process.exit(1); }
const project = process.env.PSB_PROJECT || "demo-hanbando-school";
const [file] = process.argv.slice(2);
const json = JSON.parse(await readFile(file, "utf8"));
const n = await restore(json.data || {}, `http://${host}/v1/projects/${project}/databases/(default)/documents`);
console.log(`에뮬레이터에 문서 ${n}건을 되살렸어요.`);
