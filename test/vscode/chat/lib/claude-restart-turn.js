// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The Plugins dialog's Restart on a Claude Code page as Claude Code's panel restarts a session, for
 * test/vscode/chat/run.js on the stand-in claude program (lib/t3-replies-common.js) with the profile
 * helper/stand-in-profiles/claude-restart-turn.js, one installed plugin (CLAUDE_STAND_IN_PLUGINS) and the turns' gates
 * (T7_BG_GATES):
 *   line      turning the plugin off, the session cannot load its plugins again (the stand-in refuses reload_plugins):
 *             the Reload plugins box and "Restart Claude to apply plugin changes"; the Plugins dialog closed and opened
 *             again still has the line
 *   turn      with a turn running (helper/stand-in-turns/claude-restart-turn.js) and two messages sent during it, one
 *             after the other (sendInTurn), waiting in the program's queue as queued rows, Restart closes the dialog at
 *             once, the turn ends as one
 *             Stop ended, its Interrupted row after it and no error, and a new program goes on with the conversation:
 *             it gets the two messages in the order sent and answers them, each once in the log, no queued row left;
 *             the Plugins dialog has no line any more, and the next message is answered
 *   refused   with a subagent left running in the background (helper/stand-in-turns/claude-map-run.js), Restart is
 *             refused: no new program, and the reason under the message box
 */
const fs = require('fs');
const path = require('path');
const common = require('./t3-replies-common');
const { WORK } = require('../helper/stand-in-turns/claude-restart-turn');
const { RUN } = require('../helper/stand-in-turns/claude-map-run');

const PLUGIN = Object.freeze({ id: 'restart-demo@stand-in-market', version: '1.0.0', scope: 'user', enabled: true });
const LINE = 'Restart Claude to apply plugin changes';
/* The messages sent while the turn runs, which wait in the program's queue until Restart. */
const QUEUED = Object.freeze(['Reply with the single word alpha.', 'Reply with the single word bravo.']);
const REFUSED = 'Couldn’t restart Claude: Claude Code still runs work in the background in this conversation. Restart it once that has ended, or stop it first.';

/* In the page: the Plugins dialog as it shows now. */
function readPlugins(id) {
  const box = document.querySelector('.cl-cover .cl-plugins-box');
  const row = box && [...box.querySelectorAll('.cl-plugin')].find((li) => li.dataset.installedId === id);
  const line = box && box.querySelector('.cl-restart-text');
  return { open: !!box, cover: !!document.querySelector('.cl-cover'), row: !!row, line: line ? line.textContent.trim() : '',
    reloadBox: !!box && [...box.querySelectorAll('.cl-subbutton')].some((b) => b.textContent.trim() === 'Try again') };
}
/* In the page: the words of the queued rows at the end of the log. */
function readQueued() {
  return [...document.querySelectorAll('.queued-msg')].map((n) => n.textContent.replace(/\s+/g, ' ').trim());
}
/* In the page: the words in the message box. */
function boxWords() {
  const box = document.getElementById('input');
  return box ? box.value : null;
}
/* Sends `words` from the box of conversation `c` while its turn runs, and resolves once the page has handed them to its
   panel, which the box shows by letting go of them (media/chat.js sendTaken), or after `ms`: until then the page takes
   no other Enter (sendWait), so the next message typed and sent at once would stay in the box. A person typing the next
   message is never that quick; a step that sends at the speed of its keys is, whenever the panel's answer is late.
   Resolves whether the box let go of them. */
async function sendInTurn(c, until, words, ms = 5000) {
  await c.send(words);
  return !!await until(async () => ((await c.f.evaluate(boxWords).catch(() => words)) !== words ? true : null), ms, 50);
}
/* In the page: the end of the log, and the line under the message box. */
function readEnd() {
  const log = document.getElementById('log');
  const note = document.getElementById('note');
  const stops = log ? [...log.querySelectorAll('.interrupted-row')] : [];
  return { status: document.body.dataset.status || '', interrupted: stops.length, lastStop: stops.length ? stops[stops.length - 1].textContent.trim() : '',
    errors: log ? log.querySelectorAll('.turn-error').length : 0, note: note && !note.hidden ? note.textContent.trim() : '' };
}

