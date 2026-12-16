// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Gives the Agent Tower that VS Code installed into an extensions folder a build of its own. A build is the hash of the
 * files the conversation host copies (src/agent-host/install.js), VS Code's install metadata left out, so one package
 * installed into two folders is one build. A step that needs a window of another build installs the package as the
 * other windows do and then adds a comment to one of those files in that window's folder.
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..', '..', '..');
/* A file the host's copy carries (install.js COPIED), so a change to it is a change of build. */
const FILE = 'src/agent-host/main.js';

/* The folder in `exts` that VS Code installed Agent Tower into: <publisher>.<name>-<version>[-<platform>]. */
function installedIn(exts) {
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  const id = `${pkg.publisher}.${pkg.name}`.toLowerCase();
  const found = fs.readdirSync(exts).filter((n) => n.toLowerCase().startsWith(`${id}-`) && /^\d/.test(n.slice(id.length + 1))
    && fs.existsSync(path.join(exts, n, 'package.json')));
  if (found.length !== 1) throw new Error(`expected one ${id} in ${exts}, found ${found.length}: ${found.join(', ')}`);
  return path.join(exts, found[0]);
}

/* Makes the Agent Tower installed in `exts` a build of its own, `mark` the words of the comment; returns its folder. */
function ownBuild(exts, mark) {
  const dir = installedIn(exts);
  fs.appendFileSync(path.join(dir, ...FILE.split('/')), `\n/* ${String(mark).replace(/\*\//g, '* /')} */\n`);
  return dir;
}

module.exports = { ownBuild, installedIn, FILE };
