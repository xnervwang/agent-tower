// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Codex conversation opened again with no message sent, for test/vscode/chat/run.js, against the stand-in app-server
 * (test/fake-codex-app-server.js) as the first Codex channel: its last activity as the window has it open, which the
 * session list's row takes when it is later than the engine's (chat/src/host/engine-source.js toSession) and shows as its
 * time and its hover's Last active, stays that of its last message as Codex records it (the thread's updatedAt,
 * 1797000100 s), not the moment it was opened. Then its reply is bookmarked, its tab closed and the conversation opened
 * again: the reply still shows its bookmark, and it is there once, the conversation keeping one bookmark
 * (chat/src/host/bookmark-store.js), as on the other agents' pages (lib/opencode-memory.js, lib/focus-per-conversation.js).
 * The bookmark is taken off again, the channel setting goes back as it was, and the tab closes.
 */
const path = require('path');

const ROOT = path.join(__dirname, '..', '..', '..', '..');
const FAKE = path.join(ROOT, 'test', 'fake-codex-app-server.js');
const THREAD = '01a2c0de-0000-7000-8000-0000000000e1';
const CHANNEL = 'Codex stand-in';
const LAST = 1797000100 * 1000;
const EDITOR = '#workbench\\.parts\\.editor';

/* t: { page, call, ext, check, shot, until, frameWith } */
async function run(t) {
  const { page, call, ext, check, shot, until, frameWith } = t;
  const { setting } = require('./window').helpers(call);
  const was = await call('const i = vscode.workspace.getConfiguration("agentTower.chat.codex").inspect("channels"); return i && i.globalValue !== undefined ? i.globalValue : null;');
  try {
    await setting('agentTower.chat.codex.channels', [{ name: CHANNEL, program: process.execPath, args: [FAKE], env: {} }]);
    await call('await vscode.commands.executeCommand("notifications.clearAll"); await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return vscode.commands.executeCommand("agentTower.chat.openConversation", arg);', THREAD).catch(() => {});
    const chat = await frameWith(page, '#input', 30000, THREAD);
    if (!check(!!chat, 'a Codex conversation opened again from its id opens in a chat tab')) return;
    const here = await until(async () => {
      const list = (await ext('return api.test.conversations();').catch(() => [])) || [];
      return list.find((c) => c && c.sessionId === THREAD) || null;
    }, 30000);
    check(!!here && here.lastActiveAt === LAST, "the open conversation's last activity is that of its last message, not the moment it was opened",
      here && { lastActiveAt: here.lastActiveAt, want: LAST });
    await page.mouse.move(2, 450);
    await shot('cxrt1-reopened', { features: ['codex reopened time'], part: EDITOR,
      expect: 'A Codex conversation tab titled "Fix the parser" with "Earlier question" and "Earlier answer" in its log, and under them a "Working folder changed" line saying the stand-in\'s folder /w is no longer there; nothing sent since, and its message box is empty and ready for a message.' });

    /* Its reply bookmarked, the tab closed and the conversation opened again. */
    const marks = (f) => f.evaluate(() => { const l = [...document.querySelectorAll('#log .reply-mark')]; return { all: l.length, pressed: l.filter((b) => b.getAttribute('aria-pressed') === 'true').length }; }).catch(() => null);
    const kept = () => ext('return api.test.keptBookmarks(arg);', THREAD).catch(() => null);
    const markable = await until(async () => { const m = await marks(chat); return m && m.all > 0 ? m : null; }, 15000);
    if (!check(!!markable, "the Codex conversation's reply has its Bookmark button", markable)) return;
    await chat.evaluate(() => { const l = [...document.querySelectorAll('#log .reply-mark')]; l[l.length - 1].click(); });
    const set = await until(async () => { const m = await marks(chat); const k = await kept(); return m && m.pressed === 1 && Array.isArray(k) && k.length === 1 ? { m, k } : null; }, 10000);
    check(!!set, 'a click on it bookmarks the reply, and the conversation keeps the bookmark', set || { marks: await marks(chat), kept: await kept() });
    const tabsOf = () => call('return vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && x.input.uri.path.includes(arg)).length;', THREAD).catch(() => -1);
    await call('const tabs = vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && x.input.uri.path.includes(arg)); await vscode.window.tabGroups.close(tabs); return tabs.length;', THREAD).catch(() => {});
    const closed = await until(async () => ((await tabsOf()) === 0 ? true : null), 10000);
    await call('return vscode.commands.executeCommand("agentTower.chat.openConversation", arg);', THREAD).catch(() => {});
    const again = closed ? await frameWith(page, '#input', 30000, THREAD) : null;
    if (!check(!!again, 'the Codex conversation opens again in a chat tab after its tab was closed')) return;
    const shown = await until(async () => { const m = await marks(again); return m && m.all > 0 && m.pressed > 0 ? m : null; }, 15000) || await marks(again);
    const keptAgain = await kept();
    check(!!shown && shown.pressed === 1 && Array.isArray(keptAgain) && keptAgain.length === 1,
      "opened again, the Codex reply still has its bookmark, once: one reply shows it and the conversation keeps one", { shown, kept: keptAgain });
    await page.mouse.move(2, 450);
    await shot('cxrt2-bookmark-reopened', { features: ['codex bookmark reopened'], part: EDITOR,
      expect: 'The same Codex conversation opened again after its tab was closed: "Earlier question" and "Earlier answer" in its log, and under the answer its small Copy, Bookmark and More buttons, the Bookmark one shown pressed: drawn in the accent colour on a lit square, while Copy and More stay grey. Not: the Bookmark button grey like the others.' });
    await again.evaluate(() => { const l = [...document.querySelectorAll('#log .reply-mark')].filter((b) => b.getAttribute('aria-pressed') === 'true'); for (const b of l) b.click(); }).catch(() => {});
    await until(async () => { const k = await kept(); return Array.isArray(k) && k.length === 0 ? true : null; }, 5000);
  } finally {
    await call('const id = arg; const tabs = vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && x.input.uri.path.includes(id)); if (tabs.length) await vscode.window.tabGroups.close(tabs); return tabs.length;',
      THREAD).catch(() => {});
    await setting('agentTower.chat.codex.channels', was).catch(() => {});
  }
}

module.exports = { run, THREAD, LAST };
