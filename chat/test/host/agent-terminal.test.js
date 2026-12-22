// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for Open a New opencode Session in Terminal (src/host/opencode-terminal.js) and Open a New Codex Session in
 * Terminal (src/host/codex-terminal.js), on src/host/agent-terminal.js as Open Claude Code in Terminal is: the program,
 * arguments, environment, folder, place, name and icon of the terminal each opens; that the session is a new one;
 * how the command line is quoted on macOS, Linux and Windows; the OpenCode and Codex pages' rows in the command menu
 * (media/composer.js) and their /terminal (index.js), the commands' registration, and the install button a warning
 * that found no program offers only for an agent that names its engine to install (agent.install).
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createOpenCodeTerminal, argsFor, COMMAND: OC_COMMAND, NAME: OC_NAME, ICON: OC_ICON, CALLER } = require('../../src/host/opencode-terminal');
const { createCodexTerminal, listsNoDaemon, readHelp, COMMAND: CX_COMMAND, NAME: CX_NAME, ICON: CX_ICON } = require('../../src/host/codex-terminal');
const { createAgentTerminal } = require('../../src/host/agent-terminal');
const C = require('../../media/composer.js');

const ROOT = path.join(__dirname, '..', '..');
const read = (...p) => fs.readFileSync(path.join(...p), 'utf8');

/* An event of the fake window: fire(x) calls each listener; the count of listeners still subscribed is `live`. */
function emitter() {
  const fns = new Set();
  const event = (fn) => { fns.add(fn); return { dispose() { fns.delete(fn); } }; };
  event.fire = (x) => { for (const fn of [...fns]) fn(x); };
  Object.defineProperty(event, 'live', { get: () => fns.size });
  return event;
}

/* A fake window that records the terminals made, the channel picks asked, the warnings shown with their buttons, and
   the commands run. */
function fakeVscode({ shell = '/bin/bash', picked = null } = {}) {
  const terminals = [];
  const picks = [];
  const warnings = [];
  const buttons = [];
  const commands = [];
  const integration = emitter();
  const ended = emitter();
  const closed = emitter();
  const vscode = {
    ViewColumn: { Beside: -2 },
    TerminalLocation: { Panel: 1, Editor: 2 },
    Uri: { file: (f) => ({ scheme: 'file', fsPath: f }) },
    env: { shell },
    window: {
      createTerminal: (o) => {
        const t = { o, shown: 0, sent: [], ran: [], disposed: 0, shellIntegration: undefined,
          show() { t.shown++; }, sendText(text) { t.sent.push(text); }, dispose() { t.disposed++; closed.fire(t); } };
        terminals.push(t);
        return t;
      },
      showQuickPick: async (list, opts) => { picks.push({ list, opts }); return picked ? list.find((x) => x.label === picked) : undefined; },
      /* Answered with the first button it offers, as a user who takes it. */
      showWarningMessage: async (m, ...items) => { warnings.push(String(m).replace(/^\[[^\]]*\] /, '')); buttons.push(items); return items[0]; },
      onDidChangeTerminalShellIntegration: integration,
      onDidEndTerminalShellExecution: ended,
      onDidCloseTerminal: closed,
    },
    commands: { executeCommand: async (...a) => { commands.push(a); } },
  };
  /* The shell of terminal `x` reports its shell integration, which runs what it is given. */
  const integrate = (x) => {
    x.shellIntegration = { executeCommand(line) { x.ran.push(line); return { commandLine: { value: line } }; } };
    integration.fire({ terminal: x, shellIntegration: x.shellIntegration });
  };
  const end = (x, value, exitCode) => ended.fire({ terminal: x, execution: { commandLine: { value } }, exitCode });
  return { vscode, terminals, picks, warnings, buttons, commands, integrate, end, events: { integration, ended, closed } };
}

const OC2 = { path: '/home/u/.agent-tower-chat/opencode/2.4.1/opencode', version: { major: 2, minor: 4, patch: 1, text: '2.4.1' } };
const OC1 = { path: '/usr/local/bin/opencode', version: { major: 1, minor: 19, patch: 6, text: '1.19.6' } };
const SETTINGS_ENV = { AWS_PROFILE: 'work', AWS_REGION: 'us-west-2', OPENAI_BASE_URL: 'https://llm.example.test/v1' };

