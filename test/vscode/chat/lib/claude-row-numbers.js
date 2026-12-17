// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The numbers of the lines of an edit's or a write's row once its request is answered, as the Claude Code panel's new
 * look draws them, for test/vscode/chat/run.js on the stand-in claude program (lib/t2-cards.js,
 * helper/stand-in-turns/claude-row-context.js; chat/media/claude-diff-colors.css): every number, of a line added,
 * removed or unchanged, in the panel's quiet ink, fully opaque. Each colour is the computed colour of the number against
 * that of a probe in the same box whose colour is the variable, so in the theme's own values. The rows of an Edit of
 * config.js, an Edit of plan.py in two hunks and a Write over notes.txt are read in Dark Modern, Light Modern and High
 * Contrast; the theme is put back.
 */
const C = require('./t2-cards');
const { pointerAway } = require('./pointer-away');

const MESSAGE = '[turn:claude-row-context] Raise the version, the rate and the limit, update the notes and rename the plan.';
const DARK = 'Default Dark Modern';
const LIGHT = 'Default Light Modern';
const HC = 'Default High Contrast';
/* Each row read: the file its head names and a line of its change. */
const ROWS = [['config.js', 'VERSION'], ['plan.py', 'RATE'], ['notes.txt', 'echo']];

/* The numbered lines of the row for file `name` whose change has a line with `has` (`arg` is [name, has]): each line's
   kind, number and the number's colour and opacity; the quiet ink (--cc-quiet) and the text colour (--cc-primary) in
   that box; whether the change is drawn side by side, and the theme's kind. Null when no such row shows a change. */
function readNumbers(arg) {
  const [name, has] = arg;
  const tool = [...document.querySelectorAll('#log .tool')].find((t) => {
    const d = t.querySelector('.tool-diff');
    return d && !d.hidden && d.getClientRects().length && (t.querySelector('.tool-head') || t).textContent.includes(name)
      && [...d.querySelectorAll('.diff-text')].some((x) => x.textContent.includes(has));
  });
  if (!tool) return null;
  const diff = tool.querySelector('.tool-diff');
  const probe = (css) => {
    const s = document.createElement('span');
    s.style.cssText = css;
    diff.append(s);
    const color = getComputedStyle(s).color;
    s.remove();
    return color;
  };
  const rows = [...diff.querySelectorAll('.diff-row')].filter((r) => !r.classList.contains('d-none')).map((r) => ({ r, n: r.querySelector('.diff-n') }))
    .filter((x) => x.n && x.n.textContent.trim()).map(({ r, n }) => {
      const s = getComputedStyle(n);
      return { k: r.classList.contains('d-add') ? 'add' : r.classList.contains('d-del') ? 'del' : 'ctx', n: n.textContent.trim(), color: s.color, opacity: s.opacity };
    });
  return { rows, quiet: probe('color: var(--cc-quiet)'), primary: probe('color: var(--cc-primary)'), split: !!diff.querySelector('.diff-split'),
    inCard: !!diff.closest('.permission'), light: document.body.classList.contains('vscode-light'), hc: document.body.classList.contains('vscode-high-contrast') };
}

/* Scrolls the log so that the row of `arg` (readNumbers's) is in the middle. */
function bringIn(arg) {
  const [name, has] = arg;
  const tool = [...document.querySelectorAll('#log .tool')].find((t) => { const d = t.querySelector('.tool-diff'); return d && !d.hidden && (t.querySelector('.tool-head') || t).textContent.includes(name)
    && [...d.querySelectorAll('.diff-text')].some((x) => x.textContent.includes(has)); });
  if (tool) tool.scrollIntoView({ block: 'center' });
  return !!tool;
}

