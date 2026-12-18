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
 * The channel setting and the tab are put back as they were.
 */
const fs = require('fs');
const path = require('path');
const { TURN } = require('../helper/claude-stand-in');
const NAMED = require('../helper/stand-in-turns/claude-agent-step-names');

const STAND_IN = path.join(__dirname, '..', 'helper', 'claude-stand-in.js');
const ASK = 'Show me the three calls.';
const NAMES_ASK = 'List the scripts with a subagent.';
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
    state: (r.className.match(/\bstate-(\w+)/) || [])[1] || '', shown: r.getClientRects().length > 0 && !r.classList.contains('turn-hidden'),
    open: r.classList.contains('open'), shownText: (r.innerText || '').replace(/\s+/g, ' ').trim(),
    steps: [...r.querySelectorAll(':scope > .agent-steps > .agent-step')].filter((s) => s.getClientRects().length > 0).map((s) => ({
      cls: s.className, text: (s.innerText || '').replace(/\s+/g, ' ').trim(), name: text(s.querySelector('.step-name')), left: Math.round(s.getBoundingClientRect().left),
      dot: (() => { const d = getComputedStyle(s, '::before'); return { width: d.width, radius: d.borderRadius }; })() })),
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
    check(!!step && step.cls.includes('step-text') && step.text === TURN.agent.reply && !sub.open,
      `under the Agent row, without opening it, the subagent's words "${TURN.agent.reply}" on a row of their own`, sub);
    check(!!step && Math.abs(step.left - sub.nameLeft) <= 2 && step.dot.width === '7px' && step.dot.radius === '50%',
      'that row starts where the call\'s name starts, with a dot on the log\'s line in front of it', sub && { steps: sub.steps, nameLeft: sub.nameLeft });
    await shot('cb1-claude-tool-rows', { features: ['claude tool rows'], part: '#workbench\\.parts\\.editor',
      expect: `A Claude Code chat tab: the message "${ASK}", the reply "${TURN.opening}", then three call rows, each with a green dot on the line down the left side and its time over it: "Bash" with "${TURN.bash.description}", open on its command "${TURN.bash.command}" and its output "${TURN.bash.output}" under it; "Read" with "${TURN.read.file}" in the colour of links; "Agent" with "${TURN.agent.description}" on one line, how long the subagent took or "Finished" and a small scroll icon at its right, its start and end times under it and no box under it, and below it, after a gap, a grey dot on the same line down the left side with the subagent's words "${TURN.agent.reply}" in the text's colour, the line running from the Agent row's dot to that grey dot; and at the end the reply "${TURN.closing}". No red card saying "Something went wrong" anywhere.` });

    // CB5. A subagent's calls under its Agent row are named as Claude Code's panel names their rows: PowerShell by its
    // own name, TodoWrite "Update todos", an MCP tool by its server and then its words after a dot.
    const before = seen.rows.length;
    await f.fill('#input', `[turn:claude-agent-step-names] ${NAMES_ASK}`);
    await f.press('#input', 'Enter');
    const named = await until(async () => { const r = await f.evaluate(readPage); return r.status === 'idle' && r.log.includes(NAMED.RUN.closing) ? r : null; }, 60000, 500);
    const subs = named ? named.rows.slice(before).filter((r) => r.name === 'Agent') : [];
    const calls = subs.length === 1 ? subs[0].steps.filter((s) => s.cls.includes('step-call')).map((s) => s.name) : null;
    check(!!calls && calls.length === NAMED.STEPS.length && calls.every((n, i) => n === NAMED.STEPS[i]),
      `under the second Agent row the subagent's calls are named ${NAMED.STEPS.map((n) => `"${n}"`).join(', ')}, as the panel names their rows`,
      { calls, rows: named ? named.rows.slice(before) : null });
  } finally {
    page.off('console', onConsole);
    if (id) await call('await vscode.window.tabGroups.close(vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && x.input.uri.path.split("/")[1] === arg)); return true;', id).catch(() => false);
    await setting('agentTower.chat.claude.channels', was).catch(() => {});
    await sleep(500);
  }
}

module.exports = { run, readPage, ASK };
