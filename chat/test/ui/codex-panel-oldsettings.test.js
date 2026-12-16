// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The replaced Codex extension's settings under its older prefix, codexExtras.* (extension id xnervwang.codex-extras),
 * carried over as those under codexPlus.* are (src/host/plus-settings.js): for a user who went from that older build
 * straight to Agent Tower. The newer prefix wins when both are set, the replaced Claude extension's wins for a page
 * setting both had, the two settings only the older prefix had go where the Claude ones of the same names go, and each
 * is carried once.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { takePlusSettings, KEPT } = require('../../src/host/plus-settings');

const ROOT = path.join(__dirname, '..', '..', '..');
const PKG = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
const PROPS = Object.assign({}, ...[].concat(PKG.contributes.configuration).map((c) => c.properties));

function fake(user) {
  const writes = [];
  const memo = new Map();
  const vscode = {
    ConfigurationTarget: { Global: 1 },
    workspace: { getConfiguration: (section) => {
      const full = (k) => (section ? `${section}.${k}` : k);
      return {
        get: (k, d) => (full(k) in user ? user[full(k)] : d),
        inspect: (k) => ({ key: full(k), globalValue: user[full(k)] }),
        update: async (k, v, target) => { writes.push([full(k), v, target]); user[full(k)] = v; },
      };
    } },
  };
  const state = { get: (k) => memo.get(k), update: async (k, v) => { memo.set(k, v); } };
  return { vscode, state, writes, memo, user, props: PROPS };
}

const byTarget = (done) => done.map(([from, to, v]) => [from, to, v]).sort((a, b) => (a[1] < b[1] ? -1 : a[1] > b[1] ? 1 : 0));

test('a user who set only the older prefix gets those settings carried over, and keeps the old values', async () => {
  const f = fake({
    'codexExtras.timestamps': false, 'codexExtras.userMessageColor': '#00ffff', 'codexExtras.workPlanOfferMinTurns': 4,
    'codexExtras.lowContextOutline': false, 'codexExtras.turnFigures': false, 'codexExtras.reopenDroppedTabs': false,
    'codexExtras.conversations': false, 'codexExtras.webviewRequestLimit': 'raise',
    /* Settings the replaced extension dropped, or whose namesakes here govern more than Codex's conversations. */
    'codexExtras.enabled': false, 'codexExtras.recentClosedSessions': 3, 'codexExtras.hideBackgroundSessions': false,
    'codexExtras.openButtonTarget': 'sidebar', 'codexExtras.newConversationGroup': 'active', 'codexExtras.sessionsInWorkspaceOnly': false,
    'codexExtras.waitingInStatusBar': false, 'codexExtras.sessionList': false,
  });
  const done = await takePlusSettings(f);
  assert.deepEqual(byTarget(done), [
    ['codexExtras.lowContextOutline', 'agentTower.chat.lowContextOutline', false],
    ['codexExtras.reopenDroppedTabs', 'agentTower.chat.reopenDroppedTabs', false],
    ['codexExtras.timestamps', 'agentTower.chat.timestamps', false],
    ['codexExtras.turnFigures', 'agentTower.chat.turnFigures', false],
    ['codexExtras.userMessageColor', 'agentTower.chat.userMessageColor', '#00ffff'],
    ['codexExtras.workPlanOfferMinTurns', 'agentTower.chat.workPlanOfferMinTurns', 4],
    ['codexExtras.conversations', 'agentTower.conversationsView', false],
    ['codexExtras.webviewRequestLimit', 'agentTower.webviewRequestLimit', 'raise'],
  ]);
  assert.equal(['agentTower.sessions.recentlyClosed', 'agentTower.sessions.hideBackground', 'agentTower.chat.tabBarButton',
    'agentTower.chat.openSessionsInActiveGroup', 'agentTower.chat.lockEditorGroups', 'agentTower.notifications.waiting'].some((k) => k in f.user), false,
  'none with no counterpart of the same effect is written');
  assert.equal(f.user['codexExtras.timestamps'], false, 'the old value stays');
  assert.ok(f.writes.every(([, , t]) => t === 1), 'written to the user\'s settings');
});

test('with both prefixes set the newer one wins; the two only the older prefix had are read from it alone', async () => {
  const f = fake({
    'codexPlus.timestamps': true, 'codexExtras.timestamps': false,
    'codexPlus.userMessageEdge': true, 'codexExtras.userMessageEdge': false,
    'codexExtras.chime': false,
    'codexPlus.conversations': true, 'codexExtras.conversations': false,
    'codexPlus.webviewRequestLimit': 'raise',
  });
  const done = await takePlusSettings(f);
  assert.deepEqual(byTarget(done), [
    ['codexExtras.chime', 'agentTower.chat.chime', false],
    ['codexPlus.timestamps', 'agentTower.chat.timestamps', true],
    ['codexPlus.userMessageEdge', 'agentTower.chat.userMessageEdge', true],
    ['codexExtras.conversations', 'agentTower.conversationsView', false],
  ]);
  assert.equal('agentTower.webviewRequestLimit' in f.user, false, 'the newer prefix never had webviewRequestLimit');
});

test('a page setting the replaced Claude extension also had is carried from the Claude one', async () => {
  const f = fake({
    'claudeCodePlus.show.timestamps': true, 'codexExtras.timestamps': false,
    'claudeCodeExtras.conversations': true, 'codexExtras.conversations': false,
    'codexExtras.chime': false,
  });
  const done = await takePlusSettings(f);
  assert.deepEqual(byTarget(done), [
    ['codexExtras.chime', 'agentTower.chat.chime', false],
    ['claudeCodePlus.show.timestamps', 'agentTower.chat.timestamps', true],
    ['claudeCodeExtras.conversations', 'agentTower.conversationsView', true],
  ]);
});

test('each is carried once; one the user set here, or taken before, is left; one that does not fit is not carried', async () => {
  const f = fake({
    'codexExtras.timestamps': false, 'codexExtras.userMessageEdge': false, 'agentTower.chat.userMessageEdge': true,
    'codexExtras.chime': false, 'codexExtras.workPlanOfferMinToolCalls': 2.5,
  });
  f.memo.set(KEPT, ['agentTower.chat.chime']);
  const lines = [];
  const done = await takePlusSettings({ ...f, log: (l) => lines.push(l) });
  assert.deepEqual(byTarget(done), [['codexExtras.timestamps', 'agentTower.chat.timestamps', false]]);
  assert.equal(f.user['agentTower.chat.userMessageEdge'], true, 'the user\'s own value is left');
  assert.equal('agentTower.chat.chime' in f.user, false, 'one taken before is not taken again');
  assert.ok(f.memo.get(KEPT).includes('agentTower.chat.userMessageEdge'), 'one the user had set counts as taken');
  assert.ok(lines.some((l) => l.startsWith('not carried over: codexExtras.workPlanOfferMinToolCalls is 2.5')), 'not an integer');
  assert.ok(lines.some((l) => l.includes('codexExtras.timestamps -> agentTower.chat.timestamps')), 'the carried one is logged under its old name');
  delete f.user['agentTower.chat.timestamps'];
  assert.deepEqual(await takePlusSettings(f), [], 'nothing is carried a second time');
  assert.equal('agentTower.chat.timestamps' in f.user, false, 'a setting put back to its default afterwards stays there');
});
