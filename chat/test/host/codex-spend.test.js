// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The host's side of a Codex page's banner of the model provider's monthly spend (src/host/codex-spend.js, through
 * src/host/codex-composer.js), as Codex's composer has it: the warning at 70% and 85% of a finite limit, which Dismiss
 * puts away in every page until the next threshold, and the banner of a limit reached, read again by Check again and
 * every minute; and the /status box's Monthly spend, as the host hands it to the page.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const X = require('../../src/host/codex-composer');

/* The banner's own part, looked up so that a build without it fails these tests rather than the file. */
let S = null;
try { S = require('../../src/host/codex-spend'); } catch (_) { S = null; }

const settle = () => new Promise((r) => setTimeout(r, 20));
const RESET = Date.UTC(2026, 11, 31, 16, 0);
/* A provider's spend as the engine's providerSpend() gives it, `used` percent of a $5.00 limit. */
const spendAt = (used, more = {}) => ({ provider: 'gateway', name: 'Acme gateway', used: `$${(used / 20).toFixed(2)}`, limit: '$5.00', unlimited: false,
  remainingPercent: 100 - used, usedPercent: used, resetsAt: RESET, reached: false, ...more });

/* A page's part for conversation `id`, with what it posts and the conversation's listeners. */
function make(id, engine) {
  const posts = [];
  const listeners = [];
  const conversation = { id, cwd: '/w', on: (fn) => { listeners.push(fn); return () => {}; } };
  const vscode = { env: {}, Uri: { parse: (u) => u }, window: { showWarningMessage: async () => undefined } };
  const part = X.createCodexComposer({ conversation, engine: () => engine, post: (m) => posts.push(m), vscode });
  return { part, posts, emit: (ev) => listeners.forEach((fn) => fn(ev)), banners: () => posts.filter((m) => m.type === 'codexSpend').map((m) => m.banner) };
}

test('the banner, as Codex\'s composer decides it: a warning at 70% and at 85% of a finite limit, the limit reached, and none below or with no limit', () => {
  assert.ok(S && typeof S.bannerOf === 'function', 'src/host/codex-spend.js gives bannerOf');
  const gone = new Map();
  const of = (sp) => S.bannerOf(sp, 'Test', gone);
  assert.deepEqual([69, 70, 84, 85, 100].map((u) => (of(spendAt(u)) || {}).threshold || null), [null, 70, 70, 85, 85]);
  const warn = of(spendAt(72));
  assert.deepEqual([warn.kind, warn.name, warn.resetsAt], ['warning', 'Acme gateway', RESET]);
  assert.deepEqual(of(spendAt(100, { reached: true })), { kind: 'reached', name: 'Acme gateway', resetsAt: RESET });
  assert.deepEqual(of(spendAt(0, { unlimited: true, limit: '', reached: true })), { kind: 'reached', name: 'Acme gateway', resetsAt: RESET }, 'a limit reached is said even with no cap');
  assert.equal(of(spendAt(90, { unlimited: true, limit: '' })), null, 'no warning without a limit');
  assert.equal(of(null), null);
  gone.set(warn.key, 70);
  assert.deepEqual([of(spendAt(75)), (of(spendAt(86)) || {}).threshold], [null, 85], 'a warning dismissed at 70% comes back at 85%');
  gone.set(warn.key, 85);
  assert.equal(of(spendAt(95)), null, 'and once dismissed at 85% stays away');
  assert.notEqual(of(spendAt(75, { resetsAt: RESET + 31 * 86400e3 })), null, 'until the next billing period');
  assert.notEqual(S.bannerOf(spendAt(75), 'Other', gone), null, 'and on another channel');
});

