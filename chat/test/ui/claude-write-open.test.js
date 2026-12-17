// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The button at the right of a write's row that shows its whole text, on a Claude Code or OpenCode page, as the Claude
 * Code panel's new look has it on a Write's row: Open in editor, with a box-and-arrow icon, in place of Open diff, there
 * while its request waits, after it was declined or failed, and for a file it made; a click opens the text the call
 * writes in an editor tab titled "Write <file name>" (media/claude-write-open.js, src/host/write-text.js, chat-panel.js
 * openToolText). A Write's row once its result gives the lines it changed, an Edit's, and Codex's page keep Open diff.
 * Ids are made up.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const vm = require('../../src/ui/view-model');
const WF = require('../../media/claude-whole-file.js');
const WO = require('../../media/claude-write-open.js');
const P = require('../../media/chat.js');
const { writeText, readsFile } = require('../../src/host/write-text');
const { patchOf } = require('../../../src/engines/claude/edit-patch');
const { ChatPanel } = require('../../src/ui/chat-panel');
const { createFakeVscode, createFakePanel, Uri } = require('./fake-vscode');
const { createFakeConversation } = require('./fake-conversation');
const { at } = require('./page-order');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');
const CSS = fs.readFileSync(path.join(ROOT, 'media', 'claude-write-open.css'), 'utf8');
const PANEL = fs.readFileSync(path.join(ROOT, 'src', 'ui', 'chat-panel.js'), 'utf8');

const FILE = '/w/proj/plan.txt';
const LINES = Array.from({ length: 20 }, (_, i) => `step ${String(i + 1).padStart(2, '0')}: item number ${i + 1}`);
const BEFORE = `${LINES.join('\n')}\n`;
const AFTER = BEFORE.replace('step 10: item number 10', 'step 10: item number ten');
const HUNK = [{ oldStart: 9, oldLines: 3, newStart: 9, newLines: 3,
  lines: [' step 09: item number 9', '-step 10: item number 10', '+step 10: item number ten', ' step 11: item number 11'] }];
const DECLINE = "The user doesn't want to proceed with this tool use. The tool use was rejected.";

/* A call of `tool` with `input` on an `engine` page, asked for with a request whose diff is `before` against `after`,
   then, with `result`, its result: the call's item while it waits and at the end. */
function asked(engine, tool, input, { before = BEFORE, after = AFTER, result = null, file = FILE } = {}) {
  let s = vm.reduce(vm.initialState(), { type: 'ui.agent', engine });
  s = vm.reduce(s, { type: 'turnStart', turnId: 't-57' }, 1);
  s = vm.reduce(s, { type: 'toolCall', id: 'c-57', name: tool, input }, 2);
  s = vm.reduce(s, { type: 'permission', requestId: 'p-57', toolId: 'c-57',
    request: { kind: before ? 'edit' : 'write', tool, path: file, diff: { path: file, before, after } } }, 3);
  const waiting = s.items.find((it) => it.kind === 'tool');
  if (result) s = vm.reduce(s, { type: 'toolResult', id: 'c-57', ...result }, 4);
  return { s, waiting, done: s.items.find((it) => it.kind === 'tool') };
}
const write = { file_path: FILE, content: AFTER };
const declinedResult = { content: DECLINE, isError: true, outcome: 'declined' };

/* An element as much as paint() and iconOf() read and set of one, made by a document that records the namespace. */
function fakeElement(tag, ns = '') {
  const attrs = {};
  const children = [];
  const classes = new Set();
  const el = {
    tag, ns, attrs, children, title: '', hidden: true,
    setAttribute(k, v) { attrs[k] = String(v); if (k === 'class') { classes.clear(); String(v).split(/\s+/).filter(Boolean).forEach((c) => classes.add(c)); } },
    classList: { toggle: (c, on) => { if (on) classes.add(c); else classes.delete(c); }, contains: (c) => classes.has(c), add: (c) => classes.add(c) },
    querySelector(sel) { const m = /^:scope > \.(\S+)$/.exec(sel); return m ? children.find((ch) => ch.classList.contains(m[1])) || null : null; },
    append(ch) { children.push(ch); },
  };
  return el;
}
const fakeDoc = { createElementNS: (ns, tag) => fakeElement(tag, ns) };
function fakeButton() {
  const b = fakeElement('button');
  b.title = 'Open diff';
  b.classList.add('tool-act');
  b.classList.add('tool-open-diff');
  b.ownerDocument = fakeDoc;
  return b;
}

