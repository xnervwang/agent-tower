// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Moving the conversations of Claude Code's panel to Agent Tower (chat/src/host/official-tabs.js), for
 * test/vscode/chat/run.js on the fake backend, in a window of its own on a home of its own that first starts with a
 * stand-in of Claude Code Plus, one of the extensions Agent Tower replaces, installed beside Agent Tower. A stand-in of
 * a Claude Code panel tab is a webview tab with the view type of Claude Code's panel, its conversation a process of the
 * extension host that a session record of Claude Code's names as the panel's, as the panel's own claude would be.
 *
 * The first start, with no such tab, takes the question as asked and notes the replaced extension. The command Move
 * Conversations from Claude Code's Panel and Codex's Page then asks about the stand-in tab all the same. With the
 * stand-in extension uninstalled, the start after the reload asks once more, and the start after that does not.
 * Answered Move to Agent Tower, the move closes the tab and waits for its process, which the stand-in's does not end;
 * the window reloaded then, as a user does who follows the notice to reload after an uninstall, the next start opens
 * the conversation in Agent Tower's chat page. A process of the test's own, recorded as the panel's, has the
 * conversation open across the reload, so the page shows the conversation's history under the banner of one open in
 * another VS Code window, and once that process has ended the tab opens the conversation by itself. The stand-in's conversation has a transcript made up for the test, as one a
 * message was sent in has. A stand-in tab in the second editor group whose conversation has none, as a Claude Code
 * tab with no message sent, is moved too: the question says it has no message yet, and a new Claude Code conversation
 * opens in that group, its chat page and not one that says the conversation could not be opened; Claude Code's channel
 * is the stand-in claude program for that move (lib/claude-program.js). With no such tab the command says there is
 * nothing to move, in a notification shown whole, with an OK button.
 */
const childProcess = require('child_process');
const { withClaudeProgram } = require('./claude-program');

const OLD_ID = 'xnervwang.claude-code-plus';
const MOVE = 'agentTower.chat.moveOfficialTabs';
/* The stand-in tab's conversation, an id made up for the test. */
const SESSION = '5f0c2a71-3d4e-4b6f-8a19-c7d2e4f60b38';
const TITLE = 'Stand-in Claude Code tab';
/* The conversation of a stand-in tab with no message sent, which has no transcript, and that tab's title, as Claude
   Code's panel names a new tab. */
const EMPTY = '9b3e6d24-7a1c-4f58-b2e0-5d8c1f7a4e93';
const EMPTY_TITLE = 'Claude Code';
const QUESTION = 'Open these conversations in Agent Tower?';
const NONE = 'There is nothing to move: no conversation is open in Claude Code\'s panel or Codex\'s page in this window.';
/* The banner of a chat tab whose Claude Code conversation the panel of another window has open
   (chat/src/host/chat-editor.js heldText), with the folder of that window's process or without it. */
const HELD_BANNER = /Open in another VS Code window(?: in [^\n]+)?\. This tab opens it here once it is closed there\./;

/* The Agent Tower chat tab of conversation `arg` in the window, as the extension host sees its tabs. */
const CHAT_TAB = 'return vscode.window.tabGroups.all.flatMap((g) => g.tabs).some((x) => x.input instanceof vscode.TabInputCustom && x.input.viewType === "agentTower.chat.chat" && x.input.uri.path.split("/")[1] === arg);';
/* Closes it. */
const CLOSE_CHAT_TAB = 'await vscode.window.tabGroups.close(vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && x.input.viewType === "agentTower.chat.chat" && x.input.uri.path.split("/")[1] === arg)); return true;';
/* The Agent Tower chat tabs of the window: [{ id, column }], each with its group's place. */
const CHAT_TABS = 'return vscode.window.tabGroups.all.flatMap((g) => g.tabs.filter((x) => x.input instanceof vscode.TabInputCustom && x.input.viewType === "agentTower.chat.chat").map((x) => ({ id: x.input.uri.path.split("/")[1], column: g.viewColumn })));';
/* A second editor group, made beside the first. */
const SECOND_GROUP = 'if (vscode.window.tabGroups.all.length < 2) await vscode.commands.executeCommand("workbench.action.newGroupRight"); return vscode.window.tabGroups.all.length;';
/* The workspace's folder trusted for Claude Code, as Claude Code records it, so that the page of a Claude Code
   conversation opened here asks nothing about it. */
