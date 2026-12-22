// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The title of a background command on a Claude Code conversation's Agent map, as the Claude Code panel shows it, for
 * test/vscode/chat/run.js on the stand-in claude program (helper/stand-in-turns/claude-map-task-title.js): the whole
 * description its Bash call was given, also where the program named the task by the start of it. Its row has all of
 * it on one line that the sheet cuts at the row's end with an ellipsis, its hover text starts with all of it, and its
 * details' title is all of it, wrapped, at most three lines of it shown. The pill opens the map; the tasks end at the
 * step's gate.
 */
const MAP_DIALOG = require('./map-dialog');
const kit = require('./t7-bg-kit');
const { TITLE } = require('../helper/stand-in-turns/claude-map-task-title');

const ASK = '[turn:claude-map-task-title] Leave two long jobs running.';
/* How far apart two lengths the window lays out may be and still count as the same. */
const PX = 0.5;

/* In the page: the pill, the map's rows of background tasks and the title of the details it shows. */
function readMap() {
  const text = (n) => (n ? n.textContent.replace(/\s+/g, ' ').trim() : '');
  const bg = document.getElementById('background');
  const dlg = bg ? bg.querySelector('.map-dialog') : null;
  const rows = dlg ? [...dlg.querySelectorAll('.map-work .map-card')].map((c) => {
    const name = c.querySelector('.map-name');
    const s = name ? getComputedStyle(name) : null;
    /* How long it has run, at the row's right, and whether the title's line, which cuts it, stops before it. */
    const nums = c.querySelector('.map-nums');
    return { name: name ? name.textContent : '', hover: c.title, cut: !!name && name.scrollWidth > name.clientWidth + 0.5,
      ellipsis: s ? s.textOverflow : '', overflow: s ? s.overflowX : '', nowrap: s ? getComputedStyle(name.parentElement).whiteSpace : '',
      time: nums ? nums.textContent.trim() : '',
      /* The time's own words: its line may draw no box of its own. */
      clear: !!name && !!nums && [...nums.querySelectorAll('*')].map((x) => x.getBoundingClientRect()).filter((r) => r.width > 0)
        .every((r) => name.parentElement.getBoundingClientRect().right <= r.left + 0.5) && !!nums.textContent.trim() };
  }) : [];
  const h = dlg ? dlg.querySelector('.map-top > .map-title') : null;
  const hs = h ? getComputedStyle(h) : null;
  const head = h ? { text: h.textContent, cls: h.className, lineHeight: parseFloat(hs.lineHeight),
    inner: h.getBoundingClientRect().height - parseFloat(hs.paddingTop) - parseFloat(hs.paddingBottom),
    clipped: h.scrollHeight > h.clientHeight + 0.5, display: hs.display, clamp: hs.webkitLineClamp, wrap: hs.overflowWrap, overflow: hs.overflowY,
    right: h.getBoundingClientRect().right, dialogRight: dlg.getBoundingClientRect().right } : null;
  return { pill: bg && !bg.hidden ? text(bg.querySelector(':scope > summary')) : null, open: !!bg && !bg.hidden && bg.open, back: !!(dlg && dlg.querySelector('.map-back')),
    rows, head, status: document.body.dataset.status || '', log: text(document.getElementById('log')) };
}

