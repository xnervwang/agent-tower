// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Focus view's one fold for a turn of many steps on a Claude Code page, for test/vscode/chat/run.js on the stand-in
 * claude program (lib/t3-replies-common.js, the turn helper/stand-in-turns/claude-focus-steps.js): thirteen steps between
 * your message and the reply, four thoughts with words among five commands (one of which fails), three reads and a code
 * search, fold into one row, as the Claude Code panel folds every step between two texts (media/focus-folds.js):
 *   thinking   while the third thought streams (gate `think`), the turn is your message and one row, which says
 *              "Thinking…" and "6 tool calls · 1 failed", its one time line over its words with the time and the delay
 *   running    while the last command runs (gate `run`), the same one row says "Running a command…" and
 *              "9 tool calls · 1 failed"
 *   settled    once the turn has ended: your message, one row "Read 3 files, searched code, ran 5 commands · 1 failed"
 *              with one time line, a span from its first step to its last, then the reply; no thought and no call in a
 *              row of its own, and of the turn's lines of times and figures only the row's and the reply's
 *   opened     a click on the row shows its thirteen steps, the thoughts among them, ended by a Collapse row, and
 *              writes focus_fold_toggled with expanded=true and the counts to the extension's log; Collapse folds them
 *              again and writes expanded=false
 *   look       the row's time line is over its words, from their left edge, inside the row and clear of the words, in
 *              one line; its chevron is on the words' line after them
 * The settings go back as they were.
 */
const fs = require('fs');
const path = require('path');
const common = require('./t3-replies-common');
const { STEPS } = require('../helper/stand-in-turns/claude-focus-steps');

const ASK = 'Check how the upload client retries.';

/* In the page: whether Focus view is on, the page's state and the log's visible rows in order, each with its kind
   ('user', 'line', 'end', 'reply', 'tool', 'reasoning' or 'other'), its words (a line's own, without its time line), and
   for a line its time line's words, whether it is open, and the boxes of its time line, its words and its chevron. */
function readSteps() {
  const log = document.getElementById('log');
  const shown = (n) => !!n && n.getClientRects().length > 0 && getComputedStyle(n).display !== 'none';
  const box = (e) => { if (!e) return null; const b = e.getBoundingClientRect(); return { left: b.left, right: b.right, top: b.top, bottom: b.bottom }; };
  const kind = (n) => (n.classList.contains('focus-line') ? 'line' : n.classList.contains('focus-end') ? 'end' : n.matches('.msg.user') ? 'user'
    : n.matches('.msg.reply') ? 'reply' : n.classList.contains('tool') ? 'tool' : n.classList.contains('reasoning') ? 'reasoning' : 'other');
  const rows = log ? [...log.children].filter((n) => n.id !== 'status' && n.id !== 'queued' && !n.classList.contains('focus-bg') && shown(n)).map((n) => {
    const k = kind(n);
    if (k !== 'line') return { k, text: (n.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 200), metas: [...n.querySelectorAll('.meta')].filter(shown).length };
    const stamp = n.querySelector(':scope > .focus-stamp');
    const label = n.querySelector(':scope > .focus-words');
    const range = document.createRange();
    if (stamp) range.selectNodeContents(stamp);
    const lines = stamp ? new Set([...range.getClientRects()].filter((x) => x.width > 0).map((x) => Math.round(x.top))).size : 0;
    return { k, text: [label, n.querySelector(':scope > .focus-rest')].filter(shown).map((x) => x.innerText).join(' ').replace(/\s+/g, ' ').trim(),
      stamp: shown(stamp) ? stamp.innerText.replace(/\s+/g, ' ').trim() : '', open: n.getAttribute('aria-expanded') === 'true', classes: n.className,
      row: box(n), stampBox: shown(stamp) ? box(stamp) : null, words: box(label), chev: box(n.querySelector(':scope > .chev')), stampLines: lines,
      cut: !!stamp && stamp.scrollWidth > stamp.clientWidth + 1 && getComputedStyle(stamp).textOverflow !== 'ellipsis' };
  }) : [];
  return { focus: document.body.classList.contains('focus-view'), status: document.body.dataset.status || '', rows };
}

/* The rows of the turn of ASK, from your message up to the next message. */
function turnOf(r) {
  const rows = r ? r.rows : [];
  const at = rows.findIndex((x) => x.k === 'user' && x.text.includes(ASK));
  return at < 0 ? [] : rows.slice(at);
}

