// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The extension's chat page follows the official Claude Code panel's design for call rows and boxes when the page
 * connects to Claude Code. These tests cover media/claude-call-heads.js, media/claude-call-heads.css,
 * media/tool-file-row.js and their wiring in media/chat.js. The page shows each nonprinting character in a folder name
 * as a boxed \u{XXXX} escape. Failed commands and MCP calls each use a single text run with room for the text at the
 * right of the first line. For an MCP call, a dot ends the call name, and what the call works on goes in a separate
 * element after the tool text. Under Request, the page shows one MCP input field per line. It renders PowerShell calls
 * the same way as Bash calls.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const FR = require('../../media/tool-file-row.js');
const HD = require('../../media/claude-call-heads.js');
const O = require('../../media/agent-own.js');
const P = require('../../media/chat.js');
const { at } = require('./page-order');
const chatText = require('./page-text');

const ROOT = path.join(__dirname, '..', '..');
const read = (f) => fs.readFileSync(path.join(ROOT, 'media', f), 'utf8');
const PAGE = chatText.script();
const HEADS = read('claude-call-heads.css');
const CHAT_CSS = chatText.style();
const LINES_CSS = read('command-lines.css');
const ch = (cp) => String.fromCodePoint(cp);

/* A minimal document for the functions under test: elements with attributes, data, children and a parent, and text
   nodes. */
function fakeDoc() {
  const doc = {
    createTextNode(t) { return { nodeType: 3, data: String(t), get textContent() { return this.data; } }; },
    createElement(tag) {
      const e = {
        nodeType: 1, tagName: tag.toUpperCase(), ownerDocument: doc, attrs: new Map(), dataset: {}, children: [], parentElement: null, hidden: false, className: '', title: '',
        style: { props: new Map(), setProperty(k, v) { this.props.set(k, v); } }, listeners: new Map(),
        addEventListener(type, fn) { this.listeners.set(type, fn); },
        click() { const fn = this.listeners.get('click'); if (fn) fn({ stopPropagation() {} }); },
        get classList() {
          const e = this;
          const list = () => e.className.split(' ').filter(Boolean);
          return { contains: (k) => list().includes(k), add: (k) => { if (!list().includes(k)) e.className = [...list(), k].join(' '); },
            remove: (k) => { e.className = list().filter((x) => x !== k).join(' '); }, toggle(k, on) { if (on) this.add(k); else this.remove(k); return !!on; } };
        },
        setAttribute(k, v) { this.attrs.set(k, String(v)); },
        hasAttribute(k) { return this.attrs.has(k); },
        removeAttribute(k) { this.attrs.delete(k); if (k === 'title') this.title = ''; },
        toggleAttribute(k, on) { if (on) this.attrs.set(k, ''); else this.attrs.delete(k); return !!on; },
        get firstChild() { return this.children[0] || null; },
        set textContent(v) { this.children = v === '' ? [] : [doc.createTextNode(v)]; },
        get textContent() { return this.children.map((c) => (typeof c === 'string' ? c : c.textContent)).join(''); },
        replaceChildren(...n) { this.children = n.map((c) => (typeof c === 'string' ? doc.createTextNode(c) : c)); for (const c of this.children) if (c.nodeType === 1) c.parentElement = this; },
        append(...n) { for (const c of n) { const x = typeof c === 'string' ? doc.createTextNode(c) : c; this.children.push(x); if (x.nodeType === 1) x.parentElement = this; } },
        after(...n) {
          const p = this.parentElement;
          const i = p.children.indexOf(this);
          const xs = n.map((c) => (typeof c === 'string' ? doc.createTextNode(c) : c));
          p.children.splice(i + 1, 0, ...xs);
          for (const x of xs) if (x.nodeType === 1) x.parentElement = p;
        },
        querySelector(sel) {
          if (sel === '[data-odd]') return this.children.find((c) => c.nodeType === 1 && c.hasAttribute('data-odd')) || null;
          const has = (c, list) => c.nodeType === 1 && list.every((k) => c.className.split(' ').includes(k));
          const m = /^:scope > ((?:\.[\w-]+)+)$/.exec(sel);
          if (m) return this.children.find((c) => has(c, m[1].slice(1).split('.'))) || null;
          const d = /^((?:\.[\w-]+)+)$/.exec(sel);
          if (d) { const list = d[1].slice(1).split('.'); const walk = (e) => { for (const c of e.children || []) { if (has(c, list)) return c; const x = c.nodeType === 1 ? walk(c) : null; if (x) return x; } return null; }; return walk(this); }
          throw new Error(`fake querySelector: ${sel}`);
        },
      };
      return e;
    },
  };
  return doc;
}

