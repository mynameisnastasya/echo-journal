'use strict';
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const html = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8');
const js = html.match(/<script>([\s\S]+)<\/script>/)[1];
new Function(js);
const context = vm.createContext({});
vm.runInContext(fs.readFileSync(path.join(__dirname, 'questions.js'), 'utf8'), context);
assert.ok(html.indexOf('<script src="./questions.js"></script>') < html.indexOf("'use strict'"), 'Catalog must load before the app script');
assert.ok(html.indexOf('<script src="./art.js"></script>') < html.indexOf("'use strict'") && html.includes('<script src="./art.js"></script>'), 'Art must load before the app script');
vm.runInContext(js.split('function empty()')[0] + '\nglobalThis.exposed={CATALOG,dateKey,promptFor,nextAnniversary,lastAnswers,isUnlocked,dateFromKey};', context);
const a = context.exposed;
assert.equal(a.CATALOG.length, 366);
for(let m=1;m<=12;m++)for(let d=1;d<=new Date(Date.UTC(2027,m,0)).getUTCDate();d++){
  const k='-'+String(m).padStart(2,'0')+'-'+String(d).padStart(2,'0');
  assert.equal(a.promptFor('2027'+k),a.promptFor('2028'+k));
  assert.equal(a.promptFor('2027'+k)[1],a.CATALOG.find(r=>r[0]===k.slice(1))[2]);
}
// The fictional anniversary example matches the real catalog date.
assert.match(html,/2 января · мечты/);
assert.ok(html.includes('>'+a.promptFor('2027-01-02')[1]+'</h2>'));
assert.equal(a.nextAnniversary('2028-02-29'),'2032-02-29');
assert.equal(a.nextAnniversary('2096-02-29'),'2104-02-29');
assert.equal(a.nextAnniversary('2026-12-31'),'2027-12-31');
const old={date:'2026-01-01',text:'old'};
const entries={'2026-01-01':old,'2027-01-01':{date:'2027-01-01',text:'new'}};
assert.equal(a.isUnlocked(old,entries,'2026-12-31'),false);
assert.equal(a.isUnlocked(old,entries,'2027-01-01'),true);
assert.equal(a.isUnlocked(old,entries,'2028-01-01'),false);
assert.equal(a.isUnlocked(old,{...entries,'2028-01-01':{date:'2028-01-01',text:'third'}},'2028-01-01'),true);
assert.equal(a.isUnlocked(old,{...entries,'2028-01-01':{date:'2028-01-01',text:'  '}},'2028-01-01'),false);
assert.equal(a.isUnlocked(old,{'2026-01-01':old,'2027-01-02':{date:'2027-01-02'}},'2027-01-02'),false);
assert.equal(a.lastAnswers('2027-01-01',entries)[0],old);
const ids = [...html.matchAll(/\bid="([^"]+)"/g)].map(x=>x[1]);
assert.equal(ids.length,new Set(ids).size,'Duplicate DOM ids');
for(const match of js.matchAll(/\$\('([^']+)'\)/g))assert.ok(ids.includes(match[1]),`Missing DOM id ${match[1]}`);
assert.doesNotMatch(html,/\bhttps?:\/\//,'External URL in self-contained prototype');
assert.match(html,/class="demo-bar"[\s\S]+?Пиши только вымышленное[\s\S]+?исчезнут после перезагрузки/,'Demo notice must stay visible');
// The public demo may not touch browser storage, the microphone or the network, not even read-only.
for(const api of ['localStorage','sessionStorage','indexedDB','openDatabase','document.cookie','cookieStore','caches','serviceWorker','navigator.storage','showSaveFilePicker',
  'mediaDevices','getUserMedia','MediaRecorder','AudioContext','SpeechRecognition','fetch(','XMLHttpRequest','WebSocket','EventSource','sendBeacon','RTCPeerConnection','import(','<audio','<iframe'])
  for(const [name,source] of [['index.html',html],...['questions.js','art.js'].map(f=>[f,fs.readFileSync(path.join(__dirname,f),'utf8')])])
    assert.ok(!source.includes(api),`${name} must not use ${api}`);
assert.match(html,/http-equiv="Content-Security-Policy" content="default-src 'none';[^"]*connect-src 'none'/);
assert.match(html,/<button class="rec" type="button" disabled aria-describedby="voiceNote">/,'Voice stays visibly unavailable in the demo');
assert.match(html,/\[hidden\]\{display:none!important\}/,'Ensure native hidden attribute is not overridden by display:flex/grid');
console.log('PASS: JavaScript syntax, 366 dated questions, stable dates across leap years, tab-memory only (no storage, microphone or network APIs), leap-day recurrence, locked/revealed historical answers, DOM id integrity, standalone resources and hidden controls. Browser QA remains manual.');
