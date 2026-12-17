// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The dot before the title of a card folded to it on a Claude Code page, as the Claude Code panel's new look draws it,
 * for test/vscode/chat/run.js on the stand-in claude program (lib/t2-cards.js, helper/stand-in-turns/claude-folded-dot.js).
 *
 * The turn asks to Write a file with a short name, then one with a name wider than the card, then asks a question.
 * The first card, open, has no dot. Folded with its fold button it is its title alone: one line, 4px under the card's
 * top padding, the words 14px in from the title's left edge, its padding there, where a second line would start too,
 * after a round dot 6px across in that padding whose top is 1px plus half a line under the title's top, the card's
 * fold button where it is on any folded card. The fold button's arrow is the panel's caret, 16px square in two strokes
 * 1.25px wide in the button's colour, down while open and up once folded. The dot is in the panel's blue held
 * to a lightness of .7 and a chroma of .16 in Dark 2026 and Default High Contrast, to a lightness of .55 in Light 2026
 * and Default High Contrast Light. Unfolded, the dot goes; the write is allowed. The second card folded keeps its title
 * on one line, cut with an ellipsis, its file's name running on in that line; it is declined. The question's card folded
 * to its headers has the dot first in that row, 6px across and 8px before the first header, which is 2px further on.
 * The question is answered and the turn ends. Colours are compared with what the page's own names for them and the
 * panel's formulas resolve to there, lengths within half a pixel. The theme is put back as it was.
 */
const C = require('./t2-cards');

const MESSAGE = '[turn:claude-folded-dot] Write the rate files.';
const THEMES = [['Dark 2026', 'dark'], ['Light 2026', 'light'], ['Default High Contrast', 'high-contrast'], ['Default High Contrast Light', 'high-contrast-light']];
const NEAR = 0.5;
const near = (a, b) => typeof a === 'number' && typeof b === 'number' && Math.abs(a - b) <= NEAR;

/* The page's theme, what the mark and the panel's two formulas resolve to there, and the open request card's title
   and its dot ({ card, title, dot, label, name, fold }) or the docked question card's row of headers and its dot
   ({ head, tab, dot }), each null while there is none. */
