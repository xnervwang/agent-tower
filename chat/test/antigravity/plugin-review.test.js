// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Whether agy loads the work plan plugin (src/antigravity/index.js pluginReview): from agy 1.6.2 on, agy keeps a plugin
 * with hooks off until the user reviews its hooks in /plugin (Antigravity's CLI changelog, 1.6.2), and `agy plugin
 * list --json` on the first channel says whether it loads it; before 1.6.2, and with a version that cannot be read,
 * nothing is run. The stand-in agy (test/fake-agy.js) runs as a program of its own, its version from --fake-version;
 * from 1.6.2 on it lists a plugin with hooks as off until FAKE_AGY_REVIEWED names it. Paths are made up.
 */
const nodeTest = require('node:test');
const test = (name, fn) => nodeTest(name, { timeout: 30000 }, fn);
const assert = require('node:assert/strict');
const path = require('path');
const { setup } = require('./helpers');

const FAKE = path.join(__dirname, '..', '..', '..', 'test', 'fake-agy.js');
const version = (text) => { const [major, minor, patch] = text.split('.').map(Number); return { major, minor, patch, text }; };

/* An engine whose first channel runs the stand-in as agy `v` (null: unread), with home folder `home`. */
function engine(t, v, env = {}, home = '/home/tester') {
  const { ag } = setup(t, {
    channels: [{ name: 'Fake', program: process.execPath, args: [FAKE, ...(v ? [`--fake-version=${v}`] : [])], env: { HOME: home, USERPROFILE: home, ...env } }],
    findAgy: () => ({ path: process.execPath, version: v ? version(v) : null }),
  });
  return ag;
}

test('agy 1.6.2 and later list the plugin as off until its hooks are reviewed, in the plugins folder of its home', async (t) => {
  const own = path.join('/home/tester', '.gemini', 'config', 'plugins', 'agent-work-plan');
  for (const v of ['1.6.2', '1.6.7']) {
    const r = await engine(t, v).pluginReview();
    assert.deepEqual([r.applies, r.version, r.listed, r.enabled, r.path, r.failed, r.command.endsWith(`${FAKE} --fake-version=${v} plugin list --json`)],
      [true, v, true, false, own, '', true], `agy ${v}`);
    const reviewed = await engine(t, v, { FAKE_AGY_REVIEWED: 'agent-work-plan' }).pluginReview();
    assert.deepEqual([reviewed.listed, reviewed.enabled], [true, true], `agy ${v}, reviewed`);
  }
});

test('an agy before 1.6.2, or one whose version cannot be read, is not asked', async (t) => {
  for (const v of ['1.6.1', null]) {
    assert.deepEqual(await engine(t, v).pluginReview(), { applies: false, version: v || '', listed: false, enabled: null, path: '', command: '', failed: '' }, `agy ${v}`);
  }
});

test('a list without the plugin, and a list that cannot be read, say so', async (t) => {
  const none = await engine(t, '1.6.7', { FAKE_AGY_PLUGINS: JSON.stringify([{ name: 'notes-kit', enabled: true, hooks: [] }]) }).pluginReview();
  const fails = await engine(t, '1.6.7', { FAKE_AGY_PLUGINS: 'fail' }).pluginReview();
  assert.deepEqual([[none.applies, none.listed, none.enabled, none.failed], [fails.applies, fails.listed, fails.failed]],
    [[true, false, null, ''], [true, false, 'exited with code 1']]);
});
