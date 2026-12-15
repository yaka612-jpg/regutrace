import ResolverModule from '@forge/resolver';
import { kvs } from '@forge/kvs';
import {
  appendPart11SignOff,
  getPart11Chain,
  getProjectDhfMatrix,
  inspectConfluenceSpec,
  inspectIssueRelease,
  seedMedTechDhfCohort,
} from './services/regutrace_graph.js';
import { computeIso14971Fmea, verifyPart11HashChain } from './engine/fmea_vmodel.js';

const Resolver = ResolverModule?.default || ResolverModule;
const resolver = new Resolver();

resolver.define('getIssueReleaseAudit', async ({ context }) => {
  const issueKey = context?.extension?.issue?.key;
  if (!issueKey) throw new Error('No Jira issue context detected.');
  return inspectIssueRelease(issueKey);
});

resolver.define('appendPart11SignOff', async ({ context, payload }) => {
  const issueKey = context?.extension?.issue?.key;
  if (!issueKey) throw new Error('No Jira issue context detected.');
  return appendPart11SignOff(issueKey, {
    actorAccountId: context?.accountId || 'atlassian-qa-user',
    actorDisplayName: payload?.actorDisplayName || 'QA Lead Reviewer',
    meaning: payload?.meaning || '21 CFR Part 11 Design Control Review',
  });
});

resolver.define('getProjectDhfMatrix', async ({ context }) => {
  const projectKey = context?.extension?.project?.key;
  if (!projectKey) throw new Error('No Jira project context detected.');
  return getProjectDhfMatrix(projectKey);
});

resolver.define('seedMedTechCohort', async ({ context }) => {
  const projectKey = context?.extension?.project?.key;
  if (!projectKey) throw new Error('No Jira project context detected.');
  return seedMedTechDhfCohort(projectKey);
});

resolver.define('getConfluenceSpecAudit', async ({ context }) => {
  const pageId = context?.extension?.content?.id;
  if (!pageId) throw new Error('No Confluence page context detected.');
  return inspectConfluenceSpec(pageId);
});

export const uiResolver = resolver.getDefinitions();

// Rovo Agent & Atlassian MCP deterministic GET actions
export async function inspectLotReleaseAction(payload) {
  const issueKey = payload?.issueKey || payload?.issue_key;
  if (!issueKey) return { error: 'Provide a Jira issueKey such as MED-2.' };
  const audit = await inspectIssueRelease(issueKey);
  return {
    issueKey: audit.issueKey,
    lotId: audit.metadata.lotId,
    deviceClass: audit.metadata.deviceClass,
    releaseScore: audit.releaseScore,
    verdict: audit.verdict,
    fmea: audit.fmea,
    hardGates: audit.hardGates,
    openCapas: audit.vmodel.openCapas.map((c) => `${c.id}: ${c.title} (${c.status})`),
    confluenceSpecs: audit.confluenceSpecs,
    part11ChainStatus: audit.part11Audit,
    teamworkGraphSource: audit.teamworkGraph.source,
  };
}

export async function computeFmeaRpnAction(payload) {
  return computeIso14971Fmea({
    severity: payload?.severity ?? 4,
    occurrencePre: payload?.occurrencePre ?? 4,
    occurrencePost: payload?.occurrencePost ?? 2,
    detectability: payload?.detectability ?? 3,
  });
}

export async function traceDhfBlastRadiusAction(payload) {
  if (payload?.pageId) {
    return inspectConfluenceSpec(payload.pageId);
  }
  if (payload?.issueKey) {
    const audit = await inspectIssueRelease(payload.issueKey);
    return {
      rootId: audit.issueKey,
      teamworkGraphSource: audit.teamworkGraph.source,
      vmodel: audit.vmodel,
    };
  }
  return { error: 'Provide either issueKey (Jira) or pageId (Confluence).' };
}

export async function verifyPart11ChainAction(payload) {
  const issueKey = payload?.issueKey || payload?.issue_key;
  if (!issueKey) return { error: 'Provide a Jira issueKey to verify its 21 CFR Part 11 SHA-256 chain.' };
  const chain = await getPart11Chain(issueKey);
  return {
    issueKey,
    verification: verifyPart11HashChain(chain),
    latestEntry: chain.length > 0 ? chain[chain.length - 1] : null,
  };
}

// Proactive Drift Trigger (ignoreSelf: true prevents loops)
export async function onGxpChangeEvent(event) {
  try {
    if (event?.content?.id) {
      await kvs.set(`drift:page:${event.content.id}`, {
        pageId: String(event.content.id),
        lastModifiedIso: new Date().toISOString(),
        eventType: event.eventType || 'avi:confluence:updated:page',
      });
    } else if (event?.issue?.key) {
      await kvs.set(`snapshot:issue:${event.issue.key}`, {
        issueKey: event.issue.key,
        lastCheckedIso: new Date().toISOString(),
      });
    }
  } catch {
    // Non-fatal background snapshot
  }
}
