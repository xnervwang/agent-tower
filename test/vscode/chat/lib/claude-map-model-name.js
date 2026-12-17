// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The model the Agent map's card of a Claude Code conversation names after "Main agent", for test/vscode/chat/run.js,
 * on the stand-in claude program (lib/t3-replies-common.js) with the profile stand-in-profiles/claude-default-label.js,
 * which lists models as Claude Code lists them on Bedrock: its Default resolves to Opus 5.5's inference profile, and
 * Sonnet is listed by Sonnet 5.5's. As the Claude Code panel's card names it, by the name the model button gives it
 * (media/chat.js mapModelName):
 *   no model picked        "Main agent · Opus 5.5", the model the Default resolves to
 *   Sonnet picked          "Main agent · Sonnet 5.5"
 *   Default picked again   "Main agent · Opus 5.5" again, not "Main agent · Default"
 * The map is opened with /tasks each time and closed with its close button. With Default picked again it is drawn in a
 * dark theme and then a light one: the model's name in the dialog's quiet ink (--cc-dialog-quiet), as the rest of the
 * card's second line and as the Claude Code panel's new look draws that line. The channel setting, the theme and the tab
 * are put back as they were.
 */
const fs = require('fs');
const path = require('path');
const common = require('./t3-replies-common');
const { readModel } = require('./claude-default-label');
const { pointerAway } = require('./pointer-away');

const PROFILE = 'claude-default-label';
const DARK = 'Default Dark Modern';
const LIGHT = 'Default Light Modern';
const DEFAULT = 'claude/default';
const SONNET = 'claude/us.anthropic.claude-sonnet-5-5';

/* In the page: the map's dialog, this conversation's card in it, the parts of the card's second line (without the dots
   between them), the ink of its model part and the ink the dialog's quiet ink resolves to. */
function readCard() {
  const text = (n) => (n ? n.textContent.replace(/\s+/g, ' ').trim() : '');
  const bg = document.getElementById('background');
  const dlg = bg ? bg.querySelector('.map-dialog') : null;
  const card = dlg ? dlg.querySelector('.map-section.map-me .map-card') : null;
  const meta = card ? card.querySelector('.map-meta') : null;
  const parts = meta ? [...meta.querySelectorAll(':scope > .map-part')] : [];
  const partText = (p) => [...p.childNodes].filter((n) => !(n.classList && n.classList.contains('map-sep'))).map((n) => n.textContent).join('').trim();
  const probe = document.createElement('span');
  probe.style.color = 'var(--cc-dialog-quiet)';
  document.body.append(probe);
  const want = getComputedStyle(probe).color;
  probe.remove();
  return {
    open: !!dlg && !!bg && bg.open, theme: (document.body.className.match(/vscode-(dark|light|high-contrast)/) || [])[1] || '',
    title: dlg ? text(dlg.querySelector('.map-top .map-title')) : '', name: card ? text(card.querySelector('.map-name')) : '',
    meta: text(meta), parts: parts.map(partText), ink: parts[1] ? getComputedStyle(parts[1]).color : '', want,
    focus: document.activeElement ? document.activeElement.className || document.activeElement.tagName : '',
  };
}

