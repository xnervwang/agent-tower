// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

module.exports = {
  order: 850,
  window: 'main',
  needs: ['sessions-new'],
  run: (context) => { with (context) return (async () => { 'use strict';
    needs('sessions-new');
    const before = Date.now();
    await call('setTimeout(() => vscode.commands.executeCommand("workbench.action.reloadWindow"), 200); return true;');
    await sleep(2000);
    await page.waitForSelector('.monaco-workbench', { timeout: 90000 });
    await w.hostUp(before);
    await src('return src.addOther(arg);', []);
    await showSessions('agentTower.sessions');
    /* Each agent comes back when its extension starts; until Codex is back, the bar names the first agent that is. */
    const newTitle = () => sl.evaluate(() => { const b = document.querySelector('.sl-new-agent'); return b ? b.getAttribute('aria-label') : null; });
    const title = await until(async () => { const t = await newTitle(); return /start in Codex\b/.test(t || '') && t; }, 15000, 300);
    check(!!title, 'after a reload the New bar still starts with Codex, the agent picked last', title || await newTitle());
  })(); },
};
