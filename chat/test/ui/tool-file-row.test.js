// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A file's call row on a Claude Code or OpenCode page as the Claude Code panel's new look draws it
 * (media/tool-file-row.js, media/tool-file-row.css): the tool's name and the file's name one run of words that is
 * never cut, the folder after them taking the rest of the row and cut at its start, its words in an isolate, written
 * whole when the file is outside the conversation's folders; a Codex page keeps its own rows.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const FR = require('../../media/tool-file-row.js');
const { at } = require('./page-order');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');
const SHEET = fs.readFileSync(path.join(ROOT, 'media', 'tool-file-row.css'), 'utf8');

/* Just enough of a document for the module: elements that move between parents, with text, a title and attributes. */
function makeDoc() {
  const doc = {};
  const node = (tag) => {
    const n = { tagName: tag, ownerDocument: doc, parent: null, kids: [], attrs: {}, className: '', _text: '' };
    const detach = (k) => { if (k.parent) k.parent.kids.splice(k.parent.kids.indexOf(k), 1); k.parent = null; };
    Object.defineProperty(n, 'textContent', {
      get() { return n._text + n.kids.map((k) => k.textContent).join(''); },
      set(v) { for (const k of [...n.kids]) detach(k); n._text = String(v); },
    });
    Object.defineProperty(n, 'title', {
      get() { return n.attrs.title || ''; },
      set(v) { n.attrs.title = String(v); },
    });
    const asNode = (c) => (typeof c === 'string' ? Object.assign(node('#text'), { _text: c }) : c);
    n.append = (...cs) => { for (const c of cs.map(asNode)) { detach(c); c.parent = n; n.kids.push(c); } };
    n.replaceChildren = (...cs) => { for (const k of [...n.kids]) detach(k); n._text = ''; n.append(...cs); };
    n.before = (c) => { const p = n.parent; detach(c); c.parent = p; p.kids.splice(p.kids.indexOf(n), 0, c); };
    n.setAttribute = (k, v) => { n.attrs[k] = String(v); };
    n.getAttribute = (k) => (k in n.attrs ? n.attrs[k] : null);
    n.removeAttribute = (k) => { delete n.attrs[k]; };
    n.hasAttribute = (k) => k in n.attrs;
    n.toggleAttribute = (k, on) => { if (on) n.attrs[k] = ''; else delete n.attrs[k]; return !!on; };
    return n;
  };
  doc.createElement = (tag) => node(tag.toUpperCase());
  return doc;
}

