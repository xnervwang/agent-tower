// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

/* Rows with several marks at once, at the side bar's narrowest, a middle and a wide width, in a dark and a light theme
   (src/page/session-row.js, session-row.css): one the background process holds with an alarm clock and a question of
   its plan waiting on the user; one open in another window, with a reply not read, waiting for a permission; one held
   there in a worktree with two processes; and one pinned, unread, held, with an alarm clock, a worktree and a question,
   whose title is long. The alarm clock comes from the background process's scheduled tasks, which this window's
   stand-in sources have none of, so the step uncovers the clock those two rows have. At each width and in each theme
   (test/vscode/lib/row-layout.js): no two parts of a row overlap and none reaches past the row's edge; a row that waits
   for you shows Needs input, or at the narrowest its short form; at a wide width every badge, count of waits, count of
   processes and icon a row has shows whole; at a middle width and the narrowest a title keeps about six letters while
   a badge after it or an icon at the row's end still shows, those giving way first, and one is left out or cut only
   when the blank before the row's end, the room kept for other rows' columns and what the title can give beyond its six
   letters are too little for it; every row that does not wait shows its time whole; a title is not cut short beside blank; each kind of icon at the rows' end stands in one column
   down the rows whose end shows the same thing; and at the narrowest the long title is cut short. The rows, the plans,
   the pin and the width are as they were at the end. */
