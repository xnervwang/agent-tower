// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * src/host/install-terminal.js: the terminal an agent's install command runs in. With shell integration the command
 * line is run as its makers write it, pipe and all, and its end gives the exit code; with none it is typed after a while
 * and the program is looked for until it is there, or for at most a set time; a terminal closed first, or Cancel on the
 * notification, ends the wait. A command only PowerShell runs gets Windows PowerShell on Windows.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { createInstallTerminal, terminalName } = require('../../src/host/install-terminal');

const CMD = 'curl -fsSL https://example.invalid/install.sh | bash';

/* A vscode whose terminals are kept in `made`, with the events a step fires by hand. */
function fakeVscode() {
  const made = [];
  const listeners = { integration: [], end: [], close: [] };
  const progress = [];
  const on = (list) => (fn) => { list.push(fn); return { dispose: () => { const i = list.indexOf(fn); if (i >= 0) list.splice(i, 1); } }; };
  const vscode = {
    TerminalLocation: { Panel: 1 },
    ThemeIcon: class { constructor(id) { this.id = id; } },
    ProgressLocation: { Notification: 15 },
    window: {
      createTerminal: (opts) => {
        const t = { opts, sent: [], shown: 0, exitStatus: undefined, sendText(text) { this.sent.push(text); }, show() { this.shown++; } };
        made.push(t);
        return t;
      },
      onDidChangeTerminalShellIntegration: on(listeners.integration),
      onDidEndTerminalShellExecution: on(listeners.end),
      onDidCloseTerminal: on(listeners.close),
      withProgress: (opts, fn) => {
        const cancel = [];
        const p = { opts, done: false, cancel: () => { for (const f of cancel) f(); } };
        progress.push(p);
        return Promise.resolve(fn({}, { onCancellationRequested: (f) => { cancel.push(f); return { dispose() {} }; } })).then(() => { p.done = true; });
      },
    },
  };
  const fire = (name, ev) => { for (const f of [...listeners[name]]) f(ev); };
  return { vscode, made, fire, progress, listeners };
}
const tick = (ms = 0) => new Promise((r) => setTimeout(r, ms));

test('with shell integration the command runs as written, and its end gives its exit code; the terminal stays', async () => {
  const f = fakeVscode();
  const ran = [];
  const runner = createInstallTerminal({ vscode: f.vscode, platform: 'linux', sendAfterMs: 1000 });
  const going = runner.run({ name: 'Codex', command: CMD });
  const t = f.made[0];
  assert.equal(t.opts.name, 'Install Codex');
  assert.equal(terminalName('Codex'), 'Install Codex');
  assert.equal(t.opts.location, 1, 'in the panel');
  assert.equal(t.opts.shellPath, undefined, 'the default shell');
  assert.equal(t.shown, 1, 'in front');
  const execution = { commandLine: { value: CMD } };
  f.fire('integration', { terminal: t, shellIntegration: { executeCommand: (line) => { ran.push(line); return execution; } } });
  assert.deepEqual(ran, [CMD], 'the command line as its makers give it, not quoted word by word');
  f.fire('end', { terminal: {}, execution, exitCode: 0 });
  f.fire('end', { terminal: t, execution, exitCode: 3 });
  assert.deepEqual(await going, { how: 'ended', code: 3 });
  assert.deepEqual(t.sent, [], 'nothing typed');
  await tick();
  assert.equal(f.progress[0].opts.title, 'Installing Codex in the Install Codex terminal…');
  assert.equal(f.progress[0].done, true, 'the notification goes once it has ended');
  assert.deepEqual([f.listeners.integration.length, f.listeners.end.length, f.listeners.close.length], [0, 0, 0], 'it listens no more');
});

test('a shell that says nothing of the command has it typed, and the program is looked for until it is there', async () => {
  const f = fakeVscode();
  let looks = 0;
  const runner = createInstallTerminal({ vscode: f.vscode, platform: 'linux', sendAfterMs: 5, pollMs: 5, waitMs: 10000 });
  const r = await runner.run({ name: 'Antigravity CLI', command: CMD, found: async () => ++looks >= 3 });
  assert.deepEqual(r, { how: 'found', code: null });
  assert.deepEqual(f.made[0].sent, [CMD]);
  assert.equal(looks, 3);
});

test('with no shell integration and no program it gives up after a while; a closed terminal or Cancel ends the wait', async () => {
  const f = fakeVscode();
  const runner = createInstallTerminal({ vscode: f.vscode, platform: 'linux', sendAfterMs: 5, pollMs: 5, waitMs: 30 });
  assert.deepEqual(await runner.run({ name: 'Codex', command: CMD, found: async () => false }), { how: 'waited', code: null });
  const closing = runner.run({ name: 'Codex', command: CMD });
  const t = f.made[1];
  t.exitStatus = { code: 130 };
  f.fire('close', t);
  assert.deepEqual(await closing, { how: 'closed', code: 130 });
  const cancelled = createInstallTerminal({ vscode: f.vscode, platform: 'linux', sendAfterMs: 1000 }).run({ name: 'Codex', command: CMD });
  await tick();
  f.progress[f.progress.length - 1].cancel();
  assert.deepEqual(await cancelled, { how: 'stopped', code: null });
});

test('a command only PowerShell runs gets Windows PowerShell on Windows, and a shell that cannot tell the exit code gives none', async () => {
  const f = fakeVscode();
  const runner = createInstallTerminal({ vscode: f.vscode, platform: 'win32', sendAfterMs: 1000 });
  const going = runner.run({ name: 'Claude Code', command: 'irm https://example.invalid/install.ps1 | iex', shell: 'powershell' });
  const t = f.made[0];
  assert.equal(t.opts.shellPath, 'powershell.exe');
  f.fire('integration', { terminal: t, shellIntegration: { executeCommand: () => ({ commandLine: { value: 'other' } }) } });
  f.fire('end', { terminal: t, execution: { commandLine: { value: 'irm https://example.invalid/install.ps1 | iex' } }, exitCode: undefined });
  assert.deepEqual(await going, { how: 'ended', code: null });
  const codex = createInstallTerminal({ vscode: f.vscode, platform: 'win32', sendAfterMs: 1000 }).run({ name: 'Codex', command: CMD });
  assert.equal(f.made[1].opts.shellPath, undefined, "Codex's command runs in any shell");
  const posix = createInstallTerminal({ vscode: f.vscode, platform: 'linux', sendAfterMs: 1000 }).run({ name: 'Claude Code', command: CMD, shell: 'powershell' });
  assert.equal(f.made[2].opts.shellPath, undefined, 'only on Windows');
  f.fire('close', f.made[1]);
  f.fire('close', f.made[2]);
  await Promise.all([codex, posix]);
});
