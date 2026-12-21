// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The launcher: <base>/bin/start-host (dirs.js base), a POSIX sh script that the entry of autostart.js runs, so that
 * the conversation host runs while no VS Code window is open: on Linux the two crontab lines (crontab.js), at boot and
 * every minute; on macOS the LaunchAgent (launchd.js), at login and every minute, which names itself with the first
 * argument "launchd". Windows has a launcher of its own (launcher-win.js). Each run:
 *
 * run/<host> is this machine's folder as dirs.js hostName() names it now, from uname -n. A Mac's name follows the
 * network it is on (the name a router's DHCP gives it), so the folder of the name it has now may be one no window has
 * used yet, with no build.json in it. For that, bin/run-folder (install(), noteRun()) notes the name the folder had when
 * the entry was last made from a folder holding a build.json; while it is another name, run/<that name> is "the old
 * folder" below. Each run:
 *
 *   1. Leaves when a host runs, judged from what the host writes and with no Node started: the process named in
 *      run/<host>/host.lock/instance.json (a host taking the lock) or in an instance's state.json (state.js) is alive,
 *      runs a main.js of src/agent-host, and began no later than a minute after the time written beside it, so that
 *      a process that got the same id later does not count. On Linux the command line and start come from /proc;
 *      elsewhere (macOS) from ps, whose etime column (POSIX) gives the time since the process began. The same goes for
 *      the old folder, where a host started before the machine was renamed runs on and runs its tasks.
 *   2. Removes its own entry, then itself, when no editor keeps a copy of Agent Tower in its extensions folder (read as
 *      chat/src/shared/installed-copies.js reads them: the editors' folders under HOME, VSCODE_EXTENSIONS, and the
 *      folders the windows ran from, which reconcile() lists in bin/extension-dirs; and a copy whose editor's lists of
 *      what its profiles have installed name it nowhere, as `code --uninstall-extension` leaves it, is no copy, read as
 *      profile-lists.js reads them, a list it cannot read keeping the copy): Agent Tower was uninstalled and
 *      its uninstall hook did not run. That alone says so: a host's copy or a Node it cannot find is a problem it logs
 *      (step 4), which the next window to open puts right, and the log is where that window tells the user of it. The
 *      entry is its crontab lines (those ending in its id), or with "launchd" its LaunchAgent's file, after which it
 *      unloads the agent, the last thing it does, as that ends the job it runs in. bin/extension-dirs, bin/run-folder,
 *      bin/launchd-loaded (launchd.js: the machines the agent was seen loaded on) and the Node noted in run/<host> and
 *      in the old folder go with it. It goes before the stop check below, so that
 *      a host the user stopped does not keep the entry forever.
 *   3. Leaves when run/<host>/stopped.json is there: the user stopped the host (stopped.js).
 *   4. Starts the host as launch.js does: the main.js of run/<host>/build.json (handoff.js) with the Node copied under
 *      a runtime folder (node.js, its index.json; run/<host>/runtime, else <base>/runtime, where builds that kept one
 *      copy for every machine on the home folder put it), else the Node a window noted in run/<host>/host-node
 *      (noteNode(): the one on the window's PATH, which cron's and launchd's PATH may not hold, or VS Code's program run
 *      with ELECTRON_RUN_AS_NODE=1), else a Node of 20 or later on PATH, with --home <base>, its output appended to
 *      run/<host>/host.log, in a session of its own (setsid, else nohup: macOS has no setsid, and the LaunchAgent
 *      leaves the host running when the launcher exits), from <base>. While run/<host> has no build.json, the build is
 *      that of the old folder, and a stopped.json there holds as well; the runtime copy and the noted Node of the old
 *      folder are looked for after those of run/<host>. The host so started keeps its files under run/<host> all the
 *      same, as it names its folder itself (dirs.js), and the windows look for it there.
 *
 * What it does is written to run/<host>/launcher.log, which the windows read; one line per start, and one per problem
 * when it is not the problem of the line before, so that a problem that lasts takes one line:
 *
 *   <UTC time, 2026-12-20T09:03:00Z> TAB <word> TAB <detail>
 *
 * the words being started (detail: pid=<n> via=<boot|minute> main=<file> node=<file>), no-build (no build.json, or no
 * main in it), no-copy (its main.js is not there, or its copy is not whole as install.js wholeCopy() judges one, a
 * file its manifest lists gone), no-node, nothing-to-start (neither the host's copy nor a Node is
 * there), removed (the lines and the launcher went: Agent Tower is not installed), remove-failed (the crontab said no,
 * with what it said), start-failed, and unsure (a list of what a profile has installed could not be read, so the copy
 * counts as installed). Past 64 KiB the log is moved to launcher.log.1.
 *
 * It is written by autostart.js reconcile() whenever an entry is wanted, before the entry that runs it, and removed once
 * that is gone. reconcile() runs when the host and each window start, so a new build replaces the launcher the first
 * time it runs, and the uninstall hook removes it. It is replaced through a temporary file renamed into place: sh reads
 * a script as it runs it, and a launcher running at that moment goes on with the file it opened. Its second line says
 * its format (FORMAT); a build leaves a launcher of a later format alone, which a newer build wrote. Its text is the same
 * for every folder <base>, which it takes from its own path, so that two windows naming one folder by two paths do not
 * write it in turn.
 *
 * The table AGENT_TOWER_AUTOSTART_TABLE names (autostart.js TABLE_FILE), as tests and isolated runs set it, stands for
 * the crontab here too. With none, the launcher runs the crontab program only where crontab.js refusal() would: not in
 * a process a test runner started (NODE_TEST_CONTEXT), and, unless AGENT_TOWER_TEST_MACHINE=1, only with the account's
 * HOME and for its ~/.agent-tower.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { privateDir, writeAtomic } = require('./files');
const { EDITORS, liveCopies } = require('../../chat/src/shared/installed-copies');
const { listing, USER_DATA } = require('./profile-lists');
const win = require('./launcher-win');

const FORMAT = 1;
const NAME = 'start-host';
const DIRS_FILE = 'extension-dirs';
const LOG = 'launcher.log';

const NODE_FILE = 'host-node';
const RUN_FILE = 'run-folder';
/* A folder name under run/ as dirs.js hostName() makes it. */
const RUN_NAME = /^[A-Za-z0-9_-]{1,64}$/;

/* The launcher of the system `platform`: the sh script, or on Windows launcher-win.js's, with start-host.json beside it. */
const pathOf = (d, platform = process.platform) => path.join(d.base, 'bin', platform === 'win32' ? win.NAME : NAME);
const configFileOf = (d) => path.join(d.base, 'bin', win.CONFIG);
const dirsFileOf = (d) => path.join(d.base, 'bin', DIRS_FILE);
const runFileOf = (d) => path.join(d.base, 'bin', RUN_FILE);
const nodeFileOf = (d) => path.join(d.run, NODE_FILE);
const logOf = (d) => path.join(d.run, LOG);

/* The extension's id, lower case, from the package.json of the extension or of the host's copy (install.js). */
function extensionId(root = path.join(__dirname, '..', '..')) {
  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  return `${pkg.publisher}.${pkg.name}`.toLowerCase();
}

/* The launcher's text for the extension `id`, looking in the extensions folders of `editors` under HOME. */
function script({ id = extensionId(), editors = EDITORS } = {}) {
  if (!/^[a-z0-9][a-z0-9._-]*$/.test(id)) throw new Error(`${JSON.stringify(id)} is not an extension id the launcher can name`);
  if (!editors.every((e) => /^\.?[A-Za-z0-9._-]+$/.test(e))) throw new Error('an editor folder the launcher cannot name');
  const roots = editors.map((e) => `"$HOME/${e}/extensions"`).join(' ');
  /* user_data()'s lines: the user data folder of each of `editors` that profile-lists.js knows. */
  const pairs = editors.filter((e) => USER_DATA[e]).map((e) => {
    const at = USER_DATA[e];
    if (at.app ? !/^[A-Za-z0-9 ._-]+$/.test(at.app) : !/^[A-Za-z0-9._/-]+$/.test(at.home)) throw new Error('a user data folder the launcher cannot name');
    const where = at.app ? `app_data '${at.app}'` : `printf '%s' "$HOME/${at.home}"`;
    return `  if [ "$u_dir" = "$(real_dir "$HOME/${e}/extensions")" ]; then ${where}; return 0; fi`;
  }).join('\n');
  /* sh's own ${...} is written \${...} below, and put back after: ${...} alone is this file's. */
  return String.raw`#!/bin/sh
# agent-tower launcher format=${FORMAT}
#
# Starts Agent Tower's conversation host while none runs, so that its scheduled tasks run with no VS Code window open.
# Agent Tower wrote this file and the entry that runs it: on Linux two crontab lines (they end in
# "# agent-tower autostart <id>"), on macOS the LaunchAgent io.github.xnervwang.agent-tower.autostart.<id>; it removes
# both when no scheduled task needs them. This launcher removes them itself once Agent Tower is not installed.
#
#   /bin/sh <base>/bin/start-host boot|minute|launchd <id>
#
# It writes what it did to <base>/run/<host>/launcher.log.

PATH=\${PATH:-/usr/bin:/bin}
umask 077

case $0 in
  /*/bin/start-host) ;;
  *) echo "start-host: run it by its full path, as its entry does" >&2; exit 64 ;;
esac
via=$1
id=$2
case $id in
  ????????????????) ;;
  *) echo "start-host: the second argument is the id its entry names" >&2; exit 64 ;;
esac
case $id in
  *[!0-9a-f]*) echo "start-host: the second argument is the id its entry names" >&2; exit 64 ;;
esac

bin=\${0%/*}
base=\${bin%/*}
mark="# agent-tower autostart $id"
tab=$(printf '\t')
paren=') '

# The folder of this machine under run/, as src/agent-host/dirs.js hostName() names it.
name=$(uname -n 2>/dev/null)
name=\${name%%.*}
name=$(printf '%s\n' "$name" | LC_ALL=C sed 's/[^A-Za-z0-9_-]/_/g' | cut -c1-64)
[ -n "$name" ] || name=localhost
run=$base/run/$name
log=$run/launcher.log

# The folder under run/ of the name this machine had when its entry was last made (bin/run-folder, launcher.js
# noteRun), while that is another name: a Mac's name follows the network it is on, so the folder of its name now may
# hold no build to start yet, and a host started before the change runs on in the old one.
was=
if [ -r "$bin/run-folder" ]; then
  while IFS= read -r l || [ -n "$l" ]; do
    case $l in name=*) was=\${l#name=} ;; esac
  done < "$bin/run-folder"
fi
case $was in ''|*[!A-Za-z0-9_-]*) was= ;; esac
if [ \${#was} -gt 64 ] || [ "$was" = "$name" ]; then was=; fi
old=
[ -z "$was" ] || old=$base/run/$was

say() {
  mkdir -p "$run" 2>/dev/null || return 0
  if [ -f "$log" ]; then
    size=$(wc -c < "$log" 2>/dev/null)
    if [ $((size + 0)) -gt 65536 ]; then mv -f "$log" "$log.1" 2>/dev/null; fi
  fi
  printf '%s\t%s\t%s\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$1" "$2" >> "$log" 2>/dev/null
  return 0
}

# A problem, unless the last line already names it.
tell() {
  last=
  if [ -f "$log" ]; then last=$(tail -n 1 "$log" 2>/dev/null); fi
  last=\${last#*"$tab"}
  last=\${last%%"$tab"*}
  [ "$last" = "$1" ] || say "$1" "$2"
}

# The number after "$1": in $2, or nothing.
num() {
  case $2 in *"\"$1\":"*) ;; *) return 0 ;; esac
  n=\${2#*"\"$1\":"}
  n=\${n%%[!0-9]*}
  printf '%s' "$n"
}

sys=$(uname -s 2>/dev/null)
btime=
if [ "$sys" = Linux ] && [ -r /proc/stat ]; then
  while read -r k v rest; do
    if [ "$k" = btime ]; then btime=$v; break; fi
  done < /proc/stat
fi
tck=$(getconf CLK_TCK 2>/dev/null)
case $tck in ''|0|*[!0-9]*) tck=100 ;; esac

# $1 without the zeros it begins with, so that $((...)) does not read it as octal; 0 for nothing but zeros.
dec() {
  d_n=$1
  while :; do case $d_n in 0?*) d_n=\${d_n#0} ;; *) break ;; esac; done
  printf '%s' "\${d_n:-0}"
}

# The seconds in an elapsed time as ps prints it (etime, POSIX): [[dd-]hh:]mm:ss.
seconds() {
  s_t=$1
  s_d=0
  s_h=0
  case $s_t in *-*) s_d=\${s_t%%-*}; s_t=\${s_t#*-} ;; esac
  case $s_t in *:*:*) s_h=\${s_t%%:*}; s_t=\${s_t#*:} ;; esac
  case $s_t in *:*) ;; *) return 1 ;; esac
  s_m=\${s_t%%:*}
  s_s=\${s_t#*:}
  for s_v in "$s_d" "$s_h" "$s_m" "$s_s"; do case $s_v in ''|*[!0-9]*) return 1 ;; esac; done
  echo $(( (($(dec "$s_d") * 24 + $(dec "$s_h")) * 60 + $(dec "$s_m")) * 60 + $(dec "$s_s") ))
}

# Whether process $1 is a host that runs: it runs a main.js of src/agent-host and began no later than a minute after
# $2 (milliseconds since 1970), when it wrote that down. The minute is room for a clock set since the machine started.
# On Linux both come from /proc; elsewhere (macOS has no /proc) from ps, the start as the time since it began.
alive() {
  a_pid=$1
  a_at=$2
  case $a_pid in ''|0|*[!0-9]*) return 1 ;; esac
  if [ -n "$btime" ] && [ -r "/proc/$$/stat" ]; then
    a_stat=$(cat "/proc/$a_pid/stat" 2>/dev/null) || return 1
    [ -n "$a_stat" ] || return 1
    grep -F -q -e src/agent-host/main.js "/proc/$a_pid/cmdline" 2>/dev/null || return 1
    a_rest=\${a_stat##*"$paren"}
    set -f
    set -- $a_rest
    set +f
    [ $# -ge 20 ] || return 1
    [ "$1" != Z ] || return 1
    shift 19
    case $1 in ''|*[!0-9]*) return 1 ;; esac
    case $a_at in ''|*[!0-9]*) return 0 ;; esac
    [ $((btime + $1 / tck)) -le $((a_at / 1000 + 60)) ]
    return
  fi
  if command -v ps > /dev/null 2>&1; then
    a_ps=$(ps -ww -o etime= -o command= -p "$a_pid" 2>/dev/null) || return 1
    case $a_ps in *src/agent-host/main.js*) ;; *) return 1 ;; esac
    set -f
    set -- $a_ps
    set +f
    a_up=$(seconds "$1") || return 0
    case $a_at in ''|*[!0-9]*) return 0 ;; esac
    a_now=$(date +%s 2>/dev/null)
    case $a_now in ''|*[!0-9]*) return 0 ;; esac
    [ $((a_now - a_up)) -le $((a_at / 1000 + 60)) ]
    return
  fi
  kill -0 "$a_pid" 2>/dev/null
}

# Whether a host runs in the folder $1 under run/: one taking the lock, or one whose state file names a live process.
host_runs() {
  h_dir=$1
  if [ -r "$h_dir/host.lock/instance.json" ]; then
    j=$(cat "$h_dir/host.lock/instance.json" 2>/dev/null)
    if alive "$(num pid "$j")" "$(num at "$j")"; then return 0; fi
  fi
  for f in "$h_dir"/instances/*/state.json; do
    [ -r "$f" ] || continue
    j=
    IFS= read -r j < "$f" || [ -n "$j" ] || continue
    j=\${j%%'"conversations":'*}
    if alive "$(num pid "$j")" "$(num startedAt "$j")"; then return 0; fi
  done
  return 1
}

# The folder for applications' data that holds the user data of the desktop editor named $1, as
# src/agent-host/profile-lists.js appDataOf() finds it.
app_data() {
  if [ -n "$VSCODE_APPDATA" ]; then printf '%s/%s' "$VSCODE_APPDATA" "$1"; return 0; fi
  if [ "$sys" = Darwin ]; then printf '%s/Library/Application Support/%s' "$HOME" "$1"; return 0; fi
  case $XDG_CONFIG_HOME in
    /*) printf '%s/%s' "$XDG_CONFIG_HOME" "$1" ;;
    *) printf '%s/.config/%s' "$HOME" "$1" ;;
  esac
}

# The user data folder of the editor whose extensions folder is $1, where the profiles other than the default one keep
# their lists of what they have installed (profile-lists.js userDataOf()), or nothing.
user_data() {
  u_dir=$(real_dir "$1")
  [ -n "$u_dir" ] || return 0
${pairs}
  return 0
}

# Whether the list $1 of what a profile has installed (an extensions.json of VS Code) names the copy in folder $2, of
# version $3, as profile-lists.js names() reads one: 0 it does, 1 it does not, 2 it is not there, cannot be read, or is
# not the JSON array of entries VS Code writes. It is read on one line with its white space taken out, as no folder
# name, extension id or version has any; its extension and version are looked for anywhere in it, which can only take
# a list for one that names the copy.
lists() {
  [ -f "$1" ] && [ -r "$1" ] || return 2
  l_m=$(sed -n '1h;1!H;\${x;s/[[:space:]]//g;s/\n//g;p;}' "$1" 2>/dev/null) || return 2
  case $l_m in '[]') return 1 ;; '['*']') ;; *) return 2 ;; esac
  case $l_m in *'"identifier":{'*) ;; *) return 2 ;; esac
  case $l_m in *"\"relativeLocation\":\"$2\""*|*"/$2\""*|*"/$2/\""*) return 0 ;; esac
  case $l_m in *'"id":"${id}"'*) case $l_m in *"\"version\":\"$3\""*) return 0 ;; esac ;; esac
  return 1
}

# Whether VS Code counts the copy $2 of the extensions folder $1 as installed, by the lists of what its editor's
# profiles have installed (profile-lists.js listing()): 1 when its user data folder is there and no list names the copy,
# as after code --uninstall-extension; 0 when one does, when one cannot be read (which is logged), and when no user data
# folder is known or there, where the folder alone counts.
listed() {
  l_u=$(user_data "$1")
  [ -n "$l_u" ] && [ -d "$l_u" ] || return 0
  l_v=\${2#${id}-}
  l_v=\${l_v%%-*}
  lists "$1/extensions.json" "$2" "$l_v"
  case $? in
    0) return 0 ;;
    2) tell unsure "$1/extensions.json cannot be read as VS Code writes it: $2 counts as installed"; return 0 ;;
  esac
  l_p=$l_u/User/profiles
  if [ -d "$l_p" ] && { [ ! -r "$l_p" ] || [ ! -x "$l_p" ]; }; then tell unsure "$l_p cannot be read: $2 counts as installed"; return 0; fi
  for l_f in "$l_p"/*/extensions.json; do
    [ -e "$l_f" ] || continue
    lists "$l_f" "$2" "$l_v"
    case $? in
      0) return 0 ;;
      2) tell unsure "$l_f cannot be read as VS Code writes it: $2 counts as installed"; return 0 ;;
    esac
  done
  return 1
}

# Whether the extensions folder $1 holds a copy of Agent Tower its editor has not marked for deletion and still counts
# as installed (listed); one that cannot be read counts as holding one.
kept_in() {
  [ -e "$1" ] || return 1
  [ -d "$1" ] && [ -r "$1" ] && [ -x "$1" ] || return 0
  obs=
  if [ -r "$1/.obsolete" ]; then obs=$(cat "$1/.obsolete" 2>/dev/null); fi
  for c in "$1/${id}"-[0-9]*; do
    [ -d "$c" ] || continue
    c=\${c##*/}
    case $c in *.vsctmp|*.VSCTMP) continue ;; esac
    case $obs in *"\"$c\":true"*|*"\"$c\": true"*) continue ;; esac
    if listed "$1" "$c"; then return 0; fi
  done
  return 1
}

kept() {
  if [ -n "$VSCODE_EXTENSIONS" ] && kept_in "$VSCODE_EXTENSIONS"; then return 0; fi
  for r in ${roots}; do
    if kept_in "$r"; then return 0; fi
  done
  if [ -r "$bin/extension-dirs" ]; then
    while IFS= read -r r || [ -n "$r" ]; do
      case $r in /*) if kept_in "$r"; then return 0; fi ;; esac
    done < "$bin/extension-dirs"
  fi
  return 1
}

# Removes this folder's lines from the table file $1.
forget_file() {
  [ -f "$1" ] || return 0
  grep -F -e "$mark" "$1" > /dev/null 2>&1 || return 0
  grep -v -F -e "$mark" "$1" > "$1.$$.tmp"
  if [ -s "$1.$$.tmp" ]; then mv -f "$1.$$.tmp" "$1"; else rm -f "$1.$$.tmp" "$1"; fi
}

# Removes this folder's lines from the user's crontab, keeping every other line.
forget_crontab() {
  mkdir -p "$run" 2>/dev/null || return 1
  t=$run/launcher.crontab.$$
  if ! crontab -l > "$t" 2> "$t.err"; then
    if grep -qi 'no crontab for' "$t.err" 2>/dev/null; then rm -f "$t" "$t.err"; return 0; fi
    tell remove-failed "crontab -l: $(head -n 1 "$t.err" 2>/dev/null)"
    rm -f "$t" "$t.err"
    return 1
  fi
  ok=0
  if grep -F -e "$mark" "$t" > /dev/null 2>&1; then
    grep -v -F -e "$mark" "$t" > "$t.new"
    if [ -s "$t.new" ]; then crontab - < "$t.new" 2> "$t.err"; ok=$?; else crontab -r 2> "$t.err"; ok=$?; fi
    if [ "$ok" -ne 0 ]; then tell remove-failed "crontab: $(head -n 1 "$t.err" 2>/dev/null)"; fi
  fi
  rm -f "$t" "$t.err" "$t.new"
  return "$ok"
}

# The real path of folder $1, or nothing.
real_dir() {
  (cd "$1" 2>/dev/null && pwd -P)
}

# Why the crontab or the LaunchAgents may not be changed here, or nothing: as src/agent-host/crontab.js refusal(), a
# test runner's process, or a HOME or folder that is not the account's, which tests set, unless
# AGENT_TOWER_TEST_MACHINE=1 on a test machine. macOS keeps its accounts in Directory Services, not in /etc/passwd.
refusal() {
  if [ -n "$NODE_TEST_CONTEXT" ]; then echo "a test runner started this launcher (NODE_TEST_CONTEXT)"; return; fi
  [ "$AGENT_TOWER_TEST_MACHINE" = 1 ] && return
  u=$(id -un 2>/dev/null)
  h=
  if [ -n "$u" ]; then
    if [ "$sys" = Darwin ]; then
      h=$(dscl . -read "/Users/$u" NFSHomeDirectory 2>/dev/null | sed -n 's/^NFSHomeDirectory: *//p' | head -n 1)
    else
      h=$(getent passwd "$u" 2>/dev/null | cut -d: -f6)
      [ -n "$h" ] || h=$(grep "^$u:" /etc/passwd 2>/dev/null | head -n 1 | cut -d: -f6)
    fi
  fi
  if [ -z "$h" ]; then echo "the account's home folder is not known"; return; fi
  hr=$(real_dir "$h")
  if [ -z "$HOME" ] || [ "$(real_dir "$HOME")" != "$hr" ]; then echo "HOME is not the account's home folder"; return; fi
  hb=$(real_dir "$h/.agent-tower")
  if [ -z "$hb" ] || [ "$(real_dir "$base")" != "$hb" ]; then echo "$base is not ~/.agent-tower"; return; fi
}

# The LaunchAgent that ran this launcher on macOS (src/agent-host/launchd.js), named after its id.
label=io.github.xnervwang.agent-tower.autostart.$id

# Removes this folder's LaunchAgent file, so that no login loads it again.
forget_launchd() {
  why=$(refusal)
  if [ -n "$why" ]; then tell remove-failed "$why: the LaunchAgent is left alone"; return 1; fi
  plist=$HOME/Library/LaunchAgents/$label.plist
  if [ -e "$plist" ] && ! rm -f "$plist" 2>/dev/null; then tell remove-failed "$plist could not be removed"; return 1; fi
  return 0
}

forget() {
  if [ -n "$AGENT_TOWER_AUTOSTART_TABLE" ]; then
    forget_file "$AGENT_TOWER_AUTOSTART_TABLE" || return 1
  elif [ "$via" = launchd ]; then
    forget_launchd || return 1
  else
    why=$(refusal)
    if [ -n "$why" ]; then tell remove-failed "$why: the crontab is left alone"; return 1; fi
    forget_crontab || return 1
  fi
  rm -f "$bin/extension-dirs" "$bin/run-folder" "$bin/launchd-loaded" "$run/host-node" "$0"
  [ -z "$old" ] || rm -f "$old/host-node"
  say removed "$1"
  # Unloading the agent ends the job this launcher runs in, so it comes last; a login no longer loads it either way.
  if [ -z "$AGENT_TOWER_AUTOSTART_TABLE" ] && [ "$via" = launchd ]; then
    launchctl bootout "gui/$(id -u)/$label" > /dev/null 2>&1
  fi
  return 0
}

node=
electron=
# The Node copied under the runtime folder $1 (src/agent-host/node.js): a folder its index.json names, the newest if
# several.
runtime_in() {
  [ -r "$1/index.json" ] || return 1
  rest=$(cat "$1/index.json" 2>/dev/null)
  while :; do
    case $rest in *'":"'*) ;; *) break ;; esac
    rest=\${rest#*'":"'}
    h=\${rest%%'"'*}
    case $h in ????????????????) ;; *) continue ;; esac
    case $h in *[!0-9a-f]*) continue ;; esac
    for f in "$1/$h"/*; do
      case $f in *.tmp) continue ;; esac
      [ -f "$f" ] && [ -x "$f" ] || continue
      if [ -z "$node" ] || [ "$f" -nt "$node" ]; then node=$f; fi
    done
  done
  [ -n "$node" ]
}

# This machine's runtime folder, that of the old folder, else the one beside run/ that builds before it kept.
runtime_node() {
  runtime_in "$run/runtime" && return 0
  if [ -n "$old" ] && runtime_in "$old/runtime"; then return 0; fi
  runtime_in "$base/runtime"
}

# The Node a window or host of Agent Tower noted for this machine in the host-node file $1 (launcher.js noteNode), as
# launch.js would start the host where there is no copy under runtime/: one on the window's PATH, which the launcher's
# may not have (launchd's has no Homebrew folder), or VS Code's own program run as Node.
noted_node() {
  [ -r "$1" ] || return 1
  n_cmd=
  n_el=
  while IFS= read -r l || [ -n "$l" ]; do
    case $l in command=/*) n_cmd=\${l#command=} ;; electron=1) n_el=1 ;; esac
  done < "$1"
  [ -n "$n_cmd" ] && [ -f "$n_cmd" ] && [ -x "$n_cmd" ] || return 1
  node=$n_cmd
  electron=$n_el
}

# Whether $1, the main.js of a copy of the host (install.js), is that of a whole copy, as install.js wholeCopy() judges
# one: its MANIFEST.json names the build its folder is named after (<version>-<hash>), and every file it lists is there.
# A copy whose removal stopped part way can keep its main.js and lose files its host loads, and a host started from it
# fails as it loads them.
whole_copy() {
  [ -f "$1" ] || return 1
  w_dir=\${1%/src/agent-host/main.js}
  w_name=\${w_dir##*/}
  w_hash=\${w_name##*-}
  case $w_hash in ????????????) ;; *) return 1 ;; esac
  case $w_hash in *[!0-9a-f]*) return 1 ;; esac
  [ -r "$w_dir/MANIFEST.json" ] || return 1
  # The manifest on one line with its white space taken out: no file it lists has any in its name.
  w_m=$(sed -n '1h;1!H;\${x;s/[[:space:]]//g;s/\n//g;p;}' "$w_dir/MANIFEST.json" 2>/dev/null)
  case $w_m in *'"hash":"'"$w_hash"'"'*) ;; *) return 1 ;; esac
  case $w_m in *'"files":["'*'"]'*) ;; *) return 1 ;; esac
  w_left=\${w_m#*'"files":["'}
  w_left=\${w_left%%'"]'*}
  while [ -n "$w_left" ]; do
    w_f=\${w_left%%'","'*}
    case $w_left in *'","'*) w_left=\${w_left#*'","'} ;; *) w_left= ;; esac
    case $w_f in ''|/*|*..*) return 1 ;; esac
    [ -f "$w_dir/$w_f" ] || return 1
  done
  return 0
}

# A Node of 20 or later on PATH or in /usr/local/bin.
path_node() {
  left=$PATH:/usr/local/bin
  while [ -n "$left" ]; do
    d=\${left%%:*}
    case $left in *:*) left=\${left#*:} ;; *) left= ;; esac
    [ -n "$d" ] && [ -f "$d/node" ] && [ -x "$d/node" ] || continue
    v=$("$d/node" --version 2>/dev/null) || continue
    v=\${v#v}
    v=\${v%%.*}
    case $v in ''|*[!0-9]*) continue ;; esac
    if [ "$v" -ge 20 ]; then node=$d/node; return 0; fi
  done
  return 1
}

if host_runs "$run"; then exit 0; fi
# A host that began before the machine was renamed runs on in the old folder, and runs the tasks.
if [ -n "$old" ] && host_runs "$old"; then exit 0; fi

# Only an Agent Tower no editor keeps is gone: a build or a Node not found below is a problem to log, which a window
# that opens puts right.
if ! kept; then
  forget "no editor keeps a copy of Agent Tower"
  exit 0
fi

if [ -e "$run/stopped.json" ]; then exit 0; fi

# Where the host's copy is taken from: this machine's folder, or while that has no build.json the old folder, whose
# stop holds as well until a window uses the host again. A Node is looked for in the old folder after this one.
src=$run
if [ -n "$old" ] && [ ! -e "$run/build.json" ] && [ -e "$old/build.json" ]; then src=$old; fi
if [ "$src" != "$run" ] && [ -e "$src/stopped.json" ]; then exit 0; fi

main=
if [ -r "$src/build.json" ]; then
  j=$(cat "$src/build.json" 2>/dev/null)
  case $j in *'"main":"'*) main=\${j#*'"main":"'}; main=\${main%%'"'*} ;; esac
fi
case $main in *\\*) main= ;; esac
copy=
case $main in /*/src/agent-host/main.js) if whole_copy "$main"; then copy=$main; fi ;; esac
runtime_node || noted_node "$run/host-node" || { [ -n "$old" ] && noted_node "$old/host-node"; } || path_node || node=
runtimes="$run/runtime"
noted="$run/host-node"
if [ -n "$old" ]; then runtimes="$run/runtime, $old/runtime"; noted="$run/host-node or $old/host-node"; fi

if [ -z "$copy" ] && [ -z "$node" ]; then tell nothing-to-start "neither the host's copy nor a Node is left in $src"; exit 0; fi
if [ -z "$main" ]; then tell no-build "$src/build.json names no host to start"; exit 0; fi
if [ -z "$copy" ] && [ -f "$main" ]; then tell no-copy "\${main%/src/agent-host/main.js} is not a whole copy: a file its MANIFEST.json lists is gone"; exit 0; fi
if [ -z "$copy" ]; then tell no-copy "$main is not there"; exit 0; fi
if [ -z "$node" ]; then tell no-node "no Node under $runtimes or $base/runtime, none noted in $noted, nor a Node 20 or later on PATH"; exit 0; fi

mkdir -p "$run" 2>/dev/null
cd "$base" 2>/dev/null || cd /
if [ -n "$electron" ]; then
  ELECTRON_RUN_AS_NODE=1
  export ELECTRON_RUN_AS_NODE
fi
# macOS has no setsid: launchd leaves the host running all the same (AbandonProcessGroup in the LaunchAgent).
if command -v setsid > /dev/null 2>&1; then
  setsid "$node" "$copy" --home "$base" < /dev/null >> "$run/host.log" 2>&1 &
else
  nohup "$node" "$copy" --home "$base" < /dev/null >> "$run/host.log" 2>&1 &
fi
pid=$!
if [ -n "$pid" ]; then
  say started "pid=$pid via=$via main=$copy node=$node"
else
  tell start-failed "$node $copy did not start"
fi
exit 0
`.replace(/\\\$\{/g, () => '${');
}

/* The format a launcher's text says it is of, 0 when it says none. */
function formatOf(text) {
  const m = /^# agent-tower launcher format=(\d+)$/m.exec(String(text || ''));
  return m ? Number(m[1]) : 0;
}

/* Adds the extensions folders `dirs` to bin/extension-dirs, one absolute path a line. */
function noteDirs(d, dirs) {
  const wanted = [...new Set((Array.isArray(dirs) ? dirs : []).filter((x) => typeof x === 'string' && path.isAbsolute(x) && !/[\n\r\0]/.test(x)).map((x) => path.resolve(x)))];
  if (!wanted.length) return false;
  const file = dirsFileOf(d);
  let had = [];
  try { had = fs.readFileSync(file, 'utf8').split('\n').filter(Boolean); } catch (_) { had = []; }
  const add = wanted.filter((x) => !had.includes(x));
  if (!add.length) return false;
  writeAtomic(file, `${[...had, ...add].join('\n')}\n`);
  return true;
}

/* The text of run/<host>/host-node for `node` ({ command, env } as node.js pickNode() gives it), '' for none the
   launcher could start. */
function nodeText(node) {
  const command = node && typeof node.command === 'string' ? node.command : '';
  if (!command || !path.isAbsolute(command) || /[\n\r\0]/.test(command)) return '';
  const electron = !!(node.env && node.env.ELECTRON_RUN_AS_NODE === '1');
  return `# agent-tower host node format=1\ncommand=${command}\n${electron ? 'electron=1\n' : ''}`;
}

/* Whether the host-node text `text` names a program that is there for the launcher to run (its noted_node()). */
function namesNode(text) {
  const m = /^command=(.+)$/m.exec(String(text || ''));
  if (!m || !path.isAbsolute(m[1])) return false;
  try {
    if (!fs.statSync(m[1]).isFile()) return false;
    if (process.platform !== 'win32') fs.accessSync(m[1], fs.constants.X_OK);
    return true;
  } catch (_) { return false; }
}

/* Notes in run/<host>/host-node the Node `node` that the host of this machine is started with where no copy of Node is
   under runtime/, for the launcher, whose PATH may not find it; with `spare`, only while the file names no program
   that is there. Returns whether the file changed. */
function noteNode(d, node, { spare = false } = {}) {
  const want = nodeText(node);
  if (!want) return false;
  const file = nodeFileOf(d);
  let had = null;
  try { had = fs.readFileSync(file, 'utf8'); } catch (_) { had = null; }
  if (had === want || (spare && namesNode(had))) return false;
  privateDir(d.run);
  writeAtomic(file, want);
  return true;
}

/* Writes `text` to `file` unless it holds it; whether it changed. */
const writeIfOther = (file, text, mode) => {
  let had = null;
  try { had = fs.readFileSync(file, 'utf8'); } catch (_) { had = null; }
  if (had === text) return false;
  writeAtomic(file, text, mode);
  return true;
};

/* The name of a folder under run/ that bin/run-folder notes (noteRun), '' for none. */
function notedRun(d) {
  let text = '';
  try { text = fs.readFileSync(runFileOf(d), 'utf8'); } catch (_) { return ''; }
  let name = '';
  for (const line of text.split('\n')) if (line.startsWith('name=')) name = line.slice(5);
  return RUN_NAME.test(name) ? name : '';
}

/*
 * Notes in bin/run-folder the name of this machine's folder under run/ (d.run) while a build.json is in it, which the
 * launcher goes back to while the folder of the machine's name then has none: a Mac's name, which uname -n and
 * dirs.js hostName() give, changes with the network it is on, and the folder of a new name holds no build until a
 * window claims one there. A folder with no build.json, such as that of a host the launcher started under a new name,
 * leaves the name noted before. The name, not the path, is noted: the launcher takes <base> from its own path, so that
 * two windows naming one folder by two paths note the same. Returns whether the file changed.
 */
function noteRun(d) {
  const name = path.basename(d.run);
  if (path.dirname(d.run) !== path.join(d.base, 'run') || !RUN_NAME.test(name)) return false;
  if (!fs.existsSync(path.join(d.run, 'build.json'))) return false;
  return writeIfOther(runFileOf(d), `# agent-tower run folder format=1\nname=${name}\n`);
}

/*
 * Writes the launcher of the system `platform` for the folders `d` (dirs.js) unless it is there already, or one of a
 * later format is; on Windows with start-host.json beside it (launcher-win.js configOf(), for the user's profile folder
 * `home`), which names run/<host> itself. `extensionDirs` are extensions folders a window ran from, added to
 * bin/extension-dirs; `node` is the Node to note in run/<host>/host-node (noteNode), and `spareNode` one to note there
 * only while it names no program that is there (the host's own, which makes the entry again with no window's Node to
 * note); elsewhere bin/run-folder notes the name of run/<host> (noteRun). Returns { file, changed, newer }; throws when
 * it cannot be written.
 */
function install(d, { extensionDirs = [], text, node = null, spareNode = null, platform = process.platform, home = os.homedir() } = {}) {
  const file = pathOf(d, platform);
  const want = text === undefined ? (platform === 'win32' ? win.script() : script()) : text;
  let had = null;
  try { had = fs.readFileSync(file, 'utf8'); } catch (_) { had = null; }
  if (had !== null && formatOf(had) > formatOf(want)) return { file, changed: false, newer: true };
  privateDir(path.dirname(file));
  let changed = false;
  if (platform === 'win32' && writeIfOther(configFileOf(d), `${JSON.stringify(win.configOf(d, { id: extensionId(), home }), null, 2)}\n`)) changed = true;
  if (had !== want) { writeAtomic(file, want, 0o700); changed = true; }
  if (noteDirs(d, extensionDirs)) changed = true;
  if (noteNode(d, node)) changed = true;
  if (noteNode(d, spareNode, { spare: true })) changed = true;
  if (platform !== 'win32' && noteRun(d)) changed = true;
  return { file, changed, newer: false };
}

/* Whether a launcher of a later format than this build's is there. */
function newerThere(d, platform = process.platform) {
  try { return formatOf(fs.readFileSync(pathOf(d, platform), 'utf8')) > FORMAT; } catch (_) { return false; }
}

/*
 * Whether an editor keeps a copy of the extension `id` in an extensions folder, as the launcher's second step judges it
 * (its kept()): VSCODE_EXTENSIONS, the folders of `editors` under `home`, and those bin/extension-dirs lists; a copy is
 * an <id>-<digit>... folder its editor has not marked in .obsolete nor is deleting (.vsctmp), and that a list of what
 * its editor's profiles have installed still names, where those lists are known (profile-lists.js listing(): a copy
 * `code --uninstall-extension` took out of them is not kept). A folder that is there and cannot be read counts as
 * keeping one, and so does a copy whose lists cannot be read, which onUnsure(why) hears of. For a host the launcher
 * started, which no window tells where it runs from (src/agent-host/schedules.js).
 */
function kept(d, { id = extensionId(), home = os.homedir(), env = process.env, editors = EDITORS, platform = process.platform, onUnsure = () => {} } = {}) {
  const dirs = [env.VSCODE_EXTENSIONS, ...editors.map((e) => path.join(home, e, 'extensions'))];
  try { dirs.push(...fs.readFileSync(dirsFileOf(d), 'utf8').split('\n').filter((x) => path.isAbsolute(x))); } catch (_) { /* none listed */ }
  for (const dir of dirs.filter(Boolean)) {
    let st = null;
    try { st = fs.statSync(dir); } catch (e) { if (e && (e.code === 'ENOENT' || e.code === 'ENOTDIR')) continue; return true; }
    if (!st.isDirectory()) return true;
    try { fs.accessSync(dir, fs.constants.R_OK | fs.constants.X_OK); } catch (_) { return true; }
    for (const c of liveCopies(dir, id)) {
      try { if (!fs.statSync(c).isDirectory()) continue; } catch (_) { continue; }
      const l = listing(c, { id, home, env, platform });
      if (l.state === 'unlisted') continue;
      if (l.why) { try { onUnsure(l.why); } catch (_) { /* not heard */ } }
      return true;
    }
  }
  return false;
}

/*
 * Removes the launcher of the system `platform` (with start-host.json on Windows), bin/launchd-loaded elsewhere, and
 * bin/ when nothing else is in it; returns whether anything went. What the windows noted for the launcher stays:
 * bin/extension-dirs, run/<host>/host-node, bin/run-folder and the host-node of the folder it names. The entry goes so
 * when no task wants it, and the one that makes it again may be the host, which does not know where the windows run
 * from nor, in a plain Node, which Node they picked; a launcher started then with none of it would not find Node (no-node)
 * or would take Agent Tower for uninstalled. With `notes`, as the uninstall hook removes the entry, those go as well.
 */
function remove(d, platform = process.platform, { notes = false } = {}) {
  let changed = false;
  const was = notedRun(d);
  const files = [pathOf(d, platform), ...(platform === 'win32' ? [configFileOf(d)] : [require('./launchd').loadedFileOf(d)])];
  if (notes) files.push(dirsFileOf(d), nodeFileOf(d), runFileOf(d));
  if (notes && was && was !== path.basename(d.run)) files.push(path.join(d.base, 'run', was, NODE_FILE));
  for (const f of files) {
    try { fs.unlinkSync(f); changed = true; } catch (e) { if (!e || e.code !== 'ENOENT') throw e; }
  }
  try { fs.rmdirSync(path.dirname(pathOf(d))); } catch (_) { /* not empty, or not there */ }
  return changed;
}

module.exports = { script, install, remove, kept, newerThere, formatOf, noteNode, nodeText, noteRun, notedRun, pathOf, configFileOf, dirsFileOf, runFileOf, nodeFileOf, logOf, extensionId, FORMAT, NAME };