function openCode({ found = OC2, env = SETTINGS_ENV, platform = 'linux', shell = '/bin/bash', extensionPath = ROOT } = {}) {
  const w = fakeVscode({ shell });
  const t = createOpenCodeTerminal({ vscode: w.vscode, found: async () => (typeof found === 'function' ? found() : found), env: () => env, extensionPath,
    isFolder: (p) => p === '/w/project', platform, sendAfterMs: 3000 });
  return { t, ...w };
}

const DEFAULT = { name: 'Default', program: '', args: [], env: {} };
const WORK = { name: 'Work', program: '/opt/codex-work/codex', args: ['--profile', 'work'], env: { CODEX_HOME: '/home/u/.codex-work', OPENAI_BASE_URL: 'https://llm.example.test/v1' } };
/* The help of codex 0.179, which has the option, and of an older codex, which has not. */
const HELP_NEW = 'Codex CLI\n\nOptions:\n      --oss\n          Use open-source provider\n      --no-daemon\n          Run without the shared background server, even if it is already running\n\n  -h, --help\n';
const HELP_OLD = 'Codex CLI\n\nOptions:\n      --oss\n          Use open-source provider\n  -h, --help\n';

function codex({ channels = [DEFAULT, WORK], program = '/home/u/.vscode/extensions/openai.chatgpt-26.1215.41732-linux-x64/bin/linux-x86_64/codex', helpText = HELP_NEW,
  picked = null, e, platform = 'linux', shell = '/bin/bash', extensionPath = ROOT } = {}) {
  const w = fakeVscode({ shell, picked });
  const helps = [];
  const help = async (command, args, env) => { helps.push({ command, args, env }); return typeof helpText === 'function' ? helpText(command) : helpText; };
  const t = createCodexTerminal({ vscode: w.vscode, engine: () => (e === undefined ? { id: 'codex', label: 'Codex', program: async () => program, channels: () => channels } : e),
    help, extensionPath, isFolder: (p) => p === '/w/project', platform, sendAfterMs: 3000 });
  return { t, helps, ...w };
}

test('from an OpenCode page it opens a new opencode beside the editor, named and drawn as OpenCode\'s extension opens it, with the settings\' program and environment', async () => {
  const s = openCode();
  assert.equal(await s.t.open({ cwd: '/w/project' }), true);
  assert.deepEqual(s.picks, [], 'OpenCode has no channels to pick from');
  const x = s.terminals[0];
  assert.deepEqual({ name: x.o.name, cwd: x.o.cwd, location: x.o.location, isTransient: x.o.isTransient, shellPath: x.o.shellPath },
    { name: 'opencode', cwd: '/w/project', location: { viewColumn: -2 }, isTransient: true, shellPath: undefined });
  assert.equal(OC_NAME, 'opencode');
  assert.deepEqual(x.o.env, { ...SETTINGS_ENV, OPENCODE_CALLER: 'vscode', OPENCODE_DISABLE_AUTOUPDATE: '1' }, 'the settings\' environment, as OpenCode\'s extension marks the caller');
  assert.deepEqual(CALLER, { OPENCODE_CALLER: 'vscode', OPENCODE_DISABLE_AUTOUPDATE: '1' });
  assert.deepEqual(x.o.iconPath, { light: { scheme: 'file', fsPath: path.join(ROOT, 'images', 'logos', 'opencode-button-dark.svg') },
    dark: { scheme: 'file', fsPath: path.join(ROOT, 'images', 'logos', 'opencode-button-light.svg') } }, 'the extension\'s button-dark.svg in a light theme, button-light.svg in a dark one');
  assert.equal(x.shown, 1);
  s.integrate(x);
  assert.deepEqual(x.ran, [`${OC2.path} --standalone`], 'OpenCode 2 on a server of its own, which has this environment and ends with the terminal');
  assert.ok(!/(^|\s)(-c|--continue|-s|--session)(\s|$)/.test(x.ran[0]), 'no session argument: a new session, not this conversation');
  s.end(x, x.ran[0], 0);
  assert.equal(x.disposed, 1, 'opencode ending with exit code 0 closes the terminal');
  assert.deepEqual([s.events.integration.live, s.events.ended.live, s.events.closed.live], [0, 0, 0]);
});

test('OpenCode 1 gets no argument; the Command Palette opens it beside the editor with no folder', async () => {
  assert.deepEqual(argsFor(OC1.version), []);
  assert.deepEqual(argsFor(OC2.version), ['--standalone']);
  assert.deepEqual(argsFor(undefined), []);
  const s = openCode({ found: OC1 });
  assert.equal(await s.t.open(), true);
  const x = s.terminals[0];
  assert.equal('cwd' in x.o, false);
  assert.deepEqual(x.o.location, { viewColumn: -2 });
  s.integrate(x);
  assert.deepEqual(x.ran, ['/usr/local/bin/opencode']);
  x.dispose();
});

