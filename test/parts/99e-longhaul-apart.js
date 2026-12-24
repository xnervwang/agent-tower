// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The long run (test/longhaul/) stays out of what the test runners run by themselves: it takes hours and is started by
 * the nightly job alone. The runners find their files in folders: test/check.js runs each file of test/parts/,
 * test/parts/97-chat.js every *.test.js under chat/test/ and test/vscode/chat/, and the window tests the steps of
 * test/vscode/chat/steps/ and test/vscode/steps/ (their lib/steps.js DIR). No file of test/longhaul/ is in one of those
 * folders, the runners still read the folders named here, and no file in them requires the long run's files.
 */
const fs = require('fs');
const path = require('path');

function walk(dir) {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]));
}

module.exports = async ({ ok, bad, eq, root }) => {
  const rel = (p) => path.relative(root, p).split(path.sep).join('/');
  const tool = walk(path.join(root, 'test', 'longhaul')).map(rel);
  if (!tool.includes('test/longhaul/run.js')) { bad('test/longhaul/run.js is missing'); return; }
  const chatSteps = rel(require(path.join(root, 'test', 'vscode', 'chat', 'lib', 'steps.js')).DIR);
  const coreSteps = rel(require(path.join(root, 'test', 'vscode', 'lib', 'steps.js')).DIR);
  const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');
  /* Where each runner finds its files, as its source says it. */
  eq([read('test/check.js').includes("path.join(__dirname, 'parts')"),
    read('test/parts/97-chat.js').includes("path.join(root, 'chat', 'test')") && read('test/parts/97-chat.js').includes("path.join(root, 'test', 'vscode', 'chat')"),
    chatSteps, coreSteps],
  [true, true, 'test/vscode/chat/steps', 'test/vscode/steps'],
  'the runners find their files in test/parts, chat/test, test/vscode/chat and the two steps folders');
  const roots = ['test/parts', 'chat/test', 'test/vscode/chat', chatSteps, coreSteps];
  eq(tool.filter((f) => roots.some((r) => f.startsWith(`${r}/`))), [], 'no file of the long run is in a folder a runner reads');
  const runnerFiles = roots.flatMap((r) => walk(path.join(root, r)).map(rel)).filter((f) => f.endsWith('.js') && f !== 'test/parts/99e-longhaul-apart.js');
  eq(runnerFiles.filter((f) => /require\([^)]*longhaul/.test(read(f))), [], 'no file a runner reads requires the long run');
  ok(`the long run's ${tool.length} files are apart from the runners`);
};
