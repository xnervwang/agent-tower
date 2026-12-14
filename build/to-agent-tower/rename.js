// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

// Renames Agent Plus to Agent Tower in a git work tree, mechanically.
//
//   node build/to-agent-tower/rename.js --tree <work tree> [--dry-run]
//
// Every tracked text file (a file with a NUL byte counts as binary and is skipped) has the old name
// replaced in any case and with any separator, also across a line break with a comment marker in
// between; `Plus` becomes `Tower` in the same case. The other extension's name (OpenCode Agent Plus,
// opencode-agent-plus, ...) is left alone: renamed mechanically it would become a name that does not
// exist, so it is removed by hand afterwards. Tracked paths get the same rule through `git mv`, and
// this folder is removed from the tree with `git rm`, since the tools only live on the old branch.
// Everything the tool changes is staged.
//
// The result depends only on the input, and a second run changes nothing; porting a branch with
// port.sh relies on both. A case the rule has no answer for (`pLuS`) is listed and nothing is written.
// At the end the checks of check.sh run on the tree and print what is left.
'use strict';

const fs = require('fs');
const path = require('path');
const { execFileSync, spawnSync } = require('child_process');

// The old name in any case and with any separator, also across a line break with a comment marker,
// but not when it is part of the other extension's name (OpenCode Agent Plus).
const OLD = /(?<!opencode[ _.-]?)(agent)((?:[ _.-]|[ \t]*\r?\n[ \t]*(?:\/\/+|\*|#+|--|<!--)?[ \t]*)?)(plus)/gi;
const TOWER = { Plus: 'Tower', plus: 'tower', PLUS: 'TOWER' };
const renamed = (text) => text.replace(OLD, (m, a, sep, p) => {
  if (!TOWER[p]) throw new Error(`unexpected case: ${JSON.stringify(m)}`);
  return a + sep + TOWER[p];
});

// This folder, relative to the root of the tree it sits in.
const SELF = 'build/to-agent-tower';

// The kind of a match for the counts: the match itself when it is on one line, else one bucket.
const kindOf = (m) => (/\n/.test(m) ? 'across a line break' : m);

// Every match in a text, with what the rule does not cover kept apart.
function scan(text) {
  const kinds = new Map();
  const odd = [];
  for (const m of text.matchAll(OLD)) {
    if (!TOWER[m[3]]) { odd.push(m[0]); continue; }
    const kind = kindOf(m[0]);
    kinds.set(kind, (kinds.get(kind) || 0) + 1);
  }
  return { kinds, odd };
}

const add = (into, from) => { for (const [k, n] of from) into.set(k, (into.get(k) || 0) + n); };

function git(tree, args, input) {
  return execFileSync('git', ['-C', tree, ...args], { encoding: 'utf8', input, maxBuffer: 1 << 30 });
}

function plan(tree) {
  const files = git(tree, ['ls-files', '-z']).split('\0').filter(Boolean);
  const own = (f) => f === SELF || f.startsWith(SELF + '/');
  const kinds = new Map();
  const odd = [];
  const edits = [];
  const moves = [];
  let binary = 0;
  for (const file of files) {
    if (own(file)) continue;
    const p = scan(file);
    add(kinds, p.kinds);
    odd.push(...p.odd.map((m) => `${file}: path ${JSON.stringify(m)}`));
    if (p.kinds.size) moves.push([file, renamed(file)]);
    const full = path.join(tree, file);
    if (!fs.existsSync(full)) continue;
    const bytes = fs.readFileSync(full);
    if (bytes.includes(0)) { binary++; continue; }
    // latin1 maps every byte to one character and back, so bytes the rule does not touch stay as
    // they were whatever the encoding; the rule only matches ASCII.
    const text = bytes.toString('latin1');
    const c = scan(text);
    odd.push(...c.odd.map((m) => `${file}: ${JSON.stringify(m)}`));
    if (!c.kinds.size) continue;
    add(kinds, c.kinds);
    edits.push(file);
  }
  const self = files.filter(own);
  return { files, kinds, odd, edits, moves, self, binary };
}

function apply(tree, p) {
  for (const file of p.edits) {
    const full = path.join(tree, file);
    const text = fs.readFileSync(full).toString('latin1');
    fs.writeFileSync(full, Buffer.from(renamed(text), 'latin1'));
  }
  if (p.edits.length) git(tree, ['add', '--pathspec-from-file=-', '--pathspec-file-nul'], p.edits.join('\0'));
  for (const [from, to] of p.moves) {
    fs.mkdirSync(path.dirname(path.join(tree, to)), { recursive: true });
    git(tree, ['mv', '--', from, to]);
  }
  if (p.self.length) git(tree, ['rm', '-r', '-q', '--', SELF]);
}

function report(p, dryRun) {
  const lines = [];
  const total = [...p.kinds.values()].reduce((a, b) => a + b, 0);
  lines.push(`${dryRun ? 'would rename' : 'renamed'} ${total} matches in ${p.edits.length} files ` +
    `(${p.files.length} tracked, ${p.binary} binary skipped)`);
  for (const [k, n] of [...p.kinds].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))) {
    lines.push(`  ${String(n).padStart(6)}  ${k === 'across a line break' ? k : JSON.stringify(k)}`);
  }
  for (const [from, to] of p.moves) lines.push(`  git mv ${from} ${to}`);
  if (p.self.length) lines.push(`  git rm -r ${SELF} (${p.self.length} files)`);
  for (const f of p.edits) lines.push(`  edited ${f}`);
  return lines.join('\n');
}

function main(argv) {
  let tree = null;
  let dryRun = false;
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--tree') tree = argv[++i];
    else if (argv[i] === '--dry-run') dryRun = true;
    else { console.error(`unknown argument: ${argv[i]}`); return 2; }
  }
  if (!tree) { console.error('usage: rename.js --tree <work tree> [--dry-run]'); return 2; }
  tree = git(path.resolve(tree), ['rev-parse', '--show-toplevel']).trim();
  const p = plan(tree);
  if (p.odd.length) {
    console.error('stopped, nothing written: the old name in a case the rule does not cover');
    for (const o of p.odd) console.error(`  ${o}`);
    return 1;
  }
  if (!dryRun) apply(tree, p);
  console.log(report(p, dryRun));
  if (dryRun) return 0;
  const check = spawnSync(path.join(__dirname, 'check.sh'), [tree], { stdio: 'inherit' });
  if (check.error) throw check.error;
  return 0;
}

module.exports = { OLD, TOWER, renamed, scan };

if (require.main === module) process.exitCode = main(process.argv.slice(2));
