// NSK-2026 v873 – nätverket först, cache endast som offline-reserv.
const CACHE_NAME = "nsk-team18-v873";
const OFFLINE_ASSETS = [
  "./startsida/", "./app.css?v=873", "./app.js?v=873",
  "./version.js?v=873", "./icon-192.png", "./icon-512.png"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(async (cache) => {
      // En misslyckad förhämtning får inte stoppa uppdateringen.
      await Promise.allSettled(OFFLINE_ASSETS.map((url) => cache.add(url)));
    }).then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(
      keys.filter((key) => key.startsWith("nsk-team18-") && key !== CACHE_NAME)
        .map((key) => caches.delete(key))
    )).then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET" || new URL(req.url).origin !== self.location.origin) return;
  const url = new URL(req.url);
  // Public capability pages must never fall back to the signed-in app.
  if(url.pathname.includes("/slipning/")||url.pathname.endsWith("/sharpening-public.js"))return;
  // deploy.json får aldrig hämtas ur cache: den styr versionskontrollen.
  if (url.pathname.endsWith("/deploy.json") || url.pathname.endsWith("/home-training.js") || url.pathname.endsWith("/svenskalag-home.js")) return;
  // Cachelagra endast filer som hör till denna GitHub Pages-app.
  const scope = new URL(self.registration.scope);
  if (!url.href.startsWith(scope.href)) return;
  event.respondWith((async () => {
    try {
      const response = await fetch(req);
      if (response.ok && response.type === "basic") {
        const cache = await caches.open(CACHE_NAME);
        try { await cache.put(req, response.clone()); } catch (_) { /* nätverkssvaret gäller ändå */ }
      }
      return response;
    } catch (err) {
      const cached = await caches.match(req);
      if (cached) return cached;
      if (req.mode === "navigate") {
        const fallback = await caches.match(new URL("startsida/", scope).href);
        if (fallback) return fallback;
      }
      throw err;
    }
  })());
});

self.addEventListener('push',event=>{
  let payload;try{payload=event.data?.json();}catch{return;}
  if(payload?.title!=='NSK · Lagchatt')return;
  const scope=new URL(self.registration.scope);
  event.waitUntil(self.registration.showNotification(payload.title,{
    body:typeof payload.body==='string'?payload.body:'Nytt meddelande i lagchatten.',
    icon:new URL('icon-192.png',scope).href,tag:'nsk-team-chat',
    data:{nskTeamChat:true},actions:[{action:'open-chat',title:'Öppna och svara'}]
  }));
});
self.addEventListener('notificationclick',event=>{
  if(event.notification.data?.nskTeamChat!==true)return;
  event.notification.close();
  event.waitUntil((async()=>{
    const url=new URL('chatt/',self.registration.scope);
    const existing=(await self.clients.matchAll({type:'window',includeUncontrolled:true})).find(c=>{
      const current=new URL(c.url);
      return current.origin===url.origin&&(current.pathname===url.pathname||(current.searchParams.get('view')||'').startsWith(url.pathname));
    });
    if(existing)return existing.focus();
    return self.clients.openWindow(url.href);
  })());
});
