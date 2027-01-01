// Keeps a copy of the app on the device so it opens offline. Only the app's own files are kept here:
// cards live in the device's database, and sync traffic never passes through.
// The next two lines are written by "node tests/stamp.js". Run it after changing any file in this folder.
const VERSION = '593119a7';
const FILES = {"app.css":"3f84d9e08037066b93449fde42f86323a15a82169eb5e2cd54072bfc413ae9a1","app.js":"e138bb8ae5daf7ea37e607723200e5710ba052b5307c5427c957a9692c20c1b6","backup.js":"8eab6f4e144699229139042ce743095a4d3efbb74fb8ed9f7cb6874006454c6d","blanks.js":"1b0f7e5c814c6f69e495d2cf35b2a5bfdd95436fdc8a68a4a4bbacbef0b7e236","cards.js":"5dc9a9089bf10a94103d9b29b5ce8ceb0b6d13e1a6f2bc93678c7d9299807062","crypt.js":"1cf645a1e38078ac1425315949d4d052120fbb8f3db0af9bca5a29cb0926370f","decks.js":"e6045384e361b544d2caf0d43bafa6ea1a45bebd1a67eb39320ae0aa6c7b6a85","editor.js":"ca40e2d009bd2296af97bfc1713e340e346b714e15c3c60103c8956fed846dae","format.js":"9915a08d8e5d338681431e51208d07051e4a304596723f475ecafbb39a20ddc5","icons/icon-180.png":"e1ad1b8894e821a67c3777fa4e52e998af6d2766dcbb01ad74b675f537df7682","icons/icon-192.png":"7da420ee705ddff1e57ad1f4a4875f2da8edb34f673e21b92d4d2180517bf9a2","icons/icon-512.png":"a03810d170d96d8293a80bcfcb42df8ea2e1daabaa04f7f7224b98fb6e950bb7","./":"114b2ba27114777e5ef55da39b0ec2db41eb2b2ee136d0a2030513604fc743f9","install.js":"03a4a26fa964b34a36673f072c296d426f5513fd5f0a18ef39ee33579faf8467","manifest.webmanifest":"e4dbd047ed222c609c2aebe6825f1e559dbb73ba94043c6ed6bdcab236a29a0c","passage.js":"ba318d57ca7cf8a2e1bdaffd6669cbfe687e8c9de74f8ec3a2cb70ecfac35fb4","plan.js":"703745d59aca5542c5f9d3b40f0c9ca0180dab160b11882e312b7e9ddcd250fd","schedule.js":"9dbd00c1e269760d03b11e872843431f1b358246bf96588918534dadd4ae78de","store.js":"f607337c69474574ffdad49cfa87a0703d38b5fd1795b0338f3705394af3d6cd","study.js":"c5bb47c8dba91850b559f9d4c4bd4233811e8e3b05bf07c6d3f946d83ba72327","sync-screen.js":"5795520b96bc2736481e3153b977b80579412fc4f12d696ebcfa2db037a2e2fd","sync.js":"bb840a8e8a8cd3458d7e23f23dfccbc854c4fedd60b0359e51ad4d729a585f5c","trash.js":"c826c2d5613e0a4c6703872980864502ef18003bf192cfe93556c5891f36ca52","tree.js":"2485335f97a5221f7ca0a522c3362e8ec4f3409814a874410b45e81563ec085d","typing.js":"41e58470d2b1780fd43d77b00b7b622ca0c193d383e4b74b62968c181fe6f579","ui.js":"51083add20fb2bbce490e3f930d43bb54c42fc97ad29e81fbf41e9d92f47a692"};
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
