import React, { useEffect, useState } from 'react';
import ForgeReconciler, {
  Badge,
  Box,
  Button,
  Heading,
  Inline,
  Lozenge,
  SectionMessage,
  Spinner,
  Stack,
  Strong,
  Text,
  useProductContext,
} from '@forge/react';
import { invoke } from '@forge/bridge';

function verdictAppearance(verdict) {
  if (verdict === 'CLEARED_FOR_RELEASE' || verdict === 'CONTROLLED_EFFECTIVE') return 'success';
  if (verdict === 'QA_REVIEW_ALARP' || verdict === 'STALE_VALIDATION_DRIFT') return 'moved';
  return 'removed';
}

function zoneAppearance(zone) {
  if (zone === 'ACCEPTABLE') return 'success';
  if (zone === 'ALARP') return 'moved';
  return 'removed';
}

function ConfluenceBylineView() {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    invoke('getConfluenceSpecAudit')
      .then(setData)
      .catch((err) => setError(err?.message || 'Failed loading Confluence GxP traceability.'));
  }, []);

  if (error) return <SectionMessage appearance="error" title="ReguTrace GxP Error"><Text>{error}</Text></SectionMessage>;
  if (!data) return <Inline space="space.100"><Spinner size="small" /><Text>Scanning Teamwork Graph for linked Jira DHF & CAPA nodes...</Text></Inline>;

  return (
    <Stack space="space.200">
      <Inline spread="space-between" alignBlock="center">
        <Heading as="h3">ReguTrace GxP Document Control</Heading>
        <Lozenge appearance={verdictAppearance(data.gxpStatus)}>{data.gxpStatus}</Lozenge>
      </Inline>
      <Text>
        <Strong>Controlled Spec:</Strong> {data.page.title} (v{data.page.versionNumber})
      </Text>
      <Inline space="space.150">
        <Badge appearance="primary">{data.linkedIssues.length} Linked Jira Nodes</Badge>
        <Badge appearance={data.vmodel.openCapaCount > 0 ? 'removed' : 'added'}>
          {data.vmodel.openCapaCount} Open CAPA Holds
        </Badge>
        <Badge appearance={data.vmodel.staleDriftAlerts.length > 0 ? 'important' : 'added'}>
          {data.vmodel.staleDriftAlerts.length} Stale Validation Drifts
        </Badge>
      </Inline>

      {data.vmodel.staleDriftAlerts.length > 0 && (
        <SectionMessage appearance="warning" title="Stale Validation Drift Detected">
          {data.vmodel.staleDriftAlerts.map((a, idx) => (
            <Text key={idx}>{a.reason}</Text>
          ))}
        </SectionMessage>
      )}

      <Stack space="space.100">
        <Heading as="h4">V-Model Downstream Jira Traceability</Heading>
        {data.linkedIssues.length === 0 ? (
          <Text>No Jira Design Inputs or CAPA tickets reference this Confluence page ID ({data.page.id}) yet.</Text>
        ) : (
          data.linkedIssues.map((item) => (
            <Box key={item.key} padding="space.100">
              <Inline space="space.100" alignBlock="center">
                <Lozenge appearance={item.kind === 'CAPA' ? 'removed' : 'inprogress'}>{item.kind}</Lozenge>
                <Strong>{item.key}</Strong>
                <Text>{item.summary}</Text>
                <Lozenge>{item.status}</Lozenge>
              </Inline>
            </Box>
          ))
        )}
      </Stack>
    </Stack>
  );
}

