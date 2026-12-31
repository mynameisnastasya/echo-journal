/** LAB ONLY. Screen logic. State lives in this module's memory: no storage, no requests. */
import { LAB_ENTRIES, LAB_JOURNALS } from './fixtures.mjs';
import { KEY_CHARS, LIMITS, createLabCopy, openLabCopy } from './backup.mjs';
import { CHOICES, applyRestore, compareWithJournal } from './restore-plan.mjs';

const $ = id => document.getElementById(id);
const FILE_NAME = 'echo-lab-copy.json';
const MONTHS = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];
const day = date => { const [y, m, d] = date.split('-').map(Number); return `${d}\u00a0${MONTHS[m - 1]} ${y}`; };
const STATUS = { sealed: 'запечатан', draft: 'черновик', skipped: 'пропуск' };

function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}
function recordItem(entry, badge) {
  const head = el('p', { className: 'record-head' }, el('strong', {}, day(entry.date)), el('span', { className: 'tag' }, STATUS[entry.status]));
  if (badge) head.append(el('span', { className: 'tag accent' }, badge));
  const item = el('li', {}, head, el('p', { className: 'question' }, entry.question));
  if (entry.text !== undefined) {
    item.append(el('details', {}, el('summary', { ariaLabel: `Показать текст, ${day(entry.date)}` }, 'Показать текст'), el('p', { className: 'text' }, entry.text)));
  }
  return item;
}

/* ---------- Save ---------- */
let copy = null; // { file, recoveryKey } until it is removed from the page

function renderSave() {
  $('save-start').hidden = copy !== null;
  $('save-ready').hidden = copy === null;
  $('key').replaceChildren();
  $('key-open').hidden = true;
  $('key-closed').hidden = false;
  $('saved-row').hidden = true;
  $('key-saved').checked = false;
  $('download').disabled = true;
  $('download-hint').hidden = false;
}

$('create').addEventListener('click', async () => {
  $('create').disabled = true;
  $('save-status').textContent = 'Шифруем…';
  try {
    const fresh = await createLabCopy();
    // Opened again before the page says it is good; throws unless every record matches.
    await openLabCopy(new TextEncoder().encode(fresh.file), fresh.recoveryKey);
    copy = fresh;
    $('save-status').textContent = '';
    renderSave();
    $('ready-title').focus();
  } catch {
    $('save-status').textContent = 'Копия не получилась, файла нет. Попробуй ещё раз.';
  } finally {
    $('create').disabled = false;
  }
});

$('show-key').addEventListener('click', () => {
  $('key').replaceChildren(...copy.recoveryKey.split('-').flatMap((g, i) => i ? ['-', el('span', {}, g)] : [el('span', {}, g)]));
  $('key-closed').hidden = true;
  $('key-open').hidden = false;
  $('saved-row').hidden = false;
  $('key').focus();
});
$('hide-key').addEventListener('click', () => {
  $('key').replaceChildren();
  $('key-open').hidden = true;
  $('key-closed').hidden = false;
  $('show-key').focus();
});
$('copy-key').addEventListener('click', async () => {
  const mine = copy;
  const copied = await navigator.clipboard.writeText(mine.recoveryKey).then(() => true, () => false);
  if (mine !== copy) return;
  $('save-status').textContent = copied
    ? 'Ключ в буфере обмена. Другие программы могут его прочитать: вставь и скопируй что-нибудь другое.'
    : 'Браузер не дал скопировать. Выдели ключ и скопируй вручную.';
});
$('key-saved').addEventListener('change', event => {
  $('download').disabled = !event.target.checked;
  $('download-hint').hidden = event.target.checked;
});
$('download').addEventListener('click', () => {
  const url = URL.createObjectURL(new Blob([copy.file], { type: 'application/json' }));
  el('a', { href: url, download: FILE_NAME }).click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
  $('save-status').textContent = `Браузер сохраняет ${FILE_NAME}. Проверь, что файл появился в загрузках. Потом убери ключ со страницы и попробуй восстановление ниже.`;
});
$('forget').addEventListener('click', () => {
  copy = null;
  $('key-input').value = ''; // it may have been pasted there
  closeCopy();
  renderSave();
  $('save-status').textContent = 'Ключа и копии на странице больше нет. Если файл скачан, открыть его можно только сохранённым ключом.';
  $('create').focus();
});

