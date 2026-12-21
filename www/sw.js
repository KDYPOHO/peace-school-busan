// 앱 껍데기만 캐시 (데이터는 Firebase가 처리). 새 버전은 다음 실행 때 반영.
const C = "psb-v2.1.0";
const SHELL = ["./", "index.html", "css/app.css", "css/shell.css", "css/ui.css", "css/layout.css", "vendor/app.js", "vendor/qr.js", "vendor/firebase.js", "vendor/runtime.js", "js/backend.js", "js/account-deletion.js", "js/config.js", "js/course.js", "js/faq.js", "js/legal.js", "js/councils.js", "js/dialogue.js", "privacy.html", "terms.html", "img/symbol.png", "img/puac-signature-ko.jpg", "img/icon-192.png", "manifest.webmanifest"];
self.addEventListener("install", e => { e.waitUntil(caches.open(C).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener("activate", e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith("psb-") && k !== C).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener("fetch", e => {
  const u = new URL(e.request.url);
  if (e.request.method !== "GET" || u.origin !== location.origin) return;
  // 같은 주소 아래의 소개 누리집(home/, site/)과 시연용 사본(demo/)은 앱 캐시에 넣지 않는다
  const base = new URL(self.registration.scope).pathname;
  if (/^(home|site|demo)(\/|$)/.test(u.pathname.slice(base.length))) return;
  // 네트워크 우선, 실패하면 캐시
  e.respondWith(fetch(e.request).then(r => { const cp = r.clone(); caches.open(C).then(c => c.put(e.request, cp)); return r; }).catch(() => caches.match(e.request)));
});

// 2.1.0 휴대폰 알림(웹): 발송 프로그램이 데이터만 보내면 여기서 알림을 그림. 누르면 앱을 엶
self.addEventListener("push", e => {
  let d = {};
  try { const j = e.data ? e.data.json() : {}; d = j.data || j.notification || j; } catch (err) { d = {}; }
  const title = String(d.title || "한반도 평화 학교").slice(0, 60);
  e.waitUntil(self.registration.showNotification(title, { body: String(d.body || "").slice(0, 200), icon: "img/icon-192.png", badge: "img/icon-192.png", data: { link: d.link || self.registration.scope } }));
});
self.addEventListener("notificationclick", e => {
  e.notification.close();
  const link = (e.notification.data && e.notification.data.link) || self.registration.scope;
  e.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(ws => {
    const w = ws.find(x => x.url.startsWith(self.registration.scope));
    return w ? w.focus() : self.clients.openWindow(link);
  }));
});
