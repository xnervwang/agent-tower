// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Three sizes and places of a Claude Code conversation's page, measured in the window as the Claude Code panel's new
 * look has them, for test/vscode/chat/run.js, on the stand-in claude program (helper/claude-stand-in.js) of a channel
 * whose profile (helper/stand-in-profiles/claude-look-sizes.js) lists more models than the popup shows at once, each
 * with its line, the five efforts and Ultracode:
 *   the model popup        each model's row 43px high at the usual 13px, its name's lines 1em + 5px and its line's
 *                          the font and 2px; the popup 60% of the view high, at least 34em and at most 44em, within the
 *                          room over the box; the list, "Model" at its top, scrolling in what Effort and Ultracode under
 *                          it leave, 62px at that size
 *   an MCP call's box      a turn (helper/stand-in-turns/claude-look-sizes.js) runs a Bash command and then the editor's
 *                          getDiagnostics: the problems' box in 12px, the command's in .85em, both in the editor's font
 *   the dialogs' places    Export session in the middle of the page, up and down; Slash commands (/help) near its top
 * The channel setting and the tab are put back as they were.
 */
const path = require('path');
const { kit, sentIn } = require('./t1-menu');
const { LOOK } = require('../helper/stand-in-turns/claude-look-sizes');
const PROFILE = require('../helper/stand-in-profiles/claude-look-sizes');

const EDITOR = '#workbench\\.parts\\.editor';

/* The model popup of the page as it lays it out: its box, its list and the rows in it, and the parts under the list. */
function readModels() {
  const menu = document.getElementById('modelMenu');
  const box = (e) => { const r = e.getBoundingClientRect(); return { top: r.top, height: r.height }; };
  if (!menu || menu.hidden || !menu.getClientRects().length) return { open: false };
  const cs = getComputedStyle(menu);
  const list = menu.querySelector('.model-list');
  const rows = [...list.querySelectorAll('.menu-item.model-row')].map((r) => {
    const name = r.querySelector('.menu-name'), desc = r.querySelector('.menu-desc');
    return { name: name ? name.textContent.trim() : '', described: r.classList.contains('described'), height: box(r).height,
      nameLine: name ? getComputedStyle(name).lineHeight : '', descLine: desc ? getComputedStyle(desc).lineHeight : '', nameTop: name ? box(name).top : 0 };
  });
  const effort = menu.querySelector('.model-effort-box'), switches = menu.querySelector('.model-switch-box');
  const shown = (e) => !!e && !e.hidden && e.getClientRects().length > 0;
  return { open: true, menu: box(menu), maxHeight: cs.maxHeight, em: parseFloat(cs.fontSize), view: window.innerHeight,
    list: box(list), scrolls: list.scrollHeight > list.clientHeight + 1, first: list.firstElementChild ? list.firstElementChild.className : '',
    rows, effort: shown(effort) ? box(effort).height : 0, switches: shown(switches) ? box(switches).height : 0,
    switchNames: shown(switches) ? [...switches.querySelectorAll('.model-switch-name')].map((n) => n.textContent.trim()) : [] };
}

/* The boxes of the page's last Bash call and last getDiagnostics call: their text's size and font, and the row's
   classes. */
function readBoxes() {
  const of = (sel) => {
    const rows = [...document.querySelectorAll(sel)];
    const row = rows[rows.length - 1];
    const pre = row && row.querySelector('.tool-out pre');
    if (!pre || !pre.getClientRects().length) return null;
    const cs = getComputedStyle(pre);
    return { classes: row.className, size: cs.fontSize, family: cs.fontFamily, text: pre.textContent.replace(/\s+/g, ' ').trim() };
  };
  return { diag: of('.tool.diag-row'), shell: of('.tool.cc-shell'), page: getComputedStyle(document.body).fontFamily,
    em: parseFloat(getComputedStyle(document.body).fontSize), status: document.body.dataset.status || '' };
}

/* The dialog over the page, if one is open: its title, its box and the view's height. */
function readDialog() {
  const box = [...document.querySelectorAll('.cl-dialog-box')].find((b) => b.getClientRects().length > 0);
  if (!box) return { open: false };
  const r = box.getBoundingClientRect();
  const title = box.querySelector('.cl-dialog-title');
  return { open: true, title: title ? title.textContent.trim() : '', top: r.top, height: r.height, view: window.innerHeight,
    cover: box.parentElement ? box.parentElement.className : '' };
}

