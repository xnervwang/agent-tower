// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

/* The Resources view in the Conversations panel: the registrations of the conversation selected in the Conversations view
   beside it, or with none selected, of the one in front, each with Remove Now and Unregister. It is in the panel only while some conversation on this machine has registered something
   (src/resources-view.js). VS Code gives each view of a panel at least 200 pixels across and lays a view it has no
   room for past the panel's right edge, out of sight. A look run's window is 800 pixels wide, and beside the side bar
   the session list's steps leave 300 pixels wide the maximized panel is too narrow for three views, so the side bar is
   closed while the view is looked at. */
module.exports = {
  order: 740,
  window: 'main',
  needs: ['sessions-rows'],
  run: (context) => { with (context) return (async () => { 'use strict';
    needs('sessions-rows');
    const inPanel = () => page.evaluate(() => [...document.querySelectorAll('[id="workbench.parts.panel"] .pane > .pane-header')]
      .some((h) => (h.getAttribute('aria-label') || '').startsWith('Resources Section')));
    /* Where the panel and each of its views are drawn, and whether the Resources view and its rows are inside the panel
       and the window. */
    const drawn = () => page.evaluate(() => {
      const part = document.getElementById('workbench.parts.panel');
      if (!part || !part.offsetParent) return null;
      const p = part.getBoundingClientRect(), right = Math.min(p.right, innerWidth);
      const box = (r) => ({ left: Math.round(r.left), right: Math.round(r.right) });
      const panes = [...part.querySelectorAll('.pane')].filter((e) => e.offsetParent).map((e) => {
        const h = e.querySelector(':scope > .pane-header');
        return Object.assign({ view: ((h && h.getAttribute('aria-label')) || '').replace(/ Section\b.*$/, '') }, box(e.getBoundingClientRect()),
          { rows: [...e.querySelectorAll('.monaco-list-row')].map((r) => box(r.getBoundingClientRect())) });
      });
      const res = panes.find((x) => x.view === 'Resources');
      return { panel: box(p), window: innerWidth, panes,
        inside: !!res && res.right - res.left >= 100 && res.left >= p.left - 1 && res.right <= right + 1 && res.rows.length > 0 && res.rows.every((r) => r.left >= res.left - 1 && r.right <= right + 1) };
    });
    await showConversations();
    check(!!await until(async () => !await inPanel() || null, 15000, 300), 'with nothing registered on this machine, the Conversations panel has no Resources view');
    const keep = fs.mkdtempSync(path.join(os.tmpdir(), 'tower-keep-'));
    const drop = fs.mkdtempSync(path.join(os.tmpdir(), 'tower-drop-'));
    const file = registerResources('codex', 'sl-quiet', [[keep, 'dir'], [drop, 'dir']]);
    const pick = fs.mkdtempSync(path.join(os.tmpdir(), 'tower-pick-'));
    const picked = registerResources('codex', 'sl-run', [[pick, 'dir']]);
    await openConv('sl-quiet');
    await frontIs(SLT.quiet);
    await showConversations();
    check(!!await until(inPanel, 15000, 300), 'once a conversation has registered something, the Resources view is in the panel');
    const before = await drawn();
    const sideOpen = await page.evaluate(() => { const b = document.getElementById('workbench.parts.sidebar'); return !!b && b.offsetWidth > 0; });
    try {
      if (sideOpen) { await exec('workbench.action.closeSidebar'); await sleep(500); }
      await exec('agentTower.resources.focus');
      const rows = await until(async () => { const r = await treeRows('agentTower.resources'); return r && r.length === 2 && r; }, 10000, 300);
      check(!!rows && rows.map((r) => r.title).sort().join('|') === [path.basename(keep), path.basename(drop)].sort().join('|') && rows.every((r) => /^dir · /.test(r.description)),
        'the Resources view lists what the conversation in front registered, each by its folder\'s name with its kind and size', rows);
      const at = await until(async () => { const g = await drawn(); return g && g.inside && g; }, 5000, 300);
      check(!!at, 'and it is drawn inside the panel beside Conversations and Answer, its rows in view', { before, after: at || await drawn() });
      /* The last row: the hover box its folder's path opens in goes under it, where it covers no other row. */
      const row = rowLoc('agentTower.resources', rows ? rows[rows.length - 1].title : path.basename(drop));
      await row.hover().catch(() => {});
      const buttons = await until(() => row.locator('.action-label').evaluateAll((l) => l.filter((e) => e.offsetParent).map((e) => e.getAttribute('aria-label') || ''))
        .then((b) => b.length === 2 && b).catch(() => null), 3000, 200);
      check(!!buttons && sameList(buttons, ['Agent Tower: Remove Now', 'Agent Tower: Unregister']), 'the row under the pointer has Remove Now and Unregister at its end', buttons);
      await look('resources-view', { pointer: true, expect: 'The Conversations panel with three views side by side: Conversations, Answer and a third, RESOURCES, listing two folders by name with a folder icon, the first described as "dir · 0 B". The second is under the pointer and highlighted, with a trash button and an X button at its end, which may leave room for only the start of its description. A hover box with that folder\'s path and when it was registered may show under it, over no other row.' },
        page.locator('[id="workbench.parts.panel"]'));
      /* A conversation's row selected in the Conversations view: the view lists what that one registered. Escape in the
         list clears the selection, and the view goes back to the one in front. */
      await rowLoc('agentTower.conversations', SLT.run).click();
      const chosen = await until(async () => { const r = await treeRows('agentTower.resources'); return r && r.length === 1 && r[0].title === path.basename(pick) && r; }, 10000, 300);
      check(!!chosen, 'with a conversation\'s row selected in the Conversations view, the Resources view lists what that conversation registered, not the one in front',
        chosen || { resources: await treeRows('agentTower.resources'), conversations: await convRows() });
      await exec('agentTower.conversations.focus');
      await sleep(300);
      await page.keyboard.press('Escape');
      const back = await until(async () => { const r = await treeRows('agentTower.resources'); return r && r.length === 2 && r; }, 10000, 300);
      const cleared = (await convRows() || []).filter((r) => r.selected).map((r) => r.title);
      check(!!back && back.map((r) => r.title).sort().join('|') === [path.basename(keep), path.basename(drop)].sort().join('|') && !cleared.length,
        'with no row selected there any more, it lists what the conversation in front registered again', { resources: back || await treeRows('agentTower.resources'), selected: cleared });
      fs.rmSync(picked, { force: true });
      fs.rmSync(pick, { recursive: true, force: true });
      await exec('agentTower.resources.unregister', { path: keep });
      const one = await until(async () => { const r = await treeRows('agentTower.resources'); return r && r.length === 1 && r; }, 8000, 300);
      check(!!one && one[0].title === path.basename(drop) && fs.existsSync(keep), 'Unregister takes it off the list and leaves it on disk', one);
      const removing = exec('agentTower.resources.removeNow', { path: drop });
      const d = await until(dialog, 8000, 200);
      check(!!d && d.text.includes(`Remove ${drop} now?`) && sameList(d.buttons.slice().sort(), ['Cancel', 'Remove']), 'Remove Now asks first', d);
      await page.locator('.monaco-dialog-box .dialog-buttons .monaco-button').filter({ hasText: /^Remove$/ }).first().click();
      await removing;
      check(!!await until(() => !fs.existsSync(drop) && !fs.existsSync(file), 8000, 300), 'and on Remove it goes, and so does the registration left empty');
      check(!!await until(async () => !await inPanel() || null, 15000, 300), 'with nothing registered any more, the Resources view leaves the panel');
    } finally {
      if (sideOpen) { await exec('workbench.action.toggleSidebarVisibility').catch(() => {}); await sleep(500); }
    }
    fs.rmSync(keep, { recursive: true, force: true });
    await src('return src.close(arg);', 'sl-quiet');
  })(); },
};
