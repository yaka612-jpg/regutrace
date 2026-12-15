import crypto from 'node:crypto';
import { clipText, parseIsoTimestampMs } from '../lib/sanitize.js';

export const GENESIS_HASH = '0'.repeat(64);

function clampScale(val, fallback) {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(1, Math.min(5, Math.round(n)));
}

function matchInt(text, patterns, fallback = null) {
  for (const re of patterns) {
    const m = text.match(re);
    if (m && m[1]) {
      const n = parseInt(m[1], 10);
      if (Number.isFinite(n)) return n;
    }
  }
  return fallback;
}

function matchString(text, patterns, fallback = null) {
  for (const re of patterns) {
    const m = text.match(re);
    if (m && m[1]) return m[1].trim();
  }
  return fallback;
}

/**
 * Extracts MedTech / BioPharma GxP & ISO 14971 metadata from combined Jira + Confluence text.
 */
export function parseGxpMetadata(jiraText = '', confluenceSpecs = []) {
  const combined = clipText(
    [jiraText, ...confluenceSpecs.map((s) => `${s.title || ''} ${s.text || ''}`)].join('\n'),
    50_000
  );

  const deviceClass = matchString(
    combined,
    [/\bDevice\s+Class\s*[:=-]\s*(Class\s+(?:III|IIb|IIa|II|I))\b/i, /\b(Class\s+(?:III|IIb|IIa|II|I))\b/i],
    'Class II'
  );

  const lotId = matchString(
    combined,
    [/\b(?:Lot|Batch)\s*(?:ID|No\.?|#)?\s*[:=-]\s*([A-Z0-9][A-Z0-9_-]{2,24})\b/i, /\b(LOT-[A-Z0-9-]{3,24})\b/i],
    'UNASSIGNED-LOT'
  );

  const sopRef = matchString(
    combined,
    [/\b((?:SOP|DHF|DMR|VAL)-[A-Z0-9-]{2,24})\b/i],
    null
  );

  const severity = clampScale(
    matchInt(combined, [
      /\bSeverity\s*\(?S\)?\s*[:=-]\s*([1-5])\b/i,
      /\bISO\s*14971\s*S\s*[:=-]\s*([1-5])\b/i,
      /\bS\s*=\s*([1-5])\b/,
    ]),
    3
  );

  const occurrencePre = clampScale(
    matchInt(combined, [
      /\bPre[-\s]?Mitigation\s+Occurrence\s*\(?O(?:_pre)?\)?\s*[:=-]\s*([1-5])\b/i,
      /\bOccurrence\s*\(?O\)?\s*[:=-]\s*([1-5])\b/i,
      /\bO_pre\s*=\s*([1-5])\b/i,
    ]),
    3
  );

  const occurrencePost = clampScale(
    matchInt(combined, [
      /\b(?:Post[-\s]?Mitigation|Residual)\s+Occurrence\s*\(?O(?:_post)?\)?\s*[:=-]\s*([1-5])\b/i,
      /\bO_post\s*=\s*([1-5])\b/i,
    ]),
    Math.max(1, occurrencePre - 1)
  );

  const detectability = clampScale(
    matchInt(combined, [
      /\bDetectability\s*\(?D\)?\s*[:=-]\s*([1-5])\b/i,
      /\bD\s*=\s*([1-5])\b/,
    ]),
    3
  );

  const iqStatus = (matchString(combined, [/\bIQ\s*(?:Status|Protocol)?\s*[:=-]\s*(PASS|PASSED|FAIL|FAILED|PENDING|N\/A)\b/i], 'PENDING') || 'PENDING').toUpperCase();
  const oqStatus = (matchString(combined, [/\bOQ\s*(?:Status|Protocol)?\s*[:=-]\s*(PASS|PASSED|FAIL|FAILED|PENDING|N\/A)\b/i], 'PENDING') || 'PENDING').toUpperCase();
  const pqStatus = (matchString(combined, [/\bPQ\s*(?:Status|Protocol)?\s*[:=-]\s*(PASS|PASSED|FAIL|FAILED|PENDING|N\/A)\b/i], 'PENDING') || 'PENDING').toUpperCase();

  const has510kOrIsoRef = /\b(510\(k\)|PMA|ISO\s*13485|ISO\s*14971|IEC\s*62304|21\s*CFR\s*820|21\s*CFR\s*Part\s*11)\b/i.test(combined);
  const hasAlarpJustification = /\b(ALARP\s+Justification|Benefit[-\s]Risk\s+Analysis\s*[:=-]\s*Approved|Residual\s+Risk\s+Accepted)\b/i.test(combined);

  return {
    deviceClass,
    lotId,
    sopRef,
    severity,
    occurrencePre,
    occurrencePost,
    detectability,
    verification: {
      iq: iqStatus.startsWith('PASS') ? 'PASS' : iqStatus.startsWith('FAIL') ? 'FAIL' : 'PENDING',
      oq: oqStatus.startsWith('PASS') ? 'PASS' : oqStatus.startsWith('FAIL') ? 'FAIL' : 'PENDING',
      pq: pqStatus.startsWith('PASS') ? 'PASS' : pqStatus.startsWith('FAIL') ? 'FAIL' : 'PENDING',
    },
    has510kOrIsoRef,
    hasAlarpJustification,
  };
}

/**
 * Computes ISO 14971 Medical Device FMEA Risk Priority Numbers & ALARP residual zone.
 */
export function computeIso14971Fmea({ severity, occurrencePre, occurrencePost, detectability }) {
  const s = clampScale(severity, 3);
  const oPre = clampScale(occurrencePre, 3);
  const oPost = clampScale(occurrencePost, Math.min(oPre, 2));
  const d = clampScale(detectability, 3);

  const rpnPre = s * oPre * d;
  const rpnPost = s * oPost * d;
  const riskReductionPct = rpnPre > 0 ? Number((((rpnPre - rpnPost) / rpnPre) * 100).toFixed(1)) : 0;

  let zone = 'ACCEPTABLE';
  if (rpnPost >= 45 || (s === 5 && oPost >= 3)) {
    zone = 'UNACCEPTABLE';
  } else if (rpnPost >= 20 || s >= 4) {
    zone = 'ALARP';
  }

  return {
    severity: s,
    occurrencePre: oPre,
    occurrencePost: oPost,
    detectability: d,
    rpnPre,
    rpnPost,
    riskReductionPct,
    zone,
  };
}

/**
 * Runs Breadth-First Search (BFS) across the V-Model Design Control Traceability Graph
 * (Jira Design Inputs <-> Confluence Design Specs <-> OQ/PQ Verification <-> CAPA Deviations)
 * to compute Blast Radius, Orphaned Requirements, Stale Validation Drift, and Active CAPA Holds.
 */
export function analyzeVModelGraph({ rootId, nodes = [], edges = [] }) {
  const nodeMap = new Map();
  for (const n of nodes) {
    if (n && n.id) nodeMap.set(n.id, n);
  }
  const adj = new Map();
  for (const e of edges) {
    if (!e || !e.from || !e.to) continue;
    if (!adj.has(e.from)) adj.set(e.from, []);
    if (!adj.has(e.to)) adj.set(e.to, []);
    adj.get(e.from).push({ neighbor: e.to, relation: e.relation || 'LINKED', direction: 'OUT' });
    adj.get(e.to).push({ neighbor: e.from, relation: e.relation || 'LINKED', direction: 'IN' });
  }

  const visited = new Map();
  const queue = [];
  if (rootId && nodeMap.has(rootId)) {
    visited.set(rootId, 0);
    queue.push({ id: rootId, depth: 0 });
  }

  while (queue.length > 0) {
    const { id, depth } = queue.shift();
    if (depth >= 3) continue;
    const neighbors = adj.get(id) || [];
    for (const step of neighbors) {
      if (!visited.has(step.neighbor) && nodeMap.has(step.neighbor)) {
        visited.set(step.neighbor, depth + 1);
        queue.push({ id: step.neighbor, depth: depth + 1 });
      }
    }
  }

  const reachableNodes = Array.from(visited.entries()).map(([id, hopDepth]) => ({
    ...nodeMap.get(id),
    hopDepth,
  }));

  const confluenceSpecs = reachableNodes.filter((n) => n.kind === 'CONFLUENCE_SPEC');
  const verificationNodes = reachableNodes.filter((n) => n.kind === 'VERIFICATION');
  const openCapas = reachableNodes.filter(
    (n) => n.kind === 'CAPA' && !/^(DONE|CLOSED|VERIFIED|RESOLVED)$/i.test(String(n.status || ''))
  );

  // Detect Stale Validation Drift: Confluence Design Spec updated > 60s AFTER Verification passed
  const staleDriftAlerts = [];
  for (const spec of confluenceSpecs) {
    const specUpdatedMs = parseIsoTimestampMs(spec.updatedAt);
    if (!specUpdatedMs) continue;
    for (const ver of verificationNodes) {
      const verCompletedMs = parseIsoTimestampMs(ver.completedAt || ver.updatedAt);
      if (verCompletedMs && specUpdatedMs > verCompletedMs + 60_000) {
        const driftMinutes = Math.round((specUpdatedMs - verCompletedMs) / 60_000);
        staleDriftAlerts.push({
          specId: spec.id,
          specTitle: spec.title,
          verificationId: ver.id,
          verificationTitle: ver.title,
          driftMinutes,
          reason: `Confluence spec "${spec.title}" modified ${driftMinutes}m after verification ${ver.id} completed.`,
        });
      }
    }
  }

  const orphanedDesignInput = confluenceSpecs.length === 0 || verificationNodes.length === 0;
  const maxHopDepth = reachableNodes.reduce((acc, n) => Math.max(acc, n.hopDepth || 0), 0);

  return {
    rootId,
    reachableCount: reachableNodes.length,
    maxHopDepth,
    confluenceSpecCount: confluenceSpecs.length,
    verificationCount: verificationNodes.length,
    openCapaCount: openCapas.length,
    openCapas,
    staleDriftAlerts,
    orphanedDesignInput,
    reachableNodes,
    edgesCount: edges.length,
  };
}

/**
 * Evaluates full GxP MedTech Lot Release Readiness (0-100) with hard regulatory gates.
 */
export function evaluateBatchRelease({
  issueKey = 'MED-1',
  summary = '',
  jiraText = '',
  confluenceSpecs = [],
  graph = null,
  part11Chain = [],
}) {
  const metadata = parseGxpMetadata(`${summary}\n${jiraText}`, confluenceSpecs);
  const fmea = computeIso14971Fmea(metadata);
  const vmodel = graph || analyzeVModelGraph({ rootId: issueKey, nodes: [], edges: [] });
  const chainAudit = verifyPart11HashChain(part11Chain);

  const checks = [
    {
      id: 'ISO14971_FMEA',
      label: 'ISO 14971 Residual Risk (RPN)',
      weight: 25,
      passed: fmea.zone === 'ACCEPTABLE' || (fmea.zone === 'ALARP' && metadata.hasAlarpJustification),
      detail: `Pre-RPN ${fmea.rpnPre} -> Residual RPN ${fmea.rpnPost} (${fmea.zone}, -${fmea.riskReductionPct}%)`,
    },
    {
      id: 'OPEN_CAPA_HOLD',
      label: 'Zero Open CAPA / Non-Conformance Holds',
      weight: 25,
      passed: vmodel.openCapaCount === 0,
      detail:
        vmodel.openCapaCount === 0
          ? 'No open CAPA deviations reachable in Teamwork Graph'
          : `${vmodel.openCapaCount} open CAPA deviation(s) in blast radius: ${vmodel.openCapas.map((c) => c.id).join(', ')}`,
    },
    {
      id: 'CONFLUENCE_DHF_LINK',
      label: 'Confluence Design Spec (DHF) Linked',
      weight: 15,
      passed: vmodel.confluenceSpecCount > 0 || confluenceSpecs.length > 0,
      detail:
        vmodel.confluenceSpecCount > 0
          ? `${vmodel.confluenceSpecCount} controlled Confluence spec(s) linked`
          : 'Orphaned Design Input: missing linked Confluence SOP/Design Spec',
    },
    {
      id: 'STALE_VALIDATION_DRIFT',
      label: 'Zero Stale Validation Drift',
      weight: 15,
      passed: vmodel.staleDriftAlerts.length === 0,
      detail:
        vmodel.staleDriftAlerts.length === 0
          ? 'All linked OQ/PQ verifications are newer than Design Spec revisions'
          : vmodel.staleDriftAlerts[0].reason,
    },
    {
      id: 'OQ_PQ_VERIFICATION',
      label: 'IQ/OQ/PQ Verification Protocols Passed',
      weight: 10,
      passed:
        metadata.verification.oq === 'PASS' &&
        metadata.verification.pq === 'PASS' &&
        metadata.verification.iq !== 'FAIL',
      detail: `IQ=${metadata.verification.iq}, OQ=${metadata.verification.oq}, PQ=${metadata.verification.pq}`,
    },
    {
      id: 'REGULATORY_STANDARD_REF',
      label: '21 CFR 820 / ISO 13485 Citation & Part 11 Chain',
      weight: 10,
      passed: metadata.has510kOrIsoRef && chainAudit.intact,
      detail: `Regulatory Ref=${metadata.has510kOrIsoRef ? 'Cited' : 'Missing'} | Part 11 Chain=${chainAudit.intact ? `Intact (${chainAudit.length} records)` : 'TAMPERED'}`,
    },
  ];

  let score = checks.reduce((sum, c) => sum + (c.passed ? c.weight : 0), 0);
  const hardGates = [];

  if (vmodel.openCapaCount > 0) {
    hardGates.push(`ACTIVE_CAPA_HOLD (${vmodel.openCapas.map((c) => c.id).join(', ')})`);
    score = Math.min(score, 44);
  }
  if (fmea.zone === 'UNACCEPTABLE') {
    hardGates.push(`ISO_14971_UNACCEPTABLE_RPN (${fmea.rpnPost})`);
    score = Math.min(score, 39);
  }
  if (vmodel.staleDriftAlerts.length > 0) {
    hardGates.push(`STALE_VALIDATION_DRIFT (${vmodel.staleDriftAlerts.length} spec drift)`);
    score = Math.min(score, 54);
  }
  if (!chainAudit.intact) {
    hardGates.push('PART11_HASH_CHAIN_TAMPERED');
    score = Math.min(score, 10);
  }
  if (fmea.zone === 'ALARP' && !metadata.hasAlarpJustification) {
    hardGates.push('ALARP_BENEFIT_RISK_JUSTIFICATION_MISSING');
    score = Math.min(score, 68);
  }

  let verdict = 'CLEARED_FOR_RELEASE';
  if (score <= 54 || hardGates.some((g) => g.startsWith('ACTIVE_CAPA') || g.startsWith('ISO_14971_UNACCEPTABLE') || g.startsWith('PART11') || g.startsWith('STALE_VALIDATION'))) {
    verdict = 'RELEASE_HOLD';
  } else if (score < 80) {
    verdict = 'QA_REVIEW_ALARP';
  }

  return {
    issueKey,
    summary,
    metadata,
    fmea,
    vmodel,
    checks,
    hardGates,
    releaseScore: score,
    verdict,
    part11Audit: chainAudit,
  };
}

/**
 * Builds an FDA 21 CFR Part 11 append-only SHA-256 hash-chained electronic sign-off record.
 */
export function buildPart11ChainEntry({
  prevHash = GENESIS_HASH,
  index = 0,
  actorAccountId = 'unknown-qa-user',
  actorDisplayName = 'QA Reviewer',
  timestampIso = new Date().toISOString(),
  targetKey = 'MED-1',
  lotId = 'UNASSIGNED-LOT',
  releaseScore = 0,
  rpnPost = 0,
  verdict = 'RELEASE_HOLD',
  meaning = 'QA Design Control Review',
}) {
  const record = {
    index: Number(index),
    prevHash: String(prevHash || GENESIS_HASH),
    actorAccountId: String(actorAccountId),
    actorDisplayName: String(actorDisplayName),
    timestampIso: String(timestampIso),
    targetKey: String(targetKey),
    lotId: String(lotId),
    releaseScore: Number(releaseScore),
    rpnPost: Number(rpnPost),
    verdict: String(verdict),
    meaning: String(meaning),
  };

  const canonical = JSON.stringify(record);
  const entryHash = crypto.createHash('sha256').update(canonical).digest('hex');

  return {
    ...record,
    entryHash,
  };
}

/**
 * Cryptographically verifies an FDA 21 CFR Part 11 SHA-256 hash chain from GENESIS to HEAD.
 */
export function verifyPart11HashChain(entries = []) {
  if (!Array.isArray(entries) || entries.length === 0) {
    return {
      intact: true,
      length: 0,
      headHash: GENESIS_HASH,
      brokenAtIndex: null,
      reason: 'No electronic sign-offs recorded yet (Genesis state).',
    };
  }

  let expectedPrev = GENESIS_HASH;
  for (let i = 0; i < entries.length; i++) {
    const e = entries[i];
    if (!e || e.index !== i) {
      return {
        intact: false,
        length: entries.length,
        headHash: entries[entries.length - 1]?.entryHash || null,
        brokenAtIndex: i,
        reason: `Sequence index mismatch at entry #${i}.`,
      };
    }
    if (e.prevHash !== expectedPrev) {
      return {
        intact: false,
        length: entries.length,
        headHash: entries[entries.length - 1]?.entryHash || null,
        brokenAtIndex: i,
        reason: `Broken prevHash link at entry #${i}.`,
      };
    }
    const recomputed = buildPart11ChainEntry({
      prevHash: e.prevHash,
      index: e.index,
      actorAccountId: e.actorAccountId,
      actorDisplayName: e.actorDisplayName,
      timestampIso: e.timestampIso,
      targetKey: e.targetKey,
      lotId: e.lotId,
      releaseScore: e.releaseScore,
      rpnPost: e.rpnPost,
      verdict: e.verdict,
      meaning: e.meaning,
    }).entryHash;

    if (recomputed !== e.entryHash) {
      return {
        intact: false,
        length: entries.length,
        headHash: entries[entries.length - 1]?.entryHash || null,
        brokenAtIndex: i,
        reason: `SHA-256 digest tampered at entry #${i}.`,
      };
    }
    expectedPrev = e.entryHash;
  }

  return {
    intact: true,
    length: entries.length,
    headHash: expectedPrev,
    brokenAtIndex: null,
    reason: `All ${entries.length}/${entries.length} Part 11 SHA-256 chain links verified from GENESIS to HEAD.`,
  };
}
