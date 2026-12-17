// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A message to a Codex conversation, the one its page sends included, waits for the window's first pass to list the
 * work plan hooks (src/host/codex-work-plan.js beforeConversation), as after an update when that pass installs the
 * new plugin, and then for the dialog that asks to trust them. Its page says so the whole time: while the pass runs,
 * that the message waits for the work plan plugin to be set up in Codex; once the pass asks, the dialog's question,
 * with no blank between the two; once the dialog is answered, nothing, and the message goes. Nothing is said while no
 * message waits, nor for a message sent after the hooks were listed. As the line goes the page has the hooks read
 * again, so that Review hooks by its box says the ones the dialog left untrusted. The pass is held by its look for
 * Python, and the dialog is a stand-in that answers only when the check says so.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const fake = require('../host/fake-vscode');
const { fakeEngine, PY, HOOK } = require('../host/fake-codex-engine');
const { createCodexWorkPlan, COMMANDS } = require('../../src/host/codex-work-plan');
const gate = require('../../src/host/codex-turn-gate');
const { createCodexHooks } = require('../../src/host/codex-hooks');

const QUESTION = 'Trust the work plan hooks in Codex?';
const tmp = () => fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'na-cx-hookwait-')));
const later = () => { let resolve; const p = new Promise((a) => { resolve = a; }); return { p, resolve }; };
const tick = () => new Promise((r) => setImmediate(r));
const next = (event) => new Promise((r) => { const d = event((v) => { d.dispose(); r(v); }); });
/* Lets the event loop turn until `cond()` holds, at most `turns` times: the stand-ins answer once released, so this
   waits for no clock. */
async function until(cond, turns = 200) { for (let i = 0; i < turns && !cond(); i++) await tick(); assert.ok(cond(), 'what was waited for came'); }

/*
 * The window as chat/index.js wires it, with its first pass held: the work plan, whose look for Python waits for
 * `pass.resolve()`; Codex's reading of config.toml after a trust (`reloaded()`); the turn gate on a stand-in
 * conversation; and the trust wait that tells its page.
 */
function make() {
  const { vscode, control } = fake.create();
  const codexHome = tmp();
  const f = fakeEngine(codexHome);
  vscode.window.setStatusBarMessage = () => ({ dispose() {} });
  vscode.workspace.openTextDocument = async (uri) => ({ uri });
  vscode.window.showTextDocument = async () => ({});
  const pass = later();
  const reloading = later();
  const trustReload = gate.createTrustReload(() => reloading.p, { ms: 60 * 60 * 1000 });
  const plan = createCodexWorkPlan({ vscode, storage: tmp(), open: f.open, find: () => pass.p.then(() => PY), home: tmp(),
    env: { ...process.env, CODEX_HOME: codexHome }, onTrusted: () => trustReload.run() });
  const wait = gate.createTrustWait();
  const from = wait.from(plan);
  const conv = (name) => {
    const c = { name, sent: [], send: async (text) => { c.sent.push(text); return 'sent'; } };
    gate.gateTurns(c, async () => { await plan.beforeConversation(); await trustReload.settled(); }, wait);
    return c;
  };
  const page = (c) => {
    const heard = new fake.EventEmitter();
    const p = { posted: [], say: (m) => heard.fire(m) };
    p.stop = wait.page(c, { post: (m) => p.posted.push(m), webview: { onDidReceiveMessage: heard.event } });
    /* What the page was told, in order: the question, or 'checking' while it waits for the pass. */
    p.told = () => p.posted.filter((m) => m.type === 'codexTrustWait').map((m) => (m.checking === true ? 'checking' : m.question));
    return p;
  };
  const end = () => { from.dispose(); plan.dispose(); };
  return { vscode, control, f, plan, wait, conv, page, pass, reloaded: () => reloading.resolve(), end };
}
/* An answer for the dialog that asks `match`, given when the check resolves it. */
function answerFor(t, match = QUESTION) { const d = later(); t.control.state.answers.push([match, d.p]); return d; }

