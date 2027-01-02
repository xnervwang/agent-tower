// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The row under the message box and the working line stay put as what they show changes, for test/vscode/chat/run.js,
 * on a Claude Code page on the stand-in claude program (lib/t3-replies-common.js) and an OpenCode page on the fake
 * backend (lib/opencode-turns.js), as wide as the editor area; every length within a page pixel (a screen pixel in a
 * zoomed-out window). The first item runs on both pages, the others on the Claude Code page only:
 *   modes      each mode the picker offers, except Bypass permissions (which asks first), is picked in turn the way
 *              the picker's menu picks one (the select's value and its change event): as on the Claude Code panel's
 *              mode button, the mode pill is as wide as its mode's name and hugs the part before it, no room kept for
 *              a wider mode's name (chat/media/pick-room.js keeps that only for the channel picker); its right edge
 *              and the send button stay put, the parts before the row's spacer keep their edges, and those between
 *              the spacer and the pill move with the pill's left edge; and the pill's width changes by as much as its
 *              words' width does, within a pixel: each mode's name measured in the words' font (in plan mode on the
 *              Claude Code page the wider of its name and Auto's, as claude-mode-hold.js holds it, as the panel does),
 *              so that a pill kept at one width fails however little the names differ. That is judged only where
 *              two of the page's names differ by 2 pixels or more, and where none do the step fails saying the names
 *              are of one width; the mode the page started in is picked again at the end
 *   timer      a turn the step holds 12.5 seconds (helper/stand-in-turns/claude-page-steady.js), read on every frame:
 *              the verb takes the width the line reserves for Claude Code's widest verb, whichever verb it shows
 *              (chat/media/working-room.js; the verb is picked at random, so which ones came is noted, not checked),
 *              and the time after it keeps its left edge
 *   channel    a second channel set and then removed again: the channel picker comes and goes, and every other part
 *              of the row keeps its edges
 *   selection  beside an editor, the editor's selection a file's name, then 2 lines, then 121 lines, then another
 *              place in the file, with the chat's group at several fractions of the editor area's width: at each
 *              width every part of the row but the selection's pill keeps its edges as the pill's words change within a
 *              kind (2 lines to 121 lines, one file's name to the same name again), and its × is either on the pill's
 *              line inside it or wholly under it, where the pill clips it out of sight (as the Claude Code panel's
 *              footer squeezed at its first stage puts it until the pointer is on the pill); never in between. Where the
 *              row has no room for the whole file name, the row is fitted again as the pill turns from a name into
 *              lines, which is noted with how far the parts moved
 *   line       a held turn whose answer is one short line, and a while after it, in the same answer, a Bash call: read
 *              on every frame, the line's words and its time line keep their place until the call comes, the line a
 *              reply with no dot; then, as the Claude Code panel's new look draws a remark on the call after it, the
 *              line is a step with a dot (chat.js markLines `remark-step`), its words and time line moved once into
 *              the calls' column, the time line still over the words, and they stay there
 *   queue      a held turn with a message queued behind it, during which the program announces a retry: the working
 *              line grows its note and loses it again, and the queue, read on every frame while it shows, stays right
 *              under the line, clear of it, as far under its lower edge on every frame (chat.js keepQueuedLast puts
 *              the line over the queue, as the Claude Code panel draws its spinner row over the prompts it holds)
 * The Claude Code page starts in Manual: agentTower.chat.claude.initialPermissionMode is set to manual for the step.
 * While that setting is empty a new conversation starts in the mode used last (chat/src/host/claude-settings.js), which
 * an earlier step may leave at Auto; the stand-in's program here does not run auto mode, so the picker offers Auto only
 * while it is the mode (src/engines/claude/conversation.js options()), and the mode the page started in could not be
 * picked again once another was.
 * The channel setting, that setting and the mode used last (the window tests' handle api.test.claudeLastMode) are put
 * back as they were, and the tabs close.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const common = require('./t3-replies-common');
const OC = require('./opencode-turns');
const { readRow, moved } = require('./claude-subview-first');
const { CHAT } = require('./window');
const TURN = require('../helper/stand-in-turns/claude-page-steady');

const EDITOR = '#workbench\\.parts\\.editor';
/* The window's setting for the mode a new Claude Code conversation starts in, under agentTower.chat. */
const START_MODE = 'claude.initialPermissionMode';

/* In the page: the modes the picker offers, the one shown, and the boxes of the mode pill and the send button; the room
   kept beside the pill and its left margin; and `lead`, the part shown last before the send group, with the space
   from its right edge to the pill's left edge, and the row's gap between parts; `wordsW`, the width the shown mode's
   words take in the select's font, no wider than the select's max-width, and in plan mode on a Claude Code page no
   narrower than "Auto" (claude-mode-hold.js). */
function modeState() {
  const sel = document.getElementById('mode');
  const pick = sel && sel.closest('.mode-pick');
  const send = document.getElementById('send');
  const stop = document.getElementById('stop');
  const tools = document.getElementById('tools');
  const group = tools && tools.querySelector(':scope > .send-group');
  const r2 = (v) => Math.round(v * 100) / 100;
  const box = (e) => { if (!e || e.hidden || !e.getClientRects().length) return null; const b = e.getBoundingClientRect(); return { left: r2(b.left), right: r2(b.right) }; };
  const shown = (e) => !e.hidden && e.getClientRects().length > 0 && getComputedStyle(e).display !== 'none' && e.getBoundingClientRect().width > 0;
  let lead = null;
  for (let e = group && group.previousElementSibling; e && !e.classList.contains('spacer'); e = e.previousElementSibling) {
    if (!shown(e)) continue;
    const b = e.getBoundingClientRect();
    const p = pick && pick.getBoundingClientRect();
    if (p) lead = { name: e.id || e.className, space: r2(p.left - b.right) };
    break;
  }
  let wordsW = null;
  const cx = sel && document.createElement('canvas').getContext('2d');
  if (cx) {
    const cs = getComputedStyle(sel);
    cx.font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
    const name = sel.selectedOptions[0] ? sel.selectedOptions[0].textContent : '';
    let w = cx.measureText(name).width;
    if (document.body.dataset.agent === 'Claude Code' && document.body.dataset.clMode === 'plan') w = Math.max(w, cx.measureText('Auto').width);
    const most = parseFloat(cs.maxWidth);
    wordsW = r2(Number.isFinite(most) ? Math.min(w, most) : w);
  }
  return { values: sel ? [...sel.options].filter((o) => !o.hidden && !o.disabled).map((o) => o.value) : [], value: sel ? sel.value : '',
    words: sel && sel.selectedOptions[0] ? sel.selectedOptions[0].textContent : '', pick: box(pick), select: box(sel), send: box(send) || box(stop),
    room: pick ? pick.style.getPropertyValue('--pick-room') : '', margin: pick ? parseFloat(getComputedStyle(pick).marginLeft) || 0 : 0,
    lead, gap: tools ? parseFloat(getComputedStyle(tools).columnGap) || 0 : 0, wordsW, px: 1 / (window.devicePixelRatio || 1) };
}
/* In the page: picks mode `v` the way the picker's menu does. */
function pickMode(v) {
  const sel = document.getElementById('mode');
  if (!sel) return false;
  sel.value = v;
  sel.dispatchEvent(new Event('change', { bubbles: true }));
  return sel.value === v;
}

/* The mode checks on page `f`, which `what` names in the messages; `start`, when given, is the mode the page must
   start in. */
async function modes(t, f, what, start = '') {
  const { check, until } = t;
  const settle = () => f.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  /* Reads the row and the picker once two readings a frame apart agree and mode `v` is shown. */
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
  if (!check(!!ready, `${what}: the mode picker shows more than one mode`, ready)) return;
  if (start && !check(ready.value === start, `${what}: the page starts in the mode the step gives new conversations, ${start}`, ready)) return;
  const startedIn = ready.value;
  const first = await read(startedIn);
  if (!check(!!first, `${what}: the row is read with the mode "${ready.words}"`)) return;
  const tol = Math.max(1, first.m.px) + 0.01;
  const widths = [];
  /* The parts before the row's spacer, which stay put; and those after it but for the send group, each by its distance
     to the mode pill's left edge, which they keep as the pill's width changes. */
  const left = (row) => ({ ...row, parts: row.parts.filter((p) => !p.after) });
  const toPill = (row, m) => new Map(row.parts.filter((p) => p.after && p.name !== 'send-group').map((p) => [p.name, m.pick ? m.pick.left - p.right : NaN]));
  /* The pill hugs the part before it, as the Claude Code panel's mode button does: no room is kept beside it for a
     wider mode's name (pick-room.js), and the space between them is the row's gap, give or take the pill's 2px ring. */
  const hugs = (m) => !!m.lead && !(parseFloat(m.room) > 0) && !(m.margin > 0) && m.lead.space <= m.gap + 2 + tol;
  check(hugs(first.m), `${what}: with the mode "${first.m.words}" the mode pill hugs the part before it (${first.m.lead ? `${first.m.lead.name} ${first.m.lead.space}px before it, the row's gap ${first.m.gap}px` : 'no part before it'}), with no room kept for a wider mode`, first.m);
  for (const v of [...ready.values.filter((x) => x !== startedIn && x !== 'bypassPermissions' && x !== 'build:bypass'), startedIn]) {
    await f.evaluate(pickMode, v);
    const now = await read(v);
    if (!check(!!now, `${what}: picking the mode ${v} shows it`, await f.evaluate(modeState).catch(() => null))) return;
    widths.push({ name: now.m.words, pill: now.m.pick ? Math.round((now.m.pick.right - now.m.pick.left) * 100) / 100 : NaN, words: now.m.wordsW });
    const off = moved(left(first.row), left(now.row));
    check(!off.length, `${what}: with the mode "${now.m.words}" no part before the row's spacer moves (${off.join(', ') || 'none'})`, { before: first.row.parts, now: now.row.parts });
    const was = toPill(first.row, first.m), is = toPill(now.row, now.m);
    const strayed = [...new Set([...was.keys(), ...is.keys()])].filter((k) => !(Math.abs((was.get(k) ?? NaN) - (is.get(k) ?? NaN)) <= tol));
    check(!strayed.length, `${what}: with the mode "${now.m.words}" the parts between the spacer and the mode pill move with its left edge (${strayed.map((k) => `${k} ${was.get(k)} -> ${is.get(k)}`).join(', ') || 'all do'})`, { before: first.row.parts, now: now.row.parts, pick: [first.m.pick, now.m.pick] });
    check(hugs(now.m), `${what}: with the mode "${now.m.words}" the mode pill hugs the part before it (${now.m.lead ? `${now.m.lead.name} ${now.m.lead.space}px before it` : 'no part before it'})`, now.m);
    check(!!now.m.pick && !!first.m.pick && Math.abs(now.m.pick.right - first.m.pick.right) <= tol && !!now.m.send && Math.abs(now.m.send.left - first.m.send.left) <= tol,
      `${what}: the mode pill's right edge and the send button stay put`, { first: first.m, now: now.m });
  }
  /* The pill's width less its words' is the same for every mode where the pill is as wide as its words; a pill kept at
     one width makes it differ by as much as the names do, which only shows where they differ by more than the
     tolerance. */
  const said = widths.map((x) => `${x.name} ${x.pill}px, its words ${x.words}px`).join('; ');
  const spread = (xs) => (xs.length ? Math.round((Math.max(...xs) - Math.min(...xs)) * 100) / 100 : NaN);
  const named = widths.map((x) => x.words).filter((w) => typeof w === 'number' && Number.isFinite(w));
  const need = 2 * Math.max(1, first.m.px);
  const words = spread(named);
  if (!check(widths.length > 1 && named.length === widths.length && words >= need,
    `${what}: two of the modes' names differ in width by ${need}px or more, without which a pill kept at one width could not be told from one as wide as its words (the names differ by ${words}px: ${said})${words < need ? '; the mode names on this page are of one width, not judged' : ''}`, widths)) return;
  const rest = widths.map((x) => x.pill - x.words);
  const off = spread(rest);
  check(rest.every(Number.isFinite) && off <= tol, `${what}: the mode pill's width changes by as much as its mode's name does, within ${Math.round(tol * 100) / 100}px (the pill less its words differs by ${off}px across the modes: ${said})`, widths);
}

/* In the page: starts reading the working line on every frame (window.__statusSteady): the verb, and the time's left edge
   while the time shows and a retry's reason has not taken the verb's place. */
function startStatus() {
  const st = { on: true, frames: [] };
  window.__statusSteady = st;
  const tick = () => {
    if (!st.on) return;
    const s = document.getElementById('status');
    const word = s && s.querySelector(':scope > .st-word');
    const time = s && s.querySelector(':scope > .st-time');
    if (s && !s.hidden && word && time && !time.hidden && !s.hasAttribute('data-retry') && time.getClientRects().length) {
      st.frames.push({ word: word.textContent, left: Math.round(time.getBoundingClientRect().left * 100) / 100, wordW: Math.round(word.getBoundingClientRect().width * 100) / 100,
        room: parseFloat(word.style.getPropertyValue('--st-word-room')) || 0 });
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

/* The working line's time through a held turn on Claude Code page `c`; `say` adds a line to the turn's file. */
async function timer(t, c, say) {
  const { check, until, sleep } = t;
  await c.f.evaluate(startStatus);
  await c.send('[turn:claude-page-steady] Hold the working line');
  const busy = await until(() => c.f.evaluate(() => (document.body.dataset.status && document.body.dataset.status !== 'idle' ? true : null)).catch(() => null), 20000);
  if (!check(!!busy, 'Claude Code: a turn starts and is held')) return;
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
  const rooms = [...new Set(frames.map((x) => x.room))];
  check(frames.length > 0 && rooms.length === 1 && rooms[0] > 0 && frames.every((x) => Math.abs(x.wordW - x.room) <= 0.5),
    `Claude Code: on every frame the working line's verb takes the width kept for the widest verb (${rooms.join(', ')}px)`, { rooms, widths: [...new Set(frames.map((x) => x.wordW))], words });
  check(frames.length > 0 && span <= tol, `Claude Code: the time after it keeps its left edge (it moved ${span}px)`, { words, span, first: frames[0], last: frames[frames.length - 1] });
}

/* In the page: reads the queue's top edge, the working line's top and lower edges and whether it has a retry's note,
   on every frame while the queue holds a message (window.__queueSteady). */
function startQueue() {
  const st = { on: true, frames: [] };
  window.__queueSteady = st;
  const tick = () => {
    if (!st.on) return;
    const q = document.getElementById('queued'), s = document.getElementById('status');
    if (q && q.childElementCount && q.getClientRects().length) {
      const r2 = (v) => Math.round(v * 100) / 100, sr = s ? s.getBoundingClientRect() : null;
      st.frames.push({ top: r2(q.getBoundingClientRect().top), note: !!s && s.hasAttribute('data-retry-note'), statusTop: sr ? r2(sr.top) : null, statusBottom: sr ? r2(sr.bottom) : null });
    }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
  return true;
}
function stopQueue() {
  const st = window.__queueSteady;
  if (!st) return null;
  st.on = false;
  return { frames: st.frames, px: 1 / (window.devicePixelRatio || 1) };
}

/* A retry's note while a message waits in the queue on Claude Code page `c`; `say` adds a line to the turn's file. */
async function queueRetry(t, c, say) {
  const { check, until, sleep } = t;
  await c.send('[turn:claude-page-steady] Hold with a message queued');
  const busy = await until(() => c.f.evaluate(() => (document.body.dataset.status && document.body.dataset.status !== 'idle' ? true : null)).catch(() => null), 20000);
  if (!check(!!busy, 'Claude Code: a turn starts and is held, so that a message can queue behind it')) return;
  await c.send('Reply with the single word QUEUED');
  const queued = await until(() => c.f.evaluate(() => (document.getElementById('queued').childElementCount ? true : null)).catch(() => null), 15000);
  if (!check(!!queued, 'Claude Code: the second message waits in the queue')) { say('end'); return; }
  await sleep(500);
  await c.f.evaluate(startQueue);
  await sleep(500);
  say('retry 1000');
  await until(() => c.f.evaluate(() => (document.getElementById('status').hasAttribute('data-retry-note') ? true : null)).catch(() => null), 10000);
  await sleep(3800);
  const got = await c.f.evaluate(stopQueue).catch(() => null);
  say('end');
  await c.ended('QUEUED', 30000);
  const frames = got ? got.frames : [];
  const tol = Math.max(1, got ? got.px : 1) + 0.01;
  const tops = frames.map((x) => x.top);
  /* How far under the working line's lower edge the queue's top is, on each frame. */
  const gaps = frames.map((x) => (x.statusBottom === null ? null : Math.round((x.top - x.statusBottom) * 100) / 100));
  const span = gaps.length && gaps.every((g) => g !== null) ? Math.round((Math.max(...gaps) - Math.min(...gaps)) * 100) / 100 : null;
  const noted = frames.filter((x) => x.note).length;
  console.log(`  note  Claude Code: the queue read in ${frames.length} frames, ${noted} of them with the retry's note; its top ${JSON.stringify(tops.length ? [Math.min(...tops), Math.max(...tops)] : null)}; the working line's top ${JSON.stringify([...new Set(frames.map((x) => x.statusTop))].slice(0, 6))}; the queue under the line's lower edge by ${JSON.stringify([...new Set(gaps)].slice(0, 6))}`);
  check(noted > 0 && noted < frames.length, 'Claude Code: the working line grows a retry\'s note and loses it again while the message waits', { frames: frames.length, noted });
  check(frames.length > 0 && span !== null && span <= tol && gaps.every((g) => g >= -tol),
    `Claude Code: the queue stays right under the working line, clear of it, as the line grows its note and loses it (the gap between them changed by ${span}px)`, { span, gaps: [...new Set(gaps)], first: frames[0], last: frames[frames.length - 1] });
}

/* In the page: the selection's pill, its × and how the pill clips what is past it. */
function selectionPill() {
  const pill = document.getElementById('ctxPill'), x = document.getElementById('ctxDrop');
  if (!pill || pill.hidden || !pill.getClientRects().length) return null;
  const r2 = (v) => Math.round(v * 100) / 100;
  const box = (e) => { const b = e.getBoundingClientRect(); return { left: r2(b.left), top: r2(b.top), right: r2(b.right), bottom: r2(b.bottom) }; };
  const words = document.getElementById('addSelection');
  return { pill: box(pill), x: x && !x.hidden && x.getClientRects().length ? box(x) : null, clips: getComputedStyle(pill).overflowY !== 'visible',
    words: words ? words.textContent.trim() : '', fit: (document.getElementById('tools').dataset.fit || ''), width: innerWidth };
}

/* The selection's pill on Claude Code page `c`, with an editor beside it showing `file`, a file of 130 lines. */
async function selection(t, c, file) {
  const { check, until, call } = t;
  const layout = (share) => call('await vscode.commands.executeCommand("vscode.setEditorLayout", { orientation: 0, groups: [{ size: arg }, { size: 1 - arg }] }); return true;', share);
  /* The file's editor, its path compared ignoring case, since Windows may write the drive letter in either case. */
  const select = (range) => call(`const ed = vscode.window.visibleTextEditors.find((e) => e.document.uri.fsPath.toLowerCase() === arg.file.toLowerCase());
    if (!ed) return false;
    ed.selection = new vscode.Selection(arg.range[0], arg.range[1], arg.range[2], arg.range[3]); return true;`, { file, range });
  const opened = await call(`const doc = await vscode.workspace.openTextDocument(vscode.Uri.file(arg));
    await vscode.window.showTextDocument(doc, { viewColumn: vscode.ViewColumn.Beside, preserveFocus: false, preview: false }); return true;`, file).catch(() => false);
  if (!check(!!opened, 'Claude Code: a file opens in an editor beside the chat')) return;
  const settle = () => c.f.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  const read = async (want) => {
    let last = '';
    return until(async () => {
      await settle();
      const sp = await c.f.evaluate(selectionPill).catch(() => null);
      const row = await c.f.evaluate(readRow).catch(() => null);
      if (!sp || !row || !want(sp.words)) return null;
      const k = JSON.stringify([sp, row]);
      if (k === last) return { sp, row };
      last = k;
      return null;
    }, 8000, 150);
  };
  const without = (row) => ({ ...row, parts: row.parts.filter((p) => p.name !== 'ctxPill') });
  /* Each selection, and the earlier selection of the same kind that it is compared with. */
  const SELECTIONS = [['the file\'s name', [3, 0, 3, 0], (w) => !/lines? selected/.test(w) && !!w, ''], ['2 lines', [3, 0, 4, 5], (w) => /^2 lines/.test(w), ''],
    ['121 lines', [3, 0, 123, 2], (w) => /^121 lines/.test(w), '2 lines'], ['the file\'s name again', [5, 0, 5, 0], (w) => !/lines? selected/.test(w) && !!w, 'the file\'s name']];
  let cut = 0, under = 0;
  /* The page's width once the layout is done: the same in four reads in a row, two frames apart each. */
  const laid = async () => {
    let last = -1, same = 0;
    return until(async () => {
      const x = await c.f.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r(innerWidth))))).catch(() => 0);
      same = x > 0 && x === last ? same + 1 : 0;
      last = x;
      return same >= 3 ? x : null;
    }, 8000, 100);
  };
  for (const share of [0.5, 0.42, 0.36]) {
    await layout(share);
    await c.again();
    await laid();
    const seen = new Map();
    for (const [what, range, want, like] of SELECTIONS) {
      await select(range);
      const got = await read(want);
      if (!check(!!got, `Claude Code, the chat's group at ${share} of the editor area: the selection's pill shows ${what}`, await c.f.evaluate(selectionPill).catch(() => null))) continue;
      const { sp, row } = got;
      if (sp.fit === '1') cut++;
      const inside = !!sp.x && sp.x.top >= sp.pill.top - 0.5 && sp.x.bottom <= sp.pill.bottom + 0.5;
      const below = !!sp.x && sp.x.top >= sp.pill.bottom - 0.5;
      if (below) under++;
      check(!sp.x || inside || (below && sp.clips), `Claude Code, ${sp.width}px, with ${what} (${sp.words}): the pill's × sits on the pill's line inside it, or entirely below it where the pill hides it`, sp);
      if (seen.size) {
        const [k, prev] = [...seen].pop();
        const refit = moved(without(prev), without(row));
        if (refit.length) console.log(`  note  Claude Code, ${sp.width}px: from ${k} to ${what} the row is fitted again (data-fit ${JSON.stringify(sp.fit)}): ${refit.join(', ')}`);
        /* The row is fitted once for each kind of pill words and keeps whichever fit squeezes it more (composer-fit.js
           held), so the pill going back to the file's name moves nothing. */
        if (what === 'the file\'s name again') {
          check(!refit.length, `Claude Code, ${sp.width}px, from ${k} back to ${what}: no other part of the row moves (${refit.join(', ') || 'none'})`, { before: prev.parts, now: row.parts });
        }
      }
      seen.set(what, row);
      if (!like || !seen.has(like)) continue;
      const off = moved(without(seen.get(like)), without(row));
      check(!off.length, `Claude Code, ${sp.width}px, from ${like} to ${what}: no other part of the row moves (${off.join(', ') || 'none'})`, { before: seen.get(like).parts, now: row.parts });
    }
  }
  console.log(`  note  Claude Code: the selection's pill was read squeezed (data-fit 1) ${cut} times, with its × under it ${under} times`);
  await call('await vscode.commands.executeCommand("workbench.action.closeActiveEditor"); await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;').catch(() => {});
}

/* In the page: from now on reads on every frame (window.__lineSteady) the reply whose words are `words`: where its
   words and its time line are in the log's content, whether it is a remark step and draws a dot, and how many calls
   the log has. */
function startLine(words) {
  const st = { on: true, frames: [] };
  window.__lineSteady = st;
  const r1 = (v) => Math.round(v * 10) / 10;
  const tick = () => {
    if (!st.on) return;
    const log = document.getElementById('log');
    const r = [...document.querySelectorAll('#log .msg.reply')].find((n) => (n.querySelector(':scope > .md') || n).textContent.trim() === words);
    if (log && r) {
      const top = log.getBoundingClientRect().top - log.scrollTop;
      const md = r.querySelector(':scope > .md');
      const first = (md && md.firstElementChild) || md || r;
      const meta = r.querySelector(':scope > .meta');
      const at = (e) => { if (!e || !e.getClientRects().length) return null; const b = e.getBoundingClientRect(); return [r1(b.left), r1(b.top - top)]; };
      st.frames.push({ words: at(first), meta: at(meta), remark: r.classList.contains('remark-step'), dot: getComputedStyle(r, '::before').display,
        calls: document.querySelectorAll('#log .tool').length });
    }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
  return true;
}
function stopLine() {
  const st = window.__lineSteady;
  if (!st) return null;
  st.on = false;
  return st.frames;
}

/* A one-line answer and then a call in the same answer, on Claude Code page `c`; `say` adds a line to the turn's
   file. */
async function lineBeforeCall(t, c, say) {
  const { check, until, sleep } = t;
  const calls = () => c.f.evaluate(() => document.querySelectorAll('#log .tool').length).catch(() => 0);
  const had = await calls();
  await c.f.evaluate(startLine, TURN.LINE);
  await c.send('[turn:claude-page-steady] A line before a call');
  const busy = await until(() => c.f.evaluate(() => (document.body.dataset.status && document.body.dataset.status !== 'idle' ? true : null)).catch(() => null), 20000);
  if (!check(!!busy, 'Claude Code: a turn starts and is held for its one line and then its call')) return;
  say('line');
  const shown = await until(() => c.f.evaluate((w) => ([...document.querySelectorAll('#log .msg.reply')].some((n) => n.textContent.includes(w)) ? true : null), TURN.LINE).catch(() => null), 15000);
  await sleep(1200);
  say('call');
  const came = await until(async () => ((await calls()) > had ? true : null), 15000);
  await sleep(1200);
  say('end');
  await c.ended(TURN.COMMAND, 30000);
  const frames = (await c.f.evaluate(stopLine).catch(() => null)) || [];
  /* Its words and its time line, each from the first frame it is drawn in. */
  const words = frames.filter((x) => x.words);
  const metas = frames.filter((x) => x.meta);
  const before = words.filter((x) => x.calls === had);
  const after = words.filter((x) => x.calls > had);
  const off = (xs, k) => xs.filter((x) => JSON.stringify(x[k]) !== JSON.stringify(xs[0][k]));
  const movedWords = words.length ? off(words, 'words') : [];
  const movedMeta = metas.length ? off(metas, 'meta') : [];
  const last = frames[frames.length - 1];
  console.log(`  note  Claude Code: the line read in ${frames.length} frames, ${before.length} drawn before the call came and ${after.length} after; its words at ${JSON.stringify(words[0] && words[0].words)} (moved in ${movedWords.length}), its time line at ${JSON.stringify(metas[0] && metas[0].meta)} from frame ${frames.indexOf(metas[0])} (moved in ${movedMeta.length})`);
  check(!!shown && !!came && before.length > 0 && after.length > 0, 'Claude Code: the line is drawn first, then the call comes in the same answer', { before: before.length, after: after.length });
  /* Until the call comes the line is a reply that keeps its place; then it is a remark step, moved once. */
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const placed = before.length ? before[0] : null;
  check(!!placed && before.every((x) => same(x.words, placed.words) && (!x.meta || !placed.meta || same(x.meta, placed.meta)) && !x.remark && x.dot === 'none'),
    "Claude Code: until the call comes, the line's words and time line stay where they are, and the line is a reply with no dot", { first: placed, moved: before.filter((x) => !same(x.words, placed && placed.words)).slice(0, 3) });
  const changes = words.filter((x, i) => i > 0 && !same(x.words, words[i - 1].words)).length;
  const dx = !!placed && !!last && !!last.words ? last.words[0] - placed.words[0] : null;
  check(!!last && last.remark && last.dot === 'block' && changes <= 1 && dx !== null && dx >= 15 && dx <= 25 && Math.abs(last.words[1] - placed.words[1]) <= 1
    && !!last.meta && !!placed.meta && Math.abs(last.meta[0] - placed.meta[0] - dx) <= 1 && last.meta[1] < last.words[1],
    "Claude Code: as the call comes, the line becomes a remark step with a dot, its words and time line moved once into the calls' column, the time line still over the words",
    { first: placed, last, changes, dx, movedWords: movedWords.slice(0, 3), movedMeta: movedMeta.slice(0, 3) });
}

/* The channel picker coming and going on Claude Code page `c`. */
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
  check(!off.length, `Claude Code: no other part of the row moves as the picker appears (${off.join(', ') || 'none'})`, { before: before && before.parts, now: withIt && withIt.parts });
  await channels(two.slice(0, 1));
  const went = await until(async () => ((await shownPick()) === false ? true : null), 20000);
  check(!!went, 'Claude Code: with one channel again the channel picker goes away');
  const after = await rowNow();
  const back = withIt && after ? moved(without(withIt), without(after)) : ['not read'];
  check(!back.length, `Claude Code: no other part of the row moves as the picker goes (${back.join(', ') || 'none'})`, { before: withIt && withIt.parts, now: after && after.parts });
}

/* t: { page, call, check, shot, until, sleep, folder, root }. Runs the step with the Claude Code page starting in Manual
   (see the file's header comment), and puts the setting and the mode used last back as they were. */
async function run(t) {
  const { call } = t;
  const ext = (body, arg) => call(`${CHAT} ${body}`, arg);
  const startWas = await call(`return vscode.workspace.getConfiguration("agentTower.chat").inspect("${START_MODE}").globalValue;`).catch(() => undefined);
  const startIn = (v) => call(`await vscode.workspace.getConfiguration("agentTower.chat").update("${START_MODE}", arg === null ? undefined : arg, vscode.ConfigurationTarget.Global); return true;`, v);
  const lastWas = await ext('return typeof api.test.claudeLastMode === "function" ? api.test.claudeLastMode() : null;').catch(() => null);
  try {
    await startIn('manual');
    await steady(t);
  } finally {
    await startIn(startWas === undefined ? null : startWas).catch(() => {});
    if (typeof lastWas === 'string') await ext('return api.test.claudeLastMode(arg);', lastWas).catch(() => {});
  }
}

/* The checks of the file's header comment on the Claude Code page, then the modes on the OpenCode page. */
async function steady(t) {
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
      await modes(t, c.f, 'Claude Code', 'default');
      await timer(t, c, say);
      await queueRetry(t, c, say);
      await lineBeforeCall(t, c, say);
      if (check(two.length === 2 && !!two[0].program, 'Claude Code: the stand-in channel is read back from the settings', was)) await channel(t, c, channels, two);
      const file = path.join(t.folder, 'row-steady-selection.txt');
      fs.writeFileSync(file, Array.from({ length: 130 }, (_, i) => `line ${i + 1} of the selection's file`).join('\n') + '\n');
      await selection(t, c, file);
      await shot('claude-row-steady-01', { features: ['claude-row-steady'], part: EDITOR,
        expect: 'A Claude Code chat tab as wide as the editor area after a short turn that replied STILL. Under the message box the row of buttons: at its right end the mode button, as wide as the name of its mode with no empty space kept beside it, and the send button; the information and sound buttons left of that, all on one line inside the box.' });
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
