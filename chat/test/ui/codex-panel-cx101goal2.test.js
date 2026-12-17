// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Codex conversation's goal bar and its Goal achieved line, as Codex's own page draws them:
 *
 *   the goal bar        with Work locally under it, the rail over Codex's message box: 5px in from the box's sides, its
 *                       top corners round at 16px, its rows' 1px edges transparent in every theme, its last row running
 *                       on under the box's 12px corners (media/goal-bar.js)
 *   Goal achieved       in the colour of descriptions, after a rule in the foreground colour at 8% opacity, as Codex's
 *                       actions draws it; on a line of its own under the reply's buttons, from the row's start, where
 *                       the row has no room for it after them, as Codex's row wraps (media/goal-bar.js)
 *                       taken off the turn it labels once a goal that is not complete comes in, or a goal is set,
 *                       paused or resumed; a goal cleared leaves it (src/ui/view-model.js)
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const GB = require('../../media/goal-bar.js');
const vm = require('../../src/ui/view-model');

const ROOT = path.join(__dirname, '..', '..');
const CHAT_CSS = fs.readFileSync(path.join(ROOT, 'media', 'chat.css'), 'utf8');

const quoted = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
function rule(css, sel) {
  const m = new RegExp(`(?:^|\\n)[ \\t]*${quoted(sel)} \\{\\n?([^}]*)\\}`).exec(String(css || ''));
  return m ? m[1] : null;
}
function value(body, prop) {
  const all = body ? [...body.matchAll(new RegExp(`(?:^|[\\s;{])${quoted(prop)}:\\s*([^;\\n]+);`, 'g'))] : [];
  return all.length ? all[all.length - 1][1].trim() : null;
}
/* The goal bar's style as it goes into a page (ensureStyle). */
function goalCss() {
  let style = null;
  GB.ensureStyle({ getElementById: () => null, createElement: () => ({}), head: { appendChild: (x) => { style = x; } } });
  assert.ok(style && typeof style.textContent === 'string');
  return style.textContent;
}
const px = (v) => { const m = /^(-?\d+(?:\.\d+)?)(?:px)?$/.exec(String(v == null ? '' : v).trim()); return m ? Number(m[1]) : NaN; };
const sides = (v) => { const p = String(v || '').trim().split(/\s+/); return [p[0], p[1] || p[0], p[2] || p[0], p[3] || p[1] || p[0]]; };

