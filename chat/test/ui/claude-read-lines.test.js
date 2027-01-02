// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The lines a Claude Code Read reads, on its row, as the Claude Code panel's new look writes them: the engine counts the
 * lines the result gave (src/engines/claude/read-lines.js) while the conversation runs and from a transcript, the page
 * keeps that count on the row's item (src/ui/view-model.js), and writes the range the call asked for after the file's
 * name and the lines it got at the row's right (media/claude-read-lines.js, its wiring in media/chat.js), in the words
 * of claude-read-lines.css and claude-row-look.css. Ids and paths are made up.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const vm = require('../../src/ui/view-model.js');
const RL = require('../../media/claude-read-lines.js');
const { at } = require('./page-order');

const ROOT = path.join(__dirname, '..', '..', '..');
const M = require(path.join(ROOT, 'src', 'engines', 'claude', 'mapper.js'));
const H = require(path.join(ROOT, 'src', 'engines', 'claude', 'history.js'));
const { readLinesOf } = require(path.join(ROOT, 'src', 'engines', 'claude', 'read-lines.js'));
const chatText = require('./page-text');
const MEDIA = path.join(ROOT, 'chat', 'media');
const PAGE = chatText.script();
const CSS = fs.readFileSync(path.join(MEDIA, 'claude-read-lines.css'), 'utf8');
const ROW_LOOK = fs.readFileSync(path.join(MEDIA, 'claude-row-look.css'), 'utf8');
const T = 1700000000000;
const SID = '3c4d5e6f-7a8b-4c9d-8e0f-1a2b3c4d5e6f';
const FILE = '/w/proj/ledger/accounts.txt';

const lineOf = (n) => `entry ${n}: paid ${n * 3} coins`;
/* Lines `from` to `to` as the program gives them: each after its number and a tab. */
const numbered = (from, to, pad = 0) => Array.from({ length: to - from + 1 }, (_, i) => `${String(from + i).padStart(pad)}\t${lineOf(from + i)}`).join('\n');
const account = (from, count, total, cut) => ({ type: 'text', file: { filePath: FILE, content: '', numLines: count, startLine: from, totalLines: total, ...(cut ? { truncatedByTokenCap: true } : {}) } });

test('the engine counts the numbered lines of a Read\'s result, from its first, in each way the program numbers them', () => {
  assert.deepEqual(readLinesOf('Read', numbered(1, 5), account(1, 5, 31)), { from: 1, count: 5, cut: false }, 'number and a tab');
  assert.deepEqual(readLinesOf('Read', numbered(10, 13, 6), null), { from: 10, count: 4, cut: false }, 'a number padded to six columns, as older programs give it');
  assert.deepEqual(readLinesOf('Read', '7:alpha\n8:beta', null), { from: 7, count: 2, cut: false }, 'number and a colon');
  assert.deepEqual(readLinesOf('Read', '3→alpha\n4→beta\n', null), { from: 3, count: 2, cut: false }, 'number and an arrow, an empty line at the end');
  assert.deepEqual(readLinesOf('Read', `${numbered(1, 3)}\n\n<system-reminder>Some words for the model.</system-reminder>`, null), { from: 1, count: 3, cut: false },
    'the run ends at an empty line, whatever follows it');
  assert.deepEqual(readLinesOf('Read', numbered(1, 40), account(1, 40, 401, true)), { from: 1, count: 40, cut: true }, 'the program cut the file short');
});

test('the engine counts nothing for a result that is not a run of numbered lines, nor for another call or a failed one', () => {
  assert.equal(readLinesOf('Read', `${numbered(1, 3)}\nnot a numbered line`, null), null, 'a line that breaks the run');
  assert.equal(readLinesOf('Read', '1\talpha\n3\tgamma', null), null, 'a number skipped');
  assert.deepEqual(readLinesOf('Read', '<system-reminder>Warning: the file exists but the contents are empty.</system-reminder>', null), { empty: true },
    'an empty file, which has a mark of its own (claude-read-empty.test.js)');
  assert.equal(readLinesOf('Read', '', null), null, 'no text');
  assert.equal(readLinesOf('Read', [{ type: 'text', text: numbered(1, 2) }], null), null, 'not a string');
  assert.equal(readLinesOf('Grep', numbered(1, 5), null), null, 'another tool');
  assert.equal(readLinesOf('Read', numbered(1, 5), null, true), null, 'a failed call');
});