test('a folder\'s invisible characters are written as the panel writes them, a direction turner as its four-digit escape', () => {
  const zw = ch(0x200b);
  assert.equal(FR.visible(`notes${zw}dir`), 'notes\\u{200B}dir', 'a zero width space as \\u{200B}');
  assert.equal(FR.visible(`a${ch(0xfeff)}b${ch(0x2060)}c`), 'a\\u{FEFF}b\\u{2060}c', 'a byte order mark and a word joiner');
  assert.equal(FR.visible(`a\nb\tc${ch(27)}d${ch(1)}e${ch(127)}f`), 'a\u2424b\u2409c\u241Bd\u2401e\u2421f', 'a line break, a tab, Esc, a C0 control and DEL as their pictures');
  assert.equal(FR.visible(`x${ch(0x2028)}y`), 'x\\u{2028}y', 'a line separator');
  const family = `${ch(0x1f468)}${ch(0x200d)}${ch(0x1f469)}${ch(0x200d)}${ch(0x1f467)}`;
  assert.equal(FR.visible(`kids ${family}`), `kids ${family}`, 'an emoji keeps its joiners');
  assert.equal(FR.visible('plain/folder'), 'plain/folder', 'a folder with nothing odd stays as it is');
  assert.equal(FR.visible(FR.escaped(`a${ch(0x202e)}b`)), 'a\\u202Eb', 'a direction turner is written as its four-digit escape');
});

test('paintFolder() boxes each escape of a Claude Code page\'s folder, and writes the hover the same way', () => {
  const doc = fakeDoc();
  const dir = doc.createElement('span');
  const words = doc.createElement('bdi');
  FR.paintFolder(dir, words, `notes${ch(0x200b)}dir`, false, true);
  assert.equal(words.textContent, 'notes\\u{200B}dir');
  assert.equal(dir.title, 'notes\\u{200B}dir');
  const boxes = words.children.filter((c) => c.nodeType === 1);
  assert.deepEqual(boxes.map((b) => [b.hasAttribute('data-odd'), b.textContent]), [[true, '\\u{200B}']]);
  const off = doc.createElement('bdi');
  FR.paintFolder(doc.createElement('span'), off, `notes${ch(0x200b)}dir`, false, false);
  assert.equal(off.textContent, `notes${ch(0x200b)}dir`, 'another page writes it as it is');
});

test('a folder boxes at most BOXES_MAX escapes, the rest as plain words', () => {
  const runs = FR.folderRuns('\\u{200B}x'.repeat(FR.BOXES_MAX + 5));
  assert.equal(runs.filter((r, k) => k % 2 === 1).length, FR.BOXES_MAX);
  assert.ok(runs[runs.length - 1].includes('\\u{200B}'), 'the escapes after them are in the last run of words');
});

test('about() writes an MCP call\'s target after the tool\'s text with a space before it, and hides the part while there is no target', () => {
  const doc = fakeDoc();
  const lead = doc.createElement('span');
  const name = doc.createElement('span');
  const summary = doc.createElement('span');
  lead.append(name, summary);
  assert.equal(HD.about(summary, '', doc), null, 'a row with nothing to write has no part for it');
  const box = HD.about(summary, 'groceries', doc);
  assert.equal(box.className, 'tool-about');
  assert.deepEqual(lead.children.map((c) => c.textContent), ['', '', ' ', 'groceries'], 'a space and the part, after the tool\'s words');
  assert.equal(HD.about(summary, 'other', doc), box, 'the same part once made');
  HD.about(summary, '', doc);
  assert.equal(box.hidden, true);
});

