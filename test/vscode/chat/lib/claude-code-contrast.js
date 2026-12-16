// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The contrast of the colours of code, as the Claude Code panel's new look weighs them, for test/vscode/chat/run.js on
 * the stand-in claude program (lib/t2-cards.js, helper/stand-in-turns/claude-code-contrast.js). Before the page sets
 * the colour a theme gives a kind of code it weighs it against the page's background under the page's well: a colour
 * that stands out 4.5 times or more is set as it is, one from 1.5 up is taken towards black or white a twentieth of the
 * way at a time until it does, and one under 1.5 gives way to the colour of the text around it; the text of code's
 * colour is weighed the same way. The request card, the call row and the code block take the colours so set.
 *
 * In a light theme a Write of limits.js asks with its card, then is allowed; the turn replies with the same code in a
 * code block. Each coloured piece on the card, on the Write's row once it is in view and in the code block is checked
 * against the colour worked out here for its kind, from the colour the theme gives it as the extension reads it
 * (src/host/claude-code-colors.js) and the page's background and well as the page resolves them; and some of them are
 * in a colour other than the theme's. The row and the block are checked again in the dark theme the window started in
 * and in the two high contrast themes. Last, the light theme is given a grey editor text colour that stands out too
 * little: the text of code's colour the page sets is the one that grey is taken to.
 */
const fs = require('fs');
const path = require('path');
const C = require('./t2-cards');

const MESSAGE = '[turn:claude-code-contrast] Write the limits.';
/* An editor text colour that stands out from a light page less than 4.5 times. */
const GREY = '#8c8c8c';

/* The colours of code as they are weighed, worked out from the panel's rule, apart from the page's own working. */
const HEX = /^#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i;
function channels(text) {
  const s = String(text || '').trim();
  if (/^transparent$/i.test(s)) return [0, 0, 0, 0];
  if (HEX.test(s)) {
    const h = s.slice(1);
    const pairs = h.length > 4 ? h.match(/../g) : [...h].map((c) => c + c);
    return pairs.map((p) => parseInt(p, 16) / 255);
  }
  const m = /^rgba?\(([^()]*)\)$/i.exec(s);
  if (!m) return null;
  const n = m[1].split(/[\s,/]+/).filter(Boolean).map(Number);
  return n.length >= 3 && n.every(Number.isFinite) ? [n[0] / 255, n[1] / 255, n[2] / 255, ...(n.length > 3 ? [n[3]] : [])] : null;
}
const over = (under, top) => [0, 1, 2].map((i) => top[i] * (top[3] ?? 1) + under[i] * (1 - (top[3] ?? 1)));
const lum = (c) => c.slice(0, 3).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((a, v, i) => a + v * [0.2126, 0.7152, 0.0722][i], 0);
const ratio = (a, b) => (Math.max(lum(a), lum(b)) + 0.05) / (Math.min(lum(a), lum(b)) + 0.05);
/* The colour `hex` is drawn in on opaque `ground`, as channels 0 to 255 with its alpha; null for the text's. */
function weighed(ground, hex) {
  const own = channels(hex);
  const drawn = over(ground, own);
  const r = ratio(ground, drawn);
  if (r < 1.5) return null;
  if (r >= 4.5) return [...own.slice(0, 3).map((v) => Math.round(v * 255)), own[3] ?? 1];
  const to = lum(ground) > 0.18 ? 0 : 255;
  let c = drawn.map((v) => v * 255);
  for (let i = 1; i <= 20 && ratio(ground, c.map((v) => v / 255)) < 4.5; i++) c = drawn.map((v) => Math.round(v * 255 + (to - v * 255) * i / 20));
  return [...c.map(Math.round), 1];
}
/* Whether a colour the page computed (rgb() or rgba()) is `want` ([r, g, b, alpha]). */
function same(computed, want) {
  const c = channels(computed);
  return !!c && !!want && [0, 1, 2].every((i) => Math.round(c[i] * 255) === want[i]) && Math.abs((c[3] ?? 1) - want[3]) < 0.01;
}

/* The page's ground and theme, and the coloured pieces of the open request card, the row whose change has `has` and
   the reply's js code block: { kind, text, color, around } with `around` the colour of the text the piece is in. */
