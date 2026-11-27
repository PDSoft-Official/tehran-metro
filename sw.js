const BUILD = 'tehran-metro-1.0-pwa-10';
const SCOPE = new URL(self.registration.scope);
const CACHE_PREFIX = 'pdsoft-metro-release:' + SCOPE.pathname + ':';
const CACHE = CACHE_PREFIX + BUILD;
const SCRIPT = './pwa.js?v=' + BUILD;
const ASSETS = ['./index.html', SCRIPT, './manifest.webmanifest', './icon-v3-192.png', './icon-v3-512.png'];
const local = path => new URL(path,SCOPE).href;
const read = (cache,path) => cache.match(local(path));
self.addEventListener('install', event => event.waitUntil((async () => {
  const cache = await caches.open(CACHE);
  const responses = await Promise.all(ASSETS.map(path => fetch(local(path), {cache:'reload'})));
  if (responses.some(r => !r.ok)) throw Error('Release assets unavailable');
  const [html,js] = await Promise.all(responses.slice(0,2).map(r=>r.clone().text()));
  if (!html.includes('data-metro-build="'+BUILD+'"') || !js.includes("const BUILD = '"+BUILD+"'")) {
    throw Error('Mixed release assets');
  }
  await Promise.all(ASSETS.map((path,i)=>cache.put(local(path),responses[i])));
})()));
self.addEventListener('message', event => {
  if (event.data === 'ACTIVATE_UPDATE') event.waitUntil(self.skipWaiting());
  if (event.data?.type === 'GET_VERSION' && event.ports[0]) {
    event.waitUntil(caches.open(CACHE).then(cache=>Promise.all([read(cache,'index.html'),read(cache,SCRIPT)]))
      .then(([html,js])=>event.ports[0].postMessage({version:BUILD,ready:Boolean(html && js)}))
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
  if(event.request.mode==='navigate'&&(url.pathname===SCOPE.pathname||url.pathname===new URL('index.html',SCOPE).pathname)){
    event.respondWith(caches.open(CACHE).then(cache=>read(cache,'index.html')).then(r=>r||fetch(event.request)));
    return;
  }
  if(!ASSETS.some(path=>local(path)===url.href))return;
  event.respondWith(caches.open(CACHE).then(cache=>cache.match(event.request)).then(r=>r||fetch(event.request)));
});
