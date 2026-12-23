// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The agent map view's own buttons, its way to the dependency graph and the two ways into the view
 * (media/agent-map-view.js, its wiring in media/chat.js, media/agent-map-view.css): the view's buttons are a column at
 * the right of the picture, beside the canvas, halfway down the view under its bar: Back to conversation, the switch
 * between the picture and the tables, and Dependencies, which
 * opens the dependency graph on this conversation and is not there while the window gives no links; the bar at the top
 * keeps the title and Show ended. The map button beside Focus view and the pill under the message box are pressed while
 * the view shows, both turned in setMapView, which the page goes through when it is loaded again on the view too
 * ('mapView', 'view'). The window step agent-map-view clicks them on each agent's page and reads where they stand and
 * how they look.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const chatText = require('./page-text');

const ROOT = path.join(__dirname, '..', '..');
const read = (...p) => fs.readFileSync(path.join(ROOT, ...p), 'utf8');
const bare = (css) => css.replace(/\/\*[\s\S]*?\*\//g, '');
const VIEW_CSS = bare(read('media', 'agent-map-view.css'));
const PAGE = chatText.script();
const VIEW_SRC = read('media', 'agent-map-view.js');

/* Just enough of a document for agent-map-view.js create(): elements with children, attributes, text and clicks. */
function fakeRoot() {
  class El {
    constructor(tag) {
      this.tagName = String(tag).toUpperCase(); this.children = []; this.attrs = {}; this.className = ''; this.hidden = false; this.title = '';
      this._text = ''; this.listeners = {}; this.style = {}; this.dataset = {}; this.parentNode = null; this.checked = false;
    }
    get classList() {
      const names = () => this.className.split(/\s+/).filter(Boolean);
      return { contains: (c) => names().includes(c), add: (c) => { if (!names().includes(c)) this.className = [...names(), c].join(' '); },
        remove: (c) => { this.className = names().filter((x) => x !== c).join(' '); },
        toggle: (c, on) => { const want = on === undefined ? !names().includes(c) : !!on; if (want) this.classList.add(c); else this.classList.remove(c); return want; } };
    }
    append(...nodes) {
      for (const n of nodes) {
        if (n.parentNode) n.parentNode.children = n.parentNode.children.filter((c) => c !== n);
        n.parentNode = this;
        this.children.push(n);
      }
    }
    replaceChildren(...nodes) { this.children = []; this.append(...nodes); }
    setAttribute(k, v) { this.attrs[k] = String(v); }
    getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; }
    removeAttribute(k) { delete this.attrs[k]; }
    set textContent(v) { this.children = []; this._text = String(v); }
    get textContent() { return this._text + this.children.map((c) => c.textContent).join(''); }
    addEventListener(type, fn) { (this.listeners[type] = this.listeners[type] || []).push(fn); }
    click() { const ev = { type: 'click', target: this, stopPropagation() {}, preventDefault() {} }; for (const fn of this.listeners.click || []) fn(ev); }
    querySelector() { return null; }
    querySelectorAll() { return []; }
    get clientWidth() { return this.width === undefined ? 800 : this.width; }
  }
  const document = { visibilityState: 'visible', createElement: (t) => new El(t), createElementNS: (ns, t) => new El(t), addEventListener() {}, body: new El('body') };
  return { document, El, getComputedStyle: () => ({ fontFamily: 'sans-serif' }) };
}
function loadView(root) {
  const file = require.resolve('../../media/agent-map-view.js');
  delete require.cache[file];
  const had = Object.getOwnPropertyDescriptor(globalThis, 'self');
  globalThis.self = root;
  try { return require(file); } finally { if (had) Object.defineProperty(globalThis, 'self', had); else delete globalThis.self; }
}

