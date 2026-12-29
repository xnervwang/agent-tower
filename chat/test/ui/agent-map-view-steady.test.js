// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The agent map view (media/agent-map-view.js) stays still under the pointer: the pointer passing over cards, chips and
 * the gaps between them changes nothing but the fade of the lines, and each line at most once, to the lines of the item
 * it rests on; a map that says what the view already shows draws nothing again; one where a card's words changed draws
 * that card again and nothing else; and the tables, given a map whose only change is a running time, write that time
 * in its cell and keep every row and every other cell. Driven on the stand-in DOM of home-dom.js, each element of the
 * view recording the nodes put in or taken out of it and the attributes whose value changed. The window step
 * agent-map-hover reads the same on the real page, with its tips.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { Doc, El } = require('./home-dom');

const MEDIA = path.join(__dirname, '..', '..', 'media');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const kebab = (k) => k.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);

/* Elements whose dataset is their data- attributes, a canvas that measures text, and a record of what changes. */
class Watched extends El {
  constructor(doc, tag) {
    super(doc, tag);
    const self = this;
    this.dataset = new Proxy({}, {
      get: (t, k) => (typeof k === 'string' ? (self.getAttribute(`data-${kebab(k)}`) === null ? undefined : self.getAttribute(`data-${kebab(k)}`)) : undefined),
      set: (t, k, v) => { self.setAttribute(`data-${kebab(k)}`, v); return true; },
      deleteProperty: (t, k) => { self.removeAttribute(`data-${kebab(k)}`); return true; },
    });
    if (this.tagName === 'CANVAS') this.getContext = () => ({ font: '', measureText: (s) => ({ width: String(s).length * 6.5 }) });
  }
  _note(kind, what) { if (this.isConnected) this.ownerDocument.records.push({ kind, target: this, what }); }
  _put(at, nodes) { for (const n of nodes) this._note('added', n); super._put(at, nodes); }
  _take(n) { this._note('removed', n); super._take(n); }
  replaceChildren(...n) { for (const c of this.childNodes) this._note('removed', c); super.replaceChildren(...n); }
  setAttribute(k, v) { const was = this.getAttribute(k); if (was !== String(v)) this._note('attribute', String(k).toLowerCase()); super.setAttribute(k, v); }
  removeAttribute(k) { if (this.hasAttribute(k)) this._note('attribute', String(k).toLowerCase()); super.removeAttribute(k); }
}
class WatchedDoc extends Doc {
  constructor() { super(); this.records = []; this.visibilityState = 'visible'; }
  createElement(tag) { return new Watched(this, tag); }
  createElementNS(ns, tag) { return new Watched(this, tag); }
}

/* The view's files loaded on a page of the stand-in DOM, as the page loads them: { root, MV, middle }. */
function page() {
  const doc = new WatchedDoc();
  const root = { document: doc, getComputedStyle: () => ({ fontFamily: 'sans-serif' }), requestAnimationFrame: (fn) => setTimeout(fn, 0) };
  const had = Object.getOwnPropertyDescriptor(globalThis, 'self');
  globalThis.self = root;
  try {
    for (const [name, file] of [['GraphCards', 'graph-cards.js'], ['ChatMapGraph', 'agent-map-graph.js'], ['ChatMapTables', 'agent-map-tables.js'], ['MV', 'agent-map-view.js']]) {
      const f = path.join(MEDIA, file);
      delete require.cache[require.resolve(f)];
      root[name] = require(f);
    }
  } finally { if (had) Object.defineProperty(globalThis, 'self', had); else delete globalThis.self; }
  const middle = doc.createElement('div');
  doc.body.append(middle);
  return { root, doc, MV: root.MV, middle };
}

