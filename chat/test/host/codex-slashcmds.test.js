// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The host's side of a Codex page's own slash commands and banners (src/host/codex-composer.js), as Codex's composer
 * has them: the commands' words, /persistent's list, /approve in Approve for me mode with its answer for a toast,
 * /memories and its switch, the retiring model's banner kept dismissed for every conversation, the usage banner,
 * Retry and Don’t show again of a reply Codex holds back, and the /status box's Alert.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const X = require('../../src/host/codex-composer');

const ID = '01a20000-0000-7000-8000-0000000c0002';
const settle = () => new Promise((r) => setTimeout(r, 20));

function memoOf() {
  const kept = new Map();
  return { kept, get: (k, d) => (kept.has(k) ? kept.get(k) : d), update: async (k, v) => { kept.set(k, v); } };
}

/* The part for a conversation `conv` and an engine `engine`, with what it posts and what it asks in VS Code. */
function make({ conv = {}, engine = {}, memo = memoOf(), answer } = {}) {
  const posts = [];
  const asked = [];
  let changed = 0;
  const listeners = [];
  const conversation = { id: ID, cwd: '/w', on: (fn) => { listeners.push(fn); return () => {}; }, ...conv };
  const vscode = { env: {}, Uri: { parse: (u) => u }, window: { showWarningMessage: async (t, o, ...b) => { asked.push([t, o && o.detail, b]); return answer; } } };
  const part = X.createCodexComposer({ conversation, engine: () => engine, post: (m) => posts.push(m), vscode, memo, onCommands: () => { changed++; } });
  return { part, posts, asked, memo, emit: (ev) => listeners.forEach((fn) => fn(ev)), changes: () => changed,
    last: (type) => [...posts].reverse().find((m) => m.type === type), names: () => part.pageCommands().map((c) => c.name) };
}

test('the page\'s own commands are in Codex\'s words', async () => {
  const h = make({ engine: { statusInfo: async () => ({}), sendFeedback: async () => ({}) } });
  const cmds = h.part.pageCommands();
  assert.deepEqual(cmds.map((c) => [c.name, c.description]), [['status', 'Show chat ID, context usage, and rate limits'], ['feedback', 'Send feedback about this chat']]);
  assert.equal(X.PERSISTENT.description, 'Keep working on long-running tasks');
  assert.equal(X.MEMORIES.description, '', 'Codex\'s /memories has no description');
});

const MODELS = [{ id: 'gpt-next', model: 'gpt-next', displayName: 'GPT Next', current: false }];

test('/persistent lists the models with the persistent effort for the page, even one, unless the conversation\'s own has it', async () => {
  const used = [];
  const conv = { usePersistent: async (m) => { used.push(m === undefined ? '(its own)' : m); return 'gpt-next'; } };
  const h = make({ conv, engine: { persistentModels: async () => ({ models: MODELS }) } });
  h.part.onMessage({ type: 'codexReady' });
  await settle();
  assert.equal(h.names().includes('persistent'), true);
  await h.part.run('persistent');
  assert.deepEqual(h.last('codexPersistentModels'), { type: 'codexPersistentModels', models: [{ model: 'gpt-next', name: 'GPT Next' }] });
  assert.deepEqual([used, h.asked], [[], []], 'nothing is switched, and nothing asked in VS Code');
  h.part.onMessage({ type: 'codexUsePersistent', model: 'gpt-next' });
  h.part.onMessage({ type: 'codexUsePersistent', model: 'gpt-unknown' });
  await settle();
  assert.deepEqual(used, ['gpt-next'], 'the model picked is put on; one not listed is not');
  assert.deepEqual(h.posts.filter((m) => m.type === 'note'), [], 'and nothing is said once it is on');
  const own = make({ conv, engine: { persistentModels: async () => ({ models: [{ ...MODELS[0], current: true }] }) } });
  own.part.onMessage({ type: 'codexReady' });
  await settle();
  await own.part.run('persistent');
  assert.deepEqual([used, own.last('codexPersistentModels')], [['gpt-next', '(its own)'], undefined], 'the conversation\'s own model is put on straight away');
});

