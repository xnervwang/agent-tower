// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The host's side of a Codex page's `$` list, "+" menu, /status and feedback (src/host/codex-composer.js): what it
 * makes of the engine's answers, the mentions a message may carry, and that feedback goes to OpenAI only after the
 * user's yes; and how the extension offers it (index.js, src/host/engine-source.js).
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const X = require('../../src/host/codex-composer');

const ROOT = path.join(__dirname, '..', '..');
const INDEX = fs.readFileSync(path.join(ROOT, 'index.js'), 'utf8');
const ID = '01a20000-0000-7000-8000-0000000c0001';
const settle = () => new Promise((r) => setTimeout(r, 20));

test('a skill is named as Codex\'s `$` list names it', () => {
  assert.equal(X.skillTitle({ name: 'agent-work-plan:maintain' }), 'Agent Work Plan: Maintain');
  assert.equal(X.skillTitle({ name: 'imagegen', displayName: 'Image Gen' }), 'Image Gen');
  assert.equal(X.skillTitle({ name: 'create-statusline', displayName: 'create-statusline' }), 'Create Statusline');
});

test('the page gets each skill with its source and mention, and the plugins that load', () => {
  const skills = X.skillsForPage([{ name: 'demo', displayName: 'demo', description: 'Says\nhello', source: { label: 'Local file' }, mention: { kind: 'skill', name: 'demo', path: '/d/SKILL.md' } },
    { name: 'broken' }]);
  assert.deepEqual(skills, [{ name: 'demo', title: 'Demo', description: 'Says hello', source: 'Local file', mention: { kind: 'skill', name: 'demo', path: '/d/SKILL.md' } }]);
  assert.deepEqual(X.pluginsForPage([{ id: 'wp@m', description: 'Plans', mention: { kind: 'plugin', name: 'Work plan', path: 'plugin://wp@m' } }, { id: 'off@m', mention: null }]),
    [{ id: 'wp@m', name: 'Work plan', description: 'Plans', mention: { kind: 'plugin', name: 'Work plan', path: 'plugin://wp@m' } }]);
});

test('in the "+" menu, plugins of one name without a description show their ids', () => {
  const m = (id) => ({ kind: 'plugin', name: 'Builder', path: `plugin://${id}` });
  assert.deepEqual(X.pluginsForPage([{ id: 'core@aim', mention: m('core@aim') }, { id: 'pipes@aim', description: 'Pipes', mention: m('pipes@aim') }]).map((p) => p.description), ['core', 'Pipes']);
});

test('a message carries only skill and plugin mentions, once each', () => {
  const skill = { kind: 'skill', name: 'demo', path: '/d/SKILL.md' };
  assert.deepEqual(X.mentionsOf([skill, skill, { kind: 'plugin', name: 'p', path: '/not/plugin' }, { kind: 'plugin', name: 'p', path: 'plugin://p@m' }, { kind: 'file', name: 'f', path: '/f' }, null]),
    [skill, { kind: 'plugin', name: 'p', path: 'plugin://p@m' }]);
});

test('feedback needs a kind of Codex\'s and its details', () => {
  assert.deepEqual(X.feedbackOf({ classification: 'bug', reason: ' It broke ', includeLogs: true }), { classification: 'bug', reason: 'It broke', includeLogs: true });
  assert.match(X.feedbackOf({ classification: 'praise', reason: 'x' }).error, /kind/);
  assert.match(X.feedbackOf({ classification: 'bug', reason: '' }).error, /details/);
});

function composerWith(engine, answer) {
  const posts = [];
  const asked = [];
  const vscode = {
    Uri: { file: (p) => ({ fsPath: p }) },
    window: { showWarningMessage: async (t, o, b) => { asked.push([t, o.detail, b]); return answer; }, showSaveDialog: async () => undefined },
  };
  const c = X.createCodexComposer({ conversation: { id: ID, cwd: '/w' }, engine: () => engine, post: (m) => posts.push(m), vscode });
  return { c, posts, asked };
}

test('feedback is sent to OpenAI only after the user says yes to it', async () => {
  const calls = [];
  const engine = { sendFeedback: async (o) => { calls.push(o); return { feedbackId: 'fb-1' }; }, feedbackKinds: async () => X.FEEDBACK_KINDS };
  const no = composerWith(engine, undefined);
  no.c.onMessage({ type: 'codexFeedback', action: 'send', classification: 'bug', reason: 'It broke' });
  await settle();
  assert.equal(calls.length, 0, 'a no sends nothing');
  assert.equal(no.asked[0][0], 'Send this feedback to OpenAI?');
  assert.deepEqual(no.posts.pop(), { type: 'codexFeedbackDone', ok: false, cancelled: true });
  const yes = composerWith(engine, X.SEND);
  yes.c.onMessage({ type: 'codexFeedback', action: 'send', classification: 'bug', reason: 'It broke', includeLogs: false });
  await settle();
  assert.deepEqual(calls, [{ sessionId: ID, classification: 'bug', reason: 'It broke', includeLogs: false }]);
  assert.deepEqual(yes.posts.pop(), { type: 'codexFeedbackDone', ok: true, feedbackId: 'fb-1' }, 'the dialog turns into the Feedback submitted box with the report\'s ID');
  assert.doesNotMatch(yes.asked[0][1], /diagnostic logs/, 'the question names the logs only when they go');
});

