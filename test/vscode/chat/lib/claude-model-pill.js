// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The model button under the message box of a Claude Code page, as the Claude Code panel's new look draws its own,
 * measured in the window (getComputedStyle and the parts' boxes) for test/vscode/chat/run.js, on the stand-in claude
 * program of a channel whose profile (helper/stand-in-profiles/claude-model-pill.js) gives its models the usual
 * efforts, Medium applied; in Dark Modern, Light Modern and Default High Contrast. Every colour is compared with the
 * colour the panel's own formula gives from the theme's colours, worked out in the page apart from the page's CSS, a
 * channel off by one at most; every length within half a pixel.
 *
 *   at rest              26px high, 6px at its sides, its words 6px in, corners of 6px, unfilled, no ring; the pill
 *                        round it the same box, 2px after the context ring; the name in the text colour, the effort in
 *                        the quiet ink
 *   under the pointer    the ghost button's hover fill (the text colour 14% over nothing, 11% in a light theme, the
 *                        toolbar's hover fill in a high contrast one), the effort in the text colour, no edge; in a
 *                        high contrast theme a dashed ring of the focus colour 1px wide and 1px inside it
 *   its menu open        the pointer away: the same fill and effort, the fill's edge 1px inside it (the contrast border
 *                        in a high contrast theme, nothing in the others), the high contrast theme's dashed ring; the
 *                        menu's left edge on the button's
 *   closed with Esc      the pointer away: unfilled again, the effort back in the quiet ink
 *   the message box      the text 12px under its top edge and 10px over the buttons, a row 41.5px high at 13px, the
 *                        placeholder where the text starts; the row of buttons 1px under it and 32px high (Dark Modern)
 *   an OpenCode page     the same box, and the same fill under the pointer (Dark Modern)
 *
 * The theme and the channel setting are put back as they were.
 */
const path = require('path');
const { kit } = require('./t1-menu');
const { inks, EXPECT } = require('./claude-styleset');
const SP = require('./screen-px');

const EDITOR = '#workbench\\.parts\\.editor';
const THEMES = Object.freeze([['dark', 'Default Dark Modern', 'vscode-dark'], ['light', 'Default Light Modern', 'vscode-light'],
  ['hc', 'Default High Contrast', 'vscode-high-contrast']]);
/* The panel's inks for the button, from the theme's colours: the text colour (P), the quiet ink, the ghost button's
   hover fill, the edge of a control's fill and the focus ring's colour. */
const FORMULAS = Object.freeze({
  dark: { P: EXPECT.dark.P, quiet: EXPECT.dark.quiet, fill: 'color-mix(in srgb, $P 14%, transparent)', edge: 'transparent', accent: EXPECT.dark.accent },
  light: { P: EXPECT.light.P, quiet: EXPECT.light.quiet, fill: 'color-mix(in srgb, $P 11%, transparent)', edge: 'transparent', accent: EXPECT.light.accent },
  hc: { P: 'var(--vscode-foreground)', quiet: 'var(--vscode-descriptionForeground)', fill: 'var(--vscode-toolbar-hoverBackground, transparent)',
    edge: 'var(--vscode-contrastBorder)', accent: 'var(--vscode-focusBorder)' },
});

/* In the page: the model button, its pill, its name and effort, where its words start, the context ring before it and
   the model menu, if open. */
