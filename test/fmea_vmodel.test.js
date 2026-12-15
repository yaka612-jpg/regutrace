import test from 'node:test';
import assert from 'node:assert/strict';
import {
  analyzeVModelGraph,
  computeIso14971Fmea,
  evaluateBatchRelease,
  parseGxpMetadata,
} from '../src/engine/fmea_vmodel.js';
import {
  adfToPlainText,
  extractConfluencePageId,
  stripConfluenceHtml,
  validateJiraIssueKey,
  validateJiraProjectKey,
} from '../src/lib/sanitize.js';

test('computeIso14971Fmea classifies UNACCEPTABLE, ALARP, and ACCEPTABLE zones accurately', () => {
  const unacc = computeIso14971Fmea({ severity: 5, occurrencePre: 4, occurrencePost: 3, detectability: 4 });
  assert.equal(unacc.rpnPre, 80);
  assert.equal(unacc.rpnPost, 60);
  assert.equal(unacc.zone, 'UNACCEPTABLE');

  const alarp = computeIso14971Fmea({ severity: 5, occurrencePre: 4, occurrencePost: 2, detectability: 2 });
  assert.equal(alarp.rpnPost, 20);
  assert.equal(alarp.zone, 'ALARP');

  const ok = computeIso14971Fmea({ severity: 2, occurrencePre: 3, occurrencePost: 1, detectability: 2 });
  assert.equal(ok.rpnPre, 12);
  assert.equal(ok.rpnPost, 4);
  assert.equal(ok.zone, 'ACCEPTABLE');
});

test('parseGxpMetadata extracts Device Class, Lot ID, FMEA S/O/D, and IQ/OQ/PQ from Jira + Confluence', () => {
  const meta = parseGxpMetadata(
    'Device Class: Class II | Lot ID: LOT-PUMP-2026Q4 | Severity (S): 5 | Pre-Mitigation Occurrence (O_pre): 4 | Residual Occurrence (O_post): 2 | Detectability (D): 3 | IQ: PASS | OQ: PASS | PQ: PENDING | ISO 14971',
    [{ title: 'SOP-DHF-104 Design Spec', text: 'ALARP Justification: Residual Risk Accepted' }]
  );
  assert.equal(meta.deviceClass, 'Class II');
  assert.equal(meta.lotId, 'LOT-PUMP-2026Q4');
  assert.equal(meta.sopRef, 'SOP-DHF-104');
  assert.equal(meta.severity, 5);
  assert.equal(meta.occurrencePre, 4);
  assert.equal(meta.occurrencePost, 2);
  assert.equal(meta.detectability, 3);
  assert.equal(meta.verification.oq, 'PASS');
  assert.equal(meta.verification.pq, 'PENDING');
  assert.equal(meta.hasAlarpJustification, true);
  assert.equal(meta.has510kOrIsoRef, true);
});

test('analyzeVModelGraph traverses multi-hop BFS blast radius and detects Open CAPA Hold', () => {
  const graph = analyzeVModelGraph({
    rootId: 'MED-2',
    nodes: [
      { id: 'MED-2', kind: 'DESIGN_INPUT', title: 'Pump Lot Release', status: 'In Progress' },
      { id: 'CONF-1001', kind: 'CONFLUENCE_SPEC', title: 'SOP-DHF-104 Spec', status: 'v3', updatedAt: '2026-12-10T10:00:00Z' },
      { id: 'MED-3', kind: 'VERIFICATION', title: 'OQ/PQ Flow Test', status: 'Done', completedAt: '2026-12-11T12:00:00Z' },
      { id: 'MED-1', kind: 'CAPA', title: 'CAPA-402 Sensor Drift', status: 'Open' },
    ],
    edges: [
      { from: 'MED-2', to: 'CONF-1001', relation: 'DESIGN_SPEC' },
      { from: 'MED-2', to: 'MED-3', relation: 'VERIFIED_BY' },
      { from: 'MED-3', to: 'MED-1', relation: 'IMPACTED_BY' },
    ],
  });

  assert.equal(graph.reachableCount, 4);
  assert.equal(graph.maxHopDepth, 2);
  assert.equal(graph.openCapaCount, 1);
  assert.equal(graph.staleDriftAlerts.length, 0);
  assert.equal(graph.orphanedDesignInput, false);
});

