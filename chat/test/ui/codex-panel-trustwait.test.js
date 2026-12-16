// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * While a message the window sends a Codex conversation by itself (src/host/codex-turn-gate.js) waits for the dialog
 * "Trust the work plan hooks in Codex?" (src/host/codex-work-plan.js), the conversation's page says so over its message
 * box, and stops saying it once the dialog is answered, whatever the answer. Nothing is said while nothing waits on a
 * dialog: with no dialog left to answer, while only Codex's reading of config.toml is waited for, or on the page of a
 * conversation with no message waiting. The dialog here is a stand-in that answers only when the check says so.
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

const QUESTION = 'Trust the work plan hooks in Codex?';
const tmp = () => fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'na-cx-trustwait-')));
const later = () => { let resolve; const p = new Promise((a) => { resolve = a; }); return { p, resolve }; };
const tick = () => new Promise((r) => setImmediate(r));
/* Resolves with the next value `event` fires. */
const next = (event) => new Promise((r) => { const d = event((v) => { d.dispose(); r(v); }); });
/* Lets the event loop turn until `cond()` holds, at most `turns` times: the stand-ins answer at once, so this waits for
   no clock. */
async function until(cond, turns = 100) { for (let i = 0; i < turns && !cond(); i++) await tick(); assert.ok(cond(), 'what was waited for came'); }

/*
 * The window as chat/index.js wires it: the work plan, Codex's reading of config.toml after a trust (`reload`, which
 * settles when the check says so), the turn gate on a stand-in conversation, and the trust wait that tells its page.
 */
function make({ wanted = () => true } = {}) {
  const { vscode, control } = fake.create();
  const codexHome = tmp();
  const f = fakeEngine(codexHome);
  vscode.window.setStatusBarMessage = () => ({ dispose() {} });
  vscode.workspace.openTextDocument = async (uri) => ({ uri });
  vscode.window.showTextDocument = async () => ({});
  let reloading = later();
  const trustReload = gate.createTrustReload(() => reloading.p, { ms: 60 * 60 * 1000 });
  const plan = createCodexWorkPlan({ vscode, storage: tmp(), open: f.open, find: async () => PY, home: tmp(), env: { ...process.env, CODEX_HOME: codexHome },
    wanted, onTrusted: () => trustReload.run() });
  const wait = gate.createTrustWait();
  const from = wait.from(plan);
  const conv = (name) => {
    const c = { name, sent: [], send: async (text) => { c.sent.push(text); return 'sent'; }, sendNotice: async (text) => { c.sent.push(`notice:${text}`); return null; } };
    gate.gateTurns(c, async () => { await plan.beforeConversation(); await trustReload.settled(); }, wait);
    return c;
  };
  /* A page of `c`: what it was posted, and the page's own messages (`say`). */
  const page = (c) => {
    const heard = new fake.EventEmitter();
    const p = { posted: [], say: (m) => heard.fire(m) };
    p.stop = wait.page(c, { post: (m) => p.posted.push(m), webview: { onDidReceiveMessage: heard.event } });
    p.lines = () => p.posted.filter((m) => m.type === 'codexTrustWait').map((m) => m.question);
    return p;
  };
  return { vscode, control, f, plan, wait, from, conv, page, reloaded: () => reloading.resolve(), freshReload: () => { reloading = later(); } };
}
/* The window installs the plugin by itself at its start, so its hooks are asked about in a dialog; `answer` answers it. */
async function openDialog(t, answers = [QUESTION]) {
  const asked = answers.map((match) => { const d = later(); t.control.state.answers.push([match, d.p]); return d; });
  t.f.st.review = [HOOK(0), HOOK(1)];
  const shown = next(t.plan.onDidChangeAsking);
  t.plan.start();
  assert.equal(await shown, QUESTION, 'the dialog opens after the install at start');
  return asked;
}

test('a message the window sends while the trust dialog is open: its page says what it waits for, until the dialog is answered; then only the reading of config.toml is waited for, unsaid', async () => {
  const t = make();
  const c = t.conv('first');
  const p = t.page(c);
  const [answer] = await openDialog(t);
  assert.deepEqual(p.lines(), [], 'nothing is said while no message waits');
  const sending = c.send('Implement the plan');
  assert.deepEqual([p.lines(), t.wait.line(c), t.plan.asking()], [[QUESTION], QUESTION, QUESTION], 'the page names the question the message waits on');
  await tick();
  assert.deepEqual(c.sent, [], 'the message waits');
  const gone = next(t.plan.onDidChangeAsking);
  answer.resolve('Trust them');
  assert.equal(await gone, '', 'the dialog is answered');
  assert.deepEqual([p.lines(), c.sent], [[QUESTION, ''], []], 'the line goes as soon as the dialog is answered, while the message still waits');
  await t.plan.whenIdle();
  assert.equal(t.f.calls.filter((x) => x[0] === 'trustPluginHooks').length, 1, 'the hooks were trusted');
  await tick();
  assert.deepEqual([c.sent, p.lines()], [[], [QUESTION, '']], 'while Codex reads config.toml again the message still waits, and nothing is said');
  t.reloaded();
  assert.equal(await sending, 'sent');
  assert.deepEqual([c.sent, p.lines()], [['Implement the plan'], [QUESTION, '']]);

  t.freshReload();
  t.reloaded();
  await c.sendNotice('from another conversation');
  await c.send('again');
  assert.deepEqual([c.sent.slice(1), p.lines()], [['notice:from another conversation', 'again'], [QUESTION, '']],
    'with no dialog left to answer, a message goes with nothing said, not even for a moment');
  p.stop();
  t.from.dispose();
  t.plan.dispose();
});

