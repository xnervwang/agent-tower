// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A long value in Claude Code's Status dialog breaking where the Claude Code panel's new look breaks it, measured in
 * the window for test/vscode/chat/run.js on the stand-in claude program of a channel whose profile
 * (helper/stand-in-profiles/claude-status-breaks.js) gives a value with slashes inside its words, in Default Dark
 * Modern and Default Light Modern:
 *
 *   the value      its pieces (after each slash inside a word) with a <wbr aria-hidden="true"> between each two, the
 *                  words the same, copied as they are, in the theme's ink for a value
 *   its lines      where a copy of it with a zero-width space at each place to break has its lines, in a box of the
 *                  same width and font (lengths within half a pixel), the first ending after a slash; not where the
 *                  value written whole would have them
 *   screen reader  with VS Code's screen reader mode on (its class on the page) the value written whole, as the panel
 *                  writes it then, and its lines those of the value written whole; its places to break back once the
 *                  mode is off, the dialog still open
 *
 * Before that, each section's rows are held to twice the width of the widest word in its names. The names column is
 * then as wide as that word, more than 40% of the section, as the panel's new look lays it out, and no name overflows
 * its cell.
 *
 * The dialog's values are first held to a little more than the width of the value's first piece (a style the test adds
 * to the page and takes away), so that the line has a slash to end at, and the value written whole none, whatever width
 * the page and the system's fonts give the dialog.
 *
 * Colours are compared with the colours the theme's own variables give, worked out in the page apart from the page's
 * CSS, a channel off by one at most. The theme and the channel setting are put back as they were.
 */
const path = require('path');
const { kit } = require('./t1-menu');
const { inks, EXPECT } = require('./claude-styleset');
const PROFILE = require('../helper/stand-in-profiles/claude-status-breaks');
const SP = require('./screen-px');

const EDITOR = '#workbench\\.parts\\.editor';
const BOX = '.cl-cover > .cl-dialog-box.cl-status-box';
const READER = 'vscode-using-screen-reader';
const HOLD = 'claude-status-breaks-width';
const THEMES = Object.freeze([['dark', 'Default Dark Modern', 'vscode-dark'], ['light', 'Default Light Modern', 'vscode-light']]);
/* A length as the screen draws it: within one screen pixel too where the window is zoomed out (screen-px.js). */
let PX = 1;
const near = (a, b, d = 0.5) => SP.near(a, b, PX, d);
/* Whether colours `a` and `b` ([r, g, b, a]) are the same, a channel off by one at most. */
const same = (a, b) => !!a && !!b && a.slice(0, 3).every((v, i) => Math.abs(v - b[i]) <= 1) && Math.abs(a[3] - b[3]) <= 0.01;

/* In the page: the Status dialog's row whose value is `value`, its parts, its lines, and the lines of two copies of
   it in a hidden box of the same width and font (one with a zero-width space at each of `pieces`' places to break,
   one written whole), or null while it is not drawn. A line is its words (zero-width spaces left out), its left and
   right edges and its top. */
