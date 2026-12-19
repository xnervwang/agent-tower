// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The ask to trust the work plan hooks on the Codex pages (src/host/codex-trust-ask.js, src/host/codex-work-plan.js
 * trustAsk): nothing starts an ask when the window installs the plugin by itself or a Codex conversation opens; the
 * first message the window sends a Codex conversation, which starts a turn, puts the ask up over the message box of
 * every Codex page of the window and goes on without waiting for its answer; Trust them, Show the hooks and Not now
 * answer it from any page, and once trusted the next message waits for Codex to read config.toml again
 * (src/host/codex-turn-gate.js). No dialog or notification asks at any of these moments. Then the page's side: the card
 * over the box and its buttons.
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

/* The pages' card asks without the dialog's "in Codex" (src/host/codex-work-plan.js ASK_TITLE). */
const QUESTION = 'Trust work plan hooks?';
const tmp = () => fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'na-cx-trustask-')));
const later = () => { let resolve; const p = new Promise((a) => { resolve = a; }); return { p, resolve }; };
const tick = () => new Promise((r) => setImmediate(r));
/* Lets the event loop turn until `cond()` holds, at most `turns` times: the stand-ins answer at once, so this waits for
   no clock. */
async function until(cond, turns = 200) { for (let i = 0; i < turns && !cond(); i++) await tick(); assert.ok(cond(), 'the condition held in time'); }

/*
 * The window as chat/index.js wires it: the work plan, Codex's reading of config.toml after a trust (`reload`, which
 * settles when the check says so), the turn gate on stand-in conversations, and the trust wait and the ask that tell
 * their pages.
 */
function make() {
  const { vscode, control } = fake.create();
  const codexHome = tmp();
  const f = fakeEngine(codexHome);
  const shown = [];
  vscode.window.setStatusBarMessage = () => ({ dispose() {} });
  vscode.workspace.openTextDocument = async (uri) => ({ uri });
  vscode.window.showTextDocument = async (doc) => { shown.push(doc.uri); return {}; };
  let reloading = later();
  const trustReload = gate.createTrustReload(() => reloading.p, { ms: 60 * 60 * 1000 });
  const plan = createCodexWorkPlan({ vscode, storage: tmp(), open: f.open, find: async () => PY, home: tmp(), env: { ...process.env, CODEX_HOME: codexHome },
    onTrusted: () => trustReload.run() });
  const wait = gate.createTrustWait();
  const from = wait.from(plan);
  const conv = (name) => {
    const c = { name, sent: [], send: async (text) => { c.sent.push(text); return 'sent'; }, sendNotice: async (text) => { c.sent.push(`notice:${text}`); return null; } };
    gate.gateTurns(c, async () => { await plan.beforeTurn(); await trustReload.settled(); }, wait);
    return c;
  };
  /* A page of `c`: what it was posted, and the page's own messages (`say`). */
  const page = (c) => {
    const heard = new fake.EventEmitter();
    const p = { posted: [], say: (m) => heard.fire(m) };
    const post = (m) => p.posted.push(m);
    const webview = { onDidReceiveMessage: heard.event };
    const stops = [wait.page(c, { post, webview }), trustAsk.page(plan, { post, webview })];
    p.stop = () => stops.forEach((s) => s());
    p.asks = () => p.posted.filter((m) => m.type === 'codexTrustAsk').map((m) => m.ask);
    p.ask = () => { const a = p.asks(); return a.length ? a[a.length - 1] : null; };
    return p;
  };
  const dialogs = () => control.state.said.filter((s) => /work plan hook/.test(`${s.message} ${(s.options && s.options.detail) || ''}`));
  const end = () => { from.dispose(); plan.dispose(); };
  return { vscode, control, f, plan, wait, conv, page, shown, dialogs, end, reloaded: () => reloading.resolve(), freshReload: () => { reloading = later(); } };
}
/* The window's first pass, which installs the plugin by itself, with `review` waiting for trust. */
async function started(t, review = [HOOK(0), HOOK(1)]) {
  t.f.st.review = review;
  await t.plan.start();
  await t.plan.whenIdle();
  assert.ok(t.f.names().includes('installPlugin'), 'the window installed the plugin');
}