test('the range a Read asks for, as the panel reads its offset and limit', () => {
  assert.deepEqual(RL.rangeOf({ file_path: FILE, limit: 5 }), { words: '', start: 1, end: 5 }, 'a limit alone: no words');
  assert.deepEqual(RL.rangeOf({ file_path: FILE, offset: 10, limit: 4 }), { words: ' (lines 10-13)', start: 10, end: 13 });
  assert.deepEqual(RL.rangeOf({ file_path: FILE, offset: 60 }), { words: ' (from line 60)', start: 60, end: undefined });
  assert.deepEqual(RL.rangeOf({ file_path: FILE, offset: 0, limit: 3 }), { words: ' (lines 1-3)', start: 1, end: 3 }, 'an offset of 0 reads from line 1');
  assert.deepEqual(RL.rangeOf({ file_path: FILE, offset: 0 }), { words: ' (from line 1)', start: 1, end: undefined });
  assert.deepEqual(RL.rangeOf(JSON.stringify({ file_path: FILE, offset: '12', limit: ' +2 ' }, null, 2)), { words: ' (lines 12-13)', start: 12, end: 13 },
    'the page\'s JSON text of the input, numbers written as digits');
  assert.deepEqual(RL.rangeOf({ file_path: FILE, offset: 'ten', limit: 1.5 }), { words: '', start: 1, end: undefined }, 'neither a whole number');
  assert.deepEqual(RL.rangeOf('not json'), { words: '', start: 1, end: undefined });
});

/* A Read's row item as the page has it once its result came. */
const item = (input, lines, state = 'done') => ({ kind: 'tool', name: 'Read', state, input: JSON.stringify({ file_path: FILE, ...input }, null, 2),
  ...(lines ? { display: { lines } } : {}) });

test('the words at a Read row\'s right: the lines it got, when they are all its limit asked for or the file was cut short', () => {
  assert.equal(RL.endWords(item({ limit: 5 }, { from: 1, count: 5, cut: false })), 'lines 1-5');
  assert.equal(RL.endWords(item({ limit: 1 }, { from: 1, count: 1, cut: false })), 'line 1', 'one line');
  assert.equal(RL.endWords(item({ limit: '5' }, { from: 1, count: 5, cut: false })), 'lines 1-5', 'a limit written as digits');
  assert.equal(RL.endWords(item({ limit: 100 }, { from: 1, count: 42, cut: false })), '', 'fewer lines than the limit: the file ended');
  assert.equal(RL.endWords(item({}, { from: 1, count: 38, cut: false })), '', 'a whole file');
  assert.equal(RL.endWords(item({}, { from: 1, count: 2208, cut: true })), 'lines 1-2208', 'a whole file the program cut short');
  assert.equal(RL.endWords(item({ offset: 60 }, { from: 60, count: 11, cut: false })), '', 'an offset alone, read to the end');
  assert.equal(RL.endWords(item({ offset: 60 }, { from: 60, count: 11, cut: true })), 'lines 60-70', 'an offset alone, cut short');
  assert.equal(RL.endWords(item({ offset: 10, limit: 4 }, { from: 10, count: 4, cut: false })), '', 'an offset and a limit: the range is after the file\'s name');
  assert.equal(RL.endWords(item({ offset: 0, limit: 3 }, { from: 1, count: 3, cut: false })), '', 'an offset of 0 and a limit, likewise');
  assert.equal(RL.endWords(item({ limit: 5 }, null)), '', 'a result the engine counted nothing in');
  assert.equal(RL.endWords(item({ limit: 5 }, { from: 1, count: 5, cut: false }, 'running')), '', 'no result yet');
  assert.equal(RL.endWords(item({ limit: 5 }, { from: 1, count: 5, cut: false }, 'error')), '', 'a failed call');
  assert.equal(RL.endWords({ ...item({ limit: 5 }, { from: 1, count: 5, cut: false }), name: 'Grep' }), '', 'another tool');
  assert.equal(RL.headWords(item({ offset: 10, limit: 4 }, null, 'running')), ' (lines 10-13)', 'the range shows while the call runs');
  assert.equal(RL.headWords({ ...item({ offset: 10, limit: 4 }, null), name: 'read' }), '', 'another agent\'s read tool, whose input is its own');
});

const callRecord = (id, input) => ({ type: 'assistant', message: { id: `msg-${id}`, role: 'assistant', model: 'claude-x', content: [{ type: 'tool_use', id, name: 'Read', input: { file_path: FILE, ...input } }] },
  parent_tool_use_id: null, session_id: SID });
const resultRecord = (id, content, meta) => ({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, content }] },
  parent_tool_use_id: null, session_id: SID, tool_use_result: meta });