/* t: { page, call, check, shot, until, sleep, folder, root } */
async function run(t) {
  const { check, shot, until } = t;
  const c = await kit.conversation(t, 'map-task-title');
  if (!c) return;
  const read = () => c.f.evaluate(readMap);
  const [first, second] = TITLE.tasks;
  try {
    // 1. A turn that leaves two commands with long descriptions in the background.
    await c.send(ASK);
    const left = await until(async () => { const m = await read(); return m.status === 'idle' && m.log.includes(TITLE.closing) && /\b2 tasks\b/.test(m.pill || '') ? m : null; }, 60000, 300);
    if (!check(!!left, 'the turn ends with two commands in the background, and the pill under the box says "2 tasks"', { page: left || await read(), received: c.received() })) return;

    // 2. The pill opens the map: each row has its whole description, cut by the sheet at the row's end, and so has its hover.
    await MAP_DIALOG.open(c.f);
    const list = await until(async () => { const m = await read(); return m.open && !m.back && m.rows.length === 2 ? m : null; }, 15000, 200);
    const l = list || await read();
    if (!check(!!list, 'a click on the pill opens the Agent map with the two commands under its background tasks', l)) return;
    const byName = (d) => l.rows.find((r) => r.name === d) || null;
    const a = byName(first.description), b = byName(second.description);
    check(!!a && !!b, 'each row has the whole description of its call: the one the program named by the start of it too, not cut short to 120 characters or to what the program named it',
      { rows: l.rows.map((r) => r.name), want: [first.description, second.description] });
    check(!!a && !!b && [a, b].every((r) => r.ellipsis === 'ellipsis' && r.overflow === 'hidden' && r.nowrap === 'nowrap' && r.cut),
      'on one line, which the sheet cuts at the row\'s end with an ellipsis', l.rows);
    check(!!a && !!b && a.hover.split('\n')[0] === first.description && b.hover.split('\n')[0] === second.description,
      'and the hover text of each row starts with the whole description', l.rows.map((r) => r.hover));
    /* A background task's row shows its time from its first whole second (agent-map-detail.js taskNumbers); the
       picture is of the rows once each has it. */
    const timed = await until(async () => { const m = await read(); return m.rows.length === 2 && m.rows.every((r) => /^\d+[smhd]/.test(r.time)) ? m : null; }, 10000, 250);
    check(!!timed && timed.rows.every((r) => r.clear), 'once a second has passed each row says how long it has run at its right, its title stopping before that', (timed || await read()).rows);
    await shot('claude-map-task-title-01-list', { features: ['claude-map-task-title'], part: kit.EDITOR,
      expect: `The Agent map near the top of the chat tab: under the quiet words "2 background tasks" two rows, "${first.description.slice(0, 40)}" and "${second.description.slice(0, 40)}", each over "shell" and each running to the row's end, where it stops in an ellipsis before the time at the right and the chevron. Neither title stops after a few words or ends in three dots.` });

    // 3. The details of the one with the longer description: its whole title, wrapped, at most three lines shown.
    await c.f.click(`#background .map-work .map-card[title^="${second.description.slice(0, 30)}"]`);
    const shown = await until(async () => { const m = await read(); return m.back && m.head && m.head.cls.includes('map-task-title') ? m : null; }, 15000, 200);
    const d = (shown || await read()).head;
    check(!!d && d.text === second.description, 'a click on it shows its details, titled with its whole description', d && d.text);
    check(!!d && d.clamp === '3' && d.wrap === 'anywhere' && d.overflow === 'hidden' && Math.abs(d.inner - 3 * d.lineHeight) <= PX && d.clipped,
      `wrapped to three lines of ${d ? d.lineHeight : '?'}px, the rest hidden, as the Claude Code panel's new look shows a card's title`, d);
    check(!!d && d.right <= d.dialogRight + PX, 'and none of it runs out of the dialog', d);
    await shot('claude-map-task-title-02-detail', { features: ['claude-map-task-title'], part: kit.EDITOR,
      expect: `The Agent map shows a background task's details: a back arrow, a dot and a bold title of exactly three lines starting "${second.description.slice(0, 40)}", its third line ending in an ellipsis; under it "Running · shell" and a time, the box "$ ${second.command}" and the Stop button. The title does not stop after one line, and no fourth line shows.` });

    // 4. Back to the list, and the details of the other one: its whole title, none of it hidden.
    await c.f.click('#background .map-back');
    const back = await until(async () => { const m = await read(); return !m.back && m.rows.length === 2 ? m : null; }, 10000, 200);
    check(!!back, 'the back arrow goes back to the list', back || await read());
    await c.f.click(`#background .map-work .map-card[title^="${first.description.slice(0, 30)}"]`);
    const other = await until(async () => { const m = await read(); return m.back && m.head && m.head.text === first.description ? m : null; }, 15000, 200);
    const e = (other || await read()).head;
    check(!!other && !e.clipped && e.inner > e.lineHeight + PX && e.inner <= 3 * e.lineHeight + PX,
      'the other one\'s details are titled with its whole description too, wrapped to more than one line, nothing of it hidden', e);
    await kit.clean(t, c, 'claude-map-task-title');
    c.open(TITLE.end, 'completed');
    const over = await until(async () => { const m = await read(); return m.pill === null || !/\btask/.test(m.pill) ? m : null; }, 30000, 300);
    check(!!over, 'once both tasks end the pill no longer counts them', over || await read());
    await c.f.click('#background .map-close').catch(() => {});
  } finally {
    await c.close();
  }
}

module.exports = { run, ASK };
