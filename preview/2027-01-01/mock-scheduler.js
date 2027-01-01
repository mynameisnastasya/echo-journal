/**
 * Учебный планировщик доставки. Часы двигает вызывающий код, настоящих таймеров нет.
 * Транспорт передают снаружи: в демо и тестах он только записывает вызов в список.
 * Транспорт получает номер капсулы и время, но не содержимое. Сети здесь нет.
 *
 * Обычный скрипт по той же причине, что и capsules.js. Модулям его отдаёт lib/mock-scheduler.mjs.
 */
globalThis.ECHO_SCHEDULER = (() => {
  'use strict';
  const keyOf = (id, at) => `${id}@${at}`;

  /**
   * transport({ key, id, at }) бросает исключение, если попытка не удалась.
   * next(id, at) возвращает время следующей доставки или null.
   */
  function createMockScheduler({ now, transport, next = () => null, retryDelays = [60000, 600000] }) {
    let clock = now;
    const jobs = new Map();
    const outbox = new Map();

    function drop(id) {
      jobs.delete(id);
      for (const r of outbox.values()) if (r.id === id && r.status === 'pending') r.status = 'cancelled';
    }
    function schedule({ id, deliverAt }) {
      drop(id);
      // Ключ уже доставлен: повторная постановка ничего не отправит.
      if (outbox.get(keyOf(id, deliverAt))?.status === 'delivered') return;
      jobs.set(id, { id, at: deliverAt });
    }
    // Явное повторное планирование может заменить только окончательно failed key.
    // Доставленный ключ остаётся идемпотентным и повторно не отправляется.
    function reschedule({ id, deliverAt }) {
      const key = keyOf(id, deliverAt);
      if (outbox.get(key)?.status === 'failed') outbox.delete(key);
      schedule({ id, deliverAt });
    }
    function attempt(record) {
      record.attempts++;
      try {
        transport({ key: record.key, id: record.id, at: record.at });
        record.status = 'delivered';
        record.deliveredAt = clock;
        return true;
      } catch (error) {
        record.error = String(error && error.message || error);
        if (record.attempts > retryDelays.length) record.status = 'failed';
        else record.nextAt = clock + retryDelays[record.attempts - 1];
        return false;
      }
    }
    /** Самое раннее событие не позже limit: новая доставка или повтор. */
    function earliest(limit) {
      let best = null;
      const offer = (at, run) => { if (at <= limit && (!best || at < best.at)) best = { at, run }; };
      for (const r of outbox.values()) if (r.status === 'pending') offer(r.nextAt, () => r);
      for (const job of jobs.values()) offer(job.at, () => {
        const key = keyOf(job.id, job.at), following = next(job.id, job.at);
        if (following > job.at) jobs.set(job.id, { id: job.id, at: following }); else jobs.delete(job.id);
        if (outbox.has(key) && outbox.get(key).status !== 'cancelled') return null;
        const record = { key, id: job.id, at: job.at, attempts: 0, status: 'pending', nextAt: job.at, deliveredAt: null, error: null };
        outbox.set(key, record);
        return record;
      });
      return best;
    }
    /** Двигает часы вперёд и возвращает доставленное по порядку. */
    function advanceTo(time) {
      if (!(time >= clock)) throw new RangeError('Часы планировщика идут только вперёд');
      const delivered = [];
      for (let event; (event = earliest(time));) {
        clock = Math.max(clock, event.at);
        const record = event.run();
        if (record && attempt(record)) delivered.push({ ...record });
      }
      clock = time;
      return delivered;
    }
    return Object.freeze({ schedule, reschedule, cancel: drop, advanceTo, now: () => clock, outbox: () => [...outbox.values()].map(r => ({ ...r })) });
  }
  return Object.freeze({ createMockScheduler });
})();
