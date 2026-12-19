// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Messages that come while a Claude Code turn runs, for test/vscode/chat/run.js on the stand-in claude program
 * (lib/t3-replies-common.js, with its transcript, the lifecycle profile stand-in-profiles/claude-midturn.js and the turn
 * of helper/stand-in-turns/claude-midturn.js), with agentTower.chat.runInBackground off so that a reload opens the
 * conversation again from its transcript. While the turn's second command runs, a message of yours and a supervisor's
 * notice are sent; they wait in the queue, and once that command's result is in the program adds both to the turn, as
 * Claude Code does. Each then shows in the log once, after the second command and before the third, the notice drawn
 * as a notice, and the queue is empty. With Focus view on both still show, and after a reload the page redrawn from
 * the transcript shows the same. A command run in the background that ends between two turns, before your next
 * message, shows its end as the Claude Code panel does, on its row alone: no Running there and the success mark's dot,
 * and no line of the end in the log. Its notice does not move the start of that message's turn. The settings go back
 * as they were.
 */
const fs = require('fs');
const path = require('path');
const common = require('./t3-replies-common');
const { MID } = require('../helper/stand-in-turns/claude-midturn');
const { FOCUS } = require('../helper/stand-in-turns/claude-focus-text');

const ASK = 'Fix the retry in the upload client.';
const MINE = 'Also keep the retry count in the log.';
const NOTICE = 'Supervisor notice from Agent Tower, not a message from the user: a conversation you manage changed.\n'
  + '- "Release notes" (claude:00000000-0000-4000-8000-0000000000aa) finished its turn. Its reply begins: The notes for the upload client are drafted.';
const NOTICE_WORDS = 'The notes for the upload client are drafted';
const AGAIN = 'Fix the retry once more.';

/* In the page: the log's visible rows in order, each { k, text }: 'user', 'reply', 'tool', 'aside', 'notice', 'line'
   (Focus view's), 'other', leaving out the working line and the queue; and the queued messages' text. */
function readRows() {
  const log = document.getElementById('log');
  const shown = (n) => n.getClientRects().length > 0 && getComputedStyle(n).display !== 'none';
  const kind = (n) => (n.classList.contains('focus-line') ? 'line' : n.matches('.msg.user') ? 'user' : n.matches('.msg.reply') ? 'reply'
    : n.classList.contains('tool') ? 'tool' : n.classList.contains('aside') ? 'aside' : n.classList.contains('notice') ? 'notice' : 'other');
  const rows = log ? [...log.children].filter((n) => n.id !== 'status' && n.id !== 'queued' && shown(n) && !n.classList.contains('focus-bg') && !n.classList.contains('focus-end'))
    .map((n) => ({ k: kind(n), text: (n.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 600) })) : [];
  const q = document.getElementById('queued');
  return { focus: document.body.classList.contains('focus-view'), status: document.body.dataset.status || '', rows,
    queued: q && shown(q) ? q.textContent.replace(/\s+/g, ' ').trim() : '' };
}

/* In the page: the row of the Bash call described as `words`: whether it runs in the background, whether its Running
   pill shows, its dot's fill and the success mark as the page resolves it; null without the row. */
function bgRow(words) {
  const row = [...document.querySelectorAll('#log > .tool[data-tool="Bash"]')].find((r) => { const s = r.querySelector('.tool-summary'); return !!s && s.textContent.includes(words); });
  if (!row) return null;
  const pill = row.querySelector(':scope > .tool-head .bg-word');
  const d = document.createElement('span');
  d.style.setProperty('background-color', 'var(--cc-success-mark)');
  row.append(d);
  const success = getComputedStyle(d).backgroundColor;
  d.remove();
  return { runs: row.classList.contains('bg-runs'), pill: !!pill && getComputedStyle(pill).display !== 'none', dot: getComputedStyle(row, '::before').backgroundColor, success };
}

/* Where the two messages sit in the turn of `ask`: the rows that hold them, and the rows of the second and third
   commands. */
