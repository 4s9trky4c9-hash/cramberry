// The settings screen: new cards per day, sync and backup.
import * as S from './store.js';
import * as Sync from './sync.js';
import { exportBackup, importBackup } from './backup.js';
import { dayOf } from './format.js';
import { h, toast, act, button, section, rows, count, field } from './ui.js';
import { allDecks } from './decks.js';
import { installed, version } from './install.js';
import { LIMITS, usualLimit, rulesFor } from './plan.js';

let render;
export async function settingsScreen(redraw) { render = redraw; return [h('div', { className: 'one' }, h('h1', {}, 'Settings')), await viewStudy(), await viewSync(), await viewBackup(), await viewDevice()]; }

async function viewDevice() {
  const [v, kept] = await Promise.all([version(), navigator.storage?.persisted?.()]);
  return section('This device', rows([['Installed as an app', installed() ? 'yes' : 'no'], ['Opens offline', v ? 'yes' : 'not yet'], ['Browser keeps the cards', kept ? 'permanently' : 'not promised'], ['Version', v || 'unknown']]),
    !kept && h('p', { className: 'dim' }, 'This browser may clear the cards if space runs low. Use the installed app, sync, and keep backups.'));
}

async function viewStudy() {
  const [settings, decks] = await Promise.all([S.find('settings', 'main'), allDecks()]);
  const number = (value, usual) => h('input', { type: 'number', inputMode: 'numeric', min: 0, max: 999, value: value ?? '', placeholder: usual == null ? null : `${usual} (usual)` });
  const law = number(settings?.newPerDayLaw ?? LIMITS.law), other = number(settings?.newPerDayOther ?? LIMITS.other), own = decks.map(d => [d, number(d.newPerDay, usualLimit(d, settings))]);
  const read = (box, empty) => {
    const n = Number(box.value); if (!box.validity.badInput && box.value.trim() === '' && empty !== undefined) return empty;
    if (box.value.trim() === '' || !Number.isInteger(n) || n < 0 || n > 999) throw new Error('Write a whole number from 0 to 999');
    return n;
  };
  return section('New cards a day', field('Law decks', law), field('Other decks', other),
    h('p', { className: 'dim' }, 'A deck counts as law when its subject has the word "Law" in it.'),
    decks.length > 0 && h('details', { open: decks.some(d => d.newPerDay != null) }, h('summary', {}, 'Set a different limit for one deck'), own.map(([d, box]) => field(d.name, box)), h('p', { className: 'dim' }, 'Leave a box empty to use the usual limit.')),
    decks.length > 0 && h('p', {}, `Together: up to ${count(decks.reduce((n, d) => n + rulesFor(d, settings).limit, 0), 'new card')} a day. Each one means several reviews over the next weeks.`),
    h('p', { className: 'dim' }, 'A study day ends at 4 a.m.'),
    h('div', { className: 'row' }, button('Save limits', async () => {
      const set = { newPerDayLaw: read(law), newPerDayOther: read(other) }, changes = [{ type: 'settings', ref: 'main', set }];
      for (const [d, box] of own) { const n = read(box, null); if (n !== (d.newPerDay ?? null)) changes.push({ type: 'deck', ref: d.id, set: { newPerDay: n } }); }
      await S.save(changes); await render(); toast('Limits saved.');
    })));
}

const size = n => n >= 1e9 ? (n / 1e9).toFixed(2) + ' GB' : n >= 1e6 ? (n / 1e6).toFixed(1) + ' MB' : Math.ceil(n / 1e3) + ' KB';
const when = t => new Date(t).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

// ---- Sync ----
let pending = null, replacing = false, report = '';
const secret = (label, auto = 'off') => { const i = h('input', { type: 'password', autocomplete: auto, autocapitalize: 'none', spellcheck: false }); return [i, h('label', {}, label, i)]; };
const showBox = (...inputs) => h('label', { className: 'tick' }, h('input', { type: 'checkbox', onchange: e => inputs.forEach(i => { i.type = e.target.checked ? 'text' : 'password'; }) }), 'Show what I type');
const keyHelp = () => h('p', { className: 'dim' }, 'On GitHub, make a fine-grained key for this device only: access to the sync repository and nothing else, with "Contents: Read and write". The key stays on this device and is sent only to GitHub.');

