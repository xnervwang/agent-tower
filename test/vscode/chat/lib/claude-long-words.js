// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Where a Claude Code page's call rows break their lines' long words, as the Claude Code panel's new look breaks them,
 * for test/vscode/chat/run.js on the stand-in claude program (helper/stand-in-turns/claude-long-words.js;
 * chat/media/claude-line-cut.js and .css, the characters a row holds from chat/media/claude-diff-fold.js), the page
 * 393px and 346px wide in a dark theme, 346px in a light one, and 700px in the dark one, where the box draws its lines
 * at the editor's size and the characters a row holds are reckoned at it:
 *   LW1 each line added, or of a new file, has a <wbr>, which a screen reader skips, at each place the panel lets a word
 *       longer than a row break (after "(", ",", "/", before a member's "."), and its arrows and flags in an element
 *       that does not wrap, each on one row; the unchanged line above the Edit's has neither, nor do the arrows of the
 *       prose file's lines; the text of every line is all there;
 *   LW2 each line wraps onto the rows the panel's does where its text is as many columns wide (PANEL_ROWS, measured on
 *       the panel with the same lines), the page moved a few pixels where the machine's monospace font gives a line
 *       other columns at that width (claude-long-words-columns.js);
 *   LW3 copied, the line of arrows gives its text as it is.
 * The panel reckons the characters a row holds at CHAR_EM of the type size (chat/media/claude-diff-fold.js), as the
 * Claude Code panel's new look does, whatever the font: where it cuts a long line and where a long word may break come
 * from that, the rows the line wraps onto from the font. PANEL_ROWS were measured in a monospace font as wide as that
 * reckoning, as the Linux and macOS editor fonts are; Windows' Consolas is narrower, a box there holding columns the
 * panel does not reckon with, so where the code's font is not that wide the step draws it in Courier New (WIDE_FONT,
 * chat.editor.fontFamily), which is, and puts the setting back after. A box 700 pixels wide draws its lines at the
 * editor's size where that is over 12/13 of the chat's, as VS Code's own 14px is off a Mac; where the machine's is not
 * (a Mac's own 12px, where such a box draws at 12/13 of the chat's size and reckons its rows' characters at the small
 * size), the step sets the chat's code size (chat.editor.fontSize, the size the page takes as the editor's) to
 * WIDE_SIZE for that width, as a user who chose it, and puts it back.
 * The theme, the layout, the font, the code size and the clipboard are put back.
 */
const fs = require('fs');
const path = require('path');
const common = require('./t3-replies-common');
const { WORDS, BEFORE, DONE } = require('../helper/stand-in-turns/claude-long-words');
const LC = require('../../../../chat/media/claude-line-cut.js');
const DF = require('../../../../chat/media/claude-diff-fold.js');
const COL = require('./claude-long-words-columns');
const { widthTo } = require('./editor-room');

/* Each page width and theme, with the columns the panel's rows below were measured at for it (PANEL_ROWS). */
const WIDTHS = Object.freeze([[393, 'Default Dark Modern', 'dark', 41], [346, 'Default Dark Modern', 'dark', 34], [346, 'Default Light Modern', 'light', 34],
  [700, 'Default Dark Modern', 'dark', 68]]);
/* The rows the panel (Claude Code 2.1.347's new look) draws the lines of each row on, by the columns its new file's
   text is wide: the call, the arrows, the command (cut where the box is narrow), and the Edit's unchanged line, removed
   line and added line, whose text is a column narrower. Each row as its characters are, the indent that takes no room
   and the words after a cut left out. 44 and 37 columns are the panel's at a page 393 and 346 pixels wide, and a Claude
   Code page's there, which keeps no room for the rail beside its rows that narrow (chat/media/rail-peek.js RAIL_NARROW),
   so the step moves the page narrower to 41 and 34; 68 a page 700 pixels wide, at the editor's 14px. */
