// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The colour a change's text is drawn in on a request card and on a call's row, as the Claude Code panel's new look
 * draws it, for test/vscode/chat/run.js on the stand-in claude program (lib/t2-cards.js,
 * helper/stand-in-turns/claude-diff-code-fill.js; chat/media/claude-card-diff.css). Each piece of the text, a piece of
 * code, a number or a mark, is drawn from its own colour:
 *
 *   light theme      every piece at a lightness of at most .48
 *   dark theme       the code of a line added or removed at a lightness of at least .78 and a chroma of at most .15,
 *                    not in a whole file's text; on a request card every other piece of a line at a lightness of at
 *                    least .76 with the same chroma; a removed line's mark at .78 or more by its own rule
 *   high contrast    as it is
 *
 * Every piece's drawn colour is compared with the one the formula gives from that piece's own colour, worked out in the
 * page apart from the page's CSS (wanted): a channel off by two at most, an alpha by .01. Each check also asks that some
 * piece be one the formula changes, so that it does not pass on colours that were already in range. Read in Dark
 * Modern, Light Modern and High Contrast; the theme, the layout and the tabs are put back.
 *
 * The rest of a row's box is read too (readFill's `others`): its row of unchanged lines left out, its row in place of
 * removed lines and the words after a line it cut, in its lines (.diff-rows), are drawn as its lines' pieces are in a
 * light theme and in their own colours in a dark one; the buttons and words under its lines are drawn in their own
 * colours in every theme, as the panel's are outside its lines.
 */
const fs = require('fs');
const path = require('path');
const C = require('./t2-cards');
const { pointerAway } = require('./pointer-away');
const { laidOut } = require('./editor-room');

const MESSAGE = '[turn:claude-diff-code-fill] Rename the function and write the second file.';
const DARK = 'Default Dark Modern';
const LIGHT = 'Default Light Modern';
const HC = 'Default High Contrast';

/* In the page: each piece of text of the change in the open request card (`where` 'card') or of the row whose change
   has `has`, { kind, part, t, color, fill } with `kind` add, del or ctx, `part` n, sign or text, and each colour
   [r, g, b, a] (0..255, a 0..1); `want` the colour the panel's formula gives from the piece's own colour where the
   page is drawn, null for a piece the formula leaves as it is; in a dark theme `lift` the colour the formula for the
   code of a line added or removed would give it. `others`: each other piece of text the box shows, { what, inRows, t,
   color, fill, want, same }, `what` gap, removed, cut, foot or other, `inRows` whether it is in the box's lines, `same`
   whether its drawn colour is its own colour's very value. Null when no such change shows. */