function readPage(has) {
  const style = getComputedStyle(document.body);
  const piecesOf = (box) => (box ? [...box.querySelectorAll('[class^="cc-code-"]')].map((s) => ({ kind: s.className.replace(/^cc-code-/, ''), text: s.textContent,
    color: getComputedStyle(s).color, around: getComputedStyle(s.parentElement).color })) : null);
  const card = document.querySelector('#log .permission:not(.settled) .perm-diff');
  const row = [...document.querySelectorAll('#log .tool .tool-diff')].find((d) => !d.hidden && d.textContent.includes(has)) || null;
  const block = [...document.querySelectorAll('#log .msg.reply pre code')].find((b) => /(^|\s)language-js(\s|$)/.test(b.className)) || null;
  return {
    theme: document.body.dataset.vscodeThemeId || '', kind: document.body.dataset.vscodeThemeKind || '',
    bg: style.getPropertyValue('--at-bg').trim(), well: style.getPropertyValue('--cc-code-well').trim(), fg: style.getPropertyValue('--vscode-editor-foreground').trim(),
    codeFg: document.body.style.getPropertyValue('--cc-code-foreground').trim(),
    set: Array.from(document.body.style).filter((p) => p.startsWith('--cc-code-')).length,
    card: piecesOf(card), row: piecesOf(row), block: piecesOf(block),
  };
}
/* Scrolls the log so that the row with `has` in its change, or the reply's code block, is in the middle. */
function bringIn(has) {
  const diff = has ? [...document.querySelectorAll('#log .tool .tool-diff')].find((d) => !d.hidden && d.textContent.includes(has)) : null;
  const target = diff ? diff.closest('.tool') : [...document.querySelectorAll('#log .msg.reply pre')].pop();
  if (target) target.scrollIntoView({ block: 'center' });
  return !!target;
}

