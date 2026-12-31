/** Invented records for the lab. The only journal content this lab can encrypt, open or show. */
const record = (date, status, question, text) =>
  Object.freeze({ date, status, question, ...(text === undefined ? {} : { text }) });

const NEW_YEAR = record('2027-01-01', 'sealed', 'С каким чувством ты входишь в этот год?',
  'Вымышленный ответ. Спокойно и немного с опаской.\nВторая строка: ёлка ещё стоит, «шум» стих 🌲');
const SKIPPED = record('2027-12-31', 'skipped', 'Что ты оставляешь в уходящем году?');

/** What every lab copy contains, in date order. */
export const LAB_ENTRIES = Object.freeze([
  NEW_YEAR,
  record('2027-06-15', 'sealed', 'Какое место сейчас похоже на дом?', 'Вымышленный ответ. Кухня у друзей, где всегда горит свет.'),
  SKIPPED,
  record('2028-02-29', 'sealed', 'На что ты потратишь лишний день?', 'Вымышленный ответ. На прогулку без карты.'),
  record('2028-03-01', 'draft', 'Что начинается прямо сейчас?', 'Вымышленный черновик. Кажется, что'),
  record('2028-03-02', 'sealed', 'Кому хочется написать первым делом?', 'Вымышленный ответ. Соседке из старого дома.')
]);

const journal = (id, title, note, entries, deleted = []) =>
  Object.freeze({ id, title, note, entries: Object.freeze(entries), deleted: Object.freeze(deleted) });

/** Fixed states of the journal a copy is compared with. `deleted` holds dates erased after the copy. */
export const LAB_JOURNALS = Object.freeze([
  journal('empty', 'Новый телефон', 'Дневник пуст, вернутся все записи.', []),
  journal('same', 'Ничего не изменилось', 'В дневнике ровно то же, что в копии.', [...LAB_ENTRIES]),
  journal('diverged', 'Дневник жил дальше', 'После копии что-то изменено, дописано и удалено.', [
    NEW_YEAR,
    record('2027-06-15', 'sealed', 'Какое место сейчас похоже на дом?', 'Другой вымышленный ответ. Поезд, верхняя полка у окна.'),
    SKIPPED,
    record('2028-03-01', 'sealed', 'Что начинается прямо сейчас?', 'Вымышленный черновик. Кажется, что весна. Теперь дописано.'),
    record('2028-03-10', 'sealed', 'Что сегодня далось легко?', 'Вымышленный ответ. Сказать «нет» и не объяснять.')
  ], ['2028-02-29'])
]);
