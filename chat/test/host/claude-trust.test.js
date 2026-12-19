// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for src/host/claude-trust.js: a Claude Code command that stopped because Claude Code had not trusted the folder
 * offers the trust; trusting it writes Claude Code's config as Claude Code does, and the conversation is told, after its
 * turn when one runs. These are the keys written off Windows (`platform` linux here on any system); on Windows the host
 * keys a folder as the engine does (claude-trust-windows.test.js).
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createClaudeTrust, configFile, trustedIn, untrustedFolderOf, TRUST, DONT } = require('../../src/host/claude-trust');
const { NOTICE_END } = require('../../src/notices');

const FAILED = (dir) => `Can't start a background session: Workspace not trusted. Run \`claude\` in ${dir} once and accept the trust prompt, then retry.`;

function setup({ answer = TRUST, config = { numStartups: 3, projects: { '/elsewhere': { allowedTools: ['x'] } } }, idle = true } = {}) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'at-trust-'));
  const dir = path.join(home, 'work', 'proj');
  fs.mkdirSync(dir, { recursive: true });
  const conf = path.join(home, '.claude.json');
  if (config) fs.writeFileSync(conf, JSON.stringify(config));
  const shown = [];
  const sent = [];
  const waits = [];
  const vscode = { window: { showWarningMessage: async (text, ...buttons) => { shown.push({ text, buttons }); return typeof answer === 'function' ? answer(text) : answer; } } };
  const t = createClaudeTrust({ vscode, env: () => ({}), home, send: (id, text) => sent.push([id, text]), idle: () => idle,
    onIdle: (id, fn) => { waits.push(fn); return { dispose() {} }; }, platform: 'linux' });
  const read = () => JSON.parse(fs.readFileSync(conf, 'utf8'));
  return { t, home, dir, conf, shown, sent, waits, read };
}

test('the folder a command\'s output says is not trusted, and where Claude Code keeps its config', () => {
  assert.equal(untrustedFolderOf(FAILED('/home/u/proj')), '/home/u/proj');
  assert.equal(untrustedFolderOf('Error: Workspace not trusted. Run `claude` in that directory first to accept the trust dialog.'), '',
    'the message without a folder names none');
  assert.equal(untrustedFolderOf('backgrounded · 0a1b2c3d'), null);
  assert.equal(untrustedFolderOf(undefined), null);
  assert.equal(configFile({ CLAUDE_CONFIG_DIR: '/c' }, '/h'), path.join('/c', '.claude.json'));
  assert.equal(configFile({}, '/h'), path.join('/h', '.claude.json'));
  assert.equal(trustedIn({ projects: { '/a': { hasTrustDialogAccepted: true } } }, '/a/b/c'), true, 'a folder under a trusted one is trusted');
  assert.equal(trustedIn({ projects: { '/a/b': { hasTrustDialogAccepted: false } } }, '/a/b'), false);
  assert.equal(trustedIn({}, '/a'), false);
});

test('trusting the folder from the notice writes it as Claude Code does, keeps the rest of the config, and tells the conversation', async () => {
  const { t, dir, shown, sent, read } = setup();
  assert.equal(await t.heard('ses_a', { type: 'toolResult', id: 'toolu_1', content: FAILED(dir), at: 1 }, dir), true);
  assert.equal(shown.length, 1);
  assert.deepEqual(shown[0].buttons, [TRUST, DONT]);
  assert.match(shown[0].text, /Claude Code has not trusted .*proj\. Trust this folder in Claude Code\? .*hooks, environment variables, helper commands, and MCP servers/);
  const c = read();
  assert.deepEqual([c.numStartups, c.projects['/elsewhere'], c.projects[dir]], [3, { allowedTools: ['x'] }, { hasTrustDialogAccepted: true }]);
  assert.equal(sent.length, 1);
  assert.equal(sent[0][0], 'ses_a');
  assert.match(sent[0][1], /^Agent Tower notice, not a message from the user: The user trusted .*proj in Claude Code\. A `claude --bg` or `claude -p` that stopped/);
  assert.equal(sent[0][1].endsWith(`\n${NOTICE_END}`), true, 'the notice ends with the line that says where it ends');
  assert.equal(await t.heard('ses_a', { type: 'toolResult', id: 'toolu_1', content: FAILED(dir) }, dir), null, 'the same result heard again, from a second tab, asks nothing');
  assert.equal(await t.heard('ses_a', { type: 'toolResult', id: 'toolu_2', content: FAILED(dir) }, dir), true, 'a folder trusted already is not asked about');
  assert.equal(shown.length, 1);
});

