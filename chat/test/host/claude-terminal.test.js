// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for src/host/claude-terminal.js, Open Claude Code in Terminal: the channel, program, arguments, folder and place
 * of the terminal it opens, a Claude Code page's /terminal (src/host/claude-extras.js) that runs it for the
 * conversation's folder and channel, and the command's registration.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { createClaudeTerminal, COMMAND, NAME } = require('../../src/host/claude-terminal');
const X = require('../../src/host/claude-extras');
const { createFakeVscode } = require('../ui/fake-vscode');
const { createFakeConversation } = require('../ui/fake-conversation');

const ROOT = path.join(__dirname, '..', '..');

const engine = (channels, program = '/opt/claude/bin/claude') => ({ id: 'claude', label: 'Claude Code', program: async () => program, channels: () => channels });
const DEFAULT = { name: 'Default', program: '', args: [], env: {} };
const WORK = { name: 'Work', program: '/usr/local/bin/claude-work', args: ['--settings', '/etc/work.json'], env: { CLAUDE_CONFIG_DIR: '/home/u/.claude-work' } };

function setup({ channels = [DEFAULT, WORK], program, picked = null, e } = {}) {
  const terminals = [];
  const picks = [];
  const warnings = [];
  const vscode = {
    ViewColumn: { Beside: -2 },
    TerminalLocation: { Panel: 1, Editor: 2 },
    window: {
      createTerminal: (o) => { const t = { o, shown: 0, show() { t.shown++; } }; terminals.push(t); return t; },
      showQuickPick: async (list, opts) => { picks.push({ list, opts }); return picked ? list.find((x) => x.label === picked) : undefined; },
      /* Without the time a notification starts with. */
      showWarningMessage: async (m) => { warnings.push(String(m).replace(/^\[[^\]]*\] /, '')); },
    },
  };
  const t = createClaudeTerminal({ vscode, engine: () => (e === undefined ? engine(channels, program) : e), isFolder: (p) => p === '/w/project' });
  return { t, terminals, picks, warnings };
}

test('from a Claude Code page it opens a new claude in the panel, with the channel\'s program, arguments and environment, in the folder', async () => {
  const s = setup();
  assert.equal(await s.t.open({ cwd: '/w/project', channel: 'Work', location: 'bottom' }), true);
  assert.deepEqual(s.picks, [], 'the page names the channel');
  assert.equal(s.terminals.length, 1);
  const o = s.terminals[0].o;
  assert.deepEqual({ name: o.name, shellPath: o.shellPath, shellArgs: o.shellArgs, env: o.env, cwd: o.cwd, location: o.location, isTransient: o.isTransient },
    { name: NAME, shellPath: WORK.program, shellArgs: WORK.args, env: WORK.env, cwd: '/w/project', location: 1, isTransient: true });
  assert.equal(NAME, 'Claude Code');
  assert.ok(!o.shellArgs.includes('--resume') && !o.shellArgs.includes('-r'), 'a session of its own, not this conversation');
  assert.equal(s.terminals[0].shown, 1);
});

test('a channel with no program starts the engine\'s; one no longer in the settings is the first; a folder that is not one is left out', async () => {
  const s = setup();
  assert.equal(await s.t.open({ cwd: '/w/gone', channel: 'Removed', location: 'bottom' }), true);
  const o = s.terminals[0].o;
  assert.deepEqual([o.shellPath, o.shellArgs, o.env], ['/opt/claude/bin/claude', [], {}]);
  assert.equal('cwd' in o, false);
});

test('from the Command Palette it asks which channel when there are several, and opens beside the editor', async () => {
  let s = setup({ picked: 'Work' });
  assert.equal(await s.t.open(), true);
  assert.equal(s.picks.length, 1);
  assert.equal(s.picks[0].opts.title, 'Open Claude Code in Terminal: choose a channel');
  assert.deepEqual(s.picks[0].list.map((x) => [x.label, x.description]), [['Default', ''], ['Work', '/usr/local/bin/claude-work --settings /etc/work.json']]);
  assert.deepEqual(s.terminals[0].o.location, { viewColumn: -2 });
  assert.equal(s.terminals[0].o.shellPath, WORK.program);

  s = setup({ picked: null });
  assert.equal(await s.t.open(), false, 'no pick, no terminal');
  assert.equal(s.terminals.length, 0);

  s = setup({ channels: [DEFAULT] });
  assert.equal(await s.t.open(), true);
  assert.deepEqual(s.picks, [], 'one channel asks nothing');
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
  assert.deepEqual(s.warnings, ['Claude Code was not found. Set the program of the channel in the settings.']);
  assert.equal(s.terminals.length, 0);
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

test('the command is registered and contributed, in the Command Palette of a trusted folder', () => {
  assert.equal(COMMAND, 'agentTower.chat.openClaudeInTerminal');
  const index = fs.readFileSync(path.join(ROOT, 'index.js'), 'utf8');
  assert.match(index, /registerCommand\(`\$\{brand\.prefix\}\.openClaudeInTerminal`, \(arg\) => claudeTerminal\.open\(/);
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, '..', 'package.json'), 'utf8'));
  assert.deepEqual(pkg.contributes.commands.filter((x) => x.command === COMMAND), [{ command: COMMAND, title: 'Open Claude Code in Terminal', category: 'Agent Tower' }]);
  assert.deepEqual(pkg.contributes.menus.commandPalette.filter((x) => x.command === COMMAND), [{ command: COMMAND, when: 'isWorkspaceTrusted' }]);
});