test('the view\'s buttons are a column at the picture\'s right: Back to conversation, the switch between the picture and the tables, and Dependencies, worded in both languages', () => {
  const root = fakeRoot();
  const MV = loadView(root);
  for (const lang of ['en', 'zh']) {
    for (const k of ['back', 'graphMode', 'tableMode', 'modes', 'graph', 'graphTip']) assert.ok(MV.WORDS[lang][k], `${lang}: ${k}`);
  }
  assert.deepEqual([MV.WORDS.en.graphMode, MV.WORDS.en.tableMode, MV.WORDS.zh.graphMode, MV.WORDS.zh.tableMode], ['Graph', 'Table', '图', '表格']);
  assert.equal(MV.WORDS.en.graph, 'Dependencies');
  assert.equal(MV.WORDS.zh.graph, '依赖图');
  assert.equal(MV.WORDS.zh.back, '回到对话');
  const middle = new root.El('div');
  const called = [];
  const view = MV.create({ middle, pick() {}, answer() {}, back: () => called.push('back'), graph: () => called.push('graph'), mode: (m) => called.push(`mode ${m}`) });
  const parts = middle.children[0].children.map((n) => n.className);
  assert.deepEqual(parts, ['mv-head', 'mv-asks', 'mv-note', 'mv-body', 'mv-legend']);
  const [head, , , body] = middle.children[0].children;
  assert.deepEqual(head.children.map((n) => n.className), ['mv-title', 'mv-spacer', 'mv-all'], 'the bar at the top has the title and Show ended alone');
  assert.deepEqual(body.children.map((n) => n.className), ['mv-canvas', 'mv-tables', 'mv-side'], 'the column stands beside the canvas and the tables, not over them');
  const side = body.children[2];
  const [back, modes, graph] = side.children;
  assert.deepEqual(side.children.map((n) => n.className), ['mv-side-btn mv-back', 'mv-mode', 'mv-side-btn mv-graph']);
  assert.equal(modes.getAttribute('role'), 'group');
  const [pic, tab] = modes.children;
  assert.deepEqual(modes.children.map((n) => n.className), ['mv-mode-cell mv-mode-graph', 'mv-mode-cell mv-mode-table'], 'the picture\'s cell over the tables\'');
  for (const [b, mark, name, tip] of [[back, 'arrow-left', 'Back to conversation', 'Back to conversation'], [pic, 'circuit-board', 'Graph', 'Graph'], [tab, 'list-unordered', 'Table', 'Table'],
    [graph, 'type-hierarchy', 'Dependencies', MV.WORDS.en.graphTip]]) {
    assert.equal(b.tagName, 'BUTTON');
    assert.equal(b.type, 'button');
    assert.equal(b.children[0].className, `codicon codicon-${mark}`, `${name}: its mark`);
    assert.equal(b.getAttribute('aria-label'), name);
    assert.equal(b.title, tip, `${name}: its hover`);
  }
  view.update({ linksOff: false });
  assert.deepEqual([back.hidden, graph.hidden], [false, false]);
  for (const b of [back, graph]) b.click();
  assert.deepEqual(called, ['back', 'graph'], 'each calls what it is for');
  view.update({ linksOff: true });
  assert.deepEqual([back.hidden, graph.hidden], [false, true], 'Dependencies only in a window that gives the links');
});

test('the switch shows the picture or the tables, the one showing pressed; a click on the other tells mode(), setMode() does not', () => {
  const root = fakeRoot();
  const MV = loadView(root);
  const middle = new root.El('div');
  const told = [];
  const view = MV.create({ middle, pick() {}, answer() {}, back() {}, graph() {}, mode: (m) => told.push(m) });
  const [pic, tab] = middle.children[0].children[3].children[2].children[1].children;
  const pressed = () => [pic.getAttribute('aria-pressed'), tab.getAttribute('aria-pressed')];
  assert.equal(view.mode(), 'graph', 'the picture to begin with');
  assert.deepEqual(pressed(), ['true', 'false']);
  pic.click();
  assert.deepEqual(told, [], 'the cell already pressed changes nothing');
  tab.click();
  assert.deepEqual([view.mode(), pressed(), told], ['table', ['false', 'true'], ['table']]);
  view.setMode('graph');
  assert.deepEqual([view.mode(), pressed(), told], ['graph', ['true', 'false'], ['table']], 'as the conversation keeps it: nothing told back');
  view.setMode('nonsense');
  assert.equal(view.mode(), 'graph');
});

