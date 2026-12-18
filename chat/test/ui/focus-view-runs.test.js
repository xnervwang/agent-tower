// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Focus view keeps every text in view and folds each run of calls between two kept rows into a single line, as
 * the Claude Code panel does (chat.js focusHidden, focusLines, focusRuns; media/focus-view.js rows()): a long reply
 * between two runs stays in view with a line over each run; each line sits only in front of its own run, never over a
 * message; and a click opens only that run.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const P = require('../../media/chat.js');
const FV = require('../../media/focus-view.js');
const { fakeEl, fakeDocument } = require('./codex-fake-page');

const PAGE = fs.readFileSync(path.join(__dirname, '..', '..', 'media', 'chat.js'), 'utf8');

const LONG = Array.from({ length: 4 }, (_, i) => `Paragraph ${i + 1}. ${'The upload client retries once with no wait between the tries. '.repeat(6)}`).join('\n\n');
/* A turn with a long reply between two runs of calls, and a short last line. */
const TURN = [
  { id: 'u1', kind: 'user', turn: 't1', text: 'Check the retries.' },
  { id: 'c1', kind: 'tool', turn: 't1', name: 'Bash', state: 'done', at: 1, doneAt: 2 },
  { id: 'c2', kind: 'tool', turn: 't1', name: 'Bash', state: 'done', at: 3, doneAt: 4 },
  { id: 'c3', kind: 'tool', turn: 't1', name: 'mcp__notes__search', state: 'done', at: 5, doneAt: 6 },
  { id: 'c4', kind: 'tool', turn: 't1', name: 'Write', state: 'done', at: 7, doneAt: 8 },
  { id: 'x1', kind: 'text', turn: 't1', text: LONG },
  { id: 'c5', kind: 'tool', turn: 't1', name: 'Bash', state: 'done', at: 9, doneAt: 10 },
  { id: 'x2', kind: 'text', turn: 't1', text: 'The tests pass.' },
  { id: 'f1', kind: 'figures', turn: 't1' },
];

test('both texts stay in view, and each of the two runs of calls gets its own line', () => {
  assert.ok(LONG.length > 1500);
  const hidden = P.focusHidden(TURN);
  assert.ok(!hidden.has('x1') && !hidden.has('x2'), 'neither text is hidden');
  assert.deepEqual([...hidden], ['c1', 'c2', 'c3', 'c4', 'c5']);
  const lines = P.focusLines(TURN, hidden);
  assert.deepEqual([...lines.keys()], ['c1', 'c5'], 'one line for each run, by its first row');
  const [a, b] = [lines.get('c1'), lines.get('c5')];
  assert.deepEqual([a.before, a.last, a.calls, a.ids], ['c1', 'c4', 4, ['c1', 'c2', 'c3', 'c4']], 'the first line in front of c1, for the four calls before the reply');
  assert.deepEqual([b.before, b.last, b.calls, b.ids], ['c5', 'c5', 1, ['c5']], 'the second line in front of c5, for that call alone');
  assert.deepEqual([a.turn, b.turn], ['t1', 't1']);
});

test('while the call after the reply runs, the second line is the live one and the first says what was done', () => {
  const running = TURN.slice(0, 7).map((it) => (it.id === 'c5' ? { ...it, state: 'running', doneAt: null } : it));
  const lines = P.focusLines(running, P.focusHidden(running));
  assert.deepEqual([lines.get('c1').running, lines.get('c5').running], [0, 1]);
  const words = (key) => FV.lineWords(running.filter((it) => lines.get(key).ids.includes(it.id))).text;
  assert.equal(words('c5'), 'Running a command…');
  assert.doesNotMatch(words('c1'), /…/);
});

