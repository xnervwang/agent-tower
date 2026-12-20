// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The filter of the Slash commands dialog on a Claude Code page and the dialog's ground, as the Claude Code panel's new
 * look draws its dialog's search field, measured in the window for test/vscode/chat/run.js on the stand-in claude
 * program (helper/stand-in-profiles/claude-look-sizes.js). /help opens the dialog in the secondary side bar and then in
 * a tab; in each, the filter and the box are read in a light, a dark and the two high contrast themes and compared
 * with the theme's colours as the page resolves them, a channel off by one at most and lengths that should match by
 * half a pixel:
 *
 *   filter    no fill of its own, but black at .19 in a dark theme (the dialog's own well); as much room over its words
 *             as under them, on lines with room between them inside a thin edge, as high as all that, so not squeezed
 *             by the list under it
 *   box       white 40% over the editor's background in a light theme, in the side bar too (not over the side bar's);
 *             the page's background .05 lighter, at least .195, in a dark one; the page's background in high contrast
 *
 * The engine for new conversations, the theme and the channel setting are put back as they were.
 * The secondary side bar is left shown or closed as the step found it (lib/editor-room.js).
 */
const { NEW_IN_SIDEBAR } = require('./window');
const path = require('path');
const { kit } = require('./t1-menu');
const SP = require('./screen-px');
const { sideLeftAsFound } = require('./editor-room');
/* One screen pixel in the page's pixels: a zoomed-out window draws lengths on whole screen pixels (screen-px.js). */
let PX = 1;
/* A tolerance of `d` pixels, or one screen pixel where the window is zoomed out and that is more (screen-px.js). */
const tol = (d) => (PX > 1 ? Math.max(d, PX) : d);

const SIDE = '#workbench\\.parts\\.auxiliarybar';
const EDITOR = '#workbench\\.parts\\.editor';
const VIEW = 'agentTower.chat.sidebarSecondary';
const THEMES = [['light', 'Default Light Modern', 'vscode-light'], ['dark', 'Default Dark Modern', 'vscode-dark'],
  ['hc-light', 'Default High Contrast Light', 'vscode-high-contrast-light'], ['hc', 'Default High Contrast', 'vscode-high-contrast']];

/* In the page: where it is, its theme, the Slash commands dialog's box and filter, and the colours they are compared
   with, worked out from the theme's colours, as [r, g, b, a]. */
function readSlash() {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 1;
  const cx = cv.getContext('2d', { willReadFrequently: true });
  const probe = document.createElement('i');
  probe.style.display = 'none';
  document.body.append(probe);
  /* Colour `text` as the page computes it, then as a pixel. */
  const rgba = (text) => {
    probe.style.backgroundColor = '';
    probe.style.backgroundColor = String(text || '').trim();
    if (!probe.style.backgroundColor) return null;
    const v = getComputedStyle(probe).backgroundColor;
    const m = /^rgba?\(([^)]+)\)$/.exec(v);
    if (m) { const p = m[1].split(',').map(Number); return [p[0], p[1], p[2], p.length > 3 ? p[3] : 1]; }
    const c = /^color\(srgb ([\d.e-]+) ([\d.e-]+) ([\d.e-]+)(?: \/ ([\d.]+))?\)$/.exec(v);
    if (c) return [Number(c[1]) * 255, Number(c[2]) * 255, Number(c[3]) * 255, c[4] === undefined ? 1 : Number(c[4])];
    cx.clearRect(0, 0, 1, 1);
    cx.fillStyle = '#000';
    cx.fillStyle = v;
    cx.fillRect(0, 0, 1, 1);
    const d = cx.getImageData(0, 0, 1, 1).data;
    return [d[0], d[1], d[2], Math.round(d[3] / 255 * 1000) / 1000];
  };
  const s = getComputedStyle(document.documentElement);
  const v = (name) => s.getPropertyValue(name).trim();
  const place = document.documentElement.dataset.place || '';
  const editor = v('--vscode-editor-background'), side = v('--vscode-sideBar-background');
  const ground = place === 'tab' ? editor : side;
  const box = [...document.querySelectorAll('.cl-cover .cl-dialog-box.cl-slash-box')].find((b) => b.getClientRects().length > 0);
  const filter = box && box.querySelector('.cl-search');
  const out = { place, agent: document.body.dataset.agent || '', theme: document.body.dataset.vscodeThemeId || '', classes: document.body.className, open: !!filter,
    editor: rgba(editor), side: rgba(side),
    want: { overEditor: rgba(`color-mix(in srgb, white 40%, ${editor})`), overSide: rgba(`color-mix(in srgb, white 40%, ${side})`),
      lifted: rgba(`oklab(from ${ground} max(calc(l + 0.05), 0.195) a b)`), ground: rgba(ground) } };
  if (filter) {
    const f = getComputedStyle(filter), r = filter.getBoundingClientRect();
    out.filter = { bg: rgba(f.backgroundColor), bgText: f.backgroundColor, h: r.height, padTop: f.paddingTop, padBottom: f.paddingBottom,
      edgeTop: f.borderTopWidth, edgeBottom: f.borderBottomWidth, size: parseFloat(f.fontSize), line: parseFloat(f.lineHeight), shrink: f.flexShrink,
      focused: document.activeElement === filter };
    out.box = { bg: rgba(getComputedStyle(box).backgroundColor), bgText: getComputedStyle(box).backgroundColor };
  }
  probe.remove();
  return out;
}

