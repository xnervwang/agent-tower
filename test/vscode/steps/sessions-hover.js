// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

module.exports = {
  order: 630,
  window: 'main',
  needs: ['sessions-rows'],
  run: (context) => { with (context) return (async () => { 'use strict';
    needs('sessions-rows');
    otherWindow(['sl-other']);
    await showSessions('agentTower.sessions');
    await slRowLoc(SLT.other).hover();
    const said = await until(async () => { const t = await slHover(); return /Open in the VS Code window "proj-b \[SSH: host-b\]"/.test(t) && t; }, 5000, 200);
    check(!!said && /Session ID: sl-other/.test(said) && /Ungrouped/.test(said), 'the hover box of a conversation open in another window names that window, the section and the session id', said || await slHover());
    check(!!said && said.split('\n')[0] === SLT.other, 'and its first line is the whole title, which a narrow list cuts short on the row', said);
    /* Hovered, the row keeps its name, and the buttons drawn in place of its time keep theirs. */
    const hoveredName = await sl.evaluate((t) => {
      const r = [...document.querySelectorAll('.sl-row')].find((x) => x.querySelector('.sl-title').textContent === t);
      return r ? { name: r.getAttribute('aria-label') || '', time: r.querySelector('.sl-time').textContent,
        buttons: [...r.querySelectorAll('.sl-act:not(.sl-hidden)')].map((b) => b.getAttribute('aria-label') || '') } : null;
    }, SLT.other);
    check(!!hoveredName && !!hoveredName.time && hoveredName.name === `Open in another VS Code window, ${SLT.other}, ${hoveredName.time}`
      && hoveredName.buttons.includes('Pin') && hoveredName.buttons.includes('Archive') && hoveredName.buttons.every(Boolean),
    'hovered, that row\'s name for a screen reader is still Open in another VS Code window, its title and its time, and its buttons keep their names', hoveredName);
    await look('sessions-hover', { pointer: true, expect: 'A hover box next to the row Open in another window (under it, or above it when there is no room below), saying the row\'s title, then Codex · Ungrouped, the session ID sl-other, when it started and when it was last active on two lines, and Open in the VS Code window "proj-b [SSH: host-b]".' }, sidebarBox());
    await page.mouse.move(5, 5);
    await sleep(300);
    await slRowLoc(SLT.ocTerm).hover();
    const term = await until(async () => { const t = await slHover(); return /Runs in terminal pts\/3/.test(t) && t; }, 5000, 200);
    check(!!term && /opencode in \/work\/expense-tracker/.test(term) && /A turn is running/.test(term), 'and the hover box of one running in a terminal names the terminal, what the agent says of it, and what its dot means', term || await slHover());
    await page.mouse.move(5, 5);
    await sleep(300);
    /* A row's supervisors from stewardsOf(); the hover uses VS Code's display language, English in these tests. */
    await src('return src.setStewards(arg);', { 'codex:sl-quiet': [
      { sourceId: 'claude-code', sessionId: 'sup-lead', title: 'Plus supervisor', lead: true },
      { sourceId: 'claude-code', sessionId: 'sup-watch', title: 'Night watch', lead: false }] });
    try {
      await sleep(800);
      await slRowLoc(SLT.quiet).hover();
      const sups = await until(async () => { const t = await slHover(); return /Session ID: sl-quiet/.test(t || '') && t; }, 5000, 200);
      check(!!sups && sups.split('\n').includes('Supervisors: Plus supervisor (lead, not open); observing: Night watch (not open)'),
        'a supervised row\'s hover box names its supervisors on one line, lead first, each marked "not open" when no window shows it', sups || await slHover());
      if (sups) await look('sessions-hover-supervisors', { pointer: true, expect: 'A hover box next to the row Nothing going on, under it or above it, with the row\'s details, the session ID sl-quiet among them, and on a line of its own Supervisors: Plus supervisor (lead, not open); observing: Night watch (not open).' }, sidebarBox());
    } finally {
      await src('return src.setStewards(arg);', {});
      await page.mouse.move(5, 5);
      await sleep(300);
    }
    const tipOf = async (title, act) => {
      await slRowLoc(title).hover();
      await slRowLoc(title).locator(`.sl-act[data-act="${act}"]`).hover();
      return until(async () => { const t = await slHover(); return t && !/Session ID/.test(t) && t; }, 3000, 100);
    };
    const tips = [];
    for (const act of ['pin', 'rename', 'archive']) tips.push(await tipOf(SLT.quiet, act));
    check(sameList(tips, ['Pin', 'Rename', 'Archive']), 'resting the pointer on a row\'s button shows what the button does, not the conversation\'s details', tips);
    await look('sessions-button-tip', { pointer: true, expect: 'The row Nothing going on with its buttons showing at the right, the pointer on the archive button, and a small box under that button, or above it since the row is at the bottom of the list, that says Archive and nothing else.' }, sidebarBox());
    await page.mouse.move(5, 5);
    await slRowLoc(SLT.quiet).click({ button: 'right' });
    await slMenu();
    await slItem('Pin').click();
    await slWait((r) => (slFind(r, SLT.quiet, 'ungrouped') || {}).pinned);
    const unpinTip = await tipOf(SLT.quiet, 'unpin');
    check(unpinTip === 'Unpin', 'and on a pinned row the same button says Unpin', unpinTip);
    await page.mouse.move(5, 5);
    await slRowLoc(SLT.quiet).click({ button: 'right' });
    await slMenu();
    await slItem('Unpin').click();
    await slWait((r) => !(slFind(r, SLT.quiet, 'ungrouped') || {}).pinned);
    await page.mouse.move(5, 5);
  })(); },
};
