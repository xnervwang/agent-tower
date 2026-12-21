// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

/* A conversation its agent still runs with no tab open (a Session's `live`), as the conversation host keeps one whose
   tab closed during a turn: not in Recently closed, a stripe of its own, a full-height outline in a blue halfway
   between the blue of an open row and the grey of a closed one, the dot of its turn, and its tab opens here again from
   its row. It ends as it began, open in a tab and in front. */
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
    check(!!mine && mine.dot === 'green' && !mine.dim, 'a conversation its agent still runs is not in Recently closed once its tab closes: its row has the stripe of one running with no tab open, the green dot of its turn, and is not dimmed',
      rows ? rows.filter((r) => r.title === SLT.quiet) : await slRows().catch(() => null));
    /* The stripes as drawn over the list: this row's, whose colour is its outline, and probes of the open, the
       elsewhere and the closed one, each in a box as tall as a row. */
    const colours = async () => sl.evaluate((t) => {
      const row = [...document.querySelectorAll('.sl-section[data-key="ungrouped"] .sl-row')].find((r) => r.querySelector('.sl-title').textContent === t);
      const stripe = row && row.querySelector('.sl-stripe');
      const cs = stripe && getComputedStyle(stripe);
      const probe = (cls) => {
        const box = document.createElement('div'), s = document.createElement('span');
        box.style.cssText = 'position: fixed; left: -100px; top: 0; display: flex; align-items: center; height: 28px';
        s.className = `sl-stripe ${cls}`; box.appendChild(s); document.body.appendChild(box);
        const r = s.getBoundingClientRect(), g = getComputedStyle(s);
        const c = { colour: g.backgroundColor, height: r.height, width: r.width, border: parseFloat(g.borderTopWidth) }; box.remove(); return c;
      };
      const r = stripe ? stripe.getBoundingClientRect() : null;
      return { live: cs && cs.borderTopColor, liveFill: cs && cs.backgroundColor, liveBorder: cs ? parseFloat(cs.borderTopWidth) : 0,
        liveHeight: r ? r.height : 0, liveWidth: r ? r.width : 0, liveBefore: stripe ? getComputedStyle(stripe, '::before').content : null,
        title: stripe && stripe.title, here: probe('s-here'), elsewhere: probe('s-elsewhere'), closed: probe('s-closed'), body: getComputedStyle(document.body).backgroundColor };
    }, SLT.quiet);
    const judge = (which, c) => {
      const body = rgbaOf(c.body);
      const over = (css) => { const x = rgbaOf(css); return x && body ? x.slice(0, 3).map((v, i) => v * x[3] + body[i] * (1 - x[3])) : null; };
      const [live, here, closed] = [over(c.live), over(c.here.colour), over(c.closed.colour)];
      const far = (a, b) => (a && b ? Math.round(Math.hypot(...a.map((v, i) => v - b[i]))) : 0);
      const said = { live: rgbOf(live), here: rgbOf(here), closed: rgbOf(closed), fromHere: far(live, here), fromClosed: far(live, closed), contrast: live && body ? contrast(live, body) : null,
        fill: c.liveFill, border: c.liveBorder, height: c.liveHeight, width: c.liveWidth, before: c.liveBefore,
        here: c.here, elsewhere: c.elsewhere, closedHeight: c.closed.height };
      check(!!live && far(live, here) >= 40 && far(live, closed) >= 40 && live[2] - live[0] >= 30 && said.contrast >= 2,
        `${which}: the stripe is bluer than the grey of a closed row and plainly apart from the solid blue of an open one, and stands out from the list`, said);
      const fill = rgbaOf(c.liveFill);
      check(c.here.height >= 14 && c.closed.height === c.here.height && c.liveHeight === c.here.height && c.liveWidth === c.here.width
        && (!fill || fill[3] === 0) && c.liveBorder === c.elsewhere.border && c.liveBorder > 0 && (c.liveBefore === 'none' || c.liveBefore === 'normal'),
        `${which}: its stripe is as tall and as wide as an open row's, hollow, with an outline as thick as a row open somewhere else`, said);
    };
    let c = await colours();
    check(c.title === 'Running in the background, no tab open', 'its stripe\'s hover says it runs in the background with no tab open', c.title);
    judge('dark', c);
    const box = async () => {
      const h = await sl.locator('.sl-section[data-key="ungrouped"] > .sl-head').boundingBox().catch(() => null);
      return h ? { x: h.x, y: h.y - 4, width: h.width, height: h.height + 8 * 29 + 8 } : sidebarBox();
    };
    const short = 'a hollow stripe, only an outline with nothing filled inside, as tall and as wide as the stripes of the other rows and in line with them';
    await look('sessions-live', { expect: `A close view of the UNGROUPED band and the rows under it, in a dark theme. ${SLT.quiet} is among the first rows, its title not dimmed, with a green dot on its logo and at its start ${short}, of a muted blue: plainly bluer than grey, and plainly duller than the deep blue stripe of a conversation open in this window where one is in view. It is outlined like the stripes of Open in another window and OpenCode in a terminal, in a paler, greyer blue than theirs, and not cut at its top or bottom.` },
      await box());
    await slTheme(THEMES.light);
    c = await colours();
    judge('light', c);
    await look('sessions-live-light', { expect: `The same close view in a light theme: ${SLT.quiet} has ${short}, of a muted mid blue, plainly visible on the light background, plainly lighter and greyer than the full-height deep blue stripe of a conversation open in this window where one is in view, and not grey.` },
      await box());
    await slTheme(THEMES.hcDark);
    c = await colours();
    judge('high contrast', c);
    await look('sessions-live-hc', { expect: `The same close view in a high contrast theme, on black: ${SLT.quiet} has ${short}, of a muted blue, plainly visible, and told at a glance from the full-height bright blue stripe of a conversation open in this window where one is in view, and from the full-height grey stripes of closed rows.` },
      await box());
    await slTheme(THEMES.hcLight);
    c = await colours();
    judge('high contrast light', c);
    await look('sessions-live-hc-light', { expect: `The same close view in a high contrast light theme, on white: ${SLT.quiet} has ${short}, of a muted blue, plainly visible, and told at a glance from the full-height dark blue stripe of a conversation open in this window where one is in view, and from the full-height grey stripes of closed rows.` },
      await box());
    await slTheme(THEMES.dark);
    /* Pinned while it runs with no tab open, its row keeps its stripe and has the pin at its end as well. */
    await slAct(SLT.quiet, 'pin', 'ungrouped');
    const pinnedLive = await slWait((r) => { const x = slFind(r, SLT.quiet, 'ungrouped'); return !!x && x.stripe === 'live' && x.pinned && !slFind(r, SLT.quiet, 'closed'); });
    check(!!pinnedLive, 'pinned while its agent runs it with no tab open, its row keeps its stripe and has the purple pin, still out of Recently closed',
      pinnedLive ? pinnedLive.filter((r) => r.title === SLT.quiet) : await slRows().catch(() => null));
    await slAct(SLT.quiet, 'unpin', 'ungrouped');
    /* Once the agent keeps it idle, it counts as closed from when its tab closed: in Recently closed, the grey stripe on
       its own row. */
    await patch('sl-quiet', { live: true, state: 'idle', activity: 'stopped', running: false });
    const idle = await slWait((r) => !!slFind(r, SLT.quiet, 'closed') && (slFind(r, SLT.quiet, 'ungrouped') || {}).stripe === 'closed');
    check(!!idle, 'once its agent keeps it idle, it is in Recently closed and its own row has the grey stripe of one closed here lately',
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
