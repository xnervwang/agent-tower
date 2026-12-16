// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A search's call row on a Claude Code or OpenCode page as the Claude Code panel's new look draws a Grep or a Glob
 * (media/claude-search-row.js, its wiring in media/chat.js and its rules in media/claude-row-look.css): the row names its
 * tool, the pattern is a part of its own in weight 500, the editor's monospaced font at 0.9 of the words' size and the
 * text's colour, and the folder searched after it is in weight 400 and the quiet ink. A Codex page keeps its rows.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const SR = require('../../media/claude-search-row.js');
const vm = require('../../src/ui/view-model');
const { at } = require('./page-order');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');
const SHEET = fs.readFileSync(path.join(ROOT, 'media', 'claude-row-look.css'), 'utf8');

/* The words a call's row shows, as the view model writes them. */
const said = (name, input) => vm.summarizeInput(name, input);

/* Just enough of a document for paint(): elements and text nodes with their text and children. */
function fakeText(t) {
  return { nodeType: 3, _t: String(t), get textContent() { return this._t; } };
}
function fakeEl(tag) {
  const n = {
    tagName: tag.toUpperCase(), nodeType: 1, className: '', childNodes: [],
    classList: { contains: (c) => n.className.split(/\s+/).includes(c) },
    get firstChild() { return n.childNodes[0] || null; },
    get lastChild() { return n.childNodes[n.childNodes.length - 1] || null; },
    get firstElementChild() { return n.childNodes.find((c) => c.nodeType === 1) || null; },
    get textContent() { return n.childNodes.map((c) => c.textContent).join(''); },
    set textContent(t) { n.childNodes = t === '' ? [] : [fakeText(t)]; },
    replaceChildren: (...kids) => { n.childNodes = kids; },
  };
  return n;
}
const doc = { createElement: fakeEl, createTextNode: fakeText };
/* What a row's words element holds: [the pattern's span text, the words after it], or the plain words. */
const held = (node) => (node.firstElementChild && node.firstElementChild.classList.contains('tool-pattern')
  ? [node.firstElementChild.textContent, node.childNodes.slice(1).map((c) => c.textContent).join('')]
  : node.textContent);

test('the searches are Claude Code\'s Grep and Glob and OpenCode\'s grep and glob, and no other call', () => {
  for (const name of ['Grep', 'Glob', 'grep', 'glob']) assert.equal(SR.isSearch(name), true, name);
  for (const name of ['Read', 'Bash', 'LS', 'WebSearch', 'mcp__s__grep', 'Grepper', '', null, undefined]) assert.equal(SR.isSearch(name), false, String(name));
});

test('a search\'s words split into its pattern and the folder searched after it, as the view model writes them', () => {
  const grep = { pattern: 'def total', path: 'expenses' };
  assert.equal(said('Grep', grep), 'def total  in expenses');
  assert.deepEqual(SR.patternParts(said('Grep', grep), JSON.stringify(grep, null, 2)), { pattern: 'def total', rest: '  in expenses' });
  assert.deepEqual(SR.patternParts(said('Grep', grep), grep), { pattern: 'def total', rest: '  in expenses' }, 'the input as an object too');
  assert.deepEqual(SR.patternParts(said('Glob', { pattern: '*.toml' }), '{"pattern":"*.toml"}'), { pattern: '*.toml', rest: '' }, 'no folder: all of it');
  const oc = { pattern: 'TODO', path: 'src', include: '*.ts' };
  assert.deepEqual(SR.patternParts(said('grep', oc), JSON.stringify(oc)), { pattern: 'TODO', rest: '  in src' }, "OpenCode's grep");
});

test('a pattern with the separator in it is told apart by the input, and one the page changed by what comes before the folder', () => {
  const odd = { pattern: 'a  in b', path: 'lib' };
  assert.deepEqual(SR.patternParts(said('Grep', odd), JSON.stringify(odd)), { pattern: 'a  in b', rest: '  in lib' });
  /* The page writes a path under the conversation's folder relative to it (chat.js inFolder). */
  const abs = { pattern: '/work/app/src/**/*.ts', path: 'tests' };
  assert.deepEqual(SR.patternParts('src/**/*.ts  in tests', JSON.stringify(abs)), { pattern: 'src/**/*.ts', rest: '  in tests' });
  assert.deepEqual(SR.patternParts('src/**/*.ts', JSON.stringify({ pattern: '/work/app/src/**/*.ts' })), { pattern: 'src/**/*.ts', rest: '' });
});

test('a pattern of more than one line, or a long one, is all of the words the row keeps of it', () => {
  const lines = { pattern: 'first\nsecond', path: 'src' };
  assert.equal(said('Grep', lines), 'first');
  assert.deepEqual(SR.patternParts(said('Grep', lines), JSON.stringify(lines)), { pattern: 'first', rest: '' });
  const long = { pattern: 'x'.repeat(250), path: 'src' };
  const cut = said('Grep', long);
  assert.ok(cut.endsWith('…') && cut.length === 201);
  assert.deepEqual(SR.patternParts(cut, JSON.stringify(long)), { pattern: cut, rest: '' });
  const near = { pattern: 'y'.repeat(190), path: 'some/folder/deep' };
  const parts = SR.patternParts(said('Grep', near), JSON.stringify(near));
  assert.equal(parts.pattern, near.pattern);
  assert.ok(parts.rest.startsWith('  in some') && parts.rest.endsWith('…'), 'the folder cut where the words are');
});

