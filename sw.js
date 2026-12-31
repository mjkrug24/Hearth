// CACHE and ASSETS are filled in by scripts/service-worker.mjs when sw.js is served or built.
const CACHE='hearth-shell-dev';
const ASSETS=[];
// Item pictures never change under the same name, so each is downloaded once and kept across updates.
const PICTURES='hearth-item-pictures-1';
self.addEventListener('install',e=>{e.waitUntil(caches.open(CACHE).then(cache=>cache.addAll(ASSETS)));self.skipWaiting();});
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('hearth-shell-')&&k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',e=>{
 const url=new URL(e.request.url);
 // Opening "/" with a query (something shared to Hearth) falls back to the cached app offline; the
 // query URL itself is never cached.
 if(e.request.mode==='navigate'&&url.origin===location.origin&&url.pathname==='/'&&url.search){e.respondWith(fetch(e.request).catch(()=>caches.match('/')));return;}
 if(e.request.method==='GET'&&url.origin===location.origin&&!url.search&&url.pathname.startsWith('/images/items/')){
  e.respondWith(caches.open(PICTURES).then(async cache=>{
   const saved=await cache.match(e.request);if(saved)return saved;
   const response=await fetch(e.request);if(response.ok)await cache.put(e.request,response.clone()).catch(()=>{});
   return response;
  }));return;
 }
 if(e.request.method!=='GET'||url.origin!==location.origin||url.search||!ASSETS.includes(url.pathname))return;
 e.respondWith(fetch(e.request).then(response=>{if(response.ok){const copy=response.clone();caches.open(CACHE).then(c=>c.put(e.request,copy));}return response;}).catch(()=>caches.match(e.request)));
});
// Notifications from Hearth's server (api/_lib/notify.js). Browsers insist that each one received is shown.
self.addEventListener('push',e=>{
 let message={};try{message=e.data?.json()||{};}catch{/* Shown as a plain notice. */}
 const {title='Hearth',body='',tag,url='/',urgent=false}=message;
 e.waitUntil(self.registration.showNotification(title,{body,tag,renotify:!!tag,requireInteraction:!!urgent,icon:'/icon-192.png',data:{url},...urgent?{vibrate:[300,150,300,150,300]}:{}}));
});
self.addEventListener('notificationclick',e=>{
 e.notification.close();
 const target=new URL(e.notification.data?.url||'/',location.origin);if(target.origin!==location.origin)return;
 e.waitUntil((async()=>{
  const open=(await self.clients.matchAll({type:'window'})).find(client=>new URL(client.url).pathname==='/');
  if(!open)return self.clients.openWindow(target.href);
  // The page moves itself, so nothing half typed is lost to a reload.
  await open.focus();open.postMessage({hearthOpen:target.hash});
 })());
});
