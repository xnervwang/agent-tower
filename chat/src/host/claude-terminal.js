// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Open Claude Code in Terminal (agentTower.chat.openClaudeInTerminal), as Claude Code's panel has it: its command
 * menu's Open Claude in Terminal and its Open in Terminal command. A new claude starts in a terminal of this window,
 * with no arguments of its own: a session of its own, not this conversation's, which goes on in its page while the one
 * in the terminal writes its own transcript. It starts as the channel starts the program (its program, arguments and
 * environment), in the folder given.
 *
 * open({ cwd, channel, location }) resolves to whether a terminal opened. `channel` names the channel of the
 * conversation it is opened from, and the channel the settings list first stands in for one no longer there; without
 * it the user picks among the channels when there is more than one. `cwd` is the folder it starts in, when it is one.
 * `location` 'bottom' opens it in the panel, as the command menu's row does; otherwise it opens beside the editor, as
 * the command does from the Command Palette.
 *
 * The terminal's tab shows Claude Code's logo, as the panel's terminal does (its resources/claude-logo.svg, packed here
 * as images/logos/claude.svg).
 *
 *   vscode
 *   engine()      the Claude Code engine as src/engines/index.js engines() lists it: { id, label, channels(), program() },
 *                 or null
 *   extensionPath the chat pages' folder, where images/ is; without it the tab has VS Code's own terminal icon
 *   log(line)     optional
 *   isFolder(p)   optional, for checks
 */
const fs = require('fs');
const path = require('path');
const noticeTime = require('../shared/notice-time');
const { pick, launchOf } = require('../../../src/engines/channels');

const COMMAND = 'agentTower.chat.openClaudeInTerminal';
/* The terminal's name, as Claude Code's panel names it. */
const NAME = 'Claude Code';
/* VS Code's TerminalLocation.Panel, where the API object has no TerminalLocation. */
const PANEL = 1;
const folderOf = (p) => { try { return fs.statSync(p).isDirectory(); } catch (_) { return false; } };
/* The tab's icon under the chat pages' folder. */
const ICON = ['images', 'logos', 'claude.svg'];

function createClaudeTerminal({ vscode, engine, extensionPath = '', log = () => {}, isFolder = folderOf }) {
  const warn = (text) => { Promise.resolve(noticeTime.warning(vscode, text)).catch(() => {}); return false; };
  const iconPath = extensionPath && vscode.Uri ? vscode.Uri.file(path.join(extensionPath, ...ICON)) : undefined;
  return {
    async open({ cwd = '', channel = '', location = '' } = {}) {
      let e = null;
      try { e = engine(); } catch (_) { e = null; }
      if (!e) return warn('Claude Code is not available here.');
      let channels = [];
      try { channels = (e.channels() || []).filter((c) => c && typeof c.name === 'string'); } catch (_) { channels = []; }
      if (!channels.length) return warn('Claude Code has no channel in the settings.');
      const named = typeof channel === 'string' ? channel.trim() : '';
      let c = channels[0];
      if (named) c = pick(channels, named);
      else if (channels.length > 1) {
        const p = await vscode.window.showQuickPick(channels.map((x) => ({ label: x.name, description: [x.program, ...(x.args || [])].filter(Boolean).join(' ') })),
          { title: 'Open Claude Code in Terminal: choose a channel' });
        if (!p) return false;
        c = pick(channels, p.label);
      }
      const l = launchOf({ ...c, args: Array.isArray(c.args) ? c.args : [], env: c.env && typeof c.env === 'object' ? c.env : {} }, { program: await e.program(), args: [], baseEnv: {} });
      if (!l) return warn('Claude Code was not found. Set the program of the channel in the settings.');
      const folder = typeof cwd === 'string' && path.isAbsolute(cwd) && isFolder(cwd) ? cwd : undefined;
      const where = location === 'bottom' ? (vscode.TerminalLocation ? vscode.TerminalLocation.Panel : PANEL) : { viewColumn: vscode.ViewColumn.Beside };
      const t = vscode.window.createTerminal({ name: NAME, ...(iconPath ? { iconPath } : {}), shellPath: l.command, shellArgs: l.args, env: l.env, ...(folder ? { cwd: folder } : {}),
        location: where, isTransient: true });
      t.show(false);
      log(`Claude Code in a terminal on ${c.name}${folder ? ` in ${folder}` : ''}: ${l.command} ${l.args.join(' ')}`);
      return true;
    },
  };
}

module.exports = { createClaudeTerminal, COMMAND, NAME, ICON };
