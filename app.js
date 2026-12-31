import * as S from './store.js';
import * as Sync from './sync.js';
const VERSION = '2';
const CARD = 'sample-card';
const IMG = '6f1c2a54-0000-4000-8000-000000000001', SND = '6f1c2a54-0000-4000-8000-000000000002';
// Same id and time 0 on every device, so saving it twice makes no duplicate and it never beats a real edit.
const SEED = { id: 'sample-seed', type: 'card', time: 0, device: 'sample', kind: 'Sample', cardId: CARD,
  front: 'Which chord is this?', back: 'C major (do mayor): C, E, G', image: IMG, audio: SND };
const KINDS = ['iPhone', 'Mac', 'Windows'];
const GRADES = ['', 'Again', 'Hard', 'Good', 'Easy'];
const CHECKS = [
  ['install', 'Installs and opens like an app'],
  ['offline', 'Opens with the internet off'],
  ['close', 'Card is still there after closing the app'],
  ['restart', 'Card is still there after restarting the device'],
  ['days', 'Card, picture and sound are still there days later'],
  ['persist', 'Browser agreed to keep the data permanently'],
  ['storage', 'Storage used and available look right (write the amounts)'],
  ['audio', 'Sound plays'],
  ['silent', 'Sound plays with the silent switch on', 'iPhone'],
  ['voice', 'Spanish voice sounds good (write which one)'],
  ['voiceoff', 'Spanish voice works with the internet off'],
  ['export', 'Export, erase, import: everything came back'],
  ['sync', 'Encrypted sync: a change showed up on another device'],
  ['icloud', 'iCloud Drive file: worked (write how many taps)'],
  ['conflict', 'Conflict: both offline reviews were kept']
];

// ---------- small helpers ----------
const $ = id => document.getElementById(id);
function h(tag, props, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null) continue;
    if (k.startsWith('on')) e[k] = v; else if (k in e && k !== 'list') e[k] = v; else e.setAttribute(k, v);
  }
  e.append(...kids.flat().filter(k => k != null && k !== false)); // text only, never HTML
  return e;
}
let toastTimer;
function toast(m) { $('toast').textContent = m; clearTimeout(toastTimer); toastTimer = setTimeout(() => $('toast').textContent = '', 6000); }
// Runs an action, blocks double taps, and shows any error in plain words.
const act = fn => async ev => {
  const b = ev?.currentTarget, wasBtn = b instanceof HTMLButtonElement;
  if (wasBtn) b.disabled = true;
  try { await fn(ev); } catch (e) { console.error(e); toast(e.message || 'Something went wrong'); }
  finally { if (wasBtn) b.disabled = false; }
};
const size = n => n == null ? 'unknown' : n >= 1e9 ? (n / 1e9).toFixed(1) + ' GB' : n >= 1e6 ? (n / 1e6).toFixed(1) + ' MB' : Math.ceil(n / 1e3) + ' KB';
const when = t => new Date(t).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', second: '2-digit' });
const mark = (ok, yes, no) => h('span', { className: ok ? 'good' : 'warn' }, ok ? '✓ ' + yes : '✗ ' + no);
const isIOS = /iPhone|iPad|iPod/.test(navigator.userAgent);
const installed = () => navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
const guess = isIOS ? 'iPhone' : /Mac/.test(navigator.userAgent) ? 'Mac' : 'Windows';
const rows = pairs => h('dl', {}, pairs.flatMap(([a, b]) => [h('dt', {}, a), h('dd', {}, b)]));
const section = (title, ...kids) => h('section', {}, h('h2', {}, title), ...kids);

// The browser's own answer (navigator.onLine) can wrongly say "online", so ask this page's host for a real reply.
// HEAD requests skip the offline copy. Only runs when you do something, never on a timer.
let online = true;
async function checkNet() {
  let ok = false;
  try { ok = (await fetch('./', { method: 'HEAD', cache: 'no-store', signal: AbortSignal.timeout(3000) })).ok; } catch { /* no connection */ }
  online = ok; $('net').textContent = ok ? 'Online' : 'Offline'; $('net').className = ok ? 'dim' : 'warn';
  return ok;
}

