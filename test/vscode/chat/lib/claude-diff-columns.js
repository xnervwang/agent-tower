// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The two columns before the text of an edit's or a write's lines in its row, as the Claude Code panel's new look lays
 * them out (chat/media/chat.css, chat/media/claude-diff-columns.js), for test/vscode/chat/run.js on the stand-in claude
 * program, with the turn of lib/claude-row-diff.js (helper/stand-in-turns/claude-row-diff.js): an Edit allowed, a Write
 * of a new file allowed, and a second Edit declined.
 *
 * The allowed Edit's lines: each number at the right of a column two characters wide, its sign one character into a
 * column three wide, its text five characters past the line's 10px. The Write's: the number's two columns, the sign's
 * place one and a half, the text three and a half past the 10px. The declined Edit's lines, drawn a size smaller, have
 * no numbers and keep their room: the sign and the text as many characters in as the allowed Edit's. An Edit keeps that
 * room while its request waits and not once its result numbers its lines. The same in a dark and a light theme; the
 * theme is put back as it was.
 */
const fs = require('fs');
const path = require('path');
const C = require('./t2-cards');
const SP = require('./screen-px');
const { pointerAway } = require('./pointer-away');

const MESSAGE = '[turn:claude-row-diff] Raise the version, write the total and raise its limit.';

/* The columns of the row whose change has a line with `has`: { keeps, shown, whole, split, digits, ch, fontSize, boxText,
   lines: [{ k, n, nWidth, signWidth, signPad, signMargin, signAt, textAt }], theme, light }: `keeps` whether the row
   keeps the room of the numbers, `shown` whether its change shows, `whole` and `split` whether it is drawn as a whole
   file and side by side, `digits` what --digits resolves to on its lines, `ch` a character's width there,
   `boxText` where the first line's text starts from the left edge of the change's box; for each line,
   in one column or a cell of a pair side by side, its number and that number's width, its sign's width, padding and
   margin at the left, and where its sign's place and its text start from the line's left edge. Null when no row has
   such a change. */
function readColumns(has) {
  const r2 = (n) => Math.round(n * 100) / 100;
  const diff = [...document.querySelectorAll('#log .tool .tool-diff')].find((d) => [...d.querySelectorAll('.diff-text')].some((t) => t.textContent.includes(has)));
  if (!diff) return null;
  const list = diff.querySelector('.diff-rows');
  const shown = !diff.hidden && diff.getClientRects().length > 0;
  const probe = document.createElement('span');
  probe.style.cssText = 'display: inline-block; width: 1ch';
  list.append(probe);
  const ch = probe.getBoundingClientRect().width;
  probe.remove();
  const lines = [...list.querySelectorAll('.diff-row')].filter((r) => !/\bd-(none|gap|hunk|file)\b/.test(r.className)).map((r) => {
    const left = r.getBoundingClientRect().left;
    const n = r.querySelector('.diff-n');
    const s = r.querySelector('.diff-sign');
    const t = r.querySelector('.diff-text');
    const ss = s ? getComputedStyle(s) : null;
    return { k: r.classList.contains('d-add') ? 'add' : r.classList.contains('d-del') ? 'del' : 'ctx', n: n ? n.textContent : null, nWidth: n ? r2(n.getBoundingClientRect().width) : 0,
      signWidth: s ? r2(s.getBoundingClientRect().width) : 0, signPad: ss ? parseFloat(ss.paddingLeft) : 0, signMargin: ss ? parseFloat(ss.marginLeft) : 0,
      signAt: s ? r2(s.getBoundingClientRect().left + parseFloat(ss.paddingLeft) - left) : 0, textAt: t ? r2(t.getBoundingClientRect().left - left) : 0 };
  });
  const first = list.querySelector('.diff-text');
  return { keeps: diff.classList.contains('keeps-room'), shown, whole: list.classList.contains('whole-file'), split: !!list.querySelector('.diff-split'),
    digits: (first ? getComputedStyle(first.parentElement).getPropertyValue('--digits') : '').trim(), ch: r2(ch), fontSize: getComputedStyle(list).fontSize,
    boxText: first ? r2(first.getBoundingClientRect().left - diff.getBoundingClientRect().left) : null, lines,
    theme: document.body.dataset.vscodeThemeId || '', light: document.body.classList.contains('vscode-light') };
}

/* Scrolls the log so that the row with `has` in its change is at its top. */
function bringIn(has) {
  const diff = [...document.querySelectorAll('#log .tool .tool-diff')].find((d) => !d.hidden && d.textContent.includes(has));
  if (diff) diff.closest('.tool').scrollIntoView({ block: 'start' });
  return !!diff;
}

