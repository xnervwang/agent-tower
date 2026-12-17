// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The room at the right of a long command on Claude Code's command card, for test/vscode/chat/run.js on the stand-in
 * claude program (helper/stand-in-turns/claude-command-room.js), its page about 393 pixels wide, in Dark Modern, Light
 * Modern and Default High Contrast. As the Claude Code panel's, the command box sets no right padding but keeps a stable
 * 8px gutter for its own scrollbar, so a long command's words stop 9px inside the box's outer right edge (its 1px edge
 * and the gutter) whether or not the bar shows (media/claude-look.css, media/claude-command-cap.css):
 *   the box     8px of padding at the left of its words and none at the right, inside a 1px edge, and an 8px gutter:
 *               the words' area ends 9px inside the box's right edge and starts 9px inside its left
 *   the words   a run of digits longer than three of the box's lines wraps at the words' area's right edge: each of its
 *               full lines ends less than a character short of it, and none goes past it
 * Every length within half a pixel. The channel setting, the theme, the layout and the tab are put back as they were.
 */
const path = require('path');
const { kit, sentIn } = require('./t1-menu');
const { ROOM } = require('../helper/stand-in-turns/claude-command-room');
const SP = require('./screen-px');

const EDITOR = '#workbench\\.parts\\.editor';
const MESSAGE = '[turn:claude-command-room] Write the long line of digits.';
/* The chat's page this wide, as in a window of common size with an editor beside the chat. */
const WIDTH = 393;
const THEMES = Object.freeze([['dark', 'Default Dark Modern', 'vscode-dark'], ['light', 'Default Light Modern', 'vscode-light'],
  ['high contrast', 'Default High Contrast', 'vscode-high-contrast']]);

/* In the page: the open command card's box, where its words may go, and the lines of the run `digits` in it. */
function readRoom(digits) {
  const e = document.querySelector('.permission:not(.settled) .perm-what.mono');
  if (!e || !e.getClientRects().length) return null;
  const c = getComputedStyle(e), b = e.getBoundingClientRect();
  const edge = [parseFloat(c.borderLeftWidth), parseFloat(c.borderRightWidth)];
  const pad = [parseFloat(c.paddingLeft), parseFloat(c.paddingRight)];
  /* The width the box keeps for a scrollbar beside its padding. */
  const gutter = e.offsetWidth - e.clientWidth - edge[0] - edge[1];
  const area = { left: b.left + edge[0] + pad[0], right: b.right - edge[1] - gutter - pad[1] };
  let node = null;
  const walker = document.createTreeWalker(e, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) if (n.data.includes(digits)) { node = n; break; }
  if (!node) return { found: false };
  const at = node.data.indexOf(digits);
  const all = document.createRange();
  all.setStart(node, at);
  all.setEnd(node, at + digits.length);
  const by = new Map();
  for (const r of all.getClientRects()) {
    if (r.width < 0.5) continue;
    const k = Math.round(r.top);
    const was = by.get(k);
    by.set(k, was ? { left: Math.min(was.left, r.left), right: Math.max(was.right, r.right), top: k } : { left: r.left, right: r.right, top: k });
  }
  const one = document.createRange();
  one.setStart(node, at);
  one.setEnd(node, at + 1);
  return { found: true, innerWidth, box: { left: b.left, right: b.right, width: b.width }, edge, pad, gutter, overflow: [c.overflowX, c.overflowY], scrollbarGutter: c.scrollbarGutter,
    area, ch: one.getBoundingClientRect().width, lines: [...by.values()].sort((x, y) => x.top - y.top) };
}

/* A length as the screen draws it: within one screen pixel too where the window is zoomed out (screen-px.js). */
let PX = 1;
const near = (a, b, d = 0.5) => SP.near(a, b, PX, d);