// ---------- card ----------
const cards = evs => evs.filter(e => e.type === 'card' && e.cardId === CARD);
const reviews = evs => evs.filter(e => e.type === 'review' && e.cardId === CARD);
async function saveSample() {
  for (const [id, type, file] of [[IMG, 'image/png', 'sample.png'], [SND, 'audio/wav', 'sample.wav']]) {
    const r = await fetch('assets/' + file);
    if (!r.ok) throw new Error('Could not load the sample ' + file);
    await S.putMedia({ id, type, data: await r.arrayBuffer() }, false);
  }
  await S.mergeEvents([SEED], false);
  await noteSaved();
}
const noteSaved = async () => { if (!await S.get('firstSaved')) await S.set('firstSaved', Date.now()); };
const urls = new Map();
const mediaURL = m => { if (!urls.has(m.sha256)) urls.set(m.sha256, URL.createObjectURL(new Blob([m.data], { type: m.type }))); return urls.get(m.sha256); };
async function intact(m) { return !!m && await S.sha256(m.data) === m.sha256; }

const player = new Audio();
async function playNormal(m) {
  try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch { /* older browser */ }
  player.src = mediaURL(m); await player.play();
}
let ctx;
async function playSecond(m) {
  try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch { /* older browser */ }
  ctx ||= new (window.AudioContext || window.webkitAudioContext)();
  await ctx.resume();
  const n = ctx.createBufferSource();
  n.buffer = await ctx.decodeAudioData(m.data.slice(0)); n.connect(ctx.destination); n.start();
}

let flipped = false;
async function viewCard() {
  const evs = await S.events(), versions = cards(evs), card = versions.at(-1);
  if (!card) return [section('Sample card',
    h('p', {}, 'No card is saved on this device.'),
    h('p', { className: 'dim' }, 'On your first device, save the sample. On the others, connect sync instead, so you can see the card arrive.'),
    h('button', { className: 'main', onclick: act(async () => { await saveSample(); await render(); toast('Saved on this device'); }) }, 'Save the sample card'))];
  const media = new Map((await S.allRows('media')).map(m => [m.id, m]));
  const img = media.get(card.image), snd = media.get(card.audio);
  const back = h('div', { hidden: !flipped }, h('p', {}, h('strong', {}, card.back)));
  const edit = h('input', { value: card.back, 'aria-label': 'Answer text', maxLength: 500 });
  const revs = reviews(evs), syncedIds = new Set((await S.allRows('events')).filter(r => r.synced).map(r => r.id));
  return [
    h('section', {},
      h('div', { className: 'flash' },
        img ? h('img', { src: mediaURL(img), alt: 'Three notes on a staff: C, E and G' }) : h('p', { className: 'warn' }, 'Picture missing'),
        h('p', {}, card.front), back),
      h('div', { className: 'row' },
        h('button', { onclick: e => { flipped = !flipped; back.hidden = !flipped; e.target.textContent = flipped ? 'Hide answer' : 'Show answer'; } }, flipped ? 'Hide answer' : 'Show answer'),
        snd ? h('button', { onclick: act(() => playNormal(snd)) }, 'Play sound') : h('span', { className: 'warn' }, 'Sound missing'),
        snd && h('button', { onclick: act(() => playSecond(snd)) }, 'Play, second method')),
      h('p', { className: 'dim' }, 'If "Play sound" is quiet with the silent switch on, try the second method and note which one worked.'),
      h('h3', {}, 'Review it'),
      h('div', { className: 'grades' }, [1, 2, 3, 4].map(g => h('button', { onclick: act(async () => {
        await S.addEvent('review', { cardId: CARD, grade: g, offline: !await checkNet() }); await render(); toast('Review saved on this device');
      }) }, GRADES[g])))),
    h('div', { className: 'stack' },
      section(`Reviews (${revs.length})`,
        revs.length ? h('ul', { className: 'list', id: 'reviews' }, revs.slice().reverse().map(r => h('li', {},
          `${r.kind}: ${GRADES[r.grade]}, ${when(r.time)}${r.offline ? ', made offline' : ''} `,
          h('span', { className: syncedIds.has(r.id) ? 'good' : 'warn' }, syncedIds.has(r.id) ? '✓ synced' : 'not synced yet'))))
          : h('p', { className: 'dim' }, 'None yet.'))),
    section('Change the answer', edit, h('div', { className: 'row' }, h('button', { onclick: act(async () => {
        if (!edit.value.trim() || edit.value === card.back) return toast('Type a different answer first');
        await S.addEvent('card', { cardId: CARD, front: card.front, back: edit.value.trim(), image: card.image, audio: card.audio }); await render(); toast('Change saved on this device');
      }) }, 'Save change')),
      versions.length > 1 && h('p', { className: 'dim' }, 'Older versions, kept:'),
      versions.length > 1 && h('ul', { className: 'list dim' }, versions.slice(0, -1).reverse().map(v => h('li', {}, `${v.back} (${v.kind}${v.time ? ', ' + when(v.time) : ''})`)))),
    voices()
  ];
}

