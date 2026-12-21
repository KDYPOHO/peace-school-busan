#!/usr/bin/env node
// 30분마다: 예약 공지 게시 + 휴대폰 알림(비공개 저장소 KDYPOHO/peace-school-backup의 GitHub Actions에서 실행)
// 필요한 비밀 값: FIREBASE_NOTIFY_ACCOUNT(알림 전용 서비스 계정 JSON: Cloud Datastore 사용자 + Firebase Cloud Messaging API 관리자)
import { accessToken } from "../backup/lib.mjs";
import { runOnce } from "./lib.mjs";

const raw = process.env.FIREBASE_NOTIFY_ACCOUNT;
if (!raw) { console.error("FIREBASE_NOTIFY_ACCOUNT 비밀 값이 없어요. docs/NOTIFY.ko.md를 확인해 주세요."); process.exit(2); }
const sa = JSON.parse(raw);
const token = await accessToken(sa, fetch, "https://www.googleapis.com/auth/datastore https://www.googleapis.com/auth/firebase.messaging");
await runOnce({ base: `https://firestore.googleapis.com/v1/projects/${sa.project_id}/databases/(default)/documents`, project: sa.project_id, token });
