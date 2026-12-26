// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The host's side of what a Claude Code page adds as Claude Code's own panel has it (src/host/claude-extras.js): the
 * fields and events it hands the page, the multi-file diff of the session's changes with Show Latest Changes and
 * Review Session Changes, what fills the Status, Sandbox, Skills and Plugins dialogs, the answers to auto mode's offer
 * and to its Continue / Stop card, and the dialog kinds the engine is told; and how the panel and the extension take it.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
/* A home folder of this file's own, set before anything reads one: the extras read what the user closed on this
   computer and Claude Code's settings from the home folder, and a real one has its own. */
const home = fs.mkdtempSync(path.join(require('os').tmpdir(), 'cl-extras-home-'));
process.env.HOME = home;
process.env.USERPROFILE = home;
delete process.env.CLAUDE_CONFIG_DIR;
delete process.env.AGENT_WORK_PLAN_HOME;
process.on('exit', () => { try { fs.rmSync(home, { recursive: true, force: true }); } catch (_) { /* left for the system to clear */ } });
const X = require('../../src/host/claude-extras');
const { ChatPanel } = require('../../src/ui/chat-panel');
const { createFakeVscode, createFakePanel, Uri } = require('../ui/fake-vscode');
const { createFakeConversation } = require('../ui/fake-conversation');

const ROOT = path.join(__dirname, '..', '..');
const INDEX = fs.readFileSync(path.join(ROOT, 'index.js'), 'utf8');
const settle = () => new Promise((r) => setTimeout(r, 20));

/* A Claude Code conversation with the engine's extras (src/engines/claude/extras.js), as a window has it. */
function claudeConversation(over = {}) {
  const c = createFakeConversation();
  c.engine = 'claude';
  c.id = c.id || 'conv-1';
  c.cwd = '/w';
  c.calls = [];
  const files = over.files || [
    { path: '/w/README.md', state: 'modified', added: 1, removed: 1 },
    { path: '/w/notes.txt', state: 'created', added: 1, removed: 0 },
    { path: '/w/big.bin', state: 'binary', added: 0, removed: 0 },
  ];
  const texts = { '/w/README.md': { before: '# old\n', now: '# new\n' }, '/w/notes.txt': { before: null, now: 'hello\n' } };
  c.sessionChanges = () => ({ count: 2, added: 2, removed: 1, at: 1 });
  c.readSessionChanges = async () => { c.calls.push(['readSessionChanges']); return { files, added: 2, removed: 1, at: 2 }; };
  c.sessionChangeText = async (p) => { c.calls.push(['sessionChangeText', p]); return texts[p] ? { path: p, state: 'x', ...texts[p] } : null; };
  c.promptCache = () => ({ messageId: 'm1', anchorAt: 1000, ttl: '5m', ttlMs: 300000, expiresAt: 301000, recacheTokens: 21724 });
  c.statusInfo = async () => ({ sections: [{ title: 'Session', rows: [{ label: 'Version', value: '2.1.346' }] }], mcpServers: [], settingsErrors: [] });
  c.sandboxInfo = async () => ({ supported: true, mode: 'regular' });
  c.skillsInfo = async () => ({ error: 'Claude Code is not running.' });
  c.autoMode = () => c.auto;
  c.auto = { nudge: 'default', noticeSeen: false, fromDefaultFallback: false, available: 'available' };
  c.answerAutoDefault = async (choice) => { c.calls.push(['answerAutoDefault', choice]); c.auto = { ...c.auto, nudge: '' }; return true; };
  c.respondDialog = (id, choice) => { c.calls.push(['respondDialog', id, choice]); return true; };
  c.options = () => [{ id: 'mode', value: 'default' }, { id: 'channel', value: 'Work' }];
  return Object.assign(c, over.conv || {});
}
function engineWith() {
  const e = { calls: [] };
  e.setUserDialogs = async (kinds) => { e.calls.push(['setUserDialogs', kinds]); return kinds; };
  e.listPlugins = async (o) => {
    e.calls.push(['listPlugins', o]);
    return o.available ? { installed: [], available: [{ id: 'sp@dir', name: 'superpowers' }], marketplaces: [] }
      : { installed: [{ id: 'wp@cc', name: 'wp', marketplace: 'cc', enabled: true }], available: [], marketplaces: [{ name: 'cc' }] };
  };
  return e;
}
function setup(over = {}) {
  const vscode = createFakeVscode();
  vscode.workspace.textDocuments = [];
  vscode.window.tabGroups = { all: [], close: async (tabs) => { vscode.rec.closed = (vscode.rec.closed || []).concat(tabs); } };
  const panel = createFakePanel();
  const conversation = claudeConversation(over);
  const engine = over.engine === null ? null : engineWith();
  let chat = null;
  const extras = X.createClaudeExtras({ vscode, conversation, engine: () => engine, post: (m) => chat.post(m), title: () => over.title || 'Expenses CLI --version flag', active: () => over.active !== false });
  chat = new ChatPanel({ vscode, panel, extensionUri: Uri.file(ROOT), conversation, listModels: async () => [], respond() {}, claudeExtras: extras });
  const posted = (type) => panel.posted.filter((m) => m.type === type);
  return { vscode, panel, conversation, engine, extras, chat, posted };
}

test('a conversation whose engine gives no session changes gets none of this', () => {
  const vscode = createFakeVscode();
  const c = createFakeConversation();
  c.engine = 'codex';
  assert.equal(X.createClaudeExtras({ vscode, conversation: c, post() {} }), null);
});