test('a dialog closed or declined is answered too: the line goes and the message goes on untrusted', async () => {
  const t = make();
  const c = t.conv('first');
  const p = t.page(c);
  const [answer] = await openDialog(t);
  const sending = c.sendNotice('wake up');
  assert.deepEqual(p.lines(), [QUESTION]);
  answer.resolve(undefined);
  assert.equal(await sending, null);
  assert.deepEqual([c.sent, p.lines(), t.f.calls.filter((x) => x[0] === 'trustPluginHooks').length, (t.plan.planNotice() || {}).command],
    [['notice:wake up'], [QUESTION, ''], 0, COMMANDS.trust], 'nothing trusted, the message sent, and the line gone');
  t.from.dispose();
  t.plan.dispose();
});

test('with the hooks shown, the question asked after them is the one named, and only the page of the conversation that waits says anything', async () => {
  const t = make();
  const waiting = t.conv('waiting');
  const other = t.conv('other');
  const pw = t.page(waiting);
  const po = t.page(other);
  const [first, second] = await openDialog(t, [QUESTION, 'listed in']);
  const changes = [];
  const sub = t.plan.onDidChangeAsking((q) => changes.push(q));
  const sending = waiting.send('hello');
  first.resolve('Show the hooks');
  const listed = 'Trust the 2 hooks listed in "Work plan hooks"?';
  await until(() => changes.length >= 2);
  assert.deepEqual(changes, ['', listed], 'the first question is answered, then the one asked after the hooks are shown is asked');
  assert.deepEqual(pw.lines(), [QUESTION, '', listed], 'the page names each question while it is asked');
  sub.dispose();
  second.resolve('Trust them');
  t.reloaded();
  assert.equal(await sending, 'sent');
  assert.deepEqual([pw.lines(), po.lines(), other.sent], [[QUESTION, '', listed, ''], [], []], 'the other page said nothing');
  t.from.dispose();
  t.plan.dispose();
});

test('a page that loads while its message waits is told once it says it is there, and the Trust command\'s own dialog, which no message waits on, names nothing', async () => {
  const t = make();
  const c = t.conv('first');
  const [answer] = await openDialog(t);
  const sending = c.send('hello');
  const p = t.page(c);
  assert.deepEqual(p.lines(), [QUESTION], 'a page made while the message waits is told at once');
  p.posted.length = 0;
  p.say({ type: 'codexReady' });
  assert.deepEqual(p.lines(), [QUESTION], 'and again once it has loaded');
  answer.resolve('Trust them');
  t.reloaded();
  await sending;
  await t.plan.whenIdle();
  p.stop();
  p.posted.length = 0;
  p.say({ type: 'codexReady' });
  assert.deepEqual(p.posted, [], 'a page that stopped following hears nothing');

  t.f.st.review = [HOOK(3)];
  const commandAnswer = later();
  t.control.state.answers.length = 0;
  t.control.state.answers.push([QUESTION, commandAnswer.p]);
  const changes = [];
  const sub = t.plan.onDidChangeAsking((q) => changes.push(q));
  const command = t.control.state.handlers[COMMANDS.trust]();
  await until(() => t.control.state.said.filter((s) => s.message.includes(QUESTION)).length === 2);
  assert.deepEqual([t.plan.asking(), changes], ['', []], 'which no message waits on, so it is not named');
  commandAnswer.resolve(undefined);
  await command;
  sub.dispose();
  t.from.dispose();
  t.plan.dispose();
});

