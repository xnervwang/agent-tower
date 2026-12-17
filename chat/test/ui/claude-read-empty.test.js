// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * "Empty file" at the right of a Claude Code Read's row, as the Claude Code panel's new look writes it there for a file
 * with nothing in it, where it writes "lines 1-5" for one read in part: the engine marks the result (src/engines/claude/
 * read-lines.js) while the conversation runs and from a transcript, the page keeps the mark on the row's item
 * (src/ui/view-model.js) and writes the words (media/claude-read-lines.js), as the row's state words. Ids and paths are
 * made up.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const vm = require('../../src/ui/view-model.js');
const RL = require('../../media/claude-read-lines.js');

const ROOT = path.join(__dirname, '..', '..', '..');
const M = require(path.join(ROOT, 'src', 'engines', 'claude', 'mapper.js'));
const H = require(path.join(ROOT, 'src', 'engines', 'claude', 'history.js'));
const { readLinesOf } = require(path.join(ROOT, 'src', 'engines', 'claude', 'read-lines.js'));
const T = 1700000000000;
const SID = '5e6f7a8b-9c0d-4e1f-8a2b-3c4d5e6f7a8b';
const FILE = '/w/proj/notes/empty.txt';

/* The program's note for an empty file, and for one read from past its end. */
const EMPTY_NOTE = '<system-reminder>Warning: the file exists but the contents are empty.</system-reminder>';
const PAST = (offset, lines) => `<system-reminder>Warning: the file exists but is shorter than the provided offset (${offset}). The file has ${lines} lines.</system-reminder>`;
/* The program's account of a Read: the file's text, the lines it gave, from which line, and how many the file has. */
const account = (content, numLines, startLine, totalLines) => ({ type: 'text', file: { filePath: FILE, content, numLines, startLine, totalLines } });

test('the engine marks the result of a Read of an empty file, from the program\'s note for one', () => {
  assert.deepEqual(readLinesOf('Read', EMPTY_NOTE, account('', 1, 1, 1)), { empty: true }, 'the note, with the account the program gives for an empty file');
  assert.deepEqual(readLinesOf('Read', EMPTY_NOTE, null), { empty: true }, 'the note alone, with no account of the call');
  assert.deepEqual(readLinesOf('Read', PAST(5, 0), null), { empty: true }, 'the note for an offset past the end of a file of no lines');
  assert.deepEqual(readLinesOf('Read', PAST(12, 0), account('', 0, 12, 0)), { empty: true });
});

test('the engine marks a one-line note where the program\'s account says the file is empty', () => {
  const note = '<system-reminder>Some other words for the model.</system-reminder>';
  assert.deepEqual(readLinesOf('Read', note, account('', 0, 1, 0)), { empty: true }, 'a file of no lines');
  assert.deepEqual(readLinesOf('Read', note, account('', 1, 1, 1)), { empty: true }, 'a file of one line, which the program gave, with no text');
  assert.equal(readLinesOf('Read', note, account('', 0, 5, 1)), null, 'a file of one line the program did not give');
  assert.equal(readLinesOf('Read', note, account('', 2, 1, 2)), null, 'a file of two lines');
  assert.equal(readLinesOf('Read', note, account(' ', 1, 1, 1)), null, 'a file with text in it');
  assert.equal(readLinesOf('Read', note, { ...account('', 0, 1, 0), type: 'image' }), null, 'another kind of file');
  assert.equal(readLinesOf('Read', note, null), null, 'no account of the call');
  assert.equal(readLinesOf('Read', `${note}\n<system-reminder>More.</system-reminder>`, account('', 0, 1, 0)), null, 'a note of two lines');
  assert.equal(readLinesOf('Read', `Words. ${note}`, account('', 0, 1, 0)), null, 'words before the note');
});

test('the engine does not mark a file with lines in it, nor another call or a failed one', () => {
  assert.equal(readLinesOf('Read', PAST(5, 1), account('', 0, 5, 1)), null, 'an offset past the end of an empty file, which the program counts as one line');
  assert.equal(readLinesOf('Read', PAST(10, 4), account('', 0, 10, 4)), null, 'an offset past the end of a file of four lines');
  assert.deepEqual(readLinesOf('Read', '1\t\n2\t', account('\n', 2, 1, 2)), { from: 1, count: 2, cut: false }, 'a file of one newline: two numbered lines');
  assert.deepEqual(readLinesOf('Read', '1\t   ', account('   ', 1, 1, 1)), { from: 1, count: 1, cut: false }, 'a file of spaces: one numbered line');
  assert.equal(readLinesOf('Read', ` ${EMPTY_NOTE}`, null), null, 'the note after a space is not the program\'s whole result');
  assert.equal(readLinesOf('Grep', EMPTY_NOTE, account('', 1, 1, 1)), null, 'another tool');
  assert.equal(readLinesOf('Read', EMPTY_NOTE, account('', 1, 1, 1), true), null, 'a failed call');
});

/* A Read's row item as the page has it once its result came. */
const item = (input, lines, state = 'done') => ({ kind: 'tool', name: 'Read', state, input: JSON.stringify({ file_path: FILE, ...input }, null, 2),
  ...(lines ? { display: { lines } } : {}) });

