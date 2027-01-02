// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Details in the box over the log of a Claude Code page once the claude program stops unexpectedly having written words
 * of its own to its error output, for test/vscode/chat/run.js on the stand-in claude program
 * (helper/stand-in-turns/claude-exit-details.js, which exits with code 2): as the Claude Code panel's new look has it,
 * "Claude Code stopped unexpectedly.", "Send a message to continue this session." and "Details · exit code 2" open from
 * the start, its arrow turned down, and straight under it in its well the output as the panel shows it, a line to a row,
 * then "Error: Claude Code process exited with code 2."; the well reaching 17px short of the box's right edge, under the
 * column of ×; a click on Details folds it and another opens it again; in a dark and a light theme, the well's
 * background the theme's as its variables give it. The theme is put back.
 */
const common = require('./t3-replies-common');
const { pointerAway } = require('./pointer-away');
const { EXIT } = require('../helper/stand-in-turns/claude-exit-details');

const DARK = 'Default Dark Modern';
const LIGHT = 'Default Light Modern';
const near = (a, b, d = 0.5) => typeof a === 'number' && typeof b === 'number' && Math.abs(a - b) <= d;

/* The box as the page draws it, or null while it is hidden: its words, whether Details is open, the rows it opens to,
   the gaps around its well, and the well's background beside the one the theme's variables give (`wellWant`: in a
   light theme the page's well colour, claude-look.css --cc-well, which depends on where the page is). */
function readBox() {
  const b = document.getElementById('exitBox');
  if (!b || b.hidden) return null;
  const shown = (n) => !!n && !n.hidden && n.getClientRects().length > 0;
  const text = (n) => (n ? n.textContent.replace(/\s+/g, ' ').trim() : '');
  const title = b.querySelector('.exit-title'), fold = b.querySelector('.exit-fold'), detail = b.querySelector('.exit-detail');
  const r = (n) => n.getBoundingClientRect();
  const probe = document.createElement('div');
  probe.style.background = document.body.classList.contains('vscode-dark') ? 'rgb(0 0 0 / 0.24)' : 'var(--cc-well)';
  document.body.appendChild(probe);
  const wellWant = getComputedStyle(probe).backgroundColor;
  probe.remove();
  const arrow = fold && fold.querySelector('.codicon');
  return {
    title: text(title), next: text(b.querySelector('.exit-next')), fold: text(fold), expanded: fold ? fold.getAttribute('aria-expanded') : null,
    arrow: arrow ? getComputedStyle(arrow).rotate : '', open: shown(detail),
    lines: detail ? [...detail.querySelectorAll(':scope > .exit-line')].map((l) => l.textContent) : [],
    underFold: shown(detail) ? +(r(detail).top - r(fold).bottom).toFixed(2) : null,
    shortOfEdge: shown(detail) ? +(r(b).right - r(detail).right).toFixed(2) : null,
    sizes: { title: parseFloat(getComputedStyle(title).fontSize), detail: detail ? parseFloat(getComputedStyle(detail).fontSize) : 0 },
    mono: detail ? /mono/i.test(getComputedStyle(detail).fontFamily) : false,
    well: shown(detail) ? getComputedStyle(detail).backgroundColor : '', wellWant,
    acts: text(b.querySelector('.exit-acts')),
    dark: document.body.classList.contains('vscode-dark'), status: document.body.dataset.status || '',
  };
}