test('the goal bar is Codex\'s rail row: 5px in from the message box, transparent 1px edges, top corners round at 16px', () => {
  const bar = rule(goalCss(), '.goal-bar');
  assert.ok(bar, 'the bar\'s rule');
  const [top, right, bottom, left] = sides(value(bar, 'margin'));
  assert.deepEqual([px(top), px(right), px(bottom), px(left)], [0, 5, -1, 5], 'Codex\'s rail stands 5px in from its message box\'s sides (x 21 on a page whose box starts at 16)');
  assert.equal(value(bar, 'border'), '1px solid transparent', 'its edges are transparent, a high contrast theme\'s too: no theme colour in them');
  assert.equal(value(bar, 'border-bottom'), '0', 'no line under it');
  assert.equal(value(bar, 'border-radius'), '16px 16px 0 0', 'its top corners round as Codex\'s rail\'s, 16px');
  assert.equal(value(bar, 'padding'), '2px 10px', 'its room inside stays Codex\'s row\'s: the target 1 + 10px in, as at x 32 on Codex\'s page');
  assert.ok(!/var\(--rule/.test(bar) && !/widget-border/.test(bar), 'no theme edge colour left on the bar');
});

test('Work locally under the goal bar is the rail\'s next row: as wide, transparent edges, and on under the box\'s corners', () => {
  const css = goalCss();
  const where = rule(css, '.goal-bar:not([hidden]) + .cx-where');
  assert.ok(where, 'the rule for Work locally under the bar');
  /* The rule under the bar sets none of Work locally's sides, its edges or how it runs on under the box: those are the
     ones it has alone (codex-chrome.css .cx-where, codex-panel-cx101toolbar.test.js). */
  const chrome = fs.readFileSync(path.join(ROOT, 'media', 'codex-chrome.css'), 'utf8');
  const base = rule(chrome, '.cx-where');
  assert.equal(value(where, 'margin'), null, 'no margin of its own under the bar');
  const [top, right, bottom, left] = sides(value(base, 'margin'));
  const bar = sides(value(rule(css, '.goal-bar'), 'margin'));
  assert.deepEqual([px(right), px(left)], [px(bar[1]), px(bar[3])], 'as far in from the box\'s sides as the bar, so the two are one panel');
  assert.equal(px(top), 0);
  assert.equal(value(base, 'border'), '1px solid transparent', 'its edges are transparent too');
  assert.equal(value(where, 'border-top'), '0', 'no line between it and the bar');
  assert.equal(value(where, 'border-radius'), '0', 'and no corners of its own under the bar');
  /* It runs on under the message box by the box's corner and the 1px it joins the box's edge by. Under the bar, the
     room over and under its words is 2px and 18px, as in a row of Codex's under another. */
  const box = rule(CHAT_CSS, '#composer');
  const corner = px(value(box, 'border-radius'));
  assert.equal(corner, 12, 'the message box\'s corners');
  assert.equal(px(bottom), -(corner + 1), 'it runs on under the box by its 12px corner, so no notch of the page shows between the two');
  assert.equal(value(where, 'padding-top'), '2px');
  assert.equal(value(where, 'padding-bottom'), '18px');
});

test('Goal achieved is in the colour of descriptions, after a rule in the foreground colour at 8% opacity, as Codex\'s row draws it', () => {
  const css = goalCss();
  const line = rule(css, '.goal-achieved');
  assert.equal(value(line, 'color'), 'var(--vscode-descriptionForeground)', 'Codex\'s tertiary text in VS Code is the colour of descriptions, not a lighter one');
  assert.ok(!/--faint/.test(line), 'not the page\'s fainter grey, which a light theme mixes with the page');
  const mark = rule(css, '.goal-achieved-rule');
  assert.equal(value(mark, 'border-left'), '1px solid color-mix(in oklab, var(--vscode-foreground) 8%, transparent)',
    'the rule is Codex\'s border colour in VS Code, the foreground colour at 8% opacity, not the theme\'s edge (bright in high contrast)');
  assert.equal(value(mark, 'height'), '12px', 'and as tall as Codex\'s, 12px');
});

test('where the reply\'s row has no room for Goal achieved after its buttons, it takes a line of its own from the row\'s start', () => {
  const css = goalCss();
  assert.equal(value(rule(css, '.reply-acts:has(> .goal-achieved)'), 'flex-wrap'), 'wrap', 'a row holding it wraps, as Codex\'s row of actions does');
  const after = rule(css, '.reply-acts:has(> .goal-achieved)::after');
  assert.ok(after, 'the room after the buttons is the row\'s own last item');
  assert.deepEqual([value(after, 'content'), value(after, 'order')], ["''", '1'], 'an empty item ordered between the buttons and the line');
  const item = rule(css, '.reply-acts > .goal-achieved');
  assert.deepEqual([value(item, 'order'), value(item, 'margin-left')], ['2', '0'], 'the line after it, with no margin: where it wraps, it starts at the row\'s start');
  /* On the buttons' line it stands as far after them as its 6px margin in .goal-achieved would put it: the row's gap,
     the empty item, the gap again. */
  const gap = px(value(rule(CHAT_CSS, '.reply-acts'), 'gap'));
  const was = px(value(rule(css, '.goal-achieved'), 'margin-left'));
  assert.equal(gap, 4, 'the reply row\'s gap');
  assert.equal(gap + px(value(after, 'width')) + gap, gap + was, 'on the buttons\' line the room before it is what its own 6px margin made it');
});

/* ── the label taken off once another goal comes in ── */
const T0 = Date.parse('2026-12-01T10:00:00Z');
const run = (events) => vm.reduceAll([{ type: 'ui.agent', engine: 'codex' }, ...events], vm.initialState(), T0 + 600000);
const turn = (id, at, text) => [
  { type: 'turnStart', turnId: id, at },
  { type: 'text', delta: text, at: at + 1000 },
  { type: 'turnEnd', turnId: id, reason: 'endTurn', at: at + 2000 },
];
const achieved = (o = {}) => ({ objective: 'Keep the totals right', tokensUsed: 300, tokenBudget: null, timeUsedSeconds: 9, at: T0 + 2500, turnId: 'tA', ...o });
const marks = (s) => s.items.filter((it) => it.kind === 'figures').map((it) => [it.turn, it.goalAchieved == null ? null : it.goalAchieved]);
const goal = (status, objective = 'Next') => ({ status, objective, tokensUsed: 0, tokenBudget: null, timeUsedSeconds: 0, createdAt: 1, updatedAt: 2, actions: [] });

test('a new goal set takes Goal achieved off the turn it labels, as Codex\'s panel drops it', () => {
  const done = [...turn('tA', T0, 'All tests pass.'), { type: 'goal', goal: goal('complete', 'Keep the totals right'), achieved: achieved() }, { type: 'goal', goal: null }];
  assert.deepEqual(marks(run(done)), [['tA', 9]], 'achieved and cleared: the label stays');
  const next = run([...done, { type: 'goal', goal: goal('active') }, ...turn('tB', T0 + 20000, 'Working on the next goal.'), ...turn('tC', T0 + 40000, 'Still on it.')]);
  assert.deepEqual(marks(next), [['tA', null], ['tB', null], ['tC', null]], 'a new goal running: no turn keeps the old label');
});

test('a goal paused or resumed takes it off too; a goal cleared, or an event with no goal field, leaves it', () => {
  const done = [...turn('tA', T0, 'All tests pass.'), { type: 'goal', goal: null, achieved: achieved() }];
  for (const status of ['paused', 'active', 'blocked', 'usageLimited', 'budgetLimited']) {
    assert.deepEqual(marks(run([...done, { type: 'goal', goal: goal(status) }])), [['tA', null]], `a goal ${status}`);
  }
  assert.deepEqual(marks(run([...done, { type: 'goal', goal: null }])), [['tA', 9]], 'a goal cleared');
  assert.deepEqual(marks(run([...done, { type: 'goal' }])), [['tA', 9]], 'a goal event with no goal named');
  const again = run([...done, { type: 'goal', goal: goal('active') }, ...turn('tB', T0 + 20000, 'Done again.'),
    { type: 'goal', goal: goal('complete'), achieved: achieved({ turnId: 'tB', timeUsedSeconds: 27, at: T0 + 22500 }) }, { type: 'goal', goal: null }]);
  assert.deepEqual(marks(again), [['tA', null], ['tB', 27]], 'the next goal achieved labels its own turn');
});

test('a goal event that changes nothing returns the same state, so a running goal\'s updates cost nothing', () => {
  const s = run(turn('tA', T0, 'Hello.'));
  assert.equal(vm.reduce(s, { type: 'goal', goal: goal('active') }, T0 + 600000), s);
});
