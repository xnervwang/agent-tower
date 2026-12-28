// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A supervisor's new conversation (--open, src/supervisors/window.js): the source's 'create' gets the place it opens in
 * and `first`, the message it starts with and the supervisor that asks, which a source whose agent is not installed
 * keeps (docs/protocol.md); the Codex and Claude Code sources pass `first` on to the window as it came where it is well
 * formed (chat/src/host/engine-source.js).
 */
const path = require('path');

module.exports = async ({ eq, root }) => {
  const { createArgs } = require(path.join(root, 'src', 'supervisors', 'window.js'));
  const asker = { sourceId: 'claude-code', sessionId: '64aaaaaa-0000-4000-8000-0000000000aa' };
  eq([createArgs('none', asker, 'Go.'), createArgs('tab', asker, 'Go.'), createArgs('show', null, 'Go.')], [
    { where: 'tab', unshown: true, first: { text: 'Go.', supervisor: asker } },
    { where: 'tab', background: true, first: { text: 'Go.', supervisor: asker } },
    { where: 'tab', first: { text: 'Go.', supervisor: null } },
  ], "with no tab, behind the tab in front, or in front; each with its first message and the supervisor that asks");
  eq([createArgs('none', asker, 'Go.', { model: 'opus', effort: 'high' }), createArgs('tab', asker, 'Go.', { model: '', effort: '' })], [
    { where: 'tab', unshown: true, model: 'opus', effort: 'high', first: { text: 'Go.', supervisor: asker } },
    { where: 'tab', background: true, first: { text: 'Go.', supervisor: asker } },
  ], 'and the model and effort the supervisor named, each only when it named one');
  const text = require('fs').readFileSync(path.join(root, 'chat', 'src', 'host', 'engine-source.js'), 'utf8');
  eq(/const how = Object\.assign\(temporary \? \{ temporary: true \} : \{\}, shownAs\(args\) \|\| \{\}, firstOf\(args\),/.test(text), true,
    "the engine sources' create gives the window `first` with the place it opens in");
};
