// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Claude Code shell call refused without asking, its box's line between the command and the row that says why, for
 * test/vscode/chat/run.js on the stand-in claude program (lib/t3-replies-common.js,
 * helper/stand-in-turns/claude-refusals.js; chat/media/claude-shell-box.js refused(), chat/media/claude-row-look.css).
 * The Claude Code panel's new look drops the line under a command of one row outside a high contrast theme, but keeps
 * it over the row of a refusal's reason (its data-refusal rows): a deny rule's, a hook's and Don't ask mode's. So the
 * three refused commands, each of one row, keep a 1px line in the panel's colour for it with no margin over the
 * reason, while a one-row command that ran and failed has no line and its output 6px higher. The colours are compared
 * with those the panel's formulas give from the theme's colours (lib/claude-shell-box.js readBox), a channel off by one
 * at most and .01 of alpha; sizes within half a pixel. Read in Dark 2026 and Light 2026; the theme and the tab are put
 * back. In a zoomed-out window (screen-px.js) a 1px line or edge is one whole screen pixel and sizes may be off by one.
 */
const common = require('./t3-replies-common');
const SP = require('./screen-px');
const { readBox } = require('./claude-shell-box');
const { REFUSALS } = require('../helper/stand-in-turns/claude-refusals');

const THEMES = Object.freeze([['Dark 2026', 'dark', 'Dark 2026'], ['Light 2026', 'light', 'Light 2026']]);
const SLACK = 0.5;

function same(a, b) {
  if (!a || !b) return false;
  return a.slice(0, 3).every((x, i) => Math.abs(x - b[i]) <= 1) && Math.abs(a[3] - b[3]) <= 0.01;
}
let PX = 1;
const near = (a, b, d = SLACK) => SP.near(a, b, PX, d);

/* t: { page, call, check, shot, until, sleep, folder, root } */
async function run(t) {
  const { call, check, shot, until } = t;
  PX = await SP.screenPx(t.page);
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (n) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', n);
  await theme('Dark 2026');
  const c = await common.open(t, 'refusal-line');
  if (!c) { await theme(themeWas === undefined ? null : themeWas).catch(() => {}); return; }
  try {
    await c.send('[turn:claude-refusals] Run the four commands.');
    const ended = await c.ended(REFUSALS.done);
    check(!!ended, 'the turn of four commands ends', ended && ended.log.slice(-400));
    common.drewCleanly(check, ended, 'the boxes of four refused or failed commands');
    if (!ended) return;
    for (const [themeName, tag, name] of THEMES) {
      await theme(themeName);
      await c.again();
      const v = await until(async () => {
        const x = await c.f.evaluate(readBox).catch(() => null);
        return x && x.kind === tag && x.theme === name && x.boxes.length === REFUSALS.calls.length && x.boxes.every((b) => b.printed) ? x : null;
      }, 20000, 200) || await c.f.evaluate(readBox).catch(() => null);
      if (!check(!!v && v.kind === tag && v.boxes.length === REFUSALS.calls.length, `${name}: the four commands' boxes are open on what they said`, v)) continue;
      for (const k of REFUSALS.calls) {
        const b = v.boxes.find((x) => x.command === k.command) || null;
        if (!check(!!b, `${name}: "${k.command}" has its box`, v.boxes.map((x) => x.command))) continue;
        if (k.refusedBy) {
          check(!b.oneRow, `${name}: "${k.command}", refused by ${k.refusedBy}, is not marked as one row`, b.oneRow);
          check(SP.isEdge(b.line.width, 1, PX) && b.line.style === 'solid' && same(b.line.color, v.want.line) && near(b.margin, 0),
            `${name}: a 1px line in the panel's colour for it parts "${k.command}" from the row that says why it was refused`, { line: b.line, want: v.want.line, margin: b.margin });
        } else {
          check(b.oneRow && b.line.width === 0 && near(b.margin, -6), `${name}: under "${k.command}", which ran and failed, no line parts it from its output, which starts 6px higher`,
            { oneRow: b.oneRow, line: b.line, margin: b.margin });
        }
        check(b.edge.every((e) => SP.isEdge(e.width, 1, PX) && e.style === 'solid' && same(e.color, v.want.edge)), `${name}: the box of "${k.command}" has its 1px edge`, { edge: b.edge, want: v.want.edge });
      }
      const opts = { features: ['claude-refusal-line'], part: common.EDITOR,
        expect: `A Claude Code conversation in ${name} with four Bash rows, each open on one box. Under "mkdir -p notes/r1", "echo hooked" and "touch notes-d1.txt" a faint line parts the command from the words that say why it was refused ("Permission to use Bash with command mkdir -p notes/r1 has been denied.", "PreToolUse:Bash hook error: Notes are kept in another folder.", "Permission to use Bash has been denied because Claude Code is running in don't ask mode."); under "ls missing" its output "Exit code 2" follows with no line between them. Not: a refused command's reason right under it with no line, nor a line under "ls missing".` };
      if (tag === 'dark') await shot('claude-refusal-line-01-dark', opts);
      else await shot('claude-refusal-line-02-light', opts);
    }
  } finally {
    await theme(themeWas === undefined ? null : themeWas).catch(() => {});
    await c.close();
  }
}

module.exports = { run };