test('a hidden row before your message does not join the run of calls after it, so no line goes over the message', () => {
  /* A background task's notice the next turn took up, drawn before the message that started that turn. */
  const items = [
    { id: 'n1', kind: 'notice', level: 'info', turn: 't2', system: true, text: 'Background command "Watch" completed' },
    { id: 'u2', kind: 'user', turn: 't2', text: 'Check again.' },
    { id: 'c6', kind: 'tool', turn: 't2', name: 'Bash', state: 'done', at: 1, doneAt: 2 },
    { id: 'x3', kind: 'text', turn: 't2', text: 'Done.' },
  ];
  const hidden = P.focusHidden(items);
  assert.ok(hidden.has('n1'), 'the notice is folded away');
  const lines = P.focusLines(items, hidden);
  assert.deepEqual([...lines.keys()], ['c6'], 'the notice alone, with no call, gets no line');
  assert.equal(lines.get('c6').before, 'c6', 'the line goes in front of the call, under the message');
});

test('a row the page never shows does not split or end a run; a text, a message or a change of turn does', () => {
  const items = [
    { id: 'u', kind: 'user', turn: 't' },
    { id: 'a', kind: 'tool', turn: 't', state: 'done' },
    { id: 'q', kind: 'text', turn: 't', text: '-', quiet: true },
    { id: 'h', kind: 'tool', turn: 't', state: 'done', hidden: true },
    { id: 'k', kind: 'reasoning', turn: 't' },
    { id: 'b', kind: 'tool', turn: 't', state: 'done' },
    { id: 'u2', kind: 'user', turn: 'v' },
    { id: 'c', kind: 'tool', turn: 'v', state: 'done' },
  ];
  const lines = P.focusLines(items, P.focusHidden(items));
  assert.deepEqual([...lines.keys()], ['a', 'c']);
  assert.deepEqual(lines.get('a').rows, ['a', 'k', 'b'], 'one run across the quiet reply and the hidden row');
  assert.equal(lines.get('a').calls, 2);
  assert.equal(P.focusLines(items, null).size, 0, 'none with Focus view off');
});

test("on a Codex page every answer stays; its narration folds into the run, except a turn's last narration when the turn has no answer", () => {
  const items = [
    { id: 'u', kind: 'user', turn: 't' },
    { id: 'n1', kind: 'text', turn: 't', phase: 'commentary', text: 'Looking.' },
    { id: 'c1', kind: 'tool', turn: 't', name: 'shell', state: 'done' },
    { id: 'a1', kind: 'text', turn: 't', phase: 'final_answer', text: 'First answer.' },
    { id: 'n2', kind: 'text', turn: 't', phase: 'commentary', text: 'One more check.' },
    { id: 'c2', kind: 'tool', turn: 't', name: 'shell', state: 'done' },
    { id: 'a2', kind: 'text', turn: 't', phase: 'final_answer', text: 'Second answer.' },
    { id: 'u2', kind: 'user', turn: 'w' },
    { id: 'n3', kind: 'text', turn: 'w', phase: 'commentary', text: 'Working.' },
    { id: 'c3', kind: 'tool', turn: 'w', name: 'shell', state: 'running' },
    { id: 'n4', kind: 'text', turn: 'w', phase: 'commentary', text: 'Still working.' },
  ];
  const hidden = P.focusHidden(items);
  assert.deepEqual([...hidden], ['n1', 'c1', 'n2', 'c2', 'n3', 'c3'], 'both answers and the last narration of a turn with no answer stay');
  const lines = P.focusLines(items, hidden);
  assert.deepEqual([...lines.keys()], ['n1', 'n2', 'n3']);
  assert.deepEqual([...lines.values()].map((l) => l.ids), [['c1'], ['c2'], ['c3']]);
});

test('a notice sent into the conversation during a turn stays in view between the runs of calls on either side', () => {
  const items = [
    { id: 'u', kind: 'user', turn: 't' },
    { id: 'a', kind: 'tool', turn: 't', state: 'done' },
    { id: 'm', kind: 'user', turn: 't', text: 'Also keep the count.' },
    { id: 'n', kind: 'aside', turn: 't', system: true, label: 'Supervisor notice from Agent Tower', text: 'A conversation finished its turn.' },
    { id: 'h', kind: 'aside', turn: 't', label: 'Hook feedback', text: 'Carry on.' },
    { id: 'b', kind: 'tool', turn: 't', state: 'done' },
    { id: 'x', kind: 'text', turn: 't', text: 'Done.' },
  ];
  const hidden = P.focusHidden(items);
  assert.ok(!hidden.has('m') && !hidden.has('n'), 'your message stays, and so does the notice the program took up');
  assert.ok(hidden.has('h'), "a hook's feedback folds away with the work");
  assert.deepEqual([...P.focusLines(items, hidden).keys()], ['a', 'h']);
});

