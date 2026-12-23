// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The agent map view stays still under the pointer (chat/media/agent-map-view.js), on a Claude Code page of the stand-in
 * claude program given the map and links of the step agent-map-view: the pointer moved across cards, chips, lines,
 * counts and the view's buttons in the picture, and across the cells and buttons of the tables, each hover held long
 * enough for the page's tip to show, puts no node in the view or takes none out, but inside the element under the
 * pointer and the tip, and moves no button, card or row by more than 1 px (lib/hover-steady.js). A picture of each with
 * a tip on screen.
 */
const common = require('./t3-replies-common');
const AMV = require('./agent-map-view');
const steady = require('../../lib/hover-steady');

const EDITOR = '#workbench\\.parts\\.editor';

/* `n` of the elements `sel` finds in frame `f`, spread over them, each { what, el }. */
async function some(f, sel, what, n) {
  const all = await f.$$(sel);
  const shown = [];
  for (const h of all) if (await h.isVisible().catch(() => false)) shown.push(h);
  const picked = shown.length <= n ? shown : Array.from({ length: n }, (_, i) => shown[Math.floor((i * shown.length) / n)]);
  return picked.map((el) => ({ what, el }));
}

/* t: { page, call, check, shot, until, sleep, folder, root } */
async function run(t) {
  const { page, check, shot, until, sleep } = t;
  const c = await common.open(t, 'agent-map-hover');
  if (!c) return;
  const f = c.f;
  const read = () => f.evaluate(AMV.readView).catch(() => null);
  try {
    await f.evaluate(() => document.getElementById('mapBtn').click());
    /* The extension sends the page its own map and links as they change, which can come after ours: fed until the
       view draws ours and still does a moment later. */
    let r = null;
    for (let i = 0; i < 5 && !r; i++) {
      await AMV.feed(f, 'claude');
      r = await until(async () => { const x = await read(); return x && x.on && x.things.length >= 10 ? x : null; }, 4000, 200);
      if (r) { await sleep(1500); const again = await read(); if (!again || again.things.length < 10) r = null; }
    }
    if (!check(!!r, 'agent map hover: the view shows the map and links given', await read())) return;
    await steady.install(f, '#mapView');
    /* The pointer comes into the view by its bar at the top, not across the window's own parts, whose hovers would
       stay on screen over the view. */
    const into = async () => {
      const bar = await f.locator('#mapView .mv-title').boundingBox().catch(() => null);
      if (bar) await page.mouse.move(bar.x + bar.width / 2, bar.y + bar.height / 2);
      await sleep(600);
    };
    /* With the pointer off the view, no line is left faded for a card it has left. */
    const faded = async (at) => {
      await page.mouse.move(2, 2);
      await sleep(400);
      const n = await f.evaluate(() => document.querySelectorAll('#mapView .am-lines .gc-edge.gc-dim').length).catch(() => -1);
      check(n === 0, `agent map hover, ${at}: with the pointer off the view, no line is left faded`, n);
    };
    await into();

    // The picture: cards, chips, lines, counts and the view's buttons.
    const graph = [
      ...(await some(f, '#mapView .mv-canvas .gc-card', 'a card', 6)),
      ...(await some(f, '#mapView .mv-canvas .gc-chip', 'a chip', 5)),
      ...(await some(f, '#mapView .mv-canvas .am-lines path.gc-edge', 'a line', 4)),
      ...(await some(f, '#mapView .mv-canvas .gc-count rect', 'a count', 2)),
      ...(await some(f, '#mapView .mv-side button:not([hidden])', 'a button of the view', 4)),
    ];
    const g = await steady.pass(t, f, graph);
    const gBad = steady.faults(g);
    check(graph.length >= 15 && !gBad.length, 'agent map hover, Graph: the pointer across cards, chips, lines, counts and the view\'s buttons puts no node in the view or takes none out but inside the element under it and the tip, and moves no button or card',
      { hovers: g.length, tips: g.filter((x) => x.tip).map((x) => x.tip), faults: gBad.slice(0, 8) });
    check(g.some((x) => x.tip), 'agent map hover, Graph: the view\'s buttons show their tips meanwhile', g.filter((x) => x.what === 'a button of the view').map((x) => x.tip));
    await shot('agent-map-hover-01-graph-tip', { features: ['agent-map-view'], part: EDITOR,
      expect: 'A Claude Code chat tab showing the agent map view, the pointer on the last of the square buttons in the column at the right (the dependency graph\'s mark) and its tip beside or under it, on the raised surface with a thin edge, reading "Open the dependency graph with this conversation selected in it". The picture as it is drawn without the pointer: no card, line or button moved, no line missing or faded more than the others.' });

    await faded('Graph');

    // The tables: their cells, column headers and buttons, and the view's buttons.
    await f.evaluate(() => document.querySelector('#mapView .mv-side .mv-mode-table').click());
    await into();
    const tabled = await until(async () => { const x = await read(); return x && x.tables && x.tables.length >= 4 ? x : null; }, 10000, 200);
    if (!check(!!tabled, 'agent map hover: Table shows the tables', await read())) return;
    const table = [
      ...(await some(f, '#mapView .mv-table td.mv-col-name', 'a name', 5)),
      ...(await some(f, '#mapView .mv-table td.mv-col-details', 'a detail', 3)),
      ...(await some(f, '#mapView .mv-table td.mv-col-state', 'a state', 3)),
      ...(await some(f, '#mapView .mv-table td.mv-col-ran', 'a time', 1)),
      ...(await some(f, '#mapView .mv-table th', 'a column header', 3)),
      ...(await some(f, '#mapView .mv-table td.mv-col-acts button', 'a button of a row', 4)),
      ...(await some(f, '#mapView .mv-side button:not([hidden])', 'a button of the view', 4)),
    ];
    const tb = await steady.pass(t, f, table);
    const tBad = steady.faults(tb);
    check(table.length >= 15 && !tBad.length, 'agent map hover, Table: the pointer across cells, column headers and buttons puts no node in the view or takes none out but inside the element under it and the tip, and moves no button or row',
      { hovers: tb.length, tips: tb.filter((x) => x.tip).map((x) => x.tip), faults: tBad.slice(0, 8) });
    check(tb.some((x) => x.what === 'a button of a row' && x.tip), 'agent map hover, Table: a row\'s buttons show their tips meanwhile', tb.filter((x) => x.what === 'a button of a row').map((x) => [x.words, x.tip]));
    const open = (await f.$$('#mapView .mv-table td.mv-col-acts button.mv-open'))[0];
    if (open) {
      await steady.pass(t, f, [{ what: 'Open', el: open }]);
      await shot('agent-map-hover-02-table-tip', { features: ['agent-map-view'], part: EDITOR,
        expect: 'The same chat tab, the agent map view showing its tables, the pointer on a row\'s small Open button at the right and its tip next to it reading "Open this conversation", on the raised surface with a thin edge. The row under the pointer lit as a list\'s row is; the tables otherwise as they are drawn, nothing moved.' });
    }
    await page.mouse.move(2, 2);
    await f.evaluate(() => document.querySelector('#mapView .mv-side .mv-mode-graph').click());
  } finally {
    await page.mouse.move(2, 2).catch(() => {});
    await f.evaluate(() => { if (document.body.classList.contains('map-view')) document.getElementById('mapBtn').click(); }).catch(() => {});
    await c.close();
  }
}

module.exports = { run };
