// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Codex's plan_agent.agent_told(tail, zone) in its Python and Node forms, which test/py-js/compare.js cannot call: its
 * tail is plan_common's reader of a transcript's end, an object whose lines() gives the lines, and a case can only hand
 * a function JSON. Here each form gets a tail of its own kind over the same lines, newest first as plan_common's
 * lines() gives them, where a Python is at hand.
 */
const cp = require('child_process');
const path = require('path');

module.exports = async ({ eq, root, note }) => {
  const say = typeof note === 'function' ? note : () => {};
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

  const python = process.env.PYTHON || 'python3';
  const has = cp.spawnSync(python, ['--version'], { encoding: 'utf8' });
  if (has.error || has.status !== 0) { say(`no ${python} here: agent_told's Python and Node forms are not compared`); return; }
  const script = [
    'import json, sys',
    'sys.path.insert(0, sys.argv[1])',
    'import plan_agent',
    'class Tail:',
    '    def __init__(self, lines): self._lines = lines',
    '    def lines(self): return list(self._lines)',
    'given = json.load(sys.stdin)',
    'print(json.dumps([[plan_agent.agent_told(Tail(t), z) for z in given["zones"]] for t in given["tails"]]))',
  ].join('\n');
  const r = cp.spawnSync(python, ['-c', script, hooks], { input: JSON.stringify({ tails, zones }), encoding: 'utf8',
    env: { ...process.env, PYTHONDONTWRITEBYTECODE: '1' } });
  let py = null;
  try { py = JSON.parse(r.stdout); } catch (_) { py = r.stderr; }
  eq(py, js, 'agent_told gives the same answers in Python and Node for each tail and zone');
};
