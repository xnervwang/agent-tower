// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Agent Tower's Next Conversation and Previous Conversation with a conversation in the chat page in the side bar
 * (chat/src/host/chat-sidebar.js), on the fake backend. From a chat tab, Next lands on the sidebar's conversation and the
 * next Next goes on to the row after it, though the tab is still VS Code's active tab: the step starts from the chat page
 * brought forward last, as the Claude Code panel's Next Session does. A click into a chat tab's page puts the step back
 * on that tab. With the sidebar emptied while New Conversation starts Claude Code, the empty view's new conversation has
 * no row in either list until its first message (chat/src/host/engine-source.js sidebarStandby), so Next from a tab goes
 * on to the row after it, and with the view's page focused the step starts from the active tab's conversation.
 * The secondary side bar is left shown or closed as the step found it (lib/editor-room.js), and Claude Code's channel
 * is the stand-in claude program while the step runs (lib/claude-program.js): with no Claude Code program found, the
 * New bar moves to an agent whose program is found, and the emptied side bar shows that agent's page, with no new
 * conversation of Claude Code's.
 */
const SCHEME = 'agenttowerchat-session:';
const PARTS = { 'agentTower.chat.sidebar': '#workbench\\.parts\\.sidebar', 'agentTower.chat.sidebarSecondary': '#workbench\\.parts\\.auxiliarybar' };
const LIST = '#workbench\\.parts\\.sidebar';
const { NEW_IN_SIDEBAR } = require('./window');
const { settle } = require('./trust-ahead');
const { sideLeftAsFound } = require('./editor-room');
const { withClaudeProgram } = require('./claude-program');