const PANEL_ROWS = Object.freeze({
  34: [
    ["const page = await fetch('https://", 'example.com/api/v2/items/list?', "page=1&size=20', options);"],
    ['$total = $order->customerAddress', '->postalCode', '->formatForTheShippingLabel(', '$style, $locale);'],
    ['exec ./bin/deploy --some-very-', 'long-flag-name=production ', '--region=us-west-2 '],
    ['See https://example.com/docs/shipping/postal-codes.html first.'],
    ['Use $order->customerAddress-', '>postalCode here.'],
    ['Use $order->customerAddress-', '>postalCode->format() from ', 'https://example.com/docs/labels', '.html here.'],
  ],
  37: [
    ["const page = await fetch('https://", 'example.com/api/v2/items/list?', "page=1&size=20', options);"],
    ['$total = $order->customerAddress', '->postalCode', '->formatForTheShippingLabel($style, ', '$locale);'],
    ['exec ./bin/deploy --some-very-long-', 'flag-name=production ', '--region=us-west-2 --dry-run '],
    ['See https://example.com/docs/shipping/postal-codes.html first.'],
    ['Use $order->customerAddress-', '>postalCode here.'],
    ['Use $order->customerAddress-', '>postalCode->format() from ', 'https://example.com/docs/labels', '.html here.'],
  ],
  41: [
    ["const page = await fetch('https://example", ".com/api/v2/items/list?page=1&size=20', ", 'options);'],
    ['$total = $order->customerAddress', '->postalCode', '->formatForTheShippingLabel($style, ', '$locale);'],
    ['exec ./bin/deploy --some-very-long-flag-', 'name=production --region=us-west-2 ', '--dry-run -v --config=./config/deploy/', 'production.settings.yaml --timeout=600'],
    ['See https://example.com/docs/shipping/postal-codes.html first.'],
    ['Use $order->customerAddress->postalCode ', 'here.'],
    ['Use $order->customerAddress->postalCode-', '>format() from https://example.com/', 'docs/labels.html here.'],
  ],
  44: [
    ["const page = await fetch('https://example", ".com/api/v2/items/list?page=1&size=20', ", 'options);'],
    ['$total = $order->customerAddress->postalCode', '->formatForTheShippingLabel($style, ', '$locale);'],
    ['exec ./bin/deploy --some-very-long-flag-', 'name=production --region=us-west-2 ', '--dry-run -v --config=./config/deploy/', 'production.settings.yaml --timeout=600'],
    ['See https://example.com/docs/shipping/postal-codes.html first.'],
    ['Use $order->customerAddress->postalCode ', 'here.'],
    ['Use $order->customerAddress->postalCode-', '>format() from ', 'https://example.com/docs/labels.html ', 'here.'],
  ],
  68: [
    ["const page = await fetch('https://example.com/api/v2/items/list?", "page=1&size=20', options);"],
    ['$total = $order->customerAddress->postalCode', '->formatForTheShippingLabel($style, $locale);'],
    ['exec ./bin/deploy --some-very-long-flag-name=production ', '--region=us-west-2 --dry-run -v ', '--config=./config/deploy/production.settings.yaml --timeout=600'],
    ['See https://example.com/docs/shipping/postal-codes.html first.'],
    ['Use $order->customerAddress->postalCode here.'],
    ['Use $order->customerAddress->postalCode->format() from ', 'https://example.com/docs/labels.html here.'],
  ],
});
/* The code's font where the machine's is not CHAR_EM of its size wide: Courier New, which is, and which every Windows has;
   how far from CHAR_EM a font may be and still be that wide. */
const WIDE_FONT = '"Courier New", monospace';
const EM_NEAR = 0.01;
/* The editor's size PANEL_ROWS[68] were measured at, in a box that draws its lines at it. */
const WIDE_SIZE = 14;
/* Whether a wide box would not draw its lines at an editor's size `editor` beside the chat's `chat`: that size no more
   than 12/13 of the chat's (chat.css, claude-diff-fold.js wordFont). */
const smallEditor = (editor, chat) => !(editor * 13 > chat * 12);
/* Words that only the row of each change holds: the three new files' and the Edit's, in the order of PANEL_ROWS. */
const ROWS = Object.freeze(["fetch('https://example.com/api", 'formatForTheShippingLabel', '--some-very-long-flag-name', '->format() from']);

/* In the page: the lines of the call row whose change has `has` in it: each line's kind, its text but the words after a
   cut, the places of its <wbr>s in it and whether a screen reader skips them all, its elements that do not wrap (their
   place, text and the rows they are on), the text of each of its rows on screen, its width, a column's and the size it
   is drawn at, and the box's width, with the page's font sizes. */