test('together() keeps the tool\'s words together while they are TOGETHER characters or fewer; beside() sets what the first line keeps room for', () => {
  const doc = fakeDoc();
  const s = doc.createElement('span');
  HD.together(s, 'get diagnostics');
  assert.equal(s.hasAttribute('data-together'), true);
  HD.together(s, 'x'.repeat(HD.TOGETHER + 1));
  assert.equal(s.hasAttribute('data-together'), false);
  HD.together(s, 'x'.repeat(HD.TOGETHER));
  assert.equal(s.hasAttribute('data-together'), true);
  const lead = doc.createElement('span');
  HD.beside(lead, 'Exit code 1');
  assert.equal(lead.dataset.beside, 'Exit code 1');
  HD.beside(lead, '');
  assert.equal('beside' in lead.dataset, false);
});

test('fields() writes an input a field to a line, its name, a space and its value, and leaves any other as it is', () => {
  const doc = fakeDoc();
  const pre = doc.createElement('pre');
  const input = { query: 'groceries', limit: 3, on: true, x: null, nested: { a: 1 }, blank: ' ', lines: 'one\ntwo' };
  assert.equal(HD.fields(pre, JSON.stringify(input), doc), true);
  const words = (f) => f.children.map((c) => c.textContent).join('');
  assert.deepEqual(pre.children.map(words), ['query groceries', 'limit 3', 'on true', 'x null', 'nested {"a":1}', 'blank " "', 'lines one\ntwo'],
    'a value that is not text, or is only blanks, is written as JSON; other text is written unchanged');
  assert.deepEqual(pre.children.map((f) => [f.className, f.children[0].className, f.children[0].children[0].textContent]).slice(0, 1), [['field', 'field-name', 'query']]);
  const first = pre.children;
  HD.fields(pre, JSON.stringify(input), doc);
  assert.equal(pre.children, first, 'the same input is not written again');
  const other = doc.createElement('pre');
  other.textContent = '[1,2]';
  assert.equal(HD.fields(other, '[1,2]', doc), false, 'not an object');
  assert.equal(other.textContent, '[1,2]');
  assert.equal(HD.plainFields('{"a":"' + 'x'.repeat(HD.LISTED * 20) + '"}')[0][1].length, 1001, 'a value is cut at 1000 characters with an ellipsis');
});

test('fields() puts the names in a column as the panel does: up to 16 characters, or 28 of plain ASCII where the page is wide', () => {
  const doc = fakeDoc();
  const pre = doc.createElement('pre');
  const measure = (n) => n.length * 0.5;
  HD.fields(pre, JSON.stringify({ query: 'q', include_archived_rates: true, a_name_far_too_long_for_any_column: 'x', ['r\u00e9gion']: 'y' }), doc, { measure });
  assert.deepEqual(pre.children.map((f) => [f.hasAttribute('data-past'), f.hasAttribute('data-wide')]), [[false, true], [true, true], [true, false], [true, false]]);
  assert.deepEqual([...pre.children[0].style.props], [['--names', 'calc(2.50em + 2ch)'], ['--all-names', 'calc(11.00em + 2ch)']],
    'the name column, for names of up to 16 characters and for plain ASCII names of up to 28, is as wide as the widest name plus 2ch');
  assert.deepEqual(HD.columns(['ab', 'abcd'], null), { names: '4ch', all: '4ch' }, 'without a measure, the longest name\'s length in ch');
});

