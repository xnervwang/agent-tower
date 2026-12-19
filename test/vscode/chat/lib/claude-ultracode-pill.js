// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * "· Ultracode" on the model button under a Claude Code page's message box while Ultracode is on, as the Claude Code
 * panel's new look colours it, measured in the window (getComputedStyle and the words' boxes) for
 * test/vscode/chat/run.js, on the stand-in claude program of a channel whose profile
 * (helper/stand-in-profiles/claude-ultracode-pill.js) says Ultracode is available and on; in Dark Modern, Light Modern,
 * Default High Contrast and Default High Contrast Light. The words' colour is compared with the colour the panel's
 * formula gives from the theme's purple chart colour, worked out in the page apart from the page's CSS, a channel off
 * by one at most; every length within half a pixel.
 *
 *   at rest              the button reads the model, the effort and "· Ultracode", on one line inside it; the words in
 *                        the theme's purple held to a lightness of at least .78 (a dark and a high contrast dark
 *                        theme) or of at most .45 (a light and a high contrast light theme), fully opaque
 *   under the pointer    the same colour
 *   its menu open        the pointer away: the same colour
 *
 * The theme and the channel setting are put back as they were.
 */
const path = require('path');
const { kit } = require('./t1-menu');
const { inks } = require('./claude-styleset');
const SP = require('./screen-px');

const EDITOR = '#workbench\\.parts\\.editor';
const PURPLE = 'var(--vscode-charts-purple, #a855f7)';
const THEMES = Object.freeze([['dark', 'Default Dark Modern', 'vscode-dark', `oklab(from ${PURPLE} max(l, .78) a b / 1)`],
  ['light', 'Default Light Modern', 'vscode-light', `oklab(from ${PURPLE} min(l, .45) a b / 1)`],
  ['hc', 'Default High Contrast', 'vscode-high-contrast', `oklab(from ${PURPLE} max(l, .78) a b / 1)`],
  ['hcl', 'Default High Contrast Light', 'vscode-high-contrast-light', `oklab(from ${PURPLE} min(l, .45) a b / 1)`]]);

/* In the page: the model button, its words, and the "· Ultracode" words' colour and box. */
function readUltra() {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 1;
  const cx = cv.getContext('2d', { willReadFrequently: true });
  const rgba = (c) => { cx.clearRect(0, 0, 1, 1); cx.fillStyle = '#000'; cx.fillStyle = c; cx.fillRect(0, 0, 1, 1); const d = cx.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], Math.round(d[3] / 255 * 1000) / 1000]; };
  const btn = document.getElementById('model');
  if (!btn || !btn.getClientRects().length) return null;
  const box = (e) => { if (!e || !e.getClientRects().length) return null; const r = e.getBoundingClientRect(); return { x: r.left, right: r.right, y: r.top, bottom: r.bottom, w: r.width, h: r.height }; };
  const ultra = btn.querySelector('.model-ultracode'), name = btn.querySelector('.model-name');
  const menu = document.getElementById('modelMenu');
  return { kind: document.body.className, hover: btn.matches(':hover'), open: btn.getAttribute('aria-expanded'), text: btn.textContent.replace(/\s+/g, ' ').trim(),
    btn: box(btn), name: box(name), ultra: box(ultra), ultraText: ultra ? ultra.textContent.trim() : '', color: ultra ? rgba(getComputedStyle(ultra).color) : null,
    menu: !!menu && !menu.hidden && menu.getClientRects().length > 0 };
}

const same = (a, b) => !!a && !!b && a.slice(0, 3).every((v, i) => Math.abs(v - b[i]) <= 1) && Math.abs(a[3] - b[3]) <= 0.01;
/* A length as the screen draws it: within one screen pixel too where the window is zoomed out (screen-px.js). */
let PX = 1;
const near = (a, b, d = 0.5) => SP.near(a, b, PX, d);