function FmeaPart11IssueView() {
  const [audit, setAudit] = useState(null);
  const [error, setError] = useState(null);
  const [signing, setSigning] = useState(false);
  const [signBanner, setSignBanner] = useState(null);

  const loadAudit = () => {
    setError(null);
    invoke('getIssueReleaseAudit')
      .then(setAudit)
      .catch((err) => setError(err?.message || 'Failed loading ISO 14971 audit.'));
  };

  useEffect(() => {
    loadAudit();
  }, []);

  const handlePart11Sign = async () => {
    setSigning(true);
    setSignBanner(null);
    try {
      const res = await invoke('appendPart11SignOff', {
        actorDisplayName: 'QA Lead Reviewer',
        meaning: audit?.verdict === 'RELEASE_HOLD' ? '21 CFR Part 11 QA Hold Attestation' : '21 CFR Part 11 Lot Release Approval',
      });
      setSignBanner(
        `Appended Record #${res.entry.index} (SHA-256: ${res.entry.entryHash.slice(0, 18)}...) — ${res.verification.reason}`
      );
      loadAudit();
    } catch (err) {
      setError(err?.message || 'Part 11 sign-off failed.');
    } finally {
      setSigning(false);
    }
  };

  if (error) return <SectionMessage appearance="error" title="ReguTrace Audit Error"><Text>{error}</Text></SectionMessage>;
  if (!audit) return <Inline space="space.100"><Spinner size="small" /><Text>Running ISO 14971 FMEA & Teamwork Graph V-Model scan...</Text></Inline>;

  return (
    <Stack space="space.200">
      <Inline spread="space-between" alignBlock="center">
        <Inline space="space.100" alignBlock="center">
          <Heading as="h3">ReguTrace GxP Release Gate</Heading>
          <Lozenge appearance={verdictAppearance(audit.verdict)}>{audit.verdict}</Lozenge>
        </Inline>
        <Badge appearance={audit.releaseScore >= 80 ? 'added' : 'removed'}>
          {audit.releaseScore} / 100
        </Badge>
      </Inline>

      <Text>
        <Strong>Device:</Strong> {audit.metadata.deviceClass} · <Strong>Lot:</Strong> {audit.metadata.lotId} ·{' '}
        <Strong>Graph Source:</Strong> {audit.teamworkGraph.source}
      </Text>

      <SectionMessage
        appearance={audit.fmea.zone === 'ACCEPTABLE' ? 'confirmation' : audit.fmea.zone === 'ALARP' ? 'warning' : 'error'}
        title={`ISO 14971 FMEA Matrix — Residual RPN ${audit.fmea.rpnPost} (${audit.fmea.zone})`}
      >
        <Text>
          Severity (S)={audit.fmea.severity} × Pre-Occurrence={audit.fmea.occurrencePre} × Detectability={audit.fmea.detectability} →{' '}
          <Strong>Pre-RPN {audit.fmea.rpnPre}</Strong> reduced to <Strong>Residual RPN {audit.fmea.rpnPost}</Strong> (-{audit.fmea.riskReductionPct}%).
        </Text>
      </SectionMessage>

      {audit.hardGates.length > 0 && (
        <SectionMessage appearance="error" title="Active Regulatory Hard Gates">
          {audit.hardGates.map((g, i) => (
            <Text key={i}>• {g}</Text>
          ))}
        </SectionMessage>
      )}

      <Stack space="space.100">
        <Heading as="h4">6-Gate Design Control & Teamwork Graph Checks</Heading>
        {audit.checks.map((c) => (
          <Inline key={c.id} space="space.100" alignBlock="center">
            <Lozenge appearance={c.passed ? 'success' : 'removed'}>{c.passed ? 'PASS' : 'BLOCK'}</Lozenge>
            <Strong>{c.label}:</Strong>
            <Text>{c.detail}</Text>
          </Inline>
        ))}
      </Stack>

      <Stack space="space.100">
        <Heading as="h4">
          V-Model Teamwork Graph Blast Radius ({audit.vmodel.reachableCount} Nodes · Depth {audit.vmodel.maxHopDepth})
        </Heading>
        {audit.vmodel.reachableNodes.map((n) => (
          <Inline key={n.id} space="space.100" alignBlock="center">
            <Lozenge appearance={n.kind === 'CAPA' ? 'removed' : n.kind === 'CONFLUENCE_SPEC' ? 'new' : 'inprogress'}>
              {n.kind} (Hop {n.hopDepth})
            </Lozenge>
            <Strong>{n.id}</Strong>
            <Text>{n.title}</Text>
          </Inline>
        ))}
      </Stack>

      <Stack space="space.100">
        <Inline spread="space-between" alignBlock="center">
          <Heading as="h4">21 CFR Part 11 Tamper-Evident SHA-256 Audit Chain</Heading>
          <Lozenge appearance={audit.part11Audit.intact ? 'success' : 'removed'}>
            {audit.part11Audit.intact ? `VERIFIED (${audit.part11Audit.length} LINKS)` : 'TAMPERED'}
          </Lozenge>
        </Inline>
        <Text>{audit.part11Audit.reason}</Text>
        {audit.part11Chain.slice(-3).map((rec) => (
          <Text key={rec.index}>
            #{rec.index} [{rec.verdict}] {rec.meaning} · Prev {rec.prevHash.slice(0, 8)} → Hash {rec.entryHash.slice(0, 14)}... ({rec.timestampIso})
          </Text>
        ))}
        <Inline space="space.100">
          <Button appearance="primary" isDisabled={signing} onClick={handlePart11Sign}>
            {signing ? 'Appending SHA-256 Record...' : 'Append 21 CFR Part 11 Hash-Chained Sign-Off'}
          </Button>
          <Button appearance="subtle" onClick={loadAudit}>
            Re-Verify Chain
          </Button>
        </Inline>
        {signBanner && (
          <SectionMessage appearance="confirmation" title="21 CFR Part 11 Record Committed">
            <Text>{signBanner}</Text>
          </SectionMessage>
        )}
      </Stack>
    </Stack>
  );
}

