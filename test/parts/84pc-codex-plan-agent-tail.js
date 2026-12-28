// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Codex's plan_agent.agent_told(tail, zone), which test/py-js/compare.js cannot call: its tail is plan_common's reader
 * of a transcript's end, an object whose lines() gives the lines, and a case can only hand a function JSON. Here it gets
 * a tail over each set of lines, newest first as plan_common's lines() gives them; the answers are those its Python
 * form gave for the same tails and zones.
 */
const path = require('path');

module.exports = async ({ eq, root }) => {
  const hooks = path.join(root, 'chat', 'codex-plugin', 'agent-work-plan', 'hooks');
  const A = require(path.join(hooks, 'plan_agent.js'));
  const told = (zone) => A.fixture_agent_told(zone);
  const tails = [
    [],
    [told('Europe/Paris')],
    [told('Europe/Paris'), A.fixture_compacted()],
    [A.fixture_compacted(), told('Europe/Paris')],
    [told('Asia/Tokyo')],
    ['{"type":"compacted"', told('Europe/Paris')],
    ['{"type":"event_msg","payload":{"note":"compacted"}}', told('Europe/Paris')],
    ['["compacted"]', told('Europe/Paris')],
    [`${A.CODEX_MARK}> <timezone>Europe/Paris</timezone>`],
    [`${A.CODEX_MARK}>\n\t<timezone>Europe/Paris</timezone>`],
    [`${A.CODEX_MARK}><timezone>Europe/Paris\\</timezone>`],
    [`${A.CODEX_MARK} <timezone>Europe/Paris</timezone>`],
    [`${A.CODEX_MARK}><timezone></timezone> ${A.CODEX_MARK}><timezone>Europe/Paris</timezone>`],
  ];
  const zones = ['Europe/Paris', 'Asia/Tokyo', ''];
  const js = tails.map((lines) => zones.map((zone) => A.agent_told({ lines: () => lines }, zone)));
  /* lines() gives the newest line first, so a compaction listed before the message is one after it. */
  eq([js[1][0], js[2][0], js[3][0], js[4][0], js[4][1]], [true, true, false, false, true],
    'the Node form finds the zone Codex named since the last compaction, and not one named before it');

  /* Each tail above, in order, for the zones Europe/Paris, Asia/Tokyo and none. */
  const ANSWERS = [[false, false, false], [true, false, false], [true, false, false], [false, false, false], [false, true, false],
    [true, false, false], [true, false, false], [true, false, false], [true, false, false], [true, false, false],
    [false, false, false], [false, false, false], [true, false, false]];
  eq(js, ANSWERS, 'agent_told gives the answers its Python form gave for each tail and zone');
};
