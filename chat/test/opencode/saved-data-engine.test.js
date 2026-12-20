// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The OpenCode engine's savedData(), tested against a stand-in for OpenCode 2's private server (fake-serve.js). It
 * covers the saved permission rules of the folder's project and removing them, the skills once the folder's plugins
 * have started, the configured MCP servers, `opencode mcp add`, and the environment the private server starts in, which
 * is the same as `acp`'s, inline configuration included. OpenCode 1 has none of it.
 */
const nodeTest = require('node:test');
const test = (name, fn) => nodeTest(name, { timeout: 30000 }, fn);
const assert = require('node:assert/strict');
const childProcess = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createOpenCode } = require('../../src/opencode');

const V1 = { major: 1, minor: 19, patch: 6, text: '1.19.6' };
const V2 = { major: 2, minor: 4, patch: 1, text: '2.4.1' };
const FAKE = path.join(__dirname, 'fake-serve.js');

function setup(t, { version = V2, data = {}, env = {} } = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-tower-saved-engine-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const folder = path.join(root, 'proj');
  fs.mkdirSync(folder);
  const dataFile = path.join(root, 'data.json');
  const logFile = path.join(root, 'serve.jsonl');
  fs.writeFileSync(dataFile, JSON.stringify({ projectID: 'p1', rules: [], skills: [], config: [], ...data }));
  const calls = [];
  const execFile = (file, args, opts, cb) => {
    calls.push({ args, opts });
    if (args[0] === 'debug') { cb(null, `config ${path.join(root, 'config')}\nstate ${path.join(root, 'state')}\n`, ''); return; }
    if (args[0] === 'mcp' && args[1] === 'add') { cb(null, `MCP server "${args[2]}" added to ${path.join(opts.cwd, 'opencode.json')}\n`, ''); return; }
    cb(Object.assign(new Error('not here'), { code: 1 }), '', 'not here');
  };
  const spawnServer = (bin, args, opts) => childProcess.spawn(process.execPath, [FAKE, ...args], { ...opts, env: { ...opts.env, FAKE_SERVE_DATA: dataFile, FAKE_SERVE_LOG: logFile } });
  const oc = createOpenCode({ root, findOpenCode: () => ({ path: '/fake/bin/opencode', version }), execFile, spawnServer, idleStopMs: 0,
    env: { FAKE_GIVEN: 'from-settings', ...env }, config: (line) => ({ plugins: [`/tower/plugin-for-${line}`] }), baseEnv: () => ({ PATH: process.env.PATH, HOME: root }) });
  t.after(() => oc.dispose());
  const served = () => (fs.existsSync(logFile) ? fs.readFileSync(logFile, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []);
  return { oc, folder, served, calls, dataFile, root };
}

test('permissions: the rules of the folder\'s project from one private server, which starts as acp does and is stopped afterwards', async (t) => {
  const { oc, folder, served } = setup(t, { data: { rules: [
    { id: 'psv_1', projectID: 'p1', action: 'shell', resource: 'echo *', time: { created: '2026-12-19T20:00:00.000Z', updated: '2026-12-19T20:00:00.000Z' } },
    { id: 'psv_2', projectID: 'other', action: 'edit', resource: '*', time: { created: 1, updated: 1 } }] } });
  const got = await oc.savedData('permissions', { cwd: folder });
  assert.deepEqual(got.project, { id: 'p1', directory: fs.realpathSync(folder) });
  assert.deepEqual(got.rules, [{ id: 'psv_1', action: 'shell', resource: 'echo *', created: Date.parse('2026-12-19T20:00:00.000Z') }], 'another project\'s rule is not listed');
  const log = served();
  const start = log.find((x) => x.argv);
  assert.deepEqual(start.argv, ['serve', '--stdio', '--hostname', '127.0.0.1', '--port', '0']);
  assert.equal(start.env.password, true, 'a password of its own');
  assert.equal(start.env.given, 'from-settings', 'the settings\' environment');
  assert.equal(start.env.level, 'WARN');
  assert.equal(start.env.autoupdate, '1');
  const config = JSON.parse(start.env.config);
  assert.deepEqual(config.plugins, ['/tower/plugin-for-2'], 'the inline configuration acp gets, including its plugins');
  assert.ok(Array.isArray(config.permissions) && config.permissions.some((r) => r.action === 'shell' && r.effect === 'ask'), 'with the permission rules acp starts with');
  const deny = [{ action: 'integration.use', resource: 'mcp:*', effect: 'deny' }];
  assert.deepEqual(config.experimental.policies, deny, 'and every MCP server denied, so that the reading starts none');
  assert.deepEqual(JSON.parse(fs.readFileSync(start.env.file, 'utf8')).experimental.policies, deny, 'in the file OPENCODE_CONFIG names too, which outranks a project\'s allow');
  assert.deepEqual(log.filter((x) => x.path).map((x) => [x.method, x.path, x.query.projectID || '']), [['GET', '/api/location', ''], ['GET', '/api/permission/saved', 'p1']]);
  for (let i = 0; i < 50 && !served().some((x) => x.stdin === 'closed'); i++) await new Promise((r) => setTimeout(r, 50));
  assert.ok(served().some((x) => x.stdin === 'closed'), 'the private server is stopped once the rules are read');
});

test('an OPENCODE_CONFIG of the settings is kept, and the deny goes in the inline configuration alone', async (t) => {
  const { oc, folder, served, root } = setup(t, { env: { OPENCODE_CONFIG: '/mine/opencode.json', OPENCODE_CONFIG_CONTENT: JSON.stringify({ mcp: { servers: { x: { type: 'remote', url: 'https://x.example' } } } }) } });
  await oc.savedData('permissions', { cwd: folder });
  const start = served().find((x) => x.argv);
  assert.equal(start.env.file, '/mine/opencode.json');
  const config = JSON.parse(start.env.config);
  assert.deepEqual(config.mcp.servers.x, { type: 'remote', url: 'https://x.example' }, 'the inline configuration of the settings is kept');
  assert.deepEqual(config.experimental.policies, [{ action: 'integration.use', resource: 'mcp:*', effect: 'deny' }]);
  assert.equal(fs.existsSync(path.join(root, 'opencode-no-mcp.json')), false);
});

test('removing a rule deletes it by its id; an invalid id is refused before anything starts', async (t) => {
  const { oc, folder, dataFile, served } = setup(t, { data: { rules: [{ id: 'psv_1', projectID: 'p1', action: 'shell', resource: 'ls *', time: { created: 1, updated: 1 } }] } });
  assert.equal(await oc.savedData('removePermission', { id: 'psv_1', cwd: folder }), true);
  assert.deepEqual(JSON.parse(fs.readFileSync(dataFile, 'utf8')).rules, []);
  assert.ok(served().some((x) => x.method === 'DELETE' && x.path === '/api/permission/saved/psv_1'));
  const before = served().length;
  await assert.rejects(oc.savedData('removePermission', { id: '../x' }), (e) => e.code === 'badRequest');
  assert.equal(served().length, before);
});

test('skills: read once the folder\'s plugins have started, which a fresh server has not done yet', async (t) => {
  const { oc, folder, root } = setup(t, { data: { skills: [
    { id: 'proj', name: 'proj', path: path.join(fs.realpathSync(path.join(os.tmpdir())), 'nowhere', 'SKILL.md'), content: 'x' },
    { id: 'opencode', name: 'OpenCode', path: 'skill://opencode/SKILL.md', content: 'x' }] } });
  void root;
  const got = await oc.savedData('skills', { cwd: folder });
  assert.equal(got.started, true);
  assert.deepEqual(got.skills.map((s) => [s.name, s.scope]), [['proj', 'other'], ['OpenCode', 'builtin']], 'the list a fresh server gives at once is empty; this one is not');
});

test('MCP servers: from config.get, with the files mcp add writes; mcp add runs in the folder without --standalone', async (t) => {
  const { oc, folder, calls, root } = setup(t, { data: { config: [
    { type: 'document', path: '/g/opencode.json', info: { mcp: { servers: { a: { type: 'remote', url: 'https://a.example/mcp' } } } } }] } });
  const got = await oc.savedData('mcpServers', { cwd: folder });
  assert.deepEqual(got.servers, [{ name: 'a', type: 'remote', url: 'https://a.example/mcp', disabled: false, file: '/g/opencode.json' }]);
  assert.equal(got.project, path.join(fs.realpathSync(folder), 'opencode.json'));
  assert.equal(got.global, path.join(root, 'config', 'opencode.json'), 'OpenCode\'s configuration folder, as debug paths names it');
  const added = await oc.savedData('addMcpServer', { cwd: folder, name: 'fs', command: ['npx', '-y', 'srv'] });
  const call = calls.find((c) => c.args[0] === 'mcp');
  assert.deepEqual(call.args, ['mcp', 'add', 'fs', '--', 'npx', '-y', 'srv'], 'no --standalone, which mcp add refuses');
  assert.equal(call.opts.cwd, folder);
  assert.equal(call.opts.env.FAKE_GIVEN, 'from-settings');
  assert.equal(added.file, path.join(folder, 'opencode.json'));
  await assert.rejects(oc.savedData('addMcpServer', { cwd: folder, name: 'bad name', command: ['x'] }), (e) => e.code === 'badRequest');
});

test('an OpenCode 2 before 2.0.29 is refused with what to update to, before anything starts; its instructions are read without CLAUDE.md', async (t) => {
  const { oc, folder, served } = setup(t, { version: { major: 2, minor: 0, patch: 5, text: '2.0.5' } });
  fs.writeFileSync(path.join(folder, 'CLAUDE.md'), 'x');
  for (const op of ['permissions', 'mcpServers', 'skills', 'addMcpServer', 'removePermission']) {
    await assert.rejects(oc.savedData(op, { cwd: folder, id: 'psv_1' }), (e) => e.code === 'tooOld' && /needs OpenCode 2\.0\.29 or later, and this is OpenCode 2\.0\.5/.test(e.message), op);
  }
  assert.equal(served().length, 0);
  const got = await oc.savedData('instructions', { cwd: folder });
  assert.deepEqual([path.basename(got.folders[0].file), got.folders[0].standsIn], ['AGENTS.md', false], 'OpenCode 2 before 2.3.1 reads no CLAUDE.md');
});

test('OpenCode 1 has no private server: every reading but the instructions is refused', async (t) => {
  const { oc, folder, served } = setup(t, { version: V1 });
  for (const op of ['permissions', 'mcpServers', 'skills', 'addMcpServer']) await assert.rejects(oc.savedData(op, { cwd: folder }), (e) => e.code === 'unsupported', op);
  assert.equal(served().length, 0);
  const got = await oc.savedData('instructions', { cwd: folder });
  assert.equal(got.folders[0].file, path.join(fs.realpathSync(folder), 'AGENTS.md'));
});
