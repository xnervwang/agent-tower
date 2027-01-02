// BSD 3-Clause License
// Copyright (c) 2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The tag that names the subagent a waiting request came from ("#from subagent …"), as the title of its open card
 * draws it, for the window steps that show such a card. The open card's title runs as one line of words that wraps
 * (chat/media/claude-look.css, .perm-title), so the tag has no gap of a row's between it and the question before it:
 * whatever room it has is its own.
 *
 *   readTagGaps()   in the page: for each open card whose title shows the tag, its title's words and how far the tag's
 *                   first mark stands right of the last letter before it on the same line, in CSS pixels; `gap` is
 *                   null where the tag starts a line of its own
 *   ROOM            the least room that reads as a space between the two at the chat's sizes
 */
function readTagGaps() {
  const out = [];
  for (const card of document.querySelectorAll('.permission:not(.settled)')) {
    const title = card.querySelector('.perm-title');
    const tag = title && title.querySelector(':scope > .from-sub:not([hidden])');
    if (!tag || !tag.textContent || !tag.getClientRects().length) continue;
    const at = tag.getClientRects()[0];
    const range = document.createRange();
    let last = null;
    for (const node of title.childNodes) {
      if (node === tag) break;
      range.selectNodeContents(node);
      for (const r of range.getClientRects()) {
        if (r.width > 0 && Math.abs(r.top - at.top) < 6 && (!last || r.right > last.right)) last = r;
      }
    }
    out.push({ title: title.textContent.replace(/\s+/g, ' ').trim(), gap: last ? Math.round((at.left - last.right) * 10) / 10 : null });
  }
  return out;
}

const ROOM = 3;

module.exports = { readTagGaps, ROOM };
