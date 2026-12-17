// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Open diff on the row of a Write that replaced a file, as Claude Code's panel opens it: the file as it was against
 * what the Write left, so that only the lines it changed are marked, where the rows of its change say what the file
 * was (the hunks of the program's account of the call, src/engines/claude/edit-patch.js, or the whole texts of the
 * request that asked for it); else the changed parts; nothing on the left only for a Write that made the file or one
 * whose earlier text is not known (src/host/tool-diff.js). Ids are made up.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const vm = require('../../src/ui/view-model.js');
const { toolDiffSides } = require('../../src/host/tool-diff');
const { ChatPanel } = require('../../src/ui/chat-panel');
const { createFakeVscode, createFakePanel, Uri } = require('./fake-vscode');
const { createFakeConversation } = require('./fake-conversation');

const ROOT = path.join(__dirname, '..', '..', '..');
const M = require(path.join(ROOT, 'src', 'engines', 'claude', 'mapper.js'));
const H = require(path.join(ROOT, 'src', 'engines', 'claude', 'history.js'));
const T = 1700000000000;
const SID = '0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d';
const settle = () => new Promise((r) => setTimeout(r, 30));
const until = async (done) => { for (const end = Date.now() + 30000; !done() && Date.now() < end;) await settle(); };

const FILE = '/w/proj/pyproject.toml';
const BEFORE = ['[project]', 'name = "demo"', 'version = "0.4.0"', 'description = "A demo"', 'readme = "README.md"',
  'requires-python = ">=3.10"', '', '[project.scripts]', 'demo = "demo.cli:main"', '', '[tool.ruff]', 'line-length = 100', ''].join('\n');
const AFTER = BEFORE.replace('version = "0.4.0"', 'version = "0.5.0"');
/* The hunk Claude Code's account of that Write gives: the changed line with three lines around it. */
const ONE_HUNK = [{ oldStart: 1, oldLines: 6, newStart: 1, newLines: 6, lines: [' [project]', ' name = "demo"', '-version = "0.4.0"', '+version = "0.5.0"',
  ' description = "A demo"', ' readme = "README.md"', ' requires-python = ">=3.10"'] }];

/* The events the Claude engine gives for a Write call and its result (`meta` its tool_use_result), as the page's
   state reduces them. */
function written(input, meta, { request } = {}) {
  const m = M.createMapper({ now: () => T, jobs: null, durable: () => [] });
  const call = { type: 'assistant', message: { id: 'msg-w1', role: 'assistant', model: 'claude-x', content: [{ type: 'tool_use', id: 'toolu_w1', name: 'Write', input }] },
    parent_tool_use_id: null, session_id: SID };
  const result = { type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'toolu_w1', content: `The file ${input.file_path} has been updated successfully.` }] },
    parent_tool_use_id: null, session_id: SID, ...(meta ? { tool_use_result: meta } : {}) };
  m.startTurn('turn-1');
  const evs = [{ type: 'turnStart', turnId: 'turn-1', at: T }, ...m.feed(call)];
  if (request) evs.push({ type: 'permission', requestId: 'req-1', toolId: 'toolu_w1', request, at: T + 1 });
  if (meta !== null) evs.push(...m.feed(result));
  let s = vm.reduce(vm.initialState(), { type: 'ui.agent', engine: 'claude' });
  s = vm.reduceAll(evs, s, T + 2);
  return { s, item: s.items.find((i) => i.kind === 'tool' && i.name === 'Write') };
}

test('a Write that replaced a file: the file as it was against what it wrote, from the hunks of its account', () => {
  const { item } = written({ file_path: FILE, content: AFTER }, { type: 'update', filePath: FILE, content: AFTER, originalFile: BEFORE, structuredPatch: ONE_HUNK });
  assert.deepEqual([item.change.added, item.change.removed], [1, 1], 'its row counts the line it changed, not the whole file');
  assert.deepEqual(toolDiffSides(item, AFTER), { before: BEFORE, after: AFTER, whole: true });
  assert.deepEqual(toolDiffSides(item, 'changed since\n'), { before: BEFORE, after: AFTER, whole: true }, 'what it wrote, whatever the file has since');
  assert.deepEqual(toolDiffSides(item, null).before, BEFORE, 'and when the file cannot be read');
});

