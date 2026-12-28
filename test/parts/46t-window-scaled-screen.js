// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * How the window test (test/vscode/lib/window.js launch()) starts VS Code: on Linux a window drawn at a scale other than
 * 1, as a look run's is (test/vscode/ui.js), starts on the screen the run was given when that screen is large enough to
 * lay it out on as many CSS pixels as a window at no scale (readme-shots.js asks for one itself), and otherwise gets a
 * screen of its own under xvfb-run, on a display number no X server answers on (test/vscode/lib/xdisplay.js), which it
 * checks it got; at no scale, and on macOS and Windows, VS Code is started as it is. The chat window test's driver
 * picks its display number the same way. The look run passes the scale it draws at to the window it opens.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, ok, bad, root }) => {
  const win = require(path.join(root, 'test', 'vscode', 'lib', 'window.js'));
  if (typeof win.launch !== 'function' || typeof win.scaleOf !== 'function' || typeof win.screenMismatch !== 'function') {
    bad('test/vscode/lib/window.js gives launch(), scaleOf() and screenMismatch()');
    return;
  }
  const xd = require(path.join(root, 'test', 'vscode', 'lib', 'xdisplay.js'));
  const exe = '/opt/vscode/code';
  const args = ['/ws', '--no-sandbox', '--remote-debugging-port=0'];

  eq(win.scaleOf(args), 1, 'a window started with no --force-device-scale-factor is at a scale of 1');
  eq(win.scaleOf([...args, '--force-device-scale-factor=0.5', '--force-device-scale-factor=2']), 2, 'the last --force-device-scale-factor given is the scale');
  eq(win.launch(exe, args, 'linux'), [exe, args], 'on Linux, a window at no scale starts on the screen the run was given');

  const two = [...args, '--force-device-scale-factor=2'];
  const want = { width: win.SCREEN.width * 2, height: win.SCREEN.height * 2 };
  const screen = `${want.width}x${want.height}x24`;
  const free = () => 123;
  eq(win.launch(exe, two, 'linux', { shown: { ...want }, free }), [exe, two],
    `on Linux, a window at twice the pixel density starts on the run's screen when it is ${want.width}x${want.height} pixels, as readme-shots.js asks for`);
  eq(win.launch(exe, two, 'linux', { shown: { width: want.width + 800, height: want.height + 400 }, free }), [exe, two], 'or larger');
  for (const [shown, what] of [[{ width: win.SCREEN.width, height: win.SCREEN.height }, 'a screen of the test\'s size'], [null, 'a screen of no size known']]) {
    const [prog, argv] = win.launch(exe, two, 'linux', { shown, free });
    eq([prog, argv.slice(0, 3), argv.slice(3)], ['xvfb-run', ['-n', '123', `--server-args=-screen 0 ${screen}`], [exe, ...two]],
      `on Linux, at twice the pixel density on ${what} it starts under xvfb-run on the display number picked for it, on a screen of its own twice as large each way, ${screen}`);
  }
  eq(win.launch(exe, two, 'darwin'), [exe, two], 'on macOS VS Code starts as it is at any scale');
  eq(win.launch(exe, two, 'win32'), [exe, two], 'and on Windows');

  /* A screen of its own is checked: a window on another server's smaller screen is laid out on half as many CSS pixels,
     and every picture of the run is then half as wide. */
  eq(win.screenMismatch(want, { ...want }), '', 'a screen of its own of the size it was started at is right');
  eq(/1600x1000 pixels, not the 3200x2000/.test(win.screenMismatch(want, { width: 1600, height: 1000 })), true, 'a screen of another size stops the run, naming both sizes');
  eq(win.screenMismatch(want, null) !== '', true, 'and so does a screen of no size it reports');
  const src = fs.readFileSync(path.join(root, 'test', 'vscode', 'lib', 'window.js'), 'utf8');
  if (/if \(own\) \{[\s\S]{0,400}screenMismatch\(screenFor\(args\), got\)[\s\S]{0,200}throw new Error/.test(src)) ok('open() checks the screen of a window it started on a screen of its own and stops if it is another size');
  else bad('test/vscode/lib/window.js open() checks a screen of its own with screenMismatch() and throws when it is wrong');

  /* The display number: the first from 99 that has no lock file, no socket file and no abstract socket. xvfb-run -a looks
     at the lock file alone, and takes a number an old X server whose lock file is gone still answers on. */
  const taken = new Set(['/tmp/.X99-lock', '/tmp/.X11-unix/X100']);
  eq(xd.freeDisplay({ exists: (p) => taken.has(p), abstract: new Set([101]) }), 102, 'a number with a lock file, a socket file or an abstract socket is passed over');
  eq(xd.freeDisplay({ exists: () => false, abstract: new Set() }), 99, 'with none taken it is 99');
  const unix = [
    'Num       RefCount Protocol Flags    Type St Inode Path',
    '0000000000000000: 00000002 00000000 00010000 0001 01 360217250 @/tmp/.X11-unix/X100',
    '0000000000000000: 00000002 00000000 00010000 0001 01 360217251 /tmp/.X11-unix/X100',
    '0000000000000000: 00000002 00000000 00010000 0001 01 361142133 @/tmp/.X11-unix/X101',
    '0000000000000000: 00000002 00000000 00010000 0001 01 361142999 @/tmp/.X11-unix/X1011x',
  ].join('\n');
  eq([...xd.abstractDisplays(unix)].sort(), [100, 101], 'the abstract sockets of /proc/net/unix name displays 100 and 101');
  const xr = (status, stdout) => () => ({ status, stdout });
  eq(xd.screenOf(':5', xr(0, 'Screen 0: minimum 1 x 1, current 3200 x 2000, maximum 3200 x 2000\nscreen connected 3200x2000+0+0 0mm x 0mm\n')),
    { width: 3200, height: 2000 }, 'the screen\'s size is read from xrandr');
  eq(xd.screenOf(':5', xr(1, '')), null, 'none when xrandr cannot read the display');
  eq(xd.screenOf('', xr(0, 'current 1 x 1')), null, 'none with no display');
  eq(xd.xvfbRun('3200x2000', 123), ['xvfb-run', ['-n', '123', '--server-args=-screen 0 3200x2000x24']], 'xvfb-run starts on the number given, not on one of its own (-a)');

  const chatWin = fs.readFileSync(path.join(root, 'test', 'vscode', 'chat', 'lib', 'window.js'), 'utf8');
  if (/xd\.xvfbRun\(screen, xd\.freeDisplay\(\)\)/.test(chatWin) && !/'xvfb-run', \['-a'/.test(chatWin)) ok('the chat window test\'s driver starts its own screen on a display number picked the same way, not with xvfb-run -a');
  else bad('test/vscode/chat/lib/window.js starts xvfb-run with xd.xvfbRun(screen, xd.freeDisplay()) rather than -a');

  /* The look run draws at the scale it gives the window. */
  const ui = fs.readFileSync(path.join(root, 'test', 'vscode', 'ui.js'), 'utf8');
  if (/looking \? \[`--force-device-scale-factor=\$\{SCALE\}`\]/.test(ui)) ok('a look run opens its windows with --force-device-scale-factor at the scale its pictures are cut at');
  else bad('test/vscode/ui.js opens a look run\'s windows with --force-device-scale-factor=${SCALE}');
};
