// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for src/host/claude-terminal.js, Open Claude Code in Terminal: the channel, program, arguments, folder and place
 * of the terminal it opens; that, as Claude Code's, the terminal runs the user's shell and the program's command line
 * in it, closing when that ends with exit code 0 and leaving the shell otherwise; how the command line is quoted for
 * the shell; that with no claude program found its warning offers to install Claude Code (agentTower.installAgent);
 * a Claude Code page's /terminal (src/host/claude-extras.js) that runs it for the conversation's folder and channel,
 * and the command's registration.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { createClaudeTerminal, shellKind, commandLine, COMMAND, NAME } = require('../../src/host/claude-terminal');
const X = require('../../src/host/claude-extras');
const { createFakeVscode } = require('../ui/fake-vscode');
const { createFakeConversation } = require('../ui/fake-conversation');

const ROOT = path.join(__dirname, '..', '..');

const engine = (channels, program = '/opt/claude/bin/claude') => ({ id: 'claude', label: 'Claude Code', program: async () => program, channels: () => channels });
const DEFAULT = { name: 'Default', program: '', args: [], env: {} };
const WORK = { name: 'Work', program: '/usr/local/bin/claude-work', args: ['--settings', '/etc/work.json'], env: { CLAUDE_CONFIG_DIR: '/home/u/.claude-work' } };

/* An event of the fake window: fire(x) calls each listener; the count of listeners still subscribed is `live`. */
function emitter() {
  const fns = new Set();
  const event = (fn) => { fns.add(fn); return { dispose() { fns.delete(fn); } }; };
  event.fire = (x) => { for (const fn of [...fns]) fn(x); };
  Object.defineProperty(event, 'live', { get: () => fns.size });
  return event;
}

function setup({ channels = [DEFAULT, WORK], program, picked = null, e, platform = 'linux', shell = '/bin/bash', sendAfterMs = 3000, answer } = {}) {
  const terminals = [];
  const picks = [];
  const warnings = [];
  /* The buttons each warning offered, and the commands run. */
  const buttons = [];
  const commands = [];
  const integration = emitter();
  const ended = emitter();
  const closed = emitter();
  const vscode = {
    ViewColumn: { Beside: -2 },
    TerminalLocation: { Panel: 1, Editor: 2 },
    env: { shell },
    window: {
      createTerminal: (o) => {
        const t = { o, shown: 0, sent: [], ran: [], disposed: 0, shellIntegration: undefined,
          show() { t.shown++; }, sendText(text) { t.sent.push(text); }, dispose() { t.disposed++; closed.fire(t); } };
        terminals.push(t);
        return t;
      },
      showQuickPick: async (list, opts) => { picks.push({ list, opts }); return picked ? list.find((x) => x.label === picked) : undefined; },
      /* Without the time a notification starts with; `answer`, the button picked. */
      showWarningMessage: async (m, ...items) => { warnings.push(String(m).replace(/^\[[^\]]*\] /, '')); buttons.push(items); return answer; },
      onDidChangeTerminalShellIntegration: integration,
      onDidEndTerminalShellExecution: ended,
      onDidCloseTerminal: closed,
    },
    commands: { executeCommand: async (...a) => { commands.push(a); } },
  };
  const t = createClaudeTerminal({ vscode, engine: () => (e === undefined ? engine(channels, program) : e), isFolder: (p) => p === '/w/project', platform, sendAfterMs });
  /* The shell of terminal `x` reports its shell integration, which runs what it is given. */
  const integrate = (x) => {
    x.shellIntegration = { executeCommand(line) { x.ran.push(line); return { commandLine: { value: line } }; } };
    integration.fire({ terminal: x, shellIntegration: x.shellIntegration });
  };
  /* A command line `value` run in terminal `x` ends with `exitCode`. */
  const end = (x, value, exitCode) => ended.fire({ terminal: x, execution: { commandLine: { value } }, exitCode });
  return { t, terminals, picks, warnings, buttons, commands, integrate, end, events: { integration, ended, closed } };
}

