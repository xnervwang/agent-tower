// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Claude Code Plus's settings carried over to the chat pages' own (src/host/plus-settings.js): which, from which of its
 * three prefixes, only into settings the user has not set, and each once. Then the same for the Codex extension it
 * replaces, and the skills budget and the skills turned off that extension wrote into config.toml, which the Codex
 * engine's skill settings (src/engines/codex/skill-settings.js) take as their own once carried over.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { takePlusSettings, fits, TAKEN, OLD_ONLY, CODEX_TAKEN, KEPT } = require('../../src/host/plus-settings');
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
  assert.match(INDEX, /takePlusSettings\(\{ vscode, state: context\.globalState, log \}\)\.catch\(\(\) => \{\}\);/);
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
    ], 'back to 0 and with the name taken out, both are taken out of config.toml');
    assert.deepEqual([toml, JSON.parse(fs.readFileSync(stateFile, 'utf8'))], [{ skills: {} }, {}]);
  } finally {
    part.dispose();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
