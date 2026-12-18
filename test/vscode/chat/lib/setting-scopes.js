// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The scope of the chat settings that Claude Code's own panel has under the same names, for test/vscode/chat/run.js:
 * VS Code refuses a workspace value for attachOpenFile, attachSelection, contextUsageThreshold, escapeStops,
 * promptSuggestions and showFixActions, which hold one value for the machine as Claude Code's do, and takes one for
 * lockEditorGroups, openSessionsInActiveGroup and spinnerVerbs, which a workspace can set as it can Claude Code's. The
 * workspace values written are taken out again.
 */
const MACHINE = ['attachOpenFile', 'attachSelection', 'contextUsageThreshold', 'escapeStops', 'promptSuggestions', 'showFixActions'];
const WORKSPACE = { lockEditorGroups: false, openSessionsInActiveGroup: true, spinnerVerbs: { mode: 'append', verbs: ['Pondering'] } };
const VALUES = { attachOpenFile: false, attachSelection: false, contextUsageThreshold: 40, escapeStops: false, promptSuggestions: false, showFixActions: false };

/* t: { page, call, check, shot, until, sleep } */
async function run(t) {
  const { call, check, shot, sleep } = t;
  /* Writes `value` for `key` in the workspace settings: { ok, error, workspace } with the workspace value read back. */
  const inWorkspace = (key, value) => call(`const c = vscode.workspace.getConfiguration("agentTower.chat");
    let ok = true, error = "";
    try { await c.update(arg.key, arg.value, vscode.ConfigurationTarget.Workspace); } catch (e) { ok = false; error = String((e && e.message) || e).slice(0, 300); }
    const i = vscode.workspace.getConfiguration("agentTower.chat").inspect(arg.key);
    return { ok, error, workspace: i ? i.workspaceValue : undefined };`, { key, value });
  const unset = (key) => call('await vscode.workspace.getConfiguration("agentTower.chat").update(arg, undefined, vscode.ConfigurationTarget.Workspace); return true;', key).catch(() => false);
  const refused = {};
  for (const k of MACHINE) refused[k] = await inWorkspace(k, VALUES[k]);
  check(MACHINE.every((k) => !refused[k].ok && refused[k].workspace === undefined),
    'VS Code takes no workspace value for agentTower.chat.attachOpenFile, attachSelection, contextUsageThreshold, escapeStops, promptSuggestions or showFixActions: one value for the machine, as Claude Code\'s own', refused);
  const taken = {};
  try {
    for (const [k, v] of Object.entries(WORKSPACE)) taken[k] = await inWorkspace(k, v);
    check(Object.entries(WORKSPACE).every(([k, v]) => taken[k].ok && JSON.stringify(taken[k].workspace) === JSON.stringify(v)),
      'a workspace can set agentTower.chat.lockEditorGroups, openSessionsInActiveGroup and spinnerVerbs, as it can Claude Code\'s own', taken);
    await call('await vscode.commands.executeCommand("workbench.action.openWorkspaceSettings", { query: "agentTower.chat.lockEditorGroups" }); return true;').catch(() => false);
    await sleep(1500);
    await shot('setting-scopes-01-workspace', { features: ['setting scopes'], part: '#workbench\\.parts\\.editor',
      expect: 'VS Code\'s Settings editor opened for the workspace, searched for agentTower.chat.lockEditorGroups: "Agent Tower › Chat: Lock Editor Groups" with its box unticked and "Open Sessions In Active Group" with its box ticked, each with a bar at its left that marks it as set here.' });
  } finally {
    for (const k of [...MACHINE, ...Object.keys(WORKSPACE)]) await unset(k);
    await call('await vscode.commands.executeCommand("workbench.action.closeActiveEditor"); return true;').catch(() => false);
  }
}

module.exports = { run };