test('when the page loads it gets the totals, the cache\'s record and the auto mode offer, and the engine hears the dialog kinds', async () => {
  const s = setup();
  s.chat.onMessage({ type: 'claudeReady' });
  await settle();
  assert.deepEqual(s.posted('claudeChanges').map(({ now, ...m }) => m), [{ type: 'claudeChanges', count: 2, added: 2, removed: 1 }]);
  assert.deepEqual(s.posted('claudeCache').map(({ now, ...m }) => m), [{ type: 'claudeCache', record: s.conversation.promptCache(), opened: true }]);
  assert.deepEqual(s.posted('claudeAuto').map(({ now, ...m }) => m), [{ type: 'claudeAuto', auto: s.conversation.auto, mode: 'default' }]);
  assert.deepEqual(s.engine.calls, [['setUserDialogs', ['auto_mode_server_fallback', 'refusal_fallback_prompt', 'mcp_form']]]);
  s.extras.dispose();
});

test('the conversation\'s sessionChanges and promptCache events go to the page, and a changed offer once', async () => {
  const s = setup();
  s.chat.onMessage({ type: 'claudeReady' });
  s.conversation.emit({ type: 'sessionChanges', files: [{ path: '/w/a', state: 'modified', added: 3, removed: 2 }], added: 3, removed: 2 });
  s.conversation.emit({ type: 'promptCache', messageId: 'm2', anchorAt: 5, ttl: '1h', ttlMs: 3600000 });
  s.conversation.emit({ type: 'turnEnd', turnId: 't', reason: 'endTurn' });
  s.conversation.auto = { ...s.conversation.auto, nudge: '' };
  s.conversation.emit({ type: 'turnEnd', turnId: 't', reason: 'endTurn' });
  s.conversation.emit({ type: 'turnEnd', turnId: 't', reason: 'endTurn' });
  assert.deepEqual(s.posted('claudeChanges').slice(-1).map(({ now, ...m }) => m), [{ type: 'claudeChanges', count: 1, added: 3, removed: 2 }]);
  assert.deepEqual(s.posted('claudeCache').slice(-1)[0].record, { messageId: 'm2', anchorAt: 5, ttl: '1h', ttlMs: 3600000 });
  assert.equal(s.posted('claudeAuto').length, 2, 'once when the page loaded, once when the offer went');
  s.extras.dispose();
});

test('+N −M opens a multi-file diff of the files then and now, titled as the panel titles it; what cannot be compared is named', async () => {
  const s = setup();
  s.chat.onMessage({ type: 'claudeReview' });
  await settle();
  const open = s.vscode.rec.commands.find((c) => c[0] === '_workbench.openMultiDiffEditor');
  assert.ok(open, 'the multi-file diff opened');
  const arg = open[1];
  assert.equal(arg.title, 'Changes: Expenses CLI --version f…');
  assert.equal(arg.multiDiffSourceUri.scheme, X.CHANGES_LIST_SCHEME);
  assert.equal(arg.resources.length, 2);
  const [readme, notes] = arg.resources;
  const provider = s.vscode.rec.providers.get(X.CHANGES_SCHEME);
  assert.equal(provider.provideTextDocumentContent(readme.originalUri), '# old\n');
  assert.equal(provider.provideTextDocumentContent(readme.modifiedUri), '# new\n');
  assert.equal(readme.modifiedUri.path, '/w/README.md', 'the file keeps its path, which names it and gives its language');
  assert.equal(readme.originalUri.path, '/w/README.md', 'on both sides, so the diff is no rename');
  assert.match(readme.modifiedUri.query, /^\w+\/now$/);
  assert.match(readme.originalUri.query, /^\w+\/before$/);
  assert.equal(notes.originalUri, undefined, 'a new file has no left side');
  assert.deepEqual(s.vscode.rec.infos, ['Couldn’t compare big.bin because it isn’t text.']);
  const keys = s.vscode.rec.commands.filter((c) => c[0] === 'setContext' && c[1] === X.CHANGES_TABS_KEY);
  assert.deepEqual(keys.slice(-1)[0][2], [arg.multiDiffSourceUri.toString()]);
  s.extras.dispose();
  assert.equal(s.vscode.rec.providers.has(X.CHANGES_SCHEME), false, 'the last page gone, its texts go');
});

test('with nothing changed the panel says so, as Claude Code\'s does', async () => {
  const s = setup({ files: [] });
  assert.equal(await s.extras.review(), 'empty');
  assert.deepEqual(s.vscode.rec.infos, ['No changes to show for this session.']);
  assert.equal(s.vscode.rec.commands.some((c) => c[0] === '_workbench.openMultiDiffEditor'), false);
  s.extras.dispose();
});

test('Show Latest Changes counts again in the tab\'s place, and is offered once the files changed since it opened', async () => {
  const s = setup();
  await s.extras.review();
  const first = s.vscode.rec.commands.find((c) => c[0] === '_workbench.openMultiDiffEditor')[1];
  const old = s.vscode.rec.commands.filter((c) => c[0] === 'setContext' && c[1] === X.OLD_TABS_KEY);
  assert.deepEqual(old.slice(-1)[0][2], [], 'up to date when it opens');
  s.conversation.emit({ type: 'sessionChanges', files: [], added: 9, removed: 0 });
  const stale = s.vscode.rec.commands.filter((c) => c[0] === 'setContext' && c[1] === X.OLD_TABS_KEY);
  assert.deepEqual(stale.slice(-1)[0][2], [first.multiDiffSourceUri.toString()]);
  s.vscode.window.tabGroups.all = [{ tabs: [{ input: { textDiffs: [{ original: first.resources[0].originalUri, modified: first.resources[0].modifiedUri }] } }] }];
  assert.equal(X.refreshTab(first.multiDiffSourceUri), true);
  await settle();
  const opens = s.vscode.rec.commands.filter((c) => c[0] === '_workbench.openMultiDiffEditor');
  assert.equal(opens.length, 2);
  assert.equal((s.vscode.rec.closed || []).length, 1, 'the old tab closes once the new one is open');
  assert.equal(X.refreshTab('agenttowerchat-changes-list:/nobody'), false);
  s.extras.dispose();
});

