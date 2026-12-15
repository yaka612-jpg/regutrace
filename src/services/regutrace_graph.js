import api, { route } from '@forge/api';
import { kvs } from '@forge/kvs';
import {
  adfToPlainText,
  extractConfluencePageId,
  stripConfluenceHtml,
  textToAdf,
  validateJiraIssueKey,
  validateJiraProjectKey,
} from '../lib/sanitize.js';
import {
  GENESIS_HASH,
  analyzeVModelGraph,
  buildPart11ChainEntry,
  evaluateBatchRelease,
  verifyPart11HashChain,
} from '../engine/fmea_vmodel.js';

const CHAIN_PREFIX = 'part11:chain:';
const DRIFT_PREFIX = 'drift:page:';

function classifyJiraKind(summary = '', labels = []) {
  const txt = `${summary} ${(labels || []).join(' ')}`.toLowerCase();
  if (/\bcapa\b|deviation|non-?conformance|adverse|incident|drift/.test(txt)) return 'CAPA';
  if (/\boq\b|\bpq\b|\biq\b|verification|validation|protocol|test/.test(txt)) return 'VERIFICATION';
  return 'DESIGN_INPUT';
}

async function fetchConfluencePage(pageId) {
  try {
    const res = await api.asApp().requestConfluence(route`/wiki/api/v2/pages/${pageId}?body-format=storage`, {
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) return null;
    const data = await res.json();
    const html = data?.body?.storage?.value || '';
    return {
      id: String(data.id || pageId),
      title: data.title || `Confluence Page ${pageId}`,
      spaceId: data.spaceId || null,
      versionNumber: data?.version?.number || 1,
      updatedAt: data?.version?.createdAt || data?.createdAt || null,
      url: data?._links?.webui ? `/wiki${data._links.webui}` : null,
      text: stripConfluenceHtml(html),
    };
  } catch {
    return null;
  }
}

async function fetchJiraIssueRaw(issueKey) {
  const safeKey = validateJiraIssueKey(issueKey);
  if (!safeKey) throw new Error(`Invalid Jira issue key: ${issueKey}`);
  const res = await api
    .asApp()
    .requestJira(
      route`/rest/api/3/issue/${safeKey}?fields=summary,description,status,labels,issuelinks,assignee,reporter,updated,resolutiondate,project`,
      { headers: { Accept: 'application/json' } }
    );
  if (!res.ok) {
    throw new Error(`Jira issue ${safeKey} fetch failed (${res.status})`);
  }
  return res.json();
}

async function fetchRemoteConfluencePageIds(issueKey, descriptionText = '') {
  const ids = new Set();
  const inlineMatches = String(descriptionText || '').matchAll(/\/pages\/([0-9]{5,18})/gi);
  for (const m of inlineMatches) ids.add(m[1]);
  const explicitMatches = String(descriptionText || '').matchAll(/\bConfluence\s+Page\s+ID\s*[:=-]\s*([0-9]{5,18})\b/gi);
  for (const m of explicitMatches) ids.add(m[1]);

  try {
    const res = await api.asApp().requestJira(route`/rest/api/3/issue/${issueKey}/remotelink`, {
      headers: { Accept: 'application/json' },
    });
    if (res.ok) {
      const links = await res.json();
      for (const l of Array.isArray(links) ? links : []) {
        const pid = extractConfluencePageId(l?.object?.url || '');
        if (pid) ids.add(pid);
      }
    }
  } catch {
    // Non-fatal fallback
  }
  return Array.from(ids).slice(0, 6);
}

/**
 * Queries Atlassian Teamwork Graph (GraphQL) for cross-product relationships,
 * gracefully augmenting with Jira + Confluence REST graph edges.
 */
async function queryTeamworkGraphNeighbors(jiraKey) {
  const graphSummary = {
    source: 'Teamwork Graph + Cross-Product Fallback',
    graphqlAttempted: false,
    graphqlNodes: 0,
  };
  try {
    graphSummary.graphqlAttempted = true;
    const query = `
      query ReguTraceGraphLookup($q: String!) {
        search {
          search(query: $q, first: 5) {
            edges {
              node {
                __typename
              }
            }
          }
        }
      }
    `;
    const res = await api.asApp().requestGraphql(query, { q: jiraKey });
    if (res && res.ok) {
      const body = await res.json();
      const edges = body?.data?.search?.search?.edges || [];
      graphSummary.graphqlNodes = Array.isArray(edges) ? edges.length : 0;
      if (graphSummary.graphqlNodes > 0) {
        graphSummary.source = 'Atlassian Teamwork Graph (GraphQL + Cross-Product)';
      }
    }
  } catch {
    // Teamwork Graph GraphQL endpoint may require site-level preview; REST cross-product graph still completes V-Model
  }
  return graphSummary;
}

export async function getPart11Chain(issueKey) {
  const safeKey = validateJiraIssueKey(issueKey);
  if (!safeKey) return [];
  try {
    const stored = await kvs.get(`${CHAIN_PREFIX}${safeKey}`);
    return Array.isArray(stored) ? stored : [];
  } catch {
    return [];
  }
}

export async function inspectIssueRelease(issueKey) {
  const safeKey = validateJiraIssueKey(issueKey);
  if (!safeKey) throw new Error(`Invalid issue key: ${issueKey}`);

  const issue = await fetchJiraIssueRaw(safeKey);
  const fields = issue.fields || {};
  const summary = fields.summary || safeKey;
  const descText = adfToPlainText(fields.description);
  const labels = Array.isArray(fields.labels) ? fields.labels : [];
  const statusName = fields.status?.name || 'Open';
  const ownerName = fields.assignee?.displayName || fields.reporter?.displayName || 'QA Owner Unassigned';

  const nodes = [
    {
      id: safeKey,
      kind: classifyJiraKind(summary, labels),
      title: summary,
      status: statusName,
      owner: ownerName,
      updatedAt: fields.updated || null,
      completedAt: fields.resolutiondate || fields.updated || null,
    },
  ];
  const edges = [];

  // 1-hop & 2-hop linked Jira issues (Design Inputs <-> OQ/PQ Verification <-> CAPA)
  const linkedKeys = new Set();
  for (const link of Array.isArray(fields.issuelinks) ? fields.issuelinks : []) {
    const target = link.outwardIssue || link.inwardIssue;
    if (!target || !target.key || target.key === safeKey) continue;
    linkedKeys.add(target.key);
    const tSummary = target.fields?.summary || target.key;
    const tStatus = target.fields?.status?.name || 'Open';
    nodes.push({
      id: target.key,
      kind: classifyJiraKind(tSummary, []),
      title: tSummary,
      status: tStatus,
      updatedAt: null,
      completedAt: null,
    });
    edges.push({
      from: safeKey,
      to: target.key,
      relation: link.type?.outward || link.type?.name || 'TRACES_TO',
    });
  }

  // Enrich linked Jira issues with timestamps & 2-hop links
  const allConfluenceIds = new Set(await fetchRemoteConfluencePageIds(safeKey, descText));
  for (const lKey of Array.from(linkedKeys).slice(0, 6)) {
    try {
      const lIssue = await fetchJiraIssueRaw(lKey);
      const lf = lIssue.fields || {};
      const lText = adfToPlainText(lf.description);
      const existing = nodes.find((n) => n.id === lKey);
      if (existing) {
        existing.kind = classifyJiraKind(lf.summary || lKey, lf.labels || []);
        existing.status = lf.status?.name || existing.status;
        existing.updatedAt = lf.updated || null;
        existing.completedAt = lf.resolutiondate || lf.updated || null;
        existing.owner = lf.assignee?.displayName || lf.reporter?.displayName || 'Unassigned';
      }
      const cIds = await fetchRemoteConfluencePageIds(lKey, lText);
      for (const cid of cIds) {
        allConfluenceIds.add(cid);
        edges.push({ from: lKey, to: `CONF-${cid}`, relation: 'VALIDATES_SPEC' });
      }
      for (const hop2 of Array.isArray(lf.issuelinks) ? lf.issuelinks : []) {
        const t2 = hop2.outwardIssue || hop2.inwardIssue;
        if (!t2 || !t2.key || t2.key === safeKey || t2.key === lKey) continue;
        if (!nodes.some((n) => n.id === t2.key)) {
          nodes.push({
            id: t2.key,
            kind: classifyJiraKind(t2.fields?.summary || t2.key, []),
            title: t2.fields?.summary || t2.key,
            status: t2.fields?.status?.name || 'Open',
            updatedAt: null,
            completedAt: null,
          });
        }
        edges.push({ from: lKey, to: t2.key, relation: hop2.type?.name || 'HOP2_TRACE' });
      }
    } catch {
      // Ignore inaccessible linked ticket
    }
  }

  // Fetch linked Confluence Design Specs / SOPs
  const confluenceSpecs = [];
  for (const pid of Array.from(allConfluenceIds).slice(0, 5)) {
    const page = await fetchConfluencePage(pid);
    if (!page) continue;
    confluenceSpecs.push(page);
    const confNodeId = `CONF-${page.id}`;
    if (!nodes.some((n) => n.id === confNodeId)) {
      nodes.push({
        id: confNodeId,
        kind: 'CONFLUENCE_SPEC',
        title: page.title,
        status: `v${page.versionNumber}`,
        updatedAt: page.updatedAt,
        url: page.url,
      });
    }
    if (!edges.some((e) => (e.from === safeKey && e.to === confNodeId) || (e.to === safeKey && e.from === confNodeId))) {
      edges.push({ from: safeKey, to: confNodeId, relation: 'DESIGN_SPEC' });
    }
  }

  const teamworkGraph = await queryTeamworkGraphNeighbors(safeKey);
  const vmodel = analyzeVModelGraph({ rootId: safeKey, nodes, edges });
  const part11Chain = await getPart11Chain(safeKey);

  const evaluation = evaluateBatchRelease({
    issueKey: safeKey,
    summary,
    jiraText: `${descText}\nLabels: ${labels.join(', ')}`,
    confluenceSpecs,
    graph: vmodel,
    part11Chain,
  });

  return {
    ...evaluation,
    ownerName,
    statusName,
    teamworkGraph,
    confluenceSpecs: confluenceSpecs.map((s) => ({
      id: s.id,
      title: s.title,
      versionNumber: s.versionNumber,
      updatedAt: s.updatedAt,
      url: s.url,
    })),
    part11Chain,
  };
}

export async function appendPart11SignOff(issueKey, { actorAccountId, actorDisplayName, meaning }) {
  const audit = await inspectIssueRelease(issueKey);
  const existingChain = await getPart11Chain(audit.issueKey);
  const prevHash = existingChain.length > 0 ? existingChain[existingChain.length - 1].entryHash : GENESIS_HASH;
  const entry = buildPart11ChainEntry({
    prevHash,
    index: existingChain.length,
    actorAccountId: actorAccountId || 'atlassian-qa-reviewer',
    actorDisplayName: actorDisplayName || 'QA Lead Reviewer',
    timestampIso: new Date().toISOString(),
    targetKey: audit.issueKey,
    lotId: audit.metadata.lotId,
    releaseScore: audit.releaseScore,
    rpnPost: audit.fmea.rpnPost,
    verdict: audit.verdict,
    meaning: meaning || (audit.verdict === 'RELEASE_HOLD' ? 'QA Hold Logged (21 CFR Part 11)' : 'QA Lot Release Sign-Off (21 CFR Part 11)'),
  });

  const updatedChain = [...existingChain, entry];
  await kvs.set(`${CHAIN_PREFIX}${audit.issueKey}`, updatedChain);
  const verification = verifyPart11HashChain(updatedChain);

  // Also append immutable audit reference comment to Jira issue
  const commentLines = [
    `[ReguTrace 21 CFR Part 11 Electronic Record #${entry.index}]`,
    `Lot: ${entry.lotId} | Verdict: ${entry.verdict} | Release Index: ${entry.releaseScore}/100 | ISO 14971 Residual RPN: ${entry.rpnPost} (${audit.fmea.zone})`,
    `Signer: ${entry.actorDisplayName} (${entry.actorAccountId}) | Meaning: ${entry.meaning} | UTC: ${entry.timestampIso}`,
    `PrevHash: ${entry.prevHash.slice(0, 16)}... -> EntryHash: ${entry.entryHash.slice(0, 24)}...`,
    `Chain Integrity: ${verification.intact ? `VERIFIED (${verification.length}/${verification.length} links intact)` : 'TAMPERED'}`,
  ];
  try {
    await api.asApp().requestJira(route`/rest/api/3/issue/${audit.issueKey}/comment`, {
      method: 'POST',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify({ body: textToAdf(commentLines) }),
    });
  } catch {
    // KVS hash chain is still committed even if comment write is restricted
  }

  return {
    entry,
    chain: updatedChain,
    verification,
  };
}

export async function inspectConfluenceSpec(pageId) {
  const safeId = extractConfluencePageId(String(pageId || ''));
  if (!safeId) throw new Error(`Invalid Confluence page ID: ${pageId}`);
  const page = await fetchConfluencePage(safeId);
  if (!page) throw new Error(`Confluence page ${safeId} not found`);

  // Find Jira issues referencing this Confluence page ID or SOP ref
  const sopMatch = page.title.match(/\b((?:SOP|DHF|DMR|VAL)-[A-Z0-9-]{2,20})\b/i);
  const searchTerms = [safeId];
  if (sopMatch && sopMatch[1]) searchTerms.push(sopMatch[1]);

  const linkedIssues = [];
  try {
    const jql = searchTerms.map((t) => `text ~ "${t}"`).join(' OR ') + ' ORDER BY updated DESC';
    const res = await api.asApp().requestJira(route`/rest/api/3/search/jql`, {
      method: 'POST',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify({
        jql,
        maxResults: 12,
        fields: ['summary', 'status', 'labels', 'updated', 'resolutiondate'],
      }),
    });
    if (res.ok) {
      const data = await res.json();
      for (const item of data.issues || []) {
        linkedIssues.push({
          key: item.key,
          summary: item.fields?.summary || item.key,
          kind: classifyJiraKind(item.fields?.summary || '', item.fields?.labels || []),
          status: item.fields?.status?.name || 'Open',
          updatedAt: item.fields?.updated || null,
          completedAt: item.fields?.resolutiondate || item.fields?.updated || null,
        });
      }
    }
  } catch {
    // Graceful empty list if Jira search unavailable
  }

  const rootId = `CONF-${page.id}`;
  const nodes = [
    {
      id: rootId,
      kind: 'CONFLUENCE_SPEC',
      title: page.title,
      status: `v${page.versionNumber}`,
      updatedAt: page.updatedAt,
    },
    ...linkedIssues.map((i) => ({
      id: i.key,
      kind: i.kind,
      title: i.summary,
      status: i.status,
      updatedAt: i.updatedAt,
      completedAt: i.completedAt,
    })),
  ];
  const edges = linkedIssues.map((i) => ({
    from: rootId,
    to: i.key,
    relation: i.kind === 'CAPA' ? 'IMPACTED_BY_CAPA' : 'GOVERNS_DESIGN_CONTROL',
  }));

  const vmodel = analyzeVModelGraph({ rootId, nodes, edges });
  const driftSnapshot = await kvs.get(`${DRIFT_PREFIX}${safeId}`).catch(() => null);

  return {
    page: {
      id: page.id,
      title: page.title,
      versionNumber: page.versionNumber,
      updatedAt: page.updatedAt,
    },
    linkedIssues,
    vmodel,
    driftSnapshot,
    gxpStatus:
      vmodel.openCapaCount > 0
        ? 'CAPA_RELEASE_HOLD'
        : vmodel.staleDriftAlerts.length > 0
          ? 'STALE_VALIDATION_DRIFT'
          : linkedIssues.length > 0
            ? 'CONTROLLED_EFFECTIVE'
            : 'UNLINKED_DRAFT_SPEC',
  };
}

export async function getProjectDhfMatrix(projectKey) {
  const safeProj = validateJiraProjectKey(projectKey);
  if (!safeProj) throw new Error(`Invalid project key: ${projectKey}`);

  const res = await api.asApp().requestJira(route`/rest/api/3/search/jql`, {
    method: 'POST',
    headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
    body: JSON.stringify({
      jql: `project = "${safeProj}" ORDER BY created DESC`,
      maxResults: 30,
      fields: ['summary', 'status', 'labels'],
    }),
  });
  if (!res.ok) throw new Error(`Project search failed (${res.status})`);
  const data = await res.json();
  // Only GxP / MedTech design-control items belong in this matrix (skip unrelated tickets
  // from other apps or workflows that happen to live in the same Jira project).
  const GXP_SIGNAL = /(\bLOT-|\bDHF\b|\bCAPA\b|\bSOP-|\bVAL-|design (input|control)|ISO\s*(13485|14971)|21\s*CFR)/i;
  const issues = (data.issues || []).filter((it) => {
    const labels = (it.fields?.labels || []).map((l) => String(l).toLowerCase());
    return labels.includes('regutrace') || GXP_SIGNAL.test(it.fields?.summary || '');
  });

  const rows = [];
  for (const item of issues.slice(0, 8)) {
    try {
      const audit = await inspectIssueRelease(item.key);
      rows.push({
        issueKey: audit.issueKey,
        summary: audit.summary,
        lotId: audit.metadata.lotId,
        deviceClass: audit.metadata.deviceClass,
        rpnPre: audit.fmea.rpnPre,
        rpnPost: audit.fmea.rpnPost,
        zone: audit.fmea.zone,
        releaseScore: audit.releaseScore,
        verdict: audit.verdict,
        openCapaCount: audit.vmodel.openCapaCount,
        confluenceSpecCount: audit.vmodel.confluenceSpecCount,
        staleDriftCount: audit.vmodel.staleDriftAlerts.length,
        part11Records: audit.part11Chain.length,
      });
    } catch {
      // Skip individual failed item
    }
  }

  rows.sort((a, b) => a.releaseScore - b.releaseScore);

  return {
    projectKey: safeProj,
    totalScanned: rows.length,
    releaseHolds: rows.filter((r) => r.verdict === 'RELEASE_HOLD').length,
    alarpReview: rows.filter((r) => r.verdict === 'QA_REVIEW_ALARP').length,
    clearedLots: rows.filter((r) => r.verdict === 'CLEARED_FOR_RELEASE').length,
    rows,
  };
}

async function getFirstConfluenceSpaceId() {
  const res = await api.asApp().requestConfluence(route`/wiki/api/v2/spaces?limit=5`, {
    headers: { Accept: 'application/json' },
  });
  if (!res.ok) return null;
  const data = await res.json();
  const list = data?.results || [];
  return list[0]?.id || null;
}

async function createConfluenceSpecPage(spaceId, title, htmlBody) {
  const res = await api.asApp().requestConfluence(route`/wiki/api/v2/pages`, {
    method: 'POST',
    headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
    body: JSON.stringify({
      spaceId,
      status: 'current',
      title,
      body: { representation: 'storage', value: htmlBody },
    }),
  });
  if (!res.ok) return null;
  const page = await res.json();
  return { id: String(page.id), title: page.title };
}

async function createJiraTicket(projectKey, summary, lines, labels = []) {
  const metaRes = await api.asApp().requestJira(route`/rest/api/3/project/${projectKey}`, {
    headers: { Accept: 'application/json' },
  });
  let issueTypeName = 'Task';
  if (metaRes.ok) {
    const proj = await metaRes.json();
    const types = proj.issueTypes || [];
    const preferred = types.find((t) => !t.subtask && /^(Task|Story|Bug)$/i.test(t.name)) || types.find((t) => !t.subtask);
    if (preferred) issueTypeName = preferred.name;
  }

  const res = await api.asApp().requestJira(route`/rest/api/3/issue`, {
    method: 'POST',
    headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
    body: JSON.stringify({
      fields: {
        project: { key: projectKey },
        summary,
        issuetype: { name: issueTypeName },
        labels,
        description: textToAdf(lines),
      },
    }),
  });
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Failed creating Jira ticket: ${res.status} ${errText.slice(0, 200)}`);
  }
  const created = await res.json();
  return created.key;
}

async function linkJiraIssues(inwardKey, outwardKey) {
  try {
    await api.asApp().requestJira(route`/rest/api/3/issueLink`, {
      method: 'POST',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify({
        type: { name: 'Relates' },
        inwardIssue: { key: inwardKey },
        outwardIssue: { key: outwardKey },
      }),
    });
  } catch {
    // Non-fatal if custom link type differs
  }
}

/**
 * 1-Click Judge Seeder: Creates 2 live Confluence MedTech GxP Spec pages
 * and 4 linked Jira Design Input / OQ-PQ / CAPA tickets.
 */
export async function seedMedTechDhfCohort(projectKey) {
  const safeProj = validateJiraProjectKey(projectKey);
  if (!safeProj) throw new Error(`Invalid project key: ${projectKey}`);

  const spaceId = await getFirstConfluenceSpaceId();
  const stamp = new Date().toISOString().slice(11, 19).replace(/:/g, '');
  let specPage = null;
  let valPage = null;

  if (spaceId) {
    specPage = await createConfluenceSpecPage(
      spaceId,
      `SOP-DHF-104: Smart Infusion Pump v3.2 Design Spec (${stamp})`,
      `<p><strong>Document Control:</strong> SOP-DHF-104 | Standard: FDA 21 CFR 820.30, ISO 13485, ISO 14971, IEC 62304</p>
       <p><strong>Device Class:</strong> Class II Infusion Pump | <strong>Lot:</strong> LOT-PUMP-2026Q4</p>
       <p><strong>Hazard:</strong> Occlusion pressure sensor thermal drift exceeding +/- 4% flow tolerance.</p>
       <p><strong>ISO 14971 FMEA:</strong> Severity (S): 5 | Pre-Mitigation Occurrence (O_pre): 3 | Residual Occurrence (O_post): 2 | Detectability (D): 2</p>
       <p><strong>Verification Targets:</strong> IQ: PASS | OQ: PASS | PQ: PASS</p>`
    );
    valPage = await createConfluenceSpecPage(
      spaceId,
      `VAL-PQ-208: Sterile Tubing Biocompatibility OQ/PQ Protocol (${stamp})`,
      `<p><strong>Document Control:</strong> VAL-PQ-208 | Standard: ISO 10993, ISO 13485, 21 CFR Part 11</p>
       <p><strong>Device Class:</strong> Class IIa Sterile Tubing Set | <strong>Lot:</strong> LOT-TUBE-2026Q4</p>
       <p><strong>ISO 14971 FMEA:</strong> Severity (S): 2 | Pre-Mitigation Occurrence (O_pre): 3 | Residual Occurrence (O_post): 1 | Detectability (D): 2</p>
       <p><strong>Verification Results:</strong> IQ: PASS | OQ: PASS | PQ: PASS | Residual Risk Accepted</p>`
    );
  }

  const specRefLine = specPage ? `Confluence Page ID: ${specPage.id} (SOP-DHF-104)` : 'SOP-DHF-104';
  const valRefLine = valPage ? `Confluence Page ID: ${valPage.id} (VAL-PQ-208)` : 'VAL-PQ-208';

  // 1. Open Critical CAPA
  const capaKey = await createJiraTicket(
    safeProj,
    `CAPA-402: Infusion Pump Pressure Sensor Thermal Drift Deviation (${stamp})`,
    [
      'Non-Conformance / Field CAPA Deviation under FDA 21 CFR 820.100 & ISO 13485.',
      'Device Class: Class II | Lot ID: LOT-PUMP-2026Q4',
      'Root Cause Investigation ongoing for +6.2% occlusion alarm threshold drift at 40C.',
      specRefLine,
    ],
    ['regutrace', 'capa', 'medtech']
  );

  // 2. High-Risk Lot Release Gate (blocked by linked CAPA + ALARP Severity 5)
  const holdLotKey = await createJiraTicket(
    safeProj,
    `DHF Lot Release Gate: Smart Infusion Pump v3.2 — LOT-PUMP-2026Q4 (${stamp})`,
    [
      'FDA 21 CFR 820.30 Design History File & 21 CFR Part 11 Lot Release Gate.',
      'Device Class: Class II | Lot ID: LOT-PUMP-2026Q4',
      'ISO 14971 FMEA: Severity (S): 5 | Pre-Mitigation Occurrence (O_pre): 4 | Residual Occurrence (O_post): 2 | Detectability (D): 3',
      'Verification Protocols: IQ: PASS | OQ: PASS | PQ: PASS',
      'Standard: ISO 14971, IEC 62304, 21 CFR Part 11',
      specRefLine,
    ],
    ['regutrace', 'lot-release', 'medtech']
  );

  // 3. ALARP Review Lot (missing Benefit-Risk Justification)
  const alarpKey = await createJiraTicket(
    safeProj,
    `DHF Design Input: Pediatric Bolus Rate Limiter — LOT-BOLUS-2026Q4 (${stamp})`,
    [
      'Device Class: Class II | Lot ID: LOT-BOLUS-2026Q4',
      'ISO 14971 FMEA: Severity (S): 4 | Pre-Mitigation Occurrence (O_pre): 3 | Residual Occurrence (O_post): 2 | Detectability (D): 3',
      'Verification Protocols: IQ: PASS | OQ: PASS | PQ: PENDING',
      'Standard: ISO 13485, ISO 14971',
      specRefLine,
    ],
    ['regutrace', 'design-input', 'medtech']
  );

  // 4. Healthy Cleared Lot (100/100)
  const clearedKey = await createJiraTicket(
    safeProj,
    `DHF Lot Release Gate: Sterile Tubing Set — LOT-TUBE-2026Q4 (${stamp})`,
    [
      'FDA 21 CFR 820 & ISO 13485 Cleared Batch Release.',
      'Device Class: Class IIa | Lot ID: LOT-TUBE-2026Q4',
      'ISO 14971 FMEA: Severity (S): 2 | Pre-Mitigation Occurrence (O_pre): 3 | Residual Occurrence (O_post): 1 | Detectability (D): 2',
      'Verification Protocols: IQ: PASS | OQ: PASS | PQ: PASS',
      'ALARP Justification: Residual Risk Accepted by Clinical QA Board.',
      'Standard: ISO 14971, ISO 13485, 21 CFR Part 11',
      valRefLine,
    ],
    ['regutrace', 'lot-release', 'cleared']
  );

  await linkJiraIssues(holdLotKey, capaKey);

  return {
    createdConfluencePages: [specPage, valPage].filter(Boolean),
    createdJiraIssues: [capaKey, holdLotKey, alarpKey, clearedKey],
    primaryDemoIssue: holdLotKey,
    primaryConfluencePage: specPage,
  };
}
