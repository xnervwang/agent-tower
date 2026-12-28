// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

module.exports = {
  order: 1080,
  window: 'codex',
  needs: [],
  run: (context) => { with (context) return (async () => { 'use strict';
    /* The Codex work plan's hooks and MCP server start Node through Agent Tower's launcher, so the window offers no
       download of Python for it: no command for one is registered, on any system, and the Command Palette lists none. */
    const ids = await call('return (await vscode.commands.getCommands(true)).filter((c) => /python/i.test(c) && /codex/i.test(c));');
    check(Array.isArray(ids) && ids.length === 0, 'the Codex work plan registers no command to download Python, which its hooks do not need', { got: ids });
    await call('setTimeout(() => vscode.commands.executeCommand("workbench.action.quickOpen", ">Python"), 0); return true;');
    await until(() => page.evaluate(() => !!document.querySelector('.quick-input-widget .quick-input-list')), 10000, 100);
    const rows = await until(async () => {
      const got = await page.evaluate(() => [...document.querySelectorAll('.quick-input-widget .quick-input-list .monaco-list-row')].map((r) => r.textContent || ''));
      return got.length ? got : null;
    }, 5000, 200) || [];
    check(!rows.some((r) => /codex/i.test(r)), 'the Command Palette, given "Python", lists no command of the Codex work plan', { rows });
    await look('cx-python-download', { expect: 'The Command Palette at the top of the window with ">Python" typed in its box. Under it either "No matching commands" (Agent Tower registers no Python command, and no other extension here does) or a list of commands whose names mention Python, none of which names Codex.' },
      page.locator('.quick-input-widget'));
    await page.keyboard.press('Escape');
  })(); },
};
