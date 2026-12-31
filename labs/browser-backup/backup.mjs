/**
 * LAB ONLY, invented records only. Encrypted copy opened with a random recovery key, in Web Crypto.
 * Not reviewed by a cryptographer, not the product format, not compatible with lib/encrypted-backup.mjs.
 *
 * There is no way to pass journal entries in: a copy always holds LAB_ENTRIES, and a file that holds
 * anything else is rejected even if its key is right. No storage, network or DOM here.
 * Format and known gaps: README.md in this folder.
 */
import { validateEntry } from '../../lib/journal.mjs';
import { LAB_ENTRIES } from './fixtures.mjs';

const FORMAT = 'echo-backup-lab';
const VERSION = 1;
const CIPHER = 'AES-256-GCM';
const KEY_BYTES = 32, CHECK_BYTES = 3, NONCE_BYTES = 12, TAG_BYTES = 16;
const FIELDS = ['date', 'status', 'question', 'text'];
const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'; // Crockford base32: no I, L, O, U

export const KEY_CHARS = (KEY_BYTES + CHECK_BYTES) * 8 / 5; // 56
export const LIMITS = Object.freeze({ maxFileBytes: 64 * 1024, maxEntries: 50, maxTextChars: 2_000, maxQuestionChars: 300 });

/** Carries only a code: never record text, dates, the key or a cause. */
export class LabBackupError extends Error {
  constructor(code) {
    super('Lab copy rejected: ' + code);
    this.name = 'LabBackupError';
    this.code = code;
  }
}
const fail = code => { throw new LabBackupError(code); };

const utf8 = s => new TextEncoder().encode(s);
function fromUtf8(bytes, code) {
  try { return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes); } catch { return fail(code); }
}
function parseJson(text, code) {
  // The native error quotes a piece of its input.
  try { return JSON.parse(text); } catch { return fail(code); }
}
const toBase64url = bytes => btoa(Array.from(bytes, b => String.fromCharCode(b)).join(''))
  .replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
function fromBase64url(value) {
  if (typeof value !== 'string' || !/^[A-Za-z0-9_-]+$/.test(value)) fail('invalid_envelope');
  let bytes;
  try { bytes = Uint8Array.from(atob(value.replaceAll('-', '+').replaceAll('_', '/')), c => c.charCodeAt(0)); } catch { fail('invalid_envelope'); }
  if (toBase64url(bytes) !== value) fail('invalid_envelope');
  return bytes;
}

/** First bytes of SHA-256: catches a mistyped key before the file is touched. It adds no secrecy. */
const checkBytes = async key => new Uint8Array(await crypto.subtle.digest('SHA-256', key)).slice(0, CHECK_BYTES);

/** 14 groups of 4 characters: 256 random bits and a 24-bit typo check. */
async function formatKey(key) {
  const bits = [...key, ...await checkBytes(key)].map(b => b.toString(2).padStart(8, '0')).join('');
  return bits.match(/.{5}/g).map(b => ALPHABET[parseInt(b, 2)]).join('').match(/.{4}/g).join('-');
}

/** Case, spaces and dashes do not matter; O reads as 0, I and L as 1. */
async function parseKey(text) {
  if (typeof text !== 'string' || text.length > 200) fail('invalid_key');
  const chars = text.toUpperCase().replace(/[\s\-‐‑–—]/g, '').replaceAll('O', '0').replace(/[IL]/g, '1');
  if (chars.length !== KEY_CHARS || [...chars].some(c => !ALPHABET.includes(c))) fail('invalid_key');
  const bits = [...chars].map(c => ALPHABET.indexOf(c).toString(2).padStart(5, '0')).join('');
  const bytes = Uint8Array.from(bits.match(/.{8}/g), b => parseInt(b, 2));
  const key = bytes.slice(0, KEY_BYTES);
  if ((await checkBytes(key)).some((b, i) => b !== bytes[KEY_BYTES + i])) fail('key_typo');
  return key;
}

