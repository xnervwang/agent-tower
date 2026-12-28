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
      check(!!r.tip && r.tip.split('\n')[0] === 'Add CSV export' && /^(1 row waits|\d+ rows wait) on your answer$/m.test(r.tip) && !/^1 rows /m.test(r.tip),
        'a card\'s tip has its whole title, where it is and what each badge counts, a count of one in the singular ("1 row waits")', r.tip);
      await look('dep-graph-hover-card', { expect: 'The Conversation dependencies tab, the pointer on the card "Add CSV export", and next to it the page\'s own tip on the raised surface with a thin edge, one fact a line: its title, where it is, its state, its rows doing and waiting, how many of them wait on you and on a conversation not named, a count of one in the singular ("1 row waits on your answer"), and its latest line. No card or line moved. Not: "1 rows".' },
        page.locator('#workbench\\.parts\\.editor'));
    }
    /* Conversations whose changes overlap now (test/vscode/lib/overlap-marks-file.js, as src/supervisors/overlap-marks.js
       reads it): the CSV export with the review on another branch and with the flaky test in its working tree. */
    const marksFile = require(path.join(__dirname, 'lib', 'overlap-marks-file.js'));
    const writeMarks = () => marksFile.write(profile.shared, [
      { kind: 'branch', a: DGK('dg-csv'), b: DGK('dg-review'), files: ['src/export/csv.js', 'src/money/round.js'],
        trees: { [DGK('dg-csv')]: { root: '/work/ledger', branch: 'csv-export' }, [DGK('dg-review')]: { root: '/work/ledger-review', branch: 'rounding' } } },
      { kind: 'tree', a: DGK('dg-csv'), b: DGK('dg-flaky'), touched: { [DGK('dg-csv')]: ['src/export/csv.js', 'test/date.test.js'], [DGK('dg-flaky')]: ['test/date.test.js'] },
        trees: { [DGK('dg-csv')]: { root: '/work/ledger', branch: 'csv-export' }, [DGK('dg-flaky')]: { root: '/work/ledger', branch: 'csv-export' } } },
    ], { [DGK('dg-csv')]: 'Add CSV export', [DGK('dg-review')]: 'Review: currency rounding', [DGK('dg-flaky')]: 'Fix flaky date test' });
    const ovFile = writeMarks();
    try {
      const badge = await until(async () => (await f.$$(`#graph .gc-card[data-key="${DGK('dg-csv')}"] .gc-badge-g-overlap`))[0] || null, 20000, 400);
      if (check(!!badge, 'the CSV export\'s card has its overlap badge', null)) {
        const [r] = await steady.pass({ page, sleep }, f, [{ what: 'the CSV export\'s overlap badge', el: badge }]);
        check(!!r.tip && r.tip.split('\n')[0] === 'Its changes overlap with 2 other conversations' && /Fix flaky date test/.test(r.tip) && /Review: currency rounding/.test(r.tip) && !steady.faults([r]).length,
          'the pointer on the overlap badge shows its own tip, over the card\'s, naming the two conversations; no card moves', r.tip);
        await look('dep-graph-hover-overlap', { expect: 'The Conversation dependencies tab, the pointer on the small grey badge of two stacked sheets and 2 at the bottom right of the card "Add CSV export", and next to it the page\'s own tip: Its changes overlap with 2 other conversations; then Fix flaky date test, Same working tree, /work/ledger: edits and commits there can pick up each other\'s changes, Both changed: and test/date.test.js; then Review: currency rounding, Branch rounding in /work/ledger-review: these files meet when the two branches are merged, Both changed: and the two paths src/export/csv.js and src/money/round.js. No card or line moved.' },
          page.locator('#workbench\\.parts\\.editor'));
      }
    } finally { marksFile.remove(ovFile); }
    await page.mouse.move(2, 2);
  })(); },
};
