// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What the OUT box of a Claude Code call shows once the user declined it, stopped it or it was interrupted, as the Claude
 * Code panel shows such a call's result: nothing for the program's own sentence of such an end (the note it adds after
 * a refusal left off first), the result's words as they are for any other, the words the user gave in either form a
 * result holds them in; a failed shell call's output without the parts the program marks as written for the model
 * alone. And an EnterWorktree's row: the program's sentence after its result left off where the result came as one
 * text, its box then opening the whole result in an editor, and the whole result shown where it came as blocks.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const EW = require('../../media/claude-ended-words.js');
const TN = require('../../media/claude-tool-names.js');
const P = require('../../media/chat.js');
const vm = require('../../src/ui/view-model');
const M = require('../../../src/engines/claude/mapper');
const { SCRIPTS } = require('../../src/ui/page-files');
const chatText = require('./page-text');

const PAGE = chatText.script();
const REFUSED = "The user doesn't want to proceed with this tool use. The tool use was rejected (eg. if it was a file edit, the new_string was NOT written to the file).";
const DECLINED = `${REFUSED} STOP what you are doing and wait for the user to tell you how to proceed.`;
/* What the program writes for a call stopped while it ran. */
const RAN = `${DECLINED} Correction to the text above: this call was stopped while running, not refused before it ran. It may have run in part or in full, and its changes may have been written. No permission prompt was involved. Work it started elsewhere (a remote command, a background process) may still be running, so check before starting the same work again. The instruction to stop and wait still stands.`;
/* Words of such a result the panel does not know as the program's own. */
const OTHER = `${DECLINED} Correction to the text above: this call was stopped while running, not refused before it ran.`;
/* A session id, made up. */
const SID = '6f1d2c3b-0a9e-4b7c-8d6e-5f4a3b2c1d0e';
const NOTE = "\n\nNote: The user's next message may contain a correction or preference. Pay close attention \u2014 if they explain what went wrong or how they'd prefer you to work, consider saving that to memory for future sessions.";

test("the program's own sentence for a declined, stopped or interrupted call shows nothing; other words show as they are", () => {
  assert.equal(EW.OWN.has(RAN), true);
  assert.equal(EW.shown(RAN), '', 'a call stopped while it ran, as the program words it');
  assert.equal(EW.shown(DECLINED), '', 'a call declined with no words');
  assert.equal(EW.shown(DECLINED + NOTE), '', 'with the note after it');
  assert.equal(EW.shown('[Request interrupted by user for tool use]'), '', 'an interrupted call');
  assert.equal(EW.shown(OTHER), OTHER, 'words the panel does not know as the program\'s own show as they are');
  assert.equal(EW.shown(`${RAN}\npartial output`), `${RAN}\npartial output`, 'and so does the program\'s sentence with more after it');
  assert.equal(EW.shown(`${REFUSED} The user provided the following reason for the rejection: use tabs${NOTE}`), 'use tabs', 'the words the user gave, without the note');
  assert.equal(EW.shown(`${REFUSED} To tell you how to proceed, the user said:\nuse tabs`), 'use tabs', 'in the other form too');
  assert.equal(EW.shown(`partial output\n${RAN}`, [`\n${RAN}`]), 'partial output', 'the parts written for the model alone taken out first');
});

