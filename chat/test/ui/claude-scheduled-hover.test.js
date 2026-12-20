// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The hover text of a scheduled prompt's card in the agent map of a Claude Code conversation (media/chat.js
 * scheduledItem). A prompt that will not be delivered says why: for a durable one, no Claude Code runs in the project
 * to deliver it; for a session-only one, no process runs the conversation now and the next one takes it up. Its
 * schedule and id come after that. The card's second line, when it last fired, is drawn again as the map's times grow
 * (tickMap). The hover text stays the card's own meanwhile and is not rebuilt from the card's lines (tipAgain), which
 * would drop the reason.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const C = require('../../media/composer');
const { fakeEl } = require('./codex-fake-page');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');
const NOT_NOW = 'Not delivered while no Claude Code process runs this conversation: its next process takes it up again.';
const NOT_DELIVERED = 'Will not be delivered: no Claude Code runs in this project to deliver it.';

/* The source of the page from `from` up to the end of the function it starts. */
function fnOf(from) {
  const a = PAGE.indexOf(from);
  assert.ok(a >= 0, `the page has ${from.trim()}`);
  return PAGE.slice(a, PAGE.indexOf('\n  }\n', a) + 4);
}
/* A stand-in element whose append() turns a string into a text node, as a browser's does. */
function mk(tag) {
  const e = fakeEl(tag);
  const add = e.append.bind(e);
  e.append = (...kids) => add(...kids.map((k) => (typeof k === 'string' ? Object.assign(fakeEl('#text'), { _text: k }) : k)));
  return e;
}
const el = (tag, cls, text) => { const e = mk(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
/* Every element under `node` with class `map-meta` and data attribute `attr`, the same set bgList.querySelectorAll
   returns. */
function metasUnder(node, attr, out = []) {
  for (const c of node.children || []) {
    if (/\bmap-meta\b/.test(c.className || '') && c.dataset && c.dataset[attr] !== undefined) out.push(c);
    metasUnder(c, attr, out);
  }
  return out;
}

/* The scheduled prompts' cards as a Claude Code page draws them, with the time set by the test (`at`). The page's own
   scheduledItem, foldCard, mapCard, tickedMeta, metaParts, cardTitle, tickMap and tipAgain run here, and the hover
   text is written as the page writes it (hoverOn: the element's title). */
function mapPage() {
  const clock = { now: 10 * 60 * 1000 };
  const bgList = el('div', 'bg-list');
  bgList.querySelectorAll = (sel) => metasUnder(bgList, /data-lead/.test(sel) ? 'lead' : 'ticked');
  const KIT = { age: (ms, now) => { const m = Math.floor((now - ms) / 60000); return m < 1 ? 'now' : `${m}m`; } };
  const parts = ['  function metaParts(', '  function cardTitle(', '  function tickMap(', '  function tipAgain(', '  function mapCard(',
    '  function tickedMeta(', '  function foldCard(', '  function scheduledItem('].map(fnOf);
  const make = new Function('el', 'hoverOn', 'bgList', 'C', 'KIT', 'hostNow', 'AGENT', 'cutTo', 'CMD_SHOWN', 'unfolded', 'fillMeta',
    `const LOOK = AGENT === 'Codex' ? 'codex' : 'panel';\n${parts.join('\n')}\nreturn { scheduledItem, tickMap };`);
  const page = make(el, (node, text) => { node.title = text || ''; }, bgList, C, KIT, () => clock.now, 'Claude Code',
    (t, n) => (t.length > n ? `${t.slice(0, n - 1)}…` : t), 120, new Set(), () => {});
  return { ...page, bgList, at: (ms) => { clock.now = ms; } };
}
const cardOf = (d) => d.children.find((x) => /\bmap-card\b/.test(x.className));

test('a scheduled prompt that will not be delivered keeps saying why in its hover text as the map ticks', () => {
  const p = mapPage();
  const start = 10 * 60 * 1000;
  const session = p.scheduledItem({ key: 'cron:s1', id: 's1', prompt: 'Look at the nightly report', cron: '49 19 19 12 *', armed: false, durable: false });
  const durable = p.scheduledItem({ key: 'cron:d1', id: 'd1', prompt: 'Check the build again', cron: '*/5 * * * *', armed: false, durable: true, firedMs: start - 60000 });
  p.bgList.append(session, durable);
  const tips = () => [cardOf(session).title, cardOf(durable).title];
  const made = [`${NOT_NOW}\n49 19 19 12 * · s1`, `${NOT_DELIVERED}\n*/5 * * * * · d1`];
  assert.deepEqual(tips(), made, 'as the cards are made');
  p.at(start + 5 * 60000);
  p.tickMap();
  assert.match(cardOf(durable).textContent, /last fired 6m ago/, 'the second line ticks');
  assert.deepEqual(tips(), made, 'five minutes later every reason is still there');
  p.tickMap();
  assert.deepEqual(tips(), made, 'and at the next tick');
});

test('the hover text of a prompt that will be delivered stays its schedule and id while the map ticks', () => {
  const p = mapPage();
  const armed = p.scheduledItem({ key: 'cron:a1', id: 'a1', prompt: 'Look at the nightly report\nand say what failed', cron: '0 9 * * *', armed: true, durable: false });
  p.bgList.append(armed);
  assert.equal(cardOf(armed).title, '0 9 * * * · a1');
  p.at(20 * 60 * 1000);
  p.tickMap();
  assert.equal(cardOf(armed).title, '0 9 * * * · a1');
});
