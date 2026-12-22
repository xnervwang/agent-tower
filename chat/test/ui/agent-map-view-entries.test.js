// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The agent map view's way to the dependency graph and the two ways into the view (media/agent-map-view.js, its wiring
 * in media/chat.js, media/agent-map-view.css): the bar at the view's top has Dependencies beside List, which opens the
 * dependency graph on this conversation, and is not there while the window gives no links; the map button beside Focus
 * view and the pill under the message box are pressed while the view shows, both turned in setMapView, which the page
 * goes through when it is loaded again on the view too ('mapView', 'view'). The window step agent-map-view clicks them
 * on each agent's page and reads how they look.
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
    append(...nodes) { for (const n of nodes) { n.parentNode = this; this.children.push(n); } }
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
    get clientWidth() { return 800; }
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

test('the bar at the view\'s top has Dependencies beside List, worded in both languages, which opens the dependency graph', () => {
  const root = fakeRoot();
  const MV = loadView(root);
  for (const lang of ['en', 'zh']) {
    assert.ok(MV.WORDS[lang].graph && MV.WORDS[lang].graphTip, `${lang}: the button has its words and its hover`);
  }
  assert.equal(MV.WORDS.en.graph, 'Dependencies');
  assert.equal(MV.WORDS.zh.graph, '依赖图');
  const middle = new root.El('div');
  let asked = 0;
  const view = MV.create({ middle, pick() {}, answer() {}, back() {}, list() {}, graph: () => { asked++; } });
  const head = middle.children[0].children[0];
  assert.equal(head.className, 'mv-head');
  const names = head.children.map((n) => n.className);
  const at = names.indexOf('mv-graph');
  assert.ok(at > 0, `the bar has the button: ${names.join(' | ')}`);
  assert.equal(names[at - 1], 'mv-back mv-list', 'right after List');
  assert.equal(names[at + 1], 'mv-back', 'and before Back to conversation');
  const btn = head.children[at];
  assert.equal(btn.tagName, 'BUTTON');
  assert.equal(btn.type, 'button');
  assert.equal(btn.textContent, MV.WORDS.en.graph);
  assert.equal(btn.title, MV.WORDS.en.graphTip);
  view.update({ linksOff: false });
  assert.equal(btn.hidden, false, 'shown while the window gives the links, as it does with the dependency graph');
  btn.click();
  assert.equal(asked, 1, 'a click opens the dependency graph');
  view.update({ linksOff: true });
  assert.equal(btn.hidden, true, 'not there in a window that gives no links, which has no dependency graph to open');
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

test('both ways into the view are pressed while it shows, turned where the view is, so a page loaded again on the view has them pressed', () => {
  const body = setMapViewBody();
  assert.match(body, /mapBtn\.setAttribute\('aria-pressed', on \? 'true' : 'false'\)/, 'the map button');
  assert.match(body, /bgSum\.setAttribute\('aria-pressed', on \? 'true' : 'false'\)/, 'the pill');
  /* The pill is a summary, which says pressed only as a button. */
  assert.match(PAGE, /bgSum\.setAttribute\('role', 'button'\);\s*bgSum\.setAttribute\('aria-pressed', 'false'\);/, 'the pill is a button that is not pressed until the view shows');
  /* The two messages a page loaded again gets go through setMapView. */
  assert.match(PAGE, /m\.type === 'mapView'\) \{\s*setMapView\(m\.on === true, \{ tell: false \}\);/);
  assert.match(PAGE, /if \(typeof m\.map === 'boolean' && m\.map !== mapOn\) setMapView\(m\.map, \{ tell: false \}\);/);
});

/* The declarations of the top-level rule whose selector list is `sel`, or null. */
function rule(css, sel) {
  const q = sel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const m = new RegExp(`(?:^|\\n)${q} \\{\\n([^}]*)\\}`).exec(css);
  return m ? m[1] : null;
}

test('pressed, the map button looks as Focus view\'s does pressed, and the pill takes its page\'s own colour', () => {
  assert.match(rule(VIEW_CSS, '#mapBtn[aria-pressed="true"]') || '', /background:\s*var\(--pill\);/, 'the map button lit in the grey of Focus view\'s pressed');
  assert.match(rule(VIEW_CSS, 'body[data-look="panel"] #mapBtn:not([aria-pressed="true"]) > .codicon') || '', /opacity:\s*0\.6;/,
    'on a Claude Code or OpenCode page its mark is dimmer until pressed, as Focus view\'s is');
  assert.match(rule(VIEW_CSS, 'body[data-look="codex"] #mapBtn:not([aria-pressed="true"])') || '', /opacity:\s*0\.6;/, 'on a Codex page the button is');
  const own = rule(VIEW_CSS, 'body[data-agent]:not(.vscode-high-contrast) #background.pill:has(> summary[aria-pressed="true"])') || '';
  assert.match(own, /background:\s*color-mix\(in srgb, var\(--at-page-mark\) 25%, transparent\);/, 'the pill in a wash of its page\'s colour, as the subagent filter is while it filters');
  assert.match(rule(VIEW_CSS, 'body[data-agent] #background.pill:has(> summary[aria-pressed="true"])') || '', /background:\s*var\(--vscode-inputOption-activeBackground/,
    'and in a high contrast theme in the theme\'s colour of an option that is on');
});
