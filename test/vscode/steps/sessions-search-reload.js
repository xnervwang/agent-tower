// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

module.exports = {
  order: 860,
  window: 'main',
  needs: ['sessions-rows'],
  run: (context) => { with (context) return (async () => { 'use strict';
    needs('sessions-rows');
    /* sessions-empty and the reload in sessions-new-remembered leave the stand-in agent with no conversations, and
       with none the list has no Ungrouped section to fold. */
    await conversations(slConvs(slAt));
    await showSessions('agentTower.sessions');
    /* A reload keeps each section folded or open: Account & usage is opened and collapsed again, and Ungrouped, which
       starts open, is collapsed. */
    const ACCOUNT = { rows: [{ label: 'Signed in with', value: 'API key' }] };
    const folds = () => sl.evaluate(() => Object.fromEntries(['account', 'ungrouped'].map((k) => {
      const s = document.querySelector(`.sl-section[data-key="${k}"]`);
      return [k, s && !s.classList.contains('sl-hidden') ? (s.classList.contains('sl-open') ? 'open' : 'collapsed') : 'none'];
    })));
    await src('return src.configure(arg);', { account: ACCOUNT });
    await until(async () => (await folds()).account !== 'none', 10000, 300);
    await slOpen('Account & usage');
    await slHead('Account & usage').click();
    await slOpen('Ungrouped');
    await slHead('Ungrouped').click();
    const foldedBefore = await until(async () => { const f = await folds(); return f.account === 'collapsed' && f.ungrouped === 'collapsed' && f; }, 5000, 200);
    check(!!foldedBefore, 'before the reload Account & usage and Ungrouped are collapsed', foldedBefore || await folds());
    const searchNow = () => sl.evaluate(() => { const b = document.querySelector('.sl-search'), i = b && b.querySelector('input');
      return { open: !!b && !b.classList.contains('sl-hidden') && !!b.offsetParent, text: i ? i.value : null }; });
    await exec('agentTower.searchSessions');
    await until(() => sl.evaluate(() => document.activeElement && document.activeElement.tagName === 'INPUT'), 5000, 200);
    await page.keyboard.type('archive');
    await until(async () => (await searchNow()).text === 'archive', 5000, 200);
    /* The session list's page is not kept while hidden, so showing it again builds a new page in the same extension host. */
    await exec('workbench.view.explorer');
    await sleep(800);
    await showSessions('agentTower.sessions');
    const redrawn = await until(async () => { const s = await searchNow(); return s.open && s.text === 'archive' && s; }, 10000, 300);
    check(!!redrawn, 'hidden and shown again in the same window, the session list keeps its search', redrawn || await searchNow());
    const before = Date.now();
    await call('setTimeout(() => vscode.commands.executeCommand("workbench.action.reloadWindow"), 200); return true;');
    await sleep(2000);
    await page.waitForSelector('.monaco-workbench', { timeout: 90000 });
    await w.hostUp(before);
    await src('return src.addOther(arg);', []);
    await showSessions('agentTower.sessions');
    /* The stand-in agent's conversations and its part of Account & usage are gone with the reload, as its extension
       started again; the list would drop the rows it kept the next time the agent reports its conversations. */
    await conversations(slConvs(slAt));
    await src('return src.configure(arg);', { account: ACCOUNT });
    const foldedAfter = await until(async () => { const f = await folds(); return f.account !== 'none' && f.ungrouped !== 'none' && f; }, 15000, 300);
    check(!!foldedAfter && foldedAfter.account === 'collapsed' && foldedAfter.ungrouped === 'collapsed',
      'after a reload Account & usage and Ungrouped are still collapsed', foldedAfter || await folds());
    await slAway();
    await look('sessions-folds-reload', { expect: 'The list after a reload of the window. Under the filter button, with no search box, the ACCOUNT & USAGE band is collapsed, its chevron pointing right, as it was before the reload, and the UNGROUPED band is collapsed too, with no rows under it. Any other section is a band of its own.' }, sidebarBox());
    await slHead('Ungrouped').click();
    await slWait((r) => r.some((x) => x.shown && /archive/i.test(x.title)) && r.some((x) => x.shown && !/archive/i.test(x.title)));
    const after = await searchNow();
    check(!after.open && after.text === '', 'after a reload it starts with no search, the box closed and every conversation shown', after);
    await src('return src.configure(arg);', { account: null });
  })(); },
};
