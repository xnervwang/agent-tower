// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The effort in a Claude Code conversation's model popup while the program has not said the level it applies, and for
 * a model whose entry leaves supportsEffort out, for test/vscode/chat/run.js, on the stand-in claude program
 * (helper/claude-stand-in.js) with the profile helper/stand-in-profiles/claude-effort-auto.js. As the Claude Code
 * panel's new look draws them (chat/media/effort-slider.js, src/engines/claude/conversation.js options()):
 *
 *   no level said   "Effort (Auto)" beside the slider, which has the five levels alone: five dots, no dot for Auto,
 *                   the knob on the first (2px in) and the fill round it (18px), no dot passed, the dots in the menu's
 *                   quiet ink at 40%; read as level 1 of 5, Low; in Dark Modern and in Light Modern
 *   Left on it      takes Low, the first level, and the slider keeps the keys
 *   no field        the model whose entry leaves supportsEffort out: its button names it alone, with no level, and the
 *                   popup has no Effort row; Default picked again has its Effort row back
 *
 * Every colour is compared with the colour the panel's formula gives from the theme's colours (claude-effort-slider.js
 * FORMULAS), a channel off by one at most; every length within half a pixel. The theme and the channel setting are put
 * back as they were.
 */
const path = require('path');
const { kit } = require('./t1-menu');
const { inks } = require('./claude-styleset');
const { readSlider, FORMULAS } = require('./claude-effort-slider');
const SP = require('./screen-px');
const { pointerAway } = require('./pointer-away');

const EDITOR = '#workbench\\.parts\\.editor';
const THEMES = Object.freeze([['dark', 'Default Dark Modern', 'vscode-dark'], ['light', 'Default Light Modern', 'vscode-light']]);
const DEFAULT = 'claude/default';
const QUICK = 'claude/stand-in-quick';

const same = (a, b) => !!a && !!b && a.slice(0, 3).every((v, i) => Math.abs(v - b[i]) <= 1) && Math.abs(a[3] - b[3]) <= 0.01;
/* A length as the screen draws it: within one screen pixel too where the window is zoomed out (screen-px.js). */
let PX = 1;
const near = (a, b, d = 0.5) => SP.near(a, b, PX, d);

/* In the page: the model button's name and level, the model it is on, and whether the popup is open with its Effort row. */
function readPill() {
  const b = document.getElementById('model');
  const menu = document.getElementById('modelMenu');
  const box = menu && menu.querySelector('.model-effort-box');
  const text = (sel) => { const n = b && b.querySelector(sel); return n ? n.textContent : null; };
  return { name: text('.model-name'), effort: text('.model-effort'), current: b ? b.dataset.current || '' : '', open: !!menu && !menu.hidden,
    effortRow: !!box && !box.hidden && box.getClientRects().length > 0, label: box ? (box.querySelector('.model-effort-label') || {}).textContent || '' : '' };
}

