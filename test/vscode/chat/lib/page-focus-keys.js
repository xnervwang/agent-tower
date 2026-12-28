// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Where the keyboard goes on every agent's page, for test/vscode/chat/run.js:
 *   - clicking the stop button during a turn ends it and leaves the keyboard in the message box, as a click
 *     on the Claude Code panel's Stop does: on a Claude Code page (the stand-in claude program's stoppable turn,
 *     helper/stand-in-turns/cc-probe.js), an OpenCode page (a turn of the fake backend that waits) and a Codex page
 *     (the stand-in app-server's turn "wait", which runs until it is stopped);
 *   - Cmd+Esc (Ctrl+Esc on Linux, Alt+Y on Windows) for OpenCode and for Codex, each with a conversation in a chat tab,
 *     a text file beside it, another conversation in the chat sidebar, and the tab brought to the front after the
 *     sidebar showed: pressed in the sidebar's message box after a click in it, the key goes to the file editor,
 *     and pressed there it goes back to the sidebar's message box, the page that took the keyboard last; then the same
 *     from the tab's box and back to it. No conversation opens on the way. With Codex the empty sidebar first shows a
 *     page of its own for a new conversation; the conversation the step makes there (window.js NEW_IN_SIDEBAR)
 *     replaces it with its own page, and the step finds that page by the conversation's id and clicks into it.
 * agentTower.chat.claude.channels, the engine setting, the editors and the sidebar's conversation are put back; the
 * secondary side bar is left shown or closed as the step found it (lib/editor-room.js).
 */
const { NEW_IN_SIDEBAR } = require('./window');
const fs = require('fs');
const path = require('path');
const oc = require('./opencode-turns');
const CTR = require('./cx-timeline-rows');
const { helpers } = require('./window');
const { sideLeftAsFound } = require('./editor-room');

const STAND_IN = path.join(__dirname, '..', 'helper', 'claude-stand-in.js');
const SIDE = '#workbench\\.parts\\.auxiliarybar';
const EDITOR = '#workbench\\.parts\\.editor';
const KEY = process.platform === 'darwin' ? 'Meta+Escape' : process.platform === 'win32' ? 'Alt+y' : 'Control+Escape';

/* In a page: whether the page and its message box have the keyboard, which element has it, the page's status and
   whether its stop button shows. */
function boxState() {
  const input = document.getElementById('input');
  const stop = document.getElementById('stop');
  const a = document.activeElement;
  return { has: document.hasFocus(), box: !!input && a === input, at: a ? (a.id || a.tagName.toLowerCase()) : '', status: document.body.dataset.status || '',
    stop: !!stop && !stop.hidden && stop.getClientRects().length > 0 };
}

/* t: { page, call, ext, check, shot, until, sleep, frameWith, folder, root } */
async function run(t) {
  const { page, call, ext, check, shot, until, sleep, frameWith, folder, root } = t;
  const { setting, viaUi } = helpers(call);
  const chatTabs = () => call('return vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && x.input.viewType === "agentTower.chat.chat").map((x) => x.input.uri.path.split("/")[1]);').catch(() => []);
  const closeTab = (id) => call('await vscode.window.tabGroups.close(vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && x.input.uri.path.split("/")[1] === arg)); return true;', id).catch(() => false);
  const engine = (v) => call('await vscode.workspace.getConfiguration("agentTower.chat").update("engine", arg === null ? undefined : arg, vscode.ConfigurationTarget.Global); return true;', v);
  const engineWas = await call('return vscode.workspace.getConfiguration("agentTower.chat").inspect("engine").globalValue;');
  const claudeWas = await call('return vscode.workspace.getConfiguration("agentTower.chat").inspect("claude.channels").globalValue;');
  const file = path.join(folder, 'page-focus-keys.txt');
  fs.writeFileSync(file, 'one\ntwo\n');
  const gates = path.join(root, 'page-focus-keys-gates');
  fs.mkdirSync(gates, { recursive: true });
  const ids = [];

  /* The chat page of `agent` shown in `region` (the side bar or the editor area), that of conversation `id` when one is
     given, or null. */
  const pageIn = async (agent, region, id = '') => {
    const outer = await page.locator(region).first().boundingBox().catch(() => null);
    if (!outer) return null;
    for (const fr of page.frames()) {
      try {
        if (!(await fr.$('#input'))) continue;
        const mark = await fr.evaluate(() => ({ agent: document.body.dataset.agent || '', conversation: document.body.dataset.conversation || '' }));
        if (mark.agent !== agent || (id && mark.conversation !== id)) continue;
        let top = fr;
        while (top.parentFrame() && top.parentFrame().parentFrame()) top = top.parentFrame();
        const el = top.parentFrame() ? await top.frameElement() : null;
        const b = el && (await el.isVisible()) ? await el.boundingBox() : null;
        if (b && b.width > 0 && b.x + b.width / 2 >= outer.x && b.x + b.width / 2 <= outer.x + outer.width && b.y + b.height / 2 >= outer.y && b.y + b.height / 2 <= outer.y + outer.height) return fr;
      } catch (_) { /* detached */ }
    }
    return null;
  };
  const state = (f) => f.evaluate(boxState).catch(() => null);
  /* The chat sidebar as the extension holds it: { current, standby, ... } (chat/index.js api.test.sidebar). */
  const sidebarNow = () => ext('return api.test.sidebar();').catch(() => null);
  const inBox = (f, ms = 8000) => until(async () => { const s = await state(f); return s && s.has && s.box ? s : null; }, ms, 150);

  /* Clicks the stop button while the turn that `start` begins is running, and checks that the turn stops and the
     message box has the keyboard. */
  const stopped = async (agent, f, start) => {
    await start();
    const busy = await until(async () => { const s = await state(f); return s && s.stop ? s : null; }, 30000, 200);
    if (!check(!!busy, `${agent}: the turn runs, the stop button showing`, await state(f))) return;
    await f.click('#stop', { timeout: 8000 }).catch(() => {});
    const idle = await until(async () => { const s = await state(f); return s && !s.stop && s.status === 'idle' ? s : null; }, 30000, 200) || await state(f);
    check(!!idle && !idle.stop && idle.status === 'idle', `${agent}: the stop button stops the turn`, idle);
    check(!!idle && idle.has && idle.box, `${agent}: after a click on the stop button the message box has the keyboard`, idle);
  };

  /* Whether the file editor has the keyboard. */
  const inFile = async () => (await call('const e = vscode.window.activeTextEditor; return !!e && e.document.uri.toString() === vscode.Uri.file(arg).toString();', file).catch(() => false))
    && (await page.evaluate(() => !!document.activeElement && !!document.activeElement.closest('.part.editor .monaco-editor')).catch(() => false)) || null;
  /* Presses the key in a message box and waits for the file editor to have the keyboard; VS Code takes a moment to note
     that the page has the focus, so a key pressed too early is pressed again, as gap-host.js does. */
  const toFile = async () => {
    await viaUi('agentTower.chat.blurInput', () => page.keyboard.press(KEY));
    let went = await until(inFile, 3000);
    if (!went) {
      console.log('  note  page-focus-keys: the first press came before VS Code noted the page had the focus; pressed again');
      await viaUi('agentTower.chat.blurInput', () => page.keyboard.press(KEY));
      went = await until(inFile, 10000);
    }
    return !!went;
  };
  /* Presses the key in the file editor; resolves to the name of the page in `pages` ({ name: frame }) whose box then
     has the keyboard. As in toFile(), VS Code takes a moment to note that the file editor has the focus, and a key
     pressed before it does reaches no command: when no box has the keyboard after 3 seconds and the file editor
     still has it, the key is pressed again. */
  const back = async (pages) => {
    const boxIn = (ms) => until(async () => {
      for (const [name, f] of Object.entries(pages)) { const s = await state(f); if (s && s.has && s.box) return name; }
      return null;
    }, ms, 150);
    await sleep(400);
    await viaUi('agentTower.chat.focusInput', () => page.keyboard.press(KEY));
    let found = await boxIn(3000);
    if (!found && await inFile()) {
      console.log('  note  page-focus-keys: the press in the file editor came before VS Code noted the editor had the focus; pressed again');
      await viaUi('agentTower.chat.focusInput', () => page.keyboard.press(KEY));
      found = await boxIn(10000);
    }
    return found || 'none of the chat pages\' boxes';
  };

  /* Cmd+Esc with an `agent` conversation in the tab page `tab` and another `agent` conversation in the sidebar
     (`engineId` is the agent New Conversation starts); `picture` takes a screenshot of the window once the keyboard is
     back in the sidebar's box.
     Resolves to the sidebar's page, or null. */
  const keys = async (agent, engineId, tab, picture) => {
    await call('const d = await vscode.workspace.openTextDocument(arg); await vscode.window.showTextDocument(d, { viewColumn: vscode.ViewColumn.Beside, preserveFocus: true }); return true;', file);
    await sleep(600);
    await engine(engineId);
    const tabsBefore = (await chatTabs()).length;
    /* With Codex for new conversations, as with Claude Code, the empty chat sidebar makes a page of its own for a new
       conversation (chat/index.js sidebarStandby), and New Conversation in Sidebar shows its own conversation's page in
       place of that one; OpenCode's empty sidebar shows the home page, which has no message box. With Codex the step
       waits for the empty sidebar's own page first, so that it is replaced on every run, and then takes the sidebar's
       page by the conversation the sidebar holds: a page found by its agent and place alone can be the one being
       replaced, whose frame VS Code removes once the next page has loaded, and a click into it would then reach
       nothing. */
    let own = null;
    if (engineId !== 'opencode') {
      const empty = await until(async () => { const s = await sidebarNow(); return s && s.standby ? s : null; }, 30000, 200);
      own = empty ? await until(() => pageIn(agent, SIDE, empty.standby), 30000, 300) : null;
      if (!check(!!own, `${agent}: with ${agent} set for new conversations, the empty chat sidebar shows its own new-conversation page`, empty || await sidebarNow())) return null;
    }
    const before = ((await sidebarNow()) || {}).current || '';
    await call(NEW_IN_SIDEBAR).catch(() => {});
    const held = await until(async () => { const s = await sidebarNow(); return s && s.current && s.current !== before && s.current !== s.standby ? s.current : null; }, 30000, 200);
    const side = held ? await until(() => pageIn(agent, SIDE, held), 30000, 300) : null;
    if (!check(!!side, `${agent}: a conversation of ${agent} shows in the chat sidebar beside the chat tab`, { before, held, sidebar: await sidebarNow() })) return null;
    if (own) check(await until(() => own.isDetached() || null, 10000, 100) === true, `${agent}: a new conversation made in the sidebar replaces the empty sidebar's page with its own page`, { before, held });
    /* The tab comes to the front again after the sidebar showed: the file's group, then the tab's. */
    await call('await vscode.commands.executeCommand("workbench.action.focusSecondEditorGroup"); await vscode.commands.executeCommand("workbench.action.focusFirstEditorGroup"); return true;').catch(() => {});
    await sleep(800);
    const pages = { "the sidebar's page": side, "the tab's page": tab };

    // From the sidebar's box, clicked into after the tab came to the front.
    const holds = ((await sidebarNow()) || {}).current || '';
    const onSide = await side.evaluate(() => document.body.dataset.conversation || '').catch(() => null);
    check(onSide === holds && !side.isDetached(), `${agent}: the click lands in the page of the sidebar's conversation`, { onSide, holds, held });
    await side.click('#input', { timeout: 8000 }).catch(() => {});
    check(!!(await inBox(side)), `${agent}: the sidebar's message box has the keyboard once clicked`, await state(side));
    check(await toFile(), `${agent}: ${KEY} in the sidebar's box goes to the file editor`);
    const fromSide = await back(pages);
    check(fromSide === "the sidebar's page", `${agent}: ${KEY} in the file editor returns the keyboard to the sidebar's message box, the page that had it last`, fromSide);
    await picture();

    // From the tab's box.
    await tab.click('#input', { timeout: 8000 }).catch(() => {});
    check(!!(await inBox(tab)), `${agent}: the tab's message box has the keyboard once clicked`, await state(tab));
    check(await toFile(), `${agent}: ${KEY} in the tab's box goes to the file editor`);
    const fromTab = await back(pages);
    check(fromTab === "the tab's page", `${agent}: ${KEY} in the file editor returns the keyboard to the tab's message box, the box that had it last`, fromTab);
    check((await chatTabs()).length === tabsBefore, `${agent}: no conversation opens on the way`, await chatTabs());
    await call('return vscode.commands.executeCommand("agentTower.chat.closeSidebarConversation");').catch(() => {});
    return side;
  };

  try {
    await call('await vscode.commands.executeCommand("notifications.clearAll"); await vscode.commands.executeCommand("workbench.action.closeAllEditors"); await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;').catch(() => {});

    // PK1. A Claude Code page: the stop button during a stoppable stand-in turn.
    await setting('agentTower.chat.claude.channels', [{ name: 'Stand-in page keys', program: process.execPath, args: [STAND_IN],
      env: { CLAUDE_STAND_IN_LOG: path.join(root, 'page-focus-keys.jsonl'), CLAUDE_STAND_IN_PROFILE: 'cc-probe', T7_BG_GATES: gates } }]);
    const trusted = await call(`const e = vscode.extensions.getExtension("xnervwang.agent-tower");
      return require(require("path").join(e.extensionPath, "src", "engines", "claude", "trust.js")).trustFolder(arg).trusted;`, folder).catch(() => false);
    check(trusted === true, 'the workspace folder is trusted for Claude Code before the conversation', trusted);
    const known = await chatTabs();
    await call('return vscode.commands.executeCommand("agentTower.chat.newClaudeConversation");');
    const cid = await until(async () => (await chatTabs()).find((x) => !known.includes(x)) || null, 30000) || '';
    if (cid) ids.push(cid);
    const cf = cid ? await frameWith(page, '#input', 30000, cid) : null;
    if (check(!!cf && await cf.evaluate(() => document.body.dataset.agent || '') === 'Claude Code', 'New Claude Code Conversation opens a Claude Code page on the stand-in channel', { cid })) {
      await stopped('Claude Code', cf, async () => { await cf.fill('#input', '[turn:cc-probe] stoppable'); await cf.press('#input', 'Enter'); });
    }
    if (cid) await closeTab(cid);

    // PK2. An OpenCode page: the stop button during a turn that waits, then Cmd+Esc with the chat sidebar open too.
    await engine('opencode');
    const c = await oc.open(t);
    if (c) {
      ids.push(c.id);
      await stopped('OpenCode', c.f, () => c.play([{ type: 'userMessage', text: 'Wait until stopped.' }, { wait: 60000 }]));
      await keys('OpenCode', 'opencode', c.f, () => shot('page-focus-keys-01-opencode-side', { features: ['page-focus-keys'], settle: 300,
        expect: 'The VS Code window: an OpenCode chat tab on the left of the editor area, page-focus-keys.txt open in an editor on its right, and the secondary side bar Agent Tower Chat showing an OpenCode conversation\'s empty page. The side bar\'s message box has the keyboard: its edge lit, brighter than the chat tab\'s box, and the caret in it.',
        avoid: 'The chat tab\'s message box lit as brightly as the side bar\'s, as if it had the keyboard; a caret in the text editor.' }));
      await c.close();
    }

    // PK3. A Codex page on the stand-in app-server: the stop button during its turn "wait", then Cmd+Esc likewise.
    await call('await vscode.commands.executeCommand("workbench.action.closeAllEditors"); await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;').catch(() => {});
    const knownX = await chatTabs();
    const opened = await CTR.codexPage(t);
    if (check(!!opened, 'New Codex Conversation opens a Codex page on the stand-in app-server')) {
      const id = (await chatTabs()).find((x) => !knownX.includes(x)) || '';
      if (id) ids.push(id);
      const xf = opened.chat;
      await CTR.pageSettled(t, xf).catch(() => {});
      await stopped('Codex', xf, async () => { await xf.fill('#input', 'wait'); await xf.press('#input', 'Enter'); });
      await keys('Codex', 'codex', xf, () => shot('page-focus-keys-02-codex-side', { features: ['page-focus-keys'], settle: 300,
        expect: 'The VS Code window: a Codex chat tab on the left of the editor area with the message "wait" and its stopped turn, page-focus-keys.txt open in an editor on its right, and the secondary side bar Agent Tower Chat showing a new Codex conversation\'s page. The side bar\'s message box has the keyboard: its edge lit in Codex\'s green and the caret in it.',
        avoid: 'The chat tab\'s message box lit as brightly as the side bar\'s, as if it had the keyboard; a caret in the text editor.' }));
    }
  } finally {
    await call('return vscode.commands.executeCommand("agentTower.chat.closeSidebarConversation");').catch(() => {});
    for (const id of ids) await closeTab(id);
    await call('await vscode.commands.executeCommand("workbench.action.closeAllEditors"); await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;').catch(() => {});
    await CTR.dropStandIn(call);
    await setting('agentTower.chat.claude.channels', claudeWas === undefined ? null : claudeWas).catch(() => {});
    await engine(engineWas === undefined ? null : engineWas).catch(() => {});
  }
}

module.exports = { run: sideLeftAsFound(run), boxState, EDITOR };
