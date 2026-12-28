// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The agent map view's own buttons, its way to the dependency graph and the way into the view
 * (media/agent-map-view.js, its wiring in media/chat.js, media/agent-map-view.css): the view's buttons are a column over
 * the picture's right end where the conversation's rail stands, at the left of the scroll bar: Back to conversation, the switch
 * between the picture and the tables, and Dependencies, which
 * opens the dependency graph on this conversation and is not there while the window gives no links; the bar at the top
 * keeps the title and Show ended. The page's tool bar has no button of its own for the view: the pill under the message
 * box turns it on and off and is pressed while it shows, turned in setMapView, which the page goes through when it is
 * loaded again on the view too ('mapView', 'view'). The window step agent-map-view clicks it on each agent's page and
 * reads where the view's buttons stand and how the pill looks.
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

test('the column stands over the picture\'s right end where the conversation\'s rail stands, the canvas and the tables running to the view\'s edge and keeping its room', () => {
  const MV = loadView(fakeRoot());
  const view = rule(VIEW_CSS, '#mapView') || '';
  assert.match(view, /display: grid;\n\s*grid-template-columns: minmax\(0, 1fr\);\n\s*grid-template-rows: auto auto auto minmax\(0, 1fr\) auto;/,
    'a grid of one column: the bar, the line of the requests, the line of no links, the picture, the legend');
  assert.match(rule(VIEW_CSS, '#mapView .mv-body') || '', /display: contents;/, 'the canvas and the tables are the grid\'s own');
  assert.match(rule(VIEW_CSS, '#mapView .mv-head') || '', /grid-column: 1 \/ -1;\n\s*grid-row: 1;/, 'the bar across the view');
  for (const [sel, row] of [['.mv-asks', 2], ['.mv-note', 3], ['.mv-canvas', 4], ['.mv-tables', 4], ['.mv-legend', 5]]) {
    assert.match(rule(VIEW_CSS, `#mapView ${sel}`) || '', new RegExp(`grid-column: 1;\\n\\s*grid-row: ${row};`), `${sel} in row ${row}`);
  }
  const col = rule(VIEW_CSS, '#mapView .mv-side') || '';
  assert.match(col, /position: absolute;/, 'the column out of the grid, over the picture');
  assert.match(col, /top: var\(--mv-side-mid, 50%\);/, 'its middle at the rail\'s, which the script measures, or halfway down the view');
  assert.match(col, /right: var\(--sb, 0px\);/, 'at the left of the scroll bar, as the rail stands at the left of the log\'s');
  assert.match(col, /transform: translateY\(-50%\);/, 'its middle on that line');
  assert.match(col, /flex-direction: column;[\s\S]*justify-content: center;/, 'its buttons one over the other');
  assert.doesNotMatch(col, /padding|width:/, 'as wide as its buttons, nothing that would take it off the rail\'s place');
  assert.match(rule(VIEW_CSS, '#mapView.mv-side-right :is(.mv-canvas, .mv-tables)') || '', /scrollbar-gutter: stable;/,
    'the canvas and the tables keep their scroll bar\'s room down the view\'s edge, as the log does, whether or not it shows');
  /* Their bar is as wide as the log's, so that the column, as far from the edge as the log's bar is wide (--sb), stands
     right at its left. */
  const LOG_CSS = bare(read('media', 'chat-log.css'));
  const logBar = /width: (\d+px);/.exec(rule(LOG_CSS, '#log::-webkit-scrollbar') || '');
  assert.ok(logBar, 'the log draws its own bar');
  assert.match(rule(VIEW_CSS, '#mapView :is(.mv-canvas, .mv-tables)') || '', /scrollbar-color: auto;/, 'the page\'s standard scrollbar-color does not draw the browser\'s bar over theirs');
  assert.match(rule(VIEW_CSS, '#mapView :is(.mv-canvas, .mv-tables)::-webkit-scrollbar') || '', new RegExp(`width: ${logBar[1]};\\n\\s*height: ${logBar[1]};`),
    `the canvas's and the tables' bar is the log's ${logBar[1]}`);
  assert.equal(rule(VIEW_CSS, '#mapView :is(.mv-canvas, .mv-tables)::-webkit-scrollbar-button'), rule(LOG_CSS, '#log::-webkit-scrollbar-button'), 'with no arrows, as the log\'s');
  assert.equal(rule(VIEW_CSS, '#mapView :is(.mv-canvas, .mv-tables)::-webkit-scrollbar-thumb'), rule(LOG_CSS, '#log::-webkit-scrollbar-thumb'), 'and its slider');
  assert.match(rule(VIEW_CSS, '#mapView.mv-side-right:not(.mv-side-over) .mv-canvas') || '', new RegExp(`padding-right: ${MV.SIDE_ROOM}px;`), `the canvas keeps SIDE_ROOM (${MV.SIDE_ROOM}px) at its right for the column`);
  assert.match(rule(VIEW_CSS, '#mapView.mv-side-over .mv-side-btn,\n#mapView.mv-side-over .mv-mode') || '', /background: var\(--page-bg, var\(--vscode-editor-background\)\);/,
    'over the picture, the buttons and the switch\'s frame are on the page\'s ground');
  assert.match(rule(VIEW_CSS, '#mapView.mv-side-over .mv-side-btn:hover') || '', /linear-gradient\(var\(--vscode-toolbar-hoverBackground[^;]*var\(--page-bg, var\(--vscode-editor-background\)\);/,
    'and a hovered one has the hover\'s wash on that ground');
  assert.match(rule(VIEW_CSS, '#mapView.mv-side-right .mv-tables') || '', new RegExp(`padding-right: calc\\(12px \\+ ${MV.SIDE_ROOM}px\\);`), 'and the tables, past their own 12px');
  assert.match(rule(VIEW_CSS, '#mapView.mv-side-right :is(.mv-asks, .mv-note, .mv-legend)') || '', new RegExp(`margin-right: calc\\(var\\(--sb, 0px\\) \\+ ${MV.SIDE_ROOM}px\\);`),
    'the line of the requests, the line of no links and the legend stop short of the column');
  assert.match(rule(VIEW_CSS, '#mapView .mv-side-btn') || '', /width: 32px;\n\s*height: 32px;[\s\S]*color: var\(--at-page-mark, var\(--vscode-foreground\)\);/,
    'medium buttons, their marks in the page\'s own colour');
  assert.match(rule(VIEW_CSS, '#mapView .mv-canvas') || '', /min-width: 0;\n\s*min-height: 0;\n\s*overflow: auto;/, 'the canvas takes what the other rows leave, and scrolls');
  assert.match(rule(VIEW_CSS, '#mapView .mv-side.mv-side-up') || '', /position: static;\n\s*transform: none;\n\s*flex-direction: row;[\s\S]*margin-left: auto;/, 'up in the bar, in a row at its right end');
  assert.match(rule(VIEW_CSS, '#mapView .mv-side-up .mv-side-btn') || '', /width: 26px;\n\s*height: 26px;/, 'as the page\'s smaller buttons');
  assert.match(rule(VIEW_CSS, '#mapView .mv-head') || '', /flex-wrap: wrap;/, 'the bar takes them onto a line of their own where they do not fit');
});

test('the column\'s middle is the rail\'s, read on the rail from the view\'s top, kept 4px clear of the bar at the top and of the view\'s foot, halfway down the room under that bar where the page shows no rail, and none is set where the buttons are up in the bar', () => {
  const root = fakeRoot();
  const box = (top, height) => ({ top, height, bottom: top + height, left: 0, right: 0, width: 0 });
  let railShown = true, railTop = 300, railBy = false;
  const rail = { getClientRects: () => (railShown ? [1] : []), getBoundingClientRect: () => box(railTop, 166), classList: { contains: (c) => c === 'rail-by' && railBy } };
  root.document.getElementById = (id) => (id === 'rail' ? rail : null);
  /* The view from 40 to 640, its bar at the top 30px high, the column 140px high. */
  root.El.prototype.getBoundingClientRect = function () { return this.classList.contains('mv-head') ? box(40, 30) : this.classList.contains('mv-side') ? box(0, 140) : box(40, 600); };
  const props = (el) => { el.style.setProperty = (k, v) => { el.style[k] = v; }; el.style.getPropertyValue = (k) => el.style[k] || ''; el.style.removeProperty = (k) => { delete el.style[k]; }; };
  const MV = loadView(root);
  assert.equal(MV.SIDE_EDGE, 4);
  const middle = new root.El('div');
  const view = MV.create({ middle, pick() {}, answer() {}, back() {}, graph() {} });
  const el = middle.children[0];
  const [head, , , body] = el.children;
  const side = [...head.children, ...body.children].find((n) => /\bmv-side\b/.test(n.className));
  props(side);
  el.width = MV.SIDE_MIN;
  const at = () => { view.show(false); view.show(true); return side.style['--mv-side-mid']; };
  assert.equal(at(), '343px', 'the rail\'s middle, 300 + 166 / 2, from the view\'s top at 40');
  assert.match(el.className, /\bmv-side-right\b/, 'the view keeps the column\'s room');
  assert.doesNotMatch(el.className, /\bmv-side-over\b/, 'the canvas keeping it too, in a view SIDE_MIN wide');
  railTop = 50;
  assert.equal(at(), '104px', 'a rail higher than the column can stand: 4px under the bar, 30 + 4 + 140 / 2');
  railTop = 600;
  assert.equal(at(), '526px', 'a rail lower than the column can stand: 4px over the view\'s foot, 600 - 4 - 140 / 2');
  railTop = 300;
  railBy = true;
  assert.equal(at(), '315px', 'a rail hidden for want of room over a request: halfway down the room under the bar, (30 + 600) / 2');
  railBy = false;
  railShown = false;
  assert.equal(at(), '315px', 'a page with no rail: halfway down the room under the bar');
  railShown = true;
  /* Narrower than SIDE_MIN, the column stays at the rail's place wherever the page draws its rail at rest. */
  el.width = MV.SIDE_MIN - 60;
  root.document.body.dataset.look = 'panel';
  let narrowPage = false;
  root.RailPeek = { RAIL_NARROW: '(max-width: 400px)' };
  root.matchMedia = (q) => ({ matches: q === '(max-width: 400px)' && narrowPage });
  assert.equal(at(), '343px', 'a page 420px wide draws its rail at rest: the column at its middle');
  assert.match(el.className, /\bmv-side-right\b/, 'with the column\'s room kept in the tables');
  assert.match(el.className, /\bmv-side-over\b/, 'and none in the canvas: the column over the picture\'s right edge');
  assert.ok(body.children.includes(side), 'over the canvas, not in the bar at the top');
  narrowPage = true;
  assert.equal(at(), undefined, 'a page of the panel\'s look 400px wide or narrower draws its rail only in use: up in the bar, no middle of its own');
  assert.doesNotMatch(el.className, /\bmv-side-right\b/, 'and the canvas has the view\'s whole width');
  assert.doesNotMatch(el.className, /\bmv-side-over\b/, 'with no column over it');
  assert.ok(head.children.includes(side), 'in the bar at the top');
  root.document.body.dataset.look = 'codex';
  assert.equal(at(), '343px', 'a Codex page draws its rail at rest at that width too: the column at its middle');
  railBy = true;
  assert.equal(at(), undefined, 'its rail hidden for want of room over a request: up in the bar');
  railBy = false;
  railShown = false;
  assert.equal(at(), undefined, 'a page with no rail: up in the bar');
});

test('in a view narrower than SIDE_MIN the buttons go to the right end of the bar at the top, and back over the canvas in a wider one', () => {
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
  assert.equal(side().parentNode, body, 'as wide as SIDE_MIN: over the canvas');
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

test('the page\'s tool bar has no agent map button: the pill under the box and /tasks are the ways to the map, as on the Claude Code panel', () => {
  assert.doesNotMatch(PAGE, /mapBtn/, 'chat.js draws no map button and turns none');
  assert.doesNotMatch(VIEW_CSS, /#mapBtn/, 'agent-map-view.css places and lights none');
  assert.doesNotMatch(chatText.style(), /#mapBtn/, 'nor does any of the page\'s style sheets');
  const fit = read('media', 'composer-fit.js');
  assert.match(fit, /const OWN = Object\.freeze\(\['historyBtn', 'infoBtn', 'focusBtn', 'sound'\]\);/, 'the row\'s own buttons, which go up as it runs out of room, have none');
  assert.doesNotMatch(fit, /mapBtn/, 'nor does the menu of the buttons with no room in the row');
  /* The pill turns the view on and off, the view's Back to conversation and Esc show the conversation again, and
     /tasks opens the map's dialog. */
  assert.match(PAGE, /bgSum\.addEventListener\('click', \(e\) => \{\s*if \(!MV\) return;\s*e\.preventDefault\(\);\s*setMapView\(!mapOn\);/, 'the pill');
  assert.match(PAGE, /back: \(\) => setMapView\(false\),/, 'Back to conversation');
  assert.match(PAGE, /openTasks: \(\) => openAfterPick\(openMap\),/, '/tasks');
});

test('the view\'s Graph cell and Dependencies have marks of their own', () => {
  const cell = /modeCell\('mv-mode-graph', '([^']+)'\)/.exec(VIEW_SRC);
  const deps = /sideBtn\('mv-graph', '([^']+)'\)/.exec(VIEW_SRC);
  assert.ok(cell && deps, 'agent-map-view.js draws the Graph cell and Dependencies');
  assert.notStrictEqual(cell[1], deps[1], 'the Graph cell and Dependencies');
});

test('the pill is pressed while the view shows, turned where the view is, so a page loaded again on the view has it pressed', () => {
  const body = setMapViewBody();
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

test('pressed, the pill takes its page\'s own colour', () => {
  const own = rule(VIEW_CSS, 'body[data-agent]:not(.vscode-high-contrast) #background.pill:not(.solo):has(> summary[aria-pressed="true"])') || '';
  assert.match(own, /background:\s*color-mix\(in srgb, var\(--at-page-mark\) 25%, transparent\);/, 'the pill in a wash of its page\'s colour, as the subagent filter is while it filters');
  assert.match(rule(VIEW_CSS, 'body[data-agent] #background.pill:not(.solo):has(> summary[aria-pressed="true"])') || '', /background:\s*var\(--vscode-inputOption-activeBackground/,
    'and in a high contrast theme in the theme\'s colour of an option that is on');
});
