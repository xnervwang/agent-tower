// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The list a supervisor is given each turn (shared/plugin/claude/steward.js, as the Codex plugin runs it with --key)
 * says, on the line of a conversation that asked for scheduled tasks still waiting for the user's approval, how many
 * wait, from the conversation host's task files (agent_states.approvals_waiting(), <AGENT_TOWER_HOST_HOME>/schedules/
 * tasks/): a task a model asked for at its first revision, a later revision that waits, and a model's command whose
 * files changed since its approval count; one approved at its revision, rejected, one the user made, or one that ran its
 * course does not. A conversation with such a task is active on the list though nothing else makes it so, and once the
 * task is approved its line says no more and the list is sent again. Ids and titles are made up.
 */
const cp = require('child_process');
const fs = require('fs');
const path = require('path');

const C = (n) => `44444444-0000-4000-8000-${String(n).padStart(12, '0')}`;
const SUP = 'codex:SupA01';

module.exports = async ({ eq, tmp, root }) => {
  const hooks = path.join(root, 'chat', 'codex-plugin', 'agent-work-plan', 'hooks');
  const now = Date.now(), HOUR = 3600e3;
  const write = (dir, rel, body) => {
    const f = path.join(dir, rel);
    fs.mkdirSync(path.dirname(f), { recursive: true });
    fs.writeFileSync(f, typeof body === 'string' ? body : JSON.stringify(body));
  };
  const envOf = (dir) => ({ ...process.env, HOME: path.join(dir, 'home'), CLAUDE_CONFIG_DIR: path.join(dir, 'config'),
    AGENT_WORK_PLAN_HOME: path.join(dir, 'shared'), AGENT_TOWER_SUPERVISORS: path.join(dir, 'sup'), AGENT_TOWER_HOST_HOME: path.join(dir, 'host'),
    AGENT_TOWER_CHAT_HOME: path.join(dir, 'chat'), CODEX_HOME: path.join(dir, 'codexhome'), CLAUDE_PLUGIN_DATA: path.join(dir, 'data'), PLUGIN_DATA: '',
    CLAUDE_CODE_SESSION_ID: '', AGENT_TOWER_OPENCODE_ID: '', AGENT_WORK_PLAN_PID_DOMAIN: 'linux:00000000000000000000000000000001:pid:[4026531836]' });
  const turn = (dir) => {
    const r = cp.spawnSync(process.execPath, [path.join(hooks, 'steward.js'), '--key', SUP, path.join(dir, 'codexdata')], { encoding: 'utf8', env: envOf(dir), timeout: 60000 });
    return r.status === 0 ? r.stdout : `exit ${r.status}: ${(r.stderr || r.stdout || '').slice(-600)}`;
  };
  const lineOf = (text, key) => String(text).split('\n').find((l) => l.startsWith('- "') && l.includes(`(${key}`)) || '';

  const dir = tmp('sup-approvals');
  const manages = ['codex:Ask01', 'codex:Two01', C(1), 'codex:Done01', 'codex:Quiet01'];
  write(dir, 'sup/stewards.json', { version: 5, stewards: { [SUP]: { manages, at: 1, title: 'A supervisor',
    names: Object.fromEntries(manages.map((k) => [k, `T ${k.slice(-6)}`])), since: Object.fromEntries(manages.map((k) => [k, now - 5 * HOUR])) } } });
  /* One of them is at work, so that the list has a line apart from those the tasks make active. */
  write(dir, 'shared/attention/w1-0000abcd.json', { format: 1, at: now, items: [{ sourceId: 'codex', sessionId: 'Done01', activity: 'working', lastActiveAt: now - 6 * HOUR }] });
  /* The host's task files: <id>.json and <id>.state.json. */
  const task = (id, engineKey, { revision = 1, approval, status = 'pending', kind = 'conversation', createdBy } = {}) => {
    write(dir, `host/schedules/tasks/${id}.json`, { format: 1, id, revision, name: `Task ${id.slice(-2)}`, kind,
      createdBy: createdBy || { kind: 'model', key: engineKey, title: 'Asker' }, approval: approval || { state: 'pending', revision, at: 0 } });
    write(dir, `host/schedules/tasks/${id}.state.json`, { format: 1, status, pausedReason: status === 'pending' ? 'approval-needed' : null });
  };
  task('a00000000001', 'codex:Ask01');
  task('a00000000002', 'codex:Two01');
  task('a00000000003', 'codex:Two01', { revision: 3, approval: { state: 'pending', revision: 3, at: 0 } });
  task('a00000000004', `claude:${C(1)}`, { kind: 'command', approval: { state: 'pending', revision: 1, at: 0, again: true, askedAt: now } });
  task('a00000000005', 'codex:Done01', { approval: { state: 'approved', revision: 1, at: now }, status: 'active' });
  /* A reject cancels the task (src/schedules/scheduler.js decide). */
  task('a00000000006', 'codex:Done01', { approval: { state: 'rejected', revision: 1, at: now }, status: 'cancelled' });
  task('a00000000007', 'codex:Quiet01', { createdBy: { kind: 'user' }, approval: { state: 'approved', revision: 1, at: now }, status: 'active' });
  task('a00000000008', 'codex:Quiet01', { status: 'done' });

  const first = turn(dir);
  const part = (n) => `${n} scheduled task${n === 1 ? '' : 's'} waiting for the user's approval`;
  eq([lineOf(first, 'codex:Ask01').includes(part(1)), lineOf(first, 'codex:Two01').includes(part(2)), lineOf(first, C(1)).includes(part(1))], [true, true, true],
    'the line of each conversation that asked for tasks still waiting for approval says how many: a first revision, a later one, a command whose files changed');
  eq([/scheduled task/.test(lineOf(first, 'codex:Done01')), lineOf(first, 'codex:Quiet01')], [false, ''],
    'an approved or a rejected task is not counted; a conversation whose tasks are the user\'s or ran their course is inactive and gets no line');

  /* Approved: the line says no more, and the list is sent again. */
  task('a00000000001', 'codex:Ask01', { approval: { state: 'approved', revision: 1, at: now }, status: 'active' });
  const second = turn(dir);
  eq([/Nothing has changed/.test(second), /scheduled task/.test(lineOf(second, 'codex:Ask01'))], [false, false],
    'once the task is approved its conversation\'s line no longer counts it, and the list is sent again');
};
