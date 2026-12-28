// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A command's output line by line in its box on a Claude Code page about 393 pixels wide, for test/vscode/chat/run.js on
 * the stand-in claude program (lib/t3-replies-common.js, helper/stand-in-turns/claude-out-lines.js), as the Claude Code
 * panel's new look draws it (chat/media/claude-out-lines.js and .css): the turn runs five commands whose lines are wider
 * than the page. In Dark Modern and Light Modern: the twelve lines of a listing show their first five, each on one row
 * cut short with an ellipsis, in the box's text colour, five rows high, its count of more lines under them; the box has
 * nothing to scroll sideways, and a copy of its lines has them whole. Of the five lines of a script the first four are
 * on one row each and the last wraps onto two rows, the second set in, with Show more and Open in editor under
 * it. The three lines of a listing are on a row each, with Show more; the three of a script all wrap, no row left out
 * and no Show more. A line of 300 characters wraps onto two rows cut short, with Show more and Open in editor under it;
 * Show more shows it whole, Show less folds it again, and on a page wide enough that it takes three rows all three show,
 * with no Show more. Show more shows the five lines whole, every line wrapping, set in alike, the one that starts with
 * four spaces by four characters more. Sizes within half a pixel. The theme, the layout and the tab are put back as they were.
 */
const common = require('./t3-replies-common');
const { OUT } = require('../helper/stand-in-turns/claude-out-lines');
const { pointerAway } = require('./pointer-away');
const { widthTo, sideBarAway } = require('./editor-room');
const SP = require('./screen-px');

/* One screen pixel in page pixels (screen-px.js), read once a run starts. */
let PX = 1;

/* The chat's page this wide, as in a window of common size with an editor beside the chat. */
const WIDTH = 393;
const THEMES = Object.freeze([['Default Dark Modern', 'vscode-dark'], ['Default Light Modern', 'vscode-light']]);
/* How far a measured size may be from the expected one. */
const SLACK = 0.5;
const call = (key) => OUT.calls.find((c) => c.key === key);
const linesOf = (key) => call(key).output.split('\n');
/* The key that copies a selection, and how a copy ends its lines: Chromium puts a copied selection on the clipboard
   with CRLF line breaks on Windows. */
const COPY_KEY = process.platform === 'darwin' ? 'Meta+C' : 'Control+C';
const COPIED_EOL = process.platform === 'win32' ? '\r\n' : '\n';

/* In the page: each command's box, its lines and their sizes, how far its text runs past it sideways, its foot. */
function readOut() {
  const r2 = (n) => Math.round(n * 100) / 100;
  /* How wide a character of the box's font is. */
  const chOf = (e) => {
    const s = document.createElement('span');
    const c = getComputedStyle(e);
    Object.assign(s.style, { position: 'absolute', visibility: 'hidden', whiteSpace: 'pre', font: c.font });
    s.textContent = '0000000000';
    document.body.append(s);
    const w = s.getBoundingClientRect().width / 10;
    s.remove();
    return w;
  };
  const shown = (e) => !!e && !e.hidden && e.getClientRects().length > 0;
  const boxes = [...document.querySelectorAll('#log .tool.cc-shell')].map((row) => {
    const cmd = (row.querySelector('.tool-in pre') || {}).textContent || '';
    const out = row.querySelector('.tool-out');
    const pre = out && out.querySelector('pre');
    if (!pre || !shown(pre)) return { cmd };
    const pc = getComputedStyle(pre);
    const lh = parseFloat(pc.lineHeight);
    const lines = [...pre.children].filter((s) => s.classList.contains('out-line')).map((s) => {
      const c = getComputedStyle(s);
      const h = s.getBoundingClientRect().height;
      return { cls: s.className, text: s.textContent, h: r2(h), rows: r2(h / lh), ws: c.whiteSpace, to: c.textOverflow, ox: c.overflowX,
        cut: s.scrollWidth - s.clientWidth > 1 || s.scrollHeight - s.clientHeight > 1, indent: c.textIndent, color: c.color };
    });
    return { cmd, lined: out.classList.contains('out-lined'), text: pre.textContent, lh, ch: chOf(pre), color: pc.color, spare: pre.classList.contains('out-row-spare'),
      innerW: pre.clientWidth - parseFloat(pc.paddingLeft) - parseFloat(pc.paddingRight),
      inner: r2(pre.clientHeight - parseFloat(pc.paddingTop) - parseFloat(pc.paddingBottom)), sideways: pre.scrollWidth - pre.clientWidth, lines,
      more: shown(row.querySelector('.out-more')) ? row.querySelector('.out-more').textContent : '', open: shown(row.querySelector('.out-open')),
      foot: [...(out.querySelector('.out-foot') || { children: [] }).children].filter(shown).map((b) => b.textContent) };
  });
  return { status: document.body.dataset.status || '', theme: document.body.dataset.vscodeThemeId || '', classes: [...document.body.classList], width: innerWidth, boxes };
}