test('OpenCode not found, or its search failing, says so and opens nothing; a later opencode run that ends with 0 closes it, 127 says it could not start', async () => {
  let s = openCode({ found: null });
  assert.equal(await s.t.open({ cwd: '/w/project' }), false);
  assert.deepEqual(s.warnings, ['OpenCode was not found. Set the path of opencode in the settings, or install OpenCode.']);
  assert.equal(s.terminals.length, 0);
  s = openCode({ found: () => { throw new Error('not installed'); } });
  assert.equal(await s.t.open({}), false);
  assert.equal(s.warnings.length, 1);

  s = openCode();
  await s.t.open({ cwd: '/w/project' });
  const x = s.terminals[0];
  s.integrate(x);
  s.end(x, x.ran[0], 127);
  await new Promise((r) => setImmediate(r));
  assert.deepEqual(s.warnings, [`The terminal could not start ${OC2.path}. Set the path of opencode in the settings.`]);
  assert.equal(x.disposed, 0);
  s.end(x, 'ls', 0);
  assert.equal(x.disposed, 0, 'another command of the user\'s leaves it');
  s.end(x, 'opencode --continue', 0);
  assert.equal(x.disposed, 1, 'another opencode run there that ends with exit code 0 closes it, as claude\'s does Claude Code\'s');
});

test('from a Codex page it opens a new codex in the panel, with the channel\'s program, arguments and environment, and --no-daemon where its help lists it', async () => {
  const s = codex();
  assert.equal(await s.t.open({ cwd: '/w/project', channel: 'Work', location: 'bottom' }), true);
  assert.deepEqual(s.picks, [], 'the page names the channel');
  assert.deepEqual(s.helps, [{ command: WORK.program, args: ['--profile', 'work', '--help'], env: WORK.env }], 'its help is read once, with the channel\'s arguments and environment');
  const x = s.terminals[0];
  assert.deepEqual({ name: x.o.name, env: x.o.env, cwd: x.o.cwd, location: x.o.location, isTransient: x.o.isTransient, shellPath: x.o.shellPath },
    { name: 'Codex', env: WORK.env, cwd: '/w/project', location: 1, isTransient: true, shellPath: undefined });
  assert.equal(CX_NAME, 'Codex');
  assert.deepEqual(x.o.iconPath, { light: { scheme: 'file', fsPath: path.join(ROOT, 'images', 'logos', 'codex.svg') },
    dark: { scheme: 'file', fsPath: path.join(ROOT, 'images', 'logos', 'codex-white.svg') } }, 'Codex\'s blossom-black.svg in a light theme, blossom-white.svg in a dark one');
  s.integrate(x);
  assert.deepEqual(x.ran, ['/opt/codex-work/codex --profile work --no-daemon']);
  assert.ok(!/(^|\s)(resume|fork|--last)(\s|$)/.test(x.ran[0]), 'no session argument: a new session, not this conversation');
  s.end(x, 'codex resume --last', 0);
  assert.equal(x.disposed, 1, 'another codex run there that ends with exit code 0 closes it');
});

test('a codex whose help does not list --no-daemon, or whose help cannot be read, gets no option; a channel with no program starts the engine\'s', async () => {
  let s = codex({ helpText: HELP_OLD });
  await s.t.open({ channel: 'Work', location: 'bottom' });
  s.integrate(s.terminals[0]);
  assert.deepEqual(s.terminals[0].ran, ['/opt/codex-work/codex --profile work']);
  s.terminals[0].dispose();

  s = codex({ helpText: '' });
  await s.t.open({ cwd: '/w/gone', channel: 'Removed', location: 'bottom' });
  const x = s.terminals[0];
  assert.equal('cwd' in x.o, false, 'a folder that is not one is left out');
  assert.deepEqual(x.o.env, {}, 'a channel no longer in the settings stands for the first');
  s.integrate(x);
  assert.deepEqual(x.ran, ['/home/u/.vscode/extensions/openai.chatgpt-26.1215.41732-linux-x64/bin/linux-x86_64/codex']);
  x.dispose();
});

