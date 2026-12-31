// Encryption: passphrase -> PBKDF2-SHA256 -> AES-256-GCM. Built into the browser, no library.
export const ITER = 600000;
const enc = new TextEncoder(), dec = new TextDecoder();

export function b64(buf) {
  const u = new Uint8Array(buf); let s = '';
  for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode(...u.subarray(i, i + 32768));
  return btoa(s);
}
export const unb64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));

export async function deriveKey(passphrase, salt, iterations) {
  const base = await crypto.subtle.importKey('raw', enc.encode(passphrase.normalize('NFC')), 'PBKDF2', false, ['deriveKey']);
  // Not extractable: the page can use the key but cannot read it back out.
  return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}
// The file's path is bound in, so a scrambled file cannot be swapped for another one unnoticed.
export async function seal(key, path, bytes) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: enc.encode(path) }, key, bytes));
  const out = new Uint8Array(13 + ct.length);
  out[0] = 1; out.set(iv, 1); out.set(ct, 13);
  return out;
}
export async function unseal(key, path, bytes) {
  const u = new Uint8Array(bytes);
  if (u[0] !== 1) throw new Error('Unknown file version');
  return crypto.subtle.decrypt({ name: 'AES-GCM', iv: u.subarray(1, 13), additionalData: enc.encode(path) }, key, u.subarray(13));
}
export const sealJSON = (k, p, v) => seal(k, p, enc.encode(JSON.stringify(v)));
export const unsealJSON = async (k, p, b) => JSON.parse(dec.decode(await unseal(k, p, b)));

export async function newVault(passphrase) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const key = await deriveKey(passphrase, salt, ITER);
  const check = b64(await sealJSON(key, 'vault.json', 'cramberry'));
  return { key, text: JSON.stringify({ version: 1, kdf: 'PBKDF2-SHA256', iterations: ITER, salt: b64(salt), check }) };
}
export async function openVault(passphrase, text) {
  const v = JSON.parse(text);
  if (v.version !== 1 || !(v.iterations >= ITER && v.iterations <= 1e7)) throw new Error('The sync storage uses settings this version of the app does not accept');
  const key = await deriveKey(passphrase, unb64(v.salt), v.iterations);
  try { await unsealJSON(key, 'vault.json', unb64(v.check)); } catch { throw new Error('That passphrase does not match'); }
  return key;
}
