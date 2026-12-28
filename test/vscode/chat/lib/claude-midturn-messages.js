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
 * and no line of the end in the log. Its notice does not move the start of that message's turn. Notices the program
 * takes up while a turn runs (the turn midnotices of helper/stand-in-turns/cc-probe.js: a background command's end, a
 * monitor's two events and the end of its stream), which it replays where the model reads them, are a line each
 * there, a monitor's event with what it saw in a box, the turn's line running past them, live and after the reload.
 * The settings go back as they were.
 */
const fs = require('fs');
const path = require('path');
const common = require('./t3-replies-common');
const { MID } = require('../helper/stand-in-turns/claude-midturn');
const { FOCUS } = require('../helper/stand-in-turns/claude-focus-text');
const { MIDNOTICES: NOTICED } = require('../helper/stand-in-turns/cc-probe');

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

/* In the page: the rows of the log from the call row described as `from` to the one described as `to`, each
   { k: 'tool' | 'notice' | 'other', steps, words, event }: a notice's words on its line, what the box under it shows,
   and its place on its turn's line (data-steps). Null when either row is missing. */
function midRows([from, to]) {
  const shown = (n) => n.getClientRects().length > 0 && getComputedStyle(n).display !== 'none';
  const rows = [...document.querySelectorAll('#log > *')].filter((n) => n.id !== 'status' && n.id !== 'queued' && shown(n));
  const summary = (n) => { const s = n.querySelector(':scope > .tool-head .tool-summary'); return s ? s.textContent : ''; };
  const a = rows.findIndex((n) => n.classList.contains('tool') && summary(n).includes(from));
  const b = rows.findIndex((n, i) => i > a && n.classList.contains('tool') && summary(n).includes(to));
  if (a < 0 || b < 0) return null;
  const tidy = (t) => String(t || '').replace(/\s+/g, ' ').trim();
  return rows.slice(a, b + 1).map((n) => {
    const words = n.querySelector(':scope .sys-words');
    const event = n.querySelector(':scope > .task-event');
    return { k: n.classList.contains('tool') ? 'tool' : n.classList.contains('notice') ? 'notice' : 'other', steps: n.dataset.steps || '',
      words: words ? tidy(words.innerText) : '', event: event && shown(event) ? tidy(event.innerText) : '' };
  });
}

/* In the page: whether the Bash call row described as `words` runs in the background, whether its Running pill shows,
   its dot's fill, and the success mark's colour as the page resolves it. Null if there is no such row. */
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
  /* MT6's rows, once both its calls show, and whether they are as the Claude Code panel draws them. */
  const midNow = () => c.f.evaluate(midRows, [NOTICED.wait.description, NOTICED.after.description]).catch(() => null);
  const midAt = async () => (await until(async () => { const r = await midNow(); return midOk(r) ? r : null; }, 15000, 200)) || midNow();
  const midOk = (rows) => {
    if (!Array.isArray(rows) || rows.length !== 6) return false;
    const n = rows.slice(1, 5);
    const ev = NOTICED.events;
    return rows[0].k === 'tool' && rows[5].k === 'tool' && n.every((x) => x.k === 'notice' && x.steps === 'through')
      && n[0].words.includes(NOTICED.background.description) && n[0].words.includes('Finished') && n[0].words.startsWith('Command') && n[0].event === ''
      && n[1].words === `Monitor event: "${NOTICED.monitor.description}"` && n[1].event === ev[0]
      && n[2].words === `Monitor event: "${NOTICED.monitor.description}"` && n[2].event === ev[1]
      && n[3].words === `Monitor "${NOTICED.monitor.description}" stream ended` && n[3].event === ''
      && rows[0].steps !== '' && rows[5].steps === 'last';
  };
  const when = (ok, ms = 30000) => until(async () => { const r = await read(); return r && ok(r) ? r : null; }, ms, 200);
  const toggle = () => call('await vscode.commands.executeCommand("agentTower.chat.toggleFocusView"); return true;');
  const inPlace = (p) => p.mine.length === 1 && p.notices.length === 1 && p.second >= 0 && p.third > p.second && p.m > p.second && p.m < p.third
    && p.n > p.second && p.n < p.third && !p.queued.includes(MINE) && !p.queued.includes(NOTICE_WORDS);
  /* The page keeps a message's words in its box until its panel says it took the message (media/chat.js sendTaken),
     and an Enter before then sends nothing; so the next message is typed only once the box has let go of these words,
     as one typed after them by hand would be. True once it has. */
  const sendWhileRunning = async (words) => {
    await c.f.fill('#input', words);
    await c.f.press('#input', 'Enter');
    return !!(await until(() => c.f.evaluate(() => (document.getElementById('input').value === '' ? true : null)).catch(() => null), 15000, 50));
  };
  try {
    // MT1. While the second command runs, a message of yours and a supervisor's notice are sent.
    await c.send(`[turn:claude-midturn] gate=m1 ${ASK}`);
    const second = await until(async () => { const s = await c.state().catch(() => null); return s && s.status !== 'idle' && s.log.includes(MID.second.command) ? s : null; }, 30000, 200);
    if (!check(!!second, 'the turn runs its second command', await c.state().catch(() => null))) return c;
    check(await sendWhileRunning(MINE), 'your message leaves the box as its panel takes it', await read());
    check(await sendWhileRunning(NOTICE), "the supervisor's notice leaves the box as its panel takes it", await read());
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

    // MT4. A background command that ends between two turns.
    const watch = () => c.f.evaluate(bgRow, FOCUS.watch.description).catch(() => null);
    await c.send('[turn:claude-focus-text] notice gate=mt4-watch');
    await c.ended(FOCUS.started, 30000);
    const going = await until(async () => { const w = await watch(); return w && w.runs && w.pill ? w : null; }, 15000, 200);
    check(!!going, 'after the turn the background command is still running, and its row says Running', going || await watch());
    fs.writeFileSync(path.join(gates, 'mt4-watch'), 'go');
    const told = await until(async () => { const w = await watch(); return w && !w.runs && !w.pill && w.dot === w.success ? w : null; }, 15000, 200);
    check(!!told, 'when the command ends, its row drops Running and its dot turns to the success mark, as on the Claude Code panel', told || await watch());
    await sleep(6000);
    await c.send(`[turn:claude-midturn] ${AGAIN}`);
    await c.ended(MID.done, 30000);
    const timed = await until(async () => { const r = await read(); if (!r) return null; const at = r.rows.findIndex((x) => x.k === 'user' && x.text.includes(AGAIN));
      const reply = at < 0 ? null : r.rows.slice(at).find((x) => x.k === 'reply' && x.text.includes(MID.done)); return reply ? reply : null; }, 15000, 200);
    const secs = timed ? Number((/\b\d{2}:\d{2}:\d{2}\s*(\d+)s/.exec(timed.text) || [])[1]) : NaN;
    check(!!timed && Number.isFinite(secs) && secs < 6, 'the turn of the message sent after the notice is timed from that message, not from the notice six seconds earlier', timed);
    /* Read after the next turn's reply shows, since the program printed the notice before that turn. */
    const ends = ((await read()) || { rows: [] }).rows.filter((x) => x.k !== 'tool' && x.text.includes(FOCUS.watch.description));
    check(!!timed && ends.length === 0, 'no end line for the command appears in the log; the Claude Code panel draws none while the conversation runs', ends);

    // MT6. Notices the program takes up while a turn runs, which it replays where the model reads them.
    await c.send('[turn:cc-probe] midnotices');
    await c.ended(NOTICED.done, 30000);
    const mid = await midAt();
    check(midOk(mid), `while the conversation runs, the background command's end, each of the monitor's two events with what it saw in a box, and the end of its stream are a line each between "${NOTICED.wait.description}" and "${NOTICED.after.description}", the turn's line running past them, as the Claude Code panel draws them`, mid);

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
    const midBack = await midAt();
    check(midOk(midBack), 'redrawn from the transcript, the four notices taken up in that turn are the same lines in the same place, the line running past them', midBack);
  } catch (e) {
    check(false, `the step runs through: ${e && e.message}`);
  }
  return c;
}

module.exports = { run, readRows, placed };
