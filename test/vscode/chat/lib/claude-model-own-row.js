// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Claude Code page's model menu after the program's list drops the model the conversation chose, for
 * test/vscode/chat/run.js, on the stand-in claude program (helper/claude-stand-in.js) with the profile
 * helper/stand-in-profiles/cc-probe-own-row.js: its programs list Sonnet 4.6 until a mark file is written, and Opus 4.1
 * in its place after that. The page keeps the chosen model's row as the Claude Code panel does
 * (chat/src/host/claude-own-model-row.js, chat-panel.js postModels):
 *
 *   picked     Sonnet 4.6, chosen from the first list, is the model in use
 *   kept       a program started for another conversation returns the second list, which this page then shows: Opus
 *              4.1 replaces Sonnet 4.6, and Sonnet 4.6 stays, checked, after the models on offer and before the locked
 *              one, with the model button still naming it
 *   another    Opus 5.5 picked: the menu shows only the second list, Opus 5.5 checked
 *
 * Runs in Dark Modern. The channel setting is restored.
 */
const fs = require('fs');
const path = require('path');
const { kit } = require('./t1-menu');
const { pointerAway } = require('./pointer-away');
const { readMenu } = require('./claude-model-more');
const { SECOND_MARK } = require('../helper/stand-in-profiles/cc-probe-own-row');

const EDITOR = '#workbench\\.parts\\.editor';
const X = 'claude/claude-sonnet-4-6';

/* t: { page, call, check, shot, until, sleep, folder, root } */
async function run(t) {
  const { page, call, check, shot, until, sleep, folder, root } = t;
  const k = kit(t);
  const was = await k.channels();
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (id) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', id);
  const log = path.join(root, 'claude-model-own-row.jsonl');
  let id = '';
  let other = '';
  try {
    await theme('Default Dark Modern');
    await k.standIn('Stand-in own row', 'cc-probe-own-row', log);
    const trust = await k.trust(folder);
    check(!!trust && trust.trusted, 'the workspace folder is trusted for Claude Code, as Claude Code records it', trust);
    const c = await k.open();
    id = c.id;
    let f = c.f;
    if (!check(!!f && (await f.evaluate(() => document.body.dataset.agent)) === 'Claude Code', 'New Claude Code Conversation opens a Claude Code chat page in a tab of its own', c.id)) return;
    await until(() => f.evaluate(() => document.body.classList.contains('vscode-dark')).then((x) => x || null), 15000, 200);
    const menu = () => f.evaluate(readMenu);
    const names = (m) => m.rows.map((r) => r.name);
    const opened = async () => {
      if (!(await menu()).open) { await pointerAway(page, f, until); await f.click('#model'); }
      return until(async () => { const m = await menu(); return m.open && m.rows.length ? m : null; }, 15000, 200);
    };
    const has = (frame, model) => until(() => frame.evaluate((x) => !!document.querySelector(`#modelMenu .model-row[data-model-id="${x}"]`), model).then((y) => y || null), 30000, 300);
    check(!!await has(f, X), 'the program has listed its models, Sonnet 4.6 among them', await menu());

    // OR1. Pick Sonnet 4.6 from the first list.
    const first = await opened();
    if (!check(!!first, 'the model button opens the menu', await menu())) return;
    check(names(first).join(' / ') === 'Default (recommended) / Opus 5.5 / Sonnet 5.5 / Sonnet 4.6 / Haiku 5.5 / Fable 5.2', 'the first list, Sonnet 4.6 in it', names(first));
    await f.click(`#modelMenu .model-row[data-model-id="${X}"]`);
    const picked = await until(async () => { const m = await menu(); return !m.open && m.current === X ? m : null; }, 20000, 300);
    check(!!picked, 'picking Sonnet 4.6 closes the menu and makes it the model in use', await menu());

    // OR2. Another conversation's program lists the second list; this page's menu lists it with Sonnet 4.6 kept.
    fs.writeFileSync(SECOND_MARK(log), 'the programs started from now on list the second list\n');
    const b = await k.open();
    other = b.id;
    check(!!b.f && !!await has(b.f, 'claude/claude-opus-4-1'), 'another conversation\'s program lists the second list, Opus 4.1 in place of Sonnet 4.6', b.id);
    await k.close(other);
    other = '';
    f = await until(() => k.pageOf(id), 30000, 300);
    if (!check(!!f, 'the first conversation\'s page is shown again', id)) return;
    check(!!await has(f, 'claude/claude-opus-4-1'), 'the first conversation now has the second list', await menu());
    const kept = await opened();
    if (check(!!kept, 'its menu opens', await menu())) {
      check(names(kept).join(' / ') === 'Default (recommended) / Opus 5.5 / Sonnet 5.5 / Opus 4.1 / Haiku 5.5 / Sonnet 4.6 / Fable 5.2',
        'Sonnet 4.6 stays in the menu, after the models on offer and before the locked one', names(kept));
      const s = kept.rows.find((r) => r.name === 'Sonnet 4.6');
      check(!!s && s.checked && s.check && !s.locked && !s.disabled, 'checked, as the model in use, and not locked', s);
      check(kept.current === X, 'the model button still shows it as the current model', kept.current);
      const btn = await f.evaluate(() => String((document.getElementById('model') || {}).textContent || '').replace(/\s+/g, ' ').trim());
      check(/^Sonnet 4\.6\b/.test(btn), 'the model button reads Sonnet 4.6', btn);
      await shot('model-own-row-01-kept', { features: ['claude-model-own-row'], part: EDITOR,
        expect: 'The model menu open over the message box in Dark Modern. Its rows top to bottom: "Default (recommended)", "Opus 5.5", "Sonnet 5.5", "Opus 4.1", "Haiku 5.5", "Sonnet 4.6" with a check at its right end, and last "Fable 5.2" in dim grey with a small padlock at the right end. The model button under the box starts with "Sonnet 4.6".' });
    }

    // OR3. Pick another model.
    await f.click('#modelMenu .model-row[data-model-id="claude/opus"]');
    const opus = await until(async () => { const m = await menu(); return !m.open && m.current === 'claude/opus' ? m : null; }, 20000, 300);
    check(!!opus, 'picking Opus 5.5 closes the menu and makes it the model in use', await menu());
    const again = await opened();
    if (check(!!again, 'the menu opens again', await menu())) {
      check(names(again).join(' / ') === 'Default (recommended) / Opus 5.5 / Sonnet 5.5 / Opus 4.1 / Haiku 5.5 / Fable 5.2', 'Sonnet 4.6 is gone once another model is chosen', names(again));
      const o = again.rows.find((r) => r.name === 'Opus 5.5');
      check(!!o && o.checked, 'Opus 5.5 is checked', o);
      await shot('model-own-row-02-another', { features: ['claude-model-own-row'], part: EDITOR,
        expect: 'The model menu opened again: "Default (recommended)", "Opus 5.5" with a check at its right end, "Sonnet 5.5", "Opus 4.1", "Haiku 5.5" and last "Fable 5.2" in dim grey with a padlock; no "Sonnet 4.6" row.' });
    }
    await page.keyboard.press('Escape').catch(() => {});
  } finally {
    await theme(themeWas === undefined ? null : themeWas).catch(() => {});
    if (other) await k.close(other);
    if (id) await k.close(id);
    await k.putBack(was).catch(() => {});
  }
}

module.exports = { run };
