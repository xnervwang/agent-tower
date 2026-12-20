// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A reply's Mermaid block drawn as its diagram (media/mermaid-view.js), as the Claude Code panel draws one: the logic
 * that needs no page; the block on a stand-in page with a stand-in mermaid (waiting, the picture, Show source, Open
 * diagram in editor, a diagram that cannot be drawn, mermaid that did not load, a flowchart drawn top to bottom to fit
 * a narrow panel); chat.js's call; the panel's page, which names mermaid's build, and the diagram's tab it opens
 * (src/host/diagram-tab.js); and how the build is packed and licensed.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const vm = require('vm');
const MV = require('../../media/mermaid-view.js');
const tab = require('../../src/host/diagram-tab');
const { ChatPanel } = require('../../src/ui/chat-panel');
const { createFakeVscode, createFakePanel, Uri } = require('./fake-vscode');
const { createFakeConversation } = require('./fake-conversation');

const ROOT = path.join(__dirname, '..', '..');
const TOP = path.join(ROOT, '..');
const SOURCE = fs.readFileSync(path.join(ROOT, 'media', 'mermaid-view.js'), 'utf8');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');
const CSS = fs.readFileSync(path.join(ROOT, 'media', 'mermaid-view.css'), 'utf8');
const BUILD = path.join(TOP, 'node_modules', '@mermaid-js', 'tiny', 'dist', 'mermaid.tiny.js');
const NO_MODULES = !fs.existsSync(BUILD) ? 'no node_modules' : false;
/* Lets every promise the page has started settle. */
const settle = async () => { for (let i = 0; i < 30; i++) await new Promise((r) => setImmediate(r)); };

/* ---------- the logic ---------- */

test('a block over 20000 characters or 500 lines is not drawn', () => {
  assert.equal(MV.tooLong('x'.repeat(20000)), false);
  assert.equal(MV.tooLong('x'.repeat(20001)), true);
  assert.equal(MV.tooLong(Array(500).fill('a').join('\n')), false);
  assert.equal(MV.tooLong(Array(501).fill('a').join('\n')), true);
});

test('the line naming the diagram is found past front matter, directives, comments and blank lines', () => {
  assert.equal(MV.kindOf('flowchart TD\n  A --> B'), 'flowchart');
  assert.equal(MV.kindOf('\n---\ntitle: Hi\n---\n%% a note\n%%{init: {"theme": "dark"}}%%\n\ngantt\n  title T'), 'gantt');
  assert.equal(MV.kindOf('%%{\n  init: {}\n}%%\nsequenceDiagram\n  A->>B: hi'), 'sequenceDiagram');
  assert.equal(MV.kindOf('---\nunclosed\nflowchart LR'), '', 'front matter that never closes');
  assert.equal(MV.kindOf('%% only a comment'), '');
});

test('a flowchart or graph drawn sideways is turned top to bottom, the rest of its code kept; other diagrams are not', () => {
  assert.equal(MV.turnedCode('flowchart LR\n  A --> B'), 'flowchart TB\n  A --> B');
  assert.equal(MV.turnedCode('graph RL;\n  A --> B'), 'graph TB;\n  A --> B');
  assert.equal(MV.turnedCode('---\ntitle: x\n---\n%%{init: {}}%%\nflowchart LR\nA-->B'), '---\ntitle: x\n---\n%%{init: {}}%%\nflowchart TB\nA-->B');
  for (const code of ['flowchart TD\nA-->B', 'flowchart TB\nA-->B', 'flowchart LRX\nA', 'sequenceDiagram\nA->>B: LR', 'stateDiagram-v2\ndirection LR']) {
    assert.equal(MV.turnedCode(code), null, code);
  }
});

test('colours are read from the CSS forms the theme gives, and laid over the background', () => {
  assert.deepEqual(MV.parseColor('#abc'), { r: 0xaa, g: 0xbb, b: 0xcc, a: 1 });
  assert.deepEqual(MV.parseColor('#11223380'), { r: 0x11, g: 0x22, b: 0x33, a: 0x80 / 255 });
  assert.deepEqual(MV.parseColor('rgba(10, 20, 30, 0.5)'), { r: 10, g: 20, b: 30, a: 0.5 });
  assert.deepEqual(MV.parseColor('rgb(10 20 30 / 25%)'), { r: 10, g: 20, b: 30, a: 0.25 });
  for (const bad of ['', 'red', '#12', 'hsl(0 0% 0%)', 'var(--x)']) assert.equal(MV.parseColor(bad), null, bad);
  const white = MV.parseColor('#ffffff');
  const black = MV.parseColor('#000000');
  assert.equal(MV.blend(white, black, 0.5), '#808080');
  assert.equal(MV.blend(MV.parseColor('rgba(255, 255, 255, 0.5)'), black), '#808080', 'its own alpha counts');
});

