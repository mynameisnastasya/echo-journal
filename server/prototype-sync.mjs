/**
 * Synthetic-only sync boundary proof. No HTTP, authentication, durable storage,
 * real journal data, quotas, encryption keys, or deployment. A trusted test
 * harness supplies already-authenticated ownerId; real auth must happen before
 * this boundary on every request.
 */
const ID = /^[a-zA-Z0-9_-]{1,96}$/;
const B64 = /^[A-Za-z0-9_-]+$/;
const maxCiphertext = 250_000; // encoded text envelopes only; audio is a separate design.
const goodId = x => typeof x === 'string' && ID.test(x);
const bad = code => ({ ok: false, code });
const clone = x => structuredClone(x);
function validEnvelope(x) {
  const allowed = new Set(['version', 'nonce', 'ciphertext']);
  return x && typeof x === 'object' &&
    Object.keys(x).length === 3 && Object.keys(x).every(k => allowed.has(k)) &&
    x.version === 1 && typeof x.nonce === 'string' && x.nonce.length === 16 &&
    B64.test(x.nonce) && typeof x.ciphertext === 'string' &&
    x.ciphertext.length >= 22 && x.ciphertext.length <= maxCiphertext && B64.test(x.ciphertext);
}
export function makeSyntheticSyncBoundary() {
  const owners = new Map();
  const getPartition = id => {
    if (!owners.has(id)) owners.set(id, { entries: new Map(), requests: new Map() });
    return owners.get(id);
  };
  function apply(ownerId, input) {
    if (!goodId(ownerId) || !input || !goodId(input.entryId) ||
      !goodId(input.requestId) || !Number.isSafeInteger(input.expectedRevision) ||
      input.expectedRevision < 0 || !['put', 'delete'].includes(input.action)) return bad('invalid_request');
    const allowed = new Set(['entryId', 'requestId', 'expectedRevision', 'action', 'envelope']);
    if (Object.keys(input).some(k => !allowed.has(k))) return bad('invalid_request');
    if (input.action === 'put' ? !validEnvelope(input.envelope) : input.envelope != null) return bad('invalid_envelope');
    const partition = getPartition(ownerId);
    const fingerprint = JSON.stringify([input.entryId, input.expectedRevision, input.action, input.envelope ? [input.envelope.version,input.envelope.nonce,input.envelope.ciphertext] : null]);
    const replay = partition.requests.get(input.requestId);
    if (replay) return replay.fingerprint === fingerprint ? clone(replay.result) : bad('idempotency_conflict');
    const prior = partition.entries.get(input.entryId);
    const actualRevision = prior?.revision ?? 0;
    if (input.expectedRevision !== actualRevision) return { ...bad('revision_conflict'), actualRevision };
    if (prior?.deleted && input.action === 'put') return bad('deleted_entry');
    const record = input.action === 'delete'
      ? { revision: actualRevision + 1, deleted: true }
      : { revision: actualRevision + 1, deleted: false, envelope: clone(input.envelope) };
    partition.entries.set(input.entryId, record);
    const result = { ok: true, revision: record.revision, deleted: record.deleted };
    // Proof intentionally stores no replay fingerprint containing ciphertext after deletion.
    // On tombstoning, remove all prior put idempotency records for this entry.
    if (record.deleted) for (const [key, value] of partition.requests)
      if (value.entryId === input.entryId) partition.requests.delete(key);
    partition.requests.set(input.requestId, { entryId: input.entryId, fingerprint, result });
    return clone(result);
  }
  function list(ownerId) {
    if (!goodId(ownerId)) return bad('invalid_owner');
    return { ok: true, entries: [...(owners.get(ownerId)?.entries ?? new Map())].map(([entryId, record]) => ({entryId, ...clone(record)})) };
  }
  // Nonproduction in-memory erasure. Real deletion needs backup/queue/object storage procedures.
  function erase(ownerId) {
    if (!goodId(ownerId)) return bad('invalid_owner');
    owners.delete(ownerId);
    return { ok: true };
  }
  return Object.freeze({ apply, list, erase });
}
