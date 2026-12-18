// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Bash row over its permission request's card folded to its title, as the Claude Code panel's new look shows it, for
 * test/vscode/chat/run.js on the stand-in claude program (lib/t2-cards.js, helper/stand-in-turns/claude-command-lifted.js,
 * chat/media/claude-command-fold.js lifted). On a page about 541 pixels wide the command of one line asks with its card,
 * its row shut; the card folded to its title, the row shows the command again held to one row, "python3 -c " alone on
 * it as the panel's words wrap it, with Show more and Open in editor under it; Show more shows all its rows and Show
 * less one again. The card unfolded, the row is shut again. Declined, the command is held to four rows again, which
 * at this width is all of it, its first row again "python3 -c ". The next call, a command of four lines two of which
 * wrap, over its folded card shows each line on one row with Show more and Open in editor under them; Show more shows
 * every row of every line under Show less, and the lines keep all their rows once the card is unfolded and the call
 * declined, as in the panel. The last call, a one-line command too short to fold, shows all its rows over its folded
 * card with nothing under them. The width and the layout are put back.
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
  const { CMD, LINES, SHORT, DONE, WHAT, WHAT_LINES, WHAT_SHORT } = C.turnOf('claude-command-lifted');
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
    // one wraps to exactly four rows at this width, so no row is hidden and no Show more is under it. Then the next
    // call asks for permission.
    await C.tap(f, '.permission:not(.settled) button[data-decision="deny"]');
    const after = await until(async () => { const x = await read(); return x && x.open && x.rows && x.rows.length && !x.waiting ? x : null; }, 30000, 200) || await read();
    check(!!after && after.rowsVar === '4' && after.rows.length === 4 && after.rows[0] === 'python3 -c ' && after.rows.join('') === CMD && !after.buttons.includes('Show more'),
      'the declined command is held to four rows again, "python3 -c " alone on the first, all of it in them with no Show more', after);
    const lines = () => f.evaluate(readLines, WHAT_LINES).catch(() => null);
    const next = await until(async () => { const r = await f.evaluate(C.readCards); return r.cards.length === 1 ? r : null; }, 30000, 200);
    if (!check(!!next && !next.errors.length, 'the next call, a command of four lines, asks with its card, the page logging no error', next && { cards: next.cards.length, errors: next.errors })) return;

    // CL6. The next call's card folded to its title: each line of the command on one row, with Show more and Open in
    // editor under them.
    await C.tap(f, '.permission:not(.settled) button.perm-fold');
    const one = await until(async () => { const x = await lines(); return x && x.shown && x.lines.length === 4 && x.rowsVar === '1' ? x : null; }, 10000, 100) || await lines();
    if (check(!!one && one.shown && one.byLines && one.text === LINES.replace(/\n/g, '') && one.lines.length === 4, 'the card folded, the row shows the four lines of its command again', one)) {
      check(one.rowsVar === '1' && one.lines.every((l) => l.rows === 1), 'each line held to one row, as the panel does over a folded card', one.lines);
      check(one.lines[0].first === 'python3 -c ' && one.lines[2].first === 'echo three', 'the first row of each line as the panel wraps it', one.lines.map((l) => l.first));
      check(JSON.stringify(one.buttons) === JSON.stringify(['Show more', 'Open in editor']), 'Show more and Open in editor under them', one.buttons);
      await shot('claude-command-lifted-02-lines', { features: ['claude-command-lifted'], part: C.EDITOR,
        expect: 'A Claude Code chat tab in a dark theme about 541 pixels wide: the row "Bash Print four test lines" with its box of four rows, "$ python3 -c" and "echo second-line-of-the-pair-..." each ending in "…", then "echo three" and "echo four", under them "Show more" with a small down caret and "Open in editor" at the right; at the bottom the card folded to its title. Not: a line on two rows or more, the row shut, the card open.' });
    }

    // CL7. Show more on the last Bash row shows every row of every line.
    await C.tap(f, '#log .tool.cc-shell >> nth=-1 >> .cmd-foot button.cmd-more:not(.cmd-less)');
    const whole = await until(async () => { const x = await lines(); return x && x.buttons.includes('Show less') ? x : null; }, 10000, 100) || await lines();
    check(!!whole && whole.rowsVar === '' && whole.lines[0].rows >= 3 && whole.lines[1].rows === 2 && whole.lines[2].rows === 1 && JSON.stringify(whole.buttons) === JSON.stringify(['Show less', 'Open in editor']),
      'Show more shows every row of every line, under Show less', whole);

    // CL8. Once the card is unfolded and the call declined, the lines stay as Show more left them, under Show less,
    // as in the panel once a call is answered.
    await C.tap(f, '.permission:not(.settled) button.perm-fold');
    await until(async () => { const r = await f.evaluate(readRow, WHAT_LINES).catch(() => null); return r && r.fold === 'Collapse' ? r : null; }, 10000, 100);
    await C.tap(f, '.permission:not(.settled) button[data-decision="deny"]');
    const kept = await until(async () => { const x = await lines(); return x && x.shown && !x.waiting ? x : null; }, 30000, 200) || await lines();
    check(!!kept && kept.rowsVar === '' && !!whole && JSON.stringify(kept.lines.map((l) => l.rows)) === JSON.stringify(whole.lines.map((l) => l.rows)) && kept.buttons.includes('Show less'),
      'once declined, every row of every line still shows, under Show less', kept);

    // CL9. The last call, a one-line command too short to fold: over its folded card all its rows show, with nothing
    // under them. Once it is declined, the turn ends with its reply.
    const shortRow = () => f.evaluate(readRow, WHAT_SHORT).catch(() => null);
    const third = await until(async () => { const x = await shortRow(); return x && x.card && x.row && x.waiting ? x : null; }, 30000, 200);
    if (check(!!third, 'the last call asks with its card', third || await shortRow())) {
      await C.tap(f, '.permission:not(.settled) button.perm-fold');
      const short = await until(async () => { const x = await shortRow(); return x && x.fold === 'Expand' && x.open && x.rows && x.rows.length ? x : null; }, 10000, 100) || await shortRow();
      check(!!short && short.text === SHORT && short.rowsVar === '' && short.rows.length > 1 && short.rows.join('') === SHORT && !short.buttons.length,
        'a command too short to fold shows all its rows over its folded card, with nothing under them, as in the panel', short);
      await C.tap(f, '.permission:not(.settled) button.perm-fold');
      await until(async () => { const r = await shortRow(); return r && r.fold === 'Collapse' ? r : null; }, 10000, 100);
      await C.tap(f, '.permission:not(.settled) button[data-decision="deny"]');
    }
    const ended = await until(async () => { const r = await f.evaluate(C.readCards); return r.status === 'idle' && r.log.includes(DONE) ? r : null; }, 30000, 200);
    check(!!ended && !ended.cards.length && !ended.errors.length, 'the turn ends with its reply, the page logging no error', ended && { cards: ended.cards.length, errors: ended.errors });
  } finally {
    await call('await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;').catch(() => {});
    await t.page.mouse.move(5, 5).catch(() => {});
    await conv.close();
  }
}

