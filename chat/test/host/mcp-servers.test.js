// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What Show MCP Servers writes for the conversation it is about (src/host/mcp-servers.js): Codex's servers for a Codex
 * conversation, its program's for a Claude Code one, what `agy mcp list` printed for an Antigravity one, and OpenCode's
 * for any other and with no conversation in front. An Antigravity conversation whose agy cannot list them is told why,
 * and nothing of OpenCode's is read for it. Ids, paths and servers are made up.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { createMcpServers } = require('../../src/host/mcp-servers');

const NOW = Date.UTC(2026, 0, 2, 3, 4, 5);
const AT = new Date(NOW).toLocaleString();
const ADD_AGY = 'Add a server with `agy mcp add` in a terminal.';
const ADD_OC = "Add a server with `opencode mcp add` in a terminal, or in OpenCode's configuration file.";

/* Show MCP Servers' parts, each call recorded: conversation `id` is of engine engines[id]. */
function parts({ engines = {}, agy = null, openCode2 = true } = {}) {
  const calls = [];
  const deps = {
    engineOf: (id) => engines[id] || '',
    codexText: async (id) => { calls.push(['codex', id]); return `codex servers of ${id}`; },
    claudeText: async (id) => { calls.push(['claude', id]); return `claude servers of ${id}`; },
    antigravity: () => { calls.push(['antigravity']); return agy; },
    cwdOf: (id) => (id ? `/work/${id}` : ''),
    folder: () => '/work/window',
    openCode2: () => openCode2,
    savedServers: async (cwd) => { calls.push(['saved', cwd]); return { servers: [], project: '', global: '' }; },
    mcpList: async () => { calls.push(['mcpList']); return 'opencode servers'; },
    now: () => NOW,
  };
  return { mcp: createMcpServers(deps), calls };
}
const openCodes = (calls) => calls.filter((c) => c[0] === 'saved' || c[0] === 'mcpList');

test("an Antigravity conversation gets what agy mcp list printed, under the command that ran, and nothing of OpenCode's", async () => {
  const asked = [];
  const agy = { mcpListing: async (o) => { asked.push(o); return { command: '/home/u/.local/bin/agy mcp list', output: 'docs-search  http  enabled', failed: '' }; } };
  const { mcp, calls } = parts({ engines: { a1: 'antigravity' }, agy });
  const got = await mcp.shown('a1');
  assert.deepEqual(asked, [{ sessionId: 'a1', cwd: '/work/a1' }]);
  assert.deepEqual(got.lines, [`$ /home/u/.local/bin/agy mcp list (${AT})`, 'docs-search  http  enabled', '', ADD_AGY]);
  assert.equal(got.value, got.lines.join('\n'));
  assert.deepEqual(openCodes(calls), []);
});

test('an empty listing says there was no output', async () => {
  const agy = { mcpListing: async () => ({ command: 'agy mcp list', output: '', failed: '' }) };
  const { mcp } = parts({ engines: { a1: 'antigravity' }, agy });
  assert.deepEqual((await mcp.shown('a1')).lines, [`$ agy mcp list (${AT})`, '(no output)', '', ADD_AGY]);
});