test('when the window installs the plugin and Codex pages open, no dialog, notification or page asks for trust', async () => {
  const t = make();
  const c = t.conv('first');
  const p = t.page(c);
  await started(t);
  const q = t.page(t.conv('opened by its id'));
  p.say({ type: 'codexReady' });
  q.say({ type: 'codexReady' });
  await tick();
  assert.deepEqual([t.dialogs(), p.asks().filter(Boolean), q.asks().filter(Boolean), (t.plan.planNotice() || {}).command], [[], [], [], COMMANDS.trust],
    'only the row above a Codex plan says the hooks are waiting for trust');
  t.end();
});

test('the first message shows the ask on every Codex page without waiting for it; Trust them on another page trusts the hooks and holds the next message until Codex rereads config.toml', async () => {
  const t = make();
  const c = t.conv('first');
  const p = t.page(c);
  const o = t.page(t.conv('other'));
  await started(t);
  assert.equal(await c.send('Implement the plan'), 'sent', 'the message goes without an answer');
  assert.deepEqual(c.sent, ['Implement the plan']);
  const ask = { title: QUESTION, busy: false, detail: 'Codex skips 2 work plan hooks until you trust them. Trusted hooks run outside its sandbox, '
    + 'from your next message.' };
  assert.deepEqual([p.ask(), o.ask(), t.dialogs()], [ask, ask, []], 'both pages ask over their boxes, and no dialog does');
  o.say({ type: 'codexTrustAnswer', pick: 'nothing of the kind' });
  o.say({ type: 'codexTrustAnswer' });
  await tick();
  assert.deepEqual([p.ask(), t.f.calls.filter((x) => x[0] === 'trustPluginHooks').length], [ask, 0], 'an unknown pick, or none, trusts nothing and leaves the ask up');
  o.say({ type: 'codexTrustAnswer', pick: 'trust' });
  await until(() => p.ask() === null && o.ask() === null);
  assert.deepEqual([t.f.calls.filter((x) => x[0] === 'trustPluginHooks').length, t.plan.planNotice(), t.dialogs()], [1, null, []], 'trusted, and the ask goes from every page');
  const next = c.send('next');
  await tick();
  assert.deepEqual(c.sent, ['Implement the plan'], 'the next message is not sent yet');
  t.reloaded();
  assert.equal(await next, 'sent');
  t.freshReload();
  t.reloaded();
  await c.sendNotice('from another conversation');
  assert.deepEqual([c.sent, p.asks().filter(Boolean).length], [['Implement the plan', 'next', 'notice:from another conversation'], 2], 'nothing is asked again');
  p.stop();
  o.stop();
  t.end();
});

test('a message the window sends by itself also shows the ask and is not held; the ask stays after Show the hooks and goes from every page after Not now', async () => {
  const t = make();
  const c = t.conv('first');
  const p = t.page(c);
  await started(t, [HOOK(0)]);
  assert.equal(await c.sendNotice('wake up'), null);
  assert.deepEqual([c.sent, !!p.ask()], [['notice:wake up'], true]);
  p.say({ type: 'codexTrustAnswer', pick: 'show' });
  await until(() => t.shown.length === 1);
  assert.ok(p.ask(), 'Show the hooks opens them, and the ask stays');
  const q = t.page(t.conv('opened now'));
  assert.ok(q.ask(), 'a page that opens while the ask is showing gets it at once');
  q.posted.length = 0;
  q.say({ type: 'codexReady' });
  assert.ok(q.ask(), 'and again once it has loaded');
  q.say({ type: 'codexTrustAnswer', pick: 'later' });
  await until(() => p.ask() === null && q.ask() === null);
  await c.send('again');
  assert.deepEqual([c.sent, p.asks().filter(Boolean).length, t.f.calls.filter((x) => x[0] === 'trustPluginHooks').length, (t.plan.planNotice() || {}).command, t.dialogs()],
    [['notice:wake up', 'again'], 1, 0, COMMANDS.trust, []], 'nothing trusted, not asked again, and the row above the plan offers Trust');
  p.stop();
  p.posted.length = 0;
  p.say({ type: 'codexReady' });
  assert.deepEqual(p.posted, [], 'a page that stopped following hears nothing');
  t.end();
});