/* t: { page, call, check, shot, until, sleep, frameWith, folder, root } */
async function run(t) {
  const { page, call, check, shot, until, folder } = t;
  const { CONFIG, PLAN, NOTES } = C.turnOf('claude-row-context');
  C.putFiles(folder, { [CONFIG.file]: CONFIG.before, [PLAN.file]: PLAN.before, [NOTES.file]: NOTES.before });
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (name) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', name);
  await theme(DARK);
  const conv = await C.open(t, { channel: 'Stand-in row numbers' });
  if (!conv) { await theme(themeWas === undefined ? null : themeWas).catch(() => {}); return; }
  const { f } = conv;
  const cardWith = (pred) => until(async () => { const r = await f.evaluate(C.readCards); return r.cards.find(pred) || null; }, 30000, 300);
  const answer = (request, decision) => C.tap(f, `#log .permission:not(.settled) button[data-decision="${decision}"][data-request="${request}"]`);
  /* Reads row `arg` until it is drawn numbered in theme `kind` ('dark', 'light' or 'hc'). */
  const readIn = async (arg, kind) => (await until(async () => {
    const v = await f.evaluate(readNumbers, arg);
    return v && v.rows.length && v.light === (kind === 'light') && v.hc === (kind === 'hc') ? v : null;
  }, 20000, 300)) || f.evaluate(readNumbers, arg);
  const judge = (tag, arg, v) => {
    const label = `${tag}, the row of ${arg[0]}`;
    check(!!v && !v.inCard && v.rows.some((r) => r.k === 'add') && v.rows.some((r) => r.k === 'del') && v.rows.some((r) => r.k === 'ctx') && v.rows.every((r) => /^\d+$/.test(r.n)),
      `${label}: the row numbers its lines added, removed and unchanged`, v && { split: v.split, rows: v.rows.map((r) => [r.k, r.n]) });
    check(!!v && v.quiet !== v.primary && v.rows.length > 0 && v.rows.every((r) => r.color === v.quiet && r.opacity === '1'),
      `${label}: every number, of a line added, removed or unchanged, is in the quiet ink, fully opaque`,
      v && { quiet: v.quiet, primary: v.primary, numbers: v.rows.map((r) => [r.k, r.n, r.color, r.opacity]) });
  };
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

    for (const [kind, name] of [['dark', DARK], ['light', LIGHT], ['hc', HC]]) {
      if (kind !== 'dark') await theme(name);
      for (const arg of ROWS) {
        await f.evaluate(bringIn, arg);
        judge(kind === 'hc' ? 'high contrast' : kind, arg, await readIn(arg, kind));
      }
      await f.evaluate(bringIn, ['plan.py', 'RATE']);
      await pointerAway(page, f, until);
      const look = { features: ['claude-row-numbers'], part: C.EDITOR };
      if (kind === 'dark') {
        await shot('row-numbers-01-dark', { ...look,
          expect: 'The conversation in a dark theme, three call rows open: Edit config.js with lines 2, 3, 3 and 4, Edit plan.py with lines 4 and 4, "13 unchanged lines", then 18, 18 and 19, and Write notes.txt with lines 4, 5, 5 and 6. Every line number at the left of its line is the same mid grey, dimmer than the code: the numbers on the red and green lines look just like those on the plain lines, and none is so faint that it nearly vanishes. Not: the numbers of the red and green lines as bright as the code, or numbers of two different greys.' });
      } else if (kind === 'light') {
        await shot('row-numbers-02-light', { ...look,
          expect: 'The same rows in a light theme: every line number the same mid grey, lighter than the dark text of the code, on the red and green lines as on the plain ones. Not: numbers as dark as the code, or so pale that they nearly vanish on white.' });
      } else {
        await shot('row-numbers-03-high-contrast', { ...look,
          expect: 'The same rows in the high contrast theme, black with white edges, the lines without fills: every line number a light grey, dimmer than the white of the code, the same on the lines added and removed as on the unchanged ones. Not: numbers in full white on the changed lines only, or numbers so dim that they nearly vanish on black.' });
      }
    }
  } finally {
    await theme(themeWas === undefined ? null : themeWas).catch(() => {});
    await page.mouse.move(5, 5).catch(() => {});
    await conv.close();
  }
}

module.exports = { run, readNumbers };