function readValue({ box, value, pieces }) {
  const b = document.querySelector(box);
  if (!b || !b.getClientRects().length) return null;
  const dd = [...b.querySelectorAll('dd')].find((e) => e.textContent === value);
  if (!dd || !dd.getClientRects().length) return null;
  const range = document.createRange();
  const linesOf = (root) => {
    const lines = [];
    const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let n = walk.nextNode(); n; n = walk.nextNode()) {
      for (let i = 0; i < n.data.length; i++) {
        const c = n.data[i];
        if (c === '\u200b') continue;
        range.setStart(n, i);
        range.setEnd(n, i + 1);
        const rs = range.getClientRects();
        const r = rs.length ? rs[rs.length - 1] : range.getBoundingClientRect();
        const last = lines[lines.length - 1];
        if (!last || (c !== ' ' && r.top > last.top + 2)) lines.push({ text: c, left: r.left, right: c === ' ' ? r.left : r.right, top: r.top });
        else { last.text += c; if (c !== ' ') last.right = Math.max(last.right, r.right); }
      }
    }
    return lines;
  };
  const cs = getComputedStyle(dd);
  const copy = (text) => {
    const p = document.createElement('div');
    for (const k of ['font-family', 'font-size', 'font-weight', 'font-style', 'font-stretch', 'line-height', 'letter-spacing', 'word-spacing', 'font-kerning', 'font-feature-settings',
      'font-variant-ligatures', 'text-rendering', 'overflow-wrap', 'word-break', 'white-space', 'hyphens', 'line-break', 'tab-size']) p.style.setProperty(k, cs.getPropertyValue(k));
    p.style.position = 'fixed';
    p.style.left = '0';
    p.style.top = '0';
    p.style.visibility = 'hidden';
    p.style.width = `${dd.clientWidth}px`;
    p.textContent = text;
    document.body.append(p);
    const l = linesOf(p);
    p.remove();
    return l;
  };
  const r = dd.getBoundingClientRect();
  const kids = [...dd.childNodes].map((n) => (n.nodeName === 'WBR' ? { wbr: n.getAttribute('aria-hidden') } : { text: n.textContent }));
  const sel = getSelection();
  sel.removeAllRanges();
  const all = document.createRange();
  all.selectNodeContents(dd);
  sel.addRange(all);
  const copied = sel.toString();
  sel.removeAllRanges();
  const cv = document.createElement('canvas');
  cv.width = cv.height = 1;
  const cx = cv.getContext('2d', { willReadFrequently: true });
  const rgba = (c) => { cx.clearRect(0, 0, 1, 1); cx.fillStyle = '#000'; cx.fillStyle = c; cx.fillRect(0, 0, 1, 1); const d = cx.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], Math.round(d[3] / 255 * 1000) / 1000]; };
  return {
    reader: document.body.classList.contains('vscode-using-screen-reader'), theme: document.body.className,
    dd: { left: r.left, width: dd.clientWidth }, kids, copied, ink: rgba(cs.color),
    lines: linesOf(dd), broken: copy(pieces.join('\u200b')), whole: copy(value),
  };
}
/* In the page: holds the dialog's values (`box`'s dd) to 4px more than the width `pieces`' first piece takes in the
   font of the value `value`, with a style of id `id`; the widths of that piece and of the first two pieces, and the
   width it holds them to. Null while the value is not drawn. */
function holdWidth({ box, value, pieces, id }) {
  const b = document.querySelector(box);
  const dd = b && [...b.querySelectorAll('dd')].find((e) => e.textContent === value);
  if (!dd) return null;
  const cs = getComputedStyle(dd);
  const span = document.createElement('span');
  for (const k of ['font-family', 'font-size', 'font-weight', 'font-style', 'font-stretch', 'letter-spacing', 'word-spacing', 'font-kerning', 'font-feature-settings', 'font-variant-ligatures', 'text-rendering']) {
    span.style.setProperty(k, cs.getPropertyValue(k));
  }
  span.style.cssText += 'position: fixed; left: 0; top: 0; visibility: hidden; white-space: pre;';
  document.body.append(span);
  const wide = (text) => { span.textContent = text; return span.getBoundingClientRect().width; };
  const one = wide(pieces[0]);
  const two = wide(pieces[0] + pieces[1]);
  span.remove();
  const to = Math.ceil(one) + 4;
  let st = document.getElementById(id);
  if (!st) { st = document.createElement('style'); st.id = id; document.head.append(st); }
  st.textContent = `${box} dd { max-width: ${to}px; }`;
  return { one, two, to };
}

/* In the page: holds each section of the dialog, with a style of id `id`, to twice the width of the widest word in
   its names, so that 40% of the section is narrower than that word. Returns, for each section, the width of that
   word, of the rows and of their first column, and the most any name overflows its cell; removes the style before
   returning. Returns null while no section is drawn. */