/* t: { page, call, check, shot, until, sleep, root, logs, id } */
async function run(t) {
  const { call } = t;
  const { setting } = require('./window').helpers(call);
  const focusWas = await call('return vscode.workspace.getConfiguration().inspect("agentTower.chat.focusView").globalValue;');
  let c = null;
  try {
    await setting('agentTower.chat.focusView', true);
    c = await steps(t);
  } finally {
    if (c) await c.close();
    await setting('agentTower.chat.focusView', focusWas === undefined ? null : focusWas).catch(() => {});
  }
}

async function steps(t) {
  const { check, shot, until, root, logs, id: ext } = t;
  const gates = path.join(root, 'claude-focus-steps-gates');
  fs.mkdirSync(gates, { recursive: true });
  const c = await common.open(t, 'focus-steps', { T7_BG_GATES: gates });
  if (!c) return null;
  const read = () => c.f.evaluate(readSteps).catch(() => null);
  const when = (ok, ms = 30000) => until(async () => { const r = await read(); return r && ok(r) ? r : null; }, ms, 200);
  /* The extension's log (lib/key-times.js chatLog): its lines that tell of a fold opened or folded in this conversation,
     from every session folder's windows. A step before this one that opened a window of its own left a newer folder
     than this window's, so the last folder by name is not always this window's. */
  const toggles = () => {
    const readFile = (f) => { try { return fs.readFileSync(f, 'utf8'); } catch (_) { return ''; } };
    if (!logs || !fs.existsSync(logs)) return [];
    const windows = (dir) => { try { return fs.readdirSync(dir).filter((d) => d.startsWith('window')); } catch (_) { return []; } };
    return fs.readdirSync(logs).sort().flatMap((s) => windows(path.join(logs, s)).map((d) => readFile(path.join(logs, s, d, 'exthost', ext, 'Agent Tower Chat.log'))))
      .join('\n').split(/\r?\n/).filter((l) => l.includes(`focus_fold_toggled of ${c.id}:`));
  };
  const lineOf = (r) => turnOf(r).filter((x) => x.k === 'line');
  const looks = (what, l) => {
    check(!!l && !!l.stampBox && !!l.words && l.stampBox.bottom <= l.words.top + 0.5 && Math.abs(l.stampBox.left - l.words.left) <= 0.5
      && l.stampBox.right <= l.row.right + 0.5 && l.stampLines === 1 && !l.cut,
      `${what}: the row's time line is one line over its words, from their left edge, inside the row and clear of the words`, l);
    check(!!l && !!l.chev && !!l.words && l.chev.left >= l.words.right - 0.5 && l.chev.top < l.words.bottom && l.chev.bottom > l.words.top,
      `${what}: the row's chevron is on its words' line, after them`, l);
  };
  try {
    if (!check(!!(await when((r) => r.focus, 15000)), 'Focus view is on in the new conversation', await read())) return c;
    await c.send(`[turn:claude-focus-steps] think=fs-think run=fs-run ${ASK}`);

    // FS1. The third thought streams: one row, "Thinking…" and the calls so far.
    const thinking = await when((r) => lineOf(r).length && /^Thinking…/.test(lineOf(r)[0].text), 30000);
    const t1 = turnOf(thinking || await read());
    check(!!thinking && JSON.stringify(t1.map((x) => x.k)) === JSON.stringify(['user', 'line']) && t1[1].text === 'Thinking… 6 tool calls · 1 failed',
      'while the model thinks, the turn is your message and one row saying "Thinking… 6 tool calls · 1 failed", no thought or call in a row of its own', t1);
    check(!!thinking && /\d\d:\d\d/.test(t1[1].stamp) && !t1[1].stamp.includes('→'), 'while it runs, the row has one time line, the time and the delay after your message', t1[1]);
    if (thinking) looks('thinking', t1[1]);
    await shot('claude-focus-steps-01-thinking', { features: ['claude-focus-steps'], part: common.EDITOR,
      expect: `Focus view on a Claude Code page while the model thinks: your message "${ASK}" and under it one folded row: a small grey line of times and figures over the words "Thinking…" and, in grey, "6 tool calls · 1 failed", with a chevron after them. Not: a row "Thought for…" or "Thinking…" of its own, a call row, the time line beside the words.` });
    fs.writeFileSync(path.join(gates, 'fs-think'), 'go');

    // FS2. The last command runs: the same row, "Running a command…".
    const running = await when((r) => lineOf(r).length && /^Running a command…/.test(lineOf(r)[0].text), 30000);
    const t2 = turnOf(running || await read());
    check(!!running && JSON.stringify(t2.map((x) => x.k)) === JSON.stringify(['user', 'line']) && t2[1].text === 'Running a command… 9 tool calls · 1 failed',
      'while the last command runs, the same one row says "Running a command… 9 tool calls · 1 failed"', t2);
    await shot('claude-focus-steps-02-running', { features: ['claude-focus-steps'], part: common.EDITOR,
      expect: `The same conversation while the last command runs: your message and one folded row, its small grey time line over the words "Running a command…" and "9 tool calls · 1 failed" in grey. Not: more than one folded row for the turn.` });
    fs.writeFileSync(path.join(gates, 'fs-run'), 'go');

    // FS3. The turn has ended: one row saying what was done, a span for its time line, then the reply.
    check(!!(await c.ended(STEPS.done, 30000)), `the turn ends with its reply "${STEPS.done}"`, await c.state().catch(() => null));
    const done = await when((r) => { const x = turnOf(r); return x.length >= 3 && x[1].k === 'line' && /^Read 3 files/.test(x[1].text) && x[2].k === 'reply'; }, 15000);
    const t3 = turnOf(done || await read());
    check(!!done && JSON.stringify(t3.map((x) => x.k)) === JSON.stringify(['user', 'line', 'reply']),
      'once the turn has ended it is your message, one row and the reply: no thought and no call in a row of its own', t3.map((x) => [x.k, x.text.slice(0, 60)]));
    check(!!done && t3[1].text === 'Read 3 files, searched code, ran 5 commands · 1 failed', 'the row says what the calls did and that one failed', t3[1]);
    check(!!done && /\d\d:\d\d:\d\d→\d\d:\d\d:\d\d/.test(t3[1].stamp) && /ctx \d+%/.test(t3[1].stamp),
      "the row's one time line is a span from its first step to its last, with the figures", t3[1]);
    check(!!done && !t3.some((x) => /Thought for/.test(x.text)), 'no "Thought for" row in the turn', t3);
    if (done) looks('settled', t3[1]);
    await shot('claude-focus-steps-03-folded', { features: ['claude-focus-steps'], part: common.EDITOR,
      expect: `Focus view once the turn has ended: your message "${ASK}", one folded row with a small grey line "hh:mm:ss→hh:mm:ss · ctx …" over the words "Read 3 files, searched code, ran 5 commands · 1 failed" ("1 failed" in red) and a chevron, then the reply "${STEPS.done}" with its own small time line over it. Not: thought rows, call rows, a second folded row, a time line on the row's words' line.` });

    // FS4. A click opens the row: its thirteen steps, ended by Collapse; the log says so; Collapse folds them again.
    const before = toggles().length;
    await c.f.click('#log .focus-line >> nth=-1');
    const opened = await when((r) => { const x = turnOf(r); return x.some((y) => y.k === 'end') ? r : null; }, 10000);
    const t4 = turnOf(opened || await read());
    const inside = t4.slice(2, t4.findIndex((x) => x.k === 'end'));
    check(!!opened && t4[1].k === 'line' && t4[1].open && inside.filter((x) => x.k === 'reasoning').length === 4 && inside.filter((x) => x.k === 'tool').length === 9,
      'a click on the row shows its thirteen steps under it, the four thoughts among the nine calls, ended by a Collapse row', t4.map((x) => [x.k, x.text.slice(0, 40)]));
    const opens = await until(async () => { const l = toggles(); return l.length > before ? l.slice(before) : null; }, 10000, 250);
    check(!!opens && /: expanded=true tool_call_count=9 hidden_step_count=13 error_count=1$/.test(opens[0]),
      "the click writes focus_fold_toggled to the extension's log, opened, with the fold's counts", { opens, logs: !!logs });
    await shot('claude-focus-steps-04-opened', { features: ['claude-focus-steps'], part: common.EDITOR,
      expect: 'The folded row opened: under it the thoughts ("Thought for 1s" and so on) and the call rows of the turn in order, a failed "npm test -- retry" among them, then a "Collapse" row. Not: steps missing between the row and Collapse.' });
    await c.f.click('#log .focus-end >> nth=-1');
    const folded = await when((r) => { const x = turnOf(r); return !x.some((y) => y.k === 'end') && x.filter((y) => y.k === 'line').length === 1 ? r : null; }, 10000);
    check(!!folded && JSON.stringify(turnOf(folded).map((x) => x.k)) === JSON.stringify(['user', 'line', 'reply']), 'Collapse folds the steps into the one row again', folded && turnOf(folded).map((x) => x.k));
    const closes = await until(async () => { const l = toggles(); return l.length > before + 1 ? l.slice(before + 1) : null; }, 10000, 250);
    check(!!closes && /: expanded=false tool_call_count=9 hidden_step_count=13 error_count=1$/.test(closes[0]), "and writes focus_fold_toggled with expanded=false", closes);
    common.drewCleanly(check, await c.state().catch(() => null), 'the fold of many steps');
  } catch (e) {
    check(false, `the step runs through: ${e && e.message}`);
  }
  return c;
}

module.exports = { run, readSteps, turnOf };
