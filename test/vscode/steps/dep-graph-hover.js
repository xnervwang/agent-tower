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
    const DGK = (id) => `codex:${id}`;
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
    /* Each of them shows the page's own tip; a card's starts with its whole title. */
    const tipless = readings.filter((r) => !r.tip).map((r) => `${r.what} "${r.words}"`);
    check(!tipless.length, 'every card, the more box, every line, count and button of the bar shows the page\'s own tip', { tipless, tips: readings.map((r) => (r.tip || '').split('\n')[0]) });
    const csv = (await f.$$(`#graph .gc-card[data-key="${DGK('dg-csv')}"]`))[0];
    if (check(!!csv, 'the CSV export\'s card is drawn', null)) {
      const [r] = await steady.pass({ page, sleep }, f, [{ what: 'the CSV export\'s card', el: csv }]);
      check(!!r.tip && r.tip.split('\n')[0] === 'Add CSV export' && /rows wait on your answer/.test(r.tip), 'a card\'s tip has its whole title, where it is and what each badge counts', r.tip);
      await look('dep-graph-hover-card', { expect: 'The Conversation dependencies tab, the pointer on the card "Add CSV export", and next to it the page\'s own tip on the raised surface with a thin edge, one fact a line: its title, where it is, its state, its rows doing and waiting, how many of them wait on you and on a conversation not named, and its latest line. No card or line moved.' },
        page.locator('#workbench\\.parts\\.editor'));
    }
    await page.mouse.move(2, 2);
  })(); },
};
