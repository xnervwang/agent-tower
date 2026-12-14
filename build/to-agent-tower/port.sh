#!/usr/bin/env bash
# BSD 3-Clause License
# Copyright (c) 2026, Xnerv Wang
# All rights reserved.

# Usage: port.sh <branch>
# Brings a branch that still uses the old names into Agent Tower in two merges, so that the only
# conflicts left for the final merge into `tower` are conflicts between real changes.
#
# Run it from any work tree of the repository. It makes the branch port/<branch> in a new temporary
# work tree: the branch with the same mechanical rename tower-renamed was made with, then
# tower-renamed merged in with every conflict taken from the branch's side. That is safe because the
# only change tower-renamed makes after tower-cut is that rename, and the branch's side has had the
# same rename done to its own content. What is left is to merge port/<branch> into tower.
set -euo pipefail
[ $# -eq 1 ] || { echo "usage: port.sh <branch>" >&2; exit 2; }
src=$1
tools=$(cd "$(dirname "$0")" && pwd)
git rev-parse --verify -q "$src^{commit}" >/dev/null || { echo "no such branch or commit: $src" >&2; exit 1; }
git rev-parse --verify -q tower-renamed >/dev/null || { echo "no tag tower-renamed here; fetch it first" >&2; exit 1; }
git merge-base --is-ancestor tower-cut "$src" \
  || { echo "$src does not contain tower-cut; merge tower-cut into it first" >&2; exit 1; }
# The rename has to be the very one tower-renamed was made with.
want=$(git log -1 --format=%B tower-renamed | sed -n 's/^rename-tool: //p')
have=$(git hash-object "$tools/rename.js")
[ "$want" = "$have" ] || { echo "rename.js is $have, tower-renamed was made with $want" >&2; exit 1; }
if git rev-parse --verify -q "refs/heads/port/$src" >/dev/null; then
  echo "port/$src already exists; delete that branch (and its work tree) first to port again" >&2
  exit 1
fi
wt=$(mktemp -d)
git worktree add -q -b "port/$src" "$wt" "$src"
node "$tools/rename.js" --tree "$wt" >/dev/null
git -C "$wt" add -A
if ! git -C "$wt" diff --cached --quiet; then
  git -C "$wt" commit -q -m "Rename to Agent Tower (mechanical, port of $src)" -m "rename-tool: $have"
fi
if ! git -C "$wt" merge -q --no-edit -X ours tower-renamed; then
  echo "the merge of tower-renamed into port/$src stopped in $wt; conflicts -X ours does not settle" >&2
  echo "(a file one side deleted and the other renamed or changed) are left there to finish by hand" >&2
  exit 1
fi
if ! "$tools/check.sh" --compare tower-renamed "$wt"; then
  echo "port/$src adds the old name where tower-renamed does not have it (above); fix it on port/$src in $wt" >&2
  exit 1
fi
echo "ready in $wt: git switch tower && git merge port/$src"
