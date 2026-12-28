// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The cards over a Claude Code conversation's message box stay on one row, as the Claude Code panel's row of pills
 * (chat/media/chat.css #attachments): two texts an editor command attached, a notebook's cell and a failed test, as the
 * extension posts them to the page ('attachText'), in a 350px row, the width of the panel's box in a narrow side bar.
 * The one that does not fit is narrowed, its name cut short while its icon and its × keep their size; the row does not
 * wrap. The cards go when the step ends. Lengths within NEAR.
 */
const { openClaude, EDITOR } = require('./t4-context');
const SP = require('./screen-px');

/* One screen pixel in page pixels (screen-px.js), read once a run starts. */
let PX = 1;
/* A tolerance of `d` pixels, or one screen pixel where the window is zoomed out and that is more (screen-px.js). */
const tol = (d) => (PX > 1 ? Math.max(d, PX) : d);

const NEAR = 0.5;
const ROW = 350;
const CARDS = [
  { name: 'Cell 2 of attach-row.ipynb', text: 'print(sum(range(10)))\n\nOutput:\n45\n' },
  { name: 'Failed test: test_attach_row_totals_add_up_for_every_region', text: 'AssertionError: 44 != 45\n' },
];

/* In the page: the row's box and each card's box, the full and shown widths of its name, and the widths of its icon and
   ×. */
function readRow(width) {
  const row = document.getElementById('attachments');
  if (!row) return null;
  if (width) row.style.width = `${width}px`;
  const r = row.getBoundingClientRect();
  const cards = [...row.querySelectorAll(':scope > .att-chip.att-document')].map((c) => {
    const b = c.getBoundingClientRect(), n = c.querySelector('.att-name'), i = c.querySelector('.codicon'), x = c.querySelector('.att-remove');
    return { name: n ? n.textContent : '', top: b.top, left: b.left, right: b.right, width: b.width,
      full: n ? n.scrollWidth : 0, shown: n ? n.clientWidth : 0, ellipsis: n ? getComputedStyle(n).textOverflow : '',
      icon: i ? i.getBoundingClientRect().width : 0, iconSize: i ? parseFloat(getComputedStyle(i).fontSize) : 0, remove: x ? x.getBoundingClientRect().width : 0 };
  });
  const s = getComputedStyle(row);
  return { width: r.width, left: r.left, right: r.right, wrap: s.flexWrap, overflow: s.overflowX, padLeft: parseFloat(s.paddingLeft), padRight: parseFloat(s.paddingRight), cards };
}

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
       a text already attached is not added a second time. The cards at their own width first, in the page's whole row,
       then in a row ROW wide. */
    const post = () => f.evaluate((list) => window.dispatchEvent(new MessageEvent('message', { data: { type: 'attachText', attachments: list } })), CARDS);
    const wide = await until(async () => {
      const x = await f.evaluate(readRow, 0).catch(() => null);
      if (x && x.cards.length === 2) return x;
      await post().catch(() => {});
      return null;
    }, 15000);
    const v = await f.evaluate(readRow, ROW).catch(() => null);
    console.log(`  note  claude-attach-row: ${JSON.stringify(v)}`);
    if (!check(!!v && v.cards.length === 2, 'claude-attach-row: the two texts attached by an editor command show as two cards over the box', v)) return;
    const [a, b] = v.cards;
    check(v.wrap === 'nowrap' && Math.abs(a.top - b.top) <= NEAR,
      `claude-attach-row: in a row ${ROW}px wide both cards fit side by side, as the Claude Code panel's pills do`, v);
    check(b.right <= v.right - v.padRight + NEAR,
      'claude-attach-row: the second card ends inside the row', { row: v, second: b });
    check(b.full > b.shown + 1 && b.ellipsis === 'ellipsis',
      'claude-attach-row: the card that does not fit is narrowed, its name cut short with an ellipsis', b);
    check(!!wide && v.cards.every((c, i) => c.icon > 0 && Math.abs(c.icon - wide.cards[i].icon) <= tol(NEAR) && c.remove > 0 && Math.abs(c.remove - wide.cards[i].remove) <= tol(NEAR)),
      'claude-attach-row: each card\'s file icon and its × are as wide as in a wide row', { narrow: v.cards, wide: wide && wide.cards });
    await shot('claude-attach-row-01-dark', { features: ['claude-attach-row'], part: EDITOR,
      expect: `A Claude Code chat tab in Dark Modern. Over the message box, on one row in a strip ${ROW}px wide at its left, two grey cards each with a file icon, a name and an ×: "${CARDS[0].name}" and after it "Failed test: test_attach_row…", its name cut short with "…" before its ×. Not: the second card on a row of its own under the first, a card running past the row's right end, an × cut off.` });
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
