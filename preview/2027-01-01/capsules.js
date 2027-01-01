/**
 * Правила капсул ЭХО: даты, часовые пояса, черновик, состояния капсулы, отсчёт.
 * Чистые функции: текущее время и пояс всегда передаёт вызывающий код.
 * Нет хранилища, сети, таймеров и случайности.
 *
 * Обычный скрипт, а не модуль: страница открывается без сборки и с file://.
 * lib/capsules.mjs отдаёт этот же объект модулям и тестам, второй копии правил нет.
 */
globalThis.ECHO_CAPSULES = (() => {
  'use strict';
  const DAY = 86400000;
  const TEXT_MAX = 2000;
  const HORIZON_YEARS = 10;
  const pad = n => String(n).padStart(2, '0');

  // ---- Календарь: даты живут строками YYYY-MM-DD, без времени и без пояса ----
  const isLeap = y => y % 4 === 0 && (y % 100 !== 0 || y % 400 === 0);
  const daysInMonth = (y, m) => [31, isLeap(y) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][m - 1];
  const toKey = (y, m, d) => `${String(y).padStart(4, '0')}-${pad(m)}-${pad(d)}`;

  function parseKey(key) {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(key);
    if (!match) throw new RangeError('Expected YYYY-MM-DD');
    const [y, m, d] = match.slice(1).map(Number);
    if (m < 1 || m > 12 || d < 1 || d > daysInMonth(y, m)) throw new RangeError('Invalid date');
    return { y, m, d };
  }
  function parseTime(time) {
    const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(time);
    if (!match) throw new RangeError('Expected HH:MM');
    return { h: Number(match[1]), min: Number(match[2]) };
  }
  const dayNumber = key => { const { y, m, d } = parseKey(key); return Date.UTC(y, m - 1, d) / DAY; };
  const daysBetween = (a, b) => dayNumber(b) - dayNumber(a);
  const addDays = (key, n) => new Date((dayNumber(key) + n) * DAY).toISOString().slice(0, 10);
  /** 31 января + месяц = 28 или 29 февраля: день прижимается к концу короткого месяца. */
  function addMonths(key, n) {
    const { y, m, d } = parseKey(key);
    const index = y * 12 + (m - 1) + n, year = Math.floor(index / 12), month = index - year * 12 + 1;
    return toKey(year, month, Math.min(d, daysInMonth(year, month)));
  }
  /** Понедельник = 0. */
  const weekday = key => (new Date(dayNumber(key) * DAY).getUTCDay() + 6) % 7;

  /** Та же дата в следующем году; 29 февраля ждёт следующего високосного. */
  function nextAnniversary(key) {
    const { y, m, d } = parseKey(key);
    let year = y + 1;
    if (m === 2 && d === 29) while (!isLeap(year)) year++;
    return toKey(year, m, d);
  }

  // ---- Пояс IANA и переход к мгновению UTC ----
  const formatters = new Map();
  function partsAt(epoch, zone) {
    let f = formatters.get(zone);
    if (!f) {
      f = new Intl.DateTimeFormat('en-US-u-ca-gregory-nu-latn', { timeZone: zone, hourCycle: 'h23',
        year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' });
      formatters.set(zone, f);
    }
    const p = Object.fromEntries(f.formatToParts(new Date(epoch)).map(x => [x.type, x.value]));
    return { key: `${p.year.padStart(4, '0')}-${p.month}-${p.day}`, time: `${p.hour}:${p.minute}`, second: Number(p.second) };
  }
  function offsetAt(epoch, zone) {
    const p = partsAt(epoch, zone), t = parseTime(p.time);
    return dayNumber(p.key) * DAY + t.h * 3600000 + t.min * 60000 + p.second * 1000 - Math.floor(epoch / 1000) * 1000;
  }
  /**
   * Местные дата и время в поясе -> мгновение UTC.
   * gap: такого времени в этот день нет, берём момент после перевода часов.
   * overlap: время повторяется дважды, берём первое.
   */
  function zonedInstant(key, time, zone) {
    const t = parseTime(time), wall = dayNumber(key) * DAY + t.h * 3600000 + t.min * 60000;
    const before = offsetAt(wall - DAY, zone), after = offsetAt(wall + DAY, zone);
    const fits = [...new Set([wall - before, wall - after])].sort((a, b) => a - b)
      .filter(e => { const p = partsAt(e, zone); return p.key === key && p.time === time; });
    const utc = fits.length ? fits[0] : wall - before;
    return { utc, kind: fits.length === 2 ? 'overlap' : fits.length ? 'exact' : 'gap', local: partsAt(utc, zone) };
  }

  // ---- Черновик ----
  const FORMS = ['letter', 'voice'];
  function createDraft({ today, source = 'free', question = null, form = null }) {
    return { form, text: '', sample: null, source, question, date: addMonths(today, 12), time: '09:00', repeat: 'once' };
  }
  const hasContent = d => d.form === 'voice' ? Boolean(d.sample) : Boolean((d.text || '').trim());

  /** Пустой объект: можно запечатывать. Ключ ошибки совпадает с шагом, где её чинят. */
  function validateDraft(d, { now, zone }) {
    const errors = {};
    if (!FORMS.includes(d.form)) errors.form = 'Выбери письмо или голосовое.';
    else if (d.form === 'letter' && !hasContent(d)) errors.inside = 'Напиши пару слов или вставь пример.';
    else if (d.form === 'letter' && d.text.trim().length > TEXT_MAX) errors.inside = `Письмо длиннее ${TEXT_MAX} знаков. Сократи его немного.`;
    else if (d.form === 'voice' && !hasContent(d)) errors.inside = 'Выбери один из образцов.';
    try {
      const { utc } = zonedInstant(d.date, d.time, zone), today = partsAt(now, zone).key;
      if (utc <= now) errors.date = d.date === today ? 'Это время сегодня уже прошло. Возьми попозже.' : 'Эта дата уже прошла. Выбери будущую.';
      else if (d.date > addMonths(today, HORIZON_YEARS * 12)) errors.date = `В демо можно выбрать дату в пределах ${HORIZON_YEARS} лет.`;
    } catch { errors.date = 'Выбери дату и время.'; }
    return errors;
  }

  // ---- Капсула: sealed -> unsealed -> sealed, sealed|unsealed -> cancelled -> обратно ----
  const freeze = c => Object.freeze(c);
  const contentOf = d => Object.freeze(d.form === 'voice' ? { sample: d.sample } : { text: d.text.trim() });
  function requireValid(draft, ctx) {
    const errors = Object.values(validateDraft(draft, ctx));
    if (errors.length) throw new RangeError(errors[0]);
  }
  function requireBefore(c, now) { if (now >= c.deliverAt) throw new RangeError('Капсула уже пришла.'); }

  function seal(draft, { id, now, zone, example = false }) {
    requireValid(draft, { now, zone });
    const at = zonedInstant(draft.date, draft.time, zone);
    return freeze({ id, form: draft.form, source: draft.source, question: draft.question, content: contentOf(draft),
      date: draft.date, time: draft.time, zone, deliverAt: at.utc, clock: at.kind, repeat: draft.repeat,
      channel: 'telegram-demo', status: 'sealed', createdAt: now, rev: 1, example });
  }
  function unseal(c, now) {
    if (c.status !== 'sealed') throw new RangeError('Распечатать можно только запечатанную капсулу.');
    requireBefore(c, now);
    return freeze({ ...c, status: 'unsealed', rev: c.rev + 1 });
  }
  function reseal(c, draft, { now }) {
    if (c.status !== 'unsealed') throw new RangeError('Сначала распечатай капсулу.');
    requireValid(draft, { now, zone: c.zone });
    const at = zonedInstant(draft.date, draft.time, c.zone);
    return freeze({ ...c, form: draft.form, content: contentOf(draft), date: draft.date, time: draft.time, deliverAt: at.utc,
      clock: at.kind, repeat: draft.date === c.date ? c.repeat : 'once', status: 'sealed', rev: c.rev + 1 });
  }
  /** Перенос не трогает содержимое. Ежегодный ответ, перенесённый на другую дату, приходит один раз. */
  function reschedule(c, { date, time }, { now }) {
    if (c.status !== 'sealed') throw new RangeError('Перенести можно только запечатанную капсулу.');
    requireBefore(c, now);
    const errors = validateDraft({ form: 'letter', text: '-', date, time }, { now, zone: c.zone });
    if (errors.date) throw new RangeError(errors.date);
    const at = zonedInstant(date, time, c.zone);
    return freeze({ ...c, date, time, deliverAt: at.utc, clock: at.kind, repeat: date === c.date ? c.repeat : 'once', rev: c.rev + 1 });
  }
  function cancel(c, now) {
    if (c.status === 'cancelled') return c;
    requireBefore(c, now);
    return freeze({ ...c, status: 'cancelled', was: c.status, rev: c.rev + 1 });
  }
  function restore(c, now) {
    if (c.status !== 'cancelled') return c;
    if (now >= c.deliverAt) throw new RangeError('Дата этой капсулы уже прошла.');
    const { was, ...rest } = c;
    return freeze({ ...rest, status: was, rev: c.rev + 1 });
  }
  /** Следующая доставка ежегодного ответа после уже прошедшей. */
  function nextDelivery(c, after) {
    if (c.repeat !== 'yearly') return null;
    let date = c.date, at = c.deliverAt;
    while (at <= after) { date = nextAnniversary(date); at = zonedInstant(date, c.time, c.zone).utc; }
    return at;
  }

  /** Свет капсулы показывает, что внутри: письмо, голос или ответ на вопрос дня. */
  const lightOf = c => c.source === 'question' ? 'violet' : c.form === 'voice' ? 'ice' : 'coral';
  /** Всё, что можно показать до открытия. Содержимого и самого вопроса здесь нет намеренно. */
  function face(c) {
    return { id: c.id, light: lightOf(c), status: c.status, date: c.date, time: c.time, zone: c.zone, deliverAt: c.deliverAt,
      repeat: c.repeat, example: c.example, createdAt: c.createdAt,
      title: c.source === 'question' ? 'Ответ на вопрос дня' : c.form === 'voice' ? 'Голосовое' : 'Письмо' };
  }
  const byDate = (a, b) => a.deliverAt - b.deliverAt || a.createdAt - b.createdAt || (a.id < b.id ? -1 : 1);

  // ---- Отсчёт ----
  function plural(n, one, few, many) {
    const t = n % 100, u = n % 10;
    return t > 10 && t < 20 ? many : u === 1 ? one : u > 1 && u < 5 ? few : many;
  }
  function countdown(now, target, zone) {
    const ms = target - now;
    if (ms <= 0) return { past: true, years: 0, months: 0, days: 0, totalDays: 0, hours: 0, minutes: 0 };
    const a = partsAt(now, zone), b = partsAt(target, zone);
    const end = b.key; // Считаем календарными днями: 1 января и 1 июля разделяют ровно полгода в любой час.
    const A = parseKey(a.key), E = parseKey(end);
    let months = (E.y - A.y) * 12 + E.m - A.m;
    if (months > 0 && addMonths(a.key, months) > end) months--;
    months = Math.max(0, months);
    return { past: false, years: Math.floor(months / 12), months: months % 12, days: Math.max(0, daysBetween(addMonths(a.key, months), end)),
      totalDays: daysBetween(a.key, b.key), hours: Math.floor(ms / 3600000), minutes: Math.ceil(ms / 60000) };
  }
  /** «через 1 год 2 месяца», «через 45 дней», «завтра». Не больше двух единиц. */
  function describe(c) {
    if (c.past) return 'уже здесь';
    if (c.totalDays === 0) return c.hours ? `через ${c.hours} ${plural(c.hours, 'час', 'часа', 'часов')}` : `через ${c.minutes} ${plural(c.minutes, 'минуту', 'минуты', 'минут')}`;
    if (c.totalDays === 1) return 'завтра';
    if (c.totalDays < 60) return `через ${c.totalDays} ${plural(c.totalDays, 'день', 'дня', 'дней')}`;
    const parts = [];
    if (c.years) parts.push(`${c.years} ${plural(c.years, 'год', 'года', 'лет')}`);
    if (c.months) parts.push(`${c.months} ${plural(c.months, 'месяц', 'месяца', 'месяцев')}`);
    if (c.days && parts.length < 2) parts.push(`${c.days} ${plural(c.days, 'день', 'дня', 'дней')}`);
    return c.years === 1 && parts.length === 1 ? 'через год' : 'через ' + parts.join(' ');
  }

  /** Дни подряд до сегодня. Если сегодня ещё нет ответа, считаем до вчера. */
  function streak(days, today) {
    const set = new Set(days);
    let at = set.has(today) ? today : addDays(today, -1), n = 0;
    while (set.has(at)) { n++; at = addDays(at, -1); }
    return n;
  }

  return Object.freeze({ TEXT_MAX, HORIZON_YEARS, isLeap, daysInMonth, toKey, parseKey, parseTime, addDays, addMonths, daysBetween, weekday,
    nextAnniversary, partsAt, zonedInstant, createDraft, hasContent, validateDraft, seal, unseal, reseal, reschedule, cancel, restore,
    nextDelivery, lightOf, face, byDate, plural, countdown, describe, streak });
})();
