import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import '../prototype/questions.js';
import '../prototype/art.js';

const { items, forDate } = globalThis.ECHO_ART;
const read = name => readFileSync(new URL('../prototype/' + name, import.meta.url), 'utf8');
const page = read('index.html');
const source = read('art.js');
const silence = page.match(/<svg id="artSilence"[\s\S]+?<\/svg>/)[0];
const drawings = items.map(art => [art.id, art.svg ?? silence]);
const sha = s => createHash('sha256').update(s).digest('hex');
const WEEK = ['01-01', '01-02', '01-03', '01-04', '01-05', '01-06', '01-07'];

test('the first issue is exactly January 1-7, in order, fully described', () => {
  assert.deepEqual(items.map(a => a.id), WEEK);
  assert.deepEqual(items.map(a => a.number), ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII']);
  for (const art of items) {
    assert.ok(art.title && art.credit, art.id);
    assert.ok(art.alt.length >= 40 && art.alt.length <= 140, `${art.id}: alt length ${art.alt.length}`);
    assert.ok(Object.isFrozen(art));
  }
  for (const field of ['title', 'alt']) assert.equal(new Set(items.map(a => a[field])).size, 7, field);
});
test('only January 1 uses the drawing in the page, and that drawing is the original one', () => {
  assert.deepEqual(items.filter(a => a.svg === null).map(a => a.id), ['01-01']);
  // Frozen original artwork, without the id added for lookup.
  assert.equal(sha(silence.replace(' id="artSilence"', '')), '02e3dd37b095a5067fa5c4f4f1d1a683334388925fe605c445a43c0eb05e8abd');
});
test('all seven drawings differ in geometry, palette and paper, not just in color', () => {
  const colors = s => new Set(s.match(/#[0-9a-f]{6}\b/g));
  const shape = s => sha(s.replace(/#[0-9a-f]{6}\b/g, ''));
  assert.equal(new Set(drawings.map(([, s]) => shape(s))).size, 7);
  for (const [i, [id, a]] of drawings.entries()) for (const [other, b] of drawings.slice(i + 1)) {
    const shared = [...colors(a)].filter(c => colors(b).has(c)).length;
    assert.ok(shared <= 4, `${id} and ${other} share ${shared} colors`);
  }
  const paper = s => s.match(/<filter id="relief"[\s\S]+?<\/filter>/)[0];
  assert.equal(new Set(items.filter(a => a.svg).map(a => paper(a.svg))).size, 6);
});
test('new drawings are self-contained SVG: no links, rasters, text, fonts or scripts', () => {
  for (const { id, svg } of items.filter(a => a.svg)) {
    assert.match(svg, /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" viewBox="0 0 900 675"/, id);
    const inner = svg.replace('xmlns="http://www.w3.org/2000/svg"', '');
    assert.doesNotMatch(inner, /https?:|\/\/|data:|href|<(image|use|text|script|style|foreignObject|animate)|\son\w+=|font|@import/i, id);
    assert.doesNotMatch(inner, /NaN|undefined|null|Infinity/, id);
    const ids = [...inner.matchAll(/\sid="([^"]+)"/g)].map(m => m[1]);
    assert.equal(ids.length, new Set(ids).size, `${id}: duplicate ids`);
    for (const [, ref] of inner.matchAll(/url\(#([^)]+)\)/g)) assert.ok(ids.includes(ref), `${id}: missing #${ref}`);
    assert.ok(!inner.replace(/url\(#[^)]+\)/g, '').includes('url('), id);
    assert.ok(Buffer.byteLength(svg) <= 130_000, `${id}: ${Buffer.byteLength(svg)} bytes`);
  }
});
test('drawings are the same on every load', () => {
  assert.ok(!/Math\.random\(|new Date|Date\.now|performance|crypto/.test(source), 'art.js must not use time or real randomness');
  const again = vm.createContext({});
  vm.runInContext(source, again);
  assert.deepEqual([...again.ECHO_ART.items].map(a => a.svg), items.map(a => a.svg));
});
test('every other date, leap day and bad input fall back to Silence and say so', () => {
  for (const [id] of globalThis.ECHO_CATALOG) {
    const { art, fallback } = forDate(id);
    assert.equal(fallback, !WEEK.includes(id), id);
    assert.equal(art.id, WEEK.includes(id) ? id : '01-01', id);
  }
  for (const bad of ['02-29', '01-08', '12-31', '', undefined, null, '1-2', '2027-01-02', '__proto__', 'constructor'])
    assert.deepEqual(forDate(bad), { art: items[0], fallback: true }, String(bad));
});
test('titles and alt texts do not carry the theme or words of the question', () => {
  const stems = s => new Set((s.toLowerCase().replaceAll('ё', 'е').match(/[а-я]{4,}/g) || []).map(w => w.slice(0, 5)));
  for (const art of items) {
    const [, theme, text] = globalThis.ECHO_CATALOG.find(r => r[0] === art.id);
    const hint = stems(theme + ' ' + text);
    for (const w of stems(art.title + ' ' + art.alt)) assert.ok(!hint.has(w), `${art.id}: "${w}"`);
  }
});
test('the gallery code reads the art catalog only', () => {
  const code = page.match(/function showInGallery[\s\S]+?(?=\nfunction restoreDraft)/)[0];
  assert.doesNotMatch(code, /promptFor|byId|CATALOG|data\.(entries|draft)|\bkey\b|opened|updateToday|renderCard|route\(/);
  assert.doesNotMatch(source, /ECHO_CATALOG/);
});
test('the page says that only the first week is drawn', () => {
  assert.match(page, /Рисунков пока семь: свои есть у 1–7 января, в остальные дни здесь «Тишина»/);
  assert.match(page, /Это первая неделя, а не весь год/);
});
