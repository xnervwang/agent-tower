// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * How the Claude Code engine starts its program on Windows (src/engines/claude/link.js startLink): detached, so that
 * the program is not in the job object Node puts its other children in, which ends them when the extension host exits,
 * and goes on with the turn it is in after a window reloads, as on Linux and macOS; without a console window. Elsewhere
 * it is started as before, in the extension host's process group.
 */
const path = require('path');
const { EventEmitter } = require('events');
const { PassThrough } = require('stream');

function fakeChild() {
  const c = new EventEmitter();
  c.stdin = new PassThrough(); c.stdout = new PassThrough(); c.stderr = new PassThrough(); c.pid = 4321; c.kill = () => {};
  return c;
}

module.exports = async ({ eq, root }) => {
  const { startLink } = require(path.join(root, 'src', 'engines', 'claude', 'link.js'));
  const calls = [];
  const spawn = (command, args, o) => { calls.push({ command, detached: o.detached, windowsHide: o.windowsHide, stdio: o.stdio }); return fakeChild(); };
  const io = { readFile: () => '', exists: () => true, isProgram: () => true };
  startLink({ command: 'C:\\Tools\\claude\\claude.exe', args: ['--output-format', 'stream-json'], env: {} }, { spawn, platform: 'win32', resolve: io });
  startLink({ command: '/opt/claude/bin/claude', args: ['--output-format', 'stream-json'], env: {} }, { spawn, platform: 'linux' });
  startLink({ command: '/opt/claude/bin/claude', args: ['--output-format', 'stream-json'], env: {} }, { spawn, platform: 'darwin' });
  eq(calls.map((c) => [c.detached, c.windowsHide, c.stdio.join(',')]), [[true, true, 'pipe,pipe,pipe'], [undefined, true, 'pipe,pipe,pipe'], [undefined, true, 'pipe,pipe,pipe']],
    'on Windows the engine starts claude detached and without a window, its input and output still piped; on Linux and macOS not detached');
};