test('the column takes its room beside the canvas, the width the picture is laid out without, its buttons halfway down every row under the bar', () => {
  const MV = loadView(fakeRoot());
  const view = rule(VIEW_CSS, '#mapView') || '';
  assert.match(view, /display: grid;\n\s*grid-template-columns: minmax\(0, 1fr\) auto;\n\s*grid-template-rows: auto auto auto minmax\(0, 1fr\) auto;/,
    'a grid: the picture\'s column and the buttons\' column; the bar, the line of the requests, the line of no links, the picture, the legend');
  assert.match(rule(VIEW_CSS, '#mapView .mv-body') || '', /display: contents;/, 'the canvas and the tables are the grid\'s own, beside the column');
  assert.match(rule(VIEW_CSS, '#mapView .mv-head') || '', /grid-column: 1 \/ -1;\n\s*grid-row: 1;/, 'the bar across both columns');
  for (const [sel, row] of [['.mv-asks', 2], ['.mv-note', 3], ['.mv-canvas', 4], ['.mv-tables', 4], ['.mv-legend', 5]]) {
    assert.match(rule(VIEW_CSS, `#mapView ${sel}`) || '', new RegExp(`grid-column: 1;\\n\\s*grid-row: ${row};`), `${sel} in the picture's column, row ${row}: clear of the buttons`);
  }
  const col = rule(VIEW_CSS, '#mapView .mv-side') || '';
  assert.match(col, /grid-column: 2;\n\s*grid-row: 2 \/ -1;/,
    'the column down every row under the bar, so the room it is centred in does not follow the legend, the line of the requests or the line of no links');
  assert.match(col, /flex: none;/);
  assert.match(col, new RegExp(`width: ${MV.SIDE_ROOM}px;`), `the column is SIDE_ROOM (${MV.SIDE_ROOM}px) wide`);
  assert.match(col, /flex-direction: column;[\s\S]*justify-content: center;/, 'its buttons halfway down it');
  assert.doesNotMatch(col, /padding/, 'nothing that would take it off the middle');
  assert.match(rule(VIEW_CSS, '#mapView .mv-side-btn') || '', /width: 32px;\n\s*height: 32px;[\s\S]*color: var\(--at-page-mark, var\(--vscode-foreground\)\);/,
    'medium buttons, their marks in the page\'s own colour');
  assert.match(rule(VIEW_CSS, '#mapView .mv-canvas') || '', /min-width: 0;\n\s*min-height: 0;\n\s*overflow: auto;/, 'the canvas takes what the column and the other rows leave, and scrolls');
  assert.match(rule(VIEW_CSS, '#mapView .mv-side.mv-side-up') || '', /flex-direction: row;[\s\S]*margin-left: auto;/, 'up in the bar, in a row at its right end');
  assert.match(rule(VIEW_CSS, '#mapView .mv-side-up .mv-side-btn') || '', /width: 26px;\n\s*height: 26px;/, 'as the page\'s smaller buttons');
  assert.match(rule(VIEW_CSS, '#mapView .mv-head') || '', /flex-wrap: wrap;/, 'the bar takes them onto a line of their own where they do not fit');
});

test('in a view narrower than SIDE_MIN the buttons go to the right end of the bar at the top, and back beside the canvas in a wider one', () => {
  const root = fakeRoot();
  const MV = loadView(root);
  const middle = new root.El('div');
  const view = MV.create({ middle, pick() {}, answer() {}, back() {}, graph() {} });
  const el = middle.children[0];
  const [head, , , body] = el.children;
  const side = () => [...head.children, ...body.children].find((n) => /\bmv-side\b/.test(n.className));
  el.width = MV.SIDE_MIN - 1;
  view.show(true);
  assert.equal(side().parentNode, head, 'narrower: in the bar at the top');
  assert.equal(head.children[head.children.length - 1], side(), 'at its end');
  assert.match(side().className, /\bmv-side-up\b/);
  assert.deepEqual(body.children.map((n) => n.className), ['mv-canvas', 'mv-tables'], 'the canvas (or the tables) alone in the view\'s width');
  view.show(false);
  el.width = MV.SIDE_MIN;
  view.show(true);
  assert.equal(side().parentNode, body, 'as wide as SIDE_MIN: beside the canvas');
  assert.doesNotMatch(side().className, /\bmv-side-up\b/);
});