const near = (a, b, d = SLACK) => SP.near(a, b, PX, d);
const box = (v, key) => (v && v.boxes || []).find((b) => b.cmd === call(key).command) || null;
const hangOf = (l) => parseFloat(l.indent);
const kept = (l) => l.cls === 'out-line' && l.ws === 'pre' && l.to === 'ellipsis' && l.ox === 'clip';
/* Whether line `l`'s rows after its first are set in, so that they read as one line: by more than nothing and no more
   than four characters `ch` wide. */
const setIn = (l, ch) => hangOf(l) > SLACK && hangOf(l) <= 4 * ch;

/* t: { page, call, check, shot, until, sleep, folder, root } */
async function run(t) {
  PX = await SP.screenPx(t.page);
  const { page, call: api, check, shot, until } = t;
  const themeWas = await api('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (name) => api('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', name);
  /* The page as wide as the editor area lets it be: an earlier step may leave the secondary side bar shown
     (cx-chrome-signin opens the chat view there); it is closed while the box is read and shown again after. */
  const putSide = await sideBarAway(t);
  const c = await common.open(t, 'out-lines');
  if (!c) { await putSide().catch(() => {}); return; }
  try {
    /* The chat's group the share of the editor area that leaves its page `width` wide, an empty group beside it, read
       once the layout under the page is done (lib/editor-room.js), within a pixel or as near as the editor area lets
       it be; the page's width then. */
    const widthNow = () => c.f.evaluate(() => innerWidth).catch(() => 0);
    const sizeTo = async (width) => {
      await widthTo(t, c.f, width, { most: 0.8 });
      return widthNow();
    };
    await sizeTo(WIDTH);
    await c.again();

    // OL1. The turn's five commands, each with its box.
    await c.send('[turn:claude-out-lines] Run the five commands.');
    const ended = await c.ended(OUT.done);
    check(!!ended, 'the turn of five commands ends', ended && ended.log.slice(-400));
    common.drewCleanly(check, ended, 'the boxes of five commands');

    for (const [name, cls] of THEMES) {
      await theme(name);
      /* The page in the theme once VS Code has given it the theme's class, and each box once its foot is worked out:
         Show more under the five lines of the script and under the line of 300 characters. */
      const v = await until(async () => {
        const x = await c.f.evaluate(readOut).catch(() => null);
        return x && x.classes.includes(cls) && x.boxes.length === OUT.calls.length && box(x, 'five') && box(x, 'five').more && box(x, 'wide') && box(x, 'wide').more ? x : null;
      }, 20000, 200) || await c.f.evaluate(readOut);
      const tag = name.replace(/^Default /, '');
      if (!check(v.classes.includes(cls) && Math.abs(v.width - WIDTH) <= 2, `${tag}: the page is drawn in the theme, about ${WIDTH} pixels wide`, { classes: v.classes, width: v.width })) continue;

      // OL2. The listing's first five lines, each on one row cut short with an ellipsis.
      const listing = box(v, 'listing');
      const want = linesOf('listing').slice(0, 5);
      if (check(!!listing && listing.lined && listing.lines.length === 5, `${tag}: the listing's box draws its first five lines, a block each`, listing)) {
        check(listing.lines.every((l, i) => kept(l) && l.text.replace(/\n$/, '') === want[i] && near(l.rows, 1, SLACK / listing.lh) && l.cut),
          `${tag}: each of them is on one row, cut short with an ellipsis and clipped, its words whole`, listing.lines.map((l) => [l.cls, l.ws, l.to, l.ox, l.rows, l.cut]));
        check(near(listing.inner, 5 * listing.lh), `${tag}: the five lines are five rows high, within half a pixel`, { inner: listing.inner, lh: listing.lh });
        check(listing.lines.every((l) => l.color === listing.color), `${tag}: in the box's text colour, the ellipsis too`, { lines: listing.lines.map((l) => l.color), box: listing.color });
        check(listing.more === '7 more lines' && listing.open, `${tag}: under them "7 more lines" and Open in editor`, { more: listing.more, open: listing.open });
        check(listing.sideways <= 1, `${tag}: the box has nothing to scroll sideways`, listing.sideways);
      }

      // OL3. The script's five lines: four on a row each, the last wrapping onto two rows, set in by two characters.
      const five = box(v, 'five');
      if (check(!!five && five.lined && five.lines.length === 5, `${tag}: the script's box draws its five lines`, five)) {
        check(five.lines.slice(0, 4).every((l) => kept(l) && near(l.rows, 1, SLACK / five.lh)), `${tag}: its first four lines are each on one row`, five.lines.map((l) => [l.cls, l.rows]));
        const last = five.lines[4];
        check(last.cls === 'out-line out-wraps out-clamp' && last.ws === 'pre-wrap' && near(last.h, 2 * five.lh) && /hanging/.test(last.indent) && setIn(last, five.ch),
          `${tag}: its last wraps onto two rows, the second set in`, last);
        check(five.more === 'Show more' && five.open, `${tag}: with a line cut short, Show more and Open in editor under it`, { more: five.more, open: five.open });
      }

      // OL4. The listing's three lines on a row each, with Show more; the script's three all wrapping, nothing cut.
      const cat = box(v, 'cat');
      check(!!cat && cat.lines.length === 3 && cat.lines.every((l) => kept(l) && near(l.rows, 1, SLACK / cat.lh)) && cat.more === 'Show more' && cat.open,
        `${tag}: the three lines of a listing are on a row each, with Show more and Open in editor`, cat);
      const short = box(v, 'short');
      check(!!short && short.lines.length === 3 && short.lines.every((l) => l.cls === 'out-line out-wraps' && !l.cut && setIn(l, short.ch) && near(hangOf(l), hangOf(short.lines[0])))
        && short.lines[1].rows >= 2 - SLACK / short.lh && !short.more && !short.open,
      `${tag}: the three lines of a script all wrap, set in alike, none cut, with no Show more`, short);

      // OL4b. The one line of 300 characters: two rows, cut short, with Show more and Open in editor under it.
      const wide = box(v, 'wide');
      check(!!wide && wide.lines.length === 1 && wide.lines[0].cls === 'out-line out-wraps out-clamp' && near(wide.lines[0].h, 2 * wide.lh) && wide.lines[0].cut
        && wide.more === 'Show more' && wide.open, `${tag}: a line of 300 characters wraps onto two rows cut short, Show more and Open in editor under it`, wide);

      if (cls === 'vscode-dark') {
        // OL5. A copy of the listing's lines has them whole.
        await c.f.evaluate((cmd) => {
          const row = [...document.querySelectorAll('#log .tool.cc-shell')].find((r) => (r.querySelector('.tool-in pre') || {}).textContent === cmd);
          const pre = row.querySelector('.tool-out pre');
          if (document.activeElement) document.activeElement.blur();
          const range = document.createRange();
          range.selectNodeContents(pre);
          const s = getSelection();
          s.removeAllRanges();
          s.addRange(range);
          pre.scrollLeft = 200;
        }, call('listing').command);
        const picked = await c.f.evaluate((cmd) => {
          const row = [...document.querySelectorAll('#log .tool.cc-shell')].find((r) => (r.querySelector('.tool-in pre') || {}).textContent === cmd);
          return { text: getSelection().toString(), left: row.querySelector('.tool-out pre').scrollLeft };
        }, call('listing').command);
        check(picked.left === 0, 'Dark Modern: the listing\'s box does not scroll sideways when asked to', picked.left);
        check(picked.text === want.join('\n'), 'Dark Modern: the selected lines are the five lines whole', picked.text);
        await api('await vscode.env.clipboard.writeText(""); return true;');
        await page.keyboard.press(COPY_KEY);
        const copied = await until(async () => { const x = await api('return vscode.env.clipboard.readText();'); return x ? x : null; }, 5000, 100);
        /* The copy takes the lines the count leaves out too, as the panel's does (claude-out-lines.js copiesRest). */
        check(copied === linesOf('listing').join(COPIED_EOL), 'Dark Modern: a copy of them has the listing\'s twelve lines whole, those left out too', JSON.stringify(copied));
        await c.f.evaluate(() => getSelection().removeAllRanges());
        /* The log from its top, your message over the listing's row, which a row scrolled to the top would be under. */
        await c.f.evaluate(() => { const log = document.getElementById('log'); if (log) log.scrollTop = 0; });
        await pointerAway(page, c.f, until);
        await shot('claude-out-lines-01-dark', { features: ['claude-out-lines'], part: common.EDITOR,
          expect: `A Claude Code conversation in Dark Modern, its page about ${WIDTH} pixels wide on the left, an empty group on the right. The row "Bash Print long.txt with line numbers" with its box: the command, grep -n and long.txt after a "$", then five lines "1:line 01: the quick brown fox…" to "5:line 05: …", each on one row and ending in "…" at the box's right edge, then "7 more lines" with a small down arrow and "Open in editor" underlined at the right. Under it the row "Bash Run the five script": "one", "two: the quick…", "three", "    four: indented…" each on one row ending in "…", and "five: the quick brown fox…" on two rows, the second set in by two characters and ending in "…", then "Show more" and "Open in editor". Not: a line wrapping onto a second row in the first box, a horizontal scroll bar in any box.` });
      } else {
        await pointerAway(page, c.f, until);
        await shot('claude-out-lines-02-light', { features: ['claude-out-lines'], part: common.EDITOR,
          expect: `The same conversation in Light Modern, on a white page. The boxes as in the dark theme: the listing's five lines on a row each ending in "…" in the dark text colour, "7 more lines" and "Open in editor" under them; the script's last line on two rows, the second set in; "Show more" under it. Not: the ellipsis in a colour other than the text's, a line wrapping in the listing's box.` });
      }
    }

    // OL6. Show more shows the script's five lines whole, every line wrapping, set in by its spaces and two characters.
    await c.f.evaluate((cmd) => {
      const row = [...document.querySelectorAll('#log .tool.cc-shell')].find((r) => (r.querySelector('.tool-in pre') || {}).textContent === cmd);
      row.scrollIntoView({ block: 'start' });
    }, call('five').command);
    const clicked = await c.f.evaluate((cmd) => {
      const row = [...document.querySelectorAll('#log .tool.cc-shell')].find((r) => (r.querySelector('.tool-in pre') || {}).textContent === cmd);
      const more = row && row.querySelector('.out-more');
      if (!more || more.hidden) return false;
      more.click();
      return true;
    }, call('five').command);
    check(clicked, 'Show more is there to click under the script\'s five lines', clicked);
    const whole = await until(async () => {
      const x = await c.f.evaluate(readOut).catch(() => null);
      const b = box(x, 'five');
      return b && b.lines.length === 5 && b.lines.every((l) => l.cls === 'out-line out-wraps') ? b : null;
    }, 10000, 100) || box(await c.f.evaluate(readOut), 'five');
    const fiveLines = linesOf('five');
    check(!!whole && whole.lines.every((l, i) => l.text.replace(/\n$/, '') === fiveLines[i] && !l.cut && l.ws === 'pre-wrap'),
      'Show more: every line of the five wraps, none cut', whole && whole.lines.map((l) => [l.cls, l.rows, l.cut]));
    /* Set in alike, the line that starts with four spaces by those four characters more. */
    const hang0 = whole ? hangOf(whole.lines[0]) : 0;
    check(!!whole && setIn(whole.lines[0], whole.ch) && whole.lines.every((l, i) => near(hangOf(l), hang0 + (i === 3 ? 4 * whole.ch : 0))),
      'Show more: each line\'s rows after its first are set in alike, the one that starts with four spaces by four characters more',
      whole && whole.lines.map((l) => l.indent));
    check(!!whole && !whole.more, 'Show more: the button is gone once the whole output shows', whole && whole.more);
    await c.f.evaluate((cmd) => {
      const row = [...document.querySelectorAll('#log .tool.cc-shell')].find((r) => (r.querySelector('.tool-in pre') || {}).textContent === cmd);
      row.scrollIntoView({ block: 'center' });
    }, call('five').command);
    await pointerAway(page, c.f, until);
    await shot('claude-out-lines-03-shown', { features: ['claude-out-lines'], part: common.EDITOR,
      expect: 'The Light Modern conversation after Show more under the script\'s box: its five lines whole, "two: the quick brown fox…", "    four: indented, …" and "five: the quick brown fox…" each wrapping onto more rows, the rows after the first set in by two characters, those of the "four" line by six; no line ends in "…" and there is no Show more under the box. Not: a line cut short, the wrapped rows starting at the box\'s left edge.' });

    // OL7. The line of 300 characters: Show more shows it whole and Show less folds it again; on a page wide enough that
    // it takes three rows, all three show, with no Show more, as the panel shows a single row more.
    const wideCmd = call('wide').command;
    const rowOf = (cmd) => c.f.evaluate((x) => { const r = [...document.querySelectorAll('#log .tool.cc-shell')].find((e) => (e.querySelector('.tool-in pre') || {}).textContent === x); r.scrollIntoView({ block: 'center' }); }, cmd);
    /* Presses the button under the box whose words are `words`, as the pointer does. */
    const pressOut = async (cmd, words) => {
      const found = await c.f.evaluate(([x, w]) => {
        const r = [...document.querySelectorAll('#log .tool.cc-shell')].find((e) => (e.querySelector('.tool-in pre') || {}).textContent === x);
        const b = r && [...r.querySelectorAll('.out-foot > button')].find((e) => !e.hidden && e.getClientRects().length && e.textContent === w);
        if (!b) return false;
        document.querySelectorAll('[data-ol-press]').forEach((e) => e.removeAttribute('data-ol-press'));
        b.dataset.olPress = '';
        return true;
      }, [cmd, words]);
      if (found) await c.f.click('[data-ol-press]');
      return found;
    };
    await rowOf(wideCmd);
    await pointerAway(page, c.f, until);
    await shot('claude-out-lines-04-wide', { features: ['claude-out-more-steps'], part: common.EDITOR,
      expect: 'A Light Modern conversation, its page about 393 pixels wide: the row "Bash Print 300 x" and its box, the command and then a line of x on two rows, the second set in by two characters and ending in "…", then "Show more" with a small down arrow and "Open in editor" underlined at the right. Not: the x on five rows or more, no "Show more" under them.' });
    check(await pressOut(wideCmd, 'Show more'), 'Show more is there to press under the line of 300 characters', null);
    const wideAll = await until(async () => { const b = box(await c.f.evaluate(readOut).catch(() => null), 'wide'); return b && b.lines[0] && !b.lines[0].cut && b.foot.join('|') === 'Show less|Open in editor' ? b : null; }, 10000, 100) || box(await c.f.evaluate(readOut), 'wide');
    check(!!wideAll && wideAll.lines[0].cls === 'out-line out-wraps' && wideAll.lines[0].rows >= 3 - SLACK / wideAll.lh && wideAll.foot.join('|') === 'Show less|Open in editor',
      'Show more: the line of 300 characters whole, Show less and Open in editor under it', wideAll);
    check(await pressOut(wideCmd, 'Show less'), 'Show less is there to press under it', null);
    const wideBack = await until(async () => { const b = box(await c.f.evaluate(readOut).catch(() => null), 'wide'); return b && b.lines[0] && b.lines[0].cut && b.foot.join('|') === 'Show more|Open in editor' ? b : null; }, 10000, 100) || box(await c.f.evaluate(readOut), 'wide');
    check(!!wideBack && near(wideBack.lines[0].h, 2 * wideBack.lh) && wideBack.foot.join('|') === 'Show more|Open in editor', 'Show less: two rows again, Show more and Open in editor under them', wideBack);
    /* The first row holds 110 characters and the later rows, indented by two, hold 108, so 300 characters take three
       rows. Take the focus off the button first, since the panel saves a row only then. The page's margins differ
       with its width: a page 400 pixels wide or less has no column for the jump buttons beside the log
       (claude-row-look.css). So set the width worked out from this page, read the box again, and correct the width
       by the characters the row is still short or over, up to twice. */
    await c.f.evaluate(() => { if (document.activeElement) document.activeElement.blur(); });
    let widthFor = wideBack ? Math.round(110 * wideBack.ch + (await widthNow()) - wideBack.innerW) : 0;
    let got = await sizeTo(widthFor);
    for (let i = 0; wideBack && got > 0 && i < 2; i++) {
      const b = box(await c.f.evaluate(readOut).catch(() => null), 'wide');
      if (!b || !(b.ch > 0) || Math.abs(b.innerW / b.ch - 110) < 1) break;
      widthFor = Math.round(got + 110 * b.ch - b.innerW);
      got = await sizeTo(widthFor);
    }
    const roomy = await until(async () => {
      const b = box(await c.f.evaluate(readOut).catch(() => null), 'wide');
      return b && Math.abs(b.innerW / b.ch - 110) < 3 && b.lines[0] && !b.more && near(b.lines[0].h, 3 * b.lh) ? b : null;
    }, 10000, 100) || box(await c.f.evaluate(readOut), 'wide');
    check(!!roomy && Math.abs(roomy.innerW / roomy.ch - 110) < 3, `the page could be made ${widthFor} pixels wide, about 110 characters to a row of the box`, { width: got, inner: roomy && roomy.innerW, ch: roomy && roomy.ch });
    check(!!roomy && roomy.spare && !roomy.lines[0].cut && near(roomy.lines[0].h, 3 * roomy.lh) && !roomy.foot.length,
      'the line of 300 characters taking three rows shows all three, with no Show more and no Open in editor', roomy);
  } finally {
    await theme(themeWas === undefined ? null : themeWas).catch(() => {});
    await api('await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;').catch(() => {});
    await c.close();
    await putSide().catch(() => {});
  }
}

module.exports = { run, readOut };