/* t: { page, call, check, shot, until, folder, root } */
async function run(t) {
  PX = await SP.screenPx(t.page);
  const { page, call, check, shot, until, folder, root } = t;
  const k = kit(t);
  const was = await k.channels();
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (id) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', id);
  const log = path.join(root, 'claude-ultracode-pill.jsonl');
  const ids = [];
  const closeTab = (id) => call('await vscode.window.tabGroups.close(vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && x.input.uri.path.split("/")[1] === arg)); return true;', id).catch(() => false);
  try {
    await k.standIn('Stand-in Ultracode pill', 'claude-ultracode-pill', log);
    const trust = await k.trust(folder);
    check(!!trust && trust.trusted, 'the workspace folder is trusted for Claude Code, as Claude Code records it', trust);
    const c = await k.open();
    ids.push(c.id);
    const f = c.f;
    if (!check(!!f && (await f.evaluate(() => document.body.dataset.agent)) === 'Claude Code', 'New Claude Code Conversation opens a Claude Code chat page in a tab of its own', c.id)) return;
    const on = await until(async () => { const x = await f.evaluate(readUltra); return x && x.ultraText === '· Ultracode' ? x : null; }, 30000, 300);
    if (!check(!!on && /Medium · Ultracode$/.test(on.text), 'with Ultracode on, the model button reads the model, the effort Medium and "· Ultracode"', on || await f.evaluate(readUltra))) return;

    const away = async () => {
      const fb = await (await f.frameElement()).boundingBox();
      await page.mouse.move(fb.x + fb.width / 2, fb.y + 60);
      await page.mouse.move(fb.x + fb.width / 2 + 4, fb.y + 64);
    };
    const reach = async (test) => (await until(async () => { const x = await f.evaluate(readUltra); return x && test(x) ? x : null; }, 15000, 200)) || f.evaluate(readUltra);

    for (const [name, id, kind, formula] of THEMES) {
      await theme(id);
      await away();
      const want = (await f.evaluate(inks, { ultra: formula, purple: PURPLE })) || {};
      const rest = await reach((x) => x.kind.split(' ').includes(kind) && !x.hover && same(x.color, want.ultra));
      check(rest.kind.split(' ').includes(kind) && !rest.hover, `the page follows ${id}`, rest.kind);
      check(!!rest.ultra && !!rest.name && near(rest.ultra.y, rest.name.y) && near(rest.ultra.h, rest.name.h) && rest.ultra.x >= rest.name.right
        && rest.ultra.right <= rest.btn.right + 0.5 && rest.ultra.y >= rest.btn.y - 0.5 && rest.ultra.bottom <= rest.btn.bottom + 0.5,
      `${name}: "· Ultracode" is on the name's line, after it, inside the button`, { ultra: rest.ultra, name: rest.name, btn: rest.btn });
      check(same(rest.color, want.ultra), `${name}: "· Ultracode" is the theme's purple held to a lightness of ${/max/.test(formula) ? 'at least .78' : 'at most .45'}, fully opaque, as the panel's`,
        { got: rest.color, want: want.ultra, purple: want.purple });
      if (name === 'dark') await shot('claude-ultracode-pill-01-dark', { features: ['claude-ultracode-pill'], part: EDITOR,
        expect: 'A Claude Code chat tab in Dark Modern. Under the message box the model button reads "Other model Medium · Ultracode" on one line (the program runs a model its list has no row of): the model\'s name in light grey, "Medium" in a dimmer grey, then "· Ultracode" in a light lavender purple that reads clearly on the dark ground, brighter than a deep violet. The button is unfilled and has no ring; no menu is open. "· Ultracode" is not cut off, not dark purple and not the same grey as "Medium".' });
      else if (name === 'light') await shot('claude-ultracode-pill-02-light', { features: ['claude-ultracode-pill'], part: EDITOR,
        expect: 'The same tab in Light Modern. The model button reads "Other model Medium · Ultracode" on one line: the name in dark grey, "Medium" in a mid grey, "· Ultracode" in a deep violet purple that reads clearly on the white ground. It is not a pale lavender and not grey. No menu is open.' });
      else if (name === 'hcl') await shot('claude-ultracode-pill-03-high-contrast-light', { features: ['claude-ultracode-pill'], part: EDITOR,
        expect: 'The same tab in Default High Contrast Light (white ground, black words, black edges). The model button reads "Other model Medium · Ultracode" with "· Ultracode" in a deep violet purple, as dark as in Light Modern and not a pale lavender. No menu is open.' });

      await f.hover('#model');
      const over = await reach((x) => x.hover);
      check(over.hover && same(over.color, want.ultra), `${name}: under the pointer "· Ultracode" keeps its colour`, { got: over.color, want: want.ultra });
      await f.click('#model');
      await away();
      const open = await reach((x) => x.open === 'true' && x.menu && !x.hover);
      check(open.open === 'true' && open.menu && same(open.color, want.ultra), `${name}: with the menu open and the pointer away it keeps its colour`, { open: open.open, menu: open.menu, got: open.color, want: want.ultra });
      await page.keyboard.press('Escape');
      await away();
      const shut = await reach((x) => x.open === 'false' && !x.menu);
      check(shut.open === 'false' && !shut.menu, `${name}: Esc closes the menu`, { open: shut.open, menu: shut.menu });
    }
  } finally {
    await theme(themeWas || 'Default Dark Modern').catch(() => {});
    for (const id of ids) await closeTab(id);
    await k.putBack(was).catch(() => {});
  }
}

module.exports = { run, readUltra, THEMES };
