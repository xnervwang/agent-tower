// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The first message of a new Codex conversation, for test/vscode/chat/run.js (step cx-firstsend), against the stand-in
 * app-server (test/fake-codex-app-server.js) as the only Codex channel. Codex's page starts the conversation's thread
 * with that message, so the window starts a conversation of its own for it; that one takes over the page the message
 * was typed on, as a Claude Code conversation's first message leaves its page where it is. Three places:
 *
 *   tab       New Codex Conversation's tab: the page the reply shows on is the one typed on (a mark set on it before the
 *             message is still there), no chat tab is opened or closed meanwhile, and the window takes that tab for
 *             the new conversation, whose second message runs there too;
 *   empty     the chat sidebar's empty view while New Conversation starts Codex: its new conversation's page, the same;
 *   sidebar   New Codex Conversation in the Sidebar while New Conversation starts another agent: the same.
 *
 * Before its first message such a page offers no Branch chat, as Codex's own new chat page has none (its fork command is
 * there only for a conversation of its own). The agent of new conversations and the channel go back as they were, the
 * tab is closed by its id (lib/own-tabs.js) however the step ends, and the sidebar releases the conversation it holds.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { ownTabsClosed, closeChatTabs } = require('./own-tabs');

const ROOT = path.join(__dirname, '..', '..', '..', '..');
const FAKE = path.join(ROOT, 'test', 'fake-codex-app-server.js');
const EDITOR = '#workbench\\.parts\\.editor';
const QUIET = 'agentTower.notifications.waiting';
const PARTS = { 'agentTower.chat.sidebar': '#workbench\\.parts\\.sidebar', 'agentTower.chat.sidebarSecondary': '#workbench\\.parts\\.auxiliarybar' };
const SCHEME = 'agenttowerchat-session';

/* The rows the slash menu lists for "/" on the page in frame `f`, by their names, and the menu closed again. */
async function slashRows(f, until) {
  await f.fill('#input', '/');
  const rows = await until(() => f.evaluate(() => {
    const m = document.getElementById('menu');
    if (!m || m.hidden) return null;
    const names = [...m.querySelectorAll('.menu-name')].map((n) => n.textContent.trim()).filter(Boolean);
    return names.length ? names : null;
  }).catch(() => null), 10000);
  await f.press('#input', 'Escape').catch(() => {});
  await f.fill('#input', '');
  return rows || [];
}

