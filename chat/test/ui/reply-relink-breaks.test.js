// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for the files of a reply drawn already (media/chat.js relinkFiles): a file the panel confirms only after the
 * reply's last drawing is linked in the reply where it stands, and the word breaks the page gives long words after it
 * links them (media/claude-word-breaks.js), which cut a path before its dot, are taken out for that and put back.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const P = require('../../media/chat.js');
const WB = require('../../media/claude-word-breaks.js');

const PAGE = fs.readFileSync(path.join(__dirname, '..', '..', 'media', 'chat.js'), 'utf8');
const fn = (name) => new RegExp(`\\n  function ${name}\\([^)]*\\) \\{[\\s\\S]*?\\n  \\}\\n`).exec(PAGE)[0];

/* ---- a DOM of its own: elements, text nodes, a tree walker over the text, normalize ---- */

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
/* A reply as markdown-it draws the one the window step sends for: a path in inline code and two in its words. */
function reply() {
  const doc = fakeDocument();
  const body = doc.createElement('div');
  const p = body.appendChild(doc.createElement('p'));
  p.appendChild(doc.createTextNode('The sum is in '));
  const code = p.appendChild(doc.createElement('code'));
  code.appendChild(doc.createTextNode('src/sum.js:1'));
  p.appendChild(doc.createTextNode(', and README.md describes the project. notes.txt holds notes; src/missing.js does not exist.'));
  return body;
}
/* The paths each text node of `body` names on its own, as linkFiles looks for them (P.pathRefs). */
const pathsInTexts = (body) => body.descendants().filter((n) => n.nodeType === 3).flatMap((n) => P.pathRefs(n.nodeValue).map((r) => r.path));
const breaks = (body) => body.querySelectorAll('wbr[aria-hidden="true"]').length;

/* The page's relinkFiles and joinBreaks, with a linkFiles that records the paths it finds and the paths filesSeen
   collects them into. */
function page(agent, wb) {
  const make = new Function('window', 'AGENT', 'record',
    `let filesSeen = null; const linkFiles = (target) => record(target, filesSeen);${fn('joinBreaks')}${fn('relinkFiles')}return relinkFiles;`);
  const seen = [];
  const relink = make({ ClaudeWordBreaks: wb }, agent, (target, into) => seen.push({ paths: pathsInTexts(target), into }));
  return { relink, seen };
}

test('a reply whose long words are broken has its paths cut before their dots, so that its text no longer names them whole', () => {
  const body = reply();
  assert.ok(WB.apply(body) > 0, 'the reply gets breaks');
  const found = pathsInTexts(body);
  assert.ok(found.includes('src/sum.js'), 'the path in inline code is short and stays whole');
  assert.ok(!found.includes('README.md') && !found.includes('notes.txt'), `the paths in its words are cut: ${JSON.stringify(found)}`);
});

test('a file confirmed after the reply was drawn is looked for in its words with the breaks taken out, and the breaks are put back after', () => {
  for (const agent of ['OpenCode', 'Claude Code']) {
    const body = reply();
    const before = WB.apply(body);
    const { relink, seen } = page(agent, WB);
    const e = { body, paths: new Set() };
    relink(e);
    assert.equal(seen.length, 1, agent);
    assert.ok(seen[0].paths.includes('README.md') && seen[0].paths.includes('notes.txt') && seen[0].paths.includes('src/sum.js'),
      `${agent}: ${JSON.stringify(seen[0].paths)}`);
    assert.equal(seen[0].into, e.paths, `${agent}: the paths it finds go into the reply's own set`);
    assert.equal(breaks(body), before, `${agent}: the reply has its breaks again`);
    assert.equal(body.textContent, reply().textContent, `${agent}: the words are unchanged`);
  }
});

test('a <wbr> the reply\'s Markdown wrote is left in place, and Codex\'s page, which breaks no words, links without touching them', () => {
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

test('an answer that confirms a file in a reply drawn already links it through relinkFiles; one that removes a link draws the reply again', () => {
  assert.match(PAGE, /else if \(gone\) scheduleRender\(e\);\n[^\n]*\n\s*else if \(e\.rendered === e\.text\) relinkFiles\(e\);/);
  const body = fn('relinkFiles');
  assert.ok(body.indexOf('joinBreaks(e.body)') < body.indexOf('linkFiles(e.body)') && body.indexOf('linkFiles(e.body)') < body.indexOf('WB.apply(e.body)'),
    'breaks out, files linked, breaks back');
});
