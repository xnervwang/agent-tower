// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for linking files in a reply that is already drawn (media/chat.js relinkFiles): a file the panel confirms only
 * after the reply was last drawn is linked in place. The word breaks the page adds to long words after linking
 * (media/claude-word-breaks.js) cut a long path at its slashes, so they are taken out while the files are linked and
 * put back after.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const P = require('../../media/chat.js');
const WB = require('../../media/claude-word-breaks.js');
const chatText = require('./page-text');

const PAGE = chatText.script();
const fn = (name) => new RegExp(`\\n  function ${name}\\([^)]*\\) \\{[\\s\\S]*?\\n  \\}\\n`).exec(PAGE)[0];

/* ---- a DOM of its own: elements, text nodes, a tree walker over the text, and normalize() ---- */

class FakeNode {
  remove() { if (this.parentNode) this.parentNode.childNodes.splice(this.parentNode.childNodes.indexOf(this), 1); this.parentNode = null; }
  get parentElement() { return this.parentNode; }
}
class FakeText extends FakeNode {
  constructor(t) { super(); this.nodeType = 3; this.nodeValue = String(t); this.parentNode = null; }
  get textContent() { return this.nodeValue; }
}
class FakeElement extends FakeNode {
  constructor(tag, doc) { super(); this.nodeType = 1; this.tagName = tag.toUpperCase(); this.childNodes = []; this.attrs = {}; this.parentNode = null; this.ownerDocument = doc; }
  get textContent() { return this.childNodes.map((c) => c.textContent).join(''); }
  setAttribute(k, v) { this.attrs[k] = String(v); }
  getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; }
  appendChild(n) {
    for (const k of n.kids || [n]) { k.parentNode = this; this.childNodes.push(k); }
    return n;
  }
  replaceChild(n, old) {
    const at = this.childNodes.indexOf(old);
    const kids = n.kids || [n];
    for (const k of kids) k.parentNode = this;
    this.childNodes.splice(at, 1, ...kids);
    old.parentNode = null;
  }
  closest(sel) {
    const tags = sel.split(',').map((s) => s.trim().toUpperCase());
    for (let n = this; n; n = n.parentNode) if (tags.includes(n.tagName)) return n;
    return null;
  }
  descendants() { return this.childNodes.flatMap((c) => [c, ...(c.nodeType === 1 ? c.descendants() : [])]); }
  querySelectorAll(sel) {
    assert.equal(sel, 'wbr[aria-hidden="true"]', 'the only selector these checks give the fake DOM');
    return this.descendants().filter((n) => n.tagName === 'WBR' && n.getAttribute('aria-hidden') === 'true');
  }
  normalize() {
    const kept = [];
    for (const c of this.childNodes) {
      if (c.nodeType === 3 && !c.nodeValue) { c.parentNode = null; continue; }
      const prev = kept[kept.length - 1];
      if (c.nodeType === 3 && prev && prev.nodeType === 3) { prev.nodeValue += c.nodeValue; c.parentNode = null; continue; }
      kept.push(c);
    }
    this.childNodes = kept;
    for (const c of kept) if (c.nodeType === 1) c.normalize();
  }
}
function fakeDocument() {
  const doc = {
    createElement: (t) => new FakeElement(t, doc),
    createTextNode: (t) => new FakeText(t),
    createDocumentFragment: () => ({ kids: [], appendChild(k) { this.kids.push(k); return k; } }),
    createTreeWalker: (root) => {
      const texts = root.descendants().filter((n) => n.nodeType === 3);
      let i = -1;
      return { nextNode: () => texts[++i] || null };
    },
  };
  return doc;
}
/* The reply the window test step asks for, as markdown-it draws it: one path in inline code and three in its words,
   one of them a file that does not exist; and one sentence more, with a path in it long enough to get breaks. */
