// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The controls of a Claude Code call row as the Claude Code panel's new look draws them: a folded listing shown whole
 * once its count is pressed, with a Show less after the count under the box that folds it again (media/claude-out-lines.js
 * less, media/claude-out-fold.css, their wiring in media/chat.js); the
 * count of more lines with no fill under the pointer and its focus ring 2px inside it (media/claude-row-look.css); an
 * MCP row's Request pressed in a block of 24px or its line's height, its words in the text's colour under the pointer
 * and in the focus, its ring 1px inside (media/chat.css).
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { rulesOf, of } = require('./css-rules');

const ROOT = path.join(__dirname, '..', '..');
const L = require(path.join(ROOT, 'media', 'claude-out-lines.js'));
const read = (f) => fs.readFileSync(path.join(ROOT, 'media', f), 'utf8');
const FOLD = rulesOf(read('claude-out-fold.css'));
const ROW = rulesOf(read('claude-row-look.css'));
const CHAT = ROW;
const PAGE = read('chat.js');

/* A stand-in for the parts of the DOM Show less uses: the box and its foot, the count, then Open in editor. */
function fakeBox() {
  const make = (tag) => {
    const o = { tagName: tag.toUpperCase(), className: '', attrs: {}, parent: null, props: {} };
    const set = () => new Set(o.className.split(' ').filter(Boolean));
    o.classList = {
      toggle: (c, on) => { const s = set(); if (on) s.add(c); else s.delete(c); o.className = [...s].join(' '); },
      add: (c) => o.classList.toggle(c, true),
      remove: (c) => o.classList.toggle(c, false),
      contains: (c) => set().has(c),
    };
    o.setAttribute = (k, v) => { o.attrs[k] = String(v); };
    o.getAttribute = (k) => (k in o.attrs ? o.attrs[k] : null);
    o.hasAttribute = (k) => k in o.attrs;
    o.removeAttribute = (k) => { delete o.attrs[k]; };
    o.style = { setProperty: (k, v) => { o.props[k] = v; }, removeProperty: (k) => { delete o.props[k]; } };
    o.dataset = {};
    o.remove = () => { if (o.parent) { o.parent.children = o.parent.children.filter((k) => k !== o); o.parent = null; } };
    o.after = (k) => { k.remove(); const kids = o.parent.children; kids.splice(kids.indexOf(o) + 1, 0, k); k.parent = o.parent; };
    Object.defineProperty(o, 'previousElementSibling', { get: () => (o.parent ? o.parent.children[o.parent.children.indexOf(o) - 1] || null : null) });
    Object.defineProperty(o, 'isConnected', { get: () => !!o.parent });
    return o;
  };
  const doc = { createElement: make, activeElement: null };
  const pre = make('pre');
  pre.ownerDocument = doc;
  pre.children = [make('span')];
  const foot = make('div');
  foot.children = [];
  const entry = { outPre: pre, outBox: make('div'), outMore: make('button'), outOpen: make('button') };
  for (const b of [entry.outMore, entry.outOpen]) { b.ownerDocument = doc; b.parent = foot; foot.children.push(b); }
  return { entry, pre, foot };
}

test('a pressed listing has Show less after its count under the box, before Open in editor, once; folded, none', () => {
  const { entry, pre, foot } = fakeBox();
  L.less(entry, false);
  assert.equal(entry.outLess, undefined, 'no button made for an output never pressed open');
  assert.equal(entry.outBox.classList.contains('out-whole'), false);
  entry.outPresses = 1;
  L.less(entry, true);
  const b = entry.outLess;
  assert.equal(b.tagName, 'BUTTON');
  assert.equal(b.type, 'button');
  assert.equal(b.className, 'out-less out-less-list', 'not the one floating at the right of an output unfolded from its middle');
  assert.equal(b.dataset.outWhole, '', 'marked for the page\'s press of it');
  assert.equal(b.textContent, 'Show less', 'its words its own, under the box and not among the output\'s');
  assert.equal(L.SHOW_LESS, 'Show less');
  assert.deepEqual(foot.children, [entry.outMore, b, entry.outOpen], 'between the count and Open in editor');
  assert.equal(pre.children.includes(b), false, 'not in the box');
  assert.equal(entry.outBox.classList.contains('out-whole'), true, 'the box as tall as the lines it shows');
  L.less(entry, true);
  assert.equal(foot.children.filter((k) => k === b).length, 1, 'asked again, still one');
  assert.equal(entry.outLess, b, 'the same button');
  L.less(entry, false);
  assert.equal(foot.children.includes(b), false);
  assert.equal(entry.outBox.classList.contains('out-whole'), false);
});

