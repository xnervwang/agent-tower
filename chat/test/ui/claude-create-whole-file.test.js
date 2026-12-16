// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Write that made its file is drawn as the whole file it made, as Claude Code's panel draws it, on the strength of its
 * account's `type: 'create'` alone: an account that also gives the new file's lines as a hunk gives the row no numbered
 * change (src/engines/claude/edit-patch.js), so the row keeps the change of the call's input, all lines added, which
 * the page draws as a whole file (media/claude-whole-file.js). Checked while the conversation runs and replayed from a
 * transcript; a Write that replaced a file keeps the lines it changed. Ids are made up.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const vm = require('../../src/ui/view-model.js');
const { toolDiffSides } = require('../../src/host/tool-diff');
const WF = require('../../media/claude-whole-file.js');

const ROOT = path.join(__dirname, '..', '..', '..');
const M = require(path.join(ROOT, 'src', 'engines', 'claude', 'mapper.js'));
const H = require(path.join(ROOT, 'src', 'engines', 'claude', 'history.js'));
const P = require(path.join(ROOT, 'src', 'engines', 'claude', 'edit-patch.js'));
const T = 1700000000000;
const SID = '5d6e7f80-91a2-4b3c-8d4e-5f60718293a4';

const FILE = '/w/proj/src/report.js';
const LINES = ['\'use strict\';', '', 'function total(items) {', '  let sum = 0;', '  for (const item of items) sum += item.price;',
  '  return sum;', '}', '', 'function label(n) {', '  return `Total: ${n}`;', '}', '', 'module.exports = { total, label };'];
const CONTENT = `${LINES.join('\n')}\n`;
/* The new file's lines as one hunk, as a unified diff gives a file that was not there before. */
const CREATE_HUNK = [{ oldStart: 0, oldLines: 0, newStart: 1, newLines: LINES.length, lines: LINES.map((l) => `+${l}`) }];
const created = (structuredPatch) => ({ type: 'create', filePath: FILE, content: CONTENT, structuredPatch });

const BEFORE = CONTENT.replace('let sum = 0;', 'var sum = 0;');
const UPDATE_HUNK = [{ oldStart: 2, oldLines: 5, newStart: 2, newLines: 5, lines: [' ', ' function total(items) {', '-  var sum = 0;', '+  let sum = 0;',
  '   for (const item of items) sum += item.price;', '   return sum;'] }];
const updated = { type: 'update', filePath: FILE, content: CONTENT, originalFile: BEFORE, structuredPatch: UPDATE_HUNK };

const callRecord = (id) => ({ type: 'assistant', message: { id: `msg-${id}`, role: 'assistant', model: 'claude-x', content: [{ type: 'tool_use', id, name: 'Write', input: { file_path: FILE, content: CONTENT } }] },
  parent_tool_use_id: null, session_id: SID });
const resultRecord = (id, meta) => ({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, content: `File created successfully at: ${FILE}` }] },
  parent_tool_use_id: null, session_id: SID, tool_use_result: meta });

/* The Write's row in the page's state, from the events the engine gives while the conversation runs. */
function live(meta) {
  const m = M.createMapper({ now: () => T, jobs: null, durable: () => [] });
  m.startTurn('turn-1');
  const evs = [{ type: 'turnStart', turnId: 'turn-1', at: T }, ...m.feed(callRecord('toolu_c1')), ...m.feed(resultRecord('toolu_c1', meta))];
  let s = vm.reduce(vm.initialState(), { type: 'ui.agent', engine: 'claude' });
  s = vm.reduceAll(evs, s, T + 2);
  return { evs, item: s.items.find((i) => i.kind === 'tool' && i.name === 'Write') };
}