test('the diagram takes the block\'s colours: lines at 60% of the text, shapes at 9%, slices at 30% of the chart colours; full lines and no fill in high contrast', () => {
  const dark = MV.lookOf({ ground: 'rgb(0, 0, 0)', page: 'rgb(0, 0, 0)', text: 'rgb(255, 255, 255)', series: ['#ff0000'], font: 'Fake Sans', size: 13, dark: true });
  assert.equal(dark.vars.background, '#000000');
  assert.equal(dark.vars.primaryTextColor, '#ffffff');
  assert.equal(dark.vars.lineColor, '#999999');
  assert.equal(dark.vars.primaryColor, '#171717');
  assert.equal(dark.vars.pie1, '#4d0000');
  assert.equal(dark.vars.git0, '#ff0000');
  assert.deepEqual([dark.vars.fontFamily, dark.vars.fontSize, dark.vars.darkMode, dark.dark], ['Fake Sans', '13px', true, true]);
  assert.equal(dark.vars.dropShadow, 'none', 'no shadow under the shapes');
  const hc = MV.lookOf({ ground: '#000000', text: '#ffffff', dark: true, contrast: true });
  assert.deepEqual([hc.vars.lineColor, hc.vars.primaryColor], ['#ffffff', '#000000']);
  const clear = MV.lookOf({ ground: 'rgba(0, 0, 0, 0)', page: '#202020', text: '#ffffff' });
  assert.equal(clear.vars.background, '#202020', 'a fill that lets the page through takes the page\'s colour');
  assert.notEqual(MV.lookOf({ ground: '#000000', text: '#eeeeee' }).key, MV.lookOf({ ground: '#000000', text: '#ffffff' }).key, 'another look is another key');
});

test('a picture is as big as its viewBox, else its pixel width and height; a percentage is no size', () => {
  assert.deepEqual(MV.naturalSize('0 0 120.2 80', '100%', null), { width: 121, height: 80 });
  assert.deepEqual(MV.naturalSize(null, '300', '150px'), { width: 300, height: 150 });
  assert.equal(MV.naturalSize(null, '100%', '200'), null);
  assert.equal(MV.naturalSize('0 0 0 10', null, null), null);
});

test('a wide picture is drawn down to 70% of its width, then scrolls; the panel\'s width decides when a flowchart is turned', () => {
  assert.equal(MV.shownWidth(300, 500), 300);
  assert.equal(MV.shownWidth(600, 500), 500);
  assert.equal(MV.shownWidth(1000, 500), 700, 'not below 70%');
  assert.equal(MV.shownWidth(1000, 0), 1000, 'a block not laid out yet');
  const wide = { width: 900, height: 100 };
  assert.deepEqual(MV.choose(wide, null, 376, 800), { show: 'first', draw: true }, 'narrow and too wide: draw it top to bottom');
  assert.deepEqual(MV.choose(wide, { width: 200, height: 500 }, 376, 800), { show: 'turned', draw: false });
  assert.deepEqual(MV.choose(wide, { width: 600, height: 500 }, 376, 800), { show: 'first', draw: false }, 'turned, it does not fit either');
  assert.deepEqual(MV.choose(wide, MV.UNDRAWABLE, 376, 800), { show: 'first', draw: false });
  assert.deepEqual(MV.choose(wide, undefined, 376, 800), { show: 'first', draw: false }, 'not a flowchart drawn sideways');
  assert.deepEqual(MV.choose(wide, null, 1200, 800), { show: 'first', draw: false }, 'a wide panel');
  assert.deepEqual(MV.choose(wide, null, 376, 300), { show: 'first', draw: false }, 'a short window');
  assert.deepEqual(MV.choose({ width: 3001, height: 100 }, null, 376, 800), { show: 'first', draw: false }, 'too wide to turn');
  assert.deepEqual(MV.choose({ width: 900, height: 600 }, null, 376, 800), { show: 'first', draw: false }, 'too tall to fit turned');
});

test('charts that fill the width are kept per width step; other diagrams whatever the width', () => {
  const look = MV.lookOf({});
  assert.equal(MV.keyOf('flowchart TD\nA', look, 300), MV.keyOf('flowchart TD\nA', look, 700));
  assert.notEqual(MV.keyOf('gantt\ntitle T', look, 300), MV.keyOf('gantt\ntitle T', look, 700));
  assert.equal(MV.keyOf('pie\n"a": 1', look, 700), MV.keyOf('pie\n"a": 1', look, 710));
  assert.equal(MV.layoutWidth(100), 240);
  assert.equal(MV.layoutWidth(5000), 720);
  assert.equal(MV.layoutWidth(0), 720);
});

