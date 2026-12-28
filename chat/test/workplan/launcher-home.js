// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A home folder for the checks of the OpenCode plugin, which starts the shared scripts with Agent Tower's Node launcher in
 * the home folder (src/node-launcher.js): launcherHome(home) sets HOME and USERPROFILE to `home` and writes there the
 * launcher and this machine's record of its Node, for the Node that runs the checks, as an extension start writes them.
 * With { write: false } it writes nothing, for a machine where no extension ever started.
 */
const nodeLauncher = require('../../../src/node-launcher');

function launcherHome(home, { write = true } = {}) {
  process.env.HOME = home;
  process.env.USERPROFILE = home;
  if (!write) return null;
  return nodeLauncher.write({ home, execPath: process.execPath, electron: false });
}

module.exports = { launcherHome, nodeLauncher };
