// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The model menu of a Claude Code page when the program lists models as it does for a claude.ai account, for
 * test/vscode/chat/run.js, on the stand-in claude program (helper/claude-stand-in.js) with the profile
 * helper/stand-in-profiles/cc-probe-more-models.js. Its list has an alias's row early on, three rows marked overflow
 * (one of them disabled) and two models the account cannot use, one of them marked overflow. The menu shows them as the
 * panel's menu does (chat/media/claude-model-more.js, chat.js renderModelMenu, claudeModelRow, activateModelRow):
 *
 *   the order       the models on offer, the alias's row after them, then the locked ones
 *   More models     the rows marked overflow folded into it, last, shut; a click opens it, the folded rows after it,
 *                   the row lit and named "More models, expanded"
 *   locked          the two models the account cannot use marked disabled, with a lock where the check goes, their
 *                   names in the menu's quiet ink; a click or Enter on one picks nothing and the menu stays open
 *   a folded row    picked once More models is open, it is the model in use; when the menu opens again it is checked
 *                   in its place above More models, which is shut again
 *
 * In Dark Modern. The channel setting is put back as it was.
 */
const path = require('path');
const { kit } = require('./t1-menu');
const { pointerAway } = require('./pointer-away');

const EDITOR = '#workbench\\.parts\\.editor';

/* In the page: the menu, whether it is open, the model button's model, and for each row of its list its name (a
   model's) or words (More models'), whether it is the More models row and that row's state, whether it is checked,
   lit, locked or marked disabled, whether it has a lock or a check, and the colour of its name and of its line. */
function readMenu() {
  const menu = document.getElementById('modelMenu');
  const btn = document.getElementById('model');
  const vis = (e) => !!e && e.getClientRects().length > 0;
  const rows = menu ? [...menu.querySelectorAll('.model-list .model-row, .model-list .model-more')].filter(vis).map((r) => {
    const name = r.querySelector('.menu-name');
    const desc = r.querySelector('.menu-desc');
    return { name: (name ? name.textContent : r.textContent).trim(), more: r.classList.contains('model-more'), state: r.dataset.moreModels || '',
      label: r.getAttribute('aria-label') || '', checked: r.classList.contains('current'), lit: r.classList.contains('active'),
      locked: r.classList.contains('model-locked'), disabled: r.getAttribute('aria-disabled') === 'true', lock: !!r.querySelector('.model-lock'), check: !!r.querySelector('.model-check'),
      ink: name ? getComputedStyle(name).color : '', quiet: desc ? getComputedStyle(desc).color : '' };
  }) : [];
  return { open: !!menu && !menu.hidden, current: btn ? btn.dataset.current || '' : '', rows };
}

