// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Codex conversation's log as Codex's own page draws it (media/codex-timeline.js): the words of a command's row
 * (its time, a background terminal, a command reading the date, a skill's script), of a web search's row, of a group's
 * line and of a running group's line; a command's card's Copy output; reads, searches and listings that do not open;
 * a sub-agent's line and its button; the line of a turn's reconnects and Retry under a busy server's error; a hook's
 * feedback and a notice folded to one line; the model change and rerouted lines; a compaction that shimmers; the time
 * under a reply and over your message; the line between messages far apart in time.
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
const patch = (files, extra = {}) => ({ kind: 'tool', id: extra.id || 'p1', turn: 't1', name: 'apply_patch', at: 1000, state: 'done',
  input: JSON.stringify({ patchText: `*** Begin Patch\n${files.map(([k, f]) => `*** ${k} File: ${f}\n+x`).join('\n')}\n*** End Patch` }), ...extra });
const read = (file, extra = {}) => ({ kind: 'tool', id: extra.id || 'r1', turn: 't1', name: 'shell', at: 1000, state: 'done',
  input: JSON.stringify({ command: `cat ${file}`, commandActions: [{ type: 'read', command: `cat ${file}`, name: file, path: file }] }),
  actions: [{ type: 'read', command: `cat ${file}`, name: file, path: file }], ...extra });
const search = (query, where, extra = {}) => {
  const a = { type: 'search', command: 'rg', ...(query ? { query } : {}), ...(where ? { path: where } : {}) };
  return { kind: 'tool', id: extra.id || 's1', turn: 't1', name: 'shell', at: 1000, state: 'done', input: JSON.stringify({ command: 'rg', commandActions: [a] }), actions: [a], ...extra };
};
const words = (w) => (w ? [w.name, w.summary, w.after].filter(Boolean).join(' ') : null);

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

/* ---------- M117: a group's words ---------- */

test("a command that fetches a page from the web counts as searching the web in its group's words, not as a command, as on Codex's page", () => {
  const curl = cmd('curl -s https://example.com', { id: 'c1', display: { exitCode: 0 } });
  const echo = cmd('echo hi', { id: 'c2', display: { exitCode: 0 } });
  assert.equal(CT.groupLabel([curl, echo]), 'Ran a command, searched the web');
  assert.equal(CT.groupLabel([read('a.txt'), curl]), 'Read files, searched the web');
  assert.equal(CT.groupLabel([read('a.txt'), { ...curl, state: 'running', display: null }]), 'Read files, searched the web', 'one still running too');
  assert.equal(CT.groupLabel([read('a.txt'), { ...curl, state: 'error', display: { exitCode: 6 } }]), 'Read files, ran a command', 'one that failed stays a command');
});

test('the files a change stopped part way was creating are Stopped creating a file, the others Edited files', () => {
  assert.equal(CT.groupLabel([patch([['Add', 'new.txt']], { state: 'aborted' }), read('a.txt')]), 'Stopped creating a file, read files');
  assert.equal(CT.groupLabel([patch([['Add', 'a.txt'], ['Add', 'b.txt']], { state: 'aborted' })]), 'Stopped creating files');
  assert.equal(CT.groupLabel([patch([['Update', 'a.txt'], ['Add', 'b.txt']], { state: 'aborted' })]), 'Edited a file, stopped creating a file', 'a file it was changing is still edited');
  assert.equal(CT.groupLabel([patch([['Add', 'a.txt']]), read('b.txt')]), 'Edited a file, read files', 'a file it made is edited');
});

test('a running command without a line of its own heads its group as Running command', () => {
  assert.equal(CT.runningLabel(cmd('', { state: 'running' })), 'Running command');
  assert.equal(CT.runningLabel(cmd('sleep 5', { state: 'running' })), 'Running sleep 5');
});

/* ---------- M118, M120, M121, M126: a command's row ---------- */

test("a command's row says how long it ran, as Codex's page: in its time, after its stop, for while it runs, nothing under a second", () => {
  assert.equal(words(CT.callWords(cmd('make', { display: { exitCode: 0, durationMs: 2300 } }))), 'Ran make in 2s');
  assert.equal(words(CT.callWords(cmd('make', { state: 'aborted', display: { exitCode: null, durationMs: 2300 } }))), 'Stopped make after 2s');
  assert.equal(words(CT.callWords(cmd('make', { display: { exitCode: 0, durationMs: 900 } }))), 'Ran make', 'under a second');
  assert.equal(words(CT.callWords(cmd('make', { display: { exitCode: 0, durationMs: 125000 } }))), 'Ran make in 2m 5s');
  assert.equal(CT.elapsedText(120000), '2m 0s', "a minute's seconds are written when they are none");
  assert.equal(CT.elapsedText(3605000), '1h 0m 5s');
  assert.equal(words(CT.callWords(cmd('make', { display: { exitCode: 0, durationMs: 2300, processId: 'p1' } }), { turnOver: true })), 'Ran make',
    "a background terminal once its turn is over has no time");
  assert.equal(words(CT.callWords(cmd('make', { display: { exitCode: 0, durationMs: 2300, processId: 'p1' } }))), 'Ran make in 2s', 'while its turn runs it has one');
  assert.equal(words(CT.callWords(cmd('sleep 9', { state: 'running', at: 4700 }), { now: 5000 })), 'Running sleep 9', 'no "for 0s" in its first second');
  assert.equal(words(CT.callWords(cmd('sleep 9', { state: 'running', at: 1000 }), { now: 4500 })), 'Running sleep 9 for 3s');
});

test("a command that reads the date, a skill's script and a command without a line are named as Codex's page names them", () => {
  assert.equal(words(CT.callWords(cmd('date'))), 'Checked the current date and time');
  assert.equal(words(CT.callWords(cmd('date +%Y-%m-%d', { display: { exitCode: 0, durationMs: 1200 } }))), 'Checked the current date and time in 1s');
  assert.equal(words(CT.callWords(cmd('date -u', { state: 'aborted' }))), 'Stopped checking the current date and time');
  assert.equal(words(CT.callWords(cmd('date', { state: 'running', at: 4000 }), { now: 4500, background: true })), 'Checking the current date and time');
  assert.equal(CT.dateCommand('date; rm x'), false, 'a line with more in it is not');
  assert.equal(CT.dateCommand('date -d tomorrow'), false);
  const script = 'python3 /home/u/.codex/skills/fmt/scripts/run.py --all';
  assert.deepEqual(CT.skillScript(script), { fileName: 'run.py', skillName: 'Fmt' });
  assert.equal(CT.skillScript('python3 tools/run.py'), null, 'not a skill');
  assert.equal(words(CT.callWords(cmd(script))), 'Ran script run.py from Fmt skill');
  assert.equal(words(CT.callWords(cmd(script, { state: 'running' }), { background: true })), 'Started background terminal running run.py from Fmt skill');
  assert.equal(words(CT.callWords(cmd(script, { display: { exitCode: 0, processId: 'p1' } }), { turnOver: true })), 'Background terminal finished running run.py from Fmt skill');
  assert.equal(words(CT.callWords(cmd('', { state: 'running', at: 1000 }), { now: 4500 })), 'Running command for 3s');
  assert.equal(words(CT.callWords(cmd('', { state: 'aborted' }))), 'Stopped command');
  assert.equal(words(CT.callWords(cmd('', { display: { exitCode: 0 } }))), 'Ran command');
});

test('a background terminal that the user stopped says so, and one without a line is a background terminal alone', () => {
  const stopped = { stopped: true, turnOver: true };
  assert.equal(words(CT.callWords(cmd('sleep 60', { doneAt: 4500, display: { exitCode: 0, processId: 'p1' } }), stopped)), 'Ran sleep 60', 'one that ended after the stop is named by how it ended');
  assert.equal(words(CT.callWords(cmd('sleep 60', { state: 'aborted' }), { background: true, turnOver: true })), 'Background terminal stopped with sleep 60');
  assert.equal(words(CT.callWords(cmd('', { state: 'aborted' }), { background: true, turnOver: true })), 'Background terminal stopped');
  assert.equal(words(CT.callWords(cmd('sleep 60', { doneAt: 3500, display: { exitCode: 0, processId: 'p1' } }), stopped)), 'Ran sleep 60', 'one that ended before the stop just ran');
  assert.equal(words(CT.callWords(cmd('', { state: 'running' }), { background: true })), 'Started background terminal');
  assert.equal(words(CT.callWords(cmd('', { display: { exitCode: 0, processId: 'p1' } }), { turnOver: true })), 'Background terminal finished');
  assert.equal(CT.callWords(cmd('sleep 60', { state: 'running' }), { stopped: true }).name, CT.UNKNOWN_END, 'still running once its turn was stopped');
  assert.equal(words(CT.callWords(cmd('sleep 60', { state: 'aborted' }), { prose: true })), 'Stopped command', 'the everyday mode names none');
});

test('a search for nothing in particular is Searched for files, in a folder or not, and Searching while it runs', () => {
  assert.equal(words(CT.callWords(search('', 'src'))), 'Searched for files');
  assert.equal(words(CT.callWords(search('', ''))), 'Searched for files');
  assert.equal(words(CT.callWords(search('total', 'src'))), 'Searched for total in src');
  assert.equal(words(CT.callWords(search('', 'src', { state: 'running' }))), 'Searching for files');
});

/* ---------- M123: a running search's line ---------- */

test("a running search's line names its folder before what it looks for, as Codex's page", () => {
  const s = search('total', 'src', { state: 'running' });
  assert.equal(CT.runningLabel(s), 'Searching files in src folder');
  assert.equal(CT.runningLabel(search('total', '.', { state: 'running' })), 'Searching for total');
  assert.equal(CT.runningLabel(search('total', './', { state: 'running' })), 'Searching for total');
  assert.equal(CT.runningLabel(search('total', '', { state: 'running' })), 'Searching for total');
});

/* ---------- M125: a web search's row ---------- */

test("a web search's row names the page it opened, the words it found in a page and its sites, as Codex's page", () => {
  const web = (input, state = 'done') => ({ kind: 'tool', id: 'w1', turn: 't1', name: 'websearch', state, input: JSON.stringify(input), summary: '' });
  assert.equal(words(CT.callWords(web({ query: '', url: 'https://a.example/x' }))), 'Searched the web for https://a.example/x');
  assert.equal(words(CT.callWords(web({ query: '', url: 'https://a.example/x', pattern: 'tax' }))), "Searched the web for 'tax' in https://a.example/x");
  assert.equal(words(CT.callWords(web({ query: 'rates site:www.irs.gov' }))), 'Searched the web for rates | irs.gov');
  assert.equal(words(CT.callWords(web({ query: 'a site:x.com OR site:y.org' }))), 'Searched the web for a | x.com · y.org');
  assert.equal(words(CT.callWords(web({ query: '', queries: ['first one', 'second'] }))), 'Searched the web for first one ...');
  assert.equal(words(CT.callWords(web({ query: 'rounding' }, 'running'))), 'Searching the web for rounding');
  assert.equal(words(CT.callWords(web({ query: '' }))), 'Searched the web');
});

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

test("a running command's time is part of its words, cut off with the end of a long command", () => {
  const item = cmd('sleep 9', { state: 'running', at: 1000 });
  const row = toolRow(item);
  const { p } = page(() => [row]);
  p.paintTool(row, item);
  assert.equal(row.summary.textContent, 'sleep 9 for 4s', 'in the words the row cuts off');
  const after = findIn(row.head, /\bcx-after\b/);
  assert.ok(!after || after.hidden, 'not after them');
});

test('a read, a search or a listing is a line with nothing to open, as on Codex\'s page', () => {
  const item = read('README.md');
  const row = toolRow(item);
  const { p } = page(() => [row]);
  p.paintTool(row, item);
  assert.equal(row.head.getAttribute('aria-expanded'), null, 'nothing to expand');
  assert.equal(row.head.getAttribute('role'), null);
  assert.equal(row.head.dataset.tip, undefined, 'no Show the input and result');
  assert.ok(row.el.classList.contains('cx-noopen'));
  assert.equal(fire(row.head, 'click'), true, "a click does not reach chat.js, which would open it");
  const cmdRow = toolRow(cmd('make'));
  p.paintTool(cmdRow, cmdRow.item);
  assert.equal(cmdRow.head.getAttribute('aria-expanded'), 'false', 'a command still opens on its card');
  assert.ok(!cmdRow.el.classList.contains('cx-noopen'));
});

/* ---------- M137, M138: a sub-agent's line ---------- */

test("a sub-agent's line says interrupted, unavailable and updated, and a message one sent is a line of its own", () => {
  assert.equal(CT.childLine({ title: 'Verify totals', status: 'interrupted' }), 'Verify totals interrupted');
  assert.equal(CT.childLine({ title: 'Verify totals', status: 'unavailable' }), 'Verify totals unavailable');
  assert.equal(CT.childLine({ title: 'Verify totals', status: 'stopped', said: 'updated' }), 'Verify totals updated');
  assert.equal(CT.childLine({ title: 'Verify totals', said: 'message' }), 'Sent message to Verify totals');
  assert.equal(CT.childLine({ title: '', said: 'message' }), 'Sent message to parent');
  assert.equal(CT.childLine({ title: 'Verify totals', status: 'done' }), 'Verify totals finished');
});

test("a sub-agent's line is a button that opens its conversation, as Codex's page has it", () => {
  const row = { el: el('div', 'tool tl'), item: { kind: 'subagent', id: 's1' } };
  const { p, posted } = page(() => [row]);
  p.paintItem(row, { kind: 'subagent', id: 's1', childId: 'th-9', title: 'Verify totals', status: 'running' });
  const line = findIn(row.el, /\bcx-child-line\b/);
  assert.equal(line.tagName, 'BUTTON');
  assert.equal(line.getAttribute('aria-label'), 'Open Verify totals subagent');
  assert.equal(line.textContent, 'Verify totals started working');
  fire(line, 'click');
  assert.deepEqual(posted.at(-1), { type: 'openConversation', sourceId: 'codex', sessionId: 'th-9' });
  const msg = { el: el('div', 'tool tl'), item: { kind: 'subagent', id: 's2' } };
  p.paintItem(msg, { kind: 'subagent', id: 's2', childId: 'th-9', title: 'Verify totals', said: 'message' });
  assert.equal(findIn(msg.el, /\bcx-child-line\b/).tagName, 'DIV', 'a message is not one to open');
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
  const body = el('div', 'aside-text', text);
  const entry = { el: el('details', 'reasoning aside tl'), body, item: { kind: 'aside', id: 'a2', label: 'Agent Tower notice', text } };
  entry.el.append(el('summary'), body);
  const { p } = page(() => [entry]);
  p.paintTimeline();
  assert.ok(entry.el.classList.contains('cx-hook') && entry.el.classList.contains('cx-notice'), 'drawn on the right as a hook is');
  assert.ok(!findIn(entry.el, /\bcx-hook-label\b/) || findIn(entry.el, /\bcx-hook-label\b/).hidden, 'without Hook feedback');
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

test('the line between messages far apart is a separator named by its words, its time in a <time>, its day of medium weight', () => {
  const at = new Date(2026, 10, 10, 1, 45).getTime();
  const user = { el: el('div', 'msg user'), item: { kind: 'user', id: 'u1', turn: 't1', at } };
  const { p, log } = page(() => [user], { now: () => new Date(2026, 10, 30, 12, 0).getTime() });
  p.paintTimeline();
  const day = findIn(log, /\bcx-day\b(?!-)/);
  assert.equal(day.getAttribute('role'), 'separator');
  assert.equal(day.getAttribute('aria-label'), 'Tue, Nov 10 at 1:45 AM');
  const time = findIn(day, /\bcx-day-time\b/);
  assert.equal(time.tagName, 'TIME');
  assert.equal(time.getAttribute('datetime'), new Date(at).toISOString());
  assert.match(CSS, /\.cx-day-day \{\n\s*font-weight: 500;/);
});

/* ---------- a quiet reply ---------- */

test("a quiet reply is a reply as any other: the line between messages, the turn's live words and what of the turn shows", () => {
  const base = new Date(2026, 10, 10, 9, 0).getTime();
  const items = [
    { kind: 'user', id: 'u1', turn: 't1', at: base },
    { kind: 'text', id: 'q1', turn: 't1', at: base + 60e3, quiet: true, text: '-' },
    { kind: 'text', id: 'x2', turn: 't2', at: base + 30 * 60e3, text: 'Later.' },
  ];
  assert.ok(CT.daySeparators(items, base + 3600e3 * 2).has('x2'), 'a reply 29 minutes after a quiet one gets the line, as after any reply');
  const reasoning = { kind: 'reasoning', id: 'r1', turn: 't1', text: '**Checking the totals**' };
  assert.equal(CT.liveHeading([reasoning, { kind: 'text', id: 'q2', turn: 't1', quiet: true, text: '-' }]), '', 'the summary before a quiet reply no longer heads the live line');
  /* While the turn runs, a quiet reply shows, so the Thinking line is not drawn under it. */
  const user = { el: el('div', 'msg user'), item: { kind: 'user', id: 'u1', turn: 't1', at: 4000 } };
  const reply = { el: el('div', 'msg reply tl'), item: { kind: 'text', id: 'q3', turn: 't1', at: 4500, quiet: true, text: '-' } };
  const { p, log } = page(() => [user, reply], { head: () => ({ status: 'working' }), clock: () => 5000 });
  p.paintTimeline();
  assert.equal(findIn(log, /\bcx-think-line\b/), null, 'no Thinking line under a quiet reply');
});