test('the page shows Show less on a Claude Code or OpenCode page, for an output folded before, and folds it again on a press', () => {
  assert.match(PAGE, /window\.ClaudeOutLines\.less\) window\.ClaudeOutLines\.less\(entry, !!CF && !tailed && !live && \(\(!!entry\.outAll && !!foldOf\(result\) && !foldOf\(result\)\.diff\) \|\| \(fold && entry\.outPresses > 0 && !fold\.tail\)\)\);/,
    'all of a listing shown or some more of it, not an output unfolded from its middle or a diff, which have their own');
  const at = PAGE.indexOf("target.closest('button.out-less[data-out-whole]')");
  assert.ok(at > 0 && at < PAGE.indexOf("target.closest('button.out-more')"), 'handled before the count');
  const handler = PAGE.slice(at, PAGE.indexOf("target.closest('button.out-more')"));
  assert.match(handler, /entry\.outAll = false;\n\s*entry\.outPresses = 0;/, 'its presses forgotten, or the page shows it open again');
  assert.match(handler, /showOutput\(entry,/);
  assert.match(handler, /entry\.outMore\.focus\(\{ preventScroll: true \}\)/, 'the focus goes back to the count');
});

test('a listing\'s whole box is as tall as its lines; Show less only changes its words\' colour under the pointer, its ring inside it', () => {
  const box = of(FOLD, 'body:not([data-agent="Codex"]) .tool.cc-shell .tool-out.out-whole pre');
  assert.equal(box['max-height'], 'none');
  assert.equal(box.overflow, 'visible');
  const TAILCSS = rulesOf(read('claude-out-tail.css'));
  const top = of(TAILCSS, 'body:not([data-agent="Codex"]) .tool-out .out-less-top');
  assert.equal(top.float, 'right', 'the Show less of an output unfolded from its middle still floats at its first line');
  const list = of(FOLD, 'body:not([data-agent="Codex"]) .tool-out .out-foot > button.out-less-list');
  assert.deepEqual([list.margin, list.padding, list.border, list['line-height'], list.color, list['white-space']],
    ['-1px 0 -4px -4px', '3px 5px 3px 7px', '1px solid transparent', '1.5', 'var(--at-ink-quiet)', 'nowrap'], 'a listing\'s drawn as its count is');
  assert.equal(of(FOLD, 'body:not([data-agent="Codex"]) .tool-out .out-foot > .out-more:not([hidden]) + button.out-less-list')['margin-left'], '-6px',
    '2px after the count\'s edge, as the panel spaces them');
  /* Under a shell call's box, whose foot sets its buttons 10px apart (b443), the same 2px after the count's edge. */
  assert.equal(of(FOLD, 'body:not([data-agent="Codex"]) .tool.cc-shell .tool-out.out-lined .out-foot:not(.out-midrow) > .out-more:not([hidden]) + button.out-less-list')['margin-left'], '-8px',
    'under a shell call\'s box, whose foot sets its buttons 10px apart, 2px after the count\'s edge too');
  assert.equal(of(FOLD, 'body:not([data-agent="Codex"]) .tool.cc-shell .tool-out.out-lined .out-foot:not(.out-midrow)')['column-gap'], '10px');
  assert.equal(list.display, 'inline-block', 'its words and arrow on one line, as every Show less');
  assert.equal(read('claude-out-fold.css').includes('button.out-less-list::after'), false,
    'its arrow up is the caret every Show less draws, not an arrow of its own');
  assert.equal(of(FOLD, 'body:not([data-agent="Codex"]) .tool-out.out-lined.out-whole .out-foot')['row-gap'], '5px',
    'Open in editor wrapped under them a row and a half and 8px under their words');
  assert.equal(of(FOLD, 'body:not([data-agent="Codex"]) .tool-out .out-foot > button.out-less-list:hover').color, 'var(--vscode-foreground)');
  assert.equal(of(TAILCSS, 'body:not([data-agent="Codex"]) .tool-out .out-less:hover').color, 'var(--vscode-foreground)');
  assert.equal(read('claude-out-fold.css').includes('button.out-less[data-out-whole]::before'), false, 'no words drawn by the sheet');
  assert.equal(of(FOLD, 'body:not([data-agent="Codex"]) .tool-out button.out-less:hover').background, 'transparent', 'nothing drawn behind it');
  assert.equal(of(FOLD, 'body:not([data-agent="Codex"]) .tool-out button.out-less:focus-visible')['outline-offset'], '-2px');
  assert.equal(of(FOLD, 'body:not([data-agent="Codex"]).vscode-high-contrast .tool-out button.out-less')['text-decoration'], 'underline');
  assert.equal(of(FOLD, 'body:not([data-agent="Codex"]).vscode-high-contrast .tool-out.out-lined .out-foot > .out-less-list:hover:not(:focus-visible)').outline,
    '1px dashed var(--vscode-focusBorder)', 'in high contrast a dashed line inside it under the pointer, as the count');
});

