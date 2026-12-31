// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

/* Rows with several marks at once, at the side bar's narrowest, a middle and a wide width, in a dark and a light theme
   (src/page/session-row.js, session-row.css): one the background process holds with an alarm clock and a question of
   its plan waiting on the user; one open in another window, with a reply not read, waiting for a permission; one held
   there in a worktree with two processes; and one pinned, unread, held, with an alarm clock, a worktree and a question,
   whose title is long. The alarm clock comes from the background process's scheduled tasks, which this window's
   stand-in sources have none of, so the step uncovers the clock those two rows have. At each width and in each theme:
   no two parts of a row overlap and none reaches past the row's edge; each kind of icon at the rows' end, the window or
   terminal icon, the pin, the bell, and the time or Needs input, stands in one column down the rows that have it; each
   row shows its time whole, or Needs input; an icon at the end is left out, whole, only when the title is at its shortest
   and there is no room for it; and at the narrowest the long title is cut short while every icon and badge on its line
   is whole. The rows, the plans, the pin and the width are as they were at the end. */
module.exports = {
  order: 777,
  window: 'main',
  needs: ['sessions-rows'],
  run: (context) => { with (context) return (async () => { 'use strict';
    needs('sessions-rows');
    const BG = 'the Agent Tower background process';
    const bg = () => ({ kind: 'other', label: BG, detail: [], running: false, background: true });
    const at = Date.now();
    const L = { alarm: 'Held, alarm and a question', window: 'Another window, unread, waiting', tree: 'Worktree, two processes, held',
      all: 'Pinned, unread, held, alarm, worktree and a question, with a long title the narrow list cuts short' };
    const ALARMED = [L.alarm, L.all];
    const held = { running: false, live: true, elsewhere: [bg()] };
    const mine = [
      conv('lay-alarm', L.alarm, 'idle', 'stopped', false, Object.assign({ lastActiveAt: at - 70e3, lastUserAt: at - HOUR }, held)),
      conv('lay-window', L.window, 'prompt', 'waiting', true, { lastActiveAt: at - 80e3, waitingFor: { kind: 'permission', tool: 'Bash' } }),
      conv('lay-tree', L.tree, 'idle', 'stopped', false, Object.assign({ lastActiveAt: at - 90e3, worktree: 'feature-x', processes: 2 }, held)),
      conv('lay-all', L.all, 'unread', 'stopped', true, Object.assign({ lastActiveAt: at - 100e3, lastUserAt: at - HOUR, worktree: 'feature-x' }, held)),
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
      /* The stand-in sources give no alarm clock: the two rows' clocks are uncovered, as the row draws one. */
      const clocks = () => sl.evaluate((titles) => {
        let n = 0;
        for (const r of document.querySelectorAll('.sl-section[data-key="ungrouped"] .sl-row')) {
          const a = r.querySelector('.sl-alarm');
          if (a && titles.includes(r.querySelector('.sl-title').textContent)) { a.hidden = false; n++; }
        }
        return n;
      }, ALARMED);
      /* Each visible row of Ungrouped: its box, the box of each part on its line, in order, and of each kind of icon at
         its end, whether its time is whole, and whether its title is cut short. */
      const measure = () => sl.evaluate(() => {
        const shown = (e) => { if (!e || !e.isConnected) return false; const g = getComputedStyle(e); const b = e.getBoundingClientRect();
          return g.display !== 'none' && g.visibility !== 'hidden' && b.width > 0 && b.height > 0 && !e.closest('.sl-hidden, [hidden]'); };
        const box = (e, name) => { const b = e.getBoundingClientRect(); return { name, l: b.left, r: b.right, t: b.top, b: b.bottom }; };
        return [...document.querySelectorAll('.sl-section[data-key="ungrouped"] .sl-row')].filter(shown).map((r) => {
          const line = r.querySelector('.sl-name').getBoundingClientRect();
          /* On the row's own line: a part its box wrapped onto the line under it is out of view, left out whole. */
          const on = (e) => { const b = e.getBoundingClientRect(); return b.top < line.bottom - 0.5 && b.bottom > line.top + 0.5; };
          const one = (sel, name) => { const e = r.querySelector(sel); return shown(e) && on(e) ? box(e, name) : null; };
          const marks = [...r.querySelectorAll('.sl-marks > *')].filter((m) => shown(m) && on(m)).map((m) => box(m, `mark "${m.textContent}"`));
          const ends = { away: one('.sl-away svg', 'window or terminal icon'), pin: one('.sl-pinned svg', 'pin'), mail: one('.sl-mail svg', 'bell'),
            time: one('.sl-time', 'time'), needs: one('.sl-needs', 'Needs input') };
          const parts = [one('.sl-logo', 'icon'), one('.sl-alarm', 'alarm clock'), one('.sl-title', 'title'), ...marks, one('.sl-procs', 'processes'),
            ends.away, ends.pin, ends.mail, ends.time, ends.needs].filter(Boolean);
          const title = r.querySelector('.sl-title'), text = r.querySelector('.sl-title-main') || title, time = r.querySelector('.sl-time');
          /* The icons the end left out onto its hidden line, and the room it left free beside what is before it: from
             the end of the title box or the count of processes, less the row's gap, to the first part of the end that
             takes room on the row's line, a place kept for a column (the bell's, empty, or Needs input's, not drawn)
             counting as taken. */
          const kids = [...r.querySelector('.sl-meta').children].filter(shown);
          const takes = (c) => getComputedStyle(c).display !== 'none' && c.getBoundingClientRect().width > 0 && on(c);
          const kept = [...r.querySelector('.sl-meta').querySelectorAll(':scope > *, :scope > .sl-end > *')].filter(takes).map((c) => c.getBoundingClientRect());
          const procs = r.querySelector('.sl-procs');
          const before = Math.max(r.querySelector('.sl-name').getBoundingClientRect().right, shown(procs) ? procs.getBoundingClientRect().right : 0);
          const free = kept.length ? Math.min(...kept.map((b) => b.left)) - before - 6 : 0;
          const left = kids.filter((c) => !on(c)).map((c) => ({ name: c.className.split(' ')[0], width: c.getBoundingClientRect().width }));
          const mg = getComputedStyle(r.querySelector('.sl-meta')), rg = getComputedStyle(r), nm = r.querySelector('.sl-name');
          /* The widths behind a part left out, for the detail of a failed check. */
          const widths = { meta: Math.round(r.querySelector('.sl-meta').getBoundingClientRect().width * 10) / 10, metaMax: mg.maxWidth,
            name: Math.round(nm.getBoundingClientRect().width * 10) / 10, nameMin: getComputedStyle(nm).minWidth,
            content: r.clientWidth - parseFloat(rg.paddingLeft) - parseFloat(rg.paddingRight) };
          return { title: title.textContent, row: box(r, 'row'), parts, ends, timeWhole: shown(time) && on(time) ? time.scrollWidth <= time.clientWidth + 1 : null,
            titleCut: text.scrollWidth > text.clientWidth + 1, left, free, widths,
            titleRoom: title.getBoundingClientRect().width - parseFloat(getComputedStyle(title).minWidth) };
        });
      });
      /* What is rough at one width and theme: parts that overlap or reach past the row, an icon kind out of its column,
         a time cut or missing, and at the narrowest a long title not cut short or an icon or badge cut. */
      const faults = (rows, narrow) => {
        const out = [];
        for (const x of rows) {
          const ps = x.parts.slice().sort((a, b) => a.l - b.l);
          for (let i = 1; i < ps.length; i++) if (ps[i].l < ps[i - 1].r - 0.5) out.push(`${x.title}: ${ps[i - 1].name} and ${ps[i].name} overlap`);
          for (const p of ps) if (p.l < x.row.l - 0.5 || p.r > x.row.r + 0.5) out.push(`${x.title}: ${p.name} reaches past the row`);
          if (!(x.timeWhole === true || x.ends.needs)) out.push(`${x.title}: neither its whole time nor Needs input shows`);
          for (const l of x.left) {
            if (l.width + 4 <= x.free + 0.5) out.push(`${x.title}: its ${l.name} is left out though there is room for it (${Math.round(x.free)} px free; ${JSON.stringify(x.widths)})`);
            else if (x.titleRoom > 1) out.push(`${x.title}: its ${l.name} is left out while its title could still give way`);
          }
        }
        for (const k of ['away', 'pin', 'mail', 'time', 'needs']) {
          const rs = rows.filter((x) => x.ends[k]).map((x) => Math.round(x.ends[k].r));
          if (rs.length > 1 && Math.max(...rs) - Math.min(...rs) > 1) out.push(`the ${rows.find((x) => x.ends[k]).ends[k].name} is not in one column: right edges ${[...new Set(rs)].join(', ')}`);
        }
        if (narrow) {
          const long = rows.find((x) => x.title === L.all);
          if (!long || !long.titleCut) out.push('at the narrowest the long title is not cut short');
        }
        return out;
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
      const said = 'Its rows include Held, alarm and a question (an alarm clock before the title, a yellow 1, a terminal icon and its time), Another window, unread, waiting (dimmed, a hollow stripe, a window icon, a bell and Needs input), Worktree, two processes, held (a feature-x badge, "· 2 processes" in red, a terminal icon) and the pinned row with the long title (an alarm clock, the title, badges, a terminal icon, the purple pin, a bell and its time).';
      for (const [theme, themeName] of [[THEMES.dark, 'dark'], [THEMES.light, 'light']]) {
        await slTheme(theme);
        for (const [name, want] of WIDTHS) {
          await sideBarWidth(want);
          await clocks();
          await slRest();
          await sleep(300);
          const rows = await measure();
          const narrow = name === 'narrow';
          const bad = faults(rows, narrow);
          /* A badge cut, one left out though it fitted, or a title cut short beside room left unused; the count of
             processes, words rather than an icon, may end in an ellipsis at the narrowest, as the row has it. */
          const marks = narrow ? (await slMarkStates()).filter((s) => s.badges.some((b) => b[1] === 'cut') || s.outFor === false || (s.titleCut && s.unused > 1)) : [];
          console.log(`  layout ${themeName} ${name} ${await widthNow()}px: ${JSON.stringify(rows.filter((x) => all.includes(x.title) || x.ends.away).map((x) => [x.title.slice(0, 24),
            ...['away', 'pin', 'mail', 'time', 'needs'].map((k) => (x.ends[k] ? Math.round(x.ends[k].r) : '-')), x.left.map((l) => l.name).join('+')]))}`);
          check(!bad.length && !marks.length, `${themeName}, ${name} side bar: no part of a row overlaps another or reaches past the row, each kind of icon at the rows' end stands in one column, each row shows its time whole or Needs input${narrow ? ', and the long title is cut short while every badge on its line is whole' : ''}`,
            { bad, marks });
          await SHOTS[`${name}-${themeName}`]({ expect: `The UNGROUPED band and its rows in a ${themeName} theme, the side bar ${name === 'narrow' ? 'at its narrowest' : name === 'medium' ? 'of a middle width' : 'wide'}. ${said} At the rows' end the window and terminal icons stand in one column, the pins in one, the bells in one and the times in one; nothing overlaps, no icon is cut in half${narrow ? ', and the long title ends in an ellipsis' : ''}.` },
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