/* A length as the screen draws it: within one screen pixel too where the window is zoomed out (screen-px.js). */
let PX = 1;
const near = (a, b, d = 0.5) => SP.near(a, b, PX, d);

/* The checks of the three rows `rows` ({ edit, write, denied }), named by `tag`. */
function laidOut(check, { edit, write, denied }, tag) {
  if (!check(!!edit && !!write && !!denied && edit.shown && write.shown && denied.shown, `${tag}: the three rows show their changes`, { edit, write, denied })) return;
  const ch = edit.ch;
  check(ch > 0 && edit.digits === '2' && !edit.keeps && edit.lines.length > 0 && edit.lines.every((l) => l.n && near(l.nWidth, 2 * ch) && near(l.signWidth, 3 * ch) && near(l.signPad, ch)
    && near(l.signAt, 10 + 3 * ch) && near(l.textAt, 10 + 5 * ch)),
  `${tag}: the Edit's numbers in a column two characters wide, its signs one character into a column three wide, its text five characters past the line's 10px`,
  { ch, digits: edit.digits, keeps: edit.keeps, want: { number: 2 * ch, sign: 3 * ch, signAt: 10 + 3 * ch, text: 10 + 5 * ch }, lines: edit.lines });
  check(write.whole && write.digits === '2' && write.lines.every((l) => l.n && near(l.nWidth, 2 * write.ch) && near(l.signWidth, 1.5 * write.ch) && near(l.textAt, 10 + 3.5 * write.ch)),
    `${tag}: the Write's numbers two characters wide, the sign's place one and a half, its text three and a half past the 10px`,
    { ch: write.ch, whole: write.whole, digits: write.digits, want: { text: 10 + 3.5 * write.ch }, lines: write.lines.map((l) => [l.n, l.nWidth, l.signWidth, l.textAt]) });
  check(denied.keeps && denied.digits === '2' && denied.lines.length > 0 && denied.lines.every((l) => l.n === null && near(l.signMargin, 2 * denied.ch) && near(l.signWidth, 3 * denied.ch)
    && near(l.signAt, 10 + 3 * denied.ch) && near(l.textAt, 10 + 5 * denied.ch)),
  `${tag}: the declined Edit's lines, without numbers, keep the room of two: the sign three characters past the 10px, the text five`,
  { ch: denied.ch, keeps: denied.keeps, digits: denied.digits, lines: denied.lines });
  /* The declined Edit is drawn a size smaller, so the two are compared in characters. */
  const columns = (r) => (r.boxText - 10) / r.ch;
  check(edit.boxText !== null && denied.boxText !== null && Math.abs(columns(edit) - columns(denied)) * denied.ch <= 0.5 && near(columns(edit), 5),
    `${tag}: the declined Edit's text starts as many characters into its box as the allowed Edit's`, { edit: [edit.boxText, edit.ch], denied: [denied.boxText, denied.ch] });
}

