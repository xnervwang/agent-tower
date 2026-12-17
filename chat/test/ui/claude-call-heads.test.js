// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for a call's row and box on a Claude Code page as the Claude Code panel's new look writes them, the parts
 * media/claude-call-heads.js, media/claude-call-heads.css, media/tool-file-row.js and their wiring in media/chat.js
 * take care of: a folder's characters that draw nothing written as \u{XXXX} and boxed; a failed command's and an MCP
 * call's words as one run of text that keeps room for the words at the right of its first line; the dot after an MCP
 * call's name and what the call works on in a part of its own after the tool's words; an MCP call's input under
 * Request a field to a line; a PowerShell call drawn as a Bash call is.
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

const ROOT = path.join(__dirname, '..', '..');
const read = (f) => fs.readFileSync(path.join(ROOT, 'media', f), 'utf8');
const PAGE = read('chat.js');
const HEADS = read('claude-call-heads.css');
const CHAT_CSS = read('chat.css');
const LINES_CSS = read('command-lines.css');
const ch = (cp) => String.fromCodePoint(cp);

/* Just enough of a document for these parts: elements with attributes, data, children and a parent, text nodes. */
function fakeDoc() {
  const doc = {
    createTextNode(t) { return { nodeType: 3, data: String(t), get textContent() { return this.data; } }; },
    createElement(tag) {
      const e = {
        nodeType: 1, tagName: tag.toUpperCase(), ownerDocument: doc, attrs: new Map(), dataset: {}, children: [], parentElement: null, hidden: false, className: '', title: '',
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
          const m = /^:scope > \.([\w-]+)$/.exec(sel);
          if (m) return this.children.find((c) => c.nodeType === 1 && c.className.split(' ').includes(m[1])) || null;
          throw new Error(`fake querySelector: ${sel}`);
        },
      };
      return e;
    },
  };
  return doc;
}

