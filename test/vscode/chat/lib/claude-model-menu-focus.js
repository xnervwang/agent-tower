// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Where the keys go in a Claude Code or OpenCode page's model menu, for test/vscode/chat/run.js, as in the Claude Code
 * panel's model menu, on the stand-in claude program with the profile that has more models than the menu shows at once,
 * each taking the five efforts, with Medium applied, with Ultracode available and off
 * (helper/stand-in-profiles/claude-look-sizes.js), and on an OpenCode page of the fake backend:
 *   opened with Enter   in Dark Modern, Light Modern and Default High Contrast the model button keeps the keys: a
 *                       combobox named Switch model or effort, expanded, naming the list (named Model) and the checked
 *                       row as the lit one; the menu is no dialog; the button draws no ring of its own (a dashed one of
 *                       the focus colour in high contrast) and the lit row has the focus's ring drawn inside it, so
 *                       that the rows round it cut none of it, on the list's fill. Down goes on from the models to the
 *                       Effort row and then the Ultracode row, rows of the list (owned by it) lit as a row of models
 *                       is, the Effort row as wide and high as the Ultracode row and right over it, the Ultracode row
 *                       unchecked and no stop of Tab; Enter checks it and Space unchecks it, the menu open and the
 *                       button naming Ultracode while it is on; Down from it goes to the menu's last row, Set as
 *                       default for new conversations, and Down from that back to the first row
 *   Tab                 from the button to the slider, the lit row's ring then clear; from the slider on to the stop
 *                       after the model button, out of the menu, which closes
 *   opened with a click no ring round the lit row until a key moves it; Tab to the slider and Shift+Tab back to the
 *                       button, the menu open; Shift+Tab again to the stop before the button, the menu closed
 *   an OpenCode page    its filter box keeps the keys, a combobox naming the lit row; Shift+Tab back to the model
 *                       button with the menu open, Tab to the filter box, to the slider, then out, the menu closed;
 *                       after keys typed in the message box, a scripted click, not a key, opens the menu with no ring
 *                       round the lit row until a key moves it
 * The theme and the channel setting are put back as they were, and the tabs opened closed.
 */
const path = require('path');
const { kit } = require('./t1-menu');
const { inks, EXPECT } = require('./claude-styleset');
const SP = require('./screen-px');
/* One screen pixel in the page's pixels: a zoomed-out window draws lengths on whole screen pixels (screen-px.js). */
let PX = 1;
const { pointerAway } = require('./pointer-away');

const EDITOR = '#workbench\\.parts\\.editor';
const THEMES = Object.freeze([['dark', 'Default Dark Modern', 'dark'], ['light', 'Default Light Modern', 'light'], ['hc', 'Default High Contrast', 'high-contrast']]);
/* The panel's colours, as formulas of the theme's colours for inks() (claude-styleset.js): its focus ring, and the fill
   of the lit row (its list's active fill: the text colour at 8%, at 6% in a light theme, the list's own in high
   contrast, none where the theme gives the list none). */
const FORMULAS = Object.freeze({
  dark: { accent: EXPECT.dark.accent, lit: 'color-mix(in srgb, var(--vscode-foreground) 8%, transparent)' },
  light: { accent: EXPECT.light.accent, lit: 'color-mix(in srgb, var(--vscode-foreground) 6%, transparent)' },
  hc: { accent: 'var(--vscode-focusBorder)', lit: 'var(--vscode-list-activeSelectionBackground, transparent)' },
});