// ---------- Spanish voices ----------
function voices() {
  const box = h('div', {}, h('p', { className: 'dim' }, 'Looking for voices…'));
  const out = h('p', { role: 'status' });
  const word = h('input', { value: 'arándano, mañana, desarrollar', 'aria-label': 'Spanish test words', lang: 'es' });
  const synth = window.speechSynthesis;
  const speak = v => {
    synth.cancel();
    const u = new SpeechSynthesisUtterance(word.value); checkNet();
    u.voice = v; u.lang = v.lang; speak.now = u; // held so the browser does not drop it mid-word
    const timer = setTimeout(() => out.textContent = 'Nothing has started. This voice may not work here.', 5000);
    u.onstart = () => { clearTimeout(timer); out.textContent = 'Speaking…'; };
    u.onend = () => { clearTimeout(timer); out.textContent = !online ? `✓ ${v.name} finished with the internet off. Did you hear it?` : `${v.name} finished. Now try it with the internet off.`; };
    u.onerror = e => { clearTimeout(timer); if (e.error !== 'canceled' && e.error !== 'interrupted') out.textContent = `✗ ${v.name} failed (${e.error})${online ? '' : ' with the internet off'}.`; };
    synth.speak(u);
  };
  const list = () => {
    const es = (synth?.getVoices() || []).filter(v => /^es\b/i.test(v.lang.replace('_', '-')));
    if (!es.length) return false;
    const local = es.filter(v => v.localService), online = es.filter(v => !v.localService);
    box.replaceChildren(
      h('p', {}, `${local.length} on this device, ${online.length} online only.`),
      h('ul', { className: 'list' }, local.map(v => h('li', { className: 'row' }, h('button', { onclick: () => speak(v), 'aria-label': 'Play ' + v.name }, 'Play'), `${v.name} (${v.lang}) `, h('span', { className: 'good' }, 'should work offline')))),
      online.length ? h('div', {}, h('p', { className: 'dim' }, 'Online only. Not playable here, because they send the text to an outside service:'), h('ul', { className: 'list dim' }, online.map(v => h('li', {}, `${v.name} (${v.lang})`)))) : '');
    return true;
  };
  let tries = 0;
  const look = () => { if (!list() && ++tries < 12) setTimeout(look, 400); else if (tries >= 12) box.replaceChildren(h('p', { className: 'warn' }, 'No Spanish voice found. One can be added in the device\'s speech or language settings.')); };
  if (synth) { synth.onvoiceschanged = list; look(); } else box.replaceChildren(h('p', { className: 'warn' }, 'This browser has no text-to-speech.'));
  return section('Spanish voices', word, out, box);
}