test('from a Claude Code page it opens a new claude in the panel, with the channel\'s program, arguments and environment, in the folder', async () => {
  const s = setup();
  assert.equal(await s.t.open({ cwd: '/w/project', channel: 'Work', location: 'bottom' }), true);
  assert.deepEqual(s.picks, [], 'the page names the channel');
  assert.equal(s.terminals.length, 1);
  const x = s.terminals[0];
  const o = x.o;
  assert.deepEqual({ name: o.name, env: o.env, cwd: o.cwd, location: o.location, isTransient: o.isTransient },
    { name: NAME, env: WORK.env, cwd: '/w/project', location: 1, isTransient: true });
  assert.equal(NAME, 'Claude Code');
  assert.equal(x.shown, 1);
  s.integrate(x);
  assert.deepEqual(x.ran, ['/usr/local/bin/claude-work --settings /etc/work.json'], 'the channel\'s program and arguments, run in the shell');
  assert.ok(!/--resume|\s-r\b/.test(x.ran[0]), 'a session of its own, not this conversation');
  s.end(x, x.ran[0], 0);
});

test('as Claude Code\'s, the terminal runs the user\'s shell and runs claude in it, not claude as the terminal\'s program', async () => {
  const s = setup();
  assert.equal(await s.t.open({ cwd: '/w/project', channel: 'Work', location: 'bottom' }), true);
  const x = s.terminals[0];
  assert.equal(x.o.shellPath, undefined, 'no program of its own: the terminal starts the user\'s shell');
  assert.equal(x.o.shellArgs, undefined);
  assert.deepEqual([x.ran, x.sent], [[], []], 'nothing is run before the shell is ready');
  s.integrate(x);
  assert.equal(x.ran.length, 1);
  s.integrate(x);
  assert.equal(x.ran.length, 1, 'run once');
  s.end(x, x.ran[0], 0);
});

test('claude ending with exit code 0 closes the terminal; ending any other way leaves the shell; 127 says it could not start', async () => {
  let s = setup();
  await s.t.open({ channel: 'Work', location: 'bottom' });
  let x = s.terminals[0];
  s.integrate(x);
  s.end(x, 'ls -la', 0);
  assert.equal(x.disposed, 0, 'another command of the user\'s leaves it');
  s.end(x, x.ran[0], 1);
  assert.equal(x.disposed, 0, 'claude ending with exit code 1 leaves the shell');
  s.end(x, x.ran[0], 0);
  assert.equal(x.disposed, 1, 'claude ending with exit code 0 closes the terminal');
  assert.deepEqual([s.events.integration.live, s.events.ended.live, s.events.closed.live], [0, 0, 0], 'closed, it listens no more');
  assert.deepEqual(s.warnings, []);

  s = setup();
  await s.t.open({ channel: 'Work', location: 'bottom' });
  x = s.terminals[0];
  s.integrate(x);
  s.end(x, x.ran[0], 127);
  assert.equal(x.disposed, 0);
  await new Promise((r) => setImmediate(r));
  assert.deepEqual(s.warnings, ['The terminal could not start /usr/local/bin/claude-work. Set the program of the channel in the settings.']);
  s.end(x, 'claude --resume', 0);
  assert.equal(x.disposed, 1, 'another claude run there that ends with exit code 0 closes it too, as Claude Code\'s');

  s = setup();
  await s.t.open({ channel: 'Work', location: 'bottom' });
  const other = { o: {} };
  s.end(other, '/usr/local/bin/claude-work --settings /etc/work.json', 0);
  assert.equal(s.terminals[0].disposed, 0, 'what ends in another terminal leaves this one');
  s.terminals[0].dispose();
});

test('a shell that reports no shell integration gets the command line typed into it, once', async () => {
  const s = setup({ sendAfterMs: 20 });
  await s.t.open({ channel: 'Work', location: 'bottom' });
  const x = s.terminals[0];
  await new Promise((r) => setTimeout(r, 60));
  assert.deepEqual(x.sent, ['/usr/local/bin/claude-work --settings /etc/work.json']);
  s.integrate(x);
  assert.deepEqual(x.ran, [], 'not run a second time when the shell integration comes later');
  x.dispose();

  const r = setup({ sendAfterMs: 20 });
  await r.t.open({ channel: 'Work', location: 'bottom' });
  r.integrate(r.terminals[0]);
  await new Promise((done) => setTimeout(done, 60));
  assert.deepEqual(r.terminals[0].sent, [], 'with the shell integration it is not typed');
  r.terminals[0].dispose();
});