function DhfMatrixProjectView() {
  const [matrix, setMatrix] = useState(null);
  const [error, setError] = useState(null);
  const [seeding, setSeeding] = useState(false);
  const [seedInfo, setSeedInfo] = useState(null);

  const loadMatrix = () => {
    setError(null);
    invoke('getProjectDhfMatrix')
      .then(setMatrix)
      .catch((err) => setError(err?.message || 'Failed loading DHF Traceability Matrix.'));
  };

  useEffect(() => {
    loadMatrix();
  }, []);

  const handleSeed = async () => {
    setSeeding(true);
    setSeedInfo(null);
    try {
      const res = await invoke('seedMedTechCohort');
      const pagesTxt = (res.createdConfluencePages || []).map((p) => `${p.title} (ID ${p.id})`).join(' | ');
      setSeedInfo(
        `Seeded ${res.createdJiraIssues.length} Jira tickets (${res.createdJiraIssues.join(', ')}) + ${res.createdConfluencePages.length} Confluence GxP Specs (${pagesTxt}).`
      );
      loadMatrix();
    } catch (err) {
      setError(err?.message || 'Seeding MedTech cohort failed.');
    } finally {
      setSeeding(false);
    }
  };

  return (
    <Stack space="space.250">
      <Inline spread="space-between" alignBlock="center">
        <Stack space="space.050">
          <Heading as="h2">ReguTrace — MedTech DHF V-Model & Lot Release Matrix</Heading>
          <Text>
            FDA 21 CFR 820 / Part 11 & ISO 14971 deterministic traceability across Jira, Confluence & Atlassian Teamwork Graph (100% Runs on Atlassian).
          </Text>
        </Stack>
        <Inline space="space.100">
          <Button appearance="primary" isDisabled={seeding} onClick={handleSeed}>
            {seeding ? 'Seeding Confluence + Jira DHF...' : 'Seed MedTech DHF & CAPA Cohort (1-Click Judge Setup)'}
          </Button>
          <Button appearance="subtle" onClick={loadMatrix}>
            Refresh
          </Button>
        </Inline>
      </Inline>

      {seedInfo && (
        <SectionMessage appearance="confirmation" title="MedTech DHF Cohort Seeded Across Confluence & Jira">
          <Text>{seedInfo}</Text>
        </SectionMessage>
      )}
      {error && <SectionMessage appearance="error" title="Error"><Text>{error}</Text></SectionMessage>}
      {!matrix ? (
        <Inline space="space.100"><Spinner size="small" /><Text>Building cross-product V-Model Traceability Matrix...</Text></Inline>
      ) : (
        <Stack space="space.200">
          <Inline space="space.150">
            <Badge appearance="primary">{matrix.totalScanned} Lots / Controls Scanned</Badge>
            <Badge appearance="removed">{matrix.releaseHolds} Active Release Holds</Badge>
            <Badge appearance="important">{matrix.alarpReview} ALARP QA Reviews</Badge>
            <Badge appearance="added">{matrix.clearedLots} Cleared for Release</Badge>
          </Inline>

          {matrix.rows.length === 0 ? (
            <SectionMessage appearance="information" title="No MedTech DHF Tickets Found Yet">
              <Text>Click "Seed MedTech DHF & CAPA Cohort" above to create 2 Confluence GxP Design Specs and 4 linked Jira Lot Release / CAPA tickets.</Text>
            </SectionMessage>
          ) : (
            matrix.rows.map((r) => (
              <Box key={r.issueKey} padding="space.150">
                <Stack space="space.050">
                  <Inline spread="space-between" alignBlock="center">
                    <Inline space="space.100" alignBlock="center">
                      <Lozenge appearance={verdictAppearance(r.verdict)}>{r.verdict}</Lozenge>
                      <Strong>{r.issueKey}</Strong>
                      <Text>{r.summary}</Text>
                    </Inline>
                    <Badge appearance={r.releaseScore >= 80 ? 'added' : 'removed'}>{r.releaseScore}/100</Badge>
                  </Inline>
                  <Inline space="space.150">
                    <Text>Lot: {r.lotId} ({r.deviceClass})</Text>
                    <Lozenge appearance={zoneAppearance(r.zone)}>RPN {r.rpnPre} → {r.rpnPost} ({r.zone})</Lozenge>
                    <Text>Confluence Specs: {r.confluenceSpecCount} · Open CAPAs: {r.openCapaCount} · Part 11 Records: {r.part11Records}</Text>
                  </Inline>
                </Stack>
              </Box>
            ))
          )}
        </Stack>
      )}
    </Stack>
  );
}

function App() {
  const context = useProductContext();
  if (!context) return <Spinner size="small" />;
  const extType = context?.extension?.type || '';
  if (extType === 'confluence:contentBylineItem') return <ConfluenceBylineView />;
  if (extType === 'jira:projectPage') return <DhfMatrixProjectView />;
  return <FmeaPart11IssueView />;
}

ForgeReconciler.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