test('from the Command Palette it asks which Codex channel when there are several, and opens beside the editor', async () => {
  let s = codex({ picked: 'Work' });
  assert.equal(await s.t.open(), true);
  assert.equal(s.picks.length, 1);
  assert.equal(s.picks[0].opts.title, 'Open a New Codex Session in Terminal: choose a channel');
  assert.deepEqual(s.picks[0].list.map((x) => [x.label, x.description]), [['Default', ''], ['Work', '/opt/codex-work/codex --profile work']]);
  assert.deepEqual(s.terminals[0].o.location, { viewColumn: -2 });
  s.terminals[0].dispose();
  s = codex({ picked: null });
  assert.equal(await s.t.open(), false, 'no pick, no terminal');
  assert.equal(s.terminals.length, 0);
  assert.deepEqual(s.helps, [], 'and no help read');
});

test('without the engine, a channel or a program it says so in Codex\'s words and opens nothing', async () => {
  let s = codex({ e: null });
  assert.equal(await s.t.open({}), false);
  assert.deepEqual(s.warnings, ['Codex is not available here.']);
  s = codex({ channels: [] });
  assert.equal(await s.t.open({}), false);
  assert.deepEqual(s.warnings, ['Codex has no channel in the settings.']);
  s = codex({ channels: [DEFAULT], program: '' });
  assert.equal(await s.t.open({ location: 'bottom' }), false);
  assert.deepEqual(s.warnings, ['Codex was not found. Set the program of the channel in the settings.']);
  assert.equal(s.terminals.length, 0);
});

test('on Windows npm\'s codex.cmd runs in the shell, its help read through the codex.exe it runs; quoting follows the shell', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cx-term-'));
  const cmd = path.join(dir, 'codex.cmd');
  fs.writeFileSync(cmd, '@ECHO off\r\n"%dp0%\\codex.exe" %*\r\n');
  fs.writeFileSync(path.join(dir, 'codex.exe'), '');
  const s = codex({ platform: 'win32', shell: 'C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe',
    channels: [{ name: 'npm', program: cmd, args: [], env: {} }] });
  await s.t.open({ location: 'bottom' });
  assert.deepEqual(s.helps.map((h) => h.command), [path.join(dir, 'codex.exe')], 'Node starts no .cmd without a shell');
  s.integrate(s.terminals[0]);
  assert.equal(s.terminals[0].ran[0], `${/^[A-Za-z0-9_./:\\=+-]+$/.test(cmd) ? cmd : `& '${cmd}'`} --no-daemon`);
  s.terminals[0].dispose();

  const o = openCode({ platform: 'win32', shell: 'C:\\Windows\\System32\\cmd.exe', found: { path: 'C:\\Users\\u\\AppData\\Roaming\\npm\\opencode.cmd', version: OC2.version } });
  await o.t.open({});
  o.integrate(o.terminals[0]);
  assert.deepEqual(o.terminals[0].ran, ['C:\\Users\\u\\AppData\\Roaming\\npm\\opencode.cmd --standalone']);
  const p = openCode({ platform: 'win32', shell: '', found: { path: 'C:\\Program Files\\OpenCode\\opencode.exe', version: OC2.version } });
  await p.t.open({});
  p.integrate(p.terminals[0]);
  assert.deepEqual(p.terminals[0].ran, ["& 'C:\\Program Files\\OpenCode\\opencode.exe' --standalone"], 'VS Code\'s default shell on Windows is PowerShell');
});

test('on macOS the command line is quoted for its POSIX shell, zsh by default', async () => {
  const s = openCode({ platform: 'darwin', shell: '/bin/zsh', found: { path: '/Users/u/Library/Application Support/opencode/bin/opencode', version: OC2.version } });
  await s.t.open({ cwd: '/w/project' });
  s.integrate(s.terminals[0]);
  assert.deepEqual(s.terminals[0].ran, ["'/Users/u/Library/Application Support/opencode/bin/opencode' --standalone"]);
  const c = codex({ platform: 'darwin', shell: '/bin/zsh', channels: [{ name: 'Mine', program: "/Users/u/My Tools/it's codex", args: ['--profile', 'a b'], env: {} }] });
  await c.t.open({ location: 'bottom' });
  c.integrate(c.terminals[0]);
  assert.deepEqual(c.terminals[0].ran, ["'/Users/u/My Tools/it'\"'\"'s codex' --profile 'a b' --no-daemon"]);
  const f = codex({ platform: 'darwin', shell: '/opt/homebrew/bin/fish', channels: [DEFAULT] });
  await f.t.open({ location: 'bottom' });
  f.integrate(f.terminals[0]);
  assert.match(f.terminals[0].ran[0], /^\/home\/u\/\.vscode\/extensions\/\S+\/codex --no-daemon$/, 'any shell on macOS gets POSIX quoting');
});

