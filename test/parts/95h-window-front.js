// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * test/vscode/chat/lib/window-front.js, which brings a window test's VS Code window to the front of the desktop: off
 * Windows it raises the window's Playwright page with Page.bringToFront and does not ask whether the window has the
 * focus; on Windows the script it hands to PowerShell names the VS Code process by its process id alone, joins its
 * thread's input to that of the window in front (AttachThreadInput) for the moment it calls SetForegroundWindow, and
 * lets go of it after.
 */
const path = require('path');

module.exports = async ({ eq, root }) => {
  const { front, SCRIPT } = require(path.join(root, 'test', 'vscode', 'chat', 'lib', 'window-front.js'));
  if (process.platform !== 'win32') {
    let raised = 0, asked = 0;
    const said = await front({ bringToFront: async () => { raised++; } }, { pid: 4242 }, async () => { asked++; return false; });
    eq([said, raised, asked], ['raised', 1, 0], 'off Windows, front() raises the page once and does not ask whether the window has the focus');
  }
  const odd = SCRIPT('4242; Stop-Computer');
  eq([/Get-Process -Id NaN\)/.test(odd), /Stop-Computer/.test(odd)], [true, false], 'the script uses only the process number, so other text in the id does not run');
  const s = SCRIPT(4242);
  const join = s.indexOf('AttachThreadInput(mine, theirs, true)');
  eq([/Get-Process -Id 4242\)/.test(s), join > 0, s.indexOf('SetForegroundWindow(h)', join) > join, s.indexOf('AttachThreadInput(mine, theirs, false)', join) > join],
    [true, true, true, true], 'the script attaches to the input of the window in front, calls SetForegroundWindow, and detaches afterwards');
};