/* ---------- Restore ---------- */
const KEY_SHAPE = `Это не похоже на ключ. Нужно ${KEY_CHARS} латинских букв и цифр, без пропусков.`;
const ERRORS = {
  no_file: 'Выбери файл копии.',
  unreadable: 'Файл не прочитался. Выбери его ещё раз.',
  too_large: `Файл слишком большой: копия лаборатории меньше ${LIMITS.maxFileBytes / 1024} КБ.`,
  invalid_envelope: 'Файл повреждён или изменён.',
  unsupported_format: 'Это не копия из этой лаборатории.',
  unsupported_version: 'Файл сделан другой версией. Эта страница её не читает.',
  invalid_key: KEY_SHAPE,
  key_typo: 'В ключе опечатка. Сверь его с тем, что сохранено.',
  authentication_failed: 'Файл не открылся. Либо ключ от другой копии, либо файл изменён: отличить одно от другого нельзя.'
};
const REJECTED = 'Файл открылся, но внутри не те записи, что создаёт лаборатория.';
const UNCHANGED = ' Дневник не изменён.';

let opened = null;  // frozen entries of a fully checked copy
let run = 0;        // a check that finishes after its inputs changed is ignored

const journal = () => LAB_JOURNALS.find(j => j.id === new FormData($('restore')).get('journal'));

function closeCopy() {
  run++;
  opened = null;
  $('check').disabled = false;
  $('restore-error').textContent = '';
  $('preview').hidden = $('result').hidden = true;
  for (const id of ['counts', 'choice-list', 'result-list']) $(id).replaceChildren();
}

$('journals').append(...LAB_JOURNALS.map((j, i) => el('label', { className: 'option' },
  el('input', { type: 'radio', name: 'journal', value: j.id, checked: i === LAB_JOURNALS.length - 1 }),
  el('span', {}, el('strong', {}, j.title), el('small', {}, j.note)))));

$('journals').addEventListener('change', () => { if (opened) renderPreview(); });
$('key-input').addEventListener('input', closeCopy);
$('file').addEventListener('change', () => {
  closeCopy();
  $('file-name').textContent = $('file').files[0]?.name ?? 'не выбран';
});

$('restore').addEventListener('submit', async event => {
  event.preventDefault();
  closeCopy();
  const mine = run, file = $('file').files[0];
  $('check').disabled = true;
  let code = null, entries = null;
  try {
    if (!file) code = 'no_file';
    else if (file.size > LIMITS.maxFileBytes) code = 'too_large';
    else {
      const bytes = await file.arrayBuffer().catch(() => null);
      if (!bytes) code = 'unreadable';
      else ({ entries } = await openLabCopy(new Uint8Array(bytes), $('key-input').value));
    }
  } catch (error) {
    code = error?.code ?? 'unknown';
  }
  if (mine !== run) return;
  $('check').disabled = false;
  if (code) {
    $('restore-error').textContent = (Object.hasOwn(ERRORS, code) ? ERRORS[code] : REJECTED) + UNCHANGED;
    if (code === 'no_file' || code === 'unreadable') $('file').focus();
    else if (['invalid_key', 'key_typo', 'authentication_failed'].includes(code)) $('key-input').focus();
    else $('file').focus();
    return;
  }
  opened = entries;
  $('key-input').value = ''; // not needed any more
  renderPreview();
  $('preview-title').focus();
});

const size = ({ status, text }) => status === 'skipped' ? 'пропуск' : `${status === 'draft' ? 'черновик' : 'ответ запечатан'}, знаков: ${[...text ?? ''].length}`;

