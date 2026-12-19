// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for a Claude Code call you declined or stopped: its row says Declined or Interrupted, as Claude Code's panel
 * marks it, and shows only the words you gave with Deny, not the text Claude Code told the model.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const P = require('../../media/chat.js');

const PAGE = fs.readFileSync(path.join(__dirname, '..', '..', 'media', 'chat.js'), 'utf8');
const NO = "The user doesn't want to proceed with this tool use. The tool use was rejected (eg. if it was a file edit, the new_string was NOT written to the file). STOP what you are doing and wait for the user to tell you how to proceed.";
const WITH = "The user doesn't want to proceed with this tool use. The tool use was rejected (eg. if it was a file edit, the new_string was NOT written to the file). The user provided the following reason for the rejection: use tabs, not spaces";

test('a declined or stopped Claude Code call is marked so, with only the words you gave', () => {
  assert.deepEqual(P.declineOf('Claude Code', 'error', NO), { label: 'Declined', reason: '' });
  assert.deepEqual(P.declineOf('Claude Code', 'error', WITH), { label: 'Declined', reason: 'use tabs, not spaces' });
  assert.deepEqual(P.declineOf('Claude Code', 'aborted', '[Request interrupted by user for tool use]'), { label: 'Interrupted', reason: '' });
  assert.equal(P.declineOf('Claude Code', 'error', 'Error: file not found'), null, 'another failure keeps its text');
  assert.equal(P.declineOf('Claude Code', 'done', NO), null, 'nor a call that ran');
  assert.equal(P.declineOf('OpenCode', 'error', NO), null, 'only Claude Code says it this way');
});

test('the row puts the mark in place of its line count, keeps the text it hides as a tooltip, and does not open for it', () => {
  assert.match(PAGE, /const blocked = CL \? CL\.blockOf\(item\) : null;\n\s*const declined = blocked \? null : P\.outcomeOf\(AGENT, item\);\n[\s\S]{0,1600}?\n\s*const result = blocked \? `Auto mode: \$\{blocked\}` : declined \? P\.endedOut\(AGENT, item, declined\) : refusal \? refusal\.text : own && own\.worktree \? own\.worktree\.said : P\.resultShown\(AGENT, item, null\);/);
  assert.match(PAGE, /if \(declined\) entry\.state\.textContent = declinedWord;/);
  assert.match(PAGE, /const declinedWord = declined \? \(CEW \? CEW\.declinedWord\(item, declined\.label\) : declined\.label\) : '';/,
    'the outcome\'s word, as the panel words it on a Claude Code page (claude-end-words.js)');
  assert.match(PAGE, /entry\.state\.title = declined \? String\(item\.result \|\| ''\)\.trim\(\) : opensPage \? 'Open the page it got in an editor' : '';/);
  assert.match(PAGE, /&& !\(declined && !result && !feedback\)\) setOpen\(entry, true\);/, "a decline with words to show (yours, or a result that is not the program's own sentence) opens to them, as a kept plan's comments do");
});

