// The settings screen: new cards per day, sync and backup.
import * as S from './store.js';
import * as Sync from './sync.js';
import { exportBackup, importBackup } from './backup.js';
import { dayOf } from './format.js';
import { h, toast, act, button, section, rows, count, field, pills } from './ui.js';
import { allDecks, back, limitBox, readLimit } from './decks.js';
import { goalOf } from './mix.js';
import { installed, version } from './install.js';
import { rulesFor } from './plan.js';

let render;
export async function settingsScreen(redraw) { render = redraw; return [h('div', { className: 'one' }, back('/', 'Today'), h('h1', {}, 'Settings')), await viewStudy(), await viewGoal(), await viewSync(), await viewBackup(), await viewDevice()]; }

async function viewDevice() {
  const [v, kept] = await Promise.all([version(), navigator.storage?.persisted?.()]);
  return section('This device', rows([['Installed as an app', installed() ? 'yes' : 'no'], ['Opens offline', v ? 'yes' : 'not yet'], ['Browser keeps the cards', kept ? 'permanently' : 'not promised'], ['Version', v || 'unknown']]),
    !kept && h('p', { className: 'dim' }, 'This browser may clear the cards if space runs low. Use the installed app, sync, and keep backups.'));
}

async function viewStudy() {
  const decks = await allDecks(), own = decks.map(d => [d, limitBox(rulesFor(d).limit)]);
  if (!decks.length) return section('New cards a day', h('p', { className: 'dim' }, 'Each deck has its own limit, set when you make the deck. A study day ends at 4 a.m.'));
  return section('New cards a day', own.map(([d, box]) => field(d.path, box)),
    h('p', {}, `Together: up to ${count(decks.reduce((n, d) => n + rulesFor(d).limit, 0), 'new card')} a day. Each one means several reviews over the next weeks.`),
    h('p', { className: 'dim' }, 'An exam date can raise a deck\'s number for a while. A study day ends at 4 a.m.'),
    h('div', { className: 'row' }, button('Save limits', async () => {
      const changes = own.map(([d, box]) => [d, readLimit(box)]).filter(([d, n]) => n !== rulesFor(d).limit).map(([d, n]) => ({ type: 'deck', ref: d.id, set: { newPerDay: n } }));
      if (changes.length) await S.save(changes);
      await render(); toast('Limits saved.');
    })));
}

async function viewGoal() {
  return section('Daily goal', pills('Minutes a day', [[5, '5 minutes'], [10, '10 minutes'], [20, '20 minutes'], [30, '30 minutes'], [45, '45 minutes'], [0, 'No goal']], await goalOf(), v => S.save([{ type: 'settings', ref: 'main', set: { goalMinutes: v } }]).catch(e => toast(e.message))),
    h('p', { className: 'dim' }, 'Only the small bar on the Today screen uses it. It never changes which cards you get.'));
}

const size = n => n >= 1e9 ? (n / 1e9).toFixed(2) + ' GB' : n >= 1e6 ? (n / 1e6).toFixed(1) + ' MB' : Math.ceil(n / 1e3) + ' KB';
const when = t => new Date(t).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

// ---- Sync ----
let pending = null, report = '';
const secret = (label, auto) => { const i = h('input', { type: 'password', autocomplete: auto, autocapitalize: 'none', spellcheck: false }); return [i, h('label', {}, label, i)]; };
const showBox = (...inputs) => h('label', { className: 'tick' }, h('input', { type: 'checkbox', onchange: e => inputs.forEach(i => { i.type = e.target.checked ? 'text' : 'password'; }) }), 'Show what I type');
const form = (go, ...kids) => h('form', { onsubmit: e => { e.preventDefault(); go.click(); } }, ...kids, h('button', { hidden: true })); // Enter works too

