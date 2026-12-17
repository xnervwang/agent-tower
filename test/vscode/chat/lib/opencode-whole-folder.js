// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * An OpenCode row whose folder is written whole from the root, for test/vscode/chat/run.js, on the run's fake backend
 * (lib/opencode-turns.js), laid out as a Claude Code row's is (lib/claude-whole-folder.js; chat/media/
 * claude-whole-folder.css, claude-status-room.js), on a page about WIDTH pixels wide, in Dark 2026 and Light 2026:
 *   a short folder outside the workspace   on the file's name's line, 6px after the name, to the row's right end; an
 *                                          edit's counts ("+1 −1") at the end of that line
 *   a long one                             from the start of the next line, 1px short of the row's width, on more than
 *                                          one line; an edit's counts at the end of its first line
 *   one that fits after the name only      on the next line: the room its first line keeps for the row's words counts
 *   without that room                      when the row decides; one 4px shorter than the room allows on the name's line
 * The room is the panel's: 6em for a read, which has no words on an OpenCode page; an edit's counts their width, the
 * arrow's icon where one follows them and 12px. No folder's words run into the room. A file in the workspace keeps its
 * row. The calls are OpenCode's, in lower case (read, edit). The theme, the layout and the tab are put back as they were.
 */
const fs = require('fs');
const path = require('path');
const oc = require('./opencode-turns');
const { readRows } = require('./claude-whole-folder');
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
const textOf = () => `${Array.from({ length: 12 }, (_, i) => `entry ${i + 1}`).join('\n')}\n`;
let seq = 0;
/* The steps of a read of `file` and of an edit of it that changes one line ("+1 −1"). */
const readOf = (file) => { const id = `ow-${++seq}`; return [{ type: 'toolCall', id, name: 'read', input: { filePath: file, limit: 5 } },
  { type: 'toolResult', id, content: '<file>\n00001| entry 1\n</file>', isError: false }]; };
const editOf = (file) => { const id = `ow-${++seq}`; return [{ type: 'toolCall', id, name: 'edit', input: { filePath: file, oldString: 'entry 2', newString: 'entry two' } },
  { type: 'toolResult', id, content: 'Edit applied successfully.', isError: false }]; };

/* The width of each of `texts` in font `font` on the page, from its canvas. */
function widths(arg) {
  const ctx = document.createElement('canvas').getContext('2d');
  ctx.font = arg.font;
  return arg.texts.map((t) => ctx.measureText(t).width);
}

