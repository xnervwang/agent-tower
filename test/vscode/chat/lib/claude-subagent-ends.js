// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * How a Claude Code page draws the ends of a turn's subagents, as the Claude Code panel's new look draws them, for
 * test/vscode/chat/run.js on the fake backend: the stand-in claude program's turn `subrows ends` of the probes
 * (helper/stand-in-turns/cc-probe.js SUBROWS) gives them as Claude Code 2.1.351 does. With Focus view off, once three
 * subagents have finished, one has failed and the user has stopped one:
 *   - the failed subagent's own command ends its row with "Exit code 1" in the error pill, its output without that
 *     line; the stopped one's command says Stopped in the outcome pill, its box the command alone, without the
 *     program's sentence for the stop, and its dot is a ring with nothing inside, not the failed one's filled dot;
 *   - a subagent in the foreground opened, one that finished and the one stopped, shows its prompt and what came back,
 *     and no box of the subagent, nor does the failed one that opens of itself, which writes no OUT before what came
 *     back;
 *   - in Focus view the run's row counts the stopped subagent and its stopped command as stopped: 2 failed, 2 stopped.
 * Once the background one has ended and the program has answered the notice of its end in a turn of its own, there is
 * no line of its end and no message of its report in the conversation; its row says at its right how long the program
 * says it ran (SUBROWS.awayUsage), and the line under it that a screen reader hears says Finished.
 */
const kit = require('./t7-bg-kit');
const { SUBROWS } = require('../helper/stand-in-turns/cc-probe');

const ASK = '[turn:cc-probe] subrows ends';
const LINT = SUBROWS.lint.description;
const REBUILD = SUBROWS.rebuild.description;
const AWAY = SUBROWS.agents[1].description;

/* What the page shows of the turn's subagents `titles`: each Agent call's row and whether it is open with a box of its
   subagent, the steps of the subagents' commands, the lines of task ends, whether the log shows `report`, Focus view's
   last run line and the log's words. */
function readEnds({ titles, report }) {
  const text = (n) => (n ? n.textContent.replace(/\s+/g, ' ').trim() : '');
  const shown = (n) => !!n && !n.hidden && getComputedStyle(n).display !== 'none' && n.getClientRects().length > 0;
  const cards = titles.map((title) => {
    const row = [...document.querySelectorAll('#log .tool.agent-row')].find((x) => text(x.querySelector('.tool-summary')) === title);
    if (!row || !shown(row)) return { title, shown: false };
    const end = row.querySelector(':scope > .tool-head > .agent-end');
    const line = row.querySelector(':scope > .agent-line');
    /* Whether the OUT word before what came back is drawn (a label kept for a screen reader is 1px wide). */
    const label = row.querySelector(':scope > .tool-body > .tool-out > .tool-row-label');
    return { title, shown: true, open: row.classList.contains('open'), box: shown(row.querySelector(':scope > .child')), end: shown(end) ? text(end) : '',
      line: line && !line.hidden ? text(line) : '', outWord: shown(label) && label.getBoundingClientRect().width > 1 };
  });
  const steps = [...document.querySelectorAll('#log .agent-steps > .step-call')].filter(shown).map((s) => {
    const head = s.querySelector('.step-head');
    const pill = head && head.querySelector('.step-exit');
    const end = head && head.querySelector('.step-end');
    const out = s.querySelector('.step-out');
    const dot = getComputedStyle(s, '::before');
    return { words: text(head && head.querySelector('.step-words')), exit: pill ? { text: text(pill), pill: pill.classList.contains('exit-code') } : null,
      end: end ? { text: text(end), failed: end.classList.contains('failed') } : null, out: out ? out.textContent : null,
      dot: { border: `${dot.borderTopWidth} ${dot.borderTopStyle}`, fill: dot.backgroundColor } };
  });
  const lines = [...document.querySelectorAll('#log .focus-line')].filter(shown);
  const line = lines[lines.length - 1] || null;
  return { on: document.body.classList.contains('focus-view'), status: document.body.dataset.status || '', cards, steps,
    ends: [...document.querySelectorAll('#log .task-line')].filter(shown).map(text),
    /* The report as the log shows it to the eye (innerText leaves out what is hidden, such as the background
       subagent's own box under its shut row). */
    reports: String((document.getElementById('log') || {}).innerText || '').includes(report) ? [report] : [],
    rest: line ? text(line.querySelector('.focus-rest')) : '', log: text(document.getElementById('log')) };
}

