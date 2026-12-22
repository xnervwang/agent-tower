// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The work plan plugin the chat pages copy for OpenCode (opencode-plugin/agent-work-plan/). */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');

test('the plugin\'s hooks folder has the work plan hooks, and a plan_agent.js that takes OpenCode session ids', () => {
  const hooks = path.join(ROOT, 'opencode-plugin', 'agent-work-plan', 'hooks');
  for (const name of ['plan_common.js', 'inject-work-plan.js', 'nudge-work-plan.js', 'plan-row.js', 'resume-work-plan.js', 'plan_agent.js']) {
    assert.ok(fs.existsSync(path.join(hooks, name)), name);
  }
  assert.match(fs.readFileSync(path.join(hooks, 'plan_agent.js'), 'utf8'), /^const SESSION_ID = 'ses_\[0-9A-Za-z\]\{8,64\}';$/m);
});
