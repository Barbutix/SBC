const CACHE_PREFIX = 'sullias-bull-club-shell-';
const CACHE_NAME = CACHE_PREFIX + 'v33';
const APP_SHELL = ['./', './index.html', './styles.css', './winter.css', './winter.js', './pwa-update.js', './live-matches.css', './live-config.js', './live-matches.js', './player-profiles.js', './app.js', './news-carousel.js', './news-carousel.css', './geolocation.js', './nearby-clubs.js', './club-locations.json', './products.js', './product-carousel.js', './product-refresh.js', './tournament-search.js', './tournament-carousel.js', './local-tournaments.json', './clubs.json', './manifest.webmanifest', './assets/sbc-app-v2-192.png', './assets/sbc-app-v2-512.png', './assets/sbc-app-v2-maskable-512.png', './assets/sbc-logo.png', './assets/sbc-background.jpg', './sources.html'];
self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE_NAME).then(cache => cache.addAll(APP_SHELL.map(path => new Request(new URL(path,self.registration.scope),{cache:'reload'})))));
  self.skipWaiting();
});
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    const previous = keys.filter(key => key.startsWith(CACHE_PREFIX) && key !== CACHE_NAME);
    await Promise.all(previous.map(key => caches.delete(key)));
    await self.clients.claim();
    // Existing installed windows otherwise keep rendering the old HTML until a second launch.
    // Refresh once per upgrade, only inside this app's scope, preserving the current URL and hash.
    if (previous.length) {
      const windows = await self.clients.matchAll({type:'window'});
      await Promise.all(windows.filter(client => client.url.startsWith(self.registration.scope)).map(async client => {
        try {await client.navigate(client.url);} catch { /* A closed or suspended window updates on its next launch. */ }
      }));
    }
  })());
});
self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET' || new URL(request.url).origin !== self.location.origin) return;
  const path = new URL(request.url).pathname;
  // L’adresse du relais peut être ajoutée après la première installation.
  // Toujours relire sa configuration pour ne pas conserver une adresse vide ou ancienne.
  if (path.endsWith('/live-config.js')) {
    event.respondWith((async () => {
      try {
        const response = await fetch(request, {cache:'no-store'});
        if (!response.ok) throw new Error('Configuration unavailable');
        try {
          const cache = await caches.open(CACHE_NAME);
          await cache.put(request, response.clone());
        } catch { /* La configuration reçue reste utilisable même si le cache est plein. */ }
        return response;
      } catch {
        return await caches.match(request) || new Response("window.SBC_LIVE_CONFIG = {endpoint:''};", {
          headers:{'Content-Type':'text/javascript; charset=utf-8'}
        });
      }
    })());
    return;
  }
  if (request.mode === 'navigate' || ['script','style','manifest'].includes(request.destination) || /\.(?:html|css|js|webmanifest)$/.test(path)) {
    event.respondWith((async () => {
      const abort = new AbortController();
      const timeout = setTimeout(()=>abort.abort(),8000);
      try {
        const response = await fetch(request,{cache:'no-store',signal:abort.signal});
        if (!response.ok) throw new Error('Shell unavailable');
        try {await (await caches.open(CACHE_NAME)).put(request,response.clone());} catch {}
        return response;
      } catch {
        return await caches.match(request) || (request.mode === 'navigate' ? await caches.match('./index.html') : null) || Response.error();
      } finally {clearTimeout(timeout);}
    })());
    return;
  }
  if (path.endsWith('/news.json') || path.endsWith('/player-profiles.json') || path.endsWith('/event-candidates.json') || path.endsWith('/equipment.json') || path.endsWith('/local-tournaments.json') || path.endsWith('/club-locations.json') || path.endsWith('/clubs.json')) {
    event.respondWith((async () => {
      try {
        const response = await fetch(request, {cache:'no-store'});
        if (!response.ok) throw new Error('Data unavailable');
        try {
          const cache = await caches.open(CACHE_NAME);
          await cache.put(request, response.clone());
        } catch { /* A full offline cache must not hide a fresh network response. */ }
        return response;
      } catch {
        return await caches.match(request) || new Response('{"error":"offline"}', {status:503, headers:{'Content-Type':'application/json'}});
      }
    })());
    return;
  }
  event.respondWith(caches.match(request).then(cached => cached || fetch(request).then(response => {
    if (response.ok) { const copy = response.clone(); caches.open(CACHE_NAME).then(cache => cache.put(request, copy)); }
    return response;
  }).catch(() => caches.match('./index.html'))));
});
