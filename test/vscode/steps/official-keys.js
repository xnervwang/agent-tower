// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

/* The keys Agent Tower binds as the Claude Code extension does (Ctrl+Esc, Cmd+Esc on macOS, Alt+Y on Windows), with a
   stand-in of the Claude Code extension that binds the same key in an editor: which command VS Code runs for the key
   pressed in an editor, read from VS Code's own keyboard shortcuts troubleshooting log (Developer: Toggle Keyboard
   Shortcuts Troubleshooting writes each dispatch to the window's log), first with Agent Tower alone and then beside
   the stand-in. The key is Agent Tower's when the command run is agentTower.chat.focusInput both times. */
module.exports = {
  order: 970,
  window: 'main',
  needs: ['first-start'],
  run: (context) => { with (context) return (async () => { 'use strict';
    needs('first-start');
    const cp = require('child_process');
    const CLAUDE = 'anthropic.claude-code';
    const dir = path.join(out, 'official-keys');
    const file = packStandIn(dir, CLAUDE, { displayName: 'Claude Code', contributes: {
      commands: [{ command: 'claude-vscode.focus', title: 'Claude Code: Focus' }],
      keybindings: [{ command: 'claude-vscode.focus', key: 'cmd+escape', mac: 'cmd+escape', win: 'alt+y', linux: 'ctrl+escape', when: '!config.claudeCode.useTerminal && editorTextFocus' }] } });
    check(file.endsWith('.vsix') && fs.existsSync(file), 'a stand-in of the Claude Code extension with its Ctrl+Esc in an editor is packed', file);
    if (!file.endsWith('.vsix')) return;
    const listedIds = () => { try { return JSON.parse(fs.readFileSync(path.join(profile.exts, 'extensions.json'), 'utf8')).map((e) => e.identifier && String(e.identifier.id).toLowerCase()).filter(Boolean); } catch (_) { return []; } };
    const reloadHere = async () => {
      const before = Date.now();
      await call('setTimeout(() => vscode.commands.executeCommand("workbench.action.reloadWindow"), 200); return true;');
      await sleep(2000);
      await page.waitForSelector('.monaco-workbench', { timeout: 90000 });
      return w.hostUp(before);
    };
    const KEY = process.platform === 'darwin' ? 'Meta+Escape' : process.platform === 'win32' ? 'Alt+y' : 'Control+Escape';
    /* The commands the keyboard shortcuts troubleshooting log says were invoked, in every window log of the profile. */
    const invoked = () => {
      const out2 = [];
      const walk = (d) => { let n = []; try { n = fs.readdirSync(d, { withFileTypes: true }); } catch (_) { return; } for (const e2 of n) { const p = path.join(d, e2.name); if (e2.isDirectory()) walk(p); else if (/^(renderer|window)\d*\.log$/.test(e2.name)) out2.push(p); } };
      walk(path.join(profile.user, 'logs'));
      const lines = [];
      for (const f2 of out2) { let text = ''; try { text = fs.readFileSync(f2, 'utf8'); } catch (_) { continue; } for (const m of text.matchAll(/Invoking command ([\w.-]*[\w-])/g)) lines.push(m[1]); }
      return lines;
    };
    /* Presses the key in notes.txt with the troubleshooting log on; resolves the command it ran ('' for none). */
    const press = async () => {
      await exec('workbench.action.closeAllEditors');
      await openNotes();
      await sleep(1000);
      await page.locator('.monaco-editor .view-lines').first().click();
      await exec('workbench.action.toggleKeybindingsLog');
      await sleep(500);
      await page.locator('.monaco-editor .view-lines').first().click();
      const before = invoked().length;
      await page.keyboard.press(KEY);
      const got = await until(() => { const l = invoked(); return l.length > before ? l.slice(before) : null; }, 10000, 300) || [];
      await exec('workbench.action.toggleKeybindingsLog').catch(() => {});
      return got.find((c) => c !== 'workbench.action.toggleKeybindingsLog') || '';
    };
    await exec('notifications.clearAll');
    try {
      const alone = await press();
      check(alone === 'agentTower.chat.focusInput', `with Agent Tower alone, ${KEY} in an editor runs agentTower.chat.focusInput`, { alone, all: invoked().slice(-5) });
      const put = await call('await vscode.commands.executeCommand("workbench.extensions.installExtension", vscode.Uri.file(arg)); return "";', file, 300000).catch((e) => String(e.message || e));
      const there = await until(() => listedIds().includes(CLAUDE), 30000, 300);
      check(!put && !!there, 'the stand-in is installed from the window', { put, listed: listedIds() });
      check(!!await reloadHere(), 'the window reloads with it installed');
      const beside = await press();
      check(beside === 'agentTower.chat.focusInput', `beside the stand-in of the Claude Code extension, ${KEY} in an editor is still Agent Tower's: it runs agentTower.chat.focusInput, not claude-vscode.focus`,
        { beside, all: invoked().slice(-5) });
      await look('official-keys', { toasts: true, expect: `The window just after ${KEY} was pressed in notes.txt beside the stand-in of the Claude Code extension. No error notification, but for one saying Codex is not installed: the side bar\'s new chat page in front is a Codex one, and this machine has no codex program.` });
    } finally {
      if (listedIds().includes(CLAUDE)) {
        const [tool] = require('@vscode/test-electron').resolveCliArgsFromVSCodeExecutablePath(exe, { reuseMachineInstall: true });
        const cliEnv = Object.assign({}, env);
        delete cliEnv.VSCODE_IPC_HOOK_CLI;
        const shell = process.platform === 'win32';
        const argv = ['--uninstall-extension', CLAUDE, `--extensions-dir=${profile.exts}`, `--user-data-dir=${profile.user}`];
        cp.spawnSync(shell ? `"${tool}"` : tool, shell ? argv.map((x) => `"${x}"`) : argv, { env: cliEnv, encoding: 'utf8', shell, timeout: 180000 });
        await reloadHere().catch(() => {});
      }
      await exec('workbench.action.closeAllEditors').catch(() => {});
      await exec('notifications.clearAll').catch(() => {});
    }
  })(); },
};