const NOW = Date.UTC(2026, 0, 5, 12, 0, 0);
const conv = (id, title, extra = {}) => ({ key: `codex:${id}`, sourceId: 'codex', sessionId: id, title, where: { kind: 'background' }, ...extra });
const LINKS = {
  key: 'test:steady', title: 'Steady',
  supervisors: [{ ...conv('lead', 'Plugin supervisor'), lead: true }, { ...conv('watch', 'Release watcher'), lead: false }],
  manages: [{ ...conv('m1', 'Managed one'), lead: true }],
  rows: [
    { number: '1', title: 'Lay out the cards', state: 'doing' },
    { number: '2', title: 'Pick a colour', state: 'waiting', waitingOn: 'user', question: 'Red or orange?' },
    { number: '3', title: 'Merge the page half', state: 'waiting', waitingOn: 'session', awaits: { kind: 'session', ...conv('int', 'Integration'), mutual: true } },
    { number: '4', title: 'Name the button', state: 'waiting', waitingOn: 'user', question: 'Map or Agent map?' },
  ],
  waitedBy: [{ ...conv('int', 'Integration'), rows: [{ number: '4', title: 'Take the map' }, { number: '5', title: 'Pack the trial' }] }],
  relays: [{ ...conv('lead', 'Plugin supervisor'), direction: 'in', count: 3 }],
  talks: [],
};
const mapAt = (now, title = 'Explore the parser') => ({ shown: true, now,
  subagents: [{ key: 'subagent:0:s1', kind: 'subagent', id: 's1', title, startMs: NOW - 120000, stop: 'engine' }],
  background: [{ key: 'command:0:b1', kind: 'command', id: 'b1', pid: 4242, command: 'npm run watch', startMs: NOW - 300000, stop: 'signal' }],
  scheduled: [{ key: 'scheduled:0:c1', kind: 'scheduled', id: 'c1', prompt: 'Look at the CI run again', cron: '*/20 * * * *', recurring: true, armed: true }] });

/* The view on a page, shown, fed the map and links at NOW; `clock` is the time its numbers() count to. */
function viewOn() {
  const p = page();
  const clock = { now: NOW };
  const view = p.MV.create({ middle: p.middle, pick() {}, answer() {}, back() {}, graph() {}, mode() {},
    actions: (info) => (info.kind === 'sub' || info.kind === 'work' ? [Object.assign(p.doc.createElement('button'), { className: 'map-act map-stop', textContent: 'Stop' })] : []),
    numbers: (info) => [`${Math.floor((clock.now - (info.kind === 'sub' ? NOW - 120000 : NOW - 300000)) / 1000)}s`],
    facts: () => ({ pid: '4242', started: '11:55' }) });
  view.update({ map: mapAt(NOW), links: LINKS, linksOff: false, lang: 'en', now: NOW, me: { title: 'Steady', dot: 'working', engine: 'claude' } });
  view.show(true);
  return { ...p, view, clock, canvas: view.el.querySelector('.mv-canvas'), tables: view.tables };
}
/* The pointer onto `el`, which is then what :hover matches. */
const over = (p, el) => { p.doc.hovered = el; el.dispatchEvent(p.doc.event('pointerover', { clientX: 10, clientY: 10 })); };
const nodesChanged = (doc) => doc.records.filter((r) => r.kind !== 'attribute');

test('the pointer passing over cards, chips and the gaps between them adds or takes out no node, and fades each line at most once, to the lines of the item it rests on', async () => {
  const p = viewOn();
  const svg = p.canvas.querySelector('svg');
  assert.ok(svg, 'the picture is drawn');
  const items = [...svg.querySelectorAll('.am-things [data-key]')];
  assert.ok(items.length >= 8, `cards and chips to pass over: ${items.length}`);
  const lines = [...svg.querySelectorAll('.am-lines .gc-edge[data-from]')];
  assert.ok(lines.length >= 6, `lines that fade: ${lines.length}`);
  const pass = items.filter((g) => lines.some((l) => l.dataset.from === g.dataset.key || l.dataset.to === g.dataset.key)).slice(0, 6);
  for (let i = 0; i < pass.length; i++) {
    const g = pass[i];
    p.doc.records = [];
    /* Out of the item before, into the gap, across the item between them on the way, onto this one; then it rests. */
    if (i) { over(p, svg); await sleep(30); over(p, pass[(i + 2) % pass.length].querySelector('.gc-frame')); await sleep(30); }
    over(p, g.querySelector('.gc-frame'));
    await sleep(p.MV.HOVER_MS + 60);
    assert.deepEqual(nodesChanged(p.doc), [], `onto ${g.dataset.key}: no node put in or taken out`);
    const faded = new Map();
    for (const r of p.doc.records) if (r.kind === 'attribute' && r.what === 'class' && lines.includes(r.target)) faded.set(r.target, (faded.get(r.target) || 0) + 1);
    assert.ok([...faded.values()].every((n) => n === 1), `onto ${g.dataset.key}: no line fades out and back in (${[...faded.values()].join(',')})`);
    const others = p.doc.records.filter((r) => r.kind === 'attribute' && !lines.includes(r.target));
    assert.deepEqual(others.map((r) => `${r.what} @ ${r.target.className}`), [], `onto ${g.dataset.key}: nothing else changes`);
    const key = g.dataset.key;
    for (const l of lines) assert.equal(l.classList.contains('gc-dim'), l.dataset.from !== key && l.dataset.to !== key, `onto ${key}: its lines lit, the others faded`);
  }
  /* Off the canvas, the lines light again, all of them, once. */
  p.doc.records = [];
  p.doc.hovered = null;
  p.canvas.dispatchEvent(p.doc.event('pointerleave', { bubbles: false }));
  await sleep(p.MV.HOVER_MS + 60);
  assert.ok(lines.every((l) => !l.classList.contains('gc-dim')), 'off the canvas no line is faded');
  assert.deepEqual(nodesChanged(p.doc), []);
});

