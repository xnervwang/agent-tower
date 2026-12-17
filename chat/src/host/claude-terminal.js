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
 * As Claude Code's, the terminal runs the user's shell, and the program's command line is run in it once the shell
 * reports its shell integration, or typed into it after `sendAfterMs` when it never does. When that command line ends
 * with exit code 0 the terminal closes, as it does after another `claude ...` run there that ends so; ended any other
 * way the shell stays, with what the program printed, and exit code 127 (the shell could not start it) also says so in
 * a notice. A shell that reports no shell integration never says how the command ended, and its terminal stays.
 * The command line is quoted for the shell: POSIX quoting outside Windows; on Windows by the default shell VS Code
 * gives (vscode.env.shell): PowerShell's & '...' for a program that needs quoting, cmd's "...", POSIX quoting for
 * bash-like shells.
 * The terminal's tab shows Claude Code's logo, as the panel's terminal does (its resources/claude-logo.svg, packed here
 * as images/logos/claude.svg).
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
const SEND_AFTER_MS = 3000;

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

/* Whether a command line that ended with `code` in the terminal closes it: the one it was opened with, or another
   claude run, that ended with exit code 0. */
const closesOn = (ran, line, code) => code === 0 && (ran === line || ran.startsWith('claude '));

/* The tab's icon under the chat pages' folder. */
const ICON = ['images', 'logos', 'claude.svg'];

function createClaudeTerminal({ vscode, engine, extensionPath = '', log = () => {}, isFolder = folderOf, platform = process.platform, sendAfterMs = SEND_AFTER_MS }) {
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
      const line = commandLine(shellKind(platform, vscode.env && vscode.env.shell), l.command, l.args);
      const t = vscode.window.createTerminal({ name: NAME, ...(iconPath ? { iconPath } : {}), env: l.env, ...(folder ? { cwd: folder } : {}), location: where, isTransient: true });
      const subs = [];
      const on = (event, fn) => { if (typeof event === 'function') { try { subs.push(event(fn)); } catch (_) { /* an older VS Code */ } } };
      let sent = false;
      const run = (how) => { if (sent) return; sent = true; try { how(); } catch (err) { log(`Claude Code in a terminal: ${err && err.message ? err.message : err}`); } };
      on(vscode.window.onDidChangeTerminalShellIntegration, (ev) => {
        if (ev && ev.terminal === t && ev.shellIntegration) run(() => ev.shellIntegration.executeCommand(line));
      });
      const timer = setTimeout(() => { if (!t.shellIntegration) run(() => t.sendText(line)); }, sendAfterMs);
      on(vscode.window.onDidEndTerminalShellExecution, (ev) => {
        if (!ev || ev.terminal !== t) return;
        const ran = ev.execution && ev.execution.commandLine ? String(ev.execution.commandLine.value || '').trim() : '';
        if (closesOn(ran, line, ev.exitCode)) {
          log(`Claude Code in a terminal closed after ${ran === line ? 'its command' : 'another claude command'} ended with exit code 0`);
          t.dispose();
        } else if (ev.exitCode === 127 && ran === line) {
          log('Claude Code in a terminal kept open: its command ended with exit code 127 (the shell could not start it)');
          warn(`The terminal could not start ${l.command}. Set the program of the channel in the settings.`);
        }
      });
      on(vscode.window.onDidCloseTerminal, (x) => {
        if (x !== t) return;
        clearTimeout(timer);
        for (const d of subs.splice(0)) { try { d.dispose(); } catch (_) { /* gone */ } }
      });
      t.show(false);
      log(`Claude Code in a terminal on ${c.name}${folder ? ` in ${folder}` : ''}: ${line}`);
      return true;
    },
  };
}

module.exports = { createClaudeTerminal, shellKind, commandLine, COMMAND, NAME, SEND_AFTER_MS, ICON };