test('a folder\'s characters that draw nothing are written as the panel writes them, the direction turners as before', () => {
  const zw = ch(0x200b);
  assert.equal(FR.visible(`notes${zw}dir`), 'notes\\u{200B}dir', 'a zero width space as \\u{200B}');
  assert.equal(FR.visible(`a${ch(0xfeff)}b${ch(0x2060)}c`), 'a\\u{FEFF}b\\u{2060}c', 'a byte order mark and a word joiner');
  assert.equal(FR.visible(`a\nb\tc${ch(27)}d${ch(1)}e${ch(127)}f`), 'a\u2424b\u2409c\u241Bd\u2401e\u2421f', 'a line break, a tab, Esc, a C0 control and DEL as their pictures');
  assert.equal(FR.visible(`x${ch(0x2028)}y`), 'x\\u{2028}y', 'a line separator');
  const family = `${ch(0x1f468)}${ch(0x200d)}${ch(0x1f469)}${ch(0x200d)}${ch(0x1f467)}`;
  assert.equal(FR.visible(`kids ${family}`), `kids ${family}`, 'an emoji keeps its joiners');
  assert.equal(FR.visible('plain/folder'), 'plain/folder', 'a folder with nothing odd stays as it is');
  assert.equal(FR.visible(FR.escaped(`a${ch(0x202e)}b`)), 'a\\u202Eb', 'a direction turner is still its four-digit escape');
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

test('about() writes what an MCP call works on after the tool\'s words, a space before it, hidden while it has none', () => {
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

test('fields() writes an input of plain fields a field to a line, name and value apart, and leaves any other as it is', () => {
  const doc = fakeDoc();
  const pre = doc.createElement('pre');
  assert.equal(HD.fields(pre, JSON.stringify({ query: 'groceries', region: 'us-west', limit: 3, on: true, x: null }), doc), true);
  assert.deepEqual(pre.children.map((f) => [f.className, f.children.map((c) => [c.className, c.textContent])]), [
    ['field', [['field-name', 'query'], ['field-value', 'groceries']]],
    ['field', [['field-name', 'region'], ['field-value', 'us-west']]],
    ['field', [['field-name', 'limit'], ['field-value', '3']]],
    ['field', [['field-name', 'on'], ['field-value', 'true']]],
    ['field', [['field-name', 'x'], ['field-value', 'null']]],
  ]);
  const first = pre.children;
  HD.fields(pre, JSON.stringify({ query: 'groceries', region: 'us-west', limit: 3, on: true, x: null }), doc);
  assert.equal(pre.children, first, 'the same input is not written again');
  const other = doc.createElement('pre');
  other.textContent = '{"a":{"b":1}}';
  assert.equal(HD.fields(other, '{"a":{"b":1}}', doc), false, 'a field that is not one line of plain words');
  assert.equal(other.textContent, '{"a":{"b":1}}');
  assert.equal(HD.plainFields('{"a":"one\\ntwo"}'), null, 'a value of two lines');
  assert.equal(HD.plainFields('[1,2]'), null, 'not an object');
});

test('the editor\'s problems name the file they are asked for apart from "get diagnostics"', () => {
  const call = (input) => ({ kind: 'tool', name: 'mcp__claude-vscode__getDiagnostics', state: 'running', input: JSON.stringify(input) });
  assert.deepEqual(O.diagnosticsView(call({ uri: 'file:///w/src/bad.ts' })).head, { name: 'Claude-vscode MCP', summary: 'get diagnostics', about: '/w/src/bad.ts' });
  assert.deepEqual(O.diagnosticsView(call({})).head, { name: 'Claude-vscode MCP', summary: 'get diagnostics' }, 'nothing about a file asked for none');
});

test('chat.js gives an MCP call\'s row the tool\'s words alone and writes what it works on, the problems\' file too, after them', () => {
  assert.match(PAGE, /const HD = AGENT !== 'Codex' && window\.ClaudeCallHeads \? window\.ClaudeCallHeads : null;/);
  assert.match(PAGE, /return head \? \{ \.\.\.head, \.\.\.\(HD \? \{ summary: head\.tool \} : \{\}\), mcp: true \} : null;/);
  assert.match(PAGE, /if \(HD && \(mcp \|\| \(problems && !asking\)\)\) \{\n\s*const on = inFolder\(\(mcp \? own\.about : problems\.head\.about\) \|\| ''\);\n\s*HD\.about\(entry\.summary, FR && AGENT === 'Claude Code' \? FR\.escaped\(on\) : on, document\);\n\s*HD\.together\(entry\.summary, entry\.summary\.textContent\);/);
  assert.match(PAGE, /if \(FR\) entry\.lead = FR\.lead\(entry\.name, entry\.summary, document\);/);
  assert.match(PAGE, /put\(entry\.exit, code == null \? '' : `Exit code \$\{code\}`\);\n(?:\s*\/\*[^\n]*\*\/\n)?\s*if \(HD\) HD\.beside\(entry\.lead, code == null \? '' : `Exit code \$\{code\}`\);/);
  assert.match(PAGE, /if \(HD && mcp && prompt == null\) HD\.fields\(entry\.inPre, item\.input, document\);/, 'its input under Request a field to a line');
});

test('a PowerShell call is a shell call, its row open on its command after ">" and its silence the panel\'s', () => {
  assert.equal(P.isShell('PowerShell'), true);
  assert.equal(P.isShell('Grep'), false);
  assert.equal(P.exitCode('PowerShell', 'Exit code 1\nGet-Item : no such path'), null, 'its exit line stays in its output, which draws it first');
  assert.equal(P.exitCode('Bash', 'Exit code 1\nboom'), 1);
  assert.match(PAGE, /'Claude Code': \/\^\\\(\(\?:Bash\|PowerShell\) completed with no output\\\)\$\//);
  assert.match(LINES_CSS, /\.tool\.cc-shell\[data-tool="PowerShell"\] \.tool-in pre::before \{\n\s*content: '> ';/);
});

test('the dot after an MCP call\'s name and the problems\' ends the name\'s run, read out as a colon on an MCP call\'s', () => {
  assert.match(CHAT_CSS, /body \.tool\.mcp-row > \.tool-head:has\(> \.tool-lead > \.tool-summary:not\(:empty\)\) \.tool-name::after \{\n\s*content: '\\00a0\\00b7\\0020' \/ ': ';/);
  assert.match(CHAT_CSS, /body \.tool\.diag-row > \.tool-head \.tool-name::after \{\n\s*content: '\\00a0\\00b7\\0020';/);
  assert.doesNotMatch(CHAT_CSS, /\.tool\.(?:mcp|diag)-row > \.tool-head \.tool-summary(?::not\(:empty\))?::before/, 'no dot before the tool\'s words');
});

test('the run of a failed command\'s and an MCP call\'s words, and the room its first line keeps', () => {
  assert.match(HEADS, /:where\(\.tool\.cc-shell > \.tool-head:has\(> \.exit-code:not\(\[hidden\]\)\), \.tool\.mcp-call > \.tool-head\) > \.tool-lead \{\n\s*display: flow-root;[\s\S]*?text-wrap: pretty;/);
  assert.match(HEADS, /\.tool-summary\[data-together\] \{\n\s*display: inline-block;/);
  assert.match(HEADS, /\.tool-about \{\n\s*font-size: calc\(var\(--vscode-chat-font-size, 13px\) \* 12 \/ 13\);\n\s*font-weight: 400;/);
  assert.match(HEADS, /display: grid;\n\s*grid-template-columns: minmax\(0, 1fr\) auto;/);
  assert.equal((HEADS.match(/:has\(> \.exit-code:not\(\[hidden\]\)\):not\(:has\(> \.from-sub:not\(\[hidden\]\)\)\)/g) || []).length, 5,
    'a row that names the subagent it came from keeps its parts in a line');
  assert.match(HEADS, /grid-area: 1 \/ 1 \/ auto \/ -1;\n\s*text-wrap: wrap;/);
  assert.match(HEADS, /float: right;\n\s*height: 1px;\n\s*margin-left: 8px;\n\s*visibility: hidden;/);
  assert.match(HEADS, /content: attr\(data-beside\) \/ "";/);
  assert.match(HEADS, /content: "Request" \/ "";/);
  assert.match(HEADS, /\.tool-request \.thought-caret \{\n\s*position: relative;\n\s*top: 1px;/);
});

test('an MCP call\'s input and result under Request show no IN and no OUT, the input a table of fields', () => {
  assert.match(HEADS, /\.tool\.mcp-call\.req-open > \.tool-body > :is\(\.tool-in, \.tool-out\) > \.tool-row-label \{\n\s*position: absolute;[\s\S]*?clip-path: inset\(50%\);/);
  assert.match(HEADS, /pre\[data-fields\] \{\n\s*display: table;/);
  assert.match(HEADS, /\.field > \.field-value \{\n\s*display: table-cell;\n\s*padding-left: 2ch;/);
  assert.match(HEADS, /\.field > \.field-name \{[\s\S]*?color: var\(--cc-quiet, var\(--at-ink-quiet\)\);\n\s*font-family: var\(--at-page-font\);/);
});

test('the page loads the sheet after the ones whose rules it replaces and the script before chat.js', () => {
  for (const f of ['tool-file-row.css', 'claude-row-look.css', 'claude-call-box.css', 'claude-call-marks.css']) assert.ok(at('claude-call-heads.css') > at(f) && at(f) >= 0, f);
  assert.ok(at('claude-call-heads.js') >= 0 && at('claude-call-heads.js') < at('chat.js'));
});
