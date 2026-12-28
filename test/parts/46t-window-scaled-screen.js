// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * How the window test (test/vscode/lib/window.js launch()) starts VS Code: on Linux a window drawn at a scale other than
 * 1, as a look run's is (test/vscode/ui.js), gets a screen of its own under xvfb-run, the test's screen made that much
 * larger, so that it is laid out on as many CSS pixels as a window at no scale; at no scale, and on macOS and Windows,
 * VS Code is started as it is. The look run passes the scale it draws at to the window it opens.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, ok, bad, root }) => {
  const win = require(path.join(root, 'test', 'vscode', 'lib', 'window.js'));
  if (typeof win.launch !== 'function' || typeof win.scaleOf !== 'function') { bad('test/vscode/lib/window.js gives launch() and scaleOf()'); return; }
  const exe = '/opt/vscode/code';
  const args = ['/ws', '--no-sandbox', '--remote-debugging-port=0'];

  eq(win.scaleOf(args), 1, 'a window started with no --force-device-scale-factor is at a scale of 1');
  eq(win.scaleOf([...args, '--force-device-scale-factor=0.5', '--force-device-scale-factor=2']), 2, 'the last --force-device-scale-factor given is the scale');
  eq(win.launch(exe, args, 'linux'), [exe, args], 'on Linux, a window at no scale starts on the screen the run was given');

  const two = [...args, '--force-device-scale-factor=2'];
  const [prog, argv] = win.launch(exe, two, 'linux');
  const screen = `${win.SCREEN.width * 2}x${win.SCREEN.height * 2}x24`;
  eq([prog, argv.slice(0, 2), argv.slice(2)], ['xvfb-run', ['-a', `--server-args=-screen 0 ${screen}`], [exe, ...two]],
    `on Linux, a window at twice the pixel density starts under xvfb-run on a screen of its own twice as large each way, ${screen}, with its own arguments`);
  eq(win.launch(exe, two, 'darwin'), [exe, two], 'on macOS VS Code starts as it is at any scale');
  eq(win.launch(exe, two, 'win32'), [exe, two], 'and on Windows');

  /* The look run draws at the scale it gives the window. */
  const ui = fs.readFileSync(path.join(root, 'test', 'vscode', 'ui.js'), 'utf8');
  if (/looking \? \[`--force-device-scale-factor=\$\{SCALE\}`\]/.test(ui)) ok('a look run opens its windows with --force-device-scale-factor at the scale its pictures are cut at');
  else bad('test/vscode/ui.js opens a look run\'s windows with --force-device-scale-factor=${SCALE}');
};
