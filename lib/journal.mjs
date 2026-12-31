/**
 * ECHO date / prompt / visibility domain rules.
 * Pure functions; no storage, clock, browser, network or external dependencies.
 * This is a product visibility convention, NOT a cryptographic access-control boundary.
 */
const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const STATES = new Set(['draft', 'sealed', 'skipped']);
const pad2 = n => String(n).padStart(2, '0');
const validYear = year => Number.isInteger(year) && year >= 1 && year <= 9999;

export function isLeapYear(year) {
  if (!validYear(year)) throw new RangeError('Invalid Gregorian year');
  return year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
}

export function parseDateKey(key) {
  if (typeof key !== 'string') throw new TypeError('Date must be a string');
  const match = DATE_RE.exec(key);
  if (!match) throw new RangeError('Expected YYYY-MM-DD');
  const [, ys, ms, ds] = match;
  const year = Number(ys), month = Number(ms), day = Number(ds);
  if (!validYear(year) || month < 1 || month > 12) throw new RangeError('Invalid date');
  const monthDays = [31, isLeapYear(year) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  if (day < 1 || day > monthDays[month - 1]) throw new RangeError('Invalid date');
  return { year, month, day, key };
}

/** IANA timezone, not the system clock zone. Pass an explicit epoch timestamp. */
export function localDateAt(epochMilliseconds, timeZone) {
  if (!Number.isFinite(epochMilliseconds)) throw new TypeError('Expected finite epoch milliseconds');
  if (typeof timeZone !== 'string' || !timeZone.trim()) throw new TypeError('Expected time zone');
  const date = new Date(epochMilliseconds);
  if (!Number.isFinite(date.getTime())) throw new RangeError('Invalid instant');
  const parts = new Intl.DateTimeFormat('en-US-u-ca-gregory-nu-latn', {
    timeZone, calendar: 'gregory', numberingSystem: 'latn',
    year: 'numeric', month: '2-digit', day: '2-digit', era: 'short'
  }).formatToParts(date);
  const byType = Object.fromEntries(parts.map(p => [p.type, p.value]));
  if (byType.era !== 'AD' || !validYear(Number(byType.year))) throw new RangeError('Date outside supported era');
  const key = String(Number(byType.year)).padStart(4, '0') + '-' + pad2(Number(byType.month)) + '-' + pad2(Number(byType.day));
  return parseDateKey(key).key;
}

/** Every calendar day has a stable month/day prompt id, including a separate Feb 29. */
export function promptKey(date) {
  const { month, day } = parseDateKey(date);
  return pad2(month) + '-' + pad2(day);
}

/** Returns null for Feb 29 in a non-leap year; never remaps to Feb 28 / Mar 1. */
export function anniversaryKey(date, year) {
  if (!validYear(year)) throw new RangeError('Invalid anniversary year');
  const { month, day } = parseDateKey(date);
  if (month === 2 && day === 29 && !isLeapYear(year)) return null;
  return String(year).padStart(4, '0') + '-' + pad2(month) + '-' + pad2(day);
}

export function hasAnswer(entry) {
  if (!entry || typeof entry !== 'object') return false;
  return (typeof entry.text === 'string' && entry.text.trim().length > 0) ||
    (typeof entry.audioId === 'string' && entry.audioId.trim().length > 0);
}

/** Explicit projection: no internal keys or third-party metadata leak through hidden views. */
export function validateEntry(entry) {
  if (!entry || typeof entry !== 'object' || Array.isArray(entry)) throw new TypeError('Expected entry record');
  parseDateKey(entry.date);
  if (!STATES.has(entry.status)) throw new RangeError('Invalid entry status');
  if (entry.text != null && typeof entry.text !== 'string') throw new TypeError('Expected text string');
  if (entry.audioId != null && (typeof entry.audioId !== 'string' || !entry.audioId.trim())) throw new TypeError('Invalid audio id');
  if (entry.status === 'sealed' && !hasAnswer(entry)) throw new RangeError('Cannot seal an empty answer');
  if (entry.status === 'skipped' && hasAnswer(entry)) throw new RangeError('Skipped entries cannot contain answers');
  return { date: entry.date, status: entry.status,
    ...(typeof entry.text === 'string' ? { text: entry.text } : {}),
    ...(typeof entry.audioId === 'string' ? { audioId: entry.audioId } : {})
  };
}

/** Immutable sealed state in ordinary UI. Explicit delete is a separate user action. */
export function sealEntry(entry) {
  const e = validateEntry(entry);
  if (e.status !== 'draft') throw new RangeError('Only draft answers may be sealed');
  return validateEntry({ ...e, status: 'sealed' });
}

const entryMeta = ({date, status}) => ({ date, status });

/**
 * App-view state. Browsing an earlier year MUST NOT bypass the lock.
 * Compare all prior same-day sealed answers only after the current journal year's
 * same month/day answer has been sealed and that anchor date is reached.
 * Future prompts hidden. A skipped or deleted anniversary never unlocks.
 */
export function getDayState({ date, today, entries = [] }) {
  const selected = parseDateKey(date);
  const current = parseDateKey(today);
  if (!Array.isArray(entries)) throw new TypeError('Expected entries array');

  const byDate = new Map();
  for (const raw of entries) {
    const entry = validateEntry(raw);
    if (byDate.has(entry.date)) throw new RangeError('Duplicate entry date');
    byDate.set(entry.date, entry);
  }

  if (date > today) {
    return {
      phase: 'future', date, questionKey: null, currentEntry: null,
      comparisonAnchor: null, canReveal: false, previousEntries: [], previousCount: 0
    };
  }

  const id = promptKey(date);
  const anchorDate = anniversaryKey(date, current.year);
  // Explicit current-year anchor prevents bypass by selecting a previous sealed year.
  const openAnchor = anchorDate !== null && anchorDate <= today &&
    byDate.get(anchorDate)?.status === 'sealed';
  const prior = Array.from(byDate.values())
    .filter(e => parseDateKey(e.date).year < current.year && promptKey(e.date) === id && e.status === 'sealed')
    .sort((a,b) => b.date.localeCompare(a.date));

  const selectedEntry = byDate.get(date) || null;
  const isArchive = selected.year < current.year;
  return {
    phase: isArchive ? 'archived' : selectedEntry?.status ?? 'answer',
    date,
    questionKey: id,
    comparisonAnchor: anchorDate,
    currentEntry: selectedEntry
      ? (isArchive && (!openAnchor || selectedEntry.status !== 'sealed') ? entryMeta(selectedEntry) : selectedEntry)
      : null,
    canReveal: openAnchor && prior.length > 0,
    previousCount: prior.length,
    previousEntries: openAnchor ? prior : [],
  };
}
