// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * An OpenCode page's own /effort, /bookmarks, /mention and /help, as a Claude Code page has them, for
 * test/vscode/chat/run.js on the run's fake backend (lib/opencode-turns.js; chat/media/chat.js pageCommands):
 *   OC1  /bookmarks, picked in the command menu (Bookmarks under Session), opens the list of your messages;
 *   OC2  /mention puts an @ at the start of the box and opens the project's files;
 *   OC3  /effort opens the model menu with the focus on its effort levels, and a level picked there becomes the
 *        conversation's effort, which the model pill names;
 *   OC4  /help, typed in full, opens the menu a slash in the box opens, which lists the page's commands and
 *        OpenCode's own (compact, init, review).
 * The tab is closed at the end.
 */
const oc = require('./opencode-turns');
/* The command menu's rows wherever they are drawn in it, the / button's menu with its filter field too: each row's
   name, under the section it is in. */
function readMenu() {
  const t = (n) => (n ? n.textContent.replace(/\s+/g, ' ').trim() : '');
  const menu = document.getElementById('menu');
  const rows = [];
  let section = '';
  for (const n of menu ? [...menu.querySelectorAll('.panel-section, .menu-item')] : []) {
    if (n.classList.contains('panel-section')) section = t(n);
    else rows.push({ section, name: t(n.querySelector('.menu-name')) });
  }
  return { open: !!menu && !menu.hidden, rows };
}

/* In the page: whether the list of your messages, the model menu and the command menu show, where the focus is, what the
   box holds, and the effort the model pill names. */
function readPage() {
  const shown = (id) => { const e = document.getElementById(id); return !!e && !e.hidden && e.getClientRects().length > 0; };
  const a = document.activeElement;
  const pill = document.querySelector('#model .model-effort');
  return { outline: document.body.classList.contains('outline-open') && shown('outline'), models: shown('modelMenu'), menu: shown('menu'),
    focusEffort: !!a && !!a.closest && !!a.closest('.model-effort-box'), input: document.getElementById('input').value, effort: pill ? pill.textContent.trim() : '',
    filter: !!a && a.classList && a.classList.contains('cl-command-filter') };
}

/* t: { page, call, check, shot, until, sleep } */
async function run(t) {
  const { page, check, shot, until, sleep } = t;
  const c = await oc.open(t);
  if (!c) return;
  try {
    const f = c.f;
    const read = () => f.evaluate(readPage);
    await c.play([{ type: 'text', delta: 'Noted, the page commands next.', replyId: 'msg_oc_1' }], '', 'A first message for the list.');
    const first = await c.ended('Noted, the page commands next.');
    if (!check(!!first, 'a first turn ends', first && first.log.slice(-300))) return;
    const menuOf = async (words) => {
      await f.fill('#input', words);
      return until(async () => { const m = await f.evaluate(readMenu); return m.open && m.rows.length ? m : null; }, 10000);
    };
    const pickRow = (name) => f.locator('#menu .menu-item', { has: f.locator('.menu-name', { hasText: new RegExp(`^${name.replace(/[/]/g, '\\/')}$`) }) }).first().click();

    // OC1. Bookmarks.
    const m1 = await menuOf('/bookm');
    check(!!m1 && m1.rows.some((r) => r.name === 'Bookmarks' && r.section === 'Session'), 'OC1: the command menu has Bookmarks under Session', m1);
    await pickRow('Bookmarks');
    const listed = await until(async () => { const r = await read(); return r.outline ? r : null; }, 10000, 200);
    check(!!listed, 'OC1: Bookmarks opens the list of your messages', await read());
    await shot('opencode-page-commands-01-bookmarks', { features: ['opencode-page-commands'], part: c.EDITOR,
      expect: 'An OpenCode chat tab with the list of your messages open beside the conversation, listing "A first message for the list."; the message box empty.' });

    // OC2. Mention file from this project.
    const m2 = await menuOf('/menti');
    check(!!m2 && m2.rows.some((r) => r.name === 'Mention file from this project' && r.section === 'Context'), 'OC2: the command menu has Mention file from this project under Context', m2);
    await pickRow('Mention file from this project');
    const at = await until(async () => { const r = await read(); const m = await f.evaluate(readMenu); return r.input.startsWith('@') && m.open ? { r, m } : null; }, 10000, 200);
    check(!!at, "OC2: it puts an @ at the start of the box and opens the project's files", at || await read());
    await f.fill('#input', '');
    await page.keyboard.press('Escape').catch(() => {});

    // OC3. Effort.
    const m3 = await menuOf('/effo');
    const row = m3 ? m3.rows.find((r) => r.name === '/effort' || r.name === 'effort') : null;
    check(!!row, 'OC3: the command menu has /effort', m3);
    if (row) await pickRow(row.name);
    const open = await until(async () => { const r = await read(); return r.models && r.focusEffort ? r : null; }, 10000, 200);
    check(!!open, 'OC3: /effort opens the model menu with the focus on its effort levels', await read());
    await f.click('#modelMenu .effort-step[data-effort="low"]');
    const low = await until(async () => { const r = await read(); return /low/i.test(r.effort) ? r : null; }, 10000, 200);
    check(!!low, "OC3: Low picked there becomes the conversation's effort, which the model pill names", await read());
    await f.click('#model').catch(() => {});
    await sleep(300);

    // OC4. Help.
    await f.fill('#input', '/help');
    await f.press('#input', 'Enter');
    const helped = await until(async () => { const m = await f.evaluate(readMenu); return m.open && m.rows.length > 3 ? m : null; }, 10000, 200);
    const names = helped ? helped.rows.map((r) => r.name.replace(/^\//, '')) : [];
    check(!!helped && ['compact', 'init', 'review'].every((n) => names.includes(n)) && names.includes('Bookmarks'),
      "OC4: /help opens the command menu, which lists the page's commands and OpenCode's own (/compact, /init, /review)", helped || await read());
    await shot('opencode-page-commands-02-help', { features: ['opencode-page-commands'], part: c.EDITOR,
      expect: "An OpenCode chat tab with a slash in the message box and the command menu open over it, in sections as on a Claude Code page: Context with Attach file and Mention file from this project, Session with Bookmarks and Export session, and Slash Commands listing compact, init and review among others." });
    await page.keyboard.press('Escape').catch(() => {});
  } finally {
    await c.close();
  }
}

module.exports = { run };