/* t: { page, call, check, shot, until, sleep, folder, root } */
async function run(t) {
  const { call, check, shot, until, sleep } = t;
  const setting = (key, value) => call('await vscode.workspace.getConfiguration().update(arg.key, arg.value, vscode.ConfigurationTarget.Global); return true;', { key, value });
  const toggle = () => call('await vscode.commands.executeCommand("agentTower.chat.toggleFocusView"); return true;');
  const c = await kit.conversation(t, 'subagent-ends');
  if (!c) return;
  const titles = [...SUBROWS.agents, ...SUBROWS.endings].map((a) => a.description);
  const read = () => c.f.evaluate(readEnds, { titles, report: SUBROWS.awayReport });
  const was = await call('return vscode.workspace.getConfiguration().inspect("agentTower.chat.focusView").globalValue;');
  const card = (v, title) => v.cards.find((x) => x.title === title) || {};
  try {
    await setting('agentTower.chat.focusView', false);
    await c.send(ASK);
    if (!check(!!(await until(async () => ((await read()).log.includes(SUBROWS.opening) ? true : null), 60000, 200)), 'the turn starts', await read())) return;

    // S1. Three finish, one fails, the user stops one: the subagents' commands.
    c.open(SUBROWS.gates[0]);
    const ended = await until(async () => { const v = await read(); return v.steps.some((s) => s.words === REBUILD && s.end) && v.steps.some((s) => s.words === LINT && (s.exit || s.end)) ? v : null; }, 30000, 200);
    const v1 = ended || await read();
    const lint = v1.steps.find((s) => s.words === LINT) || {};
    check(!!ended && !!lint.exit && lint.exit.text === 'Exit code 1' && lint.exit.pill && !lint.end && lint.out === 'docs/guide.md: 3 warnings',
      `the failed subagent's command "${LINT}" ends with Exit code 1 in the error pill and no Failed, its box the output without that line`, lint);
    const rebuild = v1.steps.find((s) => s.words === REBUILD) || {};
    check(!!ended && !!rebuild.end && rebuild.end.text === 'Stopped' && !rebuild.end.failed && rebuild.out === null,
      `the stopped subagent's command "${REBUILD}" says Stopped in the outcome pill, its box the command alone`, rebuild);
    /* A ring: a solid edge (1.5px, drawn on whole screen pixels) with no fill, transparent as getComputedStyle gives it. */
    const empty = (c) => /^(transparent|rgba\(0, 0, 0, 0\))$/.test(String(c || ''));
    const ring = (d) => !!d && /^[12](\.5)?px solid$/.test(d.border) && empty(d.fill);
    check(!!ended && ring(rebuild.dot) && !!lint.dot && !empty(lint.dot.fill) && !ring(lint.dot),
      `the stopped command's dot is a ring with nothing inside, as the Claude Code panel draws a call that was stopped, and the failed command "${LINT}" keeps its filled dot`, { rebuild: rebuild.dot, lint: lint.dot });

    // S2. The foreground rows opened: no box of the subagent.
    const failedRow = card(v1, SUBROWS.endings[0].description);
    check(!!ended && failedRow.open && !failedRow.box && !failedRow.outWord,
      'the failed subagent\'s row opens of itself on its prompt and what came back, with no OUT before it and no box of the subagent', failedRow);
    for (const title of [SUBROWS.agents[2].description, SUBROWS.endings[1].description]) {
      await c.f.evaluate((x) => { const r = [...document.querySelectorAll('#log .tool.agent-row')].find((y) => (y.querySelector('.tool-summary') || {}).textContent === x); if (r) r.querySelector('.tool-summary').click(); }, title);
      await sleep(400);
    }
    const opened = await until(async () => { const v = await read(); return card(v, SUBROWS.agents[2].description).open && card(v, SUBROWS.endings[1].description).open ? v : null; }, 10000, 200);
    const v2 = opened || await read();
    check(!!opened && !card(v2, SUBROWS.agents[2].description).box && !card(v2, SUBROWS.endings[1].description).box,
      'opened, a subagent in the foreground that finished and one the user stopped show their prompts and no box of the subagent', v2.cards);
    await shot('claude-subagent-ends-01-rows', { features: ['claude-subagent-ends'], part: kit.EDITOR,
      expect: `A Claude Code chat tab: the Agent rows, "${SUBROWS.agents[2].description}" open on its prompt alone, "${SUBROWS.endings[0].description}" with a red Failed pill open on its prompt and "${SUBROWS.failed}", "${SUBROWS.endings[1].description}" with a grey Stopped pill open on its prompt; no box with "Its steps" under any of them; after them the subagents' rows, "Bash ${LINT}" with a red "Exit code 1" pill and a box of "$ ${SUBROWS.lint.command}" over "docs/guide.md: 3 warnings", and "Bash ${REBUILD}" with a grey ring for its dot, a grey "Stopped" pill and a box of "$ ${SUBROWS.rebuild.command}" alone.` });

    // S3. In Focus view the run's row counts the stopped ones as stopped.
    await toggle();
    const folded = await until(async () => { const v = await read(); return v.on && /tool calls/.test(v.rest) ? v : null; }, 10000, 200);
    check(!!folded && folded.rest === '11 tool calls · 2 failed · 2 stopped',
      'the run\'s row counts the subagent the user stopped and its command as stopped, as the Claude Code panel does: 11 tool calls · 2 failed · 2 stopped', folded || await read());
    await toggle();

    // S4. The turn ends; the background subagent ends, and the program answers the notice of its end.
    c.open(SUBROWS.gates[1]);
    await until(async () => ((await read()).log.includes(SUBROWS.closing) ? true : null), 30000, 200);
    c.open(SUBROWS.gates[2]);
    const after = await until(async () => { const v = await read(); return v.log.includes(SUBROWS.takenUp) && v.status === 'idle' ? v : null; }, 30000, 200);
    const v4 = after || await read();
    check(!!after && !v4.ends.some((e) => e.includes(AWAY)) && v4.reports.length === 0,
      `once "${AWAY}" ended in the background and the program answered its notice, the conversation has no line of its end and no message of its report`, { ends: v4.ends, reports: v4.reports });
    const away = card(v4, AWAY);
    check(!!after && away.end === `${Math.floor(SUBROWS.awayUsage.duration_ms / 1000)}s` && away.line === 'Finished',
      `its row says at its right how long the program says it ran (${SUBROWS.awayUsage.duration_ms} ms), and the line a screen reader hears under it says Finished`, away);
    await shot('claude-subagent-ends-02-away-ended', { features: ['claude-subagent-ends'], part: kit.EDITOR,
      expect: `The same chat tab after the background subagent "${AWAY}" ended: its row with a green dot and "${Math.floor(SUBROWS.awayUsage.duration_ms / 1000)}s" and a scroll icon at its right; the reply "${SUBROWS.closing}", then "${SUBROWS.takenUp}"; no line "Agent “${AWAY}” Finished" and no message "${SUBROWS.awayReport}".` });
    await kit.clean(t, c, 'subagent ends');
  } finally {
    await setting('agentTower.chat.focusView', was).catch(() => {});
    await c.close();
  }
}

module.exports = { run, ASK };
