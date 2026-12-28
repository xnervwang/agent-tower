// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The terminal an agent's install command runs in (src/host/agent-install.js): a terminal of this window named
 * "Install <name>", in the panel, in front, where the command its makers give runs as they write it, pipe and all, so
 * that the user sees what it downloads and what it says. A command that only PowerShell runs (`irm ... | iex`) gets
 * Windows PowerShell there whatever the default shell is. On Windows the terminal's PATH starts with Windows's own
 * System32 folder, whose tools the makers' scripts expect: Codex's install.ps1 unpacks its download with `tar`, which
 * there is Windows's own, while a VS Code started from Git Bash has Git's GNU tar ahead of it on PATH, which reads the C:
 * of the archive's path as a host to connect to and fails. That PATH is made from `env`, the window's environment (this
 * process's by default).
 *
 * The command is run once the shell reports its shell integration, which says when the command ends and with which
 * exit code. A shell that reports none within `sendAfterMs` has the command typed into it instead, and never says
 * when it ends: then found() is asked every `pollMs` whether the program is there now, for at most `waitMs`. Meanwhile
 * a notification says the agent is being installed, with Cancel. The terminal stays open in every case, with what the
 * command printed.
 *
 *   createInstallTerminal({ vscode, platform, env, log, sendAfterMs, pollMs, waitMs })
 *     run({ name, command, shell, found, title }) Promise, never rejected, of { code, how }:
 *       'ended'    the shell said the command ended; `code` its exit code, null when the shell could not tell it
 *       'found'    the command was typed, and found() said the program is there
 *       'waited'   the command was typed, and found() had not found the program within waitMs
 *       'closed'   the terminal closed before the command was known to end; `code` the terminal's exit code, or null
 *       'stopped'  the user chose Cancel on the notification
 *     `shell` is 'powershell' for a command only PowerShell runs (agent-install.js stepOf), `found()` a Promise of
 *     whether the program is there now, `title` the notification's words (English by default).
 */
const SEND_AFTER_MS = 4000;
const POLL_MS = 3000;
const WAIT_MS = 10 * 60 * 1000;
/* VS Code's ProgressLocation.Notification, where the API object has no ProgressLocation. */
const NOTIFICATION = 15;

const terminalName = (name) => `Install ${name}`;

/* The PATH of an install terminal on Windows, from the window's environment `env`: Windows's System32 folder first,
   then the folders `env` has; null when System32 heads it already. */
function systemFirst(env = process.env) {
  const key = Object.keys(env).find((k) => k.toUpperCase() === 'PATH');
  const now = key ? String(env[key] || '') : '';
  const sys = `${String(env.SystemRoot || env.windir || 'C:\\Windows').replace(/[\\/]+$/, '')}\\System32`;
  const first = (now.split(';')[0] || '').replace(/[\\/]+$/, '');
  return first.toLowerCase() === sys.toLowerCase() ? null : (now ? `${sys};${now}` : sys);
}

function createInstallTerminal({ vscode, platform = process.platform, env = process.env, log = () => {}, sendAfterMs = SEND_AFTER_MS, pollMs = POLL_MS, waitMs = WAIT_MS } = {}) {
  return {
    run({ name, command, shell = 'terminal', found = async () => false, title = '' } = {}) {
      return new Promise((resolve) => {
        const label = terminalName(name);
        const subs = [];
        const timers = [];
        let settled = false;
        let sent = false;
        let execution = null;
        let endNotice = () => {};
        const done = (how, code = null) => {
          if (settled) return;
          settled = true;
          for (const x of timers) clearTimeout(x);
          for (const d of subs.splice(0)) { try { d.dispose(); } catch (_) { /* gone */ } }
          endNotice();
          log(`${label}: ${how}${code === null ? '' : ` with exit code ${code}`}`);
          resolve({ how, code });
        };
        const on = (event, fn) => { if (typeof event === 'function') { try { subs.push(event(fn)); } catch (_) { /* an older VS Code */ } } };
        const opts = { name: label, isTransient: true };
        if (vscode.TerminalLocation) opts.location = vscode.TerminalLocation.Panel;
        if (vscode.ThemeIcon) opts.iconPath = new vscode.ThemeIcon('desktop-download');
        if (platform === 'win32' && shell === 'powershell') opts.shellPath = 'powershell.exe';
        if (platform === 'win32') {
          const first = systemFirst(env);
          if (first) opts.env = { PATH: first };
        }
        let t;
        try { t = vscode.window.createTerminal(opts); } catch (e) {
          log(`${label}: the terminal could not be opened: ${(e && e.message) || e}`);
          resolve({ how: 'closed', code: null });
          return;
        }
        const exitOf = () => (t.exitStatus && Number.isInteger(t.exitStatus.code) ? t.exitStatus.code : null);
        on(vscode.window.onDidChangeTerminalShellIntegration, (ev) => {
          if (sent || !ev || ev.terminal !== t || !ev.shellIntegration) return;
          sent = true;
          try {
            execution = ev.shellIntegration.executeCommand(command);
            log(`${label}: running ${command}`);
          } catch (e) { log(`${label}: the command could not be run: ${(e && e.message) || e}`); done('closed', null); }
        });
        on(vscode.window.onDidEndTerminalShellExecution, (ev) => {
          if (!ev || ev.terminal !== t || !execution) return;
          const ran = ev.execution && ev.execution.commandLine ? String(ev.execution.commandLine.value || '').trim() : '';
          if (ev.execution !== execution && ran !== command) return;
          done('ended', Number.isInteger(ev.exitCode) ? ev.exitCode : null);
        });
        on(vscode.window.onDidCloseTerminal, (x) => { if (x === t) done('closed', exitOf()); });
        /* No shell integration: the command is typed, and the program looked for until it is there. */
        const started = Date.now();
        const poll = () => {
          if (settled) return;
          Promise.resolve().then(() => found()).then((here) => {
            if (settled) return;
            if (here === true) { done('found', null); return; }
            if (Date.now() - started >= waitMs) { done('waited', null); return; }
            timers.push(setTimeout(poll, pollMs));
          }, () => { if (!settled) timers.push(setTimeout(poll, pollMs)); });
        };
        timers.push(setTimeout(() => {
          if (sent || settled) return;
          sent = true;
          try {
            t.sendText(command, true);
            log(`${label}: the shell gave no shell integration, so the command was typed: ${command}`);
          } catch (e) { log(`${label}: the command could not be typed: ${(e && e.message) || e}`); }
          timers.push(setTimeout(poll, pollMs));
        }, sendAfterMs));
        try { t.show(false); } catch (_) { /* shown when the user opens it */ }
        /* The notification lasts until the command is known to have ended; its Cancel stops waiting, not the command. */
        if (typeof vscode.window.withProgress === 'function') {
          const where = vscode.ProgressLocation ? vscode.ProgressLocation.Notification : NOTIFICATION;
          Promise.resolve(vscode.window.withProgress({ location: where, title: title || `Installing ${name} in the ${label} terminal…`, cancellable: true }, (_progress, token) => new Promise((stop) => {
            if (settled) { stop(); return; }
            endNotice = () => stop();
            if (token && typeof token.onCancellationRequested === 'function') {
              try { subs.push(token.onCancellationRequested(() => done('stopped', null))); } catch (_) { /* not cancellable */ }
            }
          }))).catch(() => {});
        }
      });
    },
  };
}

module.exports = { createInstallTerminal, terminalName, systemFirst, SEND_AFTER_MS, POLL_MS, WAIT_MS };
