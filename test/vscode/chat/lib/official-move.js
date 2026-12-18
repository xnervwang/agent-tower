// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Moving the conversations of Claude Code's panel to Agent Tower (chat/src/host/official-tabs.js), for
 * test/vscode/chat/run.js on the fake backend, in a window of its own on a home of its own that first starts with a
 * stand-in of Claude Code Plus, one of the extensions Agent Tower replaces, installed beside Agent Tower. A stand-in of
 * a Claude Code panel tab is a webview tab of Claude Code's panel's view type, its conversation a process of the
 * extension host that a session record of Claude Code's names as the panel's, as the panel's own claude would be.
 *
 * The first start, with no such tab, takes the question as asked and notes the replaced extension. The command Move
 * Conversations from Claude Code's Panel and Codex's Page then asks about the stand-in tab all the same. With the
 * stand-in extension uninstalled, the start after the reload asks once more, and the start after that does not; with
 * no such tab the command says there is nothing to move.
 */
const OLD_ID = 'xnervwang.claude-code-plus';
const MOVE = 'agentTower.chat.moveOfficialTabs';
/* The stand-in tab's conversation, an id made up for the test. */
const SESSION = '5f0c2a71-3d4e-4b6f-8a19-c7d2e4f60b38';
const TITLE = 'Stand-in Claude Code tab';
const QUESTION = 'Open these conversations in Agent Tower?';
const NONE = 'There is nothing to move: no conversation is open in Claude Code\'s panel or Codex\'s page in this window.';

/* Runs the command without waiting for its question to be answered. */
const RUN_MOVE = 'setTimeout(() => vscode.commands.executeCommand("agentTower.chat.moveOfficialTabs"), 100); return true;';
/* Run in the extension host: the stand-in tab and the process its session record names. Resolves the process id. */
const STAND_UP = `
  const cp = require('child_process'), fs = require('fs'), os = require('os'), path = require('path');
  const child = cp.spawn(process.execPath, ['-e', 'setTimeout(() => {}, 900000)'], { stdio: 'ignore', env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' }, windowsHide: true });
  const dir = path.join(process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude'), 'sessions');
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, child.pid + '.json');
  fs.writeFileSync(file, JSON.stringify({ pid: child.pid, sessionId: arg.session, entrypoint: 'claude-vscode', status: 'idle', cwd: os.homedir() }));
  const panel = vscode.window.createWebviewPanel('claudeVSCodePanel', arg.title, vscode.ViewColumn.One, {});
  panel.webview.html = '<!DOCTYPE html><html><body><p>Stand-in of a Claude Code panel tab</p></body></html>';
  globalThis.__officialMoveStandIn = { child, file, panel };
  return child.pid;`;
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
  const towerUp = () => until(() => w.ext('return !!(api && api.test && api.test.officialTabsState);').catch(() => false), 90000);
  const expectAsk = 'The dialog\'s detail reads "1 tab in Claude Code\'s panel holds a conversation that Agent Tower cannot continue while it is open there. '
    + 'Close it there and open the same conversation in Agent Tower\'s chat page?"';

  /* The first start, beside the stand-in of Claude Code Plus, with no tab to move. */
  const first = await until(async () => { const s = await stateOf(); return s && s.asked ? s : null; }, 60000, 500) || await stateOf();
  check(!!first && first.asked === true && first.oldSeen === true,
    'the first start beside a replaced extension, with no Claude Code or Codex tab, takes the question as asked and notes that the extension was installed', first);
  await quiet();

  /* The command asks about the stand-in tab, asked before or not. */
  await w.call(STAND_UP, { session: SESSION, title: TITLE });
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
  const upNext = w.callNext(STAND_UP, { session: SESSION, title: TITLE });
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
  const upLater = w.callNext(STAND_UP, { session: SESSION, title: TITLE });
  await w.reload();
  await upLater(120000).catch((e) => check(false, 'the stand-in tab opens as the window comes back again', String(e)));
  await towerUp();
  const later = await asked(20000);
  check(!later, 'the next start, with the same Claude Code tab, does not ask', later);
  await w.call(STAND_DOWN);

  /* With no such tab, the command says there is nothing to move. */
  await quiet();
  await sleep(500);
  await w.call(RUN_MOVE);
  const toast = await until(() => page().evaluate((text) => [...document.querySelectorAll('.notification-toast')].map((e) => e.textContent).find((x) => x.includes(text)) || null, NONE).catch(() => null), 15000, 250);
  check(!!toast, 'with no Claude Code or Codex tab the command says there is nothing to move', toast);
  check(!(await dialog()), 'and asks nothing');
  if (toast) {
    await page().mouse.move(2, 450);
    await shot('om3-nothing-to-move', { on: page(), features: ['moving official tabs'],
      expect: `A notification at the bottom right that starts with a time in brackets and "There is nothing to move: no conversation is open", the rest of "${NONE}" cut off at the notification's width as VS Code draws a notification that is not expanded. No dialog. No error.` });
  }
}

module.exports = { run, OLD_ID, MOVE, NONE };
