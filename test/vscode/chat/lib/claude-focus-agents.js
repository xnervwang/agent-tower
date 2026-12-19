// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Claude Code turn's subagents in Focus view and on their call rows, for test/vscode/chat/run.js on the fake
 * backend, as the Claude Code panel's new look draws them (media/claude-focus-agents.js, claude-running-rows.js). The
 * stand-in claude program's turn subrows of the probes (helper/stand-in-turns/cc-probe.js SUBROWS) runs a command and
 * starts five subagents, the second in the background. With Focus view on, the run's folded row has a row for each of
 * the first three under it, then "+2 more agents", and Run in background after them: the first says what it reads and
 * its tokens and calls, the second its summary, each how long it has run; the working line names no call. Opened, the
 * rows stay under the run's row. The run's row counts the subagents' calls with its own (7 tool calls: the command,
 * the five Agent calls and the first subagent's Read). Once three end, two rows are left. With Focus view off, a
 * subagent in the foreground has nothing at its row's right, no icon and the dot of a call, running and once ended;
 * the one in the background keeps its ring, its words and its icon; the subagents' steps come after the reply's last
 * Agent call's row, in the order they came, none under the others; and no subagent the turn waited for has a line of
 * its end ("Agent “…” Finished"), then or once the turn has ended. Once the turn has ended with the background one
 * running on, it has the one row left, and the run's dot is a ring; once it ends, no row is left.
 */
const kit = require('./t7-bg-kit');
const { SUBROWS } = require('../helper/stand-in-turns/cc-probe');

const ASK = '[turn:cc-probe] subrows';
const TITLES = SUBROWS.agents.map((a) => a.description);

/* What the page shows of the turn's subagents: Focus view's rows of them in order, what is next to each, each Agent
   call's row, the working line's parts that name calls, and the run's row. */
function readAgents(titles) {
  const text = (n) => (n ? n.textContent.replace(/\s+/g, ' ').trim() : '');
  const shown = (n) => !!n && !n.hidden && n.getClientRects().length > 0;
  const kind = (n) => (!n ? '' : n.classList.contains('focus-line') ? 'line' : n.classList.contains('focus-sub') ? 'sub' : n.classList.contains('focus-bg') ? 'bg' : 'row');
  const dot = (n, pseudo = '::before') => { const s = getComputedStyle(n, pseudo); return { borderWidth: s.borderTopWidth, borderStyle: s.borderTopStyle, background: s.backgroundColor, display: s.display }; };
  const subs = [...document.querySelectorAll('#log .focus-sub')].filter(shown).map((r) => {
    const words = r.querySelector('.focus-sub-words');
    const nums = r.querySelector('.focus-sub-numbers');
    return { words: text(words), numbers: nums ? nums.innerText.replace(/\s+/g, ' ').trim() : '', before: kind(r.previousElementSibling), after: kind(r.nextElementSibling),
      right: Math.round(r.getBoundingClientRect().right - (nums ? nums.getBoundingClientRect().right : 0)), dot: dot(r) };
  });
  const lines = [...document.querySelectorAll('#log .focus-line')].filter(shown);
  const line = lines[lines.length - 1] || null;
  const cards = titles.map((title) => {
    const row = [...document.querySelectorAll('#log .tool.agent-row')].find((x) => text(x.querySelector('.tool-summary')) === title);
    if (!row || !shown(row)) return { title, shown: false };
    const end = row.querySelector(':scope > .tool-head > .agent-end');
    const icon = row.querySelector(':scope > .tool-head > .agent-report');
    return { title, shown: true, end: shown(end) ? text(end) : '', icon: shown(icon), ring: row.classList.contains('agent-runs'), state: (/\bstate-(\w+)/.exec(row.className) || [])[1] || '', dot: dot(row) };
  });
  const status = document.getElementById('status');
  return { on: document.body.classList.contains('focus-view'), status: document.body.dataset.status || '', subs, cards,
    line: line ? { words: text(line.querySelector('.focus-words')), rest: text(line.querySelector('.focus-rest')), classes: line.className, dot: dot(line), steps: line.dataset.steps || '' } : null,
    /* The subagents' steps drawn in the log: the title of the call whose row holds each box of them, and their words. */
    stepBoxes: [...document.querySelectorAll('#log .tool > .agent-steps')].filter(shown).map((b) => ({ under: text(b.parentElement.querySelector('.tool-summary')),
      steps: [...b.children].map((x) => text(x)) })),
    ends: [...document.querySelectorAll('#log .task-line')].filter(shown).map(text),
    clock: status ? [...status.querySelectorAll('.tool-clock')].filter(shown).map(text).filter(Boolean) : [], log: text(document.getElementById('log')) };
}

