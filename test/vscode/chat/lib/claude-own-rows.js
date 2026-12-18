// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The rows Claude Code's panel gives its own labels, on a Claude Code page, for test/vscode/chat/run.js on the
 * stand-in claude program (lib/t3-replies-common.js and the turn helper/stand-in-turns/claude-own-rows.js), with
 * agentTower.chat.runInBackground off so that a reload draws the conversation again from its transcript. What /cost
 * printed is a box of its lines under the command, its columns lined up, with no line of a reply's time over it; what
 * /model set is the line across the log "Switched to" and the model's name. A todo list's row is "Update todos" with
 * "1 of 2 done" at its right; an MCP call's result in JSON lists its fields, a name and a value a line; a wake-up
 * whose result gives its time is "Schedule wakeup", its reason and "10m · until 09:13", and one whose result does not
 * give it shows its fields and that result; a recurring job is "Schedule", its prompt and its schedule, a box of its
 * result; a command auto mode refused says Blocked and "Auto mode:" before why. A subagent started in the background
 * says Stopped at the right of its row, after its title, and the line of its end has the time its session ended, not
 * the time the program reported it. With Focus view on, the figures of /cost, the model's line and the todo list stay
 * in view, and the line of the stopped command's run says what it tried. The settings go back as they were.
 */
const common = require('./t3-replies-common');
const { LINES } = require('../helper/stand-in-turns/claude-own-rows');