/* t: { page, call, check, shot, until, sleep, folder, root } */
async function run(t) {
  PX = await SP.screenPx(t.page);
  const { page, call, check, shot, until, folder, root } = t;
  const k = kit(t);
  const was = await k.channels();
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (id) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', id);
  const log = path.join(root, 'claude-effort-auto.jsonl');
  let id = '';
  try {
    await k.standIn('Stand-in effort auto', 'claude-effort-auto', log);
    const trust = await k.trust(folder);
    check(!!trust && trust.trusted, 'the workspace folder is trusted for Claude Code, as Claude Code records it', trust);
    const c = await k.open();
    id = c.id;
    const f = c.f;
    if (!check(!!f && (await f.evaluate(() => document.body.dataset.agent)) === 'Claude Code', 'New Claude Code Conversation opens a Claude Code chat page in a tab of its own', c.id)) return;
    const pill = () => f.evaluate(readPill);
    const when = (ok, ms = 20000) => until(async () => { const r = await pill().catch(() => null); return r && ok(r) ? r : null; }, ms, 200);
    /* The program's list in the page: the popup lists the model with no effort field. */
    const listed = () => f.evaluate((q) => !!document.querySelector(`#modelMenu .model-row[data-model-id="${q}"]`), QUICK);
    const opened = async () => {
      if (!(await pill()).open) { await page.mouse.move(5, 5); await f.click('#model'); }
      return until(async () => { const y = await f.evaluate(readSlider); return y.open && y.slider ? y : null; }, 15000, 300);
    };
    const ready = await until(async () => ((await listed()) ? true : null), 30000, 300);
    check(!!ready, 'the program has listed its models, among them the one whose entry leaves supportsEffort out', await pill());

    // EA1. No level said: Auto beside the slider, the slider the five levels alone, in each theme.
    const pictures = { dark: (o) => shot('effort-auto-01-dark', o), light: (o) => shot('effort-auto-02-light', o) };
    for (const [name, idOf, kind] of THEMES) {
      await theme(idOf);
      await until(async () => (await f.evaluate((x) => document.body.classList.contains(x), kind)) || null, 15000, 200);
      const x = await opened();
      if (!check(!!x, `(${name}) the model button opens the popup with Effort's slider under the models`, x || await f.evaluate(readSlider))) continue;
      const want = await f.evaluate(inks, FORMULAS[name]);
      const s = x.slider;
      const marks = x.kids.filter((p) => /\beffort-step\b/.test(p.cls));
      const fill = x.kids.find((p) => /\beffort-fill\b/.test(p.cls));
      const knob = x.kids.find((p) => /\beffort-thumb\b/.test(p.cls));
      check(x.label.replace(/\s+/g, ' ').trim() === 'Effort (Auto)', `(${name}) the label beside the slider reads "Effort (Auto)"`, x.label);
      check(x.kids.length === 7 && marks.length === 5 && marks.map((m) => m.effort).join() === 'low,medium,high,xhigh,max',
        `(${name}) five dots, one for each level and none for Auto, between the fill and the knob, as the panel's slider has them`, x.kids.map((p) => [p.cls, p.effort]));
      check(marks.every((m, i) => near(m.cx, 9 + 14.5 * i) && near(m.w, 4)), `(${name}) the dots 9px in and 14.5px apart, spread over the whole track`, marks.map((m) => m.cx));
      check(!!knob && near(knob.x, 2) && near(knob.w, 14) && !!fill && near(fill.x, 0) && near(fill.w, 18),
        `(${name}) the knob on the first dot, 2px in, and the fill round it, 18px wide`, { knob, fill });
      check(marks.every((m) => !m.passed && same(m.bg, want.mark)), `(${name}) no dot passed, each in the menu's quiet ink at 40%`, { marks: marks.map((m) => m.bg), want: want.mark });
      check([s.min, s.max, s.now, s.text].join() === '1,5,1,Low', `(${name}) the slider reads as level 1 of 5, Low, as the panel's does`, [s.min, s.max, s.now, s.text]);
      await pictures[name]({ features: ['claude-effort-auto'], part: EDITOR,
        expect: `The model popup open over the message box in ${idOf}. Under its list a thin line, then "Effort (Auto)" at the left and at the right end of the row a slim rounded track with five small round dots evenly along it: a white round knob on the first dot at the track's left end, the ${name === 'light' ? 'deeper orange' : 'orange'} fill of Claude\'s colour only round the knob, and the four dots after it grey. There is no sixth dot and no dot or gap before the knob; the knob does not sit on the second dot. Then "Ultracode" or nothing under it.` });
    }

    // EA2. Left with the keys on the slider takes the first level, and the slider keeps the keys.
    await f.focus('#modelMenu .model-effort-steps[role="slider"]');
    await page.keyboard.press('ArrowLeft');
    const low = await until(async () => { const y = await f.evaluate(readSlider); return y.open && y.slider && y.slider.text === 'Low' && /\(Low\)/.test(y.label) ? y : null; }, 15000, 200);
    check(!!low && low.slider.focused && low.kids.filter((p) => /\beffort-step\b/.test(p.cls)).length === 5,
      'Left on the slider from Auto takes Low, the first level, as the panel\'s slider does; the slider keeps the keys and its five dots', low || await f.evaluate(readSlider));
    await page.keyboard.press('Escape');
    await when((r) => !r.open, 5000);

    // EA3. The model whose entry leaves supportsEffort out: no level on its button, no Effort row in the popup.
    await pointerAway(page, f, until);
    await f.click('#model');
    await when((r) => r.open, 10000);
    await f.click(`#modelMenu .model-row[data-model-id="${QUICK}"]`);
    const quick = await when((r) => r.current === QUICK && /^Quick\b/.test(r.name || '') && r.effort === null);
    check(!!quick, 'picked, the model whose entry leaves supportsEffort out is named on the button alone, "Quick", with no level after it', quick || await pill());
    await pointerAway(page, f, until);
    await f.click('#model');
    /* The options that took the level off the button are the page's already, and the popup draws its rows from them as
       it opens. */
    const none = await when((r) => r.open, 10000);
    const noRow = await pill();
    check(!!none && !noRow.effortRow && !(await f.evaluate(() => !!document.querySelector('#modelMenu [role="slider"][aria-label="Effort"]'))),
      'and its popup has no Effort row and no slider, as the panel shows no effort for such a model', noRow);
    await shot('effort-auto-03-no-effort', { features: ['claude-effort-auto'], part: EDITOR,
      expect: 'The model popup open over the message box in Default Light Modern with "Quick" checked in its list. Under the list there is no "Effort" row and no slider with dots. The model button under the message box reads "Quick" alone, with no "Auto", "Low" or other level after it.' });
    await f.click(`#modelMenu .model-row[data-model-id="${DEFAULT}"]`);
    const back = await until(async () => { const r = await pill(); return r.current === DEFAULT && r.effort !== null ? r : null; }, 20000, 200);
    const again = back && await opened();
    check(!!again && /\(Low\)/.test(again.label) && again.kids.filter((p) => /\beffort-step\b/.test(p.cls)).length === 5,
      'Default picked again has its Effort row back, at the level taken before', again || await pill());
    await page.keyboard.press('Escape').catch(() => {});
  } finally {
    await theme(themeWas === undefined ? null : themeWas).catch(() => {});
    if (id) await k.close(id);
    await k.putBack(was).catch(() => {});
  }
}

module.exports = { run, readPill };
