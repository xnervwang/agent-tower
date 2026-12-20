// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The Claude Code page's /tags and /output-style dialogs, the Plugins dialog's Update, Configure options and the
 * question before turning off a plugin the team turns on (media/claude-extras.js), as Claude Code's panel has them; the
 * boxes the page itself opens for /tasks, /model, /effort and /context; and the host's word on which plugin changes
 * the engine can make (src/host/claude-extras.js).
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const X = require('../../media/claude-extras.js');
const S = require('../../media/claude-signs.js');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');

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
    remove() { if (!this.parentNode) return; const p = this.parentNode; p.childNodes.splice(p.childNodes.indexOf(this), 1); this.parentNode = null; }
    replaceChildren(...nodes) { for (const c of this.childNodes) c.parentNode = null; this.childNodes = []; this._text = ''; this.append(...nodes); }
    setAttribute(k, v) { this.attrs[k] = String(v); }
    getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; }
    removeAttribute(k) { delete this.attrs[k]; }
    contains(n) { for (let x = n; x; x = x.parentNode) if (x === this) return true; return false; }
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
function page({ mode = 'default', now = () => Date.now(), extra = {} } = {}) {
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
  const cl = X.create({ api: { postMessage: (x) => posted.push(x) }, el, icon, tools, spacer, dock, form, input, modelBtn, now,
    mode: () => m, openLink: (u) => links.push(u), notice: (t) => notes.push(t), ...extra });
  return { doc, cl, tools, spacer, info, dock, form, modelBtn, input, posted, notes, links, setMode: (x) => { m = x; } };
}
const byClass = (root, cls) => root.querySelector(`.${cls}`);
const texts = (root, cls) => root.querySelectorAll(`.${cls}`).map((n) => n.textContent);
const settle = (ms = 0) => new Promise((r) => setTimeout(r, ms));
function openWith(kind, data, extra) {
  const p = page({ extra });
  p.cl.onMessage({ type: 'claudeOpenDialog', kind });
  if (data !== undefined) p.cl.onMessage({ type: 'claudeDialog', kind, seq: 1, state: 'ready', data });
  const box = () => byClass(p.doc.body, 'cl-dialog-box');
  const ops = () => p.posted.filter((m) => m.type === 'claudeOp');
  const answer = (fields) => { const last = ops().slice(-1)[0]; p.cl.onMessage({ type: 'claudeOpDone', seq: last.seq, kind: last.kind, ...fields }); };
  const strip = (m) => { const { seq, type, ...rest } = m; return rest; };
  return { ...p, box, ops, answer, strip };
}

/* ---------- the boxes the page opens itself ---------- */

test('/tasks, /model, /effort and /context open the page\'s own boxes through its hooks, and open no dialog', () => {
  const calls = [];
  const p = page({ extra: { openTasks: () => calls.push('tasks'), openModels: (pg) => calls.push(['models', pg]), openContext: () => calls.push('context') } });
  p.cl.onMessage({ type: 'claudeOpenDialog', kind: 'tasks' });
  p.cl.onMessage({ type: 'claudeOpenDialog', kind: 'model' });
  p.cl.onMessage({ type: 'claudeOpenDialog', kind: 'model', page: 'effort' });
  p.cl.onMessage({ type: 'claudeOpenDialog', kind: 'context' });
  assert.deepEqual(calls, ['tasks', ['models', ''], ['models', 'effort'], 'context']);
  assert.equal(byClass(p.doc.body, 'cl-cover'), null);
  assert.equal(p.posted.filter((m) => m.type === 'claudeDialog').length, 0);
  const q = page();
  q.cl.onMessage({ type: 'claudeOpenDialog', kind: 'tasks' });
  assert.equal(byClass(q.doc.body, 'cl-cover'), null, 'a page without the hook does nothing');
});

