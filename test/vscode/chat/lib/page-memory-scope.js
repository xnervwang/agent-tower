// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What a Claude Code page keeps only while it lives, for test/vscode/chat/run.js on the fake backend (the stand-in
 * claude program, writing its transcript so that the conversation comes back after a reload), as Claude Code's panel
 * keeps it: a tool call's box opened or folded, the Bookmarks panel opened, a long message of yours shown whole with Show
 * more, and where the log is scrolled. With another tab in front and the conversation's tab back, these are as they
 * were; after a reload of the window the call's box is back to how a new page draws it, the Bookmarks panel is closed,
 * the message is folded again and the log is at its end.
 */
const path = require('path');

const STAND_IN = path.join(__dirname, '..', 'helper', 'claude-stand-in.js');

/* The state of the parts the page keeps only while it is alive. */
function readParts() {
  const shown = (e) => !!e && !e.hidden && e.getClientRects().length > 0;
  const log = document.getElementById('log');
  const first = document.querySelector('#log .tool');
  const mine = document.querySelector('#log .msg.user .fold-clip');
  return { tools: document.querySelectorAll('#log .tool').length, open: !!first && first.classList.contains('open'),
    marks: shown(document.getElementById('marksPanel')), folded: !!mine && mine.classList.contains('folded'),
    atEnd: !!log && log.scrollHeight - log.scrollTop - log.clientHeight < 4, status: document.body.dataset.status || '',
    replies: document.querySelectorAll('#log .msg.reply').length };
}

/* t: { page, call, check, shot, until, sleep, folder, root, reload } */
async function run(t) {
  const { page, call, check, shot, until, sleep, reload } = t;
  const { setting } = require('./window').helpers(call);
  const was = await call('return vscode.workspace.getConfiguration().inspect("agentTower.chat.claude.channels").globalValue;');
  const tabs = () => call(`return vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && x.input.viewType === "agentTower.chat.chat")
    .map((x) => ({ id: x.input.uri.path.split("/")[1], active: x.isActive }));`);
  const pageOf = async (id) => {
    for (const f of page.frames()) {
      try { if (await f.evaluate((x) => !!document.getElementById('input') && document.body.dataset.conversation === x, id)) return f; } catch (_) { /* not ready */ }
    }
    return null;
  };
  const open = async (command) => {
    const known = ((await tabs()) || []).map((x) => x.id);
    await call('return vscode.commands.executeCommand(arg);', command).catch(() => {});
    return until(async () => { const x = ((await tabs()) || []).find((y) => y.active && !known.includes(y.id)); return x ? x.id : null; }, 30000);
  };
  const made = [];
  try {
    await call('await vscode.commands.executeCommand("notifications.clearAll"); await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;').catch(() => {});
    const trust = await call(`const e = vscode.extensions.getExtension("xnervwang.agent-tower");
      return require(require("path").join(e.extensionPath, "src", "engines", "claude", "trust.js")).trustFolder(arg).trusted;`, t.folder).catch(() => false);
    if (!check(trust === true, 'page memory: the workspace folder is trusted for Claude Code', trust)) return;
    await setting('agentTower.chat.claude.channels', [{ name: 'Stand-in', program: process.execPath, args: [STAND_IN],
      env: { CLAUDE_STAND_IN_LOG: path.join(t.root, 'page-memory-claude.jsonl'), CLAUDE_STAND_IN_TRANSCRIPT: '1' } }]);
    const id = await open('agentTower.chat.newClaudeConversation');
    let f = id ? await until(() => pageOf(id), 30000) : null;
    if (id) made.push(id);
    if (!check(!!f, 'page memory: a new Claude Code conversation opens in a tab', { id })) return;
    await f.fill('#input', ['Look around the folder.', ...Array.from({ length: 14 }, (_, i) => `Note ${i + 1} about the folder.`)].join('\n'));
    await f.press('#input', 'Enter');
    const done = await until(async () => { const r = await f.evaluate(readParts); return r.tools >= 2 && r.replies >= 1 && r.status === 'idle' ? r : null; }, 60000, 200);
    if (!check(!!done, 'page memory: the turn ran its tool calls and answered', done || await f.evaluate(readParts))) return;

    // M1. The first call's box turned from the way a new page draws it, the Bookmarks panel opened: both stay with
    // another tab in front and this one back.
    const drawn = done.open;
    check(done.folded, 'page memory: your long message is drawn folded', done);
    await f.click('#log .tool > .tool-head');
    await f.click('#headMarks');
    await f.evaluate(() => { const b = document.querySelector('#log .msg.user .fold-more'); if (b) b.click(); });
    const opened = await until(async () => { const r = await f.evaluate(readParts); return r.open !== drawn && r.marks && !r.folded ? r : null; }, 10000, 150);
    check(!!opened, `page memory: the first call's box ${drawn ? 'folds' : 'opens'} on a click, the Bookmarks panel opens and Show more shows your message whole`, opened || await f.evaluate(readParts));
    await shot('page-memory-01-opened', { features: ['page memory scope'], part: '#workbench\\.parts\\.editor',
      expect: 'A Claude Code chat tab whose turn ran a command, read a file and asked a subagent: the first call\'s box is folded to its one line, and the Bookmarks panel is open beside the conversation, saying there are no bookmarks yet.' });
    const other = await open('agentTower.chat.newConversation');
    if (other) made.push(other);
    await call('return vscode.commands.executeCommand("agentTower.chat.openConversation", arg);', id).catch(() => false);
    const back = await until(async () => { const x = ((await tabs()) || []).find((y) => y.id === id); return x && x.active ? true : null; }, 15000);
    f = await until(() => pageOf(id), 15000);
    const kept = f ? await f.evaluate(readParts) : null;
    check(!!back && !!kept && kept.open !== drawn && kept.marks && !kept.folded, 'page memory: with another tab in front and this one back, the call\'s box, the Bookmarks panel and your message are as they were left', kept);

    // M2. The log scrolled up, then a reload: all as a new page has them.
    const before = await f.evaluate(readParts);
    await f.evaluate(() => { const l = document.getElementById('log'); l.scrollTop = 0; });
    await reload();
    f = await until(() => pageOf(id), 90000);
    if (!check(!!f, 'page memory: after a reload the conversation\'s tab has its page again')) return;
    const after = await until(async () => { const r = await f.evaluate(readParts); return r.tools >= 2 ? r : null; }, 30000, 200) || await f.evaluate(readParts);
    check(after.open === drawn && !after.marks && after.folded && after.atEnd,
      'page memory: after a reload the call\'s box is reset, the Bookmarks panel is closed, your message is folded again and the log is at its end', { drawn, before, after });
  } finally {
    await setting('agentTower.chat.claude.channels', was).catch(() => {});
    if (made.length) await call('await vscode.window.tabGroups.close(vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && arg.includes(x.input.uri.path.split("/")[1]))); return true;', made).catch(() => false);
    await sleep(500);
  }
}

module.exports = { run };
