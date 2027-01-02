/* 오키도키 붕어빵 앱 서비스 워커 (scope: ./owner/, GitHub Pages 하위 경로 대응) */
const CACHE_PREFIX = "okoki-fb-owner-";
const CACHE_VERSION = "v4";
const CACHE_NAME = CACHE_PREFIX + CACHE_VERSION;
/* SW 파일 위치 기준 상대 경로 — GitHub Pages 프로젝트 페이지(/<repo>/)에서도 그대로 동작합니다. */
const SCOPE_ROOT = new URL("./", self.location.href).href;
const SHELL = [
  "./",
  "./index.html",
  "./manifest.json",
  "../icons/owner-192.png",
  "../icons/owner-512.png",
  "../js/store.js",
  "../js/pricing.js",
  "../js/firebase-config.js"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(SHELL))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys.filter((k) => k.startsWith(CACHE_PREFIX) && k !== CACHE_NAME).map((k) => caches.delete(k))
      ))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  // Firebase · gstatic CDN 등 다른 출처 요청은 서비스 워커가 건드리지 않습니다.
  if (url.origin !== self.location.origin) return;

  if (req.mode === "navigate") {
    // 페이지 이동: 네트워크 우선, 오프라인이면 캐시된 앱 껍데기
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res && res.ok) cachePut(req, res.clone());
          return res;
        })
        .catch(() => caches.match(req).then((hit) => hit || caches.match(SCOPE_ROOT)))
    );
    return;
  }

  // 같은 출처 정적 파일: 네트워크 우선(수정 즉시 반영) + 오프라인일 때 캐시 fallback
  event.respondWith(
    fetch(req)
      .then((res) => {
        if (res && res.ok && res.type === "basic") cachePut(req, res.clone());
        return res;
      })
      .catch(() => caches.match(req).then((hit) => hit || Response.error()))
  );
});

/* 알림 탭 → 열려 있는 사장님 화면(/owner/)으로 포커스, 없으면 새 창으로 열기 */
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const scopeUrl = new URL(SCOPE_ROOT);
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        try {
          const url = new URL(client.url);
          if (url.origin !== scopeUrl.origin) continue;
          if (url.pathname.indexOf(scopeUrl.pathname) !== 0) continue;
          if (typeof client.focus === "function") return client.focus();
        } catch (e) {}
      }
      if (self.clients.openWindow) return self.clients.openWindow(SCOPE_ROOT);
      return undefined;
    })
  );
});

function cachePut(req, res) {
  caches.open(CACHE_NAME).then((cache) => cache.put(req, res)).catch(() => {});
}