function readPill() {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 1;
  const cx = cv.getContext('2d', { willReadFrequently: true });
  const rgba = (c) => { cx.clearRect(0, 0, 1, 1); cx.fillStyle = '#000'; cx.fillStyle = c; cx.fillRect(0, 0, 1, 1); const d = cx.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], Math.round(d[3] / 255 * 1000) / 1000]; };
  const btn = document.getElementById('model');
  if (!btn || !btn.getClientRects().length) return null;
  const pill = btn.closest('.model-pill');
  const box = (e) => { if (!e || !e.getClientRects().length) return null; const r = e.getBoundingClientRect(); return { x: r.left, right: r.right, y: r.top, w: r.width, h: r.height }; };
  const c = getComputedStyle(btn), pc = getComputedStyle(pill);
  const ring = c.boxShadow === 'none' ? null : { inset: /inset/.test(c.boxShadow), width: (c.boxShadow.match(/0px 0px 0px (\d+(\.\d+)?)px/) || [])[1] || '',
    color: rgba((c.boxShadow.match(/^(rgba?|oklab|oklch|color)\([^)]*\)/) || [''])[0]) };
  const name = btn.querySelector('.model-name'), effort = btn.querySelector('.model-effort');
  const words = (() => { const w = document.createTreeWalker(btn, NodeFilter.SHOW_TEXT); let n; while ((n = w.nextNode())) if (n.data.trim()) { const r = document.createRange(); r.selectNodeContents(n); return r.getBoundingClientRect().left; } return null; })();
  const menu = document.getElementById('modelMenu');
  const input = document.getElementById('input'), tools = document.getElementById('tools'), composer = document.getElementById('composer');
  const hint = document.querySelector('#input + .input-hint');
  const rows = { input: box(input), tools: box(tools), composer: box(composer), toolsTop: parseFloat(getComputedStyle(tools).paddingTop),
    em: parseFloat(getComputedStyle(input).fontSize), hint: hint && hint.getClientRects().length ? box(hint) : null };
  let before = pill.previousElementSibling;
  while (before && !before.getClientRects().length) before = before.previousElementSibling;
  return { agent: document.body.dataset.agent, kind: document.body.className, hover: btn.matches(':hover'), open: btn.getAttribute('aria-expanded'),
    btn: box(btn), pill: box(pill), prev: box(before), words, text: btn.textContent.trim(),
    pad: [c.paddingTop, c.paddingRight, c.paddingBottom, c.paddingLeft].map(parseFloat), radius: c.borderTopLeftRadius, line: c.lineHeight,
    bg: rgba(c.backgroundColor), pillBg: rgba(pc.backgroundColor), pillPad: [pc.paddingLeft, pc.paddingRight].map(parseFloat), ring,
    outline: { style: c.outlineStyle, width: parseFloat(c.outlineWidth), offset: parseFloat(c.outlineOffset), color: rgba(c.outlineColor) },
    name: name ? rgba(getComputedStyle(name).color) : null, effort: effort ? rgba(getComputedStyle(effort).color) : null, effortText: effort ? effort.textContent.trim() : '',
    menu: menu && !menu.hidden && menu.getClientRects().length ? box(menu) : null, rows,
    /* The name the button gives the model, and the name of the row its menu checks, while it is open. */
    named: name ? name.textContent.trim() : '', checked: menu && !menu.hidden ? [...menu.querySelectorAll('.model-row.current .menu-name')].map((n) => n.textContent.trim()) : [] };
}

/* Whether colours `a` and `b` ([r, g, b, a]) are the same, a channel off by one at most; two fully clear colours are the
   same whatever their channels. */
const same = (a, b) => !!a && !!b && ((a[3] === 0 && b[3] === 0) || (a.slice(0, 3).every((v, i) => Math.abs(v - b[i]) <= 1) && Math.abs(a[3] - b[3]) <= 0.01));
/* A length as the screen draws it: within one screen pixel too where the window is zoomed out (screen-px.js). */
let PX = 1;
const near = (a, b, d = 0.5) => SP.near(a, b, PX, d);
const CLEAR = [0, 0, 0, 0];