function readDot() {
  const r2 = (n) => Math.round(n * 100) / 100;
  const box = (e) => { if (!e) return null; const b = e.getBoundingClientRect(); return { left: r2(b.left), right: r2(b.right), top: r2(b.top), bottom: r2(b.bottom), width: r2(b.width), height: r2(b.height) }; };
  const colour = (value) => { const p = document.createElement('span'); p.style.color = value; document.body.append(p); const c = getComputedStyle(p).color; p.remove(); return c; };
  const dotOf = (e) => { const s = getComputedStyle(e, '::before'); return { content: s.content, float: s.cssFloat, display: s.display, width: parseFloat(s.width), height: parseFloat(s.height),
    top: parseFloat(s.marginTop), right: parseFloat(s.marginRight), radius: s.borderTopLeftRadius, fill: s.backgroundColor, grow: s.flexGrow, shrink: s.flexShrink }; };
  /* The line of title `t` as CSS lays it out: each inline box in it is its font's glyph box with half the leading above
     and half below, and the line runs from the highest of them to the lowest. It is the line height when the fonts in
     it share their vertical metrics; a name in the editor's font whose glyphs sit lower than the text's makes it taller
     (Consolas after Segoe UI on Windows). { height, rows: the most rows any of the boxes takes } An element with no box
     of its own gives a rectangle for each run of its text, several on one row when <wbr>s break up a name or a child
     in another font sits in it, their tops a pixel or two apart: a rectangle starts another row only when its top is
     more than half a line under the one before. */
  const lineOf = (t) => {
    let top = Infinity, bottom = -Infinity, rows = 0;
    for (const e of t.querySelectorAll('*')) {
      const s = getComputedStyle(e);
      if (s.display !== 'inline' || s.position === 'absolute' || s.position === 'fixed') continue;
      const rects = [...e.getClientRects()].filter((r) => r.height > 0);
      if (!rects.length) continue;
      const lh = parseFloat(s.lineHeight);
      const tops = rects.map((r) => r.top).sort((a, b) => a - b);
      rows = Math.max(rows, 1 + tops.filter((y, i) => i > 0 && y - tops[i - 1] > lh / 2).length);
      const lead = (parseFloat(s.lineHeight) - rects[0].height) / 2;
      top = Math.min(top, rects[0].top - lead);
      bottom = Math.max(bottom, rects[0].bottom + lead);
    }
    return { height: rows ? r2(bottom - top) : 0, rows };
  };
  /* The fold button's arrow, its ::before: its size, the shape its mask draws (the path of its SVG, decoded), its fill
     and the button's own colour, which the fill takes. */
  const caretOf = (btn) => {
    const s = getComputedStyle(btn, '::before');
    const url = s.maskImage && s.maskImage !== 'none' ? s.maskImage : s.webkitMaskImage || '';
    const d = /d='([^']*)'/.exec(decodeURIComponent(url)) || [];
    const w = /stroke-width='([^']*)'/.exec(decodeURIComponent(url)) || [];
    return { width: parseFloat(s.width), height: parseFloat(s.height), path: d[1] || '', stroke: w[1] || '', font: s.fontFamily, fill: s.backgroundColor, ink: getComputedStyle(btn).color };
  };
  const b = document.body.classList;
  const out = { theme: b.contains('vscode-high-contrast-light') ? 'high-contrast-light' : b.contains('vscode-high-contrast') ? 'high-contrast' : b.contains('vscode-light') ? 'light' : 'dark',
    mark: colour('var(--cc-waiting-mark)'), darkMark: colour('oklch(from #3b82f6 .7 .16 h)'), lightMark: colour('oklab(from #3b82f6 .55 a b)'), request: null, question: null };
  const card = [...document.querySelectorAll('#log .permission:not(.settled)')].find((c) => c.getClientRects().length);
  if (card) {
    const t = card.querySelector('.perm-title');
    const ts = getComputedStyle(t);
    const name = t.querySelector('.tool-name');
    const fold = card.querySelector('.perm-fold');
    out.request = { folded: card.classList.contains('folded'), words: t.textContent.replace(/\s+/g, ' ').trim(), id: (card.querySelector('button[data-decision="allowOnce"]') || {}).dataset?.request || '',
      card: box(card), border: parseFloat(getComputedStyle(card).borderTopWidth), padTop: parseFloat(getComputedStyle(card).paddingTop),
      title: { ...box(t), padTop: parseFloat(ts.paddingTop), padBottom: parseFloat(ts.paddingBottom), padLeft: parseFloat(ts.paddingLeft), lineHeight: parseFloat(ts.lineHeight),
        whiteSpace: ts.whiteSpace, textOverflow: ts.textOverflow, overflow: ts.overflowX, cut: t.scrollWidth > t.clientWidth + 1, position: ts.position, line: lineOf(t) },
      dot: dotOf(t), label: box(t.querySelector('.perm-label')), labelWords: (t.querySelector('.perm-label') || {}).textContent || '',
      name: name ? { words: name.textContent, display: getComputedStyle(name).display, whiteSpace: getComputedStyle(name).whiteSpace } : null,
      fold: fold ? { ...box(fold), font: parseFloat(getComputedStyle(fold).fontSize), caret: caretOf(fold) } : null };
  }
  const q = document.querySelector('.question.cc-ask.docked');
  if (q) {
    const head = q.querySelector('.q-card-head');
    const hs = getComputedStyle(head);
    out.question = { folded: q.classList.contains('q-folded'), head: { ...box(head), display: hs.display, align: hs.alignItems, gap: parseFloat(hs.columnGap) },
      tab: box(q.querySelector('.q-tab')), tabWords: (q.querySelector('.q-tab') || {}).textContent || '', dot: dotOf(head) };
  }
  return out;
}