function readWords(has) {
  const r2 = (n) => Math.round(n * 100) / 100;
  const box = [...document.querySelectorAll('#log .tool .tool-diff.cc-row')].find((d) => !d.hidden && d.getClientRects().length > 0 && d.textContent.includes(has));
  if (!box) return null;
  const lines = [...box.querySelectorAll(':scope > .diff-rows > .diff-row > .diff-text')].map((el) => {
    const chars = [];
    const wbr = [];
    let hidden = true;
    const whole = [];
    let indent = 0;
    let at = 0;
    const walk = (n) => {
      for (const c of n.childNodes) {
        if (c.nodeType === 3) { for (let i = 0; i < c.nodeValue.length; i++) chars.push({ node: c, i, at: at + i, room: !n.closest('.diff-indent') }); at += c.nodeValue.length; continue; }
        if (c.nodeType !== 1 || c.classList.contains('diff-cut')) continue;
        if (c.tagName === 'WBR') { wbr.push(at); hidden = hidden && c.getAttribute('aria-hidden') === 'true'; continue; }
        const from = at;
        walk(c);
        if (c.classList.contains('diff-indent')) indent = at - from;
        if (c.classList.contains('diff-whole')) whole.push({ at: from, text: c.textContent, rows: new Set([...c.getClientRects()].filter((x) => x.width > 0).map((x) => Math.round(x.top))).size, wraps: getComputedStyle(c).whiteSpace });
      }
    };
    walk(el);
    const text = chars.map((c) => c.node.nodeValue[c.i]).join('');
    const rows = [];
    const rg = document.createRange();
    for (const c of chars) {
      if (!c.room) continue;
      rg.setStart(c.node, c.i);
      rg.setEnd(c.node, c.i + 1);
      const rs = [...rg.getClientRects()].filter((x) => x.width > 0);
      if (!rs.length) continue;
      const top = Math.round(rs[rs.length - 1].top);
      let row = rows.find((x) => Math.abs(x.top - top) < 3);
      if (!row) { row = { top, from: c.at, to: c.at }; rows.push(row); }
      row.from = Math.min(row.from, c.at);
      row.to = Math.max(row.to, c.at + 1);
    }
    rows.sort((a, b) => a.top - b.top);
    const probe = document.createElement('span');
    probe.style.cssText = 'display: inline-block; width: 10ch; padding: 0; border: 0; text-indent: 0';
    el.appendChild(probe);
    const ch = probe.getBoundingClientRect().width / 10;
    probe.remove();
    const row = el.parentElement;
    return {
      kind: row.classList.contains('d-add') ? '+' : row.classList.contains('d-del') ? '-' : ' ', text, indent, wbr, hidden, whole,
      rows: rows.map((r) => text.slice(r.from, r.to)), cutWords: [...el.querySelectorAll(':scope > .diff-cut-end')].map((e) => e.textContent),
      width: r2(el.getBoundingClientRect().width), ch: r2(ch), size: parseFloat(getComputedStyle(el).fontSize), wraps: getComputedStyle(el).whiteSpace, anywhere: getComputedStyle(el).overflowWrap,
    };
  });
  const s = getComputedStyle(document.body);
  return { lines, box: box.clientWidth, font: parseFloat(s.fontSize) || 13, editorFont: parseFloat(s.getPropertyValue('--vscode-editor-font-size')) || 0,
    mac: /Macintosh/.test(navigator.userAgent), theme: document.body.classList.contains('vscode-light') ? 'light' : 'dark' };
}

/* The first `n` characters of rows `rows`, on the same rows, the last of them shortened; all of them for n Infinity. */
function keptRows(rows, n) {
  if (!Number.isFinite(n)) return rows;
  const out = [];
  let left = n;
  for (const r of rows) {
    if (left <= 0) break;
    out.push(r.slice(0, left));
    left -= r.length;
  }
  return out;
}

