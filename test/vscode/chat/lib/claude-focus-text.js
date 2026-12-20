// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Focus view with a long reply between two runs of calls, for test/vscode/chat/run.js on the stand-in claude program
 * (lib/t3-replies-common.js and the turn helper/stand-in-turns/claude-focus-text.js), with the conversation's
 * transcript and agentTower.chat.runInBackground off, so that a reload opens the conversation again from its
 * transcript. As the Claude Code panel folds each run of calls between two texts into a row of its own, Focus view
 * shows, from the top: your message, a line for the first four calls, the whole reply, a line for the one command
 * after it, and the last line; no line is over your message, and a click on the second line shows that command alone.
 * It is read while the last command runs (the turn waits at a gate, t7-bg-kit.js), once the turn has ended, and after
 * the window reloads. The same holds when a command run in the background ends between the turns, before your message;
 * its own line says a command was started while it runs and that one ran once it ended.
 * With Focus view off the log shows every call and no line. The settings go back as they were.
 */
const fs = require('fs');
const path = require('path');
const common = require('./t3-replies-common');
const { FOCUS } = require('../helper/stand-in-turns/claude-focus-text');

const ASK = 'Check how the upload client retries.';
const ASK_AGAIN = 'Check the retries once more.';
const PARAGRAPHS = FOCUS.report.split('\n\n');
const flat = (s) => String(s || '').replace(/\s+/g, ' ').trim();

/* In the page: whether Focus view is on, the page's state and the log's visible rows in order, each with its kind
   ('user', 'line' for Focus view's line, 'end' for its Collapse row, 'bg' for Run in background, 'reply', 'tool',
   'notice', 'reasoning' or 'other' with its class names), its words (a line's own, without its time line, which is
   `stamp`) and, for a line, whether it is open; the working line and the queued messages at the log's end left out. */
function readFocus() {
  const log = document.getElementById('log');
  const shown = (n) => n.getClientRects().length > 0 && getComputedStyle(n).display !== 'none';
  const kind = (n) => (n.classList.contains('focus-line') ? 'line' : n.classList.contains('focus-end') ? 'end' : n.classList.contains('focus-bg') ? 'bg'
    : n.matches('.msg.user') ? 'user' : n.matches('.msg.reply') ? 'reply' : n.classList.contains('tool') ? 'tool'
      : n.classList.contains('notice') ? 'notice' : n.classList.contains('reasoning') ? 'reasoning' : 'other');
  const words = (n) => (kind(n) === 'line' ? [...n.querySelectorAll(':scope > .focus-words, :scope > .focus-rest')].map((x) => x.innerText).join(' ') : n.innerText || n.textContent || '');
  const stampOf = (n) => { const s = kind(n) === 'line' ? n.querySelector(':scope > .focus-stamp') : null; return s && shown(s) ? s.innerText.replace(/\s+/g, ' ').trim() : ''; };
  const rows = log ? [...log.children].filter((n) => n.id !== 'status' && n.id !== 'queued' && shown(n)).map((n) => ({ k: kind(n),
    text: String(words(n)).replace(/\s+/g, ' ').trim().slice(0, 4000), stamp: stampOf(n), open: n.getAttribute('aria-expanded') || '', live: n.classList.contains('live'),
    ...(kind(n) === 'other' ? { cls: n.className } : {}) })) : [];
  return { focus: document.body.classList.contains('focus-view'), status: document.body.dataset.status || '', rows };
}

/* In the page: clicks the `n`th visible Focus view line, counting from 0. */
function clickLine(n) {
  const shown = [...document.querySelectorAll('#log .focus-line')].filter((x) => x.getClientRects().length > 0);
  if (!shown[n]) return false;
  shown[n].click();
  return true;
}

/* The rows of the turn that `ask` started, from its row up to the next message, leaving out Run in background. */
function turnRows(r, ask) {
  const rows = r ? r.rows.filter((x) => x.k !== 'bg') : [];
  const at = rows.findIndex((x) => x.k === 'user' && x.text.includes(ask));
  if (at < 0) return null;
  const next = rows.findIndex((x, i) => i > at && x.k === 'user');
  return { before: rows.slice(0, at), rows: rows.slice(at, next < 0 ? rows.length : next) };
}

/* Whether the turn of `ask` is laid out as the header says, the last line only once it has `ended`: its rows, or the
   reason it is not. */
function laidOut(r, ask, ended) {
  const t = turnRows(r, ask);
  if (!t) return { ok: false, why: 'no message row', rows: r && r.rows.map((x) => x.k) };
  const kinds = t.rows.map((x) => x.k);
  const want = ended ? ['user', 'line', 'reply', 'line', 'reply'] : ['user', 'line', 'reply', 'line'];
  const reply = t.rows[2] ? flat(t.rows[2].text) : '';
  const whole = PARAGRAPHS.every((p) => reply.includes(flat(p)));
  const last = !ended || (t.rows[4] && t.rows[4].text.includes(FOCUS.done));
  const above = t.before.length > 0 && ['line', 'end'].includes(t.before[t.before.length - 1].k);
  return { ok: JSON.stringify(kinds) === JSON.stringify(want) && whole && !!last && !above, kinds, whole, above, lines: t.rows.filter((x) => x.k === 'line').map((x) => x.text) };
}

