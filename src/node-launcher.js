// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The program that runs the work plan plugin's scripts with the Node.js VS Code ships, at a path that does not change.
 *
 * VS Code's Node is in a folder named by its version (the remote server's server/node, the desktop's own program run
 * as Node with ELECTRON_RUN_AS_NODE=1), which changes with each update, and an update can remove the old one. So the
 * hooks, the MCP servers and the commands the model is given name one launcher instead:
 *
 *   <home>/.agent-tower/bin/run-node <script.js> [<argument>...]        (sh, on Linux and macOS)
 *   <home>\.agent-tower\bin\run-node.cmd <script.js> [<argument>...]    (cmd.exe, on Windows)
 *
 * and each activation writes the Node that runs it (process.execPath, and whether it is VS Code's program, which then
 * needs ELECTRON_RUN_AS_NODE=1) into bin/nodes/<machine>, a file of this machine's: several machines can share one
 * home folder (a home on NFS), each with its own VS Code. <machine> is named as pythons.js names its files on Linux and
 * macOS (machineName() below, the same name run-python.sh computes), and win32-<COMPUTERNAME> on Windows, which the
 * .cmd can read. The file holds two lines: the program, then "electron" or "node". Code outside this module reads it
 * too, to start the same Node, so its path and its two lines are an interface: change them only with every reader.
 *
 * When the machine has no file, or the program it names is gone (VS Code updated and removed it, or this runs from a
 * detached session long after the window), the launcher looks for a Node itself: AGENT_TOWER_NODE when it is set, the
 * newest VS Code server's node in this home, VS Code's desktop program where it installs, then node on PATH. With none
 * it says so on standard error and exits 127.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');

const DIR = path.join('.agent-tower', 'bin');
const NODES = 'nodes';
const SH_NAME = 'run-node';
const CMD_NAME = 'run-node.cmd';
const NOT_FOUND = 'Agent Tower found no Node.js to run its scripts: open VS Code with Agent Tower on this machine once, or put node on PATH.';

const LINUX = /^(linux|linux-host):(.*):pid:\[(\d+)\]$/;
/* A pid domain's file name, as pythons.js nameOf() makes it. */
function nameOf(domain) {
  const d = String(domain || '');
  const m = LINUX.exec(d);
  return (m ? `${m[1]}-${m[2]}-${m[3]}` : d).replace(/:/g, '-').replace(/[^A-Za-z0-9._-]/g, '_');
}

/* This machine's file name in bin/nodes/: on Windows from COMPUTERNAME, which the .cmd reads, else as pythons.js. */
function machineName({ platform = process.platform, env = process.env } = {}) {
  if (platform === 'win32') return nameOf(`win32-${String(env.COMPUTERNAME || os.hostname() || '').toLowerCase()}`);
  if (env.AGENT_WORK_PLAN_PID_DOMAIN) return nameOf(env.AGENT_WORK_PLAN_PID_DOMAIN);
  return nameOf(require('./engines/claude/machine').pidDomain());
}

/* The folder of the launcher in home folder `home`. */
/* The path module of `platform`: a path for Windows is written with \ wherever this runs, and one for elsewhere with /. */
const pathOf = (platform) => (platform === 'win32' ? path.win32 : path.posix);
const binDir = (home = os.homedir(), platform = process.platform) => pathOf(platform).join(home, '.agent-tower', 'bin');

/* The launcher's path in `home` for `platform`. */
const launcherPath = ({ home = os.homedir(), platform = process.platform } = {}) =>
  pathOf(platform).join(binDir(home, platform), platform === 'win32' ? CMD_NAME : SH_NAME);

/* The words that run `script` with `args` through the launcher: [launcher, script, ...args]. */
const commandWords = (script, args = [], opts = {}) => [launcherPath(opts), script, ...args];

/* The record of a Node: its program, then whether it is VS Code's program run as Node. */
const recordOf = (execPath, electron) => `${String(execPath).replace(/[\r\n]/g, '')}\n${electron ? 'electron' : 'node'}\n`;

