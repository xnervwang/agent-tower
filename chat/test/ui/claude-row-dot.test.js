// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The dot of a call's row on a Claude Code or OpenCode page where the call ended without going through, as the Claude
 * Code panel's new look draws the dot of a row whose secondary line says how the call ended (media/claude-row-look.css):
 * a ring 1.5px wide in the quiet ink with nothing inside it, in every theme, on the rows whose words are a pill (a
 * declined, stopped or interrupted call, a plan kept in plan mode) and on a call the turn left without a result. A call
 * that failed keeps its red dot, one that went through its green one, an approved plan's row is done. A Codex page keeps
 * its own.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { rulesOf, of, specificity, compare } = require('./css-rules');
const { STYLES } = require('../../src/ui/page-files');
const vm = require('../../src/ui/view-model');
const M = require('../../../src/engines/claude/mapper');
const P = require('../../media/chat.js');
const CEW = require('../../media/claude-end-words.js');
const chatText = require('./page-text');

const ROOT = path.join(__dirname, '..', '..');
const read = (f) => fs.readFileSync(path.join(ROOT, 'media', f), 'utf8');
const SHEET = rulesOf(read('claude-row-look.css'));
const CHAT = rulesOf(chatText.style());
const PAGE = chatText.script();

const PG = 'body[data-look="panel"]';
const RING = [
  `${PG} .tool.tl:not(.state-done):has(> .tool-head > .tool-state.declined:not(:empty))::before`,
  `${PG} .tool.tl.state-aborted::before`,
];
const PILL = [
  `${PG} .tool:not(.state-done) > .tool-head > .tool-state.declined:not(:empty)`,
  `${PG} .tool.state-aborted > .tool-head > .tool-state:not(:empty)`,
];
const beats = (a, b) => compare(specificity(a), specificity(b)) > 0;

test('the dot of a row that ended so is a ring 1.5px wide in the quiet ink, with nothing inside it', () => {
  for (const s of RING) {
    assert.deepEqual(of(SHEET, s), {
      'box-sizing': 'border-box',
      border: '1.5px solid var(--cc-quiet, var(--at-ink-quiet))',
      background: 'transparent',
    }, s);
  }
  /* The ring's outside is the dot's own 7px circle, where the page puts every row's dot. */
  assert.deepEqual([of(CHAT, '.tl::before').width, of(CHAT, '.tl::before').height, of(CHAT, '.tl::before')['border-radius']], ['7px', '7px', '50%']);
});

test("the ring wins over the page's red dot of a failed call and its grey one of a call that stopped, and the line stays out of it", () => {
  assert.equal(of(CHAT, '.tl.state-error::before').background, 'var(--fail-dot, var(--fail))', 'a failed call keeps its red dot');
  for (const s of RING) {
    for (const theirs of ['.tl::before', 'body .tl::before', '.tl.state-error::before'])
      assert.ok(beats(s, theirs), `${s} over ${theirs}`);
  }
  /* The line down the rows leaves 7px on either side of each dot's middle, so none of it shows inside the ring. */
  assert.match(of(CHAT, 'body .tl[data-steps="mid"]::after').background, /transparent 0 calc\(var\(--dot-mid\) \+ 7px\)/);
  /* A command still running in the background keeps its ring in the colour of a running call. */
  assert.ok(beats('body #log .tool.tl.bg-runs::before', RING[1]), "the background command's ring over this one");
});

test('it is the same in every theme: no light or high contrast rule draws these dots again', () => {
  const dots = SHEET.filter((r) => /::before$/.test(r.selector) && /\.tool\.tl/.test(r.selector) && /declined|state-aborted/.test(r.selector));
  assert.deepEqual(dots.map((r) => r.selector), RING);
});

test('the ring is on the rows whose words are a pill, by the same conditions', () => {
  const cond = (s) => s.replace(/::before$/, '');
  assert.equal(cond(RING[0]), `${PG} .tool.tl:not(.state-done):has(${PILL[0].slice(`${PG} .tool:not(.state-done)`.length).trim()})`);
  assert.ok(PILL.every((s) => SHEET.some((r) => r.selector === s)), "the pill's rules are in the sheet");
  assert.equal(cond(RING[1]), `${PG} .tool.tl.state-aborted`, 'a call the turn left without a result, whatever its words');
});