/* t: { page, call, ext, check, shot, until, sleep, chatUris, folder } */
async function run(t) {
  const { page, call, ext, check, shot, until, sleep, chatUris, folder } = t;
  const exec = (command, arg) => call('return vscode.commands.executeCommand(arg[0], arg[1]);', [command, arg]);
  const state = () => ext('return api.test.sidebar();');
  const snapshot = (id) => ext('return api.test.snapshot(arg);', id);
  const where = await state();
  const part = where && PARTS[where.viewId];
  check(!!part, 'the chat pages have a sidebar view', where);
  if (!part) return;
  const activeId = () => call('const t = vscode.window.tabGroups.activeTabGroup.activeTab; return t && t.input instanceof vscode.TabInputCustom ? t.input.uri.path.split("/")[1] : "";');
  /* The frame with `selector` whose webview lies over `area` of the window. */
  const pageIn = (area, selector, ms = 20000) => until(async () => {
    const box = await page.locator(area).first().boundingBox().catch(() => null);
    if (!box) return null;
    for (const fr of page.frames()) {
      try {
        if (!(await fr.$(selector))) continue;
        let top = fr;
        while (top.parentFrame() && top.parentFrame().parentFrame()) top = top.parentFrame();
        const el = top.parentFrame() ? await top.frameElement() : null;
        const b = el && (await el.isVisible()) ? await el.boundingBox() : null;
        if (b && b.width > 50 && b.x + b.width / 2 >= box.x && b.x + b.width / 2 <= box.x + box.width
          && b.y + b.height / 2 >= box.y && b.y + b.height / 2 <= box.y + box.height) return fr;
      } catch (_) { /* detached */ }
    }
    return null;
  }, ms);
  /* The page of conversation `id`, in a tab or in the sidebar. The editor area can hold groups an earlier step left, with
     chat pages of their own, so a tab's page is found by its conversation. */
  const pageOf = (id, ms = 20000) => until(async () => {
    for (const fr of page.frames()) {
      if (await fr.evaluate((x) => !!document.body && document.body.dataset.conversation === x && !!document.getElementById('input'), id).catch(() => false)) return fr;
    }
    return null;
  }, ms);
  /* Agent Tower's session list, shown once in the primary side bar, and the id of its row in front. */
  let list = null;
  const showList = async () => {
    await exec('workbench.view.extension.agentTowerSessions').catch(() => {});
    list = await until(async () => {
      for (const f of page.frames()) { try { if (await f.evaluate(() => !!document.querySelector('.sl-root .sl-new'))) return f; } catch (_) { /* not it */ } }
      return null;
    }, 30000);
    return list;
  };
  const current = () => (list ? list.evaluate(() => {
    const r = document.querySelector('.sl-section:not([data-key="closed"]) .sl-row.sl-current');
    try { return r ? JSON.parse(r.dataset.key)[1] : ''; } catch (_) { return ''; }
  }).catch(() => '') : '');
  const listed = () => (list ? list.evaluate(() => [...document.querySelectorAll('.sl-section:not([data-key="closed"]):not([data-key="archived"]) .sl-row')]
    .map((r) => { try { return JSON.parse(r.dataset.key)[1]; } catch (_) { return ''; } })).catch(() => []) : []);
  /* A conversation with one message and its reply: in a tab, or in the sidebar. */
  const made = async (inSidebar) => {
    const before = inSidebar ? (((await state()) || {}).current || '') : await activeId();
    await (inSidebar ? call(NEW_IN_SIDEBAR) : exec('agentTower.chat.newOpenCodeConversation')).catch(() => {});
    const id = await until(async () => { const now = inSidebar ? (((await state()) || {}).current || '') : await activeId(); return now && now !== before ? now : null; }, 30000);
    if (!id) return '';
    await ext('return api.test.send(arg[0], arg[1]);', [id, `Reply with only the word ${inSidebar ? 'side' : 'tab'}.`]);
    await until(async () => { const s = await snapshot(id); return !!s && s.activity === 'stopped' && !!s.lastReplyAt; }, 30000);
    return id;
  };
  const step = async (dir) => { await exec(dir > 0 ? 'agentTower.nextConversation' : 'agentTower.previousConversation').catch(() => {}); await sleep(1500); };
  const now = async () => ({ list: await current(), tab: await activeId(), sidebar: ((await state()) || {}).current || '' });

  // N1. Three conversations: T0 in a tab, then S in the sidebar, then T in a tab, which the list shows newest first.
  await call('await vscode.commands.executeCommand("workbench.action.closeAllEditors"); await vscode.commands.executeCommand("agentTower.chat.closeSidebarConversation"); return true;').catch(() => {});
  const T0 = await made(false);
  const S = await made(true);
  const T = await made(false);
  check(!!T0 && !!S && !!T, 'two conversations in tabs and one in the sidebar, each with a reply', { T0, S, T });
  if (!T0 || !S || !T) return;
  if (!(await showList())) { check(false, "Agent Tower's session list opens"); return; }
  const order = await until(async () => { const ids = await listed(); const at = [T, S, T0].map((x) => ids.indexOf(x)); return at.every((x) => x >= 0) && at[0] + 1 === at[1] && at[1] + 1 === at[2] ? ids : null; }, 20000);
  check(!!order, 'the list has them in a row, the newest first: T, the sidebar\'s S, T0', await listed());
  if (!order) return;

  // N2. From T's tab, Next brings the sidebar forward with S; the next Next goes on to T0 though T's tab stays the active tab.
  await exec('agentTower.chat.openConversation', T).catch(() => {});
  check(!!await until(async () => ((await current()) === T) || null, 10000), 'with T\'s tab in front the list has T in front', await now());
  await step(1);
  const atS = await until(async () => { const n = await now(); return n.list === S && n.sidebar === S ? n : null; }, 10000);
  check(!!atS, 'Next from T shows S in the sidebar and puts it in front in the list', await now());
  await shot('next-01-sidebar', { features: ['next conversation'], part: part,
    expect: 'The side bar holds the chat page of the conversation whose message is "Reply with only the word side." and its reply "side"; Next Conversation brought it there from the tab to the left.' });
  await step(1);
  const atT0 = await until(async () => { const n = await now(); return n.list === T0 && n.tab === T0 ? n : null; }, 10000);
  check(!!atT0, 'the next Next goes on past S to T0\'s tab, rather than coming back to S', await now());
  await shot('next-02-past-sidebar', { features: ['next conversation'], part: LIST,
    expect: 'Agent Tower\'s session list in the primary side bar, with the conversation of the active chat tab marked as the one in front (its row highlighted); the conversation in the chat sidebar on the right is not the highlighted row.' });

  // N3. Previous goes back to S in the sidebar; a click into T0's page puts the step back on T0.
  await step(-1);
  check(!!await until(async () => ((await current()) === S) || null, 10000), 'Previous from T0 goes back to S in the sidebar', await now());
  const tabPage = await pageOf(T0);
  if (tabPage) await tabPage.click('#log').catch(() => tabPage.click('#input').catch(() => {}));
  check(!!tabPage && !!await until(async () => ((await current()) === T0) || null, 10000), 'a click into T0\'s page puts it in front again', await now());

  // N4. The sidebar emptied while New Conversation starts Claude Code: the empty view's new conversation has no message,
  // and neither list has it until it has one.
  const setEngine = (v) => call('await vscode.workspace.getConfiguration("agentTower.chat").update("engine", arg, vscode.ConfigurationTarget.Global); return true;', v);
  await setEngine('claude');
  await exec('agentTower.chat.closeSidebarConversation').catch(() => {});
  const N = await until(async () => ((await state()) || {}).standby || null, 20000);
  if (check(!!N, 'with Claude Code for new conversations, the emptied side bar holds a new conversation of Claude Code\'s', await state())) {
    /* The empty view's page asks about the folder once it is up, in VS Code's modal box, which takes every click in the
       window while it is up: Cancel, so that nothing starts. */
    const standbyPage = await pageIn(part, 'body[data-agent="Claude Code"] #input', 30000);
    const trust = standbyPage ? await settle(t, standbyPage, folder) : '';
    check(trust !== '' && trust !== 'box still up', "Claude Code's question about the folder of the sidebar's new conversation is settled", trust);
    const U = await made(false);
    const rows = U ? await until(async () => { const ids = await listed(); return ids.indexOf(U) >= 0 && ids.indexOf(T) === ids.indexOf(U) + 1 ? ids : null; }, 20000) : null;
    check(!!rows && !rows.includes(N), 'a new tab U, then T, newest first, with no row for the sidebar\'s new conversation N, which has had no message',
      { U, N, T, rows: rows || await listed() });
    if (rows) {
      await exec('agentTower.chat.openConversation', U).catch(() => {});
      check(!!await until(async () => ((await current()) === U) || null, 10000), 'with U\'s tab in front the list has U in front', await now());
      await step(1);
      check(!!await until(async () => { const n = await now(); return n.list === T && n.tab === T ? n : null; }, 10000),
        'Next from U goes on to T, the sidebar\'s new conversation having no row between them', await now());
      await shot('next-03-past-new', { features: ['next conversation'], part: LIST,
        expect: 'Agent Tower\'s session list with the row of the active chat tab marked as the one in front, and no "New conversation" row: the conversation the chat sidebar\'s empty page holds has had no message and is not listed.' });
      const sidePage = await pageIn(part, '#input');
      /* A Claude Code page with no sign-in shows its sign-in page over the whole page once the host has read the
         account, which may be before or after this click, and the page under it takes no clicks then. The click goes to
         the page's top left corner, where neither has a control. */
      if (sidePage) await sidePage.click('body', { position: { x: 4, y: 4 } }).catch(() => {});
      await sleep(1500);
      check(!!sidePage && !!await until(async () => ((await current()) === T) || null, 10000),
        'a click into the sidebar\'s page leaves T, the active tab, in front in the list, which has no row for the view\'s conversation', await now());
      await step(-1);
      check(!!await until(async () => { const n = await now(); return n.list === U && n.tab === U ? n : null; }, 10000),
        'and Previous from there is U, the row before T', await now());
    }
  }
  await setEngine('opencode');
  await call('await vscode.commands.executeCommand("workbench.action.closeAllEditors"); return true;').catch(() => {});
  check(!(await chatUris()).some((u) => u.startsWith(`${SCHEME}/${T}`)), 'its tabs close again at the end', await chatUris());
}

module.exports = { run: sideLeftAsFound((t) => withClaudeProgram(t, () => run(t))) };
