// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for three ways into a call's result or file that a Claude Code page's rows give, as the Claude Code panel's new
 * look gives them:
 *
 *   - a Grep's and a Glob's count at the row's right ("3 lines", "4 files"), counted by the engine
 *     (src/engines/claude/search-count.js), a button that opens the whole result in an editor tab
 *     (media/claude-search-count.js);
 *   - a NotebookEdit's row named "Edit notebook cell", its notebook's name and cell a link that opens the notebook
 *     (media/claude-notebook-row.js, src/ui/view-model.js fileOf);
 *   - a background Bash's line "Started in the background" with Show output at its right while the command runs,
 *     which opens the agent map on the task (media/claude-bg-started.js, painted by media/claude-monitor-started.js).
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const vm = require('../../src/ui/view-model.js');
const SCT = require('../../media/claude-search-count.js');
const NBR = require('../../media/claude-notebook-row.js');
const BGS = require('../../media/claude-bg-started.js');
const MST = require('../../media/claude-monitor-started.js');
const { at } = require('./page-order');

const ROOT = path.join(__dirname, '..', '..', '..');
const M = require(path.join(ROOT, 'src', 'engines', 'claude', 'mapper.js'));
const H = require(path.join(ROOT, 'src', 'engines', 'claude', 'history.js'));
const { searchCountOf } = require(path.join(ROOT, 'src', 'engines', 'claude', 'search-count.js'));
const MEDIA = path.join(ROOT, 'chat', 'media');
const PAGE = fs.readFileSync(path.join(MEDIA, 'chat.js'), 'utf8');
const PANEL = fs.readFileSync(path.join(ROOT, 'chat', 'src', 'ui', 'chat-panel.js'), 'utf8');
const STARTED_CSS = fs.readFileSync(path.join(MEDIA, 'claude-monitor-started.css'), 'utf8');
const NOTEBOOK_CSS = fs.readFileSync(path.join(MEDIA, 'claude-notebook-row.css'), 'utf8');
const T = 1700000000000;
const SID = '8a1b2c3d-4e5f-4a6b-9c7d-0e1f2a3b4c5d';

/* ---------- a Grep's and a Glob's count ---------- */

const SEARCHES = [
  { name: 'Grep', input: { pattern: 'def total', path: '/w/books/expenses', output_mode: 'content' },
    content: 'expenses/sum.py:4:def total(rows):\nexpenses/sum.py:9:def total_by(kind):\nexpenses/cli.py:2:from sum import total', meta: { mode: 'content', numFiles: 2, numLines: 3 },
    search: { words: '3 lines', opens: true } },
  { name: 'Grep', input: { pattern: 'import' },
    content: 'Found 4 files\nexpenses/a.py\nexpenses/b.py\nexpenses/c.py\nexpenses/d.py', meta: { mode: 'files_with_matches', numFiles: 4, filenames: ['a', 'b', 'c', 'd'] },
    search: { words: '4 files', opens: true } },
  { name: 'Grep', input: { pattern: 'total', output_mode: 'count' },
    content: 'expenses/sum.py:9\nexpenses/cli.py:3\n\nFound 12 total occurrences across 2 files.', meta: { mode: 'count', numFiles: 2, numMatches: 12 },
    search: { words: '12 matches', opens: true } },
  { name: 'Grep', input: { pattern: 'nothing here' }, content: 'No matches found', meta: { mode: 'files_with_matches', numFiles: 0, filenames: [] },
    search: { words: 'No matches found', opens: false } },
  { name: 'Glob', input: { pattern: '**/*.py', path: '/w/books/tests' },
    content: '/w/books/tests/a.py\n/w/books/tests/b.py\n/w/books/tests/c.py\n/w/books/tests/d.py', meta: { filenames: ['a', 'b', 'c', 'd'], numFiles: 4, truncated: false },
    search: { words: '4 files', opens: true } },
  { name: 'Glob', input: { pattern: '*.nope' }, content: 'No files found', meta: { filenames: [], numFiles: 0, truncated: false },
    search: { words: 'No files found', opens: false } },
];

