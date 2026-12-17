// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * How a Claude Code page's call rows draw the indent their lines share, as the Claude Code panel's new look draws it,
 * for test/vscode/chat/run.js on the stand-in claude program (helper/stand-in-turns/claude-shared-indent.js;
 * chat/media/claude-line-cut.js and .css), the page 393px wide, in a dark and a light theme:
 *   the Edit's four lines, all indented 16 spaces: each line's first 16 characters in an element of no width at size 0,
 *       tabs 0 wide, its text starting at the left of its column; the added line, whose word of 24 characters makes its
 *       indent room, padded, its rows past the first 2 columns in;
 *   the first Write's two lines, indented 4 and 8: the first 4 characters of each take no room, the second's 4 more
 *       too, drawn as room: its first row 4 columns in, the rows it wraps onto 6;
 *   the second Write's line indented 14 past the 2 the lines share: its own 12 too many to be drawn as room, its first
 *       row at the left, the rows it wraps onto 10 columns in;
 *   copied, a line and two lines of a row give their whole text, the indent taken off them too.
 * Every length within half a pixel. The theme, the layout and the clipboard are put back.
 */
const fs = require('fs');
const path = require('path');
const common = require('./t3-replies-common');
const { INDENT, BEFORE, DONE } = require('../helper/stand-in-turns/claude-shared-indent');

const WIDTH = 393;
const THEMES = Object.freeze([['Default Dark Modern', 'dark'], ['Default Light Modern', 'light']]);
const NEAR = 0.5;
const near = (a, b, d = NEAR) => typeof a === 'number' && typeof b === 'number' && Math.abs(a - b) <= d;

/* In the page: each line of the call rows whose change has `has` in it: its text, the left of each of its rows on screen
   from its text's left, a column's width, its padding, text indent and --hang, whether it is padded, and the element its
   indent takes no room in (characters, width, font size, tab size, wrapping). The page's theme too. */
function readLines(has) {
  const r2 = (n) => Math.round(n * 100) / 100;
  const box = [...document.querySelectorAll('#log .tool .tool-diff.cc-row')].find((d) => !d.hidden && d.getClientRects().length > 0 && d.textContent.includes(has));
  if (!box) return null;
  const lines = [...box.querySelectorAll(':scope > .diff-rows > .diff-row > .diff-text')].map((el) => {
    const s = getComputedStyle(el);
    const probe = document.createElement('span');
    probe.style.cssText = 'display: inline-block; width: 10ch; padding: 0; border: 0; text-indent: 0';
    el.appendChild(probe);
    const ch = probe.getBoundingClientRect().width / 10;
    probe.remove();
    const eb = el.getBoundingClientRect();
    const range = document.createRange();
    range.selectNodeContents(el);
    const rows = [];
    for (const r of range.getClientRects()) {
      if (r.width <= 0) continue;
      const at = rows.find((x) => Math.abs(x.top - r.top) < 2);
      if (at) at.left = Math.min(at.left, r.left); else rows.push({ top: r.top, left: r.left });
    }
    rows.sort((a, b) => a.top - b.top);
    const ind = el.querySelector(':scope > .diff-indent');
    const is = ind && getComputedStyle(ind);
    const row = el.parentElement;
    return {
      kind: row.classList.contains('d-add') ? '+' : row.classList.contains('d-del') ? '-' : ' ', text: el.textContent, ch: r2(ch),
      rows: rows.map((r) => r2(r.left - eb.left)), padding: parseFloat(s.paddingLeft), indent: parseFloat(s.textIndent),
      hang: el.style.getPropertyValue('--hang'), padded: el.classList.contains('diff-padded'),
      shared: ind ? { chars: ind.textContent.length, first: el.firstChild === ind, width: r2(ind.getBoundingClientRect().width), size: is.fontSize, tab: is.tabSize, wraps: is.whiteSpace } : null,
    };
  });
  return { lines, theme: document.body.classList.contains('vscode-light') ? 'light' : 'dark' };
}

