import test from 'node:test';
import assert from 'node:assert/strict';
import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { LAB_ENTRIES, LAB_JOURNALS } from '../labs/browser-backup/fixtures.mjs';
import { KEY_CHARS, LIMITS, LabBackupError, createLabCopy, openLabCopy } from '../labs/browser-backup/backup.mjs';
import { CHOICES, applyRestore, compareWithJournal } from '../labs/browser-backup/restore-plan.mjs';
import { validateEntry } from '../lib/journal.mjs';

const root = new URL('../', import.meta.url);
const read = path => readFileSync(new URL(path, root), 'utf8');
const bytes = text => new TextEncoder().encode(text);
const open = (file, key) => openLabCopy(typeof file === 'string' ? bytes(file) : file, key);
const rejects = async (promise, code) => {
  let error;
  await assert.rejects(promise, e => { error = e; return true; });
  assert.ok(error instanceof LabBackupError, String(error));
  assert.equal(error.code, code);
  assert.equal(error.message, 'Lab copy rejected: ' + code); // a code, nothing from the file or the key
};

// Second implementation of the format in labs/browser-backup/README.md, sharing no code with the module.
const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
function keyByHand(raw) {
  let n = BigInt('0x' + Buffer.concat([raw, createHash('sha256').update(raw).digest().subarray(0, 3)]).toString('hex'));
  let out = '';
  for (let i = 0; i < 56; i++) { out = ALPHABET[Number(n % 32n)] + out; n /= 32n; }
  return out.replace(/(.{4})(?=.)/g, '$1-');
}
function rawKey(text) {
  const n = [...text.replaceAll('-', '')].reduce((sum, c) => sum * 32n + BigInt(ALPHABET.indexOf(c)), 0n);
  return Buffer.from(n.toString(16).padStart(70, '0'), 'hex').subarray(0, 32);
}
const RAW = randomBytes(32), KEY = keyByHand(RAW);
function sealByHand(payload, change = {}) {
  const nonce = randomBytes(12);
  const header = { format: 'echo-backup-lab', version: 1, cipher: { name: 'AES-256-GCM', nonce: nonce.toString('base64url') }, ...change };
  const c = createCipheriv('aes-256-gcm', RAW, nonce).setAAD(Buffer.from(JSON.stringify(header)));
  const sealed = Buffer.concat([c.update(payload), c.final(), c.getAuthTag()]);
  return JSON.stringify({ ...header, ciphertext: sealed.toString('base64url') });
}
const payload = (entries, more = {}) => JSON.stringify({ entries, ...more });
const changed = (index, more) => LAB_ENTRIES.map((e, i) => i === index ? { ...e, ...more } : e);

const copy = await createLabCopy();
const tamper = change => { const e = JSON.parse(copy.file); change(e); return JSON.stringify(e); };

test('a copy opens with its key and returns the exact lab records as a frozen proposal', async () => {
  const opened = await open(copy.file, copy.recoveryKey);
  assert.equal(opened.applied, false);
  assert.deepEqual(opened.entries, LAB_ENTRIES);
  assert.ok(Object.isFrozen(opened) && Object.isFrozen(opened.entries) && opened.entries.every(Object.isFrozen));
});

test('an independent implementation reads the module and is read by it', async () => {
  const { ciphertext, ...header } = JSON.parse(copy.file);
  const sealed = Buffer.from(ciphertext, 'base64url');
  assert.equal(keyByHand(rawKey(copy.recoveryKey)), copy.recoveryKey);
  const d = createDecipheriv('aes-256-gcm', rawKey(copy.recoveryKey), Buffer.from(header.cipher.nonce, 'base64url'));
  d.setAAD(Buffer.from(JSON.stringify(header))).setAuthTag(sealed.subarray(-16));
  assert.equal(Buffer.concat([d.update(sealed.subarray(0, -16)), d.final()]).toString('utf8'), payload(LAB_ENTRIES));
  assert.deepEqual((await open(sealByHand(payload(LAB_ENTRIES)), KEY)).entries, LAB_ENTRIES);
});