test("the outcome the engine gives names the row's end in Claude Code's words, with the words you gave", () => {
  const vm = require('../../src/ui/view-model');
  let st = vm.reduceAll([{ type: 'ui.agent', engine: 'claude' }, { type: 'turnStart', turnId: 't1', at: 1 }, { type: 'userMessage', text: 'go', at: 1 },
    { type: 'toolCall', id: 'c1', name: 'Bash', input: { command: 'ls' }, at: 2 },
    { type: 'toolResult', id: 'c1', content: WITH, isError: true, outcome: 'declined', reason: ' use tabs, not spaces ', at: 3 },
    { type: 'toolCall', id: 'c2', name: 'ExitPlanMode', input: { plan: '# Plan' }, at: 4 },
    { type: 'toolResult', id: 'c2', content: 'User has approved your plan.', isError: false, outcome: 'approved', at: 5 },
    { type: 'toolCall', id: 'c3', name: 'Bash', input: { command: 'sleep 9' }, at: 6 },
    { type: 'toolResult', id: 'c3', content: 'whatever', isError: true, outcome: 'nonsense', at: 7 },
    { type: 'turnEnd', turnId: 't1', reason: 'aborted', at: 8 }], vm.initialState(), 8);
  const tools = st.items.filter((it) => it.kind === 'tool');
  assert.deepEqual(tools.map((t) => [t.outcome, t.reason]), [['declined', 'use tabs, not spaces'], ['approved', undefined], [undefined, undefined]]);
  assert.deepEqual(P.outcomeOf('Claude Code', tools[0]), { label: 'Declined', reason: 'use tabs, not spaces' });
  assert.deepEqual(P.outcomeOf('Claude Code', tools[1]), { label: 'Approved', reason: '' });
  assert.deepEqual(P.outcomeOf('Claude Code', { outcome: 'interrupted', state: 'aborted', result: 'x' }), { label: 'Stopped', reason: '' });
  assert.deepEqual(P.outcomeOf('Claude Code', { outcome: 'kept', state: 'error', result: 'x', reason: 'Smaller steps' }), { label: 'Stayed in plan mode', reason: 'Smaller steps' });
  assert.equal(P.outcomeOf('Claude Code', tools[2]), null, 'an outcome the engine does not give is read as none');
  assert.deepEqual(P.outcomeOf('Claude Code', { state: 'error', result: NO }), { label: 'Declined', reason: '' }, 'without one, the result is read as before');
  assert.equal(st.items.some((it) => it.kind === 'notice' && it.text === 'Stopped.'), false, "a Claude Code turn the user stopped has no Stopped. line, as on Claude Code's panel");
  st = vm.reduceAll([{ type: 'turnStart', turnId: 't1', at: 1 }, { type: 'turnEnd', turnId: 't1', reason: 'aborted', at: 2 }], vm.initialState(), 2);
  assert.equal(st.items.some((it) => it.kind === 'notice' && it.text === 'Stopped.'), false, 'nor an OpenCode one');
  st = vm.reduceAll([{ type: 'ui.agent', engine: 'codex' }, { type: 'turnStart', turnId: 't1', at: 1 }, { type: 'turnEnd', turnId: 't1', reason: 'aborted', at: 2 }], vm.initialState(), 2);
  assert.equal(st.items.some((it) => it.kind === 'notice' && it.text === 'Stopped.'), true, 'Codex keeps it');
});

