// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The made-up latest conversations of the cc-compare steps (lib/cc-compare-data.js writeRecent), outside a window:
 * written before the window starts, they are later than every conversation of the folder then, but a step that runs
 * earlier in the same run can make one later than them, which both pages would list first. newerThanRecent names such
 * a conversation, and writing them again puts them after it; the steps do that before the empty state's pictures
 * (lib/cc-compare.js).
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const data = require('./lib/cc-compare-data');

const LIB = path.join(__dirname, 'lib');

test('a conversation made after the made-up latest ones is named, and writing them again puts them after it', () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'cc-recent-'));
  const cwd = path.join(home, 'ws');
  fs.mkdirSync(cwd, { recursive: true });
  try {
    const t0 = Date.now() - 30 * 60000;
    const first = data.writeRecent(home, cwd, t0);
    assert.deepEqual(data.newerThanRecent(home, cwd, first, t0 + 1000), [], 'nothing is later than them once they are written');
    /* A step later in the run makes a conversation ten minutes after they were written. */
    const id = '7a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d';
    const at = t0 + 10 * 60000;
    data.write(home, cwd, id, data.entries(id, cwd, at - 60000));
    fs.utimesSync(path.join(data.projectDir(home, cwd), `${id}.jsonl`), new Date(at), new Date(at));
    const now = t0 + 20 * 60000;
    assert.deepEqual(data.newerThanRecent(home, cwd, first, now), [id], 'that conversation is later than the oldest of them');
    const again = data.writeRecent(home, cwd, now);
    assert.deepEqual(again.later, [], 'written again, none of the folder\'s conversations is later than the oldest of them');
    assert.deepEqual(data.newerThanRecent(home, cwd, again, now), []);
    assert.ok(again.at[again.at.length - 1] > at, 'the oldest of them is now after the conversation the step made');
    assert.equal(again.apart, data.RECENT_APART, 'still a minute apart, so that both pages say the same ages');
  } finally {
    fs.rmSync(home, { recursive: true, force: true });
  }
});

test('the cc-compare steps write the made-up latest conversations again before the empty state when one is later', () => {
  const src = fs.readFileSync(path.join(LIB, 'cc-compare.js'), 'utf8');
  const at = src.indexOf("if (state === 'empty') {\n          const newer = data.newerThanRecent(prep.home, prep.folder, prep.recent);");
  assert.ok(at > 0, 'the empty state looks for a conversation later than them');
  const block = src.slice(at, at + 400);
  assert.match(block, /if \(newer\.length\) prep\.recent = data\.writeRecent\(prep\.home, prep\.folder, Date\.now\(\)\);\n\s*cell\.recent = \{ waited: await minuteStart\(prep\)/,
    'and writes them again before it waits for the start of a minute of their age');
});
