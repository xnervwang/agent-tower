// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Open a New Codex Session in Terminal (agentTower.chat.openCodexInTerminal) runs codex interactively in a terminal, as
 * Open Claude Code in Terminal does for claude (claude-terminal.js); Codex's own VS Code extension has no such command.
 * codex starts with no session argument, so it opens a new session rather than the conversation it was opened
 * from, which carries on in its page. It starts with the channel's program, arguments and environment (CODEX_HOME among
 * them), in the folder given. The terminal is named Codex, and its tab shows the logo
 * Codex's extension draws for its own commands (resources/blossom-black.svg in a light theme and blossom-white.svg in
 * a dark one, packed here as images/logos/codex.svg and codex-white.svg). The terminal itself, its shell, its command
 * line and when it closes are agent-terminal.js's.
 *
 * codex is given `--no-daemon` when its help lists that option. Without it, such a codex hands the session to the
 * machine's shared background server, starting one that outlives the terminal, and the codex packed in Codex's
 * extension (the one a channel with no program runs) does not start at all. Its help is read once for each
 * command opened, from `codex --help` with the channel's arguments and environment; an older codex, which has no such
 * server, gets no option. On Windows npm's codex.cmd is read through the codex.exe it runs, which can be started without
 * a shell (src/engines/codex/index.js cmdTarget).
 *
 *   vscode
 *   engine()      the Codex engine as src/engines/index.js engines() lists it: { id, label, channels(), program() }, or null
 *   help(command, args, env)  optional, replaces readHelp() in tests
 *   extensionPath the chat pages' folder, where images/ is
 *   log, isFolder, platform, sendAfterMs   as agent-terminal.js takes them
 */
const childProcess = require('child_process');
const { launchOf } = require('../../../src/engines/channels');
const { createAgentTerminal } = require('./agent-terminal');

const COMMAND = 'agentTower.chat.openCodexInTerminal';
const NAME = 'Codex';
const ICON = Object.freeze({ light: ['images', 'logos', 'codex.svg'], dark: ['images', 'logos', 'codex-white.svg'] });
const NO_DAEMON = '--no-daemon';
/* How long codex --help may take. */
const HELP_MS = 5000;

/* What `command args` prints to stdout, or '' when it cannot be run within HELP_MS. */
function readHelp(command, args, env) {
  return new Promise((resolve) => {
    try {
      childProcess.execFile(command, args, { env: { ...process.env, ...env }, timeout: HELP_MS, maxBuffer: 1024 * 1024, windowsHide: true },
        (err, stdout) => resolve(typeof stdout === 'string' ? stdout : ''));
    } catch (_) { resolve(''); }
  });
}

const listsNoDaemon = (text) => new RegExp(`(^|\\s)${NO_DAEMON}(\\s|$)`, 'm').test(String(text || ''));

function createCodexTerminal({ engine, help = readHelp, platform = process.platform, log = () => {}, ...opts }) {
  const readable = (command) => {
    if (platform !== 'win32' || !/\.cmd$/i.test(command)) return command;
    try { return require('../../../src/engines/codex').cmdTarget(command) || ''; } catch (_) { return ''; }
  };
  const agent = {
    label: 'Codex',
    name: NAME,
    icon: ICON,
    rerun: 'codex',
    pickTitle: 'Open a New Codex Session in Terminal: choose a channel',
    noChannel: 'Codex has no channel in the settings.',
    notFound: 'Codex was not found. Set the program of the channel in the settings.',
    /* The agent Install an Agent installs from that notice. */
    install: 'codex',
    cannotStart: (command) => `The terminal could not start ${command}. Set the program of the channel in the settings.`,
    launch: async (c, e) => {
      const l = launchOf(c, { program: await e.program(), args: [], baseEnv: {} });
      if (!l) return null;
      const target = readable(l.command);
      const text = target ? await help(target, [...l.args, '--help'], l.env) : '';
      const daemon = listsNoDaemon(text);
      log(`Codex in a terminal: ${target || l.command} ${daemon ? `lists ${NO_DAEMON}, which it gets` : `does not list ${NO_DAEMON}`}`);
      return daemon ? { ...l, args: [...l.args, NO_DAEMON] } : l;
    },
  };
  return createAgentTerminal({ ...opts, platform, log, agent, engine });
}

module.exports = { createCodexTerminal, listsNoDaemon, readHelp, COMMAND, NAME, ICON, NO_DAEMON, HELP_MS };