test('the command line is quoted for the shell the terminal runs', async () => {
  assert.equal(shellKind('linux', '/bin/zsh'), 'posix');
  assert.equal(shellKind('darwin', ''), 'posix');
  assert.equal(shellKind('win32', 'C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe'), 'powershell');
  assert.equal(shellKind('win32', 'C:\\Program Files\\PowerShell\\7\\pwsh.exe'), 'powershell');
  assert.equal(shellKind('win32', 'C:\\Windows\\System32\\cmd.exe'), 'cmd');
  assert.equal(shellKind('win32', 'C:\\Program Files\\Git\\bin\\bash.exe'), 'posix');
  assert.equal(shellKind('win32', ''), 'powershell', 'VS Code\'s default shell on Windows');

  assert.equal(commandLine('posix', '/opt/claude/bin/claude', []), '/opt/claude/bin/claude');
  assert.equal(commandLine('posix', '/home/u/My Tools/claude', ['--settings', "/etc/it's.json", '']), "'/home/u/My Tools/claude' --settings '/etc/it'\"'\"'s.json' ''");
  assert.equal(commandLine('powershell', 'C:\\Users\\u\\.local\\bin\\claude.exe', ['--model', 'opus']), 'C:\\Users\\u\\.local\\bin\\claude.exe --model opus');
  assert.equal(commandLine('powershell', 'C:\\Program Files\\Claude\\claude.exe', ['--settings', "C:\\a b\\it's.json"]),
    "& 'C:\\Program Files\\Claude\\claude.exe' --settings 'C:\\a b\\it''s.json'");
  assert.equal(commandLine('cmd', 'C:\\Program Files\\Claude\\claude.exe', ['--settings', 'C:\\a b\\w.json']),
    '"C:\\Program Files\\Claude\\claude.exe" --settings "C:\\a b\\w.json"');

  const s = setup({ platform: 'win32', shell: 'C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe',
    channels: [{ name: 'Win', program: 'C:\\Program Files\\Claude\\claude.exe', args: [], env: {} }] });
  await s.t.open({ location: 'bottom' });
  s.integrate(s.terminals[0]);
  assert.deepEqual(s.terminals[0].ran, ["& 'C:\\Program Files\\Claude\\claude.exe'"]);
  s.terminals[0].dispose();
});

test('a channel with no program starts the engine\'s; one no longer in the settings is the first; a folder that is not one is left out', async () => {
  const s = setup();
  assert.equal(await s.t.open({ cwd: '/w/gone', channel: 'Removed', location: 'bottom' }), true);
  const x = s.terminals[0];
  assert.deepEqual(x.o.env, {});
  assert.equal('cwd' in x.o, false);
  s.integrate(x);
  assert.deepEqual(x.ran, ['/opt/claude/bin/claude']);
  x.dispose();
});

test('from the Command Palette it asks which channel when there are several, and opens beside the editor', async () => {
  let s = setup({ picked: 'Work' });
  assert.equal(await s.t.open(), true);
  assert.equal(s.picks.length, 1);
  assert.equal(s.picks[0].opts.title, 'Open Claude Code in Terminal: choose a channel');
  assert.deepEqual(s.picks[0].list.map((x) => [x.label, x.description]), [['Default', ''], ['Work', '/usr/local/bin/claude-work --settings /etc/work.json']]);
  assert.deepEqual(s.terminals[0].o.location, { viewColumn: -2 });
  s.integrate(s.terminals[0]);
  assert.deepEqual(s.terminals[0].ran, ['/usr/local/bin/claude-work --settings /etc/work.json']);
  s.terminals[0].dispose();

  s = setup({ picked: null });
  assert.equal(await s.t.open(), false, 'no pick, no terminal');
  assert.equal(s.terminals.length, 0);

  s = setup({ channels: [DEFAULT] });
  assert.equal(await s.t.open(), true);
  assert.deepEqual(s.picks, [], 'one channel asks nothing');
  s.terminals[0].dispose();
});

test('without the engine, a channel or a program it says so and opens nothing', async () => {
  let s = setup({ e: null });
  assert.equal(await s.t.open({}), false);
  assert.deepEqual(s.warnings, ['Claude Code is not available here.']);
  s = setup({ channels: [] });
  assert.equal(await s.t.open({}), false);
  assert.deepEqual(s.warnings, ['Claude Code has no channel in the settings.']);
  s = setup({ channels: [DEFAULT], program: '' });
  assert.equal(await s.t.open({ location: 'bottom' }), false);
  assert.deepEqual(s.warnings, ['Claude Code was not found. Install it, or set the program of the channel in the settings.']);
  assert.equal(s.terminals.length, 0);
});

