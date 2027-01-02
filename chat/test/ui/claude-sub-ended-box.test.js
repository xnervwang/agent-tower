// BSD 3-Clause License
// Copyright (c) 2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What the box under a Claude Code subagent's call shows once the user turned the call down, as the Claude Code panel
 * shows any failed call's result (its renderError reads it through the same list of the program's own sentences as a
 * call of the conversation's own): nothing for the program's sentence for a subagent's refused call, only the user's
 * words for a refusal given with words, and any other failure's output as it is. A subagent's call carries no outcome
 * of its own (the engine gives it an end word instead: src/engines/claude/mapper.js), so the page reads its result
 * here with none (media/chat.js resultShown).
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const vm = require('../../src/ui/view-model.js');
const P = require('../../media/chat.js');
const chatText = require('./page-text');

const ROOT = path.join(__dirname, '..', '..', '..');
const M = require(path.join(ROOT, 'src', 'engines', 'claude', 'mapper.js'));
const { SUBAGENT_REFUSED } = require(path.join(ROOT, 'src', 'engines', 'claude', 'call-end.js'));
const T = 1700000000000;
const SID = '3c1d2e4f-5a6b-4c7d-8e9f-0a1b2c3d4e5f';
const REFUSED_LEAD = "The user doesn't want to proceed with this tool use. The tool use was rejected (eg. if it was a file edit, the new_string was NOT written to the file). ";

/* The row of the subagent's Bash call once its result `content` came, marked as the user's refusal when `refused`. */
function subRow(content, { refused = true, isError = true } = {}) {
  const m = M.createMapper({ now: () => T, jobs: null, durable: () => [] });
  m.startTurn('turn-1');
  const evs = [{ type: 'turnStart', turnId: 'turn-1', at: T }];
  const feed = (r) => evs.push(...m.feed(r));
  feed({ type: 'assistant', session_id: SID, parent_tool_use_id: null,
    message: { id: 'msg_a1', role: 'assistant', content: [{ type: 'tool_use', id: 'toolu_a1', name: 'Agent', input: { description: 'Tidy the build', prompt: 'Tidy it.', subagent_type: 'general-purpose' } }] } });
  feed({ type: 'assistant', session_id: SID, parent_tool_use_id: 'toolu_a1',
    message: { id: 'msg_b1', role: 'assistant', content: [{ type: 'tool_use', id: 'toolu_b1', name: 'Bash', input: { command: 'rm -rf build', description: 'Remove the build folder' } }] } });
  feed({ type: 'user', session_id: SID, parent_tool_use_id: 'toolu_a1', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'toolu_b1', content, is_error: isError }] },
    ...(refused ? { tool_use_result: 'User rejected tool use', tool_result_meta: [{ id: 'toolu_b1', non_execution_kind: 'user-rejected', call_ended: 'refused' }] } : {}) });
  let s = vm.reduce(vm.initialState(), { type: 'ui.agent', engine: 'claude' });
  s = vm.reduceAll(evs, s, T + 2);
  const agent = s.items.find((i) => i.kind === 'tool' && i.name === 'Agent');
  const row = ((agent && agent.child && agent.child.entries) || []).find((e) => e.kind === 'tool' && e.name === 'Bash');
  assert.ok(row, 'the subagent\'s call is a step of its Agent row');
  return row;
}
const shown = (row) => P.resultShown('Claude Code', row, P.outcomeOf('Claude Code', row));

test('a subagent\'s call the user said no to shows nothing of the program\'s sentence for it', () => {
  const row = subRow(SUBAGENT_REFUSED);
  assert.equal(row.state, 'error');
  assert.equal(shown(row), '');
});

test('the same holds for the sentence the program writes when the refusal stops the turn', () => {
  const row = subRow(`${REFUSED_LEAD}STOP what you are doing and wait for the user to tell you how to proceed.`);
  assert.equal(shown(row), '');
});

test('a subagent\'s call refused with the user\'s words shows those words alone', () => {
  const row = subRow(`${REFUSED_LEAD}The user provided the following reason for the rejection: keep the build folder`);
  assert.equal(shown(row), 'keep the build folder');
});

test('any other failure of a subagent\'s call shows its output as it is, and another page keeps the result', () => {
  const row = subRow('ls: cannot access build: No such file or directory\n', { refused: false });
  assert.equal(shown(row), 'ls: cannot access build: No such file or directory\n');
  assert.equal(P.resultShown('OpenCode', { state: 'error', result: SUBAGENT_REFUSED }, null), SUBAGENT_REFUSED);
});

test('the steps listed in a subagent\'s box read each result the same way', () => {
  const page = chatText.script();
  const at = page.indexOf('function stepRow(e, open) {');
  assert.ok(at > 0);
  const body = page.slice(at, page.indexOf('\n  }\n', at));
  assert.match(body, /P\.resultShown\(AGENT, e, null\)/);
  assert.doesNotMatch(body, /el\('pre', null, e\.result\)/);
});