test('a call whose input gives no pattern has no parts', () => {
  assert.equal(SR.patternParts('src', JSON.stringify({ path: 'src' })), null);
  assert.equal(SR.patternParts('x  in src', '{"pattern": "x", "pa'), null, 'an input cut short is not read');
  assert.equal(SR.patternParts('x', ''), null);
  assert.equal(SR.patternParts('x', JSON.stringify({ pattern: 3 })), null);
});

test('the row\'s words hold the pattern in a span of its own and the rest after it, the same words as before', () => {
  const node = fakeEl('span');
  node.textContent = 'def total  in expenses';
  SR.paint(node, { pattern: 'def total', rest: '  in expenses' }, doc);
  assert.deepEqual(held(node), ['def total', '  in expenses']);
  assert.equal(node.textContent, 'def total  in expenses', 'a screen reader and a copy read the same words');
  const span = node.firstElementChild;
  SR.paint(node, { pattern: 'def total', rest: '  in expenses' }, doc);
  assert.equal(node.firstElementChild, span, 'drawn again with the same parts, the row is left as it is');
  SR.paint(node, { pattern: '*.toml', rest: '' }, doc);
  assert.deepEqual(held(node), ['*.toml', '']);
  assert.equal(node.childNodes.length, 1);
  SR.paint(node, null, doc);
  assert.equal(held(node), '*.toml', 'no parts: plain words again');
  SR.paint(node, { pattern: '', rest: '  in src' }, doc);
  assert.equal(node.firstElementChild, null, 'an empty pattern gets no span');
});

test('the page marks each call\'s row with its tool and splits a search\'s words, on a Claude Code or OpenCode page only', () => {
  assert.match(PAGE, /const SR = AGENT !== 'Codex' && window\.ClaudeSearchRow \? window\.ClaudeSearchRow : null;/);
  assert.match(PAGE, /if \(SR\) entry\.el\.dataset\.tool = String\(item\.name \|\| ''\);/);
  assert.match(PAGE, /const search = !!SR && SR\.isSearch\(item\.name\);/);
  assert.match(PAGE, /const parts = where && !search && said\.startsWith\(where\) \? \{ \.\.\.P\.pathParts\(where\), rest: said\.slice\(where\.length\) \} : null;/,
    "a search's folder is not taken for a file's");
  assert.match(PAGE, /if \(SR\) SR\.paint\(entry\.summary, search \? SR\.patternParts\(said, item\.input\) : null, document\);/);
  const put = PAGE.indexOf('put(entry.summary, parts ? parts.name + parts.rest : said);');
  const paint = PAGE.indexOf('SR.paint(entry.summary');
  assert.ok(put > 0 && paint > put, 'after the words are put, so that the same words leave the parts as they are');
  assert.ok(at('claude-search-row.js') > 0 && at('claude-search-row.js') < at('chat.js'), 'the page loads the file before chat.js');
});

/* Each rule of the sheet: its selector list as written and its declarations. */
function rules(css) {
  const out = [];
  for (const m of css.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const decls = {};
    for (const d of m[2].split(';')) { const i = d.indexOf(':'); if (i > 0) decls[d.slice(0, i).trim()] = d.slice(i + 1).trim(); }
    out.push({ sel: m[1].trim(), decls, at: m.index });
  }
  return out;
}
const RULES = rules(SHEET);
const ROW = 'body:not([data-agent="Codex"]) .tool:is([data-tool="Grep" i], [data-tool="Glob" i]) > .tool-head .tool-summary';
const rule = (sel) => { const r = RULES.find((x) => x.sel === sel); assert.ok(r, `a rule for ${sel}`); return r; };

test("a search's words are in the text's weight and the quiet ink, and its pattern in 500, the editor's font at .9 and the text's colour", () => {
  assert.deepEqual(rule(ROW).decls, { 'font-weight': '400' });
  assert.deepEqual(rule(`${ROW}:not(.file-link):not(.plan-link)`).decls, { color: 'var(--cc-quiet, var(--at-ink-quiet))' });
  assert.deepEqual(rule(`${ROW} > .tool-pattern`).decls, { 'font-family': 'var(--mono)', 'font-size': '0.9em', 'font-weight': '500' });
  assert.deepEqual(rule(`${ROW}:not(.file-link) > .tool-pattern`).decls, { color: 'var(--cc-primary, var(--at-ink-read))' });
  assert.match(fs.readFileSync(path.join(ROOT, 'media', 'chat.css'), 'utf8'), /--mono: var\(--vscode-editor-font-family, monospace\);/,
    "--mono is the panel's monospaced font, the editor's");
});

test("the search's rules come after the rules for every call's words, whose weight and colour they take over at the same weight of selector", () => {
  const words = rule('body:not([data-agent="Codex"]) .tool:not(.other) > .tool-head .tool-summary');
  const ink = rule('body:not([data-agent="Codex"]) .tool:not(.other) > .tool-head .tool-summary:not(.file-link):not(.plan-link)');
  assert.ok(rule(ROW).at > words.at && rule(`${ROW}:not(.file-link):not(.plan-link)`).at > ink.at);
});