test('the conversation is told once its turn is over; Don\'t Trust writes nothing and tells nothing', async () => {
  const busy = setup({ idle: false });
  await busy.t.heard('ses_a', { type: 'toolResult', id: 'toolu_1', content: FAILED(busy.dir) }, busy.dir);
  assert.deepEqual([busy.sent.length, busy.waits.length], [0, 1], 'not while a turn runs');
  busy.waits[0]();
  assert.equal(busy.sent.length, 1);
  const no = setup({ answer: DONT });
  assert.equal(await no.t.heard('ses_a', { type: 'toolResult', id: 'toolu_1', content: FAILED(no.dir) }, no.dir), false);
  assert.deepEqual([no.read().projects[no.dir], no.sent.length], [undefined, 0]);
  const closed = setup({ answer: () => undefined });
  assert.equal(await closed.t.heard('ses_a', { type: 'toolResult', id: 'toolu_1', content: FAILED(closed.dir) }, closed.dir), false, 'nor does closing the notice');
});

test('a message without a folder means the conversation\'s; the home folder, other events and unreadable config are left alone', async () => {
  const { t, dir, shown, read } = setup();
  assert.equal(await t.heard('ses_a', { type: 'toolResult', id: 'toolu_1', content: 'Workspace not trusted. Run `claude` in that directory first to accept the trust dialog.' }, dir), true);
  assert.equal(read().projects[dir].hasTrustDialogAccepted, true);
  const home = setup();
  assert.equal(await home.t.heard('ses_a', { type: 'toolResult', id: 'toolu_1', content: FAILED(home.home) }, home.dir), false);
  assert.match(home.shown[0].text, /keeps no trust for the home folder/);
  assert.deepEqual(home.shown[0].buttons, [], 'nothing to trust there');
  assert.equal(await t.heard('ses_a', { type: 'text', content: FAILED(dir) }, dir), null);
  assert.equal(await t.heard('ses_a', { type: 'toolResult', id: 'toolu_9', content: 'all good' }, dir), null);
  assert.equal(shown.length, 1);
  const none = setup({ config: null });
  assert.equal(await none.t.heard('ses_a', { type: 'toolResult', id: 'toolu_1', content: FAILED(none.dir) }, none.dir), true, 'no config yet: one is written');
  assert.equal(none.read().projects[none.dir].hasTrustDialogAccepted, true);
  const bad = setup({ config: null });
  fs.writeFileSync(bad.conf, '{ not json');
  assert.equal(await bad.t.heard('ses_a', { type: 'toolResult', id: 'toolu_1', content: FAILED(bad.dir) }, bad.dir), false, 'a config that cannot be read is not overwritten');
  assert.equal(fs.readFileSync(bad.conf, 'utf8'), '{ not json');
});

test('a conversation that says and marks its folder\'s trust is asked and marks it, and nothing is written for it', async () => {
  const { t, dir, conf, shown, sent } = setup();
  const before = fs.readFileSync(conf, 'utf8');
  const calls = [];
  const conv = { folderTrust: async () => { calls.push('folderTrust'); return { directory: dir, key: dir, trusted: false }; },
    trustFolder: async () => { calls.push('trustFolder'); return { directory: dir, key: dir, trusted: true, written: true }; } };
  assert.equal(await t.heard('ses_c', { type: 'toolResult', id: 'toolu_3', content: FAILED(dir) }, dir, conv), true);
  assert.deepEqual([calls, shown.length, fs.readFileSync(conf, 'utf8') === before, sent.length], [['folderTrust', 'trustFolder'], 1, true, 1]);
  const trusted = { folderTrust: async () => ({ directory: dir, key: dir, trusted: true }), trustFolder: async () => { throw new Error('not asked'); } };
  assert.equal(await t.heard('ses_c', { type: 'toolResult', id: 'toolu_4', content: FAILED(dir) }, dir, trusted), true, 'one the engine says is trusted is not asked about');
  assert.equal(shown.length, 1);
});
