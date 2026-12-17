// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * How a long command output folds on a Claude Code page, for test/vscode/chat/run.js on the stand-in claude program
 * (lib/t3-replies-common.js, helper/stand-in-turns/claude-out-fold.js), as the Claude Code panel's new look folds it
 * (chat/media/claude-out-lines.js, claude-out-fold.css): the turn runs four commands. In Dark Modern, Light Modern and
 * Default High Contrast: a script's twelve lines show their first three, a row with "4 more lines" and Open in editor,
 * then their last five, the last wrapping onto two rows; the row 1px under the lines over it, a row and a half of its
 * font high, 2px over the lines under it, the count's words where the lines start, Open in editor at their right, in the
 * quiet ink, its hairline in the theme's hairline colour and Open in editor underlined 2px under its words (sizes within
 * half a pixel, colours as the theme's variables resolve). A script's eleven lines show whole; a listing's twelve show
 * five over "7 more lines" under the box; a script's 1234 lines count "1,226 more lines". A copy of the folded box has
 * all twelve lines and none of the row's words; a press of the count shows 40 more lines without opening an editor,
 * and Find in session finds a word of the lines left out and shows them. The listing's count has no fill under the
 * pointer; pressed, its box is drawn whole and not scrolling under a Show less at the right of its first line, 3px over
 * it and 6px past the lines, in the quiet ink, that folds it again. The theme and the tab are put back.
 */
const common = require('./t3-replies-common');
const SP = require('./screen-px');
const { OUT } = require('../helper/stand-in-turns/claude-out-fold');
const { pointerAway } = require('./pointer-away');

const THEMES = Object.freeze([['Default Dark Modern', 'vscode-dark'], ['Default Light Modern', 'vscode-light'], ['Default High Contrast', 'vscode-high-contrast']]);
/* How far a measured size may be from the expected one. */
const SLACK = 0.5;
/* A length as the screen draws it: within one screen pixel too where the window is zoomed out, an edge a whole number
   of screen pixels (screen-px.js). */
let PX = 1;
const FIND_KEY = process.platform === 'darwin' ? 'Meta+F' : 'Control+F';
/* The key that copies a selection, and how a copy ends its lines: Chromium puts a copied selection on the clipboard
   with CRLF line breaks on Windows. */
const COPY_KEY = process.platform === 'darwin' ? 'Meta+C' : 'Control+C';
const COPIED_EOL = process.platform === 'win32' ? '\r\n' : '\n';
const call = (key) => OUT.calls.find((c) => c.key === key);
const linesOf = (key) => call(key).output.split('\n');

/* In the page: each command's box, its parts in order with their places, the row of its fold, its foot, and the
   theme's variables the row is drawn in, resolved. */