test('the ask sent to a page is cut to a set length, and nothing is sent when there is no ask, the ask is empty, or the work plan fails', () => {
  assert.equal(trustAsk.shape(null), null);
  assert.equal(trustAsk.shape({ title: '' }), null);
  assert.deepEqual(trustAsk.shape({ title: QUESTION, detail: 'x'.repeat(700), busy: 'yes' }), { title: QUESTION, detail: 'x'.repeat(600), busy: false });
  const posted = [];
  const stop = trustAsk.page({ trustAsk: () => { throw new Error('gone'); } }, { post: (m) => posted.push(m) });
  assert.deepEqual(posted, [], 'a work plan whose trustAsk throws posts nothing');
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
    replaceWith(k) { const p = this.parent; if (!p) return; p.insertBefore(k, this); this.remove(); },
    before(k) { if (this.parent) this.parent.insertBefore(k, this); },
    get previousElementSibling() { if (!this.parent) return null; const kids = this.parent.children.filter((c) => c && typeof c === 'object'); return kids[kids.indexOf(this) - 1] || null; },
    remove() { if (this.parent) { this.parent.children = this.parent.children.filter((c) => c !== this); this.parent = null; } },
    setAttribute(k, v) { this.attrs[k] = String(v); },
    getAttribute(k) { return Object.prototype.hasOwnProperty.call(this.attrs, k) ? this.attrs[k] : null; },
    removeAttribute(k) { delete this.attrs[k]; },
    addEventListener(t, fn) { (this.listeners[t] = this.listeners[t] || []).push(fn); },
    click() { for (const fn of this.listeners.click || []) fn({ preventDefault() {} }); },
    focus() { e.focused = true; },
    find(pred) { for (const c of this.children) { if (!c || typeof c !== 'object') continue; if (pred(c)) return c; const f = c.find(pred); if (f) return f; } return null; },
  };
  return e;
}