function placed(r, ask) {
  const rows = r ? r.rows : [];
  const at = rows.findIndex((x) => x.k === 'user' && x.text.includes(ask));
  const turn = at < 0 ? [] : rows.slice(at);
  const idx = (pred) => turn.findIndex(pred);
  const mine = turn.filter((x) => x.text.includes(MINE));
  const notices = turn.filter((x) => x.text.includes(NOTICE_WORDS));
  const second = idx((x) => x.k === 'tool' && x.text.includes(MID.second.command));
  const third = idx((x) => x.k === 'tool' && x.text.includes(MID.third.command));
  const m = idx((x) => x.text.includes(MINE));
  const n = idx((x) => x.text.includes(NOTICE_WORDS));
  return { mine: mine.map((x) => x.k), notices: notices.map((x) => x.k), second, third, m, n, queued: r ? r.queued : '' };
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
    await setting('agentTower.chat.focusView', false);
    c = await steps(t, reloaded);
  } finally {
    if (c) await c.close();
    await setting('agentTower.chat.focusView', focusWas === undefined ? null : focusWas).catch(() => {});
    await setting('agentTower.chat.runInBackground', backgroundWas === undefined ? null : backgroundWas).catch(() => {});
    if (hostWas) await reloaded().catch(() => {});
  }
}

