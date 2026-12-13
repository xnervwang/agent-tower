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

test('the plugin\'s hooks folder has the work plan hooks, and a plan_agent.py that takes OpenCode session ids', () => {
  const hooks = path.join(ROOT, 'opencode-plugin', 'agent-work-plan', 'hooks');
  for (const name of ['plan_common.py', 'inject-work-plan.py', 'nudge-work-plan.py', 'plan-row.py', 'resume-work-plan.py', 'plan_agent.py']) {
    assert.ok(fs.existsSync(path.join(hooks, name)), name);
  }
  assert.match(fs.readFileSync(path.join(hooks, 'plan_agent.py'), 'utf8'), /SESSION_ID = r"ses_\[0-9A-Za-z\]\{8,64\}"/);
});
