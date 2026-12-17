// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The stops of Tab in a Claude Code or OpenCode page's model menu, for test/vscode/chat/run.js, as in the Claude Code
 * panel's model menu, where one Tab from the model button reaches the effort slider. On the stand-in claude program
 * with the profile whose models are more than the menu shows at once, so that the list scrolls, each taking the five
 * efforts, Medium applied (helper/stand-in-profiles/claude-look-sizes.js), and on an OpenCode page of the fake backend,
 * which offers an effort too:
 *   opened with a click   in Dark Modern and Light Modern the model button keeps the keys, as the panel's
 *                         (claude-model-menu-focus.js), and one Tab puts them on the slider:
 *                         not on the list, which scrolls, nor on the Effort label; the slider ringed 1px outside it in
 *                         the theme's accent, as the panel rings it, and nothing else in the menu ringed
 *   opened with Enter     on the model button, the same: one Tab and the slider has the keys
 *   an OpenCode page      its menu's filter box has the keys, and one Tab puts them on the slider
 * The theme and the channel setting are put back as they were, and the tabs opened closed.
 */
const path = require('path');
const { kit } = require('./t1-menu');
const { inks } = require('./claude-styleset');
const { FORMULAS } = require('./claude-effort-slider');
const SP = require('./screen-px');
const { pointerAway } = require('./pointer-away');
/* One screen pixel in the page's pixels: a zoomed-out window draws lengths on whole screen pixels (screen-px.js). */
let PX = 1;

const EDITOR = '#workbench\\.parts\\.editor';
const THEMES = Object.freeze([['dark', 'Default Dark Modern', 'vscode-dark'], ['light', 'Default Light Modern', 'vscode-light']]);

/* In the page: the model menu, what has the keys, the stops the list and the Effort label are, and the slider's ring. */
function readTab() {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 1;
  const cx = cv.getContext('2d', { willReadFrequently: true });
  const rgba = (c) => { cx.clearRect(0, 0, 1, 1); cx.fillStyle = '#000'; cx.fillStyle = c; cx.fillRect(0, 0, 1, 1); const d = cx.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], Math.round(d[3] / 255 * 1000) / 1000]; };
  const menu = document.getElementById('modelMenu');
  const open = !!menu && !menu.hidden && menu.getClientRects().length > 0;
  const a = document.activeElement;
  const slider = menu ? menu.querySelector('.model-effort-box .model-effort-steps[role="slider"]') : null;
  const list = menu ? menu.querySelector('.model-list') : null;
  const label = menu ? menu.querySelector('.model-effort-label') : null;
  const cs = slider ? getComputedStyle(slider) : null;
  return {
    agent: document.body.dataset.agent || '', theme: (document.body.className.match(/vscode-(dark|light|high-contrast)/) || [])[1] || '', open,
    keys: !a ? '' : a === menu ? 'menu' : a === slider ? 'slider' : a.classList && a.classList.contains('model-filter') ? 'filter' : a.id || String(a.className || a.tagName),
    slider: !!slider && slider.getClientRects().length > 0,
    list: list ? { tab: list.tabIndex, scrolls: list.scrollHeight > list.clientHeight + 1 } : null,
    label: label ? { tag: label.tagName, tab: label.tabIndex, words: label.textContent } : null,
    ring: slider && slider.matches(':focus-visible') ? { style: cs.outlineStyle, width: cs.outlineWidth, offset: cs.outlineOffset, ink: rgba(cs.outlineColor) } : null,
    ringed: menu ? [...menu.querySelectorAll('*')].filter((e) => e.matches(':focus-visible')).map((e) => String(e.className)) : [],
  };
}

/* Whether colours `a` and `b` ([r, g, b, a]) are the same, a channel off by one at most. */
const same = (a, b) => !!a && !!b && a.slice(0, 3).every((v, i) => Math.abs(v - b[i]) <= 1) && Math.abs(a[3] - b[3]) <= 0.01;