test('a message sent while the first pass has not listed the hooks: its page says it waits for the plugin, then names the dialog that pass asks with no blank between, and once answered says nothing and the message goes', async () => {
  const t = make();
  t.f.st.review = [HOOK(0), HOOK(1)];
  const answer = answerFor(t);
  const c = t.conv('first');
  const p = t.page(c);
  const started = t.plan.start();
  await tick();
  await tick();
  assert.deepEqual([t.plan.checking(), p.told()], [false, []], 'a pass is under way, and nothing is said while no message waits');
  const opened = t.plan.beforeConversation();
  assert.deepEqual([t.plan.checking(), p.told()], [true, []], 'a conversation opening waits for it, and its page still says nothing');

  const sending = c.send('hello from the page');
  assert.deepEqual(p.told(), ['checking'], 'the message waits for the pass, and the page says so at once');
  assert.deepEqual(t.wait.state(c), { question: '', checking: true });
  assert.equal(t.wait.line(c), '', 'no dialog is named yet');
  await tick();
  assert.deepEqual(c.sent, [], 'the message waits');

  const asked = next(t.plan.onDidChangeAsking);
  t.pass.resolve();
  assert.equal(await asked, QUESTION, 'the pass installs the plugin and asks about its hooks in a dialog');
  await tick();
  await tick();
  assert.equal(t.plan.checking(), false, 'the pass has listed the hooks');
  assert.deepEqual([p.told(), c.sent], [['checking', QUESTION], []], 'from the plugin straight to the dialog\'s question, the message still waiting');

  const answered = next(t.plan.onDidChangeAsking);
  answer.resolve('Trust them');
  assert.equal(await answered, '');
  assert.deepEqual(p.told(), ['checking', QUESTION, ''], 'the line goes once the dialog is answered');
  t.reloaded();
  assert.equal(await sending, 'sent');
  assert.deepEqual(c.sent, ['hello from the page']);
  await opened;
  await started;
  await t.plan.whenIdle();
  assert.equal(t.f.calls.filter((x) => x[0] === 'trustPluginHooks').length, 1, 'the hooks were trusted');
  await tick();
  assert.deepEqual(p.told(), ['checking', QUESTION, ''], 'and nothing more is said');
  t.end();
});

test('declined, the dialog says nothing more and the message goes on without the hooks, the row above the plan offering to trust them', async () => {
  const t = make();
  t.f.st.review = [HOOK(0)];
  const answer = answerFor(t);
  const c = t.conv('first');
  const p = t.page(c);
  t.plan.start();
  const sending = c.send('hello');
  const asked = next(t.plan.onDidChangeAsking);
  t.pass.resolve();
  await asked;
  await until(() => p.told().length === 2);
  answer.resolve(undefined);
  assert.equal(await sending, 'sent', 'Cancel, or the dialog closed, lets the message go');
  await t.plan.whenIdle();
  assert.deepEqual([p.told(), c.sent, t.f.calls.filter((x) => x[0] === 'trustPluginHooks').length, (t.plan.planNotice() || {}).command],
    [['checking', QUESTION, ''], ['hello'], 0, COMMANDS.trust], 'nothing trusted, the message sent, the line gone, and the row offers Trust');
  t.end();
});

test('a page made while its message waits for the pass is told at once and again once it has loaded; with no hook to trust the line goes as the pass ends, and a later message says nothing', async () => {
  const t = make();
  const c = t.conv('first');
  t.plan.start();
  const sending = c.send('early');
  const p = t.page(c);
  assert.deepEqual(p.told(), ['checking'], 'told at once');
  p.posted.length = 0;
  p.say({ type: 'codexReady' });
  assert.deepEqual(p.told(), ['checking'], 'and again once it has loaded');
  t.reloaded();
  t.pass.resolve();
  assert.equal(await sending, 'sent', 'with every hook trusted, the message goes once the pass has listed them');
  await t.plan.whenIdle();
  await until(() => p.told().length === 2);
  assert.deepEqual(p.told(), ['checking', ''], 'the line goes, no dialog having been asked');

  const other = t.page(t.conv('other'));
  await c.send('later');
  await tick();
  assert.deepEqual([c.sent, p.told(), other.told()], [['early', 'later'], ['checking', ''], []], 'once the hooks are listed, a message goes with nothing said');
  t.end();
});