function readFold() {
  const r2 = (n) => Math.round(n * 100) / 100;
  const box = (e) => { const b = e.getBoundingClientRect(); return { top: r2(b.top), bottom: r2(b.bottom), left: r2(b.left), right: r2(b.right), h: r2(b.height) }; };
  const shown = (e) => !!e && !e.hidden && e.getClientRects().length > 0;
  const probe = document.createElement('span');
  probe.style.cssText = 'position:absolute;visibility:hidden;color:var(--at-ink-quiet);border-top:1px solid var(--at-hairline);'
    + 'text-decoration:underline;text-decoration-color:color-mix(in srgb, currentColor 75%, transparent);outline:1px solid var(--at-fg)';
  probe.textContent = 'x';
  document.body.append(probe);
  const pc = getComputedStyle(probe);
  const vars = { quiet: pc.color, hairline: pc.borderTopColor, underline: pc.textDecorationColor, fg: pc.outlineColor };
  probe.remove();
  const chat = parseFloat(getComputedStyle(document.body).getPropertyValue('--vscode-chat-font-size')) || 13;
  const boxes = [...document.querySelectorAll('#log .tool.cc-shell')].map((row) => {
    const cmd = (row.querySelector('.tool-in pre') || {}).textContent || '';
    const pre = row.querySelector('.tool-out pre');
    if (!pre || !shown(pre)) return { cmd };
    const lh = parseFloat(getComputedStyle(pre).lineHeight);
    const parts = [...pre.children].map((s) => ({ cls: s.className, text: s.textContent, hidden: !!s.hidden, ...(shown(s) ? box(s) : {}) }));
    const fold = pre.querySelector('.out-fold');
    let row2 = null;
    if (fold) {
      const s = getComputedStyle(fold);
      const a = getComputedStyle(fold, '::after');
      const more = fold.querySelector('.out-more');
      const open = fold.querySelector('.out-open');
      const words = document.createRange();
      if (more && more.firstChild) words.selectNodeContents(more.firstChild);
      const os = open ? getComputedStyle(open) : null;
      row2 = { ...box(fold), color: s.color, size: parseFloat(s.fontSize), font: s.fontFamily, select: s.userSelect,
        after: { color: a.borderTopColor, width: a.borderTopWidth, style: a.borderTopStyle },
        more: more ? { text: more.textContent, shown: shown(more), color: getComputedStyle(more).color, ...box(more), wordsLeft: r2(words.getBoundingClientRect().left) } : null,
        open: open ? { text: open.textContent, shown: shown(open), color: os.color, deco: os.textDecorationLine, decoColor: os.textDecorationColor, offset: os.textUnderlineOffset, ...box(open) } : null };
    }
    const foot = row.querySelector('.out-foot');
    return { cmd, lh, parts, fold: row2, text: [...pre.children].filter((s) => s.classList.contains('out-line')).map((s) => s.textContent.replace(/\n$/, '')),
      foot: foot ? [...foot.children].filter(shown).map((b) => b.textContent) : [] };
  });
  return { classes: [...document.body.classList], chat, vars, boxes };
}

const near = (a, b, d = SLACK) => SP.near(a, b, PX, d);
/* The height of the row of a fold, its words `size` high: a row and a half of them, its count's button, a 1px edge that
   shows nothing over and under its words, reaching 1px into the lines on each side (claude-out-fold.css), the edge as a
   screen of pixel `px` draws it. */
const foldRowHigh = (size, px) => 1.5 * size - 2 + 2 * SP.edge(1, px);
const boxOf = (v, key) => (v && v.boxes || []).find((b) => b.cmd === call(key).command) || null;

