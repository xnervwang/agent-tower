// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The lines of an edit's or a write's row once its request is answered, and a reply's code block, as the Claude Code
 * panel's new look draws them, for test/vscode/chat/run.js on the stand-in claude program (lib/t2-cards.js,
 * helper/stand-in-turns/claude-row-diff.js).
 *
 * The window's side bars are closed, so that the rows' boxes are wide enough to draw a change side by side, and opened
 * again at the end. An Edit raises the version in pyproject.toml from "0.4.0" to "0.5.0", allowed: its row draws the
 * change side by side, the removed line on the left and the added one on the right, the key "version" and the string
 * each in a colour of their own, the string's the theme's colour of strings, and of the strings only the digit that
 * changed marked, 4 on the left and 5 on the right, on a stronger fill than the line's and in the strong ink. A Write
 * of a new file total.js, allowed: its row draws its lines in one column, as a whole file (lib/claude-whole-file.js),
 * its keywords in the colours of their kinds (for and return in one, let and const in another, the numbers in a
 * third), nothing marked. A second Edit of total.js, declined: its row draws the change not applied, nothing in it
 * coloured or filled. The reply then holds a JavaScript code block: its code in the same kinds and colours as the rows,
 * none of highlight.js's own classes. With a light theme picked the rows and the block take that theme's colours, and
 * with the first theme back again their own.
 */
const fs = require('fs');
const path = require('path');
const C = require('./t2-cards');
const { roomFor } = require('./claude-two-sides');

const MESSAGE = '[turn:claude-row-diff] Raise the version, write the total and raise its limit.';

/* What the row whose change has a line with `has` draws: whether it is drawn side by side and not applied; each of
   its lines ({ k, side, t, color, bg, code: [{ kind, text, color }], words: [{ tag, text, bg, color, start, end }] }),
   `side` 'left' or 'right' for a cell of a pair, '' in one column; the string colour the page set and how it is drawn,
   the strong ink, and the theme. Null when no row shows such a change. */
function readRow(has) {
  const diff = [...document.querySelectorAll('#log .tool .tool-diff')].find((d) => !d.hidden && [...d.querySelectorAll('.diff-text')].some((t) => t.textContent.includes(has)));
  if (!diff) return null;
  const pieces = (text) => (text ? [...text.querySelectorAll('[class^="cc-code-"]')].map((s) => ({ kind: s.className.replace(/^cc-code-/, ''), text: s.textContent, color: getComputedStyle(s).color })) : []);
  const words = (text) => (text ? [...text.querySelectorAll('.cc-word')].map((w) => ({ tag: w.tagName.toLowerCase(), text: w.textContent, bg: getComputedStyle(w).backgroundColor,
    color: getComputedStyle(w).color, start: w.hasAttribute('data-start'), end: w.hasAttribute('data-end') })) : []);
  const rows = [...diff.querySelectorAll('.diff-row')].filter((r) => !r.classList.contains('d-none')).map((r) => {
    const text = r.querySelector('.diff-text');
    const pair = r.closest('.diff-split');
    return {
      k: r.classList.contains('d-add') ? 'add' : r.classList.contains('d-del') ? 'del' : r.classList.contains('d-gap') ? 'gap' : 'ctx',
      side: pair ? (pair.firstElementChild === r ? 'left' : 'right') : '',
      t: text ? text.textContent : r.textContent.trim(), color: text ? getComputedStyle(text).color : '', bg: getComputedStyle(r).backgroundColor,
      sign: (r.querySelector('.diff-sign') || {}).textContent || '', signColor: r.querySelector('.diff-sign') ? getComputedStyle(r.querySelector('.diff-sign')).color : '',
      code: pieces(text), words: words(text),
    };
  });
  const probe = (color) => { const s = document.createElement('span'); s.style.color = color; diff.append(s); const c = getComputedStyle(s).color; s.remove(); return c; };
  const string = document.body.style.getPropertyValue('--cc-code-string').trim();
  return { rows, split: !!diff.querySelector('.diff-split'), coloured: diff.classList.contains('cc-row'), plain: diff.classList.contains('not-applied'),
    string, stringColor: probe(string || 'transparent'), ink: probe('var(--at-ink-strong)'), theme: document.body.dataset.vscodeThemeId || '',
    light: document.body.classList.contains('vscode-light') };
}

