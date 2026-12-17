// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Bash row over its permission request's card folded to its title, as the Claude Code panel's new look shows it, for
 * test/vscode/chat/run.js on the stand-in claude program (lib/t2-cards.js,
 * helper/stand-in-turns/claude-command-lifted.js, chat/media/claude-command-fold.js lifted). On a page about 541 pixels
 * wide, the one-line command asks for permission with its card, its row shut; the card folded to its title, the row
 * shows the command again held to one row, "python3 -c " alone on it as the panel's words wrap it, with Show more and
 * Open in editor under it; Show more shows all its rows and Show less one again. The card unfolded, the row is shut
 * again. Declined, the command is held to four rows again, which it takes whole at this width, its first row again
 * "python3 -c ". The width and the layout are put back.
 */
const C = require('./t2-cards');
const { widthTo } = require('./editor-room');

const MESSAGE = '[turn:claude-command-lifted] Print the two test lines.';
const WIDTH = 541;

/* In the page: the open card's fold button and whether the card is folded, and the Bash row named `what` (its
   description, as its head says it; a shut row has no command written in its box yet): whether it is open, its
   command's --rows, the rows it shows (the text of each, read from the characters drawn inside the box), its line
   height, and the buttons under it that show. */
function readRow(what) {
  const card = document.querySelector('.permission:not(.settled)');
  const fold = card && card.querySelector('button.perm-fold');
  const row = [...document.querySelectorAll('#log .tool')].find((r) => ((r.querySelector('.tool-head .tool-summary') || {}).textContent || '').trim() === what);
  const out = { card: !!card, fold: fold ? fold.getAttribute('aria-label') : null, row: !!row };
  if (!row) return out;
  const pre = row.querySelector('.tool-in pre');
  const body = row.querySelector('.tool-body');
  const shown = !!body && body.getClientRects().length > 0 && getComputedStyle(body).display !== 'none';
  out.shell = row.classList.contains('cc-shell');
  out.open = row.classList.contains('open') && shown;
  out.waiting = row.classList.contains('waiting');
  if (!shown) return out;
  const pr = pre.getBoundingClientRect();
  const rows = {};
  const walker = document.createTreeWalker(pre, NodeFilter.SHOW_TEXT);
  let n;
  while ((n = walker.nextNode())) {
    for (let i = 0; i < n.length; i++) {
      const r = document.createRange();
      r.setStart(n, i);
      r.setEnd(n, i + 1);
      const c = r.getClientRects()[0];
      if (!c || c.top >= pr.bottom - 1) continue;
      const k = Math.round(c.top - pr.top);
      rows[k] = (rows[k] || '') + n.data[i];
    }
  }
  const foot = row.querySelector('.cmd-foot');
  const visible = (b) => !!b && !b.hidden && b.getClientRects().length > 0;
  out.text = pre.textContent;
  out.rowsVar = pre.style.getPropertyValue('--rows');
  out.lh = parseFloat(getComputedStyle(pre).lineHeight);
  out.height = pr.height - (parseFloat(getComputedStyle(pre).paddingTop) || 0) - (parseFloat(getComputedStyle(pre).paddingBottom) || 0);
  out.rows = Object.keys(rows).map(Number).sort((a, b) => a - b).map((k) => rows[k]);
  out.buttons = foot && !foot.hidden ? [...foot.querySelectorAll('button')].filter(visible).map((b) => b.textContent) : [];
  return out;
}