/* t: { page, call, check, shot, until, folder, root } */
async function run(t) {
  const { page, call, check, shot, until, folder, root } = t;
  const short = path.join(root, 'ow-out');
  const long = path.join(short, ...LONG);
  const inside = path.join(folder, 'ow-ledger', 'notes.txt');
  for (const d of [short, long, path.dirname(inside)]) fs.mkdirSync(d, { recursive: true });
  for (const f of [path.join(short, 'notes.txt'), path.join(long, 'deep.txt'), inside]) fs.writeFileSync(f, textOf());
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (name) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', name);
  const c = await oc.open(t);
  if (!c) return;
  try {
    /* The chat's group the share of the editor area that leaves its page WIDTH wide, an empty group beside it. */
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
    await c.play([...readOf(path.join(short, 'notes.txt')), ...readOf(path.join(long, 'deep.txt')), ...readOf(inside),
      ...editOf(path.join(short, 'notes.txt')), ...editOf(path.join(long, 'deep.txt'))], DONE, 'Read and edit the files outside the workspace.');
    const ended = await c.ended(DONE);
    check(!!ended, 'the turn of three reads and two edits, of files outside the workspace and one in it, ends', ended && ended.log.slice(-400));
    oc.drewCleanly(check, ended, 'the rows of files outside the workspace');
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
    /* Checks that an edit's row `r` has its counts at the end of its folder's first line: their right edge at the
       folder's, or, where an arrow follows them, the arrow's 3px after them at the folder's; their middle on that line's,
       whose height is 1.5 times the size both are in; in the room the folder keeps, clear of its words. */
    const countsAtEnd = (r, what, quiet, size) => {
      const s = r.state;
      const end = r.chev || r.caret;
      check(!!s && s.text === '+1 −1' && s.position === 'absolute' && (end ? near(end.right, r.dir.box.right) && near(end.left, s.box.right + 3) : near(s.box.right, r.dir.box.right))
        && near((s.box.top + s.box.bottom) / 2, r.dir.box.top + 0.75 * r.dir.size),
      `${what}: "+1 −1" ends at the folder's right edge, or 3px before the arrow that ends there, on its first line`, { state: s, end, dir: r.dir && r.dir.box });
      check(!!s && s.box.width <= r.dir.reserved + NEAR && r.dir.lines[0].right <= s.box.left + NEAR, `${what}: "+1 −1" stands in the room its folder keeps, clear of the folder's words`,
        { state: s && s.box, reserved: r.dir.reserved, first: r.dir.lines[0] });
      check(!!s && near(s.size, size) && s.color === quiet && s.figures === 'tabular-nums', `${what}: in the row's small words, the panel's quiet ink, figures of one width`, { state: s, quiet });
    };

    let edge = null;
    for (const [name, tag] of THEMES) {
      await theme(name);
      await c.again();
      const got = await until(async () => { const v = await c.f.evaluate(readRows).catch(() => null); return v && v.theme === tag && v.rows.length >= 5 ? v : null; }, 20000, 300)
        || await c.f.evaluate(readRows);
      check(got.theme === tag && got.rows.length >= 5 && Math.abs(got.width - WIDTH) <= 2, `${name}: the OpenCode page is in the theme, about ${WIDTH} pixels wide, with a row for each call`,
        { theme: got.theme, rows: got.rows.length, width: got.width });
      const size = got.chat * 12 / 13;
      const [rShort, rLong, rInside, eShort, eLong] = got.rows;
      if (placed(rShort, true, `${name}: the read of a file in a short folder outside the workspace`)) {
        check(!rShort.state && rShort.room === '' && near(rShort.dir.reserved, 6 * size), `${name}: that read says nothing at its right and keeps 6em at the end of its folder's line`,
          { state: rShort.state, room: rShort.room, reserved: rShort.dir.reserved });
      }
      if (placed(rLong, false, `${name}: the read of a file in a long folder outside the workspace`)) {
        check(rLong.dir.lines.length >= 2, `${name}: that folder takes more than one line`, rLong.dir.lines);
      }
      check(!!rInside && !!rInside.dir && !rInside.dir.whole && rInside.room === '',
        `${name}: the read of a file in the workspace keeps its row: its folder after the name, no room of its own`, rInside);
      const changeRoom = /^calc\((\d+\.\d\d)em \+ 0em \+ (clamp\(10px, round\(down, var\(--vscode-chat-font-size, 13px\) - 1px, 2px\), 24px\)|0px) \+ 12px\)$/;
      for (const [r, same, what] of [[eShort, true, 'the edit of the file in the short folder'], [eLong, false, 'the edit of the file in the long folder']]) {
        if (!r || !placed(r, same, `${name}: ${what}`)) continue;
        countsAtEnd(r, `${name}: ${what}`, got.quiet, size);
        const m = changeRoom.exec(r.room);
        check(!!m && near(r.dir.reserved, Number(m[1]) * size + (m[2] === '0px' ? 0 : icon(got.chat)) + 12),
          `${name}: ${what}: its room is the counts' width, the arrow's icon where one follows them, and 12px`, { room: r.room, reserved: r.dir.reserved });
      }
      if (tag === 'dark') edge = { content: rShort.content, start: rShort.dir.box.left, reserved: rShort.dir.reserved, font: rShort.dir.font };

      await pointerAway(page, c.f, until);
      await c.f.evaluate(() => { const log = document.getElementById('log'); if (log) log.scrollTop = 0; });
      await until(() => c.f.evaluate(() => { const log = document.getElementById('log'); return !!log && log.scrollTop === 0; }), 5000, 100);
      const opts = { features: ['opencode-whole-folder'], part: oc.EDITOR,
        expect: `An OpenCode conversation in ${name}, its page about ${WIDTH} pixels wide on the left, an empty group on the right. The log scrolled to its top: the message "Read and edit the files outside the workspace." (its last line, the turn it plays, folded under Show more), then a read row of notes.txt with, on the same line in smaller grey words, its folder from the root to "ow-out"; a read row of deep.txt alone on its line, its folder from the root on the lines under it, broken after slashes, the first line ending well before the row's right end; a read row of notes.txt in "ow-ledger"; an edit row of notes.txt with its folder on the same line and "+1 −1" at the right end; then, as far as the page shows, an edit row of deep.txt with its folder on the lines under it and "+1 −1" at the end of the folder's first line. Not: a folder from the root on a line of its own under a name that has room for it, nor "+1 −1" on the name's line above a folder on the next, nor a folder's words under or touching those words.` };
      if (tag === 'dark') await shot('opencode-whole-folder-01-dark', opts);
      else await shot('opencode-whole-folder-02-light', opts);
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
        await c.play([...readOf(path.join(over, 'notes.txt')), ...readOf(path.join(under, 'notes.txt'))], DONE2, 'Read the two files at the edge of the room.');
        const second = await c.ended(DONE2);
        check(!!second, 'the turn of the two reads at the edge of the room ends', second && second.log.slice(-400));
        const got = await c.f.evaluate(readRows);
        const rOver = got.rows.find((r) => r.dir && r.dir.text === over);
        const rUnder = got.rows.find((r) => r.dir && r.dir.text === under);
        if (rOver && placed(rOver, false, 'a read whose folder fits after the name only without the room')) {
          check(rOver.dir.lines.length === 1, 'that folder is one line on its own line', rOver.dir.lines);
        } else check(!!rOver, 'a row for the read whose folder fits after the name only without the room', got.rows.map((r) => r.dir && r.dir.text));
        if (rUnder) placed(rUnder, true, `a read whose folder is ${MARGIN}px shorter than the room allows`);
        else check(!!rUnder, 'a row for the read whose folder is shorter than the room allows', got.rows.map((r) => r.dir && r.dir.text));
      }
    }
  } finally {
    await theme(themeWas === undefined ? null : themeWas).catch(() => {});
    await call('await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;').catch(() => {});
    await c.close();
  }
}

module.exports = { run };
