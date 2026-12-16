// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * When Learn Claude Code shows (media/learn.js gate): only where Claude Code's panel shows it by default, for the
 * claude.ai account the program keeps while the program sends analytics. The engine's word on it
 * (src/engines/claude/account.js onboardingOf, the `onboarding` of the Account and usage dialog's data), the page's
 * gate that asks the host for it and hides the checklist until the answer says so, and the whole way from the page
 * through the host's part (chat/src/host/claude-extras.js) to the engine. The ids are made up.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const L = require('../../media/learn.js');
const A = require('../../../src/engines/claude/account');
const X = require('../../src/host/claude-extras');
const { stand } = require('../../../test/page-stand');
const { createFakeVscode } = require('./fake-vscode');
const { createFakeConversation } = require('./fake-conversation');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');
const EXTRAS_PAGE = fs.readFileSync(path.join(ROOT, 'media', 'claude-extras.js'), 'utf8');
const SID = '0b1c2d3e-4f50-4a61-8b72-9c83d4e5f607';
const ONE = [{ name: 'Claude Code', program: '', args: [], env: {} }];

const tmpHome = () => fs.mkdtempSync(path.join(os.tmpdir(), 'learn-gate-'));
const write = (file, v) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, JSON.stringify(v)); };
const STORED = { oauthAccount: { emailAddress: 'someone@example.com' } };

