// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The prompt cache's clock under the message box of a Claude Code page (media/claude-extras.css .cl-cache), sized as
 * the Claude Code panel's new look sizes its clock: once the cache is cold, the icon alone in a box 20px wide and 26px
 * high, the icon in the middle; with the minutes left while it is warm, as wide as they need, 2px before the icon and
 * 4px after the minutes. In a side bar 240 pixels wide the context ring and the clock go up after the model's name
 * (media/composer-fit.js); the clock's width is what decides whether the information button still has room there after
 * them. That is checked on a model of the row with the widths a Claude Code page has in such a side bar, the clock's own
 * width read from the style sheet.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const F = require('../../media/composer-fit');

const ROOT = path.join(__dirname, '..', '..');
const CSS = fs.readFileSync(path.join(ROOT, 'media', 'claude-extras.css'), 'utf8');

/* The declarations of the rule for exactly `sel` that starts a line, as { property: value }, or null. */
function rule(sel) {
  const m = new RegExp(`(?:^|\\n)${sel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')} \\{([^}]*)\\}`).exec(CSS);
  if (!m) return null;
  return Object.fromEntries([...m[1].matchAll(/(?:^|\n)\s*([a-z-]+): ([^;]+);/g)].map((d) => [d[1], d[2].trim()]));
}
const CLOCK = rule('.cl-cache');
const WITH_MINUTES = rule('.cl-cache:has(> .cl-cache-left:not([hidden]))');
const px = (v) => { const m = /^(\d+(?:\.\d+)?)px$/.exec(String(v)); return m ? Number(m[1]) : NaN; };

test('the cold clock is its icon alone in a box 20px wide and 26px high, the icon in the middle, as the Claude Code panel draws it', () => {
  assert.ok(CLOCK, 'a rule for .cl-cache');
  assert.equal(CLOCK.width, '20px');
  assert.equal(CLOCK.height, '26px');
  assert.equal(CLOCK['box-sizing'], 'border-box', 'the 20px take in any padding and border');
  assert.equal(CLOCK.padding, '0');
  assert.equal(CLOCK['justify-content'], 'center');
  assert.equal(CLOCK['align-items'], 'center');
  assert.equal(CLOCK.flex, 'none', 'neither grown nor shrunk on its line');
  assert.equal(CLOCK['min-width'], undefined, 'no least width over the 20px');
});

test('with the minutes left it is as wide as they need, 2px before the icon, 2px between them and 4px after the minutes', () => {
  assert.ok(WITH_MINUTES, 'a rule for the clock with its minutes shown');
  assert.equal(WITH_MINUTES.width, 'auto');
  assert.equal(WITH_MINUTES.gap, '2px');
  assert.equal(WITH_MINUTES.padding, '0 4px 0 2px');
});

/*
 * The row under the message box of a Claude Code page in a side bar 240 pixels wide, its cache cold, laid out as
 * chat.css lays it out once composer-fit.js has taken its steps (narrow-row.js): the buttons' line at the bottom, + and
 * / with this extension's buttons or the … button, and the send group with the mode's words; over it the model's name
 * with what went up after it, then the pill. Widths as the page has them on Linux there: the row 193px inside, the
 * model's name with its effort 109.2px, the buttons 26px, 2px between parts, the send group 48px besides the mode's
 * words (40px for Auto), the pill 130.4px for "3 lines selected" and its 2px of margin at each side, 50.2px of it for
 * "selected".
 */
const { narrowRow } = require('./narrow-row');
function rowOf({ clock, pill = 0 }) {
  const b = (name, kind = 'left') => ({ name, kind, w: 26 });
  return narrowRow({ width: 193, page: 'Claude Code', parts: [b('attach'), b('slash'), b('ring', 'ring'), { name: 'model', kind: 'model', w: 109.2 },
    ...(pill ? [{ name: 'pill', kind: 'pill', w: pill + 4, word: 50.2 }] : []), { name: 'clock', kind: 'clock', w: clock }, b('info', 'own'), b('focus', 'own'),
    b('sound', 'own'), b('more', 'more'), { name: 'send', kind: 'send', w: 88, words: 40 }] });
}

test('240 pixels wide with the cache cold, the clock has room after the ring on the model\'s line, the information button after it, and the pill keeps its words whole on a line over them', () => {
  const clock = px(CLOCK.width);
  for (const pill of [0, 130.4]) {
    const row = rowOf({ clock, pill });
    const steps = F.lower(row.look);
    assert.ok(steps.includes('readings'), `the ring and the clock go up (${steps})`);
    const lines = row.lines(steps);
    assert.deepEqual(lines[lines.length - 2], ['model', 'ring', 'clock', 'info'], 'the clock after the ring on the model\'s line, the information button after it');
    assert.deepEqual(lines[lines.length - 1], ['attach', 'slash', 'more', 'send'], 'Focus view and sound in the … button\'s menu, + and / together');
    if (pill) {
      assert.deepEqual(lines[0], ['pill'], 'the pill on a line of its own over them');
      assert.ok(row.widths(steps).pill >= pill, 'the pill\'s words whole');
    }
    assert.equal(row.look(steps).modeCut, 0, 'the mode\'s words whole');
  }
  /* A clock 6px wider, as wide as the buttons, leaves the information button no room after it: the page's three
     buttons go into the … button's menu. This is the room the 20px leave. */
  const wide = rowOf({ clock: 26, pill: 130.4 });
  const steps = F.lower(wide.look);
  const lines = wide.lines(steps);
  assert.deepEqual(lines.slice(1), [['model', 'ring', 'clock'], ['attach', 'slash', 'more', 'send']]);
  assert.equal(wide.look(steps).modeCut, 0);
});
