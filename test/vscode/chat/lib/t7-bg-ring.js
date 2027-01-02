// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The row of a Claude Code call whose command runs on in the background, and a turn that goes on across a reload of the
 * window, for test/vscode/chat/run.js on the fake backend.
 *
 * The stand-in claude program's turn t7-bg-task runs a build with Bash's run_in_background and ends while the build
 * runs: the call's row starts with a hollow ring, an edge in the colour of a running call's dot and nothing inside, as
 * the Claude Code panel's new look draws a background command's row, and the background pill under the box counts the
 * task. The build's task then ends as the round says, and the row shows how it ended as the panel's new look does: one
 * that completed has its own filled dot again, one that failed the red dot of a failed call, one that was stopped a grey
 * hollow ring; the pill goes each time.
 *
 * Then, with agentTower.chat.runInBackground off, the stand-in's turn t7-bg-reload calls Bash for a slow check and the
 * window reloads while it runs. The program goes on, writing only to its transcript: the reopened tab shows the turn in
 * progress (the call running, the box's busy words), draws the call's result and the last reply once the transcript has
 * them, the turn still running, and ends the turn only once the program exits. On Windows the program stops with the
 * window instead, as that setting says a window's own conversations do: Node puts each child it starts there in a job
 * object that ends it when the extension host exits. The reopened tab shows the turn stopped, the call among it.
 */
const kit = require('./t7-bg-kit');
const { TASK } = require('../helper/stand-in-turns/t7-bg-task');
const { RELOAD } = require('../helper/stand-in-turns/t7-bg-reload');

/* The message of each round, and the status its build's task ends with. */
const ROUNDS = Object.freeze([
  { ask: '[turn:t7-bg-task] Run the build in the background.', status: 'completed' },
  { ask: '[turn:t7-bg-task] Run it again; this one fails.', status: 'failed' },
  { ask: '[turn:t7-bg-task] Run it once more; I will stop this one.', status: 'stopped' },
]);
const ASK = ROUNDS[0].ask;
const RELOAD_ASK = '[turn:t7-bg-reload] Run the slow check.';
/* What the message box says while the conversation is busy (media/chat.js busyPlaceholder). */
const BUSY = 'Queue another message…';

/* The Bash rows of the log, last turn last, and the pill, as the page draws them; each dot's fill also as [r, g, b, a]
   (0..255, a 0..1) whatever colour space its rule gives it in, and so the page's error mark (--cc-error-mark,
   media/claude-look.css), the red of a failed call's dot on a Claude Code page. */
function readRing() {
  const text = (n) => (n ? n.textContent.replace(/\s+/g, ' ').trim() : '');
  const cv = document.createElement('canvas');
  cv.width = cv.height = 1;
  const cx = cv.getContext('2d', { willReadFrequently: true });
  const rgba = (c) => { cx.clearRect(0, 0, 1, 1); cx.fillStyle = '#000'; cx.fillStyle = c; cx.fillRect(0, 0, 1, 1); const d = cx.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], Math.round(d[3] / 255 * 1000) / 1000]; };
  const rows = [...document.querySelectorAll('#log .tool:not(.other)')].filter((r) => text(r.querySelector('.tool-name')) === 'Bash').map((row) => {
    const s = getComputedStyle(row, '::before');
    return { classes: row.className, summary: text(row.querySelector('.tool-summary')), shown: text(row),
      dot: { borderWidth: s.borderTopWidth, borderStyle: s.borderTopStyle, borderColor: s.borderTopColor, background: s.backgroundColor, fill: rgba(s.backgroundColor) } };
  });
  const probe = document.createElement('span');
  probe.style.color = 'var(--cc-error-mark)';
  (document.getElementById('log') || document.body).append(probe);
  const errorMark = rgba(getComputedStyle(probe).color);
  probe.remove();
  const pill = document.getElementById('background');
  const input = document.getElementById('input');
  return { rows, last: rows[rows.length - 1] || null, pill: pill && !pill.hidden ? text(pill.querySelector('summary')) : null, errorMark,
    status: document.body.dataset.status || '', placeholder: input ? input.placeholder : '', log: text(document.getElementById('log')) };
}
/* Whether colours `a` and `b` ([r, g, b, a]) are the same, a channel off by one at most. */
const same = (a, b) => !!a && !!b && a.slice(0, 3).every((v, i) => Math.abs(v - b[i]) <= 1) && Math.abs(a[3] - b[3]) <= 0.01;

/* t: { page, call, check, shot, until, sleep, folder, root, reload } */
async function run(t) {
  await rounds(t);
  await reloaded(t);
}