/* t: { page, call, check, shot, until, sleep, frameWith, folder, root } */
async function run(t) {
  PX = await SP.screenPx(t.page);
  const { call, check, shot, until, folder } = t;
  const { EDIT, WRITE, DENIED } = C.turnOf('claude-row-diff');
  C.putFiles(folder, { [EDIT.file]: EDIT.before });
  fs.rmSync(path.join(folder, WRITE.file), { force: true });
  const themeWas = await call('return vscode.workspace.getConfiguration("workbench").inspect("colorTheme").globalValue;');
  const setTheme = (id) => call('await vscode.workspace.getConfiguration("workbench").update("colorTheme", arg === null ? undefined : arg, vscode.ConfigurationTarget.Global); return true;',
    id === undefined ? null : id);
  const conv = await C.open(t, { channel: 'Stand-in columns' });
  if (!conv) return;
  const { f } = conv;
  const cardWith = (pred) => until(async () => { const r = await f.evaluate(C.readCards); return r.cards.find(pred) || null; }, 30000, 300);
  const answer = (request, decision) => C.tap(f, `#log .permission:not(.settled) button[data-decision="${decision}"][data-request="${request}"]`);
  const columnsOf = (has) => f.evaluate(readColumns, has);
  let changedTheme = false;
  try {
    await C.send(f, MESSAGE);
    const e = await cardWith((c) => c.label === 'Make this edit to' && c.tool === 'pyproject.toml?');
    if (!check(!!e, 'the Edit of pyproject.toml asks with its card', await f.evaluate(C.readCards))) return;

    // DC1. While its request waits, the Edit's row keeps the room of the numbers its lines do not have yet.
    const waiting = await until(async () => { const x = await columnsOf(EDIT.new); return x && x.keeps ? x : null; }, 10000, 300) || await columnsOf(EDIT.new);
    check(!!waiting && waiting.keeps && waiting.lines.every((l) => l.n === null), "while its request waits, the Edit's row keeps its numbers' room, its lines unnumbered",
      waiting && { keeps: waiting.keeps, lines: waiting.lines.map((l) => l.n) });
    await answer(e.request, 'allowOnce');
    const w = await cardWith((c) => c.label === 'Allow write to' && c.tool === 'total.js?');
    if (!check(!!w, 'the Write of total.js asks with its card', await f.evaluate(C.readCards))) return;
    const numbered = await until(async () => { const x = await columnsOf(EDIT.new); return x && !x.keeps && x.lines.some((l) => l.n) ? x : null; }, 15000, 300) || await columnsOf(EDIT.new);
    check(!!numbered && !numbered.keeps && numbered.lines.every((l) => l.n), "once its result numbers its lines, the Edit's row no longer keeps a room of its own", numbered && { keeps: numbered.keeps, lines: numbered.lines.map((l) => l.n) });
    await answer(w.request, 'allowOnce');
    const d = await cardWith((c) => c.label === 'Make this edit to' && c.tool === 'total.js?');
    if (!check(!!d, 'the second Edit, of total.js, asks with its card', await f.evaluate(C.readCards))) return;
    await answer(d.request, 'deny');
    const ended = await until(async () => { const r = await f.evaluate(C.readCards); return r.status === 'idle' && r.log.includes('the limit stays at 10') ? r : null; }, 30000, 300);
    check(!!ended && !ended.broken.length && !C.BROKEN.test(ended.log) && !ended.errors.length, 'the turn ends with its reply, and the page logs no error', ended && { broken: ended.broken, errors: ended.errors });

    const three = async () => { const [edit, write, denied] = await Promise.all([EDIT.new, 'function total(items) {', DENIED.new].map(columnsOf)); return { edit, write, denied }; };
    const settled = (x) => x.edit && x.write && x.denied && x.edit.shown && x.write.shown && x.denied.shown && x.denied.keeps && x.edit.digits === '2' ? x : null;

    // DC2. The three rows in the dark theme the window starts in.
    const dark = await until(async () => settled(await three()), 15000, 300) || await three();
    laidOut(check, dark, 'dark');
    await f.evaluate(bringIn, EDIT.new);
    await pointerAway(t.page, f, t.until);
    await shot('diff-columns-01-dark', { features: ['claude-diff-columns'], part: C.EDITOR,
      expect: 'A Claude Code conversation in a dark theme, the Edit row of pyproject.toml at the top: lines 2 to 4, each number in grey, a space, then the minus or plus sign, a space, then the text. Under it the Write row of total.js: numbers 1 to 8, no sign, the text a little nearer the numbers than in the Edit. At the bottom the declined Edit row of total.js in smaller words: no numbers, an empty strip where they would be, then its minus and plus signs and its text, as many characters in as the Edit\'s. Not: a sign touching the left edge of the declined row, a wide gap between a number and its sign.' });

    // DC3. The same in a light theme.
    const themes = await call(`const all = vscode.extensions.all.flatMap((e) => (e.packageJSON.contributes && e.packageJSON.contributes.themes) || []);
      const x = all.find((e) => e.uiTheme === "vs" && /light_modern|light_plus/.test(e.path || "")); return x ? (x.id || x.label) : null;`);
    if (check(!!themes, 'VS Code has its light theme to pick', themes)) {
      changedTheme = true;
      await setTheme(themes);
      const light = await until(async () => { const x = await three(); return x.edit && x.edit.light && x.edit.theme === themes && settled(x) ? x : null; }, 20000, 300) || await three();
      check(!!light.edit && light.edit.light, `the page is in the light theme ${themes}`, light.edit && { theme: light.edit.theme, light: light.edit.light });
      laidOut(check, light, 'light');
      await f.evaluate(bringIn, EDIT.new);
      await pointerAway(t.page, f, t.until);
      await shot('diff-columns-02-light', { features: ['claude-diff-columns'], part: C.EDITOR,
        expect: 'The same conversation in a light theme: the Edit row of pyproject.toml with its line numbers 2 to 4, a space and the signs; the Write row of total.js numbered 1 to 8 without signs; the declined Edit row at the bottom in smaller words with no numbers, an empty strip before its signs. Not: the declined row\'s minus sign at its left edge, a wide gap between a number and its sign.' });
      await setTheme(themeWas);
      changedTheme = false;
    }
  } finally {
    if (changedTheme) await setTheme(themeWas).catch(() => {});
    await t.page.mouse.move(5, 5).catch(() => {});
    await conv.close();
  }
}

module.exports = { run, readColumns };
