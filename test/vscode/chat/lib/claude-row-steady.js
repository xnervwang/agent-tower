// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The row under the message box and the working line hold still as what they show changes, for test/vscode/chat/run.js,
 * on a Claude Code page on the stand-in claude program (lib/t3-replies-common.js) and an OpenCode page on the fake
 * backend (lib/opencode-turns.js), as wide as the editor area; every length within a page pixel (a screen pixel in a
 * zoomed-out window):
 *   modes      each mode the picker offers but Bypass permissions (which asks first) is picked in turn, as the picker's
 *              menu picks one (the select's value and its change event): every part of the row but the group of the
 *              mode and the send button keeps its left and right edges, the mode pill's right edge and the send button
 *              stay put, and the picker's own width changes, so that the check means something (chat/media/
 *              pick-room.js); the mode the page started in is picked again at the end
 *   timer      on the Claude Code page, a turn the step holds 12.5 seconds (helper/stand-in-turns/claude-page-steady.js),
 *              read on every frame: the working line's time keeps its left edge while the verb before it changes, which
 *              it does at least twice (chat/media/working-room.js)
 *   channel    on the Claude Code page, a second channel set and then taken away again: the channel picker comes and
 *              goes, and every other part of the row keeps its edges
 * The channel setting is put back as it was, and the tabs close.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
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

/* In the page: starts reading the working line on every frame (window.__statusSteady): the verb, and the time's left edge
   while the time shows and no retry names its reason in the verb's place. */
function startStatus() {
  const st = { on: true, frames: [] };
  window.__statusSteady = st;
  const tick = () => {
    if (!st.on) return;
    const s = document.getElementById('status');
    const word = s && s.querySelector(':scope > .st-word');
    const time = s && s.querySelector(':scope > .st-time');
    if (s && !s.hidden && word && time && !time.hidden && !s.hasAttribute('data-retry') && time.getClientRects().length) {
      st.frames.push({ word: word.textContent, left: Math.round(time.getBoundingClientRect().left * 100) / 100, wordW: Math.round(word.getBoundingClientRect().width * 100) / 100 });
    }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
  return true;
}
function stopStatus() {
  const st = window.__statusSteady;
  if (!st) return null;
  st.on = false;
  return { frames: st.frames, px: 1 / (window.devicePixelRatio || 1) };
}

/* The working line's time through a held turn on Claude Code page `c`, `say` adding a line to the turn's file. */
async function timer(t, c, say) {
  const { check, until, sleep } = t;
  await c.f.evaluate(startStatus);
  await c.send('[turn:claude-page-steady] Hold the working line');
  const busy = await until(() => c.f.evaluate(() => (document.body.dataset.status && document.body.dataset.status !== 'idle' ? true : null)).catch(() => null), 20000);
  if (!check(!!busy, 'Claude Code: a turn starts and holds')) return;
  await sleep(12500);
  say('end');
  await c.ended('Hold the working line', 20000);
  const got = await c.f.evaluate(stopStatus).catch(() => null);
  const frames = got ? got.frames : [];
  const tol = Math.max(1, got ? got.px : 1) + 0.01;
  const words = [...new Set(frames.map((x) => x.word))];
  const lefts = frames.map((x) => x.left);
  const span = lefts.length ? Math.round((Math.max(...lefts) - Math.min(...lefts)) * 100) / 100 : null;
  console.log(`  note  Claude Code: the working line read in ${frames.length} frames; its verbs ${JSON.stringify(words)}; the time's left edge ${JSON.stringify(lefts.length ? [Math.min(...lefts), Math.max(...lefts)] : null)}; the verb's width ${JSON.stringify([...new Set(frames.map((x) => x.wordW))])}`);
  check(words.length >= 2, `Claude Code: the working line's verb changes during the held turn (${words.length} verbs)`, words);
  check(frames.length > 0 && span <= tol, `Claude Code: and the time after it keeps its left edge as it does (it moved ${span}px)`, { words, span, first: frames[0], last: frames[frames.length - 1] });
}

/* The channel picker coming and going on Claude Code page `c`: `channels(list)` sets the channels. */
async function channel(t, c, channels, two) {
  const { check, until } = t;
  const shownPick = () => c.f.evaluate(() => { const s = document.getElementById('channel'); return !!s && !s.hidden && !!s.closest('.mode-pick').getClientRects().length; }).catch(() => null);
  const settle = () => c.f.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  const rowNow = async () => { await settle(); await settle(); return c.f.evaluate(readRow).catch(() => null); };
  const without = (row) => ({ ...row, parts: row.parts.filter((p) => !p.name.includes('channel-pick')) });
  const before = await rowNow();
  await channels(two);
  const came = await until(async () => ((await shownPick()) ? true : null), 20000);
  if (!check(!!came, 'Claude Code: with a second channel set the channel picker shows')) return;
  const withIt = await rowNow();
  const off = before && withIt ? moved(without(before), without(withIt)) : ['not read'];
  check(!off.length, `Claude Code: and no other part of the row moves as it comes (${off.join(', ') || 'none'})`, { before: before && before.parts, now: withIt && withIt.parts });
  await channels(two.slice(0, 1));
  const went = await until(async () => ((await shownPick()) === false ? true : null), 20000);
  check(!!went, 'Claude Code: with one channel again it goes');
  const after = await rowNow();
  const back = withIt && after ? moved(without(withIt), without(after)) : ['not read'];
  check(!back.length, `Claude Code: and no other part of the row moves as it goes (${back.join(', ') || 'none'})`, { before: withIt && withIt.parts, now: after && after.parts });
}

/* t: { page, call, check, shot, until, sleep, folder, root } */
async function run(t) {
  const { call, shot, check, sleep } = t;
  const single = () => call('await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;').catch(() => {});
  await single();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'row-steady-'));
  const ctl = path.join(dir, 'turn.txt');
  fs.writeFileSync(ctl, '');
  const say = (line) => fs.appendFileSync(ctl, `${line}\n`);
  const env = { CLAUDE_PAGE_STEADY: ctl };
  const c = await common.open(t, 'row-steady', env);
  if (c) {
    const was = await call('return vscode.workspace.getConfiguration().inspect("agentTower.chat.claude.channels").globalValue;').catch(() => undefined);
    const two = (Array.isArray(was) ? was : []).slice(0, 1).concat([{ ...((Array.isArray(was) && was[0]) || {}), name: 'Second stand-in channel' }]);
    const channels = (list) => call('await vscode.workspace.getConfiguration().update("agentTower.chat.claude.channels", arg, vscode.ConfigurationTarget.Global); return true;', list);
    try {
      await c.send('Reply with the single word STILL');
      check(!!(await c.ended('STILL', 30000)), 'Claude Code: a first turn runs and ends');
      await modes(t, c.f, 'Claude Code');
      await timer(t, c, say);
      if (check(two.length === 2 && !!two[0].program, 'Claude Code: the stand-in channel is read back from the settings', was)) await channel(t, c, channels, two);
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
