// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

/* A Claude Code conversation that only Agent Tower's background process still has, as in a window where
   agentTower.chat.runInBackground is off: its place is marked `background` (chat/src/host/engine-source.js does so
   for Agent Tower's own chat pages). The row is drawn as open somewhere else, ends in the server-process codicon named
   for the background process, filled and whole, has the usual hand over it, and clicking it asks its agent to open it
   here. */
module.exports = {
  order: 770,
  window: 'main',
  needs: ['sessions-rows'],
  run: (context) => { with (context) return (async () => { 'use strict';
    needs('sessions-rows');
    const BG = 'the Agent Tower background process';
    const HELD = 'Held by the background process';
    const held = conv('cc-bg', HELD, 'idle', 'stopped', false, { running: false, lastActiveAt: Date.now() - 30e3,
      elsewhere: [{ kind: 'other', label: BG, detail: ['pid 4194305, running for 2m'], running: false, background: true }] });
    /* And one Claude Code's own panel in this window has open, as Claude Code's engine names that place: drawn open
       somewhere else, its icon at the end naming the panel and the usual pointer over it, since a click brings that
       panel's tab to the front. */
    const PANEL = "Claude Code's panel in this window";
    const IN_PANEL = 'Open in the official panel';
    const inPanel = conv('cc-panel', IN_PANEL, 'idle', 'stopped', false, { running: false, lastActiveAt: Date.now() - 40e3,
      elsewhere: [{ kind: 'other', label: PANEL, detail: [], running: false, official: 'claude', thisWindow: true, pid: 4194306 }] });
    /* And one with no title of its own: the list draws it as (untitled). */
    const nameless = conv('cc-nameless', '', 'idle', 'stopped', false, { running: false, lastActiveAt: Date.now() - 50e3 });
    await src('return src.setOther(arg[0], arg[1]);', ['claude-code', [...slClaude(slAt), held, inPanel, nameless]]);
    try {
      await showSessions('agentTower.sessions');
      await exec('notifications.clearAll');
      await slAway();
      const rows = await slWait((r) => !!slFind(r, HELD, 'ungrouped'));
      const row = rows && slFind(rows, HELD, 'ungrouped');
      check(!!row && row.stripe === 'elsewhere' && row.dim, 'a conversation only the background process still has is drawn as open somewhere else: the outlined stripe, dimmed',
        row || await slRows().catch(() => null));
      /* The icon at a row's end: its place, whether it shows, its hover, the pointer, whether its paths are the drawing
         named `want` (session-row.js ICONS), how it is painted, and whether it sits whole inside the row, clear of the
         time after it. */
      const endOf = (t, want) => sl.evaluate(([title, name]) => {
        const r = [...document.querySelectorAll('.sl-section[data-key="ungrouped"] .sl-row')].find((x) => x.querySelector('.sl-title').textContent === title);
        const a = r && r.querySelector('.sl-away');
        const svg = a && a.querySelector('svg');
        const drawing = (window.agentTowerSessionRow && window.agentTowerSessionRow.ICONS[name]) || ['(none)'];
        const box = svg ? svg.getBoundingClientRect() : null, row = r ? r.getBoundingClientRect() : null;
        const time = r && r.querySelector('.sl-time');
        const tb = time ? time.getBoundingClientRect() : null;
        const path = svg && svg.querySelector('path');
        return r ? { away: r.dataset.away, shown: !!a && !a.classList.contains('sl-hidden') && !!svg, tip: a ? a.title : '', cursor: getComputedStyle(r).cursor,
          drawing: !!svg && JSON.stringify([...svg.querySelectorAll('path')].map((x) => x.getAttribute('d'))) === JSON.stringify(drawing),
          fill: path ? getComputedStyle(path).fill : '', stroke: path ? getComputedStyle(path).stroke : '',
          size: box ? [Math.round(box.width), Math.round(box.height)] : null,
          inside: !!box && box.left >= row.left - 0.5 && box.right <= row.right + 0.5 && box.top >= row.top - 0.5 && box.bottom <= row.bottom + 0.5,
          clear: !!box && (!tb || tb.width === 0 || box.right <= tb.left + 0.5) } : null;
      }, [t, want]);
      /* Not rough: a solid shape in the text's colour rather than its outline stroked twice, whole in the row and clear of
         the time. */
      const neat = (d) => !!d && d.shown && d.stroke === 'none' && d.fill !== 'none' && !!d.size && d.size[0] === 14 && d.size[1] === 14 && d.inside && d.clear;
      const drawn = await endOf(HELD, 'server-process');
      check(!!drawn && drawn.away === 'background' && drawn.shown && drawn.drawing && drawn.tip === `Open in ${BG}` && drawn.cursor === 'pointer',
        'its row ends in the server-process codicon\'s drawing, named Open in the Agent Tower background process, and the pointer over it is the usual hand, not the not-allowed one', drawn);
      check(neat(drawn), 'that icon is a filled shape 14px square, whole in the row and clear of the time', drawn);
      const panelRow = slFind(await slWait((r) => !!slFind(r, IN_PANEL, 'ungrouped')), IN_PANEL, 'ungrouped');
      const panelEnd = await endOf(IN_PANEL, 'extensions');
      check(!!panelRow && panelRow.stripe === 'elsewhere' && panelRow.dim && !!panelEnd && panelEnd.away === 'panel' && panelEnd.shown && panelEnd.tip === `Open in ${PANEL}`
        && panelEnd.cursor === 'pointer' && panelEnd.drawing,
      'a conversation Claude Code\'s own panel in this window has open is drawn open somewhere else, its icon at the end the extensions codicon\'s drawing named for that panel, not a terminal, with the usual pointer over it',
      { row: panelRow, end: panelEnd });
      check(neat(panelEnd), 'that icon is a filled shape 14px square, whole in the row and clear of the time', panelEnd);
      const untitled = await slWait((r) => r.some((x) => x.section === 'ungrouped' && x.title === '(untitled)'));
      check(!!untitled, 'a conversation with no title of its own is drawn as (untitled)', untitled ? untitled.filter((x) => x.title === '(untitled)') : await slRows().catch(() => null));
      const at = await slRowLoc(HELD, 'ungrouped').boundingBox().catch(() => null);
      await look('sessions-background-held', { expect: `A close view of a few rows of the session list in a dark theme, ${HELD} in the middle. Its row has the Claude Code logo faded to a dull orange, as on the other rows open somewhere else, a hollow stripe outlined in blue at its start and a dimmed title, like a row open in another program, and just before its time at the right a small solid icon of a window with two gears over its lower left corner, in the text's colour, not an outline drawn twice. No row is hovered, and nothing covers the row.` },
        at ? { x: at.x, y: Math.max(0, at.y - 2 * at.height), width: at.width, height: at.height * 5 } : sidebarBox());
      const before = (await calls('claude-code')).length;
      await slRowLoc(HELD, 'ungrouped').click();
      const asked = await until(async () => (await calls('claude-code')).slice(before).find((x) => x[0] === 'open' && x[1][0] === 'cc-bg') || null, 10000, 250);
      const told = await toastWith('first, so that two programs do not write the same conversation', 2000);
      check(!!asked && !!asked[2] && asked[2].where === 'tab' && !told,
        'clicking it asks Claude Code to open it here in a tab, and no notice says to close it there first', { asked, told });
    } finally {
      await src('return src.setOther(arg[0], arg[1]);', ['claude-code', slClaude(slAt)]);
      await exec('notifications.clearAll').catch(() => {});
    }
  })(); },
};