test('Review Session Changes opens the changes of the Claude Code conversation in front, or says there is none', async () => {
  const s = setup();
  assert.equal(X.reviewActive(s.vscode), true);
  await settle();
  assert.ok(s.vscode.rec.commands.some((c) => c[0] === '_workbench.openMultiDiffEditor'));
  s.extras.dispose();
  const v = createFakeVscode();
  assert.equal(X.reviewActive(v), false);
  assert.deepEqual(v.rec.infos, ['No open Claude Code session to review. Open one first.']);
});

test('/status, /sandbox, /skills, /plugin and /rewind open their dialogs over Claude Code\'s own terminal commands', () => {
  const s = setup();
  assert.deepEqual(s.extras.pageCommands().map((c) => [c.name, c.over]), [['status', true], ['sandbox', true], ['skills', true], ['plugin', true], ['rewind', true], ['tasks', true], ['terminal', true]]);
  assert.equal(s.extras.run('rewind'), true);
  assert.deepEqual(s.posted('claudeOpenDialog').map(({ now, ...m }) => m), [{ type: 'claudeOpenDialog', kind: 'rewind' }], 'the page draws its list of messages itself');
  assert.equal(s.extras.runs('status'), true);
  assert.equal(s.extras.run('plugin'), true);
  assert.deepEqual(s.posted('claudeOpenDialog').map(({ now, ...m }) => m).slice(1), [{ type: 'claudeOpenDialog', kind: 'plugins' }]);
  assert.equal(s.extras.run('nope'), undefined);
  s.extras.dispose();
});

test('a dialog\'s data comes back under the page\'s number; an error is named, and the plugins come in two answers', async () => {
  const s = setup();
  s.chat.onMessage({ type: 'claudeDialog', kind: 'status', seq: 3 });
  s.chat.onMessage({ type: 'claudeDialog', kind: 'skills', seq: 4 });
  s.chat.onMessage({ type: 'claudeDialog', kind: 'plugins', seq: 5 });
  await settle();
  const got = s.posted('claudeDialog').map(({ now, ...m }) => m);
  assert.deepEqual(got.find((m) => m.seq === 3), { type: 'claudeDialog', kind: 'status', seq: 3, state: 'ready', data: { sections: [{ title: 'Session', rows: [{ label: 'Version', value: '2.1.346' }] }], mcpServers: [], settingsErrors: [] } });
  assert.deepEqual(got.find((m) => m.seq === 4), { type: 'claudeDialog', kind: 'skills', seq: 4, state: 'ready', data: { error: 'Claude Code is not running.' }, error: 'Claude Code is not running.' });
  const plugins = got.filter((m) => m.seq === 5);
  assert.deepEqual(plugins.map((m) => [m.state, m.more]), [['ready', true], ['more', undefined]]);
  assert.deepEqual(plugins[1].data, { available: [{ id: 'sp@dir', name: 'superpowers' }] });
  assert.deepEqual(s.engine.calls.filter((c) => c[0] === 'listPlugins').map((c) => c[1]), [{ cwd: '/w', channel: 'Work', available: false, conversation: s.conversation.id }, { cwd: '/w', channel: 'Work', available: true }]);
  s.extras.dispose();
});

test('the plugins say so while the engine has not started', async () => {
  const s = setup({ engine: null });
  s.chat.onMessage({ type: 'claudeDialog', kind: 'plugins', seq: 1 });
  await settle();
  assert.equal(s.posted('claudeDialog')[0].error, 'Claude Code has not started yet.');
  s.extras.dispose();
});

test('the answer to the offer goes to the engine and the page hears the offer has gone; a card\'s choice goes as it is', async () => {
  const s = setup();
  s.chat.onMessage({ type: 'claudeAutoAnswer', choice: 'accept' });
  s.chat.onMessage({ type: 'claudeAutoAnswer', choice: 'sometime' });
  await settle();
  assert.deepEqual(s.conversation.calls.filter((c) => c[0] === 'answerAutoDefault'), [['answerAutoDefault', 'accept']]);
  const last = s.posted('claudeAuto').slice(-1)[0];
  assert.deepEqual([last.auto.nudge, last.answered], ['', true]);
  s.chat.onMessage({ type: 'claudeRespondDialog', requestId: 'r1', choice: 'continue' });
  await settle();
  assert.deepEqual(s.conversation.calls.filter((c) => c[0] === 'respondDialog'), [['respondDialog', 'r1', 'continue']]);
  s.extras.dispose();
});

test('the panel hands the part its page\'s messages and the conversation\'s events, and a dialog card is drawn from them', async () => {
  const s = setup();
  s.chat.onMessage({ type: 'ready', tz: 'UTC' });
  s.conversation.emit({ type: 'turnStart', turnId: 't1' });
  s.conversation.emit({ type: 'dialog', requestId: 'r9', kind: 'autoModeFallback', title: '', paragraphs: ['Continue?'], choices: [{ id: 'continue', label: 'Continue' }, { id: 'interrupt', label: 'Stop', declines: true }] });
  await settle();
  const items = s.panel.posted.filter((m) => m.type === 'update' || m.type === 'reset').flatMap((m) => m.items || []);
  assert.ok(items.some((it) => it.kind === 'dialog' && it.requestId === 'r9'));
  assert.equal(s.chat.state.status, 'waiting');
  s.extras.dispose();
});

