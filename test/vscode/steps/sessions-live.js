// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

/* A conversation its agent still runs with no tab open (a Session's `live`), as the conversation host keeps one whose
   tab closed during a turn: not in Recently closed, placed among the open rows, no stripe drawn, the dot of its turn,
   and its tab opens here again from its row. It ends as it began, open in a tab and in front. */
module.exports = {
  order: 760,
  window: 'main',
  needs: ['sessions-rows'],
  run: (context) => { with (context) return (async () => { 'use strict';
    needs('sessions-rows');
    await openConv('sl-quiet');
    await frontIs(SLT.quiet);
    await patch('sl-quiet', { live: true, state: 'working', activity: 'working', running: true });
    await src('return src.close(arg);', 'sl-quiet');
    await showSessions('agentTower.sessions');
    await slAway();
    const rows = await slWait((r) => (slFind(r, SLT.quiet, 'ungrouped') || {}).stripe === 'live' && !slFind(r, SLT.quiet, 'closed'));
    const mine = rows && slFind(rows, SLT.quiet, 'ungrouped');
    check(!!mine && mine.dot === 'green' && !mine.dim, 'a conversation its agent still runs is not in Recently closed once its tab closes: its row is placed as one running with no tab open, with the green dot of its turn, and is not dimmed',
      rows ? rows.filter((r) => r.title === SLT.quiet) : await slRows().catch(() => null));
    /* Its stripe as drawn: none, no fill and no outline, in the place a stripe takes, so that its title lines up with
       the other rows'; the stripe of a row open here, drawn beside it, for comparison. */
    const stripes = async () => sl.evaluate((t) => {
      const rows = [...document.querySelectorAll('.sl-section[data-key="ungrouped"] .sl-row')];
      const read = (row) => {
        const s = row && row.querySelector('.sl-stripe');
        if (!s) return null;
        const g = getComputedStyle(s), r = s.getBoundingClientRect();
        return { cls: s.className, fill: g.backgroundColor, border: parseFloat(g.borderTopWidth), width: r.width, title: s.title, titleLeft: Math.round(row.querySelector('.sl-title').getBoundingClientRect().left) };
      };
      return { mine: read(rows.find((r) => r.querySelector('.sl-title').textContent === t)), here: read(rows.find((r) => r.dataset.stripe === 'here')) };
    }, SLT.quiet);
    const judge = (which, c) => {
      const fill = c.mine && rgbaOf(c.mine.fill);
      check(!!c.mine && c.mine.cls === 'sl-stripe s-none' && (!fill || fill[3] === 0) && c.mine.border === 0 && c.mine.title === ''
        && (!c.here || (c.here.width === c.mine.width && c.here.titleLeft === c.mine.titleLeft)),
      `${which}: it has no stripe, neither filled nor outlined, and no stripe's hover; its title lines up with a row open here`, c);
    };
    const c = await stripes();
    judge('dark', c);
    const box = async () => {
      const h = await sl.locator('.sl-section[data-key="ungrouped"] > .sl-head').boundingBox().catch(() => null);
      return h ? { x: h.x, y: h.y - 4, width: h.width, height: h.height + 8 * 29 + 8 } : sidebarBox();
    };
    const none = 'no stripe at its start, neither a filled bar nor an outline, its icon in line with the other rows\' icons';
    await look('sessions-live', { expect: `A close view of the UNGROUPED band and the rows under it, in a dark theme. ${SLT.quiet} is among the first rows, its title not dimmed, with a green dot on its icon and ${none}, while a conversation open in this window, where one is in view, has a solid deep blue stripe at its start. Rows open in another window or a terminal have a blue outline for a stripe.` },
      await box());
    await slTheme(THEMES.light);
    judge('light', await stripes());
    await look('sessions-live-light', { expect: `The same close view in a light theme: ${SLT.quiet} has ${none}; a conversation open in this window, where one is in view, has a solid deep blue stripe.` },
      await box());
    await slTheme(THEMES.hcDark);
    judge('high contrast', await stripes());
    await look('sessions-live-hc', { expect: `The same close view in a high contrast theme, on black: ${SLT.quiet} has ${none}; a conversation open in this window, where one is in view, has a bright blue stripe.` },
      await box());
    await slTheme(THEMES.hcLight);
    judge('high contrast light', await stripes());
    await look('sessions-live-hc-light', { expect: `The same close view in a high contrast light theme, on white: ${SLT.quiet} has ${none}; a conversation open in this window, where one is in view, has a dark blue stripe.` },
      await box());
    await slTheme(THEMES.dark);
    /* Pinned while it runs with no tab open, its row keeps its place and has the pin at its end as well. */
    await slAct(SLT.quiet, 'pin', 'ungrouped');
    const pinnedLive = await slWait((r) => { const x = slFind(r, SLT.quiet, 'ungrouped'); return !!x && x.stripe === 'live' && x.pinned && !slFind(r, SLT.quiet, 'closed'); });
    check(!!pinnedLive, 'pinned while its agent runs it with no tab open, its row keeps its place and has the purple pin, still out of Recently closed',
      pinnedLive ? pinnedLive.filter((r) => r.title === SLT.quiet) : await slRows().catch(() => null));
    await slAct(SLT.quiet, 'unpin', 'ungrouped');
    /* Once the agent keeps it idle, it counts as closed from when its tab closed: in Recently closed, its own row placed
       as closed here lately, still with no stripe. */
    await patch('sl-quiet', { live: true, state: 'idle', activity: 'stopped', running: false });
    const idle = await slWait((r) => !!slFind(r, SLT.quiet, 'closed') && (slFind(r, SLT.quiet, 'ungrouped') || {}).stripe === 'closed');
    check(!!idle, 'once its agent keeps it idle, it is in Recently closed and its own row is placed as one closed here lately',
      idle ? idle.filter((r) => r.title === SLT.quiet) : await slRows().catch(() => null));
    const before = (await calls('codex')).length;
    await slRowLoc(SLT.quiet).click();
    const front = await frontIs(SLT.quiet);
    const asked = (await calls('codex')).slice(before);
    check(!!front && asked.some((x) => x[0] === 'open' && x[1][0] === 'sl-quiet' && x[2] && x[2].where === 'tab'),
      'clicking its row opens its tab in this window again', asked);
    await patch('sl-quiet', { live: false, state: 'idle', activity: 'stopped', running: false });
    check(!!await slWait((r) => (slFind(r, SLT.quiet, 'ungrouped') || {}).stripe === 'here'), 'and it is open here again');
  })(); },
};