/* In the page: the parts of the drawn rows that the step checks. */
function readRows() {
  const log = document.getElementById('log');
  const shown = (n) => !!n && n.getClientRects().length > 0 && getComputedStyle(n).display !== 'none' && getComputedStyle(n).visibility !== 'hidden';
  const text = (n) => (n ? n.textContent.replace(/\s+/g, ' ').trim() : '');
  const tools = [...log.querySelectorAll('.tool.tl[data-tool]')].map((r) => {
    const head = r.querySelector(':scope > .tool-head');
    const inPre = r.querySelector(':scope > .tool-body > .tool-in pre');
    const outPre = r.querySelector(':scope > .tool-body > .tool-out pre');
    const fields = (pre) => (pre && pre.hasAttribute('data-fields') ? [...pre.querySelectorAll(':scope > .field')].filter((f) => !f.hidden)
      .map((f) => [text(f.querySelector('.field-name')), text(f).slice(text(f.querySelector('.field-name')).length).trim()]) : null);
    const end = r.querySelector(':scope > .tool-head > .agent-end:not([hidden]) > .agent-end-words');
    const link = r.querySelector(':scope > .tool-head > .agent-report:not([hidden])');
    const box = (n) => { const b = n && shown(n) ? n.getBoundingClientRect() : null; return b ? { left: Math.round(b.left), right: Math.round(b.right), top: Math.round(b.top), bottom: Math.round(b.bottom) } : null; };
    return {
      tool: r.dataset.tool, shown: shown(r), open: r.classList.contains('open'), blocked: r.classList.contains('auto-blocked'),
      name: text(r.querySelector('.tool-name')), summary: text(r.querySelector('.tool-summary')), state: shown(r.querySelector('.tool-state')) ? text(r.querySelector('.tool-state')) : '',
      inShown: shown(inPre), inFields: shown(inPre) ? fields(inPre) : null, outShown: shown(outPre), out: shown(outPre) ? text(outPre) : '',
      outFields: shown(outPre) ? fields(outPre) : null, lead: text(outPre && outPre.querySelector('.auto-lead')),
      dot: getComputedStyle(r, '::before').backgroundColor, head: box(head), endBox: box(end), endWords: end ? text(end) : '', linkBox: box(link),
      endBg: end ? getComputedStyle(end).backgroundColor : '',
      gaps: head ? [...head.children].filter((c) => shown(c) && c !== end && !c.contains(end) && c.getBoundingClientRect().width > 40 && /^(?!.*(tool-lead|tool-summary|tool-name)).*$/.test(c.className)
        && getComputedStyle(c).backgroundColor !== 'rgba(0, 0, 0, 0)').map((c) => ({ cls: c.className, box: box(c) })) : [],
    };
  });
  const result = [...log.querySelectorAll('.command-result')].filter(shown).map((r) => {
    const b = r.querySelector('.command-result-box');
    return { text: b ? b.textContent : '', mono: b ? /mono|courier|consol|menlo|dejavu sans mono|liberation mono/i.test(getComputedStyle(b).fontFamily) : false,
      white: b ? getComputedStyle(b).whiteSpace : '' };
  });
  const switches = [...log.querySelectorAll('.switch-line')].filter(shown).map((r) => text(r.querySelector('.switch-label')));
  const lines = [...log.querySelectorAll('.notice.level-local')].filter(shown).map((r) => text(r));
  const notices = [...log.querySelectorAll('.notice, .aside, details')].filter(shown).map((r) => text(r)).filter((x) => /previous session ended/.test(x));
  const folds = [...log.querySelectorAll('.focus-line')].filter(shown).map((r) => text(r.querySelector('.focus-words')));
  const replies = [...log.querySelectorAll('.msg.reply')].filter(shown).map((r) => text(r));
  const hooked = [...log.querySelectorAll('.notice.prompt-blocked')].filter(shown).map((r) => text(r));
  /* Each table of records with its caption, its columns, the rows it shows and the button under it. */
  const tables = [...log.querySelectorAll('.tool-out pre[data-records]')].filter(shown).map((p) => ({
    caption: text(p.querySelector('caption')), columns: [...p.querySelectorAll('thead th')].map(text),
    rows: [...p.querySelectorAll('tbody tr.rec-row')].filter(shown).map((r) => [...r.querySelectorAll('td')].map(text)),
    more: shown(p.querySelector('.rec-more')) ? text(p.querySelector('.rec-more')) : '', others: [...p.querySelectorAll('.rec-others .field')].filter(shown).map(text) }));
  /* The task id in a TaskStop row's summary, with its font and the summary's, to tell whether it is in the code font. */
  const code = [...log.querySelectorAll('.tool-summary > .says-code')].filter(shown).map((n) => ({ text: text(n), font: getComputedStyle(n).fontFamily, body: getComputedStyle(n.parentElement).fontFamily }));
  /* The figures rows that follow a /cost or /model typed as a message, before the next message. */
  const users = [...log.querySelectorAll('.msg.user')].filter(shown);
  const cmdFigures = users.filter((u) => /\/(cost|model)(?![a-z])/.test(text(u)) && !/\[turn:/.test(text(u))).map((u) => {
    let n = u.nextElementSibling; const seen = [];
    while (n && !n.classList.contains('msg')) { if (shown(n) && n.classList.contains('figures-row')) seen.push(text(n)); n = n.nextElementSibling; }
    return { said: text(u).slice(0, 60), figures: seen };
  });
  return { tools, result, switches, lines, notices, folds, replies, hooked, tables, code, cmdFigures, users: users.map((u) => text(u).slice(0, 60)), focus: document.body.classList.contains('focus-view') };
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
  const { call, check, shot, until } = t;
  const c = await common.open(t, 'tool-rows', { CLAUDE_STAND_IN_TRANSCRIPT: '1' });
  if (!c) return null;
  const read = () => c.f.evaluate(readRows).catch(() => null);
  const when = (ok, ms = 20000) => until(async () => { const r = await read(); return r && ok(r) ? r : null; }, ms, 200);
  const toggle = () => call('await vscode.commands.executeCommand("agentTower.chat.toggleFocusView"); return true;');
  try {
    // TR1. The stand-in writes the rows into the transcript, and a reload redraws the conversation from it.
    await c.send('[turn:claude-own-rows] Note it.');
    if (!check(!!(await c.ended(LINES.done, 30000)), `the stand-in answers "${LINES.done}"`, await c.state().catch(() => null))) return c;
    await reloaded();
    let f = await c.again(30000);
    if (!f) {
      await call(`const x = vscode.window.tabGroups.all.flatMap((g) => g.tabs).find((y) => y.input instanceof vscode.TabInputCustom && y.input.uri.path.split("/")[1] === arg);
        if (x) await vscode.commands.executeCommand("vscode.openWith", x.input.uri, "agentTower.chat.chat", { viewColumn: x.group.viewColumn, preview: false }); return !!x;`, c.id).catch(() => false);
      f = await c.again(30000);
    }
    if (!check(!!f, 'after the window reloads the conversation\'s tab has its page again')) return c;
    const r = await when((x) => x.tools.some((y) => y.tool === 'Agent') && x.replies.some((y) => y.includes(LINES.bgSaid)), 30000);
    if (!check(!!r, 'the rows are drawn from the transcript', await read())) return c;
    const tool = (name, i = 0) => r.tools.filter((x) => x.tool === name)[i] || null;

    // TR2. The output of /cost, and the switch line of /model.
    const cost = r.result.find((x) => x.text.includes('Total cost:'));
    check(!!cost && cost.text === LINES.cost && cost.mono && /pre/.test(cost.white) && !r.lines.some((x) => x.includes('Total cost')),
      'the output of /cost is a box of its two lines as printed, in the code font, not a grey line', { cost, lines: r.lines });
    check(r.switches.some((x) => /^Switched to \S/.test(x) && !x.includes('Set model to')) && !r.lines.some((x) => x.includes('Set model to')),
      'what /model set is the line across the log "Switched to" and the model', { switches: r.switches, lines: r.lines });

    // TR3. The todo list, the MCP result, the wake-ups and the job, in the panel's words.
    const todo = tool('TodoWrite');
    check(!!todo && todo.name === 'Update todos' && todo.summary === '' && todo.state === '1 of 2 done', 'the todo list\'s row is "Update todos" with "1 of 2 done" at its right', todo);
    const mcp = r.tools.find((x) => /^mcp__/.test(x.tool));
    check(!!mcp && JSON.stringify(mcp.outFields) === JSON.stringify([['version', '3'], ['entries', '12']]),
      'the MCP call\'s result in JSON lists its fields, a name and its value a line', mcp);
    const wake = tool('ScheduleWakeup', 0);
    check(!!wake && wake.name === 'Schedule wakeup' && wake.summary === LINES.wakeReason && wake.state === `10m · until ${LINES.wakeAt}`,
      `a wake-up whose result gives its time is "Schedule wakeup", its reason and "10m · until ${LINES.wakeAt}"`, wake);
    const wake2 = tool('ScheduleWakeup', 1);
    check(!!wake2 && wake2.name === 'Schedule wakeup' && wake2.open && JSON.stringify(wake2.inFields) === JSON.stringify([['delaySeconds', '600'], ['prompt', LINES.wakePrompt]])
      && wake2.out === LINES.wakeOther, 'a wake-up whose result does not give its time shows its fields except the reason, and its result', wake2);
    const cron = tool('CronCreate');
    check(!!cron && cron.name === 'Schedule' && cron.summary === LINES.cronPrompt && cron.state === LINES.cronWhen && cron.open && cron.outShown && !cron.inShown,
      'a recurring job is "Schedule", its prompt and its schedule, with its result under it', cron);
    const blocked = r.tools.find((x) => x.tool === 'Bash' && x.blocked);
    check(!!blocked && blocked.state === 'Blocked' && blocked.lead === 'Auto mode:' && blocked.out.startsWith(`Auto mode: ${LINES.blockedReason}`),
      'a command auto mode refused says Blocked at its right and "Auto mode:" before why', blocked || r.tools.filter((x) => x.tool === 'Bash'));

    // TR3a. A list of records is a table, its first rows and the rest under a button; a stopped task's id is code; a turn
    // of nothing but a command typed in a message has no figures line.
    const recs = r.tables[0];
    check(!!recs && recs.caption === 'items' && JSON.stringify(recs.columns) === JSON.stringify(['id', 'title', 'state']) && recs.rows.length === 3
      && recs.rows[0].join('|') === '1|Fix the loader|open' && recs.more === '3 more rows' && recs.others.some((x) => /^total\s*6$/.test(x)),
      'an MCP call\'s list of records is a table: its field name, the columns, the first three rows, "3 more rows" and the object\'s other field under it', r.tables);
    await c.f.evaluate(() => { const b = document.querySelector('#log .tool-out pre[data-records] > .rec-more'); if (b) b.click(); }).catch(() => {});
    const unfolded = await when((x) => x.tables[0] && x.tables[0].rows.length === 6 && x.tables[0].more === 'Show less', 5000);
    check(!!unfolded, 'its button shows all six rows and then reads Show less', await read());
    check(r.code.some((x) => x.text === 'bgslow7' && x.font !== x.body), 'a TaskStop\'s task id is in the code font', r.code);
    check(r.cmdFigures.some((x) => /\/cost/.test(x.said)) && r.cmdFigures.some((x) => /\/model/.test(x.said)) && r.cmdFigures.every((x) => !x.figures.length),
      'the turns of nothing but /cost and /model have no figures line', { cmd: r.cmdFigures, users: [...new Set(r.users)] });

    // TR3b. A TaskStop is "Stop task", the task and the stopped command's words, its result listed; the command says Stopped.
    const stopRow = tool('TaskStop');
    check(!!stopRow && stopRow.name === 'Stop task' && stopRow.summary === `${LINES.slowTask} \u201c${LINES.slowTitle}\u201d` && stopRow.open && !stopRow.inShown
      && JSON.stringify(stopRow.outFields) === JSON.stringify([['message', `Successfully stopped task: ${LINES.slowTask} (${LINES.slowCommand})`], ['task_id', LINES.slowTask], ['task_type', 'local_bash']]),
      'a TaskStop is "Stop task", the task and the stopped command\'s words in quotes, its result listed field by field', stopRow);
    const slowRow = r.tools.find((x) => x.tool === 'Bash' && x.summary === LINES.slowTitle);
    check(!!slowRow && slowRow.state === 'Stopped', 'the command it stopped says Stopped at its right', slowRow);
    check(r.hooked.some((x) => x.includes('A hook blocked the prompt')), 'the message a hook blocked has its line', r.hooked);

    // TR4. The background subagent's Stopped sits at the right of its row; its end line has the time its session ended.
    const agent = tool('Agent');
    check(!!agent && agent.endWords === 'Stopped' && !!agent.endBox && !!agent.head && agent.endBox.right >= agent.head.right - 40 && !agent.gaps.length,
      'the background subagent\'s Stopped is at the right of its row, with no empty bar in the row', agent);
    const end = r.notices[0] || '';
    const times = [...end.matchAll(/\b(\d\d):(\d\d)(?::\d\d)?\b/g)].map((m) => Number(m[1]) * 60 + Number(m[2]));
    const said = (r.replies.find((y) => y.includes(LINES.bgSaid)) || '');
    const saidAt = [...said.matchAll(/\b(\d\d):(\d\d)(?::\d\d)?\b/g)].map((m) => Number(m[1]) * 60 + Number(m[2]));
    check(!!end && (!times.length || !saidAt.length || Math.abs(times[0] - saidAt[0]) <= 1),
      'its end line has the time its session ended, not the time an hour later when the program reported it', { end, said });
    /* The log is scrolled to the /cost message, so that its pinned copy does not cover the box under it. */
    const scrollTo = (sel, words, block) => c.f.evaluate(({ sel: s, words: w, block: k }) => {
      const n = [...document.querySelectorAll(s)].find((x) => !w || x.textContent.includes(w));
      if (n) n.scrollIntoView({ block: k });
    }, { sel, words, block }).catch(() => {});
    await scrollTo('#log .msg.user', '/cost', 'start');
    await t.sleep(300);
    await shot('claude-own-rows-01-rows', { features: ['claude-own-row-words'], part: common.EDITOR,
      expect: 'A Claude Code page drawn from its transcript: under "/cost" a box of two lines in the code font, "Total cost:" and "Total duration (API):" with their values lined up; under "/model sonnet" a wavy line across the log "Switched to Sonnet 5.5"; rows "Update todos" with "1 of 2 done" at the right over a list, an MCP row whose box lists "version 3" and "entries 12", "Schedule wakeup waiting for the slow test" with "10m · until 09:13" at the right, a second one open on "delaySeconds 600" and "prompt …" over its result, "Schedule Summarise yesterday\'s notes." with "Every day at 9:00 AM" at the right, a Bash "Deploy" row with an amber dot, a Blocked pill and "Auto mode:" in bold. Not: "TodoWrite", "ScheduleWakeup", "CronCreate", raw JSON braces.' });
    await scrollTo('#log .tool.tl.auto-blocked', '', 'start');
    await t.sleep(300);
    await shot('claude-own-rows-02-later', { features: ['claude-own-row-words'], part: common.EDITOR,
      expect: 'Further down the same page, from the refused command: a Bash "Deploy" row with an amber dot, a Blocked pill at its right and under its command "Auto mode:" in bold before the reason in the text colour, not red; a Bash "Run the slow test" row with a Stopped pill at its right; a "Stop task bgslow7 “Run the slow test”" row whose box lists message, task_id and task_type; a line "A hook blocked the prompt" under the blocked message.' });
    await scrollTo('#log .tool.tl[data-tool="Agent"]', '', 'center');
    await t.sleep(300);
    await shot('claude-own-rows-03-subagent', { features: ['claude-own-row-words'], part: common.EDITOR,
      expect: 'The end of the same page: an "Agent Check save path" row with its Stopped pill at its right end, just before the transcript icon, and no grey bar between the title and the pill; under the reply a centred line "Background agent \\"Check save path\\" didn\'t finish before the previous session ended" whose time is that of the reply above it.' });

    // TR5. Focus view on: the figures of /cost, the model line and the todo list stay in view; the stopped command's line
    // says what it tried.
    await toggle();
    const fv = await when((x) => x.focus && x.folds.length > 0, 15000);
    check(!!fv && fv.result.some((x) => x.text === LINES.cost) && fv.switches.some((x) => /^Switched to /.test(x)),
      'with Focus view on what /cost printed and the model line stay in view', fv && { result: fv.result, switches: fv.switches });
    check(!!fv && fv.tools.some((x) => x.tool === 'TodoWrite' && x.shown), 'and so does the todo list', fv && fv.tools.filter((x) => x.tool === 'TodoWrite'));
    check(!!fv && fv.folds.some((x) => /^Tried to run a command\s·\sstopped$/.test(x)) && !fv.folds.some((x) => /^1 tool call\b/.test(x)),
      'the line of the stopped command\'s run says what it tried, "Tried to run a command · stopped"', fv && fv.folds);
    check(!!fv && fv.folds.some((x) => /1\sblocked/.test(x)), 'the folded line of the run with the refused command counts it as blocked', fv && fv.folds);
    check(!!fv && fv.folds.some((x) => /^Ran a command, used a tool\s·\s1 stopped$/.test(x)), 'the folded line of the run that stopped a background command ends in "1 stopped"', fv && fv.folds);
    check(!!fv && fv.hooked.some((x) => x.includes('A hook blocked the prompt')), 'the line saying a hook blocked the message stays in view', fv && fv.hooked);
    await toggle();
  } catch (e) {
    check(false, `the step runs through: ${e && e.message}`);
  }
  return c;
}

module.exports = { run, readRows };
