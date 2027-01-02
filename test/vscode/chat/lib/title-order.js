// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * run.js --title-order: with Claude Code and Codex installed beside this extension, a text file's editor title bar has
 * their buttons and this extension's Agent Tower: Open button next to each other, in that order. VS Code sorts the
 * buttons (test/host/title-order.test.js says how); this run sees where they land. The window test's helper adds a
 * button with order 97, the order GitLens gives its buttons; this extension's button must come before it. Then, with
 * agentTower.chat.tabBarButton set to sidebar, this extension's Codex button (the one drawn with its packed Codex
 * logo) has a name of its own beside the button Codex's extension always has there, and no two buttons of the bar
 * share a name; its hover shows that name. The run needs both extensions from the Marketplace, or --claude-code and
 * --codex naming their .vsix files, so CI does not run it.
 */
const fs = require('fs');
const path = require('path');

const OURS = 'Agent Tower: Open';
/* Its name, with the key that runs it after it when it has one. */
const isOurs = (l) => l === OURS || l.startsWith(`${OURS} (`);
const isClaude = (l) => /^Claude Code: Open\b/.test(l);
const isCodex = (l) => /^Open Codex Sidebar\b/.test(l) || /^Codex Plus: /.test(l);
const isOrdered = (l) => /^Stand-in: A Button With an Order\b/.test(l);
/* This extension's buttons while agentTower.chat.tabBarButton is sidebar. */
const SIDEBAR = 'Open the Chat Sidebar';
const OURS_CODEX = 'Agent Tower: Open Codex Sidebar';

/* t: { page, call, check, shot, until, sleep, folder } */
async function run(t) {
  const { page, call, check, shot, until, sleep, folder } = t;
  const installed = await call('return ["anthropic.claude-code", "openai.chatgpt"].filter((id) => !!vscode.extensions.getExtension(id));');
  check(installed.length === 2, 'Claude Code and Codex are installed beside this extension', installed);
  await call('await vscode.commands.executeCommand("setContext", "agentTowerChatTests.titleOrder", true); return true;');
  const file = path.join(folder, 'title-order.txt');
  fs.writeFileSync(file, 'An editor whose title bar has the buttons.\n');
  await call('await vscode.commands.executeCommand("workbench.action.closeAllEditors"); const d = await vscode.workspace.openTextDocument(arg); await vscode.window.showTextDocument(d, { preview: false }); return true;', file);
  const labels = () => page.evaluate(() => {
    const bar = document.querySelector('.editor-group-container.active .title .editor-actions');
    return bar ? [...bar.querySelectorAll('.action-item .action-label')].map((a) => a.getAttribute('aria-label') || a.title || '').filter(Boolean) : [];
  });
  const shown = await until(async () => { const l = await labels(); return l.some(isOurs) && l.some(isClaude) && l.some(isCodex) && l.some(isOrdered) ? l : null; }, 30000);
  const list = shown || await labels();
  const claude = list.findIndex(isClaude), codex = list.findIndex(isCodex), ours = list.findIndex(isOurs), ordered = list.findIndex(isOrdered);
  check(claude >= 0 && codex === claude + 1 && ours === codex + 1 && ordered > ours,
    'in a text file\'s title bar the Claude Code and Codex buttons and this extension\'s Agent Tower: Open button come one after another, in that order, all before a button that sets its own sort order', list);
  await sleep(300);
  await shot('title-order', { features: ['editor title buttons'],
    expect: 'The right end of a text file\'s tab row: side by side, the Claude Code button (the Claude mark), the Codex extension\'s own button (its logo, a knot of interlaced loops, in white), this extension\'s Agent Tower: Open button (the figure of Agent Tower\'s Marketplace icon in outline, a panel on top and two panels below it joined by short lines) and its New Codex Conversation in a Tab button (a knot of six interlaced loops in one grey, with a small plus in a round gap cut into its lower right corner), then a compare-changes icon, then the split editor and "..." buttons. The compare-changes icon is a button the test adds, which sets its own sort order.',
    part: '.editor-group-container.active .title .editor-actions' });

  /* The bar with the Agent Tower button opening the sidebar: each button's name, and whether it is drawn with this
     extension's packed Codex logo. */
  const buttons = () => page.evaluate(() => {
    const bar = document.querySelector('.editor-group-container.active .title .editor-actions');
    return bar ? [...bar.querySelectorAll('.action-item .action-label')].map((a) => ({ name: a.getAttribute('aria-label') || a.title || '',
      ours: /editor-title-codex-(light|dark)\.svg/.test(getComputedStyle(a).backgroundImage || '') })).filter((b) => b.name) : [];
  });
  await call('await vscode.workspace.getConfiguration("agentTower.chat").update("tabBarButton", "sidebar", vscode.ConfigurationTarget.Global); return true;');
  const side = await until(async () => { const b = await buttons(); return b.some((x) => x.name.startsWith(SIDEBAR)) && b.some((x) => x.ours) && b.some((x) => !x.ours && isCodex(x.name)) ? b : null; }, 30000);
  const bar = side || await buttons();
  const names = bar.map((b) => b.name);
  const codexOurs = bar.find((b) => b.ours);
  check(!!side && codexOurs.name.startsWith(OURS_CODEX) && names.every((n, i) => names.indexOf(n) === i),
    `with agentTower.chat.tabBarButton set to sidebar, this extension's Codex button is named ${OURS_CODEX} beside Codex's own button, and no two buttons of the bar share a name`, bar);
  await sleep(300);
  await shot('title-order-sidebar', { features: ['editor title buttons'],
    expect: 'The right end of a text file\'s tab row with the Agent Tower button opening the sidebar: side by side, the Claude Code button (the Claude mark), the Codex extension\'s own button (its logo, a knot of interlaced loops, in white), this extension\'s sidebar button (three small circles one above another joined by short lines, each with a long line to its right, like a list) and this extension\'s Codex button (a knot of six interlaced loops in one grey), then a compare-changes icon, then the split editor and "..." buttons. The compare-changes icon is a button the test adds.',
    part: '.editor-group-container.active .title .editor-actions' });
  /* The hover over this extension's Codex button. */
  const at = await page.evaluate(() => {
    const a = [...document.querySelectorAll('.editor-group-container.active .title .editor-actions .action-item .action-label')]
      .find((e) => /editor-title-codex-(light|dark)\.svg/.test(getComputedStyle(e).backgroundImage || ''));
    if (!a) return null;
    const r = a.getBoundingClientRect();
    return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
  });
  if (at) {
    await page.mouse.move(at.x, at.y);
    const hover = await until(() => page.evaluate(() => {
      const h = [...document.querySelectorAll('.workbench-hover, .monaco-hover')].find((e) => e.getBoundingClientRect().width > 0);
      return h ? h.textContent.trim() : null;
    }), 10000);
    check(!!hover && hover.startsWith(OURS_CODEX), `the hover over this extension's Codex button says ${OURS_CODEX}`, hover);
    await shot('title-order-sidebar-hover', { features: ['editor title buttons'],
      expect: `The window with the pointer on this extension's Codex button at the right end of a text file's tab row (a knot of six interlaced loops in one grey, right of the button with three small circles joined by lines). A hover box under it reads "${OURS_CODEX}". Left of these two buttons are the Claude Code button and the Codex extension's own logo in white.` });
    await page.mouse.move(5, 5);
  }
  await call('await vscode.workspace.getConfiguration("agentTower.chat").update("tabBarButton", undefined, vscode.ConfigurationTarget.Global); return true;');
}

module.exports = { run };