test('with no claude program found, its warning offers to install Claude Code, and the button runs the install', async () => {
  const tick = () => new Promise((r) => setImmediate(r));
  let s = setup({ channels: [DEFAULT], program: '', answer: 'Install Claude Code' });
  assert.equal(await s.t.open({}), false);
  await tick();
  assert.deepEqual(s.buttons, [['Install Claude Code']], 'one button, Install Claude Code');
  assert.deepEqual(s.commands, [['agentTower.installAgent', 'claude']], 'picked, it runs the install of the claude engine');
  s = setup({ channels: [DEFAULT], program: '' });
  assert.equal(await s.t.open({}), false);
  await tick();
  assert.deepEqual([s.buttons, s.commands], [[['Install Claude Code']], []], 'the warning closed without the button runs nothing');
  /* The engine's own error that none is found reads the same. */
  s = setup({ e: { id: 'claude', label: 'Claude Code', program: async () => { throw Object.assign(new Error('not found'), { code: 'notFound' }); }, channels: () => [DEFAULT] }, answer: 'Install Claude Code' });
  assert.equal(await s.t.open({}), false);
  await tick();
  assert.deepEqual([s.buttons, s.commands], [[['Install Claude Code']], [['agentTower.installAgent', 'claude']]]);
  /* The other warnings have no button. */
  for (const o of [{ e: null }, { channels: [] }]) {
    s = setup({ ...o, answer: 'Install Claude Code' });
    assert.equal(await s.t.open({}), false);
    await tick();
    assert.deepEqual([s.buttons, s.commands], [[[]], []], JSON.stringify(o));
  }
});

test("a channel's own program that the shell cannot start says so with no install button", async () => {
  const s = setup({ channels: [WORK], answer: 'Install Claude Code' });
  assert.equal(await s.t.open({}), true);
  const x = s.terminals[0];
  s.integrate(x);
  s.end(x, x.ran[0], 127);
  await new Promise((r) => setImmediate(r));
  assert.deepEqual([s.warnings, s.buttons, s.commands], [['The terminal could not start /usr/local/bin/claude-work. Set the program of the channel in the settings.'], [[]], []]);
  x.dispose();
});

test("a Claude Code page's /terminal stands in for the program's and runs the command for the conversation's folder and channel", async () => {
  const vscode = createFakeVscode();
  const c = createFakeConversation();
  c.engine = 'claude';
  c.id = 'conv-7';
  c.cwd = '/w/project';
  c.readSessionChanges = async () => ({ files: [] });
  c.options = () => [{ id: 'mode', value: 'default' }, { id: 'channel', value: 'Work' }];
  const x = X.createClaudeExtras({ vscode, conversation: c, post() {} });
  assert.deepEqual(x.pageCommands().find((p) => p.name === 'terminal'), { name: 'terminal', description: 'Open a new Claude instance in the Terminal', icon: 'terminal', over: true });
  assert.equal(x.runs('terminal'), true);
  assert.equal(x.run('terminal', ''), true);
  await new Promise((r) => setImmediate(r));
  assert.deepEqual(vscode.rec.commands.filter((a) => a[0] === COMMAND), [[COMMAND, { cwd: '/w/project', channel: 'Work', location: 'bottom' }]]);
  x.dispose();
});

test('the command is registered and contributed, and left out of the Command Palette: a Claude Code conversation\'s command menu and /terminal run it', () => {
  assert.equal(COMMAND, 'agentTower.chat.openClaudeInTerminal');
  const index = fs.readFileSync(path.join(ROOT, 'index.js'), 'utf8');
  assert.match(index, /registerCommand\(`\$\{brand\.prefix\}\.openClaudeInTerminal`, \(arg\) => claudeTerminal\.open\(/);
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, '..', 'package.json'), 'utf8'));
  assert.deepEqual(pkg.contributes.commands.filter((x) => x.command === COMMAND), [{ command: COMMAND, title: 'Open Claude Code in Terminal', category: 'Agent Tower' }]);
  assert.deepEqual(pkg.contributes.menus.commandPalette.filter((x) => x.command === COMMAND), [{ command: COMMAND, when: 'false' }]);
});