test('the engine counts what a Grep or a Glob found as the panel words it', () => {
  for (const c of SEARCHES) assert.deepEqual(searchCountOf(c.name, c.content, c.meta, false), c.search, `${c.name} ${c.content.split('\n')[0]}`);
  assert.deepEqual(searchCountOf('Grep', 'a.py:1:x', { mode: 'content' }, false), { words: '1 line', opens: true }, 'one line');
  assert.deepEqual(searchCountOf('Glob', 'only.py', {}, false), { words: '1 file', opens: true }, 'one file');
  assert.deepEqual(searchCountOf('Grep', 'Found 1 file\na.py', null, false), { words: '1 file', opens: true }, 'a list of files without the program\'s account');
  assert.deepEqual(searchCountOf('Glob', 'a.py\nb.py\n(Results are truncated. Consider using a more specific path or pattern.)', { numFiles: 2, truncated: true }, false),
    { words: 'First 2 files', opens: true }, 'a list the program cut short');
  assert.deepEqual(searchCountOf('Grep', 'Found 2 files limit: 2\na.py\nb.py', { mode: 'files_with_matches', numFiles: 2, totalFiles: 5 }, false),
    { words: 'First 2 files', opens: true }, 'a list of files cut short at its limit');
  assert.deepEqual(searchCountOf('Grep', 'a.py:1:x\nb.py:2:y\n\n[Showing results with pagination = limit: 2]', { mode: 'content' }, false), { words: '2 lines', opens: true },
    'the note of a page of results is not a line found');
  assert.deepEqual(searchCountOf('Grep', 'No matches found\n\nFound 0 total occurrences across 0 files.', { mode: 'count', numFiles: 0, numMatches: 0 }, false),
    { words: 'No matches found', opens: false });
});

test('the engine counts nothing for a failed search, an empty one, or any other call', () => {
  assert.equal(searchCountOf('Grep', 'Path does not exist', {}, true), null);
  assert.equal(searchCountOf('Glob', '   ', {}, false), null);
  assert.equal(searchCountOf('Read', '1\tx', {}, false), null);
  assert.equal(searchCountOf('grep', 'a', {}, false), null, 'OpenCode\'s grep is not Claude Code\'s');
});

const callRecord = (id, name, input) => ({ type: 'assistant', session_id: SID, parent_tool_use_id: null,
  message: { id: `msg_${id}`, role: 'assistant', content: [{ type: 'tool_use', id, name, input }] } });
const resultRecord = (id, content, meta) => ({ type: 'user', session_id: SID, parent_tool_use_id: null,
  message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, content }] }, tool_use_result: meta });

test('while the conversation runs, a Grep\'s and a Glob\'s result carry the count, which the row says at its right', () => {
  const m = M.createMapper({ now: () => T, jobs: null, durable: () => [] });
  m.startTurn('turn-1');
  const evs = [{ type: 'turnStart', turnId: 'turn-1', at: T }];
  SEARCHES.forEach((c, i) => evs.push(...m.feed(callRecord(`toolu_s${i}`, c.name, c.input)), ...m.feed(resultRecord(`toolu_s${i}`, c.content, c.meta))));
  assert.deepEqual(evs.filter((e) => e.type === 'toolResult').map((e) => e.display && e.display.search), SEARCHES.map((c) => c.search));
  let s = vm.reduce(vm.initialState(), { type: 'ui.agent', engine: 'claude' });
  s = vm.reduceAll(evs, s, T + 2);
  const rows = s.items.filter((i) => i.kind === 'tool' && ['Grep', 'Glob'].includes(i.name));
  assert.deepEqual(rows.map(SCT.endOf), SEARCHES.map((c) => c.search), 'the page keeps it on the row');
});