/* t: { page, call, check, shot, until, sleep, frameWith, folder, root } */
async function run(t) {
  const { call, check, shot, until, folder } = t;
  const { DOT } = C.turnOf('claude-folded-dot');
  const themeWas = await call('return vscode.workspace.getConfiguration("workbench").inspect("colorTheme").globalValue;');
  const setTheme = (id) => call('await vscode.workspace.getConfiguration("workbench").update("colorTheme", arg === null ? undefined : arg, vscode.ConfigurationTarget.Global); return true;',
    id === undefined ? null : id);
  const conv = await C.open(t, { channel: 'Stand-in folded dot' });
  if (!conv) return;
  const { f } = conv;
  const read = () => f.evaluate(readDot);
  const onTheme = (tag, test) => until(async () => { const x = await read(); return x.theme === tag && test(x) ? x : null; }, 20000, 200);
  /* The mark this theme's page draws in: the panel's lighter blue in a dark theme, its darker blue in a light one. */
  const markOf = (x) => (x.theme === 'light' || x.theme === 'high-contrast-light' ? x.lightMark : x.darkMark);
  /* A folded request's title drawn as the panel's: one line 4px under the card's top padding, with nothing under it,
     the line as high as CSS lays out the words and the name in it (readDot lineOf: the line height where their fonts'
     metrics agree, as on Linux); the dot 6px across, round, floated before the words, its top 1px plus half a line under
     the title's top, the words 14px in; the title not positioned and the fold button 8px in from the card's right edge
     and level with the title. */
  const foldedTitle = (r) => !!r && r.folded && r.title.padTop === 4 && r.title.padBottom === 0 && r.title.padLeft === 14 && r.title.whiteSpace === 'nowrap'
    && r.title.textOverflow === 'ellipsis' && r.title.overflow === 'hidden' && r.title.position === 'static'
    && r.title.line.rows === 1 && r.title.line.height >= r.title.lineHeight - NEAR && r.title.line.height < 1.5 * r.title.lineHeight
    && near(r.title.height, 4 + r.title.line.height)
    && near(r.card.height, 2 * r.border + 2 * r.padTop + 4 + r.title.line.height + 4)
    && r.dot.content === '""' && r.dot.float === 'left' && near(r.dot.width, 6) && near(r.dot.height, 6) && r.dot.radius === '50%' && near(r.dot.right, 8)
    && near(r.title.padTop + r.dot.top, 1 + r.title.lineHeight / 2) && !!r.label && near(r.label.left - r.title.left, 14)
    && !!r.fold && near(r.card.right - r.border - 8, r.fold.right) && near(r.fold.top, r.card.top + r.border + 0.75 * r.fold.font - 3.25);
  let changedTheme = false;
  try {
    await C.send(f, MESSAGE);

    // FD1. The short Write's card, open: no dot, its title as an open card's.
    const first = await until(async () => { const x = await read(); return x.request && x.request.words.includes('new_rates.py') ? x : null; }, 30000, 200) || await read();
    const r1 = first.request;
    if (!check(!!r1 && !r1.folded, 'the Write of new_rates.py asks with its card, open', first)) return;
    /* The space between the question and the name is drawn by the page's style, not part of the words. */
    check(r1.labelWords === 'Allow write to' && !!r1.name && r1.name.words === 'new_rates.py?' && r1.dot.content === 'none' && r1.title.padTop === 0 && r1.title.whiteSpace !== 'nowrap',
      'open, its title "Allow write to new_rates.py?" has no dot and keeps the open card\'s spacing', r1);
    /* The fold button's arrow is the panel's caret, not the icon font's chevron: 16px square, two strokes 1.25px wide,
       pointing down while the card is open, in the button's colour. */
    /* The panel's caret, its path written either way: relative, or as claude-panel-icons.css writes it. */
    const SAME = { 'M4 6l4 4 4-4': 'M4 6L8 10L12 6', 'M4 10l4-4 4 4': 'M4 10L8 6L12 10' };
    const caretIs = (c, path) => !!c && near(c.width, 16) && near(c.height, 16) && (c.path === path || c.path === SAME[path]) && c.stroke === '1.25' && c.fill === c.ink;
    check(!!r1.fold && caretIs(r1.fold.caret, 'M4 6l4 4 4-4'), 'open, the fold button draws the panel\'s caret 16px square, two strokes 1.25px wide pointing down, in the button\'s colour', r1.fold);

    // FD2. Folded with its fold button: the title alone with the dot before it, in each theme's colour.
    await C.tap(f, '#log .permission:not(.settled) .perm-fold');
    for (const [themeName, tag] of THEMES) {
      changedTheme = true;
      await setTheme(themeName);
      const x = await onTheme(tag, (v) => !!v.request && v.request.folded) || await read();
      const r = x.request;
      check(!!r && !!r.fold && caretIs(r.fold.caret, 'M4 10l4-4 4 4'), `${themeName}: folded, the fold button's caret points up, 16px square, two strokes 1.25px wide in the button's colour`, r && r.fold);
      check(foldedTitle(r), `${themeName}: folded, the card is its title alone, one line 4px under the card's top padding, a round dot 6px across before the words, its top 1px plus half a line under the title's top, the words 14px in, the fold button where it is`, r);
      check(!!r && r.dot.fill === x.mark && x.mark === markOf(x) && (tag.includes('light') ? x.mark !== x.darkMark : x.mark !== x.lightMark),
        `${themeName}: the dot is the panel's blue at a lightness of ${tag.includes('light') ? '.55' : '.7 and a chroma of .16'}`, x && { fill: r && r.dot.fill, mark: x.mark, dark: x.darkMark, light: x.lightMark });
      const look = { features: ['claude-folded-dot'], part: C.EDITOR };
      const tail = 'Not: a second blue dot on the card, the dot above or below the middle of the words, the words starting at the card\'s left padding with no room for the dot, anything of the card under its title, a fold arrow thinner and fainter than two clear rounded strokes.';
      if (tag === 'dark') {
        await shot('claude-folded-dot-01-dark', { ...look,
          expect: `A Claude Code chat tab in Dark 2026. Right above the message box the request card folded to one row "Allow write to new_rates.py?", the file's name in the code font, with a small bright blue round dot at its left, level with the middle of the words and a little apart from them, and the fold arrow at the right end of the row pointing up. ${tail}` });
      } else if (tag === 'light') {
        await shot('claude-folded-dot-02-light', { ...look,
          expect: `The same tab in Light 2026: the folded card "Allow write to new_rates.py?" with a small mid blue round dot at its left, darker than the dark theme's, level with the middle of the dark words. ${tail}` });
      } else if (tag === 'high-contrast') {
        await shot('claude-folded-dot-03-high-contrast', { ...look,
          expect: `The same tab in the black high contrast theme: the folded card, framed in the theme's border colour, "Allow write to new_rates.py?" in white with a small bright blue round dot at its left, level with the middle of the words. ${tail}` });
      } else {
        await shot('claude-folded-dot-04-high-contrast-light', { ...look,
          expect: `The same tab in the white high contrast theme: the folded card, framed in the theme's border colour, "Allow write to new_rates.py?" in near black with a small mid blue round dot at its left, level with the middle of the words. ${tail}` });
      }
    }
    if (changedTheme) {
      await setTheme(themeWas);
      changedTheme = false;
    }

    // FD3. Unfolded the dot goes; the write is allowed and the long name's card comes.
    await C.tap(f, '#log .permission:not(.settled) .perm-fold');
    const opened = await until(async () => { const x = await read(); return x.request && !x.request.folded ? x : null; }, 10000, 100) || await read();
    check(!!opened.request && opened.request.dot.content === 'none', 'unfolded again, its title has no dot', opened.request);
    await C.tap(f, `#log .permission:not(.settled) button[data-decision="allowOnce"][data-request="${r1.id}"]`);
    const second = await until(async () => { const x = await read(); return x.request && x.request.id !== r1.id && x.request.words.includes('every_currency') ? x : null; }, 30000, 200) || await read();
    check(C.fileText(folder, DOT.short) === DOT.content, 'allowed, the short file is written', C.fileText(folder, DOT.short));
    if (!check(!!second.request && !second.request.folded, 'then the Write of the long name asks with its card, open', second)) return;
    const r2 = second.request;

    // FD4. The long name's card folded: one line, cut with an ellipsis where it ends, the name running on in it.
    await C.tap(f, '#log .permission:not(.settled) .perm-fold');
    const long = await until(async () => { const x = await read(); return x.request && x.request.folded ? x : null; }, 10000, 100) || await read();
    const rl = long.request;
    check(foldedTitle(rl) && rl.title.cut && !!rl.name && rl.name.display === 'inline' && rl.name.whiteSpace === 'nowrap' && rl.dot.fill === markOf(long),
      'folded, the long name\'s title stays one line with the dot before it, cut off where the card ends, the file\'s name running on in the line', rl);
    await shot('claude-folded-dot-05-long-title', { features: ['claude-folded-dot'], part: C.EDITOR,
      expect: 'A Claude Code chat tab in Dark 2026. The request card folded to one row: a small bright blue dot, then "Allow write to rates_for_the_second_quarter_of_the_" and more of the name in one line, the name in the code font running on after "Allow write to" and cut off with an ellipsis just before the fold arrow at the right. Not: the title on two lines, "Allow write to …" with the name left out, the dot above the words, the card taller than one row of words.' });
    await C.tap(f, '#log .permission:not(.settled) .perm-fold');
    await until(async () => { const x = await read(); return x.request && !x.request.folded ? x : null; }, 10000, 100);
    await C.tap(f, `#log .permission:not(.settled) button[data-decision="deny"][data-request="${r2.id}"]`);

    // FD5. The question's card folded to its headers: the dot first in that row, 8px before them and 2px further on.
    const asked = await until(async () => { const x = await read(); return x.question && !x.request ? x : null; }, 30000, 200) || await read();
    check(C.fileText(folder, DOT.long) === null, 'declined, the long file is not written', C.fileText(folder, DOT.long));
    if (!check(!!asked.question && !asked.question.folded && asked.question.dot.content === 'none', 'the question comes as a card above the message box, open, with no dot', asked)) return;
    await C.tap(f, '.question.cc-ask.docked .q-card-fold');
    const qf = await until(async () => { const x = await read(); return x.question && x.question.folded ? x : null; }, 10000, 100) || await read();
    const q = qf.question;
    check(!!q && q.folded && q.head.display === 'flex' && q.head.align === 'center' && q.dot.content === '""' && near(q.dot.width, 6) && near(q.dot.height, 6) && q.dot.radius === '50%'
      && q.dot.grow === '0' && q.dot.shrink === '0' && near(q.dot.right, 8) && !!q.tab && near(q.tab.left - q.head.left, 6 + 8 + q.head.gap) && q.tabWords.includes(DOT.question.header),
      'folded, the question\'s card keeps its row of headers with a round dot 6px across first in it, 8px before the gap to "Rates", centred on the row', q);
    check(!!q && q.dot.fill === qf.mark && qf.mark === markOf(qf), 'that dot is the panel\'s blue of the theme, as the request\'s', q && { fill: q.dot.fill, mark: qf.mark });
    await shot('claude-folded-dot-06-question', { features: ['claude-folded-dot'], part: C.EDITOR,
      expect: 'A Claude Code chat tab in Dark 2026. Right above the message box the question\'s card folded to one row: a small bright blue round dot at its left, then the header "Rates", with "Waiting for your answer…" in grey and the fold arrow at the right end of the row. Not: the question or its answers under the row, the dot above or below "Rates", no dot.' });
    await C.tap(f, '.question.cc-ask.docked .q-card-fold');
    const qo = await until(async () => { const x = await read(); return x.question && !x.question.folded ? x : null; }, 10000, 100) || await read();
    check(!!qo.question && qo.question.dot.content === 'none', 'unfolded, the question\'s card has no dot', qo.question);

    // FD6. Answered: the turn ends with its reply and the page logs no error.
    await f.locator('.question.cc-ask.docked .q-field:not([hidden]) label.q-option', { hasText: DOT.question.options[0].label }).first().click();
    await C.tap(f, '.question.cc-ask.docked .q-submit');
    const ended = await until(async () => { const r = await f.evaluate(C.readCards); return r.status === 'idle' && r.log.includes(DOT.done) ? r : null; }, 30000, 300);
    check(!!ended && !ended.cards.length && !ended.broken.length && !C.BROKEN.test(ended.log) && !ended.errors.length, 'answered, the card goes and the turn ends with its reply, the page logging no error',
      ended && { cards: ended.cards.length, broken: ended.broken, errors: ended.errors });
  } finally {
    if (changedTheme) await setTheme(themeWas).catch(() => {});
    await t.page.mouse.move(5, 5).catch(() => {});
    await conv.close();
  }
}

module.exports = { run, readDot };
