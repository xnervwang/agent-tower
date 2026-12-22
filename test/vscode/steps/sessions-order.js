// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

/* Ungrouped puts the open conversations first, by 15-minute slot of their last message with each slot keeping its
   order, and the closed ones after them by last message; no row moves while the pointer is on the sections or the
   arrow keys are on a row. */
module.exports = {
  order: 620,
  window: 'main',
  needs: ['sessions-rows'],
  run: (context) => { with (context) return (async () => { 'use strict';
    needs('sessions-rows');
    otherWindow(['sl-other']);
    await showSessions('agentTower.sessions');
    await slAway();
    const FRESH = 'A conversation started just now';
    const CLOSED = [SLT.cc, SLT.bg, SLT.oc, SLT.perm, SLT.ask, SLT.askrun, SLT.unread, SLT.quiet, SLT.ccStop, SLT.weeks, SLT.month];
    const isOpen = (r) => r.stripe === 'here' || r.stripe === 'elsewhere';
    const ungrouped = async () => (await slRows()).filter((r) => r.section === 'ungrouped');
    const order = async () => (await ungrouped()).map((r) => r.title);
    /* Titles of the Codex rows open in another window, whose times the test sets, in the layer under the row open here;
       OpenCode in a terminal is in that layer too, but belongs to another agent. */
    const mine = async () => (await ungrouped()).filter((r) => r.stripe === 'elsewhere' && r.title !== SLT.ocTerm).map((r) => r.title);
    const closedOnes = async () => (await ungrouped()).filter((r) => !isOpen(r)).map((r) => r.title);
    const timeOf = (title) => sl.evaluate((t) => { const r = [...document.querySelectorAll('.sl-section[data-key="ungrouped"] .sl-row')].find((x) => x.querySelector('.sl-title').textContent === t);
      return r ? r.querySelector('.sl-time').textContent : null; }, title);
    /* Sets a Codex conversation's time and waits until the row shows it, then a moment more for the order. */
    const setTime = async (id, title, at) => {
      const was = await timeOf(title);
      await patch(id, { lastActiveAt: at });
      const seen = await until(async () => (await timeOf(title)) !== was, 10000, 300);
      await sleep(500);
      return !!seen;
    };
    const first = await ungrouped();
    check(sameList(first.map((r) => r.title), [SLT.run, SLT.ocTerm, SLT.other, ...CLOSED]) && first.slice(0, 3).every(isOpen) && !first.slice(3).some(isOpen),
      'the step starts from the order sessions-rows found', first.map((r) => [r.title, r.stripe, r.dot]));

    /* Two of the list's 15-minute slots on this machine's clock, the newer one starting at least half an hour before now.
       The slots are tried on two rows open in another window, Quiet for a month as well as Open in another window, so
       that both are in the same layer, under Fix the sessions page filter, which is open here. */
    const slotOf = (ms) => { const d = new Date(ms); return ms - ((d.getMinutes() % 15) * 60e3 + d.getSeconds() * 1e3 + d.getMilliseconds()); };
    const newer = slotOf(Date.now()) - 30 * 60e3, older = newer - 15 * 60e3;
    const away = ['sl-other', 'sl-month'];
    otherWindow(away);
    await patch('sl-month', {});
    const opened = await until(async () => { const m = await mine(); return m.includes(SLT.month) && m; }, 10000, 300);
    await sleep(500);
    otherWindow(away);
    const moved = !!opened && await setTime('sl-other', SLT.other, older + 120e3) && await setTime('sl-month', SLT.month, older + 180e3);
    check(moved && sameList(await mine(), [SLT.month, SLT.other]) && (await order())[0] === SLT.run,
      'set up: both rows open in another window, in one slot, Quiet for a month first as it moved up into it from an older one; the row open here stays above them', await order());
    otherWindow(away);
    await setTime('sl-other', SLT.other, older + 360e3);
    check(sameList(await mine(), [SLT.month, SLT.other]), 'a newer message in the same slot moves no row', await order());
    otherWindow(away);
    await setTime('sl-other', SLT.other, newer + 300e3);
    otherWindow(away);
    await setTime('sl-month', SLT.month, newer + 120e3);
    check(sameList(await mine(), [SLT.month, SLT.other]),
      'a row whose new message falls in a newer slot goes first in that slot', await order());
    /* As when Quiet for a month is closed in the other window. */
    otherWindow(['sl-other']);
    await setTime('sl-month', SLT.month, newer + 540e3);
    const down = await until(async () => { const c = await closedOnes(); return c.includes(SLT.month) && c; }, 10000, 300);
    const below = await closedOnes();
    check(!!down && sameList(await mine(), [SLT.other]) && below.indexOf(SLT.month) === below.indexOf(SLT.quiet) + 1 && below.indexOf(SLT.ccStop) === below.indexOf(SLT.month) + 1,
      'closed in the other window, Quiet for a month moves down among the closed rows to the place of its last message, under Nothing going on and above Claude Code, stopped', await order());
    otherWindow(away);
    await patch('sl-month', {});
    const back = await until(async () => { const m = await mine(); return m.includes(SLT.month) && m; }, 10000, 300);
    await sleep(500);
    check(!!back && sameList(await mine(), [SLT.other, SLT.month]),
      'opened again, Quiet for a month goes last in its slot, under Open in another window, though its message is the newer one', await order());
    await slAway();
    await look('sessions-order-slots', { expect: 'The first four rows of UNGROUPED have a stripe at their start, in this order: Fix the sessions page filter, OpenCode in a terminal, Open in another window, Quiet for a month. Fix the sessions page filter has a solid blue stripe and a blue tint; the other three have an outlined stripe and are dimmed. The last two say between about 20 and 45 minutes, Quiet for a month a few minutes less than Open in another window (such as 26m and 30m). The rows without a stripe follow, from A Claude Code conversation down.' },
      sidebarBox());
    otherWindow(['sl-other']);
    await setTime('sl-month', SLT.month, slAt - 30 * DAY);
    await setTime('sl-other', SLT.other, slAt - 420e3);
    const firstThree = (await order()).slice(0, 3);
    check(sameList(await closedOnes(), CLOSED) && firstThree[0] === SLT.run && sameList(firstThree.slice(1).sort(), [SLT.ocTerm, SLT.other].sort()),
      'with the times put back, the closed rows are as they were, and Fix the sessions page filter is first, then the two rows open elsewhere', await order());

    const held = await order();
    await slRowLoc(SLT.quiet).hover();
    await patch('sl-weeks', { lastActiveAt: Date.now() });
    const seen = await until(async () => (await timeOf(SLT.weeks)) === 'now', 10000, 300);
    await sleep(500);
    const still = await order();
    check(!!seen && sameList(still, held), 'while the pointer rests on a row, a row with a new message keeps its place', { held, still });
    await src('src.set(src.conversations().concat([arg])); return true;', conv('sl-fresh', FRESH, 'idle', 'stopped', false, { running: false, lastActiveAt: Date.now() }));
    const fresh = await slWait((r) => slFind(r, FRESH, 'ungrouped'));
    const withNew = fresh && fresh.filter((r) => r.section === 'ungrouped').map((r) => r.title);
    const newClosed = fresh && fresh.filter((r) => r.section === 'ungrouped' && !isOpen(r)).map((r) => r.title);
    check(!!withNew && newClosed[0] === FRESH && sameList(withNew.filter((t) => t !== FRESH), held),
      'a new conversation still shows up first among the closed rows, and the rest keep their places', withNew);
    /* The new row pushed the rows under it down, out from under the pointer. */
    await slRowLoc(SLT.quiet).hover();
    await sleep(300);
    await look('sessions-order-held', { pointer: true, expect: 'The list, scrolled to show Nothing going on, the row under the pointer: it is highlighted, with its buttons in place of its time (a hover box may show beside it). Near the end of UNGROUPED, Quiet for three weeks shows the time now at its right, yet it is still in its old place under Claude Code, stopped, rather than at the top of the rows without a stripe. The first rows of UNGROUPED may be scrolled out of view.' },
      sidebarBox());
    /* A conversation that opens in another window, or closes there, while the rows are held moves at once to the rows
       open elsewhere or to the rest: held, it would stand among rows of another layer. The other rows stay where they
       are held, Quiet for three weeks among them, whose new message would put it at the top of the rows without a
       stripe. */
    const others = (u) => u.map((r) => r.title).filter((t) => t !== SLT.perm);
    const heldOthers = (withNew || []).filter((t) => t !== SLT.perm);
    await slRowLoc(SLT.quiet).hover();
    otherWindow(['sl-other', 'sl-perm']);
    await patch('sl-perm', {});
    const openedHeld = await until(async () => { const u = await ungrouped(); const i = u.findIndex((r) => r.title === SLT.perm);
      return i >= 0 && isOpen(u[i]) && u.slice(0, i).every(isOpen) ? u : null; }, 10000, 300);
    check(!!openedHeld, 'while the pointer rests on a row, a conversation that opens in another window moves up among the rows open somewhere at once',
      (openedHeld || await ungrouped()).map((r) => [r.title, r.stripe]));
    check(!!openedHeld && sameList(others(openedHeld), heldOthers), 'and the other rows stay in their held places',
      { held: heldOthers, now: others(openedHeld || await ungrouped()) });
    otherWindow(['sl-other']);
    await patch('sl-perm', {});
    const shutHeld = await until(async () => { const u = await ungrouped(); const i = u.findIndex((r) => r.title === SLT.perm);
      return i >= 0 && !isOpen(u[i]) && !u.slice(i).some(isOpen) ? u : null; }, 10000, 300);
    check(!!shutHeld, 'and closed there again, it moves back down among the closed rows at once, the pointer still on the list',
      (shutHeld || await ungrouped()).map((r) => [r.title, r.stripe]));
    check(!!shutHeld && sameList(others(shutHeld), heldOthers), 'and the other rows stay in their held places',
      { held: heldOthers, now: others(shutHeld || await ungrouped()) });
    await slAway();
    const after = await until(async () => { const c = await closedOnes(); return c[0] === FRESH && c[1] === SLT.weeks && c; }, 5000, 200);
    check(!!after, 'once the pointer moves off the sections, to the blank strip above the New bar, the closed rows take the order of their last messages', after || await order());
    await look('sessions-order-after', { expect: 'The list with the pointer gone from the rows. The first three rows of UNGROUPED are the conversations open somewhere, each with a stripe at its start: Fix the sessions page filter, then OpenCode in a terminal and Open in another window in either order. Below them, the first rows without a stripe are A conversation started just now and then Quiet for three weeks, which says now and has its feature-x badge and red · 2 processes; the running ones, with green dots, come further down by their last message.' },
      sidebarBox());

    await slAway();
    await sl.locator('.sl-root').focus();
    await page.keyboard.press('ArrowDown');
    const keyed = await order();
    await patch('sl-perm', { lastActiveAt: Date.now() });
    const seen2 = await until(async () => (await timeOf(SLT.perm)) === 'now', 10000, 300);
    await sleep(500);
    check(!!seen2 && sameList(await order(), keyed), 'the rows also stay put while the arrow keys are on a row', await order());
    await page.keyboard.press('Escape');
    const let2 = await until(async () => { const c = await closedOnes(); return c[0] === SLT.perm && c; }, 5000, 200);
    check(!!let2, 'and after Esc takes the highlight off that row, they take the new order', let2 || await order());

    await slAway();
    const pin = async (title, label) => { await page.mouse.move(5, 5); await slRowLoc(title).click({ button: 'right' }); await slMenu(); await slItem(label).click(); };
    const unpinned = await order();
    await pin(SLT.quiet, 'Pin');
    await slWait((r) => (slFind(r, SLT.quiet, 'ungrouped') || {}).pinned);
    await pin(SLT.other, 'Pin');
    const pinned = await slWait((r) => (slFind(r, SLT.other, 'ungrouped') || {}).pinned && r);
    await slAway();
    await sleep(500);
    check(!!pinned && sameList(await order(), unpinned), 'pinning an open row or a closed one moves neither', { unpinned, now: await order() });
    await pin(SLT.quiet, 'Unpin');
    await pin(SLT.other, 'Unpin');
    await slWait((r) => !(slFind(r, SLT.quiet, 'ungrouped') || {}).pinned && !(slFind(r, SLT.other, 'ungrouped') || {}).pinned);

    await src('src.set(src.conversations().filter((c) => c.sessionId !== arg)); return true;', 'sl-fresh');
    await patch('sl-weeks', { lastActiveAt: slAt - 21 * DAY });
    await patch('sl-perm', { lastActiveAt: slAt - 180e3 });
    await slAway();
    check(!!await slWait((r) => !slFind(r, FRESH) && sameList(r.filter((x) => x.section === 'ungrouped' && !isOpen(x)).map((x) => x.title), CLOSED)),
      'at the end of the step the closed rows are back in the order it started with', await order());
  })(); },
};