test('the page shows the ask as a banner over its message box, like Codex\'s banners, and removes it when told', () => {
  const BODY = fakeEl('body');
  global.document = { body: BODY, createElement: (tag) => fakeEl(tag), addEventListener() {}, removeEventListener() {} };
  global.self = global;
  const CX = require('../../media/codex-composer.js');
  const el = (tag, cls, text) => { const e = fakeEl(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const dock = el('div', 'dock');
  const form = el('form', 'form');
  const input = el('textarea');
  dock.append(form);
  const sent = [];
  const part = CX.create({ api: { postMessage: (m) => sent.push(m), getState: () => ({}), setState() {} }, input, dock, form, el,
    icon: (name) => el('span', `codicon codicon-${name}`), matchName: (lead, n) => el('span', 'menu-name', `${lead}${n}`), showNote() {},
    stamp: () => '12:00:00', images: () => false, attachImages() {}, refresh() {}, openMenu() {} });
  assert.equal(part.handles('codexTrustAsk'), true);
  const card = () => dock.find((c) => c.classList.contains('cx-trust-ask-wrap'));
  const part1 = (cls) => card() && card().find((c) => c.classList.contains(cls));
  const detail = 'Codex skips 2 work plan hooks until you trust them. Trusted hooks run outside its sandbox, from your next message.';
  part.onMessage({ type: 'codexTrustAsk', ask: null });
  assert.equal(card(), null, 'nothing asked, nothing drawn');
  part.onMessage({ type: 'codexTrustAsk', ask: { title: QUESTION, detail, busy: false } });
  assert.ok(card(), 'a card is drawn');
  assert.deepEqual([dock.children.indexOf(card()) === dock.children.indexOf(form) - 1, part1('cx-trust-ask').getAttribute('role'),
    !!part1('codicon-shield'), part1('cx-trust-ask-title').textContent, part1('cx-trust-ask-desc').textContent],
  [true, 'status', true, QUESTION, `${detail} Show the hooks`], 'right over the message box, with the shield, the question, the detail and the Show the hooks link');
  const buttons = [part1('cx-trust-ask-show'), part1('cx-trust-ask-later'), part1('cx-trust-ask-trust')];
  assert.deepEqual(buttons.map((b) => [b.tagName, b.textContent, b.type, b.disabled]),
    [['BUTTON', 'Show the hooks', 'button', false], ['BUTTON', 'Not now', 'button', false], ['BUTTON', 'Trust them', 'button', false]]);
  assert.deepEqual([part1('cx-trust-ask-later').classList.contains('secondary'), part1('cx-trust-ask-trust').classList.contains('primary')], [true, true]);
  assert.equal(input.focused, undefined, 'the message box keeps the focus');
  for (const b of buttons) b.click();
  assert.deepEqual(sent.filter((m) => m.type === 'codexTrustAnswer'), [{ type: 'codexTrustAnswer', pick: 'show' }, { type: 'codexTrustAnswer', pick: 'later' },
    { type: 'codexTrustAnswer', pick: 'trust' }], 'each button answers');

  part.onMessage({ type: 'codexTrustAsk', ask: { title: QUESTION, detail, busy: true } });
  assert.equal(dock.children.filter((c) => c && c.classList && c.classList.contains('cx-trust-ask-wrap')).length, 1, 'one card, drawn again in place');
  assert.deepEqual([part1('cx-trust-ask').classList.contains('busy'), part1('cx-trust-ask-trust').disabled, part1('cx-trust-ask-later').disabled], [true, true, true]);
  const before = sent.length;
  part1('cx-trust-ask-trust').click();
  assert.equal(sent.length, before, 'the buttons do nothing while the trust is being written');

  part.onMessage({ type: 'codexTrustAsk', ask: null });
  assert.equal(card(), null, 'put away when told');
  assert.deepEqual(sent.filter((m) => m.type === 'codexHooksRead'), [{ type: 'codexHooksRead' }], 'the hooks are read again for Review hooks');
  part.onMessage({ type: 'codexTrustAsk', ask: 'not an ask' });
  part.onMessage({ type: 'codexTrustAsk', ask: { detail } });
  assert.deepEqual([card(), sent.filter((m) => m.type === 'codexHooksRead').length], [null, 1], 'a message that is not an ask draws no card');

  /* The goal's row and Work locally, joined to the top of the box as one panel (goal-bar.js, codex-chrome.js). */
  const goal = el('div', 'goal-bar');
  const where = el('div', 'cx-where');
  dock.insertBefore(goal, form);
  dock.insertBefore(where, form);
  part.onMessage({ type: 'codexTrustAsk', ask: { title: QUESTION, detail, busy: false } });
  assert.deepEqual(dock.children.map((c) => (c === card() ? 'ask' : c.className)), ['ask', 'goal-bar', 'cx-where', 'form'], 'over the panel joined to the top of the box');

  const css = fs.readFileSync(path.join(__dirname, '..', '..', 'media', 'codex-composer.css'), 'utf8');
  const rule = (sel) => { const m = new RegExp(`(^|\\n)${sel.replace(/[.:()]/g, '\\$&')} \\{([^}]*)\\}`).exec(css); return m ? m[2] : ''; };
  for (const [a, b] of [['.cx-trust-ask', '.cx-winsandbox'], ['.cx-trust-ask-words', '.cx-winsandbox-words'], ['.cx-trust-ask-title', '.cx-winsandbox-title'],
    ['.cx-trust-ask-desc', '.cx-winsandbox-desc'], ['.cx-trust-ask-wrap', '.cx-winsandbox-wrap']]) {
    assert.equal(rule(a).replace(/cx-trust-ask/g, 'X'), rule(b).replace(/cx-winsandbox/g, 'X'), `${a} is drawn as ${b}`);
  }
  assert.match(css, /@container cx-trust-ask \(max-width: 433\.98px\) \{\n {2}\.cx-trust-ask \{\n {4}flex-wrap: wrap;/, 'in a narrow banner the buttons go under the words');
});
