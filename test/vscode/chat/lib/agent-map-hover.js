// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The agent map view stays still under the pointer (chat/media/agent-map-view.js), on a Claude Code page of the stand-in
 * claude program given the map and links of the step agent-map-view: the pointer moved across cards, chips, lines,
 * counts and the view's buttons in the picture, and across the cells and buttons of the tables, each hover held long
 * enough for the page's tip to show, puts no node in the view or takes none out, but inside the element under the
 * pointer and the tip, and moves no button, card or row by more than 1 px (lib/hover-steady.js). Every card, chip, line
 * and count shows the page's own tip, a conversation's card with what it is to this conversation, a row's name the facts
 * of its card, the Time header what it counts. Pictures with a tip on screen: a button of the view, a card, a row's Open
 * and the Time header.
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
    /* The extension sends the page its own map and links as they change, which can come after ours: fed until the
       view draws ours and still does a moment later. The view is entered by the pill under the box, which shows once
       the page has a map. */
    let r = null;
    for (let i = 0; i < 5 && !r; i++) {
      await AMV.feed(f, 'claude');
      await f.evaluate(() => { const b = document.querySelector('#background > summary'); if (b && !document.body.classList.contains('map-view')) b.click(); }).catch(() => {});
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
    /* The pointer goes out of the view to another part of the window as a hand moves it, across the view's bar on its
       way, and what the page was told of it is read with the lines. A pointer put straight from a card to a point outside
       the page's frame tells the page nothing at all (no pointerout, no pointerleave, the canvas still :hover), so the
       page cannot know it left. */
    const faded = async (at) => {
      await f.evaluate(() => {
        window.__left = [];
        const note = (what) => (e) => window.__left.push(what + (e && e.relatedTarget ? '' : ' to nothing'));
        document.addEventListener('pointerout', note('pointerout'), { once: true });
        document.documentElement.addEventListener('pointerleave', note('page pointerleave'), { once: true });
        document.querySelector('#mapView .mv-canvas').addEventListener('pointerleave', note('canvas pointerleave'), { once: true });
      }).catch(() => {});
      await page.mouse.move(2, 2, { steps: 16 });
      await sleep(1000);
      const r = await f.evaluate(() => ({ faded: document.querySelectorAll('#mapView .am-lines .gc-edge.gc-dim').length,
        canvasHover: document.querySelector('#mapView .mv-canvas').matches(':hover'), told: window.__left })).catch(() => null);
      check(!!r && r.faded === 0, `agent map hover, ${at}: with the pointer off the view, no line is left faded`, r);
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
    /* Every card, chip, line and count has the page's own tip, which says more than its words. */
    const tipless = g.filter((x) => x.what !== 'a button of the view' && !x.tip).map((x) => `${x.what} "${x.words}"`);
    check(!tipless.length, 'agent map hover, Graph: every card, chip, line and count shows the page\'s own tip', { tipless, tips: g.map((x) => x.tip.split('\n')[0]) });
    await shot('agent-map-hover-01-graph-tip', { features: ['agent-map-view'], part: EDITOR,
      expect: 'A Claude Code chat tab showing the agent map view, the pointer on the last of the square buttons in the column at the right (the dependency graph\'s mark) and its tip beside or under it, on the raised surface with a thin edge, reading "Open the dependency graph with this conversation selected in it". The picture as it is drawn without the pointer: no card, line or button moved, no line missing or faded more than the others.' });
    const lead = (await f.$$('#mapView .mv-canvas .gc-card')).length ? await f.evaluateHandle(() => [...document.querySelectorAll('#mapView .mv-canvas .gc-card')].find((c) => c.textContent.includes('Plugin supervisor')) || null) : null;
    const leadEl = lead && lead.asElement();
    if (leadEl) {
      const [r] = await steady.pass(t, f, [{ what: 'the supervisor\'s card', el: leadEl }]);
      check(!!r.tip && /^Plugin supervisor\n/.test(r.tip) && /Leads this conversation/.test(r.tip), 'agent map hover, Graph: a conversation\'s card shows its whole title, where it is and what it is to this conversation in the page\'s tip', r.tip);
      await shot('agent-map-hover-03-graph-card', { features: ['agent-map-view'], part: EDITOR,
        expect: 'The agent map view, the pointer on the card "Plugin supervisor" under Supervised by, and next to it the page\'s own tip on the raised surface with a thin edge, one fact a line: "Plugin supervisor", where it is (tower [SSH: dev]), "Leads this conversation" and its messages. Nothing else of the picture changed by the hover.' });
    }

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
    /* A row's name has the facts of its card, which say more than the name: always a tip. */
    const nameless = tb.filter((x) => x.what === 'a name' && !(x.tip && x.tip.startsWith(x.words) && x.tip.length > x.words.length)).map((x) => [x.words, x.tip]);
    check(!nameless.length, 'agent map hover, Table: a row\'s name shows the facts of its card in the page\'s tip', nameless);
    /* Subagents of one title share a row, its state ending in ×n: the table's heading counts each of them, as the
       background pill does, and the state's tip says what ×n counts (agent-map-tables.js). */
    const subs = await f.evaluate(() => {
      const sec = document.querySelector('#mapView .mv-table-sec[data-table="subagents"]');
      if (!sec) return null;
      const states = [...sec.querySelectorAll('td.mv-col-state')];
      const same = states.find((td) => /×\d+$/.test(td.textContent));
      return { count: (sec.querySelector('.mv-table-count') || {}).textContent || '', rows: sec.querySelectorAll('tr.mv-row').length,
        state: same ? same.textContent : '', tip: same ? same.getAttribute('title') || '' : '' };
    }).catch(() => null);
    const n = subs && /×(\d+)$/.exec(subs.state);
    check(!!n && Number(subs.count) === subs.rows - 1 + Number(n[1]) && new RegExp(`^${n[0]}: ${n[1]} subagents with this title, in one row$`, 'm').test(subs.tip),
      'agent map hover, Table: a row of subagents of one title says ×n, its tip says what that counts, and the table\'s heading counts each subagent', subs);
    const timeHead = (await f.$$('#mapView .mv-table th.mv-col-ran'))[0];
    if (check(!!timeHead, 'agent map hover, Table: a table has a Time column', null)) {
      const [r] = await steady.pass(t, f, [{ what: 'the Time header', el: timeHead }]);
      check(r.tip === 'Time: how long it has run', 'agent map hover, Table: the Time column\'s header says what it counts in the page\'s tip', r.tip);
      await shot('agent-map-hover-04-table-header', { features: ['agent-map-view'], part: EDITOR,
        expect: 'The agent map view showing its tables, the pointer on the header "Time" of the subagents\' table, and next to it the page\'s own tip on the raised surface with a thin edge reading "Time: how long it has run". The tables otherwise as they are drawn.' });
    }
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
    await f.evaluate(() => { if (document.body.classList.contains('map-view')) document.querySelector('#mapView .mv-side .mv-back').click(); }).catch(() => {});
    await c.close();
  }
}

module.exports = { run };
