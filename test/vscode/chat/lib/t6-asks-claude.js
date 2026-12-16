// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Claude Code conversation on the stand-in claude program (helper/claude-stand-in.js), for the steps of
 * lib/t6-asks-questions.js, lib/t6-asks-editor.js and lib/t6-asks-peer.js, set up as lib/claude-bash.js sets up its
 * own: a channel of agentTower.chat.claude.channels starts the stand-in with this run's Node, the workspace folder is
 * marked trusted as Claude Code records it, and New Claude Code Conversation opens a tab whose page is a Claude Code
 * conversation's. open() gives { id, page, send, pageOf, close }: the conversation's id, its chat page, send(words),
 * which types the words into its box and presses Enter, pageOf(), its page found again (after a reload), and close(),
 * which closes its tab and puts the channel setting back as it was.
 */
const path = require('path');

const STAND_IN = path.join(__dirname, '..', 'helper', 'claude-stand-in.js');

/* The chat tabs of the window, as VS Code's tab API has them. */
const TABS = `return vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && x.input.viewType === "agentTower.chat.chat")
  .map((x) => ({ id: x.input.uri.path.split("/")[1], active: x.isActive, label: x.label }));`;

/* t: { page, call, check, until, sleep, folder, root }; `name` names the stand-in's log, under the run's root. */
async function open(t, name) {
  const { page, call, check, until, sleep, folder, root } = t;
  const setting = (key, value) => call('await vscode.workspace.getConfiguration().update(arg.key, arg.value, vscode.ConfigurationTarget.Global); return true;', { key, value });
  const was = await call('return vscode.workspace.getConfiguration().inspect("agentTower.chat.claude.channels").globalValue;');
  const log = path.join(root, `${name}-stand-in.jsonl`);
  await setting('agentTower.chat.claude.channels', [{ name: 'Stand-in', program: process.execPath, args: [STAND_IN], env: { CLAUDE_STAND_IN_LOG: log } }]);
  let id = '';
  const close = async () => {
    if (id) await call('await vscode.window.tabGroups.close(vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && x.input.uri.path.split("/")[1] === arg)); return true;', id).catch(() => false);
    await setting('agentTower.chat.claude.channels', was).catch(() => {});
    await sleep(500);
  };
  const trust = await call(`const e = vscode.extensions.getExtension("xnervwang.agent-tower");
    const t = require(require("path").join(e.extensionPath, "src", "engines", "claude", "trust.js")).trustFolder(arg);
    return { trusted: t.trusted, key: t.key, file: t.file };`, folder);
  check(!!trust && trust.trusted, 'the workspace folder is trusted for Claude Code, as Claude Code records it', trust);
  const known = ((await call(TABS)) || []).map((x) => x.id);
  await call('return vscode.commands.executeCommand("agentTower.chat.newClaudeConversation");');
  id = await until(async () => { const x = ((await call(TABS)) || []).find((y) => y.active && !known.includes(y.id)); return x ? x.id : null; }, 30000) || '';
  if (!check(!!id, 'New Claude Code Conversation opens a tab of its own', await call(TABS))) { await close(); return null; }
  /* The chat page of the conversation, whichever frame it is in. */
  const pageOf = async () => {
    for (const f of page.frames()) {
      try { if (await f.evaluate((x) => !!document.getElementById('input') && document.body.dataset.conversation === x, id)) return f; } catch (_) { /* not ready */ }
    }
    return null;
  };
  const f = await until(pageOf, 30000);
  const agent = f ? await f.evaluate(() => document.body.dataset.agent || '') : '';
  if (!check(!!f && agent === 'Claude Code', "its chat page is a Claude Code conversation's", { page: !!f, agent })) { await close(); return null; }
  const send = async (words, on = f) => { await on.fill('#input', words); await on.press('#input', 'Enter'); };
  return { id, page: f, send, pageOf, close, log };
}

module.exports = { open, STAND_IN, TABS };
