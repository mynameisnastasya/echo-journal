import test from 'node:test';
import assert from 'node:assert/strict';
import { createCipheriv, createDecipheriv, randomBytes, scryptSync } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { readFileSync, readdirSync } from 'node:fs';
import '../prototype/questions.js';
import { BackupError, LIMITS, createBackup, stageRestore } from '../lib/encrypted-backup.mjs';
import { getDayState } from '../lib/journal.mjs';
import { questionForDate } from '../lib/question-history.mjs';

const root = new URL('../', import.meta.url);
const read = path => readFileSync(new URL(path, root), 'utf8');
const fixture = JSON.parse(read('tests/fixtures/echo-backup-poc-v1.json'));

// Everything here is invented for the tests, including the passphrase.
const PASS = 'synthetic test passphrase 01';
const Q = 'Синтетический вопрос?';
const entry = (date, more = {}) => ({ date, status: 'sealed', question: Q, text: 'Synthetic answer', ...more });
const exact = '  Синтетика: ё / е\u0308, 👩‍🚀\r\n\tвторая строка \u0000 "кавычки" \\ \uFEFF </script> \uD800 ';
const journal = () => [
  entry('2028-02-29', { text: exact }),
  entry('2027-01-01', { question: 'Старая редакция вопроса — «как было»?' }),
  entry('2028-01-01', { status: 'draft', text: ' ' }),
  { date: '2027-12-31', status: 'skipped', question: Q },
  entry('2028-02-28'), entry('2028-03-01', { text: undefined, audioId: 'mock-clip_1' })
].map(e => { if (e.text === undefined) delete e.text; return e; });
const byDate = list => [...list].sort((a, b) => a.date.localeCompare(b.date));

const rejects = async (promise, code) => {
  let error;
  await assert.rejects(promise, e => { error = e; return true; });
  assert.ok(error instanceof BackupError, String(error));
  assert.equal(error.code, code);
  return error;
};
const tamper = (backup, change) => { const e = JSON.parse(backup); change(e); return JSON.stringify(e); };
const flip = (value, at) => { const b = Buffer.from(value, 'base64url'); b.at(at); b[at < 0 ? b.length + at : at] ^= 1; return b.toString('base64url'); };

// Second implementation of the documented format, sharing no code with the module.
const deriveKey = (pass, salt) => scryptSync(pass.normalize('NFC'), salt, 32, { N: 131072, r: 8, p: 1, maxmem: 2 ** 28 });
const handSalt = randomBytes(16), handKey = deriveKey(PASS, handSalt); // derived once: scrypt is slow on purpose
function sealByHand(payload) {
  const salt = handSalt, nonce = randomBytes(12);
  const header = { format: 'echo-backup-poc', version: 1,
    kdf: { name: 'scrypt', N: 131072, r: 8, p: 1, salt: salt.toString('base64url') },
    cipher: { name: 'AES-256-GCM', nonce: nonce.toString('base64url') } };
  const c = createCipheriv('aes-256-gcm', handKey, nonce).setAAD(Buffer.from(JSON.stringify(header)));
  const sealed = Buffer.concat([c.update(payload), c.final(), c.getAuthTag()]);
  return JSON.stringify({ ...header, ciphertext: sealed.toString('base64url') });
}
function openByHand(backup, pass = PASS) {
  const { ciphertext, ...header } = JSON.parse(backup);
  const sealed = Buffer.from(ciphertext, 'base64url');
  const d = createDecipheriv('aes-256-gcm', deriveKey(pass, Buffer.from(header.kdf.salt, 'base64url')), Buffer.from(header.cipher.nonce, 'base64url'));
  d.setAAD(Buffer.from(JSON.stringify(header))).setAuthTag(sealed.subarray(-16));
  return Buffer.concat([d.update(sealed.subarray(0, -16)), d.final()]).toString('utf8');
}
const payload = (entries, more = {}) => JSON.stringify({ media: 'references-only', entries, ...more });

const backup = await createBackup(journal(), PASS);

