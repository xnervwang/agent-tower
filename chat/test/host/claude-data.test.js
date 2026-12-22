// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* Tests for src/host/claude-data.js: the name it reads from the plugin's claude_data.py, and the folders it gives. */
const test = require('node:test');
const assert = require('node:assert/strict');
const cp = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const claudeData = require('../../src/host/claude-data');
const { PYTHONS } = require('../../src/shared/python-runtime');

const python = PYTHONS.find(([cmd, ...pre]) => cp.spawnSync(cmd, [...pre, '-c', 'import sys; assert sys.version_info >= (3, 7)'], { windowsHide: true }).status === 0) || null;

test('the name is the one claude_data.py defines', { skip: !python && 'no Python 3.7 or later here' }, () => {
  const [cmd, ...pre] = python;
  const r = cp.spawnSync(cmd, [...pre, '-B', '-c', 'import json, sys\nsys.path.insert(0, sys.argv[1])\nimport claude_data as c\nprint(json.dumps([c.NAME]))',
    path.dirname(claudeData.RULE)], { encoding: 'utf8', windowsHide: true });
  assert.deepEqual(JSON.parse(r.stdout), [claudeData.names().name]);
});

test('namesIn() takes only a quoted name on a line of its own, and returns null when it is missing', () => {
  assert.deepEqual(claudeData.namesIn("// const NAME = 'x';\r\nconst NAME = 'a';\r\nconst SUPERVISORS = 'supervisors';\r\n"), { name: 'a' });
  assert.equal(claudeData.namesIn("const SUPERVISORS = 'supervisors';\n"), null);
  assert.equal(claudeData.namesIn("const NAME = 'a/b';\n"), null, 'a name is one folder');
  assert.equal(claudeData.namesIn(''), null);
});

test('the plugin\'s data folder is the one of that name, whether or not it is there yet', (t) => {
  const config = fs.mkdtempSync(path.join(os.tmpdir(), 'oap-claude-data-'));
  t.after(() => fs.rmSync(config, { recursive: true, force: true }));
  const data = path.join(config, 'plugins', 'data');
  const want = path.join(data, claudeData.names().name);
  assert.equal(claudeData.folder({ CLAUDE_CONFIG_DIR: config }), want);
  fs.mkdirSync(want, { recursive: true });
  assert.deepEqual([claudeData.folder({ CLAUDE_CONFIG_DIR: config }), claudeData.folderIn(data)], [want, want]);
});

test('the supervisors\' table is in supervisors/ of the shared folder, or in the folder AGENT_TOWER_SUPERVISORS names', () => {
  assert.equal(claudeData.supervisors({ AGENT_WORK_PLAN_HOME: '/s' }), path.join('/s', 'supervisors'));
  assert.equal(claudeData.supervisors({}), path.join(os.homedir(), '.agent-work-plan', 'supervisors'));
  assert.equal(claudeData.supervisors({ AGENT_WORK_PLAN_HOME: '/s', AGENT_TOWER_SUPERVISORS: path.resolve('/t') }), path.resolve('/t'));
  assert.equal(claudeData.supervisors({ AGENT_WORK_PLAN_HOME: '/s', AGENT_TOWER_SUPERVISORS: 'relative' }), path.join('/s', 'supervisors'),
    'a folder that is not absolute is not taken');
});

test('folder() is under CLAUDE_CONFIG_DIR, else under ~/.claude', () => {
  assert.equal(claudeData.configDir({ CLAUDE_CONFIG_DIR: '/c' }), '/c');
  assert.equal(claudeData.configDir({}), path.join(os.homedir(), '.claude'));
  assert.equal(path.dirname(claudeData.folder({})), path.join(os.homedir(), '.claude', 'plugins', 'data'));
});
