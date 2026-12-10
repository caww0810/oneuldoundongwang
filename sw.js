// 서비스 워커: 인터넷이 끊겨도 앱 화면이 열리도록 파일을 기기에 보관한다.
// 새 버전을 올리면 CACHE 이름의 번호를 바꾼다 (js/version.js와 같게).
const CACHE = 'oneuldoundongwang-0.1.0-a15';
const SHELL = [
  './', 'index.html', 'manifest.webmanifest', 'css/app.css', 'js/app.js', 'js/date.js', 'js/defaults.js', 'js/exercises.js', 'js/icons.js', 'js/media.js', 'js/names.js', 'js/progress.js', 'js/recorder.js', 'js/store.js', 'js/ui.js', 'js/version.js', 'js/ai/gemini.js', 'js/ai/index.js', 'js/ai/usage.js', 'js/views/add.js', 'js/views/aierror.js', 'js/views/capture.js', 'js/views/exform.js', 'js/views/gym.js', 'js/views/home.js', 'js/views/log.js', 'js/views/places.js', 'js/views/quota.js', 'js/views/settings.js', 'js/views/working.js', 'js/views/workout.js', 'js/prompts/equip.js', 'js/prompts/recommend.js', 'js/prompts/buy.js', 'js/prompts/gear.js', 'js/prompts/gearbuy.js', 'js/gear.js', 'js/views/gearbox.js', 'js/track.js', 'js/map.js', 'js/views/runmap.js', 'vendor/leaflet/leaflet.js', 'vendor/leaflet/leaflet.css', 'js/i18n/index.js', 'js/i18n/ko.js', 'icons/icon.svg', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png'
];

self.addEventListener('install', (e) => {
  // cache: 'reload' = 휴대폰에 남은 예전 파일이 아니라 GitHub에서 새로 받아 보관한다.
  e.waitUntil(caches.open(CACHE)
    .then((c) => c.addAll(SHELL.map((u) => new Request(u, { cache: 'reload' }))))
    .then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// 같은 사이트의 파일: 인터넷이 되면 새로 받고(그래야 수정이 바로 보임), 안 되면 보관본을 쓴다.
// AI 서버 요청 등 다른 사이트는 건드리지 않는다.
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== self.location.origin) return;
  // cache: 'no-cache' = 매번 GitHub에 "바뀌었나?"를 물어본다. 이게 없으면 GitHub Pages가 10분 동안
  // 예전 파일을 그대로 쓰게 해서, 새 파일과 예전 파일이 섞여 앱이 빈 화면이 될 수 있다 (D27).
  const fresh = e.request.mode === 'navigate' ? fetch(e.request, { cache: 'no-cache' }) : fetch(e.request.url, { cache: 'no-cache', credentials: 'same-origin' });
  e.respondWith(
    fresh
      .then((res) => {
        const copy = res.clone();
        caches.open(CACHE).then((c) => c.put(e.request, copy));
        return res;
      })
      .catch(() => caches.match(e.request, { ignoreSearch: true }))
  );
});
