// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The whole-screen picture of the chat window test (test/vscode/chat/lib/screen-shot.js) on Linux reaches the window's
 * X server with the window's authority file as well as its display. A run with no display of its own, as the
 * workflow's chat run is, starts each window under an xvfb-run of its own, and that server refuses a client without
 * the cookie in the file xvfb-run made for it ("Authorization required, but no authorization protocol specified").
 * The steps that take such a picture read both from the window, through screenOf().
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, ok, bad, root }) => {
  const lib = path.join(root, 'test', 'vscode', 'chat', 'lib');
  const shot = require(path.join(lib, 'screen-shot.js'));
  if (typeof shot.xEnv !== 'function' || typeof shot.screenOf !== 'function') {
    bad('test/vscode/chat/lib/screen-shot.js gives xEnv() and screenOf()');
    return;
  }

  eq(shot.xEnv({ display: ':123', xauthority: '/run/x/Xauthority' }), { DISPLAY: ':123', XAUTHORITY: '/run/x/Xauthority' },
    'the program that takes the picture gets the window\'s display and the authority file of its server');
  eq(shot.xEnv({ display: ':123' }), { DISPLAY: ':123' }, 'a window with no authority file of its own gives the display alone');
  eq(shot.xEnv(), {}, 'and nothing is added with neither');

  const real = Object.getOwnPropertyDescriptor(process, 'platform');
  const as = async (platform, fn) => {
    Object.defineProperty(process, 'platform', { ...real, value: platform });
    try { return await fn(); } finally { Object.defineProperty(process, 'platform', real); }
  };
  const asked = [];
  const call = async (body) => {
    asked.push(body);
    const env = { DISPLAY: ':123', XAUTHORITY: '/run/x/Xauthority' };
    return new Function('process', body)({ env });
  };
  eq(await as('linux', () => shot.screenOf(call)), { display: ':123', xauthority: '/run/x/Xauthority' },
    'on Linux screenOf() reads the display and the authority file from the window\'s extension host');
  eq(await as('linux', () => shot.screenOf(async () => { throw new Error('gone'); })), {}, 'a window that does not answer gives nothing');
  asked.length = 0;
  eq(await as('darwin', () => shot.screenOf(call)), {}, 'on macOS it asks the window nothing');
  eq(await as('win32', () => shot.screenOf(call)), {}, 'nor on Windows');
  eq(asked.length, 0, 'no call reaches the window on those');

  for (const step of ['scheduled-approve-native', 'scheduled-command-again-native']) {
    const src = fs.readFileSync(path.join(lib, `${step}.js`), 'utf8');
    if (/screenOf\(w\.call\)/.test(src) && !/process\.env\.DISPLAY/.test(src)) ok(`${step} takes its screen's display and authority file from screenOf()`);
    else bad(`test/vscode/chat/lib/${step}.js reads the screen it shoots with screenOf(w.call), not the display alone`);
  }
};