test('the extension makes the part for a Claude Code page, lists its commands, and registers the two commands and the window\'s dialog kinds', () => {
  assert.match(INDEX, /const clExtras = conv\.engine === 'claude' \? require\('\.\/src\/host\/claude-extras'\)\.createClaudeExtras\(/);
  assert.match(INDEX, /if \(clExtras\) list\.push\(\.\.\.clExtras\.pageCommands\(\)\);/);
  assert.match(INDEX, /if \(clExtras && clExtras\.runs\(name\)\) return clExtras\.run\(name, text\);/);
  assert.match(INDEX, /claudeExtras: clExtras \|\| undefined,/);
  assert.match(INDEX, /if \(clExtras\) clExtras\.dispose\(\);/);
  assert.match(INDEX, /registerCommand\(`\$\{brand\.prefix\}\.refreshSessionChanges`/);
  assert.match(INDEX, /registerCommand\(`\$\{brand\.prefix\}\.reviewSessionChanges`/);
  assert.match(INDEX, /require\('\.\/src\/host\/claude-extras'\)\.announceDialogs\(\{ engine: \(\) => backend\.engine\('claude'\), log \}\)/);
});

test('the window tells the engine its dialog kinds once it is there', async () => {
  let e = null;
  const d = X.announceDialogs({ engine: () => e, retryMs: 5, tries: 10 });
  await new Promise((r) => setTimeout(r, 12));
  const kinds = [];
  const held = [];
  e = { setUserDialogs: async (k) => { kinds.push(k); }, showHeldMessages: async (on) => { held.push(on); } };
  await new Promise((r) => setTimeout(r, 30));
  assert.deepEqual(kinds, [['auto_mode_server_fallback', 'refusal_fallback_prompt', 'mcp_form']]);
  assert.deepEqual(held, [true]);
  d.dispose();
});

test('a changes tab\'s title keeps the first 24 characters of the conversation\'s', () => {
  assert.equal(X.changesTitle('Short'), 'Changes: Short');
  assert.equal(X.changesTitle(''), 'Session changes');
  assert.equal(X.skippedLine([{ path: '/a/x.png', state: 'binary' }, { path: '/b', state: 'tooLarge' }]), 'Couldn’t compare x.png and 1 more file.');
});

test('the window\'s conversation, behind the model choice, still has the engine\'s fields and calls', () => {
  const { withModelChoice } = require('../../src/host/model-choice');
  const c = claudeConversation();
  const f = withModelChoice(c, { needsChoice: false, choose: async () => null, tell() {} });
  for (const n of ['sessionChanges', 'readSessionChanges', 'sessionChangeText', 'promptCache', 'statusInfo', 'sandboxInfo', 'skillsInfo', 'autoMode', 'answerAutoDefault', 'respondDialog']) {
    assert.equal(typeof f[n], 'function', n);
  }
  assert.deepEqual(f.sessionChanges(), c.sessionChanges());
  const extras = X.createClaudeExtras({ vscode: createFakeVscode(), conversation: f, post() {} });
  assert.ok(extras, 'the page gets them');
  extras.dispose();
});

test('each change of a dialog goes to the engine or the conversation with this folder and channel, and comes back under its number', async () => {
  const s = setup();
  const e = s.engine;
  const calls = [];
  for (const n of ['installPlugin', 'uninstallPlugin', 'setPluginEnabled', 'reloadPlugins']) e[n] = async (o) => { calls.push([n, o]); return { installed: [], reload: { told: 1, failed: 0 } }; };
  const list = e.listPlugins;
  e.listPlugins = async (o) => { calls.push(['listPlugins', o]); return list(o); };
  s.conversation.setSandboxSetting = async (edit) => { calls.push(['setSandboxSetting', edit]); return { supported: true, pending: true, notice: 'n' }; };
  s.conversation.setSkillState = async (name, state) => { calls.push(['setSkillState', name, state]); return { skills: [] }; };
  s.conversation.restartProgram = async () => { calls.push(['restartProgram']); return true; };
  const servers = [{ name: 'plugin:withmcp:echo', status: 'connected' }];
  s.conversation.statusInfo = async () => { calls.push(['statusInfo']); return { sections: [], mcpServers: servers, settingsErrors: [] }; };
  const ask = [['pluginInstall', { id: 'a@m', scope: 'project' }], ['pluginInstall', { id: 'b@m' }], ['pluginUninstall', { id: 'a@m', scope: 'local', keepData: true }],
    ['pluginEnable', { id: 'a@m', enabled: false }], ['pluginEnable', { id: 'a@m', enabled: true, scope: 'user' }], ['pluginList', { id: 'a@m' }], ['pluginReload', {}],
    ['mcpStatus', {}], ['restart', {}], ['sandbox', { edit: { mode: 'regular' } }], ['skill', { name: 'demo', state: 'off' }]];
  ask.forEach(([kind, args], i) => s.chat.onMessage({ type: 'claudeOp', seq: i + 1, kind, ...args }));
  await settle();
  /* The conversation goes with each plugin call, for the MCP servers' statuses of the list it reads back. */
  const where = { cwd: '/w', channel: 'Work', conversation: s.conversation.id };
  assert.ok(s.conversation.id, 'the conversation has an id to name');
  assert.deepEqual(calls, [
    ['installPlugin', { id: 'a@m', scope: 'project', ...where }], ['installPlugin', { id: 'b@m', scope: 'user', ...where }],
    ['uninstallPlugin', { id: 'a@m', scope: 'local', keepData: true, ...where }], ['setPluginEnabled', { id: 'a@m', enabled: false, ...where }],
    ['setPluginEnabled', { id: 'a@m', enabled: true, scope: 'user', ...where }], ['listPlugins', { ...where, dataSizeOf: 'a@m' }], ['reloadPlugins', undefined],
    ['statusInfo'], ['restartProgram'], ['setSandboxSetting', { mode: 'regular' }], ['setSkillState', 'demo', 'off'],
  ]);
  const done = s.posted('claudeOpDone').map(({ now, ...m }) => m).sort((x, y) => x.seq - y.seq);
  assert.deepEqual(done.map((m) => [m.seq, m.kind, m.ok]), ask.map(([kind], i) => [i + 1, kind, true]), 'each answered, in whatever order they end');
  assert.deepEqual(done.find((m) => m.kind === 'sandbox').data, { supported: true, pending: true, notice: 'n' });
  assert.deepEqual(done.find((m) => m.kind === 'mcpStatus').data, { mcpServers: servers }, 'the servers alone, of what Status reads');
  s.extras.dispose();
});

test('the MCP servers read again come back failed when the conversation could not say them', async () => {
  const s = setup();
  s.conversation.statusInfo = async () => ({ error: 'Claude Code is not running.' });
  s.chat.onMessage({ type: 'claudeOp', seq: 3, kind: 'mcpStatus' });
  await settle();
  const [d] = s.posted('claudeOpDone');
  assert.deepEqual([d.ok, d.error.message, d.error.code], [false, 'Claude Code is not running.', 'unavailable']);
  s.extras.dispose();
});

test('a change that fails comes back with the engine\'s words, code and the program\'s account; one the dialog does not make is refused', async () => {
  const s = setup();
  s.engine.setPluginEnabled = async () => { throw Object.assign(new Error('This plugin is set in your user settings. Turn it on there instead.\nnope'), { code: 'not_installed_at_scope', failure: { installedScope: 'user', detail: 'nope' } }); };
  s.chat.onMessage({ type: 'claudeOp', seq: 7, kind: 'pluginEnable', id: 'a@m', enabled: true });
  s.chat.onMessage({ type: 'claudeOp', seq: 8, kind: 'deleteEverything' });
  await settle();
  const [a, b] = s.posted('claudeOpDone').map(({ now, ...m }) => m).sort((x, y) => x.seq - y.seq);
  assert.deepEqual(a, { type: 'claudeOpDone', seq: 7, kind: 'pluginEnable', ok: false,
    error: { message: 'This plugin is set in your user settings. Turn it on there instead.\nnope', code: 'not_installed_at_scope', failure: { installedScope: 'user', detail: 'nope' } } });
  assert.deepEqual([b.ok, b.error.code], [false, 'invalid']);
  s.extras.dispose();
});

test('a re-read the page asks for after a failed change comes back marked as one', async () => {
  const s = setup();
  s.chat.onMessage({ type: 'claudeDialog', kind: 'sandbox', seq: 2, again: true });
  await settle();
  assert.equal(s.posted('claudeDialog')[0].again, true);
  s.extras.dispose();
});

test('a plugin failure\'s account crosses the conversation host, as a plain object only', () => {
  const wire = require('../../../src/agent-host/wire');
  const e = Object.assign(new Error('x'), { code: 'required_by_dependents', failure: { disableFirst: ['a@m'], detail: 'd' } });
  const back = wire.errorIn(JSON.parse(JSON.stringify(wire.errorOut(e))));
  assert.deepEqual([back.message, back.code, back.failure], ['x', 'required_by_dependents', { disableFirst: ['a@m'], detail: 'd' }]);
  class Odd { constructor() { this.a = 1; } }
  assert.equal(wire.errorOut(Object.assign(new Error('y'), { failure: new Odd() })).failure, undefined, 'not an instance of a class');
  assert.equal(wire.errorOut(Object.assign(new Error('y'), { failure: { big: 'x'.repeat(70000) } })).failure, undefined, 'not one too large');
  assert.equal(wire.errorOut(Object.assign(new Error('y'), { failure: [1] })).failure, undefined, 'not an array');
});

test('the window\'s conversation, behind the model choice, also passes the dialogs\' changes and the restart', () => {
  const { withModelChoice } = require('../../src/host/model-choice');
  const c = claudeConversation();
  c.setSandboxSetting = async () => 1;
  c.setSkillState = async () => 2;
  c.restartProgram = async () => 3;
  const f = withModelChoice(c, { needsChoice: false, choose: async () => null, tell() {} });
  for (const n of ['setSandboxSetting', 'setSkillState', 'restartProgram']) assert.equal(typeof f[n], 'function', n);
});

/* ---------- the Hooks, Permission rules and Memory dialogs, and the marketplaces of the Plugins dialog ---------- */

const DIALOG_CALLS = ['hooksInfo', 'editHook', 'permissionRulesInfo', 'addPermissionRules', 'removePermissionRule', 'memoryInfo', 'setMemorySetting',
  'readMemoryFile', 'writeMemoryFile', 'deleteMemoryFile', 'memoryFileToOpen', 'memoryFolderToOpen'];

test('/hooks, /permissions and /memory open their dialogs, and /instructions the Memory dialog at its second page', async () => {
  const s = setup({ conv: Object.fromEntries(DIALOG_CALLS.map((n) => [n, async () => ({ n })])) });
  const cmds = s.extras.pageCommands();
  assert.deepEqual(cmds.filter((c) => ['hooks', 'permissions', 'memory', 'instructions'].includes(c.name)).map((c) => [c.name, c.description]), [
    ['hooks', 'View and edit hooks'], ['permissions', 'View and edit permission rules'],
    ['memory', 'View and manage what Claude remembers about this project'], ['instructions', 'Edit CLAUDE.md files']]);
  s.extras.run('instructions');
  s.extras.run('hooks');
  assert.deepEqual(s.posted('claudeOpenDialog').map(({ now, ...m }) => m), [{ type: 'claudeOpenDialog', kind: 'memory', page: 'instructions' }, { type: 'claudeOpenDialog', kind: 'hooks' }]);
  for (const [kind, n] of [['hooks', 'hooksInfo'], ['permissions', 'permissionRulesInfo'], ['memory', 'memoryInfo']]) s.chat.onMessage({ type: 'claudeDialog', kind, seq: 4 });
  await settle();
  assert.deepEqual(s.posted('claudeDialog').map((m) => [m.kind, m.data]), [['hooks', { n: 'hooksInfo' }], ['permissions', { n: 'permissionRulesInfo' }], ['memory', { n: 'memoryInfo' }]]);
  assert.equal(setup().extras.runs('hooks'), false, 'a conversation without them offers none of them');
  s.extras.dispose();
});

test('a dialog\'s settings edits go to the conversation, and a refused hook edit keeps the program\'s words and the file it names', async () => {
  const calls = [];
  const conv = Object.fromEntries(DIALOG_CALLS.map((n) => [n, async (...a) => { calls.push([n, ...a]); return { ok: n }; }]));
  conv.editHook = async () => { throw Object.assign(new Error("Couldn't change the settings file"), { code: 'file_unloadable', detail: 'Unexpected token', result: { refusal: { code: 'unloadable', file: '/w/.claude/settings.local.json' } } }); };
  const s = setup({ conv });
  const row = { name: 'a', path: '/m/a.md', description: 'x' };
  const ask = [['hookEdit', { edit: { op: 'add', source: 'localSettings', event: 'Stop', matcher: '', hook: { type: 'command', command: 'true' } } }],
    ['ruleAdd', { rules: ['Bash(ls *)'], behavior: 'allow', destination: 'localSettings' }], ['ruleRemove', { rule: 'WebFetch', behavior: 'deny', source: 'userSettings' }],
    ['memorySetting', { setting: 'autoMemoryEnabled', enabled: false }], ['memoryRead', { row }], ['memoryWrite', { row, content: 'hi', version: 'v1' }],
    ['memoryDelete', { row, version: 'v2' }]];
  ask.forEach(([kind, args], i) => s.chat.onMessage({ type: 'claudeOp', seq: i + 1, kind, ...args }));
  await settle();
  assert.deepEqual(calls, [['addPermissionRules', ['Bash(ls *)'], 'allow', 'localSettings'], ['removePermissionRule', 'WebFetch', 'deny', 'userSettings'],
    ['setMemorySetting', 'autoMemoryEnabled', false], ['readMemoryFile', row], ['writeMemoryFile', row, 'hi', 'v1'], ['deleteMemoryFile', row, 'v2']]);
  const done = s.posted('claudeOpDone').map(({ now, ...m }) => m).sort((x, y) => x.seq - y.seq);
  assert.deepEqual(done[0], { type: 'claudeOpDone', seq: 1, kind: 'hookEdit', ok: false, error: { message: "Couldn't change the settings file", code: 'file_unloadable',
    detail: 'Unexpected token', result: { refusal: { code: 'unloadable', file: '/w/.claude/settings.local.json' } } } });
  assert.deepEqual(done.slice(1).map((m) => [m.kind, m.ok]), ask.slice(1).map(([k]) => [k, true]));
  s.extras.dispose();
});

test('a CLAUDE.md or a memory opens in the editor, and Restart Claude saves the memory files opened, then restarts the program', async (t) => {
  const dir = fs.mkdtempSync(path.join(require('os').tmpdir(), 'cl-memory-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const claudeMd = path.join(dir, 'CLAUDE.md');
  const memory = path.join(dir, 'note.md');
  fs.writeFileSync(claudeMd, '# Rules\n');
  fs.writeFileSync(memory, 'note\n');
  const calls = [];
  const conv = Object.fromEntries(DIALOG_CALLS.map((n) => [n, async (...a) => { calls.push([n, ...a]); return {}; }]));
  conv.memoryFileToOpen = async (row) => { calls.push(['memoryFileToOpen', row]); return { path: claudeMd, created: false }; };
  conv.memoryFolderToOpen = async () => ({ path: dir });
  conv.restartProgram = async () => { calls.push(['restartProgram']); return true; };
  const s = setup({ conv });
  const shown = [];
  const saved = [];
  const doc = (p) => ({ isDirty: true, uri: { scheme: 'file', fsPath: p }, save: async () => { saved.push(p); return true; } });
  s.vscode.window.showTextDocument = async (u, o) => { shown.push([u.fsPath, o]); };
  s.vscode.workspace.textDocuments = [doc(claudeMd), doc(path.join(dir, 'other.md'))];
  let pick;
  const picked = new Promise((r) => { pick = r; });
  s.vscode.window.showInformationMessage = async (m, ...items) => { s.vscode.rec.infos.push([m.replace(/^\[[^\]]*\]\s*/, ''), ...items]); return picked; };
  s.chat.onMessage({ type: 'claudeOp', seq: 1, kind: 'instructionsOpen', row: { kind: 'project', path: claudeMd, label: 'CLAUDE.md' } });
  s.chat.onMessage({ type: 'claudeOp', seq: 2, kind: 'memoryOpen', row: { name: 'note', path: memory } });
  s.chat.onMessage({ type: 'claudeOp', seq: 3, kind: 'memoryFolderOpen', row: { path: dir } });
  await settle();
  assert.deepEqual(shown.map((x) => x[0]), [claudeMd, memory]);
  assert.deepEqual(calls.filter((c) => c[0] === 'readMemoryFile').map((c) => c[1].path), [memory], 'a memory is read first, which checks the dialog lists it');
  assert.deepEqual(s.vscode.rec.commands.filter((c) => c[0] === 'revealFileInOS').map((c) => c[1].fsPath), [dir]);
  assert.deepEqual(s.vscode.rec.infos.filter((x) => /^Claude reads/.test(x[0])),
    [['Claude reads instruction files when a session starts. After editing, restart Claude to apply changes to the current session.', 'Restart Claude']],
    'a memory other than the index opens with no note');
  pick('Restart Claude');
  await settle();
  assert.deepEqual(saved, [claudeMd], 'only the memory files opened from the dialog are saved');
  assert.deepEqual(calls.slice(-1), [['restartProgram']]);
  /* An opened file that is another one now is not saved over, and the page says so; the program restarts all the same. */
  fs.writeFileSync(`${claudeMd}.new`, '# Replaced\n');
  fs.renameSync(`${claudeMd}.new`, claudeMd);
  const local = path.join(dir, 'CLAUDE.local.md');
  fs.writeFileSync(local, '');
  s.conversation.memoryFileToOpen = async () => ({ path: local, created: true });
  const again = new Promise((r) => { pick = r; });
  s.vscode.window.showInformationMessage = async () => again;
  saved.length = 0;
  s.chat.onMessage({ type: 'claudeOp', seq: 4, kind: 'instructionsOpen', row: { kind: 'local', path: local, label: 'CLAUDE.local.md' } });
  await settle();
  pick('Restart Claude');
  await settle();
  assert.deepEqual(saved, []);
  assert.deepEqual(s.posted('note').map((m) => m.text), [`${claudeMd} changed on disk after it was opened and was not saved, so Claude restarted with the file as last saved.`]);
  assert.deepEqual(calls.filter((c) => c[0] === 'restartProgram').length, 2);
  /* The memory index, which the session reads when it starts: opened in the editor, and saved from the dialog. */
  const notes = [];
  s.vscode.window.showInformationMessage = async (m, ...items) => { notes.push([m.replace(/^\[[^\]]*\]\s*/, ''), ...items]); return undefined; };
  s.chat.onMessage({ type: 'claudeOp', seq: 5, kind: 'memoryOpen', row: { name: 'MEMORY.md', path: memory } });
  s.chat.onMessage({ type: 'claudeOp', seq: 6, kind: 'memoryWrite', row: { name: 'MEMORY.md', path: memory }, content: '- note\n', version: 'v1' });
  s.chat.onMessage({ type: 'claudeOp', seq: 7, kind: 'memoryWrite', row: { name: 'note', path: memory }, content: 'note\n', version: 'v1' });
  await settle();
  assert.deepEqual(notes.sort(), [['Claude reads its memory index when a session starts. After editing, restart Claude to apply changes to the current session.', 'Restart Claude'],
    ['Claude reads its memory index when a session starts. Restart Claude to apply changes to the current session.', 'Restart Claude']]);
  s.extras.dispose();
});

test('a memory file replaced since it was opened is told apart from it where file ids are 64-bit numbers, as on NTFS', async (t) => {
  const dir = fs.mkdtempSync(path.join(require('os').tmpdir(), 'cl-memory-ids-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const claudeMd = path.join(dir, 'CLAUDE.md');
  fs.writeFileSync(claudeMd, '# Rules\n');
  /* The folder's files get ids above 2^53, as NTFS gives them once a record's sequence number, the id's top bits, is
     high: there two neighbouring ids are one Number, as a stat without bigint reads them on Windows. */
  const BASE = 0x7ffe000000000000n;
  assert.equal(Number(BASE), Number(BASE + 1n), 'two such ids are one Number');
  const lstat = fs.lstatSync;
  const ids = new Map();
  fs.lstatSync = (p, o) => {
    const st = lstat(p, o);
    if (typeof p === 'string' && p.startsWith(dir + path.sep)) {
      const own = lstat(p, { bigint: true });
      const key = `${own.dev}:${own.ino}`;
      if (!ids.has(key)) ids.set(key, BASE + BigInt(ids.size));
      st.ino = o && o.bigint ? ids.get(key) : Number(ids.get(key));
    }
    return st;
  };
  t.after(() => { fs.lstatSync = lstat; });
  const calls = [];
  const conv = Object.fromEntries(DIALOG_CALLS.map((n) => [n, async (...a) => { calls.push([n, ...a]); return {}; }]));
  conv.memoryFileToOpen = async () => ({ path: claudeMd, created: false });
  conv.restartProgram = async () => { calls.push(['restartProgram']); return true; };
  const s = setup({ conv });
  const saved = [];
  s.vscode.window.showTextDocument = async () => {};
  s.vscode.workspace.textDocuments = [{ isDirty: true, uri: { scheme: 'file', fsPath: claudeMd }, save: async () => { saved.push(claudeMd); return true; } }];
  let pick;
  const picked = new Promise((r) => { pick = r; });
  s.vscode.window.showInformationMessage = async () => picked;
  s.chat.onMessage({ type: 'claudeOp', seq: 1, kind: 'instructionsOpen', row: { kind: 'project', path: claudeMd, label: 'CLAUDE.md' } });
  await settle();
  fs.writeFileSync(`${claudeMd}.new`, '# Replaced\n');
  fs.renameSync(`${claudeMd}.new`, claudeMd);
  pick('Restart Claude');
  await settle();
  assert.equal(ids.size, 2, 'the file opened and the one renamed over it were read, each with an id of its own');
  assert.deepEqual(saved, [], 'the editor\'s copy is not saved over the file that replaced it');
  assert.deepEqual(s.posted('note').map((m) => m.text), [`${claudeMd} changed on disk after it was opened and was not saved, so Claude restarted with the file as last saved.`]);
  assert.deepEqual(calls.filter((c) => c[0] === 'restartProgram').length, 1);
  s.extras.dispose();
});

test('a hook edit\'s refusal opens only a settings file, the servers are read with mcpStatus, and a marketplace is added and removed through the engine', async () => {
  const s = setup({ conv: { mcpStatus: async () => ({ mcpServers: [{ name: 'plugin:a:b', status: 'connected' }] }), statusInfo: async () => { throw new Error('not this'); } } });
  const opened = [];
  s.vscode.window.showTextDocument = async (u) => { opened.push(u.fsPath); };
  const calls = [];
  s.engine.addMarketplace = async (o) => { calls.push(['addMarketplace', o]); return { installed: [], marketplaces: [{ name: 'm' }], reload: { told: 1, failed: 0 } }; };
  s.engine.removeMarketplace = async (o) => { calls.push(['removeMarketplace', o]); return { installed: [], marketplaces: [], reload: { told: 1, failed: 0 } }; };
  const ask = [['settingsFileOpen', { file: '/w/.claude/settings.local.json' }], ['settingsFileOpen', { file: '/etc/passwd' }], ['settingsFileOpen', { file: 'settings.json' }],
    ['mcpStatus', {}], ['marketAdd', { source: ' owner/repo ' }], ['marketRemove', { name: 'm' }]];
  ask.forEach(([kind, args], i) => s.chat.onMessage({ type: 'claudeOp', seq: i + 1, kind, ...args }));
  await settle();
  const done = s.posted('claudeOpDone').map(({ now, ...m }) => m).sort((x, y) => x.seq - y.seq);
  assert.deepEqual(done.map((m) => [m.kind, m.ok, m.ok ? undefined : m.error.code]), [['settingsFileOpen', true, undefined], ['settingsFileOpen', false, 'invalid'],
    ['settingsFileOpen', false, 'invalid'], ['mcpStatus', true, undefined], ['marketAdd', true, undefined], ['marketRemove', true, undefined]]);
  assert.deepEqual(opened, ['/w/.claude/settings.local.json']);
  assert.deepEqual(done[3].data, { mcpServers: [{ name: 'plugin:a:b', status: 'connected' }] });
  const where = { cwd: '/w', channel: 'Work', conversation: s.conversation.id };
  assert.deepEqual(calls, [['addMarketplace', { source: ' owner/repo ', ...where }], ['removeMarketplace', { name: 'm', ...where }]], 'the engine trims the source itself');
  s.extras.dispose();
});

test('a marketplace is refreshed through the engine, its answer and its refusal handed to the page as they came', async () => {
  const s = setup();
  const calls = [];
  const answer = { installed: [], marketplaces: [{ name: 'm' }], reload: { told: 1, failed: 0 } };
  s.engine.refreshMarketplace = async (o) => {
    calls.push(o);
    if (o.name === 'gone') throw Object.assign(new Error('This marketplace is no longer added. The list was out of date.\nnot found'), { code: 'not_configured' });
    return answer;
  };
  s.chat.onMessage({ type: 'claudeOp', seq: 1, kind: 'marketRefresh', name: 'm' });
  s.chat.onMessage({ type: 'claudeOp', seq: 2, kind: 'marketRefresh', name: 'gone' });
  await settle();
  const done = s.posted('claudeOpDone').map(({ now, ...m }) => m).sort((x, y) => x.seq - y.seq);
  assert.deepEqual(done[0], { type: 'claudeOpDone', seq: 1, kind: 'marketRefresh', ok: true, data: answer });
  assert.deepEqual([done[1].ok, done[1].error.code, done[1].error.message], [false, 'not_configured', 'This marketplace is no longer added. The list was out of date.\nnot found']);
  const where = { cwd: '/w', channel: 'Work', conversation: s.conversation.id };
  assert.deepEqual(calls, [{ name: 'm', ...where }, { name: 'gone', ...where }]);
  delete s.engine.refreshMarketplace;
  s.chat.onMessage({ type: 'claudeOp', seq: 3, kind: 'marketRefresh', name: 'm' });
  await settle();
  const late = s.posted('claudeOpDone').find((m) => m.seq === 3);
  assert.deepEqual([late.ok, late.error.code], [false, 'unavailable'], 'an engine without the call says so');
  s.extras.dispose();
});

test('the window\'s conversation, behind the model choice, has the settings dialogs\' calls and the servers\' own read', () => {
  const { withModelChoice } = require('../../src/host/model-choice');
  const c = createFakeConversation();
  for (const n of [...DIALOG_CALLS, 'mcpStatus']) c[n] = async () => n;
  const f = withModelChoice(c, { needsChoice: false, choose: async () => null, tell() {} });
  assert.deepEqual([...DIALOG_CALLS, 'mcpStatus'].filter((n) => typeof f[n] !== 'function'), []);
});

test('Show MCP Servers lists a Claude Code conversation\'s own servers, worded as its Status dialog words them', async () => {
  assert.match(INDEX, /claudeText: \(id\) => \{\n\s*const e = manager\.get\(id\);\n\s*return require\('\.\/src\/host\/claude-extras'\)\.mcpText\(e && e\.conversation,/,
    'a Claude Code conversation in front, or the one named, gets its own list, not OpenCode\'s (src/host/mcp-servers.js picks it by the engine)');
  assert.match(INDEX, /const \{ lines, value \} = await mcpServers\.shown\(of\);/);
  const calls = [];
  const running = {
    mcpStatus: async () => { calls.push('mcpStatus'); return { mcpServers: [{ name: 'github', status: 'connected', scope: 'user', tools: 3 }, { name: 'db', status: 'failed', error: 'spawn ENOENT' }] }; },
    statusInfo: async () => { calls.push('statusInfo'); return { mcpServers: [] }; },
  };
  assert.equal(await X.mcpText(running, { title: 'Fix the build', now: 0 }), [
    `Claude Code MCP servers (Fix the build), ${new Date(0).toLocaleString()}`, '',
    '  github  Connected · user · 3 tools', '  db  Failed · spawn ENOENT', '',
    'Add a server with `claude mcp add` in a terminal, or in the project\'s .mcp.json.'].join('\n'));
  assert.deepEqual(calls, ['mcpStatus'], 'a running program\'s list is read without Status');
  calls.length = 0;
  const idle = { mcpStatus: async () => { calls.push('mcpStatus'); return { mcpServers: [] }; },
    statusInfo: async () => { calls.push('statusInfo'); return { sections: [], mcpServers: [{ name: 'docs', status: 'pending' }] }; } };
  assert.match(await X.mcpText(idle, { now: 0 }), /^Claude Code MCP servers, .*\n\n {2}docs {2}Connecting…\n/);
  assert.deepEqual(calls, ['mcpStatus', 'statusInfo'], 'with no program running, Status reads them');
  assert.match(await X.mcpText({ mcpStatus: async () => ({ mcpServers: [] }), statusInfo: async () => ({ sections: [], mcpServers: [] }) }, { now: 0 }), /\n\n {2}\(none\)\n\nAdd a server/);
  assert.equal(await X.mcpText({ statusInfo: async () => ({ error: 'Claude Code is not running.' }) }), 'Claude Code could not list its MCP servers: Claude Code is not running.');
  assert.equal(await X.mcpText({ mcpStatus: async () => { throw new Error('timed out'); } }), 'Claude Code could not list its MCP servers: timed out');
  assert.match(await X.mcpText(null, { title: 'x', now: 0 }), /\n\nClaude Code has not started in this window\.$/);
});
