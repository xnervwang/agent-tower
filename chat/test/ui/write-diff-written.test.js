// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Open diff on the row of a Write some of whose changes were rejected in its diff, as Claude Code's panel opens it:
 * both sides are those of what was written, the text Claude Code's account of the call gives (`content`, carried as
 * `display.patch.written`, src/engines/claude/edit-patch.js), not of what the call's input asked for, so that a
 * rejected change is on neither side (src/host/tool-diff.js). Live and replayed from a transcript alike; a Write whose
 * account gives no text, or one too long to carry, opens as before. Ids are made up.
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
const P = require(path.join(ROOT, 'src', 'engines', 'claude', 'edit-patch.js'));
const T = 1700000000000;
const SID = 'fa4efa4e-0000-4000-8000-000000000017';
const turnOver = () => new Promise((r) => setImmediate(r));
/* Waits for `done` up to 10 s rather than a number of turns, which a busy machine can use up before a file read ends. */
const until = async (done, ms = 10000) => { const end = Date.now() + ms; while (!done() && Date.now() < end) await turnOver(); };

const FILE = '/w/proj/settings.ini';
const BEFORE = '[server]\nhost = localhost\nport = 8080\ntimeout = 30\nretries = 3\nlog = info\ncache = on\nmode = dev\n';
/* What the Write asked for: two changes. */
const ASKED = BEFORE.replace('port = 8080', 'port = 9090').replace('mode = dev', 'mode = prod');
/* What it wrote, the port change rejected in its diff. */
const WRITTEN = BEFORE.replace('mode = dev', 'mode = prod');
/* The hunk Claude Code's account gives for that: the file as it was against what was written. */
const HUNK = [{ oldStart: 5, oldLines: 4, newStart: 5, newLines: 4, lines: [' retries = 3', ' log = info', ' cache = on', '-mode = dev', '+mode = prod'] }];
const account = (content = WRITTEN) => ({ type: 'update', filePath: FILE, content, originalFile: BEFORE, structuredPatch: HUNK });

/* The page's state once the Claude engine has given the Write call and its result (`meta` its tool_use_result). */
function written(input, meta) {
  const m = M.createMapper({ now: () => T, jobs: null, durable: () => [] });
  const call = { type: 'assistant', message: { id: 'msg-q1', role: 'assistant', model: 'claude-x', content: [{ type: 'tool_use', id: 'toolu_q1', name: 'Write', input }] },
    parent_tool_use_id: null, session_id: SID };
  const result = { type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'toolu_q1', content: `The file ${input.file_path} has been updated successfully.` }] },
    parent_tool_use_id: null, session_id: SID, tool_use_result: meta };
  m.startTurn('turn-1');
  const evs = [{ type: 'turnStart', turnId: 'turn-1', at: T }, ...m.feed(call), ...m.feed(result)];
  let s = vm.reduce(vm.initialState(), { type: 'ui.agent', engine: 'claude' });
  s = vm.reduceAll(evs, s, T + 2);
  return { s, item: s.items.find((i) => i.kind === 'tool' && i.name === 'Write') };
}

test("a Write's account gives the text it wrote with the lines it changed; an Edit's and one too long give none", () => {
  assert.deepEqual(P.patchOf('Write', account()).written, WRITTEN);
  assert.equal(P.patchOf('Edit', { filePath: FILE, oldString: 'mode = dev', newString: 'mode = prod', originalFile: BEFORE, structuredPatch: HUNK }).written, undefined);
  const long = `${'x'.repeat(P.MAX_WRITTEN)}\n`;
  const p = P.patchOf('Write', { ...account(long), structuredPatch: HUNK });
  assert.equal(p.written, undefined, 'past MAX_WRITTEN characters it is not carried');
  assert.equal(p.rows.length, 5, 'the rows are given still');
});

