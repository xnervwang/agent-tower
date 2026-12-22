// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

module.exports = {
  order: 580,
  window: 'main',
  needs: [],
  run: (context) => { with (context) return (async () => { 'use strict';
    check(!!await until(async () => listSwept(), 30000, 300), 'the session list makes its first pass over the project once the window opens');
    slAt = Date.now();
    slPlans(slAt);
    await conversations(slConvs(slAt));
    await src('return src.addOther(arg);', slClaude(slAt));
    /* Open in this window, it comes before the conversations in a terminal and in another window, whatever 15-minute
       slots their times fall in. */
    await openConv('sl-run');
    await src('return src.addThird(arg[0], arg[1]);', [slOpenCode(slAt),
      { archived: [{ sessionId: 'oc-old', at: slAt - 60 * DAY }], groups: [], pinned: [], colors: {} }]);
    otherWindow(['sl-other']);
    await showSessions('agentTower.sessions');
    await sideBarWidth(420);
    const bar = await barShown();
    check(!!bar && bar.sessions.index < bar.plan.index && bar.sessions.y + bar.sessions.height <= bar.plan.y + 1
      && /sessions\.svg/.test(bar.sessions.icon) && /sidebar\.svg/.test(bar.plan.icon),
    'in the activity bar the session list\'s entry comes above the Work plan\'s, each with its own icon', bar);
    await look('sessions-activity-bar-dark', { expect: `A close view of two entries of the activity bar on the left, in a dark theme: light icons on the dark bar, ${BAR_LOOK}` },
      bar ? barBox(bar) : null);
    const rows = await slWait((r) => [SLT.run, SLT.perm, SLT.ask, SLT.other, SLT.cc, SLT.oc, SLT.ocTerm].every((t) => slFind(r, t, 'ungrouped'))
      && (slFind(r, SLT.other) || {}).stripe === 'elsewhere' && (slFind(r, SLT.ask) || {}).dot === 'red', 25000);
    check(!!rows, 'the session list shows the conversations of all three agents together, in Ungrouped', rows || await slRows().catch(() => null));
    if (!rows) return;
    const dot = (t) => (slFind(rows, t) || {}).dot;
    check(sameList([SLT.run, SLT.bg, SLT.perm, SLT.ask, SLT.askrun, SLT.quiet].map(dot), ['green', 'greenRing', 'red', 'red', 'green', 'none']),
      'the dots: green for a running turn (and for a question asked while it runs, as the tab draws it), a green ring for background work only, red for a waiting dialog and for a question asked after it stopped, and none for a conversation with nothing going on', [SLT.run, SLT.bg, SLT.perm, SLT.ask, SLT.askrun, SLT.quiet].map((t) => [t, dot(t)]));
    const run = slFind(rows, SLT.run), other = slFind(rows, SLT.other), term = slFind(rows, SLT.ocTerm);
    check(run.stripe === 'here' && !run.dim && other.stripe === 'elsewhere' && other.dim && term.stripe === 'elsewhere' && term.dim && dot(SLT.ocTerm) === 'green',
      'the conversation in this window\'s tab has the solid stripe; one in another VS Code window and one in a terminal have the outlined stripe and are dimmed but keep their dot', [run, other, term]);
    /* Each dot drawn, red, green or a green ring, is 10px across. With the 1.5px ring that parts it from the logo it
       stays inside its row, is cut by no box that clips what overflows it, and meets nothing on the row but its logo.
       Rows scrolled out of the list's view are passed over. */
    const dotFit = await sl.evaluate(() => {
      const box = (e) => e.getBoundingClientRect();
      const out = [];
      for (const r of document.querySelectorAll('.sl-section:not([data-key="closed"]) .sl-row')) {
        const d = r.querySelector('.sl-dot:not(.d-none)');
        if (!d || !d.offsetParent) continue;
        const b = box(d), rb = box(r);
        const g = { left: b.left - 1.5, top: b.top - 1.5, right: b.right + 1.5, bottom: b.bottom + 1.5 };
        const holds = (o, x) => x.left >= o.left - 0.01 && x.top >= o.top - 0.01 && x.right <= o.right + 0.01 && x.bottom <= o.bottom + 0.01;
        const clipping = [];
        for (let e = d.parentElement; e && e !== document.documentElement; e = e.parentElement) {
          const s = getComputedStyle(e);
          if (s.overflowX !== 'visible' || s.overflowY !== 'visible') clipping.push(e);
        }
        if (clipping.some((e) => !holds(box(e), rb))) continue;
        const meets = (o) => o.width > 0 && o.height > 0 && g.left < o.right && g.right > o.left && g.top < o.bottom && g.bottom > o.top;
        out.push({ title: (r.querySelector('.sl-title') || {}).textContent, kind: d.className.replace('sl-dot d-', ''), size: [b.width, b.height],
          inRow: holds(rb, g), cut: clipping.filter((e) => !holds(box(e), g)).map((e) => e.className || e.tagName),
          meets: [...r.querySelectorAll('.sl-stripe, .sl-name, .sl-time, .sl-acts')].filter((e) => meets(box(e))).map((e) => e.className) });
      }
      return out;
    });
    check(['red', 'green', 'greenRing'].every((k) => dotFit.some((x) => x.kind === k))
      && dotFit.every((x) => x.size.every((v) => Math.abs(v - 10) < 0.5) && x.inRow && !x.cut.length && !x.meets.length),
    'each dot, red, green or a green ring, is 10px across, and with its ring stays inside its row, cut by nothing and clear of the stripe, the title and the time', dotFit);
    const unreadMark = (t) => sl.evaluate((x) => [...document.querySelectorAll('.sl-row')].some((r) => r.querySelector('.sl-title').textContent === x && !!r.querySelector('.sl-unread svg')), t);
    check(!slFind(rows, SLT.kid) && await unreadMark(SLT.unread) && !await unreadMark(SLT.quiet),
      'a sub-agent is hidden, and only the unread conversation has the bell', rows.map((r) => [r.title, r.marks]));
    const weeks = slFind(rows, SLT.weeks) || {};
    check(/feature-x/.test(weeks.marks || '') && /· 2 processes/.test(weeks.marks || '') && !/processes/.test((slFind(rows, SLT.quiet) || {}).marks || ''),
      'a conversation in a git worktree has the worktree\'s name on its row, and one open in two processes at once shows the count on its row', weeks);
    const wide = (await slMarkStates()).find((s) => s.title === SLT.weeks);
    check(!!wide && sameList(wide.badges, [['feature-x', 'whole']]) && !!wide.procs && wide.procs.text === '· 2 processes' && wide.procs.whole,
      'in a side bar of the usual width that row shows both, the feature-x badge and the · 2 processes, whole', wide);
    const archived = slFind(rows, SLT.ocOld, 'archived');
    check(!!archived, 'what the agent had archived is imported as archived, the first time the list sees that agent', rows.filter((r) => r.section === 'archived'));
    const ungrouped = rows.filter((r) => r.section === 'ungrouped').map((r) => r.title);
    check(sameList(ungrouped, [SLT.run, SLT.ocTerm, SLT.other, SLT.cc, SLT.bg, SLT.oc, SLT.perm, SLT.ask, SLT.askrun, SLT.unread, SLT.quiet, SLT.ccStop, SLT.weeks, SLT.month]),
      'Ungrouped lists the conversations open here, in a terminal and in another window first, then the closed ones by last message, whatever their agent and whether they run', ungrouped);
    /* What the menu should count, from the rows as drawn: each conversation once, out of Recently closed and Archived. */
    const drawn = await sl.evaluate(() => {
      const rows = new Map();
      for (const r of document.querySelectorAll('.sl-section:not([data-key="closed"]):not([data-key="archived"]) .sl-row')) rows.set(r.dataset.key, r);
      const list = [...rows.values()];
      return { all: list.length, dots: list.filter((r) => r.dataset.dot !== 'none').length,
        quietUnread: list.filter((r) => r.dataset.dot === 'none' && !!r.querySelector('.sl-mail .sl-unread')).length };
    });
    await slChoose();
    const menu = await slChoices();
    await slClose();
    await slAway();
    check(!!menu && menu.needs.n === 3 && menu.working.n === 4 && menu.needs.n + menu.working.n + menu.completed.n === drawn.all
      && menu.open.n === 1 && menu.open.n + menu.closed.n === drawn.all && menu.pinned.n === 0 && menu.active.n === drawn.dots + drawn.quietUnread
      && Object.values(menu).every((x) => !x.on),
    'the filter menu counts both red dots for Needs input, the other four running for Working, the rest for Completed, the one open here for Open and the rest for Closed, none for Pinned, and for Active every row with a dot or a bell; nothing is ticked',
    { menu, drawn });
    /* The Conversations tab's badge is read from the panel's tab bar. The tab is in that bar only while the panel is open,
       and other tabs can push it into the bar's overflow unless it is the tab shown. A run that starts with these steps
       has not shown it yet. */
    await exec('agentTower.conversations.focus');
    await sleep(500);
    await showSessions('agentTower.sessions');
    const four = await until(async () => { const c = await needCounts(); return sameCount(c) && c.chip === 3 && c; }, 15000, 300) || await needCounts();
    check(sameCount(four) && four.chip === 3, 'the status bar\'s N conversations need you, the Conversations tab\'s badge and the session list\'s badge in the activity bar say 3, the same as Needs input in the list\'s filter menu', four);
    /* The attention file of a window of another project: a conversation its session list counts, and a wait that no
       session list has. Both add to the status bar and the Conversations tab's badge only. */
    const awayFile = path.join(profile.shared, 'attention', `${Date.now().toString(36)}-0f0f0f0f.json`);
    fs.mkdirSync(path.dirname(awayFile), { recursive: true });
    fs.writeFileSync(awayFile, JSON.stringify({ format: 1, at: Date.now(), front: [], settled: [], project: 'billing-service',
      needs: [{ sourceId: 'codex', sessionId: 'away-asks', title: 'Which rounding rule for refunds', cwd: '/work/billing-service', dialog: false, questions: 1 }],
      quiet: [],
      items: [{ sourceId: 'codex', sessionId: 'away-waits', title: 'Approve the schema migration', cwd: '/work/scripts', state: 'prompt', activity: 'waiting',
        unseen: false, lastActiveAt: Date.now() - 60e3, waitingFor: { kind: 'permission', tool: 'Bash' } }] }));
    const more = await until(async () => { const c = await needCounts(); return c.status === 5 && c.tab === 5 && c.chip === 3 && c.bar === 3 && c; }, 15000, 300) || await needCounts();
    check(more.status === 5 && more.tab === 5 && more.chip === 3 && more.bar === 3,
      'another project\'s conversations needing the user make the status bar and the Conversations tab\'s badge say 5, and Needs input in the list\'s filter menu and the list\'s badge stay at 3', more);
    await toastWith('Approve the schema migration', 8000);
    await clearToasts();
    const awayTip = await hoverText(entryLoc('conversations'));
    check(awayTip.startsWith('5 conversations need you:') && awayTip.includes('Which rounding rule for refunds · 1 question · in billing-service')
      && awayTip.includes('Approve the schema migration (approve Bash) · in scripts') && awayTip.split('\n').filter((l) => / · in /.test(l)).length === 2,
    'the hover ends each line for another project\'s conversation with that project\'s name, and adds no project to this project\'s lines', awayTip);
    await look('attention-other-project', { pointer: true, toasts: true, expect: 'A hover box above the status bar entry 5 conversations need you. Its first line is 5 conversations need you:, and the two headings follow in bold; the lines under them are not bold. Which rounding rule for refunds · 1 question · in billing-service is under Waiting for your answer to a question in their plan:, and Approve the schema migration (approve Bash) · in scripts under Waiting for you to approve something or answer:. The other lines name no project.' },
      page.locator('.monaco-hover, .workbench-hover').first());
    await unhover();
    fs.unlinkSync(awayFile);
    const back = await until(async () => { const c = await needCounts(); return sameCount(c) && c.chip === 3 && c; }, 15000, 300) || await needCounts();
    check(sameCount(back) && back.chip === 3, 'once that window has gone, the four say 3 again', back);
    const whole = await sl.evaluate(() => { const s = document.querySelector('.sl-new-half.sl-primary span'); return !!s && s.scrollWidth <= s.clientWidth + 1 && s.textContent; });
    check(whole === 'New in tab', 'the New bar\'s default half shows its whole label', whole);
    const heads = await sl.evaluate(() => [...document.querySelectorAll('.sl-section')].filter((x) => !x.classList.contains('sl-hidden') && x.dataset.key !== 'account')
      .map((x) => [x.dataset.key, Number((x.querySelector('.sl-head-count') || {}).textContent), x.querySelectorAll('.sl-row').length]));
    check(heads.length > 0 && heads.every(([, n, m]) => n === m), 'each section\'s count is the number of rows in it', heads);
    const away = await sl.evaluate(() => [...document.querySelectorAll('.sl-row')].filter((r) => r.querySelector('.sl-away:not(.sl-hidden) svg'))
      .map((r) => [r.querySelector('.sl-title').textContent, r.querySelector('.sl-away').dataset.away]).sort());
    check(sameList(away.map((x) => x.join(':')), [`${SLT.other}:window`, `${SLT.ocTerm}:terminal`].sort()),
      'a row open in another VS Code window ends in a windows icon and one open in a terminal ends in a terminal icon; no other row has one', away);
    /* A row's name for a screen reader says what it is doing before its title and its time, as the Claude Code panel's
       session rows do; a worktree's name goes after the title. */
    const names = await sl.evaluate(() => Object.fromEntries([...document.querySelectorAll('.sl-section[data-key="ungrouped"] .sl-row')]
      .map((r) => [r.querySelector('.sl-title').textContent, { name: r.getAttribute('aria-label') || '', time: r.querySelector('.sl-time').textContent }])));
    const nameWants = [[SLT.perm, 'Needs input'], [SLT.ask, 'Needs input'], [SLT.askrun, 'Needs input'], [SLT.run, 'Working in this window'],
      [SLT.ocTerm, 'Working in a terminal or another program'], [SLT.other, 'Open in another VS Code window'], [SLT.unread, 'Unread'], [SLT.quiet, ''],
      [SLT.weeks, '', 'feature-x']];
    const nameMisses = nameWants.filter(([t, doing, tree]) => !names[t] || !names[t].time || names[t].name !== [doing, t, tree, names[t].time].filter(Boolean).join(', '));
    check(!nameMisses.length,
      'each row\'s name for a screen reader starts with Needs input on the three waiting for the user, Working in this window or in a terminal on a running one, Unread, or where it is open, and with its title on a closed idle one; then its title, its worktree and its time',
      nameMisses.map(([t, doing, tree]) => ({ title: t, want: [doing, t, tree].filter(Boolean).join(', '), got: names[t] })));
    /* A name on an element with no role may not be read, so each section's rows are a list and each row an item of it;
       a row's buttons stay buttons of their own, inside no other control. The Account & usage section's lines are not
       conversations and are no list. */
    const roles = await sl.evaluate(() => {
      const sections = [...document.querySelectorAll('.sl-section')].filter((s) => s.dataset.key !== 'account').map((s) => {
        const list = s.querySelector(':scope > .sl-list');
        const rows = list ? [...list.children] : [];
        return { key: s.dataset.key, list: list ? list.getAttribute('role') : null, rows: rows.length,
          items: rows.filter((r) => r.getAttribute('role') === 'listitem' && !!r.getAttribute('aria-label')).length,
          buttons: rows.flatMap((r) => [...r.querySelectorAll('.sl-act')]).map((b) => [b.tagName, b.getAttribute('aria-label') || '', b.parentElement.closest('[role]') === b.closest('.sl-row')]) };
      });
      const accounts = document.querySelector('.sl-section[data-key="account"] > .sl-accounts');
      return { sections, account: accounts ? accounts.getAttribute('role') : 'missing' };
    });
    const roleFaults = roles.sections.filter((s) => s.list !== 'list' || s.items !== s.rows || !s.buttons.every(([tag, name, own]) => tag === 'BUTTON' && !!name && own));
    check(roles.sections.some((s) => s.key === 'ungrouped' && s.rows > 0) && !roleFaults.length && roles.account === null,
      'each section\'s rows are a list (role list) of items (role listitem) that carry the row\'s name, and each row\'s buttons are buttons with their names inside no other control; Account & usage is no list',
      { faults: roleFaults, account: roles.account, sections: roles.sections.map((s) => [s.key, s.list, s.rows, s.items]) });
    await look('sessions-dark', { expect: 'The Conversations side bar of Agent Tower in a dark theme: a New bar (an agent logo with a caret, New in tab highlighted with its whole label, then New in sidebar, or only a side bar icon for it where its label does not fit), then the hourglass toggle in a square of its own with a small gap before it; under them, at the right on a row of its own, the filter button: a small funnel drawn in lines, with no fill and no frame; then the section bands: no RECENTLY CLOSED, and UNGROUPED with a count (the list goes on below the picture). Rows have a logo (blue square for Codex, orange circle for Claude Code, a dark square with a light core for OpenCode) with a coloured dot at its top right where something runs or waits: green, a hollow green ring or red, and no hollow red ring; no dot is blue. Fix the sessions page filter has a solid deep blue stripe at its start and a blue-tinted background; Open in another window and OpenCode in a terminal have a stripe outlined in that blue and dimmed text. Review archive sweep has a small bell just before its time, and the times of all rows line up at the right edge. Quiet for three weeks, if it is in the picture, has a feature-x badge and a red · 2 processes after its title.' },
      sidebarBox());
    await exec('notifications.clearAll');
    await sl.evaluate(() => { const r = [...document.querySelectorAll('.sl-row[data-stripe="elsewhere"]')]; if (r.length) r[r.length - 1].scrollIntoView({ block: 'nearest' }); });
    await sleep(300);
    await look('sessions-elsewhere', { expect: 'The list in the side bar, framed as in the picture before. The rows Open in another window and OpenCode in a terminal stand out as open somewhere else at a glance: an outlined stripe at the start of the row, greyed title and logo, and an icon just before the time at the right (two windows on Open in another window, a terminal on OpenCode in a terminal), while the other rows are not greyed and have no such icon. Judge whether that mark is noticeable without being told to look for it.' },
      sidebarBox());

    /* Two more unread rows, with titles of other lengths, one of them open in another window. The pointer goes to the
       page's top edge first (hovering there scrolls the top back into view), and then the list is scrolled to put its
       Ungrouped header near the top, so that the three rows are in view and none is under the pointer. */
    await Promise.all([patch('sl-other', { unseen: true }), patch('sl-bg', { unseen: true })]);
    await slAway();
    await sl.evaluate(() => { const root = document.getElementById('root'), h = document.querySelector('.sl-section[data-key="ungrouped"]');
      if (h) root.scrollTop += h.getBoundingClientRect().top - root.getBoundingClientRect().top - 40; });
    await sleep(300);
    const mails = await until(() => sl.evaluate(() => {
      const rows = [...document.querySelectorAll('.sl-section[data-key="ungrouped"] .sl-row')].filter((r) => r.offsetParent);
      const icons = rows.map((r) => r.querySelector('.sl-unread svg')).filter(Boolean);
      if (icons.length < 3) return null;
      const box = (e) => e.getBoundingClientRect();
      const spread = (xs) => Math.round((Math.max(...xs) - Math.min(...xs)) * 10) / 10;
      const aways = rows.map((r) => r.querySelector('.sl-away:not(.sl-hidden) svg')).filter(Boolean);
      /* A row waiting for the user that is not the current one shows Needs input where its time goes. */
      const timeOf = (r) => [r.querySelector('.sl-time'), r.querySelector('.sl-needs')].find((e) => e && e.offsetParent) || r.querySelector('.sl-time');
      return { titles: icons.map((i) => i.closest('.sl-row').querySelector('.sl-title').textContent), spread: spread(icons.map((i) => box(i).left)),
        beforeTime: icons.every((i) => { const gap = box(timeOf(i.closest('.sl-row'))).left - box(i).right; return gap >= -0.5 && gap <= 8; }),
        times: spread(rows.map((r) => box(timeOf(r)).right)), aways: aways.length, awaySpread: aways.length ? spread(aways.map((a) => box(a).left)) : null };
    }), 15000, 300);
    check(!!mails && sameList(mails.titles.slice().sort(), [SLT.other, SLT.unread, SLT.bg].sort()) && mails.spread <= 1 && mails.beforeTime && mails.times <= 1,
      'the bells of unread rows stand in one column right before the times, whatever the title, and the times (or Needs input) of all rows end at the same place at the right', mails);
    check(!!mails && mails.aways === 2 && mails.awaySpread <= 1,
      'and the icons of the two rows open somewhere else stay in one column, whether or not the row has a bell', mails);
    await look('sessions-envelopes', { expect: `The list in the side bar, scrolled so that the UNGROUPED band is near the top, the filter button on its line just above the band and the New bar above it partly or wholly out of view. No row is hovered or picked from the keyboard (the blue-tinted row is the one open in this window). ${SLT.other}, ${SLT.bg} and ${SLT.unread} each have a small bell just before the time, and the three bells are in one column, though the titles differ in length. ${SLT.other} has its two-windows icon before its bell, and the terminal icon of OpenCode in a terminal is right above that two-windows icon. Every row's time ends at the same place at the right.` },
      sidebarBox());
    await Promise.all([patch('sl-other', { unseen: false }), patch('sl-bg', { unseen: false })]);
    await sl.evaluate(() => { document.getElementById('root').scrollTop = 0; });
    check(!!await until(() => sl.evaluate(() => document.querySelectorAll('.sl-row .sl-unread svg').length === 1), 15000, 300), 'and once they are read again, only the first keeps its bell');

    /* These sources give their logos and no row icons, so no supervisor's icon of theirs can be drawn: a supervisor's row
       draws its logo, as the others do, with no crown and no mark after its title. The chat pages' sources give the
       supervisor's icon, which test/vscode/chat's supervisors step checks on their rows. */
    const marked = (on) => Promise.all([patch('sl-run', { steward: on }), src('return src.setOther(arg[0], arg[1]);', ['claude-code', slClaude(slAt, on)]),
      src('return src.setOther(arg[0], arg[1]);', ['opencode', slOpenCode(slAt, on)])]);
    const marksOf = () => sl.evaluate(() => [...document.querySelectorAll('.sl-row')].map((r) => [r.querySelector('.sl-title').textContent,
      [...r.querySelectorAll('.sl-marks .sl-steward, .sl-marks .sl-crown')].length, /[\u{1F451}]/u.test(r.textContent)]));
    await marked(true);
    await sleep(2000);
    const three = await marksOf();
    check(three.length > 0 && three.every(([, marks, crown]) => marks === 0 && !crown) && [SLT.run, SLT.cc, SLT.oc].every((t) => three.some(([title]) => title === t)),
      'a supervisor\'s row of a source with no row icons, Codex, Claude Code or OpenCode, has no crown and no mark after its title', three);
    const supMarks = (await slMarkStates()).filter((st) => [SLT.run, SLT.cc, SLT.oc].includes(st.title));
    check(supMarks.length === 3 && !slMarkFaults(supMarks).length,
      'and its title is cut short only where it does not fit beside the time, as any other row\'s', supMarks);
    await look('sessions-supervisors', { expect: 'The list in the side bar, scrolled back to the top, with the New bar and the filter button in view. The rows Fix the sessions page filter with the Codex logo, A Claude Code conversation with the Claude Code logo and An OpenCode conversation with the OpenCode logo look like the other rows: no crown and no other mark after their titles. Where a title is cut short, its ellipsis is followed by a small gap before the time.' },
      sidebarBox());
    await marked(false);
    await sleep(1000);
    check((await marksOf()).every(([, marks, crown]) => marks === 0 && !crown), 'and once the sources report steward false again, still no row has a mark', await marksOf());
  })(); },
};