test('a page hears the banner once it has loaded; Dismiss puts it away in every page of the window, until the next threshold', async () => {
  const at = { a: 72, b: 72 };
  const asked = [];
  const engine = { providerSpend: async (o) => { asked.push([o.sessionId, o.fresh === true]); return { channel: 'Test', spend: spendAt(at[o.sessionId], { provider: 'dismiss-gw' }) }; } };
  const a = make('a', engine);
  const b = make('b', engine);
  a.part.onMessage({ type: 'codexReady' });
  b.part.onMessage({ type: 'codexReady' });
  await settle();
  const first = a.banners().pop();
  assert.ok(first && first.kind === 'warning' && first.threshold === 70 && first.name === 'Acme gateway' && first.resetsAt === RESET, 'the page hears the warning at 70%');
  assert.ok(b.banners().pop(), 'and so does the other page on the same provider');
  a.part.onMessage({ type: 'codexSpendDismiss', key: first.key, threshold: 70 });
  await settle();
  assert.deepEqual([a.banners().pop(), b.banners().pop()], [null, null], 'Dismiss puts it away in both pages');
  const count = a.banners().length;
  a.part.onMessage({ type: 'codexSpendRead' });
  await settle();
  assert.equal(a.banners().length, count, 'a read that changes nothing sends nothing');
  at.a = 86;
  a.part.onMessage({ type: 'codexSpendRead' });
  await settle();
  assert.equal((a.banners().pop() || {}).threshold, 85, 'past 85% the warning is back');
  a.part.dispose();
  b.part.dispose();
});

test('a turn\'s end and Check again read the spend anew, Check again its channel too, and a limit reached is read again every minute', async (t) => {
  t.mock.timers.enable({ apis: ['setInterval'] });
  let reached = true;
  const asked = [];
  const engine = { providerSpend: async (o) => { asked.push(o.channelFresh === true ? 'channel' : o.fresh === true ? 'fresh' : 'kept'); return { channel: 'Test', spend: spendAt(reached ? 100 : 40, { provider: 'reached-gw', reached }) }; } };
  const h = make('c', engine);
  h.part.onMessage({ type: 'codexReady' });
  await settle();
  assert.deepEqual(h.banners().pop(), { kind: 'reached', name: 'Acme gateway', resetsAt: RESET });
  h.emit({ type: 'turnEnd' });
  await settle();
  h.part.onMessage({ type: 'codexSpendRead', fresh: true });
  await settle();
  assert.deepEqual(asked, ['kept', 'fresh', 'channel'], 'a turn\'s end reads the conversation\'s own spend anew, and Check again its channel\'s reading too');
  t.mock.timers.tick(S ? S.REACHED_POLL_MS : 60e3);
  await settle();
  assert.deepEqual(asked.slice(3), ['fresh'], 'a minute later the reached limit is read again, the conversation\'s own spend alone');
  reached = false;
  t.mock.timers.tick(S ? S.REACHED_POLL_MS : 60e3);
  await settle();
  assert.equal(h.banners().pop(), null, 'once spending can go on, the banner goes');
  t.mock.timers.tick(S ? S.REACHED_POLL_MS : 60e3);
  await settle();
  assert.equal(asked.length, 5, 'and it is no longer read every minute');
  h.part.dispose();
});

test('/status hands the page the provider\'s spend, every field checked', () => {
  const st = X.statusForPage({ sessionId: 's', limits: [], spend: { ...spendAt(67), name: 'Acme gateway' } });
  assert.deepEqual(st.spend, { name: 'Acme gateway', used: '$3.35', limit: '$5.00', unlimited: false, remainingPercent: 33, resetsAt: RESET, reached: false });
  assert.deepEqual(X.statusForPage({ spend: { used: '$1.01', limit: '', unlimited: true, remainingPercent: 100, resetsAt: RESET, reached: false, name: 'Acme gateway' } }).spend,
    { name: 'Acme gateway', used: '$1.01', limit: '', unlimited: true, remainingPercent: 100, resetsAt: RESET, reached: false });
  assert.deepEqual([X.statusForPage({ spend: { used: '', limit: '$5.00' } }).spend, X.statusForPage({ spend: { used: '$1.00', limit: '' } }).spend, X.statusForPage({}).spend],
    [null, null, null], 'none without what was spent, or without a limit that is not unlimited');
});
