// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Choosing Bypass permissions while Claude Code started in another mode in place of the one its settings ask for
 * (autoMode().bypassSwitch) asks "Switch to bypass permissions?" first, as the Claude Code panel does: the page lists
 * the choices (those only Shift+Tab reaches only then) and the one picked goes to the conversation's
 * answerBypassSwitch() through the host, which asks the mode's warning before an answer that switches back to it
 * (src/host/claude-bypass-ask.js): confirmed, the answer goes with `confirmed`; cancelled, the answer is Stay. Only the
 * mode menu asks the question: Shift+Tab passes over Bypass permissions.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const X = require('../../src/host/claude-extras');
const CE = require('../../media/claude-extras.js');
const { createFakeVscode } = require('../ui/fake-vscode');
const chatText = require('../ui/page-text');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = chatText.script();
const EXTRAS = fs.readFileSync(path.join(ROOT, 'media', 'claude-extras.js'), 'utf8');
const settle = () => new Promise((r) => setTimeout(r, 20));
const { BYPASS_ASK } = require('../../src/host/claude-bypass-ask');

const SWITCH = { pauseDays: 7, hasSwitched: true, asksReason: false, introducesSetup: false, choices: [
  { id: 'auto', label: 'Switch to auto mode', mode: 'auto' },
  { id: 'plan', label: 'Switch to plan mode', mode: 'plan', cycledOnly: true },
  { id: 'manual', label: 'Switch to manual mode', mode: 'default', cycledOnly: true },
  { id: 'stay', label: 'Stay in accept edits mode' },
  { id: 'bypass_now', label: 'Use bypass permissions for 7 days', mode: 'bypassPermissions' },
  { id: 'bypass_always', label: 'Always start in bypass permissions when your settings ask for it', mode: 'bypassPermissions' },
] };

test('the choices listed: those only Shift+Tab reaches only when it did', () => {
  assert.deepEqual(CE.bypassSwitchChoices(SWITCH, false).map((c) => c.id), ['auto', 'stay', 'bypass_now', 'bypass_always']);
  assert.deepEqual(CE.bypassSwitchChoices(SWITCH, true).map((c) => c.id), ['auto', 'plan', 'manual', 'stay', 'bypass_now', 'bypass_always']);
  assert.deepEqual(CE.bypassSwitchChoices(null, true), []);
  assert.deepEqual(CE.bypassSwitchChoices({ choices: [{ id: 'x' }, { label: 'y' }] }, true), [], 'a choice needs an id and words');
});

/* The host of a conversation that records its answerBypassSwitch() calls, in a window whose warning is answered with
   `warning`. */
function hostWith(warning) {
  const calls = [];
  const posted = [];
  const conv = { engine: 'claude', id: 'c1', readSessionChanges: async () => ({ files: [] }),
    answerBypassSwitch: async (id, o) => { calls.push(o === undefined ? [id] : [id, o]); if (id === 'bogus') throw new Error('Not an answer to Switch to bypass permissions?: bogus'); return { outcome: id === 'stay' ? 'unchanged' : 'applied', line: '' }; } };
  const vscode = createFakeVscode({ warning });
  const x = X.createClaudeExtras({ vscode, conversation: conv, post: (m) => posted.push(m) });
  return { x, calls, posted, warned: vscode.rec.warnings };
}

test('the answer goes to the conversation and comes back under its number, a failure with why', async () => {
  const { x, calls, posted, warned } = hostWith(BYPASS_ASK.enter);
  assert.equal(x.onMessage({ type: 'claudeBypassSwitch', seq: 1, answer: 'bypass_now' }), true);
  x.onMessage({ type: 'claudeBypassSwitch', seq: 2, answer: 'bogus' });
  x.onMessage({ type: 'claudeBypassSwitch', seq: 3, answer: 'auto' });
  await settle();
  /* The answer that asks the warning gets to the conversation after those that ask nothing. */
  const byText = (a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b));
  assert.deepEqual(calls.slice().sort(byText), [['auto'], ['bogus'], ['bypass_now', { confirmed: true }]]);
  assert.deepEqual(posted.filter((m) => m.type === 'claudeBypassSwitchDone').sort((a, b) => a.seq - b.seq).map((m) => [m.seq, m.ok, m.ok ? m.data.outcome : m.error.message]),
    [[1, true, 'applied'], [2, false, 'Not an answer to Switch to bypass permissions?: bogus'], [3, true, 'applied']]);
  assert.deepEqual(warned, [[BYPASS_ASK.title, { modal: true, detail: BYPASS_ASK.detail }, 'Enter']], 'only the answer that switches back asks the warning');
  x.dispose();
});

test('an answer that switches back to Bypass permissions is Stay when its warning is cancelled or closed', async () => {
  const { x, calls, posted, warned } = hostWith(undefined);
  x.onMessage({ type: 'claudeBypassSwitch', seq: 1, answer: 'bypass_always' });
  await settle();
  assert.deepEqual([calls, warned.length, posted.filter((m) => m.type === 'claudeBypassSwitchDone').map((m) => [m.seq, m.ok, m.data.outcome])],
    [[['stay']], 1, [[1, true, 'unchanged']]]);
  x.dispose();
});

test('the mode menu asks first while the question is there, and Shift+Tab passes over Bypass permissions', () => {
  assert.match(PAGE, /if \(row\.dataset\.mode === 'bypassPermissions' && CL && CL\.askBypassSwitch\(false\)\) return;/);
  /* Shift+Tab's move, from the message box and from the mode button with its menu open (stepMode). */
  assert.match(PAGE, /const ring = sel \? \[\.\.\.sel\.options\]\.filter\(\(o\) => !o\.disabled && o\.value !== 'bypassPermissions'\)/);
  assert.doesNotMatch(PAGE, /askBypassSwitch\(true\)/);
  assert.match(EXTRAS, /el\('h2', 'cl-dialog-title', 'Switch to bypass permissions\?'\)/);
  assert.match(EXTRAS, /In bypass permissions mode, Claude Code will not ask for your approval before running potentially dangerous commands\./);
});