test('Codex saying its skills or plugins changed has the page read them again', async () => {
  let fire = null;
  const engine = { onDidChangeCodexSettings: (fn) => { fire = fn; return { dispose() { fire = null; } }; }, skillList: async () => ({ skills: [] }) };
  const { c, posts } = composerWith(engine);
  c.onMessage({ type: 'codexSkills', seq: 1 });
  await settle();
  fire({ what: 'skills' });
  fire({ what: 'hooks' });
  assert.deepEqual(posts.filter((m) => m.type === 'codexStale'), [{ type: 'codexStale', what: 'skills' }]);
  c.dispose();
  assert.equal(fire, null);
});

test('without the engine, the page is told so rather than left waiting', async () => {
  const { c, posts } = composerWith(null);
  c.onMessage({ type: 'codexSkills', seq: 2 });
  await c.run('status');
  await settle();
  assert.deepEqual(posts.map((m) => [m.type, m.error]), [['codexSkills', 'Codex has not started yet.'], ['codexStatus', 'Codex has not started yet.']]);
  assert.deepEqual(c.pageCommands(), [], 'and it offers no command it cannot run');
});

test('a Codex chat tab gets the part and its commands', () => {
  assert.match(INDEX, /const cxComposer = conv\.engine === 'codex' \? createCodexComposer\(/);
  assert.match(INDEX, /codexComposer: cxComposer \|\| undefined,/);
  assert.match(INDEX, /if \(cxComposer && cxComposer\.runs\(name\)\) return cxComposer\.run\(name\);/);
  assert.match(INDEX, /if \(cxComposer\) cxComposer\.dispose\(\);/, 'and lets go of it with the tab');
});

test('each speed is a slash command typed by its id with Codex\'s words, the one in use saying how to turn it off', () => {
  const st = { available: true, selected: 'fast', tiers: [{ id: 'fast', kind: 'fast', name: 'Fast', description: '1.5x speed, increased usage' },
    { id: 'ultrafast', kind: 'ultrafast', name: 'Ultrafast', description: 'The fastest available responses for latency-sensitive work' }, { id: 'status', name: 'Clash' }, { id: 'bad id', name: 'Bad' }] };
  assert.deepEqual(X.speedCommands(st).map((c) => [c.name, c.description, c.icon]), [['fast', 'Turn off Fast and return to standard speed', 'zap'],
    ['ultrafast', 'The fastest available responses for latency-sensitive work', 'rocket']], 'a speed named as one of the page\'s commands, or not as a command, is left out');
  assert.equal(X.speedCommands({ ...st, selected: null })[0].description, '1.5x speed, increased usage');
  assert.deepEqual(X.speedCommands({ available: true, selected: null, tiers: [{ id: 'priority', kind: 'fast', name: 'Fast', description: '1.5x speed, increased usage' }] })
    .map((c) => [c.name, c.icon]), [['fast', 'zap']], 'Fast is typed as /fast whatever its id, as Codex\'s composer tells it by its kind');
  assert.deepEqual(X.speedCommands({ ...st, available: false }), [], 'none without a sign-in that has speeds');
  assert.deepEqual(X.speedsForPage(st).tiers.map((t) => t.id), ['fast', 'ultrafast', 'status', 'bad id']);
  assert.deepEqual(X.speedCommands({ available: true, selected: null, tiers: [{ id: 'flex', kind: null, name: 'Flex', description: 'Cheaper, slower' }] })
    .map((c) => [c.name, c.icon]), [['flex', '']], 'a speed of no kind Codex draws an icon for has none');
  assert.deepEqual(X.speedsForPage({ available: true, selected: null, tiers: [{ id: 'priority', kind: 'fast', name: 'Fast', description: '' }, { id: 'flex', kind: null, name: 'Flex', description: '' }] }).tiers
    .map((t) => [t.command, t.kind, t.name]), [['fast', 'fast', 'Fast'], ['flex', null, 'Flex']], 'each speed with the command it is typed as, whose row the page titles by its name');
  assert.deepEqual(X.speedsForPage({ available: true, tiers: [] }), { available: false, tiers: [], selected: null });
});

test('the banner gets the retiring model and its replacement, or nothing', () => {
  assert.deepEqual(X.upgradeForPage({ model: 'gpt-test', modelName: 'GPT Test', replacement: { model: 'gpt-next', displayName: 'GPT Next' }, retirementAt: 5, hasRetired: false }),
    { model: 'gpt-test', modelName: 'GPT Test', replacement: { model: 'gpt-next', displayName: 'GPT Next' }, retirementAt: 5, hasRetired: false });
  assert.equal(X.upgradeForPage(null), null);
  assert.equal(X.upgradeForPage({ model: 'x', replacement: {} }), null);
});
