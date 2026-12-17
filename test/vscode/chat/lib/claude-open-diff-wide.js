// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Open diff on the Edit rows of a Claude Code page as wide as its editor group, for test/vscode/chat/run.js, on the
 * stand-in claude program (lib/t3-replies-common.js, helper/stand-in-turns/claude-open-diff-wide.js), as the Claude Code
 * panel's new look places it on a log 700px wide or wider (chat/media/claude-row-look.css), in a dark, a light and a
 * high contrast theme:
 *   a short folder   pointed at, the 24px button 6px before the counts, in the room between the folder's words and
 *                    the counts: the pointer at its middle finds the button, and a click there opens the change in
 *                    VS Code's diff
 *   a long folder    its words, cut at their start, run up to the counts: the button has no room, it is not drawn,
 *                    and the pointer where it would be finds the folder's words; a click there opens no diff
 * The theme and the tab are put back as they were.
 */
const fs = require('fs');
const path = require('path');
const common = require('./t3-replies-common');
const { readRow, drawsAt } = require('./claude-open-diff');
const { pointerAway } = require('./pointer-away');
const { SHORT, LONG, END } = require('../helper/stand-in-turns/claude-open-diff-wide');

const THEMES = Object.freeze([['Default Dark Modern', 'dark'], ['Default Light Modern', 'light'], ['Default High Contrast', 'high-contrast']]);
/* How far two edges may be apart and still be the same edge. */
const NEAR = 0.5;

/* t: { page, call, check, shot, until, sleep, folder, root } */
async function run(t) {
  const { page, call, check, shot, until, folder } = t;
  for (const e of [SHORT, LONG]) {
    const file = path.join(folder, e.file);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, e.before);
  }
  const shortName = path.basename(SHORT.file);
  const longName = path.basename(LONG.file);
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (name) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', name);
  const diffTabs = () => call('return vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputTextDiff).map((x) => x.label);');
  const closeDiffs = () => call('const all = vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputTextDiff); await vscode.window.tabGroups.close(all); return all.length;');
  const c = await common.open(t, 'open-diff-wide');
  if (!c) return;
  try {
    await c.send('[turn:claude-open-diff-wide]');
    const ended = await c.ended(END);
    check(!!ended, 'the turn of the two Edits ends', ended && ended.log.slice(-300));
    common.drewCleanly(check, ended, 'the wide page\'s Edit rows');
    const headOf = (name) => c.f.locator('#log .tool.tl > .tool-head').filter({ has: c.f.locator('.tool-summary', { hasText: name }) }).last();
    /* The row of file `name` read with the pointer on its name's left end, once the page has the pointer there. */
    const pointAt = async (name) => {
      await pointerAway(page, c.f, until);
      await headOf(name).hover({ position: { x: 10, y: 8 } });
      return until(() => c.f.evaluate(readRow, name).then((v) => (v && v.over ? v : null)), 5000, 100);
    };
    const near = (a, b) => typeof a === 'number' && typeof b === 'number' && Math.abs(a - b) <= NEAR;

    for (const [name, tag] of THEMES) {
      await theme(name);
      await until(() => c.f.evaluate((x) => (document.body.classList.contains('vscode-high-contrast') ? 'high-contrast' : document.body.classList.contains('vscode-light') ? 'light' : 'dark') === x, tag), 20000, 200);
      const short = await pointAt(shortName);
      check(!!short && short.wide, `${tag}: the chat's log is 700px wide or wider`, short && { width: short.width, wide: short.wide });
      const b = short && short.button;
      check(!!short && short.open && drawsAt(short) && !!b && b.display !== 'none' && b.opacity === '1' && b.found && b.found.part === 'button',
        `${tag}: pointed at, the Edit in a short folder has Open diff in the room before its counts, and the pointer at its middle finds the button`, short && { button: b, room: short.room, width: short.width });
      check(!!b && !!short.counts && near(short.counts.left - b.box.right, 6) && near(b.box.top + b.box.height / 2, short.state.box.top + short.state.box.height / 2),
        `${tag}: that Open diff ends 6px before its counts, on their middle, as the panel's 2px before its counts' box`, short && { button: b && b.box, counts: short.counts, state: short.state });
      const opts = { features: ['claude-open-diff-wide'], part: common.EDITOR,
        expect: `A Claude Code conversation in a ${tag} theme, its page as wide as the editor. The pointer is on the row "Edit ${shortName} expenses": at the row's right end, just before "+1 −1", a small square with rounded corners and a tiny plus over a minus inside it, in grey; between "expenses" and that square only the page's background. Below it the row "Edit ${longName}" whose folder, cut to "…" at its start, runs right up to its "+1 −1", with no square over its end; no red error card.` };
      if (tag === 'dark') await shot('claude-open-diff-wide-01-dark', opts);
      else if (tag === 'light') await shot('claude-open-diff-wide-02-light', opts);
      const long = await pointAt(longName);
      const lb = long && long.button;
      check(!!long && long.open && long.wide && !drawsAt(long) && !!lb && !!lb.found && lb.found.part === 'folder',
        `${tag}: pointed at, the Edit in a long folder has no room for Open diff, which is not drawn, and the pointer where it would be finds the folder's words, as on the panel`, long && { button: lb, room: long.room, width: long.width });
      if (tag === 'high-contrast') await shot('claude-open-diff-wide-03-high-contrast-long', { features: ['claude-open-diff-wide'], part: common.EDITOR,
        expect: `A Claude Code conversation in a high contrast theme, its page as wide as the editor. The pointer is on the row "Edit ${longName}": its folder, cut to "…" at its start, runs right up to its "+1 −1" and nothing is drawn over the folder's end, no small square with a plus over a minus there; above it the row "Edit ${shortName} expenses" with no square either, as it is not pointed at.` });
    }

    /* A click on the drawn button opens the change in VS Code's diff; one where the long row's would be opens none. Its
       click goes first, so that once the short row's second click has its diff open, the long row's would be open too. */
    await theme(THEMES[0][0]);
    await closeDiffs();
    const short = await pointAt(shortName);
    if (short && short.button) await c.f.locator('body').click({ position: { x: short.button.box.left + 12, y: short.button.box.top + 12 } });
    const opened = await until(async () => { const l = await diffTabs(); return l && l.some((x) => x.startsWith(shortName)) ? l : null; }, 15000, 200);
    check(!!opened, `a click at the middle of the short folder's Open diff opens ${shortName}'s change in a diff`, opened || await diffTabs());
    await closeDiffs();
    const long = await pointAt(longName);
    if (long && long.button) await c.f.locator('body').click({ position: { x: long.button.box.left + 12, y: long.button.box.top + 12 } });
    const again = await pointAt(shortName);
    if (again && again.button) await c.f.locator('body').click({ position: { x: again.button.box.left + 12, y: again.button.box.top + 12 } });
    const after = await until(async () => { const l = await diffTabs(); return l && l.some((x) => x.startsWith(shortName)) ? l : null; }, 15000, 200);
    check(!!after && !after.some((x) => x.startsWith(longName)), `a click where the long folder's Open diff would be opens no diff of ${longName}`, after || await diffTabs());
    await closeDiffs();
    await pointerAway(page, c.f, until);
  } finally {
    await theme(themeWas === undefined ? null : themeWas).catch(() => {});
    await closeDiffs().catch(() => {});
    await c.close();
  }
}

module.exports = { run };
