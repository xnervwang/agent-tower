// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A supervisor's row in the Conversations view carries a crown after its title, as its tab and the session list's row
 * do (src/conversations.js entry steward, src/conversations-view.js); another row does not.
 */
const path = require('path');
const fake = require('../fake-vscode');

module.exports = async ({ eq, root }) => {
  const { vscode } = fake.create();
  const undo = fake.install(vscode);
  try {
    fake.fresh(root);
    const cv = require(path.join(root, 'src', 'conversations-view.js'));
    const { entry } = require(path.join(root, 'src', 'conversations.js'));
    const { CROWN } = require(path.join(root, 'src', 'title-marks.js'));
    const conv = (id, steward) => entry({ sourceId: 'claude-code', sessionId: id, title: `T ${id}`, cwd: '/w', running: true, state: 'idle', activity: 'stopped', steward }, null);
    const rows = [conv('lead', true), conv('plain', false)];
    eq(rows.map((r) => r.steward), [true, false], 'the entry says whether the conversation is a supervisor');
    const tree = new cv.ConversationsProvider();
    tree.set({ running: rows.map((r) => Object.assign({ sourceId: 'claude-code' }, r)), stopped: [], asks: 0 }, '', 'en');
    const labels = tree.getChildren().filter((e) => e.kind === 'conversation').map((e) => tree.getTreeItem(e).label);
    eq(labels, [`T lead ${CROWN}`, 'T plain'], 'its row carries the crown after its title');
  } finally { undo(); }
};