/* t: { page, call, check, shot, until, sleep, frameWith, folder, root } */
async function run(t) {
  PX = await SP.screenPx(t.page);
  const { page, call, check, shot, until, frameWith, folder, root } = t;
  const k = kit(t);
  const was = await k.channels();
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (id) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', id);
  const log = path.join(root, 'claude-model-pill.jsonl');
  const ids = [];
  const closeTab = (id) => call('await vscode.window.tabGroups.close(vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && x.input.uri.path.split("/")[1] === arg)); return true;', id).catch(() => false);
  try {
    await k.standIn('Stand-in model pill', 'claude-model-pill', log);
    const trust = await k.trust(folder);
    check(!!trust && trust.trusted, 'the workspace folder is trusted for Claude Code, as Claude Code records it', trust);
    const c = await k.open();
    ids.push(c.id);
    const f = c.f;
    if (!check(!!f && (await f.evaluate(() => document.body.dataset.agent)) === 'Claude Code', 'New Claude Code Conversation opens a Claude Code chat page in a tab of its own', c.id)) return;
    const named = await until(async () => { const x = await f.evaluate(readPill); return x && /^medium$/i.test(x.effortText) ? x : null; }, 30000, 300);
    if (!check(!!named, 'the model button names the model and, after it, the effort Medium', named || await f.evaluate(readPill))) return;

    /* The pointer away from the button, over the conversation inside the page. */
    const away = async (fr) => {
      const fb = await (await fr.frameElement()).boundingBox();
      await page.mouse.move(fb.x + fb.width / 2, fb.y + 60);
      await page.mouse.move(fb.x + fb.width / 2 + 4, fb.y + 64);
    };
    /* The button once `test(reading)` holds, else as it is. */
    const reach = async (fr, test) => (await until(async () => { const x = await fr.evaluate(readPill); return x && test(x) ? x : null; }, 15000, 200)) || fr.evaluate(readPill);

    for (const [name, id, kind] of THEMES) {
      await theme(id);
      await away(f);
      const want = await f.evaluate(inks, FORMULAS[name]);
      /* The theme taken: the button's name in the theme's text colour. */
      const rest = await reach(f, (x) => x.kind.split(' ').includes(kind) && !x.hover && same(x.name, want.P));
      check(rest.kind.split(' ').includes(kind) && !rest.hover, `the page follows ${id}`, rest.kind);
      check(near(rest.btn.h, 26) && near(rest.pad[1], 6) && near(rest.pad[3], 6) && near(rest.words - rest.btn.x, 6) && rest.radius === '6px' && rest.line === '26px',
        `${name}: the model button is 26px high with 6px at its sides, its words 6px in, its corners 6px, as the panel's`, rest);
      check(near(rest.pill.x, rest.btn.x) && near(rest.pill.w, rest.btn.w) && near(rest.pill.h, 26) && rest.pillPad.every((p) => p === 0) && !!rest.prev && near(rest.btn.x - rest.prev.right, 2),
        `${name}: the pill round it is the same box, 2px after the context ring`, { pill: rest.pill, btn: rest.btn, prev: rest.prev, pillPad: rest.pillPad });
      check(same(rest.bg, CLEAR) && same(rest.pillBg, CLEAR) && !rest.ring && rest.outline.style === 'none', `${name}: at rest it is unfilled, with no edge or ring`, rest);
      check(same(rest.name, want.P) && same(rest.effort, want.quiet), `${name}: the name in the panel's text colour and the effort in its quiet ink`, { name: rest.name, effort: rest.effort, want });
      if (name === 'dark') {
        /* The message box's rows: the text 12px under its top edge and 10px over the buttons, one line 1.5 high; the
           buttons 1px under it, 32px high with 5px at their foot; the placeholder on the text's first line. */
        const R = rest.rows, line = 12 + 10 + R.em * 1.5;
        check(near(R.input.h, line) && near(R.input.y - R.composer.y, 1) && near(R.tools.y, R.input.y + R.input.h) && near(R.toolsTop, 1)
          && near(rest.btn.y - R.tools.y, 1) && near(R.tools.h, 1 + 26 + 5), `the text's row is ${line}px high, 41.5px at 13px, and the row of buttons 32px, its buttons 1px under the text, as the panel's`, R);
        check(!!R.hint && near(R.hint.y - R.input.y, 12), "the placeholder 12px under the box's top edge, where the text starts", R.hint);
      }

      await f.hover('#model');
      const over = await reach(f, (x) => x.hover && same(x.bg, want.fill));
      check(over.hover && same(over.bg, want.fill) && same(over.pillBg, CLEAR), `${name}: under the pointer it takes the ghost button's hover fill`, { bg: over.bg, pillBg: over.pillBg, want: want.fill });
      check(same(over.effort, want.P) && !over.ring, `${name}: the effort turns to the text colour, and no edge is drawn`, { effort: over.effort, ring: over.ring, want: want.P });
      if (name === 'hc') check(over.outline.style === 'dashed' && near(over.outline.width, 1) && near(over.outline.offset, -1) && same(over.outline.color, want.accent),
        'hc: a dashed ring of the focus colour, 1px wide and 1px inside the button', { outline: over.outline, want: want.accent });
      else check(over.outline.style === 'none', `${name}: no ring under the pointer`, over.outline);
      if (name === 'dark') await shot('claude-model-pill-01-hover-dark', { features: ['claude-model-pill'], part: EDITOR,
        expect: 'A Claude Code chat tab in Dark Modern, the pointer on the model button under the message box: the words "Default Medium" ("Medium" as light as the model\'s name) on a faint grey rounded box 26 pixels high that reaches 6 pixels past the words at each end and is exactly as high as the + and / buttons and the context ring before it, 2 pixels after the ring. No outline or ring round the box, no menu open.' });

      await f.click('#model');
      await away(f);
      const open = await reach(f, (x) => x.open === 'true' && !!x.menu && !x.hover);
      if (check(open.open === 'true' && !!open.menu && !open.hover, `${name}: a click opens the model menu, and the pointer leaves the button`, open)) {
        check(same(open.bg, want.fill) && same(open.effort, want.P), `${name}: with its menu open it keeps the hover fill and the effort in the text colour`, { bg: open.bg, effort: open.effort, want });
        check(!!open.ring && open.ring.inset && open.ring.width === '1' && same(open.ring.color, want.edge),
          `${name}: and draws the fill's edge 1px inside it, ${name === 'hc' ? 'the contrast border' : 'clear'}`, { ring: open.ring, want: want.edge });
        if (name === 'hc') check(open.outline.style === 'dashed' && near(open.outline.offset, -1) && same(open.outline.color, want.accent), 'hc: and the dashed ring of the focus colour', open.outline);
        else check(open.outline.style === 'none', `${name}: and no ring`, open.outline);
        check(near(open.menu.x, open.btn.x), `${name}: the menu's left edge is on the button's`, { menu: open.menu, btn: open.btn });
        check(open.named === 'Default' && open.checked.join() === 'Default', `${name}: when the program runs the model Default resolves to, the button says Default and the menu checks Default, as on the panel`,
          { named: open.named, checked: open.checked });
      }
      if (name === 'dark') await shot('claude-model-pill-02-open-dark', { features: ['claude-model-pill'], part: EDITOR,
        expect: 'The same tab with the model menu open over the message box, its left edge straight above the left edge of the model button, the Default row checked. The button under the box still on its faint grey rounded fill, "Default Medium" in light grey, the pointer not on it. No coloured ring or outline round the button.' });
      else if (name === 'light') await shot('claude-model-pill-03-open-light', { features: ['claude-model-pill'], part: EDITOR,
        expect: 'The same tab in Light Modern with the model menu open: under the message box the model button "Default Medium" in dark grey on a faint grey rounded fill 26 pixels high, "Medium" as dark as the model\'s name, the menu\'s left edge above the button\'s. No outline round the button.' });
      else await shot('claude-model-pill-04-open-hc', { features: ['claude-model-pill'], part: EDITOR,
        expect: 'The same tab in Default High Contrast (black ground, white words) with the model menu open: the model button "Default Medium" in white with no fill, its rounded edge drawn as a dashed line, orange dashes with light blue between them; the context ring and the other buttons with no such line. No grey fill anywhere on the button.' });

      await page.keyboard.press('Escape');
      await away(f);
      const shut = await reach(f, (x) => x.open === 'false' && !x.menu && !x.hover && same(x.bg, CLEAR));
      check(shut.open === 'false' && !shut.menu && same(shut.bg, CLEAR) && !shut.ring && same(shut.effort, want.quiet),
        `${name}: Esc closes the menu, and with the pointer away the button is unfilled again, the effort back in the quiet ink`, shut);
    }

    /* An OpenCode page draws the same button. */
    await theme('Default Dark Modern');
    const known = ((await call('return vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom).map((x) => x.input.uri.path.split("/")[1]);')) || []);
    await call('await vscode.commands.executeCommand("notifications.clearAll"); return vscode.commands.executeCommand("agentTower.chat.newConversation");').catch(() => {});
    const oid = await until(async () => {
      const x = await call('return vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && x.isActive).map((x) => x.input.uri.path.split("/")[1]);');
      return (x || []).find((y) => !known.includes(y)) || null;
    }, 30000);
    if (oid) ids.push(oid);
    const o = oid ? await frameWith(page, 'body[data-agent="OpenCode"] #input', 20000, oid) : null;
    if (check(!!o, 'New Conversation opens an OpenCode page', oid)) {
      const want = await o.evaluate(inks, FORMULAS.dark);
      await away(o);
      const rest = await reach(o, (x) => x.agent === 'OpenCode' && !x.hover && near(x.btn.h, 26));
      check(near(rest.btn.h, 26) && near(rest.pad[1], 6) && near(rest.pad[3], 6) && rest.radius === '6px' && same(rest.bg, CLEAR) && near(rest.pill.x, rest.btn.x),
        'on an OpenCode page the model button is the same unfilled box, 26px high with 6px at its sides', rest);
      await o.hover('#model');
      const over = await reach(o, (x) => x.hover && same(x.bg, want.fill));
      check(over.hover && same(over.bg, want.fill), 'and takes the same fill under the pointer', { bg: over.bg, want: want.fill });
      await away(o);
    }
  } finally {
    await theme(themeWas || 'Default Dark Modern').catch(() => {});
    for (const id of ids) await closeTab(id);
    await k.putBack(was).catch(() => {});
  }
}

module.exports = { run, readPill, FORMULAS };