test('Open diff on a Write whose change was partly rejected: the file as it was against what was written, the rejected change on neither side', () => {
  const { item } = written({ file_path: FILE, content: ASKED }, account());
  assert.equal(item.display.patch.written, WRITTEN, "the row keeps the result's text");
  const want = { before: BEFORE, after: WRITTEN, whole: true };
  assert.deepEqual(toolDiffSides(item, WRITTEN), want);
  assert.deepEqual(toolDiffSides(item, 'changed since\n'), want, 'what was written, whatever the file has since');
  assert.deepEqual(toolDiffSides(item, null), want, 'and when the file cannot be read');
  const sides = toolDiffSides(item, WRITTEN);
  assert.doesNotMatch(`${sides.before}${sides.after}`, /9090/, "the port Claude asked for and the user rejected is on neither side");
});

test('a Write whose input was cut short opens from what it wrote, too', () => {
  const { item } = written({ file_path: FILE, content: ASKED }, account());
  const cut = { ...item, input: '{"file_path": "/w/proj/settings.ini", "cont' };
  assert.deepEqual(toolDiffSides(cut, 'changed since\n'), { before: BEFORE, after: WRITTEN, whole: true });
});

test("a Write whose account gives no text opens from its input as before", () => {
  const meta = account();
  delete meta.content;
  const { item } = written({ file_path: FILE, content: WRITTEN }, meta);
  assert.equal(item.display.patch.written, undefined);
  assert.deepEqual(toolDiffSides(item, WRITTEN), { before: BEFORE, after: WRITTEN, whole: true });
});

test('replayed from the transcript, the partly rejected Write opens with what was written', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'write-written-'));
  const file = path.join(dir, `${SID}.jsonl`);
  const at = (ms) => new Date(T + ms).toISOString();
  let n = 0;
  const rec = (ms, o) => JSON.stringify({ sessionId: SID, cwd: '/w/proj', uuid: `u-${++n}`, timestamp: at(ms), ...o });
  fs.writeFileSync(file, [
    rec(0, { type: 'user', message: { role: 'user', content: [{ type: 'text', text: 'Update the settings.' }] }, origin: { kind: 'human' } }),
    rec(100, { type: 'assistant', message: { id: 'msg-q2', model: 'claude-x', role: 'assistant', stop_reason: 'tool_use', content: [{ type: 'tool_use', id: 'toolu_q2', name: 'Write', input: { file_path: FILE, content: ASKED } }],
      usage: { input_tokens: 1, output_tokens: 1, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 } } }),
    rec(200, { type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'toolu_q2', content: `The file ${FILE} has been updated successfully.` }] },
      toolUseResult: account() }),
  ].join('\n') + '\n');
  const evs = await H.historyOf(file);
  let s = vm.reduce(vm.initialState(), { type: 'ui.agent', engine: 'claude' });
  s = vm.reduceAll(evs, s, T + 300);
  const item = s.items.find((i) => i.kind === 'tool' && i.name === 'Write');
  assert.ok(item, 'the Write is replayed');
  assert.deepEqual(toolDiffSides(item, WRITTEN), { before: BEFORE, after: WRITTEN, whole: true });
});

test('the panel opens the partly rejected Write with the file as it was on the left and what was written on the right', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'write-written-panel-'));
  const file = path.join(dir, 'settings.ini');
  fs.writeFileSync(file, WRITTEN);
  const vscode = createFakeVscode();
  const panel = createFakePanel();
  const conversation = Object.assign(createFakeConversation({ turns: [] }), { engine: 'claude' });
  const chat = new ChatPanel({ vscode, panel, extensionUri: Uri.file(path.join(ROOT, 'chat')), conversation, listModels: async () => [], respond() {} });
  try {
    panel.fromPage({ type: 'ready' });
    chat.state = written({ file_path: file, content: ASKED }, { ...account(), filePath: file }).s;
    const id = chat.state.items.find((i) => i.kind === 'tool').id;
    panel.fromPage({ type: 'openToolDiff', itemId: id });
    await until(() => vscode.rec.commands.some((c) => c[0] === 'vscode.diff'));
    const diff = vscode.rec.commands.find((c) => c[0] === 'vscode.diff');
    assert.ok(diff, 'vscode.diff ran');
    assert.equal(diff[3], 'settings.ini (Claude’s edit)');
    const doc = (uri) => vscode.rec.providers.get('agenttowerchat-diff').provideTextDocumentContent(uri);
    assert.deepEqual([doc(diff[1]), doc(diff[2])], [BEFORE, WRITTEN]);
  } finally { chat.dispose(); }
});