function reply() {
  const doc = fakeDocument();
  const body = doc.createElement('div');
  const p = body.appendChild(doc.createElement('p'));
  p.appendChild(doc.createTextNode('The sum is in '));
  const code = p.appendChild(doc.createElement('code'));
  code.appendChild(doc.createTextNode('src/sum.js:1'));
  p.appendChild(doc.createTextNode(', and README.md describes the project. notes.txt holds notes; src/missing.js does not exist. '
    + 'The engine is in src/host/engine-source.js.'));
  return body;
}
/* The paths found in each text node of `body` separately, the way linkFiles finds them (P.pathRefs). */
const pathsInTexts = (body) => body.descendants().filter((n) => n.nodeType === 3).flatMap((n) => P.pathRefs(n.nodeValue).map((r) => r.path));
const breaks = (body) => body.querySelectorAll('wbr[aria-hidden="true"]').length;

/* The page's relinkFiles and joinBreaks, with a stand-in linkFiles that records the paths it would find and the set
   they would go into (filesSeen). */
function page(agent, wb) {
  const make = new Function('window', 'AGENT', 'record',
    `const LOOK = AGENT === 'Codex' ? 'codex' : 'panel';\nlet filesSeen = null; const linkFiles = (target) => record(target, filesSeen);${fn('joinBreaks')}${fn('relinkFiles')}return relinkFiles;`);
  const seen = [];
  const relink = make({ ClaudeWordBreaks: wb }, agent, (target, into) => seen.push({ paths: pathsInTexts(target), into }));
  return { relink, seen };
}

test('once a reply\'s long words get breaks, the long path in its words is cut and no text node holds it whole, while its short paths stay whole', () => {
  const body = reply();
  assert.ok(WB.apply(body) > 0, 'the reply gets breaks');
  const found = pathsInTexts(body);
  assert.ok(found.includes('src/sum.js'), 'the path in inline code is short and stays whole');
  assert.ok(!found.includes('src/host/engine-source.js'), `the long path in its words is cut: ${JSON.stringify(found)}`);
  assert.ok(found.includes('README.md') && found.includes('notes.txt'), `the short paths in its words stay whole: ${JSON.stringify(found)}`);
});

test('for a file confirmed after the reply was drawn, the breaks are taken out, the reply\'s words are searched, and the breaks are put back', () => {
  for (const agent of ['OpenCode', 'Claude Code']) {
    const body = reply();
    const before = WB.apply(body);
    const { relink, seen } = page(agent, WB);
    const e = { body, paths: new Set() };
    relink(e);
    assert.equal(seen.length, 1, agent);
    assert.ok(['README.md', 'notes.txt', 'src/sum.js', 'src/host/engine-source.js'].every((x) => seen[0].paths.includes(x)),
      `${agent}: ${JSON.stringify(seen[0].paths)}`);
    assert.equal(seen[0].into, e.paths, `${agent}: the paths it finds go into the reply's own set`);
    assert.equal(breaks(body), before, `${agent}: the reply has its breaks again`);
    assert.equal(body.textContent, reply().textContent, `${agent}: the words are unchanged`);
  }
});

test('a <wbr> that comes from the reply\'s Markdown is left in place, and a Codex page, which adds no word breaks, links files without touching the breaks', () => {
  const body = reply();
  const own = body.ownerDocument.createElement('wbr');
  body.childNodes[0].appendChild(own);
  WB.apply(body);
  page('OpenCode', WB).relink({ body, paths: new Set() });
  assert.ok(body.descendants().includes(own), 'a <wbr> without aria-hidden is not one of the breaks');

  const codex = reply();
  WB.apply(codex);
  const n = breaks(codex);
  let applied = 0;
  const { relink, seen } = page('Codex', { apply: () => { applied++; } });
  relink({ body: codex, paths: new Set() });
  assert.equal(breaks(codex), n, 'nothing is taken out');
  assert.equal(applied, 0, 'nothing is put back');
  assert.equal(seen.length, 1);
});

test('when an answer confirms a file in an already drawn reply, relinkFiles links it; when an answer removes a link, the reply is drawn again', () => {
  assert.match(PAGE, /else if \(gone\) scheduleRender\(e\);\n[^\n]*\n\s*else if \(e\.rendered === e\.text\) relinkFiles\(e\);/);
  const body = fn('relinkFiles');
  assert.ok(body.indexOf('joinBreaks(e.body)') < body.indexOf('linkFiles(e.body)') && body.indexOf('linkFiles(e.body)') < body.indexOf('WB.apply(e.body)'),
    'joinBreaks, then linkFiles, then WB.apply');
});
