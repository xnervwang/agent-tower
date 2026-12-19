// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A message to a Codex conversation, the one its page sends included, waits for the window's first pass to list the
 * work plan hooks (src/host/codex-work-plan.js beforeTurn), as after an update when that pass installs the new
 * plugin, but not for the trust that follows: once the pass has listed the hooks the Codex pages ask to trust the ones
 * waiting (src/host/codex-trust-ask.js), and the message goes without waiting for the answer. Its page says it waits
 * for the work plan plugin to be set up in Codex while the pass runs, and clears that line once it ends. Nothing is
 * said while no message waits, nor for a message sent after the hooks were listed. As the line goes the page has the
 * hooks read again, so that the Review hooks button by its box counts the ones left untrusted. The test holds the pass
 * where it looks for Python.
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
const trustAsk = require('../../src/host/codex-trust-ask');
const { createCodexHooks } = require('../../src/host/codex-hooks');

const QUESTION = 'Trust the work plan hooks in Codex?';
const tmp = () => fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'na-cx-hookwait-')));
const later = () => { let resolve; const p = new Promise((a) => { resolve = a; }); return { p, resolve }; };
const tick = () => new Promise((r) => setImmediate(r));
/* Lets the event loop turn until `cond()` holds, at most `turns` times: the stand-ins answer once released, so this
   waits for no clock. */
async function until(cond, turns = 200) { for (let i = 0; i < turns && !cond(); i++) await tick(); assert.ok(cond(), 'what was waited for came'); }

/*
 * The window as chat/index.js wires it, with its first pass held: the work plan, whose search for Python waits for
 * `pass.resolve()`; Codex's reading of config.toml after a trust (`reloaded()`); the turn gate on a stand-in
 * conversation; and the trust wait and the ask that tell its page.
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
    gate.gateTurns(c, async () => { await plan.beforeTurn(); await trustReload.settled(); }, wait);
    return c;
  };
  const page = (c) => {
    const heard = new fake.EventEmitter();
    const p = { posted: [], say: (m) => heard.fire(m) };
    const post = (m) => p.posted.push(m);
    const webview = { onDidReceiveMessage: heard.event };
    const stops = [wait.page(c, { post, webview }), trustAsk.page(plan, { post, webview })];
    p.stop = () => stops.forEach((s) => s());
    /* What the page was told, in order: 'checking' while it waits for the pass, '' once it need not; 'ask' when the
       pages ask to trust the hooks, 'busy' while a trust is written, 'asked' once they need not. */
    p.told = () => p.posted.map((m) => (m.type === 'codexTrustWait' ? (m.checking === true ? 'checking' : '')
      : m.type === 'codexTrustAsk' ? (!m.ask ? 'asked' : m.ask.busy ? 'busy' : 'ask') : m.type));
    return p;
  };
  const end = () => { from.dispose(); plan.dispose(); };
  return { vscode, control, f, plan, wait, conv, page, pass, reloaded: () => reloading.resolve(), end };
}

test('a message sent while the first pass has not listed the hooks: its page says it waits for the plugin; once the pass lists them the pages ask to trust them as the line goes, and the message is sent without the answer', async () => {
  const t = make();
  t.f.st.review = [HOOK(0), HOOK(1)];
  const c = t.conv('first');
  const p = t.page(c);
  const started = t.plan.start();
  await tick();
  await tick();
  assert.deepEqual([t.plan.checking(), p.told()], [false, []], 'a pass is under way, and nothing is said while no message waits');

  const sending = c.send('hello from the page');
  assert.deepEqual(p.told(), ['checking'], 'the message waits for the pass, and the page says so at once');
  assert.deepEqual(t.wait.state(c), { checking: true });
  await tick();
  assert.deepEqual(c.sent, [], 'the message waits');

  t.pass.resolve();
  t.reloaded();
  assert.equal(await sending, 'sent', 'once the pass has listed the hooks, the message goes without the trust');
  assert.deepEqual(c.sent, ['hello from the page']);
  await until(() => p.told().includes(''));
  assert.equal(t.plan.checking(), false, 'the pass has listed the hooks');
  assert.deepEqual(p.told(), ['checking', 'ask', ''], 'the page asks to trust them as the line goes, with nothing between');
  assert.deepEqual([t.control.state.said.filter((s) => s.message.includes(QUESTION)).length, t.f.calls.filter((x) => x[0] === 'trustPluginHooks').length], [0, 0],
    'no dialog, and nothing trusted');
  p.say({ type: 'codexTrustAnswer', pick: 'trust' });
  await until(() => p.told().includes('asked'));
  await started;
  await t.plan.whenIdle();
  assert.equal(t.f.calls.filter((x) => x[0] === 'trustPluginHooks').length, 1, 'Trust them on the page trusts the hooks');
  await tick();
  assert.deepEqual(p.told(), ['checking', 'ask', '', 'busy', 'asked'], 'the ask is busy while the trust is written, then goes, and nothing more is said');
  t.end();
});