test('a trust wait whose work plan cannot say whether a pass runs names only the dialog', () => {
  const wait = gate.createTrustWait();
  const c = {};
  const posted = [];
  const stop = wait.page(c, { post: (m) => posted.push(m) });
  const from = wait.from({ asking: () => '', onDidChangeAsking: () => ({ dispose() {} }) });
  const end = wait.hold(c);
  assert.deepEqual([wait.state(c), posted], [{ question: '' }, []]);
  end();
  from.dispose();
  stop();
});

/* ---- the page ---- */

function fakeEl(tag = 'div') {
  const e = {
    tagName: String(tag).toUpperCase(), children: [], parent: null, className: '', attrs: {}, hidden: false, _text: '', listeners: {},
    get textContent() { return this._text + this.children.map((k) => (typeof k === 'string' ? k : k.textContent)).join(''); },
    set textContent(v) { this._text = String(v); this.children = []; },
    get classList() {
      const self = this;
      const list = () => self.className.split(/\s+/).filter(Boolean);
      return {
        add: (...c) => { self.className = [...new Set([...list(), ...c])].join(' '); },
        remove: (...c) => { self.className = list().filter((x) => !c.includes(x)).join(' '); },
        toggle: (c, on) => { const has = list().includes(c); const want = on === undefined ? !has : !!on; if (want !== has) (want ? self.classList.add(c) : self.classList.remove(c)); return want; },
        contains: (c) => list().includes(c),
      };
    },
    append(...kids) { for (const k of kids) { if (k && typeof k === 'object') { if (k.parent) k.remove(); k.parent = this; } this.children.push(k); } },
    prepend(...kids) { for (const k of kids.reverse()) { if (k && typeof k === 'object') { if (k.parent) k.remove(); k.parent = this; } this.children.unshift(k); } },
    replaceChildren(...kids) { this.children = []; this._text = ''; this.append(...kids); },
    insertBefore(k, ref) { if (k.parent) k.remove(); k.parent = this; const i = this.children.indexOf(ref); if (i < 0) this.children.push(k); else this.children.splice(i, 0, k); },
    before(k) { if (this.parent) this.parent.insertBefore(k, this); },
    get previousElementSibling() { if (!this.parent) return null; const kids = this.parent.children.filter((c) => c && typeof c === 'object'); return kids[kids.indexOf(this) - 1] || null; },
    remove() { if (this.parent) { this.parent.children = this.parent.children.filter((c) => c !== this); this.parent = null; } },
    setAttribute(k, v) { this.attrs[k] = String(v); },
    getAttribute(k) { return Object.prototype.hasOwnProperty.call(this.attrs, k) ? this.attrs[k] : null; },
    removeAttribute(k) { delete this.attrs[k]; },
    addEventListener(t, fn) { (this.listeners[t] = this.listeners[t] || []).push(fn); },
    focus() {},
    find(pred) { for (const c of this.children) { if (!c || typeof c !== 'object') continue; if (pred(c)) return c; const f = c.find(pred); if (f) return f; } return null; },
  };
  return e;
}

