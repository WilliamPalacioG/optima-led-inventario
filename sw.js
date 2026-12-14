const CACHE='optima-led-shell-v1';
const FILES=['./','./index.html','./styles.css','./app.js','./api.js','./model.js','./manifest.webmanifest','./assets/logo-original.jpg','./assets/icon-192.png','./assets/icon-512.png','./GUIA.html'];
self.addEventListener('install',event=>event.waitUntil(caches.open(CACHE).then(c=>c.addAll(FILES))));
self.addEventListener('activate',event=>event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('optima-led-shell-')&&k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',event=>{const url=new URL(event.request.url);if(event.request.method!=='GET'||url.origin!==self.location.origin)return;
// La configuración siempre se consulta en red: evita conservar claves antiguas.
if(url.pathname.endsWith('/config.js')){event.respondWith(fetch(event.request).catch(()=>new Response('window.OPTIMA_CONFIG={};',{headers:{'Content-Type':'application/javascript'}})));return;}
if(!FILES.some(p=>new URL(p,self.registration.scope).pathname===url.pathname)&&event.request.mode!=='navigate')return;
event.respondWith(fetch(event.request).then(response=>{if(response.ok){const copy=response.clone();caches.open(CACHE).then(c=>c.put(event.request,copy));}return response;}).catch(async()=>await caches.match(event.request)||(event.request.mode==='navigate'?await caches.match('./index.html'):Response.error())));
});