/* t: { page, call, check, shot, until, sleep, folder, root } */
async function run(t) {
  const { page, call, check, shot, until } = t;
  const log = path.join(t.root, 'claude-map-model-name-control.jsonl');
  const moved = () => { try { return fs.readFileSync(log, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l).model); } catch (_) { return []; } };
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (name) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', name);
  await theme(DARK);
  const c = await common.open(t, 'map-model-name', { CLAUDE_STAND_IN_PROFILE: PROFILE, CLAUDE_DEFAULT_LABEL_LOG: log });
  if (!c) { await theme(themeWas === undefined ? null : themeWas).catch(() => {}); return; }
  const model = () => c.f.evaluate(readModel);
  const card = () => c.f.evaluate(readCard);
  /* The page's model state, or the map's, once `ok` holds for it; null after `ms`. */
  const when = (read, ok, ms = 20000) => until(async () => { const r = await read().catch(() => null); return r && ok(r) ? r : null; }, ms, 200);
  /* Picks model `id` from the model list and waits for the program to have moved to it and the button to say `name`. */
  const pick = async (id, name) => {
    await pointerAway(page, c.f, until);
    await c.f.click('#model');
    await when(model, (r) => r.open && r.rows.some((x) => x.id === id));
    const before = moved().length;
    await c.f.click(`#modelMenu .model-row[data-model-id="${id}"]`);
    const value = id.replace(/^claude\//, '');
    await until(() => (moved().slice(before).includes(value) ? true : null), 15000, 200);
    return when(model, (r) => !r.open && r.current === id && r.name === name);
  };
  /* Opens the map with /tasks and waits for this conversation's card to name a model. */
  const openMap = async () => {
    await c.f.fill('#input', '/tasks');
    await c.f.press('#input', 'Enter');
    return when(card, (r) => r.open && r.title === 'Agent map' && r.parts.length >= 2);
  };
  const closeMap = async () => {
    await c.f.click('#background .map-close').catch(() => {});
    return when(card, (r) => !r.open, 10000);
  };
  try {
    // MM1. No model picked: the card names the model the Default resolves to.
    const fresh = await when(model, (r) => r.agent === 'Claude Code' && r.name === 'Opus 5.5');
    check(!!fresh, 'with no model picked, the model button names the model the Default resolves to, "Opus 5.5"', fresh || await model());
    const m1 = await openMap();
    check(!!m1 && m1.parts[0] === 'Main agent' && m1.parts[1] === 'Opus 5.5',
      '/tasks opens the Agent map, and this conversation\'s card reads "Main agent · Opus 5.5", as the model button names the model', m1 || await card());
    check(!!(await closeMap()), 'the map closes from its close button', await card());

    // MM2. Sonnet picked: the card names Sonnet by the model it resolves to.
    const onSonnet = await pick(SONNET, 'Sonnet 5.5');
    check(!!onSonnet, 'Sonnet picked from the model list moves the program to Sonnet 5.5, and the button reads "Sonnet 5.5"', { model: onSonnet || await model(), moved: moved() });
    const m2 = await openMap();
    check(!!m2 && m2.parts[0] === 'Main agent' && m2.parts[1] === 'Sonnet 5.5', 'and the card reads "Main agent · Sonnet 5.5", not "Main agent · Sonnet"', m2 || await card());
    await closeMap();

    // MM3. Default picked again: the card names the model it resolves to again, not "Default".
    const back = await pick(DEFAULT, 'Opus 5.5');
    check(!!back && moved().slice(-1)[0] === 'default', 'Default picked again moves the program to default, and the button reads "Opus 5.5" again',
      { model: back || await model(), moved: moved() });
    const m3 = await openMap();
    check(!!m3 && m3.parts[0] === 'Main agent' && m3.parts[1] === 'Opus 5.5' && !m3.parts.includes('Default'),
      'with Default picked again the card reads "Main agent · Opus 5.5", not "Main agent · Default"', m3 || await card());

    const inks = {};
    for (const which of [DARK, LIGHT]) {
      const tag = which === DARK ? 'dark' : 'light';
      if (which !== DARK) await theme(which);
      await pointerAway(page, c.f, until);
      const got = await when(card, (r) => r.theme === tag && r.open && r.parts[1] === 'Opus 5.5' && !!r.want);
      inks[tag] = got ? got.ink : '';
      check(!!got && got.ink === got.want, `${tag}: the card's model name is in the dialog's quiet ink, ${got ? got.want : '?'}`, got || await card());
      const opts = { features: ['claude-map-model-name'], part: common.EDITOR,
        expect: `A Claude Code chat tab in a ${tag} theme, dimmed, with the Agent map open near the top of it: the title "Agent map" and a close cross, and with no section heading this conversation's row. Its second line, in quieter grey words than its title, reads "Main agent · Opus 5.5 · 0 tokens in context". It does not read "Main agent · Default", "Default model" or "claude-stand-in-1", and no model list is open.` };
      if (which === DARK) await shot('claude-map-model-name-01-dark', opts);
      else await shot('claude-map-model-name-02-light', opts);
    }
    check(!!inks.dark && !!inks.light && inks.dark !== inks.light, 'the ink follows the theme: the dark and the light one differ', inks);
    await closeMap();
  } finally {
    await theme(themeWas === undefined ? null : themeWas).catch(() => {});
    await c.close();
  }
}

module.exports = { run, readCard };
