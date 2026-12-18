// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The step corpus-closed-carry of test/vscode/chat/run.js, after lib/corpus-switch.js: what Agent Plus's session list had
 * under Recently closed before the switch is under Recently closed in Agent Tower's list after it, in the same window.
 *
 * Passes when, in window S-A after the old extensions were uninstalled and the window reloaded:
 *   - Agent Tower's session list draws a Recently closed section (data-key "closed");
 *   - each conversation Agent Plus listed there before Agent Tower was installed is a row of it; and
 *   - the group Agent Plus's store took is a group of Agent Tower's list (the two keep groups, pins and colours in the
 *     same shared file).
 * The list is judged once it has every one of those conversations, or once each agent they are of has listed its rows
 * there (some rows of it, and no line over the list saying it did not list its conversations in time) and some are
 * still missing; an agent that did not answer in time is read again RELIST_MS later (src/session-list.js), and the wait
 * leaves room for that reading. What was compared is written to <out>/corpus-closed-carry.json, with the list's lines. Run with `step` 'corpus-switch-shells' after that
 * path of lib/corpus-switch.js, its checks are named after that step, its file is <out>/corpus-switch-shells-carry.json
 * and it takes no picture (the step takes its own).
 */
const fs = require('fs');
const path = require('path');

const TOWER = 'xnervwang.agent-tower';
const { RELIST_MS, PAGE_MS } = require(path.join(__dirname, '..', '..', '..', '..', 'src', 'session-list.js'));
/* Room for an agent's list that did not answer in time to be read again and answer. */
const WAIT_MS = RELIST_MS + PAGE_MS + 15000;
const IN_TIME = /did not list its conversations in time/;

/* t: run.js's corpus steps' fields, with `switched` from lib/corpus-switch.js. */
async function run(t) {
  const { until, switched } = t;
  const STEP = t.step || 'corpus-closed-carry';
  const check = (ok, what, detail) => t.check(ok, String(what).replace(/^corpus-closed-carry:/, `${STEP}:`), detail);
  if (!t.corpus) { t.note('corpus-closed-carry: no corpus given (--corpus or AGENT_TOWER_TEST_CORPUS); not run'); return; }
  if (!switched || !switched.a) { check(false, 'corpus-closed-carry: corpus-switch left its windows open', 'corpus-switch gave none'); return; }
  const { a, old, listOf } = switched;
  const had = (old.agentPlusClosed || []).map((k) => k[1]);
  await a.call('await vscode.commands.executeCommand("workbench.view.extension.agentTowerSessions"); return true;').catch(() => {});
  const agents = [...new Set((old.agentPlusClosed || []).map((k) => k[0]))];
  const all = (l) => had.every((id) => (l.sections.closed || []).some((k) => k[1] === id));
  const listedAll = (l) => !(l.warnings || []).some((w) => IN_TIME.test(w)) && agents.every((src) => Object.values(l.sections).some((rows) => rows.some((k) => k[0] === src)));
  const list = await until(async () => { const l = await listOf(a.page, TOWER); return l && (all(l) || listedAll(l)) ? l : null; }, WAIT_MS)
    || await listOf(a.page, TOWER);
  const closed = ((list && list.sections.closed) || []).map((k) => k[1]);
  const missing = had.filter((id) => !closed.includes(id));
  const groupKey = list ? Object.keys(list.sections).find((k) => k.startsWith('group:')) : null;
  const group = old.group && old.group.name;
  const towerGroups = ((list && list.labels) || []).filter(([k]) => k.startsWith('group:')).map(([, label]) => label);
  fs.writeFileSync(path.join(t.out, t.step ? `${STEP}-carry.json` : 'corpus-closed-carry.json'), JSON.stringify({ agentPlusClosed: old.agentPlusClosed, towerClosed: closed, missing,
    warnings: list && list.warnings, labels: list && list.labels, group: groupKey ? list.sections[groupKey] : null, agentPlusGroup: group, towerGroups }, null, 2));
  check(!!list && Object.prototype.hasOwnProperty.call(list.sections, 'closed'), 'corpus-closed-carry: Agent Tower\'s session list draws a Recently closed section after the switch', list && list.labels);
  check(had.length > 0 && !missing.length, 'corpus-closed-carry: every conversation Agent Plus had under Recently closed is under Recently closed in Agent Tower\'s list',
    { had, towerClosed: closed, missing, warnings: list && list.warnings });
  check(!!group && towerGroups.includes(group), 'corpus-closed-carry: the group Agent Plus\'s store took is a group of Agent Tower\'s list', { group, towerGroups });
  if (!t.step) await t.shot('corpus-closed-carry-01', { on: a.page, part: '#workbench\\.parts\\.sidebar', features: ['corpus-closed-carry'],
    expect: 'Agent Tower\'s conversation list in window S-A after the switch, with a Recently closed section at the top holding the conversations closed in the official panels before the switch. Not: no Recently closed section, an empty one.' });
}

module.exports = { run };