/* t: { page, call, check, shot, until, sleep, folder, root } */
async function run(t) {
  const { page, call, check, shot, until, sleep, folder, root } = t;
  const k = kit(t);
  const was = await k.channels();
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (id) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', id);
  const log = path.join(root, 'claude-model-more.jsonl');
  let id = '';
  try {
    await theme('Default Dark Modern');
    await k.standIn('Stand-in more models', 'cc-probe-more-models', log);
    const trust = await k.trust(folder);
    check(!!trust && trust.trusted, 'Claude Code reports the workspace folder as trusted', trust);
    const c = await k.open();
    id = c.id;
    const f = c.f;
    if (!check(!!f && (await f.evaluate(() => document.body.dataset.agent)) === 'Claude Code', 'New Claude Code Conversation opens a Claude Code chat page in a tab of its own', c.id)) return;
    await until(() => f.evaluate(() => document.body.classList.contains('vscode-dark')).then((x) => x || null), 15000, 200);
    const menu = () => f.evaluate(readMenu);
    const names = (m) => m.rows.map((r) => r.name);
    const opened = async () => {
      if (!(await menu()).open) { await pointerAway(page, f, until); await f.click('#model'); }
      return until(async () => { const m = await menu(); return m.open && m.rows.length ? m : null; }, 15000, 200);
    };
    /* Wait for the program's list, locked models included, to reach the page. */
    const listed = await until(() => f.evaluate(() => !!document.querySelector('#modelMenu .model-row[data-model-id="claude/fable"]')).then((x) => x || null), 30000, 300);
    check(!!listed, 'the program has listed its models, including the ones the account cannot use', await menu());

    // MM1. The menu as it first opens, More models shut.
    const shut = await opened();
    if (!check(!!shut, 'the model button opens the menu', await menu())) return;
    check(names(shut).join(' / ') === 'Default (recommended) / Opus 5.5 / Sonnet 5.5 / Haiku 5.5 / Opus Plan Mode / Fable 5.2 / More models',
      'the models on offer in the program\'s order, the alias\'s row after them, the locked one, and the rows marked overflow folded into More models, last', names(shut));
    const more = shut.rows.find((r) => r.more);
    check(!!more && more.state === 'shut' && more.label === 'More models, collapsed', 'More models is shut, and a screen reader hears it as collapsed', more);
    const fable = shut.rows.find((r) => r.name === 'Fable 5.2');
    check(!!fable && fable.locked && fable.disabled && fable.lock && !fable.check && !fable.checked, 'a model the account cannot use is marked disabled, with a lock where the check goes', fable);
    check(!!fable && fable.ink === fable.quiet, 'its name in the menu\'s quiet ink, as its line', fable);
    const opus = shut.rows.find((r) => r.name === 'Opus 5.5');
    check(!!opus && !opus.locked && !opus.disabled && !opus.lock && opus.ink !== opus.quiet, 'a model on offer: no lock, its name in the menu\'s ink', opus);
    await shot('model-more-01-shut', { features: ['claude-model-more'], part: EDITOR,
      expect: 'The model menu open over the message box in Dark Modern. Its rows top to bottom: "Default (recommended)", "Opus 5.5", "Sonnet 5.5", "Haiku 5.5", "Opus Plan Mode", "Fable 5.2" and last "More models" with a small chevron pointing down after the words. "Fable 5.2" and its line are in a dim grey with a small padlock at the right end of the row where a check would be; "More models" is in the same dim grey. One row (Default) has a check at its right end.' });

    // MM2. A click on More models opens it: the folded rows appear after it, and the row stays lit and is named
    // expanded.
    await f.click('#modelMenu .model-more');
    const open = await until(async () => { const m = await menu(); const r = m.rows.find((x) => x.more); return r && r.state === 'open' ? m : null; }, 10000, 200);
    if (check(!!open, 'a click on More models opens it and keeps the menu open', await menu())) {
      check(names(open).join(' / ') === 'Default (recommended) / Opus 5.5 / Sonnet 5.5 / Haiku 5.5 / Opus Plan Mode / Fable 5.2 / More models / Opus 4.1 / Sonnet 4.6 / Haiku 4.5 / Opus 4',
        'the folded rows after it in the program\'s order, the locked one marked overflow with them', names(open));
      const r = open.rows.find((x) => x.more);
      check(r.lit && r.label === 'More models, expanded', 'More models stays lit, named expanded', r);
      const opus4 = open.rows.find((x) => x.name === 'Opus 4');
      check(!!opus4 && opus4.locked && opus4.lock, 'a folded model the account cannot use is locked too', opus4);
      await shot('model-more-02-open', { features: ['claude-model-more'], part: EDITOR,
        expect: 'The same menu with More models open: under "More models", whose chevron now points up, the rows "Opus 4.1", "Sonnet 4.6", "Haiku 4.5" and "Opus 4"; "Opus 4" in dim grey with a padlock at the right. The list keeps the height it had and scrolls; "More models" is lit.' });
    }

    // MM3. A locked row cannot be picked: after a click on it, or Enter while it is lit, the menu stays open on the
    // same model.
    const before = (await menu()).current;
    /* Forced: Playwright refuses to click an element marked aria-disabled, which a pointer can still click. */
    await f.click('#modelMenu .model-row.model-locked[data-model-id="claude/fable"]', { force: true });
    await sleep(800);
    const clicked = await menu();
    check(clicked.open && clicked.current === before, 'a click on a locked model leaves the menu open and the model as it was', { before, clicked: { open: clicked.open, current: clicked.current } });
    const litRow = clicked.rows.find((x) => x.lit);
    check(!!litRow && litRow.name === 'Fable 5.2', 'the pointer lights it, as any row', litRow);
    await page.keyboard.press('Enter');
    await sleep(800);
    const entered = await menu();
    check(entered.open && entered.current === before, 'Enter on it does not pick it either; the menu stays open', { open: entered.open, current: entered.current });

    // MM4. Picking a folded row makes it the model in use; when the menu opens again, that row sits in its place above
    // More models, which is shut.
    await f.click('#modelMenu .model-row[data-model-id="claude/claude-sonnet-4-6"]');
    const picked = await until(async () => { const m = await menu(); return !m.open && m.current === 'claude/claude-sonnet-4-6' ? m : null; }, 20000, 300);
    check(!!picked, 'picking a folded row closes the menu and makes it the model in use', await menu());
    const again = await opened();
    if (check(!!again, 'the menu opens again', await menu())) {
      check(names(again).join(' / ') === 'Default (recommended) / Opus 5.5 / Sonnet 5.5 / Sonnet 4.6 / Haiku 5.5 / Opus Plan Mode / Fable 5.2 / More models',
        'the model in use stays in its place, out of the fold, the others folded again', names(again));
      const s = again.rows.find((x) => x.name === 'Sonnet 4.6');
      const m = again.rows.find((x) => x.more);
      check(!!s && s.checked && !!m && m.state === 'shut', 'it is checked, and More models is shut again', { s, m });
      await shot('model-more-03-picked', { features: ['claude-model-more'], part: EDITOR,
        expect: 'The model menu opened again: "Sonnet 4.6" with a check at its right end, between "Sonnet 5.5" and "Haiku 5.5"; "More models" last with its chevron pointing down; no "Opus 4.1" or "Haiku 4.5" row.' });
    }
    await page.keyboard.press('Escape').catch(() => {});
  } finally {
    await theme(themeWas === undefined ? null : themeWas).catch(() => {});
    if (id) await k.close(id);
    await k.putBack(was).catch(() => {});
  }
}

module.exports = { run, readMenu };
