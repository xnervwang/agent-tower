// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Which calls Focus view keeps on screen on a Claude Code page, for test/vscode/chat/run.js on the stand-in claude
 * program, as Claude Code's panel keeps them: the panel draws each message of a transcript (each record) as one row,
 * keeps whole a row that holds words of the model, with each call in it, and folds the rows that hold no words
 * (src/engines/contract.js toolCall besideWords, media/chat.js focusHidden). The conversation of every entry the
 * comparison with the panel opens (lib/cc-compare-data.js entries) is written into the window's Claude Code folder
 * twice: once as that comparison writes it, each call and the thought in the same record as the words that introduce
 * it, and once with one block in each record, as Claude Code writes a model call to its transcript. A line's words are
 * read without the time line above them (media/focus-folds.js stampOf).
 *
 * K1. With Focus view on, the first shows the calls written beside words as their cards: the edit with its lines, the
 *     write, the Glob, the web fetch and web search, the MCP call, the notebook edit and the approved plan, and the todo
 *     list; the calls in records of their own (the read, the failed edit, the commands, the Grep, the subagent) fold
 *     into Focus view's lines. The thought written beside words keeps its Thought row, as the panel draws the thinking
 *     block in that message's row; no line says "Thought".
 * K2. With Focus view off, every call of the first shows.
 * K3. With Focus view on, the second folds every call into the lines but the todo list, as the panel does, and the
 *     thought, in a record of its own, into a line "Thought".
 * The settings go back as they were, and the tabs the step opened are closed.
 */
const path = require('path');
const data = require('./cc-compare-data');

const STAND_IN = path.join(__dirname, '..', 'helper', 'claude-stand-in.js');
const EDITOR = '#workbench\\.parts\\.editor';
const IDS = Object.freeze({ beside: '7f3c9a1e-2b4d-4c6e-8f0a-1b2c3d4e5f61', split: '7f3c9a1e-2b4d-4c6e-8f0a-1b2c3d4e5f62' });
/* The calls the model introduces beside its words in entries(), which Focus view keeps, and those in records of their
   own, which it folds, by the tool name each row carries in data-tool. */
const KEPT = Object.freeze(['Edit', 'Write', 'Glob', 'WebFetch', 'WebSearch', 'mcp__tracker__get_issue', 'NotebookEdit', 'ExitPlanMode', 'TodoWrite']);
const FOLDED = Object.freeze(['Read', 'Bash', 'Grep', 'Agent']);
const LAST = 'Internal server error';

/* `records` with each assistant record of more than one block split into one record per block, the message's id kept
   on each, as Claude Code writes them; uuids and parents chained again. */
function oneBlockEach(records) {
  const out = [];
  for (const r of records) {
    const blocks = r.type === 'assistant' && r.message && Array.isArray(r.message.content) ? r.message.content : null;
    if (!blocks || blocks.length < 2) { out.push({ ...r }); continue; }
    blocks.forEach((b, i) => out.push({ ...r, message: { ...r.message, content: [b], stop_reason: i === blocks.length - 1 ? r.message.stop_reason : null } }));
  }
  let parent = null;
  return out.map((r, i) => {
    const uuid = `${r.uuid.slice(0, 24)}${String(i + 1).padStart(12, '0')}`;
    const rec = { ...r, parentUuid: parent, uuid };
    parent = uuid;
    return rec;
  });
}

/* In the page: whether Focus view is on, and the log's rows that show, each with its kind ('tool', 'line' for Focus
   view's line, 'thought' for a thinking row, or 'other'), the tool a call's row names and its words (a line's own,
   without its time line). A row far out of view is not laid out, and its innerText is then empty: the words of a line
   are read from its text, those of another row from its text where innerText has none. */
function readKept() {
  const log = document.getElementById('log');
  const shown = (n) => n.getClientRects().length > 0 && getComputedStyle(n).display !== 'none';
  const kind = (n) => (n.classList.contains('focus-line') ? 'line' : n.classList.contains('tool') ? 'tool' : n.classList.contains('reasoning') ? 'thought' : 'other');
  const words = (n) => (kind(n) === 'line' ? [...n.querySelectorAll(':scope > .focus-words, :scope > .focus-rest')].filter((x) => !x.hidden).map((x) => x.textContent).join(' ')
    : n.innerText || n.textContent || '');
  const rows = log ? [...log.children].filter((n) => n.id !== 'status' && n.id !== 'queued' && shown(n)).map((n) => ({
    k: kind(n), tool: n.dataset.tool || '', text: String(words(n)).replace(/\s+/g, ' ').trim().slice(0, 300) })) : [];
  return { focus: document.body.classList.contains('focus-view'), text: log ? log.textContent : '', rows };
}

