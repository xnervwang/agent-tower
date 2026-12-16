// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * How test/vscode/ui.js's run ends: it does not end the window stage's Node before its summary line by waiting on
 * nothing but an unreferenced timer once its last window has closed (lib/window.js every()).
 */
const cp = require('child_process');
const fs = require('fs');
const path = require('path');

module.exports = ({ eq, tmp, root }) => {
  const vscode = path.join(root, 'test', 'vscode');
  const { annotations } = require(path.join(vscode, 'annotate.js'));
  const dir = tmp('window-stage');
  const node = (args, opts = {}) => cp.spawnSync(process.execPath, args, { encoding: 'utf8', timeout: 60000, ...opts });

  /* every(): a loop whose wait does not keep Node running, stopped at once. */
  const loop = (body) => node(['-e', `const { every } = require(${JSON.stringify(path.join(vscode, 'lib', 'window.js'))}); ${body}`], { timeout: 20000 });
  const stopped = loop("let n = 0; const l = every(async () => { n++; }, 500); setTimeout(async () => { await l.stop(); console.log('stopped ' + (n > 0)); }, 50);");
  const busy = loop("const l = every(() => new Promise((r) => setTimeout(r, 200)), 500); setTimeout(async () => { await l.stop(); console.log('stopped'); }, 50);");
  const left = loop('every(async () => {}, 500);');
  eq([stopped.status, stopped.stdout.trim(), busy.stdout.trim(), left.status, left.signal], [0, 'stopped true', 'stopped', 0, null],
    'every() calls its function and ends its wait when stopped, with nothing else keeping Node running, also when stopped in a call; a loop left running does not keep Node running');
  const ui = fs.readFileSync(path.join(vscode, 'ui.js'), 'utf8');
  eq([/const agentHostWatch = win\.every\(clearAgentHostNotice, \d+\);/.test(ui), /\n  await agentHostWatch\.stop\(\);\n/.test(ui), /agentHostWatching/.test(ui)], [true, true, false],
    'ui.js clears VS Code\'s Agent Host notice in such a loop and stops it at the end of the run, after its last window has closed');

};
