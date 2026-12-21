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
    await look('cx-title-colours', { expect: `The Conversations side bar of Agent Tower. The row Coloured in the earlier list (${CX_LETTER}) has its title drawn in red; the other rows are in the list's usual title colour.` }, sidebarBox());
  })(); },
};