test('a conversation opened again reads the same counts from its transcript', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'search-count-'));
  const file = path.join(dir, `${SID}.jsonl`);
  const when = (ms) => new Date(T + ms).toISOString();
  let n = 0;
  const rec = (ms, o) => JSON.stringify({ sessionId: SID, cwd: '/w/books', uuid: `u-${++n}`, timestamp: when(ms), ...o });
  const lines = [rec(0, { type: 'user', message: { role: 'user', content: [{ type: 'text', text: 'Search the books.' }] }, origin: { kind: 'human' } })];
  SEARCHES.forEach((c, i) => {
    const { message } = callRecord(`toolu_h${i}`, c.name, c.input);
    lines.push(rec(100 + i * 10, { type: 'assistant', message: { ...message, stop_reason: 'tool_use', usage: { input_tokens: 1, output_tokens: 1, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 } } }));
    lines.push(rec(105 + i * 10, { type: 'user', message: resultRecord(`toolu_h${i}`, c.content, c.meta).message, toolUseResult: c.meta }));
  });
  fs.writeFileSync(file, `${lines.join('\n')}\n`);
  try {
    const evs = await H.historyOf(file);
    assert.deepEqual(evs.filter((e) => e.type === 'toolResult').map((e) => e.display && e.display.search), SEARCHES.map((c) => c.search));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

/* An element as SCT.mark() and chat.js touch it: its dataset, attributes and tab index. */
function fakeNode() {
  return {
    dataset: {}, attrs: new Map(), tabIndex: -1,
    setAttribute(k, v) { this.attrs.set(k, String(v)); if (k === 'tabindex') this.tabIndex = Number(v); },
    getAttribute(k) { return this.attrs.has(k) ? this.attrs.get(k) : null; },
    removeAttribute(k) { this.attrs.delete(k); if (k === 'tabindex') this.tabIndex = -1; },
  };
}

test('a count that opens the result is a button that says so to a screen reader; one that does not is words', () => {
  const node = fakeNode();
  SCT.mark(node, { words: '3 lines', opens: true });
  assert.equal(node.dataset.opens, 'output', 'a click, Enter or Space opens the call\'s result (chat.js opensPart)');
  assert.equal(node.getAttribute('role'), 'button');
  assert.equal(node.getAttribute('aria-description'), 'Press Enter to open the full text in an editor tab');
  assert.equal(node.tabIndex, 0, 'Tab reaches it');
  SCT.mark(node, { words: 'No matches found', opens: false });
  assert.equal(node.dataset.opens, undefined);
  assert.equal(node.getAttribute('role'), null);
  assert.equal(node.getAttribute('aria-description'), null);
  assert.equal(node.getAttribute('tabindex'), null);
  const other = fakeNode();
  other.dataset.opens = 'input';
  other.setAttribute('role', 'link');
  SCT.mark(other, null);
  assert.equal(other.dataset.opens, 'input', 'words of another row that open a part are left to their own code');
  assert.equal(SCT.endOf({ kind: 'tool', name: 'Grep', state: 'running', display: { search: { words: '3 lines', opens: true } } }), null, 'not before the call is done');
  assert.equal(SCT.endOf({ kind: 'tool', name: 'Read', state: 'done', display: { search: { words: '3 lines', opens: true } } }), null);
  assert.equal(SCT.endOf({ kind: 'tool', name: 'Grep', state: 'done', display: { search: { words: 'x'.repeat(SCT.WORDS_MOST + 1), opens: true } } }), null);
});

test('the page writes the count at the row\'s right of a done Grep or Glob on a Claude Code page, and a click opens "Grep output"', () => {
  assert.match(PAGE, /const SCT = AGENT === 'Claude Code' && window\.ClaudeSearchCount \? window\.ClaudeSearchCount : null;/);
  assert.match(PAGE, /entry\.countEnd = SCT && !declined \? SCT\.endOf\(item\) : null;/, 'none for a call you declined');
  assert.match(PAGE, /else if \(entry\.countEnd\) entry\.state\.textContent = entry\.countEnd\.words;/);
  assert.match(PAGE, /else if \(entry\.state\.dataset\.opens && !\(entry\.countEnd && entry\.countEnd\.opens\)\) \{/, 'a count that opens keeps its button between drawings');
  assert.match(PAGE, /if \(typeof SCT !== 'undefined' && SCT\) SCT\.mark\(entry\.state, opensWords \? null : entry\.countEnd\);/);
  assert.match(PAGE, /api\.postMessage\(\{ type: 'openToolPart', itemId: entry\.item\.id, part \}\);/, 'the state words open their part');
  assert.match(PANEL, /const named = this\.state\.engine === 'claude' && part === 'output' && \(item\.name === 'Grep' \|\| item\.name === 'Glob'\);\n\s*if \(text\) openContent\(this\.vscode, \{ title: `\$\{item\.name \|\| 'Tool'\} \$\{part\}`, text, wraps: partWraps\(\{ tool: item\.name, part, text \}\), \.\.\.\(named \? \{ named \} : \{\}\) \}\)/,
    'in a tab labelled "Grep output" or "Glob output" alone, as the panel labels it (open-content.js named)');
});

/* ---------- a NotebookEdit's row ---------- */

test('a NotebookEdit is named for what it does to the cell, its link the notebook\'s name and the cell\'s id', () => {
  assert.deepEqual(NBR.head({ notebook_path: '/w/books/rows/calc.ipynb', cell_id: 'c1', new_source: 'x = 2' }),
    { name: 'Edit notebook cell', words: '/w/books/rows/calc.ipynb:c1', link: 'calc.ipynb:c1', cell: ':c1', after: '', end: '' });
  assert.deepEqual(NBR.head(JSON.stringify({ notebook_path: 'C:\\w\\calc.ipynb', cell_id: 'c4', edit_mode: 'delete' })),
    { name: 'Delete notebook cell', words: 'C:\\w\\calc.ipynb:c4', link: 'calc.ipynb:c4', cell: ':c4', after: '', end: 'Deleted' }, 'its JSON as the row keeps it, a Windows path');
  assert.deepEqual(NBR.head({ notebook_path: '/w/calc.ipynb', cell_id: 'c2', edit_mode: 'insert', cell_type: 'code', new_source: 'y' }),
    { name: 'Insert notebook cell', words: '/w/calc.ipynb', link: 'calc.ipynb', cell: '', after: ' after c2', end: '' }, 'an insert names the cell it goes after, out of the link');
  assert.deepEqual(NBR.head({ notebook_path: '/w/calc.ipynb', new_source: 'z' }), { name: 'Edit notebook cell', words: '/w/calc.ipynb', link: 'calc.ipynb', cell: '', after: '', end: '' });
  assert.deepEqual(NBR.head({ new_source: 'z' }), { name: 'Edit notebook cell', words: '', link: '', cell: '', after: '', end: '' }, 'no notebook, no link');
  assert.deepEqual(NBR.head('not json'), { name: 'Edit notebook cell', words: '', link: '', cell: '', after: '', end: '' });
});

test('the cell\'s id at the end of the link is a part of its own, in the quiet ink', () => {
  const doc = { createElement: () => ({ nodeType: 1, className: '', textContent: '', classList: { contains(c) { return this.owner.className.split(' ').includes(c); } } }),
    createTextNode: (data) => ({ nodeType: 3, data }) };
  const made = doc.createElement;
  doc.createElement = () => { const e = made(); e.classList.owner = e; return e; };
  const node = { childNodes: [{ nodeType: 3, data: 'calc.ipynb:c1' }], get lastChild() { return this.childNodes[this.childNodes.length - 1]; },
    replaceChildren(...kids) { this.childNodes = kids; } };
  NBR.cellPart(node, ':c1', doc);
  assert.deepEqual(node.childNodes.map((n) => (n.nodeType === 3 ? n.data : `<${n.className}>${n.textContent}`)), ['calc.ipynb', '<tool-cell>:c1']);
  const again = node.childNodes;
  NBR.cellPart(node, ':c1', doc);
  assert.equal(node.childNodes, again, 'drawn again, it keeps its parts');
  assert.match(NOTEBOOK_CSS, /body\[data-agent="Claude Code"\] \.tool-head \.tool-summary > \.tool-cell \{\s*color: var\(--cc-quiet, var\(--at-ink-quiet\)\);\s*\}/);
});

test('a NotebookEdit\'s notebook is its file, which the row links and a click opens', () => {
  let s = vm.reduce(vm.initialState(), { type: 'ui.agent', engine: 'claude' });
  s = vm.reduceAll([{ type: 'turnStart', turnId: 't1', at: T },
    { type: 'toolCall', id: 'toolu_nb', name: 'NotebookEdit', input: { notebook_path: '/w/books/rows/calc.ipynb', cell_id: 'c1', new_source: 'x = 2' }, at: T + 1 }], s, T + 2);
  const row = s.items.find((i) => i.kind === 'tool' && i.name === 'NotebookEdit');
  assert.deepEqual(row.file, { path: '/w/books/rows/calc.ipynb' });
  assert.equal(vm.fileOf({ file_path: '/w/a.txt', notebook_path: '/w/b.ipynb' }).path, '/w/a.txt', 'a file_path still comes first');
  assert.match(PAGE, /if \(item\.name === 'NotebookEdit' && NBR\) \{ const h = NBR\.head\(item\.input\); return \{ name: h\.name, summary: h\.words, notebook: h \}; \}/,
    'the row\'s name and words from it (ownRow), the words split into the link and the folder as a file\'s are');
  assert.match(PAGE, /const parts = where && !search && said\.startsWith\(where\) \? \{ \.\.\.P\.pathParts\(where\), rest: said\.slice\(where\.length\) \} : null;/,
    'the notebook\'s name, then the cell\'s id after it, and its folder');
  assert.match(PAGE, /const NBR = AGENT === 'Claude Code' && window\.ClaudeNotebookRow \? window\.ClaudeNotebookRow : null;/);
  assert.match(PAGE, /if \(NBR && named && named\.notebook\) NBR\.cellPart\(entry\.summary, named\.notebook\.cell, document\);/);
  assert.match(PAGE, /entry\.cellAfter = el\('span', 'tool-range'\); entry\.summary\.after\(entry\.cellAfter\);/, 'an insert\'s cell after the link');
});

/* ---------- a background command's line ---------- */

const STARTED = 'Command running in background with ID: b7xk2q9mw. Output is being written to: /tmp/claude-1000/tasks/b7xk2q9mw.output';

test('a Bash\'s or a PowerShell\'s result that says it runs on in the background is the panel\'s line', () => {
  assert.deepEqual(BGS.began('Bash', STARTED, 'done'),
    { words: 'Started in the background', note: '', taskId: 'b7xk2q9mw', said: STARTED, rest: [], hidesId: true });
  assert.equal(BGS.line(BGS.began('Bash', STARTED, 'done')), 'Started in the background');
  assert.equal(BGS.began('PowerShell', STARTED, 'done').taskId, 'b7xk2q9mw');
  const moved = 'Command was manually backgrounded by user with ID: b2r5t8. Output is being written to: /tmp/b2r5t8.output';
  assert.equal(BGS.began('Bash', moved, 'done').words, 'Moved to the background');
  const timed = 'Command did not complete within its 30s timeout and was moved to the background (ID: b9k3). Output is being written to: /tmp/b9k3.output';
  const t = BGS.began('Bash', timed, 'done');
  assert.deepEqual([t.words, t.note, t.taskId], ['Moved to the background', 'timed out after\u00a030s', 'b9k3']);
  assert.equal(BGS.line(t), 'Moved to the background · timed out after\u00a030s');
  assert.deepEqual(BGS.began('Bash', `${STARTED}\nsecond line`, 'done').rest, ['second line']);
  assert.equal(BGS.began('Bash', `${STARTED}\n1\n2\n3\n4\n5`, 'done'), null, 'more than five lines is a command\'s output');
  assert.equal(BGS.began('Bash', STARTED, 'error'), null, 'not a failed call');
  assert.equal(BGS.began('Monitor', STARTED, 'done'), null, 'a Monitor has its own line (claude-monitor-row.js)');
  assert.equal(BGS.began('Bash', 'hello\nCommand running in background with ID: x1', 'done'), null);
  assert.equal(BGS.began('Bash', 'Command running in background with ID: ', 'done'), null, 'no id');
});

/* Just enough of a document for MST.paint(): elements with attributes, children, a parent and listeners. */
function fakeDoc() {
  const doc = {
    selection: null,
    defaultView: { getSelection: () => doc.selection },
    createElement(tag) {
      return {
        tagName: tag.toUpperCase(), ownerDocument: doc, attrs: new Map(), children: [], parentNode: null, className: '', listeners: {}, hidden: false, title: '',
        setAttribute(k, v) { this.attrs.set(k, String(v)); },
        getAttribute(k) { return this.attrs.has(k) ? this.attrs.get(k) : null; },
        hasAttribute(k) { return this.attrs.has(k); },
        removeAttribute(k) { this.attrs.delete(k); },
        addEventListener(type, fn) { (this.listeners[type] = this.listeners[type] || []).push(fn); },
        fire(type) {
          let stopped = false;
          const e = { type, target: this, preventDefault() {}, stopPropagation() { stopped = true; } };
          for (let n = this; n && !stopped; n = n.parentNode) for (const fn of n.listeners[type] || []) fn(e);
        },
        append(...kids) { for (const k of kids) { if (typeof k !== 'string') k.parentNode = this; this.children.push(k); } },
        replaceChildren(...kids) { for (const c of this.children) if (typeof c !== 'string') c.parentNode = null; this.children = []; this.append(...kids); },
        contains(n) { for (let x = n; x; x = x.parentNode) if (x === this) return true; return false; },
        get textContent() { return this.children.map((c) => (typeof c === 'string' ? c : c.textContent)).join(''); },
        set textContent(v) { this.replaceChildren(String(v)); },
      };
    },
  };
  return doc;
}
const find = (node, f) => {
  if (typeof node === 'string') return null;
  if (f(node)) return node;
  for (const c of node.children) { const got = find(c, f); if (got) return got; }
  return null;
};
/* The text a sighted reader sees: hidden parts and the program's words out of sight left out. */
const seen = (node) => (typeof node === 'string' ? node : node.hidden || node.className === 'notice-said' ? '' : node.children.map(seen).join(''));

test('the line says "Started in the background" with Show output at its right while the command runs, the id its hover', () => {
  const pre = fakeDoc().createElement('pre');
  const shown = [];
  const opened = [];
  const began = BGS.began('Bash', STARTED, 'done');
  MST.paint(pre, began, { live: true, said: MST.label('Serve the books site', 'npm run serve'), open: () => opened.push('open'), show: () => shown.push('show') });
  assert.equal(seen(pre), 'Show outputStarted in the background', 'no id written, no program\'s words in sight');
  const words = find(pre, (n) => n.className === 'opens-said');
  assert.equal(words.textContent, 'Started in the background');
  assert.equal(words.title, 'ID: b7xk2q9mw');
  const said = find(pre, (n) => n.className === 'notice-said');
  assert.equal(said.textContent, ` ${STARTED}`, 'what the program said, read out after the words');
  const link = find(pre, (n) => n.hasAttribute('data-output-link'));
  assert.equal(link.getAttribute('data-output-link'), '', 'live');
  const a = link.children[0];
  assert.equal(a.getAttribute('aria-label'), 'Show output: Serve the books site');
  assert.equal(a.getAttribute('tabindex'), '0');
  a.fire('click');
  assert.deepEqual(shown, ['show'], 'Show output opens the task\'s details');
  words.fire('click');
  assert.deepEqual(opened, ['open'], 'the words open the call\'s whole text');
  MST.paint(pre, began, { live: false });
  assert.equal(link.getAttribute('data-output-link'), 'gone', 'once the command ends Show output keeps its room, hidden');
  assert.equal(a.getAttribute('tabindex'), '-1');
  const watch = fakeDoc().createElement('pre');
  MST.paint(watch, { taskId: 'q4wz81kd', note: '5m timeout' }, {});
  assert.equal(watch.textContent, 'Started in the background · 5m timeout · q4wz81kd', 'a Monitor\'s line is as it was');
});

test('the page draws that line in a background command\'s box, and keeps Show output following the task', () => {
  assert.match(PAGE, /const BGS = MST && window\.ClaudeBgStarted \? window\.ClaudeBgStarted : null;/, 'a Claude Code page only, as MST');
  assert.match(PAGE, /if \(!began && typeof BGS !== 'undefined' && BGS && backgroundLine\(entry, it, result\)\) return;/, 'in showOutput, before a command\'s output is drawn');
  assert.match(PAGE, /function backgroundLine\(entry, it, result\) \{\n\s*const began = BGS\.began\(it\.name, result, it\.state\);[\s\S]*?entry\.outBox\.classList\.add\('started-line'\);[\s\S]*?MST\.paint\(entry\.outPre, began, monitorLinks\(entry\)\);/);
  assert.match(PAGE, /function monitorLive\(entry\) \{[\s\S]*?const began = startedOf\(it, it\.result\);/, 'drawn again as the background work changes');
  assert.match(PAGE, /if \(MR && it\.name === 'Monitor'\) return MR\.command\(it\.input\) \? MR\.started\(result, it\.state\) : null;\n\s*return BGS \? BGS\.began\(it\.name, result, it\.state\) : null;/);
  const hidden = /body\[data-agent="Claude Code"\] \.tool \.tool-out\.started-line pre \.notice-said \{([^}]*)\}/.exec(STARTED_CSS);
  assert.ok(hidden, 'a rule for the program\'s words');
  for (const d of ['position: absolute;', 'width: 1px;', 'height: 1px;', 'overflow: hidden;', 'clip-path: inset(50%);']) assert.ok(hidden[1].includes(d), d);
});

test('the page loads the three files before chat.js, the line\'s after the one that paints it', () => {
  for (const f of ['claude-bg-started.js', 'claude-search-count.js', 'claude-notebook-row.js']) assert.ok(at(f) >= 0 && at(f) < at('chat.js'), f);
  assert.ok(at('claude-bg-started.js') > at('claude-monitor-started.js'));
  assert.ok(at('claude-notebook-row.css') > at('tool-file-row.css'), 'its ink after the link\'s');
});