/* The reply's code block in language `lang`: its text, its coloured pieces, how many of highlight.js's own classes it
   has, and the colour of its plain text. Null when there is none. */
function readBlock(lang) {
  const block = [...document.querySelectorAll('#log .msg.reply pre code')].find((b) => new RegExp(`(^|\\s)language-${lang}(\\s|$)`).test(b.className));
  if (!block) return null;
  return { text: block.textContent, plain: getComputedStyle(block).color, hljs: block.querySelectorAll('[class*="hljs-"]').length,
    code: [...block.querySelectorAll('[class^="cc-code-"]')].map((s) => ({ kind: s.className.replace(/^cc-code-/, ''), text: s.textContent, color: getComputedStyle(s).color })) };
}

/* Scrolls the log so that the row with `has` in its change, or the reply's last code block, is in the middle. */
function bringIn(has) {
  const diff = has ? [...document.querySelectorAll('#log .tool .tool-diff')].find((d) => !d.hidden && d.textContent.includes(has)) : null;
  const target = diff ? diff.closest('.tool') : [...document.querySelectorAll('#log .msg.reply pre')].pop();
  if (target) target.scrollIntoView({ block: 'center' });
  return !!target;
}

const CLEAR = 'rgba(0, 0, 0, 0)';
const kinds = (r, kind) => r.code.filter((c) => c.kind === kind);
const marked = (r) => r.words.map((w) => w.text).join('');

