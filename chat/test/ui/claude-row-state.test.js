// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The words at the end of a call's row on a Claude Code or OpenCode page, as the Claude Code panel's new look writes its
 * secondary line (media/claude-row-look.css): at 12/13 of the chat's text with figures of one width, in the quiet ink,
 * the words that open something in the text colour under the pointer or the focus and always in a high contrast theme;
 * and how a call ended, where it did not end done (Declined, Stopped, Interrupted, Stayed in plan mode), as a pill in the
 * reading ink on a fill of it, the strong ink in a light theme, a contrast border and no fill in a high contrast one. An
 * approved plan's row ends done and keeps the quiet ink. A Codex page keeps its own.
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
const chatText = require('./page-text');

const ROOT = path.join(__dirname, '..', '..');
const read = (f) => fs.readFileSync(path.join(ROOT, 'media', f), 'utf8');
const SHEET = rulesOf(read('claude-row-look.css'));
const CHAT = rulesOf(chatText.style());
const DIFF = rulesOf(read('claude-diff-colors.css'));
const PAGE = chatText.script();

const PG = 'body[data-look="panel"]';
const STATE = `${PG} .tool-head > .tool-state`;
const OPENS = ':is(.fetched-open, [data-opens])';
const LINK_POINTED = `${PG} .tool-head > .tool-state${OPENS}:hover`;
const LINK_FOCUS = `${PG} .tool-head > .tool-state${OPENS}:not(.ended-fold):focus-visible`;
const LINK_HC = `${PG}.vscode-high-contrast .tool-head > .tool-state${OPENS}`;
const ENDED = (theme = '') => [
  `${PG}${theme} .tool:not(.state-done) > .tool-head > .tool-state.declined:not(:empty)`,
  `${PG}${theme} .tool.state-aborted > .tool-head > .tool-state:not(:empty)`,
];
const beats = (a, b) => compare(specificity(a), specificity(b)) > 0;
const ordered = (a, b) => SHEET.findIndex((r) => r.selector === a) < SHEET.findIndex((r) => r.selector === b);

test("a row's words at its end are at the panel's secondary size, with figures of one width, in its quiet ink", () => {
  assert.deepEqual(of(SHEET, STATE), {
    'font-size': 'calc(var(--vscode-chat-font-size, 13px) * 12 / 13)',
    'font-variant-numeric': 'tabular-nums',
    color: 'var(--cc-quiet, var(--at-ink-quiet))',
  });
  assert.equal(of(CHAT, '.tool-state')['font-size'], 'var(--small)', "the page's own size for them, which this replaces");
  for (const theirs of ['.tool-state', 'body .tool-head .tool-state', '.tool.state-running .tool-state'])
    assert.ok(beats(STATE, theirs), `${STATE} over ${theirs}`);
  assert.ok(DIFF.every((r) => !r.decl['font-size']), "a change's counts take this size too, not one of their own");
  assert.equal(of(DIFF, `${PG} .tool-state > .n-add`).color, 'var(--cc-added-text)', 'while the counts keep their green and red');
});

test('words that open something take the text colour under the pointer, and always in a high contrast theme; focused, they keep their ink and get a ring', () => {
  for (const s of [LINK_POINTED, LINK_HC]) {
    assert.equal(of(SHEET, s).color, 'var(--cc-primary, var(--vscode-foreground))', s);
    assert.ok(beats(s, STATE), `${s} over the quiet ink`);
  }
  for (const theirs of ['.tool-head .tool-state.fetched-open:hover', '.tool-head .tool-state[data-opens]:hover'])
    assert.ok(beats(LINK_POINTED, theirs), `${LINK_POINTED} over ${theirs}`);
  const kept = `${PG}:not(.vscode-high-contrast) .tool-head > .tool-state${OPENS}:not(.ended-fold):focus-visible:not(:hover)`;
  assert.equal(of(SHEET, kept).color, 'var(--cc-quiet, var(--at-ink-quiet))', 'focused but not under the pointer, they keep the quiet ink');
  assert.ok(beats(kept, '.tool-head .tool-state[data-opens]:focus-visible'), "this wins over chat.css's rule that lights them when focused");
  assert.ok(kept.includes(':not(.vscode-high-contrast)'), 'a high contrast theme keeps them in the text colour');
  assert.equal(of(SHEET, LINK_FOCUS).outline, 'none', "the browser's own ring is gone");
  const ring = of(SHEET, `${LINK_FOCUS}::after`);
  assert.deepEqual([ring.content, ring.left, ring.right, ring.height, ring['border-radius'], ring.outline, ring['outline-offset']],
    ["''", '-4px', '-4px', 'max(24px, 1lh + 4px)', '6px', 'var(--at-focus-outline, 1px solid var(--vscode-focusBorder))', '-1px'],
    "the page's ring 4px past the words at either side, at least 24px high, with the panel's 6px corners");
  assert.equal(of(CHAT, '.tool-head .tool-state.fetched-open')['text-decoration'], 'underline', 'and stay underlined, as there');
});