test('Not now on the page: the message went already, without the hooks, and the row above the plan offers to trust them', async () => {
  const t = make();
  t.f.st.review = [HOOK(0)];
  const c = t.conv('first');
  const p = t.page(c);
  t.plan.start();
  const sending = c.send('hello');
  t.pass.resolve();
  assert.equal(await sending, 'sent');
  await until(() => p.told().includes('ask'));
  p.say({ type: 'codexTrustAnswer', pick: 'later' });
  await until(() => p.told().includes('asked'));
  await t.plan.whenIdle();
  await c.send('again');
  assert.deepEqual([p.told().filter((x) => x === 'ask').length, c.sent, t.f.calls.filter((x) => x[0] === 'trustPluginHooks').length, (t.plan.planNotice() || {}).command],
    [1, ['hello', 'again'], 0, COMMANDS.trust], 'nothing trusted, both messages sent, the ask not up again, and the row offers Trust');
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
  assert.deepEqual(p.told(), ['checking', 'asked'], 'and again once it has loaded, the ask saying there is nothing to ask');
  p.posted.length = 0;
  t.reloaded();
  t.pass.resolve();
  assert.equal(await sending, 'sent', 'with every hook trusted, the message goes once the pass has listed them');
  await t.plan.whenIdle();
  await until(() => p.told().length === 1);
  assert.deepEqual(p.told(), [''], 'the line goes, and nothing was asked');

  const other = t.page(t.conv('other'));
  await c.send('later');
  await tick();
  assert.deepEqual([c.sent, p.told(), other.told()], [['early', 'later'], [''], []], 'once the hooks are listed, a message goes with nothing said');
  t.end();
});

test('a trust wait says nothing when its work plan cannot tell whether a pass runs', () => {
  const wait = gate.createTrustWait();
  const c = {};
  const posted = [];
  const stop = wait.page(c, { post: (m) => posted.push(m) });
  const from = wait.from({});
  const end = wait.hold(c);
  assert.deepEqual([wait.state(c), posted], [{ checking: false }, []]);
  end();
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

test('over its message box the page says it waits for the plugin, with its running line\'s spinner, and takes the line away when told', () => {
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
  assert.equal(part.handles('codexTrustWait'), true);
  const lines = () => dock.children.filter((c) => c && c.classList && c.classList.contains('cx-trust-wait'));
  const order = () => dock.children.map((c) => (c && c.classList && c.classList.contains('cx-trust-wait') ? 'line' : c.className));

  part.onMessage({ type: 'codexTrustWait', checking: true });
  assert.equal(lines().length, 1, 'a line is drawn');
  const l = lines()[0];
  assert.deepEqual([l.textContent, l.classList.contains('checking'), l.getAttribute('role'), l.getAttribute('aria-live'), order()],
    ['Waiting for the work plan plugin to be set up in Codex', true, 'status', 'polite', ['line', 'cx-where', 'form']],
    'it waits for the plugin, over Work locally joined to the box');
  part.onMessage({ type: 'codexTrustWait', checking: true });
  assert.deepEqual([lines().length, order()], [1, ['line', 'cx-where', 'form']], 'told again, one line in the same place');
  assert.deepEqual(sent.filter((m) => m.type === 'codexHooksRead'), [], 'the hooks are not read again while it shows');
  part.onMessage({ type: 'codexTrustWait', checking: false });
  assert.equal(lines().length, 0, 'put away once the pass has listed the hooks');
  assert.deepEqual(sent.filter((m) => m.type === 'codexHooksRead'), [{ type: 'codexHooksRead' }], 'and the hooks are read again, once');
  part.onMessage({ type: 'codexTrustWait', checking: 'yes' });
  part.onMessage({ type: 'codexTrustWait', question: QUESTION });
  part.onMessage({ type: 'codexTrustWait' });
  assert.deepEqual([lines().length, sent.filter((m) => m.type === 'codexHooksRead').length], [0, 1],
    'a `checking` that is not true, a question, or a message with neither: no line, and the hooks are not read');

  const css = fs.readFileSync(path.join(__dirname, '..', '..', 'media', 'codex-composer.css'), 'utf8');
  const rule = (sel) => { const m = new RegExp(`(^|\\n)${sel.replace(/[.:()]/g, '\\$&')} \\{([^}]*)\\}`).exec(css); return m ? m[2] : ''; };
  const chat = fs.readFileSync(path.join(__dirname, '..', '..', 'media', 'chat.css'), 'utf8');
  const status = /\n#status::before \{([^}]*)\}/.exec(chat)[1];
  for (const want of [/content: '\\eb19';/, /animation: spin 1\.4s linear infinite;/, /color: var\(--vscode-progressBar-background\);/]) {
    assert.match(status, want, 'the page\'s running line has it');
    assert.match(rule('.cx-trust-wait::before'), want, 'and so does the line while it waits for the plugin');
  }
  assert.match(rule('.cx-trust-wait'), /color: var\(--muted\);/, 'its words in the muted colour');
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
