#!/usr/bin/env bash
# BSD 3-Clause License
# Copyright (c) 2026, Xnerv Wang
# All rights reserved.

# The final check of the rename to Agent Tower: the old name must be nowhere in the tree.
#
#   check.sh [--summary] [<tree>]   run the three checks on a work tree folder or a commit (default:
#                                   the work tree of the current folder); exit 1 when any finds something
#   check.sh --compare <A> <B>      print only what B finds and A does not, keyed by file and content
#                                   with line numbers left out; A and B are each a folder or a commit
#
# The three checks: every tracked text file line by line in any case with any separator; the name
# split across a line break with a comment marker allowed in between; file and folder names. Git
# history is not looked at. A commit is checked out into a temporary work tree, so that it goes
# through exactly the commands a folder does.
set -euo pipefail
export LC_ALL=C

pattern='agent[ _.-]?plus'
temp=()
cleanup() {
  local t
  for t in "${temp[@]+"${temp[@]}"}"; do git -C "$t" worktree remove --force "$t" >/dev/null 2>&1 || true; done
}
trap cleanup EXIT

# Sets $tree to the folder for a folder, else to a temporary checkout of the commit; $1 is the
# argument, $2 the repository a commit is looked up in.
tree_of() {
  if [ -d "$1" ]; then
    tree=$(git -C "$1" rev-parse --show-toplevel)
    return
  fi
  local rev
  rev=$(git -C "$2" rev-parse --verify -q "$1^{commit}") || { echo "not a folder or a commit: $1" >&2; exit 2; }
  tree=$(mktemp -d)
  temp+=("$tree")
  git -C "$2" worktree add -q --detach "$tree" "$rev"
}

# 1. Every tracked text file, line by line, any case, any separator (binary files skipped).
lines() { git -C "$1" grep "${@:2}" -I -i -E "$pattern" || [ $? -eq 1 ]; }
# 2. The name split across a line break, with a comment marker allowed in between.
split() {
  (cd "$1" && git ls-files -z | xargs -0 perl -0777 -ne 'next if -B $ARGV; while (/agent[ \t]*\r?\n[ \t]*(?:\/\/+|\*|#+|--|<!--)?[ \t]*plus/gi) { print "$ARGV\n"; last }')
}
# 3. File and folder names.
names() { git -C "$1" ls-files | { grep -i -E "$pattern" || [ $? -eq 1 ]; }; }

if [ "${1:-}" = "--compare" ]; then
  [ $# -eq 3 ] || { echo "usage: check.sh --compare <A> <B>" >&2; exit 2; }
  repo=.
  [ -d "$3" ] && repo=$3
  [ -d "$2" ] && repo=$2
  tree_of "$2" "$repo"; a=$tree
  tree_of "$3" "$repo"; b=$tree
  keys() { lines "$1" | sed 's/^/content /'; split "$1" | sed 's/^/split /'; names "$1" | sed 's/^/name /'; }
  out=$(comm -13 <(keys "$a" | sort) <(keys "$b" | sort))
  [ -z "$out" ] && exit 0
  printf '%s\n' "$out"
  exit 1
fi

summary=
if [ "${1:-}" = "--summary" ]; then summary=1; shift; fi
[ $# -le 1 ] || { echo "usage: check.sh [--summary] [<tree>]" >&2; exit 2; }
tree_of "${1:-.}" .
l=$(lines "$tree" -n)
s=$(split "$tree")
n=$(names "$tree")
count() { if [ -z "$1" ]; then echo 0; else printf '%s\n' "$1" | wc -l | tr -d ' '; fi; }
total="old name: $(count "$l") lines, $(count "$s") files with it split across a line break, $(count "$n") paths"
if [ -n "$summary" ]; then
  echo "$total"
else
  if [ -n "$l" ]; then printf '%s\n' "$l"; fi
  if [ -n "$s" ]; then printf '%s\n' "$s" | sed 's/^/split across a line break: /'; fi
  if [ -n "$n" ]; then printf '%s\n' "$n" | sed 's/^/name: /'; fi
  echo "$total" >&2
fi
[ -z "$l$s$n" ]
