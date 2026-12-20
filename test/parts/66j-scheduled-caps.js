// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What the windows' part of the scheduled tasks takes from each engine's description (src/engines/registry.js): the
 * form (src/scheduled-tasks/form.js) and the window's reading of whether a task wants the system's entry
 * (src/scheduled-tasks/window.js entryNeeded). One case for each rule:
 *   - a task of a Claude Code, Codex or OpenCode conversation runs while VS Code is closed as the form's box says, and
 *     the box is on and free to change;
 *   - an active, approved task of this machine set to run while VS Code is closed wants the entry; one set not to does
 *     not.
 */
const path = require('path');

module.exports = async ({ eq, root }) => {
  const F = require(path.join(root, 'src', 'scheduled-tasks', 'form.js'));
  const W = require(path.join(root, 'src', 'scheduled-tasks', 'window.js'));
  const LA = 'America/Los_Angeles';
  const NOW = Date.UTC(2026, 11, 19, 20, 0);
  const SOURCES = { claude: 'claude-code', codex: 'codex', opencode: 'opencode', antigravity: 'antigravity' };
  const choiceOf = (engine) => ({ key: `${SOURCES[engine]}\n${engine}-1`, sourceId: SOURCES[engine], sessionId: `${engine}-1`, engine, title: `${engine} work`, cwd: '/w/budget' });
  const d = (target, extra) => ({ name: 'Morning triage', target, prompt: 'Look at the new tickets.', preset: 'weekdays', minute: '0', time: '09:03', weekday: '1',
    at: '2026-12-21T09:03', cron: '0 9 * * *', minutes: '30', tz: LA, catchUp: true, whenClosed: true, ...extra });
  /* The whenClosed box of a form's HTML. */
  const boxOf = (html) => { const m = /<input type="checkbox" name="whenClosed"[^>]*>/.exec(html); return m ? m[0] : ''; };
  const formFor = (engine) => {
    const c = choiceOf(engine);
    return F.formHtml({ title: 'New Scheduled Task', editing: false, start: F.startOf(null, { readerZone: LA, front: c.key, now: NOW }), choices: [c], missing: null, zones: [], preview: null, error: '' });
  };

  /* ── The form ── */
  for (const engine of ['claude', 'codex', 'opencode']) {
    const c = choiceOf(engine);
    eq([F.taskOf(d(c.key), c).whenClosed, F.taskOf(d(c.key, { whenClosed: false }), c).whenClosed], [true, false], `${engine}: the task runs while VS Code is closed as the form's box says`);
    const box = boxOf(formFor(engine));
    eq([/ checked/.test(box), / disabled/.test(box)], [true, false], `${engine}: the box is on and free to change`);
  }

  /* ── Whether a task wants the entry ── */
  const item = (engine, over = {}) => ({ task: Object.assign({ id: 'aaaaaaaaaaa1', revision: 2, target: { kind: 'conversation', engine, key: `${engine}:x`, sessionId: 'x' }, whenClosed: true,
    approval: { state: 'approved', revision: 2 } }, over), state: { status: 'active' }, readOnly: null });
  const listOf = (...items) => ({ on: true, tasks: items });
  eq(['claude', 'codex', 'opencode'].map((e) => [W.entryNeeded(listOf(item(e))), W.entryNeeded(listOf(item(e, { whenClosed: false })))]),
    [[true, false], [true, false], [true, false]], 'an active, approved task set to run while VS Code is closed wants the entry; one set not to does not');
};