/* t: { page, call, check, shot, until, sleep, folder, root } */
async function run(t) {
  const { page, check, shot, until, sleep, folder, root } = t;
  const k = kit(t);
  const was = await k.channels();
  const log = path.join(root, 'claude-look-sizes.jsonl');
  let id = '';
  try {
    await k.standIn('Stand-in look', 'claude-look-sizes', log);
    const trust = await k.trust(folder);
    check(!!trust && trust.trusted, 'the workspace folder is trusted for Claude Code, as Claude Code records it', trust);
    const c = await k.open();
    id = c.id;
    const f = c.f;
    if (!check(!!f && (await f.evaluate(() => document.body.dataset.agent)) === 'Claude Code', 'New Claude Code Conversation opens a Claude Code chat page in a tab of its own', c.id)) return;

    // LS1. An MCP call's box in 12px, a command's in .85em, both in the editor's font.
    const went = await k.send(f, log, '[turn:claude-look-sizes] look');
    check(went && sentIn(log).some((w) => w.startsWith('[turn:claude-look-sizes]')), 'the message goes to the stand-in program', sentIn(log));
    const boxes = await until(async () => { const x = await f.evaluate(readBoxes); return x.diag && x.shell && x.status === 'idle' ? x : null; }, 60000, 500);
    const seen = boxes || await f.evaluate(readBoxes);
    if (check(!!boxes && boxes.diag.text.includes(LOOK.problem) && boxes.shell.text.includes(LOOK.output),
      'the turn draws the command\'s box and the editor\'s problems', seen)) {
      const want = Math.round(boxes.em * 12 / 13 * 100) / 100;
      check(/\bmcp-call\b/.test(boxes.diag.classes) && !/\bmcp-call\b/.test(boxes.shell.classes), 'the getDiagnostics row is marked an MCP call, the Bash row not',
        { diag: boxes.diag.classes, shell: boxes.shell.classes });
      check(Math.abs(parseFloat(boxes.diag.size) - want) < 0.05, `the problems' box is in ${want}px, 12px at the usual 13px, as the Claude Code panel's new look sizes an MCP call's box`, boxes.diag);
      check(Math.abs(parseFloat(boxes.shell.size) - boxes.em * 0.85) < 0.05, "the command's box stays in .85em, 11.05px at 13px", boxes.shell);
      check(boxes.diag.family === boxes.shell.family && boxes.diag.family !== boxes.page, "both in the editor's font, not the page's", { diag: boxes.diag.family, shell: boxes.shell.family, page: boxes.page });
    }
    await shot('claude-look-sizes-01-boxes', { features: ['claude-look-sizes'], part: EDITOR,
      expect: 'A Claude Code chat tab after one turn: the message "[turn:claude-look-sizes] look" in a blue band, the line "I will list the folder and read the editor\'s problems.", a Bash row open on "$ ls" and "README.md" in small grey monospace, then the row "Claude-vscode MCP · get diagnostics" open on a box listing "bad.ts" and under it "1:7 Error Type \'string\' is not assignable to type \'number\'. ts 2322", "Error" in red, its text in monospace visibly a little larger than the Bash box\'s, and the reply "One problem." No OUT label in the problems\' box, no red error card.' });

    // LS2. The model popup: rows 43px, the popup 60% of the view high, the list headed by "Model" scrolling in what is left.
    await f.click('#model');
    const m = await until(async () => { const x = await f.evaluate(readModels); return x.open && x.rows.length === PROFILE.MODELS.length && x.switchNames.includes('Ultracode') ? x : null; }, 15000, 300);
    const got = m || await f.evaluate(readModels);
    if (check(!!m, `the model button opens the popup with the program's ${PROFILE.MODELS.length} models, Effort and Ultracode under them`, got)) {
      const em = m.em, view = m.view;
      const line = em + 5;
      const described = m.rows.filter((r) => r.described);
      check(described.length === m.rows.length && described.every((r) => Math.abs(r.height - (2 * (em / 2 - 1.5) + line + em + 2)) <= 0.5),
        `each model's row with its line under its name is ${2 * (em / 2 - 1.5) + line + em + 2}px high, 43px at 13px`, m.rows.map((r) => [r.name, r.height]));
      check(described.every((r) => parseFloat(r.nameLine) === line && parseFloat(r.descLine) === em + 2),
        `its name's lines ${line}px high and its line's ${em + 2}px`, m.rows.slice(0, 2));
      const max = Math.min(Math.max(34 * em, view * 0.6), 44 * em, Math.max(3 * em, view - 180));
      check(Math.abs(parseFloat(m.maxHeight) - max) <= 1 && Math.abs(m.menu.height - max) <= 1,
        `the popup is ${Math.round(max)}px high: min(max(34em, 60vh), 44em, the room over the box), as the panel's`, { maxHeight: m.maxHeight, height: m.menu.height, em, view });
      check(/\bmodel-menu-title\b/.test(m.first), '"Model" heads the list and scrolls with it', m.first);
      const under = m.effort + m.switches;
      check(Math.abs(under - (2 * (line + 8) + 10)) <= 1, `Effort and Ultracode under the list are ${2 * (line + 8) + 10}px, 62px at 13px`, { effort: m.effort, switches: m.switches });
      check(m.scrolls && Math.abs(m.list.height - (m.menu.height - 2 - under)) <= 1,
        `the list scrolls in the rest: ${Math.round(m.menu.height - 2 - under)}px, 415px of 479px in a view 799px high`, { list: m.list, menu: m.menu, under });
      check(Math.abs(m.rows[0].nameTop - m.menu.top - (1 + 4 + (4 + line + 3) + (em / 2 - 1.5))) <= 1, 'Default\'s name 35px under the popup\'s top at 13px, as the panel\'s',
        { nameTop: m.rows[0].nameTop, menuTop: m.menu.top });
    }
    await shot('claude-look-sizes-02-models', { features: ['claude-look-sizes'], part: EDITOR,
      expect: 'The model popup open over the left end of the message box, taller than half the page: at its top the small grey word "Model", then rows "Default" with "Use the default model (currently Stand-in 1)" under it in smaller grey type and a check mark at the right, "Stand-in 1" with "Stand-in model number 1" under it, and so on, the rows evenly spaced with clear room between a line and the next row\'s name; a scroll bar at the list\'s right, the list cut off part way down (more rows below). Under the list a thin line, then "Effort (Medium)" with a slider of five dots at the right, then "Ultracode" with a switch, off.' });
    await f.press('#modelMenu', 'Escape').catch(() => {});
    await until(async () => !(await f.evaluate(readModels)).open || null, 5000);

    // LS3. Export session in the middle of the page; Slash commands near its top.
    await k.menuFor(f, '/', (x) => x.open && x.sections.some((s) => s.rows.some((r) => r.name === 'Export session')), 10000);
    await f.locator('#menu .menu-item', { hasText: 'Export session' }).first().click({ timeout: 5000 });
    const ex = await until(async () => { const x = await f.evaluate(readDialog); return x.open && x.title === 'Export session' ? x : null; }, 10000);
    const exSeen = ex || await f.evaluate(readDialog);
    if (check(!!ex, 'Export session in the command menu opens its dialog', exSeen)) {
      const mid = (ex.view - ex.height) / 2;
      check(Math.abs(ex.top - mid) <= 1 && /\bcl-export-cover\b/.test(ex.cover),
        `its box stands in the middle of the page, up and down: its top at ${Math.round(mid)}px, as the Claude Code panel's (336px of a view 799px high)`, ex);
    }
    await shot('claude-look-sizes-03-export', { features: ['claude-look-sizes'], part: EDITOR,
      expect: 'The page dimmed under a dialog titled "Export session" with a close button at the right of the title, the line "Plain text, N characters", and the buttons "Copy to clipboard" (blue) and "Save to file". The dialog stands in the middle of the page from top to bottom, as much dimmed page above it as below it; it is not at the top of the page.' });
    await page.keyboard.press('Escape').catch(() => {});
    await until(async () => !(await f.evaluate(readDialog)).open || null, 5000);
    await f.fill('#input', '/help');
    await f.press('#input', 'Enter');
    const help = await until(async () => { const x = await f.evaluate(readDialog); return x.open && x.title === 'Slash commands' ? x : null; }, 15000);
    if (check(!!help, '/help opens the Slash commands dialog', help || await f.evaluate(readDialog))) {
      check(help.top <= 17 && !/\bcl-export-cover\b|\bcl-switch-cover\b/.test(help.cover), 'which stays near the top of the page, as the panel keeps a dialog with no answers at its foot', help);
    }
    await f.press('.cl-search', 'Escape').catch(() => {});
    await until(async () => !(await f.evaluate(readDialog)).open || null, 5000);
    await f.fill('#input', '');
  } finally {
    if (id) await k.close(id);
    await k.putBack(was).catch(() => {});
    await sleep(500);
  }
}

module.exports = { run, readModels, readBoxes, readDialog };
