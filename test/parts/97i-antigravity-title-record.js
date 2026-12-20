// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The record beside an Antigravity conversation's plan of who gave it its title (chat/src/host/title-record.js), kept up
 * to date from the Antigravity engine's list (chat/src/host/antigravity-titles.js), so that a supervisor's
 * steward-peek.py names the conversation by the title agy gave it, as steward.py and the Conversations view do, rather
 * than the placeholder a conversation started here is recorded with. agy names a conversation itself and Agent Tower
 * cannot rename one, so the first title agy lists in place of the placeholder, or for a conversation with no record, is
 * the extension's; a later change, which Agent Tower did not make and cannot place, is the user's once the record is
 * SETTLE_MS old; sub-agents and rows still showing the placeholder get none.
 */
const cp = require('child_process');
const fs = require('fs');
const path = require('path');

const NEW = 'a9000000-0000-4000-8000-0000000000b1';
const OLD = 'a9000000-0000-4000-8000-0000000000b2';
const KEPT = 'a9000000-0000-4000-8000-0000000000b3';

module.exports = async ({ eq, note, root, tmp }) => {
  const { createTitleRecords, PLACEHOLDER } = require(path.join(root, 'chat', 'src', 'host', 'title-record.js'));
  const { noteAntigravityTitles, SETTLE_MS } = require(path.join(root, 'chat', 'src', 'host', 'antigravity-titles.js'));
  const plans = tmp('antigravity-titles');
  let now = 1_000_000_000_000;
  const records = createTitleRecords({ dir: () => plans, now: () => now });
  records.noteCreated(NEW);
  const row = (id, title, more = {}) => ({ id, title, cwd: '/w', createdAt: now - 1000, lastActiveAt: now, ...more });

  eq([noteAntigravityTitles(records, [row(NEW, PLACEHOLDER)], { now }), records.read(NEW).title], [0, PLACEHOLDER], 'a row still showing the placeholder changes nothing');
  now += 5000;
  eq(noteAntigravityTitles(records, [row(NEW, 'Python Environment Variable Inspection')], { now }), 1, 'the title agy gives a new conversation is recorded');
  eq([records.read(NEW).title, records.read(NEW).by, records.read(NEW).at], ['Python Environment Variable Inspection', 'extension', now], 'as its agent\'s, at the time it was seen');
  eq(noteAntigravityTitles(records, [row(NEW, 'Python Environment Variable Inspection')], { now: now + 1 }), 0, 'the same title again writes nothing');
  eq(noteAntigravityTitles(records, [row(NEW, 'Another title')], { now: now + 1000 }), 0, 'a change within SETTLE_MS of the record is left until the list settles');
  now += SETTLE_MS + 1000;
  noteAntigravityTitles(records, [row(NEW, 'Another title')], { now });
  eq([records.read(NEW).title, records.read(NEW).by], ['Another title', 'user'], 'a later change, which Agent Tower did not make, is the user\'s');

  records.write(KEPT, { title: 'Set by the user', by: 'user', at: now });
  noteAntigravityTitles(records, [row(KEPT, 'Set by the user')], { now: now + SETTLE_MS * 2 });
  eq(records.read(KEPT).title, 'Set by the user', 'a record that matches stays');
  const n = noteAntigravityTitles(records, [row(OLD, 'Execute Python Hook Message Script'), row('a9000000-0000-4000-8000-0000000000b4', 'A subagent', { parentId: OLD }),
    row('a9000000-0000-4000-8000-0000000000b5', 'Background', { kind: 'background' })], { now });
  eq([n, records.read(OLD).by, records.read('a9000000-0000-4000-8000-0000000000b4'), records.read('a9000000-0000-4000-8000-0000000000b5')], [1, 'extension', null, null],
    'a conversation with no record gets one as its agent\'s; a sub-agent and a run that is not the user\'s get none');

  /* The Antigravity source does this each time it reads the list, as the Codex and Claude Code sources do theirs. */
  const source = fs.readFileSync(path.join(root, 'chat', 'src', 'host', 'engine-source.js'), 'utf8');
  eq(/agent\.engine === 'antigravity' && deps\.records\) \{ try \{ noteAntigravityTitles\(deps\.records, lastRows\);/.test(source), true,
    'engine-source.js records the Antigravity titles from each list it reads');
  eq(require(path.join(root, 'src', 'agent-host', 'install.js')).COPIED.includes('chat/src/host/antigravity-titles.js'), true,
    'and the conversation host carries the file, as it runs engine-source.js');

  const python = ['python3', 'python'].find((p) => cp.spawnSync(p, ['-c', 'import sys; assert sys.version_info >= (3, 7)']).status === 0);
  if (!python) { note('no Python 3.7 or later here, so what a supervisor reads of the title was not checked'); return; }
  const hooks = path.join(root, 'chat', 'antigravity-plugin', 'agent-work-plan', 'hooks');
  const peek = (id, names) => cp.spawnSync(python, ['-B', '-c', 'import json, sys; sys.path.insert(0, sys.argv[1]); import peeking; '
    + 'print(peeking.title_line(sys.argv[2], {"s": {"names": json.loads(sys.argv[4])}}, sys.argv[3]))', hooks, path.join(plans, `${id}.json`), `antigravity:${id}`, JSON.stringify(names)],
  { encoding: 'utf8', env: { ...process.env, PYTHONDONTWRITEBYTECODE: '1' } }).stdout.trim();
  eq(/^title: "Execute Python Hook Message Script", set automatically by its agent or extension at /.test(peek(OLD, { [`antigravity:${OLD}`]: 'Execute Python Hook Message Script' })), true,
    'steward-peek.py\'s line names the title agy gave the conversation, the one steward.py names from the supervisors\' table');
};
