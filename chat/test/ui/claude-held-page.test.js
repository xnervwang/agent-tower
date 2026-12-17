// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The program's cards on a Claude Code page (media/claude-extras.js): a message from another session it holds for
 * review over the message box, with its answers and "always deliver" with Turn off; Session paused; an MCP server's
 * form and link; and the Status dialog's MCP servers turned on, off and connected again. The view model keeps what
 * those cards draw.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const X = require('../../media/claude-extras.js');
const vm = require('../../src/ui/view-model');

/* ---------- a document just large enough for the part ---------- */

function makeDocument() {
  const docListeners = { capture: {}, bubble: {} };
  class Node {
    constructor(tag) {
      this.tagName = String(tag).toUpperCase();
      this.childNodes = [];
      this.parentNode = null;
      this.attrs = {};
      this.dataset = {};
      this.listeners = {};
      this.className = '';
      this.hidden = false;
      this.title = '';
      this.disabled = false;
      this.value = '';
      this._text = '';
      const self = this;
      this.classList = {
        contains: (c) => self.className.split(/\s+/).includes(c),
        add: (c) => { if (!self.classList.contains(c)) self.className = `${self.className} ${c}`.trim(); },
        remove: (c) => { self.className = self.className.split(/\s+/).filter((x) => x && x !== c).join(' '); },
        toggle: (c, on) => { const want = on === undefined ? !self.classList.contains(c) : !!on; if (want) self.classList.add(c); else self.classList.remove(c); return want; },
      };
    }
    get textContent() { return this.tagName === '#TEXT' ? this._text : this._text + this.childNodes.map((c) => c.textContent).join(''); }
    set textContent(v) { this.childNodes = []; this._text = String(v); }
    append(...nodes) { for (const n of nodes) { const c = typeof n === 'string' ? doc.createTextNode(n) : n; if (c.parentNode) c.remove(); c.parentNode = this; this.childNodes.push(c); } }
    appendChild(n) { this.append(n); return n; }
    insertBefore(n, ref) { if (n.parentNode) n.remove(); const i = this.childNodes.indexOf(ref); n.parentNode = this; this.childNodes.splice(i < 0 ? this.childNodes.length : i, 0, n); return n; }
    after(...nodes) { const p = this.parentNode; let i = p.childNodes.indexOf(this) + 1; for (const n of nodes) { if (n.parentNode) n.remove(); n.parentNode = p; p.childNodes.splice(i++, 0, n); } }
    replaceWith(n) { const p = this.parentNode; if (!p) return; const i = p.childNodes.indexOf(this); if (n.parentNode) n.remove(); n.parentNode = p; p.childNodes.splice(i, 1, n); this.parentNode = null; }
    closest(sel) { const tags = sel.split(',').map((x) => x.trim().toUpperCase()); for (let n = this; n; n = n.parentNode) if (tags.includes(n.tagName)) return n; return null; }
    dispatchEvent(ev) { for (const fn of this.listeners[ev.type] || []) fn(ev); return true; }
    remove() { if (!this.parentNode) return; const p = this.parentNode; p.childNodes.splice(p.childNodes.indexOf(this), 1); this.parentNode = null; }
    replaceChildren(...nodes) { for (const c of this.childNodes) c.parentNode = null; this.childNodes = []; this._text = ''; this.append(...nodes); }
    setAttribute(k, v) { this.attrs[k] = String(v); }
    getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; }
    addEventListener(k, fn) { (this.listeners[k] = this.listeners[k] || []).push(fn); }
    focus() { doc.activeElement = this; }
    setSelectionRange() {}
    all(test, out = []) { for (const c of this.childNodes) { if (test(c)) out.push(c); c.all(test, out); } return out; }
    matcher(sel) { return sel.startsWith('.') ? (n) => n.classList && n.classList.contains(sel.slice(1)) : (n) => n.tagName === sel.toUpperCase(); }
    querySelectorAll(sel) { return this.all(this.matcher(sel)); }
    querySelector(sel) { return this.querySelectorAll(sel)[0] || null; }
    /* Fires an event at this node: the document's capture listeners, then this node and its parents, then the
       document's bubbling ones, as a browser does. */
    fire(type, extra = {}) {
      const ev = Object.assign({ type, target: this, stopped: false, defaultPrevented: false, stopPropagation() { this.stopped = true; }, preventDefault() { this.defaultPrevented = true; } }, extra);
      for (const fn of docListeners.capture[type] || []) fn(ev);
      for (let n = this; n && !ev.stopped; n = n.parentNode) for (const fn of n.listeners[type] || []) fn(ev);
      if (!ev.stopped) for (const fn of docListeners.bubble[type] || []) fn(ev);
      return ev;
    }
  }
  const doc = {
    createElement: (t) => new Node(t),
    createElementNS: (ns, t) => new Node(t),
    createTextNode: (t) => { const n = new Node('#text'); n._text = String(t); return n; },
    addEventListener: (k, fn, capture) => { const m = capture ? docListeners.capture : docListeners.bubble; (m[k] = m[k] || []).push(fn); },
    removeEventListener: (k, fn, capture) => { const m = capture ? docListeners.capture : docListeners.bubble; m[k] = (m[k] || []).filter((x) => x !== fn); },
    activeElement: null,
  };
  doc.body = new Node('body');
  return doc;
}