/* A log as the page draws it, with two runs, and rows() over it with `open` as the runs shown. */
function stand(open) {
  const doc = fakeDocument();
  doc.createElement = (tag) => fakeEl(tag);
  const log = fakeEl('div');
  doc.body.append(log);
  const rows = {};
  for (const it of TURN.slice(0, 8)) { rows[it.id] = { el: fakeEl('div'), item: it }; rows[it.id].el.className = `row-${it.id}`; log.append(rows[it.id].el); }
  const toggled = [];
  const lines = FV.rows({ doc, entry: (id) => rows[id] || null, isOpen: (key) => open.has(key), toggle: (key) => toggled.push(key), post() {} });
  return { log, lines, toggled, order: () => log.children.map((c) => c.className.split(' ')[0]) };
}

test("each run's line sits in front of that run, and a click on it opens only that run", () => {
  const map = P.focusLines(TURN, P.focusHidden(TURN));
  const s = stand(new Set(['c5']));
  s.lines.place(map);
  assert.deepEqual(s.order(), ['row-u1', 'focus-line', 'focus-bg', 'row-c1', 'row-c2', 'row-c3', 'row-c4', 'row-x1', 'focus-line', 'focus-bg', 'row-c5', 'focus-end', 'row-x2'],
    'opening the second run gives it a Collapse row; the first stays folded');
  const [first, second] = s.log.children.filter((c) => c.className.startsWith('focus-line'));
  assert.deepEqual([first.getAttribute('aria-expanded'), second.getAttribute('aria-expanded')], ['false', 'true']);
  second.click();
  first.click();
  assert.deepEqual(s.toggled, ['c5', 'c1'], 'each line opens or folds its own run');
  const t = stand(new Set());
  t.lines.place(map);
  assert.equal(t.log.children.filter((c) => c.className.startsWith('focus-end')).length, 0);
});

test('the page keeps a run open when it absorbs the run next to it, and drops a run that has gone', () => {
  assert.match(PAGE, /function focusRuns\(lines\) \{[\s\S]*?for \(const \[key, line\] of lines\) \{\n\s*for \(const id of line\.rows\) runOf\.set\(id, key\);\n\s*lastRun\.set\(line\.turn, key\);\n\s*if \(!focusOpen\.has\(key\) && line\.rows\.some\(\(id\) => focusOpen\.has\(id\)\)\) focusOpen\.add\(key\);\n\s*\}\n\s*for \(const key of \[\.\.\.focusOpen\]\) if \(!lines\.has\(key\)\) focusOpen\.delete\(key\);/);
  assert.match(PAGE, /thinking: \(key\) => \{ const turn = focusThinkingTurn\(\); return turn != null && focusLastRun\.get\(turn\) === key; \},/, "the turn in progress shows its thinking on its last run's line");
  assert.doesNotMatch(PAGE, /focusOpen\.has\(e\.item\.turn\)/, 'nothing opens by turn');
});

test('a thought with words stays in Focus view as its own row; an empty one, only a signature, folds away', () => {
  const items = [
    { id: 'u', kind: 'user', turn: 't' },
    { id: 'k1', kind: 'reasoning', turn: 't', text: 'The retry count is read once, so the change needs a restart.' },
    { id: 'a', kind: 'tool', turn: 't', state: 'done' },
    { id: 'k2', kind: 'reasoning', turn: 't', text: '' },
    { id: 'b', kind: 'tool', turn: 't', state: 'done' },
    { id: 'x', kind: 'text', turn: 't', text: 'Done.' },
  ];
  const hidden = P.focusHidden(items);
  assert.ok(!hidden.has('k1') && hidden.has('k2'));
  assert.deepEqual([...P.focusLines(items, hidden).keys()], ['a'], 'the calls after the thought, and the empty one between them, are one run');
  assert.equal(P.thoughtSaid(items[1]), true);
  assert.equal(P.thoughtSaid(items[3]), false);
});