test('chat.js gives the part its hooks for those boxes, and leaves its own /plan out where the host gives /plan', () => {
  assert.match(PAGE, /openTasks: \(\) => openAfterPick\(openMap\),/);
  assert.match(PAGE, /openModels: \(page\) => \{[\s\S]{0,120}if \(modelMenu\.hidden\) openModels\(\);[\s\S]{0,200}effortBox\.querySelector\('\.effort-step\.current'\)/);
  assert.match(PAGE, /openContext: \(\) => \{ if \(head\) openUsage\(null\); \}/);
  assert.match(PAGE, /if \(!hostCommands\.some\(\(c\) => c\.name === 'plan'\)\) button\('plan', /);
});

/* ---------- /tags ---------- */

const KEY = (id, name, values, more = {}) => ({ key_id: id, name, values: values.map((v, i) => ({ value_id: `${id}${i}`, value: v })), ...more });
const TAGS = { keys: [KEY('k1', 'cost_center', ['Research', 'Sales', 'Ops', 'Legal']), KEY('k2', 'team', ['Core'], { more_values: true })], picks: [], can_clear: true };

test('tagsView names the keys as the panel does, shows three values until See all, and says what is going on', () => {
  assert.equal(X.tagKeyName('cost_center', ['cost_center']), 'Cost center');
  assert.equal(X.tagKeyName('team', ['team', 'Team']), 'team', 'two keys that would read the same keep their own names');
  assert.equal(X.tagWire([{ key_id: 'b', value_id: '2' }, { key_id: 'a', value_id: '1' }]), 'a:1,b:2');
  const v = X.tagsView(TAGS, {});
  assert.deepEqual(v.keys.map((k) => [k.title, k.values.map((x) => x.value), k.see, k.more]),
    [['Cost center', ['Research', 'Sales', 'Ops'], 'See all', ''], ['Team', ['Core'], '', X.TAG_WORDS.moreValues]]);
  assert.deepEqual(X.tagsView(TAGS, { expanded: ['k1'] }).keys[0].values.length, 4);
  const picked = X.tagsView({ ...TAGS, picks: [{ key_id: 'k1', key_name: 'cost_center', value_id: 'k13', value: 'Legal' }] }, {});
  assert.deepEqual([picked.keys[0].values.map((x) => [x.value, x.picked]).pop(), picked.keys[0].clear], [['Legal', true], 'Clear Cost center'], 'the picked value shows beyond the first three');
  const five = Array.from({ length: 5 }, (_, i) => ({ key_id: `p${i}`, key_name: `p${i}`, value_id: 'v', value: 'v' }));
  assert.equal(X.tagsView({ ...TAGS, picks: five }, {}).full, true, 'five tags are the most a session keeps');
  assert.equal(X.tagsView({ keys: [], picks: [], can_clear: true }, {}).line, X.TAG_WORDS.none);
  assert.equal(X.tagsView({ keys: [], can_clear: true }, {}).canClear, true);
  assert.equal(X.tagsView(TAGS, { query: 'x' }).line, 'Searching…');
  assert.equal(X.tagsView(TAGS, { query: 'x', search: { query: 'x', answer: { keys: [] } } }).line, 'No tags match “x”.');
  assert.equal(X.tagsView({ ...TAGS, some_failed: true }, {}).failed, X.TAG_WORDS.someFailed);
  assert.equal(X.tagsView({ keys: [], refusal: 'Your organization does not use tags.' }, {}).refusal, 'Your organization does not use tags.');
});

test('the Tags dialog sets a tag through the host, says so when that fails, and searches a moment after typing', async () => {
  const p = openWith('tags', TAGS);
  assert.equal(byClass(p.box(), 'cl-dialog-title').textContent, 'Choose a tag for this session');
  assert.deepEqual(texts(p.box(), 'cl-tag-title'), ['Cost center', 'Team']);
  p.box().querySelectorAll('.cl-tag-row')[1].fire('click');
  assert.deepEqual(p.strip(p.ops().pop()), { kind: 'tagsSet', wire: 'k1:k11' });
  p.answer({ ok: false, error: { message: 'no' } });
  await settle();
  assert.ok(texts(p.box(), 'cl-dialog-message').includes(X.TAG_WORDS.setFailed));
  p.box().querySelectorAll('.cl-tag-row')[0].fire('click');
  p.answer({ ok: true, data: true });
  await settle();
  assert.deepEqual(p.posted.filter((m) => m.type === 'claudeDialog').pop(), { type: 'claudeDialog', kind: 'tags', seq: 1, again: true }, 'the tags are read again once set');
  const input = byClass(p.box(), 'cl-tags-search');
  input.value = 'res';
  input.fire('input');
  assert.equal(p.ops().filter((m) => m.kind === 'tagsFind').length, 0, 'not at once');
  await settle(200);
  assert.deepEqual(p.strip(p.ops().filter((m) => m.kind === 'tagsFind').pop()), { kind: 'tagsFind', find: { search: 'res', keys: [{ key_id: 'k1', name: 'cost_center' }, { key_id: 'k2', name: 'team' }] } });
  p.answer({ ok: true, data: { keys: [KEY('k1', 'cost_center', ['Research'])] } });
  await settle();
  assert.deepEqual(texts(p.box(), 'cl-tag-value'), ['Research']);
});

test('a Tags dialog that could not load says the panel\'s sentence and reads again on Try again', () => {
  const p = openWith('tags');
  p.cl.onMessage({ type: 'claudeDialog', kind: 'tags', seq: 1, state: 'ready', data: null, error: 'get_spend_tags: boom' });
  assert.equal(byClass(p.box(), 'cl-tags-failed').childNodes[0].textContent, 'Couldn’t load the tags.');
  byClass(p.box(), 'cl-text-btn').fire('click');
  assert.equal(p.posted.filter((m) => m.type === 'claudeDialog').length, 2);
  assert.equal(byClass(p.box(), 'cl-dialog-message').textContent, 'Loading tags…');
});

/* ---------- /output-style ---------- */

const STYLES = { outputStyle: '', availableStyles: ['default', 'Explanatory', 'Learning'], userDir: '/home/u/.claude/output-styles' };
/* Opens /output-style on a new page and answers its request for styles with `data` (no answer when data is null). */
function openStyles(data = STYLES) {
  const p = page();
  p.cl.onMessage({ type: 'claudeOpenDialog', kind: 'outputStyle' });
  const seq = p.posted.filter((m) => m.type === 'claudeDialog').pop().seq;
  if (data) p.cl.onMessage({ type: 'claudeDialog', kind: 'outputStyle', seq, state: 'ready', data });
  const menu = () => byClass(p.dock, 'cl-style-menu');
  const box = () => byClass(p.doc.body, 'cl-dialog-box');
  const ops = () => p.posted.filter((m) => m.type === 'claudeOp');
  const answer = (fields) => { const last = ops().slice(-1)[0]; p.cl.onMessage({ type: 'claudeOpDone', seq: last.seq, kind: last.kind, ...fields }); };
  const strip = (m) => { const { seq: _, type, ...rest } = m; return rest; };
  const key = (k, extra = {}) => p.input.fire('keydown', { key: k, ...extra });
  const rows = () => menu().querySelectorAll('.cl-style-row');
  const lit = () => rows().filter((r) => r.classList.contains('active')).map((r) => r.querySelector('.cl-style-name').textContent);
  const build = () => byClass(menu(), 'cl-style-build').fire('click');
  return { ...p, seq, menu, box, ops, answer, strip, key, rows, lit, build };
}

test('the Output styles menu\'s rows and keys match the panel\'s: the styles, then Build a custom style, the arrows wrapping between last and first', () => {
  const rows = X.styleRows(['default', 'Mine']);
  assert.deepEqual(rows, [{ kind: 'style', name: 'default' }, { kind: 'style', name: 'Mine' }, { kind: 'build' }]);
  assert.deepEqual(X.styleRows(undefined), [], 'no rows before the styles are read');
  assert.deepEqual(X.styleRows([]), [{ kind: 'build' }], 'Build a custom style alone with no styles');
  assert.deepEqual(X.styleStep(rows, rows[0], 'ArrowDown'), rows[1]);
  assert.deepEqual(X.styleStep(rows, rows[2], 'ArrowDown'), rows[0], 'Down from the last lights the first');
  assert.deepEqual(X.styleStep(rows, rows[0], 'ArrowUp'), rows[2], 'Up from the first lights the last');
  assert.deepEqual(X.styleStep(rows, null, 'ArrowDown'), rows[0], 'with no row lit, Down lights the first');
  assert.deepEqual(X.styleStep(rows, null, 'ArrowUp'), rows[2], 'with no row lit, Up lights the last');
  assert.deepEqual([X.styleStep(rows, rows[1], 'Home'), X.styleStep(rows, rows[1], 'End')], [rows[0], rows[2]]);
  assert.equal(X.styleStep(rows, rows[0], 'a'), null);
  assert.equal(X.styleStep([], null, 'ArrowDown'), null);
});

test('/output-style opens the Output styles menu over the message box, no dialog: Output style, the styles with Default checked and lit, then Build a custom style', () => {
  assert.equal(X.styleShown('default', ['default', 'x']), 'Default');
  assert.equal(X.styleShown('default', ['default', 'Default']), 'default');
  const p = openStyles(null);
  assert.equal(byClass(p.doc.body, 'cl-cover'), null, 'no dialog opens');
  const menu = p.menu();
  assert.ok(menu, 'the menu opens');
  assert.equal(p.dock.childNodes.indexOf(menu), p.dock.childNodes.indexOf(p.form) - 1, 'in the dock, just before the message box, where the / list stands');
  assert.equal(p.doc.activeElement, p.input, 'the focus is in the message box');
  assert.deepEqual(p.posted.filter((m) => m.type === 'claudeDialog').map((m) => [m.kind, m.seq]), [['outputStyle', p.seq]], 'it asks the host for the styles');
  assert.deepEqual(texts(menu, 'cl-style-note'), ['Loading output styles…']);
  assert.equal(p.input.getAttribute('aria-activedescendant'), 'cl-style-list-loading');
  p.cl.onMessage({ type: 'claudeDialog', kind: 'outputStyle', seq: p.seq, state: 'ready', data: STYLES });
  assert.deepEqual(texts(menu, 'cl-style-note'), []);
  assert.deepEqual(texts(menu, 'cl-style-head'), ['Output style']);
  assert.deepEqual(texts(menu, 'cl-style-name'), ['Default', 'Explanatory', 'Learning', 'Build a custom style']);
  const rows = p.rows();
  assert.deepEqual(rows.map((r) => r.getAttribute('role')), ['option', 'option', 'option', 'option']);
  assert.deepEqual(rows.map((r) => r.getAttribute('aria-selected')), ['true', 'false', 'false', 'false'], 'the style in use is the selected option');
  assert.deepEqual(p.lit(), ['Default'], 'and the lit row');
  assert.deepEqual(rows.slice(0, 3).map((r) => byClass(r, 'cl-style-check').childNodes.length), [1, 0, 0], 'checked, the others not');
  assert.equal(byClass(rows[0], 'cl-style-check').childNodes[0].childNodes[0].getAttribute('d'), S.SIGNS.check, 'with the drawn check');
  assert.equal(byClass(rows[3], 'cl-style-chevron').childNodes[0].childNodes[0].getAttribute('d'), S.SIGNS.chevron, 'Build a custom style with the drawn chevron');
  const list = byClass(menu, 'cl-style-list');
  assert.equal(list.getAttribute('role'), 'listbox');
  assert.equal(list.getAttribute('aria-labelledby'), byClass(menu, 'cl-style-head').id);
  assert.equal(list.querySelectorAll('.cl-style-build').length, 0, 'Build a custom style stands under the list, below a line');
  assert.ok(byClass(byClass(menu, 'cl-style-build-section'), 'cl-style-build'));
  assert.equal(list.getAttribute('aria-owns'), rows[3].id, 'the list still owns it through aria-owns');
  assert.equal(p.input.getAttribute('aria-controls'), list.id);
  assert.equal(p.input.getAttribute('aria-activedescendant'), rows[0].id);
});

test('in the Output styles menu Down, Up, Home and End light a row from the message box, Enter picks the lit style, and the menu closes at once', async () => {
  const p = openStyles();
  let ev = p.key('ArrowDown');
  assert.deepEqual(p.lit(), ['Explanatory']);
  assert.equal(ev.defaultPrevented && ev.stopped, true, 'the key reaches neither the message box nor the page');
  assert.equal(p.input.getAttribute('aria-activedescendant'), p.rows()[1].id);
  p.key('ArrowUp');
  p.key('ArrowUp');
  assert.deepEqual(p.lit(), ['Build a custom style'], 'Up from the first lights Build a custom style');
  assert.equal(p.input.getAttribute('aria-activedescendant'), 'cl-style-list-build');
  p.key('ArrowDown');
  assert.deepEqual(p.lit(), ['Default'], 'and Down from it lights the first style');
  p.key('End');
  assert.deepEqual(p.lit(), ['Build a custom style']);
  p.key('Home');
  assert.deepEqual(p.lit(), ['Default']);
  p.input.value = 'draft';
  ev = p.key('End');
  assert.equal(ev.defaultPrevented, false, 'in typed words End moves the caret');
  assert.deepEqual(p.lit(), ['Default']);
  p.input.value = '';
  ev = p.key('a');
  assert.equal(ev.defaultPrevented || ev.stopped, false, 'a letter goes to the box');
  p.key('ArrowDown');
  p.key('ArrowDown');
  ev = p.key('Enter');
  assert.equal(ev.defaultPrevented && ev.stopped, true, 'Enter picks rather than sends');
  assert.equal(p.menu(), null, 'the menu is gone after Enter');
  assert.deepEqual(p.strip(p.ops().pop()), { kind: 'outputStyleSet', name: 'Learning' });
  assert.equal(p.input.getAttribute('aria-activedescendant'), null, 'the box drops aria-activedescendant once the menu is gone');
  assert.equal(p.input.getAttribute('aria-controls'), null);
  p.answer({ ok: false, error: { message: 'no such style\nmore' } });
  await settle();
  assert.deepEqual(p.notes, ['Couldn’t switch the output style: no such style'], 'a style the program rejects shows an error note on the page');
  const q = openStyles();
  q.rows()[1].fire('click');
  assert.deepEqual(q.strip(q.ops().pop()), { kind: 'outputStyleSet', name: 'Explanatory' }, 'a click picks the row');
  assert.equal(q.menu(), null);
});

test('the Output styles menu lights the hovered row without the focus ring, takes no focus, and closes on Esc or a press outside it', () => {
  const p = openStyles();
  p.rows()[2].fire('mousemove');
  assert.deepEqual(p.lit(), ['Learning']);
  assert.equal(p.menu().getAttribute('data-pointer-leads'), '', 'the pointer leads: no ring');
  p.key('ArrowUp');
  assert.deepEqual(p.lit(), ['Explanatory'], 'the arrow keys go on from the row the pointer lit');
  assert.equal(p.menu().getAttribute('data-pointer-leads'), null, 'and bring the ring back');
  assert.equal(p.menu().fire('mousedown').defaultPrevented, true, 'a press on the menu leaves the focus in the box');
  assert.ok(p.menu(), 'and keeps it open');
  const ev = p.key('Escape');
  assert.equal(ev.stopped, true, 'Esc closes the menu, not the turn');
  assert.equal(p.menu(), null);
  assert.deepEqual(p.ops(), [], 'and picks nothing');
  const q = openStyles();
  q.doc.body.fire('mousedown');
  assert.equal(q.menu(), null, 'a press outside it closes it');
  const r = openStyles({ outputStyle: '', availableStyles: [] });
  assert.deepEqual(texts(r.menu(), 'cl-style-note'), ['No output styles available']);
  assert.deepEqual(texts(r.menu(), 'cl-style-name'), ['Build a custom style']);
  const f = openStyles(null);
  f.cl.onMessage({ type: 'claudeDialog', kind: 'outputStyle', seq: f.seq, error: 'Error: no program' });
  assert.deepEqual(texts(f.menu(), 'cl-style-note'), ['Couldn’t load the output styles: no program']);
  assert.deepEqual(f.rows(), []);
});

test('Build a custom style closes the menu and opens its dialog on the first step with the styles read; Esc there closes it', () => {
  const p = openStyles();
  p.key('ArrowUp');
  p.key('Enter');
  assert.equal(p.menu(), null);
  assert.equal(byClass(p.box(), 'cl-dialog-title').textContent, 'Build a custom style');
  assert.equal(byClass(p.box(), 'cl-step-back'), null, 'no list to go back to');
  assert.equal(byClass(p.box(), 'cl-style-step').textContent, 'Step 1 of 4', 'drawn at once from the styles the menu read');
  p.input.fire('keydown', { key: 'Escape' });
  assert.equal(byClass(p.doc.body, 'cl-cover'), null, 'Esc on the first step closes it');
});

test('Build a custom style goes a step at a time with the panel\'s checks, then saves, asks before replacing, and switches to it', async () => {
  assert.deepEqual(['', ' ', 'a/b', 'Learning', 'learning', 'Mine'].map((n) => X.newStyleProblem(n, STYLES.availableStyles)), ['empty', 'empty', 'characters', 'taken', 'taken', '']);
  const p = openStyles();
  p.build();
  assert.equal(byClass(p.box(), 'cl-style-step').textContent, 'Step 1 of 4');
  const next = () => p.box().querySelectorAll('.cl-action').find((b) => ['Next', 'Save', 'Replace'].includes(b.textContent)).fire('click');
  next();
  assert.equal(byClass(p.box(), 'cl-style-problem').textContent, 'Enter a name');
  const typed = (v) => { const i = byClass(p.box(), 'cl-style-input'); i.value = v; i.fire('input'); };
  typed('Learning');
  next();
  assert.equal(byClass(p.box(), 'cl-style-problem').textContent, 'Learning is already a style name. Choose another.');
  typed('Diagrams');
  next();
  assert.equal(byClass(p.box(), 'cl-style-step').textContent, 'Step 2 of 4');
  typed('Pictures first');
  next();
  next();
  assert.equal(byClass(p.box(), 'cl-style-problem').textContent, 'Enter the instructions');
  typed('Start with a diagram.');
  next();
  assert.deepEqual(texts(p.box(), 'cl-option-desc'), ['/w/.claude/output-styles/Diagrams.md · This project only', '/home/u/.claude/output-styles/Diagrams.md · All your projects']);
  next();
  assert.deepEqual(p.strip(p.ops().pop()), { kind: 'outputStyleCreate', draft: { name: 'Diagrams', description: 'Pictures first', instructions: 'Start with a diagram.', keepCodingInstructions: true }, level: 'project' });
  p.answer({ ok: true, data: { kind: 'exists' } });
  await settle();
  assert.equal(byClass(p.box(), 'cl-style-problem').textContent, 'A style file named Diagrams.md already exists here.');
  next();
  assert.equal(p.ops().pop().replace, true, 'Replace saves over it');
  p.answer({ ok: true, data: { kind: 'saved', filePath: '/w/.claude/output-styles/Diagrams.md', availableStyles: [...STYLES.availableStyles, 'Diagrams'] } });
  await settle();
  assert.deepEqual(p.strip(p.ops().pop()), { kind: 'outputStyleSet', name: 'Diagrams' }, 'and switches to it');
  assert.equal(byClass(p.doc.body, 'cl-cover'), null);
});

test('a saved style the program does not list yet says it shows in new sessions, with Done; Esc goes back a step', async () => {
  const p = openStyles();
  p.build();
  const next = () => p.box().querySelectorAll('.cl-action').find((b) => ['Next', 'Save'].includes(b.textContent)).fire('click');
  const typed = (v) => { const i = byClass(p.box(), 'cl-style-input'); i.value = v; i.fire('input'); };
  typed('Mine');
  next();
  p.input.fire('keydown', { key: 'Escape' });
  assert.equal(byClass(p.box(), 'cl-style-step').textContent, 'Step 1 of 4', 'Esc goes back to the name');
  next();
  next();
  typed('Be brief.');
  next();
  next();
  p.answer({ ok: true, data: { kind: 'saved', filePath: '/x/Mine.md' } });
  await settle();
  assert.equal(texts(p.box(), 'cl-help').pop(), X.STYLE_WORDS.save.savedWithoutReload);
  assert.deepEqual(p.box().querySelectorAll('.cl-action').map((b) => b.textContent), ['Done']);
});

/* ---------- Plugins ---------- */

const PLUGINS = { installed: [
  { id: 'wp@cc', name: 'wp', marketplace: 'cc', version: '1.0.0', scope: 'user', enabled: true, hasUserConfig: true },
  { id: 'team@cc', name: 'team', marketplace: 'cc', scope: 'project', enabled: true, projectEnabled: true },
], available: [], marketplaces: [{ name: 'cc', source: 'directory', path: '/m' }] };
const rowOf = (p, id) => p.box().querySelectorAll('.cl-plugin').find((li) => li.dataset.installedId === id);
const menuOf = (p, id) => { rowOf(p, id).querySelectorAll('.cl-icon-btn').find((b) => b.title === 'More actions').fire('click'); return texts(rowOf(p, id), 'cl-menu-label'); };

test('a plugin\'s menu has Configure options and Update where the engine can do them, then Uninstall', () => {
  assert.deepEqual(menuOf(openWith('plugins', { ...PLUGINS, can: { update: true, options: true } }), 'wp@cc'), ['Configure options', 'Update', 'Uninstall']);
  assert.deepEqual(menuOf(openWith('plugins', { ...PLUGINS, can: { update: true, options: true } }), 'team@cc'), ['Update', 'Uninstall'], 'Configure options only for a plugin with options');
  assert.deepEqual(menuOf(openWith('plugins', PLUGINS), 'wp@cc'), ['Uninstall'], 'an engine that cannot update gets neither');
});

test('Update asks the host for that plugin and scope; one already up to date says so under its row, one updated asks to restart when it could not be loaded again', async () => {
  assert.equal(X.updateNote('wp', { needsRestart: false, updateOutcome: 'skipped', skippedBecause: 'pinned' }), 'wp was not updated because the plugins that use it limit which version it can have.');
  assert.equal(X.updateNote('wp', { needsRestart: false, updateOutcome: 'up_to_date', refreshFailed: true }), 'wp may already be at the latest version; the marketplace couldn\'t be checked.');
  const p = openWith('plugins', { ...PLUGINS, can: { update: true, options: true } });
  menuOf(p, 'wp@cc');
  rowOf(p, 'wp@cc').querySelectorAll('.cl-menu-item').find((b) => b.textContent === 'Update').fire('click');
  assert.deepEqual(p.strip(p.ops().pop()), { kind: 'pluginUpdate', id: 'wp@cc', scope: 'user' });
  const ring = byClass(rowOf(p, 'wp@cc'), 'cl-plugin-dot');
  assert.equal(ring.getAttribute('data-busy'), '', 'the status dot after its name turns');
  assert.equal(ring.getAttribute('aria-label'), 'Updating…');
  assert.equal(byClass(rowOf(p, 'wp@cc'), 'cl-plugin-busy'), null);
  p.answer({ ok: true, data: { ...PLUGINS, reload: { told: 1, failed: 0 }, update: { needsRestart: false, updateOutcome: 'up_to_date' } } });
  await settle();
  p.answer({ ok: true, data: PLUGINS });
  await settle();
  assert.equal(byClass(rowOf(p, 'wp@cc'), 'cl-load-note').textContent, 'No newer version of wp was found.');
  menuOf(p, 'wp@cc');
  rowOf(p, 'wp@cc').querySelectorAll('.cl-menu-item').find((b) => b.textContent === 'Update').fire('click');
  p.answer({ ok: true, data: { ...PLUGINS, reload: { told: 1, failed: 1 }, update: { needsRestart: true, updateOutcome: 'updated' } } });
  await settle();
  assert.equal(byClass(p.box(), 'cl-restart-text').textContent, 'Restart Claude to apply plugin changes');
});

test('turning off a plugin the team turns on asks first, for you alone or for everyone', () => {
  const ask = X.teamDisableAsk('team@cc');
  assert.deepEqual([ask.title, ask.buttons.map((b) => [b.label, b.scope])], ['This plugin is turned on for your whole team.', [['Disable for me', 'local'], ['Disable for everyone', 'project']]]);
  const p = openWith('plugins', PLUGINS);
  byClass(rowOf(p, 'team@cc'), 'cl-switch').fire('click');
  assert.equal(p.ops().length, 0, 'nothing changes before the answer');
  assert.equal(byClass(p.box(), 'cl-subtitle').textContent, 'This plugin is turned on for your whole team.');
  assert.deepEqual(texts(p.box(), 'cl-subbutton'), ['Disable for me', 'Disable for everyone', 'Cancel']);
  p.box().querySelectorAll('.cl-subbutton')[1].fire('click');
  assert.deepEqual(p.strip(p.ops().pop()), { kind: 'pluginEnable', id: 'team@cc', enabled: false, scope: 'project' });
  const q = openWith('plugins', PLUGINS);
  byClass(rowOf(q, 'wp@cc'), 'cl-switch').fire('click');
  assert.deepEqual(q.strip(q.ops().pop()), { kind: 'pluginEnable', id: 'wp@cc', enabled: false }, 'a plugin of your own goes off at once');
});

test('Configure options draws the plugin\'s form, saves only what changed, and shows a refused value at its option', async () => {
  const state = { schema: { token: { title: 'API token', required: true, sensitive: true }, region: { title: 'Region', description: 'Where to send' }, mode: { title: 'Mode' }, debug: { title: 'Debug', type: 'boolean' } },
    configured: ['token', 'region', 'debug'], unconfigured: ['mode'], inputs: { region: 'eu', debug: 'false' }, choices: { mode: ['fast', 'slow'] } };
  const fields = X.optionFields(state);
  assert.deepEqual(fields.map((f) => [f.key, f.required, f.secret, f.kept, f.check, !!f.choices]),
    [['token', false, true, true, false, false], ['region', false, false, false, false, false], ['mode', false, false, false, false, true], ['debug', false, false, false, true, false]]);
  const p = openWith('plugins', { ...PLUGINS, can: { update: true, options: true } });
  menuOf(p, 'wp@cc');
  rowOf(p, 'wp@cc').querySelectorAll('.cl-menu-item').find((b) => b.textContent === 'Configure options').fire('click');
  assert.deepEqual(p.strip(p.ops().pop()), { kind: 'pluginOptions', id: 'wp@cc' });
  p.answer({ ok: true, data: state });
  await settle();
  assert.equal(byClass(p.box(), 'cl-step-title').textContent, 'Configure wp');
  const region = p.box().querySelectorAll('.cl-option-input').find((i) => i.dataset.option === 'region');
  assert.equal(region.value, 'eu');
  region.value = 'us';
  region.fire('input');
  p.box().querySelectorAll('.cl-action').find((b) => b.textContent === 'Save configuration').fire('click');
  assert.deepEqual(p.strip(p.ops().pop()), { kind: 'pluginOptionsSave', id: 'wp@cc', values: { region: 'us', mode: '' } }, 'what changed, and a choice never set');
  p.answer({ ok: false, error: { message: 'bad', refused: { option: 'region', message: 'Not a region.' } } });
  await settle();
  assert.equal(byClass(p.box(), 'cl-style-problem').textContent, 'Not a region.');
  p.box().querySelectorAll('.cl-action').find((b) => b.textContent === 'Save configuration').fire('click');
  p.answer({ ok: true, data: { saved: ['region'], needsRestart: true } });
  await settle();
  assert.equal(byClass(p.box(), 'cl-step-title'), null, 'back to the list');
  assert.equal(byClass(p.box(), 'cl-restart-text').textContent, 'Restart Claude to apply plugin changes');
});

/* ---------- the host ---------- */

test('the host tells the Plugins dialog whether the engine can update a plugin and read and save its options', async () => {
  const H = require('../../src/host/claude-extras');
  const { createFakeVscode } = require('./fake-vscode');
  const { createFakeConversation } = require('./fake-conversation');
  const run = async (engine) => {
    const c = createFakeConversation();
    c.engine = 'claude';
    c.cwd = '/w';
    c.readSessionChanges = async () => ({ files: [] });
    c.options = () => [];
    const posted = [];
    const x = H.createClaudeExtras({ vscode: createFakeVscode(), conversation: c, engine: () => engine, post: (m) => posted.push(m) });
    x.onMessage({ type: 'claudeDialog', kind: 'plugins', seq: 1 });
    await settle(20);
    x.dispose();
    return posted.find((m) => m.type === 'claudeDialog' && m.state === 'ready').data.can;
  };
  const list = async () => ({ installed: [], available: [], marketplaces: [] });
  assert.deepEqual(await run({ listPlugins: list }), { update: false, options: false });
  assert.deepEqual(await run({ listPlugins: list, updatePlugin() {}, pluginOptions() {}, savePluginOptions() {} }), { update: true, options: true });
});
