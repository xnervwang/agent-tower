// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

module.exports = {
  order: 780,
  window: 'main',
  needs: ['sessions-rows'],
  run: (context) => { with (context) return (async () => { 'use strict';
    needs('sessions-rows');
    await showSessions('agentTower.sessions');
    /* Archived starts collapsed; in a whole run sessions-actions has opened it by now, and renamed the unread
       conversation. */
    const archivedWasOpen = await slHead('Archived sessions').evaluate((e) => e.parentElement.classList.contains('sl-open'));
    await slOpen('Archived sessions');
    await exec('agentTower.searchSessions');
    await until(() => sl.evaluate(() => document.activeElement && document.activeElement.tagName === 'INPUT'), 5000, 200);
    await page.keyboard.type('archive');
    const found = await slWait((r) => { const s = r.filter((x) => x.shown && x.section !== 'closed'); return s.length >= 2 && s.every((x) => /archive/i.test(x.title)); });
    check(!!found, 'Search keeps only the conversations whose title matches', found && found.filter((x) => x.shown).map((x) => x.title));
    const kept = (found || []).find((x) => x.shown && x.section === 'ungrouped');
    await look('sessions-search', { expect: `A search box under the filter button holding "archive", and the list narrowed to the two conversations with "archive" in their title, the word highlighted in each: ${kept ? kept.title : SLT.unread} in Ungrouped, and Archived long ago in ARCHIVED SESSIONS, which is open.` }, sidebarBox());
    await slChoose();
    const searching = await slChoices();
    await slClose();
    const unsearched = await slFilterCounts();
    check(!!searching && Object.keys(unsearched).every((k) => searching[k].n === unsearched[k]),
      'while the search is on, the filter menu still counts every conversation, as Claude Code\'s view does', { searching, unsearched });
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    if (!archivedWasOpen) await slHead('Archived sessions').click();
    const closed = await until(() => sl.evaluate(() => { const b = document.querySelector('.sl-search'); return !!b && b.classList.contains('sl-hidden') && !b.offsetParent; }), 5000, 200);
    check(!!closed, 'the first Escape empties the search box, and the second closes it');
    const shownNow = (r) => r.filter((x) => x.shown && x.section !== 'closed').map((x) => x.title);
    /* The filter menu's right edge and its button's: a pick draws the menu again, and one that shortens the list takes
       its scrollbar away and moves the button right. */
    const menuEdges = () => sl.evaluate(() => {
      const m = document.querySelector('.sl-ctx-filter'), b = document.querySelector('.sl-tools .sl-tool');
      return m && b ? { menu: Math.round(m.getBoundingClientRect().right), button: Math.round(b.getBoundingClientRect().right) } : null;
    });
    await slChoose();
    const firstEdges = await menuEdges();
    /* The button moved as a scrollbar's coming or going moves it, then a pick: the menu drawn again follows it. How far
       the padding moved the button is read before the pick, since the list the pick shortens can then take its own
       scrollbar away and move the button back part of the way; the menu is read once the list shows what the pick
       keeps, that is once the list has been drawn again, whenever that comes. */
    await sl.evaluate(() => { document.querySelector('.sl-tools').style.paddingRight = '20px'; });
    const shiftedEdges = await menuEdges();
    await slChoose('needs');
    const needsYou = await slWait((r) => sameList(shownNow(r).sort(), [SLT.askrun, SLT.ask, SLT.perm].sort()));
    const movedEdges = await menuEdges();
    await sl.evaluate(() => { document.querySelector('.sl-tools').style.paddingRight = ''; });
    await slChoose('needs', 'working');
    const working = await slWait((r) => { const s = shownNow(r); return s.length && s.every((t) => [SLT.run, SLT.bg, SLT.cc, SLT.ocTerm].includes(t)); });
    check(!!working, 'Working keeps the conversations running a turn or background work, but not the one of them that waits on the user', working && shownNow(working));
    await slChoose('needs');
    const either = await slWait((r) => { const s = shownNow(r); return s.includes(SLT.perm) && s.includes(SLT.run) && s.every((t) => [SLT.run, SLT.bg, SLT.cc, SLT.ocTerm, SLT.askrun, SLT.ask, SLT.perm].includes(t)); });
    check(!!either, 'with Needs input ticked as well, the list keeps the conversations of either', either && shownNow(either));
    const pickedEdges = await menuEdges();
    const keptBy = (e) => !!firstEdges && !!e && Math.abs((e.menu - e.button) - (firstEdges.menu - firstEdges.button)) <= 2;
    check(keptBy(movedEdges) && keptBy(pickedEdges) && !!shiftedEdges && Math.abs(shiftedEdges.button - firstEdges.button) >= 15,
      'after a pick the filter menu keeps its place against its button, also when the button has moved, as when the list\'s scrollbar goes', { first: firstEdges, shifted: shiftedEdges, moved: movedEdges, now: pickedEdges });
    /* A ticked box against an empty one, three pixels in from its corner, clear of the tick; the filter button, with a
       choice on, against the list beside it. */
    const filterDrawn = async () => {
      await slChoose();
      await slAway();
      const ticked = await pixelOf(sl.locator('.sl-ctx-filter [data-filter="working"] .sl-check'), 3, 3);
      const empty = await pixelOf(sl.locator('.sl-ctx-filter [data-filter="completed"] .sl-check'), 3, 3);
      const menu = await pixelOf(sl.locator('.sl-ctx-filter [data-filter="completed"]'), 2, 0.5);
      const button = await pixelOf(sl.locator('.sl-tools .sl-tool'), 3, 3), list = await pixelOf(sl.locator('.sl-tools'), 2, 0.5);
      const apart = (a, b) => (a && b ? Math.max(...a.map((v, i) => Math.abs(v - b[i]))) : -1);
      return { ticked, empty, menu, button, list, contrast: ticked && empty ? contrast(ticked, empty) : 0, emptyOff: apart(empty, menu), buttonOff: apart(button, list) };
    };
    const FILTER_LOOK = 'the filter menu open under the filter button at the top right: Active, a line, the heading Status in smaller grey letters over Needs input, Working and Completed, a line, the heading Tabs over Open and Closed, a line, then Pinned and Scheduled. Each choice has a square box at its start and its count at its end, in the description colour of the theme (a quieter grey than the name in a dark theme; in Light Modern that colour is the same dark grey as the name, and so is that of the headings); Needs input has a small red dot before its count and Working a small green one. Needs input and Working are ticked: their boxes are filled in the button colour with a light tick. The other boxes are empty squares with a thin border. The filter button has a filled funnel on a tinted square with a border, as a toggle that is on.';
    let c = await filterDrawn();
    check(c.contrast >= 1.5 && c.emptyOff <= 10 && c.buttonOff >= 20, 'dark: a ticked box is filled and stands out from an empty one, and the filter button with a choice on stands out from the list', c);
    await look('sessions-status-filter-dark', { expect: `The top of the list in a dark theme: ${FILTER_LOOK}` }, sidebarBox());
    await slTheme(THEMES.light);
    c = await filterDrawn();
    check(c.contrast >= 1.5 && c.emptyOff <= 10 && c.buttonOff >= 20, 'light: a ticked box is filled and stands out from an empty one, and the filter button with a choice on stands out from the list', c);
    await look('sessions-status-filter-light', { expect: `The top of the list in a light theme: ${FILTER_LOOK}` }, sidebarBox());
    await slClose();
    await slTheme(THEMES.dark);
    check(!!needsYou, 'Needs input keeps the three waiting on the user', (needsYou || await slRows()).filter((x) => x.shown).map((x) => [x.title, x.section, x.dot]));
    const listBar = await sl.evaluate(() => [getComputedStyle(document.getElementById('root')).scrollbarColor, getComputedStyle(document.body).scrollbarColor]);
    check(listBar.every((x) => x === 'auto'), 'the list has the thin scroll bar of VS Code\'s views, without arrows', listBar);
    await slUnfilter();
    const choicesNow = async () => { await slChoose(); const got = await slChoices(); await slClose(); return got; };
    const allChoices = await choicesNow();
    const total = (m) => (m ? m.needs.n + m.working.n + m.completed.n : -1);
    /* The title bar's filter of the agents shown is VS Code's robot head, not a funnel like the status filter's under the
       New bar, so the two filters do not look alike. */
    const agentsIcon = await page.evaluate(() => {
      const a = [...document.querySelectorAll('#workbench\\.parts\\.sidebar .title-actions .action-label, #workbench\\.parts\\.sidebar .pane-header .actions .action-label')]
        .find((e) => (e.getAttribute('aria-label') || '').startsWith('Agent Tower: Choose the Agents Shown'));
      return a ? [...a.classList].filter((c) => /^codicon-/.test(c)) : null;
    });
    check(!!agentsIcon && agentsIcon.includes('codicon-hubot') && !agentsIcon.includes('codicon-filter'),
      'the title bar\'s Choose the Agents Shown is drawn as a robot head, not a funnel', agentsIcon);
    await page.locator('#workbench\\.parts\\.sidebar .composite.title').first().hover({ timeout: 5000 }).catch(() => {});
    await sleep(300);
    await look('sessions-title-agents', { pointer: true, expect: 'The top of the Conversations side bar. Its title bar ends with small icon buttons: a magnifier (Search Conversations), a robot head (Choose the Agents Shown), a plus and a folder, then others. Under the New bar, at the right end of the row below it, the status filter is a funnel. The robot head and the funnel do not look alike.' }, sidebarBox());
    await slAway();
    await exec('agentTower.filterSessions');
    const agents = await slMenu();
    check(!!agents && ['Codex', 'Claude Code', 'OpenCode'].every((x) => agents.includes(x)), 'Choose the Agents Shown lists the three agents', agents);
    await slItem('OpenCode').click();
    const noOc = await slWait((r) => !r.some((x) => x.shown && (x.title === SLT.oc || x.title === SLT.ocTerm)) && r.some((x) => x.shown && x.title === SLT.cc));
    check(!!noOc, 'and unticking one hides its conversations');
    await look('sessions-filter', { pointer: true, expect: 'A small menu at the top right of the list with Codex and Claude Code ticked and OpenCode unticked, each with its logo; no OpenCode row is in view.' }, sidebarBox());
    await slClose();
    /* Of the OpenCode conversations only oc-term runs, and none needs the user. */
    const fewer = await choicesNow();
    const left = await sl.evaluate(() => new Set([...document.querySelectorAll('.sl-section:not([data-key="closed"]):not([data-key="archived"]) .sl-row:not(.sl-hidden)')].map((r) => r.dataset.key)).size);
    const badgeNow = await needCounts();
    check(total(fewer) === left && total(fewer) < total(allChoices) && fewer.working.n === allChoices.working.n - 1 && fewer.needs.n === allChoices.needs.n && badgeNow.bar === allChoices.needs.n,
      'the filter menu then counts only the conversations left in the list, one fewer working, while the list\'s badge in the activity bar still counts all that need the user',
      { allChoices, fewer, left, bar: badgeNow.bar });
    await exec('agentTower.filterSessions');
    await slItem('OpenCode').click();
    await slClose();
    check(!!await slWait((r) => r.some((x) => x.shown && x.title === SLT.oc)), 'ticking it again shows them again');
    const backChoices = await choicesNow();
    check(JSON.stringify(backChoices) === JSON.stringify(allChoices), 'with OpenCode shown again, the filter menu has its first counts back', { allChoices, backChoices });
    /* A search that leaves one stopped conversation, and Working ticked: the filter leaves out all the search left. */
    await exec('agentTower.searchSessions');
    await until(() => sl.evaluate(() => document.activeElement && document.activeElement.tagName === 'INPUT'), 5000, 200);
    await page.keyboard.type(SLT.ccStop);
    check(!!await slWait((r) => sameList(shownNow(r), [SLT.ccStop])), 'the search leaves the one stopped Claude Code conversation');
    await slChoose('working');
    await slClose();
    const unmatched = await until(() => sl.evaluate(() => {
      const u = document.querySelector('.sl-unmatched');
      return u && !u.classList.contains('sl-hidden') && !document.querySelector('.sl-row:not(.sl-hidden)') ? { words: u.querySelector('.sl-empty').textContent,
        button: (u.querySelector('[data-tool="clearFilter"]') || {}).textContent, others: [...document.querySelectorAll('.sl-root > .sl-empty')].filter((e) => !e.classList.contains('sl-hidden')).length } : null;
    }), 5000, 200);
    check(!!unmatched && unmatched.words === 'No conversations match the filter' && unmatched.button === 'Clear filter' && unmatched.others === 0,
      'the list says No conversations match the filter, with a Clear filter button under it, and nothing else', unmatched);
    await slAway();
    await look('sessions-filter-none', { expect: 'The list with a search box holding "Claude Code, stopped" and no rows and no section bands: under the search box, the grey words No conversations match the filter, centred, and under them a small Clear filter button. The filter button above has a filled funnel on a tinted square, as a toggle that is on.' }, sidebarBox());
    await sl.locator('[data-tool="clearFilter"]').click();
    const cleared = await slWait((r) => sameList(shownNow(r), [SLT.ccStop]));
    const afterClear = await sl.evaluate(() => ({ on: document.querySelector('.sl-tools .sl-tool').classList.contains('sl-on'), label: document.querySelector('.sl-tools .sl-tool').getAttribute('aria-label'),
      focus: document.activeElement && document.activeElement.dataset.tool, search: document.querySelector('.sl-search input').value }));
    check(!!cleared && !afterClear.on && afterClear.label === 'Filter by status' && afterClear.focus === 'statusFilter' && afterClear.search === SLT.ccStop,
      'Clear filter unticks every choice and leaves the search: the conversation is back, and the focus is on the filter button', afterClear);
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    await viaUi('agentTower.findConversation', () => start('agentTower.findConversation'));
    await until(() => page.evaluate(() => !!(document.activeElement && document.activeElement.closest('.quick-input-widget'))), 10000, 100);
    await page.keyboard.type('sl-ask');
    const found2 = await until(async () => { const r = await pickRows(); return r && r.length >= 1 && r.every((x) => /sl-ask/.test(x.text)) && r; }, 10000, 300);
    check(!!found2 && found2.some((x) => x.label === SLT.ask), 'Find Conversation matches part of the id and shows the agent beside each conversation', found2);
    const lit = await until(() => page.evaluate(() => {
      const rows = [...document.querySelectorAll('.quick-input-widget .quick-input-list .monaco-list-row')].map((r) => {
        const d = r.querySelector('.quick-input-list-label-meta');
        return { detail: d ? d.textContent.trim() : null, lit: d ? [...d.querySelectorAll('.highlight')].map((h) => h.textContent).join('') : '' };
      });
      return rows.length && rows.every((x) => x.lit) ? rows : null;
    }), 5000, 200) || await page.evaluate(() => [...document.querySelectorAll('.quick-input-widget .quick-input-list .monaco-list-row')].map((r) => r.innerHTML.slice(0, 600)));
    check(Array.isArray(lit) && lit.length >= 1 && lit.every((x) => x && /sl-ask/.test(x.detail || '') && x.lit === 'sl-ask'),
      'and the typed part is highlighted in the id under each conversation found', lit);
    await look('sessions-find-id', { expect: 'The Find Conversation box at the top of the window holding sl-ask. Under it, Asked which branch to release and Asked a question, still working, in either order, each with Codex beside its title and its id on the line under it. In each id the letters sl-ask are highlighted in VS Code\'s colour for matches.' },
      page.locator('.quick-input-widget'));
    await pick(SLT.ask);
    check(!!await frontIs(SLT.ask), 'and picking one opens it');
  })(); },
};
