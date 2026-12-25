// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Whether a Claude Code conversation is told when work it left running outside its program has news
 * (src/host/claude-settings.js claudeSettings(), the Claude engine's ctx.claudeSettings()): the token mode's
 * detached-command notices, and agentTower.chat.claude.detachedEndNotices in Custom; how the conversation host keeps
 * the window's value (src/agent-host/context.js); and Show Status's line for Claude Code conversations. And what new
 * conversations start with: the permission mode the setting names or the one picked last, whether Bypass permissions
 * is allowed, and Thinking as last switched.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { claudeSettings, affects, KEYS } = require('../../src/host/claude-settings');
const tokenMode = require('../../../src/token-mode');
const { pack, createContexts } = require('../../../src/agent-host/context');

const INDEX = fs.readFileSync(path.join(__dirname, '..', '..', 'index.js'), 'utf8');
const PKG = JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', '..', 'package.json'), 'utf8'));

function vscodeWith(config, trusted = true) {
  return {
    workspace: {
      isTrusted: trusted,
      getConfiguration: (section) => ({ get: (name, fallback) => { const k = `${section}.${name}`; return k in config ? config[k] : fallback; } }),
    },
  };
}

test('the notices run as the token mode says, and in Custom as the setting says; never in Restricted Mode', () => {
  const on = (config, trusted) => claudeSettings(vscodeWith(config, trusted)).detachedEndNotices;
  assert.deepEqual(['interface', 'essential', 'all', 'custom'].map((m) => on({ 'agentTower.tokenMode': m, [KEYS.detachedEndNotices]: true })), [false, false, true, true]);
  assert.equal(on({ 'agentTower.tokenMode': 'all', [KEYS.detachedEndNotices]: false }), true, 'outside Custom the mode decides');
  assert.equal(on({ 'agentTower.tokenMode': 'custom', [KEYS.detachedEndNotices]: false }), false, 'in Custom the setting does');
  assert.equal(on({}), true, 'nothing set: All features');
  assert.equal(on({}, false), false, 'not in Restricted Mode');
  assert.ok(tokenMode.switchOf(KEYS.detachedEndNotices), 'the setting is one of the token mode\'s switches');
  const props = Object.assign({}, ...[].concat(PKG.contributes.configuration).map((c) => c.properties));
  const s = props[KEYS.detachedEndNotices];
  assert.deepEqual([s.type, s.default, s.scope, s.markdownDescription.endsWith(tokenMode.ONLY_IN_CUSTOM)], ['boolean', true, 'application', true]);
});

test('a change of the setting or of the token mode may change them, another setting does not', () => {
  const e = (k) => ({ affectsConfiguration: (x) => x === k });
  assert.deepEqual([affects(e(KEYS.detachedEndNotices)), affects(e('agentTower.tokenMode')), affects(e('agentTower.chat.workPlan')), affects(null)], [true, true, false, false]);
});

test('the window gives the Claude engine its settings, and the conversation host keeps those of the latest configure', () => {
  /* Its first two fields; the window may add more after them (the transcript watcher it lends the engine, for one). */
  assert.match(INDEX, /claude: \(\) => \(\{ claudeSettings: \(\) => claudeSettings\(vscode, context\.globalState\), onDidChangeSettings: \(fn\) => onDidChangeClaudeSettings\(vscode, fn\)(?: \}\)|,)/);
  assert.match(INDEX, /\[id, \{ \.\.\.engineContext\(id\), \.\.\.\(OWN_CONTEXT\[id\] \? OWN_CONTEXT\[id\]\(\) : \{\}\) \}\]/, "each engine's context takes its own fields");
  let value = { detachedEndNotices: false };
  const window = { claude: { channels: () => [], storageDir: '/s', claudeSettings: () => value } };
  assert.deepEqual(pack(window).claude.claudeSettings, { detachedEndNotices: false });
  const host = createContexts({});
  host.update({ engines: pack(window) });
  assert.deepEqual(host.contexts().claude.claudeSettings(), { detachedEndNotices: false });
  value = { detachedEndNotices: true };
  host.update({ engines: pack(window) });
  assert.deepEqual(host.contexts().claude.claudeSettings(), { detachedEndNotices: true }, 'a later configure replaces them');
  const broken = pack({ claude: { channels: () => [], claudeSettings: () => { throw new Error('x'); } } });
  assert.equal(broken.claude.claudeSettings, null, 'a window that cannot say sends none');
});

test("the conversation host tells the Claude engine when a configure brings other settings, so its open conversations say their options again", () => {
  let value = { thinkingLevel: 'default_on' };
  const window = { claude: { channels: () => [], storageDir: '/s', claudeSettings: () => value } };
  const host = createContexts({});
  host.update({ engines: pack(window) });
  const ctx = host.contexts().claude;
  let heard = 0;
  const sub = ctx.onDidChangeSettings(() => { heard++; });
  host.update({ engines: pack(window) });
  assert.equal(heard, 0, 'the same settings again: nothing to tell');
  value = { thinkingLevel: 'off' };
  host.update({ engines: pack(window) });
  assert.deepEqual([heard, ctx.claudeSettings().thinkingLevel], [1, 'off'], 'told once the values have changed');
  sub.dispose();
  value = { thinkingLevel: 'default_on' };
  host.update({ engines: pack(window) });
  assert.equal(heard, 1, 'a listener that went hears no more');
});

/* A globalState stand-in. */
function memoOf(values = {}) {
  const v = { ...values };
  return { v, get: (k) => v[k], update: async (k, x) => { v[k] = x; } };
}

/* The setting that once allowed Bypass permissions, which a user's settings may still hold. */
const OLD_BYPASS = 'agentTower.chat.claude.allowDangerouslySkipPermissions';

test('new conversations start in the mode the setting names, or the one picked last; the old setting that allowed Bypass permissions is not read', () => {
  const { MEMO } = require('../../src/host/claude-settings');
  const read = (config, values, trusted) => { const s = claudeSettings(vscodeWith(config, trusted), memoOf(values)); return [s.initialPermissionMode, Object.prototype.hasOwnProperty.call(s, 'allowDangerouslySkipPermissions')]; };
  assert.deepEqual(read({}, {}), ['', false], 'nothing set and nothing picked: the program\'s own default');
  assert.deepEqual(read({}, { [MEMO.lastMode]: 'acceptEdits' }), ['acceptEdits', false], 'last used');
  assert.deepEqual(read({ [KEYS.initialPermissionMode]: 'plan' }, { [MEMO.lastMode]: 'acceptEdits' }), ['plan', false], 'the setting over the last one used');
  assert.deepEqual(read({ [KEYS.initialPermissionMode]: 'manual' }, {}), ['manual', false]);
  assert.deepEqual(read({ [KEYS.initialPermissionMode]: 'nap' }, { [MEMO.lastMode]: 'plan' }), ['', false], 'neither a value it does not take nor a remembered plan');
  assert.deepEqual(read({ [KEYS.initialPermissionMode]: 'bypassPermissions', [OLD_BYPASS]: true }, {}), ['bypassPermissions', false],
    'the setting\'s Bypass permissions as it is (the engine starts the default mode for it), the old setting left in the settings changing nothing');
  assert.deepEqual(read({ [OLD_BYPASS]: true }, {}, false), ['', false]);
  assert.equal(claudeSettings(vscodeWith({})).initialPermissionMode, '', 'with no memo, no mode used last');
});

test('Thinking and the mode picked in a conversation are kept for the next ones, and the window sends its settings again', async () => {
  const { noteChoice, onDidChangeSettings, MEMO } = require('../../src/host/claude-settings');
  const memo = memoOf();
  const vs = { workspace: { ...vscodeWith({}).workspace, onDidChangeConfiguration: () => ({ dispose() {} }) } };
  let told = 0;
  const sub = onDidChangeSettings(vs, () => { told++; });
  try {
    assert.equal(claudeSettings(vscodeWith({}), memo).thinkingLevel, 'default_on', 'on until turned off, as in Claude Code');
    assert.equal(await noteChoice(memo, 'thinking', 'off'), true);
    assert.equal(claudeSettings(vscodeWith({}), memo).thinkingLevel, 'off');
    assert.equal(await noteChoice(memo, 'thinking', 'off'), false, 'the same again changes nothing');
    assert.equal(await noteChoice(memo, 'mode', 'auto'), true);
    assert.equal(await noteChoice(memo, 'mode', 'plan'), false, 'Plan is not kept as the one used last');
    assert.equal(await noteChoice(memo, 'mode', 'bypassPermissions'), false, 'nor Bypass permissions');
    assert.equal(await noteChoice(memo, 'ultracode', 'on'), false, 'Ultracode is for its conversation only');
    assert.deepEqual([memo.v[MEMO.thinkingLevel], memo.v[MEMO.lastMode], told], ['off', 'auto', 2], 'and the window is told of each change');
    assert.equal(await noteChoice(null, 'thinking', 'on'), false);
  } finally { sub.dispose(); }
  await noteChoice(memo, 'thinking', 'on');
  assert.equal(told, 2, 'a listener disposed hears no more');
});

test('the initial mode setting is Claude Code\'s own, machine-wide, a change of it may change what the engine is given, and the old Bypass setting is gone', () => {
  const props = Object.assign({}, ...[].concat(PKG.contributes.configuration).map((c) => c.properties));
  const mode = props[KEYS.initialPermissionMode];
  assert.deepEqual([mode.type, mode.scope, mode.default, mode.enum, mode.enumItemLabels], ['string', 'machine', '', ['', 'manual', 'acceptEdits', 'plan', 'bypassPermissions', 'default'], ['last used']]);
  assert.equal(mode.enumDescriptions.length, mode.enum.length);
  assert.match(mode.enumDescriptions[0], /^The mode you picked last, except Plan and Bypass permissions\./);
  assert.match(mode.enumDescriptions[4], /New conversations start in manual mode instead/);
  assert.doesNotMatch(JSON.stringify(mode), /allowDangerouslySkipPermissions/);
  assert.match(mode.markdownDescription, /`default` is the same as `manual`, not Auto\./);
  assert.deepEqual([props[OLD_BYPASS], KEYS.allowDangerouslySkipPermissions], [undefined, undefined], 'neither declared nor read');
  const e = (k) => ({ affectsConfiguration: (x) => x === k });
  assert.deepEqual([affects(e(KEYS.initialPermissionMode)), affects(e(OLD_BYPASS))], [true, false]);
  assert.match(INDEX, /if \(inner\.engine === 'claude'\) \{\n\s*const set = conv\.setOption\.bind\(conv\);\n\s*conv\.setOption = \(optionId, value, o\) => Promise\.resolve\(o === undefined \? set\(optionId, value\) : set\(optionId, value, o\)\)\.then\(\(r\) => \{\n\s*if \(o && o\.keep === false\) return r;\n\s*Promise\.resolve\(noteClaudeChoice\(context\.globalState, optionId, value, \{ cycle: o \? o\.cycle : undefined \}\)\)/,
    'a Claude Code conversation\'s choices go on to it with what came with them, and are noted once its program took them, unless the change was not the user\'s');
});

test('Claude Code\'s own claudeProcessWrapper and disableLoginPrompt reach the engine: the wrapper from the user\'s or the machine\'s settings only', () => {
  const { processWrapper, loginPromptOff, OFFICIAL } = require('../../src/host/claude-settings');
  const vs = ({ global, workspace, prompt, installed = true, remote } = {}) => ({ extensions: { getExtension: (id) => (installed && id === 'anthropic.claude-code' ? { extensionPath: '/x/anthropic.claude-code-2' } : undefined) },
    env: { remoteName: remote },
    workspace: { isTrusted: true, getConfiguration: (section) => ({
    get: (k, d) => (section === OFFICIAL.section && k === OFFICIAL.noLoginPrompt && prompt !== undefined ? prompt : d),
    inspect: (k) => (section === OFFICIAL.section && k === OFFICIAL.wrapper ? { globalValue: global, workspaceValue: workspace } : undefined) }) } });
  assert.deepEqual([processWrapper(vs({ global: ' /opt/wrap ' })), processWrapper(vs({ workspace: '/repo/wrap' })), processWrapper(vs({ global: 3 })), processWrapper(vs())],
    ['/opt/wrap', '', '', ''], 'a folder\'s settings do not choose a program to run, as in Claude Code\'s extension');
  assert.equal(processWrapper(vs({ global: '/Users/me/wrap', installed: false, remote: 'ssh-remote' })), '', 'in a remote window without Claude Code\'s extension the setting is not its machine setting, and is not read');
  assert.deepEqual([loginPromptOff(vs({ prompt: true })), loginPromptOff(vs({ prompt: 'yes' })), loginPromptOff(vs())], [true, false, false]);
  const s = claudeSettings(vs({ global: '/opt/wrap', prompt: true }));
  assert.deepEqual([s.processWrapper, s.disableLoginPrompt], ['/opt/wrap', true]);
  const throws = { workspace: { getConfiguration: () => { throw new Error('gone'); } } };
  assert.deepEqual([processWrapper(throws), loginPromptOff(throws)], ['', false]);
  const e = (k) => ({ affectsConfiguration: (x) => x === k });
  assert.deepEqual([affects(e('claudeCode.claudeProcessWrapper')), affects(e('claudeCode.disableLoginPrompt')), affects(e('claudeCode.selectedModel'))], [true, true, false]);
});
