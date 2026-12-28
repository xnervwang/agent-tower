// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Open Claude Code in Terminal (agentTower.chat.openClaudeInTerminal), as Claude Code's panel has it: its command
 * menu's Open Claude in Terminal and its Open in Terminal command. A new claude starts in a terminal of this window,
 * with no arguments of its own: a session of its own, not this conversation's, which goes on in its page while the one
 * in the terminal writes its own transcript. It starts as the channel starts the program (its program, arguments and
 * environment), in the folder given. agent-terminal.js opens the terminal and decides its shell, its command line and
 * when it closes.
 *
 * open({ cwd, channel, location }) resolves to whether a terminal opened. `channel` names the channel of the
 * conversation it is opened from, and the channel the settings list first stands in for one no longer there; without
 * it the user picks among the channels when there is more than one. `cwd` is the folder it starts in, when it is one.
 * `location` 'bottom' opens it in the panel, as the command menu's row does; otherwise it opens beside the editor, as
 * the command does from the Command Palette.
 *
 * Like Claude Code's terminal, it closes once claude, or another `claude ...` run in it, ends with exit code 0. The
 * terminal tab shows Claude Code's logo, like the panel's terminal (its resources/claude-logo.svg, packed here as
 * images/logos/claude.svg). Where a channel names no program and none is found, the warning that says so has an
 * Install Claude Code button (agent-terminal.js `install`).
 *
 *   vscode
 *   engine()      the Claude Code engine as src/engines/index.js engines() lists it: { id, label, channels(), program() },
 *                 or null
 *   extensionPath the chat pages' folder, where images/ is; without it the tab has VS Code's own terminal icon
 *   log(line)     optional
 *   isFolder(p)   optional, for checks
 *   platform      optional, process.platform, for checks
 *   sendAfterMs   optional, how long to wait for the shell integration before typing the command line
 */
const { createAgentTerminal, shellKind, commandLine, SEND_AFTER_MS } = require('./agent-terminal');

const COMMAND = 'agentTower.chat.openClaudeInTerminal';
/* The terminal's name, as Claude Code's panel names it. */
const NAME = 'Claude Code';
const ICON = ['images', 'logos', 'claude.svg'];
const AGENT = Object.freeze({
  label: 'Claude Code',
  name: NAME,
  icon: ICON,
  rerun: 'claude',
  pickTitle: 'Open Claude Code in Terminal: choose a channel',
  noChannel: 'Claude Code has no channel in the settings.',
  notFound: 'Claude Code was not found. Install it, or set the program of the channel in the settings.',
  install: 'claude',
  cannotStart: (command) => `The terminal could not start ${command}. Set the program of the channel in the settings.`,
});

function createClaudeTerminal(opts) {
  return createAgentTerminal({ ...opts, agent: AGENT });
}

module.exports = { createClaudeTerminal, shellKind, commandLine, COMMAND, NAME, SEND_AFTER_MS, ICON };
