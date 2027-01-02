// BSD 3-Clause License
// Copyright (c) 2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * OpenCode's default effort on an OpenCode page (chat.js effortNow, media/effort-slider.js, composer.js nextEffort).
 * OpenCode lists 'default', the model's own effort, among the values of its effort option, after the levels as OpenCode 2
 * does or elsewhere. It is no level: as a Claude Code page draws its effort while none is set (Auto), the slider in the
 * model list has the levels alone, its knob on the first of them, none passed, reading out the first level's name, and
 * the label beside it says Default. The keys and a press take levels only. The Effort label goes to the next level, and
 * after the last one back to Default, as OpenCode's own variant cycle goes; what it sends is OpenCode's 'default'.
 * Recent models keep a combination at the default effort as '' and pick OpenCode's 'default' with it. A Claude Code
 * page's effort is drawn and stepped as before.
 *
 * The page's functions are taken from chat.js as the page has them and run over a small stand-in of its elements.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../../media/composer.js');
const ES = require('../../media/effort-slider.js');
const RM = require('../../media/recent-models.js');
const chatText = require('./page-text');

const PAGE = chatText.script();

/* The part of chat.js from `from` up to `to`, which must both be there. */
function partOf(from, to) {
  const a = PAGE.indexOf(from);
  assert.ok(a >= 0, from);
  const b = PAGE.indexOf(to, a + from.length);
  assert.ok(b > a, to);
  return PAGE.slice(a, b);
}

/* ---------- a stand-in of the page's elements ---------- */

