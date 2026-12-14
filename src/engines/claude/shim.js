// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What the engine starts on Windows for a program that is a .cmd or .bat. The engine starts no shell: the conversation
 * host's runners (src/agent-host/runner.js) start a program with child_process.spawn and nothing else, and Node starts
 * a .cmd or .bat only through cmd.exe (EINVAL without the shell option since CVE-2024-27980). Yet `claude` is often one:
 * the launcher npm, pnpm or Yarn writes for a package's program (cmd-shim), or the one Volta writes for a tool.
 *
 * windowsLaunch(launch) gives what to start for launch = { command, args, env }:
 *   - a program that is not a script, such as claude.exe or the .exe Bun writes for a package: itself;
 *   - a launcher of npm, pnpm, Yarn or Volta (shimProgram): the program it runs, with the arguments it puts before the
 *     ones it is given: the package's claude.exe, or node with the package's script; for Volta, the program of the
 *     package Volta installed, found from Volta's own records, else `volta run <name>`, which passes the arguments on
 *     through cmd.exe;
 *   - any other script, or a launcher whose program is not there: cmd.exe running it with `call`, when its arguments hold
 *     none of the characters cmd.exe gives a meaning to; else it throws, saying to name the program in a channel.
 * A launcher is taken for one only when each of its lines is one those launchers write, so that a script of the user's
 * own that sets a variable, or does more than start one program, runs as it is, through cmd.exe. Of what the launchers
 * write, only pnpm's NODE_PATH is not carried over: the program of Claude Code's package is an executable, or a script
 * that holds its modules.
 */
const fs = require('fs');
const W = require('path').win32;

/* Characters cmd.exe acts on in a command line, and line ends; parentheses, which end the block a launcher may run its
   program in (IF EXIST ... ( ... )). An argument with one is not passed through cmd.exe. */
