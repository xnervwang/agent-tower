// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Ctrl+N (Cmd+N on macOS) with a chat tab in front and the keyboard outside its page, in the window for
 * test/vscode/chat/run.js on the stand-in claude program: with agentTower.chat.enableNewConversationShortcut on, a
 * Claude Code tab in front and the keyboard in the Explorer, then in the bottom panel's Output, each press opens a new
 * chat tab and no Untitled editor, as Claude Code's binding for its panel in a tab, which looks at no focus, does. (In
 * the terminal the key goes to the shell, there as with Claude Code's.)
 *
 * The channels, the engine for new conversations and the shortcut's setting are put back as they were.
 */
const path = require('path');
const { kit } = require('./t1-menu');

const EDITOR = '#workbench\\.parts\\.editor';

/* t: { page, call, check, shot, until, folder, root } */
async function run(t) {
  const { page, call, check, shot, until, folder, root } = t;
  const k = kit(t);
  const was = await k.channels();
  const engineWas = await call('return vscode.workspace.getConfiguration("agentTower.chat").inspect("engine").globalValue;');
  const keyWas = await call('return vscode.workspace.getConfiguration().inspect(arg).globalValue;', 'agentTower.chat.enableNewConversationShortcut');
  const setChat = (name, v) => call('await vscode.workspace.getConfiguration("agentTower.chat").update(arg[0], arg[1] === null ? undefined : arg[1], vscode.ConfigurationTarget.Global); return true;', [name, v === undefined ? null : v]);
  const editors = () => call('return vscode.window.tabGroups.all.flatMap((g) => g.tabs).map((x) => x.label);');
  const log = path.join(root, 'new-from-page-focus.jsonl');
  const mod = process.platform === 'darwin' ? 'Meta' : 'Control';
  const made = [];
  try {
    await k.standIn('Stand-in Ctrl+N focus', 'claude-h3-composer', log);
    const trust = await k.trust(folder);
    check(!!trust && trust.trusted, 'the workspace folder is trusted for Claude Code, as Claude Code records it', trust);
    await call('await vscode.commands.executeCommand("workbench.action.closeAllEditors"); return vscode.commands.executeCommand("agentTower.chat.closeSidebarConversation");').catch(() => {});
    await setChat('engine', 'claude');
    await k.setting('agentTower.chat.enableNewConversationShortcut', true);
    const c = await k.open();
    if (c.id) made.push(c.id);
    if (!check(!!c.f && (await c.f.evaluate(() => document.body.dataset.agent)) === 'Claude Code', 'New Claude Code Conversation opens a Claude Code page in a tab', c.id)) return;
    let front = c.f;
    /* The Output view of the bottom panel takes the keyboard as a channel of it is shown. */
    const OUTPUT = 'const ch = globalThis.__newFromPageFocus || (globalThis.__newFromPageFocus = vscode.window.createOutputChannel("Ctrl+N step")); ch.appendLine("Ctrl+N with the keyboard here"); ch.show(false); return true;';
    /* Where the keyboard goes: the part of the window that then holds the focused element. A page that loads takes
       the focus only when it has it (chat/media/chat.js), so the chat page not having it says nothing of where the
       keyboard is yet; the key is pressed once the part has it. */
    for (const [where, code, look, part] of [['the Explorer', 'await vscode.commands.executeCommand("workbench.files.action.focusFilesExplorer"); return true;', 1, '#workbench\\.parts\\.sidebar'],
      ['the bottom panel\'s Output', OUTPUT, 2, '#workbench\\.parts\\.panel']]) {
      const known = ((await k.tabs()) || []).map((x) => x.id);
      await call(code);
      const inPart = () => page.evaluate((sel) => { const a = document.activeElement; return !!a && !!a.closest(sel); }, part).catch(() => false);
      const away = await until(async () => ((await front.evaluate(() => document.hasFocus())) === false && (await inPart())) || null, 10000, 100);
      check(!!away, `the keyboard leaves the chat tab's page for ${where}, the tab still in front`, { where, inPart: await inPart() });
      await page.keyboard.press(`${mod}+n`);
      const fresh = await until(async () => { const x = ((await k.tabs()) || []).find((y) => y.active && !known.includes(y.id)); return x ? x.id : null; }, 15000, 200);
      if (fresh) made.push(fresh);
      const after = await editors();
      check(!!fresh, `${mod}+N with a Claude Code tab in front and the keyboard in ${where} opens a new chat tab, as Claude Code's own shortcut does`, await k.tabs());
      check(!after.some((l) => /^Untitled/.test(l)), `and opens no Untitled editor (VS Code's New File) with the keyboard in ${where}`, after);
      const g = fresh ? await until(() => k.pageOf(fresh), 30000) : null;
      if (g) {
        await until(() => g.evaluate(() => document.body.dataset.agent === 'Claude Code' || null), 15000, 200);
        front = g;
      }
      const opts = { features: ['new-from-page-focus'], part: EDITOR,
        expect: `The editor area with Claude Code chat tabs only, the newest one in front showing an empty Claude Code conversation with its message box; no "Untitled-1" tab. The key was pressed with the keyboard in ${where}.` };
      await (look === 1 ? shot('new-from-page-focus-01-explorer', opts) : shot('new-from-page-focus-02-panel', opts));
    }
  } finally {
    await call('if (globalThis.__newFromPageFocus) { globalThis.__newFromPageFocus.dispose(); globalThis.__newFromPageFocus = undefined; } await vscode.commands.executeCommand("workbench.action.closePanel"); return true;').catch(() => {});
    for (const id of made) await k.close(id);
    await call('await vscode.commands.executeCommand("workbench.action.closeAllEditors"); return true;').catch(() => {});
    await k.setting('agentTower.chat.enableNewConversationShortcut', keyWas).catch(() => {});
    await setChat('engine', engineWas).catch(() => {});
    await k.putBack(was).catch(() => {});
  }
}

module.exports = { run };