function labelColumns({ box, id }) {
  const b = document.querySelector(box);
  const dls = b ? [...b.querySelectorAll('dl.cl-rows')] : [];
  if (!dls.length) return null;
  const cv = document.createElement('canvas').getContext('2d');
  const widest = (dl) => Math.max(...[...dl.querySelectorAll(':scope > dt')].flatMap((dt) => {
    const cs = getComputedStyle(dt);
    cv.font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
    return dt.textContent.split(/\s+/).filter(Boolean).map((w) => cv.measureText(w).width);
  }));
  const words = dls.map(widest);
  dls.forEach((dl, i) => { dl.dataset.held = String(i); });
  const st = document.createElement('style');
  st.id = id;
  st.textContent = dls.map((dl, i) => `${box} dl.cl-rows[data-held="${i}"] { box-sizing: border-box; width: ${Math.ceil(words[i] * 2)}px; }`).join('\n');
  document.head.append(st);
  const out = dls.map((dl, i) => {
    const first = parseFloat(getComputedStyle(dl).gridTemplateColumns.split(' ')[0]);
    const over = Math.max(...[...dl.querySelectorAll(':scope > dt')].map((dt) => dt.scrollWidth - dt.clientWidth));
    return { word: words[i], rows: dl.getBoundingClientRect().width, first, over };
  });
  st.remove();
  for (const dl of dls) delete dl.dataset.held;
  return out;
}

/* The words of each line, and whether the lines of `a` sit where those of `b` do (left edge at the value's, widths
   within half a pixel). */
const words = (lines) => (lines || []).map((l) => l.text.trimEnd());
function sameLines(a, b, left) {
  return a.length === b.length && a.every((l, i) => l.text.trimEnd() === b[i].text.trimEnd() && near(l.left, left) && near(l.right - l.left, b[i].right - b[i].left));
}