/* t: { page, call, check, shot, until, sleep, folder, root } */
async function run(t) {
  const { call, check, shot, until } = t;
  const setting = (key, value) => call('await vscode.workspace.getConfiguration().update(arg.key, arg.value, vscode.ConfigurationTarget.Global); return true;', { key, value });
  const toggle = () => call('await vscode.commands.executeCommand("agentTower.chat.toggleFocusView"); return true;');
  const c = await kit.conversation(t, 'focus-agents');
  if (!c) return;
  const read = () => c.f.evaluate(readAgents, TITLES);
  const was = await call('return vscode.workspace.getConfiguration().inspect("agentTower.chat.focusView").globalValue;');
  try {
    await setting('agentTower.chat.focusView', true);
    const on = await until(async () => ((await read()).on ? true : null), 10000, 200);
    if (!check(!!on, 'agentTower.chat.focusView turns Focus view on in the Claude Code page', await read())) return;

    // S1. Five subagents run: three rows under the run's row, then one for the other two, then Run in background.
    await c.send(ASK);
    const five = await until(async () => { const v = await read(); return v.subs.length === 4 && /tokens/.test(v.subs[1].numbers) ? v : null; }, 60000, 200);
    const v1 = five || await read();
    const words = v1.subs.map((s) => s.words);
    check(!!five && words.join('|') === [`${TITLES[0]}: Reading ${SUBROWS.read}`, `${TITLES[1]}: ${SUBROWS.summary}`, TITLES[2], '+2 more agents'].join('|'),
      'Focus view has a row for each of the first three running subagents under the run\'s row, with what each is at, then one row for the other two', v1);
    check(!!five && /^1\.2k tokens · 1 tool · \d+s$/.test(v1.subs[0].numbers) && /^21\.5k tokens · 3 tools · \d+s$/.test(v1.subs[1].numbers) && /^\d+s$/.test(v1.subs[2].numbers)
      && /^900 tokens · 1 tool · \d+s combined$/.test(v1.subs[3].numbers), 'each row says its tokens and calls once they are counted and how long it has run, the last row the other two\'s added up', v1.subs);
    check(!!five && v1.subs[0].before === 'line' && v1.subs.slice(1).every((s) => s.before === 'sub') && v1.subs[3].after === 'bg' && v1.subs.every((s) => Math.abs(s.right) <= 1),
      'the rows come right after the run\'s row and before its Run in background row, their numbers at the row\'s right end', v1.subs);
    check(v1.clock.length === 0, 'the working line names no call and no time of day, as the Claude Code panel\'s spinner row', { clock: v1.clock });
    check(!!five && !!v1.line && v1.line.rest === '7 tool calls', 'the run\'s row counts the first subagent\'s Read with the run\'s six calls, as the Claude Code panel counts a subagent\'s calls: 7 tool calls', v1.line);
    await shot('claude-focus-agents-01-folded', { features: ['claude-focus-agent-rows'], part: kit.EDITOR,
      expect: `A Claude Code chat tab in Focus view: the message "${ASK}", the reply "${SUBROWS.opening}", the folded row "Running an agent…" with its call count, and under it, set in with orange dots, the rows "${TITLES[0]}: Reading ${SUBROWS.read}" with "1.2k tokens · 1 tool" and a time at the right, "${TITLES[1]}: ${SUBROWS.summary}" with "21.5k tokens · 3 tools" and a time, "${TITLES[2]}" with a time alone, and "+2 more agents" with "900 tokens · 1 tool · …s combined"; under them a framed Run in background button at the right; the working line with nothing at its right end.` });

    // S2. Opened, the rows stay under the run's row, before its calls.
    await c.f.click('#log .focus-line');
    const opened = await until(async () => { const v = await read(); return v.line && / open\b/.test(v.line.classes) && v.subs.length === 4 ? v : null; }, 10000, 200);
    check(!!opened && opened.subs[0].before === 'line', 'opened, the rows stay right under the run\'s row', opened || await read());
    await shot('claude-focus-agents-02-open', { features: ['claude-focus-agent-rows'], part: kit.EDITOR,
      expect: 'The same run opened: its row\'s chevron points down, the four subagent rows still right under it, then the run\'s Bash and Agent rows, the line on the left running down past the subagent rows to them.' });
    await c.f.click('#log .focus-line');

    // S3. Three end: two rows are left, none for the rest.
    c.open(SUBROWS.gates[0]);
    const two = await until(async () => { const v = await read(); return v.subs.length === 2 ? v : null; }, 30000, 200);
    check(!!two && two.subs.map((s) => s.words).join('|') === [`${TITLES[0]}: Reading ${SUBROWS.read}`, `${TITLES[1]}: ${SUBROWS.summary}`].join('|'),
      'once three subagents have ended, the two still running have a row each and there is no row counting the rest', two || await read());

    // S4. Focus view off: the subagents' call rows.
    await toggle();
    const off = await until(async () => { const v = await read(); return !v.on && v.cards.every((x) => x.shown) ? v : null; }, 10000, 200);
    const v4 = off || await read();
    const [first, away, ...ended] = v4.cards;
    check(!!off && first.end === '' && !first.icon && !first.ring && kit.filled(first.dot),
      'a subagent in the foreground that runs has nothing at its row\'s right, no icon and a filled dot, as the Claude Code panel draws its row', first);
    check(!!off && ended.every((x) => x.end === '' && !x.icon && !x.ring), 'nor do the ones in the foreground that ended: no time they took, no icon', ended);
    check(!!off && away.ring && !kit.filled(away.dot) && away.icon && away.end === SUBROWS.summary, 'the one in the background keeps its ring, its words and its icon', away);
    check(!!off && v4.stepBoxes.length === 1 && v4.stepBoxes[0].under === TITLES[TITLES.length - 1]
      && /^Read.*guide\.md/.test(v4.stepBoxes[0].steps[0] || '') && v4.stepBoxes[0].steps.slice(1).join('|') === [SUBROWS.report, SUBROWS.report, SUBROWS.report].join('|'),
    'the subagents\' steps come after the reply\'s last Agent call\'s row, in the order they came: the first one\'s Read, then what the three that ended said; none under the other rows', v4.stepBoxes);
    check(!!off && !v4.ends.some((e) => TITLES.some((x) => e.includes(x))), 'no subagent the turn waited for that ended has a line of its end, as the Claude Code panel draws none', v4.ends);
    await shot('claude-focus-agents-03-rows', { features: ['claude-focus-agent-rows'], part: kit.EDITOR,
      expect: `Focus view off: the Bash row, then the Agent rows "${TITLES.join('", "')}". "${TITLES[0]}" has a filled orange dot and nothing at its right; "${TITLES[1]}" a hollow orange ring, "${SUBROWS.summary}" and a scroll icon at its right; the last three green dots and nothing at their right.` });
    await toggle();

    // S5. The turn ends with the background subagent running on: its row is left, and the run's dot is a ring.
    c.open(SUBROWS.gates[1]);
    const after = await until(async () => { const v = await read(); return v.on && v.status === 'idle' && v.log.includes(SUBROWS.closing) && v.subs.length === 1 ? v : null; }, 30000, 200);
    const v5 = after || await read();
    check(!!after && v5.subs[0].words === `${TITLES[1]}: ${SUBROWS.summary}` && v5.subs[0].before === 'line',
      'once the turn has ended with the background subagent running on, its row is left under the run\'s row', v5);
    check(!!after && kit.hollow(v5.line.dot), 'the run\'s calls are done while that subagent runs: its dot is a ring', v5.line);
    check(!!after && v5.ends.length === 0, 'once the turn has ended, still no line of a subagent\'s end in the conversation', v5.ends);
    await shot('claude-focus-agents-04-after-turn', { features: ['claude-focus-agent-rows'], part: kit.EDITOR,
      expect: `Focus view after the turn: the folded row "Ran a command, ran 5 agents" with a hollow orange ring for its dot, under it the row "${TITLES[1]}: ${SUBROWS.summary}" with its tokens and time at the right, then the reply "${SUBROWS.closing}".` });

    // S6. It ends: no row is left.
    c.open(SUBROWS.gates[2]);
    const none = await until(async () => { const v = await read(); return v.subs.length === 0 ? v : null; }, 30000, 200);
    check(!!none && kit.filled(none.line.dot), 'once it has ended no subagent row is left, and the run\'s dot is filled again', none || await read());
    await kit.clean(t, c, 'focus agents');
  } finally {
    await setting('agentTower.chat.focusView', was).catch(() => {});
    await c.close();
  }
}

module.exports = { run, ASK };
