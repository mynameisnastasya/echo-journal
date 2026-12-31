import test from 'node:test';
import assert from 'node:assert/strict';
import '../prototype/questions.js';
import { catalogQuestion, legacyQuestion, recordedQuestion, questionForDate } from '../lib/question-history.mjs';

const catalog = globalThis.ECHO_CATALOG;
const v1 = n => catalog[n][2];
const ask = (date, entries = {}, draft = null) => questionForDate(catalog, { date, entries, draft }).text;
const may = { date: '2026-05-10', question: v1(10), text: 'synthetic v1 answer' };

test('the old 30-day cycle is reproduced only for records without a stored question', () => {
  assert.equal(legacyQuestion(catalog, '2027-01-31').text, v1(0));
  assert.equal(legacyQuestion(catalog, '2027-05-10').text, v1(10));
  assert.equal(legacyQuestion(catalog, '2028-02-29').text, v1(29));
  assert.equal(legacyQuestion(catalog, '2027-12-31').text, v1(5));
  assert.notEqual(catalogQuestion(catalog, '2027-01-31').text, v1(0));
  assert.equal(ask('2027-05-10', { '2026-05-10': { ...may, question: undefined } }), v1(10));
});
test('an earlier answer brings its own question back, year after year', () => {
  const next = { date: '2027-05-10', question: v1(10), text: 'synthetic second answer' };
  assert.equal(ask('2027-05-10', { '2026-05-10': may }), v1(10));
  assert.equal(ask('2028-05-10', { '2026-05-10': may, '2027-05-10': next }), v1(10));
  assert.deepEqual(recordedQuestion(catalog, may), { category: 'Деньги', text: v1(10) });
  assert.deepEqual(recordedQuestion(catalog, { ...may, question: 'Синтетический вопрос?' }), { category: null, text: 'Синтетический вопрос?' });
});
test('other dates, later entries and first answers use the catalog', () => {
  const own = catalogQuestion(catalog, '2027-05-10').text;
  assert.equal(ask('2027-05-11', { '2026-05-10': may }), catalogQuestion(catalog, '2027-05-11').text);
  assert.equal(ask('2027-05-10'), own);
  assert.equal(ask('2025-05-10', { '2026-05-10': may }), own);
});
test('a draft keeps the question it answers; an empty or older draft does not', () => {
  const own = catalogQuestion(catalog, '2027-05-10').text;
  assert.equal(ask('2027-05-10', {}, { date: '2027-05-10', text: 'synthetic draft' }), v1(10));
  assert.equal(ask('2027-05-10', {}, { date: '2027-05-10', text: ' ', audio: null }), own);
  assert.equal(ask('2027-05-10', {}, { date: '2027-05-09', text: 'synthetic draft' }), own);
});
test('looking up the question never returns the earlier answer', () => {
  assert.equal(JSON.stringify(questionForDate(catalog, { date: '2027-05-10', entries: { '2026-05-10': may } })).includes(may.text), false);
});
test('invalid dates and an incomplete catalog fail instead of guessing', () => {
  assert.throws(() => ask('2027-02-29'), RangeError);
  assert.throws(() => questionForDate([], { date: '2027-05-10' }), RangeError);
});