// ---------- device ----------
async function offlineReady() {
  if (!navigator.serviceWorker?.controller || !window.caches) return false;
  const c = await caches.open('cramberry-' + VERSION);
  return !!(await c.match('./')) && !!(await c.match('sync.js')) && !!(await c.match('assets/icon-512.png'));
}
async function viewDevice() {
  const [kind, first, opens, media, evs, off] = await Promise.all([S.get('kind'), S.get('firstSaved'), S.get('opens'), S.allRows('media'), S.events(), offlineReady()]);
  const kept = await navigator.storage?.persisted?.() ?? null, est = await navigator.storage?.estimate?.().catch(() => null);
  const m = new Map(media.map(x => [x.id, x])), card = cards(evs).at(-1);
  const days = first ? Math.floor((Date.now() - first) / 864e5) : 0;
  return [
    section('This device',
      h('label', {}, 'Which device is this?', h('select', { onchange: act(async e => { await S.set('kind', e.target.value); }) }, KINDS.map(k => h('option', { selected: k === kind }, k)))),
      rows([['Installed as an app', mark(installed(), 'yes', 'no, open in a tab')], ['Ready to open offline', mark(off, 'yes', 'not yet')], ['Page version', VERSION]]),
      !off && h('p', { className: 'dim' }, 'If this says "not yet", close the page and open it again.')),
    section('Is the card still here?',
      card ? rows([
        ['Text', mark(true, 'here', '')],
        ['Picture', mark(await intact(m.get(card.image)), 'here and undamaged', 'missing or damaged')],
        ['Sound', mark(await intact(m.get(card.audio)), 'here and undamaged', 'missing or damaged')],
        ['Saved here since', first ? `${when(first)} (${days} day${days === 1 ? '' : 's'})` : 'unknown'],
        ['Times opened', String(opens?.count || 1)], ['Opened before this', opens?.previous ? when(opens.previous) : 'never']])
        : h('p', {}, 'No card saved on this device. If you saved one here before, it was lost: mark that as a fail.')),
    section('Keep the data permanently',
      h('p', {}, kept === null ? 'This browser cannot say.' : kept ? h('span', { className: 'good' }, '✓ The browser agreed to keep it.') : h('span', { className: 'warn' }, '✗ Not agreed. The browser may clear the data if space runs low.')),
      kept === false && h('button', { className: 'main', onclick: act(async () => { const ok = await navigator.storage.persist(); await render(); toast(ok ? 'The browser agreed' : 'The browser said no'); }) }, 'Ask the browser')),
    section('Storage', est ? rows([['Used', size(est.usage)], ['Available', est.quota ? size(est.quota - est.usage) : 'unknown'], ['Pictures and sounds', size(media.reduce((n, x) => n + x.data.byteLength, 0))]]) : h('p', {}, 'This browser does not report storage.'),
      h('p', { className: 'dim' }, 'These are the browser\'s estimates.'))
  ];
}

