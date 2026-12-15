import test from 'node:test';
import assert from 'node:assert/strict';
import {
  GENESIS_HASH,
  buildPart11ChainEntry,
  evaluateBatchRelease,
  verifyPart11HashChain,
} from '../src/engine/fmea_vmodel.js';

test('verifyPart11HashChain validates empty genesis state cleanly', () => {
  const res = verifyPart11HashChain([]);
  assert.equal(res.intact, true);
  assert.equal(res.length, 0);
  assert.equal(res.headHash, GENESIS_HASH);
});

test('verifyPart11HashChain validates a multi-record append-only SHA-256 chain from GENESIS to HEAD', () => {
  const e0 = buildPart11ChainEntry({
    prevHash: GENESIS_HASH,
    index: 0,
    actorAccountId: 'qa-01',
    actorDisplayName: 'Dr. Lin (QA)',
    timestampIso: '2026-12-15T01:00:00.000Z',
    targetKey: 'MED-2',
    lotId: 'LOT-PUMP-2026Q4',
    releaseScore: 44,
    rpnPost: 30,
    verdict: 'RELEASE_HOLD',
    meaning: 'Initial QA Hold Logged',
  });
  const e1 = buildPart11ChainEntry({
    prevHash: e0.entryHash,
    index: 1,
    actorAccountId: 'ra-02',
    actorDisplayName: 'M. Patel (RA)',
    timestampIso: '2026-12-15T02:00:00.000Z',
    targetKey: 'MED-2',
    lotId: 'LOT-PUMP-2026Q4',
    releaseScore: 100,
    rpnPost: 10,
    verdict: 'CLEARED_FOR_RELEASE',
    meaning: 'CAPA Closed — Lot Released',
  });

  const audit = verifyPart11HashChain([e0, e1]);
  assert.equal(audit.intact, true);
  assert.equal(audit.length, 2);
  assert.equal(audit.headHash, e1.entryHash);
});

test('verifyPart11HashChain detects tampering of any historical record and forces RELEASE_HOLD', () => {
  const e0 = buildPart11ChainEntry({
    prevHash: GENESIS_HASH,
    index: 0,
    actorAccountId: 'qa-01',
    actorDisplayName: 'Dr. Lin',
    timestampIso: '2026-12-15T01:00:00.000Z',
    targetKey: 'MED-2',
    lotId: 'LOT-PUMP-2026Q4',
    releaseScore: 44,
    rpnPost: 30,
    verdict: 'RELEASE_HOLD',
    meaning: 'QA Hold',
  });
  const e1 = buildPart11ChainEntry({
    prevHash: e0.entryHash,
    index: 1,
    actorAccountId: 'ra-02',
    actorDisplayName: 'M. Patel',
    timestampIso: '2026-12-15T02:00:00.000Z',
    targetKey: 'MED-2',
    lotId: 'LOT-PUMP-2026Q4',
    releaseScore: 90,
    rpnPost: 10,
    verdict: 'CLEARED_FOR_RELEASE',
    meaning: 'Approved',
  });

  // Tamper historical entry #0 verdict without recomputing chain
  const tampered = [{ ...e0, verdict: 'CLEARED_FOR_RELEASE' }, e1];
  const check = verifyPart11HashChain(tampered);
  assert.equal(check.intact, false);
  assert.equal(check.brokenAtIndex, 0);

  const release = evaluateBatchRelease({
    issueKey: 'MED-2',
    summary: 'Tampered Lot',
    jiraText: 'Class IIa | LOT-1 | S=1 | O_pre=1 | O_post=1 | D=1 | IQ: PASS | OQ: PASS | PQ: PASS | ISO 13485',
    confluenceSpecs: [{ id: '1', title: 'SOP-1', text: 'ok' }],
    part11Chain: tampered,
  });
  assert.equal(release.verdict, 'RELEASE_HOLD');
  assert.ok(release.releaseScore <= 10);
  assert.ok(release.hardGates.includes('PART11_HASH_CHAIN_TAMPERED'));
});
