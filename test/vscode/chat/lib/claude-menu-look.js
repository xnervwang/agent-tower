// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The / and @ lists of a Claude Code conversation as the Claude Code panel's new look draws its menus
 * (media/claude-menu-look.css), measured in the window for test/vscode/chat/run.js on the stand-in claude program
 * (helper/claude-stand-in.js) with the profile claude-look-sizes, in Dark Modern, Light Modern and Default High
 * Contrast. Every length within half a pixel (a screen pixel in a zoomed-out window, which draws a ring in whole screen
 * pixels); each colour compared with the theme's variables it is worked out from, both resolved in the page.
 *
 *   "/"       the menu's corners 8px and its shadow the menu shadow (none in a high contrast theme); every row's name
 *             in the menu's ink and the words beside it in the menu's quiet ink at full strength (the theme's text
 *             colour in a high contrast theme); a row's words starting min(8.6em, 30vw) + 10px after its name's left
 *             where the name is shorter than that, their lines 2px higher than the font's size; an action's or a
 *             switch's words whole or not shown, never cut
 *   "/co"     the lit command's words shown whole, on lines under its name when they do not fit beside it
 *   ArrowDown the lit row on the menu's light fill inside a 1px ring of the focus colour, its name in the menu's ink
 *             and its words in the quiet ink mixed toward the strong ink (outside a high contrast theme)
 *   "@zzzq"   the list of files with corners of 8px and the menu shadow, saying No files found
 *
 * The theme and the channel setting are put back as they were.
 */
const path = require('path');
const { kit } = require('./t1-menu');
const SP = require('./screen-px');
let PX = 1;

const EDITOR = '#workbench\\.parts\\.editor';
const THEMES = Object.freeze([['dark', 'Default Dark Modern', 'vscode-dark'], ['light', 'Default Light Modern', 'vscode-light'],
  ['hc', 'Default High Contrast', 'vscode-high-contrast']]);

/* In the page: the open list, its corners and shadow, its rows' names and words with where they start, its lit row,
   and the colours and shadow those take from the theme's variables, resolved in the list as the page resolves its own. */
function readLook() {
  const menu = document.getElementById('menu');
  if (!menu || menu.hidden || !menu.getClientRects().length) return { open: false };
  const canvas = document.createElement('canvas');
  canvas.width = 1; canvas.height = 1;
  const cx = canvas.getContext('2d', { willReadFrequently: true });
  const rgba = (c) => { cx.clearRect(0, 0, 1, 1); cx.fillStyle = 'rgba(0, 0, 0, 0)'; cx.fillStyle = c; cx.fillRect(0, 0, 1, 1); return [...cx.getImageData(0, 0, 1, 1).data].join(','); };
  const probe = (prop, value) => { const p = document.createElement('div'); p.style[prop] = value; menu.append(p); const c = getComputedStyle(p)[prop]; p.remove(); return c; };
  const resolve = (value) => rgba(probe('color', value));
  const cs = getComputedStyle(menu);
  const rows = [...menu.querySelectorAll('.menu-item.slash.panel')].map((r) => {
    const n = r.querySelector(':scope > .menu-name'), d = r.querySelector(':scope > .menu-desc');
    if (!n || !d || !d.textContent.trim()) return null;
    const nb = n.getBoundingClientRect(), db = d.getBoundingClientRect(), dc = getComputedStyle(d);
    const range = document.createRange();
    range.selectNodeContents(n);
    const nameText = range.getBoundingClientRect().width;
    return { name: n.textContent.trim(), nameColor: rgba(getComputedStyle(n).color), descColor: rgba(dc.color), descOpacity: dc.opacity,
      descShown: db.width > 0 && db.top < r.getBoundingClientRect().bottom, from: db.left - nb.left, nameText, em: parseFloat(getComputedStyle(n).fontSize),
      lineHeight: parseFloat(dc.lineHeight), active: r.classList.contains('active') };
  }).filter(Boolean);
  /* An action's or a switch's words: whole inside the box that clips them, or wholly outside it. */
  const hints = [...menu.querySelectorAll('.menu-item.slash.panel:is([data-noted="hint"], .menu-switch)')].map((r) => {
    const d = r.querySelector(':scope > .menu-desc');
    if (!d || !d.textContent.trim()) return null;
    const rc = getComputedStyle(r), rb = r.getBoundingClientRect();
    const box = r.classList.contains('menu-switch') ? d.getBoundingClientRect()
      : { top: rb.top + parseFloat(rc.paddingTop), bottom: rb.bottom - parseFloat(rc.paddingBottom), right: rb.right - parseFloat(rc.paddingRight) };
    const range = document.createRange();
    range.selectNodeContents(d);
    const t = range.getBoundingClientRect();
    return { name: ((r.querySelector('.menu-name') || r).textContent || '').trim(), words: d.textContent.trim(),
      whole: t.right <= box.right + 1 && t.bottom <= box.bottom + 1 && t.top >= box.top - 1, hidden: t.top >= box.bottom - 0.5 };
  }).filter(Boolean);
  const lit = menu.querySelector('.menu-item.active');
  const lc = lit && getComputedStyle(lit);
  const empty = menu.querySelector('.menu-empty');
  return {
    open: true, kind: menu.dataset.kind, radius: [cs.borderTopLeftRadius, cs.borderTopRightRadius, cs.borderBottomRightRadius, cs.borderBottomLeftRadius].map(parseFloat),
    shadow: cs.boxShadow, rows, hints, vw: innerWidth / 100, chatSize: parseFloat(getComputedStyle(document.body).getPropertyValue('--vscode-chat-font-size')) || 13,
    lit: lit ? { name: ((lit.querySelector('.menu-name') || lit).textContent || '').trim(), bg: rgba(lc.backgroundColor), outline: [parseFloat(lc.outlineWidth), lc.outlineStyle, rgba(lc.outlineColor)],
      offset: parseFloat(lc.outlineOffset), nameColor: rgba(getComputedStyle(lit.querySelector('.menu-name') || lit).color),
      descColor: lit.querySelector('.menu-desc') ? rgba(getComputedStyle(lit.querySelector('.menu-desc')).color) : null,
      words: (() => { const d = lit.querySelector(':scope > .menu-desc'), n = lit.querySelector(':scope > .menu-name'); if (!d || !n || !d.textContent.trim()) return null;
        return { hint: lit.dataset.noted === 'hint', text: d.textContent.trim(), white: getComputedStyle(d).whiteSpace, cut: d.scrollHeight > d.clientHeight + 1 || d.scrollWidth > d.clientWidth + 1,
          under: d.getBoundingClientRect().top >= n.getBoundingClientRect().bottom - 0.5 }; })() } : null,
    empty: empty ? empty.textContent : null,
    expect: { shadow: probe('boxShadow', 'var(--cc-menu-shadow)'), ink: resolve('var(--cc-menu-ink)'), quiet: resolve('var(--cc-menu-quiet)'),
      fill: rgba(probe('backgroundColor', 'var(--at-fill)')), accent: resolve('var(--at-accent)'), fg: resolve('var(--vscode-foreground)'),
      litQuiet: resolve('color-mix(in oklab, var(--cc-quiet) 80%, var(--cc-menu-strong))') },
  };
}