/* The same, replayed from a transcript as a conversation opened again reads it. */
async function replayed(meta) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'create-whole-'));
  const file = path.join(dir, `${SID}.jsonl`);
  const at = (ms) => new Date(T + ms).toISOString();
  let n = 0;
  const rec = (ms, o) => JSON.stringify({ sessionId: SID, cwd: '/w/proj', uuid: `u-${++n}`, timestamp: at(ms), ...o });
  const { message } = callRecord('toolu_r1');
  fs.writeFileSync(file, [
    rec(0, { type: 'user', message: { role: 'user', content: [{ type: 'text', text: 'Add a report module.' }] }, origin: { kind: 'human' } }),
    rec(100, { type: 'assistant', message: { ...message, stop_reason: 'tool_use', usage: { input_tokens: 1, output_tokens: 1, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 } } }),
    rec(200, { type: 'user', message: resultRecord('toolu_r1', meta).message, toolUseResult: meta }),
  ].join('\n') + '\n');
  try {
    const evs = await H.historyOf(file);
    let s = vm.reduce(vm.initialState(), { type: 'ui.agent', engine: 'claude' });
    s = vm.reduceAll(evs, s, T + 300);
    return { evs, item: s.items.find((i) => i.kind === 'tool' && i.name === 'Write') };
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

const resultOf = (evs) => evs.find((e) => e.type === 'toolResult');

/* The row drawn as a whole file: every line of the file, numbered from 1, in a two-column number gutter. */
function assertWholeFile(item, how) {
  assert.ok(item, `the Write has a row (${how})`);
  assert.equal(item.change.kind, 'write', `its change is the call's input, not a numbered edit (${how})`);
  assert.deepEqual(item.change.rows.map((r) => [r.k, r.t]), LINES.map((l) => ['+', l]), `its rows are the file's lines, all added (${how})`);
  const whole = WF.wholeFile(item.change);
  assert.ok(whole, `the page draws it as a whole file (${how})`);
  assert.deepEqual(whole.change.rows.map((r) => r.n), LINES.map((_, i) => i + 1), `numbered as in the file (${how})`);
  assert.equal(whole.digits, 2);
}

test('an account of a Write that made the file gives no numbered change, whatever hunks it carries', () => {
  assert.equal(P.patchOf('Write', created(CREATE_HUNK)), null, 'type create with the new file as a hunk');
  assert.equal(P.patchOf('Write', created([])), null, 'type create with no hunks, as Claude Code 2.1.347 gives it');
  assert.equal(P.patchOf('Write', { ...created(CREATE_HUNK), userModified: false }), null, 'whatever else the account says');
  const replaced = P.patchOf('Write', updated);
  assert.ok(replaced, 'a Write that replaced a file still gives the lines it changed');
  assert.deepEqual([replaced.added, replaced.removed, replaced.written], [1, 1, CONTENT]);
});

test('while the conversation runs, the row of a Write that made the file is the whole file, hunks or not', () => {
  for (const [how, patch] of [['with a hunk', CREATE_HUNK], ['without hunks', []]]) {
    const { evs, item } = live(created(patch));
    assert.equal(resultOf(evs).display, undefined, `its result carries no patch (${how})`);
    assertWholeFile(item, how);
    assert.deepEqual([item.change.added, item.change.removed], [LINES.length, 0], `its row counts the file's lines (${how})`);
    assert.deepEqual(toolDiffSides(item, CONTENT), { before: '', after: CONTENT, whole: true }, `Open diff shows nothing against the file (${how})`);
  }
});

test('replayed from the transcript, the row of a Write that made the file is the whole file too', async () => {
  for (const [how, patch] of [['with a hunk', CREATE_HUNK], ['without hunks', []]]) {
    const { evs, item } = await replayed(created(patch));
    assert.equal(resultOf(evs).display, undefined, `its result carries no patch (${how})`);
    assertWholeFile(item, `${how}, replayed`);
  }
});

test('a Write that replaced a file keeps the numbered lines it changed, live and replayed', async () => {
  for (const [how, got] of [['live', live(updated)], ['replayed', await replayed(updated)]]) {
    const { item } = got;
    assert.equal(item.change.kind, 'edit', `its change is the numbered edit (${how})`);
    assert.deepEqual(item.change.rows.filter((r) => r.k !== ' ').map((r) => [r.k, r.o, r.n]), [['-', 4, undefined], ['+', undefined, 4]], how);
    assert.equal(WF.wholeFile(item.change), null, `not drawn as a whole file (${how})`);
  }
});