/* Selects the text of the first line of the row whose change has `has` in it; what the selection reads. */
function selectLine(has) {
  const box = [...document.querySelectorAll('#log .tool .tool-diff.cc-row')].find((d) => !d.hidden && d.getClientRects().length > 0 && d.textContent.includes(has));
  const code = box && box.querySelector(':scope > .diff-rows > .diff-row > .diff-text');
  if (!code) return null;
  const r = document.createRange();
  r.selectNodeContents(code);
  const s = getSelection();
  s.removeAllRanges();
  s.addRange(r);
  return s.toString();
}

/* Scrolls the log so that the row with `has` in its change is at the top. */
function bringIn(has) {
  const diff = [...document.querySelectorAll('#log .tool .tool-diff')].find((d) => !d.hidden && d.textContent.includes(has));
  if (diff) diff.closest('.tool').scrollIntoView({ block: 'start' });
  return !!diff;
}

/* The <wbr>s and the arrows and flags kept whole that the panel gives line `l` ({ kind, text, indent }) of the lines
   `all` of its row, a row holding `longest` characters; `prose` for a line of a prose file, `edit` for a line of an
   edit's. */
function expectedOf(l, all, longest, { prose = false, edit = false } = {}) {
  if (l.kind === ' ' && edit) return { wbr: [], whole: [] };
  const shared = LC.sharedIndent(all.map((x) => ({ k: x.kind, t: x.text })));
  const joins = prose ? [] : LC.joinsOf(l.text, longest, l.text.trim() ? shared.length : 0);
  const wbr = [...new Set([...LC.breaksOf(l.text, longest), ...joins.filter((j) => j.before).map((j) => j.at)])]
    .filter((p) => p > l.indent && p < l.text.length).sort((a, b) => a - b);
  return { wbr, whole: joins.map((j) => [j.at, l.text.slice(j.at, j.end)]) };
}

