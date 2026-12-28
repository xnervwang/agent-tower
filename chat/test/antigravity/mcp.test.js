// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The Antigravity engine's listing of agy's MCP servers for Show MCP Servers (src/antigravity/index.js mcpListing):
 * `agy mcp list` run with the program, arguments and environment of the channel the conversation runs on, in the
 * conversation's folder, its output given as agy printed it; and, since that lists only agy's global configuration,
 * the names of the servers of the enabled plugins `agy plugin list --json` gives and of the folder's
 * .agents/mcp_config.json. The stand-in agy (test/fake-agy.js) is started as a
 * program of its own: `node test/fake-agy.js`. Asking starts no `agy acp`. Ids are made up.
 */
const nodeTest = require('node:test');
const test = (name, fn) => nodeTest(name, { timeout: 30000 }, fn);
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { EngineError } = require('../../../src/engines/contract');
const { createEngine } = require('../../../src/engines/antigravity');
const { createAntigravity } = require('../../src/antigravity');
const { V, setup } = require('./helpers');

const FAKE = path.join(__dirname, '..', '..', '..', 'test', 'fake-agy.js');
const ID = '00000000-0000-4000-8000-000000000042';
const LISTED = ['docs-search  http  enabled  https://docs.example/mcp', 'notes  stdio  disabled  node notes-server.js'];
const PLUGINS = [{ plugin: 'agent-work-plan', name: 'work_plan' }];

/* A folder whose .agents/mcp_config.json names `names`. */
function folderWith(t, names) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-tower-agy-mcp-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  fs.mkdirSync(path.join(dir, '.agents'));
  fs.writeFileSync(path.join(dir, '.agents', 'mcp_config.json'), JSON.stringify({ mcpServers: Object.fromEntries(names.map((n) => [n, { command: 'x' }])) }));
  return dir;
}

/* An engine whose channel runs the stand-in through node, `env` the channel's environment. */
const onNode = (t, { env = {}, ...opts } = {}) => setup(t, {
  channels: [{ name: 'Fake', program: process.execPath, args: [FAKE], env }],
  findAgy: () => ({ path: process.execPath, version: V }),
  ...opts,
});

test("it runs the channel's agy with `mcp list` in the conversation's folder and gives what agy printed", async (t) => {
  const { ag, agents } = onNode(t);
  const cwd = folderWith(t, ['repo-tools']);
  const got = await ag.mcpListing({ sessionId: ID, cwd });
  assert.equal(got.failed, '');
  assert.equal(got.command, `${process.execPath} ${FAKE} mcp list`);
  assert.equal(got.output, LISTED.join('\n'), "agy's own listing, of its global configuration alone");
  assert.deepEqual(got.plugins, { command: `${process.execPath} ${FAKE} plugin list --json`, servers: PLUGINS, failed: '' },
    "the servers of the enabled plugins agy lists; the turned-off plugin's are left out");
  assert.deepEqual(got.workspace, { file: path.join(cwd, '.agents', 'mcp_config.json'), servers: ['repo-tools'], why: '' });
  assert.equal(agents.length, 0, 'no agy acp is started for it');
});

test("a plugin list agy cannot give, and a workspace file that is missing or not JSON, are said, beside agy's own listing", async (t) => {
  const { ag } = onNode(t, { env: { FAKE_AGY_PLUGINS: 'fail' } });
  const bad = folderWith(t, []);
  fs.writeFileSync(path.join(bad, '.agents', 'mcp_config.json'), '{ "mcpServers": ');
  const got = await ag.mcpListing({ sessionId: ID, cwd: bad });
  assert.deepEqual([got.failed, got.output, got.plugins.failed, got.plugins.servers, got.workspace.servers], ['', LISTED.join('\n'), 'exited with code 1', [], []]);
  assert.match(got.workspace.why, /^it is not JSON: /);
  const empty = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-tower-agy-mcp-none-'));
  t.after(() => fs.rmSync(empty, { recursive: true, force: true }));
  assert.deepEqual((await ag.mcpListing({ sessionId: ID, cwd: empty })).workspace, { file: path.join(empty, '.agents', 'mcp_config.json'), servers: [], why: 'there is no such file' });
  const named = folderWith(t, []);
  fs.writeFileSync(path.join(named, '.agents', 'mcp_config.json'), '{ "servers": {} }');
  assert.deepEqual((await ag.mcpListing({ sessionId: ID, cwd: named })).workspace.why, 'it has no mcpServers object');
});

