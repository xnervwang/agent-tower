// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Claude Code Plus's settings carried over to the chat pages' own (src/host/plus-settings.js): which ones, from which of
 * its three prefixes, that they go only into settings the user has not set, and that each is carried once. The same for
 * the Codex extension it replaces, including the skills budget and the skills turned off that extension wrote into
 * config.toml, which the Codex engine's skill settings (src/engines/codex/skill-settings.js) take as their own once
 * carried over; for OpenCode Agent Plus, in a local window and in a remote one, where its machine settings are the remote
 * machine's, and its model, which new OpenCode conversations start with (src/host/models.js KEPT_KEY) and which does not
 * go into the model setting; and for Agent Plus. Also the notice that names the settings the extensions set to different
 * values, and the values a workspace's settings held.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { takePlusSettings, fits, TAKEN, OLD_ONLY, CODEX_TAKEN, OPENCODE_TAKEN, AGENTPLUS_TAKEN, OPENCODE_ID, OPENCODE_MODEL, KEPT, KEPT_HERE } = require('../../src/host/plus-settings');
const { KEPT_KEY: OPENCODE_MODEL_KEY } = require('../../src/host/models');
/* The OpenCode model picked last, the first of Recent models, in global state `memo` (a Map). */
const keptModel = (memo) => ((memo.get(OPENCODE_MODEL_KEY) || [])[0] || {}).model;
const { codexSettings } = require('../../src/host/codex-settings');
const skillSettings = require('../../../src/engines/codex/skill-settings');

const ROOT = path.join(__dirname, '..', '..', '..');
const PKG = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
const PROPS = Object.assign({}, ...[].concat(PKG.contributes.configuration).map((c) => c.properties));
const INDEX = fs.readFileSync(path.join(ROOT, 'chat', 'index.js'), 'utf8');

function fake(user) {
  const writes = [];
  const memo = new Map();
  const vscode = {
    ConfigurationTarget: { Global: 1 },
    workspace: { getConfiguration: (section) => {
      const full = (k) => (section ? `${section}.${k}` : k);
      return {
        get: (k, d) => (full(k) in user ? user[full(k)] : d),
        inspect: (k) => ({ key: full(k), globalValue: user[full(k)] }),
        update: async (k, v, target) => { if (full(k) === 'agentTower.chat.cost') throw new Error('read-only'); writes.push([full(k), v, target]); user[full(k)] = v; },
      };
    } },
  };
  const state = { get: (k) => memo.get(k), update: async (k, v) => { memo.set(k, v); } };
  return { vscode, state, writes, memo, user, props: PROPS };
}

test('every setting it carries over is one of Agent Tower\'s, of the same type', () => {
  for (const [from, to] of Object.entries({ ...TAKEN, ...OLD_ONLY })) assert.ok(PROPS[to], `${from} -> ${to}`);
  assert.equal('show.contextMeter' in TAKEN || 'hideBackgroundSessions' in TAKEN, false, 'a setting alike in name but not in effect is not carried');
  const types = Object.values(TAKEN).map((k) => PROPS[k].type);
  assert.ok(types.every((t) => ['boolean', 'string', 'integer', 'number'].includes(t)));
});

test('a setting chosen in Claude Code Plus is carried over unless the user set the chat pages\' own; Claude Code Plus keeps its value', async () => {
  const f = fake({ 'claudeCodePlus.show.timestamps': false, 'claudeCodePlus.foldedMessageLines': 3, 'claudeCodePlus.userMessageColor': '#00ffff',
    'agentTower.chat.userMessageColor': '#ff0000', 'claudeCodeExtras.show.toc': false, 'claudeCodePlus.show.footerMute': false,
    'claudeCodeWorkPlan.workPlanOfferMinTurns': 7, 'claudeCodePlus.workPlanOfferMinTurns': 5, 'claudeCodePlus.enabled': false,
    'claudeCodePlus.show.contextMeter': false });
  const done = await takePlusSettings(f);
  assert.deepEqual(done.map(([from, to, v]) => [from, to, v]), [
    ['claudeCodePlus.foldedMessageLines', 'agentTower.chat.foldedMessageLines', 3],
    ['claudeCodePlus.workPlanOfferMinTurns', 'agentTower.chat.workPlanOfferMinTurns', 5],
    ['claudeCodePlus.show.timestamps', 'agentTower.chat.timestamps', false],
    ['claudeCodeExtras.show.toc', 'agentTower.chat.conversationNavigation', false],
    ['claudeCodePlus.show.footerMute', 'agentTower.chat.chimeButton', false],
  ], 'its newest name wins over the older ones; one the user set here is left; one with no counterpart, or alike only in name, is not carried');
  assert.equal(f.user['agentTower.chat.userMessageColor'], '#ff0000');
  assert.equal(f.user['claudeCodePlus.show.timestamps'], false, 'Claude Code Plus\'s own value stays');
  assert.ok(f.writes.every(([, , t]) => t === 1), 'written to the user\'s settings');
  assert.ok(f.memo.get(KEPT).includes('agentTower.chat.userMessageColor'), 'one the user had set counts as taken');
});

test('each is carried over once: a setting put back to its default afterwards stays there', async () => {
  const f = fake({ 'claudeCodePlus.show.timestamps': false });
  await takePlusSettings(f);
  delete f.user['agentTower.chat.timestamps'];
  assert.deepEqual(await takePlusSettings(f), []);
  assert.equal('agentTower.chat.timestamps' in f.user, false);
  f.user['claudeCodePlus.show.cost'] = false;
  const later = await takePlusSettings(f);
  assert.deepEqual(later, [], 'a write that fails is not counted');
  assert.equal(f.memo.get(KEPT).includes('agentTower.chat.cost'), false, 'and is tried again next time');
});