/* In the page: the menu, what has the keys, the model button, the lit row and the stops around the button. */
function readFocus() {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 1;
  const cx = cv.getContext('2d', { willReadFrequently: true });
  const rgba = (c) => { cx.clearRect(0, 0, 1, 1); cx.fillStyle = '#000'; cx.fillStyle = c; cx.fillRect(0, 0, 1, 1); const d = cx.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], Math.round(d[3] / 255 * 1000) / 1000]; };
  const ring = (c) => ({ style: c.outlineStyle, width: c.outlineWidth, offset: c.outlineOffset, ink: rgba(c.outlineColor) });
  const menu = document.getElementById('modelMenu');
  const pill = document.getElementById('model');
  const filter = menu ? menu.querySelector('.model-filter') : null;
  const list = menu ? menu.querySelector('.model-list') : null;
  const open = !!menu && !menu.hidden && menu.getClientRects().length > 0;
  const a = document.activeElement;
  const slider = menu ? menu.querySelector('.model-effort-steps[role="slider"]') : null;
  const keys = !a ? '' : a === pill ? 'model' : a === slider ? 'slider' : a === filter ? 'filter' : a === menu ? 'menu' : a.id || String(a.className || a.tagName);
  const holder = filter && !filter.hidden ? filter : pill;
  const adId = holder.getAttribute('aria-activedescendant') || '';
  const lit = adId ? document.getElementById(adId) : null;
  const box = (r) => ({ x: r.left, y: r.top, w: r.width, h: r.height });
  let litOut = null;
  if (lit) {
    const effort = lit.classList.contains('model-effort-label');
    const row = effort ? lit.closest('.model-effort-box') : lit;
    const cs = getComputedStyle(row, effort ? '::after' : null);
    const b = row.getBoundingClientRect();
    const px = (v) => parseFloat(v) || 0;
    const r = effort ? { left: b.left + px(cs.left), top: b.top + px(cs.top), width: b.width - px(cs.left) - px(cs.right), height: b.height - px(cs.top) - px(cs.bottom) } : b;
    const owns = (list.getAttribute('aria-owns') || '').split(/\s+/);
    litOut = { id: lit.id, kind: effort ? 'effort' : lit.classList.contains('model-switch') ? 'switch' : 'model', role: lit.getAttribute('role'), words: lit.textContent.trim(),
      checked: lit.getAttribute('aria-checked'), current: lit.classList.contains('current'), inList: list.contains(lit) || owns.includes(lit.id), tab: lit.tabIndex,
      bg: rgba(cs.backgroundColor), ring: ring(cs), radius: cs.borderTopLeftRadius, ...box(r) };
  }
  const ultra = menu ? menu.querySelector('.model-switch[data-option="ultracode"]') : null;
  /* The stops of Tab before and after the model button, out of the menu. */
  const stops = [...document.querySelectorAll('a[href], button, input, select, textarea, [tabindex]')]
    .filter((e) => !e.disabled && e.tabIndex >= 0 && !e.closest('[hidden], [inert]') && e.getClientRects().length > 0 && !(menu && menu.contains(e)));
  const at = stops.indexOf(pill);
  const name = (e) => (e ? e.id || String(e.className || e.tagName) : '');
  const labelOf = (id) => { const e = id && document.getElementById(id); return e ? e.textContent.trim() : ''; };
  return {
    agent: document.body.dataset.agent || '', theme: (document.body.className.match(/vscode-(dark|light|high-contrast)/) || [])[1] || '', open, keys,
    menuRole: menu ? menu.getAttribute('role') : null,
    pill: { role: pill.getAttribute('role'), label: pill.getAttribute('aria-label'), expanded: pill.getAttribute('aria-expanded'), controls: pill.getAttribute('aria-controls'),
      ad: pill.getAttribute('aria-activedescendant'), words: pill.textContent, ring: pill.matches(':focus-visible') ? ring(getComputedStyle(pill)) : null },
    holder: { role: holder.getAttribute('role'), ad: adId, controls: holder.getAttribute('aria-controls') },
    list: list ? { id: list.id, role: list.getAttribute('role'), named: labelOf(list.getAttribute('aria-labelledby')) } : null,
    checkedId: (menu && menu.querySelector('.model-list .menu-item.current') || {}).id || '',
    lit: litOut,
    ultra: ultra ? { ...box(ultra.getBoundingClientRect()), tab: ultra.tabIndex, role: ultra.getAttribute('role') } : null,
    before: name(stops[at - 1]), after: name(stops[at + 1]),
  };
}

/* Whether colours `a` and `b` ([r, g, b, a]) are the same, a channel off by one at most. */
const same = (a, b) => !!a && !!b && a.slice(0, 3).every((v, i) => Math.abs(v - b[i]) <= 1) && Math.abs(a[3] - b[3]) <= 0.01;
const near = (a, b) => SP.near(a, b, PX);
/* Whether outline `r` ({ style, width, offset }) is `style`, at least one screen pixel wide (screen-px.js), and drawn
   wholly inside the box: set in by at least its width. */
const ringOf = (r, style) => !!r && r.style === style && parseFloat(r.width) >= SP.edge(1, PX) - 0.02 && -parseFloat(r.offset) >= parseFloat(r.width) - 0.02;