test('the help is read as codex prints it: the option where codex 0.179 lists it, nothing for a program that cannot start', async () => {
  assert.equal(listsNoDaemon(HELP_NEW), true);
  assert.equal(listsNoDaemon(HELP_OLD), false);
  assert.equal(listsNoDaemon('      --no-daemonize\n'), false);
  assert.equal(listsNoDaemon(''), false);
  assert.match(await readHelp(process.execPath, ['-e', 'console.log("      --no-daemon\\n          Run without the shared background server")'], { AT_TEST: '1' }), /--no-daemon/);
  assert.equal(await readHelp(path.join(os.tmpdir(), 'no-such-codex-program'), ['--help'], {}), '');
});

test('the icons on the terminals\' tabs are the official files, packed with their notices', () => {
  assert.deepEqual(OC_ICON, { light: ['images', 'logos', 'opencode-button-dark.svg'], dark: ['images', 'logos', 'opencode-button-light.svg'] });
  assert.deepEqual(CX_ICON, { light: ['images', 'logos', 'codex.svg'], dark: ['images', 'logos', 'codex-white.svg'] });
  for (const f of [...Object.values(OC_ICON), ...Object.values(CX_ICON)]) assert.ok(fs.existsSync(path.join(ROOT, ...f)), f.join('/'));
  const notices = read(ROOT, '..', 'ThirdPartyNotices.txt');
  assert.match(notices, /chat\/images\/logos\/opencode-button-dark\.svg and chat\/images\/logos\/opencode-button-light\.svg are images\/button-dark\.svg\nand images\/button-light\.svg from OpenCode's extension for VS Code \(sst-dev\.opencode, version 1\.0\.1/);
  assert.match(notices, /chat\/images\/logos\/codex-white\.svg is resources\/blossom-white\.svg from\nversion 26\.1215\.41732/);
});

test('an OpenCode or Codex page\'s command menu lists Open in Terminal in Customize, in its agent\'s words, saying it is a new session; a Claude Code page\'s is as it was', () => {
  const own = (description) => [{ name: 'terminal', description, icon: 'terminal' }, { name: 'instructions', description: 'Open AGENTS.md', icon: 'book' }];
  const rowOf = (agentName, query = '') => C.slashItems([], own('the host\'s words'), query, { agentName }).find((x) => x.name === 'terminal');
  for (const [agentName, label] of [['OpenCode', 'Open new opencode session in Terminal'], ['Codex', 'Open new Codex session in Terminal'], ['Claude Code', 'Open Claude in Terminal']]) {
    const r = rowOf(agentName);
    assert.ok(r, agentName);
    assert.deepEqual({ label: r.label, section: r.section, action: r.action, page: r.page, panel: r.panel, description: r.description },
      { label, section: 'Customize', action: 'slash_command_terminal', page: true, panel: true, description: 'the host\'s words' }, `${agentName}: its row, the host's words its tooltip`);
    assert.equal(r.note, undefined, `${agentName}: nothing beside its name, the terminal's prompt at its right`);
    assert.ok(rowOf(agentName, 'term'), `${agentName}: typed words find it`);
  }
  assert.ok(C.slashItems([], own('x'), 'terminal', { agentName: 'OpenCode' }).some((x) => x.name === 'terminal'), '/terminal finds it on an OpenCode page');
});

test('the terminal\'s prompt at the right of Open in Terminal is an icon\'s size on a Codex page as on the other pages', () => {
  const css = read(ROOT, 'media', 'claude-menu-look.css');
  const rule = (who) => new RegExp(`${who} #menu\\[data-kind="slash"\\] \\.menu-item\\.panel > \\.menu-prompt-icon \\{[^}]*\\bwidth: 16px;[^}]*\\bheight: 16px;[^}]*\\bfill: none;`);
  assert.match(css, rule('body\\[data-look="panel"\\]'), 'a Claude Code or OpenCode page\'s, as it was');
  assert.match(css, rule('body\\[data-look="codex"\\]'), 'a Codex page\'s, which the other pages\' rule leaves out');
});

test('an OpenCode and a Codex page offer /terminal, which runs the commands for the conversation\'s folder, and a Codex one\'s channel in the panel', () => {
  const index = read(ROOT, 'index.js');
  assert.match(index, /if \(engine === 'opencode' \|\| codex\) list\.push\(\{ name: 'terminal', description: TERMINAL_HOVER\[engine\], icon: 'terminal' \}\);/);
  assert.match(index, /opencode: 'Start a new opencode session in a terminal\. This conversation stays here',\n\s*codex: 'Start a new Codex session in a terminal\. This chat stays here',/);
  assert.match(index, /if \(name === 'terminal' && conv\.engine !== 'claude'\) return terminalHere\(conv\);/);
  assert.match(index, /executeCommand\(codex \? CODEX_TERMINAL : OPENCODE_TERMINAL, \{ cwd: typeof conv\.cwd === 'string' \? conv\.cwd : '',\n\s*\.\.\.\(channel \? \{ channel \} : \{\}\), \.\.\.\(codex \? \{ location: 'bottom' \} : \{\}\) \}\)/);
  assert.match(index, /find\(\(x\) => x && x\.id === 'channel'\)/, 'a Codex page\'s channel is the one its options name');
  assert.match(index, /createOpenCodeTerminal\(\{ vscode, found: \(\) => Promise\.resolve\(\)\.then\(\(\) => backend\.detect\(\)\)\.catch\(\(\) => null\),\n\s*env: \(\) => settings\.options\(\)\.env, extensionPath: context\.extensionPath, log \}\)/,
    'the OpenCode the backend finds, with the settings\' environment');
  assert.match(index, /createCodexTerminal\(\{ vscode, engine: \(\) => \(backend\.engines\(\) \|\| \[\]\)\.find\(\(x\) => x && x\.id === 'codex'\) \|\| null,\n\s*extensionPath: context\.extensionPath, log \}\)/);
});

test('the commands are registered and contributed, their titles saying they open a new session, and left out of the Command Palette: a conversation\'s command menu and /terminal run them', () => {
  assert.equal(OC_COMMAND, 'agentTower.chat.openOpenCodeInTerminal');
  assert.equal(CX_COMMAND, 'agentTower.chat.openCodexInTerminal');
  const index = read(ROOT, 'index.js');
  assert.match(index, /registerCommand\(OPENCODE_TERMINAL, \(arg\) => openCodeTerminal\.open\(terminalArg\(arg\)\)\)/);
  assert.match(index, /registerCommand\(CODEX_TERMINAL, \(arg\) => codexTerminal\.open\(terminalArg\(arg\)\)\)/);
  const pkg = JSON.parse(read(ROOT, '..', 'package.json'));
  assert.deepEqual(pkg.contributes.commands.filter((x) => [OC_COMMAND, CX_COMMAND].includes(x.command)), [
    { command: OC_COMMAND, title: 'Open a New opencode Session in Terminal', category: 'Agent Tower' },
    { command: CX_COMMAND, title: 'Open a New Codex Session in Terminal', category: 'Agent Tower' }]);
  assert.deepEqual(pkg.contributes.menus.commandPalette.filter((x) => [OC_COMMAND, CX_COMMAND].includes(x.command)),
    [{ command: OC_COMMAND, when: 'false' }, { command: CX_COMMAND, when: 'false' }]);
});

test('Codex and OpenCode found nowhere: their warnings offer to install them, as an agent that names its engine to install does', async () => {
  const tick = () => new Promise((r) => setImmediate(r));
  const cx = codex({ channels: [DEFAULT], program: '' });
  assert.equal(await cx.t.open({}), false);
  await tick();
  assert.deepEqual([cx.buttons, cx.commands], [[['Install Codex']], [['agentTower.installAgent', 'codex']]], 'Codex: Install Codex');
  const oc = openCode({ found: null });
  assert.equal(await oc.t.open({}), false);
  await tick();
  assert.deepEqual([oc.buttons, oc.commands], [[['Install OpenCode']], [['agentTower.installAgent', 'opencode']]], 'OpenCode: Install OpenCode');
  /* The field is the agent's: an agent of another id that sets it gets its own button and command argument. */
  const w = fakeVscode();
  const t = createAgentTerminal({ vscode: w.vscode, agent: { label: 'Codex', name: 'Codex', notFound: 'Codex was not found.', noChannel: 'none', install: 'codex', cannotStart: () => '' },
    engine: () => ({ program: async () => '', channels: () => [DEFAULT] }) });
  assert.equal(await t.open({}), false);
  await tick();
  assert.deepEqual([w.warnings, w.buttons, w.commands], [['Codex was not found.'], [['Install Codex']], [['agentTower.installAgent', 'codex']]]);
});