test('/approve is offered in Approve for me mode only, and an approval is answered for a toast in Codex\'s words', async () => {
  let mode = 'ask';
  let list = [{ reviewId: 'rv-1', action: 'rm -rf /tmp/x', rationale: 'Not asked for.', riskLevel: 'high', at: 1 }];
  const h = make({ conv: { options: () => [{ id: 'mode', value: mode, values: [] }], deniedReviews: async () => list,
    approveDenied: async (id) => { if (id !== 'rv-1') throw new Error('Codex has no denied action of that review in this conversation.'); list = []; return true; } } });
  h.part.onMessage({ type: 'codexReady' });
  await settle();
  assert.equal(h.names().includes('approve'), false, 'not in Ask for approval mode');
  const before = h.changes();
  mode = 'auto-review';
  h.emit({ type: 'options', options: [] });
  assert.deepEqual([h.names().includes('approve'), h.changes() > before], [true, true], 'the page is told once the mode is Approve for me');
  h.part.onMessage({ type: 'codexApproveDenied', reviewId: 'rv-1' });
  await settle();
  assert.deepEqual(h.last('codexApproveDone'), { type: 'codexApproveDone', reviewId: 'rv-1', ok: true, text: 'Approval recorded' });
  h.part.onMessage({ type: 'codexApproveDenied', reviewId: 'rv-2' });
  await settle();
  assert.deepEqual(h.last('codexApproveDone'), { type: 'codexApproveDone', reviewId: 'rv-2', ok: false, text: 'Could not record auto-review approval' });
  assert.deepEqual(h.posts.filter((m) => m.type === 'note'), [], 'no note with the reason');
});

test('/memories is offered while Codex\'s memories feature is on; its Generate memories is set for the conversation', async () => {
  const modes = [];
  let fail = false;
  let feature = true;
  const engine = { personalization: async () => ({ memories: { available: true, featureEnabled: feature, use: true, generate: true } }) };
  const h = make({ engine, conv: { setMemoryMode: async (m) => { if (fail) throw new Error('no'); modes.push(m); } } });
  h.part.onMessage({ type: 'codexReady' });
  await settle();
  assert.equal(h.names().includes('memories'), true);
  await h.part.run('memories');
  assert.deepEqual(h.last('codexMemoriesOpen'), { type: 'codexMemoriesOpen', use: true, generate: true, started: true });
  h.part.onMessage({ type: 'codexMemoryMode', enabled: false });
  await settle();
  assert.deepEqual([modes, h.last('codexMemoriesDone')], [['disabled'], { type: 'codexMemoriesDone', use: true, generate: false, started: true }]);
  await h.part.run('memories');
  assert.equal(h.last('codexMemoriesOpen').generate, false, 'the box opens again as it was set');
  fail = true;
  h.part.onMessage({ type: 'codexMemoryMode', enabled: true });
  await settle();
  assert.deepEqual(h.last('codexMemoriesDone'), { type: 'codexMemoriesDone', use: true, generate: false, started: true }, 'a failure puts the switch back');
  h.part.onMessage({ type: 'codexMemoryMode', use: false });
  await settle();
  assert.equal(h.last('codexMemoriesDone').use, true, 'Use memories does not change once the conversation has started');
  feature = false;
  const off = make({ engine });
  off.part.onMessage({ type: 'codexReady' });
  await settle();
  assert.equal(off.names().includes('memories'), false, 'not while the feature is off');
});

test('a conversation that keeps its own memories switches gives them to the box, Use memories until its first turn', async () => {
  let own = { useMemories: true, generateMemories: false, started: false };
  const calls = [];
  const conv = { memories: () => ({ ...own }), setMemories: async (c) => { calls.push(c); own = { ...own, ...c }; return true; },
    setMemoryMode: async (m) => { calls.push(m); own = { ...own, generateMemories: m === 'enabled' }; } };
  const engine = { personalization: async () => ({ memories: { available: true, featureEnabled: true, use: false, generate: true } }) };
  const h = make({ engine, conv });
  h.part.onMessage({ type: 'codexReady' });
  await settle();
  await h.part.run('memories');
  assert.deepEqual(h.last('codexMemoriesOpen'), { type: 'codexMemoriesOpen', use: true, generate: false, started: false });
  h.part.onMessage({ type: 'codexMemoryMode', use: false });
  await settle();
  assert.deepEqual([calls, h.last('codexMemoriesDone')], [[{ useMemories: false }], { type: 'codexMemoriesDone', use: false, generate: false, started: false }]);
  h.part.onMessage({ type: 'codexMemoryMode', enabled: true });
  await settle();
  assert.deepEqual([calls.slice(1), h.last('codexMemoriesDone').generate], [['enabled'], true]);
});

test('the suggestion of Approve for me answered, or turned off, lets the engine start its own turns again', async () => {
  const kept = [];
  const listeners = [];
  const memo = memoOf();
  const h = make({ memo, conv: { dismissNudge: (keep) => { kept.push(keep); }, on: (fn) => { listeners.push(fn); return () => {}; } } });
  assert.deepEqual(kept, [], 'nothing is said to a conversation while Keep manual approvals was never chosen');
  h.part.onMessage({ type: 'codexNudgeDismiss' });
  h.part.onMessage({ type: 'codexNudgeOff' });
  assert.deepEqual(kept, [false, true], 'Approve for me lets the conversation count for the next suggestion; Keep manual approvals ends its counting');
  await settle();
  listeners.forEach((fn) => fn({ type: 'other', kind: 'autoReviewNudge', id: 'n1' }));
  assert.deepEqual(kept, [false, true, true], 'a suggestion that comes once it is off holds nothing back and ends the counting');
  assert.deepEqual(h.last('codexNudge'), { type: 'codexNudge', off: true }, 'and its page draws no card for it');
  const later = [];
  make({ memo, conv: { id: 'another', dismissNudge: (keep) => { later.push(keep); } } });
  assert.deepEqual(later, [true], 'a conversation opened once Keep manual approvals was chosen counts nothing from the start');
});

