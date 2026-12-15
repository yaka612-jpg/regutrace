import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const manifest = fs.readFileSync(path.join(root, 'manifest.yml'), 'utf8');
const indexSrc = fs.readFileSync(path.join(root, 'src/index.js'), 'utf8');

test('manifest.yml enforces 100% Runs on Atlassian zero external egress and no licensing trap', () => {
  assert.equal(/external:\s*\n\s*fetch:/i.test(manifest), false);
  assert.equal(/licensing:\s*\n\s*enabled:/i.test(manifest), false);
  assert.match(manifest, /name:\s*nodejs24\.x/);
  assert.match(manifest, /ignoreSelf:\s*true/);
});

test('manifest.yml includes cross-product Confluence byline, Jira modules, Rovo Agent, MCP, and Teamwork Graph scopes', () => {
  assert.match(manifest, /confluence:contentBylineItem:/);
  assert.match(manifest, /jira:projectPage:/);
  assert.match(manifest, /jira:issuePanel:/);
  assert.match(manifest, /rovo:agent:/);
  assert.match(manifest, /rovo:mcp:/);
  assert.match(manifest, /read:graph:user:atlassian/);
  assert.match(manifest, /read:graph:issue:jira/);
  assert.match(manifest, /read:graph:page:confluence/);
});

test('every rovo action handler in manifest.yml is exported from src/index.js', () => {
  for (const fn of [
    'uiResolver',
    'inspectLotReleaseAction',
    'computeFmeaRpnAction',
    'traceDhfBlastRadiusAction',
    'verifyPart11ChainAction',
    'onGxpChangeEvent',
  ]) {
    assert.ok(indexSrc.includes(`export const ${fn}`) || indexSrc.includes(`export async function ${fn}`), `Missing export ${fn}`);
  }
});