test("when agy cannot list them, the reason, what it printed and how to add one; never OpenCode's servers", async () => {
  const failed = { mcpListing: async () => ({ command: 'agy mcp list', output: 'Error: no config', failed: 'exited with code 1' }) };
  const a = parts({ engines: { a1: 'antigravity' }, agy: failed });
  assert.deepEqual((await a.mcp.shown('a1')).lines, ["Antigravity's MCP servers could not be listed: `agy mcp list` exited with code 1.", 'Error: no config', '', ADD_AGY]);
  assert.deepEqual(openCodes(a.calls), []);

  const missing = { mcpListing: async () => { throw new Error('Antigravity is not installed: no agy program on PATH.'); } };
  const b = parts({ engines: { a1: 'antigravity' }, agy: missing });
  assert.deepEqual((await b.mcp.shown('a1')).lines, ["Antigravity's MCP servers could not be listed: Antigravity is not installed: no agy program on PATH.", '', ADD_AGY]);
  assert.deepEqual(openCodes(b.calls), []);

  for (const agy of [null, {}]) {
    const c = parts({ engines: { a1: 'antigravity' }, agy });
    const lines = (await c.mcp.shown('a1')).lines;
    assert.match(lines[0], /^Antigravity's MCP servers could not be listed: /);
    assert.deepEqual(lines.slice(1), ['', ADD_AGY]);
    assert.deepEqual(openCodes(c.calls), []);
  }
});

test("after what agy mcp list printed, the servers of agy's enabled plugins and of the workspace, each under where they come from", async () => {
  const listing = { command: '/home/u/.local/bin/agy mcp list', output: 'No MCP servers configured.', failed: '',
    plugins: { command: '/home/u/.local/bin/agy plugin list --json', servers: [{ plugin: 'agent-work-plan', name: 'work_plan' }, { plugin: 'docs-kit', name: 'docs' }], failed: '' },
    workspace: { file: '/work/a1/.agents/mcp_config.json', servers: ['repo-tools'], why: '' } };
  const { mcp } = parts({ engines: { a1: 'antigravity' }, agy: { mcpListing: async () => listing } });
  assert.deepEqual((await mcp.shown('a1')).lines, [
    `$ /home/u/.local/bin/agy mcp list (${AT})`, 'No MCP servers configured.', '',
    "MCP servers of agy's enabled plugins (`/home/u/.local/bin/agy plugin list --json`):", 'work_plan (plugin agent-work-plan)', 'docs (plugin docs-kit)', '',
    'MCP servers of this workspace (/work/a1/.agents/mcp_config.json):', 'repo-tools', '',
    ADD_AGY]);
});

test('a plugin list that cannot be read, and a workspace with no servers or no file, say so', async () => {
  const base = { command: 'agy mcp list', output: 'No MCP servers configured.', failed: '' };
  const lines = async (plugins, workspace) => (await parts({ engines: { a1: 'antigravity' }, agy: { mcpListing: async () => ({ ...base, plugins, workspace }) } }).mcp.shown('a1')).lines.slice(3, -1);
  assert.deepEqual(await lines({ command: 'agy plugin list --json', servers: [], failed: 'exited with code 1' }, { file: '/w/.agents/mcp_config.json', servers: [], why: 'there is no such file' }), [
    "MCP servers of agy's enabled plugins (`agy plugin list --json`):", '(not listed: it exited with code 1)', '',
    'MCP servers of this workspace (/w/.agents/mcp_config.json):', '(none: there is no such file)', '']);
  assert.deepEqual(await lines({ command: 'agy plugin list --json', servers: [], failed: '' }, { file: '/w/.agents/mcp_config.json', servers: [], why: '' }), [
    "MCP servers of agy's enabled plugins (`agy plugin list --json`):", '(none)', '',
    'MCP servers of this workspace (/w/.agents/mcp_config.json):', '(none)', '']);
  const failed = await parts({ engines: { a1: 'antigravity' }, agy: { mcpListing: async () => ({ command: 'agy mcp list', output: '', failed: 'exited with code 1',
    plugins: { command: 'agy plugin list --json', servers: [{ plugin: 'agent-work-plan', name: 'work_plan' }], failed: '' }, workspace: { file: '', servers: [], why: 'the conversation has no folder' } }) } }).mcp.shown('a1');
  assert.deepEqual(failed.lines, ["Antigravity's MCP servers could not be listed: `agy mcp list` exited with code 1.", '',
    "MCP servers of agy's enabled plugins (`agy plugin list --json`):", 'work_plan (plugin agent-work-plan)', '',
    'MCP servers of this workspace:', '(none: the conversation has no folder)', '', ADD_AGY], 'the other two still come when agy mcp list fails');
});

test('Codex and Claude Code conversations get their own lists, as before', async () => {
  const { mcp, calls } = parts({ engines: { c1: 'codex', k1: 'claude' } });
  assert.deepEqual(await mcp.shown('c1'), { lines: ['codex servers of c1'], value: 'codex servers of c1' });
  assert.deepEqual(await mcp.shown('k1'), { lines: ['claude servers of k1'], value: 'claude servers of k1' });
  assert.deepEqual(calls, [['codex', 'c1'], ['claude', 'k1']]);
});

test("OpenCode's servers for an OpenCode conversation and with none in front: OpenCode 2's configuration, OpenCode 1's mcp list", async () => {
  const two = parts({ engines: { o1: 'opencode' } });
  const got = await two.mcp.shown('o1');
  assert.match(got.value, /No MCP servers are configured\./);
  assert.deepEqual(got.lines, [got.value]);
  const none = await two.mcp.shown('');
  assert.deepEqual(none.lines, [none.value]);
  assert.deepEqual(two.calls, [['saved', '/work/o1'], ['saved', '/work/window']]);

  const one = parts({ engines: { o1: 'opencode' }, openCode2: false });
  assert.deepEqual(await one.mcp.shown('o1'), { lines: [`$ opencode mcp list (${AT})`, 'opencode servers', '', ADD_OC], value: 'opencode servers' });
  assert.deepEqual(one.calls, [['mcpList']]);
});
