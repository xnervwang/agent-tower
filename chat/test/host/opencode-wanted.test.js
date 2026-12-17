// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Whether the session list says OpenCode is missing in a window where no OpenCode conversation was started or opened
 * yet (src/host/opencode-wanted.js): once OpenCode is the agent of new conversations, the model setting names one of
 * its models, OpenCode has kept conversations on this machine, or an OpenCode conversation was started or opened in a
 * window of this machine before, which a reload or a new window still knows.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { openCodeWanted, noteOpenCodeWanted, WANTED_KEY } = require('../../src/host/opencode-wanted');

function memo(init = {}) {
  const m = new Map(Object.entries(init));
  return { get: (k) => m.get(k), update: async (k, v) => { m.set(k, v); }, map: m };
}
const config = (values) => ({ get: (k) => values[k] });

test('nothing says OpenCode is wanted: the note stays out', (t) => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'oc-wanted-'));
  t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  assert.equal(openCodeWanted({ config: config({ engine: 'auto', model: '' }), memo: memo(), home, env: {} }), false);
  assert.equal(openCodeWanted({ config: config({ engine: 'claude', model: 'claude/sonnet' }), memo: memo(), home, env: {} }), false, "another agent's model is not OpenCode's");
});

test('an OpenCode conversation started or opened before, in any window, is kept across a reload', async (t) => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'oc-wanted-'));
  t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  const m = memo();
  await noteOpenCodeWanted(m);
  assert.equal(m.map.get(WANTED_KEY), true);
  assert.equal(openCodeWanted({ config: config({}), memo: m, home, env: {} }), true, 'the next window, or this one reloaded, says it is missing');
});

test('the settings or the conversations OpenCode kept on this machine say it is wanted', (t) => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'oc-wanted-'));
  t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  assert.equal(openCodeWanted({ config: config({ engine: 'opencode' }), memo: memo(), home, env: {} }), true, 'OpenCode is the agent of new conversations');
  assert.equal(openCodeWanted({ config: config({ model: 'amazon-bedrock/us.xai.grok-4.7' }), memo: memo(), home, env: {} }), true, 'the model setting names an OpenCode model');
  fs.mkdirSync(path.join(home, '.local', 'share', 'opencode'), { recursive: true });
  fs.writeFileSync(path.join(home, '.local', 'share', 'opencode', 'opencode.db'), '');
  assert.equal(openCodeWanted({ config: config({}), memo: memo(), home, env: {} }), true, "OpenCode's session database in its data folder");
  const xdg = fs.mkdtempSync(path.join(os.tmpdir(), 'oc-wanted-xdg-'));
  t.after(() => fs.rmSync(xdg, { recursive: true, force: true }));
  assert.equal(openCodeWanted({ config: config({}), memo: memo(), home: xdg, env: { XDG_DATA_HOME: path.join(xdg, 'data') } }), false);
  fs.mkdirSync(path.join(xdg, 'data', 'opencode', 'storage'), { recursive: true });
  assert.equal(openCodeWanted({ config: config({}), memo: memo(), home: xdg, env: { XDG_DATA_HOME: path.join(xdg, 'data') } }), true, 'under XDG_DATA_HOME, its storage folder');
});

test('the chat host notes the missing OpenCode by it', () => {
  const index = fs.readFileSync(path.join(__dirname, '..', '..', 'index.js'), 'utf8');
  assert.ok(index.includes('missingNoted: () => openCodeUsed || wantedOpenCode(),'), 'the session list asks it');
  assert.ok(/if \(!openCodeUsed\) \{ openCodeUsed = true; noteOpenCodeWanted\(context\.globalState\)/.test(index), 'a conversation of OpenCode started or opened is kept for the next windows');
});