/* t: { page, call, check, shot, until, folder, root } */
async function run(t) {
  const { page, call: api, check, shot, until } = t;
  PX = await SP.screenPx(page);
  const themeWas = await api('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (name) => api('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', name);
  const c = await common.open(t, 'out-fold');
  if (!c) return;
  try {
    // OF1. The turn's four commands, each with its box.
    await c.send('[turn:claude-out-fold] Run the four commands.');
    const ended = await c.ended(OUT.done);
    check(!!ended, 'the turn of four commands ends', ended && ended.log.slice(-400));
    common.drewCleanly(check, ended, 'the boxes of four commands');
    const long = linesOf('long');

    for (const [name, cls] of THEMES) {
      await theme(name);
      const v = await until(async () => {
        const x = await c.f.evaluate(readFold).catch(() => null);
        return x && x.classes.includes(cls) && x.boxes.length === OUT.calls.length && boxOf(x, 'long') && boxOf(x, 'long').fold ? x : null;
      }, 20000, 200) || await c.f.evaluate(readFold);
      const tag = name.replace(/^Default /, '');
      if (!check(v.classes.includes(cls), `${tag}: the page is drawn in the theme`, v.classes)) continue;

      // OF2. The script's twelve lines: three, the row, the last five.
      const b = boxOf(v, 'long');
      const order = b && b.parts ? b.parts.map((p) => p.cls) : [];
      const want = ['out-line', 'out-line', 'out-line', 'out-fold', 'out-rest', 'out-line', 'out-line', 'out-line', 'out-line', 'out-line out-wraps out-clamp'];
      if (!check(!!b && order.join() === want.join(), `${tag}: the script's twelve lines draw three, the row of the fold, the hidden rest and five`, order)) continue;
      check(b.text.join('\n') === [...long.slice(0, 3), ...long.slice(7)].join('\n'), `${tag}: lines 1 to 3 over the row, 8 to 12 under it`, b.text);
      check(b.parts[4].hidden && b.parts[4].text === `${long.slice(3, 7).join('\n')}\n`, `${tag}: lines 4 to 7 hidden under the row`, b.parts[4]);
      check(near(b.parts[9].h, 2 * b.lh), `${tag}: the last line wraps onto two rows`, { h: b.parts[9].h, lh: b.lh });
      const f = b.fold;
      check(f.more && f.more.shown && f.more.text === '4 more lines' && f.open && f.open.shown && f.open.text === 'Open in editor' && b.foot.length === 0,
        `${tag}: the row says "4 more lines" and Open in editor, nothing under the box`, { more: f.more, open: f.open, foot: b.foot });

      // OF3. Where the row is, within half a pixel.
      const over = b.parts[2], under = b.parts[5];
      check(near(f.top - over.bottom, 1), `${tag}: the row is 1px under the lines over it`, { row: f.top, over: over.bottom });
      check(near(f.size, 0.85 * v.chat) && near(f.h, foldRowHigh(f.size, PX)), `${tag}: a row and a half of its font high, the font 0.85 of the chat's`, { h: f.h, size: f.size, chat: v.chat });
      check(near(under.top - f.bottom, 2), `${tag}: 2px over the lines under it`, { under: under.top, row: f.bottom });
      check(near(f.more.wordsLeft, over.left) && near(f.more.left, over.left - 8), `${tag}: the count's words where the lines start, its button 8px out`, { words: f.more.wordsLeft, button: f.more.left, lines: over.left });
      check(near(f.open.right, over.right), `${tag}: Open in editor at the right of the lines`, { open: f.open.right, lines: over.right });

      // OF4. Its colours, as the theme's variables resolve.
      const high = cls === 'vscode-high-contrast';
      check(f.color === v.vars.quiet && f.more.color === v.vars.quiet, `${tag}: the row and its count in the quiet ink`, { row: f.color, more: f.more.color, quiet: v.vars.quiet });
      check(f.after.color === v.vars.hairline && SP.isEdge(f.after.width, 1, PX) && f.after.style === 'solid', `${tag}: its hairline 1px in the theme's hairline colour`, { after: f.after, hairline: v.vars.hairline });
      check(f.open.color === (high ? v.vars.fg : v.vars.quiet) && f.open.deco === 'underline' && f.open.offset === '2px'
        && f.open.decoColor === (high ? f.open.color : v.vars.underline),
      `${tag}: Open in editor underlined 2px under its words, in 75% of its ink${high ? ' (the whole of it in high contrast)' : ''}`, { open: f.open, vars: v.vars });
      check(f.select === 'none', `${tag}: the row's words are not selected with the box's`, f.select);

      // OF5. The other boxes: eleven lines whole, a listing under its count, 1234 lines counted with a comma.
      const eleven = boxOf(v, 'eleven');
      check(!!eleven && eleven.text.length === 11 && !eleven.fold && eleven.foot.length === 0, `${tag}: a script's eleven lines show whole, with no count`, eleven);
      const listing = boxOf(v, 'listing');
      check(!!listing && listing.text.join('\n') === linesOf('listing').slice(0, 5).join('\n') && !listing.fold && listing.foot.join('|') === '7 more lines|Open in editor',
        `${tag}: a listing's twelve lines show five over "7 more lines" and Open in editor under the box`, listing);
      const many = boxOf(v, 'many');
      check(!!many && many.fold && many.fold.more.text === '1,226 more lines' && many.text.join('\n') === ['n 1', 'n 2', 'n 3', 'n 1230', 'n 1231', 'n 1232', 'n 1233', 'n 1234'].join('\n'),
        `${tag}: a script's 1234 lines show three, "1,226 more lines" and the last five`, many && { text: many.text, fold: many.fold && many.fold.more });

      await c.f.evaluate((cmd) => { const r = [...document.querySelectorAll('#log .tool.cc-shell')].find((x) => (x.querySelector('.tool-in pre') || {}).textContent === cmd); r.scrollIntoView({ block: 'start' }); }, call('long').command);
      await pointerAway(page, c.f, until);
      const expect = `A Claude Code conversation in ${tag}. The row "Bash Run the long script" and its box: "$ sh long.sh", then "line 1 of 12 prints a few words" to "line 3 of 12 …", then a row with "4 more lines" and a small down arrow at the left, a faint line across, and "Open in editor" underlined at the right, then "line 8 of 12 …" to "line 11 of 12 …" and "line 12 of 12: the quick brown fox…" on two rows, the second set in by two characters. Under it "Bash Run the eleven script" with eleven lines and no count. Not: lines 4 to 7, a count or Open in editor under the script's box, the row's words in the lines' font.`;
      if (cls === 'vscode-dark') await shot('claude-out-fold-01-dark', { features: ['claude-out-fold'], part: common.EDITOR, expect });
      else if (cls === 'vscode-light') await shot('claude-out-fold-02-light', { features: ['claude-out-fold'], part: common.EDITOR, expect });
      else await shot('claude-out-fold-03-high-contrast', { features: ['claude-out-fold'], part: common.EDITOR, expect });
    }

    // OF6. A copy of the folded box: the twelve lines whole, none of the row's words.
    await theme('Default Dark Modern');
    await until(() => c.f.evaluate(() => document.body.classList.contains('vscode-dark')), 20000, 200);
    await c.f.evaluate((cmd) => {
      const pre = [...document.querySelectorAll('#log .tool.cc-shell')].find((r) => (r.querySelector('.tool-in pre') || {}).textContent === cmd).querySelector('.tool-out pre');
      if (document.activeElement) document.activeElement.blur();
      const range = document.createRange();
      range.selectNodeContents(pre);
      getSelection().removeAllRanges();
      getSelection().addRange(range);
    }, call('long').command);
    await api('await vscode.env.clipboard.writeText(""); return true;');
    await page.keyboard.press(COPY_KEY);
    const copied = await until(async () => { const x = await api('return vscode.env.clipboard.readText();'); return x ? x : null; }, 5000, 100);
    check(copied === long.join(COPIED_EOL), 'a copy of the folded box has its twelve lines whole, none of the row\'s words', JSON.stringify(copied));
    const rehidden = await until(() => c.f.evaluate((cmd) => { const r = [...document.querySelectorAll('#log .tool.cc-shell')].find((x) => (x.querySelector('.tool-in pre') || {}).textContent === cmd); const e = r.querySelector('.out-rest'); return e && e.hidden ? true : null; }, call('long').command), 5000, 50);
    check(!!rehidden, 'and the lines left out are hidden again after it', rehidden);
    await c.f.evaluate(() => getSelection().removeAllRanges());

    // OF7. Find in session finds a word of the lines the row leaves out, and going to it shows them.
    await c.f.click('#log').catch(() => {});
    await page.keyboard.press(FIND_KEY);
    const bar = () => c.f.evaluate(() => { const b = document.getElementById('claudeFind'); const n = b && b.querySelector('.cf-count'); return b && !b.hidden ? (n ? n.textContent.trim() : '') : null; });
    check((await until(async () => ((await bar()) !== null ? true : null), 5000, 50)) === true, 'Ctrl+F opens Find in session', await bar());
    await page.keyboard.type('line 5 of 12');
    const counted = await until(async () => { const n = await bar(); return n === '1 of 1' ? n : null; }, 5000, 50);
    check(counted === '1 of 1', 'it counts the one match, in the lines the row leaves out', await bar());
    await page.keyboard.press('Enter');
    const shownLong = await until(async () => { const b = boxOf(await c.f.evaluate(readFold).catch(() => null), 'long'); return b && b.text.length === 12 && !b.fold ? b : null; }, 5000, 50);
    check(!!shownLong && shownLong.text.join('\n') === long.join('\n'), 'going to it shows the script\'s twelve lines', shownLong && shownLong.text);
    await page.keyboard.press('Escape');
    await c.f.evaluate((cmd) => { const r = [...document.querySelectorAll('#log .tool.cc-shell')].find((x) => (x.querySelector('.tool-in pre') || {}).textContent === cmd); r.scrollIntoView({ block: 'start' }); }, call('long').command);
    await pointerAway(page, c.f, until);
    await shot('claude-out-fold-04-shown', { features: ['claude-out-fold'], part: common.EDITOR,
      expect: 'The Dark Modern conversation after Find in session went to "line 5 of 12": the long script\'s box shows its twelve lines, "line 1 of 12 prints a few words" to "line 12 of 12: the quick brown fox…" wrapping onto more rows, with no row of a fold and no count in it, Open in editor under the box. Not: "4 more lines", lines 4 to 7 left out.' });

    // OF8. A press of the count shows more lines and opens no editor. The page's requests to the extension cannot
    // be watched from here, so the editors it opens are: a press of the listing's Open in editor after it opens one, and
    // the page's requests are handled in order, so by then any the count's press had made would have opened too.
    const opened = () => api('return vscode.workspace.textDocuments.filter((d) => d.uri.scheme === "agent-tower-content").map((d) => d.getText().split("\\n")[0]);');
    const before = await opened();
    const pressed = await c.f.evaluate((cmd) => {
      const r = [...document.querySelectorAll('#log .tool.cc-shell')].find((x) => (x.querySelector('.tool-in pre') || {}).textContent === cmd);
      r.scrollIntoView({ block: 'start' });
      const more = r.querySelector('.out-fold > .out-more');
      if (!more) return false;
      more.click();
      return true;
    }, call('many').command);
    check(pressed, 'the count is there to press in the row of the 1234 lines', pressed);
    /* A press shows more of the lines left out, not all of them (claude-out-tail.js; its own step measures how many). */
    const stepped = await until(async () => { const b = boxOf(await c.f.evaluate(readFold).catch(() => null), 'many'); return b && b.text.length > 8 && b.text.length < 1234 ? b : null; }, 10000, 100);
    check(!!stepped && stepped.text[3] === 'n 4' && stepped.foot.some((w) => /^[\d,]+ more lines$/.test(w)),
      'pressed, the box shows more of its lines, the rest still counted', stepped && { n: stepped.text.length, foot: stepped.foot });
    await c.f.evaluate((cmd) => { const r = [...document.querySelectorAll('#log .tool.cc-shell')].find((x) => (x.querySelector('.tool-in pre') || {}).textContent === cmd); r.querySelector('.out-foot .out-open').click(); }, call('listing').command);
    const after = await until(async () => { const x = await opened(); return x.length > before.length && x.includes(linesOf('listing')[0]) ? x : null; }, 10000, 100) || await opened();
    check(after.includes(linesOf('listing')[0]), 'the listing\'s Open in editor opens its output in an editor', after);
    check(!after.includes('n 1'), 'the press of the count opened none', after);
    await api('for (const g of vscode.window.tabGroups.all) for (const x of g.tabs) if (x.input && x.input.uri && x.input.uri.scheme === "agent-tower-content") await vscode.window.tabGroups.close(x); return true;').catch(() => {});

    // OF9. The listing's count under its box: under the pointer its words in the text's colour, nothing drawn behind
    // them. Pressed, the box is drawn whole, as tall as its lines and not scrolling, under a Show less floating at the
    // right of its first line, 3px over it and 6px out past the lines' right, in the quiet ink, the text's colour under
    // the pointer; Show less folds it again, the count back under the box.
    const listingCmd = call('listing').command;
    const controls = (cmd) => c.f.evaluate((x) => {
      const r = [...document.querySelectorAll('#log .tool.cc-shell')].find((e) => (e.querySelector('.tool-in pre') || {}).textContent === x);
      const pre = r.querySelector('.tool-out pre');
      const cs = getComputedStyle(pre);
      const pb = pre.getBoundingClientRect();
      const probe = document.createElement('span');
      probe.style.cssText = 'position:absolute;color:var(--vscode-foreground)';
      const probe2 = document.createElement('span');
      probe2.style.cssText = 'position:absolute;color:var(--at-ink-quiet)';
      document.body.append(probe);
      pre.parentElement.append(probe2);
      const fg = getComputedStyle(probe).color, quiet = getComputedStyle(probe2).color;
      probe.remove();
      probe2.remove();
      const more = r.querySelector('.out-foot > .out-more');
      const less = pre.querySelector(':scope > .out-less[data-out-whole]');
      const lb = less && less.getBoundingClientRect();
      const ls = less && getComputedStyle(less);
      return { fg, quiet, lines: pre.querySelectorAll('.out-line').length, maxH: cs.maxHeight, scrolls: pre.scrollHeight - pre.clientHeight > 1,
        whole: r.querySelector('.tool-out').classList.contains('out-whole'), first: pre.firstElementChild && pre.firstElementChild.className,
        more: more && !more.hidden ? { text: more.textContent, color: getComputedStyle(more).color, bg: getComputedStyle(more).backgroundColor } : null,
        less: less ? { top: lb.top, right: lb.right, color: ls.color, words: getComputedStyle(less, '::before').content, text: less.textContent, label: less.getAttribute('aria-label'), cls: less.className,
          lineTop: pb.top + parseFloat(cs.paddingTop), linesRight: pb.right - parseFloat(cs.paddingRight) } : null };
    }, cmd);
    await c.f.evaluate((x) => { const r = [...document.querySelectorAll('#log .tool.cc-shell')].find((e) => (e.querySelector('.tool-in pre') || {}).textContent === x); r.dataset.ofListing = ''; r.scrollIntoView({ block: 'start' }); }, listingCmd);
    const LISTING = '#log .tool.cc-shell[data-of-listing]';
    await c.f.hover(`${LISTING} .out-foot > .out-more`);
    const hovered = await controls(listingCmd);
    check(!!hovered.more && hovered.more.text === '7 more lines' && hovered.more.color === hovered.fg && hovered.more.bg === 'rgba(0, 0, 0, 0)',
      'under the pointer the listing\'s "7 more lines" is in the text\'s colour with nothing drawn behind it', hovered.more && { more: hovered.more, fg: hovered.fg });
    await c.f.click(`${LISTING} .out-foot > .out-more`);
    const open = await until(async () => { const x = await controls(listingCmd); return x.lines === 12 && x.less ? x : null; }, 10000, 100) || await controls(listingCmd);
    check(open.lines === 12 && open.whole && open.maxH === 'none' && !open.scrolls, 'pressed, the listing\'s twelve lines are drawn whole, the box as tall as they are, not scrolling', open);
    check(!!open.less && open.first === 'out-less out-less-top' && open.less.words === '"Show less" / ""' && open.less.text === '' && open.less.label === 'Show less'
      && open.less.color === open.quiet,
      'Show less is first in the box, its words not among the output\'s, in the quiet ink', open.less && { ...open.less, quiet: open.quiet });
    check(!!open.less && near(open.less.top, open.less.lineTop - 3) && near(open.less.right, open.less.linesRight + 6),
      'Show less reaches 3px over the first line and 6px past the lines\' right', open.less);
    await pointerAway(page, c.f, until);
    await shot('claude-output-controls-01-whole', { features: ['claude-output-controls'], part: common.EDITOR,
      expect: 'A Dark Modern conversation: the row "Bash Print twelve.txt" and its box, "$ cat twelve.txt" then all twelve lines "row 1 of 12 prints a few words" to "row 12 of 12 prints a few words", the box as tall as they are with no scroll bar, and at the right of the first line "Show less" with a small up arrow, in grey. Under the box only "Open in editor". Not: "7 more lines", a scroll bar in the box, the box cut short.' });
    await c.f.hover(`${LISTING} .tool-out pre > .out-less[data-out-whole]`);
    const lit = await controls(listingCmd);
    check(!!lit.less && lit.less.color === lit.fg, 'under the pointer Show less is in the text\'s colour', lit.less && { color: lit.less.color, fg: lit.fg });
    await c.f.click(`${LISTING} .tool-out pre > .out-less[data-out-whole]`);
    const folded = await until(async () => { const x = await controls(listingCmd); return x.lines === 5 && !x.less ? x : null; }, 10000, 100) || await controls(listingCmd);
    check(folded.lines === 5 && !folded.less && !folded.whole && !!folded.more && folded.more.text === '7 more lines',
      'Show less folds the listing again: five lines, "7 more lines" back under the box, no Show less', folded);
  } finally {
    await theme(themeWas === undefined ? null : themeWas).catch(() => {});
    await c.close();
  }
}

module.exports = { run, readFold, foldRowHigh };
