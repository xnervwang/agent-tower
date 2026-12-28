// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The unchanged lines an edit's or a write's row shows around its change once its request is answered, as the Claude
 * Code panel's new look keeps them, for test/vscode/chat/run.js on the stand-in claude program (lib/t2-cards.js,
 * helper/stand-in-turns/claude-row-context.js), whose results give each change in hunks with three unchanged lines on
 * each side as Claude Code gives them.
 *
 * An Edit of the third of five lines of config.js: its row shows lines 2 to 4, not the whole file. An Edit of plan.py
 * whose lines 4 and 18 change, each with a blank line beside it, in two hunks: its row shows the two changes, line 19
 * after the second, and between them one row "13 unchanged lines"; no blank line, no other line and no break between
 * hunks. A Write that changes the fifth of eight lines of notes.txt: lines 4 to 6. A second Edit of plan.py, declined:
 * its row shows the change of its own strings, unnumbered, not lines of the file. The row of unchanged lines left out
 * says so in the quiet ink no bigger than the chat's text, not slanted, on one line and whole, between a short thin
 * hairline before its words and one that runs to the end of the row, a little room on each side of the words, the row
 * as far in from each side; in a light and a high contrast theme in those themes' quiet ink and hairline, the high
 * contrast one's hairline its contrast border.
 */
const fs = require('fs');
const path = require('path');
const C = require('./t2-cards');
const SP = require('./screen-px');

const MESSAGE = '[turn:claude-row-context] Raise the version, the rate and the limit, update the notes and rename the plan.';

/* The rows the call's row for file `name` whose change has a line with `has` (any, without it; `arg` is the name or
   [name, has]) draws, in order ({ k: 'ctx' | 'add' | 'del' | 'gap' | 'hunk', n, t }, `n` the
   line number it shows), an unchanged line drawn on both sides once; and its row of unchanged lines left out, measured:
   its words, the colours of its words and of its hairlines, the hairlines' widths and flex, where its words begin, its
   size and style, and the colours the page's quiet ink, hairline and contrast border resolve to there. Null when no
   row for that file shows a change. */
function readRow(arg) {
  const [name, has] = Array.isArray(arg) ? arg : [arg, ''];
  const tool = [...document.querySelectorAll('#log .tool')].find((t) => {
    const d = t.querySelector('.tool-diff');
    return d && !d.hidden && d.getClientRects().length && (t.querySelector('.tool-head') || t).textContent.includes(name)
      && (!has || [...d.querySelectorAll('.diff-text')].some((x) => x.textContent.includes(has)));
  });
  if (!tool) return null;
  const diff = tool.querySelector('.tool-diff');
  const rows = [];
  for (const r of diff.querySelectorAll('.diff-row')) {
    if (r.classList.contains('d-none')) continue;
    const pair = r.closest('.diff-split');
    const right = !!pair && pair.lastElementChild === r && pair.firstElementChild !== r;
    const k = r.classList.contains('d-add') ? 'add' : r.classList.contains('d-del') ? 'del' : r.classList.contains('d-gap') ? 'gap' : r.classList.contains('d-hunk') ? 'hunk' : 'ctx';
    if (right && k === 'ctx') continue;
    const n = r.querySelector('.diff-n');
    const t = r.querySelector('.diff-text');
    rows.push({ k, n: n ? n.textContent.trim() : '', t: t ? t.textContent : r.textContent.trim() });
  }
  const gap = diff.querySelector('.diff-row.d-gap');
  const probe = (expr) => { const s = document.createElement('span'); s.style.color = expr; diff.append(s); const c = getComputedStyle(s).color; s.remove(); return c; };
  const size = (expr) => { const s = document.createElement('span'); s.style.fontSize = expr; diff.append(s); const c = parseFloat(getComputedStyle(s).fontSize); s.remove(); return c; };
  let fold = null;
  if (gap) {
    const g = getComputedStyle(gap);
    const b = getComputedStyle(gap, '::before');
    const a = getComputedStyle(gap, '::after');
    const words = document.createRange();
    words.selectNodeContents([...gap.childNodes].find((x) => x.nodeType === 3) || gap);
    const box = gap.getBoundingClientRect();
    fold = { text: gap.textContent, color: g.color, fontSize: parseFloat(g.fontSize), fontStyle: g.fontStyle, display: g.display, padding: g.padding, gap: g.columnGap,
      whiteSpace: g.whiteSpace, before: { content: b.content, border: `${b.borderTopWidth} ${b.borderTopStyle}`, color: b.borderTopColor },
      after: { content: a.content, grow: a.flexGrow, border: `${a.borderTopWidth} ${a.borderTopStyle}`, color: a.borderTopColor },
      wordsAt: words.getBoundingClientRect().left - box.left, quiet: probe('var(--cc-quiet)'), hairline: probe('var(--at-hairline)'),
      contrast: probe('var(--vscode-contrastBorder, transparent)'), small: size('calc(var(--vscode-chat-font-size, 13px) * .85)'), chat: size('var(--vscode-chat-font-size, 13px)'),
      pad: [parseFloat(g.paddingLeft), parseFloat(g.paddingRight)], gapPx: parseFloat(g.columnGap), cut: gap.scrollWidth > gap.clientWidth + 1 };
  }
  const state = tool.querySelector('.tool-state');
  return { rows, fold, state: state ? state.textContent.trim() : '', coloured: diff.classList.contains('cc-row'), theme: document.body.dataset.vscodeThemeId || '',
    light: document.body.classList.contains('vscode-light'), contrast: document.body.classList.contains('vscode-high-contrast') };
}

