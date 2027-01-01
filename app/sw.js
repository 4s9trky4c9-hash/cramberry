// Keeps a copy of the app on the device so it opens offline. Only the app's own files are kept here:
// cards live in the device's database, and sync traffic never passes through.
// The next two lines are written by "node tests/stamp.js". Run it after changing any file in this folder.
const VERSION = '4c2a0f09';
const FILES = {"add.js":"784c2c3a2a67f4c51e8df29e457b0f71630f4886bd7d6d217a094542b0219b04","app.css":"007845de0698484a7a26ae2afeb3ea03a2d275d914d3dbe1171b9d50a62eec2e","app.js":"eedf3446c2b5edfc2d3328821dcf439e6596e964ccfcf948b367e30a8df7cfb0","backup.js":"8eab6f4e144699229139042ce743095a4d3efbb74fb8ed9f7cb6874006454c6d","blanks.js":"1b0f7e5c814c6f69e495d2cf35b2a5bfdd95436fdc8a68a4a4bbacbef0b7e236","cards.js":"5dc9a9089bf10a94103d9b29b5ce8ceb0b6d13e1a6f2bc93678c7d9299807062","crypt.js":"1cf645a1e38078ac1425315949d4d052120fbb8f3db0af9bca5a29cb0926370f","decks.js":"45860732a7024079d4816001c33213d2a2d945c618c48678baaa3f1707f7bd1f","editor.js":"08c0cdbde36c35e956eab2954890c66d635d83b02a50c14cbad84488b10fddb9","fonts/atkinson-400.woff2":"47874c3b91047e45116d78c7d66400a058c00911157a41c500534a190753f53e","fonts/atkinson-700.woff2":"beefa9e2827a001e5fb3d913e23a067c15b04d99dc088f1459bc376764c3cab4","fonts/fredoka.woff2":"86313f9d6424c30fbae897fa1d0a25214d8639da873ae3ecb9791ab3d8604e69","form.js":"38ac87b90e9ee5e5251ecf60785be242c58cca95e3f26752afbb8fa76c141e60","format.js":"e5885d481cc6e8be1ef177a56af783f17a2efb254b23acadd2a223c3d18cec2a","icons/berry-blushing.svg":"789a4e36c1848dd6a6edf03f43a6c1d15fe531b0538fff11ada7c0c68a2f9663","icons/berry-bud.svg":"7150d9fb0defec0423ed5f08ae7d5d0f2b2554f97cecfaeee5ed532140332dd5","icons/berry-green.svg":"8173315fecaa846432798c8b3f5fee9e0c84151eb27b15afb478424084528a3f","icons/berry.svg":"e332ac23658a8ca3b24dacb992ad020fc54e75c119e4863563a648e56cdfd83b","icons/icon-180.png":"e1ad1b8894e821a67c3777fa4e52e998af6d2766dcbb01ad74b675f537df7682","icons/icon-192.png":"7da420ee705ddff1e57ad1f4a4875f2da8edb34f673e21b92d4d2180517bf9a2","icons/icon-512.png":"a03810d170d96d8293a80bcfcb42df8ea2e1daabaa04f7f7224b98fb6e950bb7","import.js":"37c10b0215e2ee55e103cf7835b69d780b6da70d38608c1777475e6f245db539","./":"5512b528ee7db2ca27d2f4e1a08df48963ed72de335d1ccad55a1d057f8b90e8","install.js":"03a4a26fa964b34a36673f072c296d426f5513fd5f0a18ef39ee33579faf8467","look.js":"22a6dd1799a3ee5b980a9eff97f8db09494dc70b958105968d6bc4b952e4fbfc","manifest.webmanifest":"e4dbd047ed222c609c2aebe6825f1e559dbb73ba94043c6ed6bdcab236a29a0c","mix.js":"d234455fb71600c96741cdbce6d4f1d79023cacd26cc0039f7e0202a72712622","passage.js":"ffa266a7b74b2428a1020ef344237ceb803f75b6360e0f3050379801140e0475","pictures.js":"ac3cc205c72532ae5fbff754585093fcf5c2f95b67739fbe1fdc05fbbff425c1","plan.js":"0337f99afef3e3b485fe41d5ffe9ef3ef0f85ad48d25e311f63694e539a43a87","play.js":"e8ad1e2bdee652f7cc6bd002e4eedd197ca1476da15dbc388b30fdb95bb61433","progress.js":"228b37ed9bb1def1233de95832656b906b4060c61b4ff903c9001abd3d574cdc","schedule.js":"dec772e67e3a5785bc4b4dd7be5819382770480254d4d965bbbf7c9cd2a668cd","stats.js":"0e1e9c9d97a011d62213966387db1928f54c9ade9c96871069f1ecd2b2151c5a","store.js":"0a43940b146aa66178901c6211158743aed035e2ccaa1eadbbf7cec2018453ef","study.js":"62471b879ea0221149965f4640af834b438c2ad70c57fc04111e9d33bbc344f3","sync-screen.js":"81ce109c1e453a143e920508226631ce38dd9b57ff9a55095fbf386545ba0cd3","sync.js":"bb840a8e8a8cd3458d7e23f23dfccbc854c4fedd60b0359e51ad4d729a585f5c","trash.js":"c2a92ffac1f3a5ec618cdb870f8aa90821c3d9c4ba92c3877c6a300fdd7e9fb5","tree.js":"bc81561cac4a93649837ef7d3645a0ce62ff07f82b619d338724b56441cb7fe5","typing.js":"41e58470d2b1780fd43d77b00b7b622ca0c193d383e4b74b62968c181fe6f579","ui.js":"3631a52373a18895476765d1032217f506665884cd8e9b0a39b277502f944307"};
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