/* t: { page, call, check, shot, until, frameWith, folder, root } */
async function run(t) {
  const { page, call, check, shot, until, frameWith, folder, root } = t;
  PX = await SP.screenPx(page);
  const k = kit(t);
  const was = await k.channels();
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (id) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', id);
  const ids = [];
  try {
    await k.standIn('Stand-in menu focus', 'claude-look-sizes', path.join(root, 'claude-model-menu-focus.jsonl'));
    const trust = await k.trust(folder);
    check(!!trust && trust.trusted, 'the workspace folder is trusted for Claude Code, as Claude Code records it', trust);
    const c = await k.open();
    if (c.id) ids.push(c.id);
    const f = c.f;
    if (!check(!!f && (await f.evaluate(() => document.body.dataset.agent)) === 'Claude Code', 'New Claude Code Conversation opens a Claude Code chat page in a tab of its own', c.id)) return;
    const named = await until(async () => /Medium/.test(await f.evaluate(() => (document.querySelector('#model .model-effort') || {}).textContent || '')) || null, 30000, 300);
    check(!!named, 'the model button names the effort the program applies, Medium', await f.evaluate(() => (document.querySelector('#model') || {}).textContent));
    const read = (p = f) => p.evaluate(readFocus);
    /* The page's state once `ok` holds for it, or null after `ms`. */
    const when = (ok, p = f, ms = 15000) => until(async () => { const x = await read(p).catch(() => null); return x && ok(x) ? x : null; }, ms, 200);
    const shut = async (p = f) => {
      if (!(await read(p)).open) return;
      await p.focus('#model').catch(() => {});
      await page.keyboard.press('Escape');
      await when((x) => !x.open, p, 5000);
    };
    /* Presses `key` until the lit row is one `ok` holds for, at most `n` times; the state then, or null. */
    const litBy = async (key, ok, n = 30) => {
      for (let i = 0; i < n; i++) {
        const x = await read();
        if (x.lit && ok(x.lit)) return x;
        await page.keyboard.press(key);
        await when((y) => !!y.lit && (!x.lit || y.lit.id !== x.lit.id), f, 2000);
      }
      return null;
    };

    // MF1. Opened with Enter, in each theme: the button keeps the keys and names the lit row, which has the focus's ring.
    for (const [name, idOf, kind] of THEMES) {
      await theme(idOf);
      await when((x) => x.theme === kind);
      await shut();
      await pointerAway(page, f, until);
      /* The keyboard's focus on the button: from the stop before it with Tab. */
      await f.focus('#model');
      await page.keyboard.press('Shift+Tab');
      await when((x) => x.keys !== 'model');
      await page.keyboard.press('Tab');
      await when((x) => x.keys === 'model');
      await page.keyboard.press('Enter');
      const o = await when((x) => x.open && !!x.lit);
      const want = await f.evaluate(inks, FORMULAS[name]);
      if (!check(!!o && o.keys === 'model' && o.pill.role === 'combobox' && o.pill.label === 'Switch model or effort' && o.pill.expanded === 'true'
        && o.pill.controls === 'modelList' && !!o.list && o.list.role === 'listbox' && o.list.named === 'Model' && o.menuRole === null,
      `(${name}) Enter on the model button opens the menu and the button keeps the keys: a combobox named Switch model or effort, expanded, naming the list Model, the menu no dialog`, o || await read())) continue;
      check(!!o.lit && o.lit.kind === 'model' && o.lit.current && o.pill.ad === o.checkedId && o.lit.role === 'option',
        `(${name}) the checked model the lit row, which the button names`, { lit: o.lit, ad: o.pill.ad, checked: o.checkedId });
      const hc = name === 'hc';
      const keyRing = (r) => ringOf(r, 'solid') && same(r.ink, want.accent);
      check(keyRing(o.lit.ring) && same(o.lit.bg, want.lit),
        `(${name}) the lit row on the list's fill inside the focus's ring, drawn inside it, as the panel's`, { ring: o.lit.ring, bg: o.lit.bg, want });
      check(!!o.pill.ring && (hc ? ringOf(o.pill.ring, 'dashed') && same(o.pill.ring.ink, want.accent) : o.pill.ring.style === 'none'),
        `(${name}) the model button no ring of its own${hc ? ' but a dashed one of the focus colour' : ''}, the lit row showing its focus`, o.pill.ring);
      const e = await litBy('ArrowDown', (l) => l.kind === 'effort');
      check(!!e && e.lit.role === 'option' && /^Effort \(Medium\)$/.test(e.lit.words) && e.lit.inList && e.pill.ad === e.lit.id && e.keys === 'model' && e.open,
        `(${name}) Down goes on from the models to the Effort row, a row of the list the button names`, e ? e.lit : await read());
      check(!!e && keyRing(e.lit.ring) && same(e.lit.bg, want.lit) && parseFloat(e.lit.radius) > 0 && parseFloat(e.lit.radius) < e.lit.h / 2 && !!e.ultra && near(e.lit.x, e.ultra.x) && near(e.lit.w, e.ultra.w)
        && near(e.lit.h, e.ultra.h) && near(e.lit.y + e.lit.h, e.ultra.y),
      `(${name}) lit as a row of models, as wide and high as the Ultracode row and right over it`, e && { lit: e.lit, ultra: e.ultra });
      if (name === 'dark') await shot('claude-model-menu-focus-01-dark', { features: ['claude-model-menu-focus'], part: EDITOR,
        expect: 'A Claude Code chat tab in Default Dark Modern with the model menu open over the message box: the list of Stand-in models, then "Effort (Medium)" with a slim track of five dots at the row\'s right end, then "Ultracode" with its switch, and last, under a thin line, "Set as default for new conversations". The Effort row alone is lit: a slightly lighter rounded box set in from the menu\'s sides, inside a thin blue ring. No ring round the model button under the message box, nor round any row of the list or the Ultracode row.' });
      await page.keyboard.press('ArrowDown');
      const u = await when((x) => !!x.lit && x.lit.kind === 'switch');
      check(!!u && u.lit.role === 'option' && /Ultracode/.test(u.lit.words) && u.lit.checked === 'false' && u.lit.inList && u.lit.tab === -1 && keyRing(u.lit.ring) && same(u.lit.bg, want.lit),
        `(${name}) then the Ultracode row: an unchecked row of the list, no stop of Tab, lit as the others`, u ? u.lit : await read());
      if (name === 'light') await shot('claude-model-menu-focus-02-light', { features: ['claude-model-menu-focus'], part: EDITOR,
        expect: 'The same menu in Default Light Modern with the Ultracode row lit: a faint grey rounded box set in from the menu\'s sides inside a thin blue ring, its switch off on the right. "Effort (Medium)" above it is not lit and has no ring; no ring round the model button.' });
      if (hc) await shot('claude-model-menu-focus-03-high-contrast', { features: ['claude-model-menu-focus'], part: EDITOR,
        expect: 'The same menu in Default High Contrast with the Ultracode row lit inside a clear orange ring set inside the row. The model button under the message box has a thin dashed orange ring; no other ring in the menu.' });
      if (name === 'dark') {
        await page.keyboard.press('Enter');
        const on = await when((x) => !!x.lit && x.lit.checked === 'true');
        check(!!on && on.open && on.keys === 'model' && /· Ultracode/.test(on.pill.words), 'Enter on it turns Ultracode on, the menu open and the button naming it', on || await read());
        await page.keyboard.press(' ');
        const off = await when((x) => !!x.lit && x.lit.checked === 'false');
        check(!!off && off.open && off.keys === 'model' && !/Ultracode/.test(off.pill.words), 'and Space off again', off || await read());
        await page.keyboard.press('ArrowDown');
        const last = await when((x) => !!x.lit && /^Set as default for new conversations$/.test(x.lit.words));
        check(!!last && last.lit.inList && last.lit.tab === -1 && keyRing(last.lit.ring), 'Down from the Ultracode row goes to the menu\'s last row, Set as default for new conversations, lit as the others', last ? last.lit : await read());
        await page.keyboard.press('ArrowDown');
        const first = await when((x) => !!x.lit && x.lit.kind === 'model' && x.lit.id === 'model-option-0');
        check(!!first, 'Down from the last row goes back to the first row', first || await read());
      }
      await shut();
    }

    // MF2. Tab from the button to the slider, the lit row's ring clear; on from the slider out of the menu, which closes.
    await theme('Default Dark Modern');
    await when((x) => x.theme === 'dark');
    const accent = (await f.evaluate(inks, FORMULAS.dark)).accent;
    await f.focus('#model');
    await page.keyboard.press('Enter');
    await when((x) => x.open && !!x.lit);
    await page.keyboard.press('Tab');
    const s = await when((x) => x.keys === 'slider');
    check(!!s && s.open && !!s.lit && s.lit.ring.style === 'solid' && s.lit.ring.ink[3] === 0, 'Tab from the button puts the keys on the slider, the menu open and the lit row\'s ring clear', s || await read());
    const out = s ? s.after : '';
    await page.keyboard.press('Tab');
    const gone = await when((x) => x.keys !== 'slider');
    check(!!gone && !gone.open && !!out && gone.keys === out && !gone.pill.ad, `and Tab from the slider on to the stop after the model button (${out}), the menu closing`, gone || await read());

    // MF3. Opened with a click: no ring till a key; Tab, Shift+Tab back to the button with the menu open, again out.
    await pointerAway(page, f, until);
    await f.click('#model');
    const clicked = await when((x) => x.open && !!x.lit);
    check(!!clicked && clicked.keys === 'model' && clicked.lit.ring.style === 'none', 'a click opens the menu, the button keeping the keys, and no ring round the lit row until a key moves it', clicked || await read());
    await pointerAway(page, f, until);
    await page.keyboard.press('ArrowUp');
    const keyed = await when((x) => !!x.lit && x.lit.ring.style === 'solid');
    check(!!keyed && same(keyed.lit.ring.ink, accent), 'Up lights the row before it, ringed', keyed || await read());
    await page.keyboard.press('Tab');
    await when((x) => x.keys === 'slider');
    await page.keyboard.press('Shift+Tab');
    const back = await when((x) => x.keys === 'model');
    check(!!back && back.open && !!back.pill.ad, 'Shift+Tab from the slider goes back to the model button, the menu staying open', back || await read());
    const before = back ? back.before : '';
    await page.keyboard.press('Shift+Tab');
    const left = await when((x) => x.keys !== 'model');
    check(!!left && !left.open && !!before && left.keys === before, `and Shift+Tab from the button to the stop before it (${before}), the menu closing`, left || await read());

    // MF4. An OpenCode page: the filter box keeps the keys, Shift+Tab to the button and back, then the slider and out.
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
      const op = await when((x) => x.open && !!x.lit, o);
      check(!!op && op.keys === 'filter' && op.holder.role === 'combobox' && op.holder.controls === 'modelList' && op.holder.ad === op.lit.id && op.pill.role !== 'combobox',
        'a click on its model button opens the menu, the filter box keeping the keys as a combobox naming the lit row', op || await read(o));
      await page.keyboard.press('Shift+Tab');
      const ob = await when((x) => x.keys === 'model', o);
      check(!!ob && ob.open, 'Shift+Tab from the filter box goes back to the model button, the menu open', ob || await read(o));
      await page.keyboard.press('Tab');
      const of = await when((x) => x.keys === 'filter', o);
      await page.keyboard.press('Tab');
      const os = await when((x) => x.keys === 'slider', o);
      check(!!of && !!os && os.open, 'Tab from the button to the filter box, then to the slider', { filter: of, slider: os });
      const oout = os ? os.after : '';
      await page.keyboard.press('Tab');
      const oo = await when((x) => x.keys !== 'slider', o);
      check(!!oo && !oo.open && !!oout && oo.keys === oout, `and Tab from the slider out of the menu (${oout}), which closes`, oo || await read(o));
      await shut(o);
      /* MF5. Keys typed in the message box, then a scripted click: the lit row has no ring until a key moves it. */
      await o.focus('#input');
      await page.keyboard.type('x');
      await page.keyboard.press('Backspace');
      await pointerAway(page, o, until);
      await o.evaluate(() => document.getElementById('model').click());
      const sc = await when((x) => x.open && !!x.lit, o);
      check(!!sc && sc.keys === 'filter' && sc.lit.ring.style === 'none',
        'a scripted click opens the menu with no ring round the lit row, whatever keys were typed in the message box before, as the panel\'s menu after a click', sc || await read(o));
      await page.keyboard.press('ArrowDown');
      const sk = await when((x) => !!x.lit && x.lit.ring.style === 'solid', o);
      check(!!sk && sk.keys === 'filter', 'and Down, moving the lit row, rings it', sk || await read(o));
      await page.keyboard.press('Escape');
      await when((x) => !x.open, o, 5000);
    }
  } finally {
    await page.keyboard.press('Escape').catch(() => {});
    for (const id of ids) await k.close(id);
    await k.putBack(was).catch(() => {});
    await theme(themeWas === undefined ? null : themeWas).catch(() => {});
  }
}

module.exports = { run, readFocus };