test('analyzeVModelGraph detects Stale Validation Drift when Confluence Spec is edited after PQ passed', () => {
  const graph = analyzeVModelGraph({
    rootId: 'MED-10',
    nodes: [
      { id: 'MED-10', kind: 'DESIGN_INPUT', title: 'Bolus Limiter', status: 'Open' },
      { id: 'CONF-2002', kind: 'CONFLUENCE_SPEC', title: 'SOP-DHF-202', status: 'v4', updatedAt: '2026-12-14T15:30:00Z' },
      { id: 'MED-11', kind: 'VERIFICATION', title: 'PQ Protocol', status: 'Done', completedAt: '2026-12-14T12:00:00Z' },
    ],
    edges: [
      { from: 'MED-10', to: 'CONF-2002', relation: 'DESIGN_SPEC' },
      { from: 'MED-10', to: 'MED-11', relation: 'VERIFIED_BY' },
    ],
  });

  assert.equal(graph.staleDriftAlerts.length, 1);
  assert.equal(graph.staleDriftAlerts[0].driftMinutes, 210);
});

test('evaluateBatchRelease enforces RELEASE_HOLD on active CAPA and CLEARED_FOR_RELEASE on compliant lot', () => {
  const held = evaluateBatchRelease({
    issueKey: 'MED-2',
    summary: 'Infusion Pump Lot Gate',
    jiraText: 'Class II | LOT-PUMP-2026Q4 | S=5 | O_pre=4 | O_post=2 | D=3 | IQ: PASS | OQ: PASS | PQ: PASS | ISO 14971',
    confluenceSpecs: [{ id: '1001', title: 'SOP-DHF-104', text: '21 CFR Part 11' }],
    graph: analyzeVModelGraph({
      rootId: 'MED-2',
      nodes: [
        { id: 'MED-2', kind: 'DESIGN_INPUT', title: 'Pump Lot' },
        { id: 'CONF-1001', kind: 'CONFLUENCE_SPEC', title: 'SOP-DHF-104', updatedAt: '2026-12-10T00:00:00Z' },
        { id: 'MED-1', kind: 'CAPA', title: 'CAPA-402 Drift', status: 'In Progress' },
      ],
      edges: [
        { from: 'MED-2', to: 'CONF-1001' },
        { from: 'MED-2', to: 'MED-1' },
      ],
    }),
  });
  assert.equal(held.verdict, 'RELEASE_HOLD');
  assert.ok(held.releaseScore <= 44);
  assert.ok(held.hardGates.some((g) => g.startsWith('ACTIVE_CAPA_HOLD')));

  const cleared = evaluateBatchRelease({
    issueKey: 'MED-4',
    summary: 'Sterile Tubing Lot Gate',
    jiraText: 'Class IIa | LOT-TUBE-2026Q4 | S=2 | O_pre=3 | O_post=1 | D=2 | IQ: PASS | OQ: PASS | PQ: PASS | ISO 13485 | Residual Risk Accepted',
    confluenceSpecs: [{ id: '2001', title: 'VAL-PQ-208', text: '21 CFR Part 11' }],
    graph: analyzeVModelGraph({
      rootId: 'MED-4',
      nodes: [
        { id: 'MED-4', kind: 'DESIGN_INPUT', title: 'Tubing Lot' },
        { id: 'CONF-2001', kind: 'CONFLUENCE_SPEC', title: 'VAL-PQ-208', updatedAt: '2026-12-10T00:00:00Z' },
      ],
      edges: [{ from: 'MED-4', to: 'CONF-2001' }],
    }),
  });
  assert.equal(cleared.verdict, 'CLEARED_FOR_RELEASE');
  assert.equal(cleared.releaseScore, 100);
});

test('sanitize helpers prevent JQL injection, clip deep ADF, and parse Confluence URLs', () => {
  assert.equal(validateJiraIssueKey('MED-42'), 'MED-42');
  assert.equal(validateJiraIssueKey('MED-42 OR 1=1'), null);
  assert.equal(validateJiraProjectKey('MED'), 'MED');
  assert.equal(validateJiraProjectKey('MED; DROP'), null);
  assert.equal(extractConfluencePageId('https://site.atlassian.net/wiki/spaces/Q/pages/987654321/Spec'), '987654321');
  assert.equal(extractConfluencePageId('https://evil.example.com/nope'), null);

  let deep = { type: 'text', text: 'bottom' };
  for (let i = 0; i < 35; i++) deep = { type: 'paragraph', content: [deep] };
  assert.equal(typeof adfToPlainText(deep), 'string');
  assert.ok(stripConfluenceHtml('<script>alert(1)</script><p>SOP-104</p>').includes('SOP-104'));
});
