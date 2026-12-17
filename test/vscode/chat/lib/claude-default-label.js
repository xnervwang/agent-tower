// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The name the model button under a Claude Code page's message box gives the program's Default, for
 * test/vscode/chat/run.js, on the stand-in claude program (lib/t3-replies-common.js) with the profile
 * stand-in-profiles/claude-default-label.js, which lists models as Claude Code lists them on Bedrock: its Default resolves
 * to Opus 5.5's inference profile, and Sonnet is listed by Sonnet 5.5's. As the Claude Code panel's button names it
 * (chat/media/claude-model-name.js):
 *   no model picked        the button reads "Opus 5.5 Medium", the model the Default resolves to, and the list checks
 *                          Default
 *   Sonnet picked          "Sonnet 5.5 Medium", the program having moved to Sonnet 5.5
 *   Default picked again   "Opus 5.5 Medium" again, not "Default Medium", the program having moved to default; the list
 *                          still names the row Default and checks it
 * in a dark theme and then a light one, the button's words the same in both. The channel setting, the theme and the tab
 * are put back as they were.
 */
const fs = require('fs');
const path = require('path');
const common = require('./t3-replies-common');
const { pointerAway } = require('./pointer-away');

const PROFILE = 'claude-default-label';
const DARK = 'Default Dark Modern';
const LIGHT = 'Default Light Modern';
const DEFAULT = 'claude/default';
const SONNET = 'claude/us.anthropic.claude-sonnet-5-5';

/* In the page: the model button's words, the model it is on, the theme, and the model list's rows while it is open. */
function readModel() {
  const b = document.getElementById('model');
  const text = (sel) => { const n = b && b.querySelector(sel); return n ? n.textContent : ''; };
  const menu = document.getElementById('modelMenu');
  const open = !!menu && !menu.hidden;
  return {
    agent: document.body.dataset.agent || '', theme: (document.body.className.match(/vscode-(dark|light|high-contrast)/) || [])[1] || '',
    name: text('.model-name'), effort: text('.model-effort'), words: b ? b.textContent : '', current: b ? b.dataset.current || '' : '', open,
    focus: document.activeElement ? document.activeElement.id || document.activeElement.tagName : '',
    hovered: !!(b && b.closest('.model-pill') && b.closest('.model-pill').matches(':hover')),
    rows: open ? [...menu.querySelectorAll('.model-row')].filter((r) => r.getClientRects().length).map((r) => {
      const n = r.querySelector('.menu-name');
      return { id: r.dataset.modelId || '', name: n ? n.textContent.trim() : '', current: r.classList.contains('current') };
    }) : [],
  };
}

/* t: { page, call, check, shot, until, sleep, folder, root } */
async function run(t) {
  const { page, call, check, shot, until } = t;
  const log = path.join(t.root, 'claude-default-label-control.jsonl');
  const moved = () => { try { return fs.readFileSync(log, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l).model); } catch (_) { return []; } };
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (name) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', name);
  await theme(DARK);
  const c = await common.open(t, 'default-label', { CLAUDE_STAND_IN_PROFILE: PROFILE, CLAUDE_DEFAULT_LABEL_LOG: log });
  if (!c) { await theme(themeWas === undefined ? null : themeWas).catch(() => {}); return; }
  const read = () => c.f.evaluate(readModel);
  /* The page's model state once `ok` holds for it, or null after 20 s. */
  const when = (ok, ms = 20000) => until(async () => { const r = await read().catch(() => null); return r && ok(r) ? r : null; }, ms, 200);
  /* Opens the model list from the button and waits for its rows. */
  const openMenu = async () => {
    await pointerAway(page, c.f, until);
    await c.f.click('#model');
    return when((r) => r.open && r.rows.some((x) => x.id === DEFAULT) && r.rows.some((x) => x.id === SONNET));
  };
  /* Picks model `id` from the open list and waits for the program to have moved to it and the button to say `name`. */
  const pick = async (id, name) => {
    const before = moved().length;
    await c.f.click(`#modelMenu .model-row[data-model-id="${id}"]`);
    const value = id.replace(/^claude\//, '');
    await until(() => (moved().slice(before).includes(value) ? true : null), 15000, 200);
    return when((r) => !r.open && r.current === id && r.name === name && r.effort === ' Medium');
  };
  try {
    // DL1. No model picked: the button names the model the Default resolves to.
    const fresh = await when((r) => r.agent === 'Claude Code' && r.name === 'Opus 5.5' && r.effort === ' Medium');
    check(!!fresh && fresh.current !== DEFAULT, 'with no model picked, the model button reads "Opus 5.5 Medium", the model the Default resolves to, not the Default\'s name',
      fresh || await read());
    const first = await openMenu();
    const firstDefault = first && first.rows.find((r) => r.id === DEFAULT);
    check(!!firstDefault && firstDefault.current && firstDefault.name === 'Default' && first.rows.filter((r) => r.current).length === 1,
      'and the model list checks its Default, the row named Default', first || await read());

    // DL2. Sonnet picked: the button names Sonnet by the model it resolves to.
    const onSonnet = await pick(SONNET, 'Sonnet 5.5');
    check(!!onSonnet && moved().includes(SONNET.replace(/^claude\//, '')), 'Sonnet picked from the list moves the program to Sonnet 5.5 and the button reads "Sonnet 5.5 Medium"',
      { model: onSonnet || await read(), moved: moved() });

    // DL3. Default picked again: the button names the model it resolves to again, not "Default".
    await openMenu();
    const back = await pick(DEFAULT, 'Opus 5.5');
    check(!!back && moved().slice(-1)[0] === 'default' && !/^Default\b/.test(back.words.trim()),
      'Default picked again moves the program to default and the button reads "Opus 5.5 Medium" again, not "Default Medium"', { model: back || await read(), moved: moved() });
    const again = await openMenu();
    const againDefault = again && again.rows.find((r) => r.id === DEFAULT);
    check(!!againDefault && againDefault.current && againDefault.name === 'Default' && !again.rows.some((r) => r.id === SONNET && r.current),
      'the model list still names that row Default and checks it, not Sonnet', again || await read());
    await c.f.press('#modelMenu', 'Escape').catch(() => {});
    await when((r) => !r.open, 5000);
    /* The box has the keyboard and the pointer is away from the button, so that the pictures show it at rest. */
    await c.f.focus('#input');
    await c.f.hover('#input');

    for (const which of [DARK, LIGHT]) {
      const tag = which === DARK ? 'dark' : 'light';
      if (which !== DARK) await theme(which);
      const got = await when((r) => r.theme === tag && !r.open && r.focus === 'input' && !r.hovered);
      check(!!got && got.name === 'Opus 5.5' && got.effort === ' Medium' && got.words.trim() === 'Opus 5.5 Medium',
        `${tag}: after Default was picked again, the button's words are "Opus 5.5 Medium"`, got || await read());
      const opts = { features: ['claude-default-label'], part: common.EDITOR,
        expect: `A Claude Code chat tab in a ${tag} theme, its message box empty and with the keyboard (its orange edge). In the row under the box, after the attach button, the slash button and the context ring, the model button reads "Opus 5.5" followed by "Medium" in quieter words. It does not read "Default Medium", "Default model" or "claude-stand-in-1", and no model list is open.` };
      if (which === DARK) await shot('claude-default-label-01-dark', opts);
      else await shot('claude-default-label-02-light', opts);
    }
  } finally {
    await theme(themeWas === undefined ? null : themeWas).catch(() => {});
    await c.close();
  }
}

module.exports = { run, readModel };
