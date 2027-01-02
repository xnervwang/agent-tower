// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * How an Antigravity turn ends when it does not end on its own, for test/vscode/chat/run.js on the stand-in agy
 * (lib/agy.js):
 *   stopped   a turn agy holds (its `hold` turn) stopped with the page's Stop button: agy is sent session/cancel, the turn
 *             ends in one Interrupted row, as the Claude Code panel ends a stopped turn, with no "Stopped." line, and the
 *             page is idle again
 *   killed    agy killed while it runs a turn (its process id from FAKE_AGY_PID): over the log the page shows the box of a
 *             program that quit, as the Claude Code panel's new look words it: "Antigravity stopped unexpectedly.",
 *             "Send a message to continue this session." and Details naming the signal, SIGKILL (on Windows, which ends a
 *             process with no signal, Details alone)
 * The channel and the tab are put back.
 */
const fs = require('fs');
const path = require('path');
const agy = require('./agy');

const EDITOR = '#workbench\\.parts\\.editor';

/* In the page: its state, the log's words, the Interrupted rows and the lines that say Stopped. */
function readEnd() {
  const log = document.getElementById('log');
  const shown = (n) => !!n && n.getClientRects().length > 0;
  const all = log ? [...log.querySelectorAll('*')].filter((n) => shown(n) && n.children.length === 0) : [];
  const words = all.map((n) => n.textContent.trim()).filter(Boolean);
  const box = document.getElementById('exitBox');
  return { status: document.body.dataset.status || '', interrupted: words.filter((w) => w === 'Interrupted').length, stopped: words.filter((w) => /^Stopped\.?$/.test(w)).length,
    text: log ? log.innerText.replace(/\s+/g, ' ').trim().slice(-1500) : '', exit: box && !box.hidden && shown(box) ? box.innerText.replace(/\s+/g, ' ').trim() : '' };
}

/* t: { page, call, check, shot, until, sleep, root } */
async function run(t) {
  const { page, check, shot, until, sleep, root } = t;
  const k = agy.kit(t);
  const was = await k.was();
  const log = path.join(root, 'antigravity-stop.jsonl');
  const pidFile = path.join(root, 'antigravity-stop.pid');
  let id = '';
  try {
    await k.channel({ FAKE_AGY_LOG: log, FAKE_AGY_PID: pidFile });
    const o = await k.open();
    id = o.id;
    if (!check(!!o.f, 'antigravity stop: New Antigravity Conversation opens a page', o.id)) return;
    const f = o.f;
    const read = () => f.evaluate(readEnd).catch(() => null);

    // AS1. Stop.
    await k.send(f, 'hold until stopped');
    const busy = await until(async () => { const r = await read(); return r && r.status === 'working' ? r : null; }, 20000, 200);
    if (!check(!!busy, 'antigravity stop: agy\'s turn runs', await read())) return;
    /* agy takes a message sent now into this turn, so the box does not say it queues one. */
    const joins = await f.evaluate(() => document.getElementById('input').placeholder).catch(() => null);
    check(joins === 'Add to the running turn…', 'antigravity stop: while the turn runs the empty message box says a message joins it, not "Queue another message…"', joins);
    await f.click('#stop');
    const cancel = await until(() => (agy.read(log).some((m) => m.method === 'session/cancel') || null), 10000, 200);
    check(!!cancel, 'antigravity stop: the Stop button sends agy session/cancel', agy.read(log).map((m) => m.method || 'reply'));
    const idle = await until(async () => { const r = await read(); return r && r.status === 'idle' && r.interrupted > 0 ? r : null; }, 15000, 200);
    await sleep(2000);
    const r1 = await read();
    check(!!idle && r1.interrupted === 1 && r1.stopped === 0 && r1.status === 'idle', 'antigravity stop: the turn ends in one Interrupted row, with no "Stopped." line, and the page is idle', r1);
    await page.mouse.move(2, 450);
    await shot('antigravity-stop-01-interrupted', { on: page, part: EDITOR, features: ['antigravity-stop'],
      expect: 'An Antigravity conversation in a dark theme: your message "hold until stopped", then one small "Interrupted" row ending the turn, and the empty message box ready for a new message. Not: a "Stopped." line, "Working…" still showing, an error, or two Interrupted rows.' });

    // AS2. agy killed during a turn.
    await k.send(f, 'hold again');
    const busy2 = await until(async () => { const r = await read(); return r && r.status === 'working' ? r : null; }, 20000, 200);
    let pid = 0;
    try { pid = Number(fs.readFileSync(pidFile, 'utf8')) || 0; } catch (_) { pid = 0; }
    if (!check(!!busy2 && pid > 0, 'antigravity stop: agy runs a second turn, and its process id is known', { busy: !!busy2, pid })) return;
    try { process.kill(pid, 'SIGKILL'); } catch (e) { check(false, 'antigravity stop: agy is killed', e.message); return; }
    const box = await until(async () => { const r = await read(); return r && r.exit ? r : null; }, 20000, 300);
    const said = (box || await read() || {}).exit || '';
    check(said.startsWith('Antigravity stopped unexpectedly.') && said.includes('Send a message to continue this session.') && (process.platform === 'win32' ? /Details/.test(said) : /SIGKILL/.test(said)),
      'antigravity stop: once agy is killed the page shows the box of a program that quit: "Antigravity stopped unexpectedly.", how to go on, and its details', said);
    await sleep(500);
    await page.mouse.move(2, 450);
    await shot('antigravity-stop-02-exited', { on: page, part: EDITOR, features: ['antigravity-stop'],
      expect: 'The same Antigravity conversation after agy was killed during its turn "hold again": a red-edged box over the log saying "Antigravity stopped unexpectedly." and "Send a message to continue this session.", with "Details" (on Linux and macOS "Details · SIGKILL") and Show logs under it, and the page no longer working. Not: "OpenCode" or "Claude Code" in the box, an empty box, or the page still showing Working….' });
  } finally {
    if (id) await k.close(id);
    await k.putBack(was).catch(() => {});
  }
}

module.exports = { run, readEnd };
