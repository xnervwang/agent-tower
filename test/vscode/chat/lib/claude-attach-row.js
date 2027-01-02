// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The cards over a Claude Code conversation's message box share out their row, as the Claude Code panel's new look
 * shares out its row of pills (chat/media/claude-chat.css #attachments): two texts an editor command attached, a
 * notebook's cell and a failed test, as the extension posts them to the page ('attachText'), first in the box's own
 * row and then in a row 350px wide, the width of the panel's box in a narrow side bar. In the narrow row the two take
 * a line between them, each at least half of it or its own width, whichever is less; a card narrower than its own
 * width cuts its name short while its icon and its × keep their size, and the notebook cell's card keeps its
 * extension; no card is cut short while its line has room left; the row shows no more lines than the panel's (three
 * where the view has room to spare) and does not scroll sideways. The cards go when the step ends. Lengths within
 * NEAR.
 */
const { openClaude, EDITOR } = require('./t4-context');
const SP = require('./screen-px');

/* One screen pixel in page pixels (screen-px.js), read once a run starts. */
let PX = 1;
/* A tolerance of `d` pixels, or one screen pixel where the window is zoomed out and that is more (screen-px.js). */
const tol = (d) => (PX > 1 ? Math.max(d, PX) : d);

const NEAR = 0.5;
const ROW = 350;
/* The most lines the row shows: the Claude Code panel's two, and one more where the view has room to spare. */
const LINES = 3;
const CARDS = [
  { name: 'Cell 2 of attach-row.ipynb', text: 'print(sum(range(10)))\n\nOutput:\n45\n', end: 'ipynb' },
  { name: 'Failed test: test_attach_row_totals_add_up_for_every_region', text: 'AssertionError: 44 != 45\n', end: '' },
];

/* In the page, `width` pixels wide (or as wide as the box makes it, for 0) and three frames later, once the row has
   widened its cards for that width in the frame after it changed (composer.js fitCardRow): the row's box, its inner
   edges and its gap, and each card's box, its own width (its width plus what its name is cut by), the full and shown
   widths of its name, its name's end and the widths of its icon and ×. */
async function readRow(width) {
  /* NEAR, in the page, where the step's own names are not known. */
  const near = 0.5;
  const row = document.getElementById('attachments');
  if (!row) return null;
  row.style.width = width ? `${width}px` : '';
  for (let i = 0; i < 3; i++) await new Promise((done) => requestAnimationFrame(done));
  const r = row.getBoundingClientRect();
  const s = getComputedStyle(row);
  const padLeft = parseFloat(s.paddingLeft), padRight = parseFloat(s.paddingRight);
  const inner = { left: r.left + row.clientLeft + padLeft, right: r.left + row.clientLeft + row.clientWidth - padRight, top: r.top + row.clientTop, bottom: r.top + row.clientTop + row.clientHeight };
  const cards = [...row.querySelectorAll(':scope > .att-chip.att-document')].map((c) => {
    const b = c.getBoundingClientRect(), n = c.querySelector('.att-name'), i = c.querySelector('.codicon'), x = c.querySelector('.att-remove');
    const start = n && n.querySelector(':scope > .att-name-start'), end = n && n.querySelector(':scope > .att-name-end');
    const cut = start || n;
    const e = end ? end.getBoundingClientRect() : null, sr = start ? start.getBoundingClientRect() : null, nr = n ? n.getBoundingClientRect() : null;
    return { name: n ? n.textContent : '', top: b.top, bottom: b.bottom, left: b.left, right: b.right, width: b.width,
      full: cut ? cut.scrollWidth : 0, shown: cut ? cut.clientWidth : 0, own: b.width + (cut ? Math.max(0, cut.scrollWidth - cut.clientWidth) : 0),
      ellipsis: cut ? getComputedStyle(cut).textOverflow : '',
      end: end ? { text: end.textContent, full: end.scrollWidth, shown: end.clientWidth, whole: !!e && !!nr && e.right <= nr.right + near && (!sr || e.left >= sr.right - near) } : null,
      icon: i ? i.getBoundingClientRect().width : 0, iconSize: i ? parseFloat(getComputedStyle(i).fontSize) : 0, remove: x ? x.getBoundingClientRect().width : 0 };
  });
  /* The lines the cards are on, by their tops, and where each line's last card ends. */
  const lines = [];
  for (const c of cards) {
    let l = lines.find((x) => Math.abs(x.top - c.top) <= near);
    if (!l) lines.push(l = { top: c.top, bottom: c.bottom, end: c.right });
    l.end = Math.max(l.end, c.right);
  }
  return { width: r.width, left: r.left, right: r.right, inner, gap: parseFloat(s.columnGap) || 0, wrap: s.flexWrap, overflow: s.overflowX, scrollWidth: row.scrollWidth, clientWidth: row.clientWidth,
    wide: row.hasAttribute('data-wide-chips'), lines, seen: lines.filter((l) => l.top >= inner.top - near && l.bottom <= inner.bottom + near).length, cards };
}