const CMD_SPECIAL = /["%!^&|<>()\r\n]/;
/* The same, for the path of the script cmd.exe runs: it is passed quoted when it has a space, and outside a block. */
const PATH_SPECIAL = /["%!^&|<>\r\n]/;
const MAX_SCRIPT = 64 * 1024;
/* A launcher can run another (Volta's runs the package's npm launcher); this many in a row are followed. */
const DEPTH = 3;
/* The lines of the launchers besides the ones that run the program, without a leading @, in lower case: npm's cmd-shim
   (the current one and the one before 4.0), pnpm's (@zkochan/cmd-shim) and Volta's. */
const KNOWN_LINES = [
  /^$/, /^echo off$/, /^setlocal$/, /^endlocal$/, /^goto start$/, /^:find_dp0$/, /^:start$/, /^set dp0=%~dp0$/, /^exit \/b$/,
  /^call :find_dp0$/, /^if exist "[^"]+" \($/, /^\) else \($/, /^\)$/, /^set "_prog=[^"]+"$/, /^set pathext=%pathext:;\.js;=;%$/,
  /^if not defined node_path \($/, /^set "node_path=[^"]*"$/,
];
/* What the current cmd-shim puts before the program on the line that runs it, joined by `&`. */
const KNOWN_LEADS = [/^endlocal$/, /^goto #_undefined_# 2>nul \|\| title %comspec%$/, /^set pathext=%pathext:;\.js;=;%$/];

const isScript = (file) => /\.(cmd|bat)$/i.test(String(file || ''));
const bare = (line) => line.trim().replace(/^@/, '').toLowerCase();

function isFile(p) {
  try { return fs.statSync(p).isFile(); } catch (_) { return false; }
}

/* Whether an .exe begins as a Windows program does (MZ); true when it cannot be read, for the start to say why. */
function isProgram(p) {
  let fd;
  try {
    fd = fs.openSync(p, 'r');
    const b = Buffer.alloc(2);
    return fs.readSync(fd, b, 0, 2, 0) < 2 || b.toString('latin1') === 'MZ';
  } catch (_) {
    return true;
  } finally {
    if (fd !== undefined) try { fs.closeSync(fd); } catch (_) { /* closed */ }
  }
}

/* A variable of `env`, whose names Windows does not tell apart by case (Path, PATH). */
function envGet(env, name) {
  if (!env) return '';
  if (typeof env[name] === 'string') return env[name];
  const k = Object.keys(env).find((x) => x.toUpperCase() === name.toUpperCase());
  return k && typeof env[k] === 'string' ? env[k] : '';
}

/* The folders of PATH, without the quotes one may be written in. */
const pathDirs = (env) => envGet(env, 'PATH').split(';').map((d) => d.trim().replace(/^"(.*)"$/, '$1')).filter(Boolean);

/* The first `name`.exe or `name`.com in the folders of PATH, or ''. A script is not taken: it would need cmd.exe again. */
function onPath(name, env, exists) {
  const names = /\.(exe|com)$/i.test(name) ? [name] : [`${name}.exe`, `${name}.com`];
  for (const dir of pathDirs(env)) {
    for (const n of names) { const p = W.join(dir, n); if (exists(p)) return p; }
  }
  return '';
}

/* `line` cut at each `&` outside quotes. */
function segments(line) {
  const out = [];
  let cur = '';
  let quoted = false;
  for (const ch of line) {
    if (ch === '"') quoted = !quoted;
    if (ch === '&' && !quoted) { out.push(cur.trim()); cur = ''; continue; }
    cur += ch;
  }
  out.push(cur.trim());
  return out;
}

/* The words of a command, quoted or not, without their quotes. */
const words = (s) => (s.match(/(?:"[^"]*"|[^\s"])+/g) || []).map((w) => w.replace(/"/g, ''));

/* A word with the launcher's own folder (%~dp0, %dp0%) and name (%~n0) put in; a path made of the folder is normalized. */
function expand(word, file) {
  const dir = /%~dp0|%dp0%/i.test(word);
  const out = word.replace(/%~dp0|%dp0%/gi, `${W.dirname(file)}\\`).replace(/%~n0/gi, W.basename(file).replace(/\.[^.]*$/, ''));
  return dir ? W.normalize(out) : out;
}

/* The words of the command a launcher's line runs, or null when something else is on the line. */
function commandOf(line) {
  const parts = segments(line.trim().replace(/%\*$/, ''));
  const last = parts.pop();
  if (parts.some((p) => !KNOWN_LEADS.some((re) => re.test(bare(p))))) return null;
  const w = words(last.replace(/^@/, ''));
  return w.length ? w : null;
}

/*
 * The program a launcher's command names: a path made of the launcher's folder when it is there, a name looked up on
 * PATH, or for %_prog% the first of the values the launcher gives _prog that is there (the one beside it, then the one
 * on PATH). '' when it is not there.
 */
function programOf(word, file, text, io) {
  if (/^%_prog%$/i.test(word)) {
    for (const m of text.matchAll(/^\s*@?set "_prog=([^"]+)"\s*$/gim)) { const p = programOf(m[1], file, '', io); if (p) return p; }
    return '';
  }
  const w = expand(word, file);
  if (w.includes('%')) return '';
  if (W.isAbsolute(w) && /^(?:[a-z]:|\\\\)/i.test(w)) return io.exists(w) ? w : '';
  if (/[\\/]/.test(w)) return '';
  return onPath(w, io.env, io.exists);
}

/*
 * Volta's launcher for `name` stands for the program of the package Volta installed for it. Volta keeps the package in
 * <VOLTA_HOME>/tools/user/bins/<name>.json ({ package, manager }); the package itself is in
 * <VOLTA_HOME>/tools/image/packages/<package>, where npm left its launcher at the top (pnpm and Yarn in bin/). The
 * launcher is in <VOLTA_HOME>/bin. Null when any of that is not there.
 */
function voltaProgram(file, name, io, depth) {
  if (!/^[\w.@-]+$/.test(name)) return null;
  const home = W.dirname(W.dirname(file));
  let rec;
  try { rec = JSON.parse(String(io.readFile(W.join(home, 'tools', 'user', 'bins', `${name}.json`)))); } catch (_) { return null; }
  const pkg = rec && typeof rec.package === 'string' ? rec.package : '';
  if (!/^(?:@[\w.-]+\/)?[\w.-]+$/.test(pkg) || pkg.split('/').some((s) => s === '.' || s === '..')) return null;
  const image = W.join(home, 'tools', 'image', 'packages', ...pkg.split('/'));
  const bin = rec.manager === 'Yarn' || rec.manager === 'Pnpm' ? W.join(image, 'bin') : image;
  const exe = W.join(bin, `${name}.exe`);
  if (io.exists(exe)) return { command: exe, args: [] };
  const cmd = W.join(bin, `${name}.cmd`);
  return io.exists(cmd) ? shimProgram(cmd, io, depth + 1) : null;
}

/*
 * The program the launcher `file` runs and the arguments it puts before the ones it is given: { command, args, cmd },
 * `cmd` saying that the program passes the arguments on through cmd.exe (`volta run`); null when `file` is not a launcher
 * this knows, or its program is not there. io: { env, readFile, exists }.
 *
 * A launcher runs its program on a line that ends with %*. npm's runs the package's program from its own folder
 * ("%dp0%\node_modules\...\bin\claude.exe" %*), or, for a script, node beside it or else on PATH with the script
 * ("%_prog%" "%dp0%\...\cli.js" %*, with _prog set in an IF EXIST); the cmd-shim before 4.0 and pnpm's put the two cases
 * on two lines of an IF EXIST and its ELSE, the first one whose program is there running. Volta's runs
 * `volta run %~n0 %*`.
 */
function shimProgram(file, io, depth = 0) {
  if (depth > DEPTH) return null;
  let text;
  try { text = String(io.readFile(file)).replace(/^\uFEFF/, ''); } catch (_) { return null; }
  if (text.length > MAX_SCRIPT) return null;
  const lines = text.split(/\r?\n/).map((l) => l.trim());
  const runs = [];
  for (const [i, line] of lines.entries()) {
    if (/%\*$/.test(line)) runs.push(i);
    else if (!KNOWN_LINES.some((re) => re.test(bare(line)))) return null;
  }
  /* Two lines run a program only as the two cases of an IF EXIST: one runs, not both. */
  if (runs.length > 2) return null;
  if (runs.length === 2) {
    const at = (re, from, to) => lines.slice(from, to).some((l) => re.test(bare(l)));
    if (!at(/^if exist /, 0, runs[0]) || !at(/^\) else \($/, runs[0] + 1, runs[1])) return null;
  }
  for (const line of runs.map((i) => lines[i])) {
    const w = commandOf(line);
    if (!w) return null;
    if (w.length === 3 && /^volta(?:\.exe)?$/i.test(w[0]) && /^run$/i.test(w[1])) {
      const name = expand(w[2], file);
      const own = voltaProgram(file, name, io, depth);
      if (own) return own;
      const volta = programOf(w[0], file, text, io) || [W.join(envGet(io.env, 'ProgramFiles') || 'C:\\Program Files', 'Volta', 'volta.exe')].find(io.exists) || '';
      return volta ? { command: volta, args: ['run', name], cmd: true } : null;
    }
    const prog = programOf(w[0], file, text, io);
    if (!prog) continue;
    const rest = w.slice(1).map((x) => expand(x, file));
    if (rest.some((x) => x.includes('%'))) return null;
    if (!isScript(prog)) return { command: prog, args: rest };
    const inner = shimProgram(prog, io, depth + 1);
    return inner ? { command: inner.command, args: [...inner.args, ...rest], cmd: inner.cmd } : null;
  }
  return null;
}

/* Whether `args` pass through cmd.exe as they are. */
const cmdSafe = (args) => args.every((a) => !CMD_SPECIAL.test(String(a)));

function cmdExe(env) {
  return envGet(env, 'ComSpec') || W.join(envGet(env, 'SystemRoot') || 'C:\\Windows', 'System32', 'cmd.exe');
}

/*
 * A program named without a folder or an extension (a channel's "claude"), as cmd.exe finds it: the first folder of PATH
 * that has it with one of the extensions of PATHEXT that start a program (.com, .exe, .bat, .cmd). Node finds an .exe
 * or .com itself but no script; `name` itself when there is none.
 */
function lookUp(name, env, exists) {
  if (/[\\/:]/.test(name) || W.extname(name)) return name;
  const exts = (envGet(env, 'PATHEXT') || '.COM;.EXE;.BAT;.CMD').split(';').map((e) => e.trim().toLowerCase()).filter((e) => /^\.(com|exe|bat|cmd)$/.test(e));
  for (const dir of pathDirs(env)) {
    for (const ext of exts) { const p = W.join(dir, name + ext); if (exists(p)) return p; }
  }
  return name;
}

/*
 * What to start for launch = { command, args, env } on Windows: { command, args, via }, `via` being 'program' (as it
 * is), 'shim' (the program a launcher runs), 'volta' (`volta run`) or 'cmd' (the script through cmd.exe). Throws when the
 * script cannot be started either way, and when the claude.exe a launcher runs is not a program: Claude Code's package
 * holds a text file there until its install script puts the program in its place, which npm 12 and later do not run
 * unless allowed to. The program gets launch.env all the same; PATH and the variables of Windows' own folders are read
 * from it. readFile, exists and isProgram are for the checks.
 */
function windowsLaunch(launch, { readFile = (f) => fs.readFileSync(f, 'utf8'), exists = isFile, isProgram: program = isProgram } = {}) {
  const args = (launch.args || []).map(String);
  const env = launch.env || {};
  const command = lookUp(String(launch.command || ''), env, exists);
  if (!isScript(command)) return { command, args, via: 'program' };
  const shim = shimProgram(command, { env, readFile, exists });
  if (shim && /\.exe$/i.test(shim.command) && !program(shim.command)) {
    throw new Error(`${shim.command}, which ${command} starts, is not a program: Claude Code's install script did not run when it was installed. `
      + 'Install it again with its script allowed (npm install -g @anthropic-ai/claude-code --allow-scripts=@anthropic-ai/claude-code), '
      + 'or set "program" in a channel of the agentTower.chat.claude.channels setting to a claude.exe.');
  }
  if (shim && (!shim.cmd || cmdSafe([...shim.args, ...args]))) return { command: shim.command, args: [...shim.args, ...args], via: shim.cmd ? 'volta' : 'shim' };
  /* With `call` the line does not start with a quote, which cmd.exe /s would take off with the line's last one. */
  if (!PATH_SPECIAL.test(command) && cmdSafe(args)) return { command: cmdExe(env), args: ['/d', '/s', '/c', 'call', command, ...args], via: 'cmd' };
  throw new Error(`${command} is a script that only cmd.exe can start, and its path or arguments hold characters cmd.exe would change `
    + '(such as " % ! ^ & | < > or parentheses). Set "program" in a channel of the agentTower.chat.claude.channels setting to the program it runs, '
    + 'such as claude.exe.');
}

module.exports = { windowsLaunch, shimProgram, isScript, isProgram, cmdSafe, CMD_SPECIAL };