/* t: { page, call, check, shot, until, sleep, folder, root } */
async function run(t) {
  const { check, shot, until } = t;
  const gates = path.join(t.root, 'claude-restart-turn-gates');
  fs.mkdirSync(gates, { recursive: true });
  const c = await common.open(t, 'restart-turn', { CLAUDE_STAND_IN_PROFILE: 'claude-restart-turn', CLAUDE_STAND_IN_PLUGINS: JSON.stringify([PLUGIN]), T7_BG_GATES: gates });
  if (!c) return;
  const plugins = () => c.f.evaluate(readPlugins, PLUGIN.id).catch(() => null);
  const end = () => c.f.evaluate(readEnd).catch(() => null);
  /* The programs started for the conversation, as the stand-in logged their starts (the plugin commands are not). */
  const programs = () => c.received().filter((r) => Array.isArray(r.args) && r.args.includes('--input-format')).length;
  const idle = (ms = 30000) => until(async () => { const s = await c.state().catch(() => null); return s && s.status === 'idle' ? s : null; }, ms, 150);
  /* /plugin and Enter: the dialog once it lists the plugin. */
  const openPlugins = async () => {
    await c.f.fill('#input', '/plugin');
    await c.f.press('#input', 'Enter');
    return until(async () => {
      const p = await plugins();
      if (p && p.row) return p;
      if ((await c.f.evaluate(() => document.getElementById('input').value.trim()).catch(() => '')).startsWith('/plugin')) await c.f.press('#input', 'Enter');
      return null;
    }, 20000, 300);
  };
  const closeDialog = async () => {
    /* By its label: the page's own tooltip takes the title off a button the pointer is over, as it is here when the
       dialog opens again under the pointer that closed it. */
    await c.f.locator('.cl-cover .cl-dialog-head .cl-icon-btn[aria-label="Close"]').click({ timeout: 5000 });
    return until(async () => { const p = await plugins(); return p && !p.cover ? p : null; }, 5000, 100);
  };
  /* The plugin turned off from its row: the session cannot load its plugins again, so the Reload plugins box opens
     and the line comes; the box is closed with Cancel. */
  const failReload = async () => {
    await c.f.locator(`.cl-cover .cl-plugin[data-installed-id="${PLUGIN.id}"] .cl-switch`).click({ timeout: 5000 });
    const p = await until(async () => { const x = await plugins(); return x && x.reloadBox && x.line ? x : null; }, 30000, 150);
    if (p) await c.f.locator('.cl-cover .cl-subbutton', { hasText: 'Cancel' }).first().click({ timeout: 5000 });
    return p && until(async () => { const x = await plugins(); return x && !x.reloadBox ? x : null; }, 5000, 100);
  };
  const restart = () => c.f.locator('.cl-cover .cl-restart .cl-action').click({ timeout: 5000 });
  try {
    /* A first turn starts the program. */
    const first = 'Reply with the single word ready.';
    await c.send(first);
    const read = await until(() => c.received().some((r) => r.received === first) || null, 20000, 150);
    check(!!read && !!(await idle()) && programs() === 1, 'a first turn starts the program and ends', { state: await c.state().catch(() => null), programs: programs() });

    /* ── line ── */
    let p = await openPlugins();
    if (!check(!!p, '/plugin opens the Plugins dialog with the plugin installed', await plugins())) return;
    p = await failReload();
    if (!check(!!p && p.line === LINE, 'turning the plugin off, the session cannot load its plugins again: the Reload plugins box, then the line once it is closed', p || await plugins())) return;
    await closeDialog();
    p = await openPlugins();
    check(!!p && p.line === LINE, 'the Plugins dialog closed and opened again still says to restart Claude, as the panel keeps it for the session', p);
    await shot('claude-restart-turn-01-line', { features: ['claude-restart-turn'], part: common.EDITOR,
      expect: `A Claude Code chat tab with the Plugins dialog open over the page, opened again after it was closed: at its top the line "${LINE}" with a Restart button, then the Plugins, Built-in and Marketplaces tabs and the plugin restart-demo in the list. No Reload plugins box.` });
    await closeDialog();

    /* ── turn ── */
    await c.send('[turn:claude-restart-turn]');
    const working = await until(async () => { const s = await c.state().catch(() => null); return s && s.status !== 'idle' && s.log.includes(WORK.opening) ? s : null; }, 20000, 150);
    if (!check(!!working, 'a turn runs: its words are on the page and it has not ended', await c.state().catch(() => null))) return;
    const oldPid = (c.received().find((r) => r.received === first) || {}).pid;
    const handed = [];
    for (const q of QUEUED) handed.push(await sendInTurn(c, until, q));
    const rows = await until(async () => { const r = await c.f.evaluate(readQueued).catch(() => null); return r && r.length === 2 ? r : null; }, 20000, 150);
    check(!!rows && rows.every((r, i) => r.includes(QUEUED[i])), 'two messages sent while the turn runs wait as queued rows at the end of the log',
      { rows: rows || await c.f.evaluate(readQueued).catch(() => null), handed });
    p = await openPlugins();
    check(!!p && p.line === LINE, 'while the turn runs, the Plugins dialog has the line', p);
    const before = await end();
    await restart();
    const shut = await until(async () => { const x = await plugins(); return x && !x.cover ? x : null; }, 3000, 50);
    check(!!shut, 'Restart closes the Plugins dialog at once', shut || await plugins());
    const ended = await until(async () => { const e = await end(); return e && e.status === 'idle' && e.interrupted > before.interrupted && programs() === 2 ? e : null; }, 30000, 150);
    check(!!ended && ended.lastStop === 'Interrupted' && ended.errors === before.errors && !ended.note,
      'the turn ends as one Stop ended, its Interrupted row after it and no error, and a new program is started for the conversation', { end: ended || await end(), before, programs: programs() });
    /* The two messages, taken back from the old program, go to the new one and are answered there: each word twice in
       the log, the message's and the reply's. */
    const carried = await until(async () => {
      const got = c.received().filter((r) => typeof r.received === 'string' && r.pid !== oldPid).map((r) => r.received);
      const s = await c.state().catch(() => null);
      const left = await c.f.evaluate(readQueued).catch(() => null);
      if (!s || s.status !== 'idle' || !left || left.length || got.length < 2) return null;
      return { got, left, once: QUEUED.map((q) => s.log.split(q).length - 1), words: ['alpha', 'bravo'].map((w) => (s.log.match(new RegExp(w, 'g')) || []).length) };
    }, 30000, 150);
    check(!!carried && carried.got.slice(0, 2).join(' | ') === QUEUED.join(' | ') && carried.once.join() === '1,1' && carried.words.every((n) => n >= 2),
      'the new program gets the two messages in the order sent and answers them, each once in the log, and no queued row is left',
      { carried, programs: programs(), log: ((await c.state().catch(() => null)) || { log: '' }).log.slice(-600) });
    await shot('claude-restart-turn-02-stopped', { features: ['claude-restart-turn'], part: common.EDITOR,
      expect: `A Claude Code chat tab with no dialog over it: the stopped turn's words "${WORK.opening}", its Bash call row, and under them the word Interrupted after a hollow dot; after it the messages "${QUEUED[0]}" and "${QUEUED[1]}", each once and each answered with its last word; no queued row under them, no error and no line under the message box.` });
    p = await openPlugins();
    check(!!p && !p.line, 'the new program needs no restart: the Plugins dialog has no line any more', p);
    await closeDialog();
    const next = 'Reply with the single word again.';
    await c.send(next);
    const answered = await until(async () => {
      if (!c.received().some((r) => r.received === next)) return null;
      const s = await c.state().catch(() => null);
      return s && s.status === 'idle' && (s.log.match(/again/g) || []).length >= 2 ? s : null;
    }, 30000, 150);
    check(!!answered && programs() === 2, 'the new program answers the next message', { state: answered || await c.state().catch(() => null), programs: programs() });

    /* ── refused ── */
    await c.send(`[turn:claude-map-run]`);
    const bg = await c.ended(RUN.closing, 30000);
    if (!check(!!bg, 'a turn leaves a subagent running in the background and ends', await c.state().catch(() => null))) return;
    p = await openPlugins();
    p = p && await failReload();
    if (!check(!!p && p.line === LINE, 'the session cannot load its plugins again once more: the line', p || await plugins())) return;
    await restart();
    const told = await until(async () => { const e = await end(); return e && e.note ? e : null; }, 15000, 100);
    check(!!told && told.note === REFUSED && programs() === 2, 'with work in the background, Restart is refused: no new program, and the reason under the message box', { end: told || await end(), programs: programs() });
    await shot('claude-restart-turn-03-refused', { features: ['claude-restart-turn'], part: common.EDITOR, settle: 100,
      expect: `A Claude Code chat tab with no dialog over it, the subagent's turn ending with "${RUN.closing}", and under the message box the line "${REFUSED}".` });
    p = await openPlugins();
    check(!!p && p.line === LINE, 'a refused restart leaves the line', p);
    await closeDialog();
    common.drewCleanly(check, await c.state(), 'the conversation restarted from the Plugins dialog');
  } finally {
    for (const gate of [RUN.end, WORK.end]) { try { fs.writeFileSync(path.join(gates, gate), 'done'); } catch (_) { /* gone */ } }
    await c.close();
  }
}

module.exports = { run, sendInTurn, readPlugins, readQueued, readEnd, PLUGIN, LINE, REFUSED, QUEUED };
