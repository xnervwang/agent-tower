// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Where Agent Tower keeps what it remembers in VS Code's own storage, for test/vscode/chat/run.js, after the steps before
 * it have used the window: every key of the extension's global state (kept by this VS Code for all its windows) and of
 * its workspace state (one per workspace) is one GLOBAL or WORKSPACE names, in that store and not the other; the Amazon
 * Bedrock key is in neither, as it belongs in VS Code's secret storage; and the work plan plugin's copies for Claude
 * Code and Codex are in one folder for the whole machine, ~/.agent-tower/marketplace. A key Agent Tower starts keeping
 * fails the step until it is listed here, with where it belongs: the list is the one q4-scope's table of each state's
 * scope was made from.
 */
const fs = require('fs');
const path = require('path');

/* Kept for every window of this VS Code. */
const GLOBAL = Object.freeze([
  /^agentTower\.timeZone$/, /^agentTower\.chat\.timeZone$/, /^agentTower\.chat\.sound$/, /^claude\.(thinkingLevel|lastPermissionMode)$/,
  /^agentTower\.chat\.keptDraft:/, /^agentTower\.chat\.peerOrder:/, /^agentTower\.chat\.ideContext$/, /^agentTower\.sessions\.lastNew$/, /^agentTower\.chat\.conversationViews$/,
  /^agentTower\.(updateOffered|hadDependents|toldAlone|oldExtensionsKept|webviewLimitAsked|tokenModeStart|officialButtonsTold|viewsReloadTold)$/,
  /^agentTower\.chat\.(plusSettingsTaken|renamedSettingsTaken|openCodeWanted|openCodeRecentModels|openCodeModel|chromeExtensionNoticeDismissed|antigravityPruneNoticeVersions)$/,
  /^agentTower\.chat\.openCodeEfforts$/,
  /^agentTower\.chat\.(codexRecentModels|codexModelUpgradeDecisions|codexKeepManualApprovals|codexSafetyBufferingOff|codexSignInSeen)$/,
  /^agentTower\.chat\.(claudePromptHistory|openCodePromptHistory|codexPromptRecall|messageSent)$/,
  /^agentTower\.scheduledTasks\.(told|autostart|launcherSeen)$/, /^agentTower\.globalConversations\.view$/,
]);
/* Kept for this workspace. */
const WORKSPACE = Object.freeze([
  /^agentTower\.sessions\.(closed|closedCarried)$/, /^agentTower\.chat\.autoEdit$/, /^agentTower\.chat\.unseenReplies$/,
  /^agentTower\.chat\.(sidebarConversation|sidebarStandby|tabHeirs|window|windowSession|toldWorkPlanNeedsOpenCode2|plusSettingsTakenHere|renamedSettingsTakenHere)$/,
  /^chat\.knownCommands\./, /^officialTabs\.(offered|oldExtensionsSeen|keptBy|pending)$/, /^agentTower\.dependencyGraph\.positions$/,
  /^agentTower\.scheduledTasks\.folded$/,
]);
const SECRET = 'agentTower.chat.bedrock.apiKey';
const EDITOR = '#workbench\\.parts\\.editor';

/* t: { check, shot, call, ext, home } where ext() runs code with the chat pages' test handle (api.test) and home is the run's home. */
async function run(t) {
  const { check } = t;
  const keys = await t.ext('return api.test.storeKeys();').catch((e) => ({ error: e.message }));
  check(!!keys && Array.isArray(keys.global) && Array.isArray(keys.workspace), "the extension's global and workspace state list their keys", keys);
  if (!keys || !Array.isArray(keys.global)) return;
  const of = (list, k) => list.some((re) => re.test(k));
  const misplaced = [
    ...keys.global.filter((k) => !of(GLOBAL, k)).map((k) => [k, 'global state', of(WORKSPACE, k) ? 'belongs in the workspace state' : 'not listed']),
    ...keys.workspace.filter((k) => !of(WORKSPACE, k)).map((k) => [k, 'workspace state', of(GLOBAL, k) ? 'belongs in the global state' : 'not listed']),
  ];
  check(!misplaced.length, 'each key is kept where the table of states says: what holds for every window in the global state, what is this workspace\'s in its own', misplaced);
  check(keys.global.length > 0 && keys.workspace.length > 0, 'the steps before this one left keys in both', { global: keys.global.length, workspace: keys.workspace.length });
  check(![...keys.global, ...keys.workspace].includes(SECRET), 'the Amazon Bedrock key is in neither: it belongs in the secret storage');
  /* A picture of what was read: the keys of each store, in an editor tab of its own, put away without saving. */
  const text = `Global state\n${[...keys.global].sort().map((k) => `  ${k}`).join('\n')}\n\nWorkspace state\n${[...keys.workspace].sort().map((k) => `  ${k}`).join('\n')}\n`;
  await t.call('const d = await vscode.workspace.openTextDocument({ content: arg, language: "plaintext" }); await vscode.window.showTextDocument(d, { preview: false }); return true;', text).catch(() => {});
  await t.shot('state-stores-01', { features: ['state-stores'], part: EDITOR,
    expect: 'An editor tab of plain text: a line "Global state" with keys of Agent Tower indented under it, an empty line, then "Workspace state" with its keys indented under it. No error.' });
  await t.call('await vscode.commands.executeCommand("workbench.action.revertAndCloseActiveEditor"); return true;').catch(() => {});
  const market = path.join(t.home, '.agent-tower', 'marketplace');
  const plugins = ['claude', 'codex'].filter((a) => fs.existsSync(path.join(market, a)));
  if (plugins.length) check(true, `the work plan plugin's copies for ${plugins.join(' and ')} are in one folder for the whole machine, ${market}`);
  else console.log(`  note  no work plan plugin was copied into ${market} in this run, so where its copies go is not checked`);
}

module.exports = { run, GLOBAL, WORKSPACE };
