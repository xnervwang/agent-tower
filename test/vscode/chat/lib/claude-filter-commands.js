// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The command menu the / button under the message box opens on a Claude Code page, as the Claude Code panel's new look
 * opens it from its button (media/claude-command-filter.js, claude-command-filter.css), measured in the window for
 * test/vscode/chat/run.js on the stand-in claude program (helper/claude-stand-in.js) with the profile
 * claude-look-sizes, in Dark Modern, Light Modern and Default High Contrast. Lengths within half a pixel; each colour
 * compared with the theme's variables it is worked out from, both resolved in the page.
 *
 *   / button   the menu opens with a Filter commands… field at its top that has the keyboard, the box left empty; the
 *              button says it is expanded and is drawn pressed: a ghost button's fill under the pointer with the fill's
 *              edge inside it, in a high contrast theme no fill, the contrast border inside it and a dashed ring of
 *              the focus colour round it
 *   field      across the menu inside its edge, 12px at its sides and 8px over and under its words, 1em + 5px lines,
 *              no fill, a line under it only, in the control edge's colour while it has the focus; its words in the
 *              menu's strong ink and its placeholder in the menu's quiet ink. In a high contrast theme a box 5px in from
 *              the menu's edges and 4px over the list, 1px round it with corners of 6px, 4px over and under its words
 *              and 6px at their sides; its edge the focus colour with no row lit, the strong hairline with one lit
 *   list       right under the field (4px under it in a high contrast theme), scrolling on its own; with nothing typed
 *              no Slash commands section and no row lit; Down lights the first row; "co" lights the first row; a "/"
 *              typed first brings the Slash commands section; "zzzq" says No matching commands
 *   keys       Esc closes the menu, the keyboard back in the box; Enter and Tab take the lit row (Mention file from
 *              this project puts an @ in front of the box's words); the button pressed again closes the menu; words in
 *              the box stay as they are
 *
 * The theme and the channel setting are put back as they were.
 */
const path = require('path');
const { kit } = require('./t1-menu');
const SP = require('./screen-px');
const { pointerAway } = require('./pointer-away');
let PX = 1;

const EDITOR = '#workbench\\.parts\\.editor';
const FIELD = '#menu .menu-filter';
const THEMES = Object.freeze([['dark', 'Default Dark Modern', 'vscode-dark'], ['light', 'Default Light Modern', 'vscode-light'],
  ['hc', 'Default High Contrast', 'vscode-high-contrast']]);

/* In the page: the open menu, its field and list, the / button, the box, and the colours they are compared with,
   worked out from the theme's variables in the menu, as "r,g,b,a". */
function readFilter() {
  const menu = document.getElementById('menu');
  const input = document.getElementById('input');
  const btn = document.getElementById('slashBtn');
  const cv = document.createElement('canvas');
  cv.width = 1; cv.height = 1;
  const cx = cv.getContext('2d', { willReadFrequently: true });
  const rgba = (c) => { cx.clearRect(0, 0, 1, 1); cx.fillStyle = 'rgba(0, 0, 0, 0)'; cx.fillStyle = c; cx.fillRect(0, 0, 1, 1); return [...cx.getImageData(0, 0, 1, 1).data].join(','); };
  const resolve = (value, host) => { const p = document.createElement('div'); p.style.color = value; (host || document.body).append(p); const c = getComputedStyle(p).color; p.remove(); return rgba(c); };
  const box = (e) => { const b = e.getBoundingClientRect(); return { left: b.left, top: b.top, right: b.right, bottom: b.bottom, width: b.width, height: b.height }; };
  const bs = btn ? getComputedStyle(btn) : null;
  const out = { open: !!menu && !menu.hidden && menu.getClientRects().length > 0, filtered: !!menu && 'filter' in menu.dataset, input: input ? input.value : null,
    boxFocused: document.activeElement === input, expanded: btn ? btn.getAttribute('aria-expanded') : null,
    button: bs ? { bg: rgba(bs.backgroundColor), shadow: bs.boxShadow, outline: [bs.outlineStyle, parseFloat(bs.outlineWidth), rgba(bs.outlineColor)] } : null,
    expect: { ghost: resolve('var(--cc-ghost-hover)'), fillEdge: resolve('var(--cc-fill-border)'), accent: resolve('var(--at-accent)') } };
  const field = menu && menu.querySelector(':scope > .menu-filter');
  const list = menu && menu.querySelector(':scope > .menu-list');
  if (!out.open || !field || !list) return out;
  const fc = getComputedStyle(field), ph = getComputedStyle(field, '::placeholder'), mc = getComputedStyle(menu);
  const text = (n) => (n ? n.textContent.replace(/\s+/g, ' ').trim() : '');
  return { ...out,
    field: { ...box(field), focused: document.activeElement === field, value: field.value, placeholder: field.placeholder, role: field.getAttribute('role'),
      controls: field.getAttribute('aria-controls'), active: field.getAttribute('aria-activedescendant'),
      pad: ['paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft'].map((k) => parseFloat(fc[k])),
      margin: ['marginTop', 'marginRight', 'marginBottom', 'marginLeft'].map((k) => parseFloat(fc[k])),
      border: ['borderTopWidth', 'borderRightWidth', 'borderBottomWidth', 'borderLeftWidth'].map((k) => parseFloat(fc[k])),
      borderColor: rgba(fc.borderBottomColor), borderTop: rgba(fc.borderTopColor), radius: parseFloat(fc.borderTopLeftRadius),
      bg: rgba(fc.backgroundColor), color: rgba(fc.color), ph: rgba(ph.color), phOpacity: ph.opacity, font: parseFloat(fc.fontSize), line: parseFloat(fc.lineHeight) },
    menu: { ...box(menu), clientLeft: menu.clientLeft, clientTop: menu.clientTop, clientWidth: menu.clientWidth, overflow: mc.overflowY, scroller: list.scrollHeight > list.clientHeight },
    list: { ...box(list), id: list.id, role: list.getAttribute('role'), overflow: getComputedStyle(list).overflowY, padTop: parseFloat(getComputedStyle(list).paddingTop) },
    sections: [...list.querySelectorAll('.panel-section')].map(text),
    rows: [...list.querySelectorAll('.menu-item')].length,
    lit: (() => { const l = list.querySelector('.menu-item.active'); return l ? { id: l.id, name: text(l.querySelector('.menu-name') || l) } : null; })(),
    first: (() => { const l = list.querySelector('.menu-item'); return l ? { id: l.id, name: text(l.querySelector('.menu-name') || l) } : null; })(),
    empty: text(list.querySelector('.menu-empty')) || null,
    expect: { ...out.expect, strong: resolve('var(--cc-menu-strong)', menu), quiet: resolve('var(--cc-menu-quiet)', menu), plainQuiet: resolve('var(--cc-quiet)', menu),
      hairline: resolve('var(--at-hairline)', menu), strongHairline: resolve('var(--at-hairline-strong)', menu), control: resolve('var(--cc-control-border)', menu) } };
}

const near = (a, b, d = 0.5) => SP.near(a, b, PX, d);

/* t: { page, call, check, shot, until, folder, root } */
async function run(t) {
  const { page, call, check, shot, until, folder, root } = t;
  PX = await SP.screenPx(page);
  const k = kit(t);
  const was = await k.channels();
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (id) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', id);
  const log = path.join(root, 'claude-filter-commands.jsonl');
  let id = '';
  try {
    await k.standIn('Stand-in filter commands', 'claude-look-sizes', log);
    const trust = await k.trust(folder);
    check(!!trust && trust.trusted, 'the workspace folder is trusted for Claude Code, as Claude Code records it', trust);
    const c = await k.open();
    id = c.id;
    const f = c.f;
    if (!check(!!f && (await f.evaluate(() => document.body.dataset.agent)) === 'Claude Code', 'New Claude Code Conversation opens a Claude Code chat page in a tab of its own', c.id)) return;
    /* The program's commands come once it has started: the menu "/" typed opens lists them. */
    const ready = await k.menuFor(f, '/', (x) => x.open && x.kind === 'slash' && x.sections.some((s) => /slash commands/i.test(s.title || s)), 30000);
    check(!!ready, 'the program has given its commands (the menu "/" typed opens has a Slash commands section)', ready);
    await f.fill('#input', '');
    await f.press('#input', 'Escape');
    const read = () => f.evaluate(readFilter);
    const wait = (ok, ms = 10000) => until(async () => { const x = await read(); return ok(x) ? x : null; }, ms, 100);
    /* The / button pressed, the pointer taken off it so that only the pressed look shows. */
    const press = async () => { await f.click('#slashBtn'); await pointerAway(page, f, until); };
    const pictures = { dark: (o) => shot('claude-filter-commands-01-dark', o), light: (o) => shot('claude-filter-commands-02-light', o),
      hc: (o) => shot('claude-filter-commands-03-hc', o) };

    for (const [name, idOf, kind] of THEMES) {
      await theme(idOf);
      await until(async () => (await f.evaluate((x) => document.body.classList.contains(x), kind)) || null, 15000, 200);
      const contrast = kind.includes('high-contrast');
      await f.fill('#input', '');
      await press();
      const x = await wait((y) => y.open && y.filtered && y.field && y.field.focused && y.rows > 0);
      if (!check(!!x, `(${name}) the / button opens the command menu with a field at its top that has the keyboard`, x || await read())) continue;
      const fd = x.field;

      // FC1. The field, the box left as it was, the button pressed.
      check(fd.placeholder === 'Filter commands…' && fd.value === '' && x.input === '' && !x.boxFocused,
        `(${name}) the field says Filter commands…, empty, and the box stays empty`, { placeholder: fd.placeholder, value: fd.value, box: x.input });
      check(fd.role === 'combobox' && fd.controls === x.list.id && x.list.role === 'listbox' && fd.active === null,
        `(${name}) the field is a combobox for the list, with no row lit`, { role: fd.role, controls: fd.controls, list: x.list.id, listRole: x.list.role, active: fd.active });
      check(x.expanded === 'true', `(${name}) the / button says its menu is open`, x.expanded);
      if (!contrast) {
        check(x.button.bg === x.expect.ghost && /inset/.test(x.button.shadow), `(${name}) the / button is drawn pressed: the ghost button's fill under the pointer, the fill's edge inside it`,
          { button: x.button, expect: x.expect });
      } else {
        check(x.button.bg === '0,0,0,0' && /inset/.test(x.button.shadow) && x.button.outline[0] === 'dashed' && near(x.button.outline[1], 1) && x.button.outline[2] === x.expect.accent,
          `(${name}) the / button pressed has no fill, the contrast border inside it and a dashed ring of the focus colour`, { button: x.button, expect: x.expect });
      }
      const line = fd.font + 5;
      check(near(fd.line, line), `(${name}) the field's words are on the rows' line, 1em + 5px`, { line: fd.line, font: fd.font });
      check(fd.bg === '0,0,0,0' && fd.color === x.expect.strong && fd.ph === (contrast ? x.expect.plainQuiet : x.expect.quiet) && fd.phOpacity === '1',
        `(${name}) the field has no fill, its words in the menu's strong ink and its placeholder in the ${contrast ? 'quiet' : 'menu\'s quiet'} ink`,
        { bg: fd.bg, color: fd.color, ph: fd.ph, opacity: fd.phOpacity, expect: x.expect });
      if (!contrast) {
        check(near(fd.left, x.menu.left + x.menu.clientLeft) && near(fd.width, x.menu.clientWidth) && near(fd.top, x.menu.top + x.menu.clientTop),
          `(${name}) the field runs across the menu inside its edge, at its top`, { field: fd, menu: x.menu });
        check(fd.pad.every((p, i) => near(p, [8, 12, 8, 12][i])) && fd.margin.every((m) => near(m, 0)) && near(fd.radius, 0),
          `(${name}) 12px at the field's sides and 8px over and under its words, no margin and no corners`, { pad: fd.pad, margin: fd.margin, radius: fd.radius });
        check(SP.isEdge(fd.border[2], 1, PX) && fd.border[0] === 0 && fd.border[1] === 0 && fd.border[3] === 0 && fd.borderColor === x.expect.control,
          `(${name}) a line under the field only, in the control edge's colour while the field has the focus`, { border: fd.border, color: fd.borderColor, expect: x.expect.control });
        check(near(fd.height, 16 + line + fd.border[2]), `(${name}) the field is ${16 + line + 1}px high`, { height: fd.height, line });
        check(near(x.list.top, fd.bottom), `(${name}) the list starts right under the field`, { list: x.list.top, field: fd.bottom });
      } else {
        check(fd.margin.every((m, i) => near(m, [5, 5, 4, 5][i])) && fd.pad.every((p, i) => near(p, [4, 6, 4, 6][i])) && near(fd.radius, 6),
          `(${name}) the field is a box 5px in from the menu's edges and 4px over the list, 4px over and under its words and 6px at their sides, corners of 6px`,
          { margin: fd.margin, pad: fd.pad, radius: fd.radius });
        check(fd.border.every((w) => SP.isEdge(w, 1, PX)) && fd.borderColor === x.expect.accent,
          `(${name}) 1px round the field, in the focus colour while no row is lit`, { border: fd.border, color: fd.borderColor, expect: x.expect.accent });
        check(near(fd.height, 8 + line + 2 * fd.border[0]), `(${name}) the field is ${8 + line + 2}px high`, { height: fd.height, line });
        check(near(fd.left, x.menu.left + x.menu.clientLeft + 5) && near(x.list.top, fd.bottom + 4), `(${name}) the field 5px in from the menu's edge, the list 4px under it`, { field: fd, list: x.list.top });
      }
      check(x.menu.overflow === 'hidden' && x.list.overflow === 'auto' && near(x.list.padTop, 4), `(${name}) the list scrolls on its own under the field, 4px over its first row`,
        { menu: x.menu.overflow, list: x.list.overflow, padTop: x.list.padTop });

      // FC2. What the menu lists with nothing typed.
      check(!x.sections.some((s) => /^slash commands$/i.test(s)) && x.sections.length > 2 && x.lit === null,
        `(${name}) with nothing typed: the panel's sections but not Slash commands, no row lit`, { sections: x.sections, lit: x.lit });
      await pictures[name]({ features: ['claude-filter-commands'], part: EDITOR,
        expect: `The command menu over the message box in ${idOf}, opened with the / button: at its top a field reading Filter commands… in a quiet colour${contrast ? ', drawn as a box with rounded corners and an edge in the theme\'s focus colour' : ', with no fill and a thin line under it across the whole menu'}, and under it the sections Context, Session, Model and the others, with no Slash commands section and no row lit. The message box under the menu is empty, with no slash typed in it, and the / button under it looks pressed. No row is filled with the list's selection colour and the field is not cut off by the menu's edge.` });

      // FC3. Down lights the first row; in a high contrast theme the field's edge leaves the focus colour.
      await f.press(FIELD, 'ArrowDown');
      const down = await wait((y) => y.open && !!y.lit);
      if (check(!!down && !!down.first && down.lit.id === down.first.id && down.field.active === down.lit.id && down.field.focused,
        `(${name}) Down in the field lights the first row, which the field points at, and the keyboard stays in the field`, down)) {
        if (contrast) check(down.field.borderColor === down.expect.strongHairline, `(${name}) with a row lit the field's edge is the strong hairline`, { color: down.field.borderColor, expect: down.expect.strongHairline });
      }
      await f.press(FIELD, 'Escape');
      const shut = await wait((y) => !y.open);
      check(!!shut && shut.boxFocused && shut.expanded === 'false' && shut.input === '', `(${name}) Esc closes the menu, the keyboard back in the box, the box still empty`, shut || await read());
    }

    // FC4. Words in the field, a slash typed first, nothing matching (in the last theme, then dark).
    await theme('Default Dark Modern');
    await until(async () => (await f.evaluate(() => document.body.classList.contains('vscode-dark'))) || null, 15000, 200);
    await press();
    await wait((y) => y.open && y.filtered && y.field && y.field.focused);
    await f.fill(FIELD, 'co');
    const co = await wait((y) => y.open && y.field && y.field.value === 'co' && !!y.lit);
    check(!!co && co.lit.id === co.first.id && co.input === '', '"co" in the field lights the first row it lists, the box untouched', co || await read());
    await f.fill(FIELD, '/');
    const slash = await wait((y) => y.open && y.field && y.field.value === '/');
    check(!!slash && slash.sections.some((s) => /^slash commands$/i.test(s)) && slash.lit === null, 'a "/" typed first in the field brings the Slash commands section, no row lit', slash && { sections: slash.sections, lit: slash.lit });
    await f.fill(FIELD, 'zzzq');
    const none = await wait((y) => y.open && y.field && y.field.value === 'zzzq' && !!y.empty);
    check(!!none && none.empty === 'No matching commands' && !!none.field.active && !/-option-/.test(none.field.active),
      'nothing matching says No matching commands, which the field points at', none && { empty: none.empty, active: none.field.active });

    // FC5. Enter and Tab take the lit row as the menu "/" typed opens takes it: Mention file from this project puts an @
    // in front of the box's words and opens the list of files, the keyboard in the box.
    await f.fill(FIELD, 'mention');
    const mention = await wait((y) => y.open && y.field && y.field.value === 'mention' && !!y.lit);
    check(!!mention && /^Mention file/.test(mention.lit.name), '"mention" in the field lights Mention file from this project', mention && mention.lit);
    await f.press(FIELD, 'Enter');
    const at = await wait((y) => y.boxFocused && !y.filtered && y.input === '@');
    check(!!at && at.expanded === 'false', 'Enter takes the lit row: an @ in the box, the keyboard in the box and the / button no longer pressed', at || await read());
    await f.press('#input', 'Escape');
    await f.fill('#input', 'hello there');
    await press();
    const words = await wait((y) => y.open && y.filtered && y.field && y.field.focused);
    check(!!words && words.input === 'hello there', 'with words in the box the / button opens the field too, the words left as they are', words && words.input);
    await f.fill(FIELD, 'mention');
    await wait((y) => y.open && y.field && y.field.value === 'mention' && !!y.lit);
    await f.press(FIELD, 'Tab');
    const front = await wait((y) => y.boxFocused && !y.filtered && y.input === '@hello there');
    check(!!front, 'Tab takes the lit row too, the @ going in front of the box\'s words', front || await read());
    await f.press('#input', 'Escape');

    // FC6. The button pressed again closes the menu.
    await f.fill('#input', '');
    await press();
    await wait((y) => y.open && y.filtered && y.field && y.field.focused);
    await press();
    const again = await wait((y) => !y.open);
    check(!!again && again.expanded === 'false' && again.boxFocused && again.input === '', 'the / button pressed again closes the menu, the keyboard in the box', again || await read());
  } finally {
    await page.keyboard.press('Escape').catch(() => {});
    if (id) await k.close(id);
    await k.putBack(was).catch(() => {});
    await theme(themeWas || 'Default Dark Modern').catch(() => {});
  }
}

module.exports = { run, readFilter };