test('the count of more lines has no fill under the pointer and its focus ring inside it', () => {
  assert.equal(of(ROW, 'body[data-agent] .tool.cc-shell .out-more:hover').background, 'transparent');
  assert.equal(of(ROW, 'body[data-agent] .tool.cc-shell .out-more:focus-visible')['outline-offset'], '-2px');
});

test('an MCP row\'s Request is pressed in a block of the row\'s height, its words lit under the pointer, quiet and underlined in the focus', () => {
  const r = of(CHAT, 'body:not([data-agent="Codex"]) .tool-head > .tool-request');
  assert.equal(r.display, 'inline-flex');
  assert.equal(r['align-items'], 'center');
  assert.equal(r['box-sizing'], 'border-box');
  assert.equal(r.height, 'max(24px, 1lh)');
  assert.equal(r.margin, 'calc((1lh - max(24px, 1lh)) / 2) -4px');
  assert.equal(r.padding, '0 4px');
  assert.equal(r['border-radius'], '6px');
  assert.equal(of(CHAT, 'body:not([data-agent="Codex"]) .tool-head > .tool-request:hover').color, 'var(--vscode-foreground)');
  const f = of(CHAT, 'body:not([data-agent="Codex"]) .tool-head > .tool-request:focus-visible');
  assert.equal(f.color, undefined, 'in the focus its words keep their quiet ink');
  assert.equal(f['outline-offset'], '-1px');
  assert.equal(of(CHAT, 'body:not([data-agent="Codex"]) .tool-head > .tool-request:focus-visible > .tool-request-words')['text-decoration'], 'underline', 'and are underlined');
});

/* ---------- a search row's words (media/claude-search-row.js, claude-row-look.css) ---------- */

const SR = require(path.join(ROOT, 'media', 'claude-search-row.js'));

test('a search row puts the folder\'s words in a span after the two spaces, its words as they were', () => {
  const text = (t) => ({ nodeType: 3, textContent: t });
  const el = (tag) => {
    const n = { tagName: tag.toUpperCase(), nodeType: 1, className: '', childNodes: [],
      classList: { contains: (c) => n.className.split(' ').includes(c) },
      get firstChild() { return n.childNodes[0] || null; },
      get firstElementChild() { return n.childNodes.find((c) => c.nodeType === 1) || null; },
      get textContent() { return n.childNodes.map((c) => c.textContent).join(''); },
      set textContent(t) { n.childNodes = t === '' ? [] : [text(t)]; },
      replaceChildren: (...kids) => { n.childNodes = kids; } };
    return n;
  };
  const doc = { createElement: el, createTextNode: text };
  const node = el('span');
  SR.paint(node, SR.patternParts('def load  in expenses', { pattern: 'def load', path: 'expenses' }), doc);
  assert.deepEqual(node.childNodes.map((c) => [c.className || '', c.textContent]), [['tool-pattern', 'def load'], ['', '  '], ['tool-folder', 'in expenses']]);
  assert.equal(node.textContent, 'def load  in expenses');
  const kids = node.childNodes;
  SR.paint(node, SR.patternParts('def load  in expenses', { pattern: 'def load', path: 'expenses' }), doc);
  assert.equal(node.childNodes, kids, 'left as it is when it already holds those parts');
  SR.paint(node, SR.patternParts('tests/*.py', { pattern: 'tests/*.py' }), doc);
  assert.deepEqual(node.childNodes.map((c) => [c.className || '', c.textContent]), [['tool-pattern', 'tests/*.py']]);
});

test('the pattern is drawn in quotes and the folder in brackets', () => {
  const S = 'body:not([data-agent="Codex"]) .tool:is([data-tool="Grep" i], [data-tool="Glob" i]) > .tool-head .tool-summary';
  assert.equal(of(ROW, `${S} > .tool-pattern::before`).content, '\'"\'');
  assert.equal(of(ROW, `${S} > .tool-pattern::after`).content, '\'"\'');
  assert.equal(of(ROW, `${S} > .tool-folder::before`).content, '\'(\'');
  assert.equal(of(ROW, `${S} > .tool-folder::after`).content, '\')\'');
});