/* The sh launcher. The machine's name is the one machineName() gives, as run-python.sh computes it. */
const SH = `#!/bin/sh
# Agent Tower's Node launcher, written by Agent Tower each time it starts; edits are written over.
#   run-node <script.js> [<argument>...]
# Runs the script with the Node recorded for this machine in nodes/<machine> beside this file (two lines: the program,
# then "electron" for VS Code's program run as Node, or "node"), else with the first Node it finds.

dir=\${0%/*}
[ "$dir" = "$0" ] && dir=.

domain=\${AGENT_WORK_PLAN_PID_DOMAIN:-}
name=
if [ -z "$domain" ]; then
  if [ -e /proc/self/ns/pid ]; then
    id=
    for f in /etc/machine-id /var/lib/dbus/machine-id; do
      id=
      [ -r "$f" ] && read -r id < "$f"
      case $id in
        *[!0-9a-fA-F]*) id= ;;
      esac
      [ \${#id} -eq 32 ] && break
      id=
    done
    ns=$(readlink /proc/self/ns/pid 2>/dev/null)
    if [ -n "$id" ]; then
      domain="linux:$id:$ns"
    else
      domain="linux-host:$(uname -n 2>/dev/null):$ns"
    fi
  else
    # "<platform>:<host name>" in lower case, named with "-" for ":" and "_" for any other character a file name here
    # does not take, in one pipeline: each process this starts is a noticeable part of a hook's time on macOS.
    name=$(uname -sn 2>/dev/null | tr 'A-Z :' 'a-z--' | tr -c 'A-Za-z0-9._\\n-' '_')
  fi
fi
[ -n "$name" ] || name=$domain
case $domain in
  linux:*:pid:\\[*\\]|linux-host:*:pid:\\[*\\])
    kind=\${domain%%:*}
    rest=\${domain#*:}
    inode=\${rest##*:pid:\\[}
    inode=\${inode%\\]}
    case $inode in
      ''|*[!0-9]*) ;;
      *) name="$kind-\${rest%:pid:\\[*}-$inode" ;;
    esac
    ;;
esac
case $name in
  *[!A-Za-z0-9._-]*) name=$(printf '%s' "$name" | tr ':' '-' | tr -c 'A-Za-z0-9._-' '_') ;;
esac

run() {
  prog=$1
  kind=$2
  shift 2
  if [ "$kind" = electron ]; then
    ELECTRON_RUN_AS_NODE=1
    export ELECTRON_RUN_AS_NODE
  fi
  exec "$prog" "$@"
}

if [ -n "\${AGENT_TOWER_NODE:-}" ] && [ -x "$AGENT_TOWER_NODE" ]; then
  run "$AGENT_TOWER_NODE" node "$@"
fi
record=$dir/${NODES}/$name
if [ -f "$record" ]; then
  prog=
  kind=
  { read -r prog; read -r kind; } < "$record"
  [ -n "$prog" ] && [ -x "$prog" ] && run "$prog" "$kind" "$@"
fi
newest=
for f in "$HOME"/.vscode-server/cli/servers/*/server/node "$HOME"/.vscode-server/bin/*/node \\
         "$HOME"/.vscode-server-insiders/cli/servers/*/server/node "$HOME"/.vscode-server-insiders/bin/*/node; do
  [ -x "$f" ] || continue
  if [ -z "$newest" ] || [ "$f" -nt "$newest" ]; then newest=$f; fi
done
[ -n "$newest" ] && run "$newest" node "$@"
for f in "/Applications/Visual Studio Code.app/Contents/MacOS/Electron" "$HOME/Applications/Visual Studio Code.app/Contents/MacOS/Electron" \\
         "/Applications/Visual Studio Code.app/Contents/MacOS/Code" "/usr/share/code/code" "/usr/lib/code/code" "/opt/visual-studio-code/code" \\
         "/snap/code/current/usr/share/code/code" "/usr/share/code-insiders/code-insiders"; do
  [ -x "$f" ] && run "$f" electron "$@"
done
if command -v node >/dev/null 2>&1; then
  run node node "$@"
fi
echo "${NOT_FOUND}" >&2
exit 127
`;