/* Whether colours `a` and `b` ([r, g, b, a]) are the same, a channel off by one at most; any two with nothing showing. */
const same = (a, b) => !!a && !!b && ((a[3] === 0 && b[3] === 0) || (a.slice(0, 3).every((x, i) => Math.abs(x - b[i]) <= 1) && Math.abs(a[3] - b[3]) <= 0.01));
const CLEAR = [0, 0, 0, 0];

/* t: { page, call, ext, check, shot, until, folder, root } */
async function run(t) {
  PX = await SP.screenPx(t.page);
  const { page, call, ext, check, shot, until, folder, root } = t;
  const k = kit(t);
  const was = await k.channels();
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const engineWas = await call('return vscode.workspace.getConfiguration("agentTower.chat").inspect("engine").globalValue;');
  const theme = (id) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', id);
  const engine = (v) => call('await vscode.workspace.getConfiguration("agentTower.chat").update("engine", arg, vscode.ConfigurationTarget.Global); return true;', v);
  const log = path.join(root, 'claude-slash-filter.jsonl');
  let tab = '';
  /* The frame of conversation `id`'s page with the message box whose webview lies over the side bar. */
  const inSide = (id, ms) => until(async () => {
    const area = await page.locator(SIDE).first().boundingBox().catch(() => null);
    if (!area) return null;
    for (const fr of page.frames()) {
      try {
        if (!(await fr.$('#input')) || (await fr.evaluate(() => document.body.dataset.conversation || '')) !== id) continue;
        let top = fr;
        while (top.parentFrame() && top.parentFrame().parentFrame()) top = top.parentFrame();
        const el = top.parentFrame() ? await top.frameElement() : null;
        const b = el && (await el.isVisible()) ? await el.boundingBox() : null;
        if (b && b.x + b.width / 2 >= area.x && b.x + b.width / 2 <= area.x + area.width) return fr;
      } catch (_) { /* detached */ }
    }
    return null;
  }, ms);
  /* Page `f` in theme `id`, its body's kind `kind`: waits for the page to take the theme, which it names with or without
     the word Default, and for a high contrast dark theme the light one's class to be gone. */
  const inTheme = async (f, id, kind) => {
    await theme(id);
    return until(() => f.evaluate(([i, c]) => ([i, i.replace(/^Default /, '')].includes(document.body.dataset.vscodeThemeId) && document.body.classList.contains(c)
      && (c !== 'vscode-high-contrast' || !document.body.classList.contains('vscode-high-contrast-light'))) || null, [id, kind]), 15000, 200);
  };
  /* The Slash commands dialog of page `f` open, from /help, read once its filter is drawn. */
  const slashOf = async (f) => {
    if (!(await f.evaluate(readSlash)).open) {
      await f.fill('#input', '/help');
      await f.press('#input', 'Enter');
    }
    return until(async () => { const y = await f.evaluate(readSlash); return y.open ? y : null; }, 15000, 200);
  };
  const shut = async (f) => {
    await f.press('.cl-slash-box .cl-search', 'Escape').catch(() => {});
    return until(async () => !(await f.evaluate(readSlash)).open || null, 10000, 200);
  };
  /* The checks for the dialog of page `f` in each theme, at `where` ('side bar' or 'tab'); `shots` what takes a picture,
     by theme. */
  const measure = async (f, where, shots) => {
    for (const [name, id, kind] of THEMES) {
      const took = await inTheme(f, id, kind);
      if (!check(!!took, `(${where}, ${name}) the page takes ${id}`, await f.evaluate(readSlash))) continue;
      const x = await slashOf(f);
      if (!check(!!x, `(${where}, ${name}) /help opens the Slash commands dialog with its filter`, await f.evaluate(readSlash))) continue;
      check(x.place === (where === 'tab' ? 'tab' : 'sidebar'), `(${where}, ${name}) the page says where it is`, x.place);
      const fill = name === 'dark' ? [0, 0, 0, 0.19] : CLEAR;
      check(same(x.filter.bg, fill), `(${where}, ${name}) the filter is filled with ${name === 'dark' ? "black at .19, the dialog's own well" : 'nothing'}, as the panel's`,
        { got: x.filter.bgText, want: fill });
      const words = x.filter.line;
      const [pt, pb, et, eb] = [x.filter.padTop, x.filter.padBottom, x.filter.edgeTop, x.filter.edgeBottom].map(parseFloat);
      const thin = (e) => e >= Math.min(1, PX) - 0.02 && e <= 2;
      check(Math.abs(pt - pb) <= tol(0.5) && pt > 0 && pt <= x.filter.size * 0.6 && thin(et) && thin(eb) && x.filter.shrink === '0'
        && words >= x.filter.size * 1.15 && words <= x.filter.size * 1.7 && SP.near(x.filter.h, words + pt + pb + et + eb, PX),
      `(${where}, ${name}) the filter is ${Math.round(x.filter.h * 100) / 100}px high: as much room over its words as under them, on lines with room between them, inside a thin edge, and the list under it does not squeeze it`, x.filter);
      const ground = name === 'light' ? x.want.overEditor : name === 'dark' ? x.want.lifted : x.want.ground;
      const says = name === 'light' ? "white 40% over the editor's background" : name === 'dark' ? "the page's background .05 lighter" : "the page's background";
      check(same(x.box.bg, ground) && (name !== 'light' || where === 'tab' || (!same(x.editor, x.side) && !same(x.box.bg, x.want.overSide))),
        `(${where}, ${name}) the dialog stands on ${says}, as the panel's${name === 'light' && where !== 'tab' ? ", not over the side bar's" : ''}`,
        { box: x.box.bgText, got: x.box.bg, want: ground, overSide: x.want.overSide, editor: x.editor, side: x.side });
      if (shots[name]) await shots[name]();
    }
  };
  try {
    await k.standIn('Stand-in slash filter', 'claude-look-sizes', log);
    const trust = await k.trust(folder);
    check(!!trust && trust.trusted, 'the workspace folder is trusted for Claude Code, as Claude Code records it', trust);
    await call('await vscode.commands.executeCommand("workbench.action.closeAllEditors"); return vscode.commands.executeCommand("agentTower.chat.closeSidebarConversation");').catch(() => {});
    await engine('claude');
    await call(`await vscode.commands.executeCommand("${VIEW}.focus"); return true;`).catch(() => {});
    const before = ((await ext('return api.test.sidebar();')) || {}).current || '';
    await call(NEW_IN_SIDEBAR);
    const side = await until(async () => { const s = (await ext('return api.test.sidebar();')) || {}; return s.current && s.current !== before ? s.current : null; }, 30000);
    const f = side ? await inSide(side, 30000) : null;
    if (!check(!!f && (await f.evaluate(() => document.body.dataset.agent)) === 'Claude Code',
      'with Claude Code for new conversations, New Conversation in Side Bar shows a new Claude Code conversation in the secondary side bar', await ext('return api.test.sidebar();'))) return;
    const named = await until(async () => /Medium/.test(await f.evaluate(() => (document.querySelector('#model') || {}).textContent || '')) || null, 30000, 300);
    check(!!named, 'the stand-in program runs for it: the model button names the effort it applies, Medium', await f.evaluate(() => (document.querySelector('#model') || {}).textContent));

    // SF1. The side bar.
    await measure(f, 'side bar', {
      light: () => shot('claude-slash-filter-01-light', { features: ['claude-slash-filter'], part: SIDE,
        expect: 'The secondary side bar in Default Light Modern, the page dimmed under a dialog titled "Slash commands" with a close button at the right of its title. Under the title a box "Filter commands…" with a thin blue edge (it has the focus); inside the edge the box is the same pure white as the dialog around it, with no grey tint of its own. The dialog itself is pure white, a shade lighter than the side bar\'s light grey ground showing dimmed at its sides; it is not a very light grey.' }),
      dark: () => shot('claude-slash-filter-02-dark', { features: ['claude-slash-filter'], part: SIDE,
        expect: 'The same side bar and dialog in Default Dark Modern. The box "Filter commands…" is a little darker than the dialog around it, a soft dark tint inside its thin edge, not black and not lighter than the dialog; the dialog is a dark grey a little lighter than the side bar\'s ground.' }),
    });
    check(!!await shut(f), '(side bar) Esc closes the dialog', await f.evaluate(readSlash));

    // SF2. A tab.
    await inTheme(f, THEMES[0][1], THEMES[0][2]);
    const c = await k.open();
    tab = c.id;
    const g = c.f;
    if (!check(!!g && (await g.evaluate(() => document.body.dataset.agent)) === 'Claude Code', 'New Claude Code Conversation opens a Claude Code page in a tab', c.id)) return;
    await until(async () => /Medium/.test(await g.evaluate(() => (document.querySelector('#model') || {}).textContent || '')) || null, 30000, 300);
    await measure(g, 'tab', {
      light: () => shot('claude-slash-filter-03-light-tab', { features: ['claude-slash-filter'], part: EDITOR,
        expect: 'A Claude Code page in a tab in Default Light Modern, dimmed under the "Slash commands" dialog near its top. The box "Filter commands…" under the title has a thin blue edge and inside it the same white as the dialog, with no grey tint of its own; the dialog is white.' }),
    });
    await shut(g);
  } finally {
    await page.keyboard.press('Escape').catch(() => {});
    if (tab) await k.close(tab);
    await call('return vscode.commands.executeCommand("agentTower.chat.closeSidebarConversation");').catch(() => {});
    await engine(engineWas).catch(() => {});
    await k.putBack(was).catch(() => {});
    await theme(themeWas || 'Default Dark Modern').catch(() => {});
  }
}

module.exports = { run: sideLeftAsFound(run), readSlash };