const figures = s => rows([['Signed in as', s.email], ['Waiting to send', String(s.waiting)], ['Last synced', s.last ? when(s.last.at) : 'never'], ...(s.last ? [['Synced data', size(s.last.total)]] : [])]);
const trouble = s => h('p', { className: 'warn' }, s.problem || '');
// Updates the figures after a background sync, without touching boxes being typed in.
export async function refreshSync() {
  const box = document.getElementById('sync-figures'); if (!box) return;
  const s = await Sync.status(); if (!s.signedIn) return void (document.querySelector('main input:focus') || render());
  box.replaceChildren(figures(s), trouble(s));
}
async function viewSync() {
  const s = await Sync.status();
  if (!s.signedIn) {
    const email = h('input', { type: 'email', autocomplete: 'username', autocapitalize: 'none', spellcheck: false, value: s.email || '' }), [password, label] = secret('Password', 'current-password');
    const go = button('Sign in', async () => {
      await Sync.signIn(email.value, password.value);
      if (s.connected) { await render(); Sync.auto(); return toast('Signed in again.'); }
      try { pending = await Sync.check(); } catch (e) { await Sync.signOut(); throw e; }
      await render();
    }, true);
    return section('Sync', s.connected ? h('p', { className: 'warn' }, 'This device was signed out. Sign in again to go on syncing. Nothing here was lost, and the passphrase is not needed.')
      : h('p', {}, 'Sign in with the same email and password as GYST. Then your cards sync by themselves.'),
      form(go, field('Email', email), label), showBox(password),
      h('div', { className: 'row' }, go, s.connected && button('Sign out completely', leaveSync)));
  }
  if (s.connected) {
    return section('Sync', h('div', { id: 'sync-figures' }, figures(s), trouble(s)),
      h('p', { role: 'status', id: 'report' }, report),
      h('p', { className: 'dim' }, 'Syncs by itself when you open the app and after you review or edit. Everything is encrypted with your passphrase first.'),
      h('div', { className: 'row' },
        button('Sync now', async () => {
          const r = await Sync.sync();
          report = `Received ${count(r.received, 'change')}, sent ${count(r.sent, 'change')}, moved ${count(r.files, 'picture or sound', 'pictures or sounds')}.` + (r.problems ? ` ${count(r.problems, 'file')} could not be read and will be tried again.` : '');
          await render();
        }, true),
        button('Sign out', leaveSync)));
  }
  pending ||= await Sync.check().catch(e => ({ error: e.message }));
  if (pending.error) { const e = pending.error; pending = null; return section('Sync', h('p', { className: 'warn' }, e), h('div', { className: 'row' }, button('Try again', () => render(), true), button('Sign out', leaveSync))); }
  const fresh = !pending.vault;
  const [p1, l1] = secret('Passphrase', fresh ? 'new-password' : 'off'), [p2, l2] = secret('Passphrase again', 'new-password');
  const agree = h('input', { type: 'checkbox' });
  const go = button(fresh ? 'Create and connect' : 'Connect', async () => {
    if (!p1.value) throw new Error('Enter your passphrase');
    if (fresh && p1.value !== p2.value) throw new Error('The two passphrases are different');
    try { await Sync.connect(pending, p1.value, agree.checked); }
    catch (e) { if (/Start again/.test(e.message)) { pending = null; await render(); } throw e; }
    pending = null; await render(); toast('Connected. Syncing now.'); Sync.auto();
  }, true);
  return section(fresh ? 'Create your Cramberry passphrase' : 'Enter your Cramberry passphrase',
    h('p', {}, fresh ? `It scrambles your cards before they leave this device. It is not your password. Use at least ${Sync.MIN_PASSPHRASE} characters. Four or five random words work well.` : 'Use the passphrase you created on your first device. It is not your password.'),
    form(go, l1, fresh && l2), showBox(p1, p2),
    fresh && h('div', { className: 'banner' }, h('strong', { className: 'warn' }, 'If you forget this passphrase, the synced copy cannot be recovered.'),
      h('p', {}, 'Not by you, Supabase or anyone else. There is no reset. The cards on your devices and in your backup files are not affected. Write it down somewhere safe, away from your devices.'),
      h('label', { className: 'tick' }, agree, 'I understand, and I have written it down.')),
    h('div', { className: 'row' }, go, button('Sign out', leaveSync)));
}
async function leaveSync() {
  const s = await Sync.status(), only = s.connected && s.waiting ? ` ${count(s.waiting, 'change')} not synced yet will be only on this device.` : '';
  if (s.connected && !confirm('Sign out of sync on this device? It forgets the sign-in and passphrase. Your cards stay here and on the server.' + only)) return;
  await Sync.signOut(); pending = null; report = ''; await render();
}

// ---- Backup ----
const isIOS = /iPhone|iPad|iPod/.test(navigator.userAgent);
let ready = null;
// Returns true once the file was handed over, false if it was cancelled or needs one more tap.
async function saveFile(name) {
  const file = ready || new File([await exportBackup()], name, { type: 'application/json' });
  if (isIOS && navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file] }); ready = null; return true; }
    catch (e) {
      // Making a big file can take longer than iPhone allows between the tap and the share sheet.
      if (e.name === 'NotAllowedError') { ready = file; toast('The file is ready. Tap the same button again.'); return false; }
      ready = null; if (e.name === 'AbortError') { toast('Not saved'); return false; }
      throw e;
    }
  }
  const u = URL.createObjectURL(file);
  h('a', { href: u, download: name }).click(); setTimeout(() => URL.revokeObjectURL(u), 60000);
  return true;
}
async function viewBackup() {
  const last = await S.local.get('lastBackup');
  const input = h('input', { type: 'file', onchange: act(async e => {
    const f = e.target.files[0]; if (!f) return;
    const r = await importBackup(await f.text()); await render();
    toast(`Added ${count(r.changes, 'change')} and ${count(r.files, 'picture or sound', 'pictures or sounds')}. Nothing was overwritten.`);
  }) });
  return section('Backup', rows([['Last backup from this device', last ? when(last) : 'never']]),
    h('p', {}, 'One file with everything, separate from sync. Restoring adds what is missing and overwrites nothing.'),
    h('p', { className: 'dim' }, 'The file is not encrypted, so keep it somewhere private. It does not contain your sign-in or passphrase.'),
    h('div', { className: 'row' }, button('Save a backup', async () => {
      if (!await saveFile(`cramberry-backup-${dayOf()}.json`)) return;
      await S.local.set('lastBackup', Date.now()); await render(); toast('Backup file handed over. Check that it is where you want it.');
    }, true), h('label', { className: 'file' }, 'Restore from a file', input)));
}
