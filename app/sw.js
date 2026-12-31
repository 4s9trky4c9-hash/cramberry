// Keeps a copy of the app on the device so it opens offline. Only the app's own files are kept here:
// cards live in the device's database, and sync traffic never passes through.
// The next two lines are written by "node tests/stamp.js". Run it after changing any file in this folder.
const VERSION = 'c69240c9';
const FILES = {"app.css":"580de3fc7dd270395862d45d80bcdaef68591e8f308d02422615978687756d15","app.js":"8b2c7edd03bff6b9e6f2fbf7df2afe1c3e2158f4a7596361c820f27315185c0d","backup.js":"71ca7529cb569b9c42156898d63d06ff49f15ce1c97e80a1c5cc499477cce866","blanks.js":"1b0f7e5c814c6f69e495d2cf35b2a5bfdd95436fdc8a68a4a4bbacbef0b7e236","cards.js":"5dc9a9089bf10a94103d9b29b5ce8ceb0b6d13e1a6f2bc93678c7d9299807062","crypt.js":"1cf645a1e38078ac1425315949d4d052120fbb8f3db0af9bca5a29cb0926370f","decks.js":"3e1fd406507460e1a43deeb798d4ee573ba1c071bc1ae57d95cd198ae32f1b44","editor.js":"899fbefc6e9c4663b240894feca50352cfab1c16e1d9738ebc104d4e883eaba9","format.js":"8e83845b99996cffe6bdb72e2f9217f48555906efe3ac7e8581800780f56a959","icons/icon-180.png":"7753b35f7ccf26dfe978b9774592193c2ba31149173c6ea2eb70022507fe6d28","icons/icon-192.png":"e2ad1ac79604f0b313dba4c1b6fc6c21c8849193cdae76e8d9d9d50f9694a160","icons/icon-512.png":"33de96d87233e138dab5e7aeda77392216391aabe74e1329a90e3999e2e3a7ce","./":"cc56b1a11650705fa1a766ff0be9d371474343952e7dc3ae6e2f7955eab7a5f0","install.js":"c618a7050ba19ccbf9930deab12d6ab4451a7caa0bf589af63d0363cc9151f19","manifest.webmanifest":"e4dbd047ed222c609c2aebe6825f1e559dbb73ba94043c6ed6bdcab236a29a0c","passage.js":"ba318d57ca7cf8a2e1bdaffd6669cbfe687e8c9de74f8ec3a2cb70ecfac35fb4","plan.js":"1fc65947ab6a369d70fad3e5b6c9de710e3009d767005a1b6f95511b0678fcae","schedule.js":"354250da16b56bbd5707551da09bb9b8fb111f676f08d81650ae451745551e2e","store.js":"0037cc8c44bf610d917c98aea95b167e4d7800b2ecfb7a2713fab77ca6ac0b05","study.js":"5fd5036309378bba4354443c13ddf371721248db981c54443d6e5726de6b7d57","sync-screen.js":"4aab44cddf6e37551ba1afc2da003d2c70dba8727a1183cf5925aac50c984fea","sync.js":"3a5ff68b529cb5c5fb500b62aee7c20770dcc27ccffea256f9b3ae922d3261d2","trash.js":"a3210b1b5109ac2b1b665feb01c6ef3ef28d455c07482b24a0b6d9ff93d9f511","typing.js":"41e58470d2b1780fd43d77b00b7b622ca0c193d383e4b74b62968c181fe6f579","ui.js":"494da17e3d0de9ee3a60deacb3b224383bc350ef14fab5fa48d19d7c4ab71bdb"};
// Not named "cramberry-…": the Stage 1 test page deletes copies with such names when it updates.
const PREFIX = 'app-cramberry-', CACHE = PREFIX + VERSION;

// Every file must be exactly the one this version was made with. If GitHub is halfway through
// publishing, nothing changes and the device keeps its working version until the next try.
async function keep() {
  const cache = await caches.open(CACHE);
  try {
    await Promise.all(Object.entries(FILES).map(async ([path, want]) => {
      const r = await fetch(new Request(path, { cache: 'reload' })), bytes = await r.clone().arrayBuffer();
      const got = [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))].map(x => x.toString(16).padStart(2, '0')).join('');
      if (!r.ok || got !== want) throw new Error('Not the expected file: ' + path);
      await cache.put(path, r);
    }));
  } catch (e) { await caches.delete(CACHE); throw e; }
}
self.addEventListener('install', e => e.waitUntil(keep()));
self.addEventListener('activate', e => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k.startsWith(PREFIX) && k !== CACHE) await caches.delete(k);
  await self.clients.claim();
})()));
self.addEventListener('message', e => { if (e.data === 'update') self.skipWaiting(); });
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url), home = new URL('./', self.registration.scope);
  if (e.request.method !== 'GET' || !url.href.startsWith(home.href)) return;
  const path = url.pathname.slice(home.pathname.length) || './';
  if (!Object.hasOwn(FILES, path)) return;
  e.respondWith((async () => await (await caches.open(CACHE)).match(path) || fetch(e.request))());
});