async function viewSync() {
  const cfg = await S.local.get('sync');
  if (cfg && replacing) {
    const [key, label] = secret('New access key for this device');
    return section('Replace the access key', keyHelp(), label, showBox(key), h('div', { className: 'row' },
      button('Use this key', async () => { await Sync.replaceKey(key.value); replacing = false; await render(); toast('Key replaced. Now cancel the old one on GitHub.'); }, true),
      button('Back', async () => { replacing = false; await render(); })));
  }
  if (cfg) {
    const last = await S.local.get('lastSync'), n = await S.waitingCount('events') + await S.waitingCount('media');
    return section('Encrypted sync',
      rows([['Connected to', cfg.repo], ['Waiting to send', String(n)], ['Last synced', last ? when(last.at) : 'never'], ...(last ? [['Synced data', `${size(last.total)} of about 1 GB`]] : [])]),
      last?.total > 8e8 && h('p', { className: 'warn' }, 'The synced data is close to the 1 GB that GitHub recommends as a maximum.'),
      h('p', { role: 'status', id: 'report' }, report),
      h('div', { className: 'row' },
        button('Sync now', async () => {
          const r = await Sync.sync();
          report = `Received ${count(r.received, 'change')}, sent ${count(r.sent, 'change')}, moved ${count(r.files, 'picture or sound', 'pictures or sounds')}.` + (r.problems ? ` ${count(r.problems, 'file')} could not be read and will be tried again.` : '');
          await render();
        }, true),
        button('Replace access key', async () => { replacing = true; await render(); }),
        button('Disconnect', async () => { if (confirm('Disconnect this device? It forgets the access key and passphrase. Your cards stay here and in the sync storage.')) { await Sync.disconnect(); report = ''; await render(); } })));
  }
  if (!pending) {
    const repo = h('input', { placeholder: 'your-name/repository-name', autocapitalize: 'none', autocorrect: 'off', spellcheck: false });
    const [key, label] = secret('Access key for this device');
    return section('Connect encrypted sync', h('p', {}, 'Step 1 of 2. Use a private repository made only for this.'),
      h('label', {}, 'Private repository', repo), label, showBox(key), keyHelp(),
      h('div', { className: 'row' }, button('Check connection', async () => { pending = await Sync.check(repo.value, key.value); await render(); }, true)));
  }
  const fresh = !pending.vault;
  const [p1, l1] = secret('Passphrase', fresh ? 'new-password' : 'current-password'), [p2, l2] = secret('Passphrase again', 'new-password');
  const agree = h('input', { type: 'checkbox' });
  return section(fresh ? 'Create your passphrase' : 'Enter your passphrase',
    h('p', {}, fresh ? `Step 2 of 2. Use at least ${Sync.MIN_PASSPHRASE} characters. Four or five random words work well.` : 'Step 2 of 2. Use the passphrase you created on your first device.'),
    l1, fresh && l2, showBox(p1, p2),
    fresh && h('div', { className: 'banner' }, h('strong', { className: 'warn' }, 'If you forget this passphrase, the synced copy cannot be recovered.'),
      h('p', {}, 'Not by you, GitHub or anyone else. There is no reset. The cards on your devices and in your backup files are not affected. Write it down somewhere safe, away from your devices.'),
      h('label', { className: 'tick' }, agree, 'I understand, and I have written it down.')),
    h('div', { className: 'row' }, button(fresh ? 'Create and connect' : 'Connect', async () => {
      if (!p1.value) throw new Error('Enter your passphrase');
      if (fresh && p1.value !== p2.value) throw new Error('The two passphrases are different');
      try { await Sync.connect(pending, p1.value, agree.checked); }
      catch (e) { if (/Start again/.test(e.message)) { pending = null; await render(); } throw e; }
      pending = null; await render(); toast('Connected. Tap Sync now.');
    }, true), button('Back', async () => { pending = null; await render(); })));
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
    h('p', { className: 'dim' }, 'The file is not encrypted, so keep it somewhere private. It does not contain your access key or passphrase.'),
    h('div', { className: 'row' }, button('Save a backup', async () => {
      if (!await saveFile(`cramberry-backup-${dayOf()}.json`)) return;
      await S.local.set('lastBackup', Date.now()); await render(); toast('Backup file handed over. Check that it is where you want it.');
    }, true), h('label', { className: 'file' }, 'Restore from a file', input)));
}