test('the trust wait with no work plan behind it names nothing, and a wait that ends twice counts once', () => {
  const wait = gate.createTrustWait();
  const c = {};
  const posted = [];
  const stop = wait.page(c, { post: (m) => posted.push(m) });
  const end = wait.hold(c);
  assert.equal(wait.line(c), '');
  const asking = new fake.EventEmitter();
  let q = QUESTION;
  const from = wait.from({ asking: () => q, onDidChangeAsking: asking.event });
  assert.deepEqual(posted.map((m) => m.question), [QUESTION], 'a work plan given later names the dialog open then');
  const end2 = wait.hold(c);
  end();
  end();
  assert.equal(wait.line(c), QUESTION, 'one of the two waits is left');
  end2();
  assert.deepEqual(posted.map((m) => m.question), [QUESTION, '']);
  q = '';
  asking.fire('');
  assert.equal(posted.length, 2, 'nothing new to say');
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

test('the page says it over its message box, in the words of its other waiting line, and puts it away when told', () => {
  const BODY = fakeEl('body');
  global.document = { body: BODY, createElement: (tag) => fakeEl(tag), addEventListener() {}, removeEventListener() {} };
  global.self = global;
  const CX = require('../../media/codex-composer.js');
  const el = (tag, cls, text) => { const e = fakeEl(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const dock = el('div', 'dock');
  const form = el('form', 'form');
  dock.append(form);
  const sent = [];
  const part = CX.create({ api: { postMessage: (m) => sent.push(m), getState: () => ({}), setState() {} }, input: el('textarea'), dock, form, el,
    icon: (name) => el('span', `codicon codicon-${name}`), matchName: (lead, n) => el('span', 'menu-name', `${lead}${n}`), showNote() {},
    stamp: () => '12:00:00', images: () => false, attachImages() {}, refresh() {}, openMenu() {} });
  assert.equal(part.handles('codexTrustWait'), true);
  const line = () => dock.find((c) => c.classList.contains('cx-trust-wait'));
  part.onMessage({ type: 'codexTrustWait', question: '' });
  assert.equal(line(), null, 'nothing said, nothing drawn');
  part.onMessage({ type: 'codexTrustWait', question: QUESTION });
  const l = line();
  assert.ok(l, 'a line is drawn');
  assert.deepEqual([l.textContent, l.getAttribute('role'), dock.children.indexOf(l) === dock.children.indexOf(form) - 1],
    ['Waiting for your answer to \u201cTrust the work plan hooks in Codex?\u201d', 'status', true], 'right over the message box');
  part.onMessage({ type: 'codexTrustWait', question: 'Trust the 2 hooks listed in "Work plan hooks"?' });
  assert.deepEqual([dock.children.filter((c) => c && c.classList && c.classList.contains('cx-trust-wait')).length, line().textContent],
    [1, 'Waiting for your answer to \u201cTrust the 2 hooks listed in "Work plan hooks"?\u201d'], 'one line, naming the question asked now');
  part.onMessage({ type: 'codexTrustWait', question: '' });
  assert.equal(line(), null, 'put away once the dialog is answered');
  part.onMessage({ type: 'codexTrustWait', question: { not: 'a question' } });
  assert.equal(line(), null, 'what is not a question says nothing');

  /* The goal's row and Work locally, joined to the top of the box as one panel (goal-bar.js, codex-chrome.js). */
  const banner = el('div', 'cx-upgrade-wrap');
  const goal = el('div', 'goal-bar');
  const where = el('div', 'cx-where');
  dock.insertBefore(banner, form);
  dock.insertBefore(goal, form);
  dock.insertBefore(where, form);
  part.onMessage({ type: 'codexTrustWait', question: QUESTION });
  const order = () => dock.children.map((c) => (c === line() ? 'line' : c.className));
  assert.deepEqual(order(), ['cx-upgrade-wrap', 'line', 'goal-bar', 'cx-where', 'form'], 'over the panel joined to the top of the box, not between it and the box');
  part.onMessage({ type: 'codexTrustWait', question: 'Trust the 2 hooks listed in "Work plan hooks"?' });
  assert.deepEqual(order(), ['cx-upgrade-wrap', 'line', 'goal-bar', 'cx-where', 'form'], 'and stays there when it names another question');
  goal.remove();
  part.onMessage({ type: 'codexTrustWait', question: '' });
  part.onMessage({ type: 'codexTrustWait', question: QUESTION });
  assert.deepEqual(order(), ['cx-upgrade-wrap', 'line', 'cx-where', 'form'], 'with Work locally alone, over it');
  part.onMessage({ type: 'codexTrustWait', question: '' });

  /* The banners over the message box go over that panel too, as the retiring model's does. */
  banner.remove();
  part.onMessage({ type: 'codexUpgrade', upgrade: { model: 'gpt-a', modelName: 'GPT-A', replacement: { model: 'gpt-b', displayName: 'GPT-B' } } });
  assert.deepEqual(dock.children.map((c) => c.className), ['cx-upgrade-wrap', 'cx-where', 'form'], 'a banner goes over Work locally, which stays joined to the box');

  const css = fs.readFileSync(path.join(__dirname, '..', '..', 'media', 'codex-composer.css'), 'utf8');
  const rule = (sel) => { const m = new RegExp(`(^|\\n)${sel.replace(/[.:()]/g, '\\$&')} \\{([^}]*)\\}`).exec(css); return m ? m[2] : ''; };
  assert.match(rule('.cx-trust-wait::before'), /content: '\\ea71';/, 'the dot of the page\'s line that waits for you');
  assert.match(rule('.cx-trust-wait::before'), /--vscode-charts-red/, 'in its colour');
  assert.match(rule('.cx-trust-wait'), /color: var\(--muted\);/, 'and its words in the muted colour');
});
