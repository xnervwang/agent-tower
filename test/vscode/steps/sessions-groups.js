// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

module.exports = {
  order: 700,
  window: 'main',
  needs: ['sessions-rows'],
  run: (context) => { with (context) return (async () => { 'use strict';
    needs('sessions-rows');
    await showSessions('agentTower.sessions');
    await exec('agentTower.newSessionGroup');
    const editing = await until(() => sl.evaluate(() => !!document.querySelector('.sl-head-label.sl-editing')), 8000, 200);
    check(!!editing, 'New Group makes a group and puts its name up for editing');
    await page.keyboard.press('ControlOrMeta+A');
    await page.keyboard.type('Plugins');
    await page.keyboard.press('Enter');
    /* The page writes the typed name into the header at once; the menus take group names from the model, so wait for
       the model that carries the new name before opening one. */
    const made = await until(() => sl.evaluate(() => { const s = [...document.querySelectorAll('.sl-section[data-kind="group"]')].find((x) => x.querySelector('.sl-head-label').textContent === 'Plugins' && x._s && x._s.label === 'Plugins'); return s && s.dataset.key; }), 8000, 200);
    check(!!made, 'and the group gets the name typed', made);
    slGroup = made || '';
    await slRowLoc(SLT.cc).click({ button: 'right' });
    await slItem('Add to Group').click();
    await slItem('Plugins', true).click();
    check(!!await slWait((r) => slFind(r, SLT.cc, slGroup)), 'Add to Group moves a conversation of any agent into it');
    await slRowLoc(SLT.perm).dragTo(slHead('Plugins'));
    const dragged = await slWait((r) => slFind(r, SLT.perm, slGroup), 8000);
    check(!!dragged, 'and so does dragging a row onto the group', dragged && dragged.filter((x) => x.section === slGroup));
    /* Sends dragstart to one row and dragover to another from inside the page and returns the sections lit. */
    const dragOver = (from, onto) => sl.evaluate(([f, o]) => {
      const row = (t) => [...document.querySelectorAll('.sl-row')].find((r) => r.querySelector('.sl-title').textContent === t);
      const a = row(f), b = row(o);
      if (!a || !b) return null;
      window.__slDrag = { a, dt: new DataTransfer() };
      a.dispatchEvent(new DragEvent('dragstart', { bubbles: true, cancelable: true, dataTransfer: window.__slDrag.dt }));
      b.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: window.__slDrag.dt }));
      return [...document.querySelectorAll('.sl-section.sl-drop')].map((s) => s.dataset.key);
    }, [from, onto]);
    const dragEnd = () => sl.evaluate(() => { const d = window.__slDrag; if (d) d.a.dispatchEvent(new DragEvent('dragend', { bubbles: true, dataTransfer: d.dt })); window.__slDrag = null; });
    const litOver = await dragOver(SLT.askrun, SLT.cc);
    const ringsLit = await slRings();
    check(ringsLit.lit >= 1 && !ringsLit.off.length, 'in a group lit by a drag, each dot\'s ring takes the lit colour', ringsLit);
    await look('sessions-drag-group', { expect: 'A drag over the PLUGINS group, sent inside the page, so no pointer or dragged row shows. The PLUGINS header and both of its rows are lit in the drop colour inside a thin outline. No other section is lit.' }, sidebarBox());
    await dragEnd();
    await slRowLoc(SLT.askrun, 'ungrouped').dragTo(slRowLoc(SLT.cc, slGroup));
    const intoRow = await slWait((r) => slFind(r, SLT.askrun, slGroup), 8000);
    check(sameList(litOver || [], [slGroup]) && !!intoRow, 'a row dragged onto a row of another group lights up that group as its header would, and on release it joins the group',
      { litOver, rows: intoRow && intoRow.filter((x) => x.section === slGroup).map((x) => x.title) });
    const litBack = await dragOver(SLT.askrun, SLT.run);
    await dragEnd();
    await slRowLoc(SLT.askrun, slGroup).dragTo(slRowLoc(SLT.run, 'ungrouped'));
    const back = await slWait((r) => slFind(r, SLT.askrun, 'ungrouped'), 8000);
    check(sameList(litBack || [], ['ungrouped']) && !!back, 'and dropped on a row of Ungrouped it goes back there', { litBack, back: !!back });
    await slHead('Plugins').click({ button: 'right' });
    const gm = await slMenu();
    check(!!gm && ['New Conversation in This Group', 'New Group', 'Rename Group', 'Delete Group'].every((x) => gm.includes(x)), 'a group\'s menu offers a new conversation in it, a new group, renaming and deleting it', gm);
    await slItem('New Conversation in This Group').click();
    await look('sessions-menu', { pointer: true, expect: 'The PLUGINS group\'s right-click menu with its first item, New Conversation in This Group, opened, and a submenu listing Claude Code, Codex and OpenCode, each with its logo. Where there is room, the submenu is beside the menu, which shows New Group, Rename Group and Delete Group, and does not cover the item it belongs to. In a side bar too narrow for that, the submenu lies over the right part of the menu, with the start of New Conversation in This Group still in view to its left. If even that does not fit, the submenu replaces the menu, under a first line ‹ New Conversation in This Group, with nothing of the menu showing through.' }, sidebarBox());
    const placed = await sl.evaluate(() => {
      const sub = document.querySelector('.sl-ctx-sub'), item = document.querySelector('.sl-ctx:not(.sl-ctx-sub) .sl-ctx-open');
      if (!sub || !item) return null;
      const a = sub.getBoundingClientRect(), b = item.getBoundingClientRect();
      const covers = a.left < b.right - 2 && a.right > b.left + 2 && a.top < b.bottom && a.bottom > b.top;
      return { inPlace: !!sub.querySelector('.sl-ctx-back'), covers, uncovered: covers ? Math.round(Math.max(a.left - b.left, b.right - a.right)) : Math.round(b.width) };
    });
    if (placed && placed.inPlace) {
      await sl.locator('.sl-ctx-back').click();
      const backTo = await until(() => sl.evaluate(() => { const m = document.querySelector('.sl-ctx:not(.sl-ctx-sub)'); return !document.querySelector('.sl-ctx-sub') && m && m.style.visibility !== 'hidden'
        && [...m.querySelectorAll('.sl-ctx-item')].map((b) => b.textContent.replace('›', '').trim()); }), 5000, 200);
      check(!!backTo && ['New Group', 'Rename Group', 'Delete Group'].every((x) => backTo.includes(x)),
        'in a side bar too narrow for the submenu to sit beside the menu, the submenu replaces the menu, and its first line leads back to it', backTo);
    } else {
      check(!!placed && (!placed.covers || placed.uncovered >= 40), 'a submenu opens beside its menu without covering its item, or, with no room there, covers part of the menu but not the start of its item', placed);
    }
    await slClose();
    await sl.evaluate(() => { const g = document.querySelector('.sl-section[data-key^="group:"]'); if (g) g.scrollIntoView({ block: 'start' }); });
    /* Once the scroll is done, the pointer leaves the list from the group's list padding, where there is no row: the
       webview keeps the pointer's last position, and a row that ends up under it would take the hover. */
    await sl.locator('.sl-section[data-key^="group:"] > .sl-list').hover({ position: { x: 1, y: 1 } });
    await page.mouse.move(5, 5);
    await sleep(300);
    const edges = await slLabelEdges();
    check(inLine(edges) && edges.some((e) => e.icon && e.key === slGroup) && edges.some((e) => e.icon && e.key === 'ungrouped') && edges.some((e) => e.icon && e.key === 'archived'),
      'the label of each section header starts at the same place, after its icon: a group\'s folder, the list of Ungrouped and the archive box of Archived sessions', edges);
    await look('sessions-groups', { expect: 'The list scrolled down to its group, so that the New bar, the filter button and any Recently closed section above it are out of view. At the top of the view, a PLUGINS section (a folder icon, count 2) holding A Claude Code conversation and Waits for a permission in either order, then UNGROUPED below it and perhaps ARCHIVED SESSIONS below that; each section header is a band with a line above and below. UNGROUPED has a small list icon (three lines with a dot before each) and ARCHIVED SESSIONS an archive box icon after their arrow, drawn in the same thin line and size as the folder icon, so PLUGINS, UNGROUPED and ARCHIVED SESSIONS begin in the same column. The PLUGINS header may have a blue focus outline instead, since it was named from the keyboard.' }, sidebarBox());
    /* A conversation of the group closed in this window is in Recently closed too, and its row in the group has the grey
       stripe of one closed here lately. */
    await openConv('sl-perm');
    await frontIs(SLT.perm);
    await src('return src.close(arg);', 'sl-perm');
    const closedInGroup = await slWait((r) => !!slFind(r, SLT.perm, 'closed') && (slFind(r, SLT.perm, slGroup) || {}).stripe === 'closed' && !slFind(r, SLT.perm, 'ungrouped'));
    check(!!closedInGroup, 'a conversation of a group closed in this window is in Recently closed, and its row stays in the group with the grey stripe',
      closedInGroup ? closedInGroup.filter((r) => r.title === SLT.perm) : await slRows().catch(() => null));
    /* A group that holds conversations goes only once its modal is answered (src/session-list.js deleteGroup): Cancel
       leaves it as it was, Delete removes it. */
    const askDelete = async () => {
      await slHead('Plugins').click({ button: 'right' });
      await slItem('Delete Group').click();
      return until(dialog, 8000, 200);
    };
    const asked = await askDelete();
    check(!!asked && asked.message === 'Delete group \u201cPlugins\u201d?' && asked.detail === 'Only the group is deleted. Its 2 conversations move to Ungrouped.'
      && sameList(asked.buttons.slice().sort(), ['Cancel', 'Delete']), 'Delete Group on a group that holds conversations asks first, saying they move to Ungrouped', asked);
    await page.locator('.monaco-dialog-box .dialog-buttons .monaco-button').filter({ hasText: /^Cancel$/ }).first().click();
    await sleep(500);
    check(!await dialog() && !!slFind(await slRows(), SLT.cc, slGroup), 'Cancel leaves the group and its conversations as they were');
    if (await askDelete()) await page.locator('.monaco-dialog-box .dialog-buttons .monaco-button').filter({ hasText: /^Delete$/ }).first().click();
    check(!!await slWait((r) => slFind(r, SLT.cc, 'ungrouped') && slFind(r, SLT.perm, 'ungrouped')), 'Delete Group puts its conversations back in Ungrouped');
  })(); },
};