const TRUST = `const e = vscode.extensions.getExtension("xnervwang.agent-tower");
  const folder = (vscode.workspace.workspaceFolders || [])[0];
  return !!folder && require(require("path").join(e.extensionPath, "src", "engines", "claude", "trust.js")).trustFolder(folder.uri.fsPath).trusted;`;
/* The group of the stand-in Claude Code panel tab titled `arg`, 0 with none. Agent Tower's tab of a new Claude Code
   conversation has the same title, so only a tab of the panel's view type counts. */
const GROUP_OF = 'const g = vscode.window.tabGroups.all.find((x) => x.tabs.some((t) => t.label === arg && t.input instanceof vscode.TabInputWebview && /claudeVSCodePanel$/.test(String(t.input.viewType || "")))); return g ? g.viewColumn : 0;';
/* Removes the session record a stand-in process left behind after a reload. */
const DROP_RECORD = `const fs = require('fs'), os = require('os'), path = require('path');
  fs.rmSync(path.join(process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude'), 'sessions', arg + '.json'), { force: true }); return true;`;
/* In the window: the notification that holds `text`, how it is drawn. */
function toastOf(text) {
  const t = [...document.querySelectorAll('.notification-toast')].find((e) => e.textContent.includes(text));
  if (!t) return null;
  const msg = t.querySelector('.notification-list-item-message');
  return { text: msg ? msg.textContent : '', whole: !!msg && msg.scrollWidth <= msg.clientWidth + 1, expanded: !!t.querySelector('.notification-list-item.expanded'),
    buttons: [...t.querySelectorAll('.notification-list-item-buttons-container .monaco-button')].map((b) => b.textContent.trim()) };
}

/* Runs the command without waiting for its question to be answered. */
const RUN_MOVE = 'setTimeout(() => vscode.commands.executeCommand("agentTower.chat.moveOfficialTabs"), 100); return true;';
/* Run in the extension host: the stand-in tab, in group `arg.column` (the first by default), and the process its session
   record names, which runs in the workspace's folder as the panel's claude does; with `arg.record`, a transcript of a
   message and its reply for its conversation, as Claude Code writes one once a message is sent, in the project folder
   of the workspace's folder. Resolves the process id. */
const STAND_UP = `
  const cp = require('child_process'), fs = require('fs'), os = require('os'), path = require('path');
  const child = cp.spawn(process.execPath, ['-e', 'setTimeout(() => {}, 900000)'], { stdio: 'ignore', env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' }, windowsHide: true });
  const home = process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude');
  const dir = path.join(home, 'sessions');
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, child.pid + '.json');
  const cwd = (vscode.workspace.workspaceFolders || [])[0] ? vscode.workspace.workspaceFolders[0].uri.fsPath : os.homedir();
  fs.writeFileSync(file, JSON.stringify({ pid: child.pid, sessionId: arg.session, entrypoint: 'claude-vscode', status: 'idle', cwd }));
  if (arg.record) {
    const project = path.join(home, 'projects', cwd.replace(/[^a-zA-Z0-9]/g, '-'));
    fs.mkdirSync(project, { recursive: true });
    const at = Date.now() - 60000, u = arg.session.slice(0, 8) + '-1111-4111-8111-000000000001', a = arg.session.slice(0, 8) + '-1111-4111-8111-000000000002';
    const line = (o) => JSON.stringify(o) + '\\n';
    fs.writeFileSync(path.join(project, arg.session + '.jsonl'),
      line({ parentUuid: null, isSidechain: false, cwd, sessionId: arg.session, version: '2.1.346', type: 'user', message: { role: 'user', content: arg.title }, uuid: u,
        timestamp: new Date(at).toISOString(), entrypoint: 'claude-vscode', origin: { kind: 'human' } })
      + line({ parentUuid: u, isSidechain: false, cwd, sessionId: arg.session, version: '2.1.346', type: 'assistant',
        message: { role: 'assistant', model: 'claude-fake-1', content: [{ type: 'text', text: 'Done.' }], stop_reason: 'end_turn' }, uuid: a,
        timestamp: new Date(at + 1000).toISOString(), entrypoint: 'claude-vscode' }));
  }
  const panel = vscode.window.createWebviewPanel('claudeVSCodePanel', arg.title, arg.column || vscode.ViewColumn.One, {});
  panel.webview.html = '<!DOCTYPE html><html><body><p>Stand-in of a Claude Code panel tab</p></body></html>';
  globalThis.__officialMoveStandIn = { child, file, panel };
  return child.pid;`;
