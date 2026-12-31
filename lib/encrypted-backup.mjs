/**
 * PROOF OF CONCEPT, synthetic data only. Encrypted backup of journal entries as one string.
 * Not reviewed by a cryptographer, not connected to the demo, not the product format.
 *
 * Runs in Node (scrypt is not part of Web Crypto). No disk, browser storage, network or clock:
 * the caller passes entries in and gets a string or a staged result back. Nothing here applies,
 * merges or overwrites anything. Format, limits and known gaps: docs/ARCHITECTURE.md, section 7.C.
 */
import { randomBytes, scrypt, webcrypto } from 'node:crypto';
import { promisify } from 'node:util';
import { validateEntry } from './journal.mjs';

const FORMAT = 'echo-backup-poc';
const VERSION = 1;
// Fixed for version 1. A file cannot ask for weaker or more expensive parameters.
const KDF = { name: 'scrypt', N: 131072, r: 8, p: 1 };
const KDF_MAXMEM = 256 * 1024 * 1024; // the parameters above need 128 MiB
const CIPHER = 'AES-256-GCM';
const SALT_BYTES = 16, NONCE_BYTES = 12, TAG_BYTES = 16;
const MEDIA = 'references-only';
const FIELDS = ['date', 'status', 'question', 'text', 'audioId'];
const AUDIO_ID = /^[A-Za-z0-9_-]{1,96}$/;

const maxPlaintextBytes = 32 * 1024 * 1024;
export const LIMITS = Object.freeze({
  minPassphraseChars: 15,
  maxPassphraseBytes: 1024,
  maxEntries: 36_600,
  maxTextChars: 100_000,
  maxQuestionChars: 1_000,
  maxPlaintextBytes,
  maxBackupChars: Math.ceil((maxPlaintextBytes + TAG_BYTES) * 4 / 3) + 512
});

const deriveBits = promisify(scrypt);
const utf8 = s => new TextEncoder().encode(s);

/** Carries a code and, for entries, a position. Never journal text, dates, the passphrase or a cause. */
export class BackupError extends Error {
  constructor(code, index) {
    super('Backup rejected: ' + code + (index === undefined ? '' : ' at entry ' + index));
    this.name = 'BackupError';
    this.code = code;
    if (index !== undefined) this.index = index;
  }
}
const fail = (code, index) => { throw new BackupError(code, index); };

function parseJson(text, code) {
  // The native error quotes a piece of its input, which may be journal text.
  try { return JSON.parse(text); } catch { return fail(code); }
}

/** NFC, so the same words typed on another system open the file. Nothing is trimmed. */
function passphraseBytes(passphrase) {
  if (typeof passphrase !== 'string' || passphrase.length > LIMITS.maxPassphraseBytes || !passphrase.isWellFormed()) fail('invalid_passphrase');
  const normal = passphrase.normalize('NFC');
  const bytes = utf8(normal);
  if ([...normal].length < LIMITS.minPassphraseChars || bytes.length > LIMITS.maxPassphraseBytes) fail('invalid_passphrase');
  return bytes;
}

/** A field this version cannot carry is an error: dropping it would be a silent loss. */
function copyEntry(raw, index) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) fail('invalid_entry', index);
  if (Reflect.ownKeys(raw).some(k => !FIELDS.includes(k))) fail('unknown_field', index);
  const entry = {};
  for (const field of FIELDS) {
    if (!Object.hasOwn(raw, field)) continue;
    entry[field] = raw[field];
    if (typeof entry[field] !== 'string') fail('invalid_entry', index);
  }
  // Without the pinned wording a later reader would have to guess which question was answered.
  if (!entry.question?.trim()) fail('missing_question', index);
  if (entry.question.length > LIMITS.maxQuestionChars || entry.text?.length > LIMITS.maxTextChars) fail('too_large', index);
  if (entry.audioId !== undefined && !AUDIO_ID.test(entry.audioId)) fail('invalid_entry', index);
  try { validateEntry(entry); } catch { fail('invalid_entry', index); }
  return Object.freeze(entry);
}

/** Checked frozen copies in date order. The input array and its records are only read. */
function copyEntries(raw) {
  if (!Array.isArray(raw)) fail('invalid_entries');
  // An unreadable journal can look empty; an empty backup must not pass for a good one.
  if (raw.length === 0) fail('no_entries');
  if (raw.length > LIMITS.maxEntries) fail('too_large');
  const byDate = new Map();
  let bytes = 0;
  for (let i = 0; i < raw.length; i++) {
    const entry = copyEntry(raw[i], i);
    if (byDate.has(entry.date)) fail('duplicate_date', i);
    byDate.set(entry.date, entry);
    bytes += Buffer.byteLength(JSON.stringify(entry)) + 1;
    if (bytes > LIMITS.maxPlaintextBytes) fail('too_large');
  }
  return [...byDate.values()].sort((a, b) => a.date < b.date ? -1 : 1);
}