/* The engine's Account & usage over a home with `config` as its .claude.json and `settings` as its settings.json. */
function engineAccount({ env = {}, channels = ONE, config = null, settings = null } = {}) {
  const home = tmpHome();
  if (config) write(path.join(home, '.claude.json'), config);
  if (settings) write(path.join(home, '.claude', 'settings.json'), settings);
  return A.createAccount({ channels: () => channels, env, home, managed: '', transcriptOf: () => '', platform: 'linux',
    managedSources: { peek: () => [], onChange: () => ({ dispose() {} }) } });
}
function fakeConv(id = SID) {
  const listeners = new Set();
  const c = {
    id, cwd: '', title: '', info: null, alive: false,
    on(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    emit(ev) { for (const l of [...listeners]) l(ev); },
    programInfo() { return c.info; }, running() { return c.alive; }, channel() { return 'Claude Code'; },
  };
  return c;
}
/* The dialog data's `onboarding` for a conversation over `o`, with `info` its process's answer to initialize. */
function onboarding(o, info = null) {
  const a = engineAccount(o);
  const c = fakeConv();
  a.track(c);
  if (info) { c.info = info; c.alive = true; c.emit({ type: 'options', options: [] }); }
  return a.accountInfo(SID).details.onboarding;
}

test('the engine says the checklist shows for the claude.ai account the program keeps, while the program sends analytics', () => {
  assert.equal(onboarding({ config: STORED }), true, 'the account .claude.json keeps');
  assert.equal(onboarding({ config: STORED, env: { DISABLE_TELEMETRY: '1' } }), false, 'not with analytics off in the environment');
  assert.equal(onboarding({ config: STORED, settings: { env: { CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: 'true' } } }), false, 'nor in the settings');
  assert.equal(onboarding({ config: STORED, env: { DISABLE_TELEMETRY: '0' } }), true, 'a variable set off leaves analytics on');
  assert.equal(onboarding({ config: STORED, env: { CLAUDE_CODE_USE_BEDROCK: '1' } }), false, 'not with Amazon Bedrock');
  assert.equal(onboarding({ config: STORED, channels: [{ name: 'Claude Code', program: '', args: [], env: { CLAUDE_CODE_USE_VERTEX: '1' } }] }), false, 'nor Google Vertex AI set by the channel');
  assert.equal(onboarding({ env: { ANTHROPIC_API_KEY: 'made-up' } }), false, 'not with an API key');
  assert.equal(onboarding({ config: { primaryApiKey: 'made-up' } }), false, 'nor the key a Console account sign-in keeps');
  assert.equal(onboarding({ env: { CLAUDE_CODE_OAUTH_TOKEN: 'made-up' } }), false, 'nor a token in a variable, which the program does not count as the account it keeps');
  assert.equal(onboarding({ env: { ANTHROPIC_AUTH_TOKEN: 'made-up' } }), false, 'nor an auth token');
  assert.equal(onboarding({}), false, 'nor with no sign-in');
  assert.equal(onboarding({ channels: [{ name: 'Claude Code', program: '/opt/wrap', args: [], env: {}, wrapper: true }] }), false,
    'nor while a wrapper decides, until its program says');
});

test('once the program has answered initialize, its answer decides', () => {
  const kept = { account: { tokenSource: 'claude.ai', apiProvider: 'firstParty', subscriptionType: 'pro' }, analytics_disabled: false };
  assert.equal(onboarding({}, kept), true, 'the account it keeps, with analytics on');
  assert.equal(onboarding({}, { ...kept, analytics_disabled: true }), false, 'with analytics off');
  assert.equal(onboarding({}, { account: kept.account }), true, 'an answer that does not say counts as on, as the panel counts it');
  assert.equal(onboarding({ config: STORED }, { account: { apiProvider: 'bedrock' }, analytics_disabled: true }), false, 'Bedrock, whatever .claude.json keeps');
  assert.equal(onboarding({ config: STORED }, { account: { tokenSource: 'CLAUDE_CODE_OAUTH_TOKEN', apiProvider: 'firstParty' }, analytics_disabled: false }), false,
    'a token in a variable');
  assert.equal(onboarding({ config: STORED }, { account: { apiKeySource: 'ANTHROPIC_API_KEY', apiProvider: 'firstParty' } }), false, 'an API key');
  assert.deepEqual([A.onboardingOf(null, null, () => null), A.onboardingOf({ method: 'claudeAi' }, null, () => null)], [false, false],
    'a claude.ai sign-in from a variable is not the account the program keeps');
});

/* A page's two ends for gate(): what it sent, and the host's messages to it. */
function pageEnds() {
  const sent = [];
  const fns = new Set();
  return { sent, post: (m) => sent.push(m), listen: (fn) => fns.add(fn), say: (m) => { for (const fn of [...fns]) fn(m); } };
}

test('the page\'s gate asks the host at once, hears only its own answer, and asks again when the options or the sign-in card change', () => {
  const p = pageEnds();
  const g = L.gate(p);
  const ask = { type: 'claudeDialog', kind: 'usage', seq: L.GATE_SEQ };
  assert.deepEqual(p.sent, [ask]);
  assert.ok(L.GATE_SEQ < 1, 'a number no dialog of the page takes for its own');
  assert.equal(g.now(), false, 'not shown before the host answers');
  let changes = 0;
  g.onChange(() => changes++);
  p.say({ type: 'claudeDialog', kind: 'usage', seq: 1, state: 'ready', data: { onboarding: true } });
  assert.equal(g.now(), false, 'a dialog\'s answer is not the gate\'s');
  p.say({ type: 'claudeDialog', kind: 'usage', seq: L.GATE_SEQ, state: 'ready', data: { onboarding: true } });
  assert.deepEqual([g.now(), changes], [true, 1]);
  p.say({ type: 'claudeDialog', kind: 'usage', seq: L.GATE_SEQ, state: 'ready', data: { onboarding: true } });
  assert.equal(changes, 1, 'the same answer again changes nothing');
  for (const type of ['options', 'claudeSignIn', 'reset']) p.say({ type });
  assert.equal(p.sent.length, 4);
  p.say({ type: 'note', text: 'x' });
  assert.equal(p.sent.length, 4, 'other messages do not ask');
  p.say({ type: 'claudeDialog', kind: 'usage', seq: L.GATE_SEQ, state: 'ready', data: null, error: 'Claude Code has not started yet.' });
  assert.deepEqual([g.now(), changes], [false, 2], 'no data reads as not shown');
});

test('the checklist stays hidden until the gate says it shows, and goes again when it no longer does', () => {
  const doc = stand();
  const proto = Object.getPrototypeOf(doc.createElement('div'));
  proto.append = function append(...kids) { for (const k of kids) this.appendChild(typeof k === 'string' ? Object.assign(doc.createElement('#text'), { textContent: k }) : k); };
  proto.replaceChildren = function replaceChildren(...kids) { for (const c of this.childNodes) c.parentNode = null; this.childNodes = []; this.append(...kids); };
  global.document = doc;
  try {
    const store = { m: new Map(), getItem(k) { return this.m.has(k) ? this.m.get(k) : null; }, setItem(k, v) { this.m.set(k, String(v)); } };
    const el = (tag, cls, text) => { const e = doc.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
    const p = pageEnds();
    const box = doc.createElement('div');
    L.mount(box, { el, icon: () => el('span'), store, since: 0, hidden: () => false, offered: L.gate(p), put() {}, open() {} });
    assert.equal(box.hidden, true, 'hidden before the host answers');
    p.say({ type: 'claudeDialog', kind: 'usage', seq: L.GATE_SEQ, state: 'ready', data: { onboarding: true } });
    assert.equal(box.hidden, false);
    assert.equal(box.all((c) => c.className.startsWith('learn-row')).length, 5);
    p.say({ type: 'claudeDialog', kind: 'usage', seq: L.GATE_SEQ, state: 'ready', data: { onboarding: false } });
    assert.equal(box.hidden, true, 'a sign-in it is not shown for, after a log out or a switch to Bedrock');
    const set = doc.createElement('div');
    const q = pageEnds();
    L.mount(set, { el, icon: () => el('span'), store, since: 0, hidden: () => true, offered: L.gate(q), put() {}, open() {} });
    q.say({ type: 'claudeDialog', kind: 'usage', seq: L.GATE_SEQ, state: 'ready', data: { onboarding: true } });
    assert.equal(set.hidden, true, 'agentTower.chat.hideOnboarding still hides it where it is shown');
  } finally { delete global.document; }
});

test('the page\'s ask goes through the host\'s part to the engine and back, for the account kept and for Bedrock', () => {
  for (const [o, want] of [[{ config: STORED }, true], [{ config: STORED, env: { CLAUDE_CODE_USE_BEDROCK: '1' } }, false]]) {
    const a = engineAccount(o);
    a.track(fakeConv());
    const vscode = createFakeVscode();
    const c = createFakeConversation();
    Object.assign(c, { engine: 'claude', id: SID, cwd: '', readSessionChanges: async () => ({ files: [] }), options: () => [{ id: 'mode', value: 'default' }] });
    const e = { accountInfo: (id) => a.accountInfo(id), onDidChangeAccountInfo: (fn) => a.onDidChangeAccountInfo(fn) };
    const fns = new Set();
    const x = X.createClaudeExtras({ vscode, conversation: c, engine: () => e, post: (m) => { for (const fn of [...fns]) fn(m); }, passesWords: true });
    const g = L.gate({ post: (m) => x.onMessage(m), listen: (fn) => fns.add(fn) });
    assert.equal(g.now(), want, want ? 'shown for the claude.ai account kept' : 'not with Bedrock');
    x.dispose();
  }
});

test('chat.js mounts the checklist behind the gate, and the page\'s dialogs leave the gate\'s answers alone', () => {
  assert.match(PAGE, /const offered = window\.Learn\.gate\(\{ post: \(m\) => api\.postMessage\(m\), listen: \(fn\) => window\.addEventListener\('message', \(e\) => fn\(e\.data\)\) \}\);/);
  assert.match(PAGE, /learnt = window\.Learn\.mount\(\$\('learn'\), \{ el, icon, store, since: learnStart \+ skew, hidden: \(\) => composerSet\.hideOnboarding === true, offered,/);
  assert.match(EXTRAS_PAGE, /if \(!dialog \|\| m\.kind !== dialog\.kind \|\| Number\(m\.seq\) !== dialog\.seq\) return;/);
  assert.match(EXTRAS_PAGE, /dialog = \{ kind, seq: \+\+seq,/, 'their numbers count up from 1');
});