/* t: { page, call, check, shot, until, sleep, frameWith, folder, root } */
async function run(t) {
  const { call, check, shot, until, folder } = t;
  const { EDIT, WRITE, DENIED, CODE } = C.turnOf('claude-row-diff');
  C.putFiles(folder, { [EDIT.file]: EDIT.before });
  fs.rmSync(path.join(folder, WRITE.file), { force: true });
  const themeWas = await call('return vscode.workspace.getConfiguration("workbench").inspect("colorTheme").globalValue;');
  const setTheme = (id) => call('await vscode.workspace.getConfiguration("workbench").update("colorTheme", arg === null ? undefined : arg, vscode.ConfigurationTarget.Global); return true;',
    id === undefined ? null : id);
  const conv = await C.open(t, { channel: 'Stand-in rows' });
  if (!conv) return;
  const { f } = conv;
  const cardWith = (pred) => until(async () => { const r = await f.evaluate(C.readCards); return r.cards.find(pred) || null; }, 30000, 300);
  const answer = (request, decision) => C.tap(f, `#log .permission:not(.settled) button[data-decision="${decision}"][data-request="${request}"]`);
  const rowOf = (has) => f.evaluate(readRow, has);
  let changedTheme = false;
  /* The side bars closed, so that the rows' boxes are wide enough for the change side by side (lib/claude-two-sides.js). */
  const reopen = await roomFor(t.page, call);
  try {
    await C.send(f, MESSAGE);
    const e = await cardWith((c) => c.label === 'Make this edit to' && c.tool === 'pyproject.toml?');
    if (!check(!!e, 'the Edit of pyproject.toml asks with its card', await f.evaluate(C.readCards))) return;
    await answer(e.request, 'allowOnce');
    const w = await cardWith((c) => c.label === 'Allow write to' && c.tool === 'total.js?');
    if (!check(!!w, 'the Write of total.js asks with its card', await f.evaluate(C.readCards))) return;
    await answer(w.request, 'allowOnce');
    const d = await cardWith((c) => c.label === 'Make this edit to' && c.tool === 'total.js?');
    if (!check(!!d, 'the second Edit, of total.js, asks with its card', await f.evaluate(C.readCards))) return;
    await answer(d.request, 'deny');
    const ended = await until(async () => { const r = await f.evaluate(C.readCards); return r.status === 'idle' && r.log.includes('the limit stays at 10') ? r : null; }, 30000, 300);
    check(!!ended && !ended.broken.length && !C.BROKEN.test(ended.log) && !ended.errors.length, 'the turn ends with its reply, and the page logs no error', ended && { broken: ended.broken, errors: ended.errors });
    check(C.fileText(folder, EDIT.file) === EDIT.before.replace(EDIT.old, EDIT.new) && C.fileText(folder, WRITE.file) === WRITE.after,
      'the edit and the write were made, the declined edit not', { edit: C.fileText(folder, EDIT.file), write: C.fileText(folder, WRITE.file) });

    // RD1. The Edit's row, side by side: its code in colour once in view, the digit that changed marked on each side.
    await f.evaluate(bringIn, EDIT.new);
    const r1 = await until(async () => { const x = await rowOf(EDIT.new); return x && x.string && x.rows.some((r) => r.code.length) ? x : null; }, 15000, 300) || await rowOf(EDIT.new);
    const del = r1 && r1.rows.find((r) => r.k === 'del');
    const add = r1 && r1.rows.find((r) => r.k === 'add');
    check(!!r1 && r1.coloured && r1.split && !r1.plain && !!del && !!add && del.side === 'left' && add.side === 'right' && del.t === EDIT.old && add.t === EDIT.new,
      "the Edit's row draws its change side by side, the removed line on the left and the added one on the right", r1 && { split: r1.split, rows: r1.rows.map((r) => `${r.side}:${r.k}:${r.t}`) });
    const key = del ? kinds(del, 'tag')[0] : null;
    const str = del ? kinds(del, 'string')[0] : null;
    check(!!key && key.text === 'version' && !!str && str.text === '"0.4.0"' && key.color !== str.color && key.color !== del.color && str.color !== del.color,
      'the key "version" and the string are each in a colour of their own, neither the colour of the plain text', del && { code: del.code, plain: del.color });
    check(!!str && str.color === r1.stringColor, "the string is in the theme's colour of strings, set on the page by the extension", { string: str && str.color, theme: r1 && r1.stringColor });
    const ctx = r1 ? r1.rows.filter((r) => r.k === 'ctx') : [];
    check(ctx.length >= 2 && ctx.every((r) => r.code.length > 0 && !r.words.length) && ctx.some((r) => r.side === 'left') && ctx.some((r) => r.side === 'right'),
      'an unchanged line is drawn on both sides, coloured, nothing marked', ctx.map((r) => ({ side: r.side, t: r.t, code: r.code.length, words: r.words.length })));
    const w4 = del ? del.words : [];
    const w5 = add ? add.words : [];
    check(w4.length === 1 && w4[0].tag === 'del' && w4[0].text === '4' && w4[0].start && w4[0].end && w5.length === 1 && w5[0].tag === 'ins' && w5[0].text === '5',
      'only the digit that changed is marked: 4 on the left, 5 on the right', { removed: w4, added: w5 });
    check(!!del && !!add && del.sign === '\u2212' && add.sign === '+', 'the removed line is marked with a minus sign, as on the request card, the added one with a plus', { removed: del && del.sign, added: add && add.sign });
    check(w4.length === 1 && w5.length === 1 && ![w4[0].bg, w5[0].bg].includes(CLEAR) && w4[0].bg !== del.bg && w5[0].bg !== add.bg && w5[0].bg !== w4[0].bg && w5[0].color === r1.ink,
      "each mark on a fill of its own, stronger than its line's, in the strong ink", { marks: [w4[0], w5[0]], lines: [del && del.bg, add && add.bg], ink: r1 && r1.ink });
    await shot('row-diff-01-split', { features: ['claude-row-diff'], part: C.EDITOR,
      expect: 'In the conversation, the Edit row of pyproject.toml, open: its change in two columns, the left column with "name = "expense-tracker"", "version = "0.4.0"" on a red line marked with a minus sign and "requires-python = ">=3.9"", the right column the same with "version = "0.5.0"" on a green line. version is blue and the strings orange-brown on every line, = in the plain text colour; only the 4 on the left sits on a stronger red patch, only the 5 on the right on a stronger green patch, both brighter than the rest of the string. Not: "[project]" (one unchanged line on each side of the change), a line in one colour, the whole string marked, or anything marked on version, =, or the unchanged lines.' });

    // RD2. The Write's row, in one column: its keywords in the colours of their kinds once it is in view, nothing marked.
    await f.evaluate(bringIn, 'function total(items) {');
    const r2 = await until(async () => { const x = await rowOf('function total(items) {'); return x && x.rows.some((r) => r.code.length) ? x : null; }, 15000, 300) || await rowOf('function total(items) {');
    check(!!r2 && r2.coloured && !r2.split && !r2.plain && r2.rows.length > 0 && r2.rows.every((r) => r.k === 'add' && r.side === '' && !r.words.length),
      "the Write's row draws its lines in one column, every one added, nothing marked", r2 && r2.rows.map((r) => `${r.k}:${r.t}:${r.words.length}`));
    const all = r2 ? r2.rows.flatMap((r) => r.code) : [];
    const colorOf = (list, kind, text) => (list.find((c) => c.kind === kind && c.text === text) || {}).color;
    const [forC, returnC, letC, constC] = [colorOf(all, 'control', 'for'), colorOf(all, 'control', 'return'), colorOf(all, 'declaration', 'let'), colorOf(all, 'declaration', 'const')];
    check(!!forC && forC === returnC && !!letC && letC === constC && forC !== letC && !!colorOf(all, 'number', '0'),
      'for and return are in one colour, let and const in another, and the numbers are coloured', all.filter((c) => ['control', 'declaration', 'number'].includes(c.kind)));
    await f.evaluate(bringIn, 'function total(items) {');
    await shot('row-diff-02-write', { features: ['claude-row-diff'], part: C.EDITOR,
      expect: 'The Write row of total.js, open: its lines in one column, numbered 1 to 8 in grey at the left with no + before them, on the box\'s own background, "function total(items) {" with function in blue, "let sum = 0;" with let blue and 0 light green, "for (const item of items) sum += item.price * item.count;" with for purple and const blue, "return sum;" with return purple, "const LIMIT = 10;" with 10 light green. Not: every line in one colour, a green line background, or any stronger patch on a word.' });

    // RD3. The declined Edit's row: its change not applied, nothing coloured or filled.
    const r3 = await rowOf(DENIED.new);
    const shown = r3 ? r3.rows.filter((r) => r.k === 'add' || r.k === 'del') : [];
    check(!!r3 && r3.coloured && r3.plain && shown.length === 2,
      "the declined Edit's row draws its change not applied", r3 && { plain: r3.plain, rows: r3.rows.map((r) => `${r.side}:${r.k}:${r.t}`) });
    check(shown.length === 2 && shown.every((r) => r.bg === CLEAR && r.code.every((c) => c.color === r.color) && r.words.every((x) => x.bg === CLEAR && x.color === r.color)),
      'no line on red or green, no piece in a colour other than its line\'s text, no mark filled', shown.map((r) => ({ t: r.t, bg: r.bg, color: r.color, code: r.code, words: r.words })));
    await f.evaluate(bringIn, DENIED.new);
    await shot('row-diff-03-declined', { features: ['claude-row-diff'], part: C.EDITOR,
      expect: 'The second Edit row of total.js, marked Declined: its change "const LIMIT = 10;" and "const LIMIT = 12;" side by side in the plain text colour on the box\'s own background, the \u2212 and + signs grey. Not: a red or green line, blue const, green numbers, or a stronger patch on 10 or 12.' });

    // RD4. The reply's code block: the same kinds and colours as the rows, none of highlight.js's own classes.
    const b1 = await until(async () => { const b = await f.evaluate(readBlock, 'js'); return b && b.code.length ? b : null; }, 15000, 300) || await f.evaluate(readBlock, 'js');
    const block = b1 ? b1.code : [];
    check(!!b1 && b1.text.trim() === CODE && b1.hljs === 0, "the reply's code block holds the code, with none of highlight.js's own classes", b1 && { text: b1.text, hljs: b1.hljs });
    check(!!b1 && colorOf(block, 'control', 'return') === returnC && colorOf(block, 'declaration', 'let') === letC && colorOf(block, 'number', '0') === colorOf(all, 'number', '0')
      && returnC !== b1.plain,
    'return, let and 0 are in the colours the rows give them, not the colour of the plain text', { block: block.filter((c) => ['control', 'declaration', 'number'].includes(c.kind)), rows: { returnC, letC }, plain: b1 && b1.plain });
    await f.evaluate(bringIn, '');
    await shot('row-diff-04-code-block', { features: ['claude-row-diff'], part: C.EDITOR,
      expect: 'The reply "The version is raised and total.js is written; the limit stays at 10. The total now reads:" and under it a code block of the function total: function, let and const in blue, for and return in purple, 0 light green, the same colours as on the Write row. Not: function or return in another blue or purple than the rows, or comments in italics.' });

    // RD5. A light theme picked: the rows and the block take its colours; the first theme back, their own again.
    const light = await call(`const x = vscode.extensions.all.flatMap((e) => (e.packageJSON.contributes && e.packageJSON.contributes.themes) || [])
      .find((e) => e.uiTheme === "vs" && /light_modern|light_plus/.test(e.path || ""));
      return x ? (x.id || x.label) : null;`);
    if (check(!!light, 'VS Code has its light theme to pick', light)) {
      changedTheme = true;
      await setTheme(light);
      const r5 = await until(async () => { const x = await rowOf(EDIT.new); return x && x.light && x.string && x.string !== r1.string ? x : null; }, 20000, 300) || await rowOf(EDIT.new);
      const s5 = r5 && r5.rows.find((r) => r.k === 'del');
      const str5 = s5 ? kinds(s5, 'string')[0] : null;
      const b5 = await f.evaluate(readBlock, 'js');
      check(!!r5 && r5.light && r5.theme === light && !!str5 && str5.color === r5.stringColor && str5.color !== str.color,
        `with the light theme ${light} the row's strings take that theme's colour`, r5 && { theme: r5.theme, string: r5.string, shown: str5 && str5.color, before: r1.string });
      const ret5 = b5 ? colorOf(b5.code, 'control', 'return') : '';
      check(!!ret5 && ret5 !== returnC, "and the code block's keywords its colours too", { now: ret5, before: returnC });
      await f.evaluate(bringIn, EDIT.new);
      await shot('row-diff-05-light-theme', { features: ['claude-row-diff'], part: C.EDITOR,
        expect: 'The window in a light theme. The Edit row of pyproject.toml side by side: version in maroon, the strings in a dark red, the 4 and the 5 each on a stronger red or green patch than its line. Not: the blue and orange-brown of the dark theme on the light page.' });
      await setTheme(themeWas);
      changedTheme = false;
      const r6 = await until(async () => { const x = await rowOf(EDIT.new); return x && x.string === r1.string && x.light === r1.light ? x : null; }, 20000, 300);
      check(!!r6, 'with the first theme back the row has its colours again', r6 || await rowOf(EDIT.new));
    }
  } finally {
    if (changedTheme) await setTheme(themeWas).catch(() => {});
    await reopen();
    await t.page.mouse.move(5, 5).catch(() => {});
    await conv.close();
  }
}

module.exports = { run, readRow, readBlock };
