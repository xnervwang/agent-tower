// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * For the tests: makes the folder of the supervisors' table under the shared folder `home`, supervisors/, where
 * src/host/claude-data.js supervisors() and the plugin's claude_data.py find it when AGENT_WORK_PLAN_HOME is `home`.
 */
const fs = require('fs');
const path = require('path');

function supervisorsFolder(home) {
  const dir = path.join(home, 'supervisors');
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

module.exports = { supervisorsFolder };