test('Keep manual approvals in one page takes the suggestion away in every other open Codex page, as Codex\'s panel does', async () => {
  const memo = memoOf();
  const asked = { a: [], b: [], c: [] };
  const listeners = [];
  const a = make({ memo, conv: { id: 'a', dismissNudge: (keep) => { asked.a.push(keep); } } });
  const b = make({ memo, conv: { id: 'b', dismissNudge: (keep) => { asked.b.push(keep); }, on: (fn) => { listeners.push(fn); return () => {}; } } });
  const c = make({ memo, conv: { id: 'c', dismissNudge: (keep) => { asked.c.push(keep); } } });
  c.part.dispose();
  b.part.onMessage({ type: 'codexReady' });
  assert.deepEqual(b.last('codexNudge'), { type: 'codexNudge', off: false });
  a.part.onMessage({ type: 'codexNudgeOff' });
  assert.deepEqual([asked.a, asked.b, asked.c], [[true], [true], []], 'the other open conversation ends its counting and takes back the suggestion it shows; a closed page is not asked');
  assert.deepEqual(b.last('codexNudge'), { type: 'codexNudge', off: true }, 'and its page draws no card any more');
  await settle();
  listeners.forEach((fn) => fn({ type: 'other', kind: 'autoReviewNudge', id: 'n1', withdrawn: true }));
  assert.deepEqual(asked.b, [true], 'the row of a suggestion taken back is no new suggestion');
  a.part.dispose();
  b.part.dispose();
});

const UPGRADE = { model: 'gpt-test', modelName: 'GPT Test', replacement: { model: 'gpt-next', displayName: 'GPT Next' }, retirementAt: null, hasRetired: false };

test('a retiring model\'s banner dismissed in one conversation is kept in the global state and not sent to another', async () => {
  const memo = memoOf();
  const engine = { modelUpgrade: async () => UPGRADE };
  const conv = { getModel: () => 'codex/gpt-test' };
  const a = make({ engine, conv, memo });
  a.part.onMessage({ type: 'codexReady' });
  await settle();
  assert.equal(a.last('codexUpgrade').upgrade.model, 'gpt-test');
  a.part.onMessage({ type: 'codexUpgradeDecided', model: 'gpt-test', replacement: 'gpt-next' });
  await settle();
  assert.deepEqual(memo.kept.get(X.UPGRADE_KEY), ['gpt-test>gpt-next']);
  assert.match(X.UPGRADE_KEY, /^agentTower\.chat\./);
  const b = make({ engine, conv: { ...conv, id: 'another' }, memo });
  b.part.onMessage({ type: 'codexReady' });
  await settle();
  assert.equal(b.last('codexUpgrade').upgrade, null);
});

test('the usage banner Codex\'s backend gives is sent to the page, read again when the account changes', async () => {
  /* Every listener of the account's changes: the header's part listens too. */
  const listeners = [];
  const fire = () => { for (const fn of listeners) fn(); };
  let upsell = { banner_type: 'plus_rate_limit_reached', title: 'You hit your limit', description: 'Try again at {time}', reset_at: 1797000000, presentation: 'dismissible',
    dismissal_policy: { scope: 'thread' }, ctas: [{ action: 'external_link', label: 'Upgrade', url: 'https://chatgpt.com/upgrade' }, { action: 'bad', label: 'x', url: 'javascript:alert(1)' }] };
  const engine = { rateLimitUpsell: async () => ({ channel: 'Test', upsell }), onDidChangeCodexSettings: () => ({ dispose() {} }), onDidChangeAccountInfo: (fn) => { listeners.push(fn); return { dispose() {} }; } };
  const h = make({ engine });
  h.part.onMessage({ type: 'codexReady' });
  await settle();
  assert.deepEqual(h.last('codexUpsell').upsell, { type: 'plus_rate_limit_reached', title: 'You hit your limit', description: 'Try again at {time}', markdown: '',
    resetAt: 1797000000000, dismissible: true, scope: 'thread', model: '', ctas: [{ action: 'external_link', label: 'Upgrade', url: 'https://chatgpt.com/upgrade', placement: '' },
      { action: 'bad', label: 'x', url: '', placement: '' }], policy: true,
    dismissal: { key: JSON.stringify(['policy', 'plus_rate_limit_reached', null, 'thread', ID]), resetAt: null } });
  upsell = null;
  fire();
  await settle();
  assert.equal(h.last('codexUpsell').upsell, null);
});