/* t: { page, call, ext, check, shot, until, sleep, frameWith } */
async function run(t) {
  const { page, call, ext, check, shot, until, sleep, frameWith } = t;
  const { setting } = require('./window').helpers(call);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cx-firstsend-'));
  const log = path.join(dir, 'fake-codex.jsonl');
  const engineWas = await call('return vscode.workspace.getConfiguration("agentTower.chat").inspect("engine").globalValue ?? null;').catch(() => null);
  const pages = () => ext('return api.test.chatPages();').catch(() => []);
  const tabConversations = () => ext('return api.test.tabConversations ? api.test.tabConversations() : null;').catch(() => null);
  /* The raw session id of each chat tab's resource, in the order the groups list them. */
  const chatTabIds = () => call(`return vscode.window.tabGroups.all.flatMap((g) => g.tabs)
    .filter((t) => t.input instanceof vscode.TabInputCustom && String(t.input.uri.scheme) === ${JSON.stringify(SCHEME)})
    .map((t) => String(t.input.uri.path).replace(/^\\/+/, '').split('/')[0]);`).catch(() => []);
  /* Starts and reads back the record of chat tabs opened and closed. */
  const recordTabs = () => call(`if (globalThis.__cxFirstTabs) globalThis.__cxFirstTabs.sub.dispose();
    const rec = { opened: [], closed: [] };
    const id = (t) => (t.input instanceof vscode.TabInputCustom && String(t.input.uri.scheme) === ${JSON.stringify(SCHEME)} ? String(t.input.uri.path) : '');
    rec.sub = vscode.window.tabGroups.onDidChangeTabs((e) => { for (const t of e.opened) if (id(t)) rec.opened.push(id(t)); for (const t of e.closed) if (id(t)) rec.closed.push(id(t)); });
    globalThis.__cxFirstTabs = rec;
    return true;`).catch(() => false);
  const tabsRecorded = () => call(`const r = globalThis.__cxFirstTabs; if (!r) return null; r.sub.dispose(); globalThis.__cxFirstTabs = null;
    return { opened: r.opened, closed: r.closed };`).catch(() => null);
  /* What the page in frame `f` shows: its conversation, status, the user's messages and the replies. */
  const reading = (f) => f.evaluate(() => ({ conversation: document.body.dataset.conversation || '', status: document.body.dataset.status || '',
    users: [...document.querySelectorAll('#log .msg.user')].map((n) => n.textContent.trim()), replies: document.querySelectorAll('#log .msg.reply').length,
    mark: window.__cxFirstMark || '' })).catch(() => null);
  /* Waits until a page that `find()` gives shows a conversation other than `from`, idle, with `words` among the
     user's messages and a reply; resolves { f, r } of it, or null. */
  const answered = (find, from, words, ms = 40000) => until(async () => {
    const f = await find();
    const r = f ? await reading(f) : null;
    return r && r.conversation && r.conversation !== from && r.status === 'idle' && r.replies > 0 && r.users.some((u) => u.includes(words)) ? { f, r } : null;
  }, ms);
  /* Puts a mark on the page in frame `f`, which a page loaded again would not have. */
  const markPage = async (f, label) => {
    const mark = `${label}-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    await f.evaluate((m) => { window.__cxFirstMark = m; }, mark);
    return mark;
  };

  await setting(QUIET, false).catch(() => {});
  try {
    await setting('agentTower.chat.codex.channels', [{ name: 'First message stand-in', program: process.execPath, args: [FAKE], env: { FAKE_CODEX_LOG: log } }]);
    await sleep(500);

    // T. New Codex Conversation's tab.
    await call('await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); await vscode.commands.executeCommand("notifications.clearAll"); await vscode.commands.executeCommand("agentTower.chat.newCodexConversation"); return true;').catch(() => {});
    const standbyId = await until(async () => {
      const id = await call(`const t = vscode.window.tabGroups.activeTabGroup.activeTab;
        return t && t.input instanceof vscode.TabInputCustom && String(t.input.uri.scheme) === ${JSON.stringify(SCHEME)} ? String(t.input.uri.path).replace(/^\\/+/, '').split('/')[0] : null;`).catch(() => null);
      return id && (await pages()).includes(id) ? id : null;
    }, 30000);
    if (check(!!standbyId, 'cx-firstsend: New Codex Conversation opens a tab whose page waits for its first message', await chatTabIds())) {
      const chat = await frameWith(page, 'body[data-agent="Codex"] #input', 30000, standbyId);
      if (check(!!chat, "cx-firstsend: the tab's Codex page loads")) {
        const rows = await slashRows(chat, until);
        check(rows.length > 0 && !rows.includes('Branch chat'), 'cx-firstsend: in a tab, a Codex page that waits for its first message offers no Branch chat, as Codex\'s new chat page has none', rows);
        const tabsBefore = await chatTabIds();
        const mark = await markPage(chat, 'tab');
        await recordTabs();
        const words = 'First message in a tab';
        await chat.fill('#input', words);
        await chat.press('#input', 'Enter');
        const got = await answered(() => frameWith(page, 'body[data-agent="Codex"] #input', 3000), standbyId, words);
        const tabs = await tabsRecorded();
        if (check(!!got, 'cx-firstsend: in a tab, the conversation the first message starts answers it on the page in front', got && got.r)) {
          const newId = got.r.conversation;
          check(got.r.mark === mark, 'cx-firstsend: in a tab, that conversation takes over the page the message was typed on, which is not loaded again', { mark, found: got.r.mark });
          check(!!tabs && tabs.opened.length === 0 && tabs.closed.length === 0, 'cx-firstsend: in a tab, no chat tab is opened or closed for it', tabs);
          const tabsAfter = await chatTabIds();
          check(tabsAfter.length === tabsBefore.length, 'cx-firstsend: in a tab, the window has as many chat tabs as before the message', { tabsBefore, tabsAfter });
          const ids = await tabConversations();
          check(Array.isArray(ids) && ids.includes(newId) && !ids.includes(standbyId), 'cx-firstsend: in a tab, the window takes that tab for the new conversation, not for the one that waited', { ids, newId, standbyId });
          const shown = await pages();
          check(shown.includes(newId) && !shown.includes(standbyId), 'cx-firstsend: in a tab, the chat pages of the window show the new conversation and no longer the one that waited', shown);
          const again = 'Second message in a tab';
          await got.f.fill('#input', again);
          await got.f.press('#input', 'Enter');
          const second = await until(async () => {
            const r = await reading(got.f);
            return r && r.conversation === newId && r.status === 'idle' && r.users.some((u) => u.includes(again)) && r.replies > 1 ? r : null;
          }, 40000);
          check(!!second && second.mark === mark, 'cx-firstsend: in a tab, the second message runs on the same page, in the new conversation', second);
          await page.mouse.move(2, 450);
          await shot('cx-firstsend-1-tab', { features: ['codex first message in place'], part: EDITOR,
            expect: 'A Codex conversation tab after two messages: the user\'s "First message in a tab" with the stand-in\'s reply under it (thinking, a command, a changed file and its text), then "Second message in a tab" and its reply; the message box at the bottom, empty and ready. The tab is titled with the name the stand-in gives the thread; beside it is only the OpenCode tab of the step before, no second Codex tab.' });
        }
      }
      /* The tab keeps the id it opened with after the conversation started by the first message takes over its page. */
      await closeChatTabs(call, [standbyId]);
    }

    // E. The sidebar's empty view while New Conversation starts Codex.
    const where = await ext('return api.test.sidebar();').catch(() => null);
    const part = where && PARTS[where.viewId];
    if (check(!!part, 'cx-firstsend: the window\'s chat pages have a sidebar view', where)) {
      /* The frame of the view's own page that has `selector`: the one whose webview lies over the view's part. */
      const inView = (selector, ms) => until(async () => {
        const area = await page.locator(part).first().boundingBox().catch(() => null);
        if (!area) return null;
        for (const fr of page.frames()) {
          try {
            if (!(await fr.$(selector))) continue;
            let top = fr;
            while (top.parentFrame() && top.parentFrame().parentFrame()) top = top.parentFrame();
            const el = top.parentFrame() ? await top.frameElement() : null;
            const b = el && (await el.isVisible()) ? await el.boundingBox() : null;
            if (b && b.x + b.width / 2 >= area.x && b.x + b.width / 2 <= area.x + area.width && b.y + b.height / 2 >= area.y && b.y + b.height / 2 <= area.y + area.height) return fr;
          } catch (_) { /* detached */ }
        }
        return null;
      }, ms);
      const sidebarOnce = async (label, open, words) => {
        const waiting = await until(async () => {
          const s = await ext('return api.test.sidebar();').catch(() => null);
          const id = s && (s.standby || s.current);
          return id && (await pages()).includes(id) ? id : null;
        }, 30000);
        if (!check(!!waiting, `cx-firstsend: ${label}, the sidebar shows a Codex page that waits for its first message`, await ext('return api.test.sidebar();').catch(() => null))) return;
        const f = await inView(`body[data-agent="Codex"][data-conversation=${JSON.stringify(waiting)}] #input`, 30000);
        if (!check(!!f, `cx-firstsend: ${label}, that page loads in the sidebar`)) return;
        const rows = await slashRows(f, until);
        check(rows.length > 0 && !rows.includes('Branch chat'), `cx-firstsend: ${label}, the page that waits for its first message offers no Branch chat`, rows);
        const mark = await markPage(f, label);
        await f.fill('#input', words);
        await f.press('#input', 'Enter');
        const got = await answered(() => inView('body[data-agent="Codex"] #input', 3000), waiting, words);
        if (!check(!!got, `cx-firstsend: ${label}, the conversation the first message starts answers it in the sidebar`, got && got.r)) return;
        check(got.r.mark === mark, `cx-firstsend: ${label}, that conversation takes over the sidebar's page, which is not loaded again`, { mark, found: got.r.mark });
        const s = await ext('return api.test.sidebar();').catch(() => null);
        check(!!s && s.current === got.r.conversation && !s.standby, `cx-firstsend: ${label}, the sidebar holds the new conversation`, s);
        return got;
      };
      await ext('return api.test.sidebar().current ? vscode.commands.executeCommand("agentTower.chat.closeSidebarConversation") : true;').catch(() => {});
      await setting('agentTower.chat.engine', 'codex');
      await sleep(800);
      await call('return vscode.commands.executeCommand(arg + ".focus");', where.viewId).catch(() => {});
      const e = await sidebarOnce('in the sidebar\'s empty view', null, 'First message in the empty view');
      if (e) {
        await shot('cx-firstsend-2-empty-view', { features: ['codex first message in place'], part,
          expect: 'The chat sidebar holding a Codex conversation: the user\'s "First message in the empty view" and the stand-in\'s reply under it (thinking, a command, a changed file and its text), and the message box at the bottom.' });
      }
      await call('return vscode.commands.executeCommand("agentTower.chat.closeSidebarConversation");').catch(() => {});
      await setting('agentTower.chat.engine', engineWas === null ? undefined : engineWas);
      await sleep(800);

      // S. New Codex Conversation in the Sidebar while New Conversation starts another agent.
      await call('return vscode.commands.executeCommand("agentTower.chat.newCodexConversationInSidebar");').catch(() => {});
      await sidebarOnce('from New Codex Conversation in the Sidebar', null, 'First message from the sidebar command');
      await call('return vscode.commands.executeCommand("agentTower.chat.closeSidebarConversation");').catch(() => {});
    }
  } finally {
    await tabsRecorded();
    await setting('agentTower.chat.engine', engineWas === null ? undefined : engineWas).catch(() => {});
    await setting('agentTower.chat.codex.channels', undefined).catch(() => {});
    await setting(QUIET, undefined).catch(() => {});
    await call('await vscode.commands.executeCommand("workbench.action.closeAuxiliaryBar"); return true;').catch(() => {});
  }
}

module.exports = { run: ownTabsClosed(run) };