test('a call stopped while it ran shows its result in its box unless it is the program\'s own sentence, on a Claude Code page only', () => {
  const stopped = (result) => ({ kind: 'tool', name: 'Bash', state: 'aborted', outcome: 'interrupted', result });
  const o = P.outcomeOf('Claude Code', stopped(OTHER));
  assert.deepEqual(o, { label: 'Stopped', reason: '' });
  assert.equal(P.endedOut('Claude Code', stopped(OTHER), o), OTHER);
  assert.equal(P.endedOut('Claude Code', stopped(RAN), o), '');
  assert.equal(P.endedOut('OpenCode', stopped(OTHER), o), '', 'another page shows the words the user gave alone');
  assert.equal(P.endedOut('Claude Code', { ...stopped(OTHER), reason: 'too slow' }, { label: 'Stopped', reason: 'too slow' }), 'too slow');
  assert.equal(P.resultShown('Claude Code', stopped(OTHER), o), OTHER);
  assert.equal(P.resultShown('Claude Code', { kind: 'tool', name: 'Read', state: 'done', result: 'one line' }, null), 'one line', 'a call that ended done shows its result');
  /* The page draws a row's box with it, and opens the row on it. */
  assert.ok(PAGE.includes('declined ? P.endedOut(AGENT, item, declined) :'), "the row's result");
  assert.equal(PAGE.split('P.resultShown(AGENT, entry.item, declined)').length - 1, 4, "and the box drawn again (Show more, Show less)");
  assert.ok(PAGE.includes("!(declined && !result && !feedback)) setOpen(entry, true);"), 'a failed row with words to show opens on them');
  assert.ok(PAGE.includes("(waiting || (!!declined && !result))"), 'an MCP row with nothing to show draws no box');
  /* Those words are not drawn as a failure's: the call did not fail. */
  assert.ok(PAGE.includes("const ended = !!P.outcomeOf(AGENT, it) || (typeof CEW !== 'undefined' && !!CEW && !!CEW.heldWord(it));\n    const failedOf = hook('failedOut');\n    const FO = failedOf ? failedOf(it, ended, shell, entry, result) : null;"), 'not by ClaudeFailedOut');
  assert.ok(PAGE.includes("return it.state === 'error' && !ended && window.ClaudeFailedOut"), 'which the panel look\'s hook takes for a call that did not end so');
  assert.ok(PAGE.includes("shell && it.state === 'error' && !ended && !fold && !(CL && CL.blockOf(it)) && window.ClaudeShellFailure"), 'nor by ClaudeShellFailure');
  const at = (f) => SCRIPTS.findIndex((e) => e[1] === f);
  assert.ok(at('claude-ended-words.js') >= 0 && at('claude-ended-words.js') < at('chat.js'), 'the page loads it before chat.js');
});

/* The program's entry for a call the user refused, which says why it did not run. */
const REJECTED_ENTRY = { non_execution_kind: 'user-rejected' };

test('the words the user gave with a refusal, in either form and without the note after them', () => {
  const said = `${REFUSED} To tell you how to proceed, the user said:\nuse tabs, not spaces${NOTE}`;
  assert.deepEqual(P.declineOf('Claude Code', 'error', said), { label: 'Declined', reason: 'use tabs, not spaces' });
  assert.deepEqual(P.declineOf('Claude Code', 'error', `${REFUSED} The user provided the following reason for the rejection: smaller steps${NOTE}`), { label: 'Declined', reason: 'smaller steps' });
  assert.deepEqual(M.resultOutcome(said, { isError: true, tool: 'Bash', entry: REJECTED_ENTRY }), { outcome: 'declined', reason: 'use tabs, not spaces' }, 'the engine reads it too');
  assert.deepEqual(M.resultOutcome(`${REFUSED} The user provided the following reason for the rejection: smaller steps${NOTE}`, { isError: true, tool: 'Bash', entry: REJECTED_ENTRY }),
    { outcome: 'declined', reason: 'smaller steps' });
});

test("a failed shell call's output leaves out what the program wrote for the model alone", () => {
  const entry = { id: 't1', for_claude: ['\nTry a narrower search.', 7, ''] };
  assert.deepEqual(M.forClaudePartsOf(entry, { tool: 'Bash', isError: true }), ['\nTry a narrower search.']);
  assert.deepEqual(M.forClaudePartsOf(entry, { tool: 'PowerShell', isError: true }), ['\nTry a narrower search.']);
  assert.equal(M.forClaudePartsOf(entry, { tool: 'Bash', isError: false }), null, 'not on a call that did not fail');
  assert.equal(M.forClaudePartsOf(entry, { tool: 'Read', isError: true }), null, 'nor on a call that is not a shell call');
  const events = [{ type: 'ui.agent', engine: 'claude' }, { type: 'turnStart', turnId: 't', at: 1 }, { type: 'toolCall', id: 't1', name: 'Bash', input: { command: 'grep -r x .' }, at: 2 },
    { type: 'toolResult', id: 't1', content: 'Exit code 2\ngrep: bad\nTry a narrower search.', isError: true, forClaudeParts: ['\nTry a narrower search.'], at: 3 }];
  const item = vm.reduceAll(events, vm.initialState(), 4).items.find((it) => it.kind === 'tool');
  assert.deepEqual(item.forClaudeParts, ['\nTry a narrower search.']);
  assert.equal(P.resultShown('Claude Code', item, null), 'Exit code 2\ngrep: bad');
  assert.equal(P.resultShown('OpenCode', item, null), 'Exit code 2\ngrep: bad\nTry a narrower search.', 'another page keeps the whole result');
  const live = M.createMapper({ now: () => 1000, jobs: null, durable: () => [] });
  live.startTurn('turn-1');
  const out = [
    ...live.feed({ type: 'assistant', session_id: SID, parent_tool_use_id: null, message: { id: 'm1', role: 'assistant', content: [{ type: 'tool_use', id: 't1', name: 'Bash', input: { command: 'grep -r x .' } }] } }),
    ...live.feed({ type: 'user', session_id: SID, parent_tool_use_id: null, message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 't1', content: 'Exit code 2\nTry a narrower search.', is_error: true }] },
      tool_result_meta: [{ id: 't1', for_claude: ['\nTry a narrower search.'] }] }),
  ];
  const ev = out.find((e) => e.type === 'toolResult');
  assert.deepEqual(ev && ev.forClaudeParts, ['\nTry a narrower search.'], 'the engine gives the parts from tool_result_meta');
});