function checkEntries(raw) {
  if (!Array.isArray(raw) || raw.length === 0) fail('invalid_payload');
  if (raw.length > LIMITS.maxEntries) fail('too_large');
  let last = '';
  return raw.map(item => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) fail('invalid_entry');
    if (Object.keys(item).some(k => !FIELDS.includes(k))) fail('unknown_field');
    const entry = {};
    for (const field of FIELDS) {
      if (!Object.hasOwn(item, field)) continue;
      if (typeof item[field] !== 'string') fail('invalid_entry');
      entry[field] = item[field];
    }
    if (!entry.question?.trim()) fail('invalid_entry');
    if (entry.question.length > LIMITS.maxQuestionChars || entry.text?.length > LIMITS.maxTextChars) fail('too_large');
    try { validateEntry(entry); } catch { fail('invalid_entry'); }
    if (entry.date === last) fail('duplicate_date');
    if (entry.date < last) fail('invalid_payload');
    last = entry.date;
    return Object.freeze(entry);
  });
}

const payloadText = entries => JSON.stringify({ entries });
const headerFor = nonce => ({ format: FORMAT, version: VERSION, cipher: { name: CIPHER, nonce } });
/** The whole readable header is authenticated together with the ciphertext. */
const gcm = (header, nonce) => ({ name: 'AES-GCM', iv: nonce, additionalData: utf8(JSON.stringify(header)), tagLength: TAG_BYTES * 8 });
const aesKey = (key, usage) => crypto.subtle.importKey('raw', key, 'AES-GCM', false, [usage]);

/** Every copy gets its own new key, so a key never meets a second nonce. */
export async function createLabCopy() {
  const key = crypto.getRandomValues(new Uint8Array(KEY_BYTES));
  const nonce = crypto.getRandomValues(new Uint8Array(NONCE_BYTES));
  const header = headerFor(toBase64url(nonce));
  const sealed = await crypto.subtle.encrypt(gcm(header, nonce), await aesKey(key, 'encrypt'), utf8(payloadText(LAB_ENTRIES)));
  const file = JSON.stringify({ ...header, ciphertext: toBase64url(new Uint8Array(sealed)) });
  return Object.freeze({ file, recoveryKey: await formatKey(key) });
}

function readEnvelope(bytes) {
  if (!(bytes instanceof Uint8Array)) fail('invalid_envelope');
  if (bytes.length > LIMITS.maxFileBytes) fail('too_large');
  const text = fromUtf8(bytes, 'invalid_envelope');
  const raw = parseJson(text, 'invalid_envelope');
  if (raw?.format !== FORMAT) fail('unsupported_format');
  if (raw.version !== VERSION) fail('unsupported_version');
  const nonce = fromBase64url(raw.cipher?.nonce), sealed = fromBase64url(raw.ciphertext);
  if (nonce.length !== NONCE_BYTES || sealed.length <= TAG_BYTES) fail('invalid_envelope');
  const header = headerFor(raw.cipher.nonce);
  // One allowed spelling: rejects unknown or repeated fields, another cipher and extra whitespace.
  if (JSON.stringify({ ...header, ciphertext: raw.ciphertext }) !== text) fail('invalid_envelope');
  return { header, nonce, sealed };
}

/** Checks the whole file and returns frozen entries as a proposal. Applies nothing. */
export async function openLabCopy(bytes, recoveryKey) {
  const { header, nonce, sealed } = readEnvelope(bytes);
  const key = await aesKey(await parseKey(recoveryKey), 'decrypt');
  let plain;
  // Another key and a changed file look the same here, and are reported the same.
  try { plain = await crypto.subtle.decrypt(gcm(header, nonce), key, sealed); } catch { fail('authentication_failed'); }
  const text = fromUtf8(plain, 'invalid_payload');
  const raw = parseJson(text, 'invalid_payload');
  const entries = checkEntries(raw?.entries);
  if (payloadText(entries) !== text) fail('invalid_payload');
  if (text !== payloadText(LAB_ENTRIES)) fail('not_lab_fixture');
  return Object.freeze({ applied: false, entries: Object.freeze(entries) });
}