test('the buttons go up and come back as the view\'s own width changes, the tables showing or the picture', () => {
  const root = fakeRoot();
  const watched = [];
  let frame = null;
  root.ResizeObserver = class { constructor(fn) { this.fn = fn; } observe(n) { watched.push([n, this.fn]); } };
  root.requestAnimationFrame = (fn) => { frame = fn; return 1; };
  const MV = loadView(root);
  const middle = new root.El('div');
  const view = MV.create({ middle, pick() {}, answer() {}, back() {}, graph() {} });
  const el = middle.children[0];
  const [head, , , body] = el.children;
  const side = () => [...head.children, ...body.children].find((n) => /\bmv-side\b/.test(n.className));
  assert.ok(watched.some(([n]) => n === el), 'the view itself is watched, not only the canvas, which is out of sight while the tables show');
  view.show(true);
  view.setMode('table');
  el.width = MV.SIDE_MIN - 1;
  for (const [n, fn] of watched) if (n === el) fn();
  assert.ok(frame, 'sized again in the next frame');
  frame();
  assert.equal(side().parentNode, head, 'the tables showing, narrower: in the bar at the top');
  frame = null;
  el.width = MV.SIDE_MIN;
  for (const [n, fn] of watched) if (n === el) fn();
  frame();
  assert.equal(side().parentNode, body, 'and beside the tables again in a wider one');
});

test('a new height alone lays nothing out again, as the view grows and shrinks with the message box under it; a new width does', () => {
  const root = fakeRoot();
  const watched = [];
  let frame = null;
  root.ResizeObserver = class { constructor(fn) { this.fn = fn; } observe(n) { watched.push([n, this.fn]); } };
  root.requestAnimationFrame = (fn) => { frame = fn; return 1; };
  let builds = 0;
  root.ChatMapGraph = { build: () => { builds += 1; return { width: 100, height: 100, headings: [], cards: [], chips: [], edges: [], curves: [], boxes: {}, nodes: {}, legend: [], sections: [] }; } };
  root.GraphCards = { defs() {}, legend() {}, card() {}, chip() {}, fit: (t) => t };
  const MV = loadView(root);
  const middle = new root.El('div');
  const view = MV.create({ middle, pick() {}, answer() {}, back() {}, graph() {} });
  const el = middle.children[0];
  const report = () => { for (const [, fn] of watched) fn(); if (frame) { const f = frame; frame = null; f(); } };
  view.show(true);
  report();
  const laidOut = builds;
  assert.ok(laidOut > 0, 'the picture is laid out when the view shows');
  for (const h of [300, 320, 280]) { el.height = h; report(); }
  assert.equal(builds, laidOut, 'the view a line taller or shorter: the picture is not laid out again');
  el.width = 700;
  report();
  assert.ok(builds > laidOut, 'a new width lays it out again');
});

