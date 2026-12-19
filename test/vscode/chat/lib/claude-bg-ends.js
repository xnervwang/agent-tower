// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * How a Claude Code page draws the ends of work that ran in the background, as the Claude Code panel's new look draws
 * them, for test/vscode/chat/run.js on the fake backend:
 *   - while the conversation runs: the stand-in claude program's turn `bgcmds` of the probes (helper/stand-in-turns/
 *     cc-probe.js BGCMDS) runs three commands in the background that end as Claude Code 2.1.351 ends them: one
 *     completes, one fails with exit code 1 and one the app stops, the program taking up the first two notices in turns
 *     of its own. The conversation has no line of any of those ends, nor a line saying the agent began those turns;
 *     each command's row says how it ended: nothing at its right and a filled dot, Failed in the error pill and the red
 *     dot, Stopped and a ring;
 *   - opened again: a conversation whose transcript, as that program writes one (lib/cc-probe.js writeBgReopen()), has
 *     three such commands and a subagent run in the background: each notice is its end's line alone (Command “…”
 *     Finished, Command “…” Exit code 1, Agent “…” Finished), 20px in from the column's left with a short line in
 *     front and its end at the right, without the time; no message of the subagent's report; the subagent's row says
 *     3s, the duration its notice gives; the command whose end the transcript does not tell has a grey filled dot; the
 *     failed one says Failed.
 */
const fs = require('fs');
const path = require('path');
const kit = require('./t7-bg-kit');
const SP = require('./screen-px');
const { readRows } = require('./claude-running-rows');
const { writeBgReopen, REOPEN, REOPEN_ID } = require('./cc-probe');
const { BGCMDS } = require('../helper/stand-in-turns/cc-probe');

const ASK = '[turn:cc-probe] bgcmds';
const near = (a, b) => Math.abs(a - b) <= 0.5;

/* What the page shows of the commands `names` (their descriptions) and of `agent` (a subagent's title): each command's
   row (the words at its right, their classes, its dot), the subagent's row's words at its right, the lines of tasks'
   ends, whether a line says the agent began a turn of its own, the messages of a sender, and the log's words. */
function readEnds({ names, agent }) {
  const text = (n) => (n ? n.textContent.replace(/\s+/g, ' ').trim() : '');
  const shown = (n) => !!n && !n.hidden && getComputedStyle(n).display !== 'none' && n.getClientRects().length > 0;
  const dot = (e) => { const d = getComputedStyle(e, '::before'); return { borderWidth: d.borderTopWidth, borderStyle: d.borderTopStyle, background: d.backgroundColor }; };
  const probe = (host, prop, value) => { const d = document.createElement('span'); d.style.setProperty(prop, value); host.append(d); const v = getComputedStyle(d).getPropertyValue(prop); d.remove(); return v; };
  const log = document.getElementById('log');
  const rows = names.map((name) => {
    const r = [...document.querySelectorAll('#log > .tool.tl')].find((x) => text(x.querySelector(':scope > .tool-head .tool-summary')) === name);
    if (!r || !shown(r)) return { name, shown: false };
    const state = r.querySelector(':scope > .tool-head > .tool-state');
    return { name, shown: true, said: shown(state) ? text(state) : '', pill: !!state && state.classList.contains('ef-word'), stop: !!state && state.classList.contains('bg-stop-word'),
      runs: r.classList.contains('bg-runs'), dot: dot(r), quiet: probe(r, 'background-color', 'var(--cc-quiet)'), fail: probe(r, 'background-color', 'var(--cc-error-mark, var(--fail))') };
  });
  const a = [...document.querySelectorAll('#log > .tool.agent-row')].find((x) => text(x.querySelector('.tool-summary')) === agent);
  const end = a && a.querySelector(':scope > .tool-head > .agent-end');
  return { status: document.body.dataset.status || '', rows, agentEnd: end && shown(end) ? text(end) : '',
    ends: [...document.querySelectorAll('#log .task-line')].filter(shown).map(text),
    own: [...document.querySelectorAll('#log > .notice')].some((n) => shown(n) && /started this turn on its own/.test(n.textContent)),
    senders: [...document.querySelectorAll('#log .msg.user.peer')].filter(shown).map(text), log: log ? String(log.innerText || '') : '' };
}

