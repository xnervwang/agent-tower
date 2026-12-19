// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for src/host/claude-trust.js: a Claude Code command that stopped because Claude Code had not trusted the folder
 * offers the trust. Trusting it marks the folder in the config file the conversation's program reads, under the root
 * of the folder's repository (the folder itself when it is in none), and a trusted folder above that root does not
 * count. The conversation is told after its turn, when one runs. The host reads and writes the trust as the engine
 * does (src/engines/claude/trust.js); `platform` is linux here on any system, where a folder has one key (on Windows
 * the engine writes more, see claude-trust-windows.test.js).
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createClaudeTrust, conversationEnv, untrustedFolderOf, TRUST, DONT } = require('../../src/host/claude-trust');
const { NOTICE_END } = require('../../src/notices');
const { repositoryRoot } = require('../../../src/engines/claude/trust');

const FAILED = (dir) => `Can't start a background session: Workspace not trusted. Run \`claude\` in ${dir} once and accept the trust prompt, then retry.`;

const real = (p) => fs.realpathSync.native(p);
/* The key Claude Code writes a folder under: its repository's root, else its real path. A folder made in the temporary
   folder may be in a repository above it, as Claude Code counts any .git there, an empty folder's too. */
const keyOf = (p) => repositoryRoot(real(p)) || real(p);

function setup({ answer = TRUST, config = { numStartups: 3, projects: { '/elsewhere': { allowedTools: ['x'] } } }, idle = true, env = () => ({}) } = {}) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'at-trust-'));
  const dir = path.join(home, 'work', 'proj');
  fs.mkdirSync(dir, { recursive: true });
  const conf = path.join(home, '.claude.json');
  if (config) fs.writeFileSync(conf, JSON.stringify(config));
  const shown = [];
  const sent = [];
  const waits = [];
  const vscode = { window: { showWarningMessage: async (text, ...buttons) => { shown.push({ text, buttons }); return typeof answer === 'function' ? answer(text) : answer; } } };
  const t = createClaudeTrust({ vscode, env, home, send: (id, text) => sent.push([id, text]), idle: () => idle,
    onIdle: (id, fn) => { waits.push(fn); return { dispose() {} }; }, platform: 'linux' });
  const read = () => JSON.parse(fs.readFileSync(conf, 'utf8'));
  return { t, home, dir, conf, shown, sent, waits, read };
}

test('the folder a command\'s output says is not trusted', () => {
  assert.equal(untrustedFolderOf(FAILED('/home/u/proj')), '/home/u/proj');
  assert.equal(untrustedFolderOf('Error: Workspace not trusted. Run `claude` in that directory first to accept the trust dialog.'), '',
    'the message without a folder names none');
  assert.equal(untrustedFolderOf('backgrounded · 0a1b2c3d'), null);
  assert.equal(untrustedFolderOf(undefined), null);
});

test('trusting the folder from the notice writes it as Claude Code does, keeps the rest of the config, and tells the conversation', async () => {
  const { t, dir, shown, sent, read } = setup();
  assert.equal(await t.heard('ses_a', { type: 'toolResult', id: 'toolu_1', content: FAILED(dir), at: 1 }, dir), true);
  assert.equal(shown.length, 1);
  assert.deepEqual(shown[0].buttons, [TRUST, DONT]);
  assert.match(shown[0].text, /Claude Code has not trusted .*proj\. Trust this folder in Claude Code\? .*hooks, environment variables, helper commands, and MCP servers/);
  const c = read();
  assert.deepEqual([c.numStartups, c.projects['/elsewhere'], c.projects[keyOf(dir)]], [3, { allowedTools: ['x'] }, { hasTrustDialogAccepted: true }]);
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
  assert.deepEqual([no.read().projects[keyOf(no.dir)], no.sent.length], [undefined, 0]);
  const closed = setup({ answer: () => undefined });
  assert.equal(await closed.t.heard('ses_a', { type: 'toolResult', id: 'toolu_1', content: FAILED(closed.dir) }, closed.dir), false, 'nor does closing the notice');
});

