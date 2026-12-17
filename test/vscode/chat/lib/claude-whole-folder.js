// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Claude Code row whose folder is written whole from the root, for test/vscode/chat/run.js, on the stand-in claude
 * program (lib/t3-replies-common.js, helper/stand-in-turns/claude-whole-folder.js), as the Claude Code panel's new look
 * lays it out (chat/media/claude-whole-folder.css, claude-status-room.js), on a page about WIDTH pixels wide, in Dark
 * 2026 and Light 2026:
 *   a short folder outside the workspace   on the file's name's line, 6px after the name, to the row's right end; the
 *                                          row's words ("lines 1-5", "+1 −1" and its caret) at the end of that line
 *   a long one                             from the start of the next line, 1px short of the row's width, on more than
 *                                          one line; the row's words at the end of its first line
 *   one that fits after the name only      on the next line: the room its first line keeps for the row's words counts
 *   without that room                      when the row decides; one 4px shorter than the room allows on the name's line
 * The room is the panel's: a Read's lines their width and 4px, at least 6em; 6em for a Read with no words; a change's
 * counts their width, the arrow's icon and 12px. No folder's words run into the room. A file in the workspace keeps its
 * row. The theme, the layout and the tab are put back as they were.
 */
const fs = require('fs');
const path = require('path');
const common = require('./t3-replies-common');
const { textOf } = require('../helper/stand-in-turns/claude-whole-folder');
const { pointerAway } = require('./pointer-away');

const WIDTH = 820;
const THEMES = [['Dark 2026', 'dark'], ['Light 2026', 'light']];
/* How far two lengths may be apart and still be the same. */
const NEAR = 0.5;
/* How far inside or outside the room a folder made to test it is. */
const MARGIN = 4;
const DONE = 'Read and edited the files outside the workspace.';
const DONE2 = 'Read the two files at the edge of the room.';
const LONG = ['quarterly-ledgers-archive', 'finance-department-shared-records', 'regional-offices-north-america',
  'reconciled-statements-and-supporting-schedules', 'fiscal-year-twenty-twenty-six'];

/* The page's theme, its chat's text size, the panel's quiet ink, and for each call row its parts and where they are. */
function readRows() {
  const r2 = (n) => Math.round(n * 100) / 100;
  const box = (e) => { const b = e.getBoundingClientRect(); return { left: r2(b.left), right: r2(b.right), top: r2(b.top), bottom: r2(b.bottom), width: r2(b.width), height: r2(b.height) }; };
  /* The boxes of the words of `e` on screen, one per line. */
  const lines = (e) => {
    const rg = document.createRange();
    rg.selectNodeContents(e);
    const by = new Map();
    for (const r of rg.getClientRects()) {
      if (r.width < 0.5) continue;
      const k = Math.round(r.top);
      const was = by.get(k);
      by.set(k, was ? { left: Math.min(was.left, r.left), right: Math.max(was.right, r.right), top: k } : { left: r.left, right: r.right, top: k });
    }
    return [...by.values()].sort((a, b) => a.top - b.top).map((l) => ({ left: r2(l.left), right: r2(l.right), top: l.top }));
  };
  const colour = (v) => { const p = document.createElement('span'); p.style.color = v; document.body.append(p); const c = getComputedStyle(p).color; p.remove(); return c; };
  const cls = document.body.classList;
  return { theme: cls.contains('vscode-high-contrast') ? 'high-contrast' : cls.contains('vscode-light') ? 'light' : 'dark', width: innerWidth,
    chat: parseFloat(getComputedStyle(document.body).getPropertyValue('--vscode-chat-font-size')) || 13, quiet: colour('var(--cc-quiet)'),
    rows: [...document.querySelectorAll('#log .tool.tl')].map((row) => {
      const head = row.querySelector(':scope > .tool-head');
      const lead = head && head.querySelector(':scope > .tool-lead');
      if (!lead) return null;
      const hs = getComputedStyle(head);
      const hb = head.getBoundingClientRect();
      const dir = head.querySelector(':scope > .tool-dir');
      const bdi = dir && dir.querySelector('bdi');
      const st = head.querySelector(':scope > .tool-state');
      const caret = st && st.querySelector(':scope > .ended-caret');
      const chev = head.querySelector(':scope > .chev');
      const before = bdi ? getComputedStyle(bdi, '::before') : null;
      const ss = st ? getComputedStyle(st) : null;
      return { tool: row.dataset.tool, file: (head.querySelector('.tool-summary') || {}).textContent || '',
        content: { left: r2(hb.left + parseFloat(hs.paddingLeft)), right: r2(hb.right - parseFloat(hs.paddingRight)) },
        lead: box(lead), room: head.style.getPropertyValue('--status-room'),
        dir: dir && !dir.hidden ? { box: box(dir), whole: dir.hasAttribute('data-whole'), text: bdi ? bdi.textContent : dir.textContent, lines: bdi ? lines(bdi) : [],
          size: parseFloat(getComputedStyle(dir).fontSize), reserved: before && before.float === 'right' ? parseFloat(before.width) : 0,
          font: bdi ? `${getComputedStyle(bdi).fontWeight} ${getComputedStyle(bdi).fontSize} ${getComputedStyle(bdi).fontFamily}` : '' } : null,
        state: st && st.textContent ? { text: st.textContent, box: box(st), position: ss.position, size: parseFloat(ss.fontSize), color: ss.color, figures: ss.fontVariantNumeric } : null,
        caret: caret ? box(caret) : null, chev: chev && !chev.hidden && getComputedStyle(chev).display !== 'none' ? box(chev) : null };
    }).filter(Boolean) };
}