/* The part on a page of its own: the tools row with its spacer, the dock with the form, and what it posted. */
function page({ mode = 'default', now = () => Date.now() } = {}) {
  const doc = makeDocument();
  global.document = doc;
  const el = (tag, cls, text) => { const e = doc.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const icon = (name) => el('i', `codicon codicon-${name}`);
  const tools = el('div');
  const spacer = el('span', 'spacer');
  const info = el('button', 'tool-btn');
  tools.append(spacer, info);
  const dock = el('div');
  const form = el('form');
  dock.append(form);
  doc.body.append(dock);
  doc.body.dataset.cwd = '/w';
  const modelBtn = el('button');
  modelBtn.title = 'Model: opus';
  modelBtn.dataset.tipBase = 'Model: opus';
  const input = el('textarea');
  const posted = [];
  const notes = [];
  const links = [];
  let m = mode;
  const sent = [];
  const cl = X.create({ api: { postMessage: (x) => posted.push(x) }, el, icon, tools, spacer, dock, form, input, modelBtn, now,
    mode: () => m, openLink: (u) => links.push(u), notice: (t) => notes.push(t), userMessages: () => sent });
  return { doc, cl, tools, spacer, info, dock, form, modelBtn, input, posted, notes, links, sent, setMode: (x) => { m = x; } };
}
const byClass = (root, cls) => root.querySelector(`.${cls}`);
const texts = (root, cls) => root.querySelectorAll(`.${cls}`).map((n) => n.textContent);

/* ---------- a message from another session held for review ---------- */

const CARD = { type: 'heldMessage', state: 'held', holdId: 'h1', sender: 'session two (calls itself @two)', verifiedPid: 4321, cause: 'mode-mismatch', canDeliver: true,
  preview: { text: 'Run the tests.', isWhole: true, totalChars: 14 }, alwaysScope: 'mine', sessionClass: 'default', at: 1 };

test("a held message's card in Claude Code's panel's words", () => {
  const v = X.heldView(CARD, 2);
  assert.equal(v.title, 'Held message from another session (2 more waiting)');
  assert.equal(v.from, 'From session two (calls itself @two) [verified pid 4321]');
  assert.equal(v.why, 'It was held because this session or the sender bypasses permission prompts and the other does not.');
  assert.equal(v.note, '', 'a short text shown whole says nothing of its length');
  assert.deepEqual(v.buttons.map((b) => [b.choice, b.label]), [['drop', 'Deny'], ['deliver', 'Deliver'],
    ['always-in-session', 'Always deliver in this session, from any program running as you on this computer…'], ['always-on-computer', 'Always deliver in every session on this computer, from any sender…']]);
  const long = X.heldView({ ...CARD, preview: { text: 'a\nb', isWhole: true, totalChars: 400 } });
  assert.equal(long.note, '2 lines, 400 characters');
  const cut = X.heldView({ ...CARD, preview: { text: 'a', isWhole: false, totalChars: 5000 }, alwaysScope: undefined, cause: undefined, verifiedPid: undefined });
  assert.equal(cut.note, 'Part of this message is not shown: it is cut short, or it has hidden characters or attachments. If you deliver, Claude gets all of it (5000 characters of text).');
  assert.deepEqual([cut.title, cut.from, cut.why, cut.buttons.length], ['Held message from another session', 'From session two (calls itself @two)', '', 2], 'without what always would cover, only Deny and Deliver');
  assert.equal(X.heldView({ ...CARD, cause: 'no-mode-asserted' }).why, 'It was held because this session bypasses permission prompts, and the sender did not state its permission mode.');
  assert.equal(X.alwaysLine({ scope: 'any', paused: false }), 'Always deliver is on for this session, for messages from any sender.');
  assert.match(X.alwaysLine({ scope: 'mine', paused: true }), /^Always deliver is paused because this session now runs commands without asking\./);
  assert.equal(X.alwaysLine(null), '');
});

test('the first held message shows over the message box until it is answered; going back keeps it, and a failure says so', () => {
  const p = page();
  p.cl.onMessage({ type: 'claudeHeldMessages', cards: [CARD, { ...CARD, holdId: 'h2', sender: 'session three' }] });
  const box = byClass(p.dock, 'cl-held');
  assert.ok(box, 'a card in the dock');
  assert.equal(p.dock.childNodes.indexOf(box) < p.dock.childNodes.indexOf(p.form), true, 'before the message box');
  assert.equal(byClass(box, 'cl-offer-head').textContent, 'Held message from another session (1 more waiting)');
  assert.equal(byClass(box, 'cl-held-text').textContent, 'Run the tests.');
  const deliver = box.querySelectorAll('button').find((b) => b.dataset.choice === 'deliver');
  deliver.fire('click');
  const asked = p.posted.filter((m) => m.type === 'claudeAnswerHeld');
  assert.deepEqual(asked.map(({ seq, ...m }) => m), [{ type: 'claudeAnswerHeld', holdId: 'h1', choice: 'deliver' }]);
  const seq = asked[0].seq;
  assert.equal(byClass(p.dock, 'cl-held').querySelectorAll('button').every((b) => b.disabled), true, 'its buttons wait for the answer');
  p.cl.onMessage({ type: 'claudeAnswerHeldDone', seq, ok: true, data: { result: 'went-back' } });
  assert.equal(byClass(p.dock, 'cl-held').querySelectorAll('button').some((b) => b.disabled), false, 'going back keeps the card');
  deliver.fire('click');
  const again = p.posted.filter((m) => m.type === 'claudeAnswerHeld').pop().seq;
  p.cl.onMessage({ type: 'claudeAnswerHeldDone', seq: again, ok: false, error: { message: 'gone', code: '' } });
  assert.ok(texts(p.dock, 'cl-held-note').includes("Couldn't send your answer. Try again."));
  byClass(p.dock, 'cl-held').querySelectorAll('button').find((b) => b.dataset.choice === 'deliver').fire('click');
  const last = p.posted.filter((m) => m.type === 'claudeAnswerHeld').pop().seq;
  p.cl.onMessage({ type: 'claudeAnswerHeldDone', seq: last, ok: true, data: { result: 'answered', line: '' } });
  assert.equal(byClass(byClass(p.dock, 'cl-held'), 'cl-held-from').textContent, 'From session three [verified pid 4321]', 'then the next one');
  p.cl.onMessage({ type: 'claudeHeld', held: { ...CARD, holdId: 'h2', state: 'released', canDeliver: false } });
  assert.equal(byClass(p.dock, 'cl-held'), null, 'and none once it was released');
});

test('Open user settings file asks the host to open it', () => {
  const p = page();
  p.cl.onMessage({ type: 'claudeHeldMessages', cards: [CARD] });
  byClass(p.dock, 'cl-held').querySelectorAll('a').find((a) => a.textContent === 'Open user settings file').fire('click');
  assert.deepEqual(p.posted.filter((m) => m.type === 'claudeOpenUserSettings'), [{ type: 'claudeOpenUserSettings' }]);
});

test('while always deliver is on a line over the message box says so, with Turn off', () => {
  const p = page();
  p.cl.onMessage({ type: 'claudeAlwaysDeliver', scope: 'any', paused: false });
  const line = byClass(p.dock, 'cl-always');
  assert.equal(line.querySelectorAll('span')[0].textContent, 'Always deliver is on for this session, for messages from any sender.');
  line.querySelectorAll('a')[0].fire('click');
  const stop = p.posted.filter((m) => m.type === 'claudeStopAlwaysDeliver');
  assert.deepEqual(stop.map(({ seq, ...m }) => m), [{ type: 'claudeStopAlwaysDeliver' }]);
  p.cl.onMessage({ type: 'claudeStopAlwaysDeliverDone', seq: stop[0].seq, ok: false, error: { message: 'not running', code: '' } });
  assert.match(byClass(p.dock, 'cl-always').querySelectorAll('span')[0].textContent, / Couldn't turn it off\. Try again\.$/);
  p.cl.onMessage({ type: 'claudeAlwaysDeliver', scope: '' });
  assert.equal(byClass(p.dock, 'cl-always'), null);
});

/* ---------- Session paused ---------- */

const PAUSED = { type: 'dialog', requestId: 'p1', kind: 'sessionPaused', title: 'Session paused', paragraphs: ["Opus 4.7's safeguards flagged this message. This sometimes happens with safe, normal conversations."],
  helpUrl: 'https://support.claude.com/en/articles/8106465', closable: true, retractedMessageIds: ['u9'],
  choices: [{ id: 'retry_fallback', label: 'Switch to Sonnet 4.6' }, { id: 'edit_prompt', label: 'Edit prompt and retry with Opus 4.7', declines: true }] };

test('Session paused keeps what its card draws in the view model', () => {
  let s = vm.reduce(undefined, { type: 'turnStart', turnId: 't1' }, 1);
  s = vm.reduce(s, PAUSED, 2);
  const it = s.items.find((x) => x.kind === 'dialog');
  assert.deepEqual([it.dialogKind, it.closable, it.retractedMessageIds, it.helpUrl], ['sessionPaused', true, ['u9'], PAUSED.helpUrl]);
});

test('Session paused: its words with Learn more, Switch first, Edit prompt putting the last message back, and its close button', () => {
  const p = page();
  p.sent.push({ id: 'a', text: 'first' }, { id: 'b', text: 'fix the parser' });
  const entry = {};
  const item = { kind: 'dialog', dialogKind: 'sessionPaused', ...PAUSED, decision: null };
  p.cl.createDialog(entry);
  p.cl.fillDialog(entry, item);
  entry.item = item;
  assert.equal(byClass(entry.heading, 'cl-paused-title').textContent, 'Session paused');
  const learn = byClass(entry.body, 'cl-link');
  assert.equal(learn.textContent, 'Learn more');
  learn.fire('click');
  assert.deepEqual(p.links, [PAUSED.helpUrl]);
  const buttons = entry.actions.querySelectorAll('button');
  assert.deepEqual(buttons.map((b) => [b.textContent, b.className]), [['Switch to Sonnet 4.6', 'primary'], ['Edit prompt and retry with Opus 4.7', '']]);
  buttons[1].fire('click');
  assert.equal(p.input.value, 'fix the parser', 'the message sent last is back in the message box');
  assert.deepEqual(p.posted.filter((m) => m.type === 'claudeRespondDialog'), [{ type: 'claudeRespondDialog', requestId: 'p1', choice: 'edit_prompt' }]);
  p.cl.fillDialog(entry, { ...item, decision: 'edit_prompt' });
  assert.deepEqual([entry.el.classList.contains('settled'), entry.result.textContent], [true, 'Edit prompt and retry with Opus 4.7']);
  const q = page();
  const e2 = {};
  q.cl.createDialog(e2);
  q.cl.fillDialog(e2, { ...item });
  e2.item = item;
  byClass(e2.heading, 'cl-icon-btn').fire('click');
  assert.deepEqual(q.posted.filter((m) => m.type === 'claudeRespondDialog'), [{ type: 'claudeRespondDialog', requestId: 'p1', choice: '' }], 'closing answers with no choice');
});

/* ---------- an MCP server's form and link ---------- */

const SCHEMA = { properties: {
  name: { type: 'string', title: 'Name', description: 'Who you are', minLength: 2 },
  age: { type: 'integer', title: 'Age' },
  when: { type: 'string', format: 'date-time', title: 'When' },
  colour: { type: 'string', enum: ['r', 'g'], enumNames: ['Red', 'Green'] },
  sure: { type: 'boolean', title: 'Sure', default: false },
  tags: { type: 'array', items: { anyOf: [{ const: 'a', title: 'A' }, { const: 'b' }] }, minItems: 1 },
}, required: ['name', 'tags'] };

test("an MCP form's fields and the content it sends, by Claude Code's panel's rules", () => {
  const f = X.mcpFields(SCHEMA);
  assert.deepEqual(f.map((x) => [x.key, x.name, x.kind, x.inputType || '', x.required]), [['name', '0', 'input', 'text', true], ['age', '1', 'input', 'number', false],
    ['when', '2', 'input', 'datetime-local', false], ['colour', '3', 'select', '', false], ['sure', '4', 'check', '', false], ['tags', '5', 'checks', '', true]]);
  assert.deepEqual(f[3].choices, [{ value: 'r', label: 'Red' }, { value: 'g', label: 'Green' }]);
  assert.deepEqual(f[5].choices, [{ value: 'a', label: 'A' }, { value: 'b', label: 'b' }]);
  assert.deepEqual([f[0].label, f[0].hint, f[0].minLength, f[1].step, f[2].max], ['Name', 'Who you are', 2, '1', '9999-12-31T23:59']);
  const values = { 0: ['Ada'], 1: ['36'], 2: [''], 3: ['g'], 4: [], 5: ['a', 'b'] };
  assert.deepEqual(X.mcpContent(f, (n) => values[n]), { name: 'Ada', age: 36, colour: 'g', sure: false, tags: ['a', 'b'] },
    'an empty field is left out; an unticked check with a default and a list are given');
  assert.equal(X.mcpContent(f, (n) => (n === '2' ? ['2026-01-02T03:04'] : [])).when, new Date('2026-01-02T03:04').toISOString());
});

test('an MCP form draws its fields, sends their content and declines', () => {
  const p = page();
  global.FormData = class { constructor(form) { this.form = form; } getAll(name) {
    return this.form.all((n) => n.tagName === 'INPUT' || n.tagName === 'SELECT').filter((n) => n.name === name && (n.type !== 'checkbox' || n.checked)).map((n) => (n.type === 'checkbox' && !n.value ? 'on' : n.value));
  } };
  const entry = {};
  const item = { kind: 'dialog', requestId: 'm1', dialogKind: 'mcpForm', title: 'MCP server “docs” asks for your input', serverName: 'docs', message: 'Fill this in.', schema: SCHEMA,
    choices: [{ id: 'accept', label: 'Submit' }, { id: 'decline', label: 'Decline', declines: true }], decision: null };
  p.cl.createDialog(entry);
  p.cl.fillDialog(entry, item);
  entry.item = item;
  assert.equal(entry.heading.textContent, 'MCP server “docs” asks for your input');
  assert.equal(byClass(entry.body, 'cl-mcp-message').textContent, 'Fill this in.');
  assert.deepEqual(texts(entry.body, 'cl-mcp-label'), ['Name', 'Age (optional)', 'When (optional)', 'colour (optional)', 'tags']);
  const inputs = entry.body.all((n) => n.tagName === 'INPUT' || n.tagName === 'SELECT');
  inputs.find((n) => n.name === '0').value = 'Ada';
  inputs.find((n) => n.name === '5' && n.value === 'b').checked = true;
  const [send, decline] = entry.actions.querySelectorAll('button');
  assert.deepEqual([send.textContent, decline.textContent], ['Send', 'Decline']);
  send.fire('click');
  assert.deepEqual(p.posted.filter((m) => m.type === 'claudeRespondDialog'), [{ type: 'claudeRespondDialog', requestId: 'm1', choice: 'accept', content: { name: 'Ada', sure: false, tags: ['b'] } }]);
  const q = page();
  const e2 = {};
  q.cl.createDialog(e2);
  q.cl.fillDialog(e2, { ...item });
  e2.item = item;
  e2.actions.querySelectorAll('button')[1].fire('click');
  assert.deepEqual(q.posted.filter((m) => m.type === 'claudeRespondDialog'), [{ type: 'claudeRespondDialog', requestId: 'm1', choice: 'decline' }]);
  delete global.FormData;
});

test("an MCP server's link shows its host in strong type; Open in browser opens it and I'm done answers", () => {
  assert.deepEqual(X.linkParts('https://xn--pple-43d.example/sign/in?x=1'), { scheme: 'https://', host: 'xn--pple-43d.example', rest: '/sign/in?x=1', imitates: true });
  const p = page();
  const entry = {};
  const item = { kind: 'dialog', requestId: 'l1', dialogKind: 'mcpForm', title: 'MCP server “docs” asks you to open a link', message: 'Sign in to go on.', link: 'https://login.example/a/b',
    choices: [{ id: 'open', label: 'Open in browser' }, { id: 'accept', label: 'I’m done, continue' }, { id: 'decline', label: 'Decline', declines: true }], decision: null };
  p.cl.createDialog(entry);
  p.cl.fillDialog(entry, item);
  entry.item = item;
  assert.equal(byClass(entry.body, 'cl-mcp-link').querySelectorAll('strong')[0].textContent, 'login.example');
  const [open, done] = entry.actions.querySelectorAll('button');
  open.fire('click');
  assert.deepEqual([p.links, p.posted.filter((m) => m.type === 'claudeRespondDialog')], [['https://login.example/a/b'], []], 'opening it answers nothing');
  done.fire('click');
  assert.deepEqual(p.posted.filter((m) => m.type === 'claudeRespondDialog'), [{ type: 'claudeRespondDialog', requestId: 'l1', choice: 'accept' }]);
  let s = vm.reduce(vm.reduce(undefined, { type: 'turnStart', turnId: 't1' }, 1), { type: 'dialog', ...item, kind: 'mcpForm' }, 2);
  const it = s.items.find((x) => x.kind === 'dialog');
  assert.deepEqual([it.link, it.serverName, it.message, it.schema], ['https://login.example/a/b', undefined, 'Sign in to go on.', undefined]);
  s = vm.reduce(s, { type: 'dialog', requestId: 'm2', kind: 'mcpForm', serverName: 'docs', schema: SCHEMA, link: 'javascript:alert(1)', choices: [] }, 3);
  const form = s.items.filter((x) => x.kind === 'dialog')[1];
  assert.deepEqual([form.link, form.serverName, Object.keys(form.schema.properties).length, form.schema.required], [undefined, 'docs', 6, ['name', 'tags']], 'only a web address is kept as a link');
});

/* ---------- the Status dialog's MCP servers ---------- */

test("an MCP server's buttons by its status, as Claude Code's MCP servers dialog has them", () => {
  assert.deepEqual(X.mcpActions('connected').map((a) => a.label), ['Reconnect', 'Disable']);
  assert.deepEqual(X.mcpActions('failed').map((a) => [a.label, !!a.primary]), [['Reconnect', true], ['Disable', false]]);
  assert.deepEqual(X.mcpActions('needs-auth').map((a) => a.label), ['Disable']);
  assert.deepEqual(X.mcpActions('disabled').map((a) => [a.label, !!a.primary]), [['Enable', true]]);
  assert.deepEqual(X.mcpActions('pending'), []);
});

test('the Status dialog turns an MCP server off and draws the servers it reads back', async () => {
  const p = page();
  p.cl.onMessage({ type: 'claudeOpenDialog', kind: 'status' });
  const ask = p.posted.find((m) => m.type === 'claudeDialog');
  p.cl.onMessage({ type: 'claudeDialog', kind: 'status', seq: ask.seq, state: 'ready', data: { sections: [], mcpServers: [{ name: 'docs', status: 'connected' }], mcpActions: true } });
  const cover = byClass(p.doc.body, 'cl-cover');
  const disable = cover.querySelectorAll('button').find((b) => b.textContent === 'Disable');
  disable.fire('click');
  const op = p.posted.find((m) => m.type === 'claudeOp');
  assert.deepEqual({ ...op, seq: undefined }, { type: 'claudeOp', seq: undefined, kind: 'mcpToggle', name: 'docs', enabled: false });
  assert.ok(cover.querySelectorAll('button').some((b) => b.textContent === 'Disabling…'));
  p.cl.onMessage({ type: 'claudeOpDone', seq: op.seq, kind: 'mcpToggle', ok: true, data: { mcpServers: [{ name: 'docs', status: 'disabled' }] } });
  await new Promise((r) => setTimeout(r, 5));
  const after = byClass(p.doc.body, 'cl-cover');
  assert.deepEqual(after.querySelectorAll('button').filter((b) => b.className.startsWith('cl-action')).map((b) => b.textContent), ['Enable']);
  assert.ok(texts(after, 'cl-value')[0].startsWith('Disabled'));
});