test('a message without a folder means the conversation\'s; the home folder, other events and unreadable config are left alone', async () => {
  const { t, dir, shown, read } = setup();
  assert.equal(await t.heard('ses_a', { type: 'toolResult', id: 'toolu_1', content: 'Workspace not trusted. Run `claude` in that directory first to accept the trust dialog.' }, dir), true);
  assert.equal(read().projects[keyOf(dir)].hasTrustDialogAccepted, true);
  const home = setup();
  assert.equal(await home.t.heard('ses_a', { type: 'toolResult', id: 'toolu_1', content: FAILED(home.home) }, home.dir), false);
  assert.match(home.shown[0].text, /keeps no trust for the home folder/);
  assert.deepEqual(home.shown[0].buttons, [], 'nothing to trust there');
  assert.equal(await t.heard('ses_a', { type: 'text', content: FAILED(dir) }, dir), null);
  assert.equal(await t.heard('ses_a', { type: 'toolResult', id: 'toolu_9', content: 'all good' }, dir), null);
  assert.equal(shown.length, 1);
  const none = setup({ config: null });
  assert.equal(await none.t.heard('ses_a', { type: 'toolResult', id: 'toolu_1', content: FAILED(none.dir) }, none.dir), true, 'no config yet: one is written');
  assert.equal(none.read().projects[keyOf(none.dir)].hasTrustDialogAccepted, true);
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

test('a folder in a repository is read and marked under the repository\'s root, and a trusted folder above it does not count', async () => {
  const { t, home, dir, conf, shown, read } = setup();
  fs.writeFileSync(conf, JSON.stringify({ projects: { [real(path.join(home, 'work'))]: { hasTrustDialogAccepted: true } } }));
  assert.equal(await t.heard('ses_u', { type: 'toolResult', id: 'toolu_1', content: FAILED(dir) }, dir), true);
  assert.equal(shown.length, 1, 'the folder is asked about though the folder above it is trusted');
  assert.deepEqual(Object.keys(read().projects).sort(), [real(path.join(home, 'work')), keyOf(dir)].sort(), 'and the folder itself is written');
  const repo = path.join(home, 'repo');
  const sub = path.join(repo, 'src', 'deep');
  fs.mkdirSync(path.join(repo, '.git'), { recursive: true });
  fs.mkdirSync(sub, { recursive: true });
  assert.equal(await t.heard('ses_u', { type: 'toolResult', id: 'toolu_2', content: FAILED(sub) }, dir), true);
  assert.equal(shown.length, 2);
  assert.deepEqual([read().projects[real(repo)], read().projects[real(sub)]], [{ hasTrustDialogAccepted: true }, undefined],
    'a folder of a repository is written under the repository\'s root, as Claude Code reads it');
  const other = path.join(repo, 'src');
  assert.equal(await t.heard('ses_u', { type: 'toolResult', id: 'toolu_3', content: FAILED(other) }, dir), true);
  assert.equal(shown.length, 2, 'another folder of that repository is trusted now, and not asked about');
});

test('a linked work tree is marked under the repository its git records name', async () => {
  const { t, home, dir, read } = setup();
  const main = path.join(home, 'main');
  const tree = path.join(home, 'tree');
  const entry = path.join(main, '.git', 'worktrees', 'tree');
  fs.mkdirSync(entry, { recursive: true });
  fs.mkdirSync(tree, { recursive: true });
  fs.writeFileSync(path.join(tree, '.git'), `gitdir: ${entry}\n`);
  fs.writeFileSync(path.join(entry, 'gitdir'), `${path.join(tree, '.git')}\n`);
  fs.writeFileSync(path.join(entry, 'commondir'), '../..\n');
  assert.equal(await t.heard('ses_l', { type: 'toolResult', id: 'toolu_1', content: FAILED(tree) }, dir), true);
  assert.deepEqual([read().projects[real(main)], read().projects[real(tree)]], [{ hasTrustDialogAccepted: true }, undefined]);
});

test('another folder is read and marked in the Claude Code config of the environment the conversation\'s program runs in', async () => {
  const other = fs.mkdtempSync(path.join(os.tmpdir(), 'at-trust-channel-'));
  const asked = [];
  const env = (conv) => { asked.push(conv ? conv.name : null); return conv && conv.name === 'other' ? { CLAUDE_CONFIG_DIR: other } : {}; };
  const { t, dir, conf, shown, sent } = setup({ env });
  const before = fs.readFileSync(conf, 'utf8');
  const elsewhere = path.join(path.dirname(dir), 'elsewhere');
  fs.mkdirSync(elsewhere);
  const conv = { name: 'other' };
  assert.equal(await t.heard('ses_e', { type: 'toolResult', id: 'toolu_1', content: FAILED(elsewhere) }, dir, conv), true);
  assert.deepEqual([shown.length, sent.length], [1, 1]);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(other, '.claude.json'), 'utf8')).projects, { [keyOf(elsewhere)]: { hasTrustDialogAccepted: true } },
    'written in the channel\'s config');
  assert.equal(fs.readFileSync(conf, 'utf8'), before, 'and not in the window\'s');
  assert.equal(asked.every((n) => n === 'other'), true, 'the environment asked for is the conversation\'s');
  assert.equal(await t.heard('ses_e', { type: 'toolResult', id: 'toolu_2', content: FAILED(elsewhere) }, dir, conv), true);
  assert.equal(shown.length, 1, 'trusted there, it is not asked about again');
});

