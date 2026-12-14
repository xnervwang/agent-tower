// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The fields of an engine's session row that the window's backend passes on (chat/src/host/backend.js normInfo) for
 * what reads them after it: a Claude Code row's `titleFrom`, from which the Claude Code source records who gave the
 * conversation its title (chat/src/host/claude-titles.js), so that a supervisor's steward-peek.py names it by the title
 * Claude Code gave it rather than the placeholder; and what a waiting row waits for, of every kind src/wait-reason.js
 * knows, with what a permission's call is about.
 */
const cp = require('child_process');
const fs = require('fs');
const path = require('path');

const ID = '7c000000-0000-4000-8000-0000000000a1';

module.exports = async ({ eq, note, tmp, root }) => {
  const { normInfo } = require(path.join(root, 'chat', 'src', 'host', 'backend.js'));
  const { createTitleRecords } = require(path.join(root, 'chat', 'src', 'host', 'title-record.js'));
  const { noteClaudeTitles } = require(path.join(root, 'chat', 'src', 'host', 'claude-titles.js'));
  const { reasonOf } = require(path.join(root, 'src', 'wait-reason.js'));
  const now = Date.now();

  /* A row as the Claude Code engine lists a conversation Claude Code has named (src/engines/claude/index.js). */
  const row = normInfo({ id: ID, title: 'Quarterly budget notes', titleFrom: 'ai', cwd: '/w', createdAt: now - 60000, lastActiveAt: now - 1000, status: 'idle' });
  eq(row && row.titleFrom, 'ai', 'a row keeps where its title came from');

  const plans = tmp('title-from-plans');
  const records = createTitleRecords({ dir: () => plans });
  const wrote = noteClaudeTitles(records, [row], { now });
  const rec = records.read(ID);
  eq([wrote, rec && rec.title, rec && rec.by], [1, 'Quarterly budget notes', 'extension'],
    'so the Claude Code source records the title Claude Code gave the conversation, set by its agent');

  const python = ['python3', 'python'].find((p) => cp.spawnSync(p, ['-c', 'import sys; assert sys.version_info >= (3, 7)']).status === 0);
  if (!python) note('no Python 3.7 or later here, so what a supervisor reads of the title was not checked');
  else {
    const hooks = path.join(tmp('title-from-hooks'), 'hooks');
    fs.mkdirSync(hooks, { recursive: true });
    for (const f of fs.readdirSync(path.join(root, 'shared', 'plugin', 'hooks'))) fs.copyFileSync(path.join(root, 'shared', 'plugin', 'hooks', f), path.join(hooks, f));
    for (const f of fs.readdirSync(path.join(root, 'shared', 'plugin', 'claude')).filter((x) => x.endsWith('.py'))) {
      fs.copyFileSync(path.join(root, 'shared', 'plugin', 'claude', f), path.join(hooks, f));
    }
    const plan = path.join(plans, `${ID}.json`);
    const r = cp.spawnSync(python, ['-B', '-c', 'import sys; sys.path.insert(0, sys.argv[1]); import peeking; print(peeking.title_line(sys.argv[2], {}, sys.argv[3]))', hooks, plan, ID],
      { encoding: 'utf8', env: { ...process.env, PYTHONDONTWRITEBYTECODE: '1' } });
    eq(/^title: "Quarterly budget notes", set automatically by its agent or extension at /.test(String(r.stdout).trim()), true,
      `a supervisor reading the conversation is told that title, set by its agent: ${String(r.stdout || r.stderr).trim().slice(0, 200)}`);
  }

  /* What a waiting row waits for. */
  const waits = (w, tool = '') => normInfo({ id: ID, title: 't', status: 'waiting', waitingFor: w, waitingTool: tool }).waitingFor;
  eq([waits({ kind: 'plan' }), waits({ kind: 'choice' }), waits({ kind: 'question' })].map((w) => w.kind), ['plan', 'choice', 'question'],
    'a row waiting on a plan review or a choice says so, as a question does');
  const p = waits({ kind: 'permission', tool: 'Bash', input: 'npm test' });
  eq([p, reasonOf(p)], [{ kind: 'permission', tool: 'Bash', input: 'npm test' }, { kind: 'permission', tool: 'Bash', input: 'npm test' }],
    'a permission keeps the tool and what its call is about');
  eq(waits({ kind: 'something new' }, 'Edit'), { kind: 'permission', tool: 'Edit' }, 'a kind src/wait-reason.js does not know is read as a permission');
};
