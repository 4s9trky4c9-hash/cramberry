// Keeps a copy of the app on the device so it opens offline. Only the app's own files are kept here:
// cards live in the device's database, and sync traffic never passes through.
// The next two lines are written by "node tests/stamp.js". Run it after changing any file in this folder.
const VERSION = '36c7632b';
const FILES = {"add.js":"f2daf39455628f28e8c533913e67d51ef0ce06b87f824dd2321a8e9e9407e623","app.css":"c5ab5a937c07ad93304b1255a3a07500787570137900be407886a7b05527c551","app.js":"362e978f21741b9ebdeb9a2dbc36b626bab361d84bd9c20f5fb234cce9a36018","backup.js":"8eab6f4e144699229139042ce743095a4d3efbb74fb8ed9f7cb6874006454c6d","blanks.js":"1b0f7e5c814c6f69e495d2cf35b2a5bfdd95436fdc8a68a4a4bbacbef0b7e236","cards.js":"5dc9a9089bf10a94103d9b29b5ce8ceb0b6d13e1a6f2bc93678c7d9299807062","crypt.js":"1cf645a1e38078ac1425315949d4d052120fbb8f3db0af9bca5a29cb0926370f","decks.js":"2aaaa975d8c0d50c4777c66c36507a1fa76d8c79a0f1f8d1b27f45378acf88e8","editor.js":"98405c25b727730b82cbd73295d0748bfdccfb7702fe5b0e3283f6cc97c02a97","fonts/atkinson-400.woff2":"47874c3b91047e45116d78c7d66400a058c00911157a41c500534a190753f53e","fonts/atkinson-700.woff2":"beefa9e2827a001e5fb3d913e23a067c15b04d99dc088f1459bc376764c3cab4","fonts/fredoka.woff2":"86313f9d6424c30fbae897fa1d0a25214d8639da873ae3ecb9791ab3d8604e69","form.js":"b9b177e2585b2b22ea558f733f77d95f3c76cc33c4a64b9c8696d7fad4cce6c6","format.js":"09f563603a27120f01ee9800f4b52d3423a970000a12d63039ad083ac39b3a1f","icons/berry-blushing.svg":"789a4e36c1848dd6a6edf03f43a6c1d15fe531b0538fff11ada7c0c68a2f9663","icons/berry-bud.svg":"7150d9fb0defec0423ed5f08ae7d5d0f2b2554f97cecfaeee5ed532140332dd5","icons/berry-green.svg":"8173315fecaa846432798c8b3f5fee9e0c84151eb27b15afb478424084528a3f","icons/berry.svg":"e332ac23658a8ca3b24dacb992ad020fc54e75c119e4863563a648e56cdfd83b","icons/icon-180.png":"e1ad1b8894e821a67c3777fa4e52e998af6d2766dcbb01ad74b675f537df7682","icons/icon-192.png":"7da420ee705ddff1e57ad1f4a4875f2da8edb34f673e21b92d4d2180517bf9a2","icons/icon-512.png":"a03810d170d96d8293a80bcfcb42df8ea2e1daabaa04f7f7224b98fb6e950bb7","import.js":"5f74799f4159fd95c6c6e9447b25eabde454d8b01892221dacfbdc0e6b4c3ea7","./":"5512b528ee7db2ca27d2f4e1a08df48963ed72de335d1ccad55a1d057f8b90e8","install.js":"03a4a26fa964b34a36673f072c296d426f5513fd5f0a18ef39ee33579faf8467","look.js":"22a6dd1799a3ee5b980a9eff97f8db09494dc70b958105968d6bc4b952e4fbfc","manifest.webmanifest":"e4dbd047ed222c609c2aebe6825f1e559dbb73ba94043c6ed6bdcab236a29a0c","mix.js":"5e94610eb3dda8f01258a0ecdd7e3307b844490cd0f5fcc23de550f9344eb9e6","passage.js":"7e4b04d785b3ca409617208cfdf6acfe72aba225676eefc9e5421a7df5ee87b0","pictures.js":"ac3cc205c72532ae5fbff754585093fcf5c2f95b67739fbe1fdc05fbbff425c1","places.js":"d4165e02c3e5626962b48009fb864e3143f14996f41e97275491e0c5cecd25db","plan.js":"0337f99afef3e3b485fe41d5ffe9ef3ef0f85ad48d25e311f63694e539a43a87","play.js":"e8ad1e2bdee652f7cc6bd002e4eedd197ca1476da15dbc388b30fdb95bb61433","progress.js":"228b37ed9bb1def1233de95832656b906b4060c61b4ff903c9001abd3d574cdc","schedule.js":"ef2ac9dbcffa954337634f0e0b055dac6a40bf432c8095dcc3071c8a018f1422","stats.js":"0e1e9c9d97a011d62213966387db1928f54c9ade9c96871069f1ecd2b2151c5a","store.js":"b5e283c2eb360c8b8dc4fb0d8b604226e9658f866d32cd5dca51803a906a6a2b","study.js":"121a902c363a0914b5c255de681cff2ddfd2d2edfb7a30d37bd62a454a03df1f","swipe.js":"28856f48b9c5eae82abb7f212100da100ffe897110754d673c0dd9a77a2a0b7c","sync-screen.js":"d54aed40644af26ec057dd7618497fad5d31d4fb076b4cef4b5382bd969dfa66","sync.js":"bb840a8e8a8cd3458d7e23f23dfccbc854c4fedd60b0359e51ad4d729a585f5c","trash.js":"e134bd5b57e735d18dee67f7a6977d8c49fb5ee7b283213f55bd18a9d9f7fc37","tree.js":"bc81561cac4a93649837ef7d3645a0ce62ff07f82b619d338724b56441cb7fe5","typing.js":"41e58470d2b1780fd43d77b00b7b622ca0c193d383e4b74b62968c181fe6f579","ui.js":"cd3e913933f9e408769dd414bfbad8bf232030eb004cceb86fef3dd46a019761"};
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
