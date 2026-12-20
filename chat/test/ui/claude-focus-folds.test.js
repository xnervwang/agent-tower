// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Focus view on a Claude Code page folds a turn's thinking with its calls, as the Claude Code panel does
 * (media/focus-folds.js, media/chat.js FOLD_PAGES): the turn of the stand-in claude program that the window step
 * claude-focus-steps plays, thirteen steps between your message and the reply (four thoughts with words, five commands
 * of which one fails, three reads and a code search), goes through Claude Code's engine (src/engines/claude/mapper.js)
 * and the view model as the page gets it, and comes out as one fold with one row: no thought in a row of its own, the
 * row's words what the calls did, its failure after a dot. The Codex and OpenCode pages keep their runs of calls.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const P = require('../../media/chat.js');
const FV = require('../../media/focus-view.js');
const FF = require('../../media/focus-folds.js');
const M = require('../../../src/engines/claude/mapper.js');
const vm = require('../../src/ui/view-model.js');
const TURN = require('../../../test/vscode/chat/helper/stand-in-turns/claude-focus-steps.js');

const PAGE = fs.readFileSync(path.join(__dirname, '..', '..', 'media', 'chat.js'), 'utf8');
const S = 'f0f0f0f0-1111-4222-8333-944444444444';
const T = Date.parse('2026-12-19T10:00:00.000Z');

/* The records the stand-in program writes for the turn, played with no gates. */
async function records() {
  const out = [];
  let n = 0;
  const base = () => ({ session_id: S, uuid: `u-${++n}` });
  const usage = { input_tokens: 3, output_tokens: 9, cache_read_input_tokens: 20000, cache_creation_input_tokens: 0 };
  const ctx = {
    id: (p) => `${p}_${++n}`, out: (r) => out.push(r), keep() {}, base, usage, model: 'claude-x', cwd: '/w',
    answer(blocks, stop) {
      const id = `msg_${++n}`;
      for (const b of blocks) out.push({ type: 'assistant', message: { model: 'claude-x', id, type: 'message', role: 'assistant', content: [b], stop_reason: stop, usage }, parent_tool_use_id: null, ...base() });
    },
    result(toolId, content, toolUseResult) {
      out.push({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: toolId, content, is_error: false }] }, parent_tool_use_id: null, ...base(), tool_use_result: toolUseResult });
    },
    end(text, extra = {}) { out.push({ type: 'result', subtype: 'success', is_error: false, stop_reason: 'end_turn', total_cost_usd: 0.01, usage, num_turns: 1, result: text, ...base(), ...extra }); },
  };
  await TURN.play(ctx, '[turn:claude-focus-steps] Check the retries.');
  return out;
}

/* The page's items for the turn, as the view model gives them from the engine's events. */
async function items() {
  const m = M.createMapper({ now: () => T, jobs: null, durable: () => [] });
  m.feed({ type: 'system', subtype: 'init', session_id: S, model: 'claude-x', permissionMode: 'default', tools: ['Bash', 'Read', 'Grep'] });
  m.startTurn('t1');
  const evs = [];
  for (const r of await records()) evs.push(...m.feed(r));
  let s = vm.reduce(vm.initialState(), { type: 'ui.agent', engine: 'claude' });
  s = vm.reduceAll(evs, s, T + 2);
  return s.items;
}

test("a Claude Code page takes the folds in; a Codex page does not", () => {
  assert.match(PAGE, /const FOLD_PAGES = new Set\(\[[^\]]*'Claude Code'[^\]]*\]\);/);
  assert.doesNotMatch(PAGE.match(/const FOLD_PAGES = new Set\(\[[^\]]*\]\);/)[0], /Codex/, 'a Codex page keeps its runs of calls');
});

test('thirteen steps between your message and the reply are one fold, its thoughts in it, said in one row', async () => {
  const all = await items();
  const kinds = all.filter((it) => it.turn === 't1' && it.kind !== 'figures').map((it) => it.kind);
  assert.equal(kinds.filter((k) => k === 'reasoning').length, 4, 'four thoughts');
  assert.equal(kinds.filter((k) => k === 'tool').length, 9, 'nine calls');
  assert.equal(kinds[kinds.length - 1], 'text', 'the reply last');
  const hidden = FF.folded(all, P.focusHidden(all));
  const shared = P.focusLines(all, P.focusHidden(all));
  assert.ok(shared.size > 1, 'the runs of calls alone split at each thought kept in view');
  const lines = FF.lines(all, hidden);
  assert.equal(lines.size, 1, 'one fold for the whole turn');
  const fold = [...lines.values()][0];
  assert.deepEqual([fold.steps, fold.calls, fold.thoughts.length, fold.failed], [13, 9, 4, 1]);
  const calls = all.filter((it) => fold.ids.includes(it.id));
  const exitCode = (it) => P.exitCode(it.name, it.result) != null;
  const w = FF.words(calls, fold, { exitCode });
  assert.equal(w.text, 'Read 3 files, searched code, ran 5 commands \u00b7 1 failed');
  assert.equal(w.state, 'error', 'its dot says a call failed');
  assert.deepEqual(FF.toggled(fold, true, []), { event: 'focus_fold_toggled', expanded: true, tool_call_count: 9, hidden_step_count: 13, error_count: 1 });
  const live = FF.lines(all.slice(0, -1), FF.folded(all.slice(0, -1), P.focusHidden(all.slice(0, -1))), { busy: true });
  const f2 = [...live.values()][0];
  assert.equal(f2.progress, 'live');
  assert.equal(FF.words(all.filter((it) => f2.ids.includes(it.id)), f2, { exitCode, thinking: true }).text, 'Thinking\u2026 9 tool calls \u00b7 1 failed',
    'while it is live the row says the step it is at and the count');
  assert.ok(FV.lineWords(calls, { exitCode }).text.startsWith('Read 3 files'), 'the shared words are lineWords\'');
});