/* A turn's rows on the page; the Claude engine reads each call's result from the program (mapper.resultOutcome). The
   rows are a declined command, a kept plan, an approved plan, a command stopped while it ran (it and the declined
   command carry the program's non_execution_kind for a user refusal), a call whose only result is the program's stop
   line with no reason, a failed call, a completed call, a refused call that may have run (the engine's `cut`,
   mapper.ranOutcome), and a call the turn left running. */
function rows() {
  const DECLINED = "The user doesn't want to proceed with this tool use. The tool use was rejected (eg. if it was a file edit, the new_string was NOT written to the file).";
  const REFUSED = { non_execution_kind: 'user-rejected' };
  const calls = [
    ['c1', 'Bash', DECLINED, true, REFUSED],
    ['c2', 'ExitPlanMode', 'User chose to stay in plan mode. Keep planning.', true],
    ['c3', 'ExitPlanMode', 'User has approved your plan. You can now start coding.', false],
    ['c4', 'Bash', `${DECLINED} Correction to the text above: this call was stopped while running, not refused before it ran.`, true, REFUSED],
    ['c5', 'Bash', '[Request interrupted by user for tool use]', true],
    ['c6', 'Bash', 'Exit code 1\nno such file', true],
    ['c7', 'Bash', 'hello', false],
  ];
  const events = [{ type: 'ui.agent', engine: 'claude' }, { type: 'turnStart', turnId: 't1', at: 1 }, { type: 'userMessage', text: 'go', at: 1 }];
  let at = 2;
  for (const [id, name, content, isError, entry] of calls) {
    events.push({ type: 'toolCall', id, name, input: {}, at: at++ });
    events.push({ type: 'toolResult', id, content, isError, ...(M.resultOutcome(content, { isError, tool: name, entry }) || {}), at: at++ });
  }
  events.push({ type: 'toolCall', id: 'c9', name: 'Bash', input: {}, at: at++ });
  events.push({ type: 'toolResult', id: 'c9', content: `${DECLINED} STOP what you are doing and wait for the user to tell you how to proceed.`, isError: true, outcome: 'interrupted', cut: true, at: at++ });
  events.push({ type: 'toolCall', id: 'c8', name: 'Bash', input: { command: 'sleep 90' }, at: at++ });
  events.push({ type: 'turnEnd', turnId: 't1', reason: 'aborted', at: at++ });
  return vm.reduceAll(events, vm.initialState(), at).items.filter((it) => it.kind === 'tool');
}

test('declined, kept, stopped and interrupted calls and a call the turn left running get the ring; failed, completed and approved calls do not, and neither does a call whose only result is the stop line', () => {
  /* The row's dot comes from its classes (chat.js): its state, plus `declined` on its end words once it has an
     outcome. Those words draw the ring when they are not empty (claude-end-words.js declinedWord). */
  const words = (it) => { const out = P.outcomeOf('Claude Code', it); return out ? CEW.declinedWord(it, out.label) : null; };
  const ring = (it) => (it.state !== 'done' && !!words(it)) || it.state === 'aborted';
  assert.deepEqual(rows().map((it) => [it.toolId, it.state, words(it), ring(it)]), [
    ['c1', 'error', 'Declined', true],
    ['c2', 'error', 'Stayed in plan mode', true],
    ['c3', 'done', 'Approved', false],
    ['c4', 'error', 'Stopped', true],
    ['c5', 'error', '', false],
    ['c6', 'error', null, false],
    ['c7', 'done', null, false],
    ['c9', 'error', 'Interrupted', true],
    ['c8', 'aborted', null, true],
  ]);
  assert.ok(PAGE.includes("entry.el.className = `tool tl state-${item.state}${waiting ? ' waiting' : ''}"), "a call's row has its state as a class");
  assert.ok(PAGE.includes("entry.state.classList.toggle('declined', !!declined);"), 'and its words declined once it has an outcome');
  assert.ok(PAGE.includes('if (declined) entry.state.textContent = declinedWord;'), 'which are then that outcome, as the panel words it (claude-end-words.js)');
});

test("the sheet comes after the page's, and the ring does not reach a Codex page", () => {
  const at = (f) => STYLES.findIndex((e) => e[0] === 'media' && e[1] === f);
  assert.ok(at('claude-row-look.css') > at('chat.css') && at('chat.css') >= 0);
  for (const s of RING) assert.ok(s.startsWith(PG), s);
});
