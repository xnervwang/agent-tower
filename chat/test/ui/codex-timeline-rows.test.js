// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Codex conversation's log as Codex's own page draws what only it has (media/codex-timeline.js) over the rows the
 * other agents' pages draw too: a command's card's Copy output; a read, a search or a listing as the shared row; a
 * sub-agent's row and its button; the line of a turn's reconnects and Retry under a busy server's error; a hook's
 * feedback and a notice folded to one line; the model change and rerouted lines; a compaction that shimmers; the time
 * under a reply and over your message; no line of its own between messages far apart in time.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const CT = require('../../media/codex-timeline.js');

const ROOT = path.join(__dirname, '..', '..');
const CSS = fs.readFileSync(path.join(ROOT, 'media', 'codex-timeline.css'), 'utf8');

const cmd = (command, extra = {}) => ({ kind: 'tool', id: extra.id || 'c1', turn: 't1', name: 'shell', at: 1000, state: 'done',
  input: JSON.stringify({ command, commandActions: [{ type: 'unknown', command }] }), ...extra });
const read = (file, extra = {}) => ({ kind: 'tool', id: extra.id || 'r1', turn: 't1', name: 'shell', at: 1000, state: 'done',
  input: JSON.stringify({ command: `cat ${file}`, commandActions: [{ type: 'read', command: `cat ${file}`, name: file, path: file }] }),
  actions: [{ type: 'read', command: `cat ${file}`, name: file, path: file }], ...extra });