test('the committed v1 file still opens', async () => {
  const saved = JSON.parse(read('tests/fixtures/echo-backup-lab-v1.json'));
  assert.deepEqual((await open(saved.file, saved.recoveryKey)).entries, LAB_ENTRIES);
});

test('key is 256 random bits, new for every copy, and is never written to the file', async () => {
  const more = await Promise.all(Array.from({ length: 20 }, createLabCopy));
  assert.equal(new Set(more.map(c => c.recoveryKey)).size, 20);
  assert.equal(new Set(more.map(c => JSON.parse(c.file).cipher.nonce)).size, 20);
  assert.equal(new Set(more.map(c => JSON.parse(c.file).ciphertext)).size, 20);
  for (const c of more) {
    assert.match(c.recoveryKey, /^([0-9A-HJKMNP-TV-Z]{4}-){13}[0-9A-HJKMNP-TV-Z]{4}$/);
    const raw = rawKey(c.recoveryKey);
    assert.equal(raw.length, 32);
    for (const form of [c.recoveryKey, c.recoveryKey.replaceAll('-', ''), raw.toString('hex'), raw.toString('base64url'), raw.toString('base64')]) assert.ok(!c.file.includes(form));
    await rejects(open(copy.file, c.recoveryKey), 'authentication_failed');
  }
});

test('the open part of the file shows no dates, questions, texts or counts', () => {
  const { ciphertext, ...header } = JSON.parse(copy.file);
  assert.deepEqual(Object.keys(header), ['format', 'version', 'cipher']);
  assert.deepEqual(Object.keys(header.cipher), ['name', 'nonce']);
  assert.doesNotMatch(Buffer.from(ciphertext, 'base64url').toString('latin1'), /2027|2028|sealed|question/);
});

test('key tolerates how people type it and separates a typo from a wrong key', async () => {
  const k = copy.recoveryKey;
  for (const form of [k.toLowerCase(), k.replaceAll('-', ''), ' ' + k.replaceAll('-', ' \n') + '\t', k.replaceAll('-', '—'),
    k.replaceAll('0', 'O').replaceAll('1', 'l')]) assert.deepEqual((await open(copy.file, form)).entries, LAB_ENTRIES);
  assert.equal(KEY_CHARS, 56);
  for (const bad of ['', '   ', k.slice(0, -1), k + 'A', 'U' + k.slice(1), 'Я' + k.slice(1), 'A'.repeat(201), null, undefined, 42, {}]) await rejects(open(copy.file, bad), 'invalid_key');
  // Every position is covered by the typo check. 24 bits: a miss is one in 16 million.
  const plain = k.replaceAll('-', '');
  for (let i = 0; i < 56; i++) await rejects(open(copy.file, plain.slice(0, i) + (plain[i] === '7' ? '8' : '7') + plain.slice(i + 1)), 'key_typo');
});

test('any changed byte of the file is rejected', async () => {
  const good = bytes(copy.file);
  let accepted = 0;
  await Promise.all(Array.from(good, async (_, i) => {
    const bad = good.slice(); bad[i] ^= 1;
    await openLabCopy(bad, copy.recoveryKey).then(() => { accepted++; }, e => assert.ok(e instanceof LabBackupError, String(e)));
  }));
  assert.equal(accepted, 0);
});