const CASES = [
  { input: { limit: 5 }, content: numbered(1, 5), meta: account(1, 5, 31), lines: { from: 1, count: 5, cut: false }, end: 'lines 1-5', head: '' },
  { input: { offset: 10, limit: 4 }, content: numbered(10, 13), meta: account(10, 4, 31), lines: { from: 10, count: 4, cut: false }, end: '', head: ' (lines 10-13)' },
  { input: {}, content: numbered(1, 40), meta: account(1, 40, 401, true), lines: { from: 1, count: 40, cut: true }, end: 'lines 1-40', head: '' },
];

test('while the conversation runs, a Read\'s result carries the lines it gave, and its row says them', () => {
  const m = M.createMapper({ now: () => T, jobs: null, durable: () => [] });
  m.startTurn('turn-1');
  const evs = [{ type: 'turnStart', turnId: 'turn-1', at: T }];
  CASES.forEach((c, i) => evs.push(...m.feed(callRecord(`toolu_l${i}`, c.input)), ...m.feed(resultRecord(`toolu_l${i}`, c.content, c.meta))));
  const results = evs.filter((e) => e.type === 'toolResult');
  assert.deepEqual(results.map((e) => e.display && e.display.lines), CASES.map((c) => c.lines));
  let s = vm.reduce(vm.initialState(), { type: 'ui.agent', engine: 'claude' });
  s = vm.reduceAll(evs, s, T + 2);
  const rows = s.items.filter((i) => i.kind === 'tool' && i.name === 'Read');
  assert.deepEqual(rows.map((r) => r.display && r.display.lines), CASES.map((c) => c.lines), 'the page keeps them on the row');
  assert.deepEqual(rows.map(RL.endWords), CASES.map((c) => c.end));
  assert.deepEqual(rows.map(RL.headWords), CASES.map((c) => c.head));
});

