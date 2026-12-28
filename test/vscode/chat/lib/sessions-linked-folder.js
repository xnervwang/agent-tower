// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Step sessions-linked-folder of test/vscode/chat/run.js, on the fake backend: a window whose folder is reached through a
 * symbolic link, a directory junction on Windows, which needs no administrator's rights. Agent Tower's session list
 * passes the folder's real path, while a conversation started in the window names its folder through the link
 * (chat/src/host/engine-source.js listSessions). The step makes the folder and the link under the run's root, opens a
 * second window of this VS Code on the link and checks that the link's real path is another path and that the window
 * names its folder by the link, so that a run where neither holds fails rather than passes without the link. There a
 * new Claude Code conversation, on the stand-in claude program's channel, has a row in the session list with no badge
 * of another project. The channel setting is put back and the second window closed.
 */
const fs = require('fs');
const path = require('path');
const { CHAT } = require('./window');

const STAND_IN = path.join(__dirname, '..', 'helper', 'claude-stand-in.js');
const SOURCE = 'claude-code';
const SIDEBAR = '#workbench\\.parts\\.sidebar';
/* Two paths name the same folder when they are equal but for case on Windows and macOS. */
const fold = (p) => (process.platform === 'win32' || process.platform === 'darwin' ? p.toLowerCase() : p);
const same = (a, b) => fold(path.resolve(String(a))) === fold(path.resolve(String(b)));

/* `root`/linked-folder-real, and `root`/linked-folder leading to it. */
function makeLink(root) {
  const real = path.join(root, 'linked-folder-real');
  const link = path.join(root, 'linked-folder');
  fs.mkdirSync(real, { recursive: true });
  fs.writeFileSync(path.join(real, 'README.md'), '# Linked project\n');
  let there = false;
  try { there = !!fs.lstatSync(link); } catch (_) { there = false; }
  if (!there) fs.symlinkSync(real, link, process.platform === 'win32' ? 'junction' : 'dir');
  let resolved = '';
  try { resolved = fs.realpathSync.native(link); } catch (_) { resolved = ''; }
  return { real, link, resolved };
}

/* t: { call, check, shot, until, sleep, openWindow, root } */
async function run(t) {
  const { call, check, shot, until, sleep, openWindow, root } = t;
  if (!check(typeof openWindow === 'function', 'sessions-linked-folder: this run can open a second window')) return;
  const setting = (key, value) => call('await vscode.workspace.getConfiguration().update(arg.key, arg.value, vscode.ConfigurationTarget.Global); return true;', { key, value });
  const { real, link, resolved } = makeLink(root);
  if (!check(!!resolved && same(resolved, fs.realpathSync.native(real)) && !same(resolved, link),
    `sessions-linked-folder: ${link} leads to ${real}, whose real path is another path than the link's, so the step reaches a folder named through a link`,
    { link, real, resolved })) return;
  const was = await call('return vscode.workspace.getConfiguration().inspect("agentTower.chat.claude.channels").globalValue;');
  let b = null;
  try {
    await setting('agentTower.chat.claude.channels', [{ name: 'Stand-in', program: process.execPath, args: [STAND_IN], env: {} }]);
    /* Trusted as Claude Code records it, so that the conversation's page asks nothing. */
    const trust = await call(`const e = vscode.extensions.getExtension("xnervwang.agent-tower");
      const t = require(require("path").join(e.extensionPath, "src", "engines", "claude", "trust.js")).trustFolder(arg);
      return { trusted: t.trusted, key: t.key };`, link);
    check(!!trust && trust.trusted, 'sessions-linked-folder: the linked folder is trusted for Claude Code', trust);

    b = await openWindow({ name: 'sessions-linked', folder: link });
    const up = await until(() => b.call(`${CHAT} return !!(api && api.test);`).catch(() => false), 60000);
    if (!check(!!up, 'sessions-linked-folder: the second window opens with Agent Tower in it', up)) return;
    const named = await b.call('return (vscode.workspace.workspaceFolders || []).map((f) => f.uri.fsPath);');
    if (!check(Array.isArray(named) && named.length === 1 && same(named[0], link) && !same(named[0], resolved),
      `sessions-linked-folder: the second window names its folder by the link ${link}, not by its real path ${resolved}; otherwise this run does not reach a folder named through a link`,
      { named, link, resolved })) return;

    // L1. A new Claude Code conversation there, in a tab.
    const tabs = () => b.call(`return vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && x.input.viewType === "agentTower.chat.chat")
      .map((x) => ({ id: x.input.uri.path.split("/")[1], active: x.isActive }));`);
    const known = ((await tabs()) || []).map((x) => x.id);
    await b.call('return vscode.commands.executeCommand("agentTower.chat.newClaudeConversation");');
    const id = await until(async () => { const x = ((await tabs()) || []).find((y) => y.active && !known.includes(y.id)); return x ? x.id : null; }, 30000);
    if (!check(!!id, 'sessions-linked-folder: New Claude Code Conversation opens a tab in the second window', await tabs())) return;

    // L2. Its row in that window's session list: this project's, with no badge of another project.
    await b.call('await vscode.commands.executeCommand("workbench.view.extension.agentTowerSessions"); return true;');
    await sleep(500);
    const sl = await until(async () => {
      for (const f of b.page.frames()) { try { if (await f.evaluate(() => !!document.querySelector('.sl-root .sl-new'))) return f; } catch (_) { /* not that frame */ } }
      return null;
    }, 30000);
    if (!check(!!sl, 'sessions-linked-folder: the second window shows the session list')) return;
    const rowOf = () => sl.evaluate((key) => {
      const r = [...document.querySelectorAll('.sl-section:not([data-key="closed"]) .sl-row')].find((x) => x.dataset.key === key);
      if (!r) return null;
      return { title: (r.querySelector('.sl-title') || {}).textContent || '',
        badges: [...r.querySelectorAll('.sl-badge')].map((x) => ({ text: x.textContent, project: x.classList.contains('sl-project'), tooltip: x.title || '' })) };
    }, JSON.stringify([SOURCE, id])).catch(() => null);
    const row = await until(rowOf, 30000, 500);
    check(!!row, 'sessions-linked-folder: the new Claude Code conversation has a row in the session list', row);
    check(!!row && !row.badges.some((x) => x.project), 'sessions-linked-folder: and its row carries no badge of another project, as the folder named through the link is the window\'s own', row);
    await shot('sessions-linked-folder-1-row', { on: b.page, part: SIDEBAR, features: ['sessions-linked-folder'],
      expect: 'The session list in the side bar with a row "New conversation" marked with Claude Code\'s orange C, and nothing after its title but its time: no grey badge "linked-folder" or other project name.' });
  } finally {
    if (b) await b.close().catch(() => {});
    await setting('agentTower.chat.claude.channels', was === undefined ? undefined : was).catch(() => {});
  }
}

module.exports = { run };