test('the usage banner shows while it names no model or the conversation\'s, and its × puts away what Codex keys it by', async () => {
  let model = 'codex/gpt-made-up';
  const upsell = { banner_type: 'model_limit', title: 'Model limit', description: '', reset_at: 1797000000, presentation: 'dismissible', model_slug: 'gpt-made-up-spark', ctas: [] };
  const engine = { rateLimitUpsell: async () => ({ upsell }), onDidChangeCodexSettings: () => ({ dispose() {} }), onDidChangeAccountInfo: () => ({ dispose() {} }) };
  const h = make({ engine, conv: { getModel: () => model } });
  h.part.onMessage({ type: 'codexReady' });
  await settle();
  assert.equal(h.last('codexUpsell').upsell, null, 'another model\'s banner');
  model = 'codex/gpt-made-up-spark';
  h.emit({ type: 'ui.model' });
  await settle();
  const shown = h.last('codexUpsell').upsell;
  assert.equal(shown.title, 'Model limit', 'shown once the conversation is on its model');
  assert.deepEqual(shown.dismissal, { key: JSON.stringify(['reset', 'model_limit']), resetAt: 1797000000000 }, 'without a dismissal policy, its kind for this reset');
  const sent = h.posts.filter((m) => m.type === 'codexUpsell').length;
  h.emit({ type: 'turnStart' });
  await settle();
  assert.equal(h.posts.filter((m) => m.type === 'codexUpsell').length, sent, 'not sent again while nothing changed');
  assert.equal(X.upsellDismissal({ ...X.upsellForPage(upsell), dismissible: false }, ID), null, 'nothing to put away for one that may not be dismissed');
  assert.deepEqual(X.upsellDismissal(X.upsellForPage({ ...upsell, dismissal_policy: { scope: 'account' } }), ID),
    { key: JSON.stringify(['policy', 'model_limit', 'gpt-made-up-spark', 'account', null]), resetAt: null }, 'an account\'s scope is no one conversation\'s');
});

test('Retry of a held reply asks first in Codex\'s words, then sends its message again with the faster model; a failure is said in a toast', async () => {
  const tried = [];
  let fail = false;
  const conv = { retrySafetyBuffered: async (o) => { if (fail) throw new Error('gone'); tried.push(o); } };
  const no = make({ conv });
  no.part.onMessage({ type: 'codexReady' });
  assert.deepEqual(no.last('codexBuffering'), { type: 'codexBuffering', retry: true, off: false });
  no.part.onMessage({ type: 'codexRetryBuffered', turnId: 'turn-7', model: 'gpt-quick' });
  await settle();
  assert.deepEqual(no.asked[0], ['Stop this attempt and retry?', 'Your message will be sent again using gpt-quick, which may be less capable on complex tasks.\n\n'
    + 'This will replace the current attempt in the conversation. Any file changes or other actions already taken will remain.', ['Stop and retry']]);
  assert.deepEqual(tried, [], 'Keep waiting does nothing');
  const yes = make({ conv, answer: 'Stop and retry' });
  yes.part.onMessage({ type: 'codexRetryBuffered', turnId: 'turn-7', model: 'gpt-quick' });
  await settle();
  assert.deepEqual(tried, [{ turnId: 'turn-7', model: 'gpt-quick' }]);
  fail = true;
  yes.part.onMessage({ type: 'codexRetryBuffered', turnId: 'turn-7', model: 'gpt-quick' });
  await settle();
  assert.deepEqual(yes.last('codexToast'), { type: 'codexToast', level: 'danger', text: 'Couldn’t retry with the faster model' });
  yes.part.onMessage({ type: 'codexBufferingOff' });
  await settle();
  assert.deepEqual([yes.memo.kept.get(X.BUFFERING_OFF_KEY), yes.last('codexBuffering').off], [true, true], 'Don’t show again is kept for every conversation');
  const none = make({});
  none.part.onMessage({ type: 'codexReady' });
  assert.equal(none.last('codexBuffering').retry, false, 'no Retry where the conversation cannot retry');
});

test('the /status box gets the limit Codex warns of', () => {
  assert.deepEqual(X.statusForPage({ alert: { severity: 'warning', remainingPercent: 7, usedPercent: 93, windowMins: 10080, window: 'Weekly limit', resetsAt: 0 } }).alert,
    { remainingPercent: 7, window: 'Weekly limit' });
  assert.equal(X.statusForPage({}).alert, null);
});
