// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The Claude Code engine on Windows and macOS, checked on any system: what it starts for a claude.cmd of npm, pnpm or
 * Volta (src/engines/claude/shim.js, link.js), where it looks for the program on Windows (launch.js), the engine in the
 * conversation host on Windows (src/agent-host/remote.js), and the start time of a process on macOS (processes.js,
 * sessions.js openElsewhere).
 *
 * The launchers are written here as npm's cmd-shim 9 (and the one before 4.0), pnpm's @zkochan/cmd-shim 9 and Volta 2
 * write them, into a folder that stands for drive C: of a Windows machine; the engine is given the platform 'win32' and
 * reads that folder through the paths of the Windows machine. macOS's ps is the system's own ps where it takes
 * `-o lstart=` (Linux's procps and macOS do), with the platform 'darwin'.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const childProcess = require('child_process');
const { EventEmitter } = require('events');
const { PassThrough } = require('stream');

const W = path.win32;
const PROFILE = 'C:\\Users\\Ann Lee';
const APPDATA = `${PROFILE}\\AppData\\Roaming`;
const LOCAL = `${PROFILE}\\AppData\\Local`;
const PKG = 'node_modules\\@anthropic-ai\\claude-code';
const SID = '0c8e5f3a-2b7d-4e91-a6c4-9d3f1e2b7a58';

/* A folder standing for drive C: and the reading of it through Windows paths. */
function drive(root) {
  const real = (p) => path.join(root, ...W.normalize(p).replace(/^[A-Za-z]:\\?/, '').split('\\').filter(Boolean));
  return {
    put(p, text = 'MZ') { const r = real(p); fs.mkdirSync(path.dirname(r), { recursive: true }); fs.writeFileSync(r, text); return p; },
    io: {
      readFile: (p) => fs.readFileSync(real(p), 'utf8'),
      exists: (p) => { try { return fs.statSync(real(p)).isFile(); } catch (_) { return false; } },
      isProgram: (p) => fs.readFileSync(real(p), 'latin1').startsWith('MZ'),
    },
  };
}

/* npm's cmd-shim 9, for a program without a shebang (the claude.exe of Claude Code's package) and for a script run by
   `prog` with `args` from its shebang. */
const HEAD = '@ECHO off\r\nGOTO start\r\n:find_dp0\r\nSET dp0=%~dp0\r\nEXIT /b\r\n:start\r\nSETLOCAL\r\nCALL :find_dp0\r\n';
const npmDirect = (rel) => `${HEAD}"%dp0%\\${rel}"   %*\r\n`;
const npmScript = (rel, { prog = 'node', args = '', vars = '' } = {}) => `${HEAD}${vars}\r\n`
  + `IF EXIST "%dp0%\\${prog}.exe" (\r\n  SET "_prog=%dp0%\\${prog}.exe"\r\n) ELSE (\r\n  SET "_prog=${prog}"\r\n)\r\n\r\n`
  + `endLocal & goto #_undefined_# 2>NUL || title %COMSPEC% & set PATHEXT=%PATHEXT:;.JS;=;% & "%_prog%" ${args} "%dp0%\\${rel}" %*\r\n`;
/* The cmd-shim before 4.0 (npm 6), for a script. */
const npmOld = (rel) => '\r\n@IF EXIST "%~dp0\\node.exe" (\r\n'
  + `  "%~dp0\\node.exe"  "%~dp0\\${rel}" %*\r\n) ELSE (\r\n  @SETLOCAL\r\n  @SET PATHEXT=%PATHEXT:;.JS;=;%\r\n  node  "%~dp0\\${rel}" %*\r\n)`;
/* pnpm's, with the NODE_PATH it sets. */
const pnpmHead = (np) => `@SETLOCAL\r\n@IF NOT DEFINED NODE_PATH (\r\n  @SET "NODE_PATH=${np}"\r\n) ELSE (\r\n  @SET "NODE_PATH=${np};%NODE_PATH%"\r\n)\r\n`;
const pnpmDirect = (rel, np) => `${pnpmHead(np)}@"%~dp0\\${rel}"   %*\r\n`;
const pnpmScript = (rel, np) => `${pnpmHead(np)}@IF EXIST "%~dp0\\node.exe" (\r\n  "%~dp0\\node.exe"  "%~dp0\\${rel}" %*\r\n) ELSE (\r\n`
  + `  @SET PATHEXT=%PATHEXT:;.JS;=;%\r\n  node  "%~dp0\\${rel}" %*\r\n)\r\n`;
/* Volta's, the same for every tool. */
const VOLTA_SHIM = '@echo off\nvolta run %~n0 %*\n';

function fakeChild() {
  const c = new EventEmitter();
  c.stdin = new PassThrough(); c.stdout = new PassThrough(); c.stderr = new PassThrough(); c.pid = 4321; c.kill = () => {};
  return c;
}

async function windowsPart({ eq, ok, bad, tmp, root }) {
  const { windowsLaunch, shimProgram, isProgram } = require(path.join(root, 'src', 'engines', 'claude', 'shim.js'));
  const { startLink } = require(path.join(root, 'src', 'engines', 'claude', 'link.js'));
  const C = drive(tmp('win-drive'));
  const npm = `${APPDATA}\\npm`;
  const env = { Path: `C:\\Windows\\System32;"C:\\Program Files\\nodejs";${npm}`, PATHEXT: '.COM;.EXE;.BAT;.CMD;.VBS;.JS', ComSpec: 'C:\\Windows\\System32\\cmd.exe',
    LOCALAPPDATA: LOCAL, ProgramFiles: 'C:\\Program Files' };
  const args = ['--output-format', 'stream-json', '--resume', SID, '--model', 'claude-sonnet-4-5[1m]', '--setting-sources=user,project,local'];
  const launchOf = (command, a = args) => windowsLaunch({ command, args: a, env }, C.io);

  /* npm's launcher for the claude.exe of Claude Code's package, as npm installs it today */
  const exe = C.put(`${npm}\\${PKG}\\bin\\claude.exe`);
  C.put(`${npm}\\claude.cmd`, npmDirect(`${PKG}\\bin\\claude.exe`));
  eq(launchOf(`${npm}\\claude.cmd`), { command: exe, args, via: 'shim' }, 'npm\'s claude.cmd is started as the claude.exe of the package it runs, with the arguments as they are');
  {
    const d = tmp('win-exe-head');
    fs.writeFileSync(path.join(d, 'real.exe'), Buffer.from([0x4d, 0x5a, 0x90, 0x00]));
    fs.writeFileSync(path.join(d, 'text.exe'), 'echo "Error: claude native binary not installed." >&2\n');
    eq([isProgram(path.join(d, 'real.exe')), isProgram(path.join(d, 'text.exe')), isProgram(path.join(d, 'none.exe'))], [true, false, true],
      'an .exe is a program when it begins with MZ; one that cannot be read is left for the start to report');
  }
  /* the package as npm leaves it when its install script did not run: bin\claude.exe is the text the package ships */
  const unbuilt = 'C:\\tools\\npm-unbuilt';
  C.put(`${unbuilt}\\${PKG}\\bin\\claude.exe`, 'echo "Error: claude native binary not installed." >&2\nexit 126\n');
  C.put(`${unbuilt}\\claude.cmd`, npmDirect(`${PKG}\\bin\\claude.exe`));
  let unbuiltError = '';
  try { launchOf(`${unbuilt}\\claude.cmd`); } catch (e) { unbuiltError = e.message; }
  eq([/install script/.test(unbuiltError), /--allow-scripts/.test(unbuiltError), /agentTower\.chat\.claude\.channels/.test(unbuiltError)], [true, true, true],
    'a claude.exe that is still the text Claude Code\'s package ships is not started, and the error says to install it with its script, or where to name a program');

  /* a script run by node: node beside the launcher, else on PATH */
  const script = `${PKG}\\cli.js`;
  const dir1 = 'C:\\tools\\npm-a';
  C.put(`${dir1}\\claude.cmd`, npmScript(script));
  C.put(`${dir1}\\${script}`, '#!/usr/bin/env node\n');
  const pathNode = C.put('C:\\Program Files\\nodejs\\node.exe');
  eq(launchOf(`${dir1}\\claude.cmd`), { command: pathNode, args: [`${dir1}\\${script}`, ...args], via: 'shim' },
    'for a launcher of a script, node is the one on PATH when none is beside the launcher, and the script comes first');
  const beside = C.put(`${dir1}\\node.exe`);
  eq(launchOf(`${dir1}\\claude.cmd`).command, beside, 'and the node beside the launcher when there is one, as the launcher would');
  const dir2 = 'C:\\tools\\npm-b';
  C.put(`${dir2}\\claude.cmd`, npmScript(script, { args: '--no-warnings' }));
  eq(launchOf(`${dir2}\\claude.cmd`).args.slice(0, 2), ['--no-warnings', `${dir2}\\${script}`], 'the arguments of the script\'s shebang come before the script');
  const dir3 = 'C:\\tools\\npm-old';
  C.put(`${dir3}\\claude.cmd`, npmOld(script));
  eq(launchOf(`${dir3}\\claude.cmd`), { command: pathNode, args: [`${dir3}\\${script}`, ...args], via: 'shim' },
    'the launcher of npm before cmd-shim 4.0 runs the ELSE line\'s node from PATH when no node is beside it');
  const besideOld = C.put(`${dir3}\\node.exe`);
  eq(launchOf(`${dir3}\\claude.cmd`).command, besideOld, 'and its IF EXIST line\'s node when one is');

  /* pnpm's, whose package is below the launcher's folder */
  const pnpm = `${LOCAL}\\pnpm`;
  const np = `${pnpm}\\global\\5\\node_modules`;
  const pexe = C.put(`${pnpm}\\global\\5\\${PKG}\\bin\\claude.exe`);
  C.put(`${pnpm}\\claude.cmd`, pnpmDirect(`global\\5\\${PKG}\\bin\\claude.exe`, np));
  eq(launchOf(`${pnpm}\\claude.cmd`), { command: pexe, args, via: 'shim' }, 'pnpm\'s claude.cmd is started as the package\'s claude.exe');
  const pnpmB = `${LOCAL}\\pnpm-b`;
  C.put(`${pnpmB}\\claude.cmd`, pnpmScript(`..\\pnpm-b-store\\${script}`, np));
  eq(launchOf(`${pnpmB}\\claude.cmd`).args.slice(0, 1), [`${LOCAL}\\pnpm-b-store\\${script}`], 'a script of pnpm\'s, named with .. from the launcher, is given as a plain path');

  /* Volta's: the program of the package Volta installed, from its own records */
  const volta = `${LOCAL}\\Volta`;
  C.put(`${volta}\\bin\\claude.cmd`, VOLTA_SHIM);
  const image = `${volta}\\tools\\image\\packages\\@anthropic-ai\\claude-code`;
  const vexe = C.put(`${image}\\${PKG}\\bin\\claude.exe`);
  C.put(`${image}\\claude.cmd`, npmDirect(`${PKG}\\bin\\claude.exe`));
  C.put(`${volta}\\tools\\user\\bins\\claude.json`, JSON.stringify({ name: 'claude', package: '@anthropic-ai/claude-code', version: '2.1.346',
    platform: { node: '22.11.0', npm: null, yarn: null }, manager: 'Npm' }, null, 2));
  eq(launchOf(`${volta}\\bin\\claude.cmd`), { command: vexe, args, via: 'shim' }, 'Volta\'s claude.cmd is started as the claude.exe of the package Volta installed for it');
  /* without Volta's records: `volta run claude`, which hands the arguments to cmd.exe */
  const volta2 = `${LOCAL}\\Volta2`;
  C.put(`${volta2}\\bin\\claude.cmd`, VOLTA_SHIM);
  const voltaExe = C.put('C:\\Program Files\\Volta\\volta.exe');
  eq(launchOf(`${volta2}\\bin\\claude.cmd`), { command: voltaExe, args: ['run', 'claude', ...args], via: 'volta' },
    'a Volta launcher whose package cannot be found runs `volta run <its name>`, Volta found in Program Files');
  let viaVolta = '';
  try { viaVolta = launchOf(`${volta2}\\bin\\claude.cmd`, [...args, '--append-system-prompt', 'a & b']).via; } catch (_) { viaVolta = 'refused'; }
  eq(viaVolta, 'refused', 'and is not started with arguments cmd.exe would change, since volta passes them to cmd.exe');

  /* Bun writes an .exe, which is started as it is */
  const bun = C.put(`${PROFILE}\\.bun\\bin\\claude.exe`);
  eq(launchOf(bun), { command: bun, args, via: 'program' }, 'an .exe, such as the one Bun writes for a package, is started as it is');
  eq(launchOf('claude'), { command: exe, args, via: 'shim' },
    'a program named without a folder is looked for on PATH as cmd.exe does, a .cmd found there being started as the program it runs');

  /* scripts that are not launchers, or launchers whose program is not there: through cmd.exe */
  const own = C.put('C:\\Users\\Ann Lee\\bin\\claude-work.cmd', '@echo off\r\nset CLAUDE_CONFIG_DIR=C:\\work\\.claude\r\n"C:\\Users\\Ann Lee\\.local\\bin\\claude.exe" %*\r\n');
  eq(launchOf(own), { command: env.ComSpec, args: ['/d', '/s', '/c', 'call', own, ...args], via: 'cmd' },
    'a script of the user\'s own that sets a variable is not taken for a launcher: cmd.exe runs it, with `call` so that the line does not start with a quote');
  const vars = C.put('C:\\tools\\npm-env\\claude.cmd', npmScript(script, { vars: '@SET FOO=bar\r\n' }));
  eq(launchOf(vars).via, 'cmd', 'nor is a launcher that sets the variables of its script\'s shebang');
  const twice = C.put('C:\\tools\\twice\\claude.cmd', '@echo off\r\n"C:\\tools\\pre.exe" %*\r\n"C:\\tools\\claude.exe" %*\r\n');
  C.put('C:\\tools\\pre.exe'); C.put('C:\\tools\\claude.exe');
  eq(launchOf(twice).via, 'cmd', 'nor one that runs two programs outside an IF EXIST');
  const gone = C.put('C:\\tools\\gone\\claude.cmd', npmDirect(`${PKG}\\bin\\claude.exe`));
  eq(launchOf(gone).via, 'cmd', 'a launcher whose program is not there runs through cmd.exe, which says so');
  let threw = '';
  try { launchOf(own, [...args, '--append-system-prompt', 'say "hi" & 100%']); } catch (e) { threw = e.message; }
  eq([/agentTower\.chat\.claude\.channels/.test(threw), /"program"/.test(threw), threw.includes('say')], [true, true, false],
    'a script whose arguments hold characters cmd.exe acts on is not started, and the error names the setting to set the program in, not the arguments');
  eq(['a&b', 'x|y', '<in', 'out>', '%PATH%', '!x!', 'a^b', '"q"', 'f(1)', 'line\nbreak'].map((a) => { try { return launchOf(own, [a]).via; } catch (_) { return 'refused'; } }),
    Array(10).fill('refused'), 'each of & | < > % ! ^ " ( ) and a line break keeps an argument from going through cmd.exe');
  eq(shimProgram(`${npm}\\claude.cmd`, { env, ...C.io }), { command: exe, args: [] }, 'shimProgram gives the program and the arguments the launcher adds');

  /* startLink: no shell, on Windows the program the launcher runs */
  const calls = [];
  const spawn = (command, a, o) => { calls.push({ command, args: a, shell: o.shell, env: o.env === launchEnv }); return fakeChild(); };
  const launchEnv = env;
  startLink({ command: `${npm}\\claude.cmd`, args, env: launchEnv }, { spawn, platform: 'win32', resolve: C.io });
  startLink({ command: '/opt/x/claude.cmd', args, env: launchEnv }, { spawn, platform: 'linux', resolve: C.io });
  eq(calls, [{ command: exe, args, shell: undefined, env: true }, { command: '/opt/x/claude.cmd', args, shell: undefined, env: true }],
    'startLink starts no shell: on Windows it starts the program npm\'s claude.cmd runs, with the launch\'s variables, and elsewhere what it is given');
  let refused = '';
  try { startLink({ command: own, args: ['a&b'], env: launchEnv }, { spawn, platform: 'win32', resolve: C.io }); } catch (e) { refused = e.message; }
  if (/cmd\.exe/.test(refused) && calls.length === 2) ok('startLink throws, starting nothing, for a script it cannot start'); else bad(`startLink for a script it cannot start: ${refused || 'no error'}, ${calls.length} starts`);
}

async function findPart({ eq, root }) {
  const L = require(path.join(root, 'src', 'engines', 'claude', 'launch.js'));
  const has = (set) => (p) => set.includes(p);
  const env = { Path: 'C:\\a;"C:\\Program Files\\b";C:\\c', PATHEXT: '.COM;.EXE;.JS;.VBS;.CMD' };
  eq([L.findProgram({ env, platform: 'win32', exists: has(['C:\\a\\claude.js', 'C:\\a\\claude.vbs', 'C:\\c\\claude.cmd']), fallbacks: [] }),
    L.findProgram({ env, platform: 'win32', exists: has(['C:\\Program Files\\b\\claude.exe', 'C:\\c\\claude.cmd']), fallbacks: [] })],
  ['C:\\c\\claude.cmd', 'C:\\Program Files\\b\\claude.exe'],
  'on Windows PATH is looked in with the extensions of PATHEXT that start a program, a folder written in quotes included');
  const list = L.installedPrograms({ env: { APPDATA: APPDATA, LOCALAPPDATA: LOCAL, USERPROFILE: PROFILE }, home: PROFILE, platform: 'win32', read: () => { throw new Error('none'); } });
  const set = L.installedPrograms({ env: { APPDATA: APPDATA, LOCALAPPDATA: LOCAL, USERPROFILE: PROFILE, VOLTA_HOME: 'D:\\volta', PNPM_HOME: 'D:\\pnpm' }, home: PROFILE, platform: 'win32',
    read: () => { throw new Error('none'); } });
  eq([list.slice(-2), set.slice(-2)], [[`${LOCAL}\\Volta\\bin\\claude.cmd`, `${LOCAL}\\pnpm\\claude.cmd`], ['D:\\volta\\bin\\claude.cmd', 'D:\\pnpm\\claude.cmd']],
    'on Windows the launchers of Volta and pnpm are looked for in their folders, %VOLTA_HOME% and %PNPM_HOME% when set, else under %LOCALAPPDATA%');
}

async function hostPart({ eq, root }) {
  const file = path.join(root, 'src', 'agent-host', 'remote.js');
  require(file);
  const real = Object.getOwnPropertyDescriptor(process, 'platform');
  delete require.cache[require.resolve(file)];
  let onWindows;
  try {
    Object.defineProperty(process, 'platform', { value: 'win32' });
    onWindows = require(file).HOST_ENGINES;
  } finally {
    Object.defineProperty(process, 'platform', real);
    delete require.cache[require.resolve(file)];
    require(file);
  }
  eq(onWindows.includes('claude'), true, 'on Windows the Claude Code engine runs in the conversation host too');
}

async function macPart({ eq, ok, bad, note, tmp, root }) {
  const P = require(path.join(root, 'src', 'engines', 'claude', 'processes.js'));
  const S = require(path.join(root, 'src', 'engines', 'claude', 'sessions.js'));
  const seen = [];
  const exec = (a) => { seen.push(a.join(' ')); return 'Sun Dec  6 21:05:09 2026\n'; };
  eq([P.startOf(77, { platform: 'darwin', exec }), seen], [String(Date.UTC(2026, 11, 6, 21, 5, 9) / 1000), ['-o lstart= -p 77']],
    'on macOS a process\'s start time is read from ps -o lstart, as seconds since the epoch');
  eq([P.startOf(77, { platform: 'darwin', exec: () => '' }), P.startOf(77, { platform: 'darwin', exec: () => { throw new Error('gone'); } }),
    P.startOf(77, { platform: 'win32', exec: () => { throw new Error('ps is not run on Windows'); } })], ['', '', ''],
  'a process ps does not know has none, and Windows gives none');

  /* The system's own ps, as macOS's: in UTC and the C locale whatever the variables of the window say */
  let lstart = '';
  try { lstart = childProcess.execFileSync('ps', ['-o', 'lstart=', '-p', String(process.pid)], { encoding: 'utf8' }); } catch (_) { lstart = ''; }
  if (!lstart.trim()) note('ps here does not take -o lstart=: the start time of macOS was checked with a stand-in ps only');
  else {
    const tz = process.env.TZ, lc = process.env.LC_ALL;
    process.env.TZ = 'Asia/Kolkata'; process.env.LC_ALL = 'C';
    let got;
    try { got = Number(P.startOf(process.pid, { platform: 'darwin' })); } finally {
      if (tz === undefined) delete process.env.TZ; else process.env.TZ = tz;
      if (lc === undefined) delete process.env.LC_ALL; else process.env.LC_ALL = lc;
    }
    const want = (Date.now() - process.uptime() * 1000) / 1000;
    if (Math.abs(got - want) <= 3) ok('the system\'s ps gives this process\'s start time to the second, in UTC whatever TZ says');
    else bad(`the system's ps gave ${got} for this process, started at ${want}`);
    const line = P.argsOf(process.pid, { platform: 'darwin' });
    eq(line.includes(path.basename(process.argv[1] || 'node')), true, 'and its command line, from ps -o args');
  }

  eq([P.sameStart('18739623', '18739623', 'linux'), P.sameStart('18739623', '18739624', 'linux'), P.sameStart('', '1', 'linux'), P.sameStart('5', undefined, 'linux')],
    [true, false, null, null], 'on Linux start times are the same or not, and one that is missing tells nothing');
  const s = 1797197144;
  eq([P.sameStart(String(s), String(s * 1000 + 870), 'darwin'), P.sameStart(String(s), String(s + 1), 'darwin'), P.sameStart(String(s), String(s + 60), 'darwin'),
    P.sameStart(String(s), String((s + 60) * 1000), 'darwin'), P.sameStart(String(s), 'Sun Dec  6 21:05:09 2026', 'darwin'), P.sameStart(String(s), '123456', 'darwin'),
    P.sameStart('98765', '1234', 'darwin')],
  [true, true, false, false, null, null, false],
  'on macOS a procStart in seconds or milliseconds since the epoch is the same within a moment, and one in another form tells nothing');

  const config = tmp('mac-config');
  const env = { CLAUDE_CONFIG_DIR: config };
  fs.mkdirSync(path.join(config, 'sessions'), { recursive: true });
  const rec = (procStart) => fs.writeFileSync(path.join(config, 'sessions', '4242.json'), JSON.stringify({ pid: 4242, sessionId: SID, procStart, kind: 'interactive', entrypoint: 'cli' }));
  const open = () => !!S.openElsewhere(SID, { env, alive: () => true, start: () => String(s), platform: 'darwin' });
  const got = [];
  for (const v of [s * 1000 + 300, (s - 3600) * 1000, 'Sun Dec  6 21:05:09 2026', s]) { rec(v); got.push(open()); }
  eq(got, [true, false, true, true],
    'on macOS a conversation is open in a live process whose record\'s start time matches, not in a later one with its pid, and the pid decides when the record\'s form is not read');

  const store = tmp('mac-store');
  let now = '100';
  const list = () => JSON.parse(fs.readFileSync(path.join(store, P.FILE), 'utf8')).map((e) => e.pid);
  const procs = P.createProcesses({ dir: store, host: 1, alive: () => true, start: () => now, args: () => '' });
  procs.started(501, SID);
  now = '';
  procs.started(502, SID);
  const kept = list();
  now = '200';
  procs.started(503, SID);
  eq([kept, list()], [[501, 502], [502, 503]],
    'a process whose start time cannot be read for a moment is kept, one whose start time is another is a later process and is dropped, and one kept without a start time stays while its pid runs');
}

module.exports = async (h) => {
  await windowsPart(h);
  await findPart(h);
  await hostPart(h);
  await macPart(h);
};