/* t: { page, call, check, shot, until, folder, root } */
async function run(t) {
  const { page, call, check, shot, until, folder } = t;
  const notes = path.join(folder, WORDS.notes);
  fs.mkdirSync(path.dirname(notes), { recursive: true });
  fs.writeFileSync(notes, BEFORE);
  for (const rel of [WORDS.fetch, WORDS.order, WORDS.run]) fs.rmSync(path.join(folder, rel), { force: true });
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (name) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', name);
  const clipWas = await call('return await vscode.env.clipboard.readText();').catch(() => '');
  const fontWas = await call('return vscode.workspace.getConfiguration().inspect("chat.editor.fontFamily").globalValue;').catch(() => undefined);
  let fontSet = false;
  const sizeWas = await call('return vscode.workspace.getConfiguration().inspect("chat.editor.fontSize").globalValue;').catch(() => undefined);
  let sizeSet = false;
  await theme(WIDTHS[0][1]);
  const c = await common.open(t, 'long-words');
  if (!c) { await theme(themeWas === undefined ? null : themeWas).catch(() => {}); return; }
  try {
    /* The chat's group the share of the editor area that leaves its page `px` wide, an empty group beside it; laid out
       once the layout under the page is done (lib/editor-room.js). */
    const sizeTo = async (px) => {
      const sized = await widthTo(t, () => (c.f && !c.f.isDetached() ? c.f : c.again(5000)), px, { most: 0.8 });
      await c.again(5000);
      return sized.width;
    };

    await sizeTo(WIDTHS[0][0]);
    await c.send('[turn:claude-long-words]');
    const ended = await c.ended(DONE);
    check(!!ended, 'the turn ends with its reply', ended && ended.log.slice(-300));
    common.drewCleanly(check, ended, 'the rows with long words');

    /* The code's font as wide as the panel reckons, CHAR_EM of its size: the machine's, or else WIDE_FONT. */
    const emOf = async () => { const r = await c.f.evaluate(readWords, ROWS[0]).catch(() => null); const l = r && r.lines[0]; return l && l.size > 0 ? l.ch / l.size : 0; };
    let em = await until(async () => (await emOf()) || null, 20000, 200) || 0;
    const machineEm = em;
    if (Math.abs(em - DF.CHAR_EM) > EM_NEAR) {
      fontSet = true;
      await call('await vscode.workspace.getConfiguration().update("chat.editor.fontFamily", arg, vscode.ConfigurationTarget.Global); return true;', WIDE_FONT);
      em = await until(async () => { const v = await emOf(); return Math.abs(v - DF.CHAR_EM) <= EM_NEAR ? v : null; }, 20000, 200) || await emOf();
    }
    check(Math.abs(em - DF.CHAR_EM) <= EM_NEAR, `the code's monospace font is ${DF.CHAR_EM} of its size wide, as the panel reckons a row's characters${fontSet ? ` (${WIDE_FONT}, the machine's being ${Math.round(machineEm * 1000) / 1000})` : ''}`,
      { em, machine: machineEm, set: fontSet });

    /* What the page draws of the four rows once it has drawn them for their box's width, in theme `tag`: the command,
       longer than five rows of a narrow box, cut there and whole in a wide one; with the characters a row holds. */
    const settled = async (tag) => (await until(async () => {
      const rows = [];
      for (const has of ROWS) rows.push(await c.f.evaluate(readWords, has));
      if (rows.some((r) => !r || !r.lines.length || r.theme !== tag)) return null;
      const font = DF.lineFont(rows[0].editorFont, rows[0].font, rows[0].mac);
      const cut = WORDS.flags.length > LC.LONG * DF.perLine(rows[2].box, font);
      const words = DF.wordFont(rows[0].editorFont, rows[0].font, rows[0].mac, rows[0].box, false);
      return (rows[2].lines[0].cutWords.length > 0) === cut ? { rows, longest: DF.longestOf(rows[0].box, words), words } : null;
    }, 20000, 200));

    /* The narrowest and widest the rows' box has been since its lines were last known to be drawn for its width. The
       lines are drawn for some width in that range, because a box redraws for a new width only past DF.FOLLOW_STEP,
       as the panel's box does (claude-long-words-columns.js drawnFor). */
    let low = 0, high = 0;
    const boxIs = (b) => { [low, high] = COL.drawnFor([low, high], b, DF.FOLLOW_STEP); };
    const boxNow = async () => { const r = await c.f.evaluate(readWords, ROWS[0]).catch(() => null); return r ? r.box : 0; };
    /* After the page has moved a few pixels, or been sized from a width within FOLLOW_STEP of this one, the box's lines
       may still be drawn for another width. This widens the page from `at` until the box is more than FOLLOW_STEP wider
       than any width it has had since its lines were known to be drawn for it, then sizes the page back, so that the
       lines are drawn for about its width. The box's width is read off the box, because past 400px the page takes back
       the rail's room beside the rows and the box does not widen with the page (chat/media/rail-peek.js RAIL_NARROW).
       Each page and box width it moves to is added to `went`. Returns the page's width afterwards. */
    const surely = async (at, went) => {
      let box = await boxNow();
      boxIs(box);
      if (box > 0 && low === high && high === box) return at;
      let far = at;
      for (let i = 0; i < 4 && box > 0 && !(low === high && high === box); i++) {
        far = await sizeTo(far + high + DF.FOLLOW_STEP + 8 - box);
        box = await boxNow();
        boxIs(box);
        went.push({ page: far, box });
      }
      const back = await sizeTo(at);
      boxIs(await boxNow());
      await c.f.evaluate(bringIn, "fetch('https://example.com/api");
      return back;
    };
    for (const [px, name, tag, want] of WIDTHS) {
      await theme(name);
      /* The wide box draws its lines at the editor's size only where that is over 12/13 of the chat's; where the
         machine's is not, the chat's code size is set to the one the panel's rows were measured at. */
      if (px === 700 && !sizeSet) {
        const r = await c.f.evaluate(readWords, ROWS[0]).catch(() => null);
        if (r && smallEditor(r.editorFont, r.font)) {
          sizeSet = true;
          await call('await vscode.workspace.getConfiguration().update("chat.editor.fontSize", arg, vscode.ConfigurationTarget.Global); return true;', WIDE_SIZE);
          const sized = await until(async () => { const x = await c.f.evaluate(readWords, ROWS[0]).catch(() => null); return x && x.editorFont === WIDE_SIZE ? x : null; }, 20000, 200);
          check(!!sized, `${tag} at ${px}px: the chat's code size set to ${WIDE_SIZE}px, the machine's ${r.editorFont}px being no more than 12/13 of the chat's ${r.font}px`, sized && sized.editorFont);
        }
      }
      const got = await sizeTo(px);
      check(Math.abs(got - px) <= 2, `${tag}: the chat's page is about ${px} pixels wide`, got);
      await c.f.evaluate(bringIn, "fetch('https://example.com/api");
      const went = [];
      let page = await surely(got, went);
      let seen = await settled(tag);
      if (!check(!!seen, `${tag} at ${px}px: the rows are drawn for the width of their box`, { seen, went, low, high })) continue;
      boxIs(seen.rows[0].box);
      /* The columns a page of this width gives a line depend on the machine's monospace font: the page is moved a
         little at a time until the new file's line holds those the panel's rows were measured at and the Edit's added
         line one fewer, as the panel's (claude-long-words-columns.js nextWidth). */
      const tried = [];
      const toColumns = async () => {
        for (let i = 0; i < 12 && seen; i++) {
          const first = seen.rows[0].lines[0];
          const added = seen.rows[3].lines.find((l) => l.kind === '+') || first;
          const held = COL.columnsOf(first.width, first.ch);
          const edit = COL.columnsOf(added.width, added.ch);
          tried.push({ page, cols: held, edit, ch: first.ch });
          const next = COL.nextWidth(page, held, edit, want);
          if (next === page) break;
          page = await sizeTo(next);
          await c.f.evaluate(bringIn, "fetch('https://example.com/api");
          seen = await settled(tag);
          if (seen) boxIs(seen.rows[0].box);
        }
      };
      await toColumns();
      /* Those few-pixel moves can leave the lines drawn for the previous width. Then redraw them for this one (surely),
         read the rows again, and move to the columns once more in case coming back left the page a pixel off, which is
         too small a move to redraw them. */
      if (seen && !(low === high && high === seen.rows[0].box)) {
        page = await surely(page, went);
        seen = await settled(tag);
        if (seen) boxIs(seen.rows[0].box);
        await toColumns();
      }
      /* Drawn for a box within a few pixels of this one: for its width, or the one before the last nudge. */
      if (!check(!!seen && high - low <= 4 && seen.rows[0].box >= low && seen.rows[0].box <= high, `${tag} at ${px}px: the rows are drawn again for the width of their box`,
        { tried, went, box: seen && seen.rows[0].box, low, high })) continue;
      const { rows, longest, words } = seen;
      if (px === 700) {
        check(rows[0].box >= DF.WIDE && rows[0].editorFont * 13 > rows[0].font * 12 && words === rows[0].lines[0].size,
          `${tag} at ${px}px: the box is wide, its lines in the editor's size and their long words reckoned at it`, { box: rows[0].box, words, drawn: rows[0].lines[0].size, editor: rows[0].editorFont });
      }
      const [fetchRow, orderRow, runRow, notesRow] = rows;
      const lines = [fetchRow.lines[0], orderRow.lines[0], runRow.lines[0], ...notesRow.lines];
      check(lines.length === 6 && notesRow.lines.map((l) => l.kind).join('') === ' -+',
        `${tag} at ${px}px: the three new files' lines and the Edit's unchanged, removed and added line`, lines.map((l) => [l.kind, l.text]));
      const cols = COL.columnsOf(fetchRow.lines[0].width, fetchRow.lines[0].ch);
      const editCols = COL.columnsOf(notesRow.lines[2].width, notesRow.lines[2].ch);
      check(cols === want && editCols === want - 1, `${tag} at ${px}px: the new file's line holds the ${want} columns the panel's rows were measured at and the Edit's ${want - 1} (${tried.map((t) => `${t.page}px: ${t.cols}/${t.edit} of ${t.ch}px`).join(', ')})`, tried);

      // LW1. Each line's <wbr>s and kept arrows where the panel puts them, for the characters a row of its box holds.
      const texts = [WORDS.call, WORDS.arrows, null, WORDS.see, WORDS.old, WORDS.new];
      const of = [fetchRow, orderRow, runRow, notesRow, notesRow, notesRow];
      lines.forEach((l, i) => {
        const what = `${tag} at ${px}px, line ${i + 1}`;
        if (texts[i]) check(l.text === texts[i], `${what}: its whole text is there`, { text: l.text, whole: texts[i] });
        else check(WORDS.flags.startsWith(l.text) && (l.text === WORDS.flags) === !l.cutWords.length, `${what}: its text, or the first part of it with the words after a cut`, { text: l.text, cut: l.cutWords });
        const want = expectedOf(l, of[i].lines, longest, { prose: i >= 3, edit: i >= 3 });
        check(l.wbr.join() === want.wbr.join() && l.hidden, `${what}: a <wbr>, which a screen reader skips, at each place a word longer than ${longest} characters may break`, { got: l.wbr, want: want.wbr, hidden: l.hidden });
        check(JSON.stringify(l.whole.map((w) => [w.at, w.text])) === JSON.stringify(want.whole), `${what}: its arrows and flags kept whole`, { got: l.whole, want: want.whole });
        check(l.whole.every((w) => w.rows === 1 && w.wraps === 'pre'), `${what}: each on one row, in an element that does not wrap`, l.whole);
        check(l.anywhere === 'anywhere' && (l.wraps === (i === 3 ? 'pre' : 'pre-wrap')), `${what}: the line's text still breaks anywhere where nothing else lets it`, { wraps: l.wraps, anywhere: l.anywhere });
      });
      check(lines[1].whole.length === 3 && lines[4].whole.length + lines[5].whole.length === 0 && lines[3].wbr.length === 0,
        `${tag} at ${px}px: the arrows kept in the PHP line, none in the prose file's, no break added to the unchanged line`, lines.map((l) => l.whole.length));

      // LW2. The rows the panel draws them on at as many columns.
      const panel = PANEL_ROWS[cols];
      if (check(!!panel, `${tag} at ${px}px: the panel's rows were measured at ${cols} columns`, { cols, measured: Object.keys(PANEL_ROWS),
        want, tried, width: fetchRow.lines[0].width, ch: fetchRow.lines[0].ch, size: fetchRow.lines[0].size, box: fetchRow.box, rows: lines.map((l) => l.rows) })) {
        lines.forEach((l, i) => {
          /* A cut line is compared as far as both keep it: where the cut falls comes from the box's width, which a page
             holding these columns may have a few pixels more or less of than the panel's had (the cut is checked
             against the box below). */
          const both = l.cutWords.length ? Math.min(l.rows.join('').length, panel[i].join('').length) : Infinity;
          const got = keptRows(l.rows, both), theirs = keptRows(panel[i], both);
          check(JSON.stringify(got) === JSON.stringify(theirs), `${tag} at ${px}px, line ${i + 1}: on the rows the panel's is on${l.cutWords.length ? ', as far as both keep the line' : ''}`,
            { got: l.rows, panel: panel[i], kept: Number.isFinite(both) ? both : null });
        });
      }
      /* The command cut where the panel cuts it for a box of this width: for one within FOLLOW_STEP of it, as the box is
         drawn again only once its width has moved further than that (claude-diff-fold.js). */
      if (runRow.lines[0].cutWords.length) {
        const font = DF.lineFont(runRow.editorFont, runRow.font, runRow.mac);
        const cuts = new Map();
        for (let w = runRow.box - DF.FOLLOW_STEP; w <= runRow.box + DF.FOLLOW_STEP; w++) {
          const kept = LC.cut([{ k: '+', t: WORDS.flags }], { per: DF.perLine(w, font) }).rows[0].t;
          if (!cuts.has(kept.length)) cuts.set(kept.length, w);
        }
        check(cuts.has(runRow.lines[0].text.length), `${tag} at ${px}px: the command is cut where the panel cuts it for a box within ${DF.FOLLOW_STEP}px of this ${runRow.box}px one`,
          { kept: runRow.lines[0].text.length, words: runRow.lines[0].cutWords, cuts: [...cuts] });
      }

      await c.f.evaluate(bringIn, "fetch('https://example.com/api");
      await c.f.locator('#log').hover({ position: { x: 4, y: 4 } }).catch(() => {});
      if (px === 393) {
        await shot('claude-long-words-01-dark-393', { features: ['claude-long-words'], part: common.EDITOR,
          expect: 'A Claude Code conversation in a dark theme, its page about 393 pixels wide. At the top, the line of the Write of fetch.js (its name may be under the message above it): "const page = await fetch(\'https://example" on its first row and ".com/api/v2/items/list?page=1&size=20\', " on the next, two characters in. "Write order.php": "$total = $order->customerAddress", then rows starting "->postalCode" and "->formatForTheShippingLabel($style, ", each arrow whole at the start of its row. "Write run.sh": four rows ending "--some-very-long-flag-", "--region=us-west-2 ", "--config=./config/deploy/". Not: a row ending in "-" with ">" starting the next, a word such as "api/v" split from its "2", or the call\'s first row ending at "await " with "fetch(" moved down.' });
      } else if (px === 700) {
        await shot('claude-long-words-04-dark-700', { features: ['claude-long-words'], part: common.EDITOR,
          expect: 'The same conversation in a dark theme, its page about 700 pixels wide, the code in the larger editor size. At the top, the line of the Write of fetch.js on two rows, the first ending "items/list?". "Write order.php": "$total = $order->customerAddress->postalCode" and under it "->formatForTheShippingLabel($style, $locale);", the arrow starting the row. "Write run.sh" on three rows, the last "--config=./config/deploy/production.settings.yaml --timeout=600", nothing cut. Not: a row ending in "-" with ">" starting the next.' });
      } else if (tag === 'dark') {
        await shot('claude-long-words-02-dark-346', { features: ['claude-long-words'], part: common.EDITOR,
          expect: 'The same conversation, its page about 346 pixels wide. "Write fetch.js": rows "const page = await fetch(\'https://", "example.com/api/v2/items/list?", "page=1&size=20\', options);". "Write order.php": rows "$total = $order->customerAddress", "->postalCode", "->formatForTheShippingLabel(", "$style, $locale);". "Write run.sh": three rows, the last "--region=us-west-2", then "… N more characters", and under the lines Show more. "Edit NOTES.md": the removed and added lines break between "-" and ">" (a prose file), the added line\'s address on rows "https://example.com/docs/labels" and ".html here.". Not: "$styl" split from its "e", or "--" at the end of a row with "region" starting the next.' });
      } else {
        await shot('claude-long-words-03-light-346', { features: ['claude-long-words'], part: common.EDITOR,
          expect: 'The same conversation in a light theme, its page about 346 pixels wide, its rows breaking where they do in the dark theme: "->postalCode" and "->formatForTheShippingLabel(" each starting a row of "Write order.php", the address in "Write fetch.js" breaking after "https://" and after "list?". Not: an arrow split over two rows in a row other than "Edit NOTES.md".' });
      }
    }

    // LW3. Copied, the line of arrows gives its text as it is: the <wbr>s and the elements that keep arrows add nothing.
    const key = process.platform === 'darwin' ? 'Meta+C' : 'Control+C';
    await call('await vscode.env.clipboard.writeText(arg); return true;', 'nothing copied yet');
    await c.f.getByText(DONE, { exact: true }).last().click();
    const sel = await c.f.evaluate(selectLine, 'formatForTheShippingLabel');
    await page.keyboard.press(key);
    const copied = await until(async () => { const v = await call('return await vscode.env.clipboard.readText();'); return v !== 'nothing copied yet' ? v : null; }, 10000, 100);
    await c.f.evaluate(() => getSelection().removeAllRanges());
    check(copied === WORDS.arrows, 'the line of arrows copied: its text as it is', { sel, copied });
  } finally {
    await theme(themeWas === undefined ? null : themeWas).catch(() => {});
    if (fontSet) await call('await vscode.workspace.getConfiguration().update("chat.editor.fontFamily", arg, vscode.ConfigurationTarget.Global); return true;', fontWas === undefined ? null : fontWas).catch(() => {});
    if (sizeSet) await call('await vscode.workspace.getConfiguration().update("chat.editor.fontSize", arg, vscode.ConfigurationTarget.Global); return true;', sizeWas === undefined ? null : sizeWas).catch(() => {});
    await call('await vscode.env.clipboard.writeText(arg); return true;', clipWas || '').catch(() => {});
    await call('await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;').catch(() => {});
    await c.close();
  }
}

module.exports = { run, readWords, expectedOf, keptRows, smallEditor, PANEL_ROWS, WIDE_SIZE };
