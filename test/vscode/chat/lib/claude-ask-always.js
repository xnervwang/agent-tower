// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The second answer of Claude Code's question card, "Yes, and don't ask again" under Submit answer, as the Claude Code
 * panel's card has it when the program's request suggests something to keep (media/claude-ask-always.js,
 * media/claude-ask-always.css), for test/vscode/chat/run.js on the stand-in claude program (the turn of
 * helper/stand-in-turns/claude-ask-always.js, one question headed Branch, whose last line says what the program was
 * told):
 *   the button     on its own row right under the main button, as wide as it and its words where the main button's
 *                  start, not cut, inside the card and over "Esc to cancel"; it can be pressed before any answer is
 *                  picked; in Dark Modern, Light Modern, Default High Contrast, Default High Contrast Light, and on a
 *                  page 300px wide
 *   what it sends  allow, the answer picked and the stand-in's suggestion as the permission update, from a click and
 *                  from Enter with the focus on it; with nothing picked, allow with no answers and the same update;
 *                  Submit answer on the same card keeps nothing
 *   none           a request that suggests nothing, as the program's own questions are, has no such button
 * Each click and key is followed by waiting for the card to show it, or for the turn's last line; the theme, the layout
 * and the channel setting are put back as they were.
 */
const common = require('./t3-replies-common');
const { widthTo } = require('./editor-room');
const { ASK, toldLine } = require('../helper/stand-in-turns/claude-ask-always');

const [BRANCH] = ASK.questions;
const CARD = '.question.cc-ask.docked:not(.settled)';
const WORDS = "Yes, and don't ask again";
/* What the stand-in suggests keeping for a request that names nothing (helper/claude-stand-in.js UNNAMED). */
const KEPT = [{ type: 'addRules', rules: [], behavior: 'allow', destination: 'session' }];
const THEMES = Object.freeze([
  ['Default Dark Modern', 'vscode-dark', 'dark'],
  ['Default Light Modern', 'vscode-light', 'light'],
  ['Default High Contrast', 'vscode-high-contrast', 'hc'],
  ['Default High Contrast Light', 'vscode-high-contrast-light', 'hcl'],
]);
/* What the program is told, as the turn's last line says it, for the answer `picked` (none for '') and `kept`. */
const told = (picked, kept) => toldLine({ behavior: 'allow', updatedInput: { questions: ASK.questions, ...(picked ? { answers: { [BRANCH.question]: picked } } : {}) }, ...(kept ? { updatedPermissions: kept } : {}) });

/* In the page: the open question card, its main button, its second answer while shown and the hint under them. */
function readAlways() {
  const card = document.querySelector('.question.cc-ask.docked:not(.settled)');
  if (!card || !card.getClientRects().length) return null;
  const rect = (e) => { const b = e.getBoundingClientRect(); return { x: b.left, y: b.top, right: b.right, bottom: b.bottom, w: b.width, h: b.height }; };
  const main = card.querySelector('.perm-actions button.q-submit');
  const always = card.querySelector('.perm-actions button.q-always');
  const hint = card.querySelector('.prompt-hint');
  const shown = !!always && !always.hidden && always.getClientRects().length > 0;
  return {
    request: card.querySelector('.q-submit') ? card.querySelector('.q-submit').dataset.request || '' : '',
    width: document.documentElement.clientWidth,
    card: rect(card),
    main: main ? { ...rect(main), words: (main.firstChild && main.firstChild.nodeType === 3 ? main.firstChild.data : main.textContent).trim(), enabled: !main.disabled, pad: parseFloat(getComputedStyle(main).paddingLeft) } : null,
    always: shown ? { ...rect(always), words: always.textContent.trim(), enabled: !always.disabled, pad: parseFloat(getComputedStyle(always).paddingLeft),
      cut: always.scrollWidth > always.clientWidth + 1 } : null,
    present: !!always,
    hint: hint && !hint.hidden && hint.getClientRects().length ? { ...rect(hint), words: hint.textContent.trim() } : null,
  };
}