/* Scrolls the log so that the row for file `name` whose change has `has` is in the middle; `arg` as readRow's. */
function bringIn(arg) {
  const [name, has] = Array.isArray(arg) ? arg : [arg, ''];
  const tool = [...document.querySelectorAll('#log .tool')].find((t) => { const d = t.querySelector('.tool-diff'); return d && !d.hidden && (t.querySelector('.tool-head') || t).textContent.includes(name)
    && (!has || [...d.querySelectorAll('.diff-text')].some((x) => x.textContent.includes(has))); });
  if (tool) tool.scrollIntoView({ block: 'center' });
  return !!tool;
}

/* A length as the screen draws it: within one screen pixel too where the window is zoomed out (screen-px.js). */
let PX = 1;
/* A tolerance of `d` pixels, or one screen pixel where the window is zoomed out and that is more (screen-px.js). */
const tol = (d) => (PX > 1 ? Math.max(d, PX) : d);
const near = (a, b, d = 0.5) => SP.near(a, b, PX, d);
const said = (rows) => rows.map((r) => `${r.k}:${r.n}:${r.t}`);
/* Whether a border read as "<width> <style>" is a thin solid edge: one screen pixel at least, 2px at most. */
const hairline = (border) => { const [w, style] = String(border).split(' '); return parseFloat(w) >= Math.min(1, PX) - 0.02 && parseFloat(w) <= 2 && style === 'solid'; };

