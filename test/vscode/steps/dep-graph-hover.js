// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

/* ── the dependency graph stays still under the pointer ── */
module.exports = {
  order: 987,
  window: 'main',
  needs: ['dep-graph'],
  run: (context) => { with (context) return (async () => { 'use strict';
    needs('dep-graph');
    const steady = require(path.join(__dirname, 'lib', 'hover-steady.js'));
    await exec('workbench.action.closePanel');
    await exec('workbench.action.closeSidebar');
    await exec('agentTower.openDependencyGraph');
    await frontIs(DG_TAB);
    const f = await dgFrame();
    if (!check(!!f, 'the graph tab draws the graph to hover over', null)) return;
    await f.locator('#fit').click();
    await sleep(300);
    await page.mouse.move(2, 2);
    await steady.install(f, 'html');
    /* `n` of the elements `sel` finds, spread over them. */
    const some = async (sel, what, n) => {
      const all = [];
      for (const h of await f.$$(sel)) if (await h.isVisible().catch(() => false)) all.push(h);
      return (all.length <= n ? all : Array.from({ length: n }, (_, i) => all[Math.floor((i * all.length) / n)])).map((el) => ({ what, el }));
    };
    /* The cards, the more box, the lines and their counts, and the bar's buttons, each with its tip shown: no node goes
       in or out of the page but inside the element under the pointer and the tip, and no card or button moves. */
    const targets = [...(await some('#graph .gc-card', 'a card', 6)), ...(await some('#graph .gc-chip', 'the more box', 1)),
      ...(await some('#graph g.edges path.gc-edge', 'a line', 4)), ...(await some('#graph .gc-count rect', 'a count', 2)), ...(await some('#bar button', 'a button of the bar', 2))];
    const readings = await steady.pass({ page, sleep }, f, targets);
    const bad = steady.faults(readings);
    check(targets.length >= 10 && !bad.length, 'the pointer across the graph\'s cards, lines, counts and buttons puts no node in the page or takes none out but inside the element under it and the tip, and moves no card or button',
      { hovers: readings.length, faults: bad.slice(0, 8) });
    await page.mouse.move(2, 2);
  })(); },
};