test('the words at a Read row\'s right: Empty file, where the call asked for no range of its own after the file\'s name', () => {
  const empty = { empty: true };
  assert.equal(RL.endWords(item({}, empty)), 'Empty file', 'the whole file');
  assert.equal(RL.endWords(item({ limit: 5 }, empty)), 'Empty file', 'a limit alone');
  assert.equal(RL.endWords(item({ offset: 5 }, empty)), 'Empty file', 'an offset alone');
  assert.equal(RL.headWords(item({ offset: 5 }, empty)), ' (from line 5)', 'with its range after the file\'s name');
  assert.equal(RL.endWords(item({ offset: 5, limit: 3 }, empty)), '', 'an offset and a limit: only the range, after the file\'s name');
  assert.equal(RL.endWords(item({}, empty, 'running')), '', 'no result yet');
  assert.equal(RL.endWords(item({}, empty, 'error')), '', 'a failed call');
  assert.equal(RL.endWords({ ...item({}, empty), name: 'Grep' }), '', 'another tool');
  assert.equal(RL.endWords(item({}, { empty: 'yes' })), '', 'a mark that is not true');
});

const callRecord = (id, input) => ({ type: 'assistant', message: { id: `msg-${id}`, role: 'assistant', model: 'claude-x', content: [{ type: 'tool_use', id, name: 'Read', input: { file_path: FILE, ...input } }] },
  parent_tool_use_id: null, session_id: SID });
const resultRecord = (id, content, meta) => ({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, content }] },
  parent_tool_use_id: null, session_id: SID, tool_use_result: meta });
/* Reads of an empty file as the program answers them, and of files with lines in them. */
const CASES = [
  { input: {}, content: EMPTY_NOTE, meta: account('', 1, 1, 1), lines: { empty: true }, end: 'Empty file', head: '' },
  { input: { limit: 5 }, content: [{ type: 'text', text: EMPTY_NOTE }], meta: account('', 1, 1, 1), lines: { empty: true }, end: 'Empty file', head: '' },
  { input: { offset: 5 }, content: PAST(5, 1), meta: account('', 0, 5, 1), lines: null, end: '', head: ' (from line 5)' },
  { input: { offset: 5, limit: 3 }, content: PAST(5, 1), meta: account('', 0, 5, 1), lines: null, end: '', head: ' (lines 5-7)' },
  { input: {}, content: '1\t\n2\t', meta: account('\n', 2, 1, 2), lines: { from: 1, count: 2, cut: false }, end: '', head: '' },
];

test('while the conversation runs, a Read of an empty file carries its mark, and its row says Empty file', () => {
  const m = M.createMapper({ now: () => T, jobs: null, durable: () => [] });
  m.startTurn('turn-1');
  const evs = [{ type: 'turnStart', turnId: 'turn-1', at: T }];
  CASES.forEach((c, i) => evs.push(...m.feed(callRecord(`toolu_e${i}`, c.input)), ...m.feed(resultRecord(`toolu_e${i}`, c.content, c.meta))));
  const results = evs.filter((e) => e.type === 'toolResult');
  assert.deepEqual(results.map((e) => (e.display && e.display.lines) || null), CASES.map((c) => c.lines));
  let s = vm.reduce(vm.initialState(), { type: 'ui.agent', engine: 'claude' });
  s = vm.reduceAll(evs, s, T + 2);
  const rows = s.items.filter((i) => i.kind === 'tool' && i.name === 'Read');
  assert.deepEqual(rows.map((r) => (r.display && r.display.lines) || null), CASES.map((c) => c.lines), 'the page keeps the mark on the row');
  assert.deepEqual(rows.map(RL.endWords), CASES.map((c) => c.end));
  assert.deepEqual(rows.map(RL.headWords), CASES.map((c) => c.head));
});

test('a conversation opened again marks the same Reads from its transcript', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'read-empty-'));
  const file = path.join(dir, `${SID}.jsonl`);
  const when = (ms) => new Date(T + ms).toISOString();
  let n = 0;
  const rec = (ms, o) => JSON.stringify({ sessionId: SID, cwd: '/w/proj', uuid: `u-${++n}`, timestamp: when(ms), ...o });
  const lines = [rec(0, { type: 'user', message: { role: 'user', content: [{ type: 'text', text: 'Read the notes.' }] }, origin: { kind: 'human' } })];
  CASES.forEach((c, i) => {
    const { message } = callRecord(`toolu_t${i}`, c.input);
    lines.push(rec(100 + i * 10, { type: 'assistant', message: { ...message, stop_reason: 'tool_use', usage: { input_tokens: 1, output_tokens: 1, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 } } }));
    lines.push(rec(105 + i * 10, { type: 'user', message: resultRecord(`toolu_t${i}`, c.content, c.meta).message, toolUseResult: c.meta }));
  });
  fs.writeFileSync(file, `${lines.join('\n')}\n`);
  try {
    const evs = await H.historyOf(file);
    assert.deepEqual(evs.filter((e) => e.type === 'toolResult').map((e) => (e.display && e.display.lines) || null), CASES.map((c) => c.lines));
    let s = vm.reduce(vm.initialState(), { type: 'ui.agent', engine: 'claude' });
    s = vm.reduceAll(evs, s, T + 300);
    const rows = s.items.filter((i) => i.kind === 'tool' && i.name === 'Read');
    assert.deepEqual(rows.map(RL.endWords), CASES.map((c) => c.end));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