async function steps(t, reloaded) {
  const { call, check, shot, until, sleep, root } = t;
  const gates = path.join(root, 'claude-midturn-gates');
  fs.mkdirSync(gates, { recursive: true });
  const c = await common.open(t, 'midturn', { CLAUDE_STAND_IN_TRANSCRIPT: '1', T7_BG_GATES: gates, CLAUDE_STAND_IN_PROFILE: 'claude-midturn' });
  if (!c) return null;
  const read = () => c.f.evaluate(readRows).catch(() => null);
  const when = (ok, ms = 30000) => until(async () => { const r = await read(); return r && ok(r) ? r : null; }, ms, 200);
  const toggle = () => call('await vscode.commands.executeCommand("agentTower.chat.toggleFocusView"); return true;');
  const inPlace = (p) => p.mine.length === 1 && p.notices.length === 1 && p.second >= 0 && p.third > p.second && p.m > p.second && p.m < p.third
    && p.n > p.second && p.n < p.third && !p.queued.includes(MINE) && !p.queued.includes(NOTICE_WORDS);
  const sendWhileRunning = async (words) => {
    await c.f.fill('#input', words);
    await c.f.press('#input', 'Enter');
  };
  try {
    // MT1. While the second command runs, a message of yours and a supervisor's notice are sent.
    await c.send(`[turn:claude-midturn] gate=m1 ${ASK}`);
    const second = await until(async () => { const s = await c.state().catch(() => null); return s && s.status !== 'idle' && s.log.includes(MID.second.command) ? s : null; }, 30000, 200);
    if (!check(!!second, 'the turn runs its second command', await c.state().catch(() => null))) return c;
    await sendWhileRunning(MINE);
    await sendWhileRunning(NOTICE);
    const waiting = await when((r) => r.queued.includes(MINE) && r.queued.includes('Release notes'), 15000);
    check(!!waiting, 'both wait in the queue while the turn runs', await read());
    await sleep(500);

    // MT2. Both are added to the turn.
    fs.writeFileSync(path.join(gates, 'm1'), 'go');
    const idle = await c.ended(MID.done, 30000);
    check(!!idle, `the turn ends with "${MID.done}"`, await c.state().catch(() => null));
    const live = await when((r) => inPlace(placed(r, ASK)), 10000);
    const p = placed(live || await read(), ASK);
    check(!!live, 'once added to the turn, your message and the notice each show once in the log, after the second command and before the third, and the queue is empty', p);
    check(!!live && p.mine[0] === 'user' && p.notices[0] !== 'user', 'your message is drawn as yours and the notice as a notice', p);
    await shot('claude-midturn-messages-01-taken-up', { features: ['claude-midturn-messages'], part: common.EDITOR,
      expect: `A Claude Code page: the message "${ASK}", the rows of "${MID.first.command}" and "${MID.second.command}", then "${MINE}" as your message and the supervisor's notice as a notice line, then "${MID.third.command}" and the reply "${MID.done}". Not: either message missing, twice, or still in the queue under the log.` });

    // MT3. Focus view on.
    await toggle();
    const folded = await when((r) => r.focus && placed(r, ASK).mine.length === 1 && placed(r, ASK).notices.length === 1, 10000);
    check(!!folded, 'with Focus view on, your message and the notice still show in the turn', placed(await read(), ASK));
    /* The turn of `ask` as a list of row kinds, the two messages as 'mine' and 'notice', to compare with how the
       Claude Code panel folds such a turn. */
    const shape = async () => { const r = await read(); const rows = r ? r.rows : []; const at = rows.findIndex((x) => x.k === 'user' && x.text.includes(ASK));
      return at < 0 ? [] : rows.slice(at).map((x) => (x.text.includes(MINE) ? 'mine' : x.text.includes(NOTICE_WORDS) ? 'notice' : x.k)); };
    const runs = await until(async () => { const k = await shape(); return JSON.stringify(k.slice(0, 6)) === JSON.stringify(['user', 'line', 'mine', 'notice', 'line', 'reply']) ? k : null; }, 10000, 200);
    check(!!runs, 'with Focus view on, the two commands before the messages fold into one line, then come the messages, then the third command folded into its own line before the reply', runs || await shape());
    await toggle();
    await when((r) => !r.focus, 10000);

    // MT4. A command run in the background that ends between two turns.
    const watch = () => c.f.evaluate(bgRow, FOCUS.watch.description).catch(() => null);
    await c.send('[turn:claude-focus-text] notice gate=mt4-watch');
    await c.ended(FOCUS.started, 30000);
    const going = await until(async () => { const w = await watch(); return w && w.runs && w.pill ? w : null; }, 15000, 200);
    check(!!going, 'after that turn its command still runs in the background, its row saying Running', going || await watch());
    fs.writeFileSync(path.join(gates, 'mt4-watch'), 'go');
    const told = await until(async () => { const w = await watch(); return w && !w.runs && !w.pill && w.dot === w.success ? w : null; }, 15000, 200);
    check(!!told, 'once the command ends its row says Running no more and its dot is the success mark, as the Claude Code panel shows the end of a background command', told || await watch());
    await sleep(6000);
    await c.send(`[turn:claude-midturn] ${AGAIN}`);
    await c.ended(MID.done, 30000);
    const timed = await until(async () => { const r = await read(); if (!r) return null; const at = r.rows.findIndex((x) => x.k === 'user' && x.text.includes(AGAIN));
      const reply = at < 0 ? null : r.rows.slice(at).find((x) => x.k === 'reply' && x.text.includes(MID.done)); return reply ? reply : null; }, 15000, 200);
    const secs = timed ? Number((/\b\d{2}:\d{2}:\d{2}\s*(\d+)s/.exec(timed.text) || [])[1]) : NaN;
    check(!!timed && Number.isFinite(secs) && secs < 6, 'the turn of the message sent after the notice is timed from that message, not from the notice six seconds earlier', timed);
    /* Read once the next turn's reply shows: the notice came before that turn on the program's output. */
    const ends = ((await read()) || { rows: [] }).rows.filter((x) => x.k !== 'tool' && x.text.includes(FOCUS.watch.description));
    check(!!timed && ends.length === 0, 'no line of the command\'s end comes in the log, as the Claude Code panel draws none while the conversation runs', ends);

    // MT5. After a reload.
    await reloaded();
    let f = await c.again(30000);
    if (!f) {
      await call(`const x = vscode.window.tabGroups.all.flatMap((g) => g.tabs).find((y) => y.input instanceof vscode.TabInputCustom && y.input.uri.path.split("/")[1] === arg);
        if (x) await vscode.commands.executeCommand("vscode.openWith", x.input.uri, "agentTower.chat.chat", { viewColumn: x.group.viewColumn, preview: false }); return !!x;`, c.id).catch(() => false);
      f = await c.again(30000);
    }
    if (!check(!!f, 'after the window reloads the conversation\'s tab has its page again')) return c;
    const back = await when((r) => r.rows.some((x) => x.k === 'user' && x.text.includes(AGAIN)), 30000);
    const q = placed(back || await read(), ASK);
    check(!!back && inPlace(q) && q.mine[0] === 'user' && q.notices[0] !== 'user', 'redrawn from the transcript, your message and the notice each show once in the same place, the notice still drawn as a notice', q);
  } catch (e) {
    check(false, `the step runs through: ${e && e.message}`);
  }
  return c;
}

module.exports = { run, readRows, placed };
