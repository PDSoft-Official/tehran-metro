const BUILD = 'tehran-metro-1.2-pwa-15';
const SCOPE = new URL(self.registration.scope);
const CACHE_PREFIX = 'pdsoft-metro-release:' + SCOPE.pathname + ':';
const CACHE = CACHE_PREFIX + BUILD;
const UPDATE_RECEIPT = './_metro-internal-update-receipt';
const SCRIPT = './pwa.js?v=' + BUILD;
// IRANSansXVF and the channel invitation are embedded in index.html.
const ROUTE_ASSETS = ['./route-guide.css','./route-glass.js','./route-guide.js'];
const ASSETS = ['./index.html', SCRIPT, ...ROUTE_ASSETS.map(path=>path+'?v='+BUILD),
  './manifest.webmanifest','./icon-v3-192.png','./icon-v3-512.png'];
const local = path => new URL(path,SCOPE).href;
const read = (cache,path) => cache.match(local(path));
self.addEventListener('install', event => event.waitUntil((async () => {
  const replacesRelease = Boolean(self.registration.active);
  const responses = await Promise.all(ASSETS.map(path => fetch(local(path), {cache:'reload'})));
  if (responses.some(r => !r.ok || r.redirected)) throw Error('Release assets unavailable');
  // Reject a stale shell or an HTML fallback for a missing script or style.
  const types = ['text/html','javascript','text/css','javascript','javascript'];
  if (types.some((type,i)=>!(responses[i].headers.get('content-type') || '').includes(type))) {
    throw Error('Unexpected release asset type');
  }
  await responses[5].clone().json();
  const [html,js] = await Promise.all(responses.slice(0,2).map(r=>r.clone().text()));
  if (!html.includes('data-metro-build="'+BUILD+'"') || !js.includes("const BUILD = '"+BUILD+"'")) {
    throw Error('Mixed release assets');
  }
  if (!html.includes(SCRIPT) || ROUTE_ASSETS.some(path=>!html.includes(path))) {
    throw Error('Incomplete release shell');
  }
  const cache = await caches.open(CACHE);
  try {
    await Promise.all(ASSETS.map((path,i)=>cache.put(local(path),responses[i])));
    if (replacesRelease) await cache.put(local(UPDATE_RECEIPT), new Response('upgraded'));
  } catch (error) {
    await caches.delete(CACHE);
    throw error;
  }
})()));
self.addEventListener('message', event => {
  if (event.data === 'ACTIVATE_UPDATE') event.waitUntil(self.skipWaiting());
  if (event.data?.type === 'GET_VERSION' && event.ports[0]) {
    event.waitUntil(caches.open(CACHE).then(async cache => {
      const files = await Promise.all(ASSETS.map(path=>read(cache,path)));
      const upgraded = Boolean(await read(cache, UPDATE_RECEIPT));
      event.ports[0].postMessage({version:BUILD,ready:files.every(Boolean),upgraded});
    })
      .catch(()=>event.ports[0].postMessage({version:BUILD,ready:false})));
  }
});
self.addEventListener('activate', event => event.waitUntil((async () => {
  await self.clients.claim();
  const keys = await caches.keys();
  const legacy = /^tehran-metro-(?:1\.0-pwa-9|1\.5-pwa-8)$/;
  await Promise.all(keys.filter(key=>key!==CACHE &&
    (key.startsWith(CACHE_PREFIX) || (SCOPE.pathname==='/tehran-metro/' && legacy.test(key))))
    .map(key=>caches.delete(key)));
})()));
self.addEventListener('fetch',event=>{
  const url=new URL(event.request.url);
  if(event.request.method!=='GET'||url.origin!==SCOPE.origin||!url.pathname.startsWith(SCOPE.pathname))return;
  // The legacy preview announcement endpoint remains network-only.
  if (url.pathname.endsWith('/announcement.json') || url.pathname.endsWith('/manage-announcement')) return;
  if(event.request.mode==='navigate'&&(url.pathname===SCOPE.pathname||url.pathname===new URL('index.html',SCOPE).pathname)){
    event.respondWith(caches.open(CACHE).then(cache=>read(cache,'index.html')).then(r=>r||fetch(event.request)));
    return;
  }
  const asset = ASSETS.find(path=>local(path)===url.href) ||
    ROUTE_ASSETS.find(path=>local(path)===url.href)?.concat('?v=',BUILD);
  if (!asset) return;
  event.respondWith(caches.open(CACHE).then(cache=>read(cache,asset)).then(r=>r||fetch(event.request)));
});