/* t: { page, call, check, shot, until, sleep, folder, root } */
async function run(t) {
  PX = await SP.screenPx(t.page);
  const { page, call, check, shot, until, sleep, folder, root } = t;
  const k = kit(t);
  const was = await k.channels();
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (id) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', id);
  const layout = (left) => call('await vscode.commands.executeCommand("vscode.setEditorLayout", { orientation: 0, groups: [{ size: arg }, { size: 1 - arg }] }); return true;', left);
  const log = path.join(root, 'claude-command-room.jsonl');
  let id = '';
  try {
    await k.standIn('Stand-in command room', '', log);
    const trust = await k.trust(folder);
    check(!!trust && trust.trusted, 'the workspace folder is trusted for Claude Code, as Claude Code records it', trust);
    const c = await k.open();
    id = c.id;
    const f = c.f;
    if (!check(!!f && (await f.evaluate(() => document.body.dataset.agent)) === 'Claude Code', 'New Claude Code Conversation opens a Claude Code chat page in a tab of its own', c.id)) return;

    /* The chat's group the share of the editor area that leaves its page WIDTH wide, an empty group beside it. */
    const area = await page.evaluate((s) => { const e = document.querySelector(s); return e ? e.getBoundingClientRect().width : 0; }, EDITOR);
    let share = area > 0 ? Math.min(0.8, Math.max(0.15, WIDTH / area)) : 0.3;
    for (let i = 0; i < 3; i++) {
      await layout(share);
      const w = await until(async () => { const x = await f.evaluate(() => innerWidth); return Math.abs(x - share * area) < share * area * 0.2 ? x : null; }, 5000, 200) || await f.evaluate(() => innerWidth);
      if (Math.abs(w - WIDTH) <= 1) break;
      share = Math.min(0.8, Math.max(0.15, share * WIDTH / w));
    }

    const went = await k.send(f, log, MESSAGE);
    check(went && !!(await k.readIn(log, (w) => w.startsWith('[turn:claude-command-room]'))), 'the message goes to the stand-in program', sentIn(log));
    const first = await until(async () => { const x = await f.evaluate(readRoom, ROOM.digits); return x && x.found && x.lines.length ? x : null; }, 30000, 300);
    if (!check(!!first, 'the turn asks to run a command with a long run of digits in it', first || await f.evaluate(() => document.body.innerText.slice(-400)))) return;

    for (const [name, idOf, kind] of THEMES) {
      await theme(idOf);
      await until(async () => (await f.evaluate((x) => document.body.classList.contains(x), kind)) || null, 15000, 200);
      await sleep(400);
      const x = await f.evaluate(readRoom, ROOM.digits);
      check(near(x.pad[0], 8) && near(x.pad[1], 0) && near(x.edge[1], 1) && near(x.gutter, 8) && x.scrollbarGutter === 'stable',
        `the command box (${name}): 8px of padding at the left of its words and none at the right inside a 1px edge, and a stable 8px gutter for its scrollbar there`, { pad: x.pad, edge: x.edge, gutter: x.gutter, overflow: x.overflow, scrollbarGutter: x.scrollbarGutter });
      check(near(x.box.right - x.area.right, 9) && near(x.area.left - x.box.left, 9),
        `the command box (${name}): its words' area ends 9px inside its right edge, as on the Claude Code panel (its 1px edge and the 8px it keeps for a scrollbar), and starts 9px inside its left`,
        { box: x.box, area: x.area, innerWidth: x.innerWidth });
      const full = x.lines.slice(0, -1);
      check(full.length >= 3 && full.every((l) => l.right <= x.area.right + 0.5 && x.area.right - l.right < x.ch + 0.5),
        `the command box (${name}): the run of digits wraps at the words' area's right edge, each of its ${full.length} full lines ending less than a character (${Math.round(x.ch * 100) / 100}px) short of it`,
        { area: x.area, ch: x.ch, lines: x.lines.map((l) => ({ right: Math.round(l.right * 100) / 100, short: Math.round((x.area.right - l.right) * 100) / 100 })) });
      const look = { features: ['claude-command-room'], part: EDITOR,
        expect: `A Claude Code chat tab about ${WIDTH} pixels wide in ${name === 'dark' ? 'Dark Modern' : 'Default High Contrast'} with the card "Allow this bash command?" over the message box. Its command sits in a box with rounded corners${name === 'dark' ? ' on a darker ground' : ' drawn with a thin bright edge'}: a grey "$", "echo", then a long run of the digits 0123456789 over several lines, then "one two three ... twelve > notes/room.txt". Every full line of digits ends at the same place near the box's right side, leaving a narrow margin about as wide as the margin between the box's left side and the start of its lines. No digit touches or crosses the box's right side, and the box has no scrollbar.` };
      if (name === 'dark') await shot('claude-command-room-01-dark', look);
      else if (name === 'high contrast') await shot('claude-command-room-02-high-contrast', look);
    }
    await theme('Default Dark Modern');
    await f.locator('.permission:not(.settled) .perm-actions > button[data-decision]').first().click();
    const done = await until(async () => (await f.evaluate(() => document.body.dataset.status || '')) === 'idle' || null, 30000, 300);
    check(!!done, 'the turn ends once the command is allowed', await f.evaluate(() => document.body.innerText.slice(-300)));
  } finally {
    await theme(themeWas || 'Default Dark Modern').catch(() => {});
    await call('await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;').catch(() => {});
    if (id) await k.close(id);
    await k.putBack(was).catch(() => {});
    await sleep(500);
  }
}

module.exports = { run, readRoom };