/* In the page: for the Bash row named `what`, whose box folds by lines (`cmd-lines`), each line as { rows, first }: the
   rows its block takes at the box's line height and the characters drawn on its first row; the pre's --rows, and the
   buttons that show under the box. The pre's text has no line breaks: each line is a block of its own. */
function readLines(what) {
  const row = [...document.querySelectorAll('#log .tool')].find((r) => ((r.querySelector('.tool-head .tool-summary') || {}).textContent || '').trim() === what);
  if (!row) return null;
  const box = row.querySelector('.tool-in');
  const pre = row.querySelector('.tool-in pre');
  if (!box || !pre || !(pre.getClientRects().length > 0)) return { shown: false };
  const lh = parseFloat(getComputedStyle(pre).lineHeight);
  const visible = (b) => !!b && !b.hidden && b.getClientRects().length > 0;
  const lines = [...pre.querySelectorAll(':scope > .cmd-row')].filter((r) => !r.hidden).map((r) => {
    const rr = r.getBoundingClientRect();
    let first = '';
    const walker = document.createTreeWalker(r, NodeFilter.SHOW_TEXT);
    let n;
    while ((n = walker.nextNode())) {
      for (let i = 0; i < n.length; i++) {
        const g = document.createRange();
        g.setStart(n, i);
        g.setEnd(n, i + 1);
        const c = g.getClientRects()[0];
        if (c && c.height > 0 && c.top < rr.top + lh - 1) first += n.data[i];
      }
    }
    return { rows: Math.round(rr.height / lh), first };
  });
  const foot = row.querySelector('.cmd-foot');
  return { shown: true, waiting: row.classList.contains('waiting'), byLines: box.classList.contains('cmd-lines'), folds: box.classList.contains('cmd-folds'),
    rowsVar: pre.style.getPropertyValue('--rows'), lines, text: pre.textContent,
    buttons: foot && !foot.hidden ? [...foot.querySelectorAll('button')].filter(visible).map((b) => b.textContent) : [] };
}

module.exports = { run, readRow, readLines };
