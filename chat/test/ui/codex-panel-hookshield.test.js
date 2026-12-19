// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The window installs, loads and trusts the work plan plugin with an app-server of its own (src/host/codex-work-plan.js),
 * which tells the app-server of the open conversations nothing. So once the work plan lists other hooks waiting for
 * trust, the open Codex pages with no message waiting read Review hooks again (src/host/codex-hooks.js followPlan, as
 * chat/index.js wires it): after an install the button comes with how many, a changed plugin changes the number, a
 * trust takes it away. Hooks listed as they were are not read again, and the pages of one channel and folder share one
 * read. A page whose message waits for the first pass reads the hooks once that wait ends
 * (chat/test/ui/codex-panel-hookwait.test.js). The conversations' engine is a stand-in whose hooks/list answers from what
 * the stand-in Codex of the work plan holds, as Codex's reads them from disk on each call.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const fake = require('../host/fake-vscode');
const { fakeEngine, PY, HOOK } = require('../host/fake-codex-engine');
const { createCodexWorkPlan, COMMANDS } = require('../../src/host/codex-work-plan');
const { createConfigReload } = require('../../src/host/codex-config-reload');
const gate = require('../../src/host/codex-turn-gate');
const { createCodexHooks, followPlan } = require('../../src/host/codex-hooks');
const HK = require('../../media/codex-hooks.js');

const QUESTION = 'Trust the work plan hooks in Codex?';
const tmp = () => fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'na-cx-hookshield-')));
const later = () => { let resolve; const p = new Promise((a) => { resolve = a; }); return { p, resolve }; };
const tick = () => new Promise((r) => setImmediate(r));
/* Lets the event loop turn until `cond()` holds, at most `turns` times: the stand-ins answer at once, so this waits
   for no clock. */
async function until(cond, turns = 200) { for (let i = 0; i < turns && !cond(); i++) await tick(); assert.ok(cond(), 'what was waited for came'); }
const shown = (n) => `Review hooks · ${n} ${n === 1 ? 'needs' : 'need'} approval`;