/* t: { page, call, ext, check, shot, until, sleep, reload, folder, root } */
async function run(t) {
  const { call, ext, until, reload } = t;
  const { setting } = require('./window').helpers(call);
  const reloaded = async () => { await reload(); return until(() => ext('return !!(api && api.test);'), 60000); };
  const hostWas = await ext('return api.test.usesHost();');
  const backgroundWas = await call('return vscode.workspace.getConfiguration().inspect("agentTower.chat.runInBackground").globalValue;');
  const focusWas = await call('return vscode.workspace.getConfiguration().inspect("agentTower.chat.focusView").globalValue;');
  let c = null;
  try {
    await setting('agentTower.chat.runInBackground', false);
    if (hostWas) await reloaded();
    await setting('agentTower.chat.focusView', true);
    c = await steps(t, reloaded);
  } finally {
    if (c) await c.close();
    await setting('agentTower.chat.focusView', focusWas === undefined ? null : focusWas).catch(() => {});
    await setting('agentTower.chat.runInBackground', backgroundWas === undefined ? null : backgroundWas).catch(() => {});
    if (hostWas) await reloaded().catch(() => {});
  }
}

async function steps(t, reloaded) {
  const { call, check, shot, until, root } = t;
  const gates = path.join(root, 'claude-focus-text-gates');
  fs.mkdirSync(gates, { recursive: true });
  const c = await common.open(t, 'focus-text', { CLAUDE_STAND_IN_TRANSCRIPT: '1', T7_BG_GATES: gates });
  if (!c) return null;
  const read = () => c.f.evaluate(readFocus).catch(() => null);
  const when = (ok, ms = 30000) => until(async () => { const r = await read(); return r && ok(r) ? r : null; }, ms, 200);
  const toggle = () => call('await vscode.commands.executeCommand("agentTower.chat.toggleFocusView"); return true;');
  const open = (n) => c.f.evaluate(clickLine, n);

  /* Plays the turn of `ask` with gate `gate` and reads the page while its last command waits at the gate and again
     once the turn has ended. It waits on the turn's state as the page reports it, not on the layout, so that a wrong
     layout is still read and reported. */
  const turn = async (tag, ask, gate) => {
    await c.send(`[turn:claude-focus-text] gate=${gate} ${ask}`);
    const atGate = await until(async () => { const s = await c.state().catch(() => null); return s && s.status !== 'idle' && s.log.includes(PARAGRAPHS[3].slice(0, 60)) ? s : null; }, 30000, 200);
    check(!!atGate, `${tag}: the turn writes its reply and runs its last command`, await c.state().catch(() => null));
    const running = atGate ? await when((r) => r.status !== 'idle' && laidOut(r, ask, false).ok, 10000) : null;
    const live = running ? laidOut(running, ask, false) : null;
    check(!!running && /^Running a command…/.test(live.lines[1] || '') && !/^Running/.test(live.lines[0] || ''),
      `${tag}: while the last command runs, Focus view shows the message, a line for the first four calls, the whole reply, then a line saying a command is running, with no line above the message`,
      running ? live : laidOut(await read(), ask, false));
    fs.writeFileSync(path.join(gates, gate), 'go');
    const idle = await c.ended(FOCUS.done, 30000);
    check(!!idle, `${tag}: the turn ends with "${FOCUS.done}"`, await c.state().catch(() => null));
    const ended = idle ? await when((r) => laidOut(r, ask, true).ok, 10000) : null;
    check(!!ended, `${tag}: once the turn ends, Focus view shows from the top the message, a line, the whole reply, a line and the last line "${FOCUS.done}"`, laidOut(await read(), ask, true));
    return !!idle;
  };

  /* Clicks each line of the turn of `ask` and reads what it shows: the first line its four calls, the second its one
     command. */
  const opens = async (tag, ask) => {
    const index = async () => { const r = await read(); const all = r ? r.rows.filter((x) => x.k === 'line') : []; const mine = turnRows(r, ask); return mine ? all.length - mine.rows.filter((x) => x.k === 'line').length : -1; };
    const first = await index();
    const shownCalls = (r) => { const x = turnRows(r, ask); return x ? x.rows.filter((y) => y.k === 'tool') : []; };
    await open(first);
    const one = await when((r) => shownCalls(r).length === 4, 10000);
    const oneRows = turnRows(one || await read(), ask);
    check(!!one && JSON.stringify(oneRows.rows.map((x) => x.k)) === JSON.stringify(['user', 'line', 'tool', 'tool', 'tool', 'tool', 'end', 'reply', 'line', 'reply']),
      `${tag}: a click on the first line shows its four calls, a Collapse row after them, and the second line stays folded`, oneRows && oneRows.rows.map((x) => x.k));
    await open(first);
    await when((r) => shownCalls(r).length === 0, 10000);
    await open(first + 1);
    const two = await when((r) => shownCalls(r).length === 1, 10000);
    const twoRows = turnRows(two || await read(), ask);
    check(!!two && JSON.stringify(twoRows.rows.map((x) => x.k)) === JSON.stringify(['user', 'line', 'reply', 'line', 'tool', 'end', 'reply']) && twoRows.rows[4].text.includes(FOCUS.last.input.command),
      `${tag}: a click on the second line shows that one command alone, "${FOCUS.last.input.command}", the first four calls staying folded`, twoRows && twoRows.rows.map((x) => [x.k, x.text.slice(0, 60)]));
    await open(first + 1);
    await when((r) => shownCalls(r).length === 0, 10000);
  };

  try {
    // FT1. A turn with Focus view on.
    if (!check(!!(await when((r) => r.focus, 15000)), 'Focus view is on in the new conversation', await read())) return c;
    if (await turn('plain', ASK, 'go1')) await opens('plain', ASK);
    await shot('claude-focus-text-01-reply-between-runs', { features: ['claude-focus-text'], part: common.EDITOR,
      expect: `Focus view on a Claude Code page: the message "${ASK}", under it a folded line saying what four calls did, with one small grey line of its times and figures over its words, then the whole reply of four paragraphs, a second folded line "Ran a command" with its own small time line over it, and the last line "${FOCUS.done}". Not: the reply missing, a folded line over the message, or a time line beside a folded line's words.` });

    // FT2. Focus view off.
    await toggle();
    const off = await when((r) => !r.focus && r.rows.filter((x) => x.k === 'tool').length === 5, 15000);
    const offRows = off ? turnRows(off, ASK) : null;
    check(!!off && !off.rows.some((x) => ['line', 'end', 'bg'].includes(x.k)) && offRows.rows.filter((x) => x.k === 'tool').length === 5 && offRows.rows.filter((x) => x.k === 'reply').length === 2,
      'with Focus view off the log shows the five calls and both replies, and no folded line', off ? off.rows.map((x) => x.k) : await read());
    await toggle();
    await when((r) => r.focus && laidOut(r, ASK, true).ok, 15000);

    // FT3. A background command that ends between two turns.
    const NOTICE = 'notice gate=ft3-watch';
    const watchLine = (r) => { const x = turnRows(r, NOTICE); const l = x ? x.rows.find((y) => y.k === 'line') : null; return l ? l.text : ''; };
    await c.send(`[turn:claude-focus-text] ${NOTICE}`);
    const noticed = await until(async () => { const s = await c.state().catch(() => null); return s && s.status === 'idle' && s.log.includes(FOCUS.started) ? s : null; }, 30000, 300);
    check(!!noticed, 'the short turn before the notice ends', await c.state().catch(() => null));
    const going = await when((r) => /^Started a command/.test(watchLine(r)), 15000);
    check(!!going, 'after the turn its line starts "Started a command", since the background command is still running', watchLine(going || await read()));
    fs.writeFileSync(path.join(gates, 'ft3-watch'), 'go');
    const told = await when((r) => /^Ran a command/.test(watchLine(r)), 15000);
    check(!!told, 'when the command ends before the next message, its line changes to "Ran a command", as on the Claude Code panel', watchLine(told || await read()));
    if (await turn('notice', ASK_AGAIN, 'go2')) await opens('notice', ASK_AGAIN);

    // FT4. After a reload.
    await reloaded();
    let f = await c.again(30000);
    if (!f) {
      await call(`const x = vscode.window.tabGroups.all.flatMap((g) => g.tabs).find((y) => y.input instanceof vscode.TabInputCustom && y.input.uri.path.split("/")[1] === arg);
        if (x) await vscode.commands.executeCommand("vscode.openWith", x.input.uri, "agentTower.chat.chat", { viewColumn: x.group.viewColumn, preview: false }); return !!x;`, c.id).catch(() => false);
      f = await c.again(30000);
    }
    if (!check(!!f, 'after the window reloads the conversation\'s tab has its page again')) return c;
    const back = await when((r) => r.focus && r.rows.some((x) => x.k === 'user' && x.text.includes(ASK_AGAIN)), 30000);
    if (back) {
      for (const [tag, ask] of [['reloaded plain', ASK], ['reloaded notice', ASK_AGAIN]]) {
        const l = laidOut(await read(), ask, true);
        check(l.ok, `${tag}: redrawn from the transcript, Focus view shows the message, a line, the whole reply, a line and the last line, with no line above the message`, l);
      }
      await opens('reloaded notice', ASK_AGAIN);
    } else {
      check(false, 'after the reload the page draws both turns again with Focus view on', await read());
    }
  } catch (e) {
    check(false, `the step runs through: ${e && e.message}`);
  }
  return c;
}

module.exports = { run, readFocus, laidOut, turnRows };
