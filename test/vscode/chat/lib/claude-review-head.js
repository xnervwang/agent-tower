// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Review changes in the header of a Claude Code conversation in a tab, as the Claude Code panel's new look puts its
 * own after the title (chat/media/claude-extras.js, chat/media/claude-page-head.css): with the session's changes as the
 * extension posts them to the page ('claudeChanges'), the button is the first of the header's buttons, not in the row
 * under the message box; it is at least 24px high in the middle of the header, 5px either side of its figures inside a
 * 1px edge, and ends 4px before Bookmarks; it shows +3 and −2 in the secondary size with figures of one width, 4px
 * apart, and not the Changes mark, which stands in for them only on a page at most 360px wide; once the session has no
 * changes it is gone. In Dark Modern; lengths within NEAR, the edge as the screen draws a 1px one (lib/screen-px.js).
 * The changes are taken back when the step ends.
 */
const { openClaude, EDITOR } = require('./t4-context');
const SP = require('./screen-px');

const NEAR = 0.5;
const near = (a, b) => typeof a === 'number' && typeof b === 'number' && Math.abs(a - b) <= NEAR;

/* In the page: the button, where it is, its box, its figures and its mark, and the header and its first button. */
function readReview() {
  const head = document.getElementById('pageHead');
  const acts = head && head.querySelector('.page-acts');
  const b = document.querySelector('.cl-review');
  if (!b || !acts) return null;
  const r = (e) => { const q = e.getBoundingClientRect(); return { left: q.left, right: q.right, top: q.top, bottom: q.bottom, width: q.width, height: q.height }; };
  const s = getComputedStyle(b);
  const stats = b.querySelector('.cl-review-stats'), mark = b.querySelector('.cl-review-mark');
  const ss = stats && getComputedStyle(stats);
  const first = acts.querySelector('.head-btn');
  return { shown: !b.hidden && b.getClientRects().length > 0, inHead: b.parentElement === acts, firstOfActs: acts.firstElementChild === b,
    inTools: !!document.querySelector('#tools .cl-review'), rect: r(b), head: r(head), bookmark: first ? r(first) : null,
    pad: [parseFloat(s.paddingLeft), parseFloat(s.paddingRight)], edge: parseFloat(s.borderTopWidth), edgeStyle: s.borderTopStyle,
    words: stats ? [...stats.children].map((c) => c.textContent) : [], statsSize: ss ? parseFloat(ss.fontSize) : 0, chatSize: parseFloat(getComputedStyle(head).fontSize),
    numbers: ss ? ss.fontVariantNumeric : '', gap: ss ? parseFloat(ss.columnGap) : 0, mark: mark ? getComputedStyle(mark).display : '', narrow: matchMedia('(max-width: 360px)').matches,
    label: b.getAttribute('aria-label') || '' };
}

async function run(t) {
  const { check, shot, call, until } = t;
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (name) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', name);
  await theme('Default Dark Modern');
  const conv = await openClaude(t, { CLAUDE_STAND_IN_PROFILE: 't4-context-models' }, 'claude-review-head');
  if (!conv) { await theme(themeWas); return; }
  const { f } = conv;
  const PX = await SP.screenPx(f);
  const post = (x) => f.evaluate((d) => window.dispatchEvent(new MessageEvent('message', { data: d })), { type: 'claudeChanges', ...x });
  try {
    /* Posted again until the button shows: the host's own count, which it posts once the page has loaded, says the new
       session has none. */
    const v = await until(async () => {
      const x = await f.evaluate(readReview).catch(() => null);
      if (x && x.shown) return x;
      await post({ count: 3, added: 3, removed: 2 }).catch(() => {});
      return null;
    }, 15000);
    console.log(`  note  claude-review-head: ${JSON.stringify(v)}`);
    if (!check(!!v, 'claude-review-head: with the session\'s changes, Review changes shows', await f.evaluate(readReview).catch(() => null))) return;
    check(v.inHead && v.firstOfActs && !v.inTools, 'claude-review-head: it is the first of the header\'s buttons, not in the row under the message box', v);
    check(near(v.rect.height, Math.max(24, v.chatSize + 8)) && near(v.rect.top + v.rect.height / 2, v.head.top + v.head.height / 2 - 0.5),
      `claude-review-head: it is ${Math.max(24, v.chatSize + 8)}px high, in the middle of the header's buttons`, { rect: v.rect, head: v.head });
    check(v.pad.every((p) => near(p, 5)) && SP.isEdge(v.edge, 1, PX) && v.edgeStyle === 'solid', 'claude-review-head: 5px either side of its figures, inside a 1px edge', v);
    check(!!v.bookmark && near(v.bookmark.left - v.rect.right, 4), 'claude-review-head: it ends 4px before Bookmarks', { review: v.rect, bookmark: v.bookmark });
    check(v.words.join() === '+3,−2' && near(v.statsSize, v.chatSize * 12 / 13) && v.numbers === 'tabular-nums' && near(v.gap, 4),
      'claude-review-head: it shows +3 and −2 in the secondary size, figures of one width, 4px apart', v);
    check(v.narrow || v.mark === 'none', 'claude-review-head: on a page wider than 360px the Changes mark does not stand in for the figures', v);
    check(/^Review changes: 3 files, 3 lines added, 2 lines removed$/.test(v.label), 'claude-review-head: it is named after the changes', v.label);
    await shot('claude-review-head-01-dark', { features: ['claude-review-head'], part: EDITOR,
      expect: 'A Claude Code chat tab in Dark Modern. In the header at the top right, just left of the bookmark, history and plus buttons, a small framed button reading "+3 −2", the +3 green and the −2 a soft red, about as high as the other header buttons and level with them. Under the message box at the bottom there is no such button. Not: the button below the message box, overlapping the bookmark, or taller than the header\'s buttons.' });
    await post({ count: 0, added: 0, removed: 0 });
    const gone = await until(async () => { const x = await f.evaluate(readReview).catch(() => null); return x && !x.shown ? x : null; }, 10000);
    check(!!gone, 'claude-review-head: once the session has no changes the button is gone', gone || await f.evaluate(readReview).catch(() => null));
  } finally {
    await post({ count: 0, added: 0, removed: 0 }).catch(() => {});
    await conv.close();
    await theme(themeWas).catch(() => {});
  }
}

module.exports = { run, readReview };
