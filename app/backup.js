// One file with everything: every change (so also the Trash, older versions and reviews),
// pictures and sounds. Separate from sync. Not encrypted. Never holds the access key or passphrase.
import * as S from './store.js';
import { b64, unb64 } from './crypt.js';
const FORMAT = 'cramberry-app-backup';
const enc = new TextEncoder();

export async function exportBackup() {
  const events = JSON.stringify(await S.allChanges());
  const parts = [`{"format":"${FORMAT}","version":1,"exportedAt":"${new Date().toISOString()}","sha256":"${await S.sha256(enc.encode(events))}","events":${events},"media":[`];
  for (const [i, m] of (await S.allMedia()).entries()) parts.push((i ? ',' : '') + JSON.stringify({ id: m.id, type: m.type, sha256: m.sha256, data: b64(m.data) }));
  parts.push(']}');
  return new Blob(parts, { type: 'application/json' });
}
// Adds what is missing here. Nothing is overwritten. The whole file is checked before anything is saved.
export async function importBackup(text) {
  const damaged = new Error('The file is damaged. Nothing was imported.');
  let d;
  try { d = JSON.parse(text); } catch { throw new Error('This is not a Cramberry backup, or it is damaged. Nothing was imported.'); }
  if (d?.format !== FORMAT || !Array.isArray(d.events) || !Array.isArray(d.media)) throw new Error('This is not a Cramberry backup. Nothing was imported.');
  if (d.version !== 1) throw new Error('This backup is from a newer version of the app. Update first. Nothing was imported.');
  const media = [];
  try {
    if (await S.sha256(enc.encode(JSON.stringify(d.events))) !== d.sha256) throw damaged;
    S.check(d.events);
    for (const m of d.media) { const x = { ...m, data: unb64(m.data).buffer }; await S.checkMedia(x); media.push(x); }
  } catch (e) { console.warn(e); throw damaged; }
  let files = 0;
  for (const m of media) if (await S.mergeMedia(m)) files++;
  return { changes: await S.merge(d.events), files };
}