/* t: { page, call, check, shot, until, sleep, frameWith, folder, root } */
async function run(t) {
  const { call, check, shot, until, folder } = t;
  const { WRITE, CODE } = C.turnOf('claude-code-contrast');
  fs.rmSync(path.join(folder, WRITE.file), { force: true });
  const themeWas = await call('return vscode.workspace.getConfiguration("workbench").inspect("colorTheme").globalValue;');
  const setTheme = (id) => call('await vscode.workspace.getConfiguration("workbench").update("colorTheme", arg === null ? undefined : arg, vscode.ConfigurationTarget.Global); return true;',
    id === undefined ? null : id);
  const themeOf = (ui, file) => call(`const x = vscode.extensions.all.flatMap((e) => (e.packageJSON.contributes && e.packageJSON.contributes.themes) || [])
    .find((e) => e.uiTheme === arg[0] && new RegExp(arg[1]).test(e.path || ""));
    return x ? (x.id || x.label) : null;`, [ui, file]);
  /* The colours theme `id` gives the kinds of code, as the extension reads them for the page. */
  const themeColors = (id) => call(`const e = vscode.extensions.getExtension("xnervwang.agent-tower");
    const H = require(require("path").join(e.extensionPath, "chat", "src", "host", "claude-code-colors.js"));
    return H.codeColors(arg, vscode.extensions.all, vscode.workspace.getConfiguration("editor"));`, id);
  const light = await themeOf('vs', 'light_modern|light_plus');
  const contrast = await themeOf('hc-black', 'hc_black');
  const contrastLight = await themeOf('hc-light', 'hc_light');
  if (!check(!!light && !!contrast && !!contrastLight, 'VS Code has its light and its two high contrast themes to pick', { light, contrast, contrastLight })) return;
  const conv = await C.open(t, { channel: 'Stand-in contrast' });
  if (!conv) return;
  const { f } = conv;
  const read = () => f.evaluate(readPage, 'class Total {');
  /* The page once it has the colours of theme `id` (`dark`: the dark one the window started in), with the colours that
     theme gives and the ground they are weighed against. */
  const settled = async (id, dark) => {
    const p = await until(async () => {
      const x = await read();
      return x && x.set >= 26 && (dark ? x.kind === 'vscode-dark' : x.theme === id) ? x : null;
    }, 20000, 300);
    if (!p) return { page: await read(), colors: null, ground: null };
    const answer = await themeColors(p.theme);
    const bg = channels(p.bg);
    const well = channels(p.well) || [0, 0, 0, 0];
    return { page: p, colors: answer && answer.colors, ground: bg ? over(bg, well) : null };
  };
  /* Each piece of `pieces` against the colour worked out for its kind: [{ kind, text, color, want, theme }] of those
     that are not in it, the pieces whose colour is not the theme's, and how many were checked. */
  const judge = (s, pieces) => {
    const wrong = [];
    const moved = [];
    for (const p of pieces || []) {
      const given = p.kind === 'foreground' ? s.page.fg : s.colors[p.kind];
      const want = typeof given === 'string' && HEX.test(given) ? (p.kind === 'foreground' ? weighed(s.ground, given) || [...channels(given).slice(0, 3).map((v) => Math.round(v * 255)), 1]
        : weighed(s.ground, given)) : null;
      const target = want || [...channels(p.around).slice(0, 3).map((v) => Math.round(v * 255)), channels(p.around)[3] ?? 1];
      if (!same(p.color, target)) wrong.push({ kind: p.kind, text: p.text, color: p.color, want: target, theme: given });
      else if (typeof given === 'string' && HEX.test(given) && !same(p.color, [...channels(given).slice(0, 3).map((v) => Math.round(v * 255)), channels(given)[3] ?? 1])) moved.push({ kind: p.kind, text: p.text, color: p.color, theme: given });
    }
    return { wrong, moved, checked: (pieces || []).length };
  };
  const kindsOk = (s) => !!s.colors && Object.keys(s.colors).length === 26;
  let changedTheme = false;
  let customized = false;
  let customWas;
  try {
    changedTheme = true;
    await setTheme(light);

    // CC1. The Write's request card in the light theme: each piece in its kind's colour as weighed, some not the theme's.
    // The page asks for the theme's colours once it first draws code in colour, here the card.
    await C.send(f, MESSAGE);
    const w = await until(async () => { const r = await f.evaluate(C.readCards); return r.cards.find((c) => c.label === 'Allow write to' && c.tool === 'limits.js?') || null; }, 30000, 300);
    if (!check(!!w, 'the Write of limits.js asks with its card', await f.evaluate(C.readCards))) return;
    const before = await settled(light, false);
    if (!check(!!before.ground && kindsOk(before), `the page has the colours of the light theme ${light}, and the extension reads all 26 kinds of it`,
      { page: before.page && { theme: before.page.theme, bg: before.page.bg, well: before.page.well, set: before.page.set }, colors: before.colors })) return;
    const c1 = await until(async () => { const x = await read(); return x && x.card && x.card.length ? x : null; }, 15000, 300) || await read();
    const j1 = judge({ ...before, page: c1 }, c1.card);
    check(j1.checked >= 8 && !j1.wrong.length, "every coloured piece on the card is in its kind's colour as weighed against the page's ground", j1);
    check(j1.moved.length > 0 && j1.moved.some((m) => m.text === '10'), "and some, the number 10 among them, are not in the theme's own colour, which stands out too little", j1.moved);
    await shot('code-contrast-01-light-card', { features: ['claude-code-contrast'], part: C.EDITOR,
      expect: 'The window in a light theme. The request card "Allow write to limits.js?" with the new file\'s lines on green: the comment "// The limits of a total." green, const and class blue, 10 a deep green, the regular expression /^\\d+$/ dark red, Total teal, "ok" dark red, return purple. Not: 10 in a lighter, brighter green than the other code, or any piece so pale it is hard to read on the card.' });
    await C.tap(f, `#log .permission:not(.settled) button[data-decision="allowOnce"][data-request="${w.request}"]`);
    const ended = await until(async () => { const r = await f.evaluate(C.readCards); return r.status === 'idle' && r.log.includes('limits.js is written') ? r : null; }, 30000, 300);
    check(!!ended && !ended.broken.length && !C.BROKEN.test(ended.log) && !ended.errors.length, 'the turn ends with its reply, and the page logs no error', ended && { broken: ended.broken, errors: ended.errors });
    check(C.fileText(folder, WRITE.file) === WRITE.after, 'the write was made', C.fileText(folder, WRITE.file));

    // CC2. The Write's row once in view and the reply's code block, in the light theme: the same colours.
    await f.evaluate(bringIn, 'class Total {');
    const r2 = await until(async () => { const x = await read(); return x && x.row && x.row.length && x.block && x.block.length ? x : null; }, 15000, 300) || await read();
    const j2 = judge({ ...before, page: r2 }, r2.row);
    const k2 = judge({ ...before, page: r2 }, r2.block);
    check(j2.checked >= 8 && !j2.wrong.length && j2.moved.some((m) => m.text === '10'), "the Write's row: every piece in its kind's colour as weighed, 10 not in the theme's", j2);
    check(!!r2.block && r2.block.map((p) => p.text).join('') !== '' && k2.checked >= 8 && !k2.wrong.length && k2.moved.some((m) => m.text === '10'),
      "the reply's code block of the same code: the same", { block: k2, code: CODE });
    await f.evaluate(bringIn, '');
    await shot('code-contrast-02-light-block', { features: ['claude-code-contrast'], part: C.EDITOR,
      expect: 'The window in a light theme. The reply "limits.js is written. It reads:" and under it a code block of limits.js, with the Write row above it: in both, 10 a deep green, Total teal, the comment green, const and class blue, return purple, "ok" dark red, in the same colours on the row and in the block. Not: 10 or Total in a paler colour in the block than on the row, or the block\'s code all one colour.' });

    // CC3. The dark theme the window started in, and the two high contrast themes: the row and the block as weighed.
    for (const [id, name] of [[undefined, 'the dark theme the window started in'], [contrast, `the high contrast theme ${contrast}`], [contrastLight, `the high contrast light theme ${contrastLight}`]]) {
      await setTheme(id);
      const s = await settled(id, id === undefined);
      await f.evaluate(bringIn, 'class Total {');
      const x = await until(async () => { const y = await read(); return y && y.row && y.row.length && y.block && y.block.length && y.set >= 26 ? y : null; }, 15000, 300) || await read();
      const row = judge({ ...s, page: x }, x.row);
      const block = judge({ ...s, page: x }, x.block);
      check(!!s.ground && kindsOk(s) && row.checked >= 8 && !row.wrong.length && block.checked >= 8 && !block.wrong.length,
        `with ${name} the row and the code block have every piece in its kind's colour as weighed against that theme's ground`, { theme: x.theme, bg: x.bg, well: x.well, row, block });
      if (id === contrast) {
        await f.evaluate(bringIn, '');
        await shot('code-contrast-03-high-contrast', { features: ['claude-code-contrast'], part: C.EDITOR,
          expect: 'The window in the high contrast theme, black with bright edges. The Write row of limits.js and the reply\'s code block: the code in the theme\'s bright colours on black, the comment, the keywords, 10 and the strings each in a colour of its own, all of them easy to read. Not: a dark or dim colour on the black, or the code all in one colour.' });
      }
    }

    // CC4. The light theme with a grey editor text colour that stands out too little: the text of code takes the
    // colour that colour is taken to.
    customWas = await call('return vscode.workspace.getConfiguration("workbench").inspect("colorCustomizations").globalValue;');
    customized = true;
    await call('await vscode.workspace.getConfiguration("workbench").update("colorCustomizations", arg, vscode.ConfigurationTarget.Global); return true;',
      { [`[${light}]`]: { 'editor.foreground': GREY } });
    await setTheme(light);
    const g = await settled(light, false);
    const x4 = await until(async () => { const y = await read(); return y && y.theme === light && y.fg.toLowerCase() === GREY && y.codeFg ? y : null; }, 15000, 300) || await read();
    const want4 = g.ground ? weighed(g.ground, GREY) : null;
    check(!!want4 && same(x4.codeFg, want4) && !same(x4.codeFg, [...channels(GREY).slice(0, 3).map((v) => Math.round(v * 255)), 1]),
      `with the editor's text colour ${GREY} in the light theme, the page sets the text of code in the colour it is taken to`, { fg: x4.fg, set: x4.codeFg, want: want4, bg: x4.bg, well: x4.well });
    await call('await vscode.workspace.getConfiguration("workbench").update("colorCustomizations", arg === null ? undefined : arg, vscode.ConfigurationTarget.Global); return true;',
      customWas === undefined ? null : customWas);
    customized = false;
    await setTheme(themeWas);
    changedTheme = false;
  } finally {
    if (customized) {
      await call('await vscode.workspace.getConfiguration("workbench").update("colorCustomizations", arg === null ? undefined : arg, vscode.ConfigurationTarget.Global); return true;',
        customWas === undefined ? null : customWas).catch(() => {});
    }
    if (changedTheme) await setTheme(themeWas).catch(() => {});
    await t.page.mouse.move(5, 5).catch(() => {});
    await conv.close();
  }
}

module.exports = { run, readPage, weighed, channels };
