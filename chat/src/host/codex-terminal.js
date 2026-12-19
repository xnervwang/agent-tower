// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Open a New Codex Session in Terminal (agentTower.chat.openCodexInTerminal): Codex's interactive program in a terminal,
 * as Open Claude Code in Terminal starts claude (claude-terminal.js), since Codex's own VS Code extension has no such
 * command. A new codex starts with no session argument, which opens on a new session: not the conversation it is
 * opened from, which goes on in its page. It starts as the channel starts Codex (its program, arguments and
 * environment, CODEX_HOME among them), in the folder given; the terminal is named Codex and its tab shows the logo
 * Codex's extension draws for its own commands (resources/blossom-black.svg in a light theme and blossom-white.svg in
 * a dark one, packed here as images/logos/codex.svg and codex-white.svg). The terminal itself, its shell, its command
 * line and when it closes are agent-terminal.js's.
 *
 * A codex whose help lists `--no-daemon` gets it: such a codex otherwise hands the session to the machine's shared
 * background server, starting one that goes on after the terminal closes, and the codex packed in Codex's extension,
 * which a channel naming no program starts, refuses to start without the option. Its help is read once for each
 * command opened, from `codex --help` with the channel's arguments and environment; an older codex, which has no such
 * server, gets no option. On Windows npm's codex.cmd is read through the codex.exe it runs, which can be started without
 * a shell (src/engines/codex/index.js cmdTarget).
 *
 *   vscode
 *   engine()      the Codex engine as src/engines/index.js engines() lists it: { id, label, channels(), program() }, or null
 *   help(command, args, env)  optional, Promise of what `command args` prints to stdout, for checks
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

/* Whether a help text lists the option. */
const listsNoDaemon = (text) => new RegExp(`(^|\\s)${NO_DAEMON}(\\s|$)`, 'm').test(String(text || ''));

function createCodexTerminal({ engine, help = readHelp, platform = process.platform, log = () => {}, ...opts }) {
  /* The program to read the help of: on Windows a .cmd launcher is read through its codex.exe. */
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