test('a conversation opened again reads the same lines from its transcript', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'read-lines-'));
  const file = path.join(dir, `${SID}.jsonl`);
  const when = (ms) => new Date(T + ms).toISOString();
  let n = 0;
  const rec = (ms, o) => JSON.stringify({ sessionId: SID, cwd: '/w/proj', uuid: `u-${++n}`, timestamp: when(ms), ...o });
  const lines = [rec(0, { type: 'user', message: { role: 'user', content: [{ type: 'text', text: 'Read the ledger in parts.' }] }, origin: { kind: 'human' } })];
  CASES.forEach((c, i) => {
    const { message } = callRecord(`toolu_r${i}`, c.input);
    lines.push(rec(100 + i * 10, { type: 'assistant', message: { ...message, stop_reason: 'tool_use', usage: { input_tokens: 1, output_tokens: 1, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 } } }));
    lines.push(rec(105 + i * 10, { type: 'user', message: resultRecord(`toolu_r${i}`, c.content, c.meta).message, toolUseResult: c.meta }));
  });
  fs.writeFileSync(file, `${lines.join('\n')}\n`);
  try {
    const evs = await H.historyOf(file);
    assert.deepEqual(evs.filter((e) => e.type === 'toolResult').map((e) => e.display && e.display.lines), CASES.map((c) => c.lines));
    let s = vm.reduce(vm.initialState(), { type: 'ui.agent', engine: 'claude' });
    s = vm.reduceAll(evs, s, T + 300);
    const rows = s.items.filter((i) => i.kind === 'tool' && i.name === 'Read');
    assert.deepEqual(rows.map(RL.endWords), CASES.map((c) => c.end));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('an OpenCode read of part of a file says at its row\'s right the lines its result gave, numbered as OpenCode numbers them; a whole read or a failed one says nothing there', () => {
  const file = '/w/notes/sample.txt';
  const reads = [
    { input: { filePath: file, limit: 5 }, content: `<file>\n${[1, 2, 3, 4, 5].map((n) => `${String(n).padStart(5, '0')}| line ${n}`).join('\n')}\n\n(File has more lines. Use 'offset' parameter to read beyond line 5)\n</file>`, end: 'lines 1-5' },
    { input: { filePath: file }, content: `<file>\n00001| only\n00002| two\n</file>`, end: '' },
    { input: { filePath: file, offset: 10, limit: 4 }, content: `<path>${file}</path>\n<type>file</type>\n<content>\n11: a\n12: b\n13: c\n14: d\n</content>`, end: 'lines 11-14' },
    { input: { filePath: file, offset: 6, limit: 1 }, content: '<file>\n00007| one line\n</file>', end: 'line 7' },
    { input: { filePath: file, limit: 3 }, content: 'No numbered lines here', end: '' },
    { input: { filePath: '/w/notes/missing.txt', limit: 3 }, content: 'File not found: /w/notes/missing.txt', isError: true, end: '' },
  ];
  let s = vm.reduce(vm.initialState(), { type: 'ui.agent', engine: 'opencode' });
  s = vm.reduce(s, { type: 'turnStart', turnId: 't1' }, T);
  reads.forEach((r, i) => {
    s = vm.reduce(s, { type: 'toolCall', id: `r${i}`, name: 'read', input: r.input }, T + 1);
    s = vm.reduce(s, { type: 'toolResult', id: `r${i}`, content: r.content, isError: r.isError === true }, T + 2);
  });
  const rows = s.items.filter((i) => i.kind === 'tool' && i.name === 'read');
  assert.deepEqual(rows.map(RL.endWords), reads.map((r) => r.end));
  assert.deepEqual(rows.map(RL.headWords), reads.map(() => ''), 'no range after the file\'s name: what its offset counts from is OpenCode\'s, the numbers of its result are not');
  let c = vm.reduce(vm.initialState(), { type: 'ui.agent', engine: 'claude' });
  c = vm.reduce(c, { type: 'turnStart', turnId: 't1' }, T);
  c = vm.reduce(c, { type: 'toolCall', id: 'x', name: 'read', input: reads[0].input }, T + 1);
  c = vm.reduce(c, { type: 'toolResult', id: 'x', content: reads[0].content }, T + 2);
  assert.equal(c.items.find((i) => i.toolId === 'x').display, null, 'a Claude Code conversation\'s calls are counted by its engine alone');
});

test('the page writes the range after the file\'s name on a Claude Code page only, and the lines at the row\'s right on the other pages of the panel look too', () => {
  assert.match(PAGE, /const RL = AGENT === 'Claude Code' && window\.ClaudeReadLines \? window\.ClaudeReadLines : null;/, 'only a Claude Code page, whose Read input and result the engine reads');
  assert.match(PAGE, /if \(RL\) \{ entry\.range = el\('span', 'tool-range'\); entry\.range\.hidden = true; entry\.summary\.after\(entry\.range\); \}/, 'the range\'s box right after the file\'s name');
  assert.match(PAGE, /if \(entry\.range\) \{ const range = RL\.headWords\(item\); put\(entry\.range, range\); entry\.range\.hidden = !range; \}/);
  assert.match(PAGE, /entry\.readLines = RL \? RL\.endWords\(item\) : OCRL \? OCRL\.endWords\(item\) : '';\n\s*entry\.state\.classList\.toggle\('read-lines', !!entry\.readLines\);/);
  assert.match(PAGE, /const OCRL = LOOK === 'panel' && AGENT !== 'Claude Code' && window\.ClaudeReadLines \? window\.ClaudeReadLines : null;/, 'another page of the panel look writes the lines at the row\'s right alone, by its look');
  assert.match(PAGE, /else if \(item\.state === 'running'\) entry\.state\.textContent = '';\n\s*else if \(entry\.readLines\) entry\.state\.textContent = entry\.readLines;/,
    'the lines are the row\'s state words, where a done call\'s words go');
});

test('the range is in the panel\'s quiet ink at its secondary size, and the lines at the right in the row\'s state words', () => {
  const rule = /body\[data-agent="Claude Code"\] \.tool-head \.tool-range \{([^}]*)\}/.exec(CSS);
  assert.ok(rule, 'a rule for the range on a Claude Code page');
  assert.match(rule[1], /font-size: calc\(var\(--vscode-chat-font-size, 13px\) \* 12 \/ 13\);/);
  assert.match(rule[1], /font-weight: 400;/);
  assert.match(rule[1], /color: var\(--cc-quiet, var\(--at-ink-quiet\)\);/);
  assert.match(rule[1], /white-space: pre;/, 'its space before it kept, in a row whose name and file\'s name are a box of their own too');
  const state = /body\[data-look="panel"\] \.tool-head > \.tool-state \{([^}]*)\}/.exec(ROW_LOOK);
  assert.ok(state && /font-size: calc\(var\(--vscode-chat-font-size, 13px\) \* 12 \/ 13\);/.test(state[1]) && /font-variant-numeric: tabular-nums;/.test(state[1])
    && /color: var\(--cc-quiet, var\(--at-ink-quiet\)\);/.test(state[1]), 'the state words: the secondary size, figures of one width, the quiet ink');
});

test('the page loads the range\'s sheet after the file row\'s, and its script before chat.js', () => {
  assert.ok(at('claude-read-lines.css') > at('tool-file-row.css') && at('claude-read-lines.css') > at('claude-row-look.css'));
  assert.ok(at('claude-read-lines.js') >= 0 && at('claude-read-lines.js') < at('chat.js'));
});