test('the older prefixes in their order, the two only they had, and a value Agent Tower\'s setting does not take', async () => {
  const f = fake({ 'claudeCodeExtras.show.chime': true, 'claudeCodeWorkPlan.show.chime': false, 'claudeCodeExtras.conversations': false,
    'claudeCodeWorkPlan.webviewRequestLimit': 'leave', 'claudeCodePlus.conversations': true, 'claudeCodePlus.foldedMessageLines': 60,
    'claudeCodePlus.workPlanOfferMinToolCalls': 2.5, 'claudeCodePlus.supervisorBadgeLanguage': 'chinese', 'claudeCodePlus.rememberEffortPerConversation': false });
  const lines = [];
  const done = await takePlusSettings({ ...f, log: (l) => lines.push(l) });
  assert.deepEqual(done.map(([from, to, v]) => [from, to, v]), [
    ['claudeCodePlus.supervisorBadgeLanguage', 'agentTower.chat.supervisorBadgeLanguage', 'chinese'],
    ['claudeCodeWorkPlan.show.chime', 'agentTower.chat.chime', false],
    ['claudeCodePlus.rememberEffortPerConversation', 'agentTower.chat.rememberEffortPerConversation', false],
    ['claudeCodeExtras.conversations', 'agentTower.conversationsView', false],
    ['claudeCodeWorkPlan.webviewRequestLimit', 'agentTower.webviewRequestLimit', 'leave'],
  ], 'claudeCodeWorkPlan before claudeCodeExtras; claudeCodePlus.conversations is not one of them');
  assert.ok(lines.some((l) => l.startsWith('not carried over: claudeCodePlus.foldedMessageLines is 60')), 'out of range');
  assert.ok(lines.some((l) => l.startsWith('not carried over: claudeCodePlus.workPlanOfferMinToolCalls is 2.5')), 'not an integer');
  assert.deepEqual([fits(3, { type: 'integer', minimum: 2 }), fits('x', { type: 'string', enum: ['y'] }), fits(true, null)], [true, false, false]);
});

test('the chat pages carry them over at activation, and nothing it reads breaks it', async () => {
  assert.match(INDEX, /takePlusSettings\(\{ vscode, state: context\.globalState, workspaceState: context\.workspaceState, log, tell \}\)\.catch\(\(\) => \{\}\);/);
  const broken = { vscode: { workspace: { getConfiguration: () => { throw new Error('no settings'); } } }, state: { get: () => undefined, update: async () => {} } };
  assert.deepEqual(await takePlusSettings(broken), []);
});

/* ── the Codex extension it replaces ── */

test('the Codex extension\'s settings it carries over are Agent Tower\'s of the same effect; those alike only in name, or with no counterpart, are not', () => {
  for (const [from, to] of Object.entries(CODEX_TAKEN)) assert.ok(PROPS[to], `codexPlus.${from} -> ${to}`);
  for (const name of ['enabled', 'contextMeter', 'deleteArchivedAfterDays', 'loadRestoredTabs', 'manageCodexUpdates']) {
    assert.equal(name in CODEX_TAKEN, false, `codexPlus.${name} is not carried`);
  }
  assert.deepEqual([CODEX_TAKEN.skillsListBudget, CODEX_TAKEN.disabledSkills, CODEX_TAKEN.contextWindow],
    ['agentTower.chat.codex.skillsListBudget', 'agentTower.chat.codex.disabledSkills', 'agentTower.chat.codex.contextWindow']);
  assert.deepEqual(['timestamps', 'chime', 'infoButton', 'chimeButton', 'conversationNavigation'].map((n) => CODEX_TAKEN[n]),
    [TAKEN['show.timestamps'], TAKEN['show.chime'], TAKEN['show.footerInfo'], TAKEN['show.footerMute'], TAKEN['show.toc']],
    'a page setting goes to the one the chat pages share, as the Claude one does');
});

test('a setting chosen in the Codex extension is carried over unless the user set Agent Tower\'s, once, and that extension keeps its value', async () => {
  const f = fake({ 'codexPlus.skillsListBudget': 5000, 'codexPlus.disabledSkills': ['x'], 'codexPlus.contextWindow': { 'gpt-6.1-sol': '1.05M' },
    'codexPlus.wakeUps': false, 'codexPlus.detachedEndNotices': false, 'agentTower.chat.codex.detachedEndNotices': true, 'codexPlus.timestamps': false,
    'codexPlus.tabBarButton': 'sidebar', 'codexPlus.contextMeter': false, 'codexPlus.deleteArchivedAfterDays': 0, 'codexPlus.enabled': false });
  const done = await takePlusSettings(f);
  assert.deepEqual(done.map(([from, to, v]) => [from, to, v]), [
    ['codexPlus.contextWindow', 'agentTower.chat.codex.contextWindow', { 'gpt-6.1-sol': '1.05M' }],
    ['codexPlus.skillsListBudget', 'agentTower.chat.codex.skillsListBudget', 5000],
    ['codexPlus.disabledSkills', 'agentTower.chat.codex.disabledSkills', ['x']],
    ['codexPlus.wakeUps', 'agentTower.chat.codex.wakeUps', false],
    ['codexPlus.timestamps', 'agentTower.chat.timestamps', false],
    ['codexPlus.deleteArchivedAfterDays', 'agentTower.sessions.deleteArchived', false],
  ], 'one the user set here is left; one alike only in name, or with no counterpart, is not carried; 0 days, never delete, turns deleting off');
  assert.equal(f.user['agentTower.chat.codex.detachedEndNotices'], true);
  assert.equal(['agentTower.chat.contextMeter', 'agentTower.sessions.deleteAfterDays', 'agentTower.chat.tabBarButton'].some((k) => k in f.user), false,
    'nor one whose counterpart here also governs what is not Codex\'s, as the tab bar button does');
  assert.equal(f.user['codexPlus.skillsListBudget'], 5000, 'the Codex extension\'s own value stays');
  assert.ok(f.writes.every(([, , t]) => t === 1), 'written to the user\'s settings');
  assert.ok(f.memo.get(KEPT).includes('agentTower.chat.codex.detachedEndNotices'), 'one the user had set counts as taken');
  delete f.user['agentTower.chat.codex.skillsListBudget'];
  f.user['agentTower.chat.codex.disabledSkills'] = [];
  assert.deepEqual(await takePlusSettings(f), [], 'each is carried over once');
  assert.deepEqual(['agentTower.chat.codex.skillsListBudget' in f.user, f.user['agentTower.chat.codex.disabledSkills']], [false, []]);
});