const near = (a, b, d = 0.5) => SP.near(a, b, PX, d);

/* t: { page, call, check, shot, until, sleep, folder, root } */
async function run(t) {
  const { page, call, check, shot, until, folder, root } = t;
  PX = await SP.screenPx(page);
  const k = kit(t);
  const was = await k.channels();
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (id) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', id);
  const log = path.join(root, 'claude-menu-look.jsonl');
  let id = '';
  try {
    await k.standIn('Stand-in menu look', 'claude-look-sizes', log);
    const trust = await k.trust(folder);
    check(!!trust && trust.trusted, 'the workspace folder is trusted for Claude Code, as Claude Code records it', trust);
    const c = await k.open();
    id = c.id;
    const f = c.f;
    if (!check(!!f && (await f.evaluate(() => document.body.dataset.agent)) === 'Claude Code', 'New Claude Code Conversation opens a Claude Code chat page in a tab of its own', c.id)) return;
    const listFor = (words, ok) => k.menuFor(f, words, () => true).then(() => until(async () => {
      const x = await f.evaluate(readLook);
      return x.open && ok(x) ? x : null;
    }, 20000, 200));
    const pictures = { dark: (o) => shot('menu-look-01-dark', o), light: (o) => shot('menu-look-02-light', o), hc: (o) => shot('menu-look-03-hc', o),
      darkTyped: (o) => shot('menu-look-04-typed-dark', o), lightTyped: (o) => shot('menu-look-05-typed-light', o), hcTyped: (o) => shot('menu-look-06-typed-hc', o) };

    for (const [name, idOf, kind] of THEMES) {
      await theme(idOf);
      await until(async () => (await f.evaluate((x) => document.body.classList.contains(x), kind)) || null, 15000, 200);
      const contrast = kind.includes('high-contrast');

      // ML1. The command menu's corners, shadow and inks; where a row's words start.
      const all = await listFor('/', (x) => x.kind === 'slash' && x.rows.length > 3);
      if (!check(!!all, `(${name}) "/" opens the command menu with rows that have words beside their names`, all || await f.evaluate(readLook))) continue;
      check(all.radius.every((r) => near(r, 8)), `(${name}) the command menu's corners are 8px, as the panel's menus`, all.radius);
      check(contrast ? all.shadow === 'none' : all.shadow === all.expect.shadow && all.shadow !== 'none',
        `(${name}) the command menu has ${contrast ? 'no shadow' : 'the menu shadow'}`, { shadow: all.shadow, expect: all.expect.shadow });
      const unlit = all.rows.filter((r) => !r.active);
      check(unlit.every((r) => r.nameColor === all.expect.ink), `(${name}) every name is in the menu's ink`, { rows: unlit.slice(0, 6).map((r) => [r.name, r.nameColor]), ink: all.expect.ink });
      check(unlit.every((r) => r.descColor === all.expect.quiet && r.descOpacity === '1') && (!contrast || all.expect.quiet === all.expect.fg),
        `(${name}) the words beside a name are in the menu's quiet ink at full strength${contrast ? ', the theme\'s text colour here' : ''}`,
        { rows: unlit.slice(0, 6).map((r) => [r.name, r.descColor, r.descOpacity]), quiet: all.expect.quiet, fg: all.expect.fg });
      const short = all.rows.filter((r) => r.descShown && r.nameText < Math.min(8.6 * r.em, 30 * all.vw) - 1);
      check(short.length > 0 && short.every((r) => near(r.from, Math.min(8.6 * r.em, 30 * all.vw) + 10)),
        `(${name}) a short name's words start min(8.6em, 30vw) + 10px after the name's left`, short.slice(0, 6).map((r) => [r.name, r.from, Math.min(8.6 * r.em, 30 * all.vw) + 10]));
      check(all.rows.every((r) => near(r.lineHeight, all.chatSize + 2)), `(${name}) the words' lines are 2px higher than the font's size`, all.rows.slice(0, 4).map((r) => [r.name, r.lineHeight, all.chatSize]));

      check(all.hints.length > 0 && all.hints.every((h) => h.whole || h.hidden), `(${name}) an action's or a switch's words show whole or not at all, never cut`, all.hints);

      // ML2. The lit row by the keys.
      await f.press('#input', 'ArrowDown');
      const lit = await until(async () => { const x = await f.evaluate(readLook); return x.open && x.lit ? x : null; }, 10000, 200);
      if (check(!!lit, `(${name}) ArrowDown lights a row`, lit) && !contrast) {
        const l = lit.lit;
        check(l.bg === lit.expect.fill && SP.isEdge(l.outline[0], 1, PX) && l.outline[1] === 'solid' && l.outline[2] === lit.expect.accent && near(l.offset, -1),
          `(${name}) the lit row is on the menu's light fill inside a 1px ring of the focus colour`, { lit: l, expect: lit.expect });
        check(l.nameColor === lit.expect.ink && (l.descColor === null || l.descColor === lit.expect.litQuiet),
          `(${name}) the lit row's name stays in the menu's ink and its words a little stronger than the quiet ink, as the panel lights them`, { lit: l, expect: lit.expect });
      }
      await pictures[name]({ features: ['claude-menu-look'], part: EDITOR,
        expect: `The command menu open over the message box in ${idOf} with rounded corners of 8px${contrast ? ' and no shadow' : ' and a soft shadow round it, darker under it'}. Each row's name in the menu's text colour and the words beside it in a quieter colour, all of them starting in one column a little right of the names; long names wrap rather than end in an ellipsis. One row lit${contrast ? ' with the theme\'s ring' : ' on a light fill inside a thin ring of the focus colour, its words a little stronger than the others\''}. No row filled with the list's selection colour.` });

      // ML2b. Words typed: the lit command's words shown whole, under its name when they do not fit beside it.
      /* The keys move the light down to the first command with words beside it: an action's words keep their own rule. */
      let typed = await listFor('/co', (x) => x.kind === 'slash' && !!x.lit);
      for (let i = 0; typed && i < 20 && !(typed.lit.words && !typed.lit.words.hint); i++) {
        const before = typed.lit.name;
        await f.press('#input', 'ArrowDown');
        typed = await until(async () => { const x = await f.evaluate(readLook); return x.open && x.lit && x.lit.name !== before ? x : null; }, 5000, 100);
      }
      if (check(!!typed && !!typed.lit.words && !typed.lit.words.hint, `(${name}) "/co" lists a command with words beside it, lit by the keys`, typed || await f.evaluate(readLook))) {
        const w = typed.lit.words;
        check(w.white === 'normal' && !w.cut, `(${name}) the lit command's words are shown whole${w.under ? ', on lines under its name' : ''}`, { name: typed.lit.name, words: w });
      }
      await pictures[name + 'Typed']({ features: ['claude-menu-look'], part: EDITOR,
        expect: `The command menu for "/co" in ${idOf}: the first row lit, its words shown whole; words too long for the row's line go on a line of their own under the name, not cut with an ellipsis. The other rows each one line.` });

      // ML3. The list of files, with nothing matching.
      const none = await listFor('@zzzq', (x) => x.kind === 'at' && x.empty !== null && !/Looking/.test(x.empty));
      if (check(!!none, `(${name}) "@zzzq" opens the list of files with nothing in it`, none || await f.evaluate(readLook))) {
        check(none.empty === 'No files found', `(${name}) the list of files says No files found, as the panel's`, none.empty);
        check(none.radius.every((r) => near(r, 8)) && (contrast ? none.shadow === 'none' : none.shadow === none.expect.shadow),
          `(${name}) the list of files has corners of 8px and ${contrast ? 'no shadow' : 'the menu shadow'}`, { radius: none.radius, shadow: none.shadow, expect: none.expect.shadow });
      }
      await f.fill('#input', '');
    }
  } finally {
    await page.keyboard.press('Escape').catch(() => {});
    if (id) await k.close(id);
    await k.putBack(was).catch(() => {});
    await theme(themeWas || 'Default Dark Modern').catch(() => {});
  }
}

module.exports = { run, readLook };