function choiceField({ date, kind, journal: mine, copy: theirs }) {
  const labels = kind === 'deleted'
    ? { journal: ['Оставить удалённой', 'Запись не появится в дневнике'], copy: ['Вернуть из копии', size(theirs)] }
    : { both: ['Оставить обе', 'Ничего не потеряется'], journal: ['Версия из дневника', size(mine)], copy: ['Версия из копии', `${size(theirs)}. Заменит версию из дневника`] };
  return el('fieldset', { className: 'choice' },
    el('legend', {}, `${day(date)}: ${kind === 'deleted' ? 'запись удалена после создания копии' : 'две разные версии'}`),
    el('p', { className: 'question' }, theirs.question),
    el('div', { className: 'options' }, ...CHOICES[kind].map(value => el('label', { className: 'option' },
      el('input', { type: 'radio', name: date, value }),
      el('span', {}, el('strong', {}, labels[value][0]), el('small', {}, labels[value][1]))))));
}

function renderPreview() {
  const { items, journalOnly } = compareWithJournal(journal(), opened);
  const count = kind => items.filter(i => i.kind === kind).length;
  const questions = items.filter(i => i.kind in CHOICES);
  const nothing = questions.length === 0 && count('new') === 0;
  $('counts').replaceChildren(...[
    ['Период копии', `${day(opened[0].date)} — ${day(opened.at(-1).date)}`],
    ['Записей в копии', opened.length],
    ['Добавятся', count('new')],
    ['Уже есть такие же', count('same')],
    ['Нужно твоё решение', questions.length],
    ['Есть только в дневнике, останутся', journalOnly.length]
  ].map(([name, value]) => el('div', {}, el('dt', {}, name), el('dd', {}, String(value)))));
  $('choices-note').hidden = questions.length === 0;
  $('choice-list').replaceChildren(...questions.map(choiceField), ...(nothing ? [el('p', {}, 'Дневник совпадает с копией. Менять нечего.')] : []));
  $('apply').hidden = nothing;
  $('apply-error').textContent = '';
  $('preview').hidden = false;
  $('result').hidden = true;
  $('result-list').replaceChildren(); // answers do not stay behind the screen
}

$('choices').addEventListener('change', event => {
  $('apply-error').textContent = '';
  event.target.closest('fieldset').classList.remove('unresolved');
});
$('choices').addEventListener('submit', event => {
  event.preventDefault();
  const open = [...$('choice-list').querySelectorAll('fieldset')].filter(f => !f.querySelector(':checked'));
  if (open.length) {
    $('apply-error').textContent = `Осталось решить: ${open.length}.` + UNCHANGED;
    open.forEach(f => f.classList.add('unresolved'));
    open[0].querySelector('input').focus({ preventScroll: true });
    open[0].scrollIntoView({ block: 'start' });
    return;
  }
  const before = journal();
  const after = applyRestore(before, opened, Object.fromEntries(new FormData($('choices'))));
  const second = new Map(after.secondVersions.map(e => [e.date, e]));
  $('result-list').replaceChildren(...after.entries.flatMap(entry => {
    const fromCopy = !before.entries.includes(entry);
    const other = second.get(entry.date);
    return [recordItem(entry, fromCopy ? 'из копии' : other ? 'версия из дневника' : ''), ...(other ? [recordItem(other, 'версия из копии')] : [])];
  }));
  $('result-deleted').hidden = after.deleted.length === 0;
  $('result-deleted').textContent = `Осталась удалённой: ${after.deleted.map(day).join(', ')}.`;
  $('preview').hidden = true;
  $('result').hidden = false;
  $('result-title').focus();
});
$('undo').addEventListener('click', () => { renderPreview(); $('preview-title').focus(); });

/* ---------- Start ---------- */
// A page brought back by the Back button would still hold the key.
addEventListener('pageshow', event => { if (event.persisted) location.reload(); });
if (globalThis.crypto?.subtle) {
  $('source-list').append(...LAB_ENTRIES.map(e => recordItem(e)));
  renderSave();
  $('boot').hidden = true;
  $('lab').hidden = false;
}