test('how a call ended, where it did not end done, is a pill in the reading ink on 17% of it, round, half its size wide, weight 500', () => {
  for (const s of ENDED()) {
    assert.deepEqual(of(SHEET, s), {
      '--cc-outcome-ink': 'var(--cc-ink-read, var(--at-ink-read))',
      '--cc-outcome-share': '17%',
      'padding-inline': '.5em',
      'border-radius': '1em',
      outline: '1px solid transparent',
      'outline-offset': '-1px',
      background: 'color-mix(in srgb, var(--cc-outcome-ink) var(--cc-outcome-share), transparent)',
      color: 'var(--cc-outcome-ink)',
      'font-weight': '500',
      'line-height': 'normal',
    }, s);
    assert.ok(beats(s, STATE) && beats(s, LINK_HC), `${s} over the quiet ink`);
  }
});

test('in a light theme the pill is the strong ink on 15% of it; in a high contrast theme it has no fill and the contrast border', () => {
  ENDED('.vscode-light').forEach((s, i) => {
    assert.deepEqual(of(SHEET, s), { '--cc-outcome-ink': 'var(--cc-ink-strong, var(--at-ink-strong))', '--cc-outcome-share': '15%' }, s);
    assert.ok(beats(s, ENDED()[i]) && ordered(ENDED()[i], s), `${s} over the dark theme's`);
  });
  ENDED('.vscode-high-contrast').forEach((s, i) => {
    assert.deepEqual(of(SHEET, s), { 'padding-block': '1px', 'outline-color': 'var(--vscode-contrastBorder)', background: 'none' }, s);
    assert.ok(beats(s, ENDED()[i]) && ordered(ENDED('.vscode-light')[i], s), `${s} over the others`);
  });
});

/* The rows of a turn in which you declined a call, kept a plan, approved one, and stopped one that ran; each call's
   result as the program gives it, read by the Claude engine (mapper.resultOutcome), as its page then holds them. */
function endedRows() {
  const DECLINED = "The user doesn't want to proceed with this tool use. The tool use was rejected (eg. if it was a file edit, the new_string was NOT written to the file).";
  /* The program's non_execution_kind for a user refusal; with it a declined call says Declined, and one stopped while
     it ran says Stopped. */
  const REFUSED = { non_execution_kind: 'user-rejected' };
  const calls = [
    ['c1', 'Bash', DECLINED, true, REFUSED],
    ['c2', 'ExitPlanMode', 'User chose to stay in plan mode. Keep planning.', true],
    ['c3', 'ExitPlanMode', 'User has approved your plan. You can now start coding.', false],
    ['c4', 'Bash', `${DECLINED} Correction to the text above: this call was stopped while running, not refused before it ran.`, true, REFUSED],
  ];
  const events = [{ type: 'ui.agent', engine: 'claude' }, { type: 'turnStart', turnId: 't1', at: 1 }, { type: 'userMessage', text: 'go', at: 1 }];
  let at = 2;
  for (const [id, name, content, isError, entry] of calls) {
    events.push({ type: 'toolCall', id, name, input: {}, at: at++ });
    events.push({ type: 'toolResult', id, content, isError, ...(M.resultOutcome(content, { isError, tool: name, entry }) || {}), at: at++ });
  }
  events.push({ type: 'toolCall', id: 'c5', name: 'Bash', input: { command: 'sleep 90' }, at: at++ });
  events.push({ type: 'turnEnd', turnId: 't1', reason: 'aborted', at: at++ });
  return vm.reduceAll(events, vm.initialState(), at).items.filter((it) => it.kind === 'tool');
}

test('Declined, Stayed in plan mode and Stopped end rows that are not done; an approved plan ends its row done', () => {
  const rows = endedRows();
  assert.deepEqual(rows.map((it) => [it.toolId, it.state, (P.outcomeOf('Claude Code', it) || {}).label || null]), [
    ['c1', 'error', 'Declined'],
    ['c2', 'error', 'Stayed in plan mode'],
    ['c3', 'done', 'Approved'],
    ['c4', 'error', 'Stopped'],
    ['c5', 'aborted', null],
  ]);
  assert.ok(PAGE.includes("aborted: 'Stopped' };"), 'a call stopped while it ran says Stopped');
});

test('the row gives the pill what it is drawn by: its state as a class, and declined on its words once it has an outcome', () => {
  assert.ok(PAGE.includes("entry.el.className = `tool tl state-${item.state}${waiting ? ' waiting' : ''}"), "a call's row");
  assert.ok(PAGE.includes("entry.el.className = `tool other tl state-${item.state}"), 'any other row');
  assert.ok(PAGE.includes("entry.state.classList.toggle('declined', !!declined);"));
  assert.ok(PAGE.includes('if (declined) entry.state.textContent = declinedWord;'));
});

test("the sheet comes after the page's, and none of these rules reaches a Codex page", () => {
  const at = (f) => STYLES.findIndex((e) => e[0] === 'media' && e[1] === f);
  assert.ok(at('claude-row-look.css') > at('chat.css') && at('chat.css') >= 0);
  for (const s of [STATE, LINK_POINTED, LINK_HC, ...ENDED(), ...ENDED('.vscode-light'), ...ENDED('.vscode-high-contrast')]) assert.ok(s.startsWith(PG), s);
});