/* A small stand-in for the elements the page draws: children, classes, attributes and the text in them. */
function fakeEl(tag = 'div') {
  const e = {
    tagName: String(tag).toUpperCase(), children: [], parent: null, className: '', dataset: {}, attrs: {}, listeners: {}, hidden: false, title: '', _text: '', tabIndex: -1,
    get textContent() { return this._text + this.children.map((c) => c.textContent).join(''); },
    set textContent(t) { this._text = String(t); this.children = []; },
    get parentNode() { return this.parent; },
    get isConnected() { let n = this; while (n.parent) n = n.parent; return n.root === true; },
    get classList() {
      const self = this;
      const list = () => self.className.split(/\s+/).filter(Boolean);
      return {
        add: (...c) => { self.className = [...new Set([...list(), ...c])].join(' '); },
        remove: (...c) => { self.className = list().filter((x) => !c.includes(x)).join(' '); },
        toggle: (c, on) => { const has = list().includes(c); const want = on === undefined ? !has : !!on; if (want !== has) self.classList[want ? 'add' : 'remove'](c); return want; },
        contains: (c) => list().includes(c),
      };
    },
    get nextElementSibling() { if (!this.parent) return null; const i = this.parent.children.indexOf(this); return this.parent.children[i + 1] || null; },
    get previousElementSibling() { if (!this.parent) return null; const i = this.parent.children.indexOf(this); return i > 0 ? this.parent.children[i - 1] : null; },
    append(...kids) { for (const k of kids) { if (k.parent) k.remove(); k.parent = this; this.children.push(k); } },
    prepend(k) { if (k.parent) k.remove(); k.parent = this; this.children.unshift(k); },
    replaceChildren(...kids) { for (const k of this.children) k.parent = null; this.children = []; this.append(...kids); },
    before(k) { if (!this.parent) return; if (k.parent) k.remove(); k.parent = this.parent; this.parent.children.splice(this.parent.children.indexOf(this), 0, k); },
    after(k) { if (!this.parent) return; if (k.parent) k.remove(); k.parent = this.parent; this.parent.children.splice(this.parent.children.indexOf(this) + 1, 0, k); },
    remove() { if (this.parent) { this.parent.children = this.parent.children.filter((c) => c !== this); this.parent = null; } },
    setAttribute(k, v) { this.attrs[k] = String(v); },
    getAttribute(k) { return Object.prototype.hasOwnProperty.call(this.attrs, k) ? this.attrs[k] : null; },
    removeAttribute(k) { delete this.attrs[k]; },
    addEventListener(t, fn) { (this.listeners[t] = this.listeners[t] || []).push(fn); },
  };
  return e;
}
const el = (tag, cls, text) => { const e = fakeEl(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const icon = (n) => el('span', `codicon codicon-${n}`);
const findIn = (node, re) => { if (re.test(node.className)) return node; for (const c of node.children) { const f = findIn(c, re); if (f) return f; } return null; };
const allIn = (node, re, out = []) => { if (re.test(node.className)) out.push(node); for (const c of node.children) allIn(c, re, out); return out; };
const fire = (node, type, extra = {}) => {
  let stopped = false;
  const ev = { type, target: node, stopPropagation() { stopped = true; }, preventDefault() {}, ...extra };
  for (const fn of node.listeners[type] || []) fn(ev);
  return stopped;
};
/* A call's row as chat.js builds one (its head, words, and a command's card). */
function toolRow(item) {
  const r = { el: el('div', 'tool tl'), head: el('div', 'tool-head'), name: el('span', 'tool-name'), summary: el('span', 'tool-summary'), state: el('span', 'tool-state'), item };
  r.head.setAttribute('role', 'button');
  r.head.setAttribute('aria-expanded', 'false');
  r.head.tabIndex = 0;
  r.head.title = 'Show the input and result';
  r.head.append(r.name, r.summary, r.state);
  r.outBox = el('div', 'tool-row tool-out');
  r.outPre = el('pre');
  r.outBox.append(r.outPre);
  r.inPre = el('pre');
  r.endLine = el('div', 'tool-end');
  r.endWords = el('span', null, 'Success');
  r.endLine.append(el('span', 'codicon'), r.endWords);
  const body = el('div', 'tool-body');
  body.append(r.outBox, r.endLine);
  r.el.append(r.head, body);
  return r;
}
const page = (entries, more = {}) => {
  const posted = [];
  const log = el('div', 'log');
  log.root = true;
  for (const e of entries()) log.append(e.el);
  const p = CT.create({ el, icon, entries, head: () => null, now: () => 5000, api: { postMessage: (m) => posted.push(m) }, ...more });
  return { p, posted, log };
};

/* ---------- M119, M122, M124: a call's row on the page ---------- */

test("a command's card has Copy output over its output, which copies what it printed", () => {
  const item = cmd('ls nope', { state: 'error', result: 'ls: nope: No such file\nExit code 1', display: { exitCode: 1 } });
  const row = toolRow(item);
  const { p, posted } = page(() => [row]);
  p.paintTool(row, item);
  const b = findIn(row.outBox, /\bcx-copy-out\b/);
  assert.ok(b, 'a button over the output');
  assert.equal(b.tagName, 'BUTTON');
  assert.equal(b.getAttribute('aria-label'), 'Copy output');
  assert.equal(b.dataset.tip, 'Copy output');
  fire(b, 'click');
  assert.deepEqual(posted.at(-1), { type: 'copy', text: 'ls: nope: No such file' }, 'without the line the engine adds');
  assert.match(CSS, /\.tool-out:hover \.cx-copy-out,\n\.cx-copy-out:focus-visible \{\n\s*opacity: 1;/, 'shown with the pointer over the output');
});

test("Copy output keeps clear of the output box's scroll bar, left of it by the bar's width, measured as the box changes size", () => {
  const item = cmd('seq 1 400', { result: '1\n2\n3' });
  const row = toolRow(item);
  const observed = [];
  let measure = null;
  const win = {
    getComputedStyle: () => ({ borderLeftWidth: '0px', borderRightWidth: '0px' }),
    ResizeObserver: class { constructor(fn) { measure = fn; } observe(target) { observed.push(target); } },
  };
  row.outPre.ownerDocument = { defaultView: win };
  Object.assign(row.outPre, { offsetWidth: 400, clientWidth: 400 });
  /* Elements with a style that keeps its custom properties. */
  const styled = (tag, cls, text) => {
    const e = el(tag, cls, text);
    const props = {};
    e.style = { setProperty: (k, v) => { props[k] = String(v); }, removeProperty: (k) => { delete props[k]; }, getPropertyValue: (k) => props[k] || '' };
    return e;
  };
  const { p } = page(() => [row], { el: styled });
  p.paintTool(row, item);
  p.paintTool(row, item);
  const b = findIn(row.outBox, /\bcx-copy-out\b/);
  assert.deepEqual(observed, [row.outPre], 'the box is watched, once, by one observer');
  assert.equal(b.style.getPropertyValue('--cx-out-bar'), '', 'not measured as the row is drawn, but once the box is laid out');
  measure([{ target: row.outPre }]);
  assert.equal(b.style.getPropertyValue('--cx-out-bar'), '', 'no bar while the lines do not scroll');
  /* The whole output shown, its lines scroll in the box: a 10px bar takes its right edge. */
  row.outPre.clientWidth = 390;
  measure([{ target: row.outPre }]);
  assert.equal(b.style.getPropertyValue('--cx-out-bar'), '10px', 'moved left by the 10px bar');
  row.outPre.clientWidth = 400;
  measure([{ target: row.outPre }]);
  assert.equal(b.style.getPropertyValue('--cx-out-bar'), '', 'back where it was once the box no longer scrolls');
  assert.match(CSS, /\.cx-copy-out \{\n\s*position: absolute;\n\s*top: 2px;\n\s*right: calc\(10px \+ var\(--cx-out-bar, 0px\)\);/,
    'the style sheet sets it 10px from the box\'s right, and the bar\'s width further left');
});

test('a read, a search or a listing is the shared row, which opens as any call\'s row does, as the Claude Code panel\'s new look draws a Read', () => {
  const item = read('README.md');
  const row = toolRow(item);
  const { p } = page(() => [row]);
  p.paintTool(row, item);
  assert.equal(row.head.getAttribute('aria-expanded'), 'false', 'it opens');
  assert.equal(row.head.getAttribute('role'), 'button');
  assert.ok(!row.el.classList.contains('cx-noopen'));
  assert.equal(fire(row.head, 'click'), false, 'a click reaches chat.js');
  assert.equal(row.name.textContent, '', 'its name is chat.js\'s');
});

/* ---------- M137, M138: a sub-agent's row ---------- */

test("a sub-agent's line says interrupted, unavailable and updated, and a message one sent is a line of its own", () => {
  assert.equal(CT.childLine({ title: 'Verify totals', status: 'interrupted' }), 'Verify totals interrupted');
  assert.equal(CT.childLine({ title: 'Verify totals', status: 'unavailable' }), 'Verify totals unavailable');
  assert.equal(CT.childLine({ title: 'Verify totals', status: 'stopped', said: 'updated' }), 'Verify totals updated');
  assert.equal(CT.childLine({ title: 'Verify totals', said: 'message' }), 'Sent message to Verify totals');
  assert.equal(CT.childLine({ title: '', said: 'message' }), 'Sent message to parent');
  assert.equal(CT.childLine({ title: 'Verify totals', status: 'done' }), 'Verify totals finished');
});

test("a sub-agent's row keeps the shared row and box, with a button at its right that opens its conversation", () => {
  const box = { box: el('div', 'child'), head: el('div', 'child-head'), state: el('span', 'child-state') };
  box.head.append(box.state);
  box.box.append(box.head);
  const row = { el: el('div', 'tool subagent tl'), childC: box, item: { kind: 'subagent', id: 's1' } };
  row.el.append(box.box);
  const { p, posted } = page(() => [row]);
  p.paintItem(row, { kind: 'subagent', id: 's1', childId: 'th-9', title: 'Verify totals', status: 'running' });
  assert.equal(findIn(row.el, /\bcx-child-line\b/), null, 'no line of its own');
  assert.ok(box.box.children.includes(box.head), 'the shared box stays');
  /* A sub-agent that is an item of its own has the shared Agent row over its box, with the button on that row's head as
     on a call's row. */
  const rowHead = row.el.children.find((n) => /\btool-head\b/.test(n.className));
  assert.ok(rowHead, 'it has the shared Agent row');
  const b = findIn(rowHead, /\bcx-child-open\b/);
  assert.equal(b.tagName, 'BUTTON');
  assert.equal(b.getAttribute('aria-label'), 'Open Verify totals subagent');
  assert.equal(b.hidden, false);
  fire(b, 'click');
  assert.deepEqual(posted.at(-1), { type: 'openConversation', sourceId: 'codex', sessionId: 'th-9' });
  const call = toolRow({ kind: 'tool', id: 't1', turn: 't1', name: 'task', state: 'done' });
  p.paintItem(call, { ...call.item, child: { childId: 'th-9', title: 'Verify totals', status: 'done' } });
  assert.ok(!findIn(call.head, /\bcx-child-open\b/), 'a call without the shared box has none');
  const msgBox = { box: el('div', 'child'), head: el('div', 'child-head'), state: el('span', 'child-state') };
  msgBox.head.append(msgBox.state);
  const msg = { el: el('div', 'tool subagent tl'), childC: msgBox, item: { kind: 'subagent', id: 's2' } };
  p.paintItem(msg, { kind: 'subagent', id: 's2', childId: 'th-9', title: 'Verify totals', said: 'message' });
  assert.equal(findIn(msgBox.head, /\bcx-child-open\b/).hidden, true, 'a message is not one to open');
  assert.equal(msgBox.state.textContent, 'Sent message to Verify totals', 'its box says it was a message');
});

/* ---------- M139, M140: reconnects and Retry ---------- */

test('reconnecting is one line of the turn, Reconnecting N/M, the next reconnect taking it over, Server is busy when it is', () => {
  assert.deepEqual(CT.reconnectWords({ attempt: 1, error: 'Model unavailable: Reconnecting... 2/5', at: 1 }), { text: 'Reconnecting 2/5', details: '' });
  assert.deepEqual(CT.reconnectWords({ attempt: 3, maxAttempts: 5, serverBusy: true, message: 'x', details: 'why', at: 1 }), { text: 'Server is busy, reconnecting 3/5', details: 'why' });
  assert.deepEqual(CT.reconnectWords({ attempt: 1, message: 'stream closed', at: 1 }), { text: 'stream closed', details: '' });
  assert.equal(CT.reconnectWords(null), null);
  const user = { el: el('div', 'msg user'), item: { kind: 'user', id: 'u1', turn: 't1', at: 1000 } };
  const call = toolRow(cmd('make', { id: 'c1', state: 'running' }));
  let retry = { attempt: 2, maxAttempts: 5, message: 'Reconnecting... 2/5', details: 'socket hang up', at: 2000 };
  const { p, log } = page(() => [user, call], { head: () => ({ status: 'working', retry }) });
  p.paintTimeline();
  const lines = () => allIn(log, /\bcx-reconnect\b(?!-)/);
  assert.equal(lines().length, 1);
  assert.equal(findIn(lines()[0], /\bcx-reconnect-words\b/).textContent, 'Reconnecting 2/5');
  retry = { attempt: 3, maxAttempts: 5, message: 'Reconnecting... 3/5', details: 'socket hang up', at: 3000 };
  p.paintTimeline();
  assert.equal(lines().length, 1, 'the next reconnect takes the line over');
  assert.equal(findIn(lines()[0], /\bcx-reconnect-words\b/).textContent, 'Reconnecting 3/5');
  const head = findIn(lines()[0], /\bcx-reconnect-head\b/);
  assert.equal(head.getAttribute('aria-expanded'), 'false', 'with details it opens');
  fire(head, 'click');
  assert.ok(lines()[0].classList.contains('open'));
  assert.equal(findIn(lines()[0], /\bcx-reconnect-details\b/).textContent, 'socket hang up');
  retry = null;
  p.paintTimeline();
  assert.equal(lines().length, 1, 'it stays once the turn goes on');
});

test("Retry stands under a busy server's error of the last turn, and asks the host to start the turn again", () => {
  const notice = { el: el('div', 'notice level-error', 'Model unavailable: busy'), item: { kind: 'notice', id: 'n1', turn: 't1', level: 'error', errorKind: 'serverBusy', text: 'busy' } };
  const other = { el: el('div', 'notice level-error', 'x'), item: { kind: 'notice', id: 'n2', turn: 't1', level: 'error', text: 'x' } };
  const { p, posted } = page(() => [notice, other], { head: () => ({ status: 'idle' }) });
  p.paintTimeline();
  const b = findIn(notice.el, /\bcx-retry\b/);
  assert.ok(b && !b.hidden, 'Retry under it');
  assert.equal(b.textContent, 'Retry', 'no countdown: this Codex retries a busy server itself');
  assert.equal(findIn(other.el, /\bcx-retry\b/), null, 'not under any other error');
  fire(b, 'click');
  assert.deepEqual(posted.at(-1), { type: 'cxRetryCapacity' });
  const H = require('../../src/host/codex-timeline');
  const asked = [];
  const part = { onMessage: () => false };
  H.detailPage(part, { vscode: { workspace: { getConfiguration: () => ({ get: () => undefined }), onDidChangeConfiguration: () => ({ dispose() {} }) } },
    conversation: { resumeTurn: (o) => { asked.push(o); return Promise.resolve(); } } });
  assert.equal(part.onMessage({ type: 'cxRetryCapacity' }), true);
  return Promise.resolve().then(() => assert.deepEqual(asked, [{ turnTrigger: 'capacity_retry_manual' }]));
});

/* ---------- M141, M142: a hook's feedback and a notice ---------- */

test("a hook's feedback folds to one dim line on the right that a click opens and folds, not a click that selects words", () => {
  const body = el('div', 'aside-text', 'Update the plan.\n- then the brief');
  const entry = { el: el('details', 'reasoning aside tl'), body, item: { kind: 'aside', id: 'a1', label: 'Hook feedback', text: 'Update the plan.\n- then the brief' } };
  entry.el.append(el('summary'), body);
  const { p } = page(() => [entry]);
  p.paintTimeline();
  assert.ok(entry.el.classList.contains('cx-hook') && entry.el.classList.contains('cx-folded'), 'folded at first');
  assert.equal(findIn(entry.el, /\bcx-fold-line\b/).textContent, 'Update the plan. · then the brief');
  assert.ok(findIn(entry.el, /\bcx-hook-label\b/), 'Hook feedback under it');
  fire(entry.el, 'click');
  assert.ok(!entry.el.classList.contains('cx-folded'), 'a click opens it');
  global.getSelection = () => ({ isCollapsed: false });
  try { fire(entry.el, 'click'); } finally { delete global.getSelection; }
  assert.ok(!entry.el.classList.contains('cx-folded'), 'not while words are selected');
  fire(entry.el, 'click');
  assert.ok(entry.el.classList.contains('cx-folded'), 'and folds again');
  assert.match(CSS, /details\.aside\.cx-hook\.cx-folded \.aside-text,\nbody\.cx-tl #log details\.aside\.cx-hook:not\(\.cx-folded\) \.cx-fold-line \{\n\s*display: none;/);
});

test('a notice Agent Tower sent is folded the same way, on the right, its lines on its one line', () => {
  const text = 'Conversations you manage changed:\n- Build (codex:01234567-89ab-cdef-0123-456789abcdef) is idle\n\n- Tests finished';
  assert.equal(CT.asideFold({ label: 'Agent Tower notice', text }), 'Agent Tower notice: Conversations you manage changed: · Build is idle · Tests finished');
  assert.equal(CT.asideFold({ label: 'Agent Tower notice', text: 'Conversations you manage changed:\n- Lint (antigravity:0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d) is idle' }),
    'Agent Tower notice: Conversations you manage changed: · Lint is idle', "an Antigravity conversation's key is left out too");
  assert.equal(CT.asideFold({ label: 'Supervisor notice from Agent Tower', system: true, text: '"Release checks" (codex:01234567-89ab-cdef-0123-456789abcdef) finished its turn.\n  Now: idle' }),
    null, "Agent Tower's notice to a supervisor is not folded");
  assert.equal(CT.asideFold({ label: 'Codex Plus notice', text: 'work this conversation left running has ended.\n- npm run build (pid 31337) ended' }),
    'Codex Plus notice: work this conversation left running has ended. · npm run build (pid 31337) ended', 'and so is a notice Codex Plus left in the conversation');
  assert.equal(CT.asideFold({ label: 'Release checks', text: 'x' }), null, 'a sender of another kind is not a notice');
  const body = el('div', 'aside-text', text);
  const entry = { el: el('details', 'reasoning aside tl'), body, item: { kind: 'aside', id: 'a2', label: 'Agent Tower notice', text } };
  entry.el.append(el('summary'), body);
  const { p } = page(() => [entry]);
  p.paintTimeline();
  assert.ok(entry.el.classList.contains('cx-hook') && entry.el.classList.contains('cx-notice'), 'drawn on the right as a hook is');
  assert.ok(!findIn(entry.el, /\bcx-hook-label\b/) || findIn(entry.el, /\bcx-hook-label\b/).hidden, 'without Hook feedback');
});

test("Agent Tower's notices, to a supervisor and to any conversation, look the same on every page, while the notices Codex Plus left fold", () => {
  const P = require('../../media/chat.js');
  const tower = [['Supervisor notice from Agent Tower', 'Conversations you manage changed:\n- "Docs pass" (claude:00000000-0000-4000-8000-0000000000a2) is waiting for the user.'],
    ['Steward notice from Agent Tower', 'Conversations you manage changed:\n- "Build" is idle']];
  tower.push(['Agent Tower notice', 'work this conversation left running has ended.\n- npm run build (pid 31337) ended']);
  for (const [label, text] of tower) {
    assert.ok(P.TOWER_CARD.test(label), `chat.js draws ${label} as Agent Tower's card`);
    assert.equal(CT.asideFold({ kind: 'aside', label, text, system: true, raw: text }), null, `${label} is not folded`);
  }
  const towerEntry = { el: el('details', 'reasoning aside tl tower-notice'), body: el('div', 'aside-text', tower[0][1]),
    item: { kind: 'aside', id: 'tn1', label: tower[0][0], text: tower[0][1], system: true, raw: tower[0][1] } };
  towerEntry.el.open = false;
  towerEntry.el.append(el('summary'), towerEntry.body);
  const ownText = 'work this conversation left running has ended.\n- npm run build (pid 31337) ended';
  const ownEntry = { el: el('details', 'reasoning aside tl'), body: el('div', 'aside-text', ownText),
    item: { kind: 'aside', id: 'tn2', label: 'Codex Plus notice', text: ownText, system: true, raw: ownText } };
  ownEntry.el.append(el('summary'), ownEntry.body);
  const { p } = page(() => [towerEntry, ownEntry]);
  p.paintTimeline();
  assert.equal(towerEntry.el.open, false, 'the notice to a supervisor stays folded to its summary line');
  assert.ok(!towerEntry.el.classList.contains('cx-hook') && !towerEntry.el.classList.contains('cx-notice') && !towerEntry.el.classList.contains('cx-folded'), 'and gets none of the classes of a folded Codex row');
  assert.equal(findIn(towerEntry.el, /\bcx-fold-line\b/), null, 'with no line of its own from the Codex page');
  assert.equal((towerEntry.el.listeners.click || []).length, 0, 'and no click listener that would open it');
  assert.ok(ownEntry.el.classList.contains('cx-notice') && ownEntry.el.classList.contains('cx-folded'), 'a notice Codex Plus left in the conversation is folded');
  assert.equal(findIn(ownEntry.el, /\bcx-fold-line\b/).textContent, 'Codex Plus notice: work this conversation left running has ended. · npm run build (pid 31337) ended');
});

/* ---------- M143, M144: the lines across the log ---------- */

test("a model change's line has an icon before its words and an ⓘ that takes the focus, named for a screen reader", () => {
  const entry = { el: el('div', 'tool other') };
  const { p } = page(() => []);
  p.paintOther(entry, { kind: 'other', otherKind: 'modelChanged', title: 'Model changed from A to B.' });
  const mark = findIn(entry.el, /\bcx-divider-mark\b/);
  assert.ok(mark && !mark.hidden && findIn(mark, /codicon/), 'an icon before the words');
  const info = findIn(entry.el, /\bcx-divider-info\b/);
  assert.equal(info.getAttribute('role'), 'img');
  assert.equal(info.getAttribute('aria-label'), 'Model change warning');
  assert.equal(info.tabIndex, 0);
  assert.equal(info.dataset.tipFocus, 'true', 'its tip shows with the focus');
  assert.equal(info.dataset.tip, CT.MODEL_CHANGE_TIP);
});

test("a request rerouted for cyber risk ends its line with a button whose tip's address is a link", () => {
  const entry = { el: el('div', 'tool other') };
  const { p, posted } = page(() => []);
  const text = 'Heads up, your request was re-routed to reduce cyber-abuse risk.\nThink this is a mistake? Request a review at chatgpt.com/cyber or report via /feedback';
  p.paintOther(entry, { kind: 'other', otherKind: 'model/rerouted', title: 'Your request was routed to gpt-5.', text });
  const btn = findIn(entry.el, /\bcx-reroute-btn\b/);
  assert.equal(btn.tagName, 'BUTTON');
  assert.equal(btn.getAttribute('aria-label'), 'Heads up, your request was re-routed to reduce cyber-abuse risk.');
  const link = findIn(entry.el, /\bcx-reroute-link\b/);
  assert.equal(link.textContent, 'chatgpt.com/cyber');
  fire(link, 'click');
  assert.deepEqual(posted.at(-1), { type: 'openLink', href: 'https://chatgpt.com/cyber' });
  assert.ok(findIn(entry.el, /\bcx-divider-info\b/).hidden, 'no plain ⓘ beside it');
  assert.match(CSS, /\.cx-reroute:hover \.cx-reroute-tip,\n\.cx-reroute:focus-within \.cx-reroute-tip \{\n\s*display: block;/, 'the tip stays while the pointer is in it');
});

/* The tip shows whenever the pointer or the focus is in its box, so the button refers to it all along, and it goes with
   the box, which holds the button too. */
test('the rerouted line\'s tip is described by its button and sits in the button\'s box', () => {
  const entry = { el: el('div', 'tool other') };
  const { p } = page(() => []);
  const text = 'Heads up, your request was re-routed to reduce cyber-abuse risk.\nThink this is a mistake? Request a review at chatgpt.com/cyber or report via /feedback';
  p.paintOther(entry, { kind: 'other', otherKind: 'model/rerouted', title: 'Your request was routed to gpt-5.', text });
  const btn = findIn(entry.el, /\bcx-reroute-btn\b/);
  const tip = findIn(entry.el, /\bcx-reroute-tip\b/);
  assert.equal(tip.getAttribute('role'), 'tooltip');
  assert.ok(tip.id, 'the tip has an id');
  assert.equal(btn.getAttribute('aria-describedby'), tip.id, 'which the button refers to');
  assert.equal(tip.parent, btn.parent, 'in the box that holds the button');
  p.paintOther(entry, { kind: 'other', otherKind: 'model/rerouted', title: 'Your request was routed to gpt-5.', text: `${text}\nA third line.` });
  assert.equal(btn.getAttribute('aria-describedby'), tip.id, 'new words keep the one reference');
});

/* ---------- M145: a compaction ---------- */

test('a compaction under way shimmers, and stops once done', () => {
  const entry = { el: el('div', 'compaction'), label: el('span', 'compaction-label') };
  entry.el.append(entry.label);
  const { p } = page(() => []);
  p.paintItem(entry, { kind: 'compaction', status: 'running', at: 4000 });
  assert.ok(entry.label.classList.contains('cx-shimmer'));
  p.paintItem(entry, { kind: 'compaction', status: 'completed', at: 4000 });
  assert.ok(!entry.label.classList.contains('cx-shimmer'));
});

/* ---------- M146, M148: times ---------- */

test('the time under a reply has the time in full in its tip, and your message has its time where the page writes none', () => {
  const at = new Date(2026, 10, 10, 2, 5, 33).getTime();
  const acts = el('div', 'reply-acts');
  const reply = { el: el('div', 'msg reply tl'), acts, item: { kind: 'text', id: 'x1', turn: 't1', at } };
  reply.el.append(acts);
  const actions = el('div', 'user-actions');
  const user = { el: el('div', 'msg user'), item: { kind: 'user', id: 'u1', turn: 't1', at } };
  user.el.append(el('div', 'user-box'), actions);
  const { p } = page(() => [user, reply], { now: () => at + 60e3 });
  p.paintTimeline();
  const full = new Intl.DateTimeFormat('en-US', { dateStyle: 'full', timeStyle: 'long' }).format(new Date(at));
  assert.match(full, /^Tuesday, November 10, 2026 at 2:05:33 AM /);
  const t = findIn(reply.el, /\bcx-reply-time\b/);
  assert.equal(t.getAttribute('title'), full);
  const u = findIn(actions, /\bcx-user-time\b/);
  assert.ok(u, "your message's time among its buttons");
  assert.equal(u.textContent, '2:05 AM');
  assert.equal(u.getAttribute('title'), full);
  assert.match(CSS, /body\[data-off~="timestamps"\] \.cx-user-time \{\n\s*display: inline;/, 'shown where the page writes no time of its own');
  assert.match(CSS, /body:not\(\[data-off~="timestamps"\]\) \.cx-reply-time \{\n\s*display: none;/, 'and the reply\'s not drawn where the page writes its own over it');
});

test('a reply\'s time is at the end of the time line under its words, after the figures, not among its buttons', () => {
  const at = new Date(2026, 10, 10, 2, 5, 33).getTime();
  const acts = el('div', 'reply-acts');
  const meta = el('div', 'meta');
  const figures = el('span', 'figures');
  meta.append(el('span', 'time'), figures);
  const reply = { el: el('div', 'msg reply tl'), acts, meta, item: { kind: 'text', id: 'x1', turn: 't1', at } };
  reply.el.append(el('div', 'md'), meta, acts);
  const { p } = page(() => [reply], { now: () => at + 60e3 });
  p.paintTimeline();
  const t = findIn(meta, /\bcx-reply-time\b/);
  assert.ok(t, 'in the time line');
  assert.equal(findIn(acts, /\bcx-reply-time\b/), null, 'not among the buttons');
  assert.equal(meta.children[meta.children.length - 1], t, 'at its end');
  meta.append(el('span', 'call-figures'));
  p.paintTimeline();
  assert.equal(meta.children[meta.children.length - 1], t, 'and still last after call figures are added');
  /* In the time line's font size and colour. */
  assert.match(CSS, /\nbody\[data-look="codex"\] \.msg\.reply > \.meta > \.cx-reply-time \{\n\s*margin-left: 0\.5em;\n\s*font-size: inherit;\n\s*color: var\(--at-ink-read\);\n\}/);
});

test('a Codex page draws no separator of its own between messages far apart: the page\'s date line goes where the day changes', () => {
  const at = new Date(2026, 10, 10, 1, 45).getTime();
  const user = { el: el('div', 'msg user'), item: { kind: 'user', id: 'u1', turn: 't1', at } };
  const { p, log } = page(() => [user], { now: () => new Date(2026, 10, 30, 12, 0).getTime() });
  p.paintTimeline();
  assert.equal(findIn(log, /\bcx-day\b/), null, 'no line of Codex\'s over the message');
  assert.ok(!CSS.includes('.cx-day'));
});

/* ---------- a quiet reply ---------- */

test("a quiet reply is a reply as any other: no Thinking line of Codex's under it while its turn runs", () => {
  const user = { el: el('div', 'msg user'), item: { kind: 'user', id: 'u1', turn: 't1', at: 4000 } };
  const reply = { el: el('div', 'msg reply tl'), item: { kind: 'text', id: 'q3', turn: 't1', at: 4500, quiet: true, text: '-' } };
  const { p, log } = page(() => [user, reply], { head: () => ({ status: 'working' }), clock: () => 5000 });
  p.paintTimeline();
  assert.equal(findIn(log, /\bcx-think-line\b/), null, 'no Thinking line under a quiet reply');
  assert.equal(CT.daySeparators, undefined, 'and no line of its own between messages far apart');
});