test('round trip keeps exact text, pinned question, status and Feb 29 across 2027/2028', async () => {
  const staged = await stageRestore(backup, PASS);
  assert.deepEqual(staged.entries, byDate(journal()));
  assert.equal(staged.entries.find(e => e.date === '2028-02-29').text, exact);
  assert.equal(staged.entries[0].question, 'Старая редакция вопроса — «как было»?');
  assert.deepEqual(staged.summary, { entries: 6, firstDate: '2027-01-01', lastDate: '2028-03-01',
    sealed: 4, draft: 1, skipped: 1, audioReferences: 1, audioIncluded: false });
});
test('restored entries work with the date, question and reveal rules', async () => {
  const { entries } = await stageRestore(backup, PASS);
  const pinned = questionForDate(globalThis.ECHO_CATALOG, { date: '2029-01-01', entries: { '2027-01-01': entries[0] } });
  assert.equal(pinned.text, entries[0].question);
  const before = getDayState({ date: '2032-02-29', today: '2032-02-29', entries });
  assert.equal(before.previousCount, 1);
  assert.equal(before.canReveal, false);
  assert.deepEqual(before.previousEntries, []);
});
test('restore is only a frozen proposal; its summary holds no journal text', async () => {
  const staged = await stageRestore(backup, PASS);
  assert.equal(staged.applied, false);
  assert.deepEqual(Object.keys(staged), ['applied', 'summary', 'entries']);
  for (const o of [staged, staged.summary, staged.entries, ...staged.entries]) assert.ok(Object.isFrozen(o));
  for (const secret of [Q, 'Synthetic answer', 'mock-clip_1']) assert.ok(!JSON.stringify(staged.summary).includes(secret));
});
test('inputs stay untouched, and later edits do not reach a backup already started', async () => {
  const input = journal(), copy = structuredClone(input);
  const frozen = Object.freeze(journal().map(Object.freeze));
  await createBackup(frozen, PASS);
  const pending = createBackup(input, PASS);
  assert.deepEqual(input, copy);
  input[0].text = 'edited while encrypting'; input.pop();
  assert.deepEqual((await stageRestore(await pending, PASS)).entries, byDate(copy));
});
test('the file shows no dates, questions or answers, and repeats differ in salt, nonce and ciphertext', async () => {
  const a = JSON.parse(backup), b = JSON.parse(await createBackup(journal(), PASS));
  assert.deepEqual(Object.keys(a), ['format', 'version', 'kdf', 'cipher', 'ciphertext']);
  for (const plain of ['2027', '2028', 'Synthetic', 'mock-clip', PASS]) assert.ok(!backup.replace(a.ciphertext, '').includes(plain));
  assert.ok(!Buffer.from(a.ciphertext, 'base64url').includes('Synthetic'));
  assert.notEqual(a.kdf.salt, b.kdf.salt);
  assert.notEqual(a.cipher.nonce, b.cipher.nonce);
  assert.notEqual(a.ciphertext, b.ciphertext);
});
test('a second implementation reads and writes the documented format', async () => {
  assert.deepEqual(JSON.parse(openByHand(backup)), { media: 'references-only', entries: byDate(journal()) });
  assert.deepEqual((await stageRestore(sealByHand(payload([entry('2028-02-29')])), PASS)).entries, [entry('2028-02-29')]);
});
test('the committed version 1 file still opens, here and in another process', async () => {
  assert.deepEqual((await stageRestore(fixture.backup, fixture.passphrase)).entries, fixture.entries);
  const script = `import { stageRestore } from ${JSON.stringify(new URL('lib/encrypted-backup.mjs', root).href)};
    let s = ''; for await (const c of process.stdin) s += c;
    const [b, p] = JSON.parse(s); process.stdout.write(JSON.stringify((await stageRestore(b, p)).entries));`;
  for (const [b, p, expected] of [[backup, PASS, byDate(journal())], [fixture.backup, fixture.passphrase, fixture.entries]]) {
    const child = spawnSync(process.execPath, ['--input-type=module', '-e', script], { input: JSON.stringify([b, p]), encoding: 'utf8' });
    assert.equal(child.status, 0, child.stderr);
    assert.deepEqual(JSON.parse(child.stdout), expected);
  }
});

