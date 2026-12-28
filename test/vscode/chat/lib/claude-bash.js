// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Claude Code conversation's calls on its chat page, for test/vscode/chat/run.js on the fake backend. A channel of
 * agentTower.chat.claude.channels starts the stand-in claude program (helper/claude-stand-in.js) with this run's Node,
 * so no model is called and nothing signs in; the workspace folder is marked trusted as Claude Code records it, with
 * the engine's own trustFolder(), since the page would otherwise ask first. New Claude Code Conversation opens a tab, a
 * message typed in its box starts the stand-in's turn, and once the turn has ended the page has a row for each of its
 * calls, Bash, Read and Agent, each named by its tool and by what it acts on: the command's description, the file or
 * the subagent. The Bash row is open on its command and what it printed, as in Claude Code's panel, and under the Agent
 * row, with nothing opened, the subagent's words are on a row of their own, with a dot on the log's line, as the
 * panel's new look draws a subagent's messages while the turn that waits for it runs. No part of the log shows the
 * placeholder for a part that could not be drawn (Something went wrong, Couldn't show this part.), and the page logs no
 * error while it draws the turn. A second turn (stand-in-turns/claude-agent-step-names.js) has a subagent call
 * PowerShell, TodoWrite and an MCP tool: under its Agent row each of those calls is named as the panel names its row.
 * A third turn (stand-in-turns/claude-tool-aliases.js) calls Task, Agent's older name, whose subagent calls ToolSearch
 * and SendUserFile, then ToolSearch and two SendUserFile calls of its own: the Task call's row is named Agent, neither
 * ToolSearch has a row, in the log or among the subagent's steps, and each SendUserFile is "Send" with the names of the
 * files it sends, each a link to its file, or SendUserFile for the one that sends none, as the panel names them. The
 * channel setting and the tab are put back as they were.
 */
const fs = require('fs');
const path = require('path');
const SP = require('./screen-px');
const { TURN } = require('../helper/claude-stand-in');
const NAMED = require('../helper/stand-in-turns/claude-agent-step-names');
const ALIASED = require('../helper/stand-in-turns/claude-tool-aliases');

const STAND_IN = path.join(__dirname, '..', 'helper', 'claude-stand-in.js');
const ASK = 'Show me the three calls.';
const NAMES_ASK = 'List the scripts with a subagent.';
const ALIASES_ASK = 'Send me the chart and the notes.';
const BROKEN = /Something went wrong|Couldn't show this part|Error rendering content/;

/* Records, in the page, what it logs as an error and what it throws, from now on. */
function watchErrors() {
  if (window.__claudeBashErrors) return;
  const seen = [];
  window.__claudeBashErrors = seen;
  const said = (x) => (x && x.stack ? String(x.stack) : String(x));
  const error = console.error.bind(console);
  console.error = (...a) => { seen.push(a.map(said).join(' ').slice(0, 2000)); error(...a); };
  window.addEventListener('error', (e) => seen.push(`uncaught: ${said(e.error || e.message)}`.slice(0, 2000)));
  window.addEventListener('unhandledrejection', (e) => seen.push(`unhandled rejection: ${said(e.reason)}`.slice(0, 2000)));
}

/* What the page drew: its agent and state, each call's row, the cards of parts it could not show, the log's text and
   the errors watchErrors() saw. */
function readPage() {
  const text = (n) => (n ? n.textContent.replace(/\s+/g, ' ').trim() : '');
  const rows = [...document.querySelectorAll('#log .tool:not(.other)')].map((r) => ({
    name: text(r.querySelector('.tool-name')), summary: text(r.querySelector('.tool-summary')), dir: text(r.querySelector('.tool-dir')),
    links: [...r.querySelectorAll('.tool-head .tool-summary a.file-link')].map((a) => ({ text: text(a), path: a.dataset.path || '' })),
    state: (r.className.match(/\bstate-(\w+)/) || [])[1] || '', shown: r.getClientRects().length > 0 && !r.classList.contains('turn-hidden'),
    open: r.classList.contains('open'), shownText: (r.innerText || '').replace(/\s+/g, ' ').trim(),
    steps: [...r.querySelectorAll(':scope > .agent-steps > .agent-step')].filter((s) => s.getClientRects().length > 0).map((s) => ({
      cls: s.className, text: (s.innerText || '').replace(/\s+/g, ' ').trim(), name: text(s.querySelector('.step-name')), left: Math.round(s.getBoundingClientRect().left),
      dot: (() => { const d = getComputedStyle(s, '::before'); return { width: d.width, radius: d.borderRadius, mid: s.getBoundingClientRect().left + parseFloat(d.left) + parseFloat(d.width) / 2,
        start: s.getBoundingClientRect().left + parseFloat(d.left) - r.getBoundingClientRect().left }; })() })),
    dotMid: (() => { const d = getComputedStyle(r, '::before'); return r.getBoundingClientRect().left + parseFloat(d.left) + parseFloat(d.width) / 2; })(),
    nameLeft: Math.round((r.querySelector('.tool-head .tool-name') || r).getBoundingClientRect().left) }));
  return { agent: document.body.dataset.agent || '', status: document.body.dataset.status || '', rows,
    broken: [...document.querySelectorAll('.part-broken')].map(text), log: text(document.getElementById('log')), errors: (window.__claudeBashErrors || []).slice() };
}

/* t: { page, call, check, shot, until, sleep, folder, root } */
async function run(t) {
  const { page, call, check, shot, until, sleep, folder, root } = t;
  const setting = (key, value) => call('await vscode.workspace.getConfiguration().update(arg.key, arg.value, vscode.ConfigurationTarget.Global); return true;', { key, value });
  const tabs = () => call(`return vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && x.input.viewType === "agentTower.chat.chat")
    .map((x) => ({ id: x.input.uri.path.split("/")[1], active: x.isActive }));`);
  /* The chat page of conversation `id`, whichever frame it is in. */
  const pageOf = async (id) => {
    for (const f of page.frames()) {
      try { if (await f.evaluate((x) => !!document.getElementById('input') && document.body.dataset.conversation === x, id)) return f; } catch (_) { /* not ready */ }
    }
    return null;
  };
  /* What the window's own console says of a part that could not be drawn, from any of its frames. */
  const said = [];
  const onConsole = (m) => { const x = m.text(); if (m.type() === 'error' && (BROKEN.test(x) || /is not a function/.test(x))) said.push(x.slice(0, 2000)); };
  const was = await call('return vscode.workspace.getConfiguration().inspect("agentTower.chat.claude.channels").globalValue;');
  const log = path.join(root, 'claude-stand-in.jsonl');
  let id = '';
  page.on('console', onConsole);
  try {
    await setting('agentTower.chat.claude.channels', [{ name: 'Stand-in', program: process.execPath, args: [STAND_IN], env: { CLAUDE_STAND_IN_LOG: log } }]);
    const trust = await call(`const e = vscode.extensions.getExtension("xnervwang.agent-tower");
      const t = require(require("path").join(e.extensionPath, "src", "engines", "claude", "trust.js")).trustFolder(arg);
      return { trusted: t.trusted, key: t.key, file: t.file };`, folder);
    check(!!trust && trust.trusted, 'the workspace folder is trusted for Claude Code, as Claude Code records it', trust);

    // CB1. New Claude Code Conversation, and a message that plays the stand-in's turn.
    const known = ((await tabs()) || []).map((x) => x.id);
    await call('return vscode.commands.executeCommand("agentTower.chat.newClaudeConversation");');
    id = await until(async () => { const x = ((await tabs()) || []).find((y) => y.active && !known.includes(y.id)); return x ? x.id : null; }, 30000);
    if (!check(!!id, 'New Claude Code Conversation opens a tab of its own', await tabs())) return;
    const f = await until(() => pageOf(id), 30000);
    const agent = f ? await f.evaluate(() => document.body.dataset.agent || '') : '';
    if (!check(!!f && agent === 'Claude Code', "its chat page is a Claude Code conversation's", { page: !!f, agent })) return;
    await f.evaluate(watchErrors);
    await f.fill('#input', ASK);
    await f.press('#input', 'Enter');
    const ended = await until(async () => { const r = await f.evaluate(readPage); return r.status === 'idle' && r.log.includes(TURN.closing) ? r : null; }, 60000, 500);
    const seen = ended || await f.evaluate(readPage);
    const started = await until(() => fs.readFileSync(log, 'utf8').trim().split('\n').map((l) => JSON.parse(l)), 1000);
    check(!!ended && Array.isArray(started) && started.some((l) => l.received === ASK),
      "the message goes to the stand-in claude program of the channel, and its turn ends with the stand-in's last reply", { started, page: seen });
    if (!ended) return;

    // CB2. Each call has its row, named as Claude Code's panel names it, and nothing is drawn as a part that could not be shown.
    const rowOf = (name) => seen.rows.find((r) => r.name === name) || null;
    const bash = rowOf('Bash'), read = rowOf('Read'), sub = rowOf('Agent');
    check(seen.rows.length === 3 && !!bash && bash.shown && bash.summary === TURN.bash.description && bash.state === 'done',
      "the Bash call has its row, named Bash and by its command's description, done", seen.rows);
    check(!!read && read.shown && read.summary === TURN.read.file && read.state === 'done', 'the Read call has its row, named Read and by the file it read', seen.rows);
    check(!!sub && sub.shown && sub.summary.includes(TURN.agent.description) && sub.state === 'done', 'the Agent call has its row, named Agent and by its subagent', seen.rows);
    check(!seen.broken.length && !BROKEN.test(seen.log), "no part of the conversation is drawn as one that could not be shown: no Something went wrong, Couldn't show this part. or Error rendering content",
      { broken: seen.broken, log: seen.log.slice(0, 2000) });
    check(!seen.errors.length && !said.length, 'the page logs no error and throws nothing while it draws the turn', { page: seen.errors, console: said });

    // CB3. The Bash row is open on its command and what it printed, with no click.
    check(!!bash && bash.open && bash.shownText.includes(TURN.bash.command) && bash.shownText.includes(TURN.bash.output),
      'the Bash row is open on its command and what it printed', bash);

    // CB4. Under the Agent row, with nothing opened, the subagent's words on a row of their own, a grey dot on the log's
    // line in front of them and their start where the call's name starts.
    const step = sub && sub.steps.length === 1 ? sub.steps[0] : null;
    /* The dot is 7px wide. In a zoomed-out window it measures a little under that, so it is compared to within a
       screen pixel (screen-px.js); otherwise exactly. */
    const px = await SP.screenPx(f);
    check(!!step && step.cls.includes('step-text') && step.text === TURN.agent.reply && !sub.open,
      `under the Agent row, without opening it, the subagent's words "${TURN.agent.reply}" on a row of their own`, sub);
    check(!!step && Math.abs(step.left - sub.nameLeft) <= 2 && SP.near(parseFloat(step.dot.width), 7, px, 0) && step.dot.radius === '50%',
      'that row lines up with the call\'s name, with a dot on the log\'s line in front of it', sub && { steps: sub.steps, nameLeft: sub.nameLeft, px });
    /* The row clips what it holds to its own box once the log skips it, so the dot starts inside the row. */
    check(!!step && Math.abs(step.dot.mid - sub.dotMid) <= Math.max(1, px) && step.dot.start >= 0,
      'that dot is under the Agent row\'s dot, inside the row', sub && { dot: step && step.dot, rowDot: sub.dotMid, px });
    await shot('cb1-claude-tool-rows', { features: ['claude tool rows'], part: '#workbench\\.parts\\.editor',
      expect: `A Claude Code chat tab: the message "${ASK}", the reply "${TURN.opening}", then three call rows, each with a green dot on the line down the left side and its name first, no line of times over it, as the Claude Code panel's new look draws a call's row: "Bash" with "${TURN.bash.description}", open on its command "${TURN.bash.command}" and its output "${TURN.bash.output}" under it; "Read" with "${TURN.read.file}" in the colour of links; "Agent" with "${TURN.agent.description}" on one line and nothing at its right, its subagent having run in the foreground, no times and no box under it, and below it, after a gap, a grey dot on the same line down the left side with the subagent's words "${TURN.agent.reply}" in the text's colour, the line running from the Agent row's dot to that grey dot; and at the end the reply "${TURN.closing}". No red card saying "Something went wrong" anywhere.` });

    // CB5. A subagent's calls under its Agent row get the headings Claude Code's panel gives them: PowerShell its own
    // name and its description, TodoWrite "Update todos", an MCP tool its server's name and then the tool's name.
    const before = seen.rows.length;
    await f.fill('#input', `[turn:claude-agent-step-names] ${NAMES_ASK}`);
    await f.press('#input', 'Enter');
    const named = await until(async () => { const r = await f.evaluate(readPage); return r.status === 'idle' && r.log.includes(NAMED.RUN.closing) ? r : null; }, 60000, 500);
    const subs = named ? named.rows.slice(before).filter((r) => r.name === 'Agent') : [];
    const stepCalls = subs.length === 1 ? subs[0].steps.filter((s) => s.cls.includes('step-call')) : null;
    const calls = stepCalls ? stepCalls.map((s) => s.name) : null;
    check(!!calls && calls.length === NAMED.STEPS.length && calls.every((n, i) => n === NAMED.STEPS[i]) && stepCalls.every((s, i) => s.text.includes(NAMED.WORDS[i])),
      `the second Agent row lists ${NAMED.STEPS.map((n, i) => `"${n}${NAMED.WORDS[i] ? ` ${NAMED.WORDS[i]}` : ''}"`).join(', ')}`,
      { calls: stepCalls, rows: named ? named.rows.slice(before) : null });

    // CB6. A Task call (Agent's older name) is named Agent; a ToolSearch has no row, in the log or under the Agent row;
    // a SendUserFile is "Send" and the names of its files, each a link to its file, or SendUserFile when it names none.
    const before2 = named ? named.rows.length : seen.rows.length;
    await f.fill('#input', `[turn:claude-tool-aliases] ${ALIASES_ASK}`);
    await f.press('#input', 'Enter');
    const aliased = await until(async () => { const r = await f.evaluate(readPage); return r.status === 'idle' && r.log.includes(ALIASED.RUN.closing) ? r : null; }, 60000, 500);
    const rows = aliased ? aliased.rows.slice(before2).filter((r) => r.shown) : [];
    check(rows.length === ALIASED.ROWS.length && rows.every((r, i) => r.name === ALIASED.ROWS[i].name && (i === 0 ? r.summary.includes(ALIASED.ROWS[i].summary) : r.summary === ALIASED.ROWS[i].summary)),
      `the third turn's calls have the rows ${ALIASED.ROWS.map((r) => `"${r.name}${r.summary ? ` ${r.summary}` : ''}"`).join(', ')}, and none named Task, Search tools or ToolSearch`,
      { rows: rows.map((r) => ({ name: r.name, summary: r.summary })) });
    const send = rows[1] || null;
    const linked = ALIASED.ROWS[1].links;
    check(!!send && send.links.length === linked.length && send.links.every((l, i) => l.text === path.basename(linked[i]) && l.path.replace(/\\/g, '/').endsWith(`/${linked[i]}`)),
      `the "Send" row's ${linked.map((f) => `"${path.basename(f)}"`).join(' and ')} are each a link to its file`, send && send.links);
    const steps = rows[0] ? rows[0].steps.filter((x) => x.cls.includes('step-call')) : null;
    check(!!steps && steps.length === ALIASED.STEPS.length && steps.every((x, i) => x.name === ALIASED.STEPS[i].name && x.text.includes(ALIASED.STEPS[i].words)),
      `under the Agent row the subagent's calls are ${ALIASED.STEPS.map((x) => `"${x.name} ${x.words}"`).join(', ')} alone: no row for its ToolSearch`,
      steps);
    await shot('cb6-claude-tool-aliases', { features: ['claude tool rows'], part: '#workbench\\.parts\\.editor',
      expect: `A Claude Code chat tab ending with the message "${ALIASES_ASK}" and three call rows, each with a green dot on the line down the left side: "Agent" with "${ALIASED.RUN.task.description}", and under it, on the same line, the subagent's call "Send" with "chart.png" and its words "${ALIASED.RUN.reply}"; "Send" with "chart.png, notes.txt", the two names in the colour of links; "SendUserFile" with nothing after it; then the reply "${ALIASED.RUN.closing}". Not: a row or a step named Task, Search tools or ToolSearch, or "Send user file".` });
  } finally {
    page.off('console', onConsole);
    if (id) await call('await vscode.window.tabGroups.close(vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && x.input.uri.path.split("/")[1] === arg)); return true;', id).catch(() => false);
    await setting('agentTower.chat.claude.channels', was).catch(() => {});
    await sleep(500);
  }
}

module.exports = { run, readPage, ASK };