function part(tag = 'div', doc = null) {
  const props = {};
  const e = {
    tagName: String(tag).toUpperCase(), children: [], parent: null, className: '', dataset: {}, attrs: {}, listeners: {}, hidden: false, title: '', _text: '',
    tabIndex: -1, type: '', ownerDocument: doc,
    style: { setProperty: (k, v) => { props[k] = String(v); }, getPropertyValue: (k) => props[k] || '' },
    get textContent() { return this._text + this.children.map((c) => c.textContent).join(''); },
    set textContent(t) { this._text = String(t); this.children = []; },
    get isConnected() { let n = this; while (n.parent) n = n.parent; return n.root === true; },
    get classList() {
      const self = this;
      const list = () => self.className.split(/\s+/).filter(Boolean);
      return { contains: (c) => list().includes(c), add: (...c) => { self.className = [...new Set([...list(), ...c])].join(' '); } };
    },
    append(...kids) { for (const k of kids) { if (typeof k === 'string') { this._text += k; continue; } if (k.parent) k.remove(); k.parent = this; this.children.push(k); } },
    prepend(...kids) { for (const k of kids.reverse()) { if (k.parent) k.remove(); k.parent = this; this.children.unshift(k); } },
    replaceChildren(...kids) { for (const k of this.children) k.parent = null; this.children = []; this._text = ''; this.append(...kids); },
    remove() { if (this.parent) { this.parent.children = this.parent.children.filter((c) => c !== this); this.parent = null; } },
    contains(n) { for (let x = n; x; x = x.parent) if (x === this) return true; return false; },
    closest(sel) { const cls = String(sel).replace(/^[a-z]*\./i, ''); for (let x = this; x; x = x.parent) if (x.className.split(/\s+/).includes(cls)) return x; return null; },
    querySelector(sel) {
      const m = /^\[role="(\w+)"\]$/.exec(sel);
      const ok = (c) => (m ? c.getAttribute('role') === m[1] : c.className.split(/\s+/).includes(String(sel).replace(/^\./, '')));
      const walk = (x) => { for (const c of x.children) { if (ok(c)) return c; const f = walk(c); if (f) return f; } return null; };
      return walk(this);
    },
    setAttribute(k, v) { this.attrs[k] = String(v); },
    getAttribute(k) { return Object.prototype.hasOwnProperty.call(this.attrs, k) ? this.attrs[k] : null; },
    addEventListener(t, fn) { (this.listeners[t] = this.listeners[t] || []).push(fn); },
    getClientRects() { return this.isConnected ? [{}] : []; },
    /* The slider's row, 76px wide from x 100. */
    getBoundingClientRect() { return { left: 100, width: 76, top: 0, height: 18 }; },
    focus() {},
  };
  return e;
}
function pageDoc() {
  const doc = { activeElement: null, createElement: (tag) => part(tag, doc), addEventListener() {}, removeEventListener() {},
    defaultView: { getComputedStyle: () => ({ left: '' }) } };
  doc.body = part('body', doc);
  doc.body.root = true;
  return doc;
}
const elIn = (doc) => (tag, cls, text) => { const e = part(tag, doc); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const fire = (node, type, extra = {}) => {
  const ev = { type, target: node, prevented: false, stopPropagation() {}, preventDefault() { this.prevented = true; }, ...extra };
  for (const fn of (node.listeners[type] || []).slice()) fn(ev);
  return ev;
};
const key = (k) => ({ key: k, altKey: false, ctrlKey: false, metaKey: false, shiftKey: false });

/* ---------- the efforts ---------- */

const NAMES = { minimal: 'Minimal', low: 'Low', medium: 'Medium', high: 'High', xhigh: 'Xhigh', max: 'Max', default: 'Default' };
/* OpenCode's effort option as the host passes it on (src/opencode/index.js publicOptions), its values in `order`. */
const ocOption = (value, order) => ({ id: 'effort', name: 'Effort', value, values: order.map((v) => ({ value: v, name: NAMES[v] })) });
/* 'default' after the levels, as OpenCode 2 lists it, and among them. */
const LAST = ['minimal', 'low', 'medium', 'high', 'xhigh', 'max', 'default'];
const MIDDLE = ['low', 'medium', 'default', 'high', 'xhigh'];
/* A Claude Code conversation's option while no level is set: '' named Auto before the levels (src/engines/claude/conversation.js). */
const CLAUDE_LEVELS = ['low', 'medium', 'high', 'xhigh', 'max'];
const claudeOption = (value) => ({ id: 'effort', name: 'Effort', value,
  values: [...(value ? [] : [{ value: '', name: 'Auto' }]), ...CLAUDE_LEVELS.map((v) => ({ value: v, name: v === 'xhigh' ? 'Extra high' : NAMES[v] }))] });

/* The effort the page of `agent` has for the option `o` (chat.js effortNow). */
function effortOf(o, agent = 'OpenCode') {
  const src = partOf('  function effortNow() {', '\n  /* The pill names the model');
  // eslint-disable-next-line no-new-func
  return new Function('lastOptions', 'CH', 'models', 'modelSel', 'O', 'AGENT', 'C', `${src}\nreturn effortNow;`)(
    [o], null, { list: [] }, { dataset: {} }, { effortFixedNote: () => '' }, agent, C)();
}

/* The model list's Effort row for the effort `e` (chat.js renderEffort, effortSteps) on a page of `agent`, the levels
   picked and what the page posts recorded. */
function effortRow(e, agent = 'OpenCode') {
  const doc = pageDoc();
  const el = elIn(doc);
  const posted = [];
  const src = `${partOf('  function renderEffort() {', '\n  /* A Codex page\'s pick goes')}\n${partOf('  const pickEffort = (value) =>', "\n\n  /* Claude Code's switches")}`;
  const effortBox = el('div', 'model-effort-box');
  doc.body.append(effortBox);
  const api = { postMessage: (m) => posted.push(m) };
  let now = e;
  // eslint-disable-next-line no-new-func
  const renderEffort = new Function('effortShown', 'effortBox', 'ES', 'el', 'AGENT', 'document', 'CH', 'api', 'C', `${src}\nreturn renderEffort;`)(
    () => now, effortBox, ES, el, agent, doc, null, api, C);
  renderEffort();
  const slider = effortBox.querySelector('[role="slider"]');
  const label = effortBox.children[0];
  const marks = slider.children.filter((m) => m.className.split(/\s+/).includes('effort-step'));
  return {
    box: effortBox, slider, label, marks, posted,
    picks: () => posted.filter((m) => m.type === 'setOption' && m.id === 'effort').map((m) => m.value),
    /* A click on the Effort label, with the conversation's effort `to` by then. */
    clickLabel(to = now) { now = to; fire(effortBox, 'click', { target: label }); },
  };
}

/* What the slider reads out and where its knob is. */
const readOut = (s) => ['aria-valuemin', 'aria-valuemax', 'aria-valuenow', 'aria-valuetext'].map((a) => s.getAttribute(a));

/* ---------- the model list's slider ---------- */

for (const [name, order, levels] of [['after the levels', LAST, LAST.filter((v) => v !== 'default')], ['among them', MIDDLE, MIDDLE.filter((v) => v !== 'default')]]) {
  test(`with OpenCode's default ${name}, the slider has the levels alone and is drawn as a Claude Code page's Auto`, () => {
    const e = effortOf(ocOption('default', order));
    const row = effortRow(e);
    assert.deepEqual(row.marks.map((m) => m.dataset.effort), levels, 'a mark for each level and none for Default');
    assert.deepEqual(row.slider.children.map((c) => c.className.split(' ')[0]), ['effort-fill', ...levels.map(() => 'effort-step'), 'effort-thumb']);
    assert.equal(row.slider.style.getPropertyValue('--effort-at'), '0', 'the knob on the first level');
    assert.deepEqual(row.marks.map((m) => m.getAttribute('data-passed')), levels.map(() => null), 'none passed: the fill only round the knob');
    assert.deepEqual(row.marks.map((m) => m.style.getPropertyValue('--notch-at')), levels.map((_, i) => String(i / (levels.length - 1))),
      'the levels spread over the whole travel');
    assert.deepEqual(readOut(row.slider), ['1', String(levels.length), '1', NAMES[levels[0]]], 'read out as the first of the levels, as Auto is');
    assert.deepEqual([row.label._text, row.label.children.map((c) => c.textContent)], ['Effort ', ['(Default)']], 'the label says Default');
  });

  test(`with OpenCode's default ${name} and a level set, the slider has the levels alone, the one in use lit`, () => {
    const e = effortOf(ocOption('high', order));
    const row = effortRow(e);
    const at = levels.indexOf('high');
    assert.deepEqual(row.marks.map((m) => m.dataset.effort), levels);
    assert.equal(row.slider.style.getPropertyValue('--effort-at'), String(at / (levels.length - 1)), 'the knob at High among the levels');
    assert.deepEqual(row.marks.map((m) => m.getAttribute('data-passed')), levels.map((_, i) => (i < at ? '' : null)));
    assert.deepEqual(readOut(row.slider), ['1', String(levels.length), String(at + 1), 'High']);
    assert.deepEqual(row.label.children.map((c) => c.textContent), ['(High)']);
  });

  test(`with OpenCode's default ${name}, the slider's keys and a press take levels, never Default`, () => {
    const first = levels[0], last = levels[levels.length - 1];
    const from = (value, k) => { const row = effortRow(effortOf(ocOption(value, order))); fire(row.slider, 'keydown', key(k)); return row.picks(); };
    assert.deepEqual(['ArrowLeft', 'ArrowRight', 'Home', 'End'].map((k) => from('default', k)), [[first], [first], [first], [last]],
      'from Default either arrow goes to the first level, as from Auto; End to the last level');
    assert.deepEqual([from(last, 'ArrowRight'), from(last, 'End'), from(first, 'ArrowLeft')], [[], [], []], 'Default is past neither end');
    assert.deepEqual(from('medium', 'ArrowRight'), [levels[levels.indexOf('medium') + 1]], 'Right from Medium goes to the level after it');
    const pressed = (x) => { const row = effortRow(effortOf(ocOption('default', order))); fire(row.slider, 'pointerdown', { button: 0, pointerId: 1, clientX: x }); return row.picks(); };
    assert.deepEqual([pressed(100), pressed(176)], [[first], [last]], 'the left end is the first level and the right end the last');
  });

  test(`with OpenCode's default ${name}, the Effort label goes up the levels and after the last back to Default`, () => {
    const row = effortRow(effortOf(ocOption('default', order)));
    const seen = [];
    let value = 'default';
    for (let i = 0; i <= levels.length; i++) {
      const before = row.picks().length;
      row.clickLabel(effortOf(ocOption(value, order)));
      const sent = row.picks().slice(before);
      assert.equal(sent.length, 1, `one pick from ${value}`);
      [value] = sent;
      seen.push(value);
    }
    assert.deepEqual(seen, [...levels, 'default'], "the levels in OpenCode's order, then OpenCode's own 'default'");
    assert.ok(row.posted.every((m) => m.type === 'setOption' && m.id === 'effort'), 'each sent as the option OpenCode takes');
  });
}

test("the model list's and the command menu's keys take levels of an OpenCode effort, never Default (chat.js stepEffortByKey)", () => {
  const src = partOf('  function stepEffortByKey(e, pick) {', "\n  modelFilter.addEventListener('keydown', modelKeys);");
  const run = (value, k, order = LAST) => {
    const picked = [], said = [];
    // eslint-disable-next-line no-new-func
    const step = new Function('effortShown', 'ES', 'sayToReader', `${src}\nreturn stepEffortByKey;`)(() => effortOf(ocOption(value, order)), ES, (w) => said.push(w));
    step({ ...key(k), preventDefault() {} }, (v) => picked.push(v));
    return [picked, said];
  };
  assert.deepEqual(run('high', 'End'), [['max'], ['Effort Max']], 'End to the last level');
  assert.deepEqual(run('max', 'ArrowRight'), [[], []], 'nothing past the last level');
  assert.deepEqual(run('default', 'ArrowRight'), [['minimal'], ['Effort Minimal']], 'from Default to the first level');
  assert.deepEqual(run('medium', 'ArrowRight', MIDDLE), [['high'], ['Effort High']], 'Default among the levels is passed over');
});

test("a command menu's Effort row draws an OpenCode effort's levels alone too (chat.js panelRow, effortSteps)", () => {
  const doc = pageDoc();
  const el = elIn(doc);
  const src = `${partOf('  function effortSteps(e, pick = pickEffort) {', '\n  /* A Codex page')}\n${partOf('  function panelRow(it, i) {', '\n  function renderMenu() {')}`;
  const taken = [];
  const now = effortOf(ocOption('default', LAST));
  const it = { name: 'effort', label: 'Effort', action: 'effort-level', page: true, panel: true, section: 'Model', description: 'Set how hard the model tries' };
  const menu = { items: [{ name: 'model', label: 'Switch model', section: 'Model' }, it], index: -1, token: { query: '' } };
  // eslint-disable-next-line no-new-func
  const panelRow = new Function('el', 'menu', 'matchName', 'matchDesc', 'effortShown', 'ES', 'pickEffort', 'takeEffort', 'document', `${src}\nreturn panelRow;`)(
    el, menu, (lead, n) => el('span', 'menu-name', `${lead}${n}`), (n, w) => el('span', 'menu-desc', w || ''), () => now, ES,
    () => { throw new Error("the model list's pick"); }, (v) => taken.push(v), doc);
  const [row, more] = panelRow(it, 1);
  assert.equal(more, undefined, 'no heading: it follows Switch model in its section');
  const steps = row.querySelector('[role="slider"]');
  assert.deepEqual(steps.children.filter((m) => m.className.split(/\s+/).includes('effort-step')).map((m) => m.dataset.effort), LAST.filter((v) => v !== 'default'));
  assert.equal(row.children[0].children[0].textContent, '(Default)');
  fire(steps, 'keydown', key('End'));
  assert.deepEqual(taken, ['max']);
  assert.equal(C.slashItems([], [{ name: 'effort', description: 'Set how hard the model tries' }], '', { agentName: 'OpenCode' }).some((c) => c.action === 'effort-level'), false,
    "an OpenCode page's command menu has no Effort row of the panel's: its /effort opens the model list at the slider");
});

/* ---------- Recent models ---------- */

test("Recent models keep a combination at OpenCode's default as '' and pick OpenCode's 'default' with it", () => {
  const src = partOf('  function pickRecent(model, effort) {', '\n\n  function renderModelMenu() {');
  const run = (current, value, row) => {
    const picked = [], posted = [];
    // eslint-disable-next-line no-new-func
    const pickRecent = new Function('menuCurrent', 'effortNow', 'pickEffort', 'models', 'modelPicked', 'api', `${src}\nreturn pickRecent;`)(
      () => current, () => effortOf(ocOption(value, LAST)), (v) => picked.push(v), { selection: '' }, '', { postMessage: (m) => posted.push(m) });
    pickRecent(...row);
    return [picked, posted];
  };
  assert.deepEqual(RM.entryOf({ model: 'prov/model-a', effort: 'default' }, 'opencode'), { model: 'prov/model-a', effort: '' }, 'kept as the effort of none set');
  assert.deepEqual(run('prov/model-a', 'high', ['prov/model-a', '']), [['default'], []], "the model in use: OpenCode's 'default' alone");
  assert.deepEqual(run('prov/model-a', 'default', ['prov/model-a', '']), [[], []], 'already at Default: nothing');
  assert.deepEqual(run('prov/model-a', 'default', ['prov/model-a', 'high']), [['high'], []], 'a level');
  assert.deepEqual(run('prov/model-b', 'high', ['prov/model-a', '']), [[], [{ type: 'setModel', id: 'prov/model-a', effort: 'default' }]],
    "another model, with OpenCode's 'default' to run it at");
});

test('a Recent models row at the default effort names no effort, and one at a level names it', () => {
  const doc = pageDoc();
  const el = elIn(doc);
  const src = partOf('  function renderRecent(query) {', '\n  /* The entries the host told');
  const box = el('div', 'model-recent');
  const rowOf = (cls, name, desc, data) => { const r = el('div', `menu-item ${cls}`); r.append(el('span', 'menu-name', name), el('span', 'menu-desc', desc)); Object.assign(r.dataset, data); return r; };
  const models = { list: [{ id: 'prov/model-a', name: 'Model A', vendor: 'Prov' }, { id: 'prov/model-b', name: 'Model B', vendor: 'Prov' }] };
  const recent = [{ model: 'prov/model-a', effort: '' }, { model: 'prov/model-a', effort: 'high' }, { model: 'prov/model-b', effort: 'low' }];
  // eslint-disable-next-line no-new-func
  const renderRecent = new Function('RM', 'menuCurrent', 'effortNow', 'lastOptions', 'recentKept', 'models', 'modelRecent', 'el', 'modelRow', `${src}\nreturn renderRecent;`)(
    RM, () => 'prov/model-a', () => effortOf(ocOption('default', LAST)), [ocOption('default', LAST)], recent, models, box, el,
    (cls, name, desc, data) => rowOf(cls, name, desc, data));
  renderRecent('');
  const rows = box.children.filter((r) => r.className.includes('model-recent-row'));
  assert.deepEqual(rows.map((r) => [r.dataset.recentModel, r.dataset.recentEffort, r.children[1].textContent]),
    [['prov/model-a', '', 'Prov'], ['prov/model-a', 'high', 'High · Prov'], ['prov/model-b', 'low', 'Low · Prov']]);
});

/* ---------- a Claude Code page, as before ---------- */

test("a Claude Code page's effort while none is set keeps Auto out of the slider, and a level set has no Auto to go back to", () => {
  const e = effortOf(claudeOption(''), 'Claude Code');
  assert.deepEqual([e.value, e.name, e.unset], ['', 'Auto', undefined], 'no other value is no level');
  const row = effortRow(e, 'Claude Code');
  assert.deepEqual(row.marks.map((m) => m.dataset.effort), CLAUDE_LEVELS);
  assert.deepEqual(readOut(row.slider), ['1', '5', '1', 'Low']);
  assert.deepEqual(row.label.children.map((c) => c.textContent), ['(Auto)']);
  const set = effortRow(effortOf(claudeOption('max'), 'Claude Code'), 'Claude Code');
  set.clickLabel();
  fire(set.slider, 'keydown', key('End'));
  assert.deepEqual(set.picks(), ['low'], 'the label from the last level round to the first; End at the last moves nowhere');
  assert.equal(C.nextEffort(effortOf(claudeOption(''), 'Claude Code')), 'low', 'from Auto to the first level');
});

test("an effort of another agent whose values hold 'default' keeps it a level", () => {
  const o = ocOption('default', LAST);
  for (const agent of ['Claude Code', 'Antigravity']) {
    const e = effortOf(o, agent);
    assert.equal(e.unset, undefined, agent);
    assert.equal(C.nextEffort({ ...e, value: 'max' }), 'default', `${agent}: as before, 'default' is a level after Max`);
  }
});
