// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * An image in a reply that a Claude Code page does not load, drawn as the Claude Code panel's new look draws one
 * (media/claude-blocked-image.js, claude-blocked-image.css): a relative path to an image file is a link that opens the
 * file, "[Image: <alt or file name>]" after the picture mark in a solid box, with no hover words; any other address that
 * is not a web one is the same words after the crossed-out picture in a dashed box that says on hover what was blocked.
 * A web image stays the link that opens the browser. An OpenCode or Codex page keeps its own drawing. And a code block's
 * copy button copies the block without the line break that ends its last line, as the panel does, but on Codex's page.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const BI = require('../../media/claude-blocked-image.js');
const { at } = require('./page-order');

const ROOT = path.join(__dirname, '..', '..');
const read = (name) => fs.readFileSync(path.join(ROOT, 'media', name), 'utf8');
const PAGE = read('chat.js');
const CSS = read('claude-blocked-image.css');
const SVG_NS = 'http://www.w3.org/2000/svg';

/* Just enough of a document for draw(). */
function makeDocument() {
  class Node {
    constructor(tag, ns) {
      this.tagName = tag;
      this.namespaceURI = ns || 'http://www.w3.org/1999/xhtml';
      this.childNodes = [];
      this.attrs = {};
      this.className = '';
      this.title = '';
      this._text = null;
    }
    setAttribute(k, v) { this.attrs[k] = String(v); if (k === 'class') this.className = String(v); }
    getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; }
    append(...kids) { this.childNodes.push(...kids); }
    set textContent(v) { this._text = String(v); this.childNodes = []; }
    get textContent() { return this._text !== null ? this._text : this.childNodes.map((c) => c.textContent).join(''); }
  }
  const text = (v) => ({ tagName: '#text', textContent: String(v) });
  return {
    createElement: (tag) => new Node(tag),
    createElementNS: (ns, tag) => new Node(tag, ns),
    createTextNode: text,
  };
}

test('a relative path to an image file is a link to it that the panel calls "[Image: <alt>]", its file name with no alt', () => {
  assert.deepEqual(BI.shape('artifacts/october-2026-spending.png', 'artifacts/october-2026-spending.png', 'rel'),
    { kind: 'file', href: 'artifacts/october-2026-spending.png', name: 'rel', label: 'Image: rel' });
  assert.deepEqual(BI.shape('img/chart.svg', 'img/chart.svg', ''), { kind: 'file', href: 'img/chart.svg', name: 'chart.svg', label: 'Image: chart.svg' });
  assert.equal(BI.shape('./a%20b.png', './a b.png', 'x').kind, 'blocked', 'a space is not in a file the panel opens');
  for (const raw of ['a.PNG', 'b.jpeg', 'c.jpg', 'd.gif', 'e.webp', 'f.bmp', 'g.ico', 'h.avif', '../up/i.svg', '/abs/j.png']) {
    assert.equal(BI.imageFile(raw), raw, raw);
  }
  assert.equal(BI.imageFile('caf%C3%A9.png'), 'café.png', 'decoded');
});

test('an address that is not an image file is blocked: the crossed-out picture, its words, and on hover what was blocked', () => {
  for (const raw of ['notes.md', 'ftp://host/x.png', 'C:/w/x.png', 'a.png?x=1', 'a.png#top', '//host/x.png', 'a%2Fb.png', 'a\\b.png', 'mailto:x@y.png']) {
    assert.equal(BI.imageFile(raw), null, raw);
  }
  assert.deepEqual(BI.shape('ftp://host/x.png', 'ftp://host/x.png', 'pic'),
    { kind: 'blocked', name: 'pic', label: 'Image blocked: pic', title: 'Image blocked: ftp://host/x.png' });
  assert.deepEqual(BI.shape('notes.md', 'notes.md', ''), { kind: 'blocked', name: '', label: 'Image blocked', title: 'Image blocked: notes.md' });
  assert.equal(BI.words(BI.shape('notes.md', 'notes.md', '')), '[Image]');
  assert.equal(BI.words(BI.shape('notes.md', 'notes.md', 'n')), '[Image: n]');
});

test('the file box is a link with no hover words round a solid box; the blocked one is the box alone, with its hover', () => {
  const doc = makeDocument();
  const a = BI.draw(doc, BI.shape('artifacts/x.png', 'artifacts/x.png', 'rel'));
  assert.equal(a.tagName, 'a');
  assert.equal(a.className, 'image-file', 'not image-link: a click opens the file, not the browser');
  assert.equal(a.getAttribute('href'), 'artifacts/x.png');
  assert.equal(a.title, '', 'no hover words');
  const box = a.childNodes[0];
  assert.equal(box.className, 'image-blocked');
  assert.equal(box.getAttribute('data-blocked-image'), 'file');
  assert.equal(box.getAttribute('role'), 'img');
  assert.equal(box.getAttribute('aria-label'), 'Image: rel');
  assert.equal(box.title, '');
  assert.equal(a.textContent, '[Image: rel]');
  const svg = box.childNodes[0];
  assert.equal(svg.namespaceURI, SVG_NS);
  assert.equal(svg.getAttribute('aria-hidden'), 'true');
  assert.deepEqual(svg.childNodes.map((p) => p.tagName), ['path', 'path', 'circle'], 'the panel\'s picture');
  assert.deepEqual(box.childNodes.slice(1).map((c) => c.textContent), ['[Image: ', 'rel', ']']);

  const b = BI.draw(doc, BI.shape('ftp://h/x.png', 'ftp://h/x.png', ''));
  assert.equal(b.tagName, 'span', 'no link');
  assert.equal(b.getAttribute('data-blocked-image'), '');
  assert.equal(b.getAttribute('aria-label'), 'Image blocked');
  assert.equal(b.title, 'Image blocked: ftp://h/x.png');
  assert.equal(b.textContent, '[Image]');
  assert.deepEqual(b.childNodes[0].childNodes.map((p) => p.attrs.d), [BI.MARKS.blocked[0][1].d], 'the crossed-out picture');
});