/* t: { page, call, check, shot, until, sleep, frameWith, folder, root } */
async function run(t) {
  PX = await SP.screenPx(t.page);
  const { call, check, shot, until, folder } = t;
  const { CONFIG, PLAN, NOTES, DENIED } = C.turnOf('claude-row-context');
  C.putFiles(folder, { [CONFIG.file]: CONFIG.before, [PLAN.file]: PLAN.before, [NOTES.file]: NOTES.before });
  const themeWas = await call('return vscode.workspace.getConfiguration("workbench").inspect("colorTheme").globalValue;');
  const setTheme = (id) => call('await vscode.workspace.getConfiguration("workbench").update("colorTheme", arg === null ? undefined : arg, vscode.ConfigurationTarget.Global); return true;',
    id === undefined ? null : id);
  const conv = await C.open(t, { channel: 'Stand-in context' });
  if (!conv) return;
  const { f } = conv;
  const cardWith = (pred) => until(async () => { const r = await f.evaluate(C.readCards); return r.cards.find(pred) || null; }, 30000, 300);
  const answer = (request, decision = 'allowOnce') => C.tap(f, `#log .permission:not(.settled) button[data-decision="${decision}"][data-request="${request}"]`);
  const rowOf = (name, has = '') => f.evaluate(readRow, [name, has]);
  let changedTheme = false;
  try {
    await C.send(f, MESSAGE);
    for (const [label, tool, decision] of [['Make this edit to', 'config.js?', 'allowOnce'], ['Make this edit to', 'plan.py?', 'allowOnce'], ['Allow write to', 'notes.txt?', 'allowOnce'],
      ['Make this edit to', 'plan.py?', 'deny']]) {
      const c = await cardWith((x) => x.label === label && x.tool === tool);
      if (!check(!!c, `the ${tool.replace('?', '')} call asks with its card`, await f.evaluate(C.readCards))) return;
      await answer(c.request, decision);
    }
    const ended = await until(async () => { const r = await f.evaluate(C.readCards); return r.status === 'idle' && r.log.includes('the notes are updated') ? r : null; }, 30000, 300);
    check(!!ended && !ended.broken.length && !C.BROKEN.test(ended.log) && !ended.errors.length, 'the turn ends with its reply, and the page logs no error', ended && { broken: ended.broken, errors: ended.errors });
    check(C.fileText(folder, CONFIG.file) === CONFIG.before.replace(CONFIG.old, CONFIG.new) && C.fileText(folder, PLAN.file) === PLAN.before.replace(PLAN.old, PLAN.new)
      && C.fileText(folder, NOTES.file) === NOTES.after, 'the two edits and the write were made, the declined edit not', { config: C.fileText(folder, CONFIG.file), plan: C.fileText(folder, PLAN.file) });

    // RX1. The Edit of config.js: one unchanged line on each side of the change, not the whole file.
    await f.evaluate(bringIn, 'config.js');
    const r1 = await until(async () => { const x = await rowOf('config.js'); return x && x.rows.some((r) => r.n === '3') ? x : null; }, 15000, 300) || await rowOf('config.js');
    check(!!r1 && r1.coloured && JSON.stringify(said(r1.rows)) === JSON.stringify(['ctx:2:const NAME = "expense-tracker";', `del:3:${CONFIG.old}`, `add:3:${CONFIG.new}`, 'ctx:4:const LIMIT = 10;']),
      "the Edit of config.js shows lines 2 to 4: the line above the change and the line below it, as the panel's row does", r1 && said(r1.rows));

    // RX2. The Edit of plan.py: its two hunks, one unchanged line kept after the second, the 13 lines between counted.
    await f.evaluate(bringIn, ['plan.py', 'RATE']);
    const r2 = await until(async () => { const x = await rowOf('plan.py', 'RATE'); return x && x.fold ? x : null; }, 15000, 300) || await rowOf('plan.py', 'RATE');
    check(!!r2 && JSON.stringify(said(r2.rows)) === JSON.stringify(['del:4:RATE = 0.05', 'add:4:RATE = 0.07', 'gap::13 unchanged lines', 'del:18:LIMIT = 100', 'add:18:LIMIT = 120', 'ctx:19:NAME = "budget"']),
      'the Edit of plan.py shows its two changes, the line after the second, and "13 unchanged lines" between them: no blank line beside a change, no break between hunks', r2 && said(r2.rows));
    const g = r2 && r2.fold;
    const looks = (x) => !!x && x.display === 'flex' && near(x.pad[0], x.pad[1]) && x.pad[0] > 0 && x.pad[0] <= x.chat * 2 && x.gapPx > 0 && x.gapPx <= x.chat
      && x.fontStyle === 'normal' && x.whiteSpace === 'nowrap' && !x.cut && x.fontSize <= x.chat + tol(0.5) && x.fontSize >= x.chat * 0.7
      && x.before.content === '""' && x.after.content === '""' && hairline(x.before.border) && hairline(x.after.border) && x.after.grow === '1'
      /* The words after the row's room, the short hairline and the room after it, and not far in. */
      && x.wordsAt >= x.pad[0] + x.gapPx - tol(0.5) && x.wordsAt <= x.chat * 4;
    check(looks(g), 'the row of lines left out: its words not slanted, on one line and whole, no bigger than the chat\'s text, between a short thin hairline and one that runs on, a little room on each side of them, as far in from each side', g);
    check(!!g && g.color === g.quiet && g.before.color === g.hairline && g.after.color === g.hairline, 'its words in the quiet ink and its hairlines in the hairline colour of the theme', g);
    await f.evaluate(bringIn, ['plan.py', 'RATE']);
    await shot('row-context-01-dark', { features: ['claude-row-context'], part: C.EDITOR,
      expect: 'In the conversation, three call rows, open. Edit config.js: lines 2, 3 and 4 only, line 3 removed and added with the version 0.4.0 and 0.5.0. Edit plan.py: line 4 "RATE = 0.05" removed and "RATE = 0.07" added, then a thin row "13 unchanged lines" in small grey words with a short hairline before them and a long one after, then line 18 "LIMIT = 100" and "LIMIT = 120", then line 19 "NAME = "budget"". Write notes.txt: lines 4 "delta", 5 "echo" and "echo two", 6 "foxtrot". Not: "# Monthly budget helpers.", "import math", "def monthly", a blank numbered line next to a change, an empty gap between two hunks, slanted words or a "⋯" before them.' });

    // RX3. The Write of notes.txt: lines 4 to 6.
    const r3 = await rowOf('notes.txt');
    check(!!r3 && JSON.stringify(said(r3.rows)) === JSON.stringify(['ctx:4:delta', 'del:5:echo', 'add:5:echo two', 'ctx:6:foxtrot']),
      'the Write of notes.txt shows lines 4 to 6, as the panel\'s row of a write over a file does', r3 && said(r3.rows));

    // RX4. The declined Edit of plan.py: the change of its own strings, unnumbered, not lines of the file around it.
    const r4 = await rowOf('plan.py', DENIED.new);
    check(!!r4 && r4.state === 'Declined' && JSON.stringify(said(r4.rows)) === JSON.stringify([`del::${DENIED.old}`, `add::${DENIED.new}`]),
      "the declined Edit's row shows the change of its own strings without line numbers, as the panel's row of a call with no result to number it does", r4 && { state: r4.state, rows: said(r4.rows) });
    await f.evaluate(bringIn, ['plan.py', DENIED.new]);
    await shot('row-context-02-declined', { features: ['claude-row-context'], part: C.EDITOR,
      expect: 'The second Edit row of plan.py, marked Declined: its change "NAME = "budget"" marked with a minus sign over "NAME = "planner"" marked +, in one column, since the row\'s box is narrower than the 1200 pixels a change is drawn side by side from, with no line number before either and no other line of the file. Not: "19" before them, "LIMIT = 120" above them, or a row "unchanged lines".' });

    // RX5. A light and a high contrast theme: the same rows, the row of lines left out in those themes' colours.
    const themes = await call(`const all = vscode.extensions.all.flatMap((e) => (e.packageJSON.contributes && e.packageJSON.contributes.themes) || []);
      const pick = (ui, re) => { const x = all.find((e) => e.uiTheme === ui && re.test(e.path || "")); return x ? (x.id || x.label) : null; };
      return { light: pick("vs", /light_modern|light_plus/), contrast: pick("hc-black", /hc_black/) };`);
    if (check(!!themes && !!themes.light && !!themes.contrast, 'VS Code has its light and its high contrast theme to pick', themes)) {
      for (const which of ['light', 'contrast']) {
        changedTheme = true;
        await setTheme(themes[which]);
        const x = await until(async () => { const v = await rowOf('plan.py', 'RATE'); return v && v.theme === themes[which] && v.fold && v.fold.color !== g.color ? v : null; }, 20000, 300) || await rowOf('plan.py', 'RATE');
        const xf = x && x.fold;
        check(!!x && JSON.stringify(said(x.rows)) === JSON.stringify(said(r2.rows)) && looks(xf), `with the ${which} theme ${themes[which]} the row shows the same lines, its count drawn alike`, x && { rows: said(x.rows), fold: xf });
        check(!!xf && xf.color === xf.quiet && xf.before.color === xf.hairline && xf.color !== g.color
          && (which !== 'contrast' || (x.contrast && xf.hairline === xf.contrast)),
        which === 'contrast' ? "and in the high contrast theme's quiet ink, its hairlines the theme's contrast border" : "and in the light theme's quiet ink and hairline", xf);
        await f.evaluate(bringIn, ['plan.py', 'RATE']);
        const look = { features: ['claude-row-context'], part: C.EDITOR };
        if (which === 'light') {
          await shot('row-context-03-light', { ...look,
            expect: 'The window in a light theme. The Edit row of plan.py: lines 4, then "13 unchanged lines" in small mid-grey words between two faint dark hairlines, then lines 18 and 19. Not: light grey words or hairlines meant for a dark page, slanted words.' });
        } else {
          await shot('row-context-04-high-contrast', { ...look,
            expect: 'The window in the high contrast theme, black. The Edit row of plan.py: lines 4, then "13 unchanged lines" in small light words between two light blue hairlines, the theme\'s contrast border, then lines 18 and 19. Not: grey hairlines that vanish on black, slanted words.' });
        }
      }
      await setTheme(themeWas);
      changedTheme = false;
      const back = await until(async () => { const v = await rowOf('plan.py', 'RATE'); return v && v.fold && v.fold.color === g.color ? v : null; }, 20000, 300);
      check(!!back, 'with the first theme back the row has its colours again', back || await rowOf('plan.py', 'RATE'));
    }
  } finally {
    if (changedTheme) await setTheme(themeWas).catch(() => {});
    await t.page.mouse.move(5, 5).catch(() => {});
    await conv.close();
  }
}

module.exports = { run, readRow };
