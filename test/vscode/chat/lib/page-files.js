// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The files a chat page loads, for test/vscode/chat/run.js: the page of a new conversation of each agent, Claude Code's,
 * Codex's and OpenCode's, asks the package for its bundle's style sheet and script (chat/bundle/page.css and page.js,
 * which build/pack-stage.js makes of the files chat/src/ui/page-files.js lists), besides them for at most the icon
 * font and the pictures it shows by their address (chat/images/, as the welcome art over a Claude Code page's sign-in
 * page), and for none of the files the bundle holds, as the page's own record of what it loaded (its resource timing
 * entries) has it; with those two its script runs and its style applies. The run has no codex program, so the Codex conversation
 * runs on the stand-in the engine's checks use (test/fake-codex-app-server.js), set as the Codex channel's program for
 * this step alone.
 */
const path = require('path');

const AGENTS = [
  ['Claude Code', 'agentTower.chat.newClaudeConversation'],
  ['Codex', 'agentTower.chat.newCodexConversation'],
  ['OpenCode', 'agentTower.chat.newOpenCodeConversation'],
];
const TRUST = 'Trust this folder in Claude Code?';
/* The bundle's two files, and the files of the page that are in it. */
const BUNDLE = /\/chat\/bundle\/page\.(?:css|js)$/;
const HELD = /\/chat\/media\/|\/src\/page\/|markdown-it|highlight\.min\.js|codicon\.css/;
/* What the page may load besides the bundle: the icon font, which the style sheet names, and the pictures it shows by
   their address, which the bundle does not hold (chat/src/ui/page-files.js FOLDERS.images). */
const FONT = /\/codicon\.ttf$/;
const PICTURE = /\/chat\/images\/[^/]+\.(?:svg|png)$/;
const FAKE_CODEX = path.join(__dirname, '..', '..', '..', 'fake-codex-app-server.js');

/* Runs in the page: the addresses it loaded, without their queries, whether its script ran and how many rules its style
   sheet has. */
function readPage() {
  const names = performance.getEntriesByType('resource').map((e) => String(e.name).split(/[?#]/)[0]);
  const sheet = [...document.styleSheets].find((s) => s.href && /\/chat\/bundle\/page\.css$/.test(String(s.href).split(/[?#]/)[0]));
  let rules = 0;
  try { rules = sheet ? sheet.cssRules.length : 0; } catch (_) { rules = -1; }
  return { agent: document.body.dataset.agent || '', ran: typeof window.ChatPage === 'object' && !!window.ChatPage, names, rules };
}

/* t: { page, call, check, shot, until, sleep, frameWith } */
async function run(t) {
  const { page, call, check, shot, until, frameWith } = t;
  const activeId = () => call('const x = vscode.window.tabGroups.activeTabGroup.activeTab; return x && x.input instanceof vscode.TabInputCustom ? x.input.uri.path.split("/")[1] : "";');
  const closeTab = (id) => call(`const t = vscode.window.tabGroups.all.flatMap((g) => g.tabs).find((x) => x.input instanceof vscode.TabInputCustom && x.input.uri.path.split("/")[1] === arg);
    if (t) await vscode.window.tabGroups.close(t); return true;`, id);
  await call('await vscode.commands.executeCommand("notifications.clearAll"); await vscode.commands.executeCommand("workbench.action.closeAllEditors"); return true;').catch(() => {});
  const channels = (v) => call('await vscode.workspace.getConfiguration("agentTower.chat").update("codex.channels", arg === null ? undefined : arg, vscode.ConfigurationTarget.Global); return true;', v);
  const hadChannels = await call('const i = vscode.workspace.getConfiguration("agentTower.chat").inspect("codex.channels"); return i && i.globalValue !== undefined ? i.globalValue : null;');
  const opened = [];
  try {
    await channels([{ name: 'Codex', program: process.execPath, args: [FAKE_CODEX] }]);
    for (const [agent, command] of AGENTS) {
      const was = await activeId();
      await call(`await vscode.commands.executeCommand(${JSON.stringify(command)}); return true;`).catch(() => {});
      const id = await until(async () => { const x = await activeId(); return x && x !== was ? x : null; }, 30000);
      if (!check(!!id, `a new ${agent} conversation opens in a tab`, id)) continue;
      opened.push(id);
      const chat = await frameWith(page, '#input', 30000, id);
      if (!check(!!chat, `its page loads (${agent})`)) continue;
      const seen = await until(async () => { const s = await chat.evaluate(readPage).catch(() => null); return s && s.ran && s.rules > 0 ? s : null; }, 30000, 300);
      const now = seen || await chat.evaluate(readPage).catch(() => null);
      const names = now ? now.names : [];
      console.log(`  note  page-files: the ${agent} page loaded ${names.length} files: ${names.map((n) => n.split('/').slice(-3).join('/')).join(', ')}`);
      check(!!seen && seen.agent === agent, `the ${agent} page's script runs and its style sheet applies`, now && { agent: now.agent, ran: now.ran, rules: now.rules });
      const besides = names.filter((n) => !BUNDLE.test(n));
      check(names.length - besides.length === 2 && besides.filter((n) => FONT.test(n)).length <= 1 && besides.every((n) => FONT.test(n) || PICTURE.test(n))
        && !names.some((n) => HELD.test(n)),
        `the ${agent} page asks for the bundle's style sheet and script, besides them at most the icon font and the pictures it shows, and none of the files the bundle holds`, names);
      if (agent === 'Claude Code') {
        /* With the page up its program would start, and VS Code first asks whether Claude Code trusts the folder: Cancel. */
        const trustBox = page.locator('.monaco-dialog-box', { hasText: TRUST });
        if (await until(async () => ((await trustBox.count()) > 0) || null, 10000)) await trustBox.locator('.monaco-button', { hasText: 'Cancel' }).first().click().catch(() => {});
        await shot('pf1-claude-page', { features: ['page files'], part: '#workbench\\.parts\\.editor',
          expect: 'A new Claude Code conversation\'s tab with its page drawn and styled from the package\'s one style sheet: with no Claude Code account in this run, the sign-in page, "Claude Code" and "How do you want to sign in?" over three choices, the first, Claude.ai subscription, filled in the accent colour, and a Cancel button under them.' });
      }
    }
  } finally {
    for (const id of opened) await closeTab(id).catch(() => {});
    await channels(hadChannels).catch(() => {});
  }
}

module.exports = { run, readPage };