/* t: { page, call, check, shot, until, sleep, folder, root } */
async function run(t) {
  const { page, call, check, shot, until } = t;
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (id) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', id);
  const c = await common.open(t, 'ask-always');
  if (!c) return;
  const EDITOR = common.EDITOR;
  const live = async () => (c.f && !c.f.isDetached() ? c.f : c.again(15000));
  try {
    const now = async () => (await live()).evaluate(readAlways).catch(() => null);
    const inTheme = async ([id, kind]) => {
      await theme(id);
      const on = await until(() => c.f.evaluate((k) => document.body.classList.contains(k) && (k !== 'vscode-high-contrast' || !document.body.classList.contains('vscode-high-contrast-light')), kind).catch(() => false), 15000, 200);
      check(!!on, `the page follows ${id}`, await c.f.evaluate(() => document.body.className).catch(() => ''));
    };
    /* How many times line `line` is in the log. */
    const times = async (line) => { const s = await c.state().catch(() => null); return s ? s.log.split(line).length - 1 : 0; };
    let last = '';
    /* A new turn's card, once `test` holds of it. */
    const ask = async (words, test) => {
      await c.send(`[turn:claude-ask-always] ${words}`);
      const r = await until(async () => { const x = await now(); return x && x.request && x.request !== last && test(x) ? x : null; }, 30000, 200);
      if (r) last = r.request;
      return r || now();
    };
    /* Waits for the turn to end with line `line` once more than the `before` times it was in the log. */
    const endsWith = async (line, before) => until(async () => { const s = await c.state().catch(() => null); return s && s.status === 'idle' && s.log.split(line).length - 1 > before ? s : null; }, 30000, 300);
    const toldNow = async () => { const s = await c.state().catch(() => null); const m = s && s.log.match(/Told: \{[^`]*?\}(?= |$)/g); return m ? m[m.length - 1] : s && s.log.slice(-600); };
    const pick = (name) => c.f.locator(`${CARD} label.q-option`, { hasText: name }).first().click();
    const press = () => c.f.locator(`${CARD} .perm-actions button.q-always`).click();
    /* The layout checks of card `r` in place `where`. */
    const laidOut = (r, where) => {
      const a = r && r.always, m = r && r.main;
      check(!!a && a.words === WORDS, `${where}: the card has "${WORDS}"`, r);
      check(!!a && !!m && a.y >= m.bottom - 0.5 && a.y - m.bottom <= 10 && Math.abs(a.x - m.x) <= 0.5 && Math.abs(a.w - m.w) <= 0.5,
        `${where}: it stands on its own row right under ${m ? m.words : 'the main button'}, as wide as it`, r && { main: m, always: a });
      check(!!a && !!m && Math.abs(a.pad - m.pad) <= 0.5 && !a.cut && a.right <= r.card.right + 0.5,
        `${where}: its words start where the main button's do, none cut, inside the card`, r && { main: m, always: a, card: r.card });
      check(!!a && !!r.hint && r.hint.y >= a.bottom - 0.5, `${where}: "${r && r.hint ? r.hint.words : 'Esc to cancel'}" stays under it`, r && { always: a, hint: r.hint });
    };

    // A1. Dark Modern: the button; a click on it after an answer is picked.
    await inTheme(THEMES[0]);
    let r = await ask('Ask one question.', (x) => !!x.always);
    if (!check(!!r && !!r.always, 'the turn asks one question, its card with a second answer under the main button', r)) return;
    laidOut(r, 'Dark Modern');
    check(!!r.always && r.always.enabled && !!r.main && !r.main.enabled, 'with no answer picked the main button waits and the second answer can be pressed', r);
    await shot('claude-ask-always-01-dark', { features: ['claude-ask-always'], part: EDITOR,
      expect: `A Claude Code tab in Dark Modern, the question card "${BRANCH.question}" over the message box with its answers main, release and Other; under them the grey "Submit answer" bar, and right under it, the same width, the words "${WORDS}" on the card's ground, starting where "Submit answer" starts; "Esc to cancel" under that. Not: the two side by side, the words cut, or the second answer missing.` });
    let want = told('main', KEPT);
    let before = await times(want);
    await pick('main');
    await press();
    check(!!(await endsWith(want, before)), `pressed after main is picked, the program is told ${want.slice(6)}`, await toldNow());

    // A2. Light Modern: Enter with the focus on it.
    await inTheme(THEMES[1]);
    r = await ask('Ask one question.', (x) => !!x.always);
    laidOut(r, 'Light Modern');
    await shot('claude-ask-always-02-light', { features: ['claude-ask-always'], part: EDITOR,
      expect: `The same card in Light Modern on a white page: "Submit answer", and right under it "${WORDS}" in dark words on the card's white ground, the same width. Not: the words cut or missing.` });
    want = told('release', KEPT);
    before = await times(want);
    await pick('release');
    await c.f.focus(`${CARD} .perm-actions button.q-always`);
    await page.keyboard.press('Enter');
    check(!!(await endsWith(want, before)), `Enter on it after release is picked tells the program ${want.slice(6)}`, await toldNow());

    // A3. Default High Contrast: pressed with nothing picked.
    await inTheme(THEMES[2]);
    r = await ask('Ask one question.', (x) => !!x.always);
    laidOut(r, 'Default High Contrast');
    await shot('claude-ask-always-03-hc', { features: ['claude-ask-always'], part: EDITOR,
      expect: `The card in Default High Contrast on black: "Submit answer" with a dashed edge, and right under it "${WORDS}" in white inside a thin outline, the same width. Not: the words cut or missing.` });
    want = told('', KEPT);
    before = await times(want);
    await press();
    check(!!(await endsWith(want, before)), `pressed with nothing picked, the program is told ${want.slice(6)}: allowed with no answers, as the panel's card does`, await toldNow());

    // A4. Default High Contrast Light: Submit answer keeps nothing.
    await inTheme(THEMES[3]);
    r = await ask('Ask one question.', (x) => !!x.always);
    laidOut(r, 'Default High Contrast Light');
    await shot('claude-ask-always-04-hcl', { features: ['claude-ask-always'], part: EDITOR,
      expect: `The card in Default High Contrast Light on white: "Submit answer", and right under it "${WORDS}" in black inside a thin outline, the same width. Not: the words cut or missing.` });
    want = told('main', null);
    before = await times(want);
    await pick('main');
    await c.f.locator(`${CARD} .perm-actions button.q-submit`).click();
    check(!!(await endsWith(want, before)), `Submit answer on that card tells the program ${want.slice(6)}: it keeps nothing`, await toldNow());

    // A5. A page 300px wide, in Dark Modern.
    await inTheme(THEMES[0]);
    const w = await widthTo(t, live, 300, { most: 0.8, least: 0.1 });
    await live();
    r = await ask('Ask one question.', (x) => !!x.always);
    check(!!r && Math.abs(r.width - 300) <= 12, 'the page is about 300px wide', { width: r && r.width, laid: w && w.width });
    laidOut(r, 'A page 300px wide');
    await shot('claude-ask-always-05-narrow', { features: ['claude-ask-always'], part: EDITOR,
      expect: `A narrow Claude Code page, the question card over the message box: "Submit answer" and right under it "${WORDS}" in full, on one line or wrapped inside the card, the same width as "Submit answer". Not: the words cut at the card's edge or running out of it.` });
    want = told('main', KEPT);
    before = await times(want);
    await pick('main');
    await press();
    check(!!(await endsWith(want, before)), `on the narrow page too it tells the program ${want.slice(6)}`, await toldNow());

    // A6. A request that suggests nothing, as the program's own questions are.
    r = await ask('none', (x) => !!x.main);
    check(!!r && !!r.main && !r.always, 'a request that suggests nothing to keep has no second answer, only Submit answer', r);
    want = told('main', null);
    before = await times(want);
    await pick('main');
    await c.f.locator(`${CARD} .perm-actions button.q-submit`).click();
    check(!!(await endsWith(want, before)), `and Submit answer tells the program ${want.slice(6)}`, await toldNow());
    common.drewCleanly(check, await c.state(), 'the question card with its second answer');
  } finally {
    await call('await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;').catch(() => {});
    await theme(themeWas || 'Default Dark Modern').catch(() => {});
    await c.close();
  }
}

module.exports = { run, readAlways };
