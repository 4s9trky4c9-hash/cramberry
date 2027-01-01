// Keeps a copy of the app on the device so it opens offline. Only the app's own files are kept here:
// cards live in the device's database, and sync traffic never passes through.
// The next two lines are written by "node tests/stamp.js". Run it after changing any file in this folder.
const VERSION = '7c38147d';
const FILES = {"app.css":"580de3fc7dd270395862d45d80bcdaef68591e8f308d02422615978687756d15","app.js":"4afe031a8f0fd56d714d3ead505e1dfe579145303217238905769b2e5b69710c","backup.js":"8eab6f4e144699229139042ce743095a4d3efbb74fb8ed9f7cb6874006454c6d","blanks.js":"1b0f7e5c814c6f69e495d2cf35b2a5bfdd95436fdc8a68a4a4bbacbef0b7e236","cards.js":"5dc9a9089bf10a94103d9b29b5ce8ceb0b6d13e1a6f2bc93678c7d9299807062","crypt.js":"1cf645a1e38078ac1425315949d4d052120fbb8f3db0af9bca5a29cb0926370f","decks.js":"3e1fd406507460e1a43deeb798d4ee573ba1c071bc1ae57d95cd198ae32f1b44","editor.js":"899fbefc6e9c4663b240894feca50352cfab1c16e1d9738ebc104d4e883eaba9","format.js":"8e83845b99996cffe6bdb72e2f9217f48555906efe3ac7e8581800780f56a959","icons/icon-180.png":"e1ad1b8894e821a67c3777fa4e52e998af6d2766dcbb01ad74b675f537df7682","icons/icon-192.png":"7da420ee705ddff1e57ad1f4a4875f2da8edb34f673e21b92d4d2180517bf9a2","icons/icon-512.png":"a03810d170d96d8293a80bcfcb42df8ea2e1daabaa04f7f7224b98fb6e950bb7","./":"114b2ba27114777e5ef55da39b0ec2db41eb2b2ee136d0a2030513604fc743f9","install.js":"c618a7050ba19ccbf9930deab12d6ab4451a7caa0bf589af63d0363cc9151f19","manifest.webmanifest":"e4dbd047ed222c609c2aebe6825f1e559dbb73ba94043c6ed6bdcab236a29a0c","passage.js":"ba318d57ca7cf8a2e1bdaffd6669cbfe687e8c9de74f8ec3a2cb70ecfac35fb4","plan.js":"1fc65947ab6a369d70fad3e5b6c9de710e3009d767005a1b6f95511b0678fcae","schedule.js":"354250da16b56bbd5707551da09bb9b8fb111f676f08d81650ae451745551e2e","store.js":"0bcc8e83c8b748a7e87f9cee9429e91970f9b4c61b48ae0463725c5bd0c0b24a","study.js":"daf8ffe0f033d7a40e93410f41e26dc08b2e79d33c047c12a4eaf8fe99f344e0","sync-screen.js":"6015b16099f9c1799f708233395b68cf32c398ba026e65d2f9697ad01830d502","sync.js":"bb840a8e8a8cd3458d7e23f23dfccbc854c4fedd60b0359e51ad4d729a585f5c","trash.js":"a3210b1b5109ac2b1b665feb01c6ef3ef28d455c07482b24a0b6d9ff93d9f511","typing.js":"41e58470d2b1780fd43d77b00b7b622ca0c193d383e4b74b62968c181fe6f579","ui.js":"494da17e3d0de9ee3a60deacb3b224383bc350ef14fab5fa48d19d7c4ab71bdb"};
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
