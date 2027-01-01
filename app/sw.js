// Keeps a copy of the app on the device so it opens offline. Only the app's own files are kept here:
// cards live in the device's database, and sync traffic never passes through.
// The next two lines are written by "node tests/stamp.js". Run it after changing any file in this folder.
const VERSION = 'ebb8fbf2';
const FILES = {"app.css":"b33d2f6b20aa99fe9f5d9acd5f88e7828d85e7d794a234faec7d91ccc53110ac","app.js":"f7376d2b24e124ec7ef6ce40ae7d4d43b34522aadca03292a450c8ea3265e07b","backup.js":"8eab6f4e144699229139042ce743095a4d3efbb74fb8ed9f7cb6874006454c6d","blanks.js":"1b0f7e5c814c6f69e495d2cf35b2a5bfdd95436fdc8a68a4a4bbacbef0b7e236","cards.js":"5dc9a9089bf10a94103d9b29b5ce8ceb0b6d13e1a6f2bc93678c7d9299807062","crypt.js":"1cf645a1e38078ac1425315949d4d052120fbb8f3db0af9bca5a29cb0926370f","decks.js":"4ca3a50cc6983d504398316b5a33356e15428dd6665738033b9c10b12838eaf7","editor.js":"3b38917c108bf9d8f64e6d5dc33c86cf033ba01ee093ea039766689b748cf86a","format.js":"ca59be4a7a267f0ae0678ffd7f32b6b7768693c2da66b7f70142dcae0425547e","icons/icon-180.png":"e1ad1b8894e821a67c3777fa4e52e998af6d2766dcbb01ad74b675f537df7682","icons/icon-192.png":"7da420ee705ddff1e57ad1f4a4875f2da8edb34f673e21b92d4d2180517bf9a2","icons/icon-512.png":"a03810d170d96d8293a80bcfcb42df8ea2e1daabaa04f7f7224b98fb6e950bb7","./":"114b2ba27114777e5ef55da39b0ec2db41eb2b2ee136d0a2030513604fc743f9","install.js":"c618a7050ba19ccbf9930deab12d6ab4451a7caa0bf589af63d0363cc9151f19","manifest.webmanifest":"e4dbd047ed222c609c2aebe6825f1e559dbb73ba94043c6ed6bdcab236a29a0c","passage.js":"ba318d57ca7cf8a2e1bdaffd6669cbfe687e8c9de74f8ec3a2cb70ecfac35fb4","plan.js":"1fc65947ab6a369d70fad3e5b6c9de710e3009d767005a1b6f95511b0678fcae","schedule.js":"354250da16b56bbd5707551da09bb9b8fb111f676f08d81650ae451745551e2e","store.js":"d9f159e31de9a02407159c156850e2b09ef11e19a6672ed98bbe5ef2139a0d41","study.js":"740db3b0840e0926abbb3a7c6a638cd548ab2c14ad6d0a47502797180e6ffce8","sync-screen.js":"b4c4cc9726c702517542ca67604323254afd018ca164e8be4fe685738aeb0b51","sync.js":"bb840a8e8a8cd3458d7e23f23dfccbc854c4fedd60b0359e51ad4d729a585f5c","trash.js":"4d463d7fcae1f837ef667f4c3e1a48edfb3bb45ab453c5f6b33f11f2130c755e","tree.js":"2485335f97a5221f7ca0a522c3362e8ec4f3409814a874410b45e81563ec085d","typing.js":"41e58470d2b1780fd43d77b00b7b622ca0c193d383e4b74b62968c181fe6f579","ui.js":"494da17e3d0de9ee3a60deacb3b224383bc350ef14fab5fa48d19d7c4ab71bdb"};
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
