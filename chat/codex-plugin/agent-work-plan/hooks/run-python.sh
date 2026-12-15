#!/bin/sh
# BSD 3-Clause License
# Copyright (c) 2026, Xnerv Wang
# All rights reserved.
#
# Starts one of the work plan plugin's scripts with the Python this machine's extension found:
#
#   /bin/sh run-python.sh [--pythons <folder>] <script> [<argument>...]
#
# Several machines can share one home folder (a home on NFS), and with it the plugin, so the Python is looked up here,
# on the machine the hook runs on, in pythons/<this machine's name> beside this file, or in <folder>/<this machine's
# name> with --pythons: Codex checks every file of a plugin's copy by hash, so its copy keeps the files in the plugin's
# data folder instead. pythons.js in Agent Tower's chat/src/claude-workplan/ writes that file and says how the name is
# made; the name here has to be the same. The file's first line is the command to run. An empty file means this machine
# has no Python, and the hook then does nothing rather than fail on every turn. With no file for this machine, python3
# runs when there is one.

dir=${0%/*}
[ "$dir" = "$0" ] && dir=.
pythons=$dir/pythons
if [ "${1:-}" = --pythons ] && [ $# -ge 2 ]; then
  pythons=$2
  shift 2
fi

domain=${AGENT_WORK_PLAN_PID_DOMAIN:-}
if [ -z "$domain" ]; then
  system=$(uname -s 2>/dev/null)
  if [ "$system" = Linux ]; then
    id=
    for f in /etc/machine-id /var/lib/dbus/machine-id; do
      id=
      [ -r "$f" ] && read -r id < "$f"
      case $id in
        *[!0-9a-fA-F]*) id= ;;
      esac
      [ ${#id} -eq 32 ] && break
      id=
    done
    ns=$(readlink /proc/self/ns/pid 2>/dev/null)
    if [ -n "$id" ]; then
      domain="linux:$id:$ns"
    else
      domain="linux-host:$(uname -n 2>/dev/null):$ns"
    fi
  else
    domain="$(printf '%s' "$system" | tr '[:upper:]' '[:lower:]'):$(uname -n 2>/dev/null | tr '[:upper:]' '[:lower:]')"
  fi
fi

name=$domain
case $domain in
  linux:*:pid:\[*\]|linux-host:*:pid:\[*\])
    kind=${domain%%:*}
    rest=${domain#*:}
    inode=${rest##*:pid:\[}
    inode=${inode%\]}
    case $inode in
      ''|*[!0-9]*) ;;
      *) name="$kind-${rest%:pid:\[*}-$inode" ;;
    esac
    ;;
esac
case $name in
  *[!A-Za-z0-9._-]*) name=$(printf '%s' "$name" | tr ':' '-' | tr -c 'A-Za-z0-9._-' '_') ;;
esac

record=$pythons/$name
if [ -f "$record" ]; then
  run=
  read -r run < "$record"
  [ -n "$run" ] || exit 0
  case $run in
    */*) [ -x "$run" ] && exec "$run" "$@" ;;
    *) command -v "$run" >/dev/null 2>&1 && exec "$run" "$@" ;;
  esac
fi
command -v python3 >/dev/null 2>&1 && exec python3 "$@"
exit 0