test('a wrong passphrase is rejected; the same words in another Unicode form are not', async () => {
  await rejects(stageRestore(backup, PASS + ' '), 'authentication_failed');
  const composed = 'синтетический пароль й'.normalize('NFC'), decomposed = composed.normalize('NFD');
  assert.notEqual(composed, decomposed);
  assert.equal((await stageRestore(await createBackup([entry('2027-01-01')], composed), decomposed)).summary.entries, 1);
});
test('any changed byte of ciphertext, tag, salt or nonce is rejected', async () => {
  await Promise.all([
    e => { e.ciphertext = flip(e.ciphertext, 0); },
    e => { e.ciphertext = flip(e.ciphertext, -1); },
    e => { e.ciphertext = Buffer.from(e.ciphertext, 'base64url').subarray(0, -1).toString('base64url'); },
    e => { e.kdf.salt = flip(e.kdf.salt, 0); },
    e => { e.cipher.nonce = flip(e.cipher.nonce, 0); }
  ].map(change => rejects(stageRestore(tamper(backup, change), PASS), 'authentication_failed')));
  const other = JSON.parse(await createBackup([entry('2027-01-01')], PASS));
  await rejects(stageRestore(tamper(backup, e => { e.ciphertext = other.ciphertext; }), PASS), 'authentication_failed');
});
test('the readable header is authenticated, not just checked', async () => {
  const { ciphertext, ...header } = JSON.parse(backup);
  const sealed = Buffer.from(ciphertext, 'base64url');
  const d = createDecipheriv('aes-256-gcm', deriveKey(PASS, Buffer.from(header.kdf.salt, 'base64url')), Buffer.from(header.cipher.nonce, 'base64url'));
  d.setAAD(Buffer.from(JSON.stringify({ ...header, version: 2 }))).setAuthTag(sealed.subarray(-16));
  d.update(sealed.subarray(0, -16));
  assert.throws(() => d.final());
});
test('other formats, versions, settings, unknown fields and damaged files are rejected', async () => {
  const cases = {
    unsupported_format: [e => { e.format = 'echo-backup'; }, e => { delete e.format; }],
    unsupported_version: [e => { e.version = 2; }, e => { e.version = 0; }, e => { e.version = '1'; }],
    invalid_envelope: [
      e => { e.note = 'x'; }, e => { e.kdf.note = 'x'; }, e => { e.cipher.note = 'x'; },
      e => { e.kdf.N = 1024; }, e => { e.kdf.N = 2 ** 30; }, e => { e.kdf.p = 2; }, e => { e.kdf.name = 'pbkdf2'; }, e => { e.cipher.name = 'AES-256-CBC'; },
      e => { delete e.kdf; }, e => { delete e.cipher; }, e => { delete e.ciphertext; }, e => { e.ciphertext = 7; }, e => { e.ciphertext = ''; },
      e => { e.kdf.salt = 'AAAA'; }, e => { e.cipher.nonce = 'AAAA'; }, e => { e.kdf.salt = e.kdf.salt.slice(0, -1) + '_'; }, e => { e.ciphertext += '='; }
    ]
  };
  for (const [code, changes] of Object.entries(cases)) for (const change of changes) await rejects(stageRestore(tamper(backup, change), PASS), code);
  for (const text of ['', '{', backup.slice(0, -10), backup + '\n', backup.replace('{', '{"version":1,'), null, undefined, {}, Buffer.from(backup)])
    await rejects(stageRestore(text, PASS), 'invalid_envelope');
  for (const text of ['null', '[]', '"x"']) await rejects(stageRestore(text, PASS), 'unsupported_format');
});