/* t: { page, call, check, shot, until, frameWith, folder, root } */
async function run(t) {
  PX = await SP.screenPx(t.page);
  const { page, call, check, shot, until, frameWith, folder, root } = t;
  const k = kit(t);
  const was = await k.channels();
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (id) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', id);
  const ids = [];
  try {
    await k.standIn('Stand-in menu tab', 'claude-look-sizes', path.join(root, 'claude-model-menu-tab.jsonl'));
    const trust = await k.trust(folder);
    check(!!trust && trust.trusted, 'the workspace folder is trusted for Claude Code, as Claude Code records it', trust);
    const c = await k.open();
    if (c.id) ids.push(c.id);
    const f = c.f;
    if (!check(!!f && (await f.evaluate(() => document.body.dataset.agent)) === 'Claude Code', 'New Claude Code Conversation opens a Claude Code chat page in a tab of its own', c.id)) return;
    const named = await until(async () => /Medium/.test(await f.evaluate(() => (document.querySelector('#model .model-effort') || {}).textContent || '')) || null, 30000, 300);
    check(!!named, 'the model button names the effort the program applies, Medium', await f.evaluate(() => (document.querySelector('#model') || {}).textContent));
    const read = (p = f) => p.evaluate(readTab);
    /* The page's state once `ok` holds for it, or null after `ms`. */
    const when = (ok, p = f, ms = 15000) => until(async () => { const x = await read(p).catch(() => null); return x && ok(x) ? x : null; }, ms, 200);
    const shut = async (p = f) => {
      if (!(await read(p)).open) return;
      await p.focus('#model').catch(() => {});
      await page.keyboard.press('Escape');
      await when((x) => !x.open, p, 5000);
    };

    // MT1. Opened with a click, in each theme: one Tab and the slider has the keys.
    for (const [name, idOf, kind] of THEMES) {
      await theme(idOf);
      await when((x) => x.theme === kind.replace('vscode-', ''));
      await shut();
      await pointerAway(page, f, until);
      await f.click('#model');
      const opened = await when((x) => x.open && x.slider);
      if (!check(!!opened && opened.keys === 'model', `(${name}) a click on the model button opens the menu with Effort's slider under the models, the button keeping the keys`, opened || await read())) continue;
      check(!!opened.list && opened.list.scrolls && opened.list.tab === -1 && !!opened.label && opened.label.tag === 'BUTTON' && opened.label.tab === -1,
        `(${name}) the list scrolls, and neither it nor the Effort label, still a button, is a stop of Tab`, { list: opened.list, label: opened.label });
      await pointerAway(page, f, until);
      await page.keyboard.press('Tab');
      const on = await when((x) => x.keys !== 'model');
      const accent = (await f.evaluate(inks, FORMULAS[name])).accent;
      check(!!on && on.keys === 'slider' && on.open, `(${name}) one Tab puts the keys on the slider, the menu staying open, as one Tab from the panel's model button does`, on || await read());
      check(!!on && !!on.ring && on.ring.style === 'solid' && SP.isEdge(on.ring.width, 1, PX) && SP.isEdge(on.ring.offset, 1, PX) && same(on.ring.ink, accent)
        && on.ringed.length === 1 && /\bmodel-effort-steps\b/.test(on.ringed[0]),
      `(${name}) the slider ringed 1px outside it in the theme's accent, as the panel rings it, and nothing else in the menu ringed`, { ring: on && on.ring, ringed: on && on.ringed, accent });
      const opts = { features: ['claude-model-menu-tab'], part: EDITOR,
        expect: `A Claude Code chat tab in ${idOf} with the model menu open over the message box: "Model", then its list from Default, checked, down through the Stand-in models, cut off at its foot where it scrolls on, "Effort (Medium)" under the list and a slim rounded track with five dots at that row's right end, then "Ultracode" with its switch. The track alone is inside a thin blue ring that follows its rounded shape a pixel outside it. No ring or outline round the list, round "Effort (Medium)", round a row of the list or round the Ultracode row; no row of the list lit differently from the others but the checked one.` };
      if (name === 'dark') await shot('claude-model-menu-tab-01-dark', opts);
      else await shot('claude-model-menu-tab-02-light', opts);
      await shut();
    }

    // MT2. Opened with Enter on the model button: one Tab and the slider has the keys.
    await theme('Default Dark Modern');
    await when((x) => x.theme === 'dark');
    await f.focus('#model');
    await page.keyboard.press('Enter');
    const keyed = await when((x) => x.open && x.slider);
    check(!!keyed && keyed.keys === 'model', 'Enter on the model button opens the menu, the button keeping the keys', keyed || await read());
    await page.keyboard.press('Tab');
    const keyOn = await when((x) => x.keys !== 'model');
    check(!!keyOn && keyOn.keys === 'slider' && keyOn.open, 'and one Tab puts them on the slider', keyOn || await read());
    await shut();

    // MT3. An OpenCode page: from its filter box one Tab and the slider has the keys.
    const known = ((await call('return vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom).map((x) => x.input.uri.path.split("/")[1]);')) || []);
    await call('await vscode.commands.executeCommand("notifications.clearAll"); return vscode.commands.executeCommand("agentTower.chat.newConversation");').catch(() => {});
    const oid = await until(async () => {
      const x = await call('return vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && x.isActive).map((x) => x.input.uri.path.split("/")[1]);');
      return (x || []).find((y) => !known.includes(y)) || null;
    }, 30000);
    if (oid) ids.push(oid);
    const o = oid ? await frameWith(page, 'body[data-agent="OpenCode"] #input', 20000, oid) : null;
    if (check(!!o, 'New Conversation opens an OpenCode page', oid)) {
      const ready = await until(async () => (await o.evaluate(() => (document.querySelector('#model .model-effort') || {}).textContent || '')) || null, 30000, 300);
      check(!!ready, 'the OpenCode page\'s model button names an effort', await o.evaluate(() => (document.querySelector('#model') || {}).textContent));
      await pointerAway(page, o, until);
      await o.click('#model');
      const op = await when((x) => x.open && x.slider, o);
      check(!!op && op.keys === 'filter' && !!op.label && op.label.tab === -1 && !!op.list && op.list.tab === -1,
        'a click on its model button opens the menu with the slider, its filter box having the keys, the list and the Effort label no stops of Tab', op || await read(o));
      await pointerAway(page, o, until);
      await page.keyboard.press('Tab');
      const oOn = await when((x) => x.keys !== 'filter', o);
      check(!!oOn && oOn.keys === 'slider' && oOn.open && !!oOn.ring, 'one Tab from the filter box puts the keys on the slider, ringed', oOn || await read(o));
      await shot('claude-model-menu-tab-03-opencode', { features: ['claude-model-menu-tab'], part: EDITOR,
        expect: 'An OpenCode chat tab in Default Dark Modern with the model menu open: the "Filter models" box at its top, the list of models under it, then "Effort (Default)" with a slim rounded track of three dots at that row\'s right end. The track alone is inside a thin blue ring a pixel outside it; the filter box shows no focus ring and the list and "Effort (Default)" no ring or outline.' });
      await shut(o);
    }
  } finally {
    await page.keyboard.press('Escape').catch(() => {});
    for (const id of ids) await k.close(id);
    await k.putBack(was).catch(() => {});
    await theme(themeWas === undefined ? null : themeWas).catch(() => {});
  }
}

module.exports = { run, readTab };