test("a Write's row that shows its whole text opens it in an editor: while its request waits, declined, failed, and for a file it made", () => {
  const { waiting } = asked('claude', 'Write', write);
  assert.ok(WF.wholeFile(waiting.change), 'the row shows the text it writes');
  assert.equal(WO.opensText(waiting, 'Claude Code', WF), true);
  const declined = asked('claude', 'Write', write, { result: declinedResult }).done;
  assert.equal(declined.state, 'error');
  assert.equal(WO.opensText(declined, 'Claude Code', WF), true, 'declined');
  assert.equal(P.opensDiff(declined, 'Claude Code'), false, 'which Open diff is not there for');
  const failed = asked('claude', 'Write', write, { result: { content: 'File has not been read yet.', isError: true } }).done;
  assert.equal(WO.opensText(failed, 'Claude Code', WF), true, 'failed');
  const made = asked('claude', 'Write', write, { before: '', result: { content: `File created successfully at: ${FILE}`, isError: false } }).done;
  assert.equal(made.state, 'done');
  assert.equal(WO.opensText(made, 'Claude Code', WF), true, 'a file it made');
  const opencode = asked('opencode', 'write', { filePath: FILE, content: AFTER }, { before: '' }).waiting;
  assert.equal(WO.opensText(opencode, 'OpenCode', WF), true, "an OpenCode page's new file, as the page it shares");
});

test("a Write's row with the lines it changed, an Edit's, and Codex's page keep Open diff", () => {
  const patch = patchOf('Write', { type: 'update', filePath: FILE, content: AFTER, originalFile: BEFORE, structuredPatch: HUNK });
  const ran = asked('claude', 'Write', write, { result: { content: 'The file has been updated.', isError: false, display: { patch } } }).done;
  assert.equal(WF.wholeFile(ran.change), null);
  assert.equal(WO.opensText(ran, 'Claude Code', WF), false, 'once its result gives the lines it changed');
  const edit = asked('claude', 'Edit', { file_path: FILE, old_string: 'item number 10', new_string: 'item number ten' }).waiting;
  assert.equal(WO.opensText(edit, 'Claude Code', WF), false, 'an Edit');
  const { waiting } = asked('claude', 'Write', write);
  assert.equal(WO.opensText(waiting, 'Codex', WF), false, "Codex's page");
  assert.equal(WO.opensText(waiting, 'Claude Code', null), false, 'nor without the whole-file drawing');
  assert.equal(WO.opensText(null, 'Claude Code', WF), false);
});

