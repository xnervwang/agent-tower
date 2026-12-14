// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The titles in a plan summary's supervisors (src/supervisor-label.js summaryPart()) are the conversations' names
 * without the marks the session list draws with them: Claude Code Plus puts the crown after a supervisor's name only
 * in its tab title and its Supervisor panel, so the plan bar's "Supervisor: <title>" has none.
 */
const path = require('path');

module.exports = async ({ eq, root }) => {
  const { summaryPart } = require(path.join(root, 'src', 'supervisor-label.js'));
  const self = { sourceId: 'claude-code', sessionId: 'c' };
  const lead = { sourceId: 'claude-code', sessionId: 's', title: 'Fleet lead \u{1F451}', open: true, lead: true };
  const obs = { sourceId: 'codex', sessionId: 'o', title: '⏳ Night watch \u{1F451} \u{1F4E9}', open: false, lead: false };
  const got = summaryPart([lead, obs], { leads: [{ sourceId: 'opencode', sessionId: 'l', title: 'Parser fix \u{1F4E9}' }],
    observes: [{ sourceId: 'codex', sessionId: 'w', title: '\u{1F451}' }] }, self);
  eq([got.lead.title, got.observers.map((x) => x.title), got.leading.map((x) => x.title), got.observing.map((x) => x.title)],
    ['Fleet lead', ['Night watch'], ['Parser fix'], ['']],
    "the supervisors' and the managed conversations' titles leave out the crown, the hourglass and the envelope");
};