/* The cmd.exe launcher. It jumps rather than using ( ) blocks: a path with a parenthesis, such as "Program Files (x86)",
   ends a block where it is expanded. */
const CMD = `@echo off
rem Agent Tower's Node launcher, written by Agent Tower each time it starts; edits are written over.
rem   run-node.cmd <script.js> [<argument>...]
rem Runs the script with the Node recorded for this machine in ${NODES}\\win32-<COMPUTERNAME> beside this file (two lines:
rem the program, then "electron" for VS Code's program run as Node, or "node"), else with the first Node it finds.
setlocal
set "AT_PROG="
set "AT_KIND=node"
if not defined AGENT_TOWER_NODE goto record
if not exist "%AGENT_TOWER_NODE%" goto record
set "AT_PROG=%AGENT_TOWER_NODE%"
goto run
:record
set "AT_RECORD=%~dp0${NODES}\\win32-%COMPUTERNAME%"
if not exist "%AT_RECORD%" goto search
set "AT_KIND="
for /f "usebackq delims=" %%L in ("%AT_RECORD%") do call :line "%%L"
if not defined AT_PROG goto search
if exist "%AT_PROG%" goto run
:search
set "AT_KIND=electron"
set "AT_PROG=%LOCALAPPDATA%\\Programs\\Microsoft VS Code\\Code.exe"
if exist "%AT_PROG%" goto run
set "AT_PROG=%ProgramFiles%\\Microsoft VS Code\\Code.exe"
if exist "%AT_PROG%" goto run
set "AT_PROG="
set "AT_KIND=node"
for /f "delims=" %%N in ('where node 2^>nul') do if not defined AT_PROG set "AT_PROG=%%N"
if defined AT_PROG goto run
echo ${NOT_FOUND} 1>&2
exit /b 127
:line
if defined AT_PROG goto kind
set "AT_PROG=%~1"
exit /b 0
:kind
if not defined AT_KIND set "AT_KIND=%~1"
exit /b 0
:run
set "ELECTRON_RUN_AS_NODE="
if /i "%AT_KIND%"=="electron" set "ELECTRON_RUN_AS_NODE=1"
"%AT_PROG%" %*
exit /b %ERRORLEVEL%
`.replace(/\n/g, '\r\n');

/* Writes `text` to `file` when it holds something else, through a file beside it renamed into place. */
function writeIfChanged(file, text, mode) {
  try { if (fs.readFileSync(file, 'utf8') === text) { if (mode !== undefined) fs.chmodSync(file, mode); return false; } } catch (_) { /* written below */ }
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, text, mode !== undefined ? { mode } : undefined);
  fs.renameSync(tmp, file);
  return true;
}

/**
 * Writes the launcher of `platform` and this machine's record of the Node that runs this process into
 * <home>/.agent-tower/bin. Returns the launcher's path. `execPath` and `electron` default to this process's.
 */
function write({ home = os.homedir(), platform = process.platform, env = process.env, execPath = process.execPath,
  electron = !!process.versions.electron, machine = machineName({ platform, env }) } = {}) {
  /* Files on this machine, so its own path module, whichever platform's launcher is written. */
  const dir = path.join(home, DIR);
  fs.mkdirSync(path.join(dir, NODES), { recursive: true });
  const launcher = path.join(dir, platform === 'win32' ? CMD_NAME : SH_NAME);
  if (platform === 'win32') writeIfChanged(launcher, CMD);
  else writeIfChanged(launcher, SH, 0o755);
  writeIfChanged(path.join(dir, NODES, machine), recordOf(execPath, electron));
  return launcher;
}

module.exports = { DIR, NODES, SH_NAME, CMD_NAME, NOT_FOUND, SH, CMD, nameOf, machineName, binDir, launcherPath, commandWords, recordOf, write };