test('paint() names the button, adds its icon once, shows it for a call that ended in an error, and gives a row back Open diff', () => {
  const b = fakeButton();
  const { waiting } = asked('claude', 'Write', write);
  assert.equal(WO.paint(b, waiting, { agent: 'Claude Code', wf: WF }), true);
  assert.equal(b.title, 'Open in editor');
  assert.equal(b.attrs['aria-label'], 'Open in editor');
  assert.ok(b.classList.contains(WO.OPENS_TEXT));
  assert.equal(b.children.length, 1);
  const svg = b.children[0];
  assert.equal(svg.ns, 'http://www.w3.org/2000/svg');
  assert.equal(svg.tag, 'svg');
  assert.deepEqual({ ...svg.attrs }, { class: WO.ICON_CLASS, width: '16', height: '16', viewBox: '0 0 16 16', fill: 'none', stroke: 'currentColor',
    'stroke-width': '1.25', 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true', focusable: 'false' },
    "a 16px square in lines 1.25px wide with round ends, in the button's ink, hidden from screen readers");
  assert.deepEqual(svg.children.map((c) => c.attrs.d), WO.ICON_PATHS, 'a box open at its top right and an arrow out past that corner');
  assert.equal(b.hidden, true, 'whether a waiting row shows it is left to the rule before it');
  const declined = asked('claude', 'Write', write, { result: declinedResult }).done;
  b.hidden = true;
  WO.paint(b, declined, { agent: 'Claude Code', wf: WF });
  assert.equal(b.hidden, false, 'a declined Write has it');
  assert.equal(b.children.length, 1, 'the icon is added once');
  const edit = asked('claude', 'Edit', { file_path: FILE, old_string: 'item number 10', new_string: 'item number ten' }).waiting;
  b.hidden = false;
  assert.equal(WO.paint(b, edit, { agent: 'Claude Code', wf: WF }), false);
  assert.equal(b.title, 'Open diff');
  assert.equal(b.attrs['aria-label'], 'Open diff');
  assert.equal(b.classList.contains(WO.OPENS_TEXT), false);
  assert.equal(b.hidden, false, 'Open diff shows as the rule before it says');
  assert.equal(WO.paint(null, edit, {}), false);
});

test('the page sets the button after the rule that shows Open diff, and a click on Open in editor asks for openToolText', () => {
  assert.match(PAGE, /const WO = AGENT !== 'Codex' && window\.ClaudeWriteOpen \? window\.ClaudeWriteOpen : null;/);
  assert.match(PAGE, /if \(entry\.diffAct\) entry\.diffAct\.hidden = !P\.opensDiff\(item, AGENT\) && !\(HR && HR\.opensDiff\(item, card, AGENT\)\);\n\s*if \(entry\.diffAct && WO\) WO\.paint\(entry\.diffAct, item, \{ agent: AGENT, wf: WF \}\);/);
  assert.match(PAGE, /if \(WO && entry\.item && entry\.item\.id && entry\.diffAct\.classList\.contains\(WO\.OPENS_TEXT\)\) \{ api\.postMessage\(\{ type: 'openToolText', itemId: entry\.item\.id \}\); return; \}\n\s*if \(entry\.item && entry\.item\.id\) api\.postMessage\(\{ type: 'openToolDiff', itemId: entry\.item\.id \}\);/);
  assert.equal(at('claude-write-open.js'), at('claude-whole-file.js') + 1, 'loaded after the whole-file drawing it reads');
  assert.ok(at('claude-write-open.js') < at('chat.js'));
  assert.ok(at('claude-write-open.css') > at('claude-row-look.css'), 'its sheet after the one whose button it is');
});

test("the sheet shows Open in editor's icon on a row that opens its text, and Open diff's on any other", () => {
  const rule = /body:not\(\[data-agent="Codex"\]\) \.tool-head > \.tool-open-diff\.opens-text > :not\(\.open-text-icon\),\nbody:not\(\[data-agent="Codex"\]\) \.tool-head > \.tool-open-diff:not\(\.opens-text\) > \.open-text-icon \{\n\s*display: none;\n\}/;
  assert.match(CSS, rule);
});

test('the text it opens: what the account says was written, else the input, else the file it made, else the rows', () => {
  const { waiting } = asked('claude', 'Write', write);
  assert.deepEqual(writeText(waiting), { title: 'Write plan.txt', text: AFTER }, "the input's text, the trailing line end kept");
  const written = { ...waiting, display: { patch: { written: 'as written\n' } } };
  assert.deepEqual(writeText(written), { title: 'Write plan.txt', text: 'as written\n' });
  const made = asked('claude', 'Write', write, { before: '', result: { content: `File created successfully at: ${FILE}`, isError: false } }).done;
  const cut = { ...made, input: '{"file_path": "/w/proj/plan.txt", "cont' };
  assert.equal(readsFile(cut), true, 'a write that ended well with its input cut short reads the file');
  assert.equal(readsFile(made), false, 'one with its input does not');
  assert.deepEqual(writeText(cut, AFTER), { title: 'Write plan.txt', text: AFTER }, 'the file it made, its lines those of the row');
  assert.deepEqual(writeText(cut, 'changed since\n'), { title: 'Write plan.txt', text: AFTER.trimEnd() }, "else the row's lines");
  assert.deepEqual(writeText({ ...cut, state: 'error' }, AFTER).text, AFTER.trimEnd(), 'and for a call that did not make it');
  const win = { ...waiting, file: waiting.file && { ...waiting.file, path: 'C:\\w\\proj\\notes.md' }, change: { ...waiting.change, path: 'C:\\w\\proj\\notes.md' } };
  assert.equal(writeText(win).title, 'Write notes.md', 'the name of a Windows path');
  assert.equal(writeText({ ...waiting, file: undefined, change: null, input: JSON.stringify({ content: 'x' }) }).title, 'Write file', 'no path: "file"');
  assert.equal(writeText({ ...waiting, name: 'Edit' }), null, "not a write's row");
  assert.equal(writeText(null), null);
});

test('the panel opens that text in a read-only editor tab titled "Write <file name>"', async () => {
  const vscode = createFakeVscode();
  const shown = [];
  const waiters = [];
  /* Resolves once the next document shows. */
  const nextShown = () => new Promise((r) => waiters.push(r));
  vscode.workspace.openTextDocument = async (uri) => ({ uri, languageId: 'plaintext', text: vscode.rec.providers.get(uri.scheme).provideTextDocumentContent(uri) });
  vscode.window.showTextDocument = async (doc, opts) => {
    shown.push({ path: doc.uri.path, text: doc.text, preview: opts && opts.preview });
    waiters.splice(0).forEach((r) => r());
  };
  const panel = createFakePanel();
  const conversation = Object.assign(createFakeConversation({ turns: [] }), { engine: 'claude' });
  const chat = new ChatPanel({ vscode, panel, extensionUri: Uri.file(ROOT), conversation, listModels: async () => [], respond() {} });
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'write-open-'));
  try {
    panel.fromPage({ type: 'ready' });
    chat.state = asked('claude', 'Write', write, { result: declinedResult }).s;
    const id = chat.state.items.find((i) => i.kind === 'tool').id;
    const first = nextShown();
    panel.fromPage({ type: 'openToolText', itemId: id });
    await first;
    await chat.openToolText(id);
    assert.equal(shown.length, 2, 'each click opens it');
    assert.match(shown[0].path, /^\/[a-z0-9]{1,6}\/Write plan\.txt $/, 'a Claude Code page labels the tab with the title alone, the letters in its folder');
    assert.equal(shown[0].text, AFTER);
    assert.equal(shown[0].preview, true);
    assert.equal(vscode.rec.commands.filter((c) => c[0] === 'vscode.diff').length, 0, 'no diff');
    await chat.openToolText('nothing');
    assert.equal(shown.length, 2, 'a row it does not know opens nothing');
    /* A file it made whose input was cut short: the file as it is now. */
    const file = path.join(dir, 'made.txt');
    fs.writeFileSync(file, AFTER);
    const made = asked('claude', 'Write', { file_path: file, content: AFTER }, { before: '', file, result: { content: `File created successfully at: ${file}`, isError: false } });
    const item = made.s.items.find((i) => i.kind === 'tool');
    chat.state = { ...made.s, items: made.s.items.map((i) => (i === item ? { ...i, input: '{"file_path": "x", "cont' } : i)) };
    await chat.openToolText(item.id);
    assert.equal(shown.length, 3);
    assert.match(shown[2].path, /^\/[a-z0-9]{1,6}\/Write made\.txt $/);
    assert.equal(shown[2].text, AFTER);
    assert.match(PANEL, /case 'openToolText':\n\s*this\.openToolText\(String\(msg\.itemId \|\| ''\)\)\.catch\(\(err\) => this\.showError\(err\)\);/);
  } finally { chat.dispose(); }
});
