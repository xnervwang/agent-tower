// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The settings of the extensions Agent Tower replaces, carried over on its first start (chat/src/host/plus-settings.js),
 * for test/vscode/chat/run.js on the fake backend. A window of its own, on a home of its own, starts with OLD in its
 * user settings: OpenCode Agent Plus's useCtrlEnterToSend and foldedMessageLines, Codex Plus's foldedMessageLines, and
 * OpenCode Agent Plus's loadRestoredTabs, which Agent Tower has no setting for, and Agent Plus's own
 * sessions.archiveAfterDays. Agent Tower then has agentTower.sessions.archiveAfterDays from Agent Plus, and
 * agentTower.chat.useCtrlEnterToSend on, so that in a chat page the box's hover names Ctrl+Enter (Cmd+Enter on macOS),
 * Enter starts a new line and that key sends; foldedMessageLines comes from Codex Plus, which is looked at before
 * OpenCode Agent Plus; and the old extensions' own settings stay as they were.
 */
const EDITOR = '#workbench\\.parts\\.editor';
/* Written into the window's user settings before its first start (run.js). */
const OLD = Object.freeze({ 'opencodeAgentPlus.useCtrlEnterToSend': true, 'opencodeAgentPlus.foldedMessageLines': 9, 'codexPlus.foldedMessageLines': 4,
  'opencodeAgentPlus.loadRestoredTabs': true, 'agentPlus.sessions.archiveAfterDays': 30 });
const READ = ['agentTower.chat.useCtrlEnterToSend', 'agentTower.chat.foldedMessageLines', 'agentTower.sessions.archiveAfterDays', ...Object.keys(OLD)];

/* t: { check, shot, until, sleep, frameWith, own, settingsFile } where own() opens the window with OLD in its user
   settings and resolves { page, call, ext, close() }, and settingsFile is that window's user settings.json. */
async function run(t) {
  const { check, shot, until, sleep, frameWith } = t;
  let w = null;
  try {
    w = await t.own();
    const read = () => w.call('const c = vscode.workspace.getConfiguration(); return Object.fromEntries(arg.map((k) => { const i = c.inspect(k); return [k, i ? i.globalValue : undefined]; }));', READ);
    const got = await until(async () => { const v = await read(); return v['agentTower.chat.useCtrlEnterToSend'] !== undefined && v['agentTower.chat.foldedMessageLines'] !== undefined ? v : null; }, 30000)
      || await read();
    check(got['agentTower.chat.useCtrlEnterToSend'] === true, "on its first start Agent Tower takes OpenCode Agent Plus's useCtrlEnterToSend as its own agentTower.chat.useCtrlEnterToSend", got);
    check(got['agentTower.chat.foldedMessageLines'] === 4, 'foldedMessageLines, which Codex Plus and OpenCode Agent Plus both had, comes from Codex Plus, looked at first', got);
    check(got['agentTower.sessions.archiveAfterDays'] === 30, 'Agent Plus\'s own agentPlus.sessions.archiveAfterDays becomes agentTower.sessions.archiveAfterDays', got);
    check(Object.entries(OLD).every(([k, v]) => got[k] === v), "the old extensions' own settings stay as they were, loadRestoredTabs among them", got);
    /* The user settings.json in an editor tab of its own. */
    await w.call('const d = await vscode.workspace.openTextDocument(vscode.Uri.file(arg)); await vscode.window.showTextDocument(d, { preview: false }); return true;', t.settingsFile).catch(() => {});
    await until(() => w.page.evaluate(() => /agentTower\.chat\.useCtrlEnterToSend/.test((document.getElementById('workbench.parts.editor') || {}).innerText || '')).catch(() => false), 15000);
    /* The first start's own notices would sit over the pictures: the token mode's question comes a few seconds after the
       start, so it is waited for before they are cleared. */
    const quiet = () => w.call('await vscode.commands.executeCommand("notifications.clearAll"); return true;').catch(() => {});
    await until(() => w.page.evaluate(() => [...document.querySelectorAll('.notification-toast')].some((n) => /Some features add text/.test(n.innerText))).catch(() => false), 20000);
    await quiet();
    await w.page.mouse.move(2, 450);
    await shot('os1-carried-settings', { on: w.page, part: EDITOR, features: ['replaced extensions\' settings'],
      expect: 'An editor tab with the user settings.json of a window that started with settings of the extensions Agent Tower replaces. Among its lines: "opencodeAgentPlus.useCtrlEnterToSend": true, "opencodeAgentPlus.foldedMessageLines": 9, "codexPlus.foldedMessageLines": 4 and "opencodeAgentPlus.loadRestoredTabs": true, which may be drawn faded as settings no installed extension knows, and Agent Tower\'s own "agentTower.chat.useCtrlEnterToSend": true and "agentTower.chat.foldedMessageLines": 4. No "agentTower.chat.loadRestoredTabs" line. No error.' });
    await w.call('await vscode.commands.executeCommand("workbench.action.closeActiveEditor"); return true;').catch(() => {});

    /* A chat page: the hover names the key, Enter starts a new line, the key sends. */
    await w.call('return vscode.commands.executeCommand("agentTower.chat.newConversation");').catch(() => {});
    const f = await frameWith(w.page, '#input', 30000);
    check(!!f, 'a new conversation opens a chat page there');
    if (!f) return;
    const mac = process.platform === 'darwin';
    const hint = await until(() => f.evaluate(() => document.getElementById('input').title || null), 10000);
    check(!!hint && hint.startsWith(`${mac ? 'Cmd' : 'Ctrl'}+Enter to send, Enter for a new line`), "the message box's hover says Ctrl+Enter sends and Enter starts a new line", hint);
    await f.fill('#input', 'Say: carried');
    await f.press('#input', 'End');
    await f.press('#input', 'Enter');
    await f.type('#input', 'a second line');
    await sleep(800);
    const line = await f.evaluate(() => ({ value: document.getElementById('input').value, sent: document.querySelectorAll('#log .msg.user').length }));
    check(line.value === 'Say: carried\na second line' && line.sent === 0, 'Enter starts a new line in the box and sends nothing', line);
    await quiet();
    await shot('os2-enter-new-line', { on: w.page, part: EDITOR, features: ['replaced extensions\' settings', 'Ctrl+Enter to send'],
      expect: 'A new chat page with nothing sent yet: the message box holds two lines, "Say: carried" and under it "a second line"; no message in the log above. No error.' });
    await f.fill('#input', 'Say: carried');
    await f.press('#input', `${mac ? 'Meta' : 'Control'}+Enter`);
    const sent = await until(() => f.evaluate(() => {
      const u = [...document.querySelectorAll('#log .msg.user .bubble')].map((b) => b.textContent);
      return u.includes('Say: carried') && [...document.querySelectorAll('#log .msg.reply')].some((r) => /carried/.test(r.textContent)) ? u : null;
    }), 30000);
    check(!!sent, `${mac ? 'Cmd' : 'Ctrl'}+Enter sends the message, and the conversation answers`, sent);
  } finally {
    if (w) await w.close().catch(() => {});
    await sleep(500);
  }
}

module.exports = { run, OLD };