test('fields() shows the first 4 of more than 60 fields, each on one row, and folds the rest under a count that unfolds them and then reads Show less', () => {
  const doc = fakeDoc();
  const row = doc.createElement('div');
  const pre = doc.createElement('pre');
  row.append(pre);
  let opened = 0;
  const input = Object.fromEntries(Array.from({ length: 62 }, (_, i) => [`field${i + 1}`, i === 1 ? 'two\n\tlines' : `value ${i + 1}`]));
  HD.fields(pre, JSON.stringify(input), doc, { visible: FR.visible, open: () => { opened += 1; } });
  assert.equal(pre.children.length, HD.LISTED + 1, 'sixty fields and an ellipsis');
  assert.ok(pre.children.slice(0, HD.LISTED).every((f) => f.hasAttribute('data-one')), 'each value on one row');
  assert.equal(pre.children[1].textContent, 'field2 two \u2424 \u2409lines', 'its new lines and tabs written as their pictures, a new line\'s with a space at each side');
  assert.deepEqual(pre.children.map((f) => f.hidden).filter((h) => !h).length, HD.SHOWN);
  assert.equal(pre.children[HD.LISTED].textContent, '\u2026');
  const foot = row.querySelector(':scope > .out-foot.in-foot');
  assert.ok(foot && !foot.hidden, 'a foot after the fields');
  const [count, open] = foot.children;
  assert.deepEqual([count.className, count.textContent, open.className, open.textContent], ['out-more', '56 more fields', 'out-open', 'Open in editor']);
  count.click();
  assert.deepEqual([pre.children.every((f) => !f.hidden), count.textContent], [true, 'Show less']);
  count.click();
  assert.deepEqual([pre.children.filter((f) => !f.hidden).length, count.textContent], [HD.SHOWN, '56 more fields']);
  open.click();
  assert.equal(opened, 1, 'Open in editor opens the whole input');
  HD.fields(pre, JSON.stringify({ a: 1, b: 'two\nlines' }), doc, { visible: FR.visible });
  assert.equal(foot.hidden, true, 'an input of few fields has no foot');
  assert.deepEqual([pre.children[1].hasAttribute('data-one'), pre.children[1].textContent], [false, 'b two\nlines'], 'and its values whole');
});

test('the editor\'s problems name the file they are asked for apart from "get diagnostics"', () => {
  const call = (input) => ({ kind: 'tool', name: 'mcp__claude-vscode__getDiagnostics', state: 'running', input: JSON.stringify(input) });
  assert.deepEqual(O.diagnosticsView(call({ uri: 'file:///w/src/bad.ts' })).head, { name: 'Claude-vscode MCP', summary: 'get diagnostics', about: '/w/src/bad.ts' });
  assert.deepEqual(O.diagnosticsView(call({})).head, { name: 'Claude-vscode MCP', summary: 'get diagnostics' }, 'nothing about a file asked for none');
});