test('the page sends the button\'s click to the extension, which opens the graph on this conversation', () => {
  assert.match(PAGE, /graph: \(\) => api\.postMessage\(\{ type: 'openDependencyGraph' \}\)/, 'chat.js gives the view a graph() that asks the extension');
  const host = read('src', 'ui', 'chat-panel.js');
  const c = host.indexOf("case 'openDependencyGraph':");
  assert.ok(c > 0, 'the chat panel takes the message');
  assert.match(host.slice(c, c + 800), /executeCommand\('agentTower\.openDependencyGraph'/, 'and runs the dependency graph\'s command');
});

/* The body of chat.js's setMapView(). */
function setMapViewBody() {
  const i = PAGE.indexOf('function setMapView(on, { tell = true } = {}) {');
  assert.ok(i > 0, 'chat.js has setMapView');
  const end = PAGE.indexOf('\n  }\n', i);
  return PAGE.slice(i, end);
}

test('the map button in the page\'s tool bar has the mark of the view\'s Graph cell, and the dependency graph keeps its own', () => {
  const page = /mapBtn\.append\(icon\('([^']+)'\)\)/.exec(PAGE);
  const cell = /modeCell\('mv-mode-graph', '([^']+)'\)/.exec(VIEW_SRC);
  const deps = /sideBtn\('mv-graph', '([^']+)'\)/.exec(VIEW_SRC);
  assert.ok(page && cell && deps, 'chat.js draws the map button, agent-map-view.js the Graph cell and Dependencies');
  assert.strictEqual(page[1], cell[1], 'the map button and the Graph cell');
  assert.notStrictEqual(cell[1], deps[1], 'the Graph cell and Dependencies');
});

test('both ways into the view are pressed while it shows, turned where the view is, so a page loaded again on the view has them pressed', () => {
  const body = setMapViewBody();
  assert.match(body, /mapBtn\.setAttribute\('aria-pressed', on \? 'true' : 'false'\)/, 'the map button');
  assert.match(body, /bgSum\.setAttribute\('aria-pressed', on \? 'true' : 'false'\)/, 'the pill');
  /* The pill is a summary, which says pressed only as a button. */
  assert.match(PAGE, /bgSum\.setAttribute\('role', 'button'\);\s*bgSum\.setAttribute\('aria-pressed', 'false'\);/, 'the pill is a button that is not pressed until the view shows');
  /* The two messages a page loaded again gets go through setMapView. */
  assert.match(PAGE, /m\.type === 'mapView'\) \{\s*setMapView\(m\.on === true, \{ tell: false \}\);/);
  assert.match(PAGE, /if \(!behind && typeof m\.map === 'boolean' && m\.map !== mapOn\) setMapView\(m\.map, \{ tell: false \}\);/);
});

/* The declarations of the top-level rule whose selector list is `sel`, or null. */
function rule(css, sel) {
  const q = sel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const m = new RegExp(`(?:^|\\n)${q} \\{\\n([^}]*)\\}`).exec(css);
  return m ? m[1] : null;
}

test('pressed, the map button is written as Focus view\'s is, and it and the pill take their page\'s own colour', () => {
  assert.match(rule(VIEW_CSS, 'body[data-agent]:not(.vscode-high-contrast) #mapBtn[aria-pressed="true"]') || '', /background:\s*color-mix\(in srgb, var\(--at-page-mark\) 25%, transparent\);/,
    'the map button lit in a wash of its page\'s colour, as the pill is');
  assert.match(rule(VIEW_CSS, '#mapBtn[aria-pressed="true"]') || '', /background:\s*var\(--vscode-inputOption-activeBackground/,
    'and in a high contrast theme in the theme\'s colour of an option that is on');
  assert.match(rule(VIEW_CSS, 'body[data-look="panel"] #mapBtn:not([aria-pressed="true"]) > .codicon') || '', /opacity:\s*0\.6;/,
    'on a Claude Code or OpenCode page its mark is dimmer until pressed, as Focus view\'s is');
  assert.match(rule(VIEW_CSS, 'body[data-look="codex"] #mapBtn:not([aria-pressed="true"])') || '', /opacity:\s*0\.6;/, 'on a Codex page the button is');
  const own = rule(VIEW_CSS, 'body[data-agent]:not(.vscode-high-contrast) #background.pill:not(.solo):has(> summary[aria-pressed="true"])') || '';
  assert.match(own, /background:\s*color-mix\(in srgb, var\(--at-page-mark\) 25%, transparent\);/, 'the pill in a wash of its page\'s colour, as the subagent filter is while it filters');
  assert.match(rule(VIEW_CSS, 'body[data-agent] #background.pill:not(.solo):has(> summary[aria-pressed="true"])') || '', /background:\s*var\(--vscode-inputOption-activeBackground/,
    'and in a high contrast theme in the theme\'s colour of an option that is on');
});
