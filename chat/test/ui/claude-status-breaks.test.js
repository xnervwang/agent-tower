// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A long value in a Claude Code page's Status dialog breaks where the Claude Code panel's new look breaks it: after a
 * slash, backslash or @ inside a word and after ://, through a <wbr aria-hidden="true"> between the pieces, so that
 * the words are the same and only their lines change; with VS Code's screen reader mode on the value is written whole,
 * as the panel writes it then, and the open dialog draws its values again as the mode is turned on or off
 * (media/claude-extras.js statusPieces, the Status dialog's rows). The labels, the other dialogs' rows and a Codex page
 * are left as they were.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const X = require('../../media/claude-extras.js');
const chatText = require('./page-text');

const ROOT = path.join(__dirname, '..', '..');
const read = (name) => fs.readFileSync(path.join(ROOT, 'media', name), 'utf8');

/* ---------- where a value is cut ---------- */

test('a Status value is cut after a slash, backslash or @ inside a word and after ://, and its pieces make the value again', () => {
  const cases = [
    ['not fetched — not available on Bedrock/Vertex/third-party providers', ['not fetched — not available on Bedrock/', 'Vertex/', 'third-party providers']],
    ['/work/demo-project/src', ['/work/', 'demo-project/', 'src']],
    ['C:\\Work\\demo', ['C:\\', 'Work\\', 'demo']],
    ['https://example.com/docs/a', ['https://', 'example.com/', 'docs/', 'a']],
    ['someone@example.com', ['someone@', 'example.com']],
    ['opus/', ['opus/']],
    ['a//b', ['a//b']],
    ['a /b', ['a /b']],
    ['a/ b', ['a/', ' b']],
    ['first/\nsecond', ['first/', '\nsecond']],
    ['Default (recommended)', ['Default (recommended)']],
    ['', []],
  ];
  for (const [value, pieces] of cases) {
    assert.deepEqual(X.statusPieces(value), pieces, JSON.stringify(value));
    assert.equal(X.statusPieces(value).join(''), value, `nothing of ${JSON.stringify(value)} is lost`);
  }
  assert.deepEqual(X.statusPieces(null), [], 'no value, no pieces');
  assert.deepEqual(X.statusPieces(42), ['42'], 'a number as its words');
  const odd = 'a/b\\c@d://e//f/ g\n/h@@i';
  assert.equal(X.statusPieces(odd).join(''), odd);
});

/* ---------- the Status dialog ---------- */

function makeDocument() {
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
    remove() { if (!this.parentNode) return; const p = this.parentNode; p.childNodes.splice(p.childNodes.indexOf(this), 1); this.parentNode = null; }
    replaceChildren(...nodes) { for (const c of this.childNodes) c.parentNode = null; this.childNodes = []; this._text = ''; this.append(...nodes); }
    setAttribute(k, v) { this.attrs[k] = String(v); }
    getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; }
    addEventListener(k, fn) { (this.listeners[k] = this.listeners[k] || []).push(fn); }
    removeEventListener() {}
    focus() { doc.activeElement = this; }
    setSelectionRange() {}
    all(t, out = []) { for (const c of this.childNodes) { if (t(c)) out.push(c); c.all(t, out); } return out; }
    matcher(sel) { return sel.startsWith('.') ? (n) => n.classList && n.classList.contains(sel.slice(1)) : (n) => n.tagName === sel.toUpperCase(); }
    querySelectorAll(sel) { return this.all(this.matcher(sel)); }
    querySelector(sel) { return this.querySelectorAll(sel)[0] || null; }
  }
  const doc = {
    createElement: (t) => new Node(t),
    createElementNS: (ns, t) => new Node(t),
    createTextNode: (t) => { const n = new Node('#text'); n._text = String(t); return n; },
    addEventListener() {},
    removeEventListener() {},
    activeElement: null,
  };
  doc.body = new Node('body');
  return doc;
}
/* A Claude Code page with its Status dialog drawn from `data`; `screenReader`: VS Code's screen reader mode is on. */
function statusOf(data, screenReader = false) {
  const doc = makeDocument();
  global.document = doc;
  if (screenReader) doc.body.classList.add('vscode-using-screen-reader');
  const el = (tag, cls, text) => { const e = doc.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const icon = (name) => el('i', `codicon codicon-${name}`);
  const tools = el('div');
  const spacer = el('span', 'spacer');
  tools.append(spacer);
  const dock = el('div');
  const form = el('form');
  dock.append(form);
  doc.body.append(dock);
  const posted = [];
  const cl = X.create({ api: { postMessage: (x) => posted.push(x) }, el, icon, tools, spacer, dock, form, input: el('textarea'), modelBtn: el('button'), now: () => Date.now(),
    mode: () => 'default', openLink() {}, notice() {} });
  cl.onMessage({ type: 'claudeOpenDialog', kind: 'status' });
  const ask = posted.filter((m) => m.type === 'claudeDialog').slice(-1)[0];
  cl.onMessage({ type: 'claudeDialog', kind: 'status', seq: ask.seq, state: 'ready', data });
  return doc.body.querySelector('.cl-dialog-box');
}
/* A drawn value as a list of its words and its places to break ('|' with the place's aria-hidden). */
const shape = (dd) => dd.childNodes.length ? dd.childNodes.map((n) => (n.tagName === 'WBR' ? `|${n.getAttribute('aria-hidden')}` : n.textContent)) : [dd.textContent];
const LONG = 'not fetched — not available on Bedrock/Vertex/third-party providers';
const DATA = {
  sections: [
    { title: 'Session', rows: [{ label: 'Version', value: '2.1.347' }, { label: 'cwd', value: '/work/demo-project' }] },
    { title: 'Account', rows: [{ label: 'Organization', value: LONG }, { label: 'Email', value: 'someone@example.com' }] },
  ],
  mcpServers: [{ name: 'docs/search', status: 'failed', error: 'spawn /opt/tools/docs ENOENT' }],
  settingsErrors: [{ file: 'settings.json', path: 'hooks', message: 'Expected an array at hooks/PreToolUse' }],
};

test("the Status dialog's values have a place to break, hidden from a screen reader, between their pieces, and read as they did", () => {
  const box = statusOf(DATA);
  const values = box.querySelectorAll('dd');
  assert.deepEqual(values.map((dd) => dd.textContent), ['2.1.347', '/work/demo-project', LONG, 'someone@example.com', 'Failed · spawn /opt/tools/docs ENOENT', 'Expected an array at hooks/PreToolUse'],
    'the same words');
  assert.deepEqual(values.map(shape), [
    ['2.1.347'],
    ['/work/', '|true', 'demo-project'],
    ['not fetched — not available on Bedrock/', '|true', 'Vertex/', '|true', 'third-party providers'],
    ['someone@', '|true', 'example.com'],
    ['Failed · spawn /opt/', '|true', 'tools/', '|true', 'docs ENOENT'],
    ['Expected an array at hooks/', '|true', 'PreToolUse'],
  ]);
  assert.deepEqual(box.querySelectorAll('dt').map((dt) => dt.childNodes.length ? 'pieces' : dt.textContent), ['Version', 'Working folder', 'Organization', 'Email', 'docs/search', 'settings.json: hooks'],
    'the labels are written whole');
});

test("with VS Code's screen reader mode on, the Status dialog writes each value whole, as the panel does", () => {
  const box = statusOf(DATA, true);
  const values = box.querySelectorAll('dd');
  assert.equal(box.querySelectorAll('wbr').length, 0);
  assert.deepEqual(values.map((dd) => [dd.childNodes.length, dd.textContent]), [[0, '2.1.347'], [0, '/work/demo-project'], [0, LONG], [0, 'someone@example.com'],
    [0, 'Failed · spawn /opt/tools/docs ENOENT'], [0, 'Expected an array at hooks/PreToolUse']]);
});

test("the open Status dialog draws its values again as VS Code's screen reader mode is turned on and off, and stops watching once closed", () => {
  const watches = [];
  global.MutationObserver = class {
    constructor(fn) { this.fn = fn; this.on = null; this.stopped = false; watches.push(this); }
    observe(node, how) { this.on = { node, how }; }
    disconnect() { this.stopped = true; }
  };
  try {
    const box = statusOf(DATA);
    const body = global.document.body;
    const mine = watches.filter((w) => w.on && w.on.node === body);
    assert.equal(mine.length, 1, 'one watch of the page');
    assert.deepEqual(mine[0].on.how, { attributes: true, attributeFilter: ['class'] }, 'of its classes alone');
    const long = () => box.querySelectorAll('dd').find((dd) => dd.textContent === LONG);
    assert.equal(long().querySelectorAll('wbr').length, 2);
    body.classList.add('vscode-using-screen-reader');
    mine[0].fn([]);
    assert.equal(long().querySelectorAll('wbr').length, 0, 'written whole once the mode is on');
    assert.equal(long().textContent, LONG);
    body.classList.add('vscode-dark');
    mine[0].fn([]);
    assert.equal(long().querySelectorAll('wbr').length, 0, 'another class leaves it as it is');
    body.classList.remove('vscode-using-screen-reader');
    mine[0].fn([]);
    assert.equal(long().querySelectorAll('wbr').length, 2, 'its places to break back once the mode is off');
    assert.equal(watches.filter((w) => w.on && w.on.node === body).length, 1, 'drawing it again starts no second watch');
    const close = box.querySelector('.cl-icon-btn');
    for (const fn of close.listeners.click || []) fn({ preventDefault() {}, stopPropagation() {} });
    assert.equal(body.querySelector('.cl-dialog-box'), null, 'closed');
    assert.equal(mine[0].stopped, true, 'the watch stops with it');
  } finally {
    delete global.MutationObserver;
  }
});

test("the Status dialog's MCP servers with their buttons break their values the same way, the buttons after them", () => {
  const box = statusOf({ ...DATA, mcpActions: true });
  const dd = box.querySelectorAll('dd').find((d) => d.querySelector('.cl-mcp-actions'));
  assert.ok(dd, 'the failed server has its buttons');
  const kids = dd.childNodes.map((n) => (n.tagName === 'WBR' ? '|' : n.tagName === '#TEXT' ? n.textContent : n.className));
  assert.deepEqual(kids, ['Failed · spawn /opt/', '|', 'tools/', '|', 'docs ENOENT', 'cl-mcp-actions']);
});

test('the rows of the other dialogs, a value too long for its line and a Codex page keep what they had', () => {
  const js = read('claude-extras.js');
  /* The arguments of each call of rowsOf, to its matching bracket. */
  const calls = [];
  for (let at = js.indexOf('rowsOf('); at >= 0; at = js.indexOf('rowsOf(', at + 1)) {
    let depth = 0, i = at + 'rowsOf'.length;
    for (; i < js.length; i++) { if (js[i] === '(') depth++; else if (js[i] === ')' && --depth === 0) break; }
    calls.push(js.slice(at + 'rowsOf('.length, i));
  }
  assert.deepEqual(calls.filter((a) => /,\s*true$/.test(a)), ['s.rows, true'], "only the Status dialog's sections ask for places to break");
  assert.ok(calls.length >= 4, 'Account and usage, the Sandbox restrictions draw their rows as before');
  /* A piece longer than its line still breaks anywhere, as the panel's word-break: break-word lets it. */
  assert.match(read('claude-extras.css'), /\.cl-value \{\s*margin: 0;\s*overflow-wrap: anywhere;\s*\}/);
  assert.match(chatText.script(), /const CL = AGENT === 'Claude Code' && window\.ClaudeExtras \?/, 'a Claude Code page alone draws this dialog');
});
