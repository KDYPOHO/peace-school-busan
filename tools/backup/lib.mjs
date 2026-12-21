// 앱 자료 암호화 백업 공통 함수 (Node 기본 기능만 사용, 추가 패키지 없음)
// 근거: 앱 세부 계획서 4장 12번(전체 자료 백업), 2026. 12. 21. 총괄 결정: 자동 암호화 백업 + 비공개 저장소 보관
import { constants, createCipheriv, createDecipheriv, createPrivateKey, createPublicKey, createSign, generateKeyPairSync, privateDecrypt, publicEncrypt, randomBytes } from "node:crypto";
import { gunzipSync, gzipSync } from "node:zlib";

// 백업할 모음. 아래 모음의 문서 밑에 있는 하위 모음도 함께 받음
export const COLLECTIONS = ["staff", "judgeInvites", "stats", "users", "onlineCodes", "lectureLinks", "surveys", "certs", "purgeLog", "attendance", "courseSchedule", "deepApps", "deepSeats", "deepAssign", "rollcall", "notices", "deepNotices", "questions", "scores", "dialogue", "topics", "votes", "tables", "tableAssign", "tableNotes", "summaries", "tableOpinions", "dlgSurveys", "auditLog", "errorLog"];
export const WITH_CHILDREN = new Set(["users", "tableOpinions"]);
export const ALG = "RSA-OAEP-256+A256GCM";

// ───────── 암호화: 파일마다 새 AES-256-GCM 열쇠, 그 열쇠는 사무처 공개 열쇠(RSA-OAEP-SHA256)로 감쌈 ─────────
// 비밀 열쇠(복호화용)는 사무처 PC에만 있고, GitHub에는 공개 열쇠만 둠
// 비밀 값으로 붙여 넣은 공개 열쇠를 읽음. 줄바꿈이 빠지거나 머리줄 없이 붙여 넣은 경우도 받아 주고,
// 비밀 열쇠를 잘못 넣었거나 다른 내용이면 백업 전에 쉬운 말로 멈춤(자료를 받기 전에 확인)
export function readPublicKey(text) {
  const t = String(text || "").replace(/\r/g, "").trim();
  if (!t) throw new Error("BACKUP_PUBLIC_KEY가 비어 있어요");
  if (/PRIVATE KEY/.test(t)) throw new Error("BACKUP_PUBLIC_KEY에 비밀 열쇠(backup-private.pem)가 들어 있어요. 비밀 값을 지우고 backup-public.pem 내용으로 다시 넣고, 비밀 열쇠는 새로 만드는 것이 안전해요");
  const body = t.replace(/-----(BEGIN|END) [A-Z ]+-----/g, "").replace(/\s+/g, "");
  if (!/^[A-Za-z0-9+/=]{200,}$/.test(body)) throw new Error("BACKUP_PUBLIC_KEY가 공개 열쇠 모양이 아니에요. backup-public.pem 내용 전체('-----BEGIN PUBLIC KEY-----'부터 끝줄까지)를 다시 넣어 주세요");
  const pem = `-----BEGIN PUBLIC KEY-----\n${body.match(/.{1,64}/g).join("\n")}\n-----END PUBLIC KEY-----\n`;
  let key;
  try { key = createPublicKey(pem); } catch (e) { throw new Error("BACKUP_PUBLIC_KEY를 공개 열쇠로 읽지 못했어요. backup-public.pem 내용 전체를 다시 넣어 주세요"); }
  if (key.asymmetricKeyType !== "rsa" || key.asymmetricKeyDetails?.modulusLength < 3072) throw new Error("BACKUP_PUBLIC_KEY가 RSA 3072비트 이상 공개 열쇠가 아니에요");
  return key;
}
export function encrypt(json, publicKeyPem) {
  const pub = typeof publicKeyPem === "string" ? readPublicKey(publicKeyPem) : publicKeyPem;
  const key = randomBytes(32), iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", key, iv);
  const data = Buffer.concat([c.update(gzipSync(Buffer.from(JSON.stringify(json)))), c.final()]);
  const wrapped = publicEncrypt({ key: pub, padding: constants.RSA_PKCS1_OAEP_PADDING, oaepHash: "sha256" }, key);
  return JSON.stringify({ v: 1, alg: ALG, key: wrapped.toString("base64"), iv: iv.toString("base64"), tag: c.getAuthTag().toString("base64"), data: data.toString("base64") });
}
export function decrypt(fileText, privateKeyPem, passphrase) {
  const f = JSON.parse(fileText);
  if (f.v !== 1 || f.alg !== ALG) throw new Error("알 수 없는 백업 형식");
  const priv = createPrivateKey({ key: privateKeyPem, passphrase });
  const key = privateDecrypt({ key: priv, padding: constants.RSA_PKCS1_OAEP_PADDING, oaepHash: "sha256" }, Buffer.from(f.key, "base64"));
  const d = createDecipheriv("aes-256-gcm", key, Buffer.from(f.iv, "base64"));
  d.setAuthTag(Buffer.from(f.tag, "base64"));
  return JSON.parse(gunzipSync(Buffer.concat([d.update(Buffer.from(f.data, "base64")), d.final()])).toString());
}
// 열쇠 한 쌍 만들기. 비밀 열쇠는 암호(passphrase)로 잠금
export function makeKeys(passphrase) {
  if (!passphrase || passphrase.length < 12) throw new Error("암호는 12자 이상");
  return generateKeyPairSync("rsa", {
    modulusLength: 4096,
    publicKeyEncoding: { type: "spki", format: "pem" },
    privateKeyEncoding: { type: "pkcs8", format: "pem", cipher: "aes-256-cbc", passphrase }
  });
}