test('the days after which the Codex extension deleted archived conversations carry over only where they keep them longer than Agent Tower would', async () => {
  const run = async (user) => { const f = fake(user); const lines = []; const done = await takePlusSettings({ ...f, log: (l) => lines.push(l) }); return { f, lines, done: done.map(([a, b, c]) => [a, b, c]) }; };
  assert.deepEqual([PROPS['agentTower.sessions.deleteAfterDays'].default, PROPS['agentTower.sessions.deleteAfterDays'].maximum], [90, 3650]);
  const never = await run({ 'codexPlus.deleteArchivedAfterDays': 0 });
  assert.deepEqual(never.done, [['codexPlus.deleteArchivedAfterDays', 'agentTower.sessions.deleteArchived', false]], '0, never, turns deleting off');
  const longer = await run({ 'codexPlus.deleteArchivedAfterDays': 120 });
  assert.deepEqual(longer.done, [['codexPlus.deleteArchivedAfterDays', 'agentTower.sessions.deleteAfterDays', 120]], 'more days than Agent Tower\'s 90 are taken');
  const huge = await run({ 'codexPlus.deleteArchivedAfterDays': 9999 });
  assert.deepEqual(huge.done, [['codexPlus.deleteArchivedAfterDays', 'agentTower.sessions.deleteAfterDays', 3650]], 'at most the 3650 days Agent Tower takes');
  for (const days of [30, 45, 90]) {
    const fewer = await run({ 'codexPlus.deleteArchivedAfterDays': days });
    assert.deepEqual([fewer.done, 'agentTower.sessions.deleteAfterDays' in fewer.f.user, 'agentTower.sessions.deleteArchived' in fewer.f.user], [[], false, false],
      `${days} days, no longer than Agent Tower\'s 90, are left: Agent Tower\'s setting governs every agent\'s conversations`);
    assert.ok(fewer.lines.some((l) => l.startsWith(`not carried over: codexPlus.deleteArchivedAfterDays is ${days}:`)), 'and the output channel says so');
  }
  const unset = await run({});
  assert.deepEqual([unset.done, Object.keys(unset.f.user)], [[], []], 'not set there, its default of 30 days, is not carried');
  const own = await run({ 'codexPlus.deleteArchivedAfterDays': 0, 'agentTower.sessions.deleteArchived': true });
  assert.deepEqual([own.done, own.f.user['agentTower.sessions.deleteArchived']], [[], true], 'one the user set here stays');
  const again = await takePlusSettings({ ...never.f });
  never.f.user['agentTower.sessions.deleteArchived'] = undefined;
  assert.deepEqual([again, await takePlusSettings({ ...never.f })], [[], []], 'and it is carried once, so a later reset stays');
});

test('a page setting both replaced extensions had: the Claude one is carried, and one taken before is not taken again from the Codex one', async () => {
  const f = fake({ 'claudeCodePlus.show.timestamps': true, 'codexPlus.timestamps': false, 'codexPlus.chime': false, 'codexPlus.planBar': false,
    'codexPlus.disabledSkills': ['ok', 3], 'codexPlus.contextWindow': { m: 512000 } });
  f.memo.set(KEPT, ['agentTower.chat.chime']);
  const lines = [];
  const done = await takePlusSettings({ ...f, log: (l) => lines.push(l) });
  assert.deepEqual(done.map(([from, to, v]) => [from, to, v]), [
    ['claudeCodePlus.show.timestamps', 'agentTower.chat.timestamps', true],
    ['codexPlus.planBar', 'agentTower.chat.planBar', false],
  ]);
  assert.equal('agentTower.chat.chime' in f.user, false);
  assert.ok(lines.some((l) => l.startsWith('not carried over: codexPlus.disabledSkills is ["ok",3]')), 'a list with an item of another type');
  assert.ok(lines.some((l) => l.startsWith('not carried over: codexPlus.contextWindow is {"m":512000}')), 'a window given as a number, not as text');
  assert.deepEqual([fits(['a'], { type: 'array', items: { type: 'string' } }), fits({ m: '1M' }, { type: 'object', additionalProperties: { type: 'string' } })], [true, true]);
});