/* t: { page, call, check, shot, until, sleep, frameWith, folder, root } */
async function run(t) {
  const { check, shot, until, call } = t;
  const { CMD, DONE, WHAT } = C.turnOf('claude-command-lifted');
  const conv = await C.open(t, { channel: 'Stand-in command lifted' });
  if (!conv) return;
  const { f } = conv;
  const read = () => f.evaluate(readRow, WHAT).catch(() => null);
  const near = (a, b, d = 0.5) => typeof a === 'number' && typeof b === 'number' && Math.abs(a - b) <= d;
  try {
    await widthTo(t, f, WIDTH, { most: 0.8 });
    await C.send(f, MESSAGE);

    // CL1. The card asks; the row of its command is shut.
    const asked = await until(async () => { const x = await read(); return x && x.card && x.fold === 'Collapse' && x.row ? x : null; }, 30000, 200) || await read();
    if (!check(!!asked && asked.card && asked.row && asked.shell && asked.waiting && !asked.open, 'the Bash command asks for permission with its card, its row shut while the card is open', asked)) return;

    // CL2. The card folded to its title: the row shows the command again, held to one row with Show more under it.
    await C.tap(f, '.permission:not(.settled) button.perm-fold');
    const lifted = await until(async () => { const x = await read(); return x && x.fold === 'Expand' && x.open && x.rows && x.rows.length ? x : null; }, 10000, 100) || await read();
    if (check(!!lifted && lifted.fold === 'Expand' && lifted.open && lifted.text === CMD, 'the card folded to its title, the row shows its command again', lifted)) {
      check(lifted.rowsVar === '1' && lifted.rows.length === 1 && near(lifted.height, lifted.lh, 1), 'held to one row, as the panel holds it over a folded card', lifted);
      check(lifted.rows[0] === 'python3 -c ', 'that row "python3 -c " alone, the hyphenated words after it kept for the rows under it', lifted.rows);
      check(JSON.stringify(lifted.buttons) === JSON.stringify(['Show more', 'Open in editor']), 'Show more and Open in editor under it', lifted.buttons);
      await shot('claude-command-lifted-01-folded', { features: ['claude-command-lifted'], part: C.EDITOR,
        expect: 'A Claude Code chat tab in a dark theme about 541 pixels wide: the row "Bash Print two test lines" with its box of one row "$ python3 -c" ending in "…", under it "Show more" with a small down caret and "Open in editor" at the right; at the bottom the card folded to its title "Allow this bash command?". Not: the command on four rows or more, the row shut with no box, the card open.' });
    }

    // CL3. Show more shows the whole command.
    await C.tap(f, '#log .tool.cc-shell .cmd-foot button.cmd-more:not(.cmd-less)');
    const all = await until(async () => { const x = await read(); return x && x.rows && x.rows.length > 1 && x.buttons.includes('Show less') ? x : null; }, 10000, 100) || await read();
    check(!!all && all.rows.length > 1 && all.rows.join('') === CMD, 'Show more shows all of the command\'s rows, under Show less', all);
    await C.tap(f, '#log .tool.cc-shell .cmd-foot button.cmd-less');
    const back = await until(async () => { const x = await read(); return x && x.rows && x.rows.length === 1 && x.buttons.includes('Show more') ? x : null; }, 10000, 100) || await read();
    check(!!back && back.rowsVar === '1' && back.rows.length === 1, 'and Show less holds it to one row again', back);

    // CL4. The card unfolded: the row shut again.
    await C.tap(f, '.permission:not(.settled) button.perm-fold');
    const held = await until(async () => { const x = await read(); return x && x.fold === 'Collapse' && !x.open ? x : null; }, 10000, 100) || await read();
    check(!!held && held.fold === 'Collapse' && !held.open, 'the card unfolded, the row is shut again', held);

    // CL5. Declined: the command is held to four rows again, its first row "python3 -c " as the panel wraps it; this
    // one takes four rows at this width, so no row is hidden and no Show more is under it.
    await C.tap(f, '.permission:not(.settled) button[data-decision="deny"]');
    const ended = await until(async () => { const r = await f.evaluate(C.readCards); return r.status === 'idle' && r.log.includes(DONE) ? r : null; }, 30000, 200);
    check(!!ended && !ended.cards.length && !ended.errors.length, 'declined, the card goes and the turn ends with its reply, the page logging no error', ended && { cards: ended.cards.length, errors: ended.errors });
    const after = await until(async () => { const x = await read(); return x && x.open && x.rows && x.rows.length && !x.waiting ? x : null; }, 10000, 100) || await read();
    check(!!after && after.rowsVar === '4' && after.rows.length === 4 && after.rows[0] === 'python3 -c ' && after.rows.join('') === CMD && !after.buttons.includes('Show more'),
      'the declined command is held to four rows again, "python3 -c " alone on the first, the whole command fits in them, with no Show more', after);
  } finally {
    await call('await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;').catch(() => {});
    await t.page.mouse.move(5, 5).catch(() => {});
    await conv.close();
  }
}

module.exports = { run, readRow };
