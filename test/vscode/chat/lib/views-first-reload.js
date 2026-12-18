// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What a new Claude Code conversation's page keeps for it across the first reload of the window, for
 * test/vscode/chat/run.js on the fake backend (the stand-in claude program, writing its transcript so that the
 * conversation comes back). A conversation opened in a tab and sent its first message comes back after the first
 * reload in one tab, put under a resource that carries its title before its page is made (chat/src/host/
 * restored-front.js), and is not opened again under its title once shown (chat/index.js retitleTab, on for this step):
 * its one page keeps what the one before it kept, the list of your messages left open, a reply's bookmark and the
 * subagent filter on Main, and they are still there after a second reload.
 */
const path = require('path');

const STAND_IN = path.join(__dirname, '..', 'helper', 'claude-stand-in.js');

/* What the page shows of what it keeps for its conversation, and whether it is the page marked before a reload. */
function readViews() {
  const o = document.getElementById('outline');
  const shown = (e) => !!e && !e.hidden && e.getClientRects().length > 0;
  return { outline: !!o && !o.hidden, marks: [...document.querySelectorAll('#log .reply-mark')].filter((x) => x.getAttribute('aria-pressed') === 'true').length,
    main: document.body.classList.contains('hide-subagents'), filter: shown(document.getElementById('subBtn')),
    status: document.body.dataset.status || '', replies: document.querySelectorAll('#log .msg.reply').length, marked: window.__viewsMark === true };
}

/* t: { page, call, ext, check, shot, until, sleep, folder, root, reload } */
async function run(t) {
  const { page, call, ext, check, shot, until, sleep, reload } = t;
  const { setting } = require('./window').helpers(call);
  const was = await call('return vscode.workspace.getConfiguration().inspect("agentTower.chat.claude.channels").globalValue;');
  const tabs = () => call(`return vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && x.input.viewType === "agentTower.chat.chat")
    .map((x) => ({ id: x.input.uri.path.split("/")[1], name: x.input.uri.path.split("/").slice(2).join("/"), active: x.isActive }));`);
  const pageOf = async (id) => {
    for (const f of page.frames()) {
      try { if (await f.evaluate((x) => !!document.getElementById('input') && document.body.dataset.conversation === x && !!document.body.dataset.status, id)) return f; } catch (_) { /* not ready */ }
    }
    return null;
  };
  let id = '';
  try {
    await call('await vscode.commands.executeCommand("notifications.clearAll"); await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;').catch(() => {});
    const trust = await call(`const e = vscode.extensions.getExtension("xnervwang.agent-tower");
      return require(require("path").join(e.extensionPath, "src", "engines", "claude", "trust.js")).trustFolder(arg).trusted;`, t.folder).catch(() => false);
    if (!check(trust === true, 'views across the first reload: the workspace folder is trusted for Claude Code', trust)) return;
    await setting('agentTower.chat.claude.channels', [{ name: 'Stand-in', program: process.execPath, args: [STAND_IN],
      env: { CLAUDE_STAND_IN_LOG: path.join(t.root, 'views-first-reload-claude.jsonl'), CLAUDE_STAND_IN_TRANSCRIPT: '1' } }]);
    await ext('return api.test.retitleTabs(true);');
    const known = ((await tabs()) || []).map((x) => x.id);
    await call('return vscode.commands.executeCommand("agentTower.chat.newClaudeConversation");').catch(() => {});
    /* The new tab, in front or not: another tab of a step before this one can come back to the front as it opens. */
    id = await until(async () => { const x = ((await tabs()) || []).find((y) => !known.includes(y.id)); return x ? x.id : null; }, 30000) || '';
    if (id && !((await tabs()) || []).some((y) => y.id === id && y.active)) await call('return vscode.commands.executeCommand("agentTower.chat.openConversation", arg);', id).catch(() => false);
    let f = id ? await until(() => pageOf(id), 30000) : null;
    if (!check(!!f, 'views across the first reload: a new Claude Code conversation opens in a tab', { id })) return;
    const opened = ((await tabs()) || []).find((x) => x.id === id);
    await f.fill('#input', 'Look around the folder.');
    await f.press('#input', 'Enter');
    const done = await until(async () => { const r = await f.evaluate(readViews); return r.replies >= 1 && r.status === 'idle' && r.filter ? r : null; }, 60000, 200);
    if (!check(!!done, 'views across the first reload: the first turn answers, with a subagent', done || await f.evaluate(readViews))) return;

    // V1. The list of your messages opened, the reply bookmarked, the filter on Main.
    await f.evaluate(() => { const l = [...document.querySelectorAll('#log .reply-mark')]; if (l.length) l[l.length - 1].click(); });
    await f.click('#subBtn');
    await f.click('#subMenu .sub-view[data-view="main"]');
    await f.click('#navBtn');
    const set = await until(async () => { const r = await f.evaluate(readViews); return r.outline && r.marks === 1 && r.main ? r : null; }, 10000, 150);
    if (!check(!!set, 'views across the first reload: the list of your messages opens, the reply takes a bookmark and the filter shows Main', set || await f.evaluate(readViews))) return;

    // V2. The first reload: one tab, under its title, and its one page keeps all three.
    for (const n of [1, 2]) {
      await f.evaluate(() => { window.__viewsMark = true; }).catch(() => {});
      await reload();
      await until(() => ext('return !!(api && api.test);').catch(() => false), 60000);
      /* The page VS Code restored with the tab, shown; the extension that started anew has the reopening off until the
         step turns it on, which leaves the tab in front as it is. */
      const restored = await until(async () => {
        const x = ((await tabs()) || []).find((y) => y.id === id);
        if (x && !x.active) await call('return vscode.commands.executeCommand("agentTower.chat.openConversation", arg);', id).catch(() => false);
        return pageOf(id);
      }, 90000, 500);
      if (n === 1 && restored) await ext('return api.test.retitleTabs(true);');
      /* The tab would be opened again 300 ms after it was shown, once its page is ready. */
      if (n === 1 && restored) await sleep(3000);
      f = await until(async () => {
        const x = ((await tabs()) || []).filter((y) => y.id === id);
        const g = x.length === 1 ? await pageOf(id) : null;
        return g && x[0].name !== opened.name ? g : null;
      }, 60000, 500);
      if (!check(!!f, `views across the first reload: after reload ${n} the conversation's one tab has its page, under a resource that carries its title, not ${JSON.stringify(opened.name)}`, { tabs: await tabs(), opened })) return;
      const after = await until(async () => { const r = await f.evaluate(readViews); return r.replies >= 1 && r.filter ? r : null; }, 30000, 200) || await f.evaluate(readViews);
      check(after.outline && after.marks === 1 && after.main && !after.marked,
        `views across the first reload: after reload ${n} the page still has the list of your messages open, the reply's bookmark and the filter on Main`, after);
      if (n === 1) await shot('views-first-reload-01', { features: ['views across the first reload'], part: '#workbench\\.parts\\.editor',
        expect: 'A Claude Code chat tab named after its first message, after the window reloaded: the list of your messages open at the right edge with one row, the reply under the turn with its bookmark button pressed (filled), and the subagent filter under the message box saying "Main".' });
    }
  } finally {
    await ext('return api.test.retitleTabs(false);').catch(() => {});
    await setting('agentTower.chat.claude.channels', was).catch(() => {});
    if (id) await call('await vscode.window.tabGroups.close(vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && x.input.uri.path.split("/")[1] === arg)); return true;', id).catch(() => false);
    await sleep(500);
  }
}

module.exports = { run };
