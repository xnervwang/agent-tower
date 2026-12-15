// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The holder of a Codex conversation under a desktop VS Code's extension host (src/engines/codex/holders.js), whose
 * command line is rewritten into one string and whose environment /proc no longer shows: Codex's own app-server in this
 * window is Codex's panel here, found by this window's extension host among its parents; in another window it is
 * Codex's panel there, by the variables an extension host passes on; a codex run in the integrated terminal, with the
 * terminal's values, is neither. An app-server Agent Tower started in another window counts as that window's while its
 * extension host started before it, and as a gone window's once another process has taken that pid. In a fake /proc.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, tmp, root }) => {
  const H = require(path.join(root, 'src', 'engines', 'codex', 'holders.js'));
  const proc = tmp('codex-desktop-proc');
  const BOOT = 1700000000;
  fs.writeFileSync(path.join(proc, 'stat'), `cpu  1 2 3 4\nbtime ${BOOT}\nprocesses 9\n`);
  /* A process: its parent, its command line, its environment, and its start time in clock ticks after boot. */
  const fake = (pid, ppid, argv, env, ticks) => {
    const d = path.join(proc, String(pid));
    fs.mkdirSync(d, { recursive: true });
    fs.writeFileSync(path.join(d, 'cmdline'), `${argv.join('\0')}\0`);
    fs.writeFileSync(path.join(d, 'environ'), env.length ? `${env.join('\0')}\0` : '');
    const after = ['S', ppid, pid, pid, 0, -1, 0, 0, 0, 0, 0, 1, 1, 0, 0, 20, 0, 1, 0, ticks, 1000, 10];
    fs.writeFileSync(path.join(d, 'stat'), `${pid} (code) ${after.join(' ')}`);
  };
  const HOST = ['VSCODE_CRASH_REPORTER_PROCESS_TYPE=extensionHost', 'VSCODE_ESM_ENTRYPOINT=vs/workbench/api/node/extensionHostProcess', 'VSCODE_PID=5', 'ELECTRON_RUN_AS_NODE=1'];
  fake(5, 1, ['/opt/code/code', '--no-sandbox'], [], 100);
  /* This window's extension host and another window's: one rewritten argument each, nothing in the environment. */
  fake(10, 5, ['/opt/code/code --standard-schemes=vscode-webview,vscode-file --type=utility'], [], 200);
  fake(30, 5, ['/opt/code/code --standard-schemes=vscode-webview,vscode-file --type=utility'], [], 300);
  fake(11, 10, ['/ext/bin/codex', 'app-server', '--analytics-default-enabled'], ['PATH=/usr/bin', ...HOST], 400);
  fake(31, 30, ['/ext/bin/codex', 'app-server', '--analytics-default-enabled'], [...HOST, 'PATH=/usr/bin'], 500);
  eq([H.holderKind(11, { proc, hostPid: 10 }), H.holderKind(31, { proc, hostPid: 10 })], ['panelHere', 'panel'],
    'Codex\'s own app-server is its panel in this window, found by this window\'s extension host among its parents, and in another window by what that host passed on');

  /* The integrated terminal: its processes have the terminal's values, not an extension host's. */
  fake(20, 5, ['/opt/code/code --type=utility'], [], 210);
  fake(21, 20, ['/bin/bash'], ['VSCODE_CRASH_REPORTER_PROCESS_TYPE=ptyHost', 'VSCODE_ESM_ENTRYPOINT=vs/platform/terminal/node/ptyHostMain', 'TERM_PROGRAM=vscode'], 600);
  fake(22, 21, ['/usr/bin/codex'], ['VSCODE_CRASH_REPORTER_PROCESS_TYPE=ptyHost', 'VSCODE_ESM_ENTRYPOINT=vs/platform/terminal/node/ptyHostMain', 'TERM_PROGRAM=vscode'], 700);
  eq(H.holderKind(22, { proc, hostPid: 10 }), '', 'codex in the integrated terminal is not Codex\'s panel');

  /* Agent Tower's app-server started in another window, which names its extension host. */
  fake(32, 30, ['/usr/bin/codex', 'app-server'], [`${H.HOST_ENV}=30`, ...HOST], 800);
  eq(H.holderKind(32, { proc, hostPid: 10 }), 'agentTower', 'it is that window\'s while its extension host, started before it, runs');
  fake(40, 5, ['/usr/bin/codex', 'app-server'], [`${H.HOST_ENV}=41`], 900);
  fake(41, 5, ['/usr/bin/python3', 'serve.py'], [], 950);
  eq(H.holderKind(40, { proc, hostPid: 10 }), 'agentTowerGone', 'once another process, started after it, has its extension host\'s pid, its window is gone');

  /* Whether a window of a host record runs: its extension host started by the time it last wrote the record. */
  const at = (ticks) => BOOT * 1000 + ticks * 10;
  eq([H.hostAlive(30, { proc }), H.hostAlive(30, { proc, since: at(1000) }), H.hostAlive(41, { proc, since: at(100) }), H.hostAlive(99, { proc, since: at(1000) })],
    [false, true, false, false], 'a desktop extension host runs for a record it wrote after it started, and not for one written before its pid was taken, nor when it is gone');
  eq([H.startedAt(11, { proc }), H.startedAt(77, { proc })], [at(400), 0], 'a start time is read from /proc as ms since the epoch');

  /* The extension host a holder runs under, for the window asking to tell whether Codex's panel there is its own. */
  fake(12, 10, ['/usr/local/bin/codex', 'app-server'], [...HOST], 410);
  fake(13, 12, ['/opt/codex/bin/codex', 'app-server'], [...HOST], 420);
  fake(60, 1, ['/srv/node', '/srv/out/bootstrap-fork', '--type=extensionHost'], [], 430);
  fake(61, 60, ['/srv/ext/codex', 'app-server'], ['PATH=/usr/bin'], 440);
  eq([H.hostOf(11, { proc }), H.hostOf(13, { proc }), H.hostOf(61, { proc }), H.hostOf(22, { proc })], [10, 10, 60, 0],
    'a holder\'s extension host is the parent of the last process with what an extension host passes on, through a launcher too, or one with an extension host\'s command line; a codex in the integrated terminal has none');
  const place = (host) => ({ kind: 'vscode', label: 'another VS Code window', detail: [], running: false, official: 'codex', pid: 11, extensionHost: host });
  const rows = [{ id: 'a', elsewhere: [place(10)] }, { id: 'b', elsewhere: [{ kind: 'terminal', label: 'terminal pts/1', detail: [], running: false }] }, { id: 'c' }];
  const here = H.forWindow(rows, 10);
  const there = H.forWindow(rows, 30);
  eq([here[0].elsewhere[0], there[0].elsewhere[0], here[1] === rows[1], here[2] === rows[2], rows[0].elsewhere[0].extensionHost],
    [{ kind: 'other', label: 'Codex\'s panel in this window', detail: [], running: false, official: 'codex', pid: 11, thisWindow: true },
      { kind: 'vscode', label: 'another VS Code window', detail: [], running: false, official: 'codex', pid: 11 }, true, true, 10],
    'the window under that extension host sees the panel as its own, another sees it as another window\'s, rows with nothing to change are the same, and the shared rows are not changed');
};