/* t: { page, call, check, shot, until, folder, root } */
async function run(t) {
  const { page, call, check, shot, until } = t;
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (name) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', name);
  await theme(DARK);
  const c = await common.open(t, 'exit-details');
  if (!c) { await theme(themeWas === undefined ? null : themeWas).catch(() => {}); return; }
  try {
    await until(async () => ((await c.f.evaluate(() => document.body.classList.contains('vscode-dark')).catch(() => false)) ? true : null), 15000, 200);
    await c.send('[turn:claude-exit-details] Write a little, then stop.');
    for (const [name, dark] of [[DARK, true], [LIGHT, false]]) {
      if (!dark) {
        await theme(name);
        await until(async () => ((await c.f.evaluate(() => document.body.classList.contains('vscode-light')).catch(() => false)) ? true : null), 15000, 200);
      }
      const box = await until(async () => { const b = await c.f.evaluate(readBox).catch(() => null); return b && b.status === 'idle' && b.dark === dark ? b : null; }, 30000, 200);
      const where = `in ${name}`;
      check(!!box && box.title === 'Claude Code stopped unexpectedly.' && box.next === 'Send a message to continue this session.' && box.fold === 'Details · exit code 2',
        `${where}: the program that exited with code 2 having written words to its error output stopped unexpectedly, in the panel's words`, box);
      check(!!box && box.open && box.expanded === 'true' && box.arrow === '90deg',
        `${where}: Details is open from the start, its arrow turned down, as the panel's is when the output may say why the program stopped`, box && { open: box.open, expanded: box.expanded, arrow: box.arrow });
      check(!!box && JSON.stringify(box.lines) === JSON.stringify(EXIT.shown),
        `${where}: it opens to the output as the panel shows it, a line to a row (the DEBUG line left out, the WARN line at its end), then the panel's sentence for the exit`, box && box.lines);
      check(!!box && near(box.underFold, 0) && near(box.shortOfEdge, 17),
        `${where}: the well straight under Details, reaching 17px short of the box's right edge, under the column of the close button, as the panel's does`, box && { underFold: box.underFold, shortOfEdge: box.shortOfEdge });
      check(!!box && box.mono && near(box.sizes.detail, box.sizes.title * 0.85),
        `${where}: the well in the editor's monospaced font at 0.85 of the words' size`, box && { sizes: box.sizes, mono: box.mono });
      check(!!box && !!box.well && box.well === box.wellWant,
        `${where}: the well is ${dark ? "black at 0.24, the panel's well for an error's output in a dark theme" : "black at 0.03, the page's well in a tab, as in the panel in an editor tab"}, computed from the theme's variables`, box && { well: box.well, want: box.wellWant });
      check(!!box && box.acts === 'Show logsTroubleshooting', `${where}: Show logs and Troubleshooting under the well`, box && box.acts);
      if (box) {
        await pointerAway(page, c.f, until);
        const look = { features: ['claude-exit-details'], part: common.EDITOR, settle: 0,
          expect: `A Claude Code chat tab in ${name} with a box over the log, a thin red border on a ${dark ? 'dark red' : 'pale red'} ground: a red error mark, "Claude Code stopped unexpectedly." and under it "Send a message to continue this session.", then "Details · exit code 2" with its arrow turned down; straight under it a ${dark ? 'darker' : 'faint grey'} rounded well in a monospaced font with four lines, "Error: The program failed on purpose.", "    at fail (stand-in.js:1:1)" indented, a line starting with a date and [WARN], and "Error: Claude Code process exited with code 2.", the well reaching further right than the words, under the close button's column; then on one line an underlined "Show logs" and "Troubleshooting"; × at its top right. No line with [DEBUG], no "Error: Claude Code process exited with code 1.", Details not folded.` };
        if (dark) await shot('claude-exit-details-01-dark', look);
        else await shot('claude-exit-details-02-light', look);
      }
    }
    /* Details folds and opens again with a click, as the panel's does. */
    await c.f.click('#exitBox .exit-fold');
    const folded = await until(async () => { const b = await c.f.evaluate(readBox).catch(() => null); return b && !b.open && b.expanded === 'false' ? b : null; }, 5000, 100);
    check(!!folded, 'a click on Details folds it', folded || await c.f.evaluate(readBox).catch(() => null));
    await c.f.click('#exitBox .exit-fold');
    const again = await until(async () => { const b = await c.f.evaluate(readBox).catch(() => null); return b && b.open && b.expanded === 'true' ? b : null; }, 5000, 100);
    check(!!again && JSON.stringify(again.lines) === JSON.stringify(EXIT.shown), 'and another opens it again to the same rows', again);
    /* The reply the exit cut short ends in a grey line saying so, after it in the log, whole and not an error row. */
    const CUT = 'The reply was cut off because Claude Code stopped unexpectedly.';
    const cut = await until(() => c.f.evaluate((words) => {
      const line = [...document.querySelectorAll('#log .notice')].filter((e) => e.offsetParent !== null && e.textContent.trim() === words).pop();
      const reply = [...document.querySelectorAll('#log .msg.reply')].filter((e) => e.offsetParent !== null).pop();
      if (!line || !reply) return null;
      const lb = line.getBoundingClientRect(), rb = reply.getBoundingClientRect();
      return { info: line.classList.contains('level-info'), error: line.classList.contains('level-error'), after: !!(reply.compareDocumentPosition(line) & Node.DOCUMENT_POSITION_FOLLOWING),
        under: lb.top >= rb.bottom - 1, whole: line.scrollWidth <= line.clientWidth + 1 };
    }, CUT).catch(() => null), 5000, 100);
    check(!!cut && cut.info && !cut.error && cut.after && cut.under && cut.whole, `the reply it cut short ends in a grey line, "${CUT}", under it and whole, not an error row`, cut);
    const s = await c.state().catch(() => null);
    common.drewCleanly(check, s, 'the box of a program that stopped with words on its error output');
  } finally {
    await c.close();
    await theme(themeWas === undefined ? null : themeWas).catch(() => {});
  }
}

module.exports = { run };