function fakeEl(tag = 'div') {
  const e = {
    tagName: String(tag).toUpperCase(), children: [], parent: null, className: '', attrs: {}, listeners: {}, title: '', type: '', _text: '',
    get textContent() { return this._text + this.children.map((c) => (typeof c === 'string' ? c : c.textContent)).join(''); },
    set textContent(t) { this._text = String(t); this.children = []; },
    get classList() {
      const self = this;
      const list = () => self.className.split(/\s+/).filter(Boolean);
      return { add: (...c) => { self.className = [...new Set([...list(), ...c])].join(' '); }, contains: (c) => list().includes(c) };
    },
    append(...kids) { for (const k of kids) { if (k && typeof k === 'object') { if (k.parent) k.remove(); k.parent = this; } this.children.push(k); } },
    remove() { if (this.parent) { this.parent.children = this.parent.children.filter((c) => c !== this); this.parent = null; } },
    setAttribute(k, v) { this.attrs[k] = String(v); },
    getAttribute(k) { return Object.prototype.hasOwnProperty.call(this.attrs, k) ? this.attrs[k] : null; },
    addEventListener(t, fn) { (this.listeners[t] = this.listeners[t] || []).push(fn); },
  };
  return e;
}
const el = (tag, cls, text) => { const e = fakeEl(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const icon = (name) => el('span', `codicon codicon-${name}`);

/* A hook of the user's own, trusted long ago: hooks/list has it whatever the plugin does. */
const USER_HOOK = { key: 'user:hooks.json:stop:0:0', eventName: 'stop', command: 'echo done', trustStatus: 'trusted', enabled: true, currentHash: 'sha256:u', source: 'user' };

/*
 * The window as chat/index.js wires it, its first pass held by its look for Python until `pass.resolve()`: the work
 * plan on a stand-in Codex, Codex reading config.toml again once the hooks are trusted, the turn gate and trust wait,
 * and followPlan over the open pages. `engine` is the conversations' engine; `reads` names the folder of each hooks/list
 * it answered. page(id, cwd, channel) opens a Codex page that has loaded: its host part (codex-hooks.js) drawing into
 * the page's (media/codex-hooks.js); shield() is the hover of its Review hooks button, or null without one.
 */
function make() {
  const { vscode, control } = fake.create();
  const codexHome = tmp();
  const f = fakeEngine(codexHome);
  vscode.window.setStatusBarMessage = () => ({ dispose() {} });
  vscode.workspace.openTextDocument = async (uri) => ({ uri });
  vscode.window.showTextDocument = async () => ({});
  const pass = later();
  const listeners = new Set();
  const reads = [];
  const engine = {
    hookList: async (o) => { reads.push(o.cwd); return { hooks: [USER_HOOK, ...(f.st.loaded ? f.st.review.map((h) => ({ ...h, enabled: true, source: 'plugin' })) : [])] }; },
    onDidChangeCodexSettings: (fn) => { listeners.add(fn); return { dispose: () => listeners.delete(fn) }; },
    /* As the engine's: each app-server reads config.toml again, and the settings part says the hooks changed. */
    reloadUserConfig: async () => { for (const fn of [...listeners]) fn({ what: 'hooks', channel: 'Codex' }); return { reloaded: ['Codex'], failed: [] }; },
  };
  const trustReload = gate.createTrustReload(createConfigReload({ engine: () => engine }));
  const plan = createCodexWorkPlan({ vscode, storage: tmp(), open: f.open, find: () => pass.p.then(() => PY), home: tmp(),
    env: { ...process.env, CODEX_HOME: codexHome }, onTrusted: () => trustReload.run() });
  const wait = gate.createTrustWait();
  const from = wait.from(plan);
  const chats = new Set();
  const follow = followPlan(plan, () => chats, (conv) => wait.state(conv).checking === true);
  const pages = [];
  async function page(id, cwd, channel = '') {
    const conv = { id, cwd, sent: [], send: async (text) => { conv.sent.push(text); return 'sent'; },
      options: () => (channel ? [{ id: 'channel', name: 'Channel', value: channel, values: [] }] : []) };
    gate.gateTurns(conv, async () => { await plan.beforeTurn(); await trustReload.settled(); }, wait);
    const view = HK.create({ api: { postMessage() {} }, el, icon, tools: el('div', 'tools'), input: { focus() {} } });
    const part = createCodexHooks({ conversation: conv, engine: () => engine, post: (m) => view.onMessage(m), vscode });
    const chat = { conversation: conv, disposed: false, codexComposer: { onMessage: (m) => part.onMessage(m) } };
    chats.add(chat);
    await part.ready();
    const p = { conv, part, shield: () => { const b = view.button(); return b ? b.title : null; } };
    pages.push(p);
    return p;
  }
  const end = () => { follow.dispose(); from.dispose(); plan.dispose(); for (const p of pages) p.part.dispose(); };
  return { vscode, control, f, plan, wait, engine, reads, page, pass, end };
}
/* The window's first pass, let go: it installs the plugin and lists its hooks, asking nothing. */
async function firstPass(t) {
  const started = t.plan.start();
  t.pass.resolve();
  await started;
  await t.plan.whenIdle();
}
const sorted = (a) => a.slice().sort();

test('the window\'s first pass installs the plugin: an open Codex page with no message waiting reads its hooks again and Review hooks says how many, one read for each folder', async () => {
  const t = make();
  t.f.st.review = [HOOK(0), HOOK(1)];
  const a = await t.page('a', '/w');
  const b = await t.page('b', '/w');
  const c = await t.page('c', '/other');
  assert.deepEqual([a.shield(), b.shield(), c.shield(), t.reads.length], [null, null, null, 3], 'read as they load, before the plugin is in Codex: no hook waits');

  const started = t.plan.start();
  const d = await t.page('d', '/w');
  const sending = d.conv.send('hello');
  assert.deepEqual(t.wait.state(d.conv), { checking: true }, 'a message from the fourth page waits for the pass');
  t.reads.length = 0;
  t.pass.resolve();
  await until(() => a.shield() !== null && b.shield() !== null && c.shield() !== null);
  assert.deepEqual([a.shield(), b.shield(), c.shield()], [shown(2), shown(2), shown(2)], 'the button comes with how many wait');
  assert.deepEqual(sorted(t.reads), ['/other', '/w'], 'one hooks/list for each folder, which its pages share, and none for the page whose message waits');
  assert.equal(d.shield(), null, 'that page reads them once its wait ends');
  assert.equal(await sending, 'sent', 'the message goes without waiting for the trust the pages ask for');
  assert.ok(t.plan.trustAsk(), 'the pages ask for it once the message is about to start a turn');
  await started;
  await t.plan.whenIdle();
  assert.deepEqual(sorted(t.reads), ['/other', '/w'], 'no hooks are read again when the pages ask for trust');
  t.end();
});

test('the hooks listed again as they were are not read again; a changed plugin changes the number', async () => {
  const t = make();
  t.f.st.review = [HOOK(0), HOOK(1)];
  const a = await t.page('a', '/w');
  await firstPass(t);
  await until(() => a.shield() !== null);
  t.reads.length = 0;

  t.control.setConfig('agentTower.tokenMode', 'interface');
  await t.plan.whenIdle();
  t.control.setConfig('agentTower.tokenMode', undefined);
  await t.plan.whenIdle();
  assert.ok(t.f.names().filter((n) => n === 'pluginTokenMode').length >= 3, 'the plugin went out with Interface features and was loaded again by the window');
  await t.control.state.handlers[COMMANDS.install]();
  await t.plan.whenIdle();
  await tick();
  assert.deepEqual([t.reads, a.shield()], [[], shown(2)], 'loaded again and installed again with the same hooks waiting: nothing is read');

  t.f.st.review = [HOOK(0), HOOK(1), HOOK(2)];
  await t.control.state.handlers[COMMANDS.install]();
  await t.plan.whenIdle();
  await until(() => a.shield() === shown(3));
  assert.deepEqual(t.reads, ['/w'], 'one more waits after the install: read once, and the button says so');
  t.end();
});

test('once the work plan hooks are trusted, Review hooks goes from every open page', async () => {
  const t = make();
  t.f.st.review = [HOOK(0), HOOK(1)];
  const a = await t.page('a', '/w');
  const c = await t.page('c', '/other');
  await firstPass(t);
  await until(() => a.shield() !== null && c.shield() !== null);
  t.reads.length = 0;
  t.control.state.answers.push([QUESTION, 'Trust them']);
  assert.equal(await t.control.state.handlers[COMMANDS.trust](), true);
  await t.plan.whenIdle();
  await until(() => a.shield() === null && c.shield() === null && t.reads.length >= 4);
  assert.equal(t.f.calls.filter((x) => x[0] === 'trustPluginHooks').length, 1, 'trusted by the work plan\'s own app-server');
  assert.deepEqual(sorted(t.reads), ['/other', '/other', '/w', '/w'],
    'read once as the work plan lists none waiting, once as Codex has read config.toml again: one read for each folder each time');
  t.end();
});

test('the window\'s word reads nothing for a page that has not loaded; reads of two channels, or made apart, are not shared', async () => {
  const reads = [];
  const engine = { hookList: async (o) => { reads.push([o.sessionId, o.cwd]); return { hooks: [] }; } };
  const posted = [];
  const part = (id, channel) => createCodexHooks({ conversation: { id, cwd: '/w', options: () => (channel ? [{ id: 'channel', value: channel }] : []) },
    engine: () => engine, post: (m) => posted.push([id, m]), vscode: {} });
  const one = part('one', 'Codex');
  const two = part('two', 'Codex');
  const other = part('other', 'Second');
  assert.equal(one.onMessage({ type: 'codexHooksRead' }), true, 'the word is taken');
  assert.equal(reads.length, 0, 'but the page has not loaded, and reads them as it does');
  await Promise.all([one.ready(), two.ready(), other.ready()]);
  assert.deepEqual(reads.map((r) => r[0]), ['one', 'other'], 'read together, the two pages of one channel and folder share a read; another channel reads its own');
  assert.deepEqual(posted.map((p) => p[0]), ['one', 'two', 'other'], 'and every page is told');
  one.onMessage({ type: 'codexHooksRead' });
  await tick();
  two.onMessage({ type: 'codexHooksRead' });
  await tick();
  assert.deepEqual(reads.map((r) => r[0]), ['one', 'other', 'one', 'two'], 'read apart, each reads its own');
  for (const p of [one, two, other]) p.dispose();
});