test('hunks far apart, lines removed at the end, and a file with no line end at its end', () => {
  const before = Array.from({ length: 14 }, (_, i) => `line ${i + 1}`).join('\n') + '\n';
  const after = before.replace('line 2\n', 'LINE TWO\nline 2b\n').replace('line 13\nline 14\n', '');
  const hunks = [
    { oldStart: 1, oldLines: 5, newStart: 1, newLines: 6, lines: [' line 1', '-line 2', '+LINE TWO', '+line 2b', ' line 3', ' line 4', ' line 5'] },
    { oldStart: 10, oldLines: 5, newStart: 11, newLines: 3, lines: [' line 10', ' line 11', ' line 12', '-line 13', '-line 14'] },
  ];
  const { item } = written({ file_path: FILE, content: after }, { type: 'update', filePath: FILE, content: after, originalFile: before, structuredPatch: hunks });
  assert.deepEqual(toolDiffSides(item, after), { before, after, whole: true });
  const open = 'a\nb\nc';
  const { item: last } = written({ file_path: FILE, content: 'a\nB\nc' }, { type: 'update', filePath: FILE, content: 'a\nB\nc', originalFile: open,
    structuredPatch: [{ oldStart: 1, oldLines: 3, newStart: 1, newLines: 3, lines: [' a', '-b', '+B', ' c', '\\ No newline at end of file'] }] });
  assert.deepEqual(toolDiffSides(last, 'a\nB\nc'), { before: open, after: 'a\nB\nc', whole: true });
});

test('asked first: the request\'s whole texts say what the file was, before the Write has run and once it has', () => {
  const request = { kind: 'write', tool: 'Write', title: 'Allow Write?', path: FILE, diff: { path: FILE, before: BEFORE, after: AFTER } };
  const { item: asked } = written({ file_path: FILE, content: AFTER }, null, { request });
  assert.equal(asked.requestChange.kind, 'edit', 'the request\'s texts give the call the change against the file');
  assert.deepEqual(toolDiffSides(asked, BEFORE), { before: BEFORE, after: AFTER, whole: true });
  const { item: done } = written({ file_path: FILE, content: AFTER }, { type: 'update', filePath: FILE, content: AFTER, originalFile: BEFORE, structuredPatch: ONE_HUNK }, { request });
  assert.deepEqual(toolDiffSides(done, AFTER), { before: BEFORE, after: AFTER, whole: true });
  /* CRLF line ends: the request's rows are read with LF ones, and the lines they give back take the file's. */
  const crlfBefore = BEFORE.replace(/\n/g, '\r\n');
  const crlfAfter = AFTER.replace(/\n/g, '\r\n');
  const { item: crlf } = written({ file_path: FILE, content: crlfAfter }, null, { request: { ...request, diff: { path: FILE, before: crlfBefore, after: crlfAfter } } });
  assert.deepEqual(toolDiffSides(crlf, crlfBefore), { before: crlfBefore, after: crlfAfter, whole: true });
});

test('the changed parts where the rows do not account for the whole file, and nothing on the left for a new file', () => {
  /* Rows that do not agree with what the Write wrote. */
  const { item: off } = written({ file_path: FILE, content: 'something else\n' }, { type: 'update', filePath: FILE, content: 'something else\n', originalFile: BEFORE, structuredPatch: ONE_HUNK });
  const parts = toolDiffSides(off, null);
  assert.equal(parts.whole, false);
  assert.match(parts.before, /^\[project\]\nname = "demo"\nversion = "0\.4\.0"\n/);
  assert.match(parts.after, /\nversion = "0\.5\.0"\n/);
  assert.doesNotMatch(parts.before, /0\.5\.0/);
  /* More rows than the row keeps: the rest of the change is not known. */
  const big = Array.from({ length: 400 }, (_, i) => `l${i}`);
  const bigBefore = `${big.join('\n')}\n`;
  const bigAfter = `${big.map((l) => `${l}!`).join('\n')}\n`;
  const hunk = { oldStart: 1, oldLines: 400, newStart: 1, newLines: 400, lines: [...big.map((l) => `-${l}`), ...big.map((l) => `+${l}!`)] };
  const { item: many } = written({ file_path: FILE, content: bigAfter }, { type: 'update', filePath: FILE, content: bigAfter, originalFile: bigBefore, structuredPatch: [hunk] });
  assert.ok(many.change.more > 0);
  assert.equal(toolDiffSides(many, bigAfter).whole, false);
  /* A line removed that the row cut short is not known whole: past the characters of a line a Claude Code page is given. */
  const long = `x${'y'.repeat(4600)}`;
  const { item: cut } = written({ file_path: FILE, content: 'a\nb\n' }, { type: 'update', filePath: FILE, content: 'a\nb\n', originalFile: `a\n${long}\n`,
    structuredPatch: [{ oldStart: 1, oldLines: 2, newStart: 1, newLines: 2, lines: [' a', `-${long}`, '+b'] }] });
  assert.equal(toolDiffSides(cut, 'a\nb\n').whole, false);
  /* A Write that made the file, and one whose result has not come. */
  const { item: made } = written({ file_path: FILE, content: 'new\n' }, { type: 'create', filePath: FILE, content: 'new\n', structuredPatch: [] });
  assert.deepEqual(toolDiffSides(made, 'new\n'), { before: '', after: 'new\n', whole: true });
  const { item: running } = written({ file_path: FILE, content: AFTER }, null);
  assert.deepEqual(toolDiffSides(running, AFTER), { before: '', after: AFTER, whole: true });
});

