// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Codex goal achieved, as the engine keeps it for the page (src/engines/codex/goals.js achievedGoal(), which the
 * page's replay ends with to label the turn that achieved it): kept while the goal is cleared, as Codex's panel keeps
 * "Goal achieved in <time>" once it has cleared the goal it heard was complete, and forgotten once a goal that is not
 * complete is known, a new one set or the one set paused or resumed, as Codex's panel drops the label once it hears of
 * such a goal. Against the stand-in app-server with test/fake-codex/goals.js answering for goals.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, bad, tmp, root, wait }) => {
  const dir = path.join(root, 'src', 'engines', 'codex');
  const { createEngine } = require(path.join(dir, 'index.js'));
  const fake = path.join(root, 'test', 'fake-codex-app-server.js');
  const extra = path.join(root, 'test', 'fake-codex', 'goals.js');
  const until = async (f, ms = 5000) => { const end = Date.now() + ms; while (!f() && Date.now() < end) await wait(10); return f(); };
  const goalsFile = path.join(tmp('cx101goal2-goals'), 'goals.json');
  fs.writeFileSync(goalsFile, '{}');
  const engine = createEngine({ channels: () => [{ name: 'Test', program: process.execPath, args: [fake], env: { FAKE_CODEX_EXTRA: extra, FAKE_CODEX_GOALS: goalsFile } }],
    env: process.env, pendingCheckMs: 600000 });
  const achieveOne = async (conv, evs, objective) => {
    const mark = evs.length;
    await engine.setGoal(conv.id, { objective, status: 'active' });
    await conv.send('goal chain 0');
    await until(() => evs.slice(mark).some((e) => e.type === 'goal' && e.achieved) && evs.slice(mark).some((e) => e.type === 'goal' && e.goal === null));
    return evs.slice(mark).find((e) => e.type === 'goal' && e.achieved);
  };
  try {
    const conv = await engine.createSession('/w');
    const evs = [];
    conv.on((ev) => evs.push(ev));

    /* ── achieved, then cleared ── */
    const first = await achieveOne(conv, evs, 'Keep the import tests green');
    eq([!!first, conv.goal(), conv.achievedGoal() && conv.achievedGoal().objective], [true, null, 'Keep the import tests green'],
      'a goal the model marks complete is cleared, and the conversation keeps what was achieved for the turn it labels');

    /* ── a new goal set forgets it ── */
    await engine.setGoal(conv.id, { objective: 'Tidy the categories', status: 'active' });
    eq([conv.goal() && conv.goal().status, conv.achievedGoal()], ['active', null],
      'once a new goal is set, the goal achieved before is forgotten, as Codex\'s panel drops its Goal achieved line');
    await conv.clearGoal();
    eq(conv.achievedGoal(), null, 'clearing the new goal does not bring the old achievement back');

    /* ── achieved again, then a goal set paused forgets it too ── */
    const second = await achieveOne(conv, evs, 'Keep the docs current');
    eq(conv.achievedGoal() && conv.achievedGoal().objective, second && second.achieved.objective,
      'the goal achieved last is kept again once it is achieved');
    await engine.setGoal(conv.id, { objective: 'Shorten the readme', status: 'paused' });
    eq(conv.achievedGoal(), null, 'a goal set paused is a goal that is not complete: the one achieved before is forgotten');
    await conv.clearGoal();
    conv.dispose();
  } catch (e) {
    bad(`the achieved goal checks failed: ${(e && e.stack) || e}`);
  } finally {
    await engine.dispose();
  }
};