/* The cards of reading `v` whose names are cut short while their line has room left for more of them. */
const cutWithRoom = (v) => v.cards.filter((c) => c.full > c.shown + 1 && v.lines.some((l) => Math.abs(l.top - c.top) <= NEAR && l.end < v.inner.right - tol(1)));

async function run(t) {
  PX = await SP.screenPx(t.page);
  const { check, shot, call, until } = t;
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (name) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', name);
  await theme('Default Dark Modern');
  const conv = await openClaude(t, { CLAUDE_STAND_IN_PROFILE: 't4-context-models' }, 'claude-attach-row');
  if (!conv) { await theme(themeWas); return; }
  const { f } = conv;
  try {
    /* Posted again until both cards show: a page not yet told which attachments the agent accepts leaves them out, and
       a text already attached is not added a second time. The cards in the box's own row first, then in a row ROW
       wide. */
    const post = () => f.evaluate((list) => window.dispatchEvent(new MessageEvent('message', { data: { type: 'attachText', attachments: list.map(({ name, text }) => ({ name, text })) } })), CARDS);
    const wide = await until(async () => {
      const x = await f.evaluate(readRow, 0).catch(() => null);
      if (x && x.cards.length === 2) return x;
      await post().catch(() => {});
      return null;
    }, 15000);
    console.log(`  note  claude-attach-row: in the box's own row ${JSON.stringify(wide)}`);
    const v = await f.evaluate(readRow, ROW).catch(() => null);
    console.log(`  note  claude-attach-row: ${JSON.stringify(v)}`);
    if (!check(!!v && v.cards.length === 2, 'claude-attach-row: the two texts attached by an editor command show as two cards over the box', v)) return;
    const [a, b] = v.cards;
    const half = (v.inner.right - v.inner.left - v.gap) / 2;
    check(Math.abs(a.top - b.top) <= NEAR && v.cards.every((c) => c.width >= Math.min(c.own, half) - tol(1)),
      `claude-attach-row: in a row ${ROW}px wide the two cards share its line, each at least half of it or its own width, whichever is less, as the Claude Code panel's pills do`, { half, row: v.inner, cards: v.cards });
    check(b.right <= v.inner.right + NEAR && v.scrollWidth <= v.clientWidth + NEAR,
      'claude-attach-row: the second card ends inside the row, which does not scroll sideways', { row: v, second: b });
    check(v.cards.some((c) => c.full > c.shown + 1) && v.cards.every((c) => c.full <= c.shown + 1 || c.ellipsis === 'ellipsis'),
      'claude-attach-row: a card narrowed below its own width cuts its name short with an ellipsis', v.cards);
    check(!!a.end && a.end.text === CARDS[0].end && a.end.full <= a.end.shown + NEAR && a.end.whole,
      `claude-attach-row: the notebook cell's card keeps its name's extension "${CARDS[0].end}" whole after the part cut short, as the Claude Code panel's new look does`, a);
    check(!!wide && !cutWithRoom(wide).length && !cutWithRoom(v).length,
      'claude-attach-row: no card\'s name is cut short while its line has room left, in the box\'s own row or in the narrow one', { wide: wide && cutWithRoom(wide), narrow: cutWithRoom(v), rows: [wide && wide.lines, v.lines] });
    check(!!wide && [wide, v].every((x) => x.lines.length <= LINES && x.seen === x.lines.length),
      `claude-attach-row: the cards take no more than the panel's ${LINES} lines, all of them in sight`, { wide: wide && wide.lines, narrow: v.lines });
    check(!!wide && v.cards.every((c, i) => c.icon > 0 && Math.abs(c.icon - wide.cards[i].icon) <= tol(NEAR) && c.remove > 0 && Math.abs(c.remove - wide.cards[i].remove) <= tol(NEAR)),
      'claude-attach-row: each card\'s file icon and its × are as wide as in a wide row', { narrow: v.cards, wide: wide && wide.cards });
    await shot('claude-attach-row-01-dark', { features: ['claude-attach-row'], part: EDITOR,
      expect: `A Claude Code chat tab in Dark Modern. Over the message box, in a strip ${ROW}px wide at its left, two grey cards side by side on one line, each about half of the strip and each with a file icon, a name and an ×: the first's name starts "Cell 2 of", is cut short with "…" and ends in "${CARDS[0].end}" before its ×; the second's reads "Failed test: test_…", cut short with "…" before its ×. Not: a card on a line of its own, one card much narrower than the other, "${CARDS[0].end}" cut off or missing, a card running past the strip's right end, an × cut off.` });
  } finally {
    await f.evaluate(() => {
      const row = document.getElementById('attachments');
      if (row) row.style.width = '';
      for (let i = 0; i < 4 && row && row.querySelector('.att-remove'); i++) row.querySelector('.att-remove').click();
    }).catch(() => {});
    await conv.close();
    await theme(themeWas).catch(() => {});
  }
}

module.exports = { run, readRow, CARDS, ROW };
