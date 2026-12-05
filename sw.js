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
  if(url.pathname.startsWith("/api/"))return;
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

// One serialized store keeps late pushes from undoing newer read state.
let badgeQueue=Promise.resolve();
function updateNskBadge(badge,source) {
  const operation=badgeQueue.catch(()=>{}).then(async()=>{
    const nav=self.navigator;
    if(typeof nav?.setAppBadge!=="function")return;
    const cache=await caches.open("nsk-chat-icon-state-v1");
    const key=new URL("nsk-chat-icon-state-v1",self.registration.scope).href;
    const saved=await cache.match(key), last=saved?await saved.json():null;
    if(source==="logout"){
      await cache.put(key,Response.json({inactive:true}));
      await nav.clearAppBadge?.();return;
    }
    const natural=x=>Number.isSafeInteger(x)&&x>=0;
    if(!badge||typeof badge.account!=="string"||!badge.account||![badge.latest,badge.seen,badge.count].every(natural)||badge.count>badge.latest)return;
    if(source==="push"&&(last?.inactive||last?.account&&last.account!==badge.account))return;
    if(last?.account===badge.account&&(badge.latest<last.latest||badge.seen<last.seen))return;
    await cache.put(key,Response.json(badge));
    if(badge.count===0&&typeof nav.clearAppBadge==="function")await nav.clearAppBadge();
    else await nav.setAppBadge(badge.count);
  });
  badgeQueue=operation.catch(()=>{});
  return badgeQueue;
}
self.addEventListener("message",event=>{
  if(event.data?.type!=="nsk-chat-icon-badge"||!event.source?.url)return;
  if(new URL(event.source.url).origin!==new URL(self.registration.scope).origin)return;
  event.waitUntil(updateNskBadge(event.data.badge,event.data.clear===true?"logout":"page"));
});

self.addEventListener('push',event=>{
  let payload;try{payload=event.data?.json();}catch{return;}
  if(payload?.title!=='NSK · Lagchatt')return;
  const scope=new URL(self.registration.scope);
  event.waitUntil(Promise.all([updateNskBadge(payload.badge,"push"),self.registration.showNotification(payload.title,{
    body:typeof payload.body==='string'?payload.body:'Nytt meddelande i lagchatten.',
    icon:new URL('icon-192.png',scope).href,tag:'nsk-team-chat',
    data:{nskTeamChat:true},actions:[{action:'open-chat',title:'Öppna och svara'}]
  })]));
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
