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
      .catch((err) => setError(err?.message || 'Load failed.'));
  }, []);

  if (error) return <SectionMessage appearance="error" title="GxP Error"><Text>{`• ${error}`}</Text></SectionMessage>;
  if (!data) return <Inline space="space.100"><Spinner size="small" /><Text>Scanning Teamwork Graph...</Text></Inline>;

  return (
    <Stack space="space.150">
      <Inline spread="space-between" alignBlock="center">
        <Heading as="h3">ReguTrace GxP Control</Heading>
        <Lozenge appearance={verdictAppearance(data.gxpStatus)}>{data.gxpStatus}</Lozenge>
      </Inline>
      <Text>{`• Spec: ${data.page.title} (v${data.page.versionNumber})`}</Text>
      <Inline space="space.100">
        <Badge appearance="primary">{`${data.linkedIssues.length} Jira Nodes`}</Badge>
        <Badge appearance={data.vmodel.openCapaCount > 0 ? 'removed' : 'added'}>{`${data.vmodel.openCapaCount} CAPA Holds`}</Badge>
        <Badge appearance={data.vmodel.staleDriftAlerts.length > 0 ? 'important' : 'added'}>{`${data.vmodel.staleDriftAlerts.length} Drift`}</Badge>
      </Inline>

      {data.vmodel.staleDriftAlerts.length > 0 && (
        <SectionMessage appearance="warning" title="Validation Drift">
          {data.vmodel.staleDriftAlerts.map((a, idx) => (
            <Text key={idx}>{`• ${a.reason}`}</Text>
          ))}
        </SectionMessage>
      )}

      <Stack space="space.050">
        <Heading as="h4">Linked Jira Traceability</Heading>
        {data.linkedIssues.length === 0 ? (
          <Text>{`• No Jira tickets reference page ${data.page.id}`}</Text>
        ) : (
          data.linkedIssues.map((item) => (
            <Inline key={item.key} space="space.100" alignBlock="center">
              <Lozenge appearance={item.kind === 'CAPA' ? 'removed' : 'inprogress'}>{item.kind}</Lozenge>
              <Strong>{item.key}</Strong>
              <Text>{`• ${item.summary}`}</Text>
              <Lozenge>{item.status}</Lozenge>
            </Inline>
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
      .catch((err) => setError(err?.message || 'Audit failed.'));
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
        meaning: audit?.verdict === 'RELEASE_HOLD' ? 'Part 11 QA Hold' : 'Part 11 Lot Release',
      });
      setSignBanner(`Record #${res.entry.index} · SHA-256 ${res.entry.entryHash.slice(0, 16)}... · ${res.verification.length}/${res.verification.length} verified`);
      loadAudit();
    } catch (err) {
      setError(err?.message || 'Sign-off failed.');
    } finally {
      setSigning(false);
    }
  };

  if (error) return <SectionMessage appearance="error" title="Audit Error"><Text>{`• ${error}`}</Text></SectionMessage>;
  if (!audit) return <Inline space="space.100"><Spinner size="small" /><Text>Running ISO 14971 &amp; Graph scan...</Text></Inline>;

  return (
    <Stack space="space.150">
      <Inline spread="space-between" alignBlock="center">
        <Inline space="space.100" alignBlock="center">
          <Heading as="h3">ReguTrace Release Gate</Heading>
          <Lozenge appearance={verdictAppearance(audit.verdict)}>{audit.verdict}</Lozenge>
        </Inline>
        <Badge appearance={audit.releaseScore >= 80 ? 'added' : 'removed'}>{`${audit.releaseScore}/100`}</Badge>
      </Inline>

      <Inline space="space.100">
        <Badge appearance="primary">{audit.metadata.deviceClass}</Badge>
        <Badge appearance="default">{`Lot ${audit.metadata.lotId}`}</Badge>
        <Lozenge appearance={zoneAppearance(audit.fmea.zone)}>{`RPN ${audit.fmea.rpnPre} → ${audit.fmea.rpnPost} (${audit.fmea.zone})`}</Lozenge>
      </Inline>

      <SectionMessage
        appearance={audit.fmea.zone === 'ACCEPTABLE' ? 'confirmation' : audit.fmea.zone === 'ALARP' ? 'warning' : 'error'}
        title="ISO 14971 FMEA"
      >
        <Stack space="space.050">
          <Text>{`• S=${audit.fmea.severity} × O=${audit.fmea.occurrencePre}→${audit.fmea.occurrencePost} × D=${audit.fmea.detectability}`}</Text>
          <Text>{`• Pre-RPN ${audit.fmea.rpnPre} → Residual ${audit.fmea.rpnPost} (-${audit.fmea.riskReductionPct}%)`}</Text>
          {audit.hardGates.map((g, i) => (
            <Text key={i}>{`• Hard Gate: ${g}`}</Text>
          ))}
        </Stack>
      </SectionMessage>

      <Stack space="space.050">
        <Heading as="h4">6-Gate Checks</Heading>
        {audit.checks.map((c) => (
          <Inline key={c.id} space="space.100" alignBlock="center">
            <Lozenge appearance={c.passed ? 'success' : 'removed'}>{c.passed ? 'PASS' : 'BLOCK'}</Lozenge>
            <Strong>{c.label}</Strong>
            <Text>{`• ${c.detail}`}</Text>
          </Inline>
        ))}
      </Stack>

      <Stack space="space.050">
        <Heading as="h4">{`Teamwork Graph (${audit.vmodel.reachableCount} Nodes · Depth ${audit.vmodel.maxHopDepth})`}</Heading>
        {audit.vmodel.reachableNodes.map((n) => (
          <Inline key={n.id} space="space.100" alignBlock="center">
            <Lozenge appearance={n.kind === 'CAPA' ? 'removed' : n.kind === 'CONFLUENCE_SPEC' ? 'new' : 'inprogress'}>
              {`${n.kind} · H${n.hopDepth}`}
            </Lozenge>
            <Strong>{n.id}</Strong>
            <Text>{`• ${n.title}`}</Text>
          </Inline>
        ))}
      </Stack>

      <Stack space="space.100">
        <Inline spread="space-between" alignBlock="center">
          <Heading as="h4">21 CFR Part 11 SHA-256 Chain</Heading>
          <Lozenge appearance={audit.part11Audit.intact ? 'success' : 'removed'}>
            {audit.part11Audit.intact ? `VERIFIED (${audit.part11Audit.length} LINKS)` : 'TAMPERED'}
          </Lozenge>
        </Inline>
        {audit.part11Chain.slice(-3).map((rec) => (
          <Text key={rec.index}>
            {`• #${rec.index} [${rec.verdict}] ${rec.prevHash.slice(0, 8)} → ${rec.entryHash.slice(0, 12)}...`}
          </Text>
        ))}
        <Inline space="space.100">
          <Button appearance="primary" isDisabled={signing} onClick={handlePart11Sign}>
            {signing ? 'Signing...' : 'Append Part 11 Sign-Off'}
          </Button>
          <Button appearance="subtle" onClick={loadAudit}>Re-Verify</Button>
        </Inline>
        {signBanner && (
          <SectionMessage appearance="confirmation" title="Part 11 Committed">
            <Text>{`• ${signBanner}`}</Text>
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
      .catch((err) => setError(err?.message || 'Load failed.'));
  };

  useEffect(() => {
    loadMatrix();
  }, []);

  const handleSeed = async () => {
    setSeeding(true);
    setSeedInfo(null);
    try {
      const res = await invoke('seedMedTechCohort');
      setSeedInfo(`Seeded ${res.createdJiraIssues.length} Jira (${res.createdJiraIssues.join(', ')}) + ${res.createdConfluencePages.length} Confluence specs.`);
      loadMatrix();
    } catch (err) {
      setError(err?.message || 'Seeding failed.');
    } finally {
      setSeeding(false);
    }
  };

  return (
    <Stack space="space.200">
      <Inline spread="space-between" alignBlock="center">
        <Heading as="h2">ReguTrace — MedTech DHF Matrix</Heading>
        <Inline space="space.100">
          <Button appearance="primary" isDisabled={seeding} onClick={handleSeed}>
            {seeding ? 'Seeding...' : 'Seed MedTech Cohort'}
          </Button>
          <Button appearance="subtle" onClick={loadMatrix}>Refresh</Button>
        </Inline>
      </Inline>

      <Text>• FDA 21 CFR Part 11 · ISO 14971 FMEA · Teamwork Graph · 100% Runs on Atlassian</Text>

      {seedInfo && (
        <SectionMessage appearance="confirmation" title="Cohort Seeded">
          <Text>{`• ${seedInfo}`}</Text>
        </SectionMessage>
      )}
      {error && <SectionMessage appearance="error" title="Error"><Text>{`• ${error}`}</Text></SectionMessage>}
      {!matrix ? (
        <Inline space="space.100"><Spinner size="small" /><Text>Loading Matrix...</Text></Inline>
      ) : (
        <Stack space="space.150">
          <Inline space="space.100">
            <Badge appearance="primary">{`${matrix.totalScanned} Lots`}</Badge>
            <Badge appearance="removed">{`${matrix.releaseHolds} Holds`}</Badge>
            <Badge appearance="important">{`${matrix.alarpReview} ALARP`}</Badge>
            <Badge appearance="added">{`${matrix.clearedLots} Cleared`}</Badge>
          </Inline>

          {matrix.rows.length === 0 ? (
            <Text>• Click "Seed MedTech Cohort" to create sample Confluence specs &amp; Jira CAPAs.</Text>
          ) : (
            matrix.rows.map((r) => (
              <Box key={r.issueKey} padding="space.100">
                <Inline spread="space-between" alignBlock="center">
                  <Inline space="space.100" alignBlock="center">
                    <Lozenge appearance={verdictAppearance(r.verdict)}>{r.verdict}</Lozenge>
                    <Strong>{r.issueKey}</Strong>
                    <Text>{`• ${r.lotId} (${r.deviceClass})`}</Text>
                    <Lozenge appearance={zoneAppearance(r.zone)}>{`RPN ${r.rpnPre}→${r.rpnPost}`}</Lozenge>
                    <Text>{`• ${r.openCapaCount} CAPA • ${r.part11Records} Part 11`}</Text>
                  </Inline>
                  <Badge appearance={r.releaseScore >= 80 ? 'added' : 'removed'}>{`${r.releaseScore}/100`}</Badge>
                </Inline>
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