test('the page says it waits for the plugin over its message box with the spinner of its running line, then the question with the dot, in one line', () => {
  const BODY = fakeEl('body');
  global.document = { body: BODY, createElement: (tag) => fakeEl(tag), addEventListener() {}, removeEventListener() {} };
  global.self = global;
  const CX = require('../../media/codex-composer.js');
  const el = (tag, cls, text) => { const e = fakeEl(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const dock = el('div', 'dock');
  const form = el('form', 'form');
  const where = el('div', 'cx-where');
  dock.append(where, form);
  const sent = [];
  const part = CX.create({ api: { postMessage: (m) => sent.push(m), getState: () => ({}), setState() {} }, input: el('textarea'), dock, form, el,
    icon: (name) => el('span', `codicon codicon-${name}`), matchName: (lead, n) => el('span', 'menu-name', `${lead}${n}`), showNote() {},
    stamp: () => '12:00:00', images: () => false, attachImages() {}, refresh() {}, openMenu() {} });
  const lines = () => dock.children.filter((c) => c && c.classList && c.classList.contains('cx-trust-wait'));
  const order = () => dock.children.map((c) => (c && c.classList && c.classList.contains('cx-trust-wait') ? 'line' : c.className));

  part.onMessage({ type: 'codexTrustWait', question: '', checking: true });
  assert.equal(lines().length, 1, 'a line is drawn');
  const l = lines()[0];
  assert.deepEqual([l.textContent, l.classList.contains('checking'), l.getAttribute('role'), l.getAttribute('aria-live'), order()],
    ['Waiting for the work plan plugin to be set up in Codex', true, 'status', 'polite', ['line', 'cx-where', 'form']],
    'it waits for the plugin, over Work locally joined to the box');
  part.onMessage({ type: 'codexTrustWait', question: QUESTION });
  assert.deepEqual([lines().length, lines()[0].textContent, lines()[0].classList.contains('checking'), order()],
    [1, 'Waiting for your answer to \u201cTrust the work plan hooks in Codex?\u201d', false, ['line', 'cx-where', 'form']], 'then the question, in the same place');
  assert.deepEqual(sent.filter((m) => m.type === 'codexHooksRead'), [], 'the hooks are not read again while it shows');
  part.onMessage({ type: 'codexTrustWait', question: '' });
  assert.equal(lines().length, 0, 'put away once the dialog is answered');
  assert.deepEqual(sent.filter((m) => m.type === 'codexHooksRead'), [{ type: 'codexHooksRead' }], 'and the hooks are read again, once');
  part.onMessage({ type: 'codexTrustWait', question: '', checking: 'yes' });
  part.onMessage({ type: 'codexTrustWait', question: '' });
  assert.deepEqual([lines().length, sent.filter((m) => m.type === 'codexHooksRead').length], [0, 1], 'checking that is not true, or nothing to put away, says nothing and reads nothing');

  const css = fs.readFileSync(path.join(__dirname, '..', '..', 'media', 'codex-composer.css'), 'utf8');
  const rule = (sel) => { const m = new RegExp(`(^|\\n)${sel.replace(/[.:()]/g, '\\$&')} \\{([^}]*)\\}`).exec(css); return m ? m[2] : ''; };
  const chat = fs.readFileSync(path.join(__dirname, '..', '..', 'media', 'chat.css'), 'utf8');
  const status = /\n#status::before \{([^}]*)\}/.exec(chat)[1];
  for (const want of [/content: '\\eb19';/, /animation: spin 1\.4s linear infinite;/, /color: var\(--vscode-progressBar-background\);/]) {
    assert.match(status, want, 'the page\'s running line has it');
    assert.match(rule('.cx-trust-wait.checking::before'), want, 'and so does the line while it waits for the plugin');
  }
  assert.match(rule('.cx-trust-wait::before'), /content: '\\ea71';/, 'the dialog\'s line keeps the dot');
});

test('the host reads the hooks again when the page asks, and Review hooks then counts the ones left untrusted', async () => {
  const lists = [[], [{ key: 'agent-work-plan@agent-tower:hooks/hooks.json:stop:0:0', eventName: 'stop', trustStatus: 'untrusted', enabled: true, currentHash: 'sha256:0', command: 'python3 run-event.py' }]];
  let reads = 0;
  const engine = { hookList: async () => { const hooks = lists[Math.min(reads, lists.length - 1)]; reads++; return { hooks }; } };
  const posted = [];
  const part = createCodexHooks({ conversation: { id: 'c1', cwd: '/w' }, engine: () => engine, post: (m) => posted.push(m), vscode: {} });
  await part.ready();
  assert.deepEqual(posted.map((m) => m.hooks.length), [0], 'read once the page has loaded, before the plugin was installed');
  assert.equal(part.onMessage({ type: 'codexHooksRead' }), true, 'the page\'s word is taken');
  await until(() => posted.length === 2);
  assert.deepEqual([reads, posted[1].type, posted[1].hooks.map((h) => h.trustStatus)], [2, 'codexHooks', ['untrusted']], 'read again, the hook left untrusted is listed');
  part.dispose();
  assert.equal(part.onMessage({ type: 'codexHooksRead' }), false, 'once disposed, nothing is read');
});