function readFill({ where, has }) {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 1;
  const cx = cv.getContext('2d', { willReadFrequently: true });
  const rgba = (c) => { cx.clearRect(0, 0, 1, 1); cx.fillStyle = '#000'; cx.fillStyle = c; cx.fillRect(0, 0, 1, 1); const d = cx.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], Math.round(d[3] / 255 * 1000) / 1000]; };
  const probe = document.createElement('span');
  document.body.append(probe);
  const resolve = (f) => { probe.style.color = ''; probe.style.color = f; return probe.style.color ? rgba(getComputedStyle(probe).color) : null; };
  const box = where === 'card'
    ? [...document.querySelectorAll('#log .permission:not(.settled) .perm-diff')].find((d) => !d.hidden && d.getClientRects().length > 0)
    : [...document.querySelectorAll('#log .tool .tool-diff:not(.perm-diff)')].find((d) => !d.hidden && d.textContent.includes(has));
  const list = box && box.querySelector('.diff-rows');
  if (!list) { probe.remove(); return null; }
  const body = document.body.classList;
  const kind = body.contains('vscode-high-contrast') ? 'hc' : body.contains('vscode-light') ? 'light' : 'dark';
  const whole = list.classList.contains('whole-file');
  const chroma = 'calc(a * min(1, .15 / hypot(a, b))) calc(b * min(1, .15 / hypot(a, b)))';
  const pieces = [];
  for (const row of list.querySelectorAll('.diff-row')) {
    const k = row.classList.contains('d-add') ? 'add' : row.classList.contains('d-del') ? 'del' : row.classList.contains('d-ctx') ? 'ctx' : '';
    if (!k) continue;
    const walk = document.createTreeWalker(row, NodeFilter.SHOW_TEXT);
    for (let n = walk.nextNode(); n; n = walk.nextNode()) {
      if (!n.textContent.trim()) continue;
      const e = n.parentElement;
      const s = getComputedStyle(e);
      if (s.visibility === 'hidden') continue;
      const part = e.closest('.diff-n') ? 'n' : e.closest('.diff-sign') ? 'sign' : 'text';
      const own = s.color;
      let f = null;
      if (kind === 'light') f = `oklab(from ${own} min(l, .48) a b / alpha)`;
      else if (kind === 'dark') {
        if (part === 'text' && k !== 'ctx' && !whole) f = `oklab(from ${own} max(l, .78) ${chroma} / alpha)`;
        else if (part === 'sign' && k === 'del') f = `oklab(from ${own} max(l, .78) ${chroma} / alpha)`;
        else if (where === 'card') f = `oklab(from ${own} max(l, .76) ${chroma} / alpha)`;
      }
      const lift = kind === 'dark' ? resolve(`oklab(from ${own} max(l, .78) ${chroma} / alpha)`) : null;
      pieces.push({ kind: k, part, t: n.textContent.trim().slice(0, 30), color: rgba(own), fill: rgba(s.webkitTextFillColor), want: f ? resolve(f) : null, lift });
    }
  }
  const others = [];
  const all = document.createTreeWalker(box, NodeFilter.SHOW_TEXT);
  for (let n = all.nextNode(); n; n = all.nextNode()) {
    const e = n.parentElement;
    if (!n.textContent.trim() || !e || e.closest('.diff-row.d-add, .diff-row.d-del, .diff-row.d-ctx, .diff-rest, pre[data-copy]')) continue;
    const s = getComputedStyle(e);
    if (s.visibility === 'hidden' || !e.getClientRects().length) continue;
    const inRows = list.contains(e);
    const what = e.closest('.d-gap') ? 'gap' : e.closest('.d-removed') ? 'removed' : e.closest('.diff-cut') ? 'cut' : e.closest('.diff-foot') ? 'foot' : 'other';
    const want = kind === 'light' && inRows ? resolve(`oklab(from ${s.color} min(l, .48) a b / alpha)`) : null;
    others.push({ what, inRows, t: n.textContent.trim().slice(0, 30), color: rgba(s.color), fill: rgba(s.webkitTextFillColor), want, same: s.webkitTextFillColor === s.color });
  }
  probe.remove();
  return { kind, whole, theme: document.body.dataset.vscodeThemeId || '', painted: list.querySelectorAll('[class^="cc-code-"]').length, pieces, others };
}

/* Scrolls the log so that the row with `has` in its change is in the middle. */
function bringIn(has) {
  const diff = [...document.querySelectorAll('#log .tool .tool-diff:not(.perm-diff)')].find((d) => !d.hidden && d.textContent.includes(has));
  if (diff) diff.closest('.tool').scrollIntoView({ block: 'center' });
  return !!diff;
}

/* Whether colours `a` and `b` are the same within two of a channel and .01 of alpha. */
function same(a, b) {
  if (!a || !b) return false;
  return a.slice(0, 3).every((x, i) => Math.abs(x - b[i]) <= 2) && Math.abs(a[3] - b[3]) <= 0.01;
}

