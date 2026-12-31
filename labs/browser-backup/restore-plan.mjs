/**
 * LAB ONLY. Compares an opened copy with a journal and applies explicit choices.
 * Pure: both functions only read their arguments. A journal is
 * { entries, deleted, secondVersions? }, so a result can be passed in again.
 */
const FIELDS = ['date', 'status', 'question', 'text'];
const same = (a, b) => FIELDS.every(f => a[f] === b[f]);

/** Answers a person may give. There is no default: a missing answer stops the restore. */
export const CHOICES = Object.freeze({
  conflict: Object.freeze(['both', 'journal', 'copy']),
  deleted: Object.freeze(['journal', 'copy'])
});

/**
 * One item per date in the copy: new, same, conflict (any field differs) or deleted (erased from
 * the journal after the copy). `journalOnly` lists dates the copy knows nothing about.
 */
export function compareWithJournal(journal, copyEntries) {
  const current = new Map(journal.entries.map(e => [e.date, e]));
  const inCopy = new Set(copyEntries.map(e => e.date));
  const items = copyEntries.map(copy => {
    const mine = current.get(copy.date);
    if (mine) return { date: copy.date, kind: same(mine, copy) ? 'same' : 'conflict', journal: mine, copy };
    return { date: copy.date, kind: journal.deleted.includes(copy.date) ? 'deleted' : 'new', copy };
  });
  return { items, journalOnly: journal.entries.map(e => e.date).filter(d => !inCopy.has(d)) };
}

/**
 * Returns a new journal, or throws and changes nothing. `choices` maps a date to one of CHOICES.
 * 'both' keeps the journal version in place and puts the copy's version in `secondVersions`.
 */
export function applyRestore(journal, copyEntries, choices) {
  const { items } = compareWithJournal(journal, copyEntries);
  const asked = new Map(items.filter(i => i.kind in CHOICES).map(i => [i.date, i.kind]));
  for (const date of Object.keys(choices)) if (!asked.has(date)) throw new RangeError('Choice for a date without a question');
  for (const [date, kind] of asked) {
    if (!Object.hasOwn(choices, date) || !CHOICES[kind].includes(choices[date])) throw new RangeError('Every conflict needs an explicit choice');
  }
  const entries = new Map(journal.entries.map(e => [e.date, e]));
  const deleted = new Set(journal.deleted);
  const secondVersions = [...(journal.secondVersions ?? [])];
  for (const { date, kind, copy } of items) {
    if (kind === 'new' || choices[date] === 'copy') { entries.set(date, copy); deleted.delete(date); }
    if (choices[date] === 'both' && !secondVersions.some(e => same(e, copy))) secondVersions.push(copy);
  }
  return {
    entries: [...entries.values()].sort((a, b) => a.date < b.date ? -1 : 1),
    deleted: [...deleted],
    secondVersions
  };
}