async function rounds(t) {
  const { check, shot, until } = t;
  const c = await kit.conversation(t, 'ring');
  if (!c) return;
  const read = () => c.f.evaluate(readRing);
  const runs = (r) => /\bbg-runs\b/.test(r.classes);
  try {
    for (const [i, round] of ROUNDS.entries()) {
      const n = i + 1;
      // R1–R3. A turn that leaves its build running in the background: its Bash row starts with a hollow ring.
      await c.send(round.ask);
      const left = await until(async () => {
        const r = await read();
        return r.status === 'idle' && r.rows.length === n && runs(r.last) ? r : null;
      }, 60000, 300);
      const seen = left || await read();
      check(!!left && c.received().includes(round.ask), `round ${n}: the message plays the stand-in's turn, which ends while its build runs in the background`,
        { page: seen, received: c.received() });
      if (!left) return;
      check(seen.last.summary === TASK.description && kit.hollow(seen.last.dot) && !kit.greyish(seen.last.dot.borderColor),
        `round ${n}: the Bash row of the command left running in the background starts with a hollow ring in the colour of a running call: an edge drawn and nothing inside`, seen.last);
      check(/^1 task\b/.test(seen.pill || ''), `round ${n}: the background pill under the box counts the task as Claude Code counts it ("1 task")`, seen.pill);
      if (n === 1) {
        await shot('t7-bg-ring-01-running', { features: ['claude-background-row'], part: kit.EDITOR,
          expect: `A Claude Code chat tab: the message "${ASK}", the reply "${TASK.opening}", then a call row "Bash" with "${TASK.description}" whose dot on the line down the left is a hollow ring (an orange circle, empty inside, the size of the other dots), not a filled dot; the reply "${TASK.closing}" under it. Under the message box a pill saying "1 task". No red card saying "Something went wrong".` });
      }

      // The build's task ends as the round says, and the row shows how.
      c.open(TASK.gate(n), round.status);
      const done = await until(async () => { const r = await read(); return !runs(r.last) && r.pill === null ? r : null; }, 30000, 300);
      const after = done || await read();
      const row = after.last;
      if (round.status === 'completed') {
        check(!!done && /\bstate-done\b/.test(row.classes) && kit.filled(row.dot) && !/\bbg-(failed|stopped)\b/.test(row.classes),
          'once the build\'s task ends as completed, its row has its own filled dot again, and the pill under the box goes', after);
        await shot('t7-bg-ring-02-completed', { features: ['claude-background-row'], part: kit.EDITOR,
          expect: `The same chat tab: the "Bash" row with "${TASK.description}" now has a filled green dot like the rows of calls that finished, no hollow ring; nothing red on it. No pill under the message box.` });
      } else if (round.status === 'failed') {
        check(!!done && /\bbg-failed\b/.test(row.classes) && kit.filled(row.dot) && same(row.dot.fill, after.errorMark) && kit.reddish(`rgb(${row.dot.fill.slice(0, 3).join(', ')})`),
          'once the build\'s task ends as failed, its row has the red dot of a failed call, filled in the panel\'s error mark, and the pill under the box goes', after);
        await shot('t7-bg-ring-03-failed', { features: ['claude-background-row'], part: kit.EDITOR,
          expect: `The same chat tab, scrolled to its end: the last turn, the message "${round.ask}", its "Bash" row "${TASK.description}" with a filled red dot (no ring, no orange), and the reply "${TASK.closing}"; the turn above it still has its green dot. No pill under the message box, no red card saying "Something went wrong".` });
      } else {
        check(!!done && /\bbg-stopped\b/.test(row.classes) && kit.hollow(row.dot) && kit.greyish(row.dot.borderColor),
          'once the build\'s task ends as stopped, its row has a grey hollow ring, as the row of a turn you stopped, and the pill under the box goes', after);
        await shot('t7-bg-ring-04-stopped', { features: ['claude-background-row'], part: kit.EDITOR,
          expect: `The same chat tab, scrolled to its end: the last turn, the message "${round.ask}", its "Bash" row "${TASK.description}" whose dot is a grey hollow ring (a grey circle, empty inside, not orange and not filled), and the reply "${TASK.closing}"; the turn above it still has its red dot. No pill under the message box.` });
      }
    }
    await kit.clean(t, c, 'background row');
  } finally {
    await c.close();
  }
}