/* t: { page, call, check, shot, until, sleep, folder, home } */
async function run(t) {
  const { page, call, check, shot, until, sleep, folder, home } = t;
  const { setting } = require('./window').helpers(call);
  const was = await call('const c = vscode.workspace.getConfiguration(); return { focus: c.inspect("agentTower.chat.focusView").globalValue, channels: c.inspect("agentTower.chat.claude.channels").globalValue };');
  const tabs = () => call(`return vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && x.input.viewType === "agentTower.chat.chat")
    .map((x) => ({ id: x.input.uri.path.split("/")[1], active: x.isActive }));`);
  const pageOf = async (id) => {
    for (const f of page.frames()) {
      try { if (await f.evaluate((x) => !!document.getElementById('input') && document.body.dataset.conversation === x, id)) return f; } catch (_) { /* not ready */ }
    }
    return null;
  };
  const closeAll = () => call('await vscode.window.tabGroups.close(vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && arg.includes(x.input.uri.path.split("/")[1]))); return true;', Object.values(IDS)).catch(() => false);
  /* Opens conversation `id` in a tab of its own; its page once it shows the conversation's last reply. */
  const open = async (id) => {
    await call('await vscode.commands.executeCommand("agentTower.chat.openConversation", { id: arg }); return true;', id).catch(() => false);
    const tab = await until(async () => ((await tabs()) || []).some((x) => x.id === id && x.active) || null, 30000, 200);
    const f = tab ? await until(() => pageOf(id), 30000, 300) : null;
    return f && await until(async () => ((await f.evaluate(readKept).catch(() => null)) || { text: '' }).text.includes(LAST) || null, 30000, 300) ? f : null;
  };
  const toolsShown = (r) => r.rows.filter((x) => x.k === 'tool').map((x) => x.tool);
  try {
    await setting('agentTower.chat.claude.channels', [{ name: 'Stand-in', program: process.execPath, args: [STAND_IN], env: {} }]);
    await setting('agentTower.chat.focusView', true);
    const trust = await call(`const e = vscode.extensions.getExtension("xnervwang.agent-tower");
      const x = require(require("path").join(e.extensionPath, "src", "engines", "claude", "trust.js")).trustFolder(arg);
      return { trusted: x.trusted };`, folder);
    if (!check(!!trust && trust.trusted, 'focus kept: the workspace folder is trusted for Claude Code, as Claude Code records it', trust)) return;
    const at = Date.now() - 3600000;
    data.write(home, folder, IDS.beside, data.entries(IDS.beside, folder, at));
    data.write(home, folder, IDS.split, oneBlockEach(data.entries(IDS.split, folder, at + 60000)));

    // K1. Calls written beside the model's words keep their cards; the others fold.
    const f = await open(IDS.beside);
    if (!check(!!f, 'focus kept: the conversation written with calls beside the model\'s words opens in a tab and shows its last reply')) return;
    const on = await until(async () => { const r = await f.evaluate(readKept); return r.focus && r.rows.some((x) => x.k === 'line') ? r : null; }, 15000, 200);
    const shownOn = on ? toolsShown(on) : [];
    check(!!on && KEPT.every((n) => shownOn.includes(n)),
      `focus kept: with Focus view on, the calls written beside words show as their cards: ${KEPT.join(', ')}`, { shown: shownOn, missing: KEPT.filter((n) => !shownOn.includes(n)) });
    check(!!on && !shownOn.some((n) => FOLDED.includes(n)) && shownOn.filter((n) => n === 'Edit').length === 1,
      `focus kept: and the calls in records of their own (${FOLDED.join(', ')}, the failed edit) are folded`, { shown: shownOn });
    const edit = on ? on.rows.find((x) => x.k === 'tool' && x.tool === 'Edit') : null;
    check(!!edit && edit.text.includes('const part3 = lines') && /\+1/.test(edit.text), 'focus kept: the edit Focus view keeps shows its lines, as its card does', edit);
    const lines = on ? on.rows.filter((x) => x.k === 'line').map((x) => x.text) : [];
    check(lines.some((x) => /^Read a file/.test(x)) && lines.some((x) => /tried to edit a file/i.test(x)) && lines.some((x) => /^Searched code/.test(x)) && lines.some((x) => /ran an agent/.test(x)),
      'focus kept: Focus view\'s lines say what the folded calls did: the read, the failed edit, the Grep, the commands and the subagent', lines);
    check(!!on && on.rows.some((x) => x.k === 'thought') && !lines.some((x) => /^Thought/.test(x)),
      'focus kept: the thought written beside the model\'s words keeps its Thought row, as the panel draws it in that message\'s row, and no line says "Thought"', on && on.rows.map((x) => `${x.k}: ${x.text.slice(0, 60)}`));
    await f.evaluate(() => { const r = [...document.querySelectorAll('#log .tool')].find((x) => x.dataset.tool === 'mcp__tracker__get_issue'); if (r) r.scrollIntoView({ block: 'center' }); });
    await sleep(500);
    await shot('claude-focus-kept-01-beside-words', { features: ['claude-focus-kept'], part: EDITOR,
      expect: 'Focus view on a Claude Code conversation: between the replies, the MCP call "Tracker MCP get issue PARSE-14" shows as its card with its result (id, title, state), and so do the notebook edit and "Claude\'s plan, Approved"; the commands and the subagent are folded into one line such as "Ran a command, ran an agent". Not: every call folded into lines.' });

    // K2. Focus view off.
    await call('await vscode.commands.executeCommand("agentTower.chat.toggleFocusView"); return true;');
    const off = await until(async () => { const r = await f.evaluate(readKept); return !r.focus ? r : null; }, 15000, 200);
    const shownOff = off ? toolsShown(off) : [];
    check(!!off && [...KEPT, ...FOLDED].every((n) => shownOff.includes(n)) && !off.rows.some((x) => x.k === 'line'),
      'focus kept: with Focus view off every call of the conversation shows, and no line', { shown: shownOff });
    await call('await vscode.commands.executeCommand("agentTower.chat.toggleFocusView"); return true;');
    await until(async () => { const r = await f.evaluate(readKept); return r.focus ? r : null; }, 15000, 200);

    // K3. The conversation written one block to a record.
    const g = await open(IDS.split);
    if (!check(!!g, 'focus kept: the conversation written one block to a record opens in a tab and shows its last reply')) return;
    const split = await until(async () => { const r = await g.evaluate(readKept); return r.focus && r.rows.some((x) => x.k === 'line') ? r : null; }, 15000, 200);
    const shownSplit = split ? toolsShown(split) : [];
    check(!!split && JSON.stringify(shownSplit) === JSON.stringify(['TodoWrite']),
      'focus kept: in the conversation written one block to a record, every call but the todo list is folded, as in Claude Code\'s panel', { shown: shownSplit });
    const splitLines = split ? split.rows.filter((x) => x.k === 'line').map((x) => x.text) : [];
    check(['Used a tool', 'Proposed a plan', 'Fetched a page', 'Searched the web'].every((w) => splitLines.some((x) => x.startsWith(w))),
      'focus kept: Focus view\'s lines say what the folded calls did: "Used a tool", "Proposed a plan", "Fetched a page", "Searched the web"', splitLines);
    check(!!split && !split.rows.some((x) => x.k === 'thought') && splitLines.some((x) => /^Thought/.test(x)),
      'focus kept: and the thought, in a record of its own, folds into a line "Thought", as the panel folds that message', split && split.rows.map((x) => `${x.k}: ${x.text.slice(0, 60)}`));
  } catch (e) {
    check(false, `focus kept: the step runs through: ${e && e.message}`);
  } finally {
    await closeAll();
    await setting('agentTower.chat.focusView', was && was.focus).catch(() => {});
    await setting('agentTower.chat.claude.channels', was && was.channels).catch(() => {});
    await sleep(500);
  }
}

module.exports = { run, oneBlockEach, readKept, KEPT, FOLDED };
