// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Two things of a Claude Code page's model menu, as the Claude Code panel's new look has them, for
 * test/vscode/chat/run.js, on the stand-in claude program (lib/t3-replies-common.js) with the profile
 * stand-in-profiles/claude-switch-default.js, which lists models as Claude Code lists them on Bedrock (its Default
 * resolving to Opus 5.5's inference profile) and says "Set model to `<model>`" after each switch, as the program does:
 *   the line across the log on a switch   Sonnet picked from the menu after a reply reads "Switched to Sonnet 5.5";
 *                                         Default picked again reads "Switched to Opus 5.5", the model the program
 *                                         set, as the panel's line does, and no line reads "Switched to Default";
 *                                         both plain words with no chevron after them, as words that fit on their
 *                                         line are
 *   where the menu stands                 its foot 8px over the inside of the message box's 1px edge, the inside as
 *                                         high as it is, or as the whole pixels it is laid out at where those are
 *                                         more, as the panel's popup stands 100% of its box's padding box and 8px over
 *                                         the box's foot: 7.5px over the box's top with one line in it, 7px with two
 * in a dark theme and then a light one, the line's words and the menu's place the same in both. The channel setting,
 * the theme and the tab are put back as they were.
 */
const fs = require('fs');
const path = require('path');
const common = require('./t3-replies-common');
const { pointerAway } = require('./pointer-away');

const PROFILE = 'claude-switch-default';
const DARK = 'Default Dark Modern';
const LIGHT = 'Default Light Modern';
const DEFAULT = 'claude/default';
const SONNET = 'claude/us.anthropic.claude-sonnet-5-5';

/* In the page: the model button, the lines across the log on a switch of model, their words as drawn (not the short
   words a line keeps hidden for a narrow page), whether each is a button with a chevron and its full words fit in the
   room its waves leave them, and where the open model menu stands over the message box: the box's top, the foot of the
   inside of its edge and that inside's height as a menu standing 100% of it over its foot takes it, and the menu's
   foot. */
function readSwitch() {
  const b = document.getElementById('model');
  const menu = document.getElementById('modelMenu');
  const form = document.getElementById('composer');
  const open = !!menu && !menu.hidden;
  const box = form.getBoundingClientRect();
  const cs = getComputedStyle(form);
  const edge = parseFloat(cs.borderBottomWidth) || 0;
  const drawn = [...document.querySelectorAll('#log .switch-line')].filter((e) => e.getClientRects().length);
  return {
    agent: document.body.dataset.agent || '', theme: (document.body.className.match(/vscode-(dark|light|high-contrast)/) || [])[1] || '',
    name: b ? (b.querySelector('.model-name') || b).textContent : '', current: b ? b.dataset.current || '' : '', open,
    lines: drawn.map((e) => (e.querySelector('.switch-label') || e).innerText.replace(/\s+/g, ' ').trim()),
    marks: drawn.map((e) => {
      const label = e.querySelector('.switch-label') || e;
      const full = document.createRange();
      full.selectNodeContents(label.querySelector('.switch-full') || label);
      const chevron = label.querySelector('.switch-chevron');
      return { button: label.getAttribute('role') === 'button', chevron: !!chevron && chevron.getClientRects().length > 0,
        fits: full.getBoundingClientRect().width + 1 <= e.getBoundingClientRect().width - 2 * (32 + 10) };
    }),
    rows: open ? [...menu.querySelectorAll('.model-row')].filter((r) => r.getClientRects().length).map((r) => r.dataset.modelId || '') : [],
    boxTop: box.top, boxHeight: box.height, innerFoot: box.bottom - edge, edge,
    innerHeight: Math.max(box.height - (parseFloat(cs.borderTopWidth) || 0) - edge, form.clientHeight),
    menuFoot: open ? menu.getBoundingClientRect().bottom : null, menuMargin: open ? getComputedStyle(menu).marginBottom : '',
  };
}

/* t: { page, call, check, shot, until, sleep, folder, root } */
async function run(t) {
  const { page, call, check, shot, until } = t;
  const log = path.join(t.root, 'claude-switch-default-control.jsonl');
  const moved = () => { try { return fs.readFileSync(log, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l).model); } catch (_) { return []; } };
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (name) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', name);
  await theme(DARK);
  const c = await common.open(t, 'switch-default', { CLAUDE_STAND_IN_PROFILE: PROFILE, CLAUDE_DEFAULT_LABEL_LOG: log });
  if (!c) { await theme(themeWas === undefined ? null : themeWas).catch(() => {}); return; }
  const read = () => c.f.evaluate(readSwitch);
  /* The page's state once `ok` holds for it, or null after 20 s. */
  const when = (ok, ms = 20000) => until(async () => { const r = await read().catch(() => null); return r && ok(r) ? r : null; }, ms, 200);
  const openMenu = async () => {
    await pointerAway(page, c.f, until);
    await c.f.click('#model');
    return when((r) => r.open && r.rows.includes(DEFAULT) && r.rows.includes(SONNET));
  };
  const closeMenu = async () => { await c.f.press('#modelMenu', 'Escape').catch(() => {}); return when((r) => !r.open, 5000); };
  /* Picks model `id` from the open menu and waits for the program to have moved to it and for `lines` lines. */
  const pick = async (id, lines) => {
    const before = moved().length;
    await c.f.click(`#modelMenu .model-row[data-model-id="${id}"]`);
    await until(() => (moved().slice(before).includes(id.replace(/^claude\//, '')) ? true : null), 15000, 200);
    return when((r) => !r.open && r.current === id && r.lines.length === lines);
  };
  /* The menu's foot against the panel's rule: 100% of the box's inside over the inside's foot, then 8px, which with
     the box's 1px edge leaves it less than 8px over the box's top. */
  const placed = (r) => !!r && r.menuFoot !== null && r.menuMargin === '8px' && Math.abs(r.menuFoot - (r.innerFoot - r.innerHeight - 8)) <= 0.5
    && r.boxTop - r.menuFoot < 7.75;
  const gapOf = (r) => (r && r.menuFoot !== null ? (r.boxTop - r.menuFoot).toFixed(1) : '?');
  try {
    await c.send('Reply with the single word READY');
    check(!!(await c.ended('READY')), 'the stand-in answers a first message', await c.state().catch(() => null));

    // SD1. Sonnet picked after the reply: a line naming it by its row.
    await openMenu();
    const onSonnet = await pick(SONNET, 1);
    check(!!onSonnet && onSonnet.lines[0] === 'Switched to Sonnet 5.5', 'Sonnet picked from the menu draws a line across the log that reads "Switched to Sonnet 5.5"',
      { state: onSonnet || await read(), moved: moved() });

    // SD2. Default picked again: the line names the model the program set, not "Default".
    await openMenu();
    const back = await pick(DEFAULT, 2);
    check(!!back && moved().slice(-1)[0] === 'default' && back.lines[1] === 'Switched to Opus 5.5' && !back.lines.some((l) => /^Switched to Default\b/.test(l)),
      'Default picked again draws a line that reads "Switched to Opus 5.5", the model the program set, as the panel\'s does, and no line reads "Switched to Default"',
      { state: back || await read(), moved: moved() });

    for (const which of [DARK, LIGHT]) {
      const tag = which === DARK ? 'dark' : 'light';
      if (which !== DARK) await theme(which);
      await c.f.fill('#input', '');
      await c.f.focus('#input');
      await c.f.hover('#input');
      const got = await when((r) => r.theme === tag && !r.open && r.lines.length === 2);
      check(!!got && got.lines.join(' | ') === 'Switched to Sonnet 5.5 | Switched to Opus 5.5', `${tag}: the two lines read "Switched to Sonnet 5.5" and "Switched to Opus 5.5"`, got || await read());
      const marks = (got || await read()).marks;
      check(marks.length === 2 && marks.every((m) => m.fits && !m.button && !m.chevron),
        `${tag}: both lines' words fit on their lines, so both are plain words, with no chevron after them and no button`, marks);
      const logLook = { features: ['claude-switch-default'], part: common.EDITOR,
        expect: `A Claude Code chat tab in a ${tag} theme: the first message and its one-word reply READY, then two lines across the log, each a short grey name between two grey wavy lines: "Switched to Sonnet 5.5" and under it "Switched to Opus 5.5". No line reads "Switched to Default". The message box at the foot is empty, its model button reads "Opus 5.5" and "Medium", and no menu is open.` };
      if (which === DARK) await shot('claude-switch-default-01-dark', logLook);
      else await shot('claude-switch-default-03-light', logLook);

      // SD3. The menu over a box of one line and of two: its foot on the inside of the box's edge, 8px apart.
      const one = await openMenu();
      check(placed(one), `${tag}: over a box of one line the model menu's foot is 8px over the inside of the box's edge, ${gapOf(one)}px over the box's top, not 8px`,
        one || await read());
      const menuLook = { features: ['claude-switch-default'], part: common.EDITOR,
        expect: `The same tab in a ${tag} theme with the model menu open over the left end of the message box: "Model" at its top, rows Default (checked, with "Use the default model (currently Opus 5.5)" under it), Sonnet 5.5 and Haiku 5.5, then Effort (Medium) with its slider; no Ultracode row. The menu's foot stands a little over the box's top edge, its gap the width of a few pixels, the same all along; the menu does not overlap the box's edge and does not float far above it.` };
      if (which === DARK) await shot('claude-switch-default-02-menu-dark', menuLook);
      else await shot('claude-switch-default-04-menu-light', menuLook);
      await closeMenu();
      await c.f.fill('#input', 'first line\nsecond line');
      await when((r) => r.boxHeight > (one ? one.boxHeight : 0) + 10, 5000);
      const two = await openMenu();
      check(placed(two), `${tag}: over a box of two lines the menu's foot is 8px over the inside of the box's edge too, ${gapOf(two)}px over the box's top`, two || await read());
      await closeMenu();
      await c.f.fill('#input', '');
    }
  } finally {
    await theme(themeWas === undefined ? null : themeWas).catch(() => {});
    await c.close();
  }
}

module.exports = { run, readSwitch };
