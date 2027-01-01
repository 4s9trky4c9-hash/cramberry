// Keeps a copy of the app on the device so it opens offline. Only the app's own files are kept here:
// cards live in the device's database, and sync traffic never passes through.
// The next two lines are written by "node tests/stamp.js". Run it after changing any file in this folder.
const VERSION = '3147997c';
const FILES = {"add.js":"8d8a2eb1628a7e7f2ddc70d60de7ca1f02b90cc3853d2f505352c6a583040cbc","app.css":"dd07d2e6f257de2606d3d59ce0b5c277a37d52f0bb3b1532ba3743559994a7d3","app.js":"8abaa48eb365a156f96e63647b516e98199bf7354c5c0b1fc508b9cb77efa43c","backup.js":"8eab6f4e144699229139042ce743095a4d3efbb74fb8ed9f7cb6874006454c6d","blanks.js":"1b0f7e5c814c6f69e495d2cf35b2a5bfdd95436fdc8a68a4a4bbacbef0b7e236","cards.js":"5dc9a9089bf10a94103d9b29b5ce8ceb0b6d13e1a6f2bc93678c7d9299807062","crypt.js":"1cf645a1e38078ac1425315949d4d052120fbb8f3db0af9bca5a29cb0926370f","decks.js":"71a1fd2c01dc32d41fce633eaac72ca18495de12ee020b6e97080405ed3b39d9","editor.js":"c66bda6e0c423fc4734ade05c6f607e526f30e208da7f0d669ce8fbbc99f2031","fonts/atkinson-400.woff2":"47874c3b91047e45116d78c7d66400a058c00911157a41c500534a190753f53e","fonts/atkinson-700.woff2":"beefa9e2827a001e5fb3d913e23a067c15b04d99dc088f1459bc376764c3cab4","fonts/fredoka.woff2":"86313f9d6424c30fbae897fa1d0a25214d8639da873ae3ecb9791ab3d8604e69","form.js":"a84ed6bdafe3addb7f421fb2903311d0146f5f42707dfc857b8e6f7d315ae993","format.js":"4bd8a30de04802e349a0403c660dd1c268f83cb51d9f748f512abe767beb62aa","icons/berry.svg":"e332ac23658a8ca3b24dacb992ad020fc54e75c119e4863563a648e56cdfd83b","icons/icon-180.png":"e1ad1b8894e821a67c3777fa4e52e998af6d2766dcbb01ad74b675f537df7682","icons/icon-192.png":"7da420ee705ddff1e57ad1f4a4875f2da8edb34f673e21b92d4d2180517bf9a2","icons/icon-512.png":"a03810d170d96d8293a80bcfcb42df8ea2e1daabaa04f7f7224b98fb6e950bb7","./":"5512b528ee7db2ca27d2f4e1a08df48963ed72de335d1ccad55a1d057f8b90e8","install.js":"03a4a26fa964b34a36673f072c296d426f5513fd5f0a18ef39ee33579faf8467","look.js":"37a3346f3781b9e5c6506779dad3ffd421818401ebaba93b09065fcedda15854","manifest.webmanifest":"e4dbd047ed222c609c2aebe6825f1e559dbb73ba94043c6ed6bdcab236a29a0c","mix.js":"a43abbbf2117915796db834e6fa2b60abd3236bfea588b192ef778a80628a5b1","passage.js":"ffa266a7b74b2428a1020ef344237ceb803f75b6360e0f3050379801140e0475","plan.js":"55d0071be8a8e5b362d7910a2cd0aae887ae3db74cda903b9a51f0100dfcc1c1","schedule.js":"9dbd00c1e269760d03b11e872843431f1b358246bf96588918534dadd4ae78de","store.js":"f607337c69474574ffdad49cfa87a0703d38b5fd1795b0338f3705394af3d6cd","study.js":"a330f2be0f9331f22e9196ac8b10a4843fdbb720aac2f157c600b8a2ea5f37ec","sync-screen.js":"81ce109c1e453a143e920508226631ce38dd9b57ff9a55095fbf386545ba0cd3","sync.js":"bb840a8e8a8cd3458d7e23f23dfccbc854c4fedd60b0359e51ad4d729a585f5c","trash.js":"c826c2d5613e0a4c6703872980864502ef18003bf192cfe93556c5891f36ca52","tree.js":"bc81561cac4a93649837ef7d3645a0ce62ff07f82b619d338724b56441cb7fe5","typing.js":"41e58470d2b1780fd43d77b00b7b622ca0c193d383e4b74b62968c181fe6f579","ui.js":"3631a52373a18895476765d1032217f506665884cd8e9b0a39b277502f944307"};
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
