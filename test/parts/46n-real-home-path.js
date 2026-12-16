// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The PATH a test runs with (test/lib/real-home.js isolate() and withoutAgentPrograms()), on made-up folders: a folder
 * that holds claude, codex or opencode gives way to a folder of links to all else it holds, so the other programs
 * there are still found and none of the agents' is; a folder without them is kept as it is, in its place. isolate()
 * leaves no folder of an agent's program on PATH, so an extension activated in a test finds no claude to run.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, tmp, root }) => {
  const { isolate, withoutAgentPrograms } = require(path.join(root, 'test', 'lib', 'real-home.js'));
  const base = tmp('real-home-path');
  const tools = path.join(base, 'tools');
  const plain = path.join(base, 'plain');
  for (const d of [tools, plain]) fs.mkdirSync(d, { recursive: true });
  for (const n of ['claude', 'codex', 'opencode', 'node', 'brazil']) fs.writeFileSync(path.join(tools, n), '');
  fs.writeFileSync(path.join(plain, 'git'), '');
  const sep = process.platform === 'win32' ? ';' : ':';

  const out = withoutAgentPrograms([plain, tools].join(sep), path.join(base, 'into')).split(sep);
  eq(out[0], plain, 'a folder without an agent program stays, in its place');
  /* Where links cannot be made (Windows without the right to make them), the folder is left out instead. */
  if (out.length === 1 && process.platform === 'win32') console.log('  note  no links made here: the folder with the agents\' programs is left out of PATH');
  else {
    eq(out.length === 2 && out[1] !== tools && path.dirname(out[1]) === path.join(base, 'into'), true, 'the folder with them gives way to one made under the given folder');
    eq(fs.readdirSync(out[1]).sort().join(' '), 'brazil node', 'which holds all else the folder holds, and none of the agents\' programs');
  }

  const env = { HOME: tmp('real-home-path-home'), PATH: [plain, tools].join(sep) };
  isolate(env);
  const left = env.PATH.split(sep).filter((d) => d && fs.existsSync(d) && fs.readdirSync(d).some((n) => /^(?:claude|codex|opencode)(?:\.(?:exe|cmd|bat))?$/i.test(n)));
  eq(left.join(sep), '', 'isolate() leaves no folder of an agent\'s program on PATH');
};
