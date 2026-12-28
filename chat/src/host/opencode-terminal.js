// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Open a New opencode Session in Terminal (agentTower.chat.openOpenCodeInTerminal), as OpenCode's own VS Code extension
 * opens opencode (its Open opencode in new tab): a new opencode in a terminal beside the editor, named opencode, with
 * the extension's logo on its tab (its images/button-dark.svg in a light theme and images/button-light.svg in a dark
 * one, packed here as images/logos/opencode-button-*.svg) and OPENCODE_CALLER set to vscode. It is a session of its
 * own, not the conversation it is opened from: opencode started with no session argument opens on a new session. The
 * terminal itself, its shell, its command line and when it closes are agent-terminal.js's.
 *
 * It starts the OpenCode this extension's conversations run (found(): agentTower.chat.opencode.path, else the one
 * found as the backend finds it) with the environment the settings give them (env(): agentTower.chat.opencode.environment
 * and the Bedrock settings), autoupdate off as for every OpenCode this extension starts. OpenCode 2 with no
 * `--standalone` would hand the session to the machine's shared background service: one started earlier, with
 * whatever environment that had, or a new one, which goes on after the terminal closes; with it the session runs on a
 * server of its own that has this environment and ends with the terminal. OpenCode 1 has no such service and gets no
 * argument.
 *
 *   vscode
 *   found()       Promise of what the backend found of OpenCode ({ path, version }, as detect() gives it), or null
 *   env()         the environment the settings give OpenCode
 *   extensionPath the chat pages' folder, where images/ is
 *   log, isFolder, platform, sendAfterMs   as agent-terminal.js takes them
 */
const { createAgentTerminal } = require('./agent-terminal');

const COMMAND = 'agentTower.chat.openOpenCodeInTerminal';
/* The terminal's name, as OpenCode's extension names it. */
const NAME = 'opencode';
const ICON = Object.freeze({ light: ['images', 'logos', 'opencode-button-dark.svg'], dark: ['images', 'logos', 'opencode-button-light.svg'] });
/* What OpenCode's extension sets for the opencode it starts, and what this extension sets for every OpenCode it starts. */
const CALLER = Object.freeze({ OPENCODE_CALLER: 'vscode', OPENCODE_DISABLE_AUTOUPDATE: '1' });
/* OpenCode has no channels: its one program and environment come from the settings. */
const ONLY = Object.freeze({ name: 'OpenCode', program: '', args: [], env: {} });

/* The arguments opencode gets for OpenCode `version`: `--standalone` on 2.x. */
const argsFor = (version) => (version && Number(version.major) >= 2 ? ['--standalone'] : []);

function createOpenCodeTerminal({ found, env = () => ({}), ...opts }) {
  const agent = {
    label: 'OpenCode',
    name: NAME,
    icon: ICON,
    rerun: 'opencode',
    pickTitle: 'Open a New opencode Session in Terminal',
    noChannel: 'OpenCode is not available here.',
    notFound: 'OpenCode was not found. Set the path of opencode in the settings, or install OpenCode.',
    /* The agent Install an Agent installs from that notice. */
    install: 'opencode',
    cannotStart: (command) => `The terminal could not start ${command}. Set the path of opencode in the settings.`,
    launch: async () => {
      const f = await found();
      if (!f || typeof f.path !== 'string' || !f.path) return null;
      let extra = {};
      try { extra = env() || {}; } catch (_) { extra = {}; }
      return { command: f.path, args: argsFor(f.version), env: { ...extra, ...CALLER } };
    },
  };
  return createAgentTerminal({ ...opts, agent, engine: () => ({ channels: () => [ONLY], program: async () => '' }) });
}

module.exports = { createOpenCodeTerminal, argsFor, COMMAND, NAME, ICON, CALLER };