test('a run that fails says how, with what agy printed; the channel\'s environment reached it', async (t) => {
  const { ag } = onNode(t, { env: { FAKE_AGY_MCP: 'fail' } });
  const got = await ag.mcpListing({ sessionId: ID, cwd: folderWith(t, []) });
  assert.equal(got.failed, 'exited with code 1');
  assert.equal(got.output, 'fake agy: mcp_config.json could not be read');
});

test('a run that does not end is stopped and says so', async (t) => {
  const { ag } = onNode(t, { env: { FAKE_AGY_MCP: 'hang' }, mcpListMs: 300 });
  const got = await ag.mcpListing({ sessionId: ID, cwd: folderWith(t, []) });
  assert.match(got.failed, /^did not finish within 0\.3 seconds$/);
  assert.equal(got.output, '');
});

test('with no folder, or one that is gone, it still runs', async (t) => {
  const { ag } = onNode(t);
  assert.equal((await ag.mcpListing({ sessionId: ID, cwd: path.join(os.tmpdir(), 'agent-tower-no-such-folder-0') })).output, LISTED.join('\n'));
  const none = await ag.mcpListing();
  assert.deepEqual([none.output, none.plugins.servers], [LISTED.join('\n'), PLUGINS]);
});

test('without an agy to run it rejects with the reason the engine gives, and starts nothing', async (t) => {
  const why = 'Antigravity is not installed: no agy program on PATH, in ~/.local/bin or in ~/.gemini/bin.';
  const { ag, agents } = setup(t, { findAgy: () => { throw new EngineError('notFound', why); } });
  await assert.rejects(ag.mcpListing({ sessionId: ID, cwd: '' }), (e) => e.code === 'notFound' && e.message === why);
  assert.equal(agents.length, 0);
});

test("the channel and environment are those of the conversation's window, as a start of agy for it reads them", async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-tower-agy-mcp-scope-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  let scope = '';
  const asked = [];
  const ag = createAntigravity({
    root, home: root,
    channels: () => [{ name: scope ? 'Its window' : 'Elsewhere', program: process.execPath, args: [FAKE], env: scope ? {} : { FAKE_AGY_MCP: 'fail' } }],
    baseEnv: () => ({ PATH: '' }),
    inConversation: (id, fn) => { asked.push(id); const was = scope; scope = id; try { return fn(); } finally { scope = was; } },
    findAgy: () => ({ path: process.execPath, version: V }),
    startAcp: () => { throw new Error('agy acp is not started for a listing'); },
  });
  t.after(() => ag.dispose());
  assert.equal((await ag.mcpListing({ sessionId: ID })).failed, '', 'the window the conversation is in');
  assert.deepEqual(asked, [ID]);
  assert.equal((await ag.mcpListing({})).failed, 'exited with code 1', 'and without one, those of where it is asked');
  assert.deepEqual(asked, [ID]);
});

test('a window reaches it through the conversation host, as one of the engine\'s remote calls', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-tower-agy-mcp-engine-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const engine = createEngine({
    channels: () => [{ name: 'Fake', program: process.execPath, args: [FAKE], env: {} }],
    onDidChangeChannels: () => ({ dispose() {} }),
    dataDir: path.join(dir, 'data'), env: { PATH: '' }, home: dir,
  });
  t.after(() => engine.dispose());
  assert.ok(engine.remoteCalls.includes('mcpListing'));
  assert.equal((await engine.mcpListing({ sessionId: ID, cwd: dir })).output, LISTED.join('\n'));
});
