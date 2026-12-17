// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * cx-jumpbar-rail: the rail on the right of a Codex page (top, previous, the list's handle, next, bottom), on the
 * stand-in app-server, measured as Codex Plus's rail measures on Codex's page: its right edge at the left of the log's
 * scrollbar, which keeps its column at the page's right edge; its buttons 27px wide and 26px tall, the handle 62px;
 * the column of your messages and the replies ending 54px short of the page's right edge (the scrollbar and the log's
 * 44px), 17px clear of the rail. The unit check chat/test/ui/codex-panel-cxjumpbar.test.js reads the same rules.
 */
const rows = require('./cx-timeline-rows');

async function run(t) {
  const { call, check, shot, sleep, until } = t;
  const opened = await rows.codexPage(t);
  if (!check(!!opened, 'a Codex page opens on the stand-in app-server, for its rail')) return;
  const { chat } = opened;
  const now = Date.now();
  const at = (sec) => now - 120000 + sec * 1000;
  const events = [];
  for (let i = 1; i <= 3; i++) {
    events.push({ type: 'userMessage', text: `Check the budget totals, part ${i}.`, at: at(i * 10) });
    events.push({ type: 'turnStart', turnId: `jb${i}`, at: at(i * 10) });
    events.push({ type: 'text', delta: `The totals of part ${i} add up: each category stays under its limit, and the sum matches the ledger line by line.`, at: at(i * 10 + 2) });
    events.push({ type: 'turnEnd', turnId: `jb${i}`, reason: 'endTurn', at: at(i * 10 + 3) });
  }
  const v = rows.viewOf(events, now);
  await chat.evaluate((x) => window.postMessage({ type: 'reset', items: x.items, head: x.head, now: Date.now() }, '*'), v);
  const shown = await until(() => chat.evaluate(() => { const r = document.getElementById('rail'); return r && !r.hidden && r.getBoundingClientRect().width > 0 ? true : null; }), 10000);
  if (!check(!!shown, 'the rail shows once the conversation has your messages')) return;
  await sleep(500);
  const m = await chat.evaluate(() => {
    const log = document.getElementById('log');
    const rail = document.getElementById('rail');
    const box = (n) => { const r = n.getBoundingClientRect(); return { left: Math.round(r.left), right: Math.round(r.right), top: Math.round(r.top), width: Math.round(r.width), height: Math.round(r.height) }; };
    const lr = log.getBoundingClientRect();
    const sb = log.offsetWidth - log.clientWidth;
    const btns = [...rail.querySelectorAll('.rail-btn')].filter((b) => !b.hidden).map((b) => ({ id: b.id, ...box(b) }));
    const r = box(rail);
    const mid = r.top + Math.round(r.height / 2);
    const under = document.elementFromPoint(Math.round(lr.right) - Math.max(1, Math.round(sb / 2)), mid);
    const shownRows = [...log.querySelectorAll('[data-id]')].filter((n) => n.getBoundingClientRect().width > 0 && getComputedStyle(n).position !== 'absolute');
    const pad = parseFloat(getComputedStyle(log).paddingRight);
    return { page: innerWidth, logRight: Math.round(lr.right), sb, rail: r, btns, overScrollbar: !!(under && rail.contains(under)),
      pad, column: Math.round(log.clientWidth - pad - parseFloat(getComputedStyle(log).paddingLeft)),
      columnEnd: Math.round(lr.left + log.clientWidth - pad), rows: shownRows.length,
      rowsRight: shownRows.length ? Math.max(...shownRows.map((n) => Math.round(n.getBoundingClientRect().right))) : null };
  });
  check(m.sb === 10, "the log's scrollbar column is 10px wide", m);
  check(m.rail.right === m.logRight - m.sb && !m.overScrollbar,
    "the rail's right edge is at the left of the scrollbar, which keeps its column at the page's right edge, as Codex Plus's rail on Codex's page", m);
  const heights = m.btns.map((b) => b.height), widths = m.btns.map((b) => b.width);
  check(m.btns.length === 5 && JSON.stringify(heights) === JSON.stringify([26, 26, 62, 26, 26]) && widths.every((w) => w === 27),
    "its five buttons are 27px wide and 26px tall, the list's handle in the middle 62px, as Codex Plus's", { heights, widths });
  check(m.pad === 44 && m.logRight - m.columnEnd === 54 && m.rail.left - m.columnEnd === 17,
    "the column ends 54px short of the page's right edge, 17px clear of the rail, as Codex's beside Codex Plus's rail", m);
  check(m.rows >= 6 && m.rowsRight <= m.columnEnd + 1, "your messages and the replies end at the column, none running under the rail", { rows: m.rows, rowsRight: m.rowsRight, columnEnd: m.columnEnd });
  await rows.pointerAway(chat);
  await call('await vscode.commands.executeCommand("notifications.clearAll"); return true;').catch(() => false);
  await shot('cx-jumpbar-rail', { features: ['codex-jumpbar-rail'], part: '#workbench\\.parts\\.editor',
    expect: 'A Codex conversation with three of your messages "Check the budget totals, part 1." to "part 3." and a reply under each. On the right a strip of five buttons (to the top, up, a tall middle one with a chevron, down, to the bottom), centred over the log, with a thin column on its right where the log\'s scrollbar runs; no line of the replies runs under the strip.' });
  await rows.dropStandIn(call);
}

module.exports = { run };
