// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

/* A Claude Code conversation that only Agent Tower's background process still has, as in a window where
   agentTower.chat.runInBackground is off: its place is marked `background` (chat/src/host/engine-source.js does so
   for Agent Tower's own chat pages). The row is drawn as open somewhere else, ends in the terminal drawing named for
   the background process, has the usual hand over it, and clicking it asks its agent to open it here. */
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
      const drawn = await sl.evaluate((t) => {
        const r = [...document.querySelectorAll('.sl-section[data-key="ungrouped"] .sl-row')].find((x) => x.querySelector('.sl-title').textContent === t);
        const a = r && r.querySelector('.sl-away');
        const svg = a && a.querySelector('svg');
        const terminal = (window.agentTowerSessionRow && window.agentTowerSessionRow.ICONS.terminal) || [];
        return r ? { away: r.dataset.away, shown: !!a && !a.classList.contains('sl-hidden') && !!svg, tip: a ? a.title : '', cursor: getComputedStyle(r).cursor,
          drawing: !!svg && JSON.stringify([...svg.querySelectorAll('path')].map((x) => x.getAttribute('d'))) === JSON.stringify(terminal) } : null;
      }, HELD);
      check(!!drawn && drawn.away === 'background' && drawn.shown && drawn.drawing && drawn.tip === `Open in ${BG}` && drawn.cursor === 'pointer',
        'its row ends in the terminal drawing, named Open in the Agent Tower background process, and the pointer over it is the usual hand, not the not-allowed one', drawn);
      const panelRow = slFind(await slWait((r) => !!slFind(r, IN_PANEL, 'ungrouped')), IN_PANEL, 'ungrouped');
      const panelEnd = await sl.evaluate((t) => {
        const r = [...document.querySelectorAll('.sl-section[data-key="ungrouped"] .sl-row')].find((x) => x.querySelector('.sl-title').textContent === t);
        const a = r && r.querySelector('.sl-away');
        return r ? { away: r.dataset.away, shown: !!a && !a.classList.contains('sl-hidden') && !!a.querySelector('svg'), tip: a ? a.title : '', cursor: getComputedStyle(r).cursor } : null;
      }, IN_PANEL);
      check(!!panelRow && panelRow.stripe === 'elsewhere' && panelRow.dim && !!panelEnd && panelEnd.away === 'panel' && panelEnd.shown && panelEnd.tip === `Open in ${PANEL}`
        && panelEnd.cursor === 'pointer',
      'a conversation Claude Code\'s own panel in this window has open is drawn open somewhere else, its icon at the end named for that panel, not for a terminal, with the usual pointer over it',
      { row: panelRow, end: panelEnd });
      const untitled = await slWait((r) => r.some((x) => x.section === 'ungrouped' && x.title === '(untitled)'));
      check(!!untitled, 'a conversation with no title of its own is drawn as (untitled)', untitled ? untitled.filter((x) => x.title === '(untitled)') : await slRows().catch(() => null));
      const at = await slRowLoc(HELD, 'ungrouped').boundingBox().catch(() => null);
      await look('sessions-background-held', { expect: `A close view of a few rows of the session list in a dark theme, ${HELD} in the middle. Its row has the Claude Code logo faded to a dull orange, as on the other rows open somewhere else, a hollow stripe outlined in blue at its start and a dimmed title, like a row open in another program, and just before its time at the right a small terminal icon (a box with a prompt and a line). No row is hovered, and nothing covers the row.` },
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