// ───────── 접속: 서비스 계정(읽기 전용 권장)으로 Google 접속 토큰 받기 ─────────
const b64url = b => Buffer.from(b).toString("base64url");
export function signJwt(sa, now = Math.floor(Date.now() / 1000), scope = "https://www.googleapis.com/auth/datastore") {
  const head = b64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const body = b64url(JSON.stringify({ iss: sa.client_email, scope, aud: "https://oauth2.googleapis.com/token", iat: now, exp: now + 3600 }));
  const sig = createSign("RSA-SHA256").update(`${head}.${body}`).sign(sa.private_key);
  return `${head}.${body}.${b64url(sig)}`;
}
export async function accessToken(sa, fetchFn = fetch, scope) {
  const r = await fetchFn("https://oauth2.googleapis.com/token", {
    method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: signJwt(sa, undefined, scope) })
  });
  if (!r.ok) throw new Error(`접속 토큰 실패 (${r.status})`);
  return (await r.json()).access_token;
}

// ───────── 받기: Firestore REST로 모음별 문서 전부(형식 그대로) ─────────
// base = https://firestore.googleapis.com/v1/projects/{id}/databases/(default)/documents (또는 에뮬레이터 주소)
export async function dumpAll({ base, token, fetchFn = fetch, collections = COLLECTIONS }) {
  const H = { Authorization: `Bearer ${token}` };
  const rel = name => name.slice(name.indexOf("/documents/") + "/documents/".length);
  async function list(path) {
    const out = []; let pageToken = "";
    do {
      const q = new URLSearchParams({ pageSize: "300", showMissing: "true" }); if (pageToken) q.set("pageToken", pageToken);
      const r = await fetchFn(`${base}/${path}?${q}`, { headers: H });
      if (!r.ok) throw new Error(`${path} 받기 실패 (${r.status})`);
      const j = await r.json(); out.push(...(j.documents || [])); pageToken = j.nextPageToken || "";
    } while (pageToken);
    return out;
  }
  async function children(docPath) {
    const r = await fetchFn(`${base}/${docPath}:listCollectionIds`, { method: "POST", headers: { ...H, "Content-Type": "application/json" }, body: JSON.stringify({ pageSize: 100 }) });
    if (!r.ok) throw new Error(`${docPath} 하위 모음 확인 실패 (${r.status})`);
    return (await r.json()).collectionIds || [];
  }
  const result = {};
  async function walk(path, deep) {
    const docs = await list(path);
    const real = docs.filter(d => d.fields || d.createTime);
    if (real.length) result[path] = real.map(d => ({ id: rel(d.name), fields: d.fields || {}, createTime: d.createTime, updateTime: d.updateTime }));
    if (!deep) return;
    for (const d of docs) for (const c of await children(rel(d.name))) await walk(`${rel(d.name)}/${c}`, false);
  }
  for (const c of collections) await walk(c, WITH_CHILDREN.has(c));
  return result;
}
export const counts = dump => Object.fromEntries(Object.entries(dump).map(([k, v]) => [k, v.length]));
// 하위 모음은 묶어서 셈: users/{uid}/inboxReads → users/*/inboxReads
export function summarize(dump) {
  const s = {};
  for (const [k, v] of Object.entries(dump)) { const key = k.split("/").map((p, i) => (i % 2 ? "*" : p)).join("/"); s[key] = (s[key] || 0) + v.length; }
  return s;
}
// 날짜별 파일 중 최근 n개만 남김(이름 YYYY-MM-DD 순)
export function keepLatest(names, n = 8) {
  const sorted = names.filter(x => /^\d{4}-\d{2}-\d{2}\.backup\.json$/.test(x)).sort();
  return { keep: sorted.slice(-n), drop: sorted.slice(0, Math.max(0, sorted.length - n)) };
}

// 복구 시험: 받은 형식 그대로 에뮬레이터에 다시 씀(base는 에뮬레이터 주소만)
export async function restore(data, base, fetchFn = fetch) {
  let n = 0;
  for (const docs of Object.values(data)) for (const d of docs) {
    const r = await fetchFn(`${base}/${d.id}`, { method: "PATCH", headers: { Authorization: "Bearer owner", "Content-Type": "application/json" }, body: JSON.stringify({ fields: d.fields }) });
    if (!r.ok) throw new Error(`${d.id} 되살리기 실패 (${r.status})`);
    n++;
  }
  return n;
}
