import test from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes, createCipheriv, createDecipheriv} from 'node:crypto';
import {makeSyntheticSyncBoundary} from '../server/prototype-sync.mjs';
const a='test-owner-a', b='test-owner-b', id='sample-entry';
const key=randomBytes(32);
function seal(text, owner=a, entry=id) {
  const nonce=randomBytes(12), c=createCipheriv('aes-256-gcm',key,nonce);
  c.setAAD(Buffer.from(owner+':'+entry));
  return {version:1,nonce:nonce.toString('base64url'),ciphertext:Buffer.concat([c.update(text,'utf8'),c.final(),c.getAuthTag()]).toString('base64url')};
}
function open(x,owner=a,entry=id) {
  const n=Buffer.from(x.nonce,'base64url'), data=Buffer.from(x.ciphertext,'base64url');
  const c=createDecipheriv('aes-256-gcm',key,n);
  c.setAAD(Buffer.from(owner+':'+entry));c.setAuthTag(data.subarray(-16));
  return Buffer.concat([c.update(data.subarray(0,-16)),c.final()]).toString('utf8');
}
const put=(e,rev=0,req='request-1')=>({action:'put',entryId:id,requestId:req,expectedRevision:rev,envelope:e});
test('opaque envelope round-trip in owner partition; no plaintext in server result',()=>{
 const api=makeSyntheticSyncBoundary(), text='Synthetic answer only', e=seal(text);
 assert.deepEqual(api.apply(a,put(e)),{ok:true,revision:1,deleted:false});
 const stored=api.list(a).entries[0].envelope;
 assert.equal(JSON.stringify(api.list(a)).includes(text),false);
 assert.equal(open(stored),text);
 assert.throws(()=>open(stored,b));
 assert.deepEqual(api.list(b).entries,[]);
});
test('exact replay does not increment revision; changed replay rejected',()=>{
 const api=makeSyntheticSyncBoundary(), p=put(seal('synthetic'));
 assert.equal(api.apply(a,p).revision,1);assert.equal(api.apply(a,p).revision,1);
 assert.equal(api.apply(a,put(seal('different'))).code,'idempotency_conflict');
});
test('stale update detected and sequential edit works',()=>{
 const api=makeSyntheticSyncBoundary();api.apply(a,put(seal('one')));
 assert.equal(api.apply(a,put(seal('two'),0,'r2')).code,'revision_conflict');
 assert.equal(api.apply(a,put(seal('two'),1,'r2')).revision,2);
});
test('deletion removes payload and rejects stale resurrection',()=>{
 const api=makeSyntheticSyncBoundary();const p=put(seal('one'));api.apply(a,p);
 const d={action:'delete',entryId:id,requestId:'del',expectedRevision:1};
 assert.equal(api.apply(a,d).revision,2);
 assert.deepEqual(api.list(a).entries,[{entryId:id,revision:2,deleted:true}]);
 assert.equal(api.apply(a,p).code,'revision_conflict');
 assert.equal(api.apply(a,put(seal('no resurrection'),2,'r3')).code,'deleted_entry');
 assert.deepEqual(api.apply(a,d),{ok:true,revision:2,deleted:true});
});
test('reject plaintext, unauthorized body owner spoof, and invalid identity',()=>{
 const api=makeSyntheticSyncBoundary();
 assert.equal(api.apply(a,put({version:1,nonce:'wrong',ciphertext:'plaintext'})).code,'invalid_envelope');
 assert.equal(api.apply(a,{...put(seal('synthetic')),ownerId:b}).code,'invalid_request');
 assert.equal(api.apply('',put(seal('synthetic'))).code,'invalid_request');
});
test('account erasure clears owner data without affecting others',()=>{
 const api=makeSyntheticSyncBoundary();api.apply(a,put(seal('a')));api.apply(b,put(seal('b',b)));
 api.erase(a);assert.deepEqual(api.list(a).entries,[]);assert.equal(api.list(b).entries.length,1);
});
test('returned records cannot mutate stored data',()=>{
 const api=makeSyntheticSyncBoundary();api.apply(a,put(seal('test')));
 let returned=api.list(a).entries[0];returned.envelope.ciphertext='bad';
 assert.equal(open(api.list(a).entries[0].envelope),'test');
});