test('no line stays faded once the pointer is off the picture: gone with its leaving not told, the next map lights them all; the view hidden and shown again lights them all', async () => {
  const p = viewOn();
  const svg = p.canvas.querySelector('svg');
  const lines = [...svg.querySelectorAll('.am-lines .gc-edge[data-from]')];
  const card = svg.querySelector('.gc-card.gc-me');
  const lit = async () => { over(p, card.querySelector('.gc-frame')); await sleep(p.MV.HOVER_MS + 60); assert.ok(lines.some((l) => l.classList.contains('gc-dim')), 'the lines of the card under the pointer lit, the others faded'); };
  await lit();
  /* The pointer is elsewhere now, and no pointerleave came. */
  p.doc.hovered = null;
  p.view.update({ map: mapAt(NOW + 1000), now: NOW + 1000 });
  await sleep(p.MV.PAINT_MS + 60);
  assert.ok(lines.every((l) => !l.classList.contains('gc-dim')), 'the next map lights every line again');
  await lit();
  p.doc.hovered = null;
  p.view.show(false);
  p.view.show(true);
  assert.ok(lines.every((l) => !l.classList.contains('gc-dim')), 'hidden and shown again, no line is faded');
});

test('a map that says what the picture shows draws nothing again; one where a card\'s words changed writes them into that card and touches no other, the lines still lit for the item the pointer is on', async () => {
  const p = viewOn();
  const svg = p.canvas.querySelector('svg');
  const sub = [...svg.querySelectorAll('.am-things .gc-card')].find((g) => g.textContent.includes('Explore the parser'));
  const me = svg.querySelector('.gc-card.gc-me');
  assert.ok(sub && me, 'the subagent\'s card and this conversation\'s');
  over(p, me.querySelector('.gc-frame'));
  await sleep(p.MV.HOVER_MS + 60);
  const before = [...svg.querySelectorAll('.am-things [data-key]')];
  p.doc.records = [];
  p.view.update({ map: mapAt(NOW + 1000), now: NOW + 1000 });
  await sleep(p.MV.PAINT_MS + 60);
  assert.equal(p.canvas.querySelector('svg'), svg, 'the same picture');
  assert.deepEqual(p.doc.records.map((r) => `${r.kind} ${r.what && r.what.tagName ? r.what.tagName : r.what} @ ${r.target.tagName}.${r.target.className}`), [],
    'a map that changes nothing the view shows changes nothing in the page');
  p.view.update({ map: mapAt(NOW + 2000, 'Explore the lexer'), now: NOW + 2000 });
  await sleep(p.MV.PAINT_MS + 60);
  assert.equal(p.canvas.querySelector('svg'), svg, 'still the same picture');
  const after = [...svg.querySelectorAll('.am-things [data-key]')];
  assert.deepEqual(after, before, 'every card and chip is the node it was');
  const touched = p.doc.records.filter((r) => r.kind !== 'attribute' && after.some((g) => g.contains(r.target)));
  assert.deepEqual(touched.map((r) => `${r.kind} @ ${r.target.tagName}`), [], 'no card has a node put in or taken out');
  assert.ok(sub.textContent.includes('Explore the lexer'), 'the subagent\'s card has its new title written in it');
  assert.ok(after.includes(me), 'the card under the pointer is the one it was');
  const key = me.dataset.key;
  for (const l of svg.querySelectorAll('.am-lines .gc-edge[data-from]')) assert.equal(l.classList.contains('gc-dim'), l.dataset.from !== key && l.dataset.to !== key);
});