// The same entry rules apply when writing a backup and when reading one that decrypts correctly.
const badEntries = {
  duplicate_date: [[entry('2028-02-29'), entry('2028-02-29', { text: 'other' })]],
  invalid_entry: [
    [entry('2027-02-29')], [entry('2100-02-29')], [entry('2028-02-30')], [entry('2028-13-01')], [entry('2028-2-29')], [entry('2028-02-29T00:00')],
    [entry('2028-02-29', { status: 'deleted' })], [entry('2028-02-29', { text: ' ' })], [entry('2028-02-29', { status: 'skipped' })],
    [entry('2028-02-29', { text: null })], [entry('2028-02-29', { text: 5 })], [entry('2028-02-29', { audioId: '../clip' })],
    [entry('2028-02-29', { audioId: 'data:audio/webm;base64,AAAA' })], [null], [['2028-02-29']]
  ],
  unknown_field: [[entry('2028-02-29', { mood: 'x' })], [entry('2028-02-29', { audio: 'x' })], [entry('2028-02-29', { deleted: true })],
    [JSON.parse('{"__proto__":{},"date":"2028-02-29","status":"sealed","question":"q","text":"t"}')]],
  missing_question: [[{ date: '2028-02-29', status: 'sealed', text: 'x' }], [entry('2028-02-29', { question: ' ' })]],
  no_entries: [[]],
  invalid_entries: [{ 0: entry('2028-02-29') }, 'x', null],
  too_large: [[entry('2028-02-29', { text: 'x'.repeat(LIMITS.maxTextChars + 1) })], [entry('2028-02-29', { question: 'x'.repeat(LIMITS.maxQuestionChars + 1) })],
    new Array(LIMITS.maxEntries + 1).fill(0)]
};
test('bad entries never get into a backup', async () => {
  for (const [code, lists] of Object.entries(badEntries)) for (const list of lists) await rejects(createBackup(list, PASS), code);
  assert.equal((await rejects(createBackup([entry('2027-01-01'), entry('2027-02-29')], PASS), 'invalid_entry')).index, 1);
});
test('bad entries inside a correctly encrypted file are rejected as a whole', async () => {
  // Independent checks; Node runs at most four key derivations at a time.
  await Promise.all(Object.entries(badEntries).flatMap(([code, lists]) => lists.map(list => {
    const mixed = Array.isArray(list) && list.length && list.length < 3 ? [entry('2027-01-01'), ...list] : list;
    return rejects(stageRestore(sealByHand(payload(mixed)), PASS), code);
  })));
});
test('odd payloads inside a correctly encrypted file are rejected', async () => {
  const one = entry('2028-02-29');
  const invalid = [payload([one], { tombstones: ['2027-01-01'] }), payload([one], { media: 'embedded' }), JSON.stringify({ entries: [one] }),
    payload([one, entry('2027-01-01')]), payload([one]) + ' ', payload([one]).replace('"text":', '"text":"first","text":'), 'x', Buffer.from([0xff, 0xfe])];
  await Promise.all([
    ...invalid.map(p => rejects(stageRestore(sealByHand(p), PASS), 'invalid_payload')),
    ...['null', '[]', '{}'].map(p => rejects(stageRestore(sealByHand(p), PASS), 'invalid_entries'))
  ]);
});
test('size and passphrase limits hold', async () => {
  const big = Array.from({ length: 28 }, (_, i) => entry('2028-02-' + String(i + 1).padStart(2, '0'), { text: '\u0001'.repeat(LIMITS.maxTextChars) }));
  const huge = [...big, ...big.map(e => ({ ...e, date: e.date.replace('-02-', '-03-') }))]; // 6 bytes per character: over 32 MiB
  await rejects(createBackup(huge, PASS), 'too_large');
  await rejects(stageRestore('x'.repeat(LIMITS.maxBackupChars + 1), PASS), 'too_large');
  for (const bad of ['', 'short', 'x'.repeat(14), 'x'.repeat(1025), 'я'.repeat(600), 'lone surrogate \uD800 here', null, undefined, 123456789012345]) {
    await rejects(createBackup([entry('2027-01-01')], bad), 'invalid_passphrase');
    await rejects(stageRestore(backup, bad), 'invalid_passphrase');
  }
});
test('errors do not carry journal text, dates or the passphrase', async () => {
  const errors = [
    await rejects(stageRestore('PRIVATE-WORDS not json', PASS), 'invalid_envelope'),
    await rejects(stageRestore(sealByHand('PRIVATE-WORDS not json'), PASS), 'invalid_payload'),
    await rejects(createBackup([entry('2027-02-29', { text: 'PRIVATE-WORDS' })], PASS), 'invalid_entry'),
    await rejects(createBackup([entry('2028-02-29', { 'PRIVATE-WORDS': 'x' })], PASS), 'unknown_field'),
    await rejects(stageRestore(backup, 'PRIVATE-WORDS passphrase'), 'authentication_failed')
  ];
  for (const e of errors) {
    assert.equal(e.cause, undefined);
    assert.doesNotMatch(JSON.stringify([e.message, e.stack, { ...e }]), /PRIVATE-WORDS|202[78]-02/);
  }
});
test('the module stays unplugged: no disk, storage or network, and nothing imports it', () => {
  const source = read('lib/encrypted-backup.mjs');
  assert.deepEqual([...source.matchAll(/^import .* from '(.+)';$/gm)].map(m => m[1]), ['node:crypto', 'node:util', './journal.mjs']);
  assert.doesNotMatch(source, /import\(|require\(|process\.|localStorage|sessionStorage|indexedDB|fetch\(|console\./);
  const others = ['index.html', ...['prototype', 'server', 'lib'].flatMap(d => readdirSync(new URL(d, root)).map(f => d + '/' + f))];
  for (const file of others.filter(f => f !== 'lib/encrypted-backup.mjs')) assert.ok(!read(file).includes('encrypted-backup'), file);
});