/* t: { page, call, check, shot, until, sleep, folder, root, home } */
async function run(t) {
  const { page, call, check, shot, until, sleep, folder, home } = t;
  const PX = await SP.screenPx(page);
  const names = BGCMDS.commands.map((c) => c.description);
  const empty = (c) => /^(transparent|rgba\(0, 0, 0, 0\))$/.test(String(c || ''));
  const ring = (d) => !!d && parseFloat(d.borderWidth) > 0 && d.borderStyle === 'solid' && empty(d.background);
  const c = await kit.conversation(t, 'bg-ends');
  if (!c) return;
  const read = (f = c.f) => f.evaluate(readEnds, { names, agent: REOPEN.agent.description });
  let other = '';
  try {
    // B1. Live: three commands in the background end; no line of their ends.
    await c.send(ASK);
    if (!check(!!(await until(async () => ((await read()).log.includes(BGCMDS.started) ? true : null), 60000, 200)), 'bg-ends: the turn starts its three commands', await read())) return;
    c.open(BGCMDS.gates[0]);
    await until(async () => ((await read()).log.includes(BGCMDS.answers[0]) ? true : null), 30000, 200);
    c.open(BGCMDS.gates[1]);
    await until(async () => ((await read()).log.includes(BGCMDS.answers[1]) ? true : null), 30000, 200);
    c.open(BGCMDS.gates[2]);
    const live = await until(async () => { const v = await read(); return v.status === 'idle' && v.rows.every((r) => r.shown && !r.runs) && v.rows[2].said === 'Stopped' ? v : null; }, 30000, 200);
    const v1 = live || await read();
    check(!!live && v1.log.includes(BGCMDS.answers[0]) && v1.log.includes(BGCMDS.answers[1]),
      'bg-ends live: the program answers the notices of the two commands that ended in turns of its own', { log: v1.log.slice(-400) });
    check(!!live && v1.ends.length === 0 && !v1.own, 'bg-ends live: the conversation has no line of any command\'s end, nor a line saying the agent began those turns, as Claude Code\'s panel draws none while the conversation runs',
      { ends: v1.ends, own: v1.own });
    const [done, failed, stopped] = v1.rows;
    check(!!live && done.said === '' && !empty(done.dot.background) && !ring(done.dot), `bg-ends live: "${names[0]}", which completed, has nothing at its right and a filled dot`, done);
    check(!!live && failed.said === 'Failed' && failed.pill && failed.dot.background === failed.fail, `bg-ends live: "${names[1]}", which failed, says Failed in the error pill at its right, its dot red`, failed);
    check(!!live && stopped.said === 'Stopped' && stopped.stop && ring(stopped.dot), `bg-ends live: "${names[2]}", which the app stopped, says Stopped, its dot a ring`, stopped);
    await shot('claude-bg-ends-01-live', { features: ['claude-bg-ends'], part: kit.EDITOR,
      expect: `A Claude Code chat tab: three rows "Bash ${names.join('", "Bash ')}", the first with a green dot and nothing at its right, the second with a red dot and a red "Failed" pill, the third with a grey ring and a grey "Stopped" pill, each with "Started in the background" in its box; then the replies "${BGCMDS.started}", "${BGCMDS.answers[0]}" and "${BGCMDS.answers[1]}". Not: a line "Command “…” Finished" or "Command “…” Exit code 1", a line saying Claude Code started the turn on its own.` });
    await kit.clean(t, c, 'bg-ends live');

    // B2. Opened again: each notice its line alone, the subagent's duration as its notice gives it, the unknown end grey.
    const prep = { home, folder, sources: {}, shapes: {} };
    writeBgReopen(prep);
    other = REOPEN_ID;
    await call('await vscode.commands.executeCommand("agentTower.chat.openConversation", { id: arg }); return true;', other).catch(() => false);
    const pageOf = async () => {
      for (const fr of page.frames()) {
        try { if (await fr.evaluate((x) => !!document.getElementById('input') && document.body.dataset.conversation === x, other)) return fr; } catch (_) { /* not ready */ }
      }
      return null;
    };
    const f = await until(pageOf, 30000, 300);
    if (!check(!!f, 'bg-ends reopened: the conversation opens in a tab of its own', other)) return;
    const back = await until(async () => { const v = await read(f); return v.log.includes(REOPEN.answers[2]) && v.ends.length === 3 ? v : null; }, 30000, 300);
    const v2 = back || await read(f);
    check(!!back && JSON.stringify(v2.ends) === JSON.stringify([`Command“${names[0]}”Finished`, `Command“${names[1]}”Exit code 1`, `Agent“${REOPEN.agent.description}”Finished`]),
      'bg-ends reopened: each notice of the transcript is its end\'s line, as Claude Code\'s panel draws a conversation it read back', v2.ends);
    check(!!back && v2.senders.length === 0 && !v2.log.includes(REOPEN.report), 'bg-ends reopened: no message of the subagent\'s report', { senders: v2.senders });
    check(!!back && v2.agentEnd === `${Math.floor(REOPEN.usage.ms / 1000)}s`, `bg-ends reopened: the subagent's row says how long its notice says it ran (${REOPEN.usage.ms} ms), not the 25 s from its call to its notice`, v2.agentEnd);
    const [r0, r1, r2] = v2.rows;
    check(!!back && r1.said === 'Failed' && r1.pill && r1.dot.background === r1.fail && r0.said === '' && !empty(r0.dot.background),
      'bg-ends reopened: the command that failed says Failed in the error pill, the one that completed nothing', { r0, r1 });
    check(!!back && r2.said === '' && !ring(r2.dot) && r2.dot.background === r2.quiet,
      `bg-ends reopened: "${names[2]}", whose end the transcript does not tell, has a filled dot in the quiet ink`, r2);
    /* The look of an end's line, as lib/claude-running-rows.js measures it. */
    await f.evaluate((x) => { const n = [...document.querySelectorAll('#log .task-line')].find((e) => e.textContent.includes(x)); if (n) n.scrollIntoView({ block: 'center' }); }, names[0]);
    await sleep(400);
    const e = (await f.evaluate(readRows)).end;
    if (check(!!e, 'bg-ends reopened: the command\'s end is a line of its own', e)) {
      check(e.text === `Command“${names[0]}”Finished` && e.padLeft === '20px' && e.padTop === '3px' && e.padBottom === '10px' && e.align === 'left' && near(e.size, e.small),
        'bg-ends reopened: the line "Command “…” Finished" is 20px in from the column\'s left, 3px under the row above and 10px over the next, in 12/13 of the chat\'s size', e);
      check(e.dash.display === 'block' && near(e.dash.w, 7) && e.dash.style === 'solid' && SP.isEdge(e.dash.width, 1, PX) && e.dash.color === e.quiet && e.dash.left === '3px' && e.dash.top === '11.25px',
        'bg-ends reopened: a short line, 7px long, 1px in the quiet ink, stands in front of it where a row\'s dot is', e.dash);
      check(e.time === 'none' && e.kind.weight === '500' && e.kind.color === e.quiet && e.name === e.primary && e.endFloat === 'right' && near(e.endRight, e.right),
        'bg-ends reopened: no time; Command at weight 500 in the quiet ink, the name in the primary ink, Finished at the line\'s right end', e);
    }
    await shot('claude-bg-ends-02-reopened', { features: ['claude-bg-ends'], part: kit.EDITOR,
      expect: `A Claude Code chat tab of a conversation opened again: the reply "${REOPEN.started}", then the grey line "— Command “${names[0]}” Finished" with "Finished" at its right, the reply "${REOPEN.answers[0]}", the line "— Command “${names[1]}”" with a red "Exit code 1" at its right, the reply "${REOPEN.answers[1]}", the line "— Agent “${REOPEN.agent.description}” Finished" and the reply "${REOPEN.answers[2]}". Not: a message of the subagent's saying "${REOPEN.report}", a time in front of a line.` });
  } finally {
    if (other) await call('await vscode.window.tabGroups.close(vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && x.input.uri.path.split("/")[1] === arg)); return true;', other).catch(() => false);
    await c.close();
  }
}

module.exports = { run, ASK };