test('damaged, foreign, future and oversized files are rejected whole', async () => {
  const cases = [
    ['', 'invalid_envelope'], ['{', 'invalid_envelope'], [copy.file.slice(0, -1), 'invalid_envelope'], [copy.file + '\n', 'invalid_envelope'],
    ['\uFEFF' + copy.file, 'invalid_envelope'], [new Uint8Array([0xff, 0xfe]), 'invalid_envelope'],
    ['null', 'unsupported_format'], ['[]', 'unsupported_format'], [read('tests/fixtures/echo-backup-poc-v1.json'), 'unsupported_format'],
    [tamper(e => { e.format = 'echo-backup-poc'; }), 'unsupported_format'],
    [tamper(e => { e.version = 2; }), 'unsupported_version'], [tamper(e => { e.version = '1'; }), 'unsupported_version'],
    [tamper(e => { e.note = 'x'; }), 'invalid_envelope'], [tamper(e => { e.cipher.name = 'AES-128-GCM'; }), 'invalid_envelope'],
    [tamper(e => { e.cipher.tag = 4; }), 'invalid_envelope'], [tamper(e => { delete e.cipher; }), 'invalid_envelope'],
    [tamper(e => { e.cipher.nonce = 'AAAA'; }), 'invalid_envelope'], [tamper(e => { e.ciphertext = 'AAAA'; }), 'invalid_envelope'],
    [tamper(e => { e.ciphertext += '='; }), 'invalid_envelope'], [tamper(e => { e.ciphertext = 5; }), 'invalid_envelope'],
    [tamper(e => { e.ciphertext = Buffer.from(e.ciphertext, 'base64url').subarray(0, -3).toString('base64url'); }), 'authentication_failed'],
    [copy.file.replace('"version":1', '"version":1,"version":1'), 'invalid_envelope'],
    [new Uint8Array(LIMITS.maxFileBytes + 1), 'too_large']
  ];
  for (const [file, code] of cases) await rejects(open(file, copy.recoveryKey), code);
  await rejects(openLabCopy(copy.file, copy.recoveryKey), 'invalid_envelope'); // bytes only
});

test('header is authenticated: a nonce or cipher text from another copy does not fit', async () => {
  const other = JSON.parse((await createLabCopy()).file);
  await rejects(open(tamper(e => { e.cipher.nonce = other.cipher.nonce; }), copy.recoveryKey), 'authentication_failed');
  await rejects(open(tamper(e => { e.ciphertext = other.ciphertext; }), copy.recoveryKey), 'authentication_failed');
  // Sealed without the header as associated data: right key, right content, still refused.
  const nonce = randomBytes(12), c = createCipheriv('aes-256-gcm', RAW, nonce);
  const sealed = Buffer.concat([c.update(payload(LAB_ENTRIES)), c.final(), c.getAuthTag()]);
  await rejects(open(JSON.stringify({ format: 'echo-backup-lab', version: 1, cipher: { name: 'AES-256-GCM', nonce: nonce.toString('base64url') },
    ciphertext: sealed.toString('base64url') }), KEY), 'authentication_failed');
});

test('correctly encrypted content still has to follow the schema and be the lab records', async () => {
  const E = LAB_ENTRIES;
  const cases = [
    ['not json', 'invalid_payload'], ['null', 'invalid_payload'], [payload([]), 'invalid_payload'], [payload({}), 'invalid_payload'],
    [Buffer.from([0xff]), 'invalid_payload'], [payload(E, { more: 1 }), 'invalid_payload'], [' ' + payload(E), 'invalid_payload'],
    [payload([null]), 'invalid_entry'], [payload([[]]), 'invalid_entry'],
    [payload(changed(0, { audioId: 'clip' })), 'unknown_field'], [payload(changed(0, { note: '' })), 'unknown_field'],
    [payload(changed(0, { date: '2027-02-29' })), 'invalid_entry'], [payload(changed(0, { status: 'open' })), 'invalid_entry'],
    [payload(changed(0, { text: ' ' })), 'invalid_entry'], [payload(changed(0, { text: 7 })), 'invalid_entry'], [payload(changed(2, { text: 'x' })), 'invalid_entry'],
    [payload(changed(0, { question: ' ' })), 'invalid_entry'],
    [payload([E[0], ...E]), 'duplicate_date'], [payload([...E].reverse()), 'invalid_payload'],
    [payload(Array(LIMITS.maxEntries + 1).fill(E[0])), 'too_large'],
    [payload(changed(0, { text: 'x'.repeat(LIMITS.maxTextChars + 1) })), 'too_large'], [payload(changed(0, { question: 'x'.repeat(LIMITS.maxQuestionChars + 1) })), 'too_large'],
    // Valid journals, but not the fixture.
    [payload(E.slice(1)), 'not_lab_fixture'], [payload([...E, { ...E[0], date: '2029-01-01' }]), 'not_lab_fixture'],
    [payload(changed(0, { text: E[0].text + ' ' })), 'not_lab_fixture'], [payload(changed(3, { question: 'Другой вопрос?' })), 'not_lab_fixture']
  ];
  for (const [content, code] of cases) await rejects(open(sealByHand(content), KEY), code);
});

