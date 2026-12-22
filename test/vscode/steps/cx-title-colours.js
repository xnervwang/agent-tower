// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

module.exports = {
  order: 1020,
  window: 'codex',
  needs: [],
  run: (context) => { with (context) return (async () => { 'use strict';
    await showSessions('agentTower.sessions');
    if (!coloursBy) { note('cx-title-colours: neither node:sqlite nor a Python with sqlite3 could write VS Code\'s state database here; the title colour of the earlier list is not checked'); }
    else {
      const row = await cxRowWait(COLOURED, (r) => !!r.color, 20000);
      check(!!row && row.color === 'charts.red', 'a Codex conversation of this project that the earlier extension\'s own session list coloured red, in its global state in VS Code\'s state database, has the red title colour in the session list', row || await cxRow(COLOURED));
    }
    await cxRest();
    /* The notes above the list, such as the one naming the setting of OpenCode's path when it is not found: their words
       stay inside the list, a word longer than a line going on to the next. */
    /* Measured as the list is, and in a list narrowed to 200 px, too narrow for a setting's name on one line. */
    const notesAt = (narrow) => sl.evaluate((w) => {
      const body = document.body, was = body.style.width;
      if (w) body.style.width = `${w}px`;
      const edge = w ? body.getBoundingClientRect().right : document.documentElement.clientWidth;
      const out = [...document.querySelectorAll('.sl-note-text, .sl-note:not(.sl-notice)')].filter((e) => e.offsetParent).map((e) => {
        const r = document.createRange();
        r.selectNodeContents(e);
        const right = Math.max(0, ...[...r.getClientRects()].map((b) => b.right));
        return { words: e.textContent.slice(-60), right: Math.round(right), edge: Math.round(edge) };
      });
      body.style.width = was;
      return out;
    }, narrow).catch((e) => String(e && e.message));
    const notes = { shown: await notesAt(0), narrow: await notesAt(200) };
    const inside = (l) => Array.isArray(l) && l.every((n) => n.right <= n.edge + 1);
    check(inside(notes.shown) && inside(notes.narrow), 'every note above the list keeps its words inside the list, also a narrow one, a long name such as a setting\'s going on to the next line', notes);
    await look('cx-title-colours', { expect: `The Conversations side bar of Agent Tower. The row Coloured in the earlier list (${CX_LETTER}) has its title drawn in red; the other rows are in the list's usual title colour.` }, sidebarBox());
  })(); },
};