/* Selects lines `from` to `to` of the row whose change has `has` in it, their text only; what the selection reads. */
function selectLines({ has, from, to }) {
  const box = [...document.querySelectorAll('#log .tool .tool-diff.cc-row')].find((d) => !d.hidden && d.getClientRects().length > 0 && d.textContent.includes(has));
  const codes = box ? [...box.querySelectorAll(':scope > .diff-rows > .diff-row > .diff-text')] : [];
  if (!codes[from] || !codes[to]) return null;
  const r = document.createRange();
  r.setStart(codes[from], 0);
  r.setEnd(codes[to], codes[to].childNodes.length);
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

/* t: { page, call, check, shot, until, folder, root } */
async function run(t) {
  const { page, call, check, shot, until, folder } = t;
  const file = path.join(folder, INDENT.edit);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, BEFORE);
  for (const rel of [INDENT.write, INDENT.deep]) fs.rmSync(path.join(folder, rel), { force: true });
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (name) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', name);
  const clipWas = await call('return await vscode.env.clipboard.readText();').catch(() => '');
  await theme(THEMES[0][0]);
  const c = await common.open(t, 'shared-indent');
  if (!c) { await theme(themeWas === undefined ? null : themeWas).catch(() => {}); return; }
  try {
    const layout = (left) => call('await vscode.commands.executeCommand("vscode.setEditorLayout", { orientation: 0, groups: [{ size: arg }, { size: 1 - arg }] }); return true;', left);
    const area = await page.evaluate((s) => { const e = document.querySelector(s); return e ? e.getBoundingClientRect().width : 0; }, common.EDITOR);
    const frameWidth = async () => { const fe = c.f ? await c.f.frameElement().catch(() => null) : null; const b = fe ? await fe.boundingBox() : null; return b ? Math.round(b.width) : 0; };
    /* The chat's group the share of the editor area that leaves its page `px` wide, an empty group beside it; laid out
       once the frame has its new width and the page inside it has taken it. */
    const sizeTo = async (px) => {
      let share = area > 0 ? Math.min(0.8, Math.max(0.15, px / area)) : 0.3;
      let w = 0;
      for (let i = 0; i < 4; i++) {
        const was = await frameWidth();
        await layout(share);
        w = await until(async () => {
          await c.again(5000);
          const fw = await frameWidth();
          const iw = c.f ? await c.f.evaluate(() => innerWidth) : 0;
          return fw && iw === fw && (fw !== was || Math.abs(fw - px) <= 1) ? iw : null;
        }, 15000, 100) || (c.f ? await c.f.evaluate(() => innerWidth) : 0);
        if (!w || Math.abs(w - px) <= 1) break;
        share = Math.min(0.8, Math.max(0.15, share * px / w));
      }
      return w;
    };
    const linesIn = async (has, want) => (await until(async () => { const v = await c.f.evaluate(readLines, has); return v && want(v) ? v : null; }, 20000, 200)) || c.f.evaluate(readLines, has);

    const got = await sizeTo(WIDTH);
    check(Math.abs(got - WIDTH) <= 2, `the chat's page is about ${WIDTH} pixels wide`, got);
    await c.send('[turn:claude-shared-indent]');
    const ended = await c.ended(DONE);
    check(!!ended, 'the turn ends with its reply', ended && ended.log.slice(-300));
    common.drewCleanly(check, ended, 'the rows with indented lines');

    /* One line's indent: its first `chars` characters take no room, its first row starts `first` columns in and the
       rows it wraps onto `hang` + 2, padded or not. */
    const judge = (tag, l, { chars, first, hang, padded, whole }) => {
      check(!!l && l.text === whole, `${tag}: its whole text is still there`, l && { text: l.text, whole });
      check(!!l && !!l.shared && l.shared.chars === chars && l.shared.first && near(l.shared.width, 0) && l.shared.size === '0px' && l.shared.tab === '0' && l.shared.wraps === 'pre',
        `${tag}: its first ${chars} characters are in an element of no width at size 0, tabs 0 wide, kept as they are`, l && l.shared);
      check(!!l && l.hang === String(hang) && l.padded === padded, `${tag}: its hang is ${hang} columns, ${padded ? '' : 'not '}its own indent drawn as room`, l && { hang: l.hang, padded: l.padded });
      const ch = l ? l.ch : 0;
      check(!!l && near(l.padding, (hang + 2) * ch) && near(l.indent, padded ? -2 * ch : -(hang + 2) * ch) && l.rows.length >= 1 && near(l.rows[0], first * ch),
        `${tag}: its first row starts ${first} columns in`, l && { rows: l.rows, padding: l.padding, indent: l.indent, ch });
      if (l && l.rows.length > 1) check(l.rows.slice(1).every((x) => near(x, (hang + 2) * ch)), `${tag}: the rows it wraps onto start ${hang + 2} columns in`, l.rows);
    };

    for (const [name, tag] of THEMES) {
      if (tag !== 'dark') await theme(name);
      // SI1. The Edit: the 16 spaces its four lines share take no room; the added line, padded, wraps 2 columns in.
      await c.f.evaluate(bringIn, 'unit_price_in_cents');
      const e = await linesIn('unit_price_in_cents', (v) => v.theme === tag && v.lines.length === 4);
      const [above, del, add, below] = e ? e.lines : [];
      check(!!e && [above, del, add, below].map((l) => l && l.kind).join('') === ' -+ ', `${tag}: the Edit's row draws the line above, the removed line, the added line and the line below`, e && e.lines.map((l) => [l.kind, l.text]));
      judge(`${tag}: the line above`, above, { chars: 16, first: 0, hang: 0, padded: false, whole: `${' '.repeat(16)}count = item.count` });
      judge(`${tag}: the removed line`, del, { chars: 16, first: 0, hang: 0, padded: false, whole: INDENT.old });
      judge(`${tag}: the added line`, add, { chars: 16, first: 0, hang: 0, padded: true, whole: INDENT.new });
      check(!!add && add.rows.length >= 2, `${tag}: the added line wraps at ${WIDTH}px`, add && add.rows);
      judge(`${tag}: the line below`, below, { chars: 16, first: 0, hang: 0, padded: false, whole: `${' '.repeat(16)}self.sums["grocery"] += amount` });

      // SI2. The first Write: 4 spaces shared; the second line's own 4 drawn as room, its first row 4 in, its others 6.
      await c.f.evaluate(bringIn, 'garden_and_patio');
      const w = await linesIn('garden_and_patio', (v) => v.theme === tag && v.lines.length === 2);
      judge(`${tag}: the Write's first line`, w && w.lines[0], { chars: 4, first: 0, hang: 0, padded: false, whole: INDENT.first });
      judge(`${tag}: the Write's second line`, w && w.lines[1], { chars: 8, first: 4, hang: 4, padded: true, whole: INDENT.second });
      check(!!w && w.lines[1].rows.length >= 3, `${tag}: the second line wraps onto several rows at ${WIDTH}px`, w && w.lines[1].rows);

      // SI3. The second Write: 2 spaces shared; the second line's own 12 are over 8 and stay, its others 10 in.
      await c.f.evaluate(bringIn, 'the_quite_long_identifier_name_here');
      const d = await linesIn('the_quite_long_identifier_name_here', (v) => v.theme === tag && v.lines.length === 2);
      judge(`${tag}: the deep Write's first line`, d && d.lines[0], { chars: 2, first: 0, hang: 0, padded: false, whole: INDENT.start });
      judge(`${tag}: the deep Write's second line`, d && d.lines[1], { chars: 2, first: 0, hang: 8, padded: false, whole: INDENT.far });

      await c.f.evaluate(bringIn, 'unit_price_in_cents');
      await c.f.locator('#log').hover({ position: { x: 4, y: 4 } }).catch(() => {});
      if (tag === 'dark') {
        await shot('claude-shared-indent-01-dark-393', { features: ['claude-shared-indent'], part: common.EDITOR,
          expect: 'A Claude Code conversation in a dark theme, its page about 393 pixels wide. The row "Edit ledger.py": four numbered lines, "count = item.count", the removed "amount = price * count" in a red band, the added "amount = item.unit_price_in_cents *" in a green band with "item.count_in_the_basket / 100" on a second row two characters to the right, and "self.sums["grocery"] += amount", each line\'s text right after its sign, with no blank space before it. Under it the row "Write snippet.py": "def total(self):" right after its number, then line 2 starting four characters further right with "return", its following rows six characters right of the column. Not: the lines pushed sixteen (or four) characters to the right by their shared indent.' });
      } else {
        await shot('claude-shared-indent-02-light-393', { features: ['claude-shared-indent'], part: common.EDITOR,
          expect: 'The same conversation in a light theme, the page about 393 pixels wide. The row "Edit ledger.py": its four lines with no blank space before their text, the added line in green over two rows, its second row two characters in. Under it "Write snippet.py": "def total(self):" at the left of the column and line 2 four characters in, its following rows six characters in. Not: a gap of sixteen or four characters before the lines\' text.' });
      }
    }

    // SI4. Copied, the lines give their whole text, the indent that takes no room with it.
    const key = process.platform === 'darwin' ? 'Meta+C' : 'Control+C';
    const copied = async (has, from, to) => {
      await call('await vscode.env.clipboard.writeText(arg); return true;', 'nothing copied yet');
      await c.f.getByText(DONE, { exact: true }).last().click();
      const sel = await c.f.evaluate(selectLines, { has, from, to });
      await page.keyboard.press(key);
      const got = await until(async () => { const v = await call('return await vscode.env.clipboard.readText();'); return v !== 'nothing copied yet' ? v : null; }, 10000, 100);
      await c.f.evaluate(() => getSelection().removeAllRanges());
      return { sel, got };
    };
    const one = await copied('unit_price_in_cents', 2, 2);
    check(one.got === INDENT.new, 'the added line copied: its whole text, its 16 spaces of indent first', one);
    const two = await copied('garden_and_patio', 0, 1);
    /* Chromium puts a copied selection on the clipboard with CRLF line breaks on Windows. */
    const eol = process.platform === 'win32' ? '\r\n' : '\n';
    check(two.got === `${INDENT.first}${eol}${INDENT.second}`, 'the Write\'s two lines copied: their whole text, each with its indent', two);
  } finally {
    await theme(themeWas === undefined ? null : themeWas).catch(() => {});
    await call('await vscode.env.clipboard.writeText(arg); return true;', clipWas || '').catch(() => {});
    await call('await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;').catch(() => {});
    await c.close();
  }
}

module.exports = { run, readLines };
