/**
 * Which question belongs to a date once answers already exist.
 * Pure functions: the caller passes the catalog and entries. No storage, clock, browser or network.
 *
 * The public demo does not use this module: it keeps nothing between page loads. The rules are kept
 * and tested for a future local repository that will have to understand records of the first prototype.
 *
 * Entry map: { 'YYYY-MM-DD': { date, question?, text?, audio? } }. Catalog row: [id 'MM-DD', category, text].
 */
import { parseDateKey, promptKey } from './journal.mjs';

const pad2 = n => String(n).padStart(2, '0');
const hasContent = r => Boolean(r.question || (r.text || '').trim() || r.audio);

function rowById(catalog, id) {
  const row = catalog.find(r => r[0] === id);
  if (!row) throw new RangeError('No question for ' + id);
  return { category: row[1], text: row[2] };
}

export function catalogQuestion(catalog, date) {
  return rowById(catalog, promptKey(date));
}

/** The first prototype cycled through 30 questions, now stored under 01-01…01-30. */
export function legacyQuestion(catalog, date) {
  const { month, day } = parseDateKey(date);
  const index = Math.round((Date.UTC(2000, month - 1, day) - Date.UTC(2000, 0, 1)) / 86400000);
  return rowById(catalog, '01-' + pad2(index % 30 + 1));
}

/** Question a record actually answered. Records without a stored question predate the catalog. */
export function recordedQuestion(catalog, record) {
  if (!record.question) return legacyQuestion(catalog, record.date);
  const row = catalog.find(r => r[2] === record.question);
  return { category: row ? row[1] : null, text: record.question };
}

/**
 * The first answer on a month/day pins its question, so an anniversary never compares
 * answers to two different questions. Returns the question only, never an earlier answer.
 */
export function questionForDate(catalog, { date, entries = {}, draft = null }) {
  const id = promptKey(date);
  if (entries[date]) return recordedQuestion(catalog, entries[date]);
  const [prior] = Object.values(entries)
    .filter(e => e.date < date && promptKey(e.date) === id)
    .sort((a, b) => b.date.localeCompare(a.date));
  if (prior) return recordedQuestion(catalog, prior);
  if (draft && draft.date === date && hasContent(draft)) return recordedQuestion(catalog, draft);
  return catalogQuestion(catalog, date);
}
