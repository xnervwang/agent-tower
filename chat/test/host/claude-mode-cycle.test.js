// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Which permission mode a new Claude Code conversation starts in after Shift+Tab went round the modes in an earlier one
 * (src/host/claude-settings.js noteChoice with the start of the run of presses, `cycle`), as Claude Code keeps it: a
 * mode passed over on the way to Plan or Bypass permissions in one run is not the one used last, which goes back to the
 * one before the run; a run that stops on Manual, Accept edits or Auto keeps that one; Plan picked from the menu, or
 * reached in a later run, leaves the one used last as it was.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { noteChoice, claudeSettings, MEMO } = require('../../src/host/claude-settings');

/* A globalState stand-in, and a window whose initial permission mode setting is '' (last used). */
function memoOf(values = {}) {
  const v = { ...values };
  return { v, get: (k) => v[k], update: async (k, x) => { if (x === undefined) delete v[k]; else v[k] = x; } };
}
const window = { workspace: { isTrusted: true, getConfiguration: () => ({ get: (name, fallback) => fallback }) } };
const startsIn = (memo) => claudeSettings(window, memo).initialPermissionMode;
/* Shift+Tab through `modes` in one run that began at `cycle`. */
async function run(memo, cycle, modes) {
  for (const m of modes) await noteChoice(memo, 'mode', m, { cycle });
}

test('Accept edits passed over on the way to Plan in one run is not what the next conversation starts in', async () => {
  const fresh = memoOf();
  await run(fresh, 1000, ['acceptEdits', 'plan']);
  assert.equal(startsIn(fresh), '', 'nothing used before the run: none used last after it either');

  const manual = memoOf({ [MEMO.lastMode]: 'default' });
  await run(manual, 2000, ['acceptEdits', 'plan']);
  assert.equal(startsIn(manual), 'default', 'Manual before the run: Manual again');

  const bypass = memoOf({ [MEMO.lastMode]: 'default' });
  await run(bypass, 3000, ['acceptEdits', 'plan', 'bypassPermissions']);
  assert.equal(startsIn(bypass), 'default', 'and so on past Plan to Bypass permissions');
});

test('a run that stops on a mode that is kept keeps it, whichever modes it went through', async () => {
  const back = memoOf({ [MEMO.lastMode]: 'default' });
  await run(back, 1000, ['acceptEdits', 'plan', 'default']);
  assert.equal(startsIn(back), 'default', 'round to Manual');

  const again = memoOf();
  await run(again, 2000, ['acceptEdits', 'plan', 'default', 'acceptEdits']);
  assert.equal(startsIn(again), 'acceptEdits', 'round and on to Accept edits: the mode the run stopped on');

  const auto = memoOf({ [MEMO.lastMode]: 'default' });
  await run(auto, 3000, ['acceptEdits', 'plan', 'auto']);
  assert.equal(startsIn(auto), 'auto', 'on to Auto');
});

test('Plan picked from the menu, or reached in a later run, leaves the one used last as it was', async () => {
  const menu = memoOf();
  await noteChoice(menu, 'mode', 'acceptEdits');
  assert.equal(await noteChoice(menu, 'mode', 'plan'), false, 'Plan from the menu changes nothing');
  assert.equal(startsIn(menu), 'acceptEdits');

  const later = memoOf();
  await run(later, 1000, ['acceptEdits']);
  await run(later, 9000, ['plan']);
  assert.equal(startsIn(later), 'acceptEdits', 'Accept edits was where the first run stopped; the second run began on it');

  const picked = memoOf();
  await run(picked, 1000, ['acceptEdits']);
  await noteChoice(picked, 'mode', 'default');
  await run(picked, 1000, ['plan']);
  assert.equal(startsIn(picked), 'default', 'a pick from the menu between two presses of one run: the press goes on from the pick');
});