const payloadText = entries => JSON.stringify({ media: MEDIA, entries });
const headerFor = (salt, nonce) => ({ format: FORMAT, version: VERSION, kdf: { ...KDF, salt }, cipher: { name: CIPHER, nonce } });

async function aesKey(passphrase, salt, usage) {
  const { N, r, p } = KDF;
  const bits = await deriveBits(passphrase, salt, 32, { N, r, p, maxmem: KDF_MAXMEM });
  return webcrypto.subtle.importKey('raw', bits, 'AES-GCM', false, [usage]);
}
/** The whole readable header is authenticated together with the ciphertext. */
const gcm = (header, nonce) => ({ name: 'AES-GCM', iv: nonce, additionalData: utf8(JSON.stringify(header)), tagLength: TAG_BYTES * 8 });

/** Returns the backup as a string. Entries are copied before the first await. */
export async function createBackup(entries, passphrase) {
  const secret = passphraseBytes(passphrase);
  const plaintext = utf8(payloadText(copyEntries(entries)));
  const salt = randomBytes(SALT_BYTES), nonce = randomBytes(NONCE_BYTES);
  const header = headerFor(salt.toString('base64url'), nonce.toString('base64url'));
  const key = await aesKey(secret, salt, 'encrypt');
  const sealed = await webcrypto.subtle.encrypt(gcm(header, nonce), key, plaintext);
  return JSON.stringify({ ...header, ciphertext: Buffer.from(sealed).toString('base64url') });
}

function decodeBase64url(value) {
  if (typeof value !== 'string') fail('invalid_envelope');
  const bytes = Buffer.from(value, 'base64url');
  if (bytes.toString('base64url') !== value) fail('invalid_envelope');
  return bytes;
}

function readEnvelope(backup) {
  if (typeof backup !== 'string') fail('invalid_envelope');
  if (backup.length > LIMITS.maxBackupChars) fail('too_large');
  const raw = parseJson(backup, 'invalid_envelope');
  if (raw?.format !== FORMAT) fail('unsupported_format');
  if (raw.version !== VERSION) fail('unsupported_version');
  const salt = decodeBase64url(raw.kdf?.salt), nonce = decodeBase64url(raw.cipher?.nonce), sealed = decodeBase64url(raw.ciphertext);
  if (salt.length !== SALT_BYTES || nonce.length !== NONCE_BYTES || sealed.length <= TAG_BYTES) fail('invalid_envelope');
  const header = headerFor(raw.kdf.salt, raw.cipher.nonce);
  // One allowed spelling: rejects unknown or repeated fields and any other KDF or cipher settings.
  if (JSON.stringify({ ...header, ciphertext: raw.ciphertext }) !== backup) fail('invalid_envelope');
  return { header, salt, nonce, sealed };
}

function readPayload(bytes) {
  let text;
  try { text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes); } catch { fail('invalid_payload'); }
  const raw = parseJson(text, 'invalid_payload');
  const entries = copyEntries(raw?.entries);
  if (payloadText(entries) !== text) fail('invalid_payload');
  return entries;
}

/**
 * Opens and fully checks a backup, then hands it back as a proposal. It does not know what the
 * current journal holds: matching dates, entries deleted since, and missing audio are for the
 * caller to compare and the person to decide. `summary` holds no answers and no questions;
 * `entries` does, so a screen must keep earlier answers hidden by the usual rule.
 */
export async function stageRestore(backup, passphrase) {
  const secret = passphraseBytes(passphrase);
  const { header, salt, nonce, sealed } = readEnvelope(backup);
  const key = await aesKey(secret, salt, 'decrypt');
  let bytes;
  // A wrong passphrase and a changed file look the same here, and are reported the same.
  try { bytes = await webcrypto.subtle.decrypt(gcm(header, nonce), key, sealed); } catch { fail('authentication_failed'); }
  const entries = readPayload(bytes);
  const count = status => entries.filter(e => e.status === status).length;
  return Object.freeze({
    applied: false,
    summary: Object.freeze({
      entries: entries.length,
      firstDate: entries[0].date,
      lastDate: entries.at(-1).date,
      sealed: count('sealed'), draft: count('draft'), skipped: count('skipped'),
      audioReferences: entries.filter(e => e.audioId !== undefined).length,
      audioIncluded: false
    }),
    entries: Object.freeze(entries)
  });
}