test('fixtures are valid, frozen and cover 2027, 2028 and Feb 29', () => {
  for (const list of [LAB_ENTRIES, ...LAB_JOURNALS.map(j => j.entries)]) {
    assert.ok(Object.isFrozen(list) && list.every(Object.isFrozen));
    list.forEach(validateEntry);
    assert.deepEqual(list.map(e => e.date), [...new Set(list.map(e => e.date))].sort());
    for (const e of list) if (e.text !== undefined) assert.match(e.text, /вымышленный/i);
  }
  assert.deepEqual([...new Set(LAB_ENTRIES.map(e => e.date.slice(0, 4)))], ['2027', '2028']);
  assert.ok(LAB_ENTRIES.some(e => e.date === '2028-02-29'));
});

const [empty, same, diverged] = LAB_JOURNALS;
const kinds = journal => Object.fromEntries(compareWithJournal(journal, LAB_ENTRIES).items.map(i => [i.date, i.kind]));
const pick = { '2027-06-15': 'both', '2028-02-29': 'journal', '2028-03-01': 'journal' };

test('comparison names every new, equal, conflicting, deleted and journal-only date', () => {
  assert.deepEqual([...new Set(Object.values(kinds(empty)))], ['new']);
  assert.deepEqual([...new Set(Object.values(kinds(same)))], ['same']);
  assert.deepEqual(kinds(diverged), { '2027-01-01': 'same', '2027-06-15': 'conflict', '2027-12-31': 'same',
    '2028-02-29': 'deleted', '2028-03-01': 'conflict', '2028-03-02': 'new' });
  assert.deepEqual(compareWithJournal(diverged, LAB_ENTRIES).journalOnly, ['2028-03-10']);
  for (const field of ['status', 'question', 'text']) {
    const journal = { entries: [{ ...LAB_ENTRIES[0], [field]: 'другое' }], deleted: [] };
    assert.equal(kinds(journal)['2027-01-01'], 'conflict', field);
  }
});

test('nothing is applied until every conflict has a valid explicit choice', () => {
  const before = structuredClone(diverged);
  const refused = [{}, ...Object.keys(pick).map(d => ({ ...pick, [d]: undefined })), { ...pick, '2027-06-15': 'newest' },
    { ...pick, '2028-02-29': 'both' }, { ...pick, '2027-01-01': 'copy' }, { ...pick, '2030-01-01': 'copy' }];
  for (const choices of refused) assert.throws(() => applyRestore(diverged, LAB_ENTRIES, choices), RangeError);
  applyRestore(diverged, LAB_ENTRIES, pick);
  assert.deepEqual(diverged, before);
  assert.deepEqual(CHOICES, { conflict: ['both', 'journal', 'copy'], deleted: ['journal', 'copy'] });
});