// ---------- sync ----------
let pending = null, lastReport = '';
const secret = (label, auto) => { const i = h('input', { type: 'password', autocomplete: auto || 'off', autocapitalize: 'none', spellcheck: false }); return [i, h('label', {}, label, i)]; };
const showBox = (...inputs) => h('label', { className: 'tick' }, h('input', { type: 'checkbox', onchange: e => inputs.forEach(i => i.type = e.target.checked ? 'text' : 'password') }), 'Show what I type');
async function viewSync() {
  const cfg = await S.get('sync'), last = await S.get('lastSync');
  const conflict = section('Conflict test', h('ol', {},
    h('li', {}, 'Sync two devices so both show the card.'), h('li', {}, 'Turn the internet off on both.'),
    h('li', {}, 'Review the card once on each, with different grades.'), h('li', {}, 'Turn the internet on. Sync the first, then the second, then the first again.'),
    h('li', {}, 'Both devices should list both reviews on the Card tab, each marked "made offline".')));
  if (cfg) {
    const waiting = (await S.allRows('events')).filter(r => !r.synced).length;
    return [section('Encrypted sync',
      rows([['Connected to', cfg.repo], ['Waiting to send', String(waiting)], ['Last synced', last ? when(last.at) : 'never'],
        ...(last ? [['Took', last.seconds.toFixed(1) + ' seconds'], ['Synced data', `${size(last.total)} in ${last.count} files`]] : [])]),
      h('div', { className: 'row' }, h('button', { className: 'main', onclick: act(async () => {
        const r = await Sync.sync(); if (cards(await S.events()).length) await noteSaved();
        lastReport = `Received ${r.received} and sent ${r.sent} changes. Pictures and sounds moved: ${r.files}.` + (r.problems ? ` ${r.problems} files could not be read.` : '');
        await render();
      }) }, 'Sync now'),
        h('button', { onclick: act(async () => { if (confirm('Disconnect this device? It forgets the access key and passphrase. Cards stay here and in the sync storage.')) { await Sync.disconnect(); lastReport = ''; await render(); } }) }, 'Disconnect')),
      h('p', { role: 'status', id: 'report', className: last?.problems ? 'warn' : '' }, lastReport)), conflict];
  }
  if (!pending) {
    const repo = h('input', { placeholder: 'your-name/repository-name', autocapitalize: 'none', autocorrect: 'off', spellcheck: false });
    const [key, keyL] = secret('Access key for this device');
    return [section('Connect encrypted sync', h('p', {}, 'Step 1 of 2. Use a separate key for each device, so you can cancel one without affecting the others.'),
      h('label', {}, 'Private repository', repo), keyL, showBox(key),
      h('p', { className: 'dim' }, 'The key stays on this device and is sent only to GitHub.'),
      h('button', { className: 'main', onclick: act(async () => { pending = await Sync.check(repo.value, key.value); await render(); }) }, 'Check connection')), conflict];
  }
  const fresh = !pending.vault;
  const [p1, l1] = secret('Passphrase', fresh ? 'new-password' : 'current-password'), [p2, l2] = secret('Passphrase again', 'new-password');
  const agree = h('input', { type: 'checkbox' });
  return [section(fresh ? 'Create your passphrase' : 'Enter your passphrase',
    h('p', {}, fresh ? 'Step 2 of 2. Use at least 14 characters. Four or five random words work well.' : 'Step 2 of 2. Use the passphrase you created on your first device.'),
    l1, fresh && l2, showBox(p1, p2),
    fresh && h('div', { className: 'banner' }, h('strong', { className: 'warn' }, 'If you forget this passphrase, the synced copy cannot be recovered.'),
      h('p', {}, 'Not by you, GitHub or anyone else. There is no reset. Write it down somewhere safe, away from your devices, and keep an exported backup file.'),
      h('label', { className: 'tick' }, agree, 'I understand, and I have written it down.')),
    h('div', { className: 'row' }, h('button', { className: 'main', onclick: act(async () => {
      if (fresh) {
        if (p1.value.length < 14) throw new Error('Use at least 14 characters');
        if (p1.value !== p2.value) throw new Error('The two passphrases are different');
        if (!agree.checked) throw new Error('Tick the box to confirm you have written it down');
      } else if (!p1.value) throw new Error('Enter your passphrase');
      toast('Working…');
      try { await Sync.connect(pending, p1.value); } catch (e) { if (/Start again/.test(e.message)) { pending = null; await render(); } throw e; }
      pending = null; await render(); toast('Connected. Tap Sync now.');
    }) }, fresh ? 'Create and connect' : 'Connect'), h('button', { onclick: () => { pending = null; render(); } }, 'Back')))];
}

