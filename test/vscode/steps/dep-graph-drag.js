// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

/* ── dragging the cards of the dependency graph ── */
module.exports = {
  order: 986,
  window: 'main',
  needs: ['dep-graph'],
  run: (context) => { with (context) return (async () => { 'use strict';
    needs('dep-graph');
    const DGK = (id) => `codex:${id}`;
    const SUP = DGK('dg-sup'), CSV = DGK('dg-csv'), REVIEW = DGK('dg-review'), FLAKY = DGK('dg-flaky');
    /* Each card's centre in the graph's own pixels, as the page placed it. */
    const centres = (fr) => fr.evaluate(() => Object.fromEntries([...document.querySelectorAll('#graph .gc-card')].map((g) => {
      const m = /translate\(([-\d.]+),([-\d.]+)\)/.exec(g.getAttribute('transform') || ''), r = g.querySelector('rect');
      return [g.dataset.key, m && r ? { x: +m[1] + +r.getAttribute('width') / 2, y: +m[2] + +r.getAttribute('height') / 2 } : null];
    })));
    const same = (a, b, d = 0.6) => !!a && !!b && Math.abs(a.x - b.x) <= d && Math.abs(a.y - b.y) <= d;
    const guides = (fr) => fr.evaluate(() => document.querySelectorAll('#graph .gc-guide').length);
    await setting('agentTower.webviewRequestLimit', 'leave');
    await exec('workbench.action.closePanel');
    await exec('workbench.action.closeSidebar');
    await exec('agentTower.openDependencyGraph');
    await frontIs(DG_TAB);
    let f = await dgFrame();
    await f.locator('#reset').click();
    await sleep(500);
    await f.locator('#fit').click();
    await sleep(300);
    const auto = await centres(f);
    check([SUP, CSV, REVIEW, FLAKY].every((k) => auto[k]), 'the graph shows the four conversations to drag', Object.keys(auto));

    /* A press that moves less than 4 px is a click: the popover opens and nothing moves. */
    const p0 = await dgPoint(f, REVIEW);
    await page.mouse.move(p0.x, p0.y);
    await page.mouse.down();
    await page.mouse.move(p0.x + 3, p0.y, { steps: 2 });
    await page.mouse.up();
    await sleep(300);
    const clicked = await dgState(f);
    check(!!clicked.pop && clicked.pop.title === 'Review: currency rounding' && same((await centres(f))[REVIEW], auto[REVIEW]),
      'a press that moves 3 px is a click: the popover opens and the card stays', clicked.pop);
    await f.locator('#stage').click({ position: { x: 4, y: 4 } });

    /* Dragged into the open, the card goes where it is dropped, on the 8 px grid or lined up with another card. */
    const stage = await f.locator('#stage').boundingBox();
    const from = await dgPoint(f, REVIEW);
    await dgDrag(f, REVIEW, stage.x + 150 - from.x, stage.y + stage.height - 70 - from.y);
    const dropped = await centres(f);
    const placesOf = (m, k) => Object.entries(m).filter(([x]) => x !== k).map(([, p]) => p);
    const lined = (m, k, axis) => placesOf(m, k).some((p) => [0, 216, -216, 108, -108].some((d) => Math.abs(p[axis] + d - m[k][axis]) < 0.6) || [0, 44, -44, 22, -22].some((d) => axis === 'y' && Math.abs(p.y + d - m[k].y) < 0.6));
    const onGrid = (v) => Math.abs(v / 8 - Math.round(v / 8)) < 0.01;
    check(!same(dropped[REVIEW], auto[REVIEW], 40), 'a card dragged into the open moves there', [auto[REVIEW], dropped[REVIEW]]);
    check((onGrid(dropped[REVIEW].x) || lined(dropped, REVIEW, 'x')) && (onGrid(dropped[REVIEW].y) || lined(dropped, REVIEW, 'y')),
      'and is dropped on the 8 px grid, or lined up with another card', dropped[REVIEW]);
    check([SUP, CSV, FLAKY].every((k) => same(dropped[k], auto[k])), 'no other card moves', [SUP, CSV, FLAKY].map((k) => [auto[k], dropped[k]]));
    const afterOne = await dgState(f);
    check(dgClean(afterOne), 'after the drag no cards overlap, no words are cut, the lines follow the card and run under none', dgProblems(afterOne));
    check((await guides(f)) === 0, 'the guide lines go when the card is dropped');

    /* Dropped onto another card, it moves off to the nearest free spot. */
    const onto = await dgPoint(f, SUP), flakyAt = await dgPoint(f, FLAKY);
    await dgDrag(f, FLAKY, onto.x - flakyAt.x + 6, onto.y - flakyAt.y + 4);
    const off = await dgState(f);
    check(dgClean(off) && !same((await centres(f))[FLAKY], (await centres(f))[SUP], 30), 'dropped onto another card, a card moves to the nearest free spot: no overlap', dgProblems(off));

    /* Level with another card, a guide line shows while dragging, and the card lines up exactly when dropped. */
    /* Fitted first, so that both cards and the place the card goes to are in the view. */
    await f.locator('#fit').click();
    await sleep(300);
    const now = await centres(f), csvAt = await dgPoint(f, CSV);
    const view = await f.locator('#stage').boundingBox();
    /* Where the card goes: beside a card, level with it, and clear of every other card by the room the page keeps
       between two (24 of the graph's pixels, and a little more for the snap to the grid), inside the view. The cards'
       size on the screen and their places follow the view's size, so the place is found among them, the review card
       first. */
    const frames = {};
    for (const g of await f.locator('#graph .gc-card, #graph .gc-chip').all()) {
      const b = await g.locator('rect').first().boundingBox().catch(() => null);
      if (b) frames[(await g.getAttribute('data-key')) || 'others'] = b;
    }
    const me = frames[CSV], room = 24 * (await dgState(f)).k + 8;
    const clear = (c) => c.x - me.width / 2 > view.x + 4 && c.x + me.width / 2 < view.x + view.width - 4
      && c.y - me.height / 2 > view.y + 4 && c.y + me.height / 2 < view.y + view.height - 4
      && Object.entries(frames).every(([k, b]) => k === CSV || c.x + me.width / 2 + room <= b.x || c.x - me.width / 2 - room >= b.x + b.width
        || c.y + me.height / 2 + room <= b.y || c.y - me.height / 2 - room >= b.y + b.height);
    const step = me.width + room + 8;
    let goal = null;
    for (const k of [REVIEW, SUP, FLAKY]) {
      const b = frames[k];
      if (!b || goal) continue;
      const mid = { x: b.x + b.width / 2, y: b.y + b.height / 2 };
      const spot = [step, -step, 2 * step, -2 * step].map((dx) => ({ x: mid.x + dx, y: mid.y })).find(clear);
      if (spot) goal = { key: k, spot };
    }
    check(!!goal, 'the view has a place level with a card and clear of the others to drag a card to', { view, frames });
    const target = goal ? goal.key : REVIEW, spot = goal ? goal.spot : { x: csvAt.x, y: csvAt.y };
    await page.mouse.move(csvAt.x, csvAt.y);
    await page.mouse.down();
    await page.mouse.move(spot.x, spot.y + 3, { steps: 14 });
    const shown = await guides(f);
    await look('dep-graph-guides', { pointer: true, expect: 'A card being dragged level with another card: a thin dashed accent line runs along the edge or middle they share, from one card to the other. The dragged card has an accent border; its lines follow it.' },
      page.locator('#workbench\\.parts\\.editor'));
    await page.mouse.up();
    await sleep(300);
    const lev = await centres(f);
    check(shown >= 1, 'dragged level with another card, a guide line shows', shown);
    check(Math.abs(lev[CSV].y - now[target].y) < 0.6 || Math.abs(lev[CSV].y - 44 - now[target].y) < 0.6 || Math.abs(lev[CSV].y + 44 - now[target].y) < 0.6,
      'and dropped, it lines up with that card exactly', [lev[CSV], now[target], target]);
    const dragged = await dgState(f);
    check(dgClean(dragged), 'after three drags: no overlap, no words cut, no line under a card, no count on a card', dgProblems(dragged));
    await f.locator('#fit').click();
    await sleep(300);
    const fitAll = await dgState(f);
    check(fitAll.fill.inView, 'Fit takes in every card, the dragged ones too', fitAll.fill);
    await look('dep-graph-dragged', { expect: 'The graph after three cards were dragged to new places by hand and Fit was pressed: every card in the view, none overlapping another, the lines rerouted to the new places and running under no card, the counts on the lines clear of the cards.' },
      page.locator('#workbench\\.parts\\.editor'));
    const kept = await centres(f);

    /* A refresh keeps every card where it is: a new conversation that waits on the supervisor takes a free spot. */
    writePlan('dg-new', { nodes: [{ title: 'Ask the supervisor', state: 'waiting', waitingOn: 'session', awaits: { session: SUP, title: 'Release supervisor' }, opened: iso(Date.now() - HOUR), since: iso() }] });
    const grown = await until(async () => { const c = await centres(f); return c[DGK('dg-new')] && c; }, 15000, 300);
    check(!!grown && [SUP, CSV, REVIEW, FLAKY].every((k) => same(grown[k], kept[k])), 'when the graph refreshes with a new conversation, no card already drawn moves', grown && [SUP, CSV, REVIEW, FLAKY].map((k) => [kept[k], grown[k]]));
    check(dgClean(await dgState(f)), 'and the new card takes a free spot: no overlap', dgProblems(await dgState(f)));
    fs.rmSync(path.join(profile.plans, 'dg-new.json'), { force: true });
    await until(async () => !(await centres(f))[DGK('dg-new')], 15000, 300);

    /* Closed and opened again, and after a reload of the window, the dragged cards are where they were dropped. */
    await call('for (const g of vscode.window.tabGroups.all) for (const t of g.tabs) if (t.label === arg) await vscode.window.tabGroups.close(t); return true;', DG_TAB);
    await exec('agentTower.openDependencyGraph');
    await frontIs(DG_TAB);
    f = await dgFrame();
    const reopened = await until(async () => { const c = await centres(f); return [CSV, REVIEW, FLAKY].every((k) => same(c[k], kept[k])) && c; }, 10000, 300);
    check(!!reopened, 'closed and opened again, the tab draws each dragged card where it was dropped', [CSV, REVIEW, FLAKY].map((k) => [kept[k], (reopened || {})[k]]));
    /* The reload is made with the side bar closed, so that VS Code makes no session list view after it; the side bar is
       opened again after it when it was open before. */
    const sideShown = () => page.evaluate(() => { const s = document.getElementById('workbench.parts.sidebar'); return !!s && s.offsetParent !== null && s.getBoundingClientRect().width > 0; });
    const sideWasOpen = await sideShown();
    await exec('workbench.action.closeSidebar');
    const before = Date.now();
    await call('setTimeout(() => vscode.commands.executeCommand("workbench.action.reloadWindow"), 200); return true;');
    await sleep(2000);
    await page.waitForSelector('.monaco-workbench', { timeout: 90000 });
    await w.hostUp(before);
    /* The stand-in agent starts again with no conversations, as the reload started its extension again. */
    await conversations([conv('dg-sup', 'Release supervisor', 'working', 'working'), conv('dg-csv', 'Add CSV export', 'working', 'working'),
      conv('dg-review', 'Review: currency rounding', 'idle', 'stopped', false, { running: false }), conv('dg-flaky', 'Fix flaky date test', 'idle', 'stopped', false, { running: false }),
      ...['dg-f1', 'dg-f2', 'dg-f3', 'dg-f4'].map((id, i) => conv(id, ['Docs site refresh', 'Budget alerts', 'Import from OFX', 'Speed up reports'][i], 'idle', 'stopped', false, { running: false, lastActiveAt: Date.now() - 2 * HOUR }))]);
    otherWindow(['dg-review']);
    await exec('workbench.action.closeAllEditors');
    await openConv('dg-sup');
    await openConv('dg-csv');
    await exec('agentTower.openDependencyGraph');
    await frontIs(DG_TAB);
    f = await dgFrame();
    const reloaded = await until(async () => { const c = await centres(f); return [CSV, REVIEW, FLAKY].every((k) => same(c[k], kept[k])) && c; }, 20000, 400);
    check(!!reloaded, 'after a reload of the window, the dragged cards are still where they were dropped', [CSV, REVIEW, FLAKY].map((k) => [kept[k], (reloaded || {})[k]]));
    const sideOpen = await sideShown();
    const counted = await until(async () => { const c = await needCounts(); return c.status > 0 && c.bar === c.status && c; }, 15000, 300) || await needCounts();
    check(!sideOpen && !!counted && counted.status > 0 && counted.bar === counted.status,
      'after a reload with the side bar closed, the activity bar\'s Conversations icon counts the conversations that need you, as the status bar does', { sideOpen, counted });
    if (sideWasOpen && !(await sideShown())) await exec('workbench.action.toggleSidebarVisibility');

    /* Reset layout puts every card back on the automatic layout, and keeps it so after closing the tab. */
    await f.locator('#reset').click();
    await sleep(500);
    const reset = await centres(f);
    check([CSV, REVIEW, FLAKY].every((k) => !same(reset[k], kept[k], 8)), 'Reset layout takes the dragged cards off the places they were dropped', [CSV, REVIEW, FLAKY].map((k) => [kept[k], reset[k]]));
    const resetState = await dgState(f);
    check(dgClean(resetState) && resetState.fill.inView, 'and fits the graph again, with no overlap and no line under a card', { problems: dgProblems(resetState), fill: resetState.fill });
    await look('dep-graph-reset', { expect: 'The graph after Reset layout: the cards back in the automatic layout around the window\'s two conversations, the whole graph fitted to the view, no line under a card.' },
      page.locator('#workbench\\.parts\\.editor'));
    await call('for (const g of vscode.window.tabGroups.all) for (const t of g.tabs) if (t.label === arg) await vscode.window.tabGroups.close(t); return true;', DG_TAB);
    await exec('agentTower.openDependencyGraph');
    await frontIs(DG_TAB);
    f = await dgFrame();
    const again = await until(async () => { const c = await centres(f); return [CSV, REVIEW, FLAKY].every((k) => c[k]) && c; }, 10000, 300);
    /* The automatic layout follows the view's shape, which may differ a little after a reopen; the dropped places must
       not come back. */
    check(!!again && [CSV, REVIEW, FLAKY].every((k) => !same(again[k], kept[k], 8)),
      'opened again after Reset, no card is back where it was dropped: the dropped places are forgotten', again && [CSV, REVIEW, FLAKY].map((k) => [kept[k], again[k]]));
    await setting('agentTower.webviewRequestLimit', undefined);
  })(); },
};
