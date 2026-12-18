// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for the conversation detail mode on the host's side (src/host/codex-timeline.js detailMode, detailPage): the
 * setting it is read from, with Codex's three values and default; what a Codex page is sent once it says it is there and
 * whenever the setting changes; the page's part it is joined to; and the window's wiring of it to each Codex page.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const timeline = require('../../src/host/codex-timeline');

const ROOT = path.join(__dirname, '..', '..');

/* A stand-in for the vscode module: the settings under agentTower.chat, and their change event. */
function fakeVscode(values = {}) {
  const listeners = [];
  return {
    values,
    workspace: {
      getConfiguration: (section) => ({ get: (k, d) => (section === 'agentTower.chat' && Object.prototype.hasOwnProperty.call(values, k) ? values[k] : d) }),
      onDidChangeConfiguration: (fn) => { listeners.push(fn); return { dispose: () => { const i = listeners.indexOf(fn); if (i >= 0) listeners.splice(i, 1); } }; },
    },
    change: (key) => { for (const fn of [...listeners]) fn({ affectsConfiguration: (k) => k === key || key.startsWith(`${k}.`) }); },
    listeners,
  };
}

test("the detail mode is agentTower.chat.codex.conversationDetailMode, Codex's three values, STEPS_COMMANDS unless set to one of them", () => {
  assert.equal(timeline.DETAIL, 'codex.conversationDetailMode');
  assert.deepEqual(timeline.DETAIL_MODES, ['STEPS_PROSE', 'STEPS_COMMANDS', 'STEPS_EXECUTION']);
  assert.equal(timeline.detailMode(fakeVscode()), 'STEPS_COMMANDS');
  for (const v of timeline.DETAIL_MODES) assert.equal(timeline.detailMode(fakeVscode({ 'codex.conversationDetailMode': v })), v);
  assert.equal(timeline.detailMode(fakeVscode({ 'codex.conversationDetailMode': 'everyday' })), 'STEPS_COMMANDS');
  assert.equal(timeline.detailMode({ workspace: { getConfiguration: () => { throw new Error('no'); } } }), 'STEPS_COMMANDS');
});

test("a Codex page is sent the detail mode once it says it is there, and again whenever the setting changes, until it is gone", () => {
  const vscode = fakeVscode({ 'codex.conversationDetailMode': 'STEPS_PROSE' });
  const posted = [];
  const heard = [];
  let disposed = 0;
  const part = { onMessage(msg) { heard.push(msg.type); return true; }, dispose() { disposed += 1; } };
  assert.equal(timeline.detailPage(part, { vscode, post: (m) => posted.push(m) }), part, 'the part it is joined to');
  assert.equal(part.onMessage({ type: 'cxTimelineReady' }), true);
  assert.deepEqual(posted, [{ type: 'cxTimelineDetail', mode: 'STEPS_PROSE' }]);
  assert.deepEqual(heard, [], 'that message is its own');
  part.onMessage({ type: 'codexSkills' });
  assert.deepEqual(heard, ['codexSkills'], "the page's other messages go to the part as before");
  vscode.values['codex.conversationDetailMode'] = 'STEPS_COMMANDS';
  vscode.change('agentTower.chat.codex.conversationDetailMode');
  assert.deepEqual(posted.at(-1), { type: 'cxTimelineDetail', mode: 'STEPS_COMMANDS' }, 'a change is sent at once');
  const n = posted.length;
  vscode.change('agentTower.chat.codex.followUpQueueMode');
  assert.equal(posted.length, n, 'another setting sends nothing');
  part.dispose();
  assert.equal(disposed, 1, 'the part goes with the page');
  assert.equal(vscode.listeners.length, 0, 'and so does the watch on the setting');
  vscode.change('agentTower.chat.codex.conversationDetailMode');
  assert.equal(posted.length, n);
});

test("the window joins the detail mode to each Codex page's part, and package.json has the setting with Codex's values and default", () => {
  const index = fs.readFileSync(path.join(ROOT, 'index.js'), 'utf8');
  assert.match(index, /if \(cxComposer\) codexCmds\.page\(cxComposer, \{ panel, post: \(m\) => chat\.post\(m\), waiting: \(\) => [^\n]*\}\);\n.*\n {4}if \(cxComposer\) require\('\.\/src\/host\/codex-timeline'\)\.detailPage\(cxComposer, \{ vscode, post: \(m\) => chat\.post\(m\), conversation: conv, planTab: \(\) => chat\.planTab\(\) \}\);/);
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, '..', 'package.json'), 'utf8'));
  const s = pkg.contributes.configuration.properties['agentTower.chat.codex.conversationDetailMode'];
  assert.ok(s, 'the setting is there');
  assert.deepEqual(s.enum, ['STEPS_PROSE', 'STEPS_COMMANDS', 'STEPS_EXECUTION']);
  assert.equal(s.default, 'STEPS_COMMANDS');
  assert.equal(s.type, 'string');
  assert.equal(s.enumDescriptions.length, 3);
});