// ---------- files ----------
let ready = null;
async function saveFile(name) {
  const file = ready || new File([await S.exportText()], name, { type: 'application/json' });
  if (isIOS && navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file] }); }
    catch (e) {
      if (e.name === 'NotAllowedError') { ready = file; return toast('The file is ready. Tap the same button again.'); }
      ready = null; if (e.name === 'AbortError') return toast('Not saved'); throw e;
    }
    ready = null; return toast('Done');
  }
  if (window.showSaveFilePicker) {
    let to;
    try { to = await showSaveFilePicker({ suggestedName: name, types: [{ description: 'Cramberry file', accept: { 'application/json': ['.json'] } }] }); }
    catch (e) { if (e.name === 'AbortError') return toast('Not saved'); throw e; }
    const w = await to.createWritable(); await w.write(file); await w.close(); return toast('File saved');
  }
  const u = URL.createObjectURL(file); h('a', { href: u, download: name }).click(); setTimeout(() => URL.revokeObjectURL(u), 60000);
  toast('Sent to your downloads');
}
const pick = (label, main) => h('label', { className: 'file' + (main ? ' main' : '') }, label, h('input', { type: 'file', onchange: act(async e => {
  const f = e.target.files[0]; if (!f) return;
  const r = await S.importText(await f.text()); if (cards(await S.events()).length) await noteSaved();
  await render(); toast(`Added ${r.events} changes and ${r.files} pictures or sounds. Nothing was overwritten.`);
}) }));
async function viewFiles() {
  return [
    section('Export and import', h('p', {}, 'One file with everything: text, picture, sound, reviews and checklist. It never contains your access key or passphrase.'),
      h('div', { className: 'row' }, h('button', { className: 'main', onclick: act(() => saveFile('cramberry-backup.json')) }, 'Export to a file'), pick('Import a file')),
      h('p', { className: 'dim' }, 'The file is not encrypted.'),
      h('h3', {}, 'To test it'), h('p', {}, 'Export, erase the cards below, then import the file.'),
      h('button', { onclick: act(async () => {
        if (!confirm('Erase the sample card, reviews and checklist from THIS device? Export first. The synced copy and other devices are not touched.')) return;
        await S.eraseCards(); await render(); toast('Erased from this device');
      }) }, 'Erase cards on this device')),
    section('iCloud Drive file', h('p', {}, 'The fallback to compare. Count your taps. On each device, every time:'),
      h('ol', {}, h('li', {}, 'Open the file from iCloud Drive.'), h('li', {}, 'Make your changes.'), h('li', {}, 'Save to iCloud Drive with the same name, replacing the old file.')),
      h('div', { className: 'row' }, pick('1. Open sync file'), h('button', { onclick: act(() => saveFile('cramberry-sync.json')) }, '3. Save sync file')),
      h('p', { className: 'dim' }, 'On iPhone, choose "Save to Files". Always open before saving, or the other device\'s changes in the file are replaced.'))
  ];
}

