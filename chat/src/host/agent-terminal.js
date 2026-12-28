// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * An agent's program in a terminal of this window, started on its own: a new session of the program, not the
 * conversation it is opened from, which goes on in its page. Claude Code's Open Claude Code in Terminal
 * (claude-terminal.js), OpenCode's (opencode-terminal.js) and Codex's (codex-terminal.js) are this with the agent's
 * words, program and icon.
 *
 * open({ cwd, channel, location }) resolves to whether a terminal opened. `channel` names the channel of the
 * conversation it is opened from, and the channel the engine lists first stands in for one no longer there; without it
 * the user picks among the channels when there is more than one. `cwd` is the folder it starts in, when it is one.
 * `location` 'bottom' opens it in the panel; otherwise it opens beside the editor.
 *
 * The terminal runs the user's shell, and the program's command line is run in it once the shell reports its shell
 * integration, or typed into it after `sendAfterMs` when it never does. When that command line ends with exit code 0
 * the terminal closes, as it does after another run of the program there (a command line that starts with the
 * agent's `rerun` word) that ends so; ended any other way the shell stays, with what the program printed, and exit
 * code 127 (the shell could not start it) also says so in a notice. A shell that reports no shell integration never
 * says how the command ended, and its terminal stays. The command line is quoted for the shell: POSIX quoting outside
 * Windows; on Windows by the default shell VS Code gives (vscode.env.shell): PowerShell's & '...' for a program that
 * needs quoting, cmd's "...", POSIX quoting for bash-like shells.
 *
 *   vscode
 *   agent         { label, name, icon, rerun, pickTitle, noChannel, notFound, cannotStart(command), launch?, install? }:
 *                 the agent's name in notices and log lines (`label`), the terminal's name, its icon (a path under the
 *                 chat pages' folder as a list of names, or { light, dark } of two), the word a later run of the
 *                 program starts with, the title of the channel picker and the notices; `launch(channel, engine)`
 *                 gives { command, args, env } or null, the channel's program, arguments and environment where
 *                 there is none (launchOf, with the engine's program); `install`, an engine id: the notice that no
 *                 program was found (`notFound`) then has an Install <label> button, which runs
 *                 agentTower.installAgent with that id
 *   engine()      { channels(), program() } of the agent, or null where it is not available
 *   extensionPath the chat pages' folder, where images/ is; without it the tab has VS Code's own terminal icon
 *   log(line)     optional
 *   isFolder(p)   optional, for checks
 *   platform      optional, process.platform, for checks
 *   sendAfterMs   optional, how long to wait for the shell integration before typing the command line
 */
const fs = require('fs');
const path = require('path');
const noticeTime = require('../../../src/notice-time');
const { pick, launchOf } = require('../../../src/engines/channels');

/* VS Code's TerminalLocation.Panel, where the API object has no TerminalLocation. */
const PANEL = 1;
const folderOf = (p) => { try { return fs.statSync(p).isDirectory(); } catch (_) { return false; } };
const SEND_AFTER_MS = 3000;
/* The command that installs an agent's program, given the engine's id. */
const INSTALL_COMMAND = 'agentTower.installAgent';

/* The kind of shell a terminal of this window runs: 'posix', 'powershell' or 'cmd'. */
function shellKind(platform, shell) {
  if (platform !== 'win32') return 'posix';
  const base = String(shell || '').toLowerCase().replace(/.*[\\/]/, '').replace(/[. ]+$/, '').replace(/\.(exe|com|bat|cmd)$/, '');
  if (!base || base === 'powershell' || base === 'pwsh') return 'powershell';
  if (base === 'cmd') return 'cmd';
  if (['bash', 'sh', 'zsh', 'wsl', 'fish'].includes(base)) return 'posix';
  return 'cmd';
}

/* The command line that runs `command` with `args` in a shell of that kind. */
function commandLine(kind, command, args = []) {
  if (kind === 'powershell') {
    const plain = /^[A-Za-z0-9_./:\\=+-]+$/;
    const q = (w) => `'${String(w).replace(/['\u2018-\u201B]/g, (c) => c + c)}'`;
    const word = (w) => (w !== '' && plain.test(w) ? w : q(w));
    return [plain.test(command) ? command : `& ${q(command)}`, ...args.map(word)].join(' ');
  }
  if (kind === 'cmd') {
    const word = (w) => (w !== '' && /^[A-Za-z0-9_./:\\=@+,-]+$/.test(w) ? w : `"${String(w).replace(/"/g, '""')}"`);
    return [command, ...args].map(word).join(' ');
  }
  const word = (w) => (w !== '' && /^[A-Za-z0-9_./:=@+,-]+$/.test(w) ? w : `'${String(w).replace(/'/g, `'"'"'`)}'`);
  return [command, ...args].map(word).join(' ');
}

/* Whether a command line that ended with `code` in the terminal closes it: the one it was opened with, or another run
   of the program (a line starting with `rerun` and a space), that ended with exit code 0. */
const closesOn = (ran, line, code, rerun) => code === 0 && (ran === line || (!!rerun && ran.startsWith(`${rerun} `)));

/* The icon the terminal's tab gets, from `icon` under `extensionPath`. */
function iconOf(vscode, extensionPath, icon) {
  if (!extensionPath || !vscode.Uri || !icon) return undefined;
  const file = (names) => vscode.Uri.file(path.join(extensionPath, ...names));
  return Array.isArray(icon) ? file(icon) : { light: file(icon.light), dark: file(icon.dark) };
}

function createAgentTerminal({ vscode, agent, engine, extensionPath = '', log = () => {}, isFolder = folderOf, platform = process.platform, sendAfterMs = SEND_AFTER_MS }) {
  const warn = (text) => { Promise.resolve(noticeTime.warning(vscode, text)).catch(() => {}); return false; };
  /* The notice that no program was found, with Install <label> where the agent names the engine to install; the button
     runs the install, which then goes on by itself. */
  const notFound = () => {
    const install = typeof agent.install === 'string' ? agent.install : '';
    if (!install) return warn(agent.notFound);
    const button = `Install ${agent.label}`;
    Promise.resolve(noticeTime.warning(vscode, agent.notFound, button))
      .then((picked) => (picked === button ? vscode.commands.executeCommand(INSTALL_COMMAND, install) : undefined))
      .catch((err) => log(`${agent.label} in a terminal: installing it failed: ${err && err.message ? err.message : err}`));
    return false;
  };
  const iconPath = iconOf(vscode, extensionPath, agent.icon);
  const label = agent.label;
  const launch = typeof agent.launch === 'function' ? agent.launch
    : async (c, e) => launchOf(c, { program: await e.program(), args: [], baseEnv: {} });
  return {
    async open({ cwd = '', channel = '', location = '' } = {}) {
      let e = null;
      try { e = engine(); } catch (_) { e = null; }
      if (!e) return warn(`${label} is not available here.`);
      let channels = [];
      try { channels = (e.channels() || []).filter((c) => c && typeof c.name === 'string'); } catch (_) { channels = []; }
      if (!channels.length) return warn(agent.noChannel);
      const named = typeof channel === 'string' ? channel.trim() : '';
      let c = channels[0];
      if (named) c = pick(channels, named);
      else if (channels.length > 1) {
        const p = await vscode.window.showQuickPick(channels.map((x) => ({ label: x.name, description: [x.program, ...(x.args || [])].filter(Boolean).join(' ') })),
          { title: agent.pickTitle });
        if (!p) return false;
        c = pick(channels, p.label);
      }
      let l = null;
      try {
        l = await launch({ ...c, args: Array.isArray(c.args) ? c.args : [], env: c.env && typeof c.env === 'object' ? c.env : {} }, e);
      } catch (err) {
        log(`${label} in a terminal: ${err && err.message ? err.message : err}`);
        l = null;
      }
      if (!l) return notFound();
      const folder = typeof cwd === 'string' && path.isAbsolute(cwd) && isFolder(cwd) ? cwd : undefined;
      const where = location === 'bottom' ? (vscode.TerminalLocation ? vscode.TerminalLocation.Panel : PANEL) : { viewColumn: vscode.ViewColumn.Beside };
      const line = commandLine(shellKind(platform, vscode.env && vscode.env.shell), l.command, l.args);
      const t = vscode.window.createTerminal({ name: agent.name, ...(iconPath ? { iconPath } : {}), env: l.env, ...(folder ? { cwd: folder } : {}), location: where, isTransient: true });
      const subs = [];
      const on = (event, fn) => { if (typeof event === 'function') { try { subs.push(event(fn)); } catch (_) { /* an older VS Code */ } } };
      let sent = false;
      const run = (how) => { if (sent) return; sent = true; try { how(); } catch (err) { log(`${label} in a terminal: ${err && err.message ? err.message : err}`); } };
      on(vscode.window.onDidChangeTerminalShellIntegration, (ev) => {
        if (ev && ev.terminal === t && ev.shellIntegration) run(() => ev.shellIntegration.executeCommand(line));
      });
      const timer = setTimeout(() => { if (!t.shellIntegration) run(() => t.sendText(line)); }, sendAfterMs);
      on(vscode.window.onDidEndTerminalShellExecution, (ev) => {
        if (!ev || ev.terminal !== t) return;
        const ran = ev.execution && ev.execution.commandLine ? String(ev.execution.commandLine.value || '').trim() : '';
        if (closesOn(ran, line, ev.exitCode, agent.rerun)) {
          log(`${label} in a terminal closed after ${ran === line ? 'its command' : `another ${agent.rerun} command`} ended with exit code 0`);
          t.dispose();
        } else if (ev.exitCode === 127 && ran === line) {
          log(`${label} in a terminal kept open: its command ended with exit code 127 (the shell could not start it)`);
          warn(agent.cannotStart(l.command));
        }
      });
      on(vscode.window.onDidCloseTerminal, (x) => {
        if (x !== t) return;
        clearTimeout(timer);
        for (const d of subs.splice(0)) { try { d.dispose(); } catch (_) { /* gone */ } }
      });
      t.show(false);
      log(`${label} in a terminal on ${c.name}${folder ? ` in ${folder}` : ''}: ${line}`);
      return true;
    },
  };
}

module.exports = { createAgentTerminal, shellKind, commandLine, closesOn, SEND_AFTER_MS, PANEL, INSTALL_COMMAND };
