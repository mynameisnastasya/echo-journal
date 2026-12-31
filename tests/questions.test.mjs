import test from 'node:test';
import assert from 'node:assert/strict';
import '../prototype/questions.js';
import { promptKey } from '../lib/journal.mjs';

const catalog = globalThis.ECHO_CATALOG;
const byId = new Map(catalog.map(([id, category, text]) => [id, { category, text }]));
const normalize = s => s.normalize('NFKC').toLowerCase().replaceAll('ё', 'е').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const datesOf = year => {
  const out = [];
  for (let t = Date.UTC(year, 0, 1); t < Date.UTC(year + 1, 0, 1); t += 86400000) out.push(new Date(t).toISOString().slice(0, 10));
  return out;
};

// Frozen copy of the v1 prototype list. Old entries depend on it: never edit to make a test pass.
const V1 = [
  ["Я", "Какой маленький момент сегодня сделал меня собой?"],
  ["Мечты", "Чего мне сегодня хочется по-настоящему?"],
  ["Отношения", "С кем я чувствую себя дома, даже вдали от дома?"],
  ["Границы", "От чего мне пора мягко отказаться?"],
  ["Покой", "В каком месте я замечаю, что мне становится спокойно?"],
  ["Радость", "Что приносит мне радость, даже если никто этого не видит?"],
  ["Я", "Какие качества я ценю в себе сегодня?"],
  ["Свобода", "Как бы выглядел мой идеальный свободный день?"],
  ["Жизнь", "Что мне хочется запомнить об этом периоде моей жизни?"],
  ["Работа", "Что в моей работе даёт мне ощущение смысла?"],
  ["Деньги", "На что мне действительно хочется тратить свои ресурсы?"],
  ["Память", "Какой запах, звук или вкус возвращает меня к себе?"],
  ["Смелость", "Какой шаг я готова сделать, даже если пока немного страшно?"],
  ["Тело", "Что помогает мне чувствовать себя в своём теле комфортно?"],
  ["Отношения", "Как я сейчас проявляю заботу о близких?"],
  ["Мечты", "Если бы я не боялась ошибиться, что попробовала бы?"],
  ["Я", "Чем я горжусь в себе, даже если это совсем маленькая вещь?"],
  ["Покой", "Чего мне хочется сделать меньше, а чего больше?"],
  ["Радость", "Какой маленький подарок я могу сделать себе сегодня?"],
  ["Мечты", "Какая моя мечта стала менее важной за последнее время?"],
  ["Отношения", "Какой разговор мне хочется начать?"],
  ["Свобода", "В какой сфере мне хочется больше выбора?"],
  ["Работа", "Какое умение я хочу развивать не ради результата, а ради себя?"],
  ["Жизнь", "Что я хочу сохранить неизменным, даже если многое меняется?"],
  ["Память", "Какой кадр сегодняшнего дня я бы оставила в памяти?"],
  ["Я", "Какие слова мне хотелось бы услышать от самой себя?"],
  ["Отношения", "Как я понимаю любовь сегодня?"],
  ["Покой", "Что я уже могу позволить себе не контролировать?"],
  ["Жизнь", "Если бы этот год был главой книги, как бы я её назвала?"],
  ["Мечты", "О чем мне хочется спросить себя через год?"]
];

test('366 ids: exactly every day of a leap year, in calendar order', () => {
  assert.equal(catalog.length, 366);
  assert.deepEqual(catalog.map(r => r[0]), datesOf(2028).map(promptKey));
});
test('questions stay unique after case, punctuation and ё normalization', () => {
  const seen = new Map();
  for (const [id, , text] of catalog) {
    const n = normalize(text);
    assert.ok(!seen.has(n), `${id} repeats ${seen.get(n)}: ${text}`);
    seen.set(n, id);
  }
});
test('every row is a complete single Russian question', () => {
  for (const [id, category, text] of catalog) {
    assert.ok(category.trim(), id);
    assert.match(text, /^[А-ЯЁ].*\?$/u, id);
    assert.equal(text.split('?').length, 2, `${id}: one question per day`);
    assert.equal(text, text.trim().replace(/\s+/g, ' '), id);
    assert.ok(text.length <= 90, `${id}: too long for the card`);
  }
});
test('original 30 questions keep their text, theme and January dates', () => {
  assert.deepEqual(catalog.slice(0, 30).map(r => r.slice(1)), V1);
  assert.equal(catalog[29][0], '01-30');
});
test('new questions do not assume the gender of the reader', () => {
  for (const [id, , text] of catalog.slice(30)) {
    assert.doesNotMatch(normalize(text), /(^| )я( не| бы)* \p{L}+(ла|лась|л|лся)( |$)|(^| )(готова?|должна|должен|рада?|сама(?! по себе)|самой)( |$)/u, id + ': ' + text);
  }
});
test('Feb 29 has its own question; Feb 28 and Mar 1 do not shift around it', () => {
  const leap = byId.get(promptKey('2028-02-29'));
  assert.ok(leap);
  assert.notEqual(leap.text, byId.get('02-28').text);
  assert.notEqual(leap.text, byId.get('03-01').text);
  for (const day of ['02-28', '03-01', '12-31']) {
    assert.equal(byId.get(promptKey('2027-' + day)), byId.get(promptKey('2028-' + day)));
  }
});
test('an ordinary year shows 365 different questions, a leap year all 366', () => {
  const shown = year => new Set(datesOf(year).map(d => byId.get(promptKey(d)).text)).size;
  assert.equal(shown(2027), 365);
  assert.equal(shown(2028), 366);
  assert.equal(shown(2100), 365);
});