/* t: { page, call, check, shot, until, sleep, folder, root } */
async function run(t) {
  PX = await SP.screenPx(t.page);
  const { call, check, shot, until, sleep, folder, root } = t;
  const k = kit(t);
  const was = await k.channels();
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (id) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', id);
  const log = path.join(root, 'claude-status-breaks.jsonl');
  const ARG = { box: BOX, value: PROFILE.LONG, pieces: PROFILE.PIECES };
  let id = '';
  let f = null;
  try {
    await k.standIn('Stand-in status', 'claude-status-breaks', log);
    const trust = await k.trust(folder);
    check(!!trust && trust.trusted, 'the workspace folder is trusted for Claude Code, as Claude Code records it', trust);
    const c = await k.open();
    id = c.id;
    f = c.f;
    if (!check(!!f && (await f.evaluate(() => document.body.dataset.agent)) === 'Claude Code', 'New Claude Code Conversation opens a Claude Code chat page in a tab of its own', c.id)) return;
    await f.fill('#input', '/status');
    await f.press('#input', 'Enter');
    const first = await until(() => f.evaluate(readValue, ARG), 15000, 300);
    if (!check(!!first, "/status opens the Status dialog with the program's long value", first)) return;
    /* As in the panel's new look, a section's names column is as wide as its widest word, even when that is more
       than 40% of the section, so no name overflows its cell. */
    const cols = await f.evaluate(labelColumns, { box: BOX, id: `${HOLD}-names` });
    check(!!cols && cols.length === 2 && cols.every((c) => c.word > c.rows * 0.4 + 1 && near(c.first, c.word, 1) && c.over <= 1),
      "with each section held to twice the width of its widest name word, the names column is as wide as that word, more than 40% of the section, and no name overflows its cell", cols);
    const held =await f.evaluate(holdWidth, { ...ARG, id: HOLD });
    if (!check(!!held && held.to < held.two, "the dialog's values are held to just past the width of the value's first piece", held)) return;

    for (const [name, idOf, kind] of THEMES) {
      await theme(idOf);
      await until(async () => (await f.evaluate((x) => document.body.classList.contains(x), kind)) || null, 15000, 200);
      const want = await f.evaluate(inks, { P: EXPECT[name].P, read: EXPECT[name].read });
      const x = await until(async () => { const v = await f.evaluate(readValue, ARG); return v && same(v.ink, want.read) ? v : null; }, 10000, 200) || await f.evaluate(readValue, ARG);
      if (!check(!!x, `${name}: the Status dialog shows the long value`, x)) continue;
      const pieces = x.kids.filter((n) => 'text' in n).map((n) => n.text);
      const breaks = x.kids.filter((n) => 'wbr' in n);
      check(JSON.stringify(pieces) === JSON.stringify(PROFILE.PIECES) && breaks.length === PROFILE.PIECES.length - 1 && breaks.every((n) => n.wbr === 'true')
        && x.kids.every((n, i) => ('wbr' in n) === (i % 2 === 1)),
        `${name}: the value is its pieces with a place to break, hidden from a screen reader, between each two`, x.kids);
      check(x.copied === PROFILE.LONG, `${name}: copied, the value is its words alone`, { copied: x.copied });
      check(same(x.ink, want.read), `${name}: in the theme's ink for a value`, { ink: x.ink, want: want.read });
      check(x.lines.length >= 2 && sameLines(x.lines, x.broken, x.dd.left),
        `${name}: its lines are where its words break after the slashes inside them`, { lines: x.lines, expected: x.broken, width: x.dd.width });
      check(x.lines[0].text.trimEnd().endsWith('/') && JSON.stringify(words(x.lines)) !== JSON.stringify(words(x.whole)),
        `${name}: its first line ends after a slash, not where the value written whole breaks`, { lines: words(x.lines), whole: words(x.whole) });
      if (name === 'dark') {
        await shot('claude-status-breaks-01-dark', { features: ['claude-status-breaks'], part: EDITOR,
          expect: 'The page dimmed under a dialog titled "Status", the sections "Session" and "Environment" with grey names beside their values. Beside "Managed settings (remote)" the value takes two lines: the first ends "not available on Bedrock/", the second starts "Vertex/third-party providers". No line of that value ends with "on" alone, no word is cut in the middle, and no gap or mark shows where the line breaks.' });
      } else {
        await shot('claude-status-breaks-02-light', { features: ['claude-status-breaks'], part: EDITOR,
          expect: 'The same Status dialog in the light theme, white on a dimmed page: beside "Managed settings (remote)" the first line of the value ends "not available on Bedrock/" and the second reads "Vertex/third-party providers", in dark ink. No line of it ends with "on" alone and nothing is drawn between its pieces.' });
      }
    }

    /* VS Code's screen reader mode puts its class on the page; the open dialog writes the value whole. */
    await theme('Default Dark Modern');
    await until(async () => (await f.evaluate((x) => document.body.classList.contains(x), 'vscode-dark')) || null, 15000, 200);
    await f.evaluate((cls) => document.body.classList.add(cls), READER);
    const on = await until(async () => { const v = await f.evaluate(readValue, ARG); return v && v.kids.length === 1 ? v : null; }, 5000, 100) || await f.evaluate(readValue, ARG);
    check(!!on && on.reader && on.kids.length === 1 && on.kids[0].text === PROFILE.LONG, 'with the screen reader mode on, the open dialog writes the value whole', on && on.kids);
    check(!!on && sameLines(on.lines, on.whole, on.dd.left), 'its lines are then those of the value written whole', on && { lines: words(on.lines), whole: words(on.whole) });
    await shot('claude-status-breaks-03-screen-reader', { features: ['claude-status-breaks'], part: EDITOR,
      expect: 'The Status dialog in the dark theme with VS Code\'s screen reader mode on: beside "Managed settings (remote)" the first line of the value ends "not available on" and the second reads "Bedrock/Vertex/third-party providers", the words the same as before.' });
    await f.evaluate((cls) => document.body.classList.remove(cls), READER);
    const off = await until(async () => { const v = await f.evaluate(readValue, ARG); return v && v.kids.length === PROFILE.PIECES.length * 2 - 1 ? v : null; }, 5000, 100) || await f.evaluate(readValue, ARG);
    check(!!off && !off.reader && sameLines(off.lines, off.broken, off.dd.left), 'with the mode off again, the places to break are back, the dialog still open', off && { kids: off.kids, lines: words(off.lines) });
    await t.page.keyboard.press('Escape');
    await until(async () => !(await f.evaluate((s) => !!document.querySelector(s), BOX)) || null, 5000);
  } finally {
    if (f) await f.evaluate((cls) => document.body.classList.remove(cls), READER).catch(() => {});
    if (f) await f.evaluate((id) => { const st = document.getElementById(id); if (st) st.remove(); }, HOLD).catch(() => {});
    await theme(themeWas || 'Default Dark Modern').catch(() => {});
    if (id) await k.close(id);
    await k.putBack(was).catch(() => {});
    await sleep(500);
  }
}

module.exports = { run, readValue };