async function reloaded(t) {
  const { call, check, shot, until, reload } = t;
  const off = await call('return vscode.workspace.getConfiguration().get("agentTower.chat.runInBackground");');
  if (!check(off === false, 'agentTower.chat.runInBackground is off in this window, so its turns run in the window\'s own extension host', off)) return;
  const c = await kit.conversation(t, 'reload');
  if (!c) return;
  const read = () => c.f.evaluate(readRing);
  try {
    // L1. A turn whose Bash call still runs when the window reloads.
    const sent = await c.send(RELOAD_ASK);
    const busy = await until(async () => {
      const r = await read();
      return c.wrote(RELOAD.ready) !== null && r.last && /\bstate-running\b/.test(r.last.classes) ? r : null;
    }, 60000, 300);
    if (!check(!!busy && busy.status !== 'idle', 'the turn\'s Bash call runs when the window reloads', { sent, page: busy || await read(), received: c.received() })) return;
    await reload();

    // L2. The reopened tab shows the turn in progress, following the program the window before left.
    const f = await c.refind(90000);
    if (!check(!!f, 'after the reload the conversation\'s tab is back with its chat page')) return;
    /* Whether the program the window before started still runs, as this process sees it. */
    const pid = Number(c.wrote(RELOAD.ready));
    const program = () => ({ pid, running: Number.isInteger(pid) && pid > 0 && (() => { try { process.kill(pid, 0); return true; } catch (e) { return !!e && e.code === 'EPERM'; } })() });
    if (process.platform === 'win32') {
      const stopped = await until(async () => {
        const r = await read();
        return r.status === 'idle' && r.last && /\bstate-aborted\b/.test(r.last.classes) && r.log.includes(RELOAD.opening) ? r : null;
      }, 30000, 300);
      const s = stopped || await read();
      const p = program();
      check(!p.running && !!stopped && s.placeholder !== BUSY && s.last.summary === RELOAD.description && s.last.shown.includes('Stopped'),
        'on Windows the program stopped with the window, and the reopened tab shows its turn stopped: its reply so far, the Bash call Stopped and the box no longer busy', { ...s, program: p });
      await kit.clean(t, c, 'turn stopped by a reload');
      return;
    }
    const going = await until(async () => {
      const r = await read();
      return r.status !== 'idle' && r.last && /\bstate-running\b/.test(r.last.classes) && r.log.includes(RELOAD.opening) ? r : null;
    }, 30000, 300);
    const g = going || await read();
    check(!!going && g.placeholder === BUSY && g.last.summary === RELOAD.description,
      'the reopened tab shows the turn in progress: its reply so far, the Bash call still running and the box saying "Queue another message…"', { ...g, program: program() });
    await shot('t7-bg-reload-01-running', { features: ['claude-reload-left-turn'], part: kit.EDITOR,
      expect: `The chat tab after the window reloaded: the message "${RELOAD_ASK}", the reply "${RELOAD.opening}", a "Bash" row "${RELOAD.description}" with an orange dot (still running) and no output under it, the working line under it; the message box says "${BUSY}" and its right end has the square stop button, not the send arrow. No "Interrupted", no "Stopped", no red card saying "Something went wrong".` });

    // L3. What the program writes to its transcript afterwards is drawn, the turn still running until it exits.
    c.open(RELOAD.go);
    const wrote = await until(async () => { const r = await read(); return r.log.includes(RELOAD.closing) && r.last.shown.includes(RELOAD.output) ? r : null; }, 30000, 300);
    const w = wrote || await read();
    check(!!wrote && w.status !== 'idle' && w.placeholder === BUSY,
      'the call\'s result and the last reply the program wrote to its transcript are drawn, and the turn is still in progress while the program runs', w);
    c.open(RELOAD.exit);
    const ended = await until(async () => { const r = await read(); return r.status === 'idle' ? r : null; }, 30000, 300);
    const e = ended || await read();
    check(!!ended && e.placeholder !== BUSY && /\bstate-done\b/.test(e.last.classes) && !/Interrupted/.test(e.log),
      'once the program exits the turn ends: the box no longer says "Queue another message…" and the Bash row is done, with nothing said of an interruption', e);
    await kit.clean(t, c, 'turn across a reload');
    await shot('t7-bg-reload-02-ended', { features: ['claude-reload-left-turn'], part: kit.EDITOR,
      expect: `The same chat tab: the "Bash" row "${RELOAD.description}" now has a green dot and shows "${RELOAD.output}" under its command, and the reply "${RELOAD.closing}" follows it with the turn's times; the message box says "Ask Claude" again with the send arrow. No "Interrupted", no red card.` });
  } finally {
    /* A turn that did not get this far is let go, so that its program exits. */
    c.open(RELOAD.go);
    c.open(RELOAD.exit);
    await c.close();
  }
}

module.exports = { run, ASK, RELOAD_ASK };