/* The width of each of `texts` in font `font` on the page, from its canvas. */
function widths(arg) {
  const ctx = document.createElement('canvas').getContext('2d');
  ctx.font = arg.font;
  return arg.texts.map((t) => ctx.measureText(t).width);
}

/* t: { page, call, check, shot, until, folder, root } */
async function run(t) {
  const { page, call, check, shot, until, folder, root } = t;
  const short = path.join(root, 'wf-out');
  const long = path.join(short, ...LONG);
  const inside = path.join(folder, 'ledger', 'notes.txt');
  for (const d of [short, long, path.dirname(inside)]) fs.mkdirSync(d, { recursive: true });
  for (const f of [path.join(short, 'notes.txt'), path.join(long, 'deep.txt'), inside]) fs.writeFileSync(f, textOf());
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (name) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', name);
  const c = await common.open(t, 'whole-folder');
  if (!c) return;
  try {
    /* The chat's group the share of the editor area that leaves its page WIDTH wide, an empty group beside it; each
       time it waits for the page to take its new width. */
    const layout = (left) => call('await vscode.commands.executeCommand("vscode.setEditorLayout", { orientation: 0, groups: [{ size: arg }, { size: 1 - arg }] }); return true;', left);
    const widthNow = () => c.f.evaluate(() => innerWidth).catch(() => 0);
    const area = await page.evaluate(() => { const e = document.querySelector('#workbench\\.parts\\.editor'); return e ? e.getBoundingClientRect().width : 0; });
    let share = area > 0 ? Math.min(0.9, Math.max(0.15, WIDTH / area)) : 0.6;
    for (let i = 0; i < 4; i++) {
      const was = await widthNow();
      await layout(share);
      const w = await until(async () => { const n = await widthNow(); return n && (n !== was || Math.abs(n - WIDTH) <= 1) ? n : null; }, 10000, 100) || await widthNow();
      if (!w || Math.abs(w - WIDTH) <= 1) break;
      share = Math.min(0.9, Math.max(0.15, share * WIDTH / w));
    }
    await c.again();
    const calls = [{ tool: 'Read', path: path.join(short, 'notes.txt'), limit: 5 }, { tool: 'Read', path: path.join(short, 'notes.txt') },
      { tool: 'Read', path: path.join(long, 'deep.txt'), limit: 5 }, { tool: 'Read', path: inside, limit: 5 },
      { tool: 'Edit', path: path.join(short, 'notes.txt') }, { tool: 'Edit', path: path.join(long, 'deep.txt') },
      { tool: 'Edit', path: path.join(short, 'notes.txt'), fails: true }];
    await c.send(`[turn:claude-whole-folder] ${JSON.stringify({ calls, done: DONE })}`);
    const ended = await c.ended(DONE);
    check(!!ended, 'the turn of four Reads and three Edits, of files outside the workspace and one in it, ends', ended && ended.log.slice(-400));
    common.drewCleanly(check, ended, 'the rows of files outside the workspace');
    const near = (a, b) => typeof a === 'number' && typeof b === 'number' && Math.abs(a - b) <= NEAR;
    const icon = (chat) => Math.min(24, Math.max(10, Math.floor((chat - 1) / 2) * 2));

    /* Checks that row `r` has a whole folder on the name's line (`same`) or from the next, 1px short of the row. */
    const placed = (r, same, what) => {
      const d = r.dir;
      if (!check(!!d && d.whole, `${what}: its folder is written whole from the root`, r)) return false;
      if (same) {
        check(d.box.top < r.lead.bottom - 5 && near(d.box.left, r.lead.right + 6) && near(d.box.right, r.content.right),
          `${what}: its folder is on the file's name's line, 6px after the name, to the row's right end`, { dir: d.box, lead: r.lead, content: r.content });
      } else {
        check(d.box.top >= r.lead.bottom - NEAR && near(d.box.left, r.content.left) && near(d.box.right, r.content.right - 1) && d.lines.length >= 1,
          `${what}: its folder starts the next line, 1px short of the row's width`, { dir: d.box, lead: r.lead, content: r.content, lines: d.lines.length });
      }
      const first = d.lines[0];
      check(!!first && first.right <= d.box.right - d.reserved + NEAR, `${what}: its folder's first line keeps the room at its end free`, { first, dir: d.box, reserved: d.reserved });
      return true;
    };
    /* Checks that row `r`'s words `words` stand at the end of its folder's first line, `inset` in from its right edge:
       their middle on that line's, whose height is 1.5 times the size both are in. */
    const atEnd = (r, words, inset, what, quiet, size) => {
      const s = r.state;
      check(!!s && s.text === words && s.position === 'absolute' && near(s.box.right, r.dir.box.right - inset) && near((s.box.top + s.box.bottom) / 2, r.dir.box.top + 0.75 * r.dir.size),
        `${what}: "${words}" ends ${inset ? `${inset}px in from` : 'at'} the folder's right edge, on its first line`, { state: s, dir: r.dir && r.dir.box });
      check(!!s && s.box.width <= r.dir.reserved + NEAR && r.dir.lines[0].right <= s.box.left + NEAR, `${what}: "${words}" stands in the room its folder keeps, clear of the folder's words`,
        { state: s && s.box, reserved: r.dir.reserved, first: r.dir.lines[0] });
      if (quiet) check(!!s && near(s.size, size) && s.color === quiet && s.figures === 'tabular-nums', `${what}: in the row's small words, the panel's quiet ink, figures of one width`, { state: s, quiet });
      else check(!!s && near(s.size, size), `${what}: in the row's small size`, s);
    };

    let edge = null;
    for (const [name, tag] of THEMES) {
      await theme(name);
      await c.again();
      const got = await until(async () => { const v = await c.f.evaluate(readRows).catch(() => null); return v && v.theme === tag && v.rows.length >= calls.length ? v : null; }, 20000, 300)
        || await c.f.evaluate(readRows);
      check(got.theme === tag && got.rows.length >= calls.length && Math.abs(got.width - WIDTH) <= 2, `${name}: the page is in the theme, about ${WIDTH} pixels wide, with a row for each call`,
        { theme: got.theme, rows: got.rows.length, width: got.width });
      const size = got.chat * 12 / 13;
      const [rLines, rNone, rLong, rInside, eShort, eLong, eFail] = got.rows;
      const lineRoom = /^max\(6em, (\d+\.\d\d)em \+ 4px\)$/;
      if (placed(rLines, true, `${name}: the Read of a file in a short folder outside the workspace, limit 5`)) {
        atEnd(rLines, 'lines 1-5', 0, `${name}: that Read`, got.quiet, size);
        const m = lineRoom.exec(rLines.room);
        check(!!m && near(rLines.dir.reserved, Math.max(6 * size, Number(m && m[1]) * size + 4)), `${name}: that Read's room is its lines' width and 4px, at least 6em`, { room: rLines.room, reserved: rLines.dir.reserved, size });
      }
      if (placed(rNone, true, `${name}: the Read of that file with no limit`)) {
        check(!rNone.state && rNone.room === '' && near(rNone.dir.reserved, 6 * size), `${name}: that Read says nothing at its right and keeps 6em at the end of its folder's line`, { state: rNone.state, room: rNone.room, reserved: rNone.dir.reserved });
      }
      if (placed(rLong, false, `${name}: the Read of a file in a long folder outside the workspace, limit 5`)) {
        check(rLong.dir.lines.length >= 2, `${name}: that folder takes more than one line`, rLong.dir.lines);
        atEnd(rLong, 'lines 1-5', 0, `${name}: that Read`, got.quiet, size);
      }
      check(!!rInside.dir && !rInside.dir.whole && !!rInside.state && rInside.state.position === 'relative' && rInside.room === '',
        `${name}: the Read of a file in the workspace keeps its row: its folder after the name, its words in the row's flow, no room of its own`, rInside);
      const changeRoom = /^calc\((\d+\.\d\d)em \+ 0em \+ clamp\(10px, round\(down, var\(--vscode-chat-font-size, 13px\) - 1px, 2px\), 24px\) \+ 12px\)$/;
      for (const [r, same, what] of [[eShort, true, 'the Edit of the file in the short folder'], [eLong, false, 'the Edit of the file in the long folder']]) {
        if (!placed(r, same, `${name}: ${what}`)) continue;
        atEnd(r, '+1 −1', 15, `${name}: ${what}`, got.quiet, size);
        check(!!r.caret && near(r.caret.left, r.state.box.right + 3) && near(r.caret.right, r.dir.box.right), `${name}: ${what}: its caret 3px after the counts, its right edge at the folder's`,
          { caret: r.caret, state: r.state && r.state.box, dir: r.dir.box });
        const m = changeRoom.exec(r.room);
        check(!!m && near(r.dir.reserved, Number(m && m[1]) * size + icon(got.chat) + 12), `${name}: ${what}: its room is the counts' width, the arrow's icon and 12px`, { room: r.room, reserved: r.dir.reserved });
      }
      /* A failed Edit: the pill Failed, and the new look's caret in its button 3px after it, its right edge at the
         folder's (claude-ended-fold.css, claude-whole-folder.css), the room the pill's width, its em, the arrow's icon
         and 12px. */
      if (eFail && placed(eFail, true, `${name}: the failed Edit of the file in the short folder`)) {
        atEnd(eFail, 'Failed', 15, `${name}: the failed Edit`, '', size);
        check(!!eFail.caret && !eFail.chev && near(eFail.caret.left, eFail.state.box.right + 3) && near(eFail.caret.right, eFail.dir.box.right),
          `${name}: the failed Edit's caret is 3px after Failed, its right edge at the folder's, and no other arrow`, { caret: eFail.caret, chev: eFail.chev, state: eFail.state && eFail.state.box, dir: eFail.dir.box });
        const m = /^calc\((\d+\.\d\d)em \+ 1em \+ clamp\(10px, round\(down, var\(--vscode-chat-font-size, 13px\) - 1px, 2px\), 24px\) \+ 12px\)$/.exec(eFail.room);
        check(!!m && near(eFail.dir.reserved, Number(m && m[1]) * size + size + icon(got.chat) + 12), `${name}: the failed Edit's room is the pill's width, its em, the arrow's icon and 12px`, { room: eFail.room, reserved: eFail.dir.reserved });
      } else check(!!eFail, `${name}: a row for the failed Edit`, got.rows.length);
      if (tag === 'dark') edge = { content: rLines.content, start: rLines.dir.box.left, reserved: rLines.dir.reserved, font: rLines.dir.font };

      await pointerAway(page, c.f, until);
      await c.f.evaluate(() => { const log = document.getElementById('log'); if (log) log.scrollTop = 0; });
      await until(() => c.f.evaluate(() => { const log = document.getElementById('log'); return !!log && log.scrollTop === 0; }), 5000, 100);
      const opts = { features: ['claude-whole-folder'], part: common.EDITOR,
        expect: `A Claude Code conversation in ${name}, its page about ${WIDTH} pixels wide on the left, an empty group on the right. The log scrolled to its top: the message, then "Read notes.txt" with, on the same line in smaller grey words, its folder from the root to "wf-out", and "lines 1-5" at the row's right end; "Read notes.txt" the same with nothing at its right; "Read deep.txt" alone on its line, its folder from the root on the lines under it, broken after slashes, the first line ending well before the row's right end where "lines 1-5" stands; "Read notes.txt ledger" with "lines 1-5" at its right; "Edit notes.txt" with its folder on the same line, "+1 −1" and a small caret at the right end, and its change under it; then, as far as the page shows, "Edit deep.txt" with its folder on the lines under it and "+1 −1" and the caret at the end of the folder's first line, and a third "Edit notes.txt" with its folder on the same line and the pill "Failed" with a small caret after it at the right end, the error and its change under it. Not: a folder from the root on a line of its own under a name that has room for it, nor "lines 1-5" or "+1 −1" on the name's line above a folder on the next, nor a folder's words under or touching those words, nor a second arrow after the failed Edit's caret.` };
      if (tag === 'dark') await shot('claude-whole-folder-01-dark', opts);
      else await shot('claude-whole-folder-02-light', opts);
    }

    /* At the edge of the room: a folder that fits after the name only without it goes to the next line, one MARGIN px
       shorter than the room allows stays on the name's line. Their words, the short folder and a run of "m", are
       measured in the folder's font on the page. */
    if (edge) {
      await theme('Dark 2026');
      await c.again();
      const most = edge.content.right - edge.start - edge.reserved;
      const base = path.join(short, 'e-');
      const texts = Array.from({ length: 120 }, (_, i) => `${base}${'m'.repeat(i + 1)}`);
      const w = await c.f.evaluate(widths, { font: edge.font, texts });
      const pick = (lo, hi) => { const i = w.findIndex((x) => x > lo && x < hi); return i < 0 ? null : texts[i]; };
      const over = pick(most + MARGIN, most + edge.reserved - MARGIN);
      const under = [...texts].reverse().find((_, i) => w[texts.length - 1 - i] < most - MARGIN) || null;
      if (check(!!over && !!under, 'folders just past the room and just short of it can be made for this page', { most, reserved: edge.reserved, widths: [w[0], w[w.length - 1]] })) {
        for (const d of [over, under]) { fs.mkdirSync(d, { recursive: true }); fs.writeFileSync(path.join(d, 'notes.txt'), textOf()); }
        await c.send(`[turn:claude-whole-folder] ${JSON.stringify({ calls: [{ tool: 'Read', path: path.join(over, 'notes.txt'), limit: 5 }, { tool: 'Read', path: path.join(under, 'notes.txt'), limit: 5 }], done: DONE2 })}`);
        const second = await c.ended(DONE2);
        check(!!second, 'the turn of the two Reads at the edge of the room ends', second && second.log.slice(-400));
        const got = await c.f.evaluate(readRows);
        const rOver = got.rows.find((r) => r.dir && r.dir.text === over);
        const rUnder = got.rows.find((r) => r.dir && r.dir.text === under);
        if (rOver && placed(rOver, false, 'a Read whose folder fits after the name only without the room')) {
          check(rOver.dir.lines.length === 1, 'that folder is one line on its own line', rOver.dir.lines);
          atEnd(rOver, 'lines 1-5', 0, 'that Read', got.quiet, got.chat * 12 / 13);
        } else check(!!rOver, 'a row for the Read whose folder fits after the name only without the room', got.rows.map((r) => r.dir && r.dir.text));
        if (rUnder && placed(rUnder, true, `a Read whose folder is ${MARGIN}px shorter than the room allows`)) atEnd(rUnder, 'lines 1-5', 0, 'that Read', got.quiet, got.chat * 12 / 13);
        else check(!!rUnder, 'a row for the Read whose folder is shorter than the room allows', got.rows.map((r) => r.dir && r.dir.text));
      }
    }
  } finally {
    await theme(themeWas === undefined ? null : themeWas).catch(() => {});
    await call('await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;').catch(() => {});
    await c.close();
  }
}

module.exports = { run, readRows };
