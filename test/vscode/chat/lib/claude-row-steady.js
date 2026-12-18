// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The row under the message box holds still as the mode picker shows another mode, for test/vscode/chat/run.js: on a
 * Claude Code page on the stand-in claude program (lib/t3-replies-common.js) and on an OpenCode page on the fake backend
 * (lib/opencode-turns.js), as wide as the editor area, each mode the picker offers but Bypass permissions (which asks
 * first) is picked in turn, as the picker's menu picks one (the select's value and its change event). After each pick
 * every part of the row but the group of the mode and the send button keeps its left and right edges within a page
 * pixel (a screen pixel in a zoomed-out window), the mode pill's right edge and the send button stay put, and the
 * picker's own width changes, so that the check means something (chat/media/pick-room.js). The mode the page started
 * in is picked again at the end, and the tabs close.
 */
const common = require('./t3-replies-common');
const OC = require('./opencode-turns');
const { readRow, moved } = require('./claude-subview-first');

const EDITOR = '#workbench\\.parts\\.editor';

/* In the page: the modes the picker offers, the one shown, the mode pill's and the send button's boxes. */
function modeState() {
  const sel = document.getElementById('mode');
  const pick = sel && sel.closest('.mode-pick');
  const send = document.getElementById('send');
  const stop = document.getElementById('stop');
  const r2 = (v) => Math.round(v * 100) / 100;
  const box = (e) => { if (!e || e.hidden || !e.getClientRects().length) return null; const b = e.getBoundingClientRect(); return { left: r2(b.left), right: r2(b.right) }; };
  return { values: sel ? [...sel.options].filter((o) => !o.hidden && !o.disabled).map((o) => o.value) : [], value: sel ? sel.value : '',
    words: sel && sel.selectedOptions[0] ? sel.selectedOptions[0].textContent : '', pick: box(pick), select: box(sel), send: box(send) || box(stop),
    room: pick ? pick.style.getPropertyValue('--pick-room') : '', px: 1 / (window.devicePixelRatio || 1) };
}
/* In the page: picks mode `v` as the picker's menu does. */
function pickMode(v) {
  const sel = document.getElementById('mode');
  if (!sel) return false;
  sel.value = v;
  sel.dispatchEvent(new Event('change', { bubbles: true }));
  return sel.value === v;
}

/* Checks page `f` (`what` names it). */
async function modes(t, f, what) {
  const { check, until } = t;
  const settle = () => f.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  /* The row and the picker once two readings a frame apart agree, with mode `v` shown. */
  const read = (v) => {
    let last = '';
    return until(async () => {
      await settle();
      const row = await f.evaluate(readRow).catch(() => null);
      const m = await f.evaluate(modeState).catch(() => null);
      if (!row || !m || (v && m.value !== v)) return null;
      const k = JSON.stringify([row, m]);
      if (k === last) return { row, m };
      last = k;
      return null;
    }, 8000, 150);
  };
  const ready = await until(async () => { const m = await f.evaluate(modeState).catch(() => null); return m && m.values.length > 1 && m.pick ? m : null; }, 30000);
  if (!check(!!ready, `${what}: the mode picker shows, with more than one mode`, ready)) return;
  const was = ready.value;
  const first = await read(was);
  if (!check(!!first, `${what}: the row is read with the mode "${ready.words}"`)) return;
  const tol = Math.max(1, first.m.px) + 0.01;
  const widths = [];
  const others = (row) => ({ ...row, parts: row.parts.filter((p) => p.name !== 'send-group') });
  for (const v of [...ready.values.filter((x) => x !== was && x !== 'bypassPermissions' && x !== 'build:bypass'), was]) {
    await f.evaluate(pickMode, v);
    const now = await read(v);
    if (!check(!!now, `${what}: picking the mode ${v} shows it`, await f.evaluate(modeState).catch(() => null))) return;
    widths.push([now.m.words, now.m.select ? now.m.select.right - now.m.select.left : 0]);
    const off = moved(others(first.row), others(now.row));
    check(!off.length, `${what}: with the mode "${now.m.words}" no other part of the row moves (${off.join(', ') || 'none'})`, { before: first.row.parts, now: now.row.parts, room: now.m.room });
    check(!!now.m.pick && !!first.m.pick && Math.abs(now.m.pick.right - first.m.pick.right) <= tol && !!now.m.send && Math.abs(now.m.send.left - first.m.send.left) <= tol,
      `${what}: and the mode pill's right edge and the send button stay put`, { first: first.m, now: now.m });
  }
  const ws = widths.map(([, w]) => w);
  check(ws.length > 1 && Math.max(...ws) - Math.min(...ws) > 4, `${what}: the picker's own width changes with the mode's words (${widths.map(([n, w]) => `${n} ${Math.round(w)}px`).join(', ')})`, widths);
}

/* t: { page, call, check, shot, until, sleep, folder, root } */
async function run(t) {
  const { call, shot, check, sleep } = t;
  const single = () => call('await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;').catch(() => {});
  await single();
  const c = await common.open(t, 'row-steady');
  if (c) {
    try {
      await c.send('Reply with the single word STILL');
      check(!!(await c.ended('STILL', 30000)), 'Claude Code: a first turn runs and ends');
      await modes(t, c.f, 'Claude Code');
      await shot('claude-row-steady-01', { features: ['claude-row-steady'], part: EDITOR,
        expect: 'A Claude Code chat tab as wide as the editor area after a short turn that replied STILL. Under the message box the row of buttons: at its right end the mode button and the send button, with some empty room left of the mode button where a longer mode name would go; the information and sound buttons left of that, all on one line inside the box.' });
    } finally {
      await c.close();
      await sleep(300);
    }
  }
  const o = await OC.open(t);
  if (!o) return;
  try {
    await modes(t, o.f, 'OpenCode');
  } finally {
    await o.close();
    await single();
  }
}

module.exports = { run, modeState, pickMode };