test('the Claude Code page draws them for an image that is not at a web address; the others keep their link', () => {
  assert.match(PAGE, /const BI = document\.body\.dataset\.agent === 'Claude Code' \? window\.ClaudeBlockedImage \|\| null : null;/);
  const place = PAGE.slice(PAGE.indexOf('function placeImages('), PAGE.indexOf('img.removeAttribute(\'src\');', PAGE.indexOf('function placeImages(')));
  assert.match(place, /if \(kind === 'link'\) \{[\s\S]*?if \(BI && !\/\^https\?:\\\/\\\/\/i\.test\(src\)\) \{ img\.replaceWith\(BI\.draw\(document, BI\.shape\(raw, src, img\.alt\)\)\); continue; \}\n\s*const a = el\('a', 'image-link', img\.alt \|\| raw\);\n\s*a\.setAttribute\('href', raw\);\n\s*a\.title = P\.WEB_IMAGE_TIP;/,
    'only a web image gets the web hover, on an OpenCode or Codex page as before');
  assert.match(PAGE, /closest\('a, pre, code, \.image-missing, \.image-blocked'\)/, 'its words are not made a file link');
  assert.match(PAGE, /const to = link\.classList\.contains\('image-link'\) \? null : P\.linkFile\(link\.getAttribute\('href'\)\);/,
    'a click on the file\'s link opens the file');
  assert.ok(at('claude-blocked-image.js') >= 0 && at('claude-blocked-image.js') < at('chat.js'), 'loaded before chat.js');
  assert.ok(at('claude-blocked-image.css') > at('claude-look.css'), 'after the sheet whose hairline it uses');
});

test('the box is sized and edged as the panel\'s, only on a Claude Code page', () => {
  const rule = (sel) => {
    const i = CSS.indexOf(`${sel} {`);
    assert.ok(i >= 0, `${sel} has a rule`);
    return CSS.slice(i, CSS.indexOf('}', i));
  };
  const box = rule('body[data-agent="Claude Code"] .md .image-blocked');
  for (const d of ['display: inline-block;', 'box-sizing: border-box;', 'max-width: 100%;', 'padding: 0 5px 0 4px;', 'border: 1px dashed var(--at-hairline-strong);',
    'border-radius: 6px;', 'font-size: .9em;', 'line-height: 1.5;', 'cursor: default;']) assert.ok(box.includes(d), d);
  assert.match(box, /--image-mark: clamp\(10px, round\(down, var\(--vscode-chat-font-size, 13px\) - 1px, 2px\), 24px\);/);
  assert.match(rule('body[data-agent="Claude Code"] .md .image-blocked > span'), /font-size: 0;/, 'the brackets take no room');
  assert.match(rule('body[data-agent="Claude Code"] .md .image-blocked[title]'), /color: var\(--cc-quiet\);/, 'one that is no link in the quiet ink');
  const mark = rule('body[data-agent="Claude Code"] .md .image-blocked > .image-blocked-mark');
  for (const d of ['width: var(--image-mark);', 'height: var(--image-mark);', 'margin-inline: 1px 4px;', 'stroke-width: 1.67;', 'fill: none;', 'stroke: currentColor;']) assert.ok(mark.includes(d), d);
  assert.match(rule('body[data-agent="Claude Code"] .md a.image-file > .image-blocked'), /border-style: solid;/);
  for (const sel of CSS.match(/^[^\s/*}][^{]*(?= \{)/gm)) assert.ok(sel.startsWith('body[data-agent="Claude Code"] '), sel);
});

test('a code block\'s copy button copies it without its closing line break, but on Codex\'s page', () => {
  const at0 = PAGE.indexOf("const copy = target.closest('button.copy');");
  const handler = PAGE.slice(at0, PAGE.indexOf('return;', at0));
  assert.match(handler, /const code = pre \? pre\.textContent : '';\n\s*api\.postMessage\(\{ type: 'copy', text: AGENT === 'Codex' \? code : code\.replace\(\/\\n\$\/, ''\) \}\);/);
  const copied = (text) => text.replace(/\n$/, '');
  assert.equal(copied('x = 1\nprint(x)\n'), 'x = 1\nprint(x)');
  assert.equal(copied('print("hi")\n'), 'print("hi")');
  assert.equal(copied('a\n\n'), 'a\n', 'one break only: a blank last line stays');
  assert.equal(copied(''), '');
});
