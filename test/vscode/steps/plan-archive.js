// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

/* Archive Closed Rows in the Work plan view's title bar (src/plan-archive.js), for a conversation of the Codex
   stand-in whose id has the shape Codex gives one, which the Codex plugin's plan-row.js takes a plan's name to be: it
   can be pressed while the plan shown has closed rows to move; a press opens a modal dialog that says how many rows go
   and where, and Cancel there leaves the plan as it was; Archive moves each closed subtree to the archive beside the
   plan, leaving placeholders in their places and the open rows as they were, says how many it moved, and the view
   lists the same rows as before; with nothing left to move it is greyed out. The conversation and its files go at the
   end. */
module.exports = {
  order: 305,
  window: 'main',
  needs: ['plan-follows-tab'],
  run: (context) => { with (context) return (async () => { 'use strict';
    needs('plan-follows-tab');
    const ID = '5e000000-0000-4000-8000-00000000a7c1';
    const TITLE = 'Archive the closed rows';
    const BUTTON = '#workbench\\.parts\\.sidebar .title-actions .action-label[aria-label="Agent Tower: Archive Closed Rows"]';
    const file = path.join(profile.plans, `${ID}.json`);
    const closed = path.join(profile.plans, 'closed', `${ID}.json`);
    const read = (f) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch (_) { return null; } };
    const at = iso(Date.now() - 60e3);
    writePlan(ID, { nodes: [
      { title: 'Port the importer', state: 'done', since: at, closed: at, children: [{ title: 'Read the old format', state: 'done', since: at, closed: at }] },
      { title: 'Write the exporter', state: 'doing', since: at, children: [
        { title: 'Drop the CSV option', state: 'dropped', since: at, closed: at }, { title: 'Pick the field order', state: 'todo' }] },
      { title: 'Update the changelog', state: 'todo' }] });
    /* Whether the button can be pressed: VS Code greys out a title bar action whose command's enablement is false. */
    const pressable = () => page.locator(BUTTON).first().evaluate((e) => !e.classList.contains('disabled') && e.getAttribute('aria-disabled') !== 'true').catch(() => null);
    try {
      await addConv(conv(ID, TITLE, 'idle', 'stopped'));
      await openConv(ID);
      await showPlanView();
      const before = await until(async () => { const r = await planRows(); return r && r.some((x) => x.title === '2. Write the exporter') && r.map((x) => x.title).sort(); }, 15000, 300);
      check(!!before, 'the Work plan view shows the plan of the conversation in front', await planRows());
      check(!!await until(async () => (await pressable()) === true || null, 10000, 300),
        'with closed rows in the plan shown, Archive Closed Rows in the view\'s title bar can be pressed', await pressable());
      await clearToasts();
      const press = (label) => page.locator('.monaco-dialog-box .dialog-buttons .monaco-button').filter({ hasText: new RegExp(`^${label}$`) }).first().click({ timeout: 10000 });
      const before2 = fs.readFileSync(file, 'utf8');
      await viaUi('agentTower.archiveClosedRows', () => page.locator(BUTTON).first().click({ timeout: 10000 }));
      const asked = await until(dialog, 10000, 200);
      check(!!asked && asked.message === `Archive 3 closed rows of "${TITLE}"?` && asked.detail.includes(`closed${path.sep}${ID}.json`)
        && asked.detail.includes('The Work plan view still shows them in their places') && asked.buttons.includes('Archive') && asked.buttons.includes('Cancel'),
      'a press opens a modal dialog that asks first, with how many rows go and where they go', asked);
      await look('plan-archive-confirm', { expect: `A dialog in the middle of the window: a warning icon, the words Archive 3 closed rows of "${TITLE}"?, under them They move out of the plan file into closed/${ID}.json (with a backslash on Windows), the archive beside it. and The Work plan view still shows them in their places, and no row number changes., and the buttons Archive and Cancel.` },
        page.locator('.monaco-dialog-box').first());
      await press('Cancel');
      await sleep(1500);
      check(fs.readFileSync(file, 'utf8') === before2 && !fs.existsSync(closed) && !await dialog(), 'Cancel leaves the plan as it was and moves nothing', read(file));
      await viaUi('agentTower.archiveClosedRows', () => page.locator(BUTTON).first().click({ timeout: 10000 }));
      check(!!await until(dialog, 10000, 200), 'pressed again, the dialog asks again', await dialog());
      await press('Archive');
      const moved = await until(() => { const p = read(file); return p && p.nodes[0].archived === true && p.nodes[1].children[0].archived === true ? p : null; }, 15000, 300);
      check(!!moved && moved.nodes.length === 3 && !moved.nodes[1].archived && moved.nodes[1].children[1].title === 'Pick the field order' && !moved.nodes[2].archived,
        'a press leaves a placeholder in each closed subtree\'s place and the open rows, the parent of an open row too, as they were', read(file));
      const kept = read(closed);
      check(!!kept && sameList(kept.nodes.map((n) => n.row), ['1', '2.1']), 'the rows moved are in the archive beside the plan under their numbers', kept);
      const said = await toastWith(`Moved 3 closed rows of "${TITLE}" out of its plan into the archive beside it.`);
      check(!!said, 'a notification says how many rows it moved', said || await toasts());
      const after = await until(async () => { const r = await planRows(); return r && sameList(r.map((x) => x.title).sort(), before) && r; }, 10000, 300);
      check(!!after, 'the Work plan view lists the same rows as before', await planRows());
      check(!!await until(async () => (await pressable()) === false || null, 10000, 300), 'with nothing left to move, the button is greyed out', await pressable());
      await look('plan-archive', { expect: `The Agent Tower side bar shows the Work plan of ${TITLE}: rows 2. Write the exporter with its two rows under it, 3. Update the changelog and 1. Port the importer; in the view's title bar four icons, the last of them an archive box, greyed out. A notification says Moved 3 closed rows of "${TITLE}" out of its plan into the archive beside it.`, toasts: true },
        page.locator('#workbench\\.parts\\.sidebar'));
    } finally {
      await dropConv(ID);
      fs.rmSync(file, { force: true });
      fs.rmSync(closed, { force: true });
      await clearToasts();
    }
  })(); },
};
