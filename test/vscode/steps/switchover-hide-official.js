// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

/* After the switch (src/switchover/official.js): stand-ins for the Claude Code and Codex extensions, with the activity
   bar container, view and editor title commands the real ones contribute, are installed into the window the switch
   left. The next window says once how to hide Claude Code's icon and the two buttons, which VS Code lets only the user
   do. The step does what the notice says, through the menus it names; after a reload they stay hidden and nothing
   more is said. */
module.exports = {
  order: 950,
  window: 'main',
  needs: ['switchover'],
  run: (context) => { with (context) return (async () => { 'use strict';
    needs('switchover');
    const cp = require('child_process');
    const official = require(path.join(__dirname, '..', '..', 'src', 'switchover', 'official.js'));
    const CLAUDE = official.CLAUDE_ID, CODEX = official.CODEX_ID;
    const dir = path.join(out, 'switchover-hide');
    const ICON = '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24"><circle cx="12" cy="12" r="8" fill="#c96442"/></svg>\n';
    const files = [
      packStandIn(dir, CLAUDE, { displayName: 'Claude Code', contributes: {
        viewsContainers: { activitybar: [{ id: 'claude-sessions-sidebar', title: 'Claude Code', icon: 'resources/claude.svg' }] },
        views: { 'claude-sessions-sidebar': [{ id: 'claudeVSCodeSessionsList', name: 'Sessions' }] },
        commands: [{ command: 'claude-vscode.editor.openLast', title: 'Claude Code: Open', icon: '$(sparkle)' }],
        menus: { 'editor/title': [{ command: 'claude-vscode.editor.openLast', group: 'navigation' }] } } }, { 'resources/claude.svg': ICON }),
      packStandIn(dir, CODEX, { displayName: 'Codex', contributes: {
        commands: [{ command: 'chatgpt.openSidebar', title: 'Open Codex Sidebar', icon: '$(hubot)' }],
        menus: { 'editor/title': [{ command: 'chatgpt.openSidebar', group: 'navigation' }] } } }),
    ];
    check(files.every((f) => f.endsWith('.vsix') && fs.existsSync(f)), 'the stand-ins of Claude Code and Codex are packed', files);
    if (!files.every((f) => f.endsWith('.vsix'))) return;
    const listedIds = () => { try { return JSON.parse(fs.readFileSync(path.join(profile.exts, 'extensions.json'), 'utf8')).map((e) => e.identifier && String(e.identifier.id).toLowerCase()).filter(Boolean); } catch (_) { return []; } };
    const reloadHere = async () => {
      const before = Date.now();
      await call('setTimeout(() => vscode.commands.executeCommand("workbench.action.reloadWindow"), 200); return true;');
      await sleep(2000);
      await page.waitForSelector('.monaco-workbench', { timeout: 90000 });
      return w.hostUp(before);
    };
    const MESSAGE = official.wording({ claude: true, codex: true });
    const HOW = 'you can hide what opens them';
    const bar = () => page.evaluate(() => [...document.querySelectorAll('.part.activitybar .action-item .action-label')].map((a) => a.getAttribute('aria-label') || ''));
    const buttons = () => page.evaluate(() => {
      const t = document.querySelector('.editor-group-container.active .title .editor-actions');
      return t ? [...t.querySelectorAll('.action-item .action-label')].map((a) => a.getAttribute('aria-label') || a.title || '') : [];
    });
    const hasIcon = (l) => l.some((x) => /^Claude Code\b/.test(x));
    const hasClaude = (l) => l.some((x) => /^Claude Code: Open\b/.test(x));
    const hasCodex = (l) => l.some((x) => /^Open Codex Sidebar\b/.test(x));
    /* The labels of the right-click menu on screen, and a click on the one that reads `label`. */
    const menu = () => until(() => page.evaluate(() => {
      const m = document.querySelector('.context-view .monaco-menu');
      return m ? [...m.querySelectorAll('.action-item .action-label')].map((a) => (a.textContent || '').trim()).filter(Boolean) : null;
    }), 5000, 200);
    /* A right-click menu that stays open covers the window and takes the next click, so a choice waits for it to close. */
    const closed = async () => {
      if (await until(() => page.evaluate(() => !document.querySelector('.context-view .monaco-menu')), 5000, 200)) return true;
      await page.keyboard.press('Escape');
      return !!await until(() => page.evaluate(() => !document.querySelector('.context-view .monaco-menu')), 3000, 200);
    };
    /* A menu just opened takes no click for a moment, so the choice waits half a second, as a person's would. Resolves
       to whether the item was there and the menu then closed. */
    const choose = async (label) => {
      await sleep(500);
      let found = false;
      for (const li of await page.$$('.context-view .monaco-menu .action-item')) {
        const text = await li.evaluate((e) => ((e.querySelector('.action-label') || {}).textContent || '').trim()).catch(() => '');
        if (text === label) { found = true; await li.click({ timeout: 10000 }); break; }
      }
      return (await closed()) && found;
    };
    /* Right-clicks the button at the top right of the editor whose name starts with `name`; false when there is none. */
    const rightClickButton = async (name) => {
      for (const a of await page.$$('.editor-group-container.active .title .editor-actions .action-item .action-label')) {
        const label = await a.evaluate((e) => e.getAttribute('aria-label') || e.title || '').catch(() => '');
        if (label.startsWith(name)) { await a.click({ button: 'right', timeout: 10000 }); return true; }
      }
      return false;
    };
    await exec('notifications.clearAll');
    try {
      const put = [];
      for (const f of files) put.push(await call('await vscode.commands.executeCommand("workbench.extensions.installExtension", vscode.Uri.file(arg)); return "";', f, 300000).catch((e) => String(e.message || e)));
      const there = await until(() => [CLAUDE, CODEX].every((id) => listedIds().includes(id)), 30000, 300);
      check(put.every((x) => !x) && !!there, 'the two stand-ins are installed from the window', { put, listed: listedIds() });
      await sleep(1500);
      await exec('notifications.clearAll');
      check(!!await reloadHere(), 'the window reloads with them installed');
      await openNotes();
      const told = await toastWith(HOW, 60000);
      check(!!told && told.text.replace(STAMP, '') === MESSAGE && sameList(told.buttons, [official.MORE]) && STAMP.test(told.text),
        'after the reload one notice, starting with the time, says how to hide Claude Code\'s icon and both buttons, with Learn More', told || await toasts());
      const shown = await until(async () => { const b = await bar(), t = await buttons(); return hasIcon(b) && hasClaude(t) && hasCodex(t) ? { b, t } : null; }, 20000, 300);
      check(!!shown, 'Claude Code\'s icon is in the activity bar and both buttons at the top right of the editor', shown || { bar: await bar(), buttons: await buttons() });
      await look('switchover-hide-official', { toasts: true, expect: `An information notification at the bottom right that starts with a time in brackets and says "${MESSAGE}", `
        + 'with one button, Learn More. In the activity bar on the left, below the other icons, a plain round icon, the Claude Code stand-in\'s; at the top right of notes.txt\'s tab row, '
        + 'a sparkle and a robot icon before the split editor and "..." buttons. No text cut off.' }, toastLoc(HOW));
      if (!told || !shown) return;
      await exec('notifications.clearAll');
      /* What the notice says, by hand. */
      await page.locator('.part.activitybar .action-item .action-label[aria-label^="Claude Code"]').first().click({ button: 'right' });
      const iconMenu = await menu();
      check(!!iconMenu && iconMenu.includes('Hide \'Claude Code\''), 'right-clicking Claude Code\'s icon gives Hide \'Claude Code\', as the notice says', iconMenu);
      const iconClosed = iconMenu ? await choose('Hide \'Claude Code\'') : await closed();
      const iconGone = await until(async () => !hasIcon(await bar()), 5000, 200);
      check(iconClosed && !!iconGone, 'and choosing it takes the icon out of the activity bar', { closed: iconClosed, bar: await bar() });
      const hidden = [];
      for (const name of ['Claude Code: Open', 'Open Codex Sidebar']) {
        await page.mouse.move(5, 5);
        const clicked = await rightClickButton(name).catch((e) => String(e.message || e).split('\n')[0]);
        const m = clicked === true ? await menu() : null;
        const done = m && m.includes(`Hide '${name}'`) ? await choose(`Hide '${name}'`) : await closed();
        hidden.push({ name, clicked, menu: m, closed: done });
      }
      check(hidden.every((h) => h.clicked === true && !!h.menu && h.menu.includes(`Hide '${h.name}'`) && h.closed), 'right-clicking each button gives a Hide item that names it', hidden);
      await page.mouse.move(5, 5);
      const gone = await until(async () => { const b = await bar(), t = await buttons(); return !hasIcon(b) && !hasClaude(t) && !hasCodex(t) ? { b, t } : null; }, 10000, 300);
      check(!!gone, 'and the icon and both buttons are gone', gone || { bar: await bar(), buttons: await buttons() });
      await look('switchover-hidden-by-hand', { expect: 'The window without the plain round icon of the Claude Code stand-in in the activity bar, and without the sparkle '
        + 'and robot buttons at the top right of notes.txt\'s tab row, where Agent Tower\'s own button, the split editor and "..." buttons remain. No notification.' });
      check(!!await reloadHere(), 'the window reloads');
      await openNotes();
      const quiet = await noToast(HOW, 15000);
      const still = { bar: await bar(), buttons: await buttons() };
      check(quiet && !hasIcon(still.bar) && !hasClaude(still.buttons) && !hasCodex(still.buttons), 'after the reload they stay hidden and nothing more is said', { quiet, ...still, toasts: await toasts() });
    } finally {
      await exec('menu.resetHiddenStates').catch(() => {});
      const still = [CLAUDE, CODEX].filter((id) => listedIds().includes(id));
      if (still.length) {
        const [tool] = require('@vscode/test-electron').resolveCliArgsFromVSCodeExecutablePath(exe, { reuseMachineInstall: true });
        const cliEnv = Object.assign({}, env);
        delete cliEnv.VSCODE_IPC_HOOK_CLI;
        const shell = process.platform === 'win32';
        for (const id of still) {
          const argv = ['--uninstall-extension', id, `--extensions-dir=${profile.exts}`, `--user-data-dir=${profile.user}`];
          cp.spawnSync(shell ? `"${tool}"` : tool, shell ? argv.map((a) => `"${a}"`) : argv, { env: cliEnv, encoding: 'utf8', shell, timeout: 180000 });
        }
        await reloadHere().catch(() => {});
      }
      await exec('notifications.clearAll').catch(() => {});
    }
  })(); },
};
