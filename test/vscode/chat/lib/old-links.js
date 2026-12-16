// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A link to a conversation under Claude Code Plus's id, vscode://xnervwang.claude-code-plus/open?source=codex&session=
 * <id>, which older replies hold, on the fake backend, for test/vscode/chat/run.js. A stand-in for Codex Plus's source
 * is registered with an open() that records what it is asked to open. A reply in one of this extension's conversations
 * holds such a link; a click on it in the log, and one on the same reply's link in the Bookmarks panel, each have the
 * stand-in open the conversation, and VS Code, which would ask to install Claude Code Plus for the address, shows no
 * dialog and no notice naming it.
 */
const EDITOR = '#workbench\\.parts\\.editor';
const CX = '0199b7c6-d5e4-7f3a-8b2c-1d0e9f8a7b62';
const HREF = `vscode://xnervwang.claude-code-plus/open?source=codex&session=${CX}`;
const OLD = 'a[href^="vscode://xnervwang.claude-code-plus/"]';

/* Registers the stand-in in the extension host and keeps its registration and what it was asked to open in
   globalThis. */
const STAND_IN = `
  const e = vscode.extensions.getExtension('xnervwang.agent-tower');
  const core = (e.isActive ? e.exports : await e.activate()).agentTower;
  const g = globalThis.__agentTowerOldLinkStandIn = { opened: [], reg: null };
  const r = core.registerSource({
    protocol: 1, id: 'codex', label: 'Codex', features: [],
    planDir: () => arg.dir, planPath: () => null, sessionForTab: () => null,
    onDidFocus: new vscode.EventEmitter().event, onDidChangeConversations: new vscode.EventEmitter().event,
    listConversations: async () => [],
    open: async (sessionId) => { g.opened.push(sessionId); return 'here'; },
  });
  g.reg = r.registration;
  return { accepted: r.accepted, code: r.code || '', reason: r.reason || '' };`;
const DISPOSE = 'const g = globalThis.__agentTowerOldLinkStandIn; if (g && g.reg) { try { g.reg.dispose(); } catch (_) {} } return true;';
const OPENED = 'const g = globalThis.__agentTowerOldLinkStandIn; return g ? g.opened : [];';

/* t: { page, call, check, shot, until, sleep, frameWith, home, closeChat } */
async function run(t) {
  const { page, call, check, shot, until, sleep, frameWith } = t;
  const inFront = () => call('const t = vscode.window.tabGroups.activeTabGroup.activeTab; return t && t.input instanceof vscode.TabInputCustom ? t.input.uri.path.split("/")[1] : "";');
  /* What VS Code showed of its own: a dialog's words, and the notices that name Claude Code Plus or its id. */
  const vscodeSays = () => page.evaluate(() => ({
    dialogs: [...document.querySelectorAll('.monaco-dialog-box')].map((d) => d.textContent.replace(/\s+/g, ' ').trim()),
    notices: [...document.querySelectorAll('.notifications-toasts .notification-list-item, .notifications-center .notification-list-item')]
      .map((n) => n.textContent.replace(/\s+/g, ' ').trim()).filter((s) => /claude.code.plus/i.test(s)),
  }));
  const quiet = (s) => !!s && !s.dialogs.length && !s.notices.length;
  /* Takes away whatever VS Code put up, so that the next part starts clean. */
  const clearUp = async () => {
    for (let i = 0; i < 3 && (await page.locator('.monaco-dialog-box').count()); i++) { await page.keyboard.press('Escape'); await sleep(300); }
    await call('return vscode.commands.executeCommand("notifications.clearAll");').catch(() => {});
  };
  /* Waits until the stand-in has been asked to open `n` conversations, then for a moment more, which a dialog or a notice
     of VS Code's would take to show; resolves to { opened, says }. */
  const afterClick = async (n) => {
    const opened = await until(async () => { const o = await call(OPENED); return o && o.length >= n ? o : null; }, 15000);
    await sleep(2500);
    return { opened: opened || await call(OPENED), says: await vscodeSays() };
  };

  const reg = await call(STAND_IN, { dir: require('path').join(t.home, 'old-link-stand-in-plans') });
  check(!!reg && reg.accepted, 'the stand-in for Codex Plus is registered', reg);
  if (!reg || !reg.accepted) { await call(DISPOSE); return; }
  let id = '';
  try {
    // K1. A conversation of this extension's, in front, and a reply holding a link under Claude Code Plus's id.
    await call('await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); await vscode.commands.executeCommand("notifications.clearAll"); return vscode.commands.executeCommand("agentTower.chat.newConversation");').catch(() => {});
    await sleep(1500);
    const f = await frameWith(page, '#input', 30000);
    id = f ? await until(async () => (await inFront()) || null, 10000) : '';
    check(!!f && !!id, 'a new conversation of this extension opens', { id });
    if (!f || !id) return;
    await f.fill('#input', `Say: The notes are in [the earlier conversation](${HREF}).`);
    await f.press('#input', 'Enter');
    const shown = await until(() => f.evaluate((sel) => {
      const a = [...document.querySelectorAll(`#log .msg.reply ${sel}`)].pop();
      return a ? { href: a.getAttribute('href'), text: a.textContent } : null;
    }, OLD), 20000);
    check(!!shown && shown.href === HREF && shown.text === 'the earlier conversation', 'the reply holds the link under Claude Code Plus\'s id as it was written', { shown });
    if (!shown) return;

    // K2. A click on it in the log.
    await f.click(`#log .msg.reply ${OLD} >> nth=-1`);
    const inLog = await afterClick(1);
    check(inLog.opened.length === 1 && inLog.opened[0] === CX && quiet(inLog.says),
      'a click on the link in the reply has Agent Tower open that conversation, and VS Code asks nothing about Claude Code Plus', inLog);
    await clearUp();
    check((await inFront()) === id, 'the conversation the link was clicked in stays in front: the stand-in opened nothing of its own', { front: await inFront(), id });

    // K3. The same reply in the Bookmarks panel, and a click on its link there.
    await f.hover('#log .msg.reply >> nth=-1').catch(() => {});
    await f.click('#log .msg.reply >> nth=-1 >> .reply-mark');
    await f.click('#headMarks');
    await f.click('.marks-row >> nth=-1');
    const inPanel = await until(() => f.evaluate((sel) => !!document.querySelector(`.marks-reprint-text ${sel}`), OLD), 10000);
    check(!!inPanel, 'the Bookmarks panel shows the reply with its link', { inPanel });
    await page.mouse.move(2, 450);
    await shot('04x-old-links', { features: ['links to conversations under Claude Code Plus\'s id'], part: EDITOR,
      expect: 'The last reply reads "The notes are in the earlier conversation." with "the earlier conversation" a link (link colour). The Bookmarks panel is open beside the conversation, listing the bookmarked reply, and under the list it shows the same reply with the same link. No dialog and no notice is in the window.' });
    if (inPanel) {
      await f.click(`.marks-reprint-text ${OLD}`);
      const fromPanel = await afterClick(2);
      check(fromPanel.opened.length === 2 && fromPanel.opened[1] === CX && quiet(fromPanel.says),
        'a click on the link in the Bookmarks panel has Agent Tower open that conversation too, and VS Code asks nothing about Claude Code Plus', fromPanel);
      await clearUp();
    }
    await f.click('#headMarks').catch(() => {});
  } finally {
    await clearUp().catch(() => {});
    if (id && t.closeChat) await t.closeChat(id).catch(() => {});
    await sleep(500);
    await call(DISPOSE).catch(() => {});
  }
}

module.exports = { run, CX, HREF };