test('replayed from the transcript, as a conversation opened again shows it, the Write\'s diff is the same', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'write-replay-'));
  const file = path.join(dir, `${SID}.jsonl`);
  const at = (ms) => new Date(T + ms).toISOString();
  let n = 0;
  const rec = (ms, o) => JSON.stringify({ sessionId: SID, cwd: '/w/proj', uuid: `u-${++n}`, timestamp: at(ms), ...o });
  fs.writeFileSync(file, [
    rec(0, { type: 'user', message: { role: 'user', content: [{ type: 'text', text: 'Bump the version.' }] }, origin: { kind: 'human' } }),
    rec(100, { type: 'assistant', message: { id: 'msg-r1', model: 'claude-x', role: 'assistant', stop_reason: 'tool_use', content: [{ type: 'tool_use', id: 'toolu_r1', name: 'Write', input: { file_path: FILE, content: AFTER } }],
      usage: { input_tokens: 1, output_tokens: 1, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 } } }),
    rec(200, { type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'toolu_r1', content: `The file ${FILE} has been updated successfully.` }] },
      toolUseResult: { type: 'update', filePath: FILE, content: AFTER, originalFile: BEFORE, structuredPatch: ONE_HUNK } }),
  ].join('\n') + '\n');
  const evs = await H.historyOf(file);
  let s = vm.reduce(vm.initialState(), { type: 'ui.agent', engine: 'claude' });
  s = vm.reduceAll(evs, s, T + 300);
  const item = s.items.find((i) => i.kind === 'tool' && i.name === 'Write');
  assert.ok(item, 'the Write is replayed');
  assert.deepEqual([item.change.added, item.change.removed], [1, 1]);
  assert.deepEqual(toolDiffSides(item, AFTER), { before: BEFORE, after: AFTER, whole: true });
});

test('a Write whose input was cut short: what it wrote is the file now, where the rows agree with it', () => {
  /* An account that gives no text it wrote: one that gives it opens from that (write-diff-written.test.js). */
  const { item } = written({ file_path: FILE, content: AFTER }, { type: 'update', filePath: FILE, originalFile: BEFORE, structuredPatch: ONE_HUNK });
  const cut = { ...item, input: '{"file_path": "/w/proj/pyproject.toml", "cont' };
  assert.deepEqual(toolDiffSides(cut, AFTER), { before: BEFORE, after: AFTER, whole: true });
  assert.equal(toolDiffSides(cut, 'changed since\n').whole, false, 'a file that differs: the changed parts');
});

test('the panel opens the Write\'s diff with the file as it was on the left', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'write-diff-'));
  const file = path.join(dir, 'pyproject.toml');
  fs.writeFileSync(file, AFTER);
  const vscode = createFakeVscode();
  const panel = createFakePanel();
  const conversation = Object.assign(createFakeConversation({ turns: [] }), { engine: 'claude' });
  const chat = new ChatPanel({ vscode, panel, extensionUri: Uri.file(path.join(ROOT, 'chat')), conversation, listModels: async () => [], respond() {} });
  try {
    panel.fromPage({ type: 'ready' });
    chat.state = written({ file_path: file, content: AFTER }, { type: 'update', filePath: file, content: AFTER, originalFile: BEFORE, structuredPatch: ONE_HUNK }).s;
    const id = chat.state.items.find((i) => i.kind === 'tool').id;
    panel.fromPage({ type: 'openToolDiff', itemId: id });
    await until(() => vscode.rec.commands.some((c) => c[0] === 'vscode.diff'));
    const diff = vscode.rec.commands.find((c) => c[0] === 'vscode.diff');
    assert.ok(diff, 'vscode.diff ran');
    assert.equal(diff[3], 'pyproject.toml (Claude’s edit)');
    const doc = (uri) => vscode.rec.providers.get('agenttowerchat-diff').provideTextDocumentContent(uri);
    assert.deepEqual([doc(diff[1]), doc(diff[2])], [BEFORE, AFTER]);
  } finally { chat.dispose(); }
});