test('chat.js gives an MCP call\'s row the tool\'s words alone and writes what it works on, the problems\' file too, after them', () => {
  assert.match(PAGE, /const HD = LOOK === 'panel' && window\.ClaudeCallHeads \? window\.ClaudeCallHeads : null;/);
  assert.match(PAGE, /return head \? \{ \.\.\.head, \.\.\.\(HD \? \{ summary: head\.tool \} : \{\}\), mcp: true \} : null;/);
  assert.match(PAGE, /if \(HD && \(mcp \|\| \(problems && !asking\)\)\) \{\n\s*const on = inFolder\(\(mcp \? own\.about : problems\.head\.about\) \|\| ''\);\n\s*const escapeOn = hook\('escapedWords'\);\n\s*HD\.about\(entry\.summary, escapeOn \? escapeOn\(on\) : on, document\);\n\s*HD\.together\(entry\.summary, entry\.summary\.textContent\);/);
  assert.match(PAGE, /function escapedWords\(on\) \{\n\s*return FR \? FR\.escaped\(on\) : on;/, 'escaped on a Claude Code page, as its other words are');
  assert.match(PAGE, /function escapedWords\(on\) \{\n\s*return FR \? FR\.escaped\(on\) : on;/, 'escaped on a Claude Code page, as its other words are');
  assert.match(PAGE, /if \(FR\) entry\.lead = FR\.lead\(entry\.name, entry\.summary, document\);/);
  assert.match(PAGE, /put\(entry\.exit, shown == null \? '' : `Exit code \$\{shown\}`\);\n(?:\s*\/\*[^\n]*\*\/\n)?\s*if \(HD\) HD\.beside\(entry\.lead, shown == null \? '' : `Exit code \$\{shown\}`\);/);
});

test('a PowerShell call is a shell call, its row open on its command after ">" and its silence the panel\'s', () => {
  assert.equal(P.isShell('PowerShell'), true);
  assert.equal(P.isShell('Grep'), false);
  assert.equal(P.exitCode('PowerShell', 'Exit code 1\nGet-Item : no such path'), null, 'its exit line stays in its output, which draws it first');
  assert.equal(P.exitCode('Bash', 'Exit code 1\nboom'), 1);
  assert.match(PAGE, /'Claude Code': \/\^\\\(\(\?:Bash\|PowerShell\) completed with no output\\\)\$\//);
  assert.match(LINES_CSS, /\.tool\.cc-shell\[data-tool="PowerShell"\] \.tool-in pre::before \{\n\s*content: '> ';/);
});

test('the dot after an MCP call\'s name and the problems\' ends the name\'s run, read out as a colon on an MCP call\'s row', () => {
  assert.match(CHAT_CSS, /body \.tool\.mcp-row > \.tool-head:has\(> \.tool-lead > \.tool-summary:not\(:empty\)\) \.tool-name::after \{\n\s*content: '\\00a0\\00b7\\0020' \/ ': ';/);
  assert.match(CHAT_CSS, /body \.tool\.diag-row > \.tool-head \.tool-name::after \{\n\s*content: '\\00a0\\00b7\\0020';/);
  assert.doesNotMatch(CHAT_CSS, /\.tool\.(?:mcp|diag)-row > \.tool-head \.tool-summary(?::not\(:empty\))?::before/, 'no dot before the tool\'s words');
});

test('the run of a failed command\'s and an MCP call\'s words, and the room its first line keeps', () => {
  assert.match(HEADS, /:where\(\.tool\.cc-shell > \.tool-head:has\(> \.exit-code:not\(\[hidden\]\)\), \.tool\.mcp-call > \.tool-head\) > \.tool-lead \{\n\s*display: flow-root;[\s\S]*?text-wrap: pretty;/);
  assert.match(HEADS, /\.tool-summary\[data-together\] \{\n\s*display: inline-block;/);
  assert.match(HEADS, /\.tool-about \{\n\s*font-size: calc\(var\(--vscode-chat-font-size, 13px\) \* 12 \/ 13\);\n\s*font-weight: 400;/);
  assert.match(HEADS, /display: grid;\n\s*grid-template-columns: minmax\(0, 1fr\) auto;/);
  assert.equal((HEADS.match(/:has\(> \.exit-code:not\(\[hidden\]\)\):not\(:has\(> \.from-sub:not\(\[hidden\]\)\)\)/g) || []).length, 8,
    'a row that names its subagent keeps its parts on one line');
  assert.match(HEADS, /grid-area: 1 \/ 1 \/ auto \/ -1;\n\s*text-wrap: wrap;/);
  assert.match(HEADS, /float: right;\n\s*height: 1px;\n\s*margin-left: 8px;\n\s*visibility: hidden;/);
  assert.match(HEADS, /content: attr\(data-beside\) \/ "";/);
  assert.match(HEADS, /content: "Request" \/ "";/);
  assert.match(HEADS, /\.tool-request \.thought-caret \{\n\s*position: relative;\n\s*top: 1px;/);
});

test('an MCP call\'s input and result under Request show no IN and no OUT, the input a field to a line, the names in a column', () => {
  assert.match(HEADS, /:is\(\.tool\.mcp-call\.req-open, \.tool\.call-fields\) > \.tool-body > :is\(\.tool-in, \.tool-out\) > \.tool-row-label \{\n\s*position: absolute;[\s\S]*?clip-path: inset\(50%\);/,
    'and so does a call whose fields are listed (claude-call-says.js)');
  assert.match(HEADS, /pre\[data-fields\] > \.field \{\n\s*--column: max\(clamp\(0px, \(100vw - 120px - var\(--names\) - 12ch\) \* 999, var\(--names\)\), clamp\(0px, \(100vw - 120px - var\(--all-names\) - 30ch\) \* 999, var\(--all-names\)\)\);\n\s*display: block;\n\s*min-height: 1lh;\n\s*padding-left: var\(--column\);/);
  assert.match(HEADS, /\.field > \.field-name \{\n\s*float: left;\n\s*min-width: var\(--column\);\n\s*margin-left: calc\(-1 \* var\(--column\)\);\n\s*white-space: pre;\n\s*color: var\(--cc-quiet, var\(--at-ink-quiet\)\);/);
  assert.match(HEADS, /\.field > \.field-name > span \{\n\s*font-family: var\(--at-page-font\);/);
  assert.match(HEADS, /\.field\[data-past\] > \.field-name \{\n\s*display: inline;\n\s*float: none;/);
  assert.match(HEADS, /\.field\[data-past\]\[data-wide\] > \.field-name \{\n\s*display: inline-block;\n\s*white-space: pre;/);
  assert.match(HEADS, /> \.in-foot > \.out-more \{\n\s*margin-left: -4px;/);
  assert.match(HEADS, /pre\[data-fields\] > \.field\[data-one\] \{\n\s*overflow: clip;\n\s*white-space: pre;\n\s*text-overflow: ellipsis;/);
  assert.match(HEADS, /pre\[data-fields\]\[data-unfolded\] > \.field\[data-one\] \{\n\s*white-space: pre-wrap;/);
  assert.match(PAGE, /HD\.fields\(entry\.inPre, item\.input, document, \{ measure: nameWidth, visible: FR && FR\.visible, open: \(\) => api\.postMessage\(\{ type: 'openToolPart', itemId: item\.id, part: 'input' \}\) \}\);/);
});

test('the page loads the sheet after the ones whose rules it replaces and the script before chat.js', () => {
  for (const f of ['tool-file-row.css', 'claude-row-look.css', 'claude-call-box.css', 'claude-call-marks.css']) assert.ok(at('claude-call-heads.css') > at(f) && at(f) >= 0, f);
  assert.ok(at('claude-call-heads.js') >= 0 && at('claude-call-heads.js') < at('chat.js'));
});

test("a failed command's row keeps Copy command, the arrow and the exit code apart", () => {
  const scoped = HEADS.slice(HEADS.indexOf('@supports (anchor-scope: all) {'));
  assert.match(scoped, /^@supports \(anchor-scope: all\) \{\n[\s\S]*?\.tool\.cc-shell > \.tool-head:has\(> \.exit-code:not\(\[hidden\]\)\) \{\n\s*anchor-scope: --row-end, --row-name, --row-folder;\n\s*\}\n\s*body\[data-look="panel"\] \.tool\.cc-shell > \.tool-head:not\(:has\(> \.from-sub:not\(\[hidden\]\)\)\) > \.exit-code:not\(\[hidden\]\) \{\n\s*anchor-name: --row-end;/,
    'Copy command is placed by the exit code, which comes after the arrow in the row\'s markup');
  assert.ok(PAGE.indexOf("el('span', 'chev'), entry.exit,") > 0, 'the exit code after the arrow, so that the row\'s last part carries the --row-end anchor');
  const shut = 'body[data-look="panel"] .tool.cc-shell.shut-row:not(.open) > .tool-head:has(> .exit-code:not([hidden])):not(:has(> .from-sub:not([hidden])))';
  const rule = (sel) => { const i = HEADS.indexOf(`${sel} {`); assert.ok(i >= 0, sel); return HEADS.slice(i, HEADS.indexOf('}', i)); };
  assert.match(rule(shut), /grid-template-columns: minmax\(0, 1fr\) auto auto;/, 'folded, a column for the arrow after the exit code');
  assert.match(rule(`${shut} > .chev`), /grid-area: 1 \/ 3;/);
  assert.match(rule(`${shut} > .tool-lead::before`), /padding-right: calc\(\.5em \+ 13px\);/, 'and its first line keeps room for the arrow too');
});
