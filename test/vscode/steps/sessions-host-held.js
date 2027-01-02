// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

/* Conversations Agent Tower's background process holds with no tab open and nothing running in them, in a window that
   runs its conversations there (src/session-list.js rowView `held`): a Codex, a Claude Code and an OpenCode one, each
   `live` with its place marked `background`. Each row ends in the server-process codicon named for the background process, is
   neither dimmed nor striped as open somewhere else, and its hover box says it is open there with no tab, when it stops
   and what starts it again. A Claude Code conversation held there that runs a turn, the one open in another window and
   the one open in a tab here have no such icon. Looked at in a dark and a light theme, with the hover box up. The rows
   are as they were at the end. */
module.exports = {
  order: 775,
  window: 'main',
  needs: ['sessions-rows'],
  run: (context) => { with (context) return (async () => { 'use strict';
    needs('sessions-rows');
    const BG = 'the Agent Tower background process';
    const WHERE = 'Open in the Agent Tower background process, no tab open';
    const STOPS = (m) => `Stops once no window has shown it for ${m} minutes with nothing to do; a message from another conversation or a scheduled task starts it again`;
    const bg = (running) => ({ kind: 'other', label: BG, detail: [], running, background: true });
    const held = (c) => Object.assign({}, c, { live: true, elsewhere: [bg(c.activity === 'working')] });
    otherWindow(['sl-other']);
    await patch('sl-month', { live: true, elsewhere: [bg(false)] });
    await src('return src.setOther(arg[0], arg[1]);', ['claude-code', slClaude(slAt).map(held)]);
    await src('return src.setOther(arg[0], arg[1]);', ['opencode', slOpenCode(slAt).map((c) => (c.sessionId === 'oc-1' ? held(c) : c))]);
    try {
      await showSessions('agentTower.sessions');
      await exec('notifications.clearAll');
      await slAway();
      const HELD = [SLT.month, SLT.ccStop, SLT.oc];
      const read = () => sl.evaluate((titles) => {
        const gears = (window.agentTowerSessionRow && window.agentTowerSessionRow.ICONS['server-process']) || ['(none)'];
        const rows = [...document.querySelectorAll('.sl-section[data-key="ungrouped"] .sl-row')];
        return Object.fromEntries(titles.map((t) => {
          const r = rows.find((x) => x.querySelector('.sl-title').textContent === t);
          const a = r && r.querySelector('.sl-away');
          const svg = a && a.querySelector('svg');
          return [t, r ? { away: r.dataset.away, stripe: r.dataset.stripe, dim: r.classList.contains('sl-elsewhere'), shown: !!a && !a.classList.contains('sl-hidden') && !!svg,
            tip: a ? a.title : '', drawing: !!svg && JSON.stringify([...svg.querySelectorAll('path')].map((x) => x.getAttribute('d'))) === JSON.stringify(gears) } : null];
        }));
      }, [...HELD, SLT.cc, SLT.other, SLT.run]);
      const drawn = await until(async () => { const d = await read().catch(() => null); return d && HELD.every((t) => d[t] && d[t].away === 'background') ? d : null; }, 15000, 250)
        || await read().catch(() => null);
      check(!!drawn && HELD.every((t) => drawn[t] && drawn[t].shown && drawn[t].drawing && drawn[t].tip === `Open in ${BG}` && !drawn[t].dim && drawn[t].stripe !== 'elsewhere'),
        'a Codex, a Claude Code and an OpenCode conversation the background process holds with no tab end in the server-process codicon\'s drawing named for that process, not dimmed nor striped as open somewhere else', drawn);
      check(!!drawn && !!drawn[SLT.cc] && drawn[SLT.cc].away === '' && !!drawn[SLT.other] && drawn[SLT.other].away === 'window' && !!drawn[SLT.run] && drawn[SLT.run].away === '',
        'one held there that runs a turn and the one open in a tab here have no icon at their end, and the one open in another window keeps the window icon', drawn);
      const section = async () => {
        const b = await sl.locator('.sl-section[data-key="ungrouped"]').boundingBox().catch(() => null);
        const side = await sidebarBox().boundingBox().catch(() => null);
        return b && side ? { x: b.x, y: b.y, width: b.width, height: Math.min(b.height, side.y + side.height - b.y) } : sidebarBox();
      };
      const rowsSaid = `Quiet for a month (Codex), Claude Code, stopped and An OpenCode conversation each end in a small solid icon of a window with two gears just before their time, their titles not dimmed and no stripe at their start. Open in another window has the hollow blue stripe, a dimmed title and a window icon at its end; Fix the sessions page filter, open here, has the solid blue stripe; A Claude Code conversation, whose turn runs, has a green dot and no icon at its end.`;
      await look('sessions-host-held', { expect: `A close view of the UNGROUPED band and its rows in a dark theme. ${rowsSaid} Nothing covers the rows and no row is cut.` }, await section());
      /* Its hover box says where it is and when it stops: Claude Code's after its program's 5 minutes, the others' after
         the background process's 30. */
      const hoverOf = async (title) => {
        await slRowLoc(title, 'ungrouped').hover();
        const t = await until(async () => { const x = await slHover(); return x && x.split('\n').includes(WHERE) ? x : null; }, 5000, 200);
        return t || await slHover();
      };
      const cc = await hoverOf(SLT.ccStop);
      check(!!cc && cc.split('\n').includes(WHERE) && cc.split('\n').includes(STOPS(5)),
        'the hover box of the Claude Code one says it is open in the background process with no tab, stops 5 minutes after no window has shown it, and what starts it again', cc);
      await look('sessions-host-held-hover', { pointer: true, expect: `A hover box next to the row Claude Code, stopped, under it or above it, with the row's details; among its lines, ${WHERE} and on the next line ${STOPS(5)}, each line whole, none cut at the box's edge.` }, await sidebarBox());
      await page.mouse.move(5, 5);
      await sleep(300);
      const cx = await hoverOf(SLT.month);
      check(!!cx && cx.split('\n').includes(WHERE) && cx.split('\n').includes(STOPS(30)), 'the Codex one\'s says it stops after the background process\'s 30 minutes', cx);
      await page.mouse.move(5, 5);
      await sleep(300);
      await slAway();
      await slTheme(THEMES.light);
      const light = await read().catch(() => null);
      check(!!light && HELD.every((t) => light[t] && light[t].shown && light[t].drawing), 'in a light theme the three keep the icon', light);
      await look('sessions-host-held-light', { expect: `The same close view in a light theme. ${rowsSaid} The gears icons are dark on the light list and easy to see.` }, await section());
      await slTheme(THEMES.dark);
    } finally {
      await patch('sl-month', { live: false, elsewhere: [] });
      await src('return src.setOther(arg[0], arg[1]);', ['claude-code', slClaude(slAt)]);
      await src('return src.setOther(arg[0], arg[1]);', ['opencode', slOpenCode(slAt)]);
      await exec('notifications.clearAll').catch(() => {});
    }
  })(); },
};