test('a turn you stopped or that ended as you declined a request ends with an Interrupted row on every agent\'s page, as the new look ends it', () => {
  const CSS = fs.readFileSync(path.join(__dirname, '..', '..', 'media', 'chat.css'), 'utf8');
  assert.ok(PAGE.includes('paintAchieved(entry, item);\n        paintInterrupted(entry, item);'), "drawn with the turn's figures");
  assert.ok(PAGE.includes("if (item.reason !== 'aborted' || stoppedCallEnds(item.turn)) {"), 'only for a turn stopped, a Codex page\'s too, but for a Claude Code turn whose last call you stopped');
  assert.ok(PAGE.includes("entry.stopRow = el('div', 'interrupted-row tl');"), 'a row of the line down the reply, as a step');
  assert.ok(PAGE.includes("entry.stopRow.append(el('span', 'interrupted-words', 'Interrupted'));"));
  assert.ok(PAGE.includes('if (row) { if (row.previousElementSibling !== entry.stopRow) { row.before(entry.stopRow); moved = true; } }'), "before the figures' own row");
  assert.ok(PAGE.includes('else if (after && after.nextElementSibling !== entry.stopRow) { after.after(entry.stopRow); moved = true; }'), "else after the turn's last row");
  assert.match(CSS, /\nbody \.interrupted-row::before \{\n\s*box-sizing: border-box;\n\s*background: none;\n\s*border: 1\.5px solid var\(--muted\);/, 'a hollow dot');
});

test('an OpenCode call you denied on its card is marked declined, so that its row says Declined, not Failed', () => {
  const vm = require('../../src/ui/view-model');
  const OC = 'The user declined this tool call';
  const asked = (id, req) => ({ type: 'permission', requestId: req, toolId: id, request: { tool: 'write', path: '/w/a.txt' }, at: 3 });
  const st = vm.reduceAll([{ type: 'ui.agent', engine: 'opencode' }, { type: 'turnStart', turnId: 't1', at: 1 }, { type: 'userMessage', text: 'go', at: 1 },
    { type: 'toolCall', id: 'c1', name: 'write', input: { filePath: '/w/a.txt', content: 'one' }, at: 2 }, asked('c1', 'r1'),
    { type: 'permissionSettled', requestId: 'r1', decision: 'deny', at: 4 },
    { type: 'toolResult', id: 'c1', content: OC, isError: true, at: 5 },
    { type: 'toolCall', id: 'c2', name: 'write', input: { filePath: '/w/b.txt', content: 'one' }, at: 6 }, asked('c2', 'r2'),
    { type: 'toolResult', id: 'c2', content: OC, isError: true, at: 7 },
    { type: 'permissionSettled', requestId: 'r2', decision: 'deny', at: 8 },
    { type: 'toolCall', id: 'c3', name: 'write', input: { filePath: '/w/c.txt', content: 'one' }, at: 9 }, asked('c3', 'r3'),
    { type: 'permissionSettled', requestId: 'r3', decision: 'allowOnce', at: 10 },
    { type: 'toolResult', id: 'c3', content: 'Error: disk full', isError: true, at: 11 },
    { type: 'toolCall', id: 'c4', name: 'bash', input: { command: 'false' }, at: 12 },
    { type: 'toolResult', id: 'c4', content: 'Exit code: 1', isError: true, at: 13 }], vm.initialState(), 13);
  const tools = st.items.filter((it) => it.kind === 'tool');
  assert.deepEqual(tools.map((t) => [t.state, t.outcome]), [['error', 'declined'], ['error', 'declined'], ['error', undefined], ['error', undefined]],
    'denied before or after the call ended; a call allowed, or never asked about, that failed stays failed');
  assert.deepEqual(P.outcomeOf('OpenCode', tools[0]), { label: 'Declined', reason: '' }, "OpenCode's own words are not shown in the row");
  const cc = vm.reduceAll([{ type: 'ui.agent', engine: 'codex' }, { type: 'turnStart', turnId: 't1', at: 1 },
    { type: 'toolCall', id: 'c1', name: 'shell', input: { command: 'ls' }, at: 2 }, asked('c1', 'r1'),
    { type: 'permissionSettled', requestId: 'r1', decision: 'deny', at: 4 },
    { type: 'toolResult', id: 'c1', content: 'declined', isError: true, at: 5 }], vm.initialState(), 5);
  assert.equal(cc.items.find((it) => it.kind === 'tool').outcome, undefined, 'a Codex call keeps its own way of saying it');
});

test('reopened from its history, an OpenCode call you denied on its card is still marked declined, and a declined change keeps Open diff', () => {
  const vm = require('../../src/ui/view-model');
  const { createMapper } = require('../../src/opencode/mapper');
  /* The updates of a session's replay (session/load) as OpenCode recorded them (2.4.1, and 1.19.6 on line 1). */
  const replayOf = (file) => {
    const out = [];
    const walk = (x) => {
      if (Array.isArray(x)) x.forEach(walk);
      else if (x && typeof x === 'object') { if (x.notify === 'session/update' && x.params) out.push(x.params.update); else Object.values(x).forEach(walk); }
    };
    for (const line of fs.readFileSync(path.join(__dirname, '..', 'opencode', 'fixtures', file), 'utf8').split('\n').filter(Boolean)) {
      const step = JSON.parse(line);
      if (step.on === 'session/load') walk(step.send);
    }
    return out;
  };
  /* A call that failed as OpenCode 2.4.1 replays one: its error as its last content and as rawOutput.error. */
  const failed = (id, name, kind, rawInput, error) => [
    { sessionUpdate: 'tool_call', toolCallId: id, name, title: name, kind, status: 'pending', rawInput },
    { sessionUpdate: 'tool_call_update', toolCallId: id, status: 'failed', kind, title: name, rawInput, content: [{ type: 'content', content: { type: 'text', text: error } }], rawOutput: { error } },
  ];
  const NO = 'The user declined this tool call';
  const rowsOf = (updates) => {
    const m = createMapper({ now: (() => { let t = 1000; return () => (t += 10); })() });
    m.replayStart();
    const evs = [...updates.flatMap((u) => m.update(u)), ...m.replayEnd()];
    const st = vm.reduceAll([{ type: 'ui.agent', engine: 'opencode' }, ...evs], vm.initialState(), 5000);
    return { evs, tools: vm.toView(st).items.filter((it) => it.kind === 'tool') };
  };
  const { evs, tools } = rowsOf([
    ...replayOf('v2-load.jsonl'),
    { sessionUpdate: 'user_message_chunk', messageId: 'msg_b', content: { type: 'text', text: 'Write the notes, then fix the sum.' } },
    ...failed('w1', 'write', 'edit', { filePath: '/w/notes.txt', content: 'one\n' }, NO),
    ...failed('e1', 'edit', 'edit', { filePath: '/w/sum.js', oldString: 'a - b', newString: 'a + b' }, NO),
    ...failed('w2', 'write', 'edit', { filePath: '/w/gone.txt', content: 'two\n' }, 'Interaction cancelled because the location shut down'),
    ...failed('s1', 'shell', 'execute', { command: 'false', cwd: '/w' }, 'Exit code: 1'),
  ]);
  const declined = evs.filter((e) => e.type === 'toolResult' && e.outcome === 'declined').map((e) => e.id);
  assert.deepEqual(declined, ['call_e0cacfcbc23c597a90114ec7cf980b90', 'w1', 'e1'], "the replayed results in OpenCode's words for a call the user declined say so");
  const row = (id) => tools.find((t) => t.toolId === id);
  for (const id of declined) {
    assert.equal(row(id).state, 'error');
    assert.equal(row(id).outcome, 'declined');
    assert.deepEqual(P.outcomeOf('OpenCode', row(id)), { label: 'Declined', reason: '' }, `${id}: Declined, not Failed`);
  }
  assert.equal(P.opensDiff(row('w1'), 'OpenCode'), true, 'a declined write keeps Open diff');
  assert.equal(P.opensDiff(row('e1'), 'OpenCode'), true, 'a declined edit keeps Open diff');
  for (const id of ['w2', 's1']) {
    assert.equal(row(id).outcome, undefined, `${id}: a call that failed otherwise stays failed`);
    assert.equal(P.outcomeOf('OpenCode', row(id)), null);
  }
  assert.equal(P.opensDiff(row('w2'), 'OpenCode'), false, 'a write that failed otherwise changed nothing, and has no Open diff');
  const v1 = rowsOf(replayOf('v1-load.jsonl')).tools.find((t) => t.state === 'error');
  assert.equal(v1 && v1.outcome, 'declined', "OpenCode 1.x's words for it too");
  const live = createMapper({ now: () => 1 });
  const ended = [...live.begin('t1', 'go', 1), ...failed('w3', 'write', 'edit', { filePath: '/w/a.txt', content: 'one' }, NO).flatMap((u) => live.update(u))].find((e) => e.type === 'toolResult');
  assert.equal(ended.outcome, undefined, 'in a live turn the answer settled on the card marks it (permissionSettled)');
});
