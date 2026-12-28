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
        /* The pieces of a dotted name between its places to break (<wbr>), each with the lines it is drawn on. */
        const lineCount = (n) => { const q = document.createRange(); q.selectNodeContents(n); return new Set([...q.getClientRects()].filter((b) => b.width > 0).map((b) => Math.round(b.top))).size; };
        const kids = [...e.childNodes];
        const pieces = kids.filter((n, i) => n.nodeType === 3 && ((kids[i - 1] && kids[i - 1].nodeName === 'WBR') || (kids[i + 1] && kids[i + 1].nodeName === 'WBR')))
          .map((n) => ({ text: n.data, lines: lineCount(n) }));
        return { words: e.textContent.slice(-60), right: Math.round(right), edge: Math.round(edge), breaks: e.querySelectorAll('wbr').length, pieces };
      });
      body.style.width = was;
      return out;
    }, narrow).catch((e) => String(e && e.message));
    const notes = { shown: await notesAt(0), narrow: await notesAt(200) };
    const inside = (l) => Array.isArray(l) && l.every((n) => n.right <= n.edge + 1);
    check(inside(notes.shown) && inside(notes.narrow), 'every note above the list keeps its words inside the list, also a narrow one, a long name such as a setting\'s going on to the next line', notes);
    const named = Array.isArray(notes.narrow) ? notes.narrow.find((n) => /agentTower\.chat\.opencode\.path/.test(n.words)) : null;
    /* The note is there while this machine has no OpenCode for the window, as on the test machines. */
    if (named) check(named.breaks === 3 && named.pieces.map((x) => x.text).join('') === 'agentTower.chat.opencode.path' && named.pieces.every((x) => x.lines === 1),
      'in a list 200 px wide the note naming agentTower.chat.opencode.path may break the name after each of its dots, and breaks it there, not inside a part of it', named);
    await look('cx-title-colours', { expect: `The Conversations side bar of Agent Tower. The row Coloured in the earlier list (${CX_LETTER}) has its title drawn in red; the other rows are in the list's usual title colour. Where the note that OpenCode was not found names agentTower.chat.opencode.path and the name does not fit on its line, it goes on to the next line after one of its dots, as "agentTower.chat." and "opencode.path.". Not: the name broken inside a part of it, as "opencod" / "e.path.".` }, sidebarBox());
  })(); },
};