test('a running subagent\'s card whose words change with the map keeps its node, its frame and its focus, the new words written in it', async () => {
  const p = viewOn();
  const svg = p.canvas.querySelector('svg');
  const subCard = () => [...svg.querySelectorAll('.am-things .gc-card')].find((g) => g.dataset.key && /Explore the/.test(g.textContent));
  const sub = subCard();
  assert.ok(sub, 'the subagent\'s card');
  const frame = sub.querySelector('.gc-frame');
  sub.focus();
  p.doc.records = [];
  /* Each map a minute on, its age on the card one minute more; and its title changed, as a subagent's can. */
  for (const [n, title] of [[1, 'Explore the lexer'], [2, 'Explore the parser']]) {
    p.view.update({ map: mapAt(NOW + n * 61000, title), now: NOW + n * 61000 });
    await sleep(p.MV.PAINT_MS + 60);
  }
  assert.equal(subCard(), sub, 'the card is the node it was');
  assert.equal(sub.querySelector('.gc-frame'), frame, 'so is its frame, which a press lands on');
  const gone = p.doc.records.filter((r) => r.kind === 'removed' && (r.what === sub || r.what === frame || (r.what && r.what.nodeType === 1 && sub.contains(r.target) && r.what.tagName !== 'TITLE')));
  assert.deepEqual(gone.map((r) => `${r.what.tagName}.${r.what.className} @ ${r.target.tagName}.${r.target.className}`), [], 'no part of the card was taken out of the page');
  assert.ok(sub.textContent.includes('Explore the parser') && sub.textContent.includes('4m'), `its words are the last map's: ${sub.textContent}`);
  assert.equal(p.doc.activeElement, sub, 'and it keeps the focus');
});

test('the pointer gone straight out of the page from over a card, the canvas told nothing: the page\'s own leave lights every line again, and so does the check while they are lit', async () => {
  const p = viewOn();
  const svg = p.canvas.querySelector('svg');
  const lines = [...svg.querySelectorAll('.am-lines .gc-edge[data-from]')];
  const card = svg.querySelector('.gc-card.gc-me');
  const lit = async () => { over(p, card.querySelector('.gc-frame')); await sleep(p.MV.HOVER_MS + 60); assert.ok(lines.some((l) => l.classList.contains('gc-dim'))); };
  await lit();
  p.doc.hovered = null;
  p.doc.body.dispatchEvent(p.doc.event('pointerout', { relatedTarget: null }));
  assert.ok(lines.every((l) => !l.classList.contains('gc-dim')), 'out of the document: every line lit at once');
  await lit();
  /* Nothing told at all: the pointer is simply not over the canvas any more. */
  p.doc.hovered = null;
  await sleep(p.MV.LIT_CHECK_MS + 100);
  assert.ok(lines.every((l) => !l.classList.contains('gc-dim')), 'the check while lines are lit finds the pointer gone and lights them all');
});

test('the tables, given a map whose only change is a running time, write that time in its cell and keep every row and every other cell', async () => {
  const p = viewOn();
  p.view.setMode('table');
  const rows = [...p.tables.querySelectorAll('tr.mv-row')];
  assert.ok(rows.length >= 6, `rows: ${rows.length}`);
  const cells = [...p.tables.querySelectorAll('td')];
  const time = p.tables.querySelector('tr.mv-row td.mv-col-ran');
  assert.ok(time, 'a Time cell');
  const was = time.textContent;
  p.doc.records = [];
  p.clock.now = NOW + 5000;
  p.view.update({ map: mapAt(NOW + 5000), now: NOW + 5000 });
  await sleep(p.MV.PAINT_MS + 60);
  assert.deepEqual([...p.tables.querySelectorAll('tr.mv-row')], rows, 'the same rows');
  assert.deepEqual([...p.tables.querySelectorAll('td')], cells, 'the same cells');
  assert.notEqual(time.textContent, was, 'the time moved on');
  assert.equal(time.title.split('\n')[0], time.textContent, 'its hover says the new time');
  /* The running items' rows alone: their Time cells' words, and the hovers that say how long they ran. */
  const running = new Set([...p.tables.querySelectorAll('td.mv-col-ran')].filter((td) => td.textContent).map((td) => td.parentNode));
  const touched = p.doc.records.filter((r) => !(r.target.classList.contains('mv-col-ran') && r.kind !== 'attribute'));
  assert.ok(touched.every((r) => r.kind === 'attribute' && r.what === 'title' && running.has(r.target.parentNode)),
    `only the Time cells' words and the running rows' hovers change: ${touched.map((r) => `${r.kind} ${r.what && r.what.tagName ? r.what.tagName : r.what} @ ${r.target.className}`).join(', ')}`);
  /* The pointer on a row, over its cells: nothing changes. */
  p.doc.records = [];
  for (const td of rows[0].children) over(p, td);
  await sleep(p.MV.HOVER_MS + 60);
  assert.deepEqual(p.doc.records, []);
});