test('the environment of a conversation\'s program: the window\'s, with its channel\'s variables on top', () => {
  const channels = () => [{ name: 'Claude Code', program: '', args: [], env: { AWS_PROFILE: 'p1' } },
    { name: 'Work', program: '', args: [], env: { CLAUDE_CONFIG_DIR: '/cfg/work', AWS_PROFILE: 'p2' } }];
  const base = { HOME: '/h', AWS_PROFILE: 'p0', PATH: '/bin' };
  const on = (value) => ({ options: () => [{ id: 'model', value: 'x' }, ...(value === undefined ? [] : [{ id: 'channel', value }])] });
  assert.deepEqual(conversationEnv(on('Work'), channels, base), { HOME: '/h', AWS_PROFILE: 'p2', PATH: '/bin', CLAUDE_CONFIG_DIR: '/cfg/work' }, 'the channel its channel option picks');
  assert.deepEqual(conversationEnv(on(undefined), channels, base), { HOME: '/h', AWS_PROFILE: 'p1', PATH: '/bin' }, 'without the option, the default channel');
  assert.deepEqual(conversationEnv(on('Gone'), channels, base), { HOME: '/h', AWS_PROFILE: 'p1', PATH: '/bin' }, 'a channel no longer there, the default one');
  assert.deepEqual(conversationEnv(null, channels, base), { HOME: '/h', AWS_PROFILE: 'p1', PATH: '/bin' }, 'no conversation, the default channel');
  assert.deepEqual(conversationEnv({ options: () => { throw new Error('gone'); } }, () => { throw new Error('unreadable'); }, base), base, 'nothing readable, the window\'s');
});

test('the window gives the host trust the environment of the conversation\'s channel', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', '..', 'index.js'), 'utf8');
  const at = src.indexOf('createClaudeTrust({');
  assert.notEqual(at, -1);
  const call = src.slice(at, src.indexOf('\n  });', at));
  assert.match(call, /\benv: \(conv\) => conversationEnv\(conv, (\w+)\.channels, process\.env\)/);
  const name = /conversationEnv\(conv, (\w+)\.channels/.exec(call)[1];
  assert.match(src, new RegExp(`const ${name} = overOfficialEnv\\(vscode, createChannels\\(\\{ vscode, section: brand\\.prefix, engine: \\{ id: 'claude'`),
    "the window's Claude Code channels, laid over the variables set in Claude Code's own extension, as the engine builds them");
});