// ---------- checklist ----------
function answers(evs) { const a = {}; for (const e of evs) if (e.type === 'check') a[e.test + '|' + e.kind] = e; return a; }
async function viewChecks() {
  const kind = await S.get('kind'), a = answers(await S.events());
  const word = r => r?.result === 'pass' ? '✓ Pass' : r?.result === 'fail' ? '✗ Fail' : '–';
  const applies = (c, k) => !c[2] || c[2] === k;
  const save = async (test, result, note) => { await S.addEvent('check', { test, result, note }); };
  return [
    section(`Checklist for this ${kind}`, CHECKS.filter(c => applies(c, kind)).map(c => {
      const cur = a[c[0] + '|' + kind]; let result = cur?.result || 'none';
      const note = h('input', { placeholder: 'Note (optional)', value: cur?.note || '', 'aria-label': 'Note: ' + c[1], maxLength: 500, onchange: act(() => save(c[0], result, note.value)) });
      const btns = [['pass', 'Pass'], ['fail', 'Fail'], ['none', 'Not yet']].map(([v, t]) => h('button', { 'aria-pressed': String(v === result), onclick: act(async () => {
        result = v; btns.forEach((b, i) => b.setAttribute('aria-pressed', String(['pass', 'fail', 'none'][i] === v))); await save(c[0], v, note.value);
      }) }, t));
      return h('div', { className: 'check' }, c[1], h('div', { className: 'seg', role: 'group', 'aria-label': c[1] }, btns), note);
    })),
    section('All devices', h('p', { className: 'dim' }, 'Answers from other devices appear after a sync or import.'),
      h('div', { className: 'row' }, h('button', { onclick: () => render() }, 'Refresh'), h('button', { className: 'main', onclick: act(async () => {
        const b = answers(await S.events()), cell = (c, k) => !applies(c, k) ? 'n/a' : word(b[c[0] + '|' + k]) + (b[c[0] + '|' + k]?.note ? ': ' + b[c[0] + '|' + k].note.replaceAll('|', '/') : '');
        await navigator.clipboard.writeText(['| Test | ' + KINDS.join(' | ') + ' |', '|---|---|---|---|', ...CHECKS.map(c => `| ${c[1]} | ${KINDS.map(k => cell(c, k)).join(' | ')} |`)].join('\n'));
        toast('Copied. Paste it into the chat with Claude.');
      }) }, 'Copy results')),
      h('div', { className: 'scroll' }, h('table', {}, h('tr', {}, h('th', {}, 'Test'), KINDS.map(k => h('th', {}, k))),
        CHECKS.map(c => h('tr', {}, h('td', {}, c[1]), KINDS.map(k => h('td', {}, applies(c, k) ? word(a[c[0] + '|' + k]) : 'n/a')))))))
  ];
}

// ---------- shell ----------
const TABS = { Device: viewDevice, Card: viewCard, Sync: viewSync, Files: viewFiles, Checklist: viewChecks };
let tab = 'Device', turn = 0;
async function render() {
  const mine = ++turn, shown = tab, kids = await TABS[tab]();
  if (mine !== turn) return;
  $('tabs').replaceChildren(...Object.keys(TABS).map(t => h('button', { 'aria-current': t === tab ? 'page' : null, onclick: act(async () => { tab = t; checkNet(); await render(); scrollTo(0, 0); }) }, t)));
  $('main').className = 'two'; $('main').replaceChildren(...kids.filter(Boolean)); $('main').dataset.drawn = shown + mine;
}
function banner(...kids) { $('notice').append(h('div', { className: 'banner' }, ...kids)); }
async function start() {
  if (!await S.get('device')) { await S.set('device', crypto.randomUUID()); await S.set('kind', guess); }
  const o = await S.get('opens'); await S.set('opens', { count: (o?.count || 0) + 1, previous: o?.last, last: Date.now() });
  for (const e of ['online', 'offline', 'focus']) addEventListener(e, checkNet);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) checkNet(); });
  $('net').onclick = checkNet; checkNet();
  if (!installed()) banner(h('strong', {}, 'Install this first.'), h('p', {}, isIOS ? 'In Safari, tap Share, then "Add to Home Screen". Then open it from the Home Screen.'
    : guess === 'Mac' ? 'Safari: File menu, "Add to Dock". Chrome: the install icon in the address bar.' : 'Edge or Chrome: the install icon in the address bar.'),
    h('p', { className: 'dim' }, 'Do the tests in the installed app. It can keep its data separately from this tab.'));
  await render();
  if ('serviceWorker' in navigator) {
    const had = !!navigator.serviceWorker.controller; let reloading;
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (!had) { if (tab === 'Device') render(); } else if (!reloading) { reloading = true; location.reload(); } });
    const reg = await navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' });
    let told; const offer = () => { if (reg.waiting && navigator.serviceWorker.controller && !told) { told = true; banner('A new version is ready. ', h('button', { onclick: () => reg.waiting?.postMessage('update') }, 'Update')); } };
    offer(); reg.addEventListener('updatefound', () => reg.installing?.addEventListener('statechange', offer));
  }
}
start().catch(e => { console.error(e); banner(h('strong', { className: 'warn' }, 'The page could not start: '), e.message); });