test('an SVG becomes a data: address that keeps its text', () => {
  const svg = '<svg a="1"><text>50% #1 <b>\n\t"x"</b></text></svg>';
  const url = MV.dataUrl(svg);
  assert.ok(url.startsWith('data:image/svg+xml;charset=utf-8,'));
  assert.doesNotMatch(url.slice(url.indexOf(',') + 1), /[#<>"\n\t]|%(?![0-9A-F]{2})/);
  assert.equal(decodeURIComponent(url.slice(url.indexOf(',') + 1)), svg);
});

test('the words are the Claude Code panel\'s, and a tab is named after the kind of diagram', () => {
  assert.deepEqual({ ...MV.WORDS }, {
    waiting: 'Drawing diagram…', undrawable: 'This diagram couldn’t be drawn. Showing its source.', turned: 'Drawn top to bottom to fit the panel',
    showSource: 'Show source', showDiagram: 'Show diagram', open: 'Open diagram in editor',
  });
  assert.equal(MV.nameOf('flowchart-v2'), 'Flowchart');
  assert.equal(MV.nameOf('sequence'), 'Sequence diagram');
  assert.equal(MV.nameOf('no-such-kind'), 'Diagram');
});

/* ---------- a stand-in page ---------- */

class FakeStyle {
  constructor() { this.props = {}; }
  setProperty(k, v) { this.props[k] = String(v); }
  removeProperty(k) { delete this.props[k]; }
  get width() { return this.props.width || ''; }
  set width(v) { this.props.width = String(v); }
}
class FakeEl {
  constructor(doc, tag) {
    Object.assign(this, { ownerDocument: doc, tagName: String(tag).toUpperCase(), children: [], parentNode: null, attrs: {}, dataset: {},
      hidden: false, listeners: {}, style: new FakeStyle(), text: '' });
    this.classList = {
      add: (c) => { const s = new Set(this.className.split(/\s+/).filter(Boolean)); s.add(c); this.className = [...s].join(' '); },
      remove: (c) => { this.className = this.className.split(/\s+/).filter((x) => x && x !== c).join(' '); },
      contains: (c) => this.className.split(/\s+/).includes(c),
    };
  }
  get className() { return this.attrs.class || ''; }
  set className(v) { this.attrs.class = String(v); }
  get id() { return this.attrs.id || ''; }
  set id(v) { this.attrs.id = String(v); }
  get title() { return this.attrs.title || ''; }
  set title(v) { this.attrs.title = String(v); }
  setAttribute(k, v) { this.attrs[k] = String(v); }
  getAttribute(k) { return Object.prototype.hasOwnProperty.call(this.attrs, k) ? this.attrs[k] : null; }
  hasAttribute(k) { return Object.prototype.hasOwnProperty.call(this.attrs, k); }
  get textContent() { return this.text + this.children.map((c) => c.textContent).join(''); }
  set textContent(v) { this.children.forEach((c) => { c.parentNode = null; }); this.children = []; this.text = String(v); }
  get isConnected() { let e = this; while (e.parentNode) e = e.parentNode; return e === this.ownerDocument.documentElement; }
  get clientWidth() { return this.ownerDocument.widthOf(this); }
  append(...nodes) { for (const n of nodes) { if (n.parentNode) n.remove(); n.parentNode = this; this.children.push(n); } }
  appendChild(n) { this.append(n); return n; }
  before(n) { const p = this.parentNode; if (n.parentNode) n.remove(); n.parentNode = p; p.children.splice(p.children.indexOf(this), 0, n); }
  remove() { const p = this.parentNode; if (p) { p.children.splice(p.children.indexOf(this), 1); this.parentNode = null; } }
  replaceChildren(...nodes) { this.textContent = ''; this.append(...nodes); }
  addEventListener(type, fn) { (this.listeners[type] = this.listeners[type] || []).push(fn); }
  click() { for (const fn of this.listeners.click || []) fn({ target: this }); }
  all() { return this.children.flatMap((c) => [c, ...c.all()]); }
  byClass(c) { return this.all().find((e) => e.classList.contains(c)) || null; }
}
/* A <template>: its content holds the SVG its markup starts with (attributes, and the rest as text). */
class FakeTemplate extends FakeEl {
  set innerHTML(html) {
    const m = /^<svg([^>]*)>([\s\S]*)<\/svg>$/.exec(String(html).trim());
    const svg = m ? new FakeEl(this.ownerDocument, 'svg') : null;
    if (svg) {
      for (const a of m[1].matchAll(/([\w:-]+)="([^"]*)"/g)) svg.attrs[a[1]] = a[2];
      for (const p of (svg.attrs.style || '').split(';')) { const [k, v] = p.split(':'); if (k && k.trim()) svg.style.setProperty(k.trim(), (v || '').trim()); }
      delete svg.attrs.style;
      svg.inner = m[2];
    }
    this.content = { querySelector: (sel) => (sel === 'svg' ? svg : null) };
  }
}
class FakeSerializer {
  serializeToString(el) {
    const style = Object.entries(el.style.props).map(([k, v]) => `${k}: ${v};`).join(' ');
    const attrs = { ...el.attrs, ...(style ? { style } : {}) };
    return `<svg${Object.entries(attrs).map(([k, v]) => ` ${k}="${v}"`).join('')}>${el.inner || ''}</svg>`;
  }
}

/* A stand-in mermaid: a diagram is 120 by 80; one drawn left to right 900 by 100 and its top-to-bottom one 200 by 500;
   code with "bad" does not parse. It records what it was given. */
function fakeMermaid() {
  const m = { inits: [], rendered: [] };
  m.initialize = (cfg) => { m.inits.push(cfg); };
  m.parse = async (code) => (/bad/.test(code) ? false : { diagramType: 'flowchart-v2' });
  m.render = async (id, code, place) => {
    m.rendered.push({ id, code, place });
    const [w, h] = /\bLR\b/.test(code) ? [900, 100] : /\bTB\b/.test(code) ? [200, 500] : [120, 80];
    return { svg: `<svg id="${id}" width="100%" xmlns="http://www.w3.org/2000/svg" style="max-width: ${w}px;" viewBox="0 0 ${w} ${h}"><g></g></svg>` };
  };
  return m;
}

/* The page with mermaid-view.js loaded from a tag that names `library`, blocks `width` pixels wide and a window
   `height` high. block(code) makes a code block as chat.js draws one, on the page. */
function page({ library = 'https://fake.webview/ext/node_modules/@mermaid-js/tiny/dist/mermaid.tiny.js', width = 800, height = 900 } = {}) {
  const doc = {};
  const make = (tag) => (tag === 'template' ? new FakeTemplate(doc, tag) : new FakeEl(doc, tag));
  Object.assign(doc, { createElement: make, widths: new Map() });
  doc.documentElement = make('html');
  doc.head = make('head');
  doc.body = make('body');
  doc.documentElement.append(doc.head, doc.body);
  doc.body.classList.add('vscode-dark');
  doc.getElementById = (id) => doc.documentElement.all().find((e) => e.id === id) || null;
  doc.widthOf = (el) => (el.classList.contains('code') || el.classList.contains('diagram-picture') ? width : 0);
  doc.currentScript = make('script');
  if (library) doc.currentScript.dataset.library = library;
  const cs = { backgroundColor: 'rgb(30, 30, 30)', color: 'rgb(204, 204, 204)', fontFamily: 'Fake Sans', fontSize: '13px', paddingLeft: '12px', paddingRight: '12px',
    getPropertyValue: (n) => ({ '--vscode-charts-blue': '#3794ff' })[n] || '' };
  const win = vm.createContext({ document: doc, XMLSerializer: FakeSerializer, setTimeout, clearTimeout, innerHeight: height, getComputedStyle: () => cs });
  win.self = win;
  vm.runInContext(SOURCE, win, { filename: 'mermaid-view.js' });
  doc.currentScript = null;
  const posted = [];
  const block = (code) => {
    const box = make('div');
    box.className = 'code';
    const pre = make('pre');
    const c = make('code');
    c.className = 'language-mermaid';
    c.textContent = `${code}\n`;
    pre.append(c);
    const copy = make('button');
    copy.className = 'copy';
    box.append(pre, copy);
    doc.body.append(box);
    return box;
  };
  const grown = [];
  const deco = (box) => win.ChatMermaid.decorate(box, { icon: (n) => Object.assign(make('i'), { className: `codicon codicon-${n}` }), post: (m) => posted.push(m), grew: () => grown.push(box.dataset.diagram) });
  const scripts = () => doc.head.children.filter((e) => e.tagName === 'SCRIPT');
  return { win, doc, block, deco, posted, scripts, grown };
}
const imgOf = (box) => box.byClass('diagram-picture').children.find((e) => e.tagName === 'IMG') || null;
const svgOf = (img) => decodeURIComponent(img.src.slice(img.src.indexOf(',') + 1));

test('a Mermaid block waits with "Drawing diagram…", loads mermaid once from the page\'s address, then shows its picture as an image of its SVG; the code stays for the copy button', async () => {
  const p = page();
  const box = p.block('flowchart TD\n  A --> B');
  assert.equal(p.deco(box), true);
  assert.equal(box.dataset.diagram, 'waiting');
  assert.equal(box.byClass('diagram-picture').textContent, 'Drawing diagram…');
  assert.equal(box.byClass('diagram-open').getAttribute('aria-disabled'), 'true');
  await settle();
  const tags = p.scripts();
  assert.equal(tags.length, 1, 'one script tag for mermaid');
  assert.equal(tags[0].src, 'https://fake.webview/ext/node_modules/@mermaid-js/tiny/dist/mermaid.tiny.js');
  const mermaid = fakeMermaid();
  p.win.mermaid = mermaid;
  tags[0].onload();
  await settle();
  assert.equal(box.dataset.diagram, 'picture');
  const img = imgOf(box);
  assert.ok(img, 'an image');
  assert.ok(img.src.startsWith('data:image/svg+xml;charset=utf-8,'));
  const svg = svgOf(img);
  assert.match(svg, / width="120"/);
  assert.match(svg, / height="80"/);
  assert.doesNotMatch(svg, /max-width/, 'drawn at its size, not stretched to the block');
  assert.deepEqual([img.alt, img.width, img.height], ['Flowchart', 120, 80]);
  assert.equal(box.children.find((e) => e.tagName === 'PRE').textContent, 'flowchart TD\n  A --> B\n', 'the code is still there');
  assert.ok(box.byClass('copy'), 'and the copy button');
  assert.equal(box.byClass('diagram-toggle').textContent, 'Show source');
  assert.equal(box.byClass('diagram-open').title, 'Open diagram in editor');
  assert.equal(box.byClass('diagram-open').getAttribute('aria-disabled'), 'false');
  assert.ok(box.byClass('codicon-screen-full'));
  assert.equal(box.byClass('diagram-note').hidden, true);
  assert.deepEqual([...new Set(p.grown)], ['waiting', 'picture'], 'the page is told each time the block may have changed its height');
  assert.equal(mermaid.inits.length, 1);
  const cfg = mermaid.inits[0];
  assert.deepEqual([cfg.startOnLoad, cfg.securityLevel, cfg.theme, cfg.darkMode], [false, 'strict', 'base', true]);
  assert.deepEqual([cfg.themeVariables.background, cfg.themeVariables.primaryTextColor, cfg.themeVariables.fontFamily], ['#1e1e1e', '#cccccc', 'Fake Sans']);
  assert.equal(cfg.themeVariables.pie1, MV.blend(MV.parseColor('#3794ff'), MV.parseColor('#1e1e1e'), 0.3), 'the theme\'s chart colours');
  assert.equal(mermaid.rendered[0].code, 'flowchart TD\n  A --> B');
  assert.equal(mermaid.rendered[0].place.id, 'diagramStage', 'laid out in the hidden stage');
  assert.equal(mermaid.rendered[0].place.children.length, 0, 'which is emptied after');
});

test('the same block drawn again shows its picture at once, drawn once; Show source and Show diagram switch it and it stays switched', async () => {
  const p = page();
  const mermaid = fakeMermaid();
  p.win.mermaid = mermaid;
  const one = p.block('flowchart TD\nA-->B');
  p.deco(one);
  await settle();
  assert.equal(one.dataset.diagram, 'picture');
  one.byClass('diagram-toggle').click();
  assert.equal(one.dataset.diagram, 'source');
  assert.equal(one.byClass('diagram-toggle').textContent, 'Show diagram');
  assert.equal(one.byClass('diagram-open').getAttribute('aria-disabled'), 'false', 'the picture can still be opened');
  one.remove();
  const two = p.block('flowchart TD\nA-->B');
  p.deco(two);
  assert.equal(two.dataset.diagram, 'source', 'a reply drawn again keeps the block on its source');
  two.byClass('diagram-toggle').click();
  assert.equal(two.dataset.diagram, 'picture', 'at once, from the kept picture');
  assert.ok(imgOf(two));
  assert.equal(mermaid.rendered.length, 1, 'drawn once');
  assert.equal(p.deco(two), false, 'a block is decorated once');
});

test('Open diagram in editor sends the picture to the extension, and nothing while it is drawn', async () => {
  const p = page();
  const box = p.block('flowchart TD\nA-->B');
  p.deco(box);
  box.byClass('diagram-open').click();
  assert.deepEqual(p.posted, [], 'nothing to open yet');
  p.win.mermaid = fakeMermaid();
  await settle();
  assert.equal(p.scripts().length, 0, 'mermaid already on the page is not loaded again');
  box.byClass('diagram-open').click();
  assert.equal(p.posted.length, 1);
  const m = p.posted[0];
  assert.deepEqual([m.type, m.name, m.width, m.height], ['openDiagram', 'Flowchart', 120, 80]);
  assert.equal(m.svg, svgOf(imgOf(box)));
});

test('a block mermaid cannot read, and one too long to draw, show their code under "This diagram couldn’t be drawn. Showing its source." without the tools', async () => {
  const p = page();
  p.win.mermaid = fakeMermaid();
  const bad = p.block('flowchart TD\nbad ->');
  p.deco(bad);
  await settle();
  assert.equal(bad.dataset.diagram, 'source');
  assert.equal(bad.byClass('diagram-note').textContent, 'This diagram couldn’t be drawn. Showing its source.');
  assert.equal(bad.byClass('diagram-note').hidden, false);
  assert.equal(bad.byClass('diagram-tools').hidden, true);
  const long = p.block(`flowchart TD\n${Array(500).fill('A-->B').join('\n')}`);
  p.deco(long);
  assert.equal(long.dataset.diagram, 'source', 'at once');
  assert.equal(long.byClass('diagram-note').textContent, MV.WORDS.undrawable);
  assert.equal(p.win.mermaid.rendered.length, 0, 'neither was drawn');
});

test('while mermaid does not load, blocks show their code with the note, and it is not asked for again at once', async () => {
  const p = page();
  const box = p.block('flowchart TD\nA-->B');
  p.deco(box);
  await settle();
  p.scripts()[0].onerror();
  await settle();
  assert.equal(box.dataset.diagram, 'source');
  assert.equal(box.byClass('diagram-note').textContent, MV.WORDS.undrawable);
  assert.equal(p.scripts().length, 0, 'the failed tag is taken away');
  const next = p.block('sequenceDiagram\nA->>B: hi');
  p.deco(next);
  await settle();
  assert.equal(next.dataset.diagram, 'source');
  assert.equal(p.scripts().length, 0, 'no new tag');
});

test('in a narrow panel a flowchart drawn left to right that does not fit is drawn top to bottom, with a note; in a wide one it is not', async () => {
  const narrow = page({ width: 400 });
  narrow.win.mermaid = fakeMermaid();
  const box = narrow.block('flowchart LR\nA-->B-->C');
  narrow.deco(box);
  await settle();
  assert.deepEqual(narrow.win.mermaid.rendered.map((r) => r.code), ['flowchart LR\nA-->B-->C', 'flowchart TB\nA-->B-->C']);
  assert.equal(box.dataset.diagram, 'picture');
  assert.equal(imgOf(box).width, 200);
  assert.equal(box.byClass('diagram-note').textContent, 'Drawn top to bottom to fit the panel');
  assert.equal(box.byClass('diagram-note').hidden, false);
  const wide = page({ width: 1200 });
  wide.win.mermaid = fakeMermaid();
  const w = wide.block('flowchart LR\nA-->B-->C');
  wide.deco(w);
  await settle();
  assert.equal(wide.win.mermaid.rendered.length, 1);
  assert.equal(imgOf(w).width, 900);
  assert.equal(w.byClass('diagram-note').hidden, true);
});

test('a picture wider than its block is drawn smaller, down to 70% of its width', async () => {
  const p = page({ width: 300, height: 200 });
  p.win.mermaid = fakeMermaid();
  const box = p.block('flowchart LR\nA-->B');
  p.deco(box);
  await settle();
  assert.equal(imgOf(box).width, 630, 'a short window does not turn it; 70% of 900, and the block scrolls');
});

test('without an address for mermaid the page leaves Mermaid blocks as code', () => {
  const p = page({ library: '' });
  const box = p.block('flowchart TD\nA-->B');
  assert.equal(p.deco(box), false);
  assert.equal(box.dataset.diagram, undefined);
  assert.equal(box.children.length, 2);
});

/* ---------- chat.js, the panel, the tab ---------- */

test('chat.js hands each Mermaid code block it draws to the diagram, with its icons and a way to post', () => {
  const fn = PAGE.slice(PAGE.indexOf('function renderMarkdown('), PAGE.indexOf('function wrapTables('));
  assert.match(fn, /if \(closed && closed\[1\]\.toLowerCase\(\) === 'mermaid' && window\.ChatMermaid\) \{[\s\S]*?window\.ChatMermaid\.decorate\(wrap, \{ icon, post: \(m\) => api\.postMessage\(m\), grew: \(\) => scheduleEnd\(\) \}\);/,
    'a log scrolled to its end stays there as the block grows');
  /* A reply drawn again as it streams keeps the blocks of the diagrams it drew before, and its images, rather than
     making their pictures anew (drawnMedia). */
  assert.match(fn, /const drawn = drawnMedia\(target\);\n\s*target\.innerHTML = /, 'what the reply shows is noted before its text is drawn again');
  assert.match(fn, /const was = drawn\.diagram\(pre\.textContent\.replace\(\/\\n\$\/, ''\)\);\n\s*if \(was\) \{ wrap\.replaceWith\(was\); continue; \}\n\s*window\.ChatMermaid\.decorate/,
    'a diagram of the same code keeps its block, by the code the diagram reads (mermaid-view.js decorate)');
  assert.match(fn, /drawn\.images\(target\);/, 'and an image of the same source and words is put back');
  assert.ok(fn.indexOf('window.ChatMermaid.decorate') > fn.indexOf("el('span', 'code-lang', langName)"), 'after the block has its copy button and its language');
  assert.match(fn, /const closed = code && \/\(\?:\^\|\\s\)language-/, 'an open block, whose language is only on its <code>, is not drawn as a diagram yet');
  assert.match(PAGE, /function markdownHtml\(md, src, plainOpen\)[\s\S]*?tokens\[i\]\.info = ''/, 'a block still open has no language, so it is not drawn');
});

function setup(extensionRoot = ROOT) {
  const vscode = createFakeVscode();
  vscode.ViewColumn = { Active: -1, Beside: -2 };
  const opened = [];
  vscode.window.createWebviewPanel = (viewType, title, show, options) => {
    const p = { viewType, title, show, options, webview: { html: '' } };
    opened.push(p);
    return p;
  };
  const panel = createFakePanel();
  const conversation = createFakeConversation({ turns: [] });
  const chat = new ChatPanel({ vscode, panel, extensionUri: Uri.file(extensionRoot), conversation, listModels: async () => [], respond: () => {} });
  return { vscode, panel, chat, opened };
}

test('the page loads mermaid-view.js before chat.js, naming mermaid\'s build when the package has it; its policy still allows no eval', { skip: NO_MODULES }, () => {
  const { panel } = setup();
  try {
    const html = panel.webview.html;
    const tag = /<script src="([^"]*media\/mermaid-view\.js)" data-library="([^"]*)"><\/script>/.exec(html);
    assert.ok(tag, 'the tag names the build');
    assert.equal(tag[2], `https://fake.webview${path.posix.join(ROOT, '..', 'node_modules/@mermaid-js/tiny/dist/mermaid.tiny.js')}`);
    assert.ok(html.indexOf('media/mermaid-view.js') < html.indexOf('media/chat.js"'));
    assert.match(html, /<link rel="stylesheet" href="[^"]*media\/mermaid-view\.css">/);
    assert.doesNotMatch(html, /unsafe-eval|wasm-unsafe-eval/);
    assert.ok(panel.webview.options.localResourceRoots.some((u) => u.path === path.posix.join(ROOT, '..', 'node_modules/@mermaid-js/tiny/dist')));
  } finally { panel.dispose(); }
});

test('without the build the tag names no address', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mermaid-none-'));
  const { panel } = setup(path.join(dir, 'chat'));
  try {
    assert.match(panel.webview.html, /<script src="[^"]*media\/mermaid-view\.js"><\/script>/);
  } finally { panel.dispose(); }
});

test('Open diagram in editor opens a tab of its own in the conversation\'s group, named after the diagram, that shows the SVG as an image half as large again and runs no script', () => {
  const { panel, opened } = setup();
  panel.viewColumn = 3;
  try {
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="120" height="80" viewBox="0 0 120 80"><g></g></svg>';
    panel.fromPage({ type: 'openDiagram', svg, name: 'Flowchart', width: 120, height: 80 });
    assert.equal(opened.length, 1);
    const t = opened[0];
    assert.deepEqual([t.viewType, t.title, t.show, t.options], ['agentTower.chat.diagram', 'Flowchart', { viewColumn: 3, preserveFocus: false }, { enableScripts: false, localResourceRoots: [] }]);
    const html = t.webview.html;
    assert.match(html, /Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline';"/);
    const src = /<img src="data:image\/svg\+xml;base64,([^"]+)" alt="Flowchart" width="180" height="120">/.exec(html);
    assert.ok(src);
    assert.equal(Buffer.from(src[1], 'base64').toString('utf8'), svg);
    assert.doesNotMatch(html, /<script/);
    assert.match(html, /<label><input type="checkbox"[^>]*><img /, 'a click switches between fitting the tab and its own size');
    assert.match(html, /input:checked \+ img \{ max-width: none; max-height: none; \}/);
    assert.match(html, /img \{ display: block; width: 180px; height: auto;/, 'half as large again as on the chat page');
    assert.match(html, /@media \(min-width: 212px\) and \(min-height: 152px\)/, 'a tab with room for it has no zoom');
  } finally { panel.dispose(); }
});

test('the tab takes only an SVG with a size, and a name of at most 60 characters', () => {
  const svg = '<svg viewBox="0 0 1 1"></svg>';
  assert.equal(tab.diagramOf({ svg: '<div>x</div>', width: 1, height: 1 }), null);
  assert.equal(tab.diagramOf({ svg, width: 0, height: 1 }), null);
  assert.equal(tab.diagramOf({ svg, width: 1, height: NaN }), null);
  assert.equal(tab.diagramOf({ svg: `<svg>${'x'.repeat(tab.MAX_SVG)}</svg>`, width: 1, height: 1 }), null);
  assert.equal(tab.diagramOf({ svg, width: 1.2, height: 3 }).width, 2);
  assert.equal(tab.diagramOf({ svg, width: 1, height: 1 }).name, 'Diagram');
  assert.equal(tab.diagramOf({ svg, width: 1, height: 1, name: `  ${'n'.repeat(80)} ` }).name, 'n'.repeat(60));
  assert.match(tab.pageOf(tab.diagramOf({ svg, width: 1, height: 1, name: '<b>"x"' })), /<title>&lt;b&gt;&quot;x&quot;<\/title>/);
  assert.equal(tab.open({ window: {} }, { svg, width: 1, height: 1 }), null, 'an editor that opens no tabs');
});

test('the block\'s style hides the code behind the picture and shows it when asked, in the theme\'s colours only', () => {
  assert.match(CSS, /\.code\[data-diagram="picture"\] > pre,/);
  assert.match(CSS, /\.code\[data-diagram="source"\] > \.diagram-picture \{\s*display: none;/);
  assert.match(CSS, /#diagramStage \{[^}]*visibility: hidden;/);
  assert.match(CSS, /\.code\[data-diagram="source"\]:has\(> \.wrap-code\) > \.diagram-tools \{\s*right: 60px;/, 'left of a Codex block\'s Wrap button');
  assert.match(CSS, /body\.cx-tl\.cx-prose #log \.code\[data-diagram="source"\] > \.diagram-tools \{\s*right: 32px;/, 'where Codex\'s page hides that button');
  assert.doesNotMatch(CSS, /#[0-9a-f]{3,8}\b|rgba?\(/i);
});

/* ---------- the package ---------- */

test('mermaid\'s tiny build is a pinned dependency, packed alone with its package.json, and licensed in the notices', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(TOP, 'package.json'), 'utf8'));
  assert.equal(pkg.dependencies['@mermaid-js/tiny'], '12.4.1');
  const lock = JSON.parse(fs.readFileSync(path.join(TOP, 'package-lock.json'), 'utf8'));
  assert.equal(lock.packages[''].dependencies['@mermaid-js/tiny'], '12.4.1');
  const entry = lock.packages['node_modules/@mermaid-js/tiny'];
  assert.deepEqual([entry.version, entry.resolved, entry.license], ['12.4.1', 'https://registry.npmjs.org/@mermaid-js/tiny/-/tiny-12.4.1.tgz', 'MIT']);
  assert.match(entry.integrity, /^sha512-[A-Za-z0-9+/]{86}==$/);
  const packed = fs.readFileSync(path.join(TOP, 'build', 'pack.sh'), 'utf8').match(/^exec node .*$/m)[0].split(/\s+/).filter((f) => f.startsWith('node_modules/@mermaid-js/'));
  assert.deepEqual(packed, ['node_modules/@mermaid-js/tiny/package.json', 'node_modules/@mermaid-js/tiny/dist/mermaid.tiny.js']);
  const ignore = fs.readFileSync(path.join(TOP, '.vscodeignore'), 'utf8');
  for (const f of packed) assert.ok(ignore.split('\n').includes(`!${f}`), f);
  const notices = fs.readFileSync(path.join(TOP, 'ThirdPartyNotices.txt'), 'utf8');
  assert.match(notices, /mermaid\.tiny\.js is the tiny build of mermaid 12\.4\.1[\s\S]*?MIT[\s\S]*?chat\/licenses\/mermaid\.txt/);
  const lic = fs.readFileSync(path.join(ROOT, 'licenses', 'mermaid.txt'), 'utf8');
  assert.match(lic, /^node_modules\/@mermaid-js\/tiny\/dist\/mermaid\.tiny\.js is the tiny build of mermaid 12\.4\.1/);
  assert.match(lic, /=== mermaid: LICENSE ===\n\nThe MIT License \(MIT\)\n\nCopyright \(c\) 2014 - 2022 Knut Sveidqvist/);
  for (const name of ['dompurify 3.4.17', 'lodash-es 4.18.1', 'langium 4.4.0', 'chevrotain 13.2.0', 'd3 7.9.0', 'js-yaml 4.3.2']) assert.ok(lic.includes(name), name);
});

test('the build needs no eval, so the page\'s policy stays as it is, and it puts mermaid on the page', { skip: NO_MODULES }, () => {
  const src = fs.readFileSync(BUILD, 'utf8');
  assert.doesNotMatch(src, /\beval\(|new Function\(/);
  for (const m of src.matchAll(/\bFunction\(/g)) assert.ok(src.startsWith('Function("return this")()', m.index), 'only lodash\'s fallback for the global, after self');
  assert.match(src, /globalThis\["mermaid"\] = /);
  assert.equal(JSON.parse(fs.readFileSync(path.join(TOP, 'node_modules', '@mermaid-js', 'tiny', 'package.json'), 'utf8')).version, '12.4.1');
});

test('while its diagram is being drawn, a Mermaid block keeps the space of its hidden code', () => {
  const CSS = fs.readFileSync(path.join(ROOT, 'media', 'mermaid-view.css'), 'utf8');
  assert.doesNotMatch(CSS, /\.code\[data-diagram="waiting"\] > pre,/, 'its code is not taken out of the block');
  assert.match(CSS, /\.code\[data-diagram="waiting"\] > pre \{\s*visibility: hidden;\s*\}/);
  assert.match(CSS, /\.code\[data-diagram="waiting"\] > \.diagram-picture \{\s*position: absolute;\s*inset: 0;/);
});
