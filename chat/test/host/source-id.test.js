// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* Tests for src/host/source-id.js: the id the chat pages register under, the source-ids.json written at activation, and
   the modules and the supervisors' table that read the id. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const fake = require('./fake-vscode');

fake.install(fake.create().vscode);
const ownId = require('../../src/host/source-id');
const ids = require('../../src/shared/source-ids');
const { supervisorsIn } = require('../../src/host/supervisor-marks');
const workplan = require('../../src/workplan');

function withHome(fn) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'oap-source-id-'));
  const before = process.env.AGENT_WORK_PLAN_HOME;
  process.env.AGENT_WORK_PLAN_HOME = home;
  try { return fn(home); } finally {
    if (before === undefined) delete process.env.AGENT_WORK_PLAN_HOME; else process.env.AGENT_WORK_PLAN_HOME = before;
    fs.rmSync(home, { recursive: true, force: true });
  }
}
const file = (home) => path.join(home, ids.FILE);

test('current() gives the new id, before decide() runs too', () => withHome(() => {
  assert.equal(ownId.current(), 'opencode');
  assert.equal(workplan.pluginEnv({ hooksDir: '/h', home: '/o' }).AGENT_TOWER_OPENCODE_ID, 'opencode', 'pluginEnv() carries the id');
}));

test('decide() writes source-ids.json naming the new id', () => withHome((home) => {
  assert.equal(ownId.decide({ now: () => 1234 }), 'opencode');
  assert.deepEqual(JSON.parse(fs.readFileSync(file(home), 'utf8')), { format: 1, opencode: 'opencode', at: 1234 });
  assert.equal(ids.opencodeId(), 'opencode', 'readers take the id from the file');
}));

test('decide() leaves a source-ids.json that already names the new id', () => withHome((home) => {
  ownId.decide({ now: () => 5 });
  ownId.decide({ now: () => 6 });
  assert.equal(JSON.parse(fs.readFileSync(file(home), 'utf8')).at, 5);
}));

test('decide() logs a file it cannot write and still gives the new id', () => withHome((home) => {
  fs.mkdirSync(file(home));
  const lines = [];
  assert.equal(ownId.decide({ log: (l) => lines.push(l) }), 'opencode');
  assert.equal(lines.length, 1);
  assert.match(lines[0], /^source id: writing source-ids\.json: /);
}));

test('a key names this extension\'s conversation with either id', () => {
  assert.deepEqual(['opencode:ses_a', 'opencode-plus:ses_a', 'codex:ses_a', 'opencode:', 'ses_a', null].map(ownId.sessionOfKey), ['ses_a', 'ses_a', '', '', '', '']);
});

test('the supervisors\' table names a supervisor under either id', () => {
  const table = { version: 5, stewards: {
    'opencode-plus:ses_old00000000000000000': { manages: ['codex:t1'], at: 1 },
    'opencode:ses_new00000000000000000': { all: true, at: 2 },
  } };
  assert.deepEqual([...supervisorsIn(table)].sort(), ['ses_new00000000000000000', 'ses_old00000000000000000']);
});

test('each module that exports the id gives the new one', () => {
  const planBar = require('../../src/host/plan-bar');
  const links = require('../../src/host/conversation-links');
  const model = require('../../src/host/model-file');
  const steward = require('../../src/host/steward');
  const ap = require('../../src/host/agenttower-source');
  assert.deepEqual([planBar.SOURCE, links.SOURCE, model.AGENT, steward.SOURCE_ID, ap.ID], Array(5).fill('opencode'));
});