test("an EnterWorktree's result leaves the program's sentence off where it came as one text, its box then opening the whole", () => {
  const whole = `Switched to worktree wt at /w/.claude/worktrees/wt.${TN.ENTERED_TAIL}`;
  const row = (extra) => ({ kind: 'tool', name: 'EnterWorktree', state: 'done', input: { name: 'wt' }, result: whole, ...extra });
  assert.deepEqual(TN.worktreeRow(row()), { name: 'Enter worktree', summary: 'wt', fields: '', said: 'Switched to worktree wt at /w/.claude/worktrees/wt.', cut: true });
  assert.deepEqual(TN.worktreeRow(row({ resultInBlocks: true })), { name: 'Enter worktree', summary: 'wt', fields: '', said: whole, cut: false },
    'a result that came as blocks shows whole');
  assert.equal(TN.worktreeRow({ kind: 'tool', name: 'ExitWorktree', state: 'done', input: { action: 'keep' }, result: 'Left.' }).cut, false);
  assert.deepEqual(M.inBlocksOf('EnterWorktree', [{ type: 'text', text: whole }]), { resultInBlocks: true });
  assert.equal(M.inBlocksOf('EnterWorktree', whole), null);
  assert.equal(M.inBlocksOf('Bash', [{ type: 'text', text: 'x' }]), null, 'only for the calls whose row is drawn by it');
  const live = M.createMapper({ now: () => 1000, jobs: null, durable: () => [] });
  live.startTurn('turn-1');
  const fed = [
    ...live.feed({ type: 'assistant', session_id: SID, parent_tool_use_id: null, message: { id: 'm2', role: 'assistant', content: [{ type: 'tool_use', id: 'w1', name: 'EnterWorktree', input: { name: 'wt' } }] } }),
    ...live.feed({ type: 'user', session_id: SID, parent_tool_use_id: null, message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'w1', content: [{ type: 'text', text: whole }] }] } }),
  ];
  assert.equal((fed.find((e) => e.type === 'toolResult') || {}).resultInBlocks, true, 'the engine says so of a result it got as blocks');
  const events = [{ type: 'ui.agent', engine: 'claude' }, { type: 'turnStart', turnId: 't', at: 1 }, { type: 'toolCall', id: 'w1', name: 'EnterWorktree', input: { name: 'wt' }, at: 2 },
    { type: 'toolResult', id: 'w1', content: whole, isError: false, resultInBlocks: true, at: 3 }];
  const item = vm.reduceAll(events, vm.initialState(), 4).items.find((it) => it.kind === 'tool');
  assert.equal(item.resultInBlocks, true, 'the page holds it');
  assert.ok(PAGE.includes('!!(TN.worktreeRow(entry.item) || {}).cut)'), "the row's box opens the whole result in an editor where the sentence was left off");
});

test("a Plan mode row's Entered opens the result in an editor where it is not the program's own words for entering plan mode", () => {
  const own = `${TN.PLAN_ENTERED.head}In plan mode, explore first.\n\n${TN.PLAN_ENTERED.tail}`;
  assert.equal(TN.enteredOwn(own), true, "the program's own words: Entered opens nothing");
  assert.equal(TN.enteredOwn('Plan mode is on. Read the code and write the plan.'), false, 'other words: Entered opens them');
  assert.equal(TN.enteredOwn(undefined), false);
  assert.ok(PAGE.includes("const entersOpen = !!own && !!own.entered && item.state === 'done' && !!TN && !TN.enteredOwn(item.result);"));
  assert.ok(PAGE.includes(": entersOpen ? 'output' : '';"), 'its words open the result, as the words of the rows that open a part of the call do');
});