test('choices do exactly what they say and no version disappears unasked', () => {
  const at = (r, date) => r.entries.find(e => e.date === date);
  const mine = d => diverged.entries.find(e => e.date === d), theirs = d => LAB_ENTRIES.find(e => e.date === d);
  const kept = applyRestore(diverged, LAB_ENTRIES, pick);
  assert.deepEqual(kept.entries.map(e => e.date), ['2027-01-01', '2027-06-15', '2027-12-31', '2028-03-01', '2028-03-02', '2028-03-10']);
  assert.deepEqual(at(kept, '2027-06-15'), mine('2027-06-15'));
  assert.deepEqual(kept.secondVersions, [theirs('2027-06-15')]);
  assert.deepEqual(at(kept, '2028-03-01'), mine('2028-03-01'));
  assert.deepEqual(kept.deleted, ['2028-02-29']);
  const taken = applyRestore(diverged, LAB_ENTRIES, { '2027-06-15': 'copy', '2028-02-29': 'copy', '2028-03-01': 'both' });
  assert.deepEqual(at(taken, '2027-06-15'), theirs('2027-06-15'));
  assert.deepEqual(at(taken, '2028-02-29'), theirs('2028-02-29'));
  assert.deepEqual(taken.deleted, []);
  assert.deepEqual(at(taken, '2028-03-10'), mine('2028-03-10'));
  assert.deepEqual(applyRestore(empty, LAB_ENTRIES, {}), { entries: [...LAB_ENTRIES], deleted: [], secondVersions: [] });
  assert.deepEqual(applyRestore(same, LAB_ENTRIES, {}).entries, [...LAB_ENTRIES]);
});

test('a second restore keeps versions saved by an earlier choice, once', () => {
  const first = applyRestore(diverged, LAB_ENTRIES, pick);
  const saved = structuredClone(first);
  assert.deepEqual(applyRestore(first, LAB_ENTRIES.slice(0, 1), {}).secondVersions, first.secondVersions);
  assert.deepEqual(applyRestore(first, LAB_ENTRIES, pick).secondVersions, first.secondVersions);
  assert.deepEqual(first, saved);
});

test('lab page has no storage, network, microphone or HTML injection code, and stays separate', () => {
  const dir = 'labs/browser-backup/';
  const files = readdirSync(new URL(dir, root)).filter(f => /\.(mjs|html|css)$/.test(f));
  assert.deepEqual(files.sort(), ['app.mjs', 'backup.mjs', 'fixtures.mjs', 'index.html', 'restore-plan.mjs', 'style.css']);
  const banned = /localStorage|sessionStorage|indexedDB|document\.cookie|\bcaches\b|serviceWorker|\bfetch\b|XMLHttpRequest|WebSocket|EventSource|sendBeacon|RTCPeer|getUserMedia|MediaRecorder|showSaveFilePicker|innerHTML|outerHTML|insertAdjacentHTML|document\.write|\beval\b|new Function|@import|\burl\(|console\./;
  for (const f of files) {
    const source = read(dir + f);
    assert.doesNotMatch(source, banned, f);
    // The boot message names http://localhost as text; nothing may link anywhere.
    assert.doesNotMatch(source.replace('http://localhost', ''), /https?:|\/\/[a-z]/i, f);
    for (const [, from] of source.matchAll(/(?:from|import)\s*\(?['"]([^'"]+)/g)) assert.ok(from.startsWith('./') || from === '../../lib/journal.mjs', from);
  }
  const html = read(dir + 'index.html');
  assert.match(html, /default-src 'none'; script-src 'self'; style-src 'self'; img-src data:; connect-src 'none'; form-action 'none'; base-uri 'none'; require-trusted-types-for 'script'"/);
  assert.match(html, /Это лаборатория, а не хранилище[\s\S]+Не теряй ключ/);
  assert.equal([...html.matchAll(/<(?:textarea|input)\b[^>]*>/g)].length, 3); // key, file, one checkbox
  const ids = [...html.matchAll(/\bid="([^"]+)"/g)].map(m => m[1]);
  assert.equal(ids.length, new Set(ids).size);
  for (const [, id] of read(dir + 'app.mjs').matchAll(/\$\('([^']+)'\)/g)) assert.ok(ids.includes(id), id);
  for (const other of ['index.html', 'prototype/index.html', 'prototype/questions.js', 'server/prototype-sync.mjs', 'lib/journal.mjs', 'lib/encrypted-backup.mjs']) assert.doesNotMatch(read(other), /browser-backup|backup-lab/, other);
});