module.exports = {
  order: 777,
  window: 'main',
  needs: ['sessions-rows'],
  run: (context) => { with (context) return (async () => { 'use strict';
    needs('sessions-rows');
    const RL = require(path.join(__dirname, 'lib', 'row-layout.js'));
    const BG = 'the Agent Tower background process';
    const bg = () => ({ kind: 'other', label: BG, detail: [], running: false, background: true });
    const at = Date.now();
    const L = { alarm: 'Held, alarm and a question', window: 'Another window, unread, waiting', tree: 'Worktree, two processes, held',
      all: 'Pinned, unread, held, alarm, worktree and a question, with a long title the narrow list cuts short' };
    const ALARMED = [L.alarm, L.all];
    const held = { running: false, live: true, elsewhere: [bg()] };
    /* Each started when it was last active, so that the list puts these new rows by last activity before the rows an
       earlier step left open somewhere else, whether or not a 15-minute slot has begun since (session-rules.js
       openOrder): with the stand-in's start an hour earlier they would go after those rows within one slot and before
       them across two, and the rows' order would hang on the clock. */
    const since = (ms) => ({ lastActiveAt: at - ms, createdAt: at - ms });
    const mine = [
      conv('lay-alarm', L.alarm, 'idle', 'stopped', false, Object.assign(since(70e3), { lastUserAt: at - HOUR }, held)),
      conv('lay-window', L.window, 'prompt', 'waiting', true, Object.assign(since(80e3), { waitingFor: { kind: 'permission', tool: 'Bash' } })),
      conv('lay-tree', L.tree, 'idle', 'stopped', false, Object.assign(since(90e3), { worktree: 'feature-x', processes: 2 }, held)),
      conv('lay-all', L.all, 'unread', 'stopped', true, Object.assign(since(100e3), { lastUserAt: at - HOUR, worktree: 'feature-x' }, held)),
    ];
    /* A question asked before the user last wrote: the yellow count of rows waiting on the user, and no Needs input. */
    const asked = { nodes: [{ title: 'Pick the release branch', state: 'waiting', waitingOn: 'user', question: 'Main or the hotfix branch?', since: iso(at - 2 * HOUR), opened: iso(at - 3 * HOUR) }] };
    const before = await src('return src.conversations();');
    const plans = ['lay-alarm', 'lay-all'];
    const widthNow = () => page.evaluate(() => Math.round(document.getElementById('workbench.parts.sidebar').getBoundingClientRect().width));
    const width0 = await widthNow();
    let pinned = false;
    try {
      for (const id of plans) writePlan(id, asked);
      await src('return src.set(arg);', [...before, ...mine]);
      otherWindow(['sl-other', 'lay-window']);
      await showSessions('agentTower.sessions');
      await exec('notifications.clearAll');
      await slAway();
      const all = Object.values(L);
      check(!!await slWait((r) => all.every((t) => !!slFind(r, t, 'ungrouped'))), 'the four rows are listed', await slRows().catch(() => null));
      await slAct(L.all, 'pin', 'ungrouped');
      pinned = !!await slWait((r) => (slFind(r, L.all, 'ungrouped') || {}).pinned);
      /* The stand-in sources give no alarm clock: the two rows' clocks are uncovered, as the row draws one, and the rows
         are fitted again, as the page does once it draws a row that changed (session-row.js fitRows). */
      const clocks = () => sl.evaluate((titles) => {
        let n = 0;
        for (const r of document.querySelectorAll('.sl-section[data-key="ungrouped"] .sl-row')) {
          const a = r.querySelector('.sl-alarm');
          if (a && titles.includes(r.querySelector('.sl-title').textContent)) { a.hidden = false; n++; }
        }
        const R = window.agentTowerSessionRow;
        if (R && typeof R.fitRows === 'function') R.fitRows(document.querySelectorAll('.sl-row'));
        return n;
      }, ALARMED);
      /* The list keeps its rows where they stand while the pointer is on it or a row it highlighted has the focus
         (session-list-page.js still()), as the click on the pin above can leave it; the focus leaves the list before the
         pointer rests outside it, which lets the rows move to the list's own order then and there, so that every run
         measures and pictures them in that order. */
      const settle = async () => {
        await sl.evaluate(() => { const a = document.activeElement; if (a && a !== document.body && typeof a.blur === 'function') a.blur(); });
        await slRest();
        return sl.evaluate(() => [...document.querySelectorAll('.sl-section[data-key="ungrouped"] .sl-row .sl-title')].map((t) => t.textContent.slice(0, 12)).join(' | '));
      };
      const section = async () => {
        const b = await sl.locator('.sl-section[data-key="ungrouped"]').boundingBox().catch(() => null);
        const side = await sidebarBox().boundingBox().catch(() => null);
        return b && side ? { x: b.x, y: b.y, width: b.width, height: Math.min(b.height, side.y + side.height - b.y) } : sidebarBox();
      };
      const WIDTHS = [['narrow', 170], ['medium', 320], ['wide', 560]];
      /* Each picture by its width and theme, its name written out for the feature list (test/parts/77-ui-features.js). */
      const SHOTS = {
        'narrow-dark': (spec, at) => look('sessions-row-layout-narrow-dark', spec, at),
        'medium-dark': (spec, at) => look('sessions-row-layout-medium-dark', spec, at),
        'wide-dark': (spec, at) => look('sessions-row-layout-wide-dark', spec, at),
        'narrow-light': (spec, at) => look('sessions-row-layout-narrow-light', spec, at),
        'medium-light': (spec, at) => look('sessions-row-layout-medium-light', spec, at),
        'wide-light': (spec, at) => look('sessions-row-layout-wide-light', spec, at),
      };
      const said = 'Its rows include Held, alarm and a question (an alarm clock before the title, a yellow 1, a solid icon of a window with two gears and its time), Another window, unread, waiting (dimmed, a hollow stripe, a window icon, a bell and Needs input), Worktree, two processes, held (a feature-x badge, "· 2 processes" in red, the gears icon) and the pinned row with the long title (an alarm clock, the title, badges, the gears icon, the purple pin, a bell and its time); where a row is short of room, its badges go before its title drops under its first few words.';
      for (const [theme, themeName] of [[THEMES.dark, 'dark'], [THEMES.light, 'light']]) {
        await slTheme(theme);
        for (const [name, want] of WIDTHS) {
          await sideBarWidth(want);
          await clocks();
          const order = await settle();
          await sleep(300);
          console.log(`  rows ${themeName} ${name}: ${order}`);
          const rows = await sl.evaluate(RL.rowsIn, '.sl-section[data-key="ungrouped"] .sl-row');
          const narrow = name === 'narrow';
          const wide = name === 'wide';
          const bad = RL.faultsOf(rows, { narrow, strict: wide, longTitle: L.all });
          console.log(`  layout ${themeName} ${name} ${await widthNow()}px: ${RL.summary(rows.filter((x) => all.includes(x.title) || x.ends.away != null))}`);
          check(!bad.length, `${themeName}, ${name} side bar: no part of a row overlaps another or reaches past the row; each row shows its time whole, or Needs input${narrow ? ' or its short form' : ''}; ${wide ? 'every badge, count, label and icon a row has shows whole' : 'a title keeps about six letters while a badge or an icon at the end still shows, and a badge, a count, a label or an icon is left out only when there is no room for it beside that'}, and a title is cut short only with no blank beside it; each kind of icon at the rows' end stands in one column down the rows whose end shows the same thing${narrow ? '; and the long title is cut short' : ''}`,
            bad);
          await SHOTS[`${name}-${themeName}`]({ expect: `The UNGROUPED band and its rows in a ${themeName} theme, the side bar ${name === 'narrow' ? 'at its narrowest' : name === 'medium' ? 'of a middle width' : 'wide'}. ${said} At the rows' end the icons for where else a row is open stand in one column, the pins in one, the bells in one and the times in one, those of the row that shows Needs input farther left by its width; nothing overlaps, no icon or badge is cut in half${narrow ? ', the waiting row shows a short pill with a question mark where its time goes, every title shows at least its first few words, and a row short of room has left out its badges and then its icons rather than cutting its title to a letter or two' : wide ? ', and every badge, count and icon each row has is there' : ', and every title shows at least its first few words; a row short of room has left out its badges first'}.` },
          await section());
        }
      }
      await slTheme(THEMES.dark);
    } finally {
      if (pinned) await slAct(L.all, 'unpin', 'ungrouped').catch(() => {});
      await src('return src.set(arg);', before);
      otherWindow(['sl-other']);
      for (const id of plans) { try { fs.unlinkSync(path.join(profile.plans, `${id}.json`)); } catch (_) { /* gone */ } }
      if (width0) await sideBarWidth(width0);
      await exec('notifications.clearAll').catch(() => {});
    }
  })(); },
};
