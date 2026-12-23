// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

module.exports = {
  order: 660,
  window: 'main',
  needs: ['sessions-rows'],
  run: (context) => { with (context) return (async () => { 'use strict';
    needs('sessions-rows');
    otherWindow(['sl-other']);
    await showSessions('agentTower.sessions');
    const ungroupedNow = async () => (await slRows()).filter((x) => x.section === 'ungrouped').map((x) => x.title);
    const toView = (titles) => sl.evaluate((ts) => { const rows = [...document.querySelectorAll('.sl-section[data-key="ungrouped"] .sl-row')];
      const r = rows.filter((x) => ts.includes(x.querySelector('.sl-title').textContent)); if (r.length) r[r.length - 1].scrollIntoView({ block: 'end' }); if (r.length) r[0].scrollIntoView({ block: 'nearest' }); }, titles);
    await slAway();
    await sleep(500);
    const unpinned = await ungroupedNow();
    await slAct(SLT.quiet, 'pin');
    const pinned = await slWait((r) => (slFind(r, SLT.quiet) || {}).pinned);
    await slAway();
    await sleep(500);
    check(!!pinned && sameList(await ungroupedNow(), unpinned), 'clicking a row\'s pin button pins it without moving the row', { unpinned, now: await ungroupedNow() });
    const pinPaint = () => sl.evaluate((t) => {
      const probe = document.createElement('span');
      probe.style.color = 'var(--vscode-charts-purple, #b180d7)';
      document.body.appendChild(probe);
      const purple = getComputedStyle(probe).color;
      probe.remove();
      const rows = [...document.querySelectorAll('.sl-row')];
      const row = rows.find((r) => r.querySelector('.sl-title').textContent === t);
      const other = rows.find((r) => r !== row && r.querySelector('.sl-act[data-act="pin"]:not(.sl-hidden)'));
      const body = row && row.querySelector('.sl-pinned svg path:nth-child(2)');
      return { purple, pinned: row ? getComputedStyle(row.querySelector('.sl-pinned')).color : '', filled: body ? getComputedStyle(body).fill : '',
        unpin: row ? getComputedStyle(row.querySelector('.sl-act[data-act="unpin"]')).color : '',
        pin: other ? getComputedStyle(other.querySelector('.sl-act[data-act="pin"]')).color : '' };
    }, SLT.quiet);
    const purplePin = (p) => !!p && p.pinned === p.purple && !!p.filled && p.filled !== 'none' && p.unpin === p.purple && !!p.pin && p.pin !== p.purple;
    const paintDark = await pinPaint();
    check(purplePin(paintDark), 'a pinned row\'s pin is filled in the theme\'s purple and so is its Unpin button, while another row\'s Pin button keeps the plain colour', paintDark);
    await slRowLoc(SLT.perm).hover();
    await sleep(300);
    const ringsDark = await slRings();
    check(ringsDark.lit >= 1 && !ringsDark.off.length, 'a dot\'s ring is in the colours of what lies under it (the row, its section, the list), also on the row under the pointer and the one in front', ringsDark);
    await slAway();
    await toView([SLT.quiet, SLT.ccStop]);
    await sleep(300);
    await look('sessions-pinned-dark', { expect: 'The list in a dark theme. In Ungrouped, Nothing going on sits just above Claude Code, stopped, below the rows with a stripe and the newer rows without one. It has a small pin at its right end, filled in purple. No other row in view has a pin; the rows further down may be scrolled out of view.' }, sidebarBox());
    await toView([SLT.quiet, SLT.ccStop]);
    await slRowLoc(SLT.quiet).hover();
    await sleep(500);
    await look('sessions-unpin-dark', { pointer: true, expect: 'The pointer is on Nothing going on in Ungrouped, just above Claude Code, stopped. Its buttons show at the right: an Unpin button (a pin with a line through it) drawn in purple, then a pencil and an archive box in the plain colour of the other icons.' }, sidebarBox());
    await page.mouse.move(5, 5);
    await theme(THEMES.light);
    await showSessions('agentTower.sessions');
    await sleep(800);
    const paintLight = await pinPaint();
    check(purplePin(paintLight), 'and in a light theme the same, in that theme\'s purple', paintLight);
    await slRowLoc(SLT.perm).hover();
    await sleep(300);
    const ringsLight = await slRings();
    check(ringsLight.lit >= 1 && !ringsLight.off.length, 'and so is a dot\'s ring in a light theme', ringsLight);
    await slAway();
    await toView([SLT.quiet, SLT.ccStop]);
    await sleep(300);
    await look('sessions-pinned-light', { expect: 'The same list in a light theme. The pin on Nothing going on is a darker purple and stands out on the light background.' }, sidebarBox());
    await theme(THEMES.dark);
    await showSessions('agentTower.sessions');
    await sleep(800);
    /* Three pinned rows whose times read some minutes, 4d and 21d: their pins line up in one column. */
    await patch('sl-month', { lastActiveAt: Date.now() - 4 * DAY });
    for (const t of [SLT.month, SLT.weeks]) await slAct(t, 'pin');
    const pinsAt = async () => sl.evaluate((ts) => ts.map((t) => {
      const r = [...document.querySelectorAll('.sl-section[data-key="ungrouped"] .sl-row')].find((x) => x.querySelector('.sl-title').textContent === t);
      const pin = r && r.querySelector('.sl-pinned');
      return pin && !pin.classList.contains('sl-hidden') ? [r.querySelector('.sl-time').textContent, Math.round(pin.getBoundingClientRect().right)] : null;
    }), [SLT.quiet, SLT.month, SLT.weeks]);
    /* Off the rows, so that none shows its buttons in place of its time. */
    await slAway();
    await toView([SLT.quiet, SLT.month, SLT.weeks]);
    const column = await until(async () => { const p = await pinsAt(); return p.every(Boolean) && /^\d+m$/.test(p[0][0]) && p[1][0] === '4d' && p[2][0] === '21d' && p; }, 8000, 300) || await pinsAt();
    await sleep(300);
    await look('sessions-pin-column', { expect: 'Three rows of Ungrouped are pinned, each in its place by its time: Nothing going on (a few minutes, such as 9m), and after Claude Code, stopped, the last two rows Quiet for a month (4d) and Quiet for three weeks (21d). Their purple pins stand in one column whether the time after the pin is two or three characters wide. On Quiet for three weeks, whose title is cut short, the red · 2 processes is whole before its pin; the feature-x badge is either whole or left out altogether, never cut.' }, sidebarBox());
    check(column.every(Boolean) && new Set(column.map((x) => x && x[1])).size === 1, 'the three pins are at the same x', column);
    /* The pinned row with a worktree badge, whose title is cut short, still shows its whole count of processes. */
    const procs = await sl.evaluate((t) => {
      const r = [...document.querySelectorAll('.sl-row')].find((x) => x.querySelector('.sl-title').textContent === t);
      const p = r && r.querySelector('.sl-procs'), pin = r && r.querySelector('.sl-pinned');
      if (!p || !pin) return null;
      const pr = p.getBoundingClientRect();
      return { text: p.textContent, right: Math.round(pr.right), pinLeft: Math.round(pin.getBoundingClientRect().left), whole: p.scrollWidth <= p.clientWidth + 1 };
    }, SLT.weeks);
    check(!!procs && procs.text === '· 2 processes' && procs.whole && procs.right <= procs.pinLeft + 1,
      'a pinned row whose title is cut short keeps its · 2 processes whole before the pin; its badge gives way instead', procs);
    const pinnedMarks = await slMarkStates();
    check(!slMarkFaults(pinnedMarks).length,
      'no row cuts a badge or its count of processes; a badge is left out only where it would not fit beside the shortest title, and the title takes back its room', slMarkFaults(pinnedMarks));
    await Promise.all([patch('sl-quiet', { unseen: true }), patch('sl-unread', { unseen: true })]);
    await slAway();
    await toView([SLT.unread, SLT.quiet, SLT.month, SLT.weeks]);
    const mailCols = () => sl.evaluate(() => {
      const rows = [...document.querySelectorAll('.sl-section[data-key="ungrouped"] .sl-row')].filter((r) => r.offsetParent);
      const box = (e) => e.getBoundingClientRect();
      const spread = (xs) => (xs.length ? Math.round((Math.max(...xs) - Math.min(...xs)) * 10) / 10 : null);
      const mails = rows.map((r) => r.querySelector('.sl-unread svg')).filter(Boolean);
      const pins = rows.map((r) => r.querySelector('.sl-pinned:not(.sl-hidden)')).filter(Boolean);
      return { unread: mails.map((m) => m.closest('.sl-row').querySelector('.sl-title').textContent), mails: spread(mails.map((m) => box(m).left)),
        beforeTime: mails.every((m) => { const gap = box(m.closest('.sl-row').querySelector('.sl-time')).left - box(m).right; return gap >= -0.5 && gap <= 8; }),
        pinFirst: mails.every((m) => { const p = m.closest('.sl-row').querySelector('.sl-pinned:not(.sl-hidden)'); return !p || box(p).right <= box(m).left + 0.5; }),
        pins: pins.length, pinSpread: spread(pins.map((p) => box(p).left)) };
    });
    const pinMail = await until(async () => { const c = await mailCols(); return c.unread.includes(SLT.quiet) && c.unread.includes(SLT.unread) && c; }, 8000, 300) || await mailCols();
    check(pinMail.unread.includes(SLT.quiet) && pinMail.unread.includes(SLT.unread) && pinMail.mails <= 1 && pinMail.beforeTime && pinMail.pinFirst,
      'a pinned row with a reply not read has its bell after its pin and right before the time, in line with the other bells', pinMail);
    check(pinMail.pins === 3 && pinMail.pinSpread <= 1, 'and the pinned rows without a bell keep room for one, so that the three pins stay in one column', pinMail);
    await sleep(300);
    await look('sessions-pinned-unread', { expect: `The list, scrolled so that ${SLT.unread} and the three pinned rows are in view, the pointer on none of them. ${SLT.unread} (not pinned) has a small bell right before its time. ${SLT.quiet} is pinned and has a reply not read: its purple pin, its bell and its time, the bell in line with the bell of ${SLT.unread}. ${SLT.month} and ${SLT.weeks} are pinned with no bell: a blank as wide as a bell between the pin and the time, so that all three purple pins stand in one column.` },
      sidebarBox());
    await patch('sl-quiet', { unseen: false });
    check(!!await until(() => sl.evaluate((ts) => [...document.querySelectorAll('.sl-row')].filter((x) => ts.includes(x.querySelector('.sl-title').textContent))
      .every((r) => getComputedStyle(r.querySelector('.sl-mail')).display === 'none'), [SLT.quiet, SLT.month, SLT.weeks]), 8000, 300),
    'and once it is read, no pinned row keeps room for a bell');
    await slChoose('pinned');
    const pinnedOnly = await slWait((r) => sameList(r.filter((x) => x.shown && x.section !== 'closed').map((x) => x.title).sort(), [SLT.quiet, SLT.month, SLT.weeks].sort()) && r);
    const pinChoice = await slChoices();
    const pinLast = await sl.evaluate(() => { const b = [...document.querySelectorAll('.sl-ctx-filter [data-filter]')]; return b.length > 1 && b[b.length - 2].dataset.filter === 'pinned' && b[b.length - 1].dataset.filter === 'scheduled'; });
    check(!!pinnedOnly && pinLast && !!pinChoice && pinChoice.pinned.n === 3 && pinChoice.pinned.on && Object.entries(pinChoice).every(([k, c]) => c.on === (k === 'pinned')),
      'Pinned, the last choice but Scheduled in the filter menu, keeps only the pinned conversations and counts 3', { pinChoice, pinLast, shown: (pinnedOnly || await slRows()).filter((x) => x.shown).map((x) => x.title) });
    await slAway();
    await look('sessions-pinned-filter', { expect: 'The filter menu open at the top right of the list, under the filter button: Active, a line, the heading Status over Needs input, Working and Completed, a line, the heading Tabs over Open and Closed, a line, then Pinned and Scheduled. Each choice has a square box at its start and its count at its end. Only Pinned is ticked: its box is filled in the button colour with a light tick, and its count reads 3. Beside the menu, which covers their ends, the list holds only these three rows, in any order: Quiet for three weeks, Quiet for a month and Nothing going on.' }, sidebarBox());
    await slUnfilter();
    for (const t of [SLT.month, SLT.weeks]) await slAct(t, 'unpin');
    await patch('sl-month', { lastActiveAt: Date.now() - 30 * DAY });
    await slAct(SLT.unread, 'rename');
    await page.keyboard.press('ControlOrMeta+A');
    await page.keyboard.type('Review the archive sweep');
    await page.keyboard.press('Enter');
    const renamed = await until(async () => (await src('return src.conversations();')).some((c) => c.sessionId === 'sl-unread' && c.title === 'Review the archive sweep' && c.renamedBy === 'user'), 10000, 300);
    check(!!renamed && !!await slWait((r) => slFind(r, 'Review the archive sweep')), 'Rename edits the title in place, and the agent is asked to rename it as the user\'s');
    await slRowLoc(SLT.quiet).click({ button: 'right' });
    const menu = await slMenu();
    check(!!menu && ['Open in Tab', 'Rename', 'Title Color', 'Unpin', 'New Group from Conversation', 'Mark as Unread', 'Archive'].every((x) => menu.includes(x))
      && !menu.includes('Add to Group') && !menu.includes('Delete...'),
    'a row\'s menu offers to open, rename, set a title colour, unpin, make a new group, mark unread and archive; it has no Add to Group while there is no group, and no Delete while it is pinned', menu);
    check(!!menu && menu[0] === 'Resume Session' && !menu.includes('Switch to Session'), 'a closed conversation\'s menu starts with Resume Session, as in the Claude Code panel', menu);
    await slItem('Title Color').click();
    await slItem('Green', true).click();
    check(!!await slWait((r) => /charts-green/.test((slFind(r, SLT.quiet) || {}).color || '')), 'Title Color colours the title');
    await slRowLoc(SLT.run).click({ button: 'right' });
    const own = await slMenu();
    check(!!own && own.includes('Pause Goal'), 'an agent\'s own action is in the menu of the rows it names', own);
    await slItem('Pause Goal').click();
    check(!!await until(async () => (await calls('codex')).some((c) => c[0] === 'goal.pause' && sameList(c[1], ['sl-run'])), 8000, 300), 'and goes to that agent');
    await slRowLoc(SLT.ask).click();
    check(!!await frontIs(SLT.ask), 'clicking a conversation opens it in a tab');
    /* The list marks the row open here at its next refresh after the tab opens. */
    await slWait((r) => (slFind(r, SLT.ask) || {}).stripe === 'here');
    await slRowLoc(SLT.ask).click({ button: 'right' });
    const openMenu = await slMenu();
    check(!!openMenu && openMenu[0] === 'Switch to Session' && !openMenu.includes('Resume Session') && !openMenu.includes('Open in Tab'),
      'once it is open here, its menu starts with Switch to Session instead of Resume Session', openMenu);
    await look('sessions-switch-menu', { pointer: true, expect: 'A row menu over the Conversations list whose first item is Switch to Session, followed by a separator and items such as Rename and Title Color; no Open in Tab.' }, sidebarBox());
    await slItem('Switch to Session').click();
    check(!!await frontIs(SLT.ask), 'and Switch to Session keeps it in front');
    await slRowLoc(SLT.other).click();
    const told = await toastWith('which did not answer', 12000);
    check(!!told && !(await calls('codex')).some((c) => c[0] === 'open' && c[1][0] === 'sl-other'),
      'a conversation open in another window that does not answer is not also opened here, and a message says so', told);
    await clearToasts();
    await slRowLoc(SLT.quiet).click({ modifiers: ['ControlOrMeta'] });
    await slRowLoc(SLT.cc).click({ modifiers: ['ControlOrMeta'] });
    await slRowLoc(SLT.cc).click({ button: 'right' });
    const many = await slMenu();
    check(!!many && many.includes('Archive') && many.includes('New Group from Conversations') && !many.some((x) => /\d/.test(x))
      && !['Rename', 'Title Color', 'Copy Session ID', 'Switch to Session', 'Resume Session', 'Open in Tab', 'Open in Sidebar', 'Open in Agent Tower Chat'].some((x) => many.includes(x)),
      'Ctrl or Cmd and a click selects several conversations, of any agents, and the menu acts on them all: no counts, and no item for one conversation', many);
    await look('sessions-several-menu', { pointer: true, expect: 'Two rows of the Conversations list selected and a right-click menu over them with items for the selection alone, such as Pin, New Group from Conversations, Mark as Unread, Archive and Delete...: no Open in Tab, Open in Sidebar, Rename, Title Color, Copy Session ID or Fork Conversation, and no counts in the items.' }, sidebarBox());
    await slClose();
    await page.keyboard.press('Escape');
    check(!!await until(() => sl.evaluate(() => !document.querySelector('.sl-row.sl-selected')), 5000, 200), 'and Esc clears the selection');
    await sl.locator('.sl-root').focus();
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('ArrowDown');
    const hl = await sl.evaluate(() => { const r = document.querySelector('.sl-row.sl-hl'); return r && r.querySelector('.sl-title').textContent; });
    await page.keyboard.press('F2');
    const editingKey = await until(() => sl.evaluate(() => !!document.querySelector('.sl-title.sl-editing')), 5000, 200);
    await page.keyboard.press('Escape');
    check(!!hl && !!editingKey, 'the arrow keys move through the rows, and F2 renames the one they are on', hl);
    await slAct(SLT.quiet, 'archive');
    const arch = await slWait((r) => slFind(r, SLT.quiet, 'archived') && !slFind(r, SLT.quiet, 'ungrouped'));
    check(!!arch && !slFind(arch, SLT.quiet, 'archived').pinned, 'Archive moves it to Archived and unpins it', arch && slFind(arch, SLT.quiet));
    await slOpen('Archived sessions');
    await sl.evaluate(() => { const r = [...document.querySelectorAll('.sl-section[data-key="archived"] .sl-row')]; if (r.length) r[r.length - 1].scrollIntoView({ block: 'nearest' }); });
    /* Opening the section leaves the pointer on its header, and the scroll puts the last row under it. The page keeps
       that hover after the pointer leaves the page, so the pointer rests on the section's padding, where nothing has a
       hover look. */
    await sl.locator('.sl-section[data-key="archived"] .sl-list').hover({ position: { x: 1, y: 1 } });
    await sleep(300);
    /* agentTower.sessions.deleteArchived and deleteAfterDays stay at their defaults here, on and 90 days: changing one
       makes the list check at once what to archive and delete, which would archive Quiet for a month and Quiet for
       three weeks, just unpinned, and sessions-rules counts on finding them unarchived. The countdown at other
       settings is shot there. */
    await look('sessions-archived', { expect: 'The ARCHIVED SESSIONS section expanded under Ungrouped, listing Nothing going on (green title, no pin) ending with "90d left", and Archived long ago with the dark OpenCode logo ending with "30d left". Both times are grey, and their numbers line up.' }, sidebarBox());
    const unarchiveSpec = (which) => ({ pointer: true, expect: `The pointer is on Nothing going on in the ARCHIVED SESSIONS section, ${which}. At the right end are two buttons, Rename (a pencil) and Unarchive, a U-turn arrow pointing left drawn with lines as thin as the pencil. Unarchive is not an archive box with an arrow. The row's hover box, with its agent, session ID and times, may show beside it and cover the rows and the section header next to it.` });
    await slRowLoc(SLT.quiet, 'archived').hover();
    await sleep(500);
    await look('sessions-unarchive-dark', unarchiveSpec('in a dark theme'), sidebarBox());
    await page.mouse.move(5, 5);
    await theme(THEMES.light);
    await showSessions('agentTower.sessions');
    await sleep(800);
    await slRowLoc(SLT.quiet, 'archived').hover();
    await sleep(500);
    await look('sessions-unarchive-light', unarchiveSpec('in a light theme, the arrow dark on the light background'), sidebarBox());
    await page.mouse.move(5, 5);
    await theme(THEMES.dark);
    await showSessions('agentTower.sessions');
    await sleep(800);
    /* Renames an archived conversation, then puts its title back. */
    const archivedTitle = `${SLT.quiet}, renamed while archived`;
    const renameArchived = async (from, to) => {
      await slAct(from, 'rename', 'archived');
      await page.keyboard.press('ControlOrMeta+A');
      await page.keyboard.type(to);
      await page.keyboard.press('Enter');
      return until(async () => (await src('return src.conversations();')).some((c) => c.sessionId === 'sl-quiet' && c.title === to)
        && !!await slWait((r) => slFind(r, to, 'archived'), 3000), 10000, 300);
    };
    check(!!await renameArchived(SLT.quiet, archivedTitle), 'an archived conversation has the Rename button too; the rename reaches the agent and the conversation stays in Archived');
    check(!!await renameArchived(archivedTitle, SLT.quiet), 'and it can be renamed back the same way');
    await slAct(SLT.quiet, 'unarchive', 'archived');
    check(!!await slWait((r) => slFind(r, SLT.quiet, 'ungrouped')), 'Unarchive puts it back in Ungrouped');
  })(); },
};