/* Run in the extension host: a session record of Claude Code's panel that names process `arg.pid`, which the test
   started, as having conversation `arg.session` open in the workspace's folder. */
const HOLD = `
  const fs = require('fs'), os = require('os'), path = require('path');
  const dir = path.join(process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude'), 'sessions');
  fs.mkdirSync(dir, { recursive: true });
  const cwd = (vscode.workspace.workspaceFolders || [])[0] ? vscode.workspace.workspaceFolders[0].uri.fsPath : os.homedir();
  fs.writeFileSync(path.join(dir, arg.pid + '.json'), JSON.stringify({ pid: arg.pid, sessionId: arg.session, entrypoint: 'claude-vscode', status: 'idle', cwd }));
  return true;`;
/* Run in the extension host: the stand-in tab closed, its process ended and its record removed. */
const STAND_DOWN = `
  const s = globalThis.__officialMoveStandIn;
  if (!s) return false;
  try { s.panel.dispose(); } catch (_) { /* closed */ }
  try { s.child.kill(); } catch (_) { /* ended */ }
  try { require('fs').rmSync(s.file, { force: true }); } catch (_) { /* gone */ }
  globalThis.__officialMoveStandIn = null;
  return true;`;

/* t: { check, shot, until, sleep, window } where window is the window of its own: { page, call, callNext, reload, ext }. */
async function run(t) {
  const { check, shot, until, sleep } = t;
  const w = t.window;
  const page = () => w.page;
  const stateOf = () => w.ext('return api.test.officialTabsState();').catch(() => null);
  const dialog = () => page().evaluate(() => { const b = [...document.querySelectorAll('.monaco-dialog-box')].find((e) => e.offsetParent); return b ? b.innerText : ''; }).catch(() => '');
  const asked = (ms) => until(async () => { const d = await dialog(); return d.includes('Open these conversations in Agent Tower?') ? d : null; }, ms, 250);
  /* Escape answers the question as Cancel does. */
  const dismiss = async () => {
    await page().keyboard.press('Escape');
    return until(async () => ((await dialog()) ? null : true), 10000, 250);
  };
  const quiet = () => w.call('await vscode.commands.executeCommand("notifications.clearAll"); return true;').catch(() => {});
  /* The words of the chat page of conversation `id`, '' while no frame shows it. */
  const chatText = async (id) => {
    for (const f of page().frames()) {
      try {
        const t = await f.evaluate((sid) => { const b = document.body; return b && b.getAttribute('data-conversation') === sid ? b.innerText : null; }, id);
        if (typeof t === 'string') return t;
      } catch (_) { /* detached */ }
    }
    return '';
  };
  const towerUp = () => until(() => w.ext('return !!(api && api.test && api.test.officialTabsState);').catch(() => false), 90000);
  const expectAsk = 'The dialog\'s detail reads "1 tab in Claude Code\'s panel holds a conversation that Agent Tower cannot continue while it is open there. '
    + 'Close it there and open the same conversation in Agent Tower\'s chat page?"';

  /* The workspace's folder trusted for Claude Code first: a Claude Code conversation the move opens here would
     otherwise ask about it in a dialog that waits over every question after it. */
  const trusted = await w.call(TRUST).catch((e) => String(e));
  check(trusted === true, 'the workspace\'s folder is trusted in Claude Code\'s own record of trusted folders, so that the pages of the conversations moved here do not ask', trusted);

  /* The first start, beside the stand-in of Claude Code Plus, with no tab to move. */
  const first = await until(async () => { const s = await stateOf(); return s && s.asked ? s : null; }, 60000, 500) || await stateOf();
  check(!!first && first.asked === true && first.oldSeen === true,
    'the first start beside a replaced extension, with no Claude Code or Codex tab, takes the question as asked and notes that the extension was installed', first);
  await quiet();

  /* The command asks about the stand-in tab, asked before or not. */
  await w.call(STAND_UP, { session: SESSION, title: TITLE, record: true });
  await sleep(1000);
  await w.call(RUN_MOVE);
  const byCommand = await asked(30000);
  check(!!byCommand && /1 tab in Claude Code's panel holds a conversation/.test(byCommand) && /Move to Agent Tower/.test(byCommand),
    'the command asks about the Claude Code tab after the start took the question as asked', byCommand);
  if (byCommand) {
    await shot('om1-command-asks', { on: page(), features: ['moving official tabs'],
      expect: `A modal dialog over the window titled "${QUESTION}", with the buttons Move to Agent Tower and Cancel. ${expectAsk} Behind it an editor tab titled "${TITLE}". No error.` });
  }
  check(await dismiss() === true, 'Escape closes the question, leaving the tab where it is');
  await w.call(STAND_DOWN);

  /* The stand-in extension uninstalled; the start after the reload asks once more. */
  await w.call(`await vscode.commands.executeCommand('workbench.extensions.uninstallExtension', ${JSON.stringify(OLD_ID)}); return true;`).catch((e) => check(false, 'the stand-in of Claude Code Plus is uninstalled', String(e)));
  const upNext = w.callNext(STAND_UP, { session: SESSION, title: TITLE, record: true });
  await w.reload();
  await upNext(120000).catch((e) => check(false, 'the stand-in tab opens as the window comes back', String(e)));
  await towerUp();
  const gone = await w.call(`return !vscode.extensions.all.some((e) => e.id.toLowerCase() === ${JSON.stringify(OLD_ID)});`).catch(() => null);
  check(gone === true, 'after the reload the stand-in of Claude Code Plus is no longer installed', gone);
  const again = await asked(90000);
  check(!!again && /1 tab in Claude Code's panel holds a conversation/.test(again),
    'the first start after the replaced extension has gone asks once more about the Claude Code tab the window has', again);
  if (again) {
    await shot('om2-asked-after-uninstall', { on: page(), features: ['moving official tabs'],
      expect: `The window just reloaded after the stand-in of Claude Code Plus was uninstalled: a modal dialog titled "${QUESTION}", with the buttons Move to Agent Tower and Cancel. ${expectAsk} No error.` });
  }
  check(await dismiss() === true, 'Escape closes it');
  const after = await until(async () => { const s = await stateOf(); return s && s.asked && !s.oldSeen ? s : null; }, 10000, 250) || await stateOf();
  check(!!after && after.asked === true && after.oldSeen === false, 'that answer counts as the one more time', after);
  await w.call(STAND_DOWN);

  /* The start after that does not ask. */
  const upLater = w.callNext(STAND_UP, { session: SESSION, title: TITLE, record: true });
  await w.reload();
  await upLater(120000).catch((e) => check(false, 'the stand-in tab opens as the window comes back again', String(e)));
  await towerUp();
  const later = await asked(20000);
  check(!later, 'the next start, with the same Claude Code tab, does not ask', later);
  await w.call(STAND_DOWN);

  /* Moved, and the window reloaded while the move waits for the tab's process to end. */
  await quiet();
  const standIn = await w.call(STAND_UP, { session: SESSION, title: TITLE, record: true }).catch(() => 0);
  /* The process of the test's own that has the conversation open across the reload. */
  let keeper = null;
  await sleep(1000);
  await w.call(RUN_MOVE);
  const toMove = await asked(30000);
  check(!!toMove, 'the command asks about the Claude Code tab once more', toMove);
  if (toMove) {
    await page().locator('.monaco-dialog-box .monaco-button', { hasText: 'Move to Agent Tower' }).first().click();
    const written = await until(async () => { const s = await stateOf(); return s && Array.isArray(s.pending) && s.pending.includes(SESSION) ? s : null; }, 10000, 200);
    const tabGone = await until(async () => ((await w.call('return !vscode.window.tabGroups.all.some((g) => g.tabs.some((t) => t.label === arg));', TITLE).catch(() => false)) ? true : null), 10000, 200);
    const openEarly = await w.call(CHAT_TAB, SESSION).catch(() => null);
    check(!!written && tabGone === true && openEarly === false,
      'Move to Agent Tower closes the tab and writes the move down, and the conversation does not open here while the tab\'s process has not ended', { state: written || await stateOf(), tabGone, openEarly });
    /* A process the reload leaves running still has the conversation open, as a panel process that has not ended yet
       would. The stand-in's own process is the extension host's child, which the reload ends on some systems (on
       Windows it goes with the extension host), so the test starts one of its own and records it as the panel's. */
    keeper = childProcess.spawn(process.execPath, ['-e', 'setTimeout(() => {}, 900000)'], { stdio: 'ignore', windowsHide: true });
    const kept = await w.call(HOLD, { pid: keeper.pid, session: SESSION }).catch((e) => String(e));
    check(kept === true, 'a process the test started is recorded as Claude Code\'s panel that has the conversation open', kept);
    await w.reload();
    await towerUp();
    const done = await until(async () => { const st = await stateOf(); return (await w.call(CHAT_TAB, SESSION).catch(() => false)) && st && Array.isArray(st.pending) && !st.pending.length ? st : null; }, 90000, 500);
    check(!!done, 'the start after the reload opens the conversation in Agent Tower\'s chat page and finishes the written-down move',
      { state: await stateOf(), tab: await w.call(CHAT_TAB, SESSION).catch(() => null) });
    /* The stand-in's process outlived the reload, as a panel process that has not ended yet does: the tab shows the
       conversation's history under a banner naming where it is open, not a page that says it could not be opened. */
    const held = done ? await until(async () => {
      const t = await chatText(SESSION);
      return HELD_BANNER.test(t) && t.includes(TITLE) && t.includes('Done.') ? t : null;
    }, 30000, 500) : null;
    check(!!held && !/could not be opened/.test(held),
      'while the tab\'s process still has the conversation, its chat tab shows its history under a banner naming the other window, and no page says it could not be opened',
      held || (await chatText(SESSION)).slice(0, 600));
    if (done) {
      await shot('om3-moved-after-reload', { on: page(), features: ['moving official tabs'],
        expect: `The window just reloaded. An editor tab of Agent Tower's chat page is open for the conversation that was in the stand-in tab "${TITLE}": above its log a banner that reads "Open in another VS Code window" (perhaps followed by "in" and a folder) and "This tab opens it here once it is closed there.", with a Try again button; the log shows the message "${TITLE}" and the reply "Done."; the message box below is dimmed. Not: a page that reads only "This conversation could not be opened". No tab titled "${TITLE}" of Claude Code's panel. No dialog.` });
    }
    /* Once that process has ended, the tab opens the conversation by itself. */
    if (held) {
      await withClaudeProgram({ call: w.call }, async () => {
        for (const pid of [standIn, keeper && keeper.pid].filter(Boolean)) {
          try { process.kill(pid); } catch (_) { /* ended */ }
          await w.call(DROP_RECORD, pid).catch(() => {});
        }
        const opened = await until(async () => {
          const t = await chatText(SESSION);
          return t && !HELD_BANNER.test(t) && t.includes('Done.') && !/could not be opened/.test(t) ? t : null;
        }, 60000, 500);
        check(!!opened, 'once the tab\'s process has ended, the chat tab opens the conversation by itself: the banner goes and the history stays',
          (await chatText(SESSION)).slice(0, 600));
      });
    }
    await w.call(CLOSE_CHAT_TAB, SESSION).catch(() => {});
  }
  for (const pid of [standIn, keeper && keeper.pid].filter(Boolean)) {
    try { process.kill(pid); } catch (_) { /* ended */ }
    await w.call(DROP_RECORD, pid).catch(() => {});
  }

  /* A new Claude Code conversation opens in the moved tab's place, which it does not while no claude program is found:
     Claude Code's channel is the stand-in claude program for it (lib/claude-program.js). */
  await withClaudeProgram({ call: w.call }, async () => {
    /* A tab with no message sent, in the second group: its conversation has no transcript. */
    await quiet();
    const before = new Set(((await w.call(CHAT_TABS).catch(() => [])) || []).map((x) => x.id));
    const groups = await w.call(SECOND_GROUP).catch((e) => String(e));
    check(groups === 2, 'the window has a second editor group', groups);
    await w.call(STAND_UP, { session: EMPTY, title: EMPTY_TITLE, column: 2 }).catch((e) => check(false, 'the stand-in for a Claude Code tab with no message sent opens', String(e)));
    const group = await until(async () => (await w.call(GROUP_OF, EMPTY_TITLE).catch(() => 0)) || null, 10000, 250);
    check(group === 2, 'the stand-in for a Claude Code tab with no message sent opens in the second editor group', group);
    await sleep(1000);
    await w.call(RUN_MOVE);
    /* Waits longer than the question should take, so that a late question shows how late it is. */
    const askAt = Date.now();
    const emptyAsk = await asked(60000);
    const askedIn = Date.now() - askAt;
    check(!!emptyAsk && askedIn <= 30000 && /1 tab in Claude Code's panel holds a conversation/.test(emptyAsk) && /It has no message yet\. Close it there and open a new conversation in Agent Tower's chat page\?/.test(emptyAsk),
      'the command asks about the tab with no message sent within 30 s, saying it has no message yet and that a new conversation opens in Agent Tower\'s chat page', { askedIn, question: emptyAsk });
    if (emptyAsk) {
      await shot('om5-empty-asks', { on: page(), features: ['moving official tabs'],
        expect: `A modal dialog over the window titled "${QUESTION}", with the buttons Move to Agent Tower and Cancel. Its detail reads "1 tab in Claude Code's panel holds a conversation that Agent Tower cannot continue while it is open there. It has no message yet. Close it there and open a new conversation in Agent Tower's chat page?" Behind it, in the right-hand editor group, an editor tab titled "${EMPTY_TITLE}". No error.` });
      await page().locator('.monaco-dialog-box .monaco-button', { hasText: 'Move to Agent Tower' }).first().click();
      /* Waits for a new Agent Tower chat tab in the group the moved tab was in, holding a conversation other than that
         tab's. */
      const made = await until(async () => {
        const tabs = (await w.call(CHAT_TABS).catch(() => [])) || [];
        const gone = !(await w.call(GROUP_OF, EMPTY_TITLE).catch(() => 1));
        const t = tabs.find((x) => !before.has(x.id));
        return t && gone ? { ...t, tabs } : null;
      }, 60000, 500);
      check(!!made && made.column === 2 && made.id !== EMPTY && !made.tabs.some((x) => x.id === EMPTY),
        'Move to Agent Tower closes the tab and opens a new Agent Tower conversation in the editor group the tab was in, not one for the tab\'s session id', made || await w.call(CHAT_TABS).catch(() => null));
      /* Its page is the chat page of a new Claude Code conversation, not one that says it could not be opened, which has
         nothing but a line of text. */
      const chat = made ? await until(async () => {
        for (const f of page().frames()) {
          try { if (await f.$(`body[data-agent="Claude Code"][data-conversation=${JSON.stringify(made.id)}]`)) return f; } catch (_) { /* detached */ }
        }
        return null;
      }, 60000, 500) : null;
      const failed = [];
      for (const f of page().frames()) {
        try { if (await f.evaluate(() => /could not be opened/.test(document.body ? document.body.innerText : ''))) failed.push(f.url()); } catch (_) { /* detached */ }
      }
      const pending = await stateOf();
      check(!!chat && !failed.length && !!pending && Array.isArray(pending.pending) && !pending.pending.length,
        'its tab shows the chat page of a new Claude Code conversation, no page says the conversation could not be opened, and the written-down move is finished',
        { chat: !!chat, failed, pending: pending && pending.pending });
      if (made) {
        await shot('om6-empty-moved', { on: page(), features: ['moving official tabs'],
          expect: `The right-hand editor group shows an editor tab of Agent Tower's chat page for a new Claude Code conversation, the tab showing Claude Code's icon: an empty conversation's page, as New Conversation opens it, or Claude Code's sign-in page on a machine where Claude Code is not signed in. No tab titled "${EMPTY_TITLE}" of Claude Code's panel. Not: a page that reads "This conversation could not be opened". No dialog.` });
      }
      if (made) await w.call(CLOSE_CHAT_TAB, made.id).catch(() => {});
    }
    await w.call(STAND_DOWN).catch(() => {});
  });

  /* With no such tab, the command says there is nothing to move. */
  await quiet();
  await sleep(500);
  await w.call(RUN_MOVE);
  const toast = await until(() => page().evaluate(toastOf, NONE).catch(() => null), 15000, 250);
  check(!!toast, 'with no Claude Code or Codex tab the command says there is nothing to move', toast);
  check(!(await dialog()), 'and asks nothing');
  check(!!toast && toast.text.includes(NONE) && toast.whole && toast.expanded && toast.buttons.join() === 'OK',
    'the notification is shown whole, its sentence not cut to one line, with an OK button', toast);
  if (toast) {
    await page().mouse.move(2, 450);
    await shot('om4-nothing-to-move', { on: page(), features: ['moving official tabs'],
      expect: `A notification at the bottom right that starts with a time in brackets and reads all of "${NONE}", over two lines or more if it needs them, with an OK button under it. Not: the sentence cut off with an ellipsis on one line. No dialog. No error.` });
  }
}

module.exports = { run, OLD_ID, MOVE, NONE };
