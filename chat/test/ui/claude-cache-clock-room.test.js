// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The prompt cache's clock under the message box of a Claude Code page (media/claude-extras.css .cl-cache), sized as
 * the Claude Code panel's new look sizes its clock: once the cache is cold, the icon alone in a box 20px wide and 26px
 * high, the icon in the middle; with the minutes left while it is warm, as wide as they need, 2px before the icon and
 * 4px after the minutes. In a side bar 240 pixels wide the context ring and the clock go up after the model's name and
 * the / button (media/composer-fit.js); the clock's width is what decides whether it has room there after the ring. That
 * is checked on a model of the row with the widths a Claude Code page has in such a side bar, the clock's own width
 * read from the style sheet.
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
 * chat.css lays it out once composer-fit.js has taken its steps: the buttons' line at the bottom, + and the send group
 * with the mode's words; over it the model's name with what went up after it, then what has no room there on a line
 * over that. Widths as the page has them on Linux there: the row 193px inside, the model's name with its effort
 * 109.2px, the buttons 26px, 2px between parts, the send group 48px besides the mode's words (40px for Auto), the
 * pill 52px at least, 130.4px for "3 lines selected" and 80.2px for "3 lines" with its icon and ×, and 2px of margin
 * at each side. `look(steps)` reads it as composer-fit.js reads the page.
 */
const GAP = 2;
const MODE_PARTS = 48;
function rowOf({ width = 193, model = 109.2, clock, pill = 0, word = 50.2, mode = 40 }) {
  function layout(steps) {
    const up = (s) => steps.includes(s);
    const part = (name, w, more = {}) => ({ name, w, ...more });
    const pillNeed = pill - (up('word') ? word : 0);
    const buttons = [part('attach', 26), up('menu') ? null : part('slash', 26), up('readings') ? null : part('ring', 26), part('spacer', 0),
      up('readings') ? null : part('clock', clock), ...['info', 'focus', 'sound'].map((n) => (up('menu') ? null : part(n, 26))),
      part('send', 54, { max: MODE_PARTS + mode })].filter(Boolean);
    const upper = [part('model', model), up('menu') ? part('slash', 26) : null, up('readings') ? part('ring', 26) : null, up('readings') ? part('clock', clock) : null,
      ...['info', 'focus', 'sound'].map((n) => (up('menu') ? part(n, 26) : null)), pill ? part('pill', 52, { max: pillNeed, m: 4 }) : null].filter(Boolean);
    const lines = [];
    for (const group of [buttons, upper]) {
      let line = null;
      for (const p of group) {
        const used = line ? line.reduce((n, q) => n + q.w + (q.m || 0) + GAP, 0) : 0;
        if (!line || used + p.w + (p.m || 0) > width + 0.01) lines.push(line = []);
        line.push({ ...p });
      }
    }
    for (const line of lines) {
      let free = width - line.reduce((n, q) => n + q.w + (q.m || 0), 0) - GAP * (line.length - 1);
      for (const q of line.filter((x) => x.max)) { const add = Math.max(0, Math.min(free, q.max - q.w)); q.w += add; free -= add; }
    }
    return { lines, pillNeed };
  }
  const where = (lines, name) => lines.findIndex((l) => l.some((p) => p.name === name));
  const get = (lines, name) => lines.flat().find((p) => p.name === name);
  function look(steps) {
    const { lines, pillNeed } = layout(steps);
    const send = get(lines, 'send');
    const shown = send.w - MODE_PARTS;
    const modelLine = lines[where(lines, 'model')];
    const end = modelLine.reduce((n, q) => n + q.w + (q.m || 0) + GAP, 0) - GAP;
    const p = get(lines, 'pill');
    const onLine = p && modelLine.includes(p);
    const give = onLine ? Math.max(0, p.w - 7 * 13) : 0;
    const giveNoWord = onLine ? Math.max(give, !steps.includes('word') ? word - Math.max(0, pillNeed - p.w) - 1 : 0) : 0;
    return { off: where(lines, 'send') !== where(lines, 'attach'), modeCut: Math.max(0, mode - shown), modeShown: shown, font: 13, warm: false,
      readings: 26 + GAP + clock + GAP, room: width - end + give, roomNoWord: width - end + giveNoWord, wordCut: !!p && !steps.includes('word') && pillNeed - p.w > 1 };
  }
  /* The lines from the top down, each by its parts' names. */
  const named = (steps) => layout(steps).lines.slice().reverse().map((l) => l.filter((q) => q.name !== 'spacer').map((q) => q.name));
  const widths = (steps) => Object.fromEntries(layout(steps).lines.flat().map((q) => [q.name, q.w]));
  return { look, lines: named, widths, pillNeed: (steps) => layout(steps).pillNeed };
}

test('240 pixels wide with the cache cold, the clock has room after the ring on the model\'s line, and the line over it keeps the pill whole', () => {
  const clock = px(CLOCK.width);
  for (const pill of [0, 130.4]) {
    const row = rowOf({ clock, pill });
    const steps = F.lower(row.look);
    assert.ok(steps.includes('readings') && steps.includes('menu'), `the ring and the clock, and the / button with its neighbours, go up (${steps})`);
    const lines = row.lines(steps);
    assert.deepEqual(lines[1], ['model', 'slash', 'ring', 'clock'], 'the clock after the ring on the model\'s line');
    assert.deepEqual(lines[0], ['info', 'focus', 'sound', ...(pill ? ['pill'] : [])], 'the information, Focus view and sound buttons over it, without the clock');
    assert.deepEqual(lines[2], ['attach', 'send']);
    if (pill) assert.ok(row.widths(steps).pill >= row.pillNeed(steps), 'the pill\'s words whole');
    assert.equal(row.look(steps).modeCut, 0, 'the mode\'s words whole');
  }
  /* A clock 6px wider, as wide as the buttons, has no room there: it goes on the top line before the information
     button, and the pill over the model's line is cut short. This is the room the 20px leave. */
  const wide = rowOf({ clock: 26, pill: 130.4 });
  const steps = F.lower(wide.look);
  const lines = wide.lines(steps);
  assert.equal(lines[0][0], 'clock');
  assert.ok(wide.widths(steps).pill < wide.pillNeed(steps), 'the pill cut short');
});