test('a skills budget and a skill turned off carried over from the Codex extension, the same in config.toml, are taken as the skill settings\' own and undone from Agent Tower', async () => {
  const f = fake({ 'codexPlus.skillsListBudget': 5000, 'codexPlus.disabledSkills': ['x'] });
  /* config.toml as the replaced extension left it, behind a stand-in app-server that edits it as Codex does. */
  const toml = { skills: { max_context_tokens: 5000, config: [{ name: 'x', enabled: false }] } };
  const sent = [];
  const server = {
    async request(method, params) {
      sent.push([method, params]);
      if (method === 'config/value/write' && params.keyPath === 'skills.max_context_tokens') {
        if (params.value === null) delete toml.skills.max_context_tokens; else toml.skills.max_context_tokens = params.value;
        return { status: 'ok' };
      }
      if (method === 'skills/config/write') {
        const list = (toml.skills.config || []).filter((e) => e.name !== params.name);
        if (params.enabled === false) list.push({ name: params.name, enabled: false });
        if (list.length) toml.skills.config = list; else delete toml.skills.config;
        return { effectiveEnabled: params.enabled !== false };
      }
      if (method === 'config/read') return { config: JSON.parse(JSON.stringify(toml)) };
      throw new Error(`not answered here: ${method}`);
    },
  };
  await takePlusSettings(f);
  assert.deepEqual([f.user['agentTower.chat.codex.skillsListBudget'], f.user['agentTower.chat.codex.disabledSkills']], [5000, ['x']], 'both carried over');
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'at-plus-skill-settings-')));
  const home = path.join(dir, 'codex-home');
  const stateFile = path.join(dir, skillSettings.STATE_FILE);
  const part = skillSettings.create({ ctx: { storageDir: dir, codexSettings: () => codexSettings(f.vscode) }, codexHomeOf: () => home });
  try {
    assert.deepEqual(await part.skillSettings.apply(server), { maxTokens: 5000, disabled: ['x'] });
    assert.deepEqual(JSON.parse(fs.readFileSync(stateFile, 'utf8')), { [home]: { maxTokens: 5000, disabled: ['x'] } }, 'kept as written by the skill settings');
    assert.deepEqual(toml, { skills: { max_context_tokens: 5000, config: [{ name: 'x', enabled: false }] } }, 'config.toml holds the same two');
    sent.length = 0;
    f.user['agentTower.chat.codex.skillsListBudget'] = 0;
    f.user['agentTower.chat.codex.disabledSkills'] = [];
    assert.deepEqual(await part.skillSettings.apply(server), { maxTokens: 0, disabled: [] });
    assert.deepEqual(sent, [
      ['config/value/write', { keyPath: 'skills.max_context_tokens', value: null, mergeStrategy: 'replace' }],
      ['skills/config/write', { name: 'x', enabled: true }],
      ['config/read', { includeLayers: false }],
    ], 'back to 0 and with the name taken out, both are taken out of config.toml; config.toml is then read for the resources skill\'s entry, which it does not have');
    assert.deepEqual([toml, JSON.parse(fs.readFileSync(stateFile, 'utf8'))], [{ skills: {} }, {}]);
  } finally {
    part.dispose();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

/* ── OpenCode Agent Plus ── */

/* OpenCode Agent Plus's settings, opencodeAgentPlus.*, with the scope its package.json declares (none: window). */
const OPENCODE_DECLARED = Object.freeze({
  model: '', openCodeModels: '', autosave: '', attachOpenFile: '', attachSelection: '', useCtrlEnterToSend: '', showFixActions: '',
  'opencode.path': 'machine', 'opencode.askPermissions': 'machine', 'opencode.environment': 'machine', todoList: '',
  'bedrock.profile': 'machine', 'bedrock.region': 'machine', workPlan: 'application', planBar: '', conversationLinks: '',
  supervisorBadgeLanguage: '', foldedMessageLines: '', focusView: 'application', loadRestoredTabs: '', pinPrompt: 'application',
  conversationBrief: 'application', tellOpenCodeYourTimeZone: 'application',
});
const OPENCODE_PKG = { contributes: { configuration: { properties: Object.fromEntries(Object.entries(OPENCODE_DECLARED)
  .map(([name, scope]) => [`opencodeAgentPlus.${name}`, scope ? { scope } : {}])) } } };

/*
 * A window over Remote - SSH as VS Code 1.147 has it: the local user settings and the remote machine's settings. A
 * setting registered as machine (or machine-overridable) is read only from the remote one and an application one only
 * from the local one; one no extension here registers is read from both, the remote one winning. inspect() gives the
 * two apart as globalLocalValue and globalRemoteValue unless `noSplit`. A Global write of a machine setting, or of one the
 * remote settings already hold, goes to the remote settings, any other to the local ones.
 */
function remoteFake({ local = {}, remote = {}, opencodeHere = false, noSplit = false, remoteName = 'ssh-remote' }) {
  const scopes = Object.fromEntries(Object.entries(PROPS).map(([k, s]) => [k, s.scope || 'window']));
  if (opencodeHere) for (const [name, scope] of Object.entries(OPENCODE_DECLARED)) scopes[`opencodeAgentPlus.${name}`] = scope || 'window';
  const machine = (k) => ['machine', 'machine-overridable'].includes(scopes[k]);
  const writes = [];
  const memo = new Map();
  const vscode = {
    ConfigurationTarget: { Global: 1 },
    env: { remoteName },
    extensions: { getExtension: (id) => (opencodeHere && id === OPENCODE_ID ? { id, packageJSON: OPENCODE_PKG } : undefined) },
    workspace: { getConfiguration: (section) => {
      const full = (k) => (section ? `${section}.${k}` : k);
      const localOf = (k) => (machine(k) ? undefined : local[k]);
      const remoteOf = (k) => (scopes[k] === 'application' ? undefined : remote[k]);
      return {
        get: (k, d) => { const v = remoteOf(full(k)) !== undefined ? remoteOf(full(k)) : localOf(full(k)); return v !== undefined ? v : d; },
        inspect: (k) => {
          const key = full(k);
          const both = remoteOf(key) !== undefined ? remoteOf(key) : localOf(key);
          return noSplit ? { key, globalValue: both } : { key, globalLocalValue: localOf(key), globalRemoteValue: remoteOf(key), globalValue: both };
        },
        update: async (k, v, target) => {
          const key = full(k);
          const where = machine(key) || remoteOf(key) !== undefined ? 'remote' : 'local';
          writes.push([key, v, target, where]);
          (where === 'remote' ? remote : local)[key] = v;
        },
      };
    } },
  };
  const state = { get: (k) => memo.get(k), update: async (k, v) => { memo.set(k, v); } };
  return { vscode, state, writes, memo, local, remote, props: PROPS, host: 'devbox' };
}

const triples = (done) => done.map(([from, to, v]) => [from, to, v]);

test('each OpenCode Agent Plus setting goes to the Agent Tower setting of the same name, except the model and the one Agent Tower has no setting for', () => {
  const names = Object.keys(OPENCODE_DECLARED);
  assert.equal(names.length, 23);
  assert.deepEqual(names.filter((n) => !(n in OPENCODE_TAKEN)), ['model', 'loadRestoredTabs'],
    'Agent Tower has no setting that loads restored tabs, and the model goes to the global state');
  assert.deepEqual([OPENCODE_MODEL, OPENCODE_MODEL_KEY], ['model', 'agentTower.chat.openCodeRecentModels']);
  assert.deepEqual(Object.keys(OPENCODE_TAKEN).filter((n) => !names.includes(n)), []);
  for (const [name, to] of Object.entries(OPENCODE_TAKEN)) {
    assert.equal(to, `agentTower.chat.${name}`);
    assert.ok(PROPS[to], `${to} is one of Agent Tower's`);
    assert.equal(OPENCODE_DECLARED[name] === 'machine', PROPS[to].scope === 'machine', `${name}: a machine setting goes to a machine setting`);
  }
  assert.equal(PROPS['agentTower.chat.loadRestoredTabs'], undefined);
  assert.deepEqual(['workPlan', 'planBar', 'conversationLinks', 'supervisorBadgeLanguage', 'foldedMessageLines', 'conversationBrief'].map((n) => OPENCODE_TAKEN[n]),
    [CODEX_TAKEN.workPlan, CODEX_TAKEN.planBar, CODEX_TAKEN.conversationLinks, CODEX_TAKEN.supervisorBadgeLanguage, CODEX_TAKEN.foldedMessageLines, CODEX_TAKEN.conversationBrief],
    'a page setting goes to the one the chat pages share, as the Claude and Codex ones do');
});

test('in a local window OpenCode Agent Plus\'s settings are carried over from the user settings unless the user set Agent Tower\'s, and that extension keeps its values', async () => {
  const f = fake({ 'opencodeAgentPlus.model': 'amazon-bedrock/us.xai.grok-4.7', 'opencodeAgentPlus.openCodeModels': 'hide', 'opencodeAgentPlus.autosave': true,
    'agentTower.chat.autosave': false, 'opencodeAgentPlus.useCtrlEnterToSend': true, 'opencodeAgentPlus.showFixActions': false,
    'opencodeAgentPlus.opencode.path': '/opt/opencode/bin/opencode', 'opencodeAgentPlus.opencode.askPermissions': false,
    'opencodeAgentPlus.opencode.environment': { OPENAI_BASE_URL: 'https://llm.example.test' }, 'opencodeAgentPlus.todoList': false,
    'opencodeAgentPlus.bedrock.profile': 'work', 'opencodeAgentPlus.bedrock.region': 'us-west-2', 'opencodeAgentPlus.focusView': true,
    'opencodeAgentPlus.pinPrompt': false, 'opencodeAgentPlus.tellOpenCodeYourTimeZone': false, 'opencodeAgentPlus.loadRestoredTabs': true });
  const done = await takePlusSettings(f);
  assert.deepEqual(triples(done), [
    ['opencodeAgentPlus.openCodeModels', 'agentTower.chat.openCodeModels', 'hide'],
    ['opencodeAgentPlus.useCtrlEnterToSend', 'agentTower.chat.useCtrlEnterToSend', true],
    ['opencodeAgentPlus.showFixActions', 'agentTower.chat.showFixActions', false],
    ['opencodeAgentPlus.opencode.path', 'agentTower.chat.opencode.path', '/opt/opencode/bin/opencode'],
    ['opencodeAgentPlus.opencode.askPermissions', 'agentTower.chat.opencode.askPermissions', false],
    ['opencodeAgentPlus.opencode.environment', 'agentTower.chat.opencode.environment', { OPENAI_BASE_URL: 'https://llm.example.test' }],
    ['opencodeAgentPlus.todoList', 'agentTower.chat.todoList', false],
    ['opencodeAgentPlus.bedrock.profile', 'agentTower.chat.bedrock.profile', 'work'],
    ['opencodeAgentPlus.bedrock.region', 'agentTower.chat.bedrock.region', 'us-west-2'],
    ['opencodeAgentPlus.focusView', 'agentTower.chat.focusView', true],
    ['opencodeAgentPlus.pinPrompt', 'agentTower.chat.pinPrompt', false],
    ['opencodeAgentPlus.tellOpenCodeYourTimeZone', 'agentTower.chat.tellOpenCodeYourTimeZone', false],
    ['opencodeAgentPlus.model', OPENCODE_MODEL_KEY, 'amazon-bedrock/us.xai.grok-4.7'],
  ], 'a setting the user set here is left as it is, and loadRestoredTabs is not carried');
  assert.equal('agentTower.chat.model' in f.user, false, 'the model setting is not written');
  assert.equal(keptModel(f.memo), 'amazon-bedrock/us.xai.grok-4.7');
  assert.equal(f.user['agentTower.chat.autosave'], false);
  assert.equal(f.user['opencodeAgentPlus.bedrock.profile'], 'work', 'OpenCode Agent Plus\'s own value stays');
  assert.ok(f.writes.every(([, , t]) => t === 1), 'written to the user\'s settings');
  assert.ok(f.memo.get(KEPT).includes('agentTower.chat.autosave'), 'one the user had set counts as taken');
  assert.ok(f.memo.get(KEPT).includes('agentTower.chat.opencode.path'), 'a machine setting of a local window is kept as the others are');
  delete f.user['agentTower.chat.bedrock.profile'];
  assert.deepEqual(await takePlusSettings(f), [], 'each is carried over once');
  assert.equal('agentTower.chat.bedrock.profile' in f.user, false);
});

test('OpenCode Agent Plus\'s model is carried over only as an OpenCode model: a Claude Code or Codex one would start that agent', async () => {
  for (const model of ['claude/sonnet', 'codex/gpt-6.1-sol']) {
    const f = fake({ 'opencodeAgentPlus.model': model });
    const lines = [];
    assert.deepEqual(await takePlusSettings({ ...f, log: (l) => lines.push(l) }), []);
    assert.deepEqual(['agentTower.chat.model' in f.user, f.memo.has(OPENCODE_MODEL_KEY)], [false, false]);
    assert.ok(lines.some((l) => l.startsWith(`not carried over: opencodeAgentPlus.model is ${JSON.stringify(model)}`)), model);
    assert.ok(f.memo.get(KEPT).includes(OPENCODE_MODEL_KEY), 'and it is not looked at again');
  }
});

test('OpenCode Agent Plus\'s model becomes the one new OpenCode conversations start with; the model setting, which picks the agent of New Conversation, is left alone', async () => {
  const model = 'amazon-bedrock/us.xai.grok-4.7';
  const f = fake({ 'opencodeAgentPlus.model': model, 'agentTower.chat.model': 'claude/sonnet' });
  assert.deepEqual(triples(await takePlusSettings(f)), [['opencodeAgentPlus.model', OPENCODE_MODEL_KEY, model]],
    'with another agent\'s model in the setting, which new OpenCode conversations do not take');
  assert.deepEqual([f.writes, f.user['agentTower.chat.model'], keptModel(f.memo)], [[], 'claude/sonnet', model]);
  f.memo.delete(OPENCODE_MODEL_KEY);
  assert.deepEqual(await takePlusSettings(f), [], 'forgotten afterwards, it is not carried again');
  assert.equal(f.memo.has(OPENCODE_MODEL_KEY), false);

  /* Agent Tower already has an OpenCode model for new OpenCode conversations: one picked, or one in the model setting. */
  const picked = fake({ 'opencodeAgentPlus.model': model });
  picked.memo.set(OPENCODE_MODEL_KEY, [{ model: 'amazon-bedrock/moonshotai.kimi-k2.5', effort: '' }]);
  const named = fake({ 'opencodeAgentPlus.model': model, 'agentTower.chat.model': 'amazon-bedrock/moonshotai.kimi-k2.5' });
  for (const g of [picked, named]) {
    assert.deepEqual(await takePlusSettings(g), []);
    assert.deepEqual([g.writes, g.memo.get(KEPT).includes(OPENCODE_MODEL_KEY)], [[], true], 'it counts as taken');
  }
  assert.equal(keptModel(picked.memo), 'amazon-bedrock/moonshotai.kimi-k2.5', 'the one picked stays');
  assert.equal(named.memo.has(OPENCODE_MODEL_KEY), false, 'the setting\'s comes first, and nothing is kept beside it');

  /* A global state that cannot be written: tried again next time. */
  const failing = fake({ 'opencodeAgentPlus.model': model });
  const update = failing.state.update;
  failing.state.update = async (k, v) => { if (k === OPENCODE_MODEL_KEY) throw new Error('no state'); return update(k, v); };
  const lines = [];
  assert.deepEqual(await takePlusSettings({ ...failing, log: (l) => lines.push(l) }), []);
  assert.ok(lines.some((l) => l.startsWith('carrying opencodeAgentPlus.model over failed')));
  assert.equal((failing.memo.get(KEPT) || []).includes(OPENCODE_MODEL_KEY), false);
  failing.state.update = update;
  assert.deepEqual(triples(await takePlusSettings(failing)), [['opencodeAgentPlus.model', OPENCODE_MODEL_KEY, model]]);
});

test('a page setting several replaced extensions had comes from Claude Code Plus, then Codex Plus, then OpenCode Agent Plus, the same whichever of them was carried first', async () => {
  const f = fake({ 'claudeCodePlus.show.planBar': true, 'codexPlus.planBar': false, 'opencodeAgentPlus.planBar': false,
    'codexPlus.foldedMessageLines': 4, 'opencodeAgentPlus.foldedMessageLines': 6, 'opencodeAgentPlus.supervisorBadgeLanguage': 'english',
    'opencodeAgentPlus.workPlan': false, 'claudeCodePlus.conversationBrief': true, 'opencodeAgentPlus.conversationBrief': false });
  const done = await takePlusSettings(f);
  assert.deepEqual(triples(done), [
    ['claudeCodePlus.show.planBar', 'agentTower.chat.planBar', true],
    ['claudeCodePlus.conversationBrief', 'agentTower.chat.conversationBrief', true],
    ['codexPlus.foldedMessageLines', 'agentTower.chat.foldedMessageLines', 4],
    ['opencodeAgentPlus.workPlan', 'agentTower.chat.workPlan', false],
    ['opencodeAgentPlus.supervisorBadgeLanguage', 'agentTower.chat.supervisorBadgeLanguage', 'english'],
  ], 'OpenCode Agent Plus\'s value is taken only where neither of the others set one');
  /* A user whose Codex Plus settings were carried before OpenCode Agent Plus's were looked for at all. */
  const before = fake({ 'codexPlus.planBar': false, 'opencodeAgentPlus.planBar': true });
  before.memo.set(KEPT, ['agentTower.chat.planBar']);
  before.user['agentTower.chat.planBar'] = false;
  const fresh = fake({ 'codexPlus.planBar': false, 'opencodeAgentPlus.planBar': true });
  await takePlusSettings(before);
  await takePlusSettings(fresh);
  assert.deepEqual([before.user['agentTower.chat.planBar'], fresh.user['agentTower.chat.planBar']], [false, false]);
});

test('in a remote window the machine settings are read from the remote machine\'s settings and written there, each machine once', async () => {
  const f = remoteFake({
    local: { 'opencodeAgentPlus.opencode.path': '/Users/me/bin/opencode', 'opencodeAgentPlus.bedrock.profile': 'laptop', 'opencodeAgentPlus.focusView': true },
    remote: { 'opencodeAgentPlus.opencode.path': '/home/me/.opencode/bin/opencode', 'opencodeAgentPlus.bedrock.region': 'eu-west-1',
      'opencodeAgentPlus.opencode.environment': { HTTPS_PROXY: 'http://proxy.example.test:3128' } },
  });
  const done = await takePlusSettings(f);
  assert.deepEqual(triples(done), [
    ['opencodeAgentPlus.opencode.path', 'agentTower.chat.opencode.path', '/home/me/.opencode/bin/opencode'],
    ['opencodeAgentPlus.opencode.environment', 'agentTower.chat.opencode.environment', { HTTPS_PROXY: 'http://proxy.example.test:3128' }],
    ['opencodeAgentPlus.bedrock.region', 'agentTower.chat.bedrock.region', 'eu-west-1'],
    ['opencodeAgentPlus.focusView', 'agentTower.chat.focusView', true],
  ], 'the profile set only in the local user settings is the local machine\'s, which does not hold here');
  assert.deepEqual(f.writes.map(([k, , t, where]) => [k, t, where]), [
    ['agentTower.chat.opencode.path', 1, 'remote'], ['agentTower.chat.opencode.environment', 1, 'remote'],
    ['agentTower.chat.bedrock.region', 1, 'remote'], ['agentTower.chat.focusView', 1, 'local'],
  ], 'a machine setting goes to the remote machine\'s settings, where Agent Tower reads it, and an application one to the local ones');
  assert.equal('agentTower.chat.opencode.path' in f.local, false);
  const kept = f.memo.get(KEPT);
  assert.ok(kept.includes('agentTower.chat.opencode.path@ssh-remote:devbox') && kept.includes('agentTower.chat.focusView'));
  assert.equal(kept.some((k) => k.startsWith('agentTower.chat.bedrock.profile')), false, 'what this machine does not hold is not counted');
  delete f.remote['agentTower.chat.bedrock.region'];
  assert.deepEqual(await takePlusSettings(f), [], 'and each is carried over once on this machine');

  /* The same VS Code, so the same global state, then in a local window and on another remote machine. */
  const here = fake(f.local);
  here.memo.set(KEPT, kept);
  assert.deepEqual(triples(await takePlusSettings(here)), [
    ['opencodeAgentPlus.opencode.path', 'agentTower.chat.opencode.path', '/Users/me/bin/opencode'],
    ['opencodeAgentPlus.bedrock.profile', 'agentTower.chat.bedrock.profile', 'laptop'],
  ], 'the local machine\'s own are carried over in a local window, as the remote machine\'s were not counted for it');
  const other = remoteFake({ remote: { 'opencodeAgentPlus.opencode.path': '/srv/opencode' } });
  other.host = 'buildbox';
  other.memo.set(KEPT, here.memo.get(KEPT));
  assert.deepEqual(triples(await takePlusSettings(other)), [['opencodeAgentPlus.opencode.path', 'agentTower.chat.opencode.path', '/srv/opencode']]);
  assert.deepEqual(other.writes.map(([k, , , where]) => [k, where]), [['agentTower.chat.opencode.path', 'remote']]);
});

test('in a remote window a machine setting the user set in Agent Tower there stays, and one OpenCode Agent Plus has there is not taken from the local settings', async () => {
  const f = remoteFake({ local: { 'opencodeAgentPlus.bedrock.profile': 'laptop' },
    remote: { 'opencodeAgentPlus.bedrock.region': 'eu-west-1', 'agentTower.chat.bedrock.region': 'ap-south-1' } });
  assert.deepEqual(await takePlusSettings(f), []);
  assert.deepEqual([f.remote['agentTower.chat.bedrock.region'], 'agentTower.chat.bedrock.profile' in f.remote], ['ap-south-1', false]);
  assert.ok(f.memo.get(KEPT).includes('agentTower.chat.bedrock.region@ssh-remote:devbox'));
});

test('where VS Code does not tell the local and the remote value apart, a machine setting is carried in a remote window only while OpenCode Agent Plus runs there', async () => {
  const setup = () => ({ local: { 'opencodeAgentPlus.opencode.path': '/Users/me/bin/opencode', 'opencodeAgentPlus.pinPrompt': false },
    remote: { 'opencodeAgentPlus.bedrock.profile': 'remote-profile' }, noSplit: true });
  const running = remoteFake({ ...setup(), opencodeHere: true });
  assert.deepEqual(triples(await takePlusSettings(running)), [
    ['opencodeAgentPlus.bedrock.profile', 'agentTower.chat.bedrock.profile', 'remote-profile'],
    ['opencodeAgentPlus.pinPrompt', 'agentTower.chat.pinPrompt', false],
  ], 'VS Code reads the settings it declares for the machine from the remote settings alone');
  const gone = remoteFake(setup());
  const lines = [];
  assert.deepEqual(triples(await takePlusSettings({ ...gone, log: (l) => lines.push(l) })), [
    ['opencodeAgentPlus.pinPrompt', 'agentTower.chat.pinPrompt', false],
  ], 'undeclared, the value may be the local machine\'s');
  assert.ok(lines.some((l) => l.startsWith('not carried over: opencodeAgentPlus.opencode.path')));
  assert.equal(gone.memo.get(KEPT).some((k) => k.startsWith('agentTower.chat.opencode.path') || k.startsWith('agentTower.chat.bedrock.profile')), false,
    'and it is looked at again next time');
});

/* ── Agent Plus, differing values, a workspace's values ── */

test('each Agent Plus setting goes to the Agent Tower setting of the same name, ahead of the older Claude Code Plus names of two of them', async () => {
  for (const to of Object.values(AGENTPLUS_TAKEN)) assert.ok(PROPS[to], `${to} is a setting of Agent Tower`);
  assert.equal(Object.keys(AGENTPLUS_TAKEN).length, 14, '14 of the 15 settings of Agent Plus 1.27.0; the one left out is its limit on messages between two conversations');
  const f = fake({ 'agentPlus.tokenMode': 'custom', 'agentPlus.sessions.deleteAfterDays': 30,
    'agentPlus.conversationsView': false, 'claudeCodeWorkPlan.conversations': true, 'agentPlus.notifications.waiting': 'no' });
  const lines = [];
  const done = await takePlusSettings({ ...f, log: (l) => lines.push(l) });
  assert.deepEqual(triples(done), [
    ['agentPlus.tokenMode', 'agentTower.tokenMode', 'custom'],
    ['agentPlus.conversationsView', 'agentTower.conversationsView', false],
    ['agentPlus.sessions.deleteAfterDays', 'agentTower.sessions.deleteAfterDays', 30],
  ]);
  assert.ok(lines.some((l) => l.includes('agentPlus.notifications.waiting')), 'a value of the wrong type is logged, not carried');
  assert.deepEqual(await takePlusSettings(f), [], 'each is carried once');
});

test('settings the extensions set to different values: the first one\'s is taken, and one notice names them, once', async () => {
  const f = fake({ 'claudeCodePlus.show.planBar': true, 'codexPlus.planBar': false, 'opencodeAgentPlus.planBar': true,
    'codexPlus.workPlan': false, 'claudeCodePlus.show.timestamps': false, 'codexPlus.timestamps': false });
  const told = [];
  await takePlusSettings({ ...f, tell: (t) => told.push(t) });
  assert.equal(told.length, 1);
  assert.match(told[0], /agentTower\.chat\.planBar from Claude Code Plus \(Codex Plus had false\)/);
  assert.doesNotMatch(told[0], /OpenCode Agent Plus/, 'one that had the same value is not named');
  assert.doesNotMatch(told[0], /timestamps|workPlan/, 'nor a setting they all set the same, or one that only one extension set');
  const again = [];
  await takePlusSettings({ ...f, tell: (t) => again.push(t) });
  assert.deepEqual(again, [], 'and it is said once');
});

/* A window with a folder: `user` and `workspace` the values of the user's and the workspace's settings. */
function fakeWorkspace(user, workspace, folder) {
  const f = fake(user);
  const wmemo = new Map();
  const conf = f.vscode.workspace.getConfiguration;
  f.vscode.ConfigurationTarget = { Global: 1, Workspace: 2 };
  f.vscode.workspace = {
    workspaceFolders: [{ uri: { scheme: 'file', fsPath: folder } }],
    getConfiguration: (section) => {
      const c = conf(section);
      const full = (k) => (section ? `${section}.${k}` : k);
      return { ...c,
        inspect: (k) => ({ key: full(k), globalValue: user[full(k)], workspaceValue: workspace[full(k)] }),
        update: async (k, v, target) => { if (target === 2) { f.writes.push([full(k), v, target]); workspace[full(k)] = v; } else await c.update(k, v, target); } };
    },
  };
  f.workspaceState = { get: (k) => wmemo.get(k), update: async (k, v) => { wmemo.set(k, v); } };
  f.wmemo = wmemo;
  return f;
}

test('a workspace\'s values of the old window settings are written into the same file once, after a copy of the file is saved, and only where the workspace has not set its own', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'plus-ws-'));
  try {
    const folder = path.join(dir, 'project');
    const home = path.join(dir, 'home');
    fs.mkdirSync(path.join(folder, '.vscode'), { recursive: true });
    const file = path.join(folder, '.vscode', 'settings.json');
    fs.writeFileSync(file, '{ "claudeCodePlus.show.planBar": false }\n');
    const workspace = { 'claudeCodePlus.show.planBar': false, 'codexPlus.foldedMessageLines': 3, 'claudeCodePlus.workPlan': false,
      'opencodeAgentPlus.opencode.path': '/x/opencode', 'agentTower.chat.conversationLinks': true, 'codexPlus.conversationLinks': false };
    const f = fakeWorkspace({}, workspace, folder);
    const told = [];
    const done = await takePlusSettings({ ...f, home, tell: (t) => told.push(t) });
    assert.deepEqual(done.filter((d) => d[3] && d[3].workspace).map(([a, b, c]) => [a, b, c]), [
      ['claudeCodePlus.show.planBar', 'agentTower.chat.planBar', false],
      ['codexPlus.foldedMessageLines', 'agentTower.chat.foldedMessageLines', 3],
    ], 'window settings only: an application or machine setting cannot be a workspace\'s, and one the workspace set stays');
    assert.deepEqual(f.writes.filter((w) => w[2] === 2).map((w) => w[0]), ['agentTower.chat.planBar', 'agentTower.chat.foldedMessageLines']);
    assert.equal(workspace['claudeCodePlus.show.planBar'], false, 'the old setting stays');
    const copies = fs.readdirSync(path.join(home, '.agent-tower-migration')).filter((n) => n.startsWith('workspace-settings-'));
    assert.equal(copies.length, 1, 'one copy of the file');
    const copy = path.join(home, '.agent-tower-migration', copies[0], path.resolve(file).replace(/^([A-Za-z]):/, '$1'));
    assert.equal(fs.readFileSync(copy, 'utf8'), '{ "claudeCodePlus.show.planBar": false }\n', 'as it was before the write');
    const said = told.find((t) => t.includes("this workspace's settings"));
    assert.ok(said && said.includes(file) && said.includes(copy), 'the notice names the file and the copy');
    assert.deepEqual([...f.wmemo.get(KEPT_HERE)].sort(), ['agentTower.chat.conversationLinks', 'agentTower.chat.foldedMessageLines', 'agentTower.chat.planBar']);
    const again = await takePlusSettings({ ...f, home, tell: () => {} });
    assert.deepEqual(again.filter((d) => d[3]), [], 'once per workspace');
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('with no folder, or a workspace whose settings file cannot be copied, no workspace value is carried', async () => {
  const none = fake({});
  none.vscode.ConfigurationTarget.Workspace = 2;
  none.vscode.workspace.workspaceFolders = [];
  const ws = new Map();
  assert.deepEqual(await takePlusSettings({ ...none, workspaceState: { get: (k) => ws.get(k), update: async (k, v) => { ws.set(k, v); } } }), []);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'plus-ws-'));
  try {
    const folder = path.join(dir, 'project');
    fs.mkdirSync(path.join(folder, '.vscode'), { recursive: true });
    fs.writeFileSync(path.join(folder, '.vscode', 'settings.json'), '{}\n');
    const f = fakeWorkspace({}, { 'codexPlus.planBar': false }, folder);
    const home = path.join(dir, 'home');
    fs.writeFileSync(home, 'a file where the home folder should be');
    const lines = [];
    const done = await takePlusSettings({ ...f, home, log: (l) => lines.push(l) });
    assert.deepEqual(done.filter((d) => d[3]), []);
    assert.deepEqual(f.writes.filter((w) => w[2] === 2), [], 'nothing is written without the copy');
    assert.ok(lines.some((l) => l.includes('copying') && l.includes('failed')));
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