/* t: { page, call, check, shot, until, sleep, frameWith, folder, root } */
async function run(t) {
  const { page, call, check, shot, until, folder } = t;
  const { EDIT, WRITE, PALETTE, LONG, DONE } = C.turnOf('claude-diff-code-fill');
  C.putFiles(folder, { [EDIT.file]: EDIT.before, [PALETTE.file]: PALETTE.before, [LONG.file]: LONG.before });
  fs.rmSync(path.join(folder, WRITE.file), { force: true });
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (name) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', name);
  const kindOf = { [DARK]: 'dark', [LIGHT]: 'light', [HC]: 'hc' };
  await theme(DARK);
  const conv = await C.open(t, { channel: 'Stand-in code fill' });
  if (!conv) { await theme(themeWas === undefined ? null : themeWas).catch(() => {}); return; }
  const { f } = conv;
  /* Reads `where` (with `has` for a row) once the page is drawn in theme `name` and its code is in the colours of its
     kinds. */
  const readIn = async (name, where, has) => {
    await theme(name);
    if (where === 'row') await f.evaluate(bringIn, has);
    const read = () => f.evaluate(readFill, { where, has });
    return (await until(async () => { const v = await read(); return v && v.kind === kindOf[name] && v.painted > 0 ? v : null; }, 20000, 300)) || read();
  };
  /* The pieces of `v` the check names, each drawn as its formula gives it (or as its own colour where none applies),
     and some of them changed by it. */
  const judge = (tag, v, says) => {
    const pieces = v ? v.pieces : [];
    const off = pieces.filter((p) => !same(p.fill, p.want || p.color));
    const moved = pieces.filter((p) => p.want && !same(p.want, p.color));
    check(!!v && pieces.length > 0 && off.length === 0 && moved.length > 0, `${tag}: ${says}`,
      { kind: v && v.kind, whole: v && v.whole, off: off.slice(0, 6), moved: moved.slice(0, 4).map((p) => [p.kind, p.part, p.t, p.color, p.fill]) });
    return v;
  };
  /* That the pieces of `v` `which` picks keep their own colours in a dark theme, some of them pieces the formula for the
     code of a changed line would lift. */
  const keeps = (tag, v, which, says) => {
    const pieces = v ? v.pieces.filter(which) : [];
    const off = pieces.filter((p) => !same(p.fill, p.color));
    check(!!v && pieces.length > 0 && off.length === 0 && pieces.some((p) => p.lift && !same(p.lift, p.color)), `${tag}: ${says}`,
      { whole: v && v.whole, off: off.slice(0, 6), pieces: pieces.slice(0, 4).map((p) => [p.kind, p.part, p.t, p.color, p.lift]) });
  };
  try {
    await C.send(f, MESSAGE);
    const cardOf = (label, tool) => until(async () => { const r = await f.evaluate(C.readCards); return r.cards.find((c) => c.label === label && c.tool === tool) || null; }, 30000, 300);
    const e = await cardOf('Make this edit to', `${path.basename(EDIT.file)}?`);
    if (!check(!!e, 'the Edit of sample.js asks with its card', await f.evaluate(C.readCards))) return;

    // CF1. The Edit's card, its unchanged line between the changed ones, in the three themes.
    const d1 = judge('the card in Dark Modern', await readIn(DARK, 'card'),
      "the code of its added and removed lines drawn at a lightness of .78 or more, every other piece of a line, the unchanged one's code too, at .76 or more");
    check(!!d1 && d1.pieces.some((p) => p.kind === 'ctx' && p.part === 'text' && p.want && !same(p.want, p.color)), "the card's unchanged line is one the card's formula lifts", d1 && d1.pieces.filter((p) => p.kind === 'ctx'));
    await pointerAway(page, f, until);
    await shot('code-fill-01-card-dark', { features: ['claude-diff-code-fill'], part: C.EDITOR,
      expect: 'The card "Make this edit to sample.js?" in Dark Modern: "function total(items) {" on red and "function count(items) {" on green, the unchanged "return items.filter((x) => x.ok).length;" between them, then "}" on red and "} // count" on green. The keywords function and return a light blue and a light pink, the comment "// count" a pale green, all a little lighter than in the editor. Not: dark blue keywords or a dark green comment on the red and green lines.' });
    judge('the card in Light Modern', await readIn(LIGHT, 'card'), 'every piece of its lines drawn at a lightness of .48 or less');
    const h1 = await readIn(HC, 'card');
    check(!!h1 && h1.pieces.length > 0 && h1.pieces.every((p) => !p.want && same(p.fill, p.color)), 'the card in High Contrast: every piece drawn in its own colour', h1 && h1.pieces.filter((p) => !same(p.fill, p.color)).slice(0, 6));
    await theme(DARK);
    await C.tap(f, `#log .permission:not(.settled) button[data-decision="allowOnce"][data-request="${e.request}"]`);

    // CF2. The Write's card for a new file: on a card a whole file's lines are lifted too.
    const w = await cardOf('Allow write to', `${path.basename(WRITE.file)}?`);
    if (!check(!!w, 'the Write of fresh.js asks with its card', await f.evaluate(C.readCards))) return;
    const d2 = judge('the new file on the card in Dark Modern', await readIn(DARK, 'card'), 'every piece of its lines drawn at a lightness of .76 or more');
    check(!!d2 && d2.whole, 'the card draws the new file as a whole file', d2 && d2.whole);
    judge('the new file on the card in Light Modern', await readIn(LIGHT, 'card'), 'every piece drawn at a lightness of .48 or less');
    await theme(DARK);
    await C.tap(f, `#log .permission:not(.settled) button[data-decision="allowOnce"][data-request="${w.request}"]`);
    const ended = await until(async () => { const r = await f.evaluate(C.readCards); return r.status === 'idle' && r.log.includes(DONE) ? r : null; }, 30000, 300);
    check(!!ended && !ended.errors.length, 'the turn ends, and the page logs no error', ended && { errors: ended.errors });

    // CF3. The rows once both are allowed.
    const kept = EDIT.kept;
    const fresh = WRITE.after.split('\n')[0];
    const r1 = judge("the Edit's row in Dark Modern", await readIn(DARK, 'row', kept),
      'the code of its added and removed lines drawn at a lightness of .78 or more, its unchanged lines and numbers as they are');
    keeps("the Edit's row in Dark Modern", r1, (p) => p.kind === 'ctx' && p.part === 'text', 'the code of its unchanged lines keeps its own colours');
    const r2 = await readIn(DARK, 'row', fresh);
    check(!!r2 && r2.whole, 'the Write row draws the new file as a whole file', r2 && r2.whole);
    keeps('the Write row in Dark Modern', r2, (p) => p.part === 'text', "a whole file's code keeps its own colours");
    await f.evaluate(bringIn, kept);
    await pointerAway(page, f, until);
    await shot('code-fill-02-row-dark', { features: ['claude-diff-code-fill'], part: C.EDITOR,
      expect: 'In Dark Modern the row "Edit sample.js", open, its lines numbered: on its red and green lines the keyword function a light blue and the comment "// count" a pale green, and on its unchanged line "return items.filter((x) => x.ok).length;" the keyword return the editor\'s pink. Below it the row "Write fresh.js", its two numbered lines "// Second file." and "const WORD = "two";" in a darker green and blue than the Edit row\'s changed lines. Not: the Write row\'s comment as pale as "// count".' });
    judge("the Edit's row in Light Modern", await readIn(LIGHT, 'row', kept), 'every piece, its numbers and marks too, drawn at a lightness of .48 or less');
    judge('the Write row in Light Modern', await readIn(LIGHT, 'row', fresh), 'a whole file\'s pieces drawn at a lightness of .48 or less too');
    await f.evaluate(bringIn, kept);
    await pointerAway(page, f, until);
    await shot('code-fill-03-row-light', { features: ['claude-diff-code-fill'], part: C.EDITOR,
      expect: 'In Light Modern the rows "Edit sample.js" and "Write fresh.js", open: the comments "// count" and "// Second file." a dark green, return a dark purple, function and const blue, the line numbers a dark grey, every piece readable on the pale red and green fills. Not: a light green comment or a pale grey number.' });
    for (const [name, has] of [[HC, kept], [HC, fresh]]) {
      const v = await readIn(name, 'row', has);
      check(!!v && v.pieces.length > 0 && v.pieces.every((p) => same(p.fill, p.color)), `the row with "${has}" in High Contrast: every piece drawn in its own colour`, v && v.pieces.filter((p) => !same(p.fill, p.color)).slice(0, 6));
    }

    // CF4. The rest of a row's box: its row of unchanged lines left out, its row in place of removed lines and the
    // buttons under its lines (the palette's Edit), and the words of a line it cut with the button under it (the long
    // line's), in the three themes.
    const folded = 'self.extent_1';
    const cut = LONG.new;
    for (const [name, tag] of [[LIGHT, 'Light Modern'], [DARK, 'Dark Modern'], [HC, 'High Contrast']]) {
      const v = await readIn(name, 'row', folded);
      const o = v ? v.others : [];
      const has = (what) => o.some((p) => p.what === what);
      check(has('gap') && has('removed') && has('foot'), `the palette's row in ${tag} shows a row of unchanged lines left out, a row in place of removed lines and buttons under its lines`,
        o.map((p) => [p.what, p.inRows, p.t]));
      const outside = o.filter((p) => !p.inRows);
      check(outside.length > 0 && outside.every((p) => p.same), `${tag}: the buttons and words under the palette's lines drawn in their own colour`,
        outside.filter((p) => !p.same).map((p) => [p.what, p.t, p.color, p.fill]));
      const inside = o.filter((p) => p.inRows);
      if (name === LIGHT) {
        check(inside.length > 0 && inside.every((p) => same(p.fill, p.want)) && inside.some((p) => !p.same),
          `${tag}: the palette's rows of lines left out and in place of removed lines drawn at a lightness of .48 or less, as its lines`,
          inside.map((p) => [p.what, p.t, p.color, p.fill, p.want]));
      } else {
        check(inside.length > 0 && inside.every((p) => p.same), `${tag}: the palette's rows of lines left out and in place of removed lines drawn in their own colour`,
          inside.filter((p) => !p.same).map((p) => [p.what, p.t, p.color, p.fill]));
      }
      /* The page narrowed beside an empty group, so that the long line, cut by the program to a thousand characters,
         takes more than five rows of the row's box and is cut there; read once the layout under the page is done
         (lib/editor-room.js) and the box is drawn again at that width, the words of the cut in its lines and its
         buttons under them. */
      await laidOut(t, f, () => call('await vscode.commands.executeCommand("vscode.setEditorLayout", { orientation: 0, groups: [{ size: 0.45 }, { size: 0.55 }] }); return true;'));
      const cutRead = () => f.evaluate(readFill, { where: 'row', has: cut });
      const cutDone = (v) => !!v && v.kind === kindOf[name] && v.pieces.some((p) => /more characters/.test(p.t)) && v.others.some((p) => !p.inRows && p.what === 'foot');
      const l = (await until(async () => { const v = await cutRead(); return cutDone(v) ? v : null; }, 20000, 300)) || await cutRead();
      await call('await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;');
      const words = l ? l.pieces.filter((p) => /more characters/.test(p.t)) : [];
      const under = l ? l.others.filter((p) => !p.inRows) : [];
      check(words.length > 0 && under.some((p) => p.what === 'foot') && under.every((p) => p.same),
        `${tag}: the long line's row says what it cut, its buttons under it drawn in their own colour`, l && { words, under: under.map((p) => [p.what, p.t, p.same]) });
      if (name === LIGHT) check(words.length > 0 && words.every((p) => same(p.fill, p.want)), `${tag}: the words of the cut drawn at a lightness of .48 or less`, words);
      if (name === LIGHT) {
        await f.evaluate(bringIn, folded);
        await pointerAway(page, f, until);
        await shot('code-fill-04-box-light', { features: ['claude-diff-code-fill'], part: C.EDITOR,
          expect: 'In Light Modern the row "Edit palette.py", open: "def grow(self, size):" removed and "def grow(self, extent):" added, a row reading "N unchanged lines" between two hairlines, lines removed and a row "N more removed lines", lines added, and under them "N more lines" at the left and "Open diff" at the right. The words "unchanged lines" and "more removed lines" the dark grey of the line numbers. Not: those words a lighter grey than the numbers.' });
      }
    }
  } finally {
    await page.mouse.move(5, 5).catch(() => {});
    await call('await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;').catch(() => {});
    await theme(themeWas === undefined ? null : themeWas).catch(() => {});
    await conv.close();
  }
}

module.exports = { run, readFill, same };
