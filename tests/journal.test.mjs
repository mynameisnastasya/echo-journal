import test from 'node:test';
import assert from 'node:assert/strict';
import { localDateAt, parseDateKey, isLeapYear, promptKey, anniversaryKey, hasAnswer,
  validateEntry, sealEntry, getDayState } from '../lib/journal.mjs';

const old = { date: '2026-01-01', status: 'sealed', text: 'Synthetic earlier answer', audioId: 'mock-old' };
const old2 = { date: '2025-01-01', status:'sealed', text:'Synthetic older answer' };
const draft = { date: '2027-01-01', status: 'draft', text: 'Synthetic new answer' };
const state = (entries, date='2027-01-01', today='2027-01-01') => getDayState({ date, today, entries });

test('leap centuries and calendar validation', () => {
  assert.equal(isLeapYear(2000), true);
  assert.equal(isLeapYear(1900), false);
  assert.equal(isLeapYear(2100), false);
  assert.equal(isLeapYear(2400), true);
  assert.deepEqual(parseDateKey('2028-02-29'), {year:2028,month:2,day:29,key:'2028-02-29'});
  for (const key of ['2027-02-29','2027-04-31','2027-00-11','2027-01-00','2027-1-01','0000-01-01','10000-01-01']) {
    assert.throws(() => parseDateKey(key), RangeError);
  }
});
test('Gregorian month/day IDs stable across ordinary years', () => {
  assert.equal(promptKey('2027-01-01'), '01-01');
  assert.equal(promptKey('2028-01-01'), '01-01');
  assert.equal(anniversaryKey('2027-03-01',2028), '2028-03-01');
});
test('Feb 29 separate, no calendrical collision', () => {
  assert.equal(promptKey('2028-02-29'), '02-29');
  assert.equal(anniversaryKey('2028-02-29',2029), null);
  assert.equal(anniversaryKey('2028-02-29',2032), '2032-02-29');
  assert.equal(anniversaryKey('2028-02-28',2029), '2029-02-28');
});
test('travel near midnight derives different local dates without guessing', () => {
  const t = Date.parse('2026-12-31T17:30:00Z');
  assert.equal(localDateAt(t,'Asia/Ho_Chi_Minh'), '2027-01-01');
  assert.equal(localDateAt(t,'Europe/Moscow'), '2026-12-31');
  assert.equal(localDateAt(t,'America/Los_Angeles'), '2026-12-31');
  assert.throws(() => localDateAt(t,'Invalid/Zone'), RangeError);
});
test('DST and calendar dates use IANA, not UTC day subtraction', () => {
  const before = Date.parse('2027-03-14T04:59:00Z');
  const after = Date.parse('2027-03-14T05:00:00Z');
  assert.equal(localDateAt(before,'America/New_York'),'2027-03-13');
  assert.equal(localDateAt(after,'America/New_York'),'2027-03-14');
  assert.equal(localDateAt(Date.parse('2027-03-14T07:05:00Z'),'America/New_York'),'2027-03-14');
});
test('first-year experience shows question and no fake history', () => {
  const s=state([]);
  assert.equal(s.phase,'answer');
  assert.equal(s.questionKey,'01-01');
  assert.deepEqual(s.previousEntries,[]);
  assert.equal(s.canReveal,false);
});
test('old answer metadata count is visible, content is not', () => {
  const s=state([old]);
  assert.equal(s.previousCount,1);
  assert.equal(s.canReveal,false);
  assert.equal(JSON.stringify(s).includes(old.text),false);
  assert.equal(JSON.stringify(s).includes(old.audioId),false);
});
test('draft does not open comparison', () => {
  const s=state([old,draft]);
  assert.equal(s.phase,'draft');
  assert.equal(s.currentEntry.text,draft.text);
  assert.equal(s.canReveal,false);
  assert.deepEqual(s.previousEntries,[]);
});
test('skip does not open comparison', () => {
  const s=state([old,{date:'2027-01-01',status:'skipped'}]);
  assert.equal(s.phase,'skipped');
  assert.equal(s.canReveal,false);
});
test('seal returns new immutable record and opens all earlier same-date entries', () => {
  const sealed=sealEntry(draft);
  assert.equal(draft.status,'draft');
  assert.equal(sealed.status,'sealed');
  const s=state([old,old2,sealed]);
  assert.equal(s.canReveal,true);
  assert.deepEqual(s.previousEntries.map(e=>e.date),['2026-01-01','2025-01-01']);
  assert.equal(s.previousEntries[0].audioId,old.audioId);
  assert.throws(()=>sealEntry(sealed),RangeError);
});
test('audio answer seals without transcript; empty answer invalid', () => {
  assert.equal(hasAnswer({text:'   '}),false);
  assert.equal(hasAnswer({audioId:'mock-clip'}),true);
  const audio=sealEntry({date:'2027-01-01',status:'draft',audioId:'mock-clip'});
  assert.equal(state([old,audio]).canReveal,true);
  assert.throws(()=>sealEntry({date:'2027-01-01',status:'draft',text:'  '}),RangeError);
  assert.throws(()=>validateEntry({date:'2027-01-01',status:'skipped',text:'answer'}),RangeError);
});
test('browsing older calendar years does not expose sealed past content', () => {
  const s=state([old,old2],'2026-01-01');
  assert.equal(s.phase,'archived');
  assert.deepEqual(s.currentEntry,{date:'2026-01-01',status:'sealed'});
  assert.equal(s.canReveal,false);
  assert.deepEqual(s.previousEntries,[]);
  assert.equal(JSON.stringify(s).includes(old.audioId),false);
});
test('after current-year answer, comparison can be revisited via archive', () => {
  const s=state([old,sealEntry(draft)],'2026-01-01','2027-01-04');
  assert.equal(s.canReveal,true);
  assert.equal(s.currentEntry.text,old.text);
});
test('new year resets history gate, and deleting anchor revokes UI reveal', () => {
  const sealed=sealEntry(draft);
  assert.equal(state([old,sealed],'2027-01-01','2028-01-01').canReveal,false);
  assert.equal(state([old,sealed]).canReveal,true);
  assert.equal(state([old]).canReveal,false);
});
test('future date always hidden even if malformed import claims it sealed', () => {
  const future={date:'2027-01-02',status:'sealed',text:'synthetic future'};
  const s=state([old,future],'2027-01-02');
  assert.equal(s.phase,'future');
  assert.equal(s.questionKey,null);
  assert.equal(s.currentEntry,null);
  assert.equal(JSON.stringify(s).includes(future.text),false);
});
test('non-leap year never reveals Feb29 history through Feb28 or archive', () => {
  const leap={date:'2028-02-29',status:'sealed',text:'mock leap'};
  const feb28={date:'2029-02-28',status:'sealed',text:'mock Feb28'};
  assert.equal(state([leap,feb28],'2029-02-28','2029-03-01').previousCount,0);
  const s=state([leap,feb28],'2028-02-29','2029-03-01');
  assert.equal(s.comparisonAnchor,null);
  assert.equal(s.canReveal,false);
  assert.deepEqual(s.currentEntry,{date:'2028-02-29',status:'sealed'});
  const next={date:'2032-02-29',status:'sealed',text:'mock leap new'};
  assert.equal(state([leap,next],'2032-02-29','2032-02-29').canReveal,true);
});
test('duplicates and corrupted state reject rather than guess', () => {
  assert.throws(()=>state([old,old]),RangeError);
  assert.throws(()=>state([{date:'2027-01-01',status:'sealed'}]),RangeError);
  assert.throws(()=>state([{date:'2027-01-01',status:'unknown'}]),RangeError);
  const projected=validateEntry({...draft,secret:'not part of public record'});
  assert.equal('secret' in projected,false);
});

test('archived unfinished drafts never become comparison material', () => {
  const lateDraft={date:'2025-01-01',status:'draft',text:'unfinished synthetic draft'};
  const s=state([old,lateDraft,sealEntry(draft)],'2025-01-01','2027-01-04');
  assert.deepEqual(s.currentEntry,{date:'2025-01-01',status:'draft'});
  assert.equal(s.previousEntries.some(e=>e.date===lateDraft.date),false);
});