/* Each rule of a sheet: its selector and its declarations, as the sheet writes them. */
function rules(css) {
  const out = [];
  const flat = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const re = /([^{}]+)\{([^{}]*)\}/g;
  for (const m of flat.matchAll(re)) out.push({ selector: m[1].trim().replace(/^@supports[^{]*$/, ''), body: m[2] });
  return out;
}
const ruleOf = (selector) => rules(SHEET).find((r) => r.selector === selector);
const has = (selector, ...lines) => {
  const r = ruleOf(selector);
  assert.ok(r, `a rule for ${selector}`);
  for (const l of lines) assert.ok(r.body.includes(l), `${selector}: ${l}`);
};

const PAGE_BODY = 'body:not([data-agent="Codex"])';
const FILE_HEAD = `${PAGE_BODY} .tool-head:has(> .tool-dir:not([hidden]))`;
const DIR = `${PAGE_BODY} .tool-head > .tool-dir`;

test('the tool\'s name and the file\'s name go into one span.tool-lead where the name was, in their order', () => {
  const doc = makeDoc();
  const head = doc.createElement('div');
  const name = doc.createElement('span'), summary = doc.createElement('span'), dir = doc.createElement('span'), chev = doc.createElement('span');
  head.append(name, summary, dir, chev);
  const lead = FR.lead(name, summary, doc);
  assert.equal(lead.className, 'tool-lead');
  assert.deepEqual(head.kids, [lead, dir, chev], 'the lead takes the name\'s place and the parts after it stay');
  assert.deepEqual(lead.kids, [name, summary]);
});

test('the folder\'s words go in a bdi inside a span of its box, with the folder as its hover', () => {
  const doc = makeDoc();
  const dir = doc.createElement('span');
  dir.textContent = 'left over';
  const words = FR.folderBox(dir, doc);
  assert.equal(words.tagName, 'BDI');
  assert.equal(dir.kids.length, 1);
  assert.equal(dir.kids[0].tagName, 'SPAN');
  assert.deepEqual(dir.kids[0].kids, [words]);
  assert.equal(dir.textContent, '', 'nothing of what the box held before');
  const folder = 'docs/archive-of-monthly-expense-reports/fiscal-year/quarter-four/final';
  FR.paintFolder(dir, words, folder, false);
  assert.equal(words.textContent, folder);
  assert.equal(dir.textContent, folder, 'the box\'s text is the folder, as the window test reads it');
  assert.equal(dir.title, folder);
  assert.equal(dir.hasAttribute('data-whole'), false);
  FR.paintFolder(dir, words, '/srv/archive/final', true);
  assert.equal(dir.hasAttribute('data-whole'), true, 'a folder written from the root is marked whole');
  assert.equal(words.textContent, '/srv/archive/final');
  assert.deepEqual(words.kids.map((k) => (k.tagName === '#text' ? k._text : `<${k.tagName.toLowerCase()} ${k.getAttribute('aria-hidden')}>`)),
    ['/srv/', '<wbr true>', 'archive/', '<wbr true>', 'final'], 'it may break after each slash that ends a folder\'s name, not after the root\'s');
  FR.paintFolder(dir, words, 'C:\\data\\final', true);
  assert.deepEqual(words.kids.filter((k) => k.tagName === '#text').map((k) => k._text), ['C:\\', 'data\\', 'final']);
  FR.paintFolder(dir, words, '\\\\server\\share', true);
  assert.deepEqual(words.kids.filter((k) => k.tagName === '#text').map((k) => k._text), ['\\\\server\\', 'share']);
  FR.paintFolder(dir, words, '\\\\server\\share', false);
  assert.deepEqual(words.kids, [], 'the same words not whole are plain words again');
  assert.equal(words.textContent, '\\\\server\\share');
  assert.equal(dir.hasAttribute('data-whole'), false);
  FR.paintFolder(dir, words, '', true);
  assert.equal(words.textContent, '');
  assert.equal(dir.hasAttribute('title'), false, 'no hover without a folder');
  assert.equal(dir.hasAttribute('data-whole'), false);
});

test('a file\'s folder is whole only when the row names the file by its own path from the root', () => {
  assert.equal(FR.isWhole('/srv/archive/final/notes.toml', '/srv/archive/final/notes.toml'), true);
  assert.equal(FR.isWhole('C:\\data\\final\\notes.toml', 'C:\\data\\final\\notes.toml'), true);
  assert.equal(FR.isWhole('\\\\server\\share\\notes.toml', '\\\\server\\share\\notes.toml'), true);
  assert.equal(FR.isWhole('/work/project/docs/notes.toml', 'docs/notes.toml'), false, 'a file in the conversation\'s folder');
  assert.equal(FR.isWhole('docs/notes.toml', 'docs/notes.toml'), false, 'a path the program gave relative');
  assert.equal(FR.isWhole('', ''), false);
  assert.equal(FR.isWhole(undefined, undefined), false);
});

test('chat.js builds the lead and the folder\'s isolate on a Claude Code or OpenCode page only, and paints the folder through them', () => {
  assert.match(PAGE, /\n  const FR = AGENT !== 'Codex' && window\.ToolFileRow \? window\.ToolFileRow : null;\n/, 'as the sheet, for every page but a Codex one');
  assert.match(PAGE, /entry\.dir = el\('span', 'tool-dir'\);\n\s*entry\.dir\.hidden = true;\n\s*if \(FR\) entry\.dirWords = FR\.folderBox\(entry\.dir, document\);\n/);
  assert.match(PAGE, /entry\.head\.append\(entry\.name, entry\.summary, entry\.dir, [^\n]*\);\n(?:[^\n]*\n){1,5}?\s*if \(FR\) entry\.lead = FR\.lead\(entry\.name, entry\.summary, document\);\n\s*entry\.bodyBox = el\('div', 'tool-body'\);/,
    'the lead is made once the row\'s parts are in its head');
  assert.match(PAGE, /const where = item\.file && item\.file\.path \? inFolder\(item\.file\.path\) : '';\n/);
  assert.match(PAGE, /if \(entry\.dirWords\) FR\.paintFolder\(entry\.dir, entry\.dirWords, parts \? parts\.dir : '', !!parts && FR\.isWhole\(item\.file\.path, where\)\);\n\s*else put\(entry\.dir, parts \? parts\.dir : ''\);\n\s*entry\.dir\.hidden = !\(parts && parts\.dir\);/,
    'a Codex page writes its folder as before');
});

test('the page loads the sheet after chat.css and the script before chat.js', () => {
  assert.ok(at('tool-file-row.css') > at('chat.css'), 'its rules win over chat.css\'s for the same parts');
  assert.ok(at('tool-file-row.js') >= 0 && at('tool-file-row.js') < at('chat.js'), 'window.ToolFileRow is there when chat.js starts');
});

test('every rule of the sheet is for a Claude Code or OpenCode page, none for a Codex page', () => {
  const selectors = rules(SHEET).map((r) => r.selector).filter(Boolean).flatMap((s) => s.split(/,(?![^(]*\))/).map((x) => x.trim()));
  assert.ok(selectors.length >= 10);
  for (const s of selectors) assert.ok(s.startsWith(PAGE_BODY) || s.startsWith('body:where(:not([data-agent="Codex"]))'), s);
});

test('on other rows the lead is not a box; the name keeps chat.css\'s weight, and takes the panel\'s quiet ink as its folder does', () => {
  has(`${PAGE_BODY} .tool-lead`, 'display: contents;');
  has('body:where(:not([data-agent="Codex"])) .tool-head .tool-name', 'color: var(--cc-quiet, var(--at-ink-quiet));');
});

test('a file\'s row wraps; its name and file\'s name are one block that keeps its width, grows by little and wraps the name whole', () => {
  has(FILE_HEAD, 'flex-wrap: wrap;', 'row-gap: 0;');
  has(`${FILE_HEAD} > .tool-lead`, 'display: flow-root;', 'flex: 1 1 auto;', 'min-width: 0;', 'max-width: 100%;', 'overflow: hidden;', 'overflow-wrap: anywhere;',
    'text-wrap: pretty;', '-webkit-line-clamp: 5;');
  has(`${PAGE_BODY} .tool-head:has(> .tool-dir:not([hidden]):not([data-whole])) > .tool-lead`, 'flex-basis: calc-size(max-content, max(size, (size - 100% + 6em) * 999));');
  assert.match(SHEET, /@supports \(flex-basis: calc-size\(max-content, size\)\) \{\n {2}body:not\(\[data-agent="Codex"\]\) \.tool-head:has\(> \.tool-dir:not\(\[hidden\]\):not\(\[data-whole\]\)\) > \.tool-lead \{/,
    'only where the page can work out the size of its content');
  has(`${FILE_HEAD} > .tool-lead > .tool-name`, 'margin-right: 3px;');
  has(`${FILE_HEAD} > .tool-lead > .tool-name::after`, 'content: " ";');
  has(`${FILE_HEAD} > .tool-lead > .tool-summary`, 'white-space: normal;');
});

test('the folder takes the rest of the row, one line high, in the quiet ink and the small size, and is cut at its start', () => {
  has(`${DIR}:not([hidden])`, 'display: flex;', 'flex-wrap: wrap;', 'flex: 1000 1 0;', 'min-width: 0;', 'height: 1lh;', 'overflow: hidden;', 'margin-right: 4px;',
    'font-size: calc(var(--vscode-chat-font-size, 13px) * 12 / 13);', 'line-height: 1.5;', 'color: var(--cc-quiet, var(--at-ink-quiet));', 'white-space: normal;');
  has(`${DIR}::before`, 'content: "\\200b" / "";');
  has(`${DIR} > span`, 'flex: 8ch;', 'min-width: 8ch;', 'overflow: hidden;', 'direction: rtl;', 'text-align: left;', 'text-overflow: ellipsis;', 'white-space: nowrap;');
  has(`${DIR}:not([data-whole]) > span`, 'min-width: calc-size(max-content, min(size, 8ch));', 'flex-basis: 0;');
  has(`${DIR} bdi`, 'direction: ltr;');
  assert.ok(!/\.tool-dir\s*\{/.test(SHEET.replace(/\/\*[\s\S]*?\*\//g, '')), 'no rule for the folder\'s box that would show it while it is hidden');
});

test('a folder written from the root is whole, up to four lines, under the row\'s other parts', () => {
  has(`${DIR}[data-whole]:not([hidden])`, 'order: 9;', 'flex: 1 1 100%;', 'height: auto;', 'margin-right: 0;');
  has(`${DIR}[data-whole]::before`, 'content: none;');
  has(`${DIR}[data-whole] > span`, 'display: -webkit-box;', '-webkit-box-orient: vertical;', '-webkit-line-clamp: 4;', 'direction: ltr;', 'white-space: normal;', 'overflow-wrap: anywhere;');
});
