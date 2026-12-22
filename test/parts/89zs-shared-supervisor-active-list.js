// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The list a supervisor is given each turn (shared/plugin/claude/steward.py and steward.js, as the Codex plugin runs
 * them with --key): only its active conversations get a line, in the list's order, and the others are counted in one
 * sentence. Active as Agent Tower's src/supervisors/service.js has it, from what the plugin sees: a Claude Code
 * conversation whose running process last changed state in the last hour, or whose plan asks the user a question;
 * another agent's that a window's attention file shows, says is at work, or gives a last activity in the last hour; any
 * conversation put on the list in the last hour. A Claude Code conversation idle in its process for hours, one with no
 * process, and another agent's last active hours ago are not. Past 30 active ones the rest are counted in that sentence
 * too. Both forms give the same text.
 */
const cp = require('child_process');
const fs = require('fs');
const path = require('path');

const C = (n) => `44444444-0000-4000-8000-${String(n).padStart(12, '0')}`;
const SUP = 'codex:SupA01';
const ELSEWHERE = 'linux:ffffffffffffffffffffffffffffffff:pid:[1]';

module.exports = async ({ eq, note, tmp, root }) => {
  const python = ['python3', 'python'].find((p) => cp.spawnSync(p, ['-c', 'import sys; assert sys.version_info >= (3, 7)']).status === 0);
  const hooks = path.join(root, 'chat', 'codex-plugin', 'agent-work-plan', 'hooks');
  const now = Date.now(), MIN = 60000, HOUR = 60 * MIN;

  /* A root folder with `files` written in it, and the text each form prints for the supervisor. */
  const run = (name, files) => {
    const dir = tmp(name);
    for (const [rel, body] of Object.entries(files)) {
      const f = path.join(dir, rel);
      fs.mkdirSync(path.dirname(f), { recursive: true });
      fs.writeFileSync(f, typeof body === 'string' ? body : JSON.stringify(body));
    }
    const env = { ...process.env, PYTHONDONTWRITEBYTECODE: '1', HOME: path.join(dir, 'home'), CLAUDE_CONFIG_DIR: path.join(dir, 'config'),
      AGENT_WORK_PLAN_HOME: path.join(dir, 'shared'), AGENT_TOWER_SUPERVISORS: path.join(dir, 'sup'), AGENT_TOWER_HOST_HOME: path.join(dir, 'host'),
      AGENT_TOWER_CHAT_HOME: path.join(dir, 'chat'), CODEX_HOME: path.join(dir, 'codexhome'), CLAUDE_PLUGIN_DATA: path.join(dir, 'data'), PLUGIN_DATA: '',
      CLAUDE_CODE_SESSION_ID: '', AGENT_TOWER_OPENCODE_ID: '', AGENT_WORK_PLAN_PID_DOMAIN: 'linux:00000000000000000000000000000001:pid:[4026531836]' };
    const args = ['--key', SUP, '--list', path.join(dir, 'codexdata')];
    const out = (r) => (r.status === 0 ? r.stdout : `exit ${r.status}: ${(r.stderr || '').slice(-600)}`);
    return {
      py: python ? out(cp.spawnSync(python, ['-B', path.join(hooks, 'steward.py'), ...args], { encoding: 'utf8', env, timeout: 60000 })) : null,
      js: out(cp.spawnSync(process.execPath, [path.join(hooks, 'steward.js'), ...args], { encoding: 'utf8', env, timeout: 60000 })),
    };
  };
  const table = (manages, since) => ({ version: 5, stewards: { [SUP]: { manages, at: 1, title: 'Codex supervisor',
    names: Object.fromEntries(manages.map((k) => [k, `T ${k.slice(-6)}`])), since } } });
  /* The keys in the lines of the list, in their order. */
  const keysOf = (text) => [...String(text).matchAll(/^- "[^"]*" \(([^,)]+)/gm)].map((m) => m[1]);
  const countOf = (text) => (String(text).split('\n').find((l) => /not listed\.$/.test(l)) || '');

  /* ── Which are active ── */
  {
    const manages = [C(1), C(2), C(3), C(4), 'codex:Recent01', 'codex:Shown01', 'codex:Old01', 'codex:Joined01', 'opencode:ses_Idle01', 'codex:Busy01'];
    const since = Object.fromEntries(manages.map((k) => [k, now - 5 * HOUR]));
    since['codex:Joined01'] = now - 10 * MIN;
    const got = run('active-list', {
      'sup/stewards.json': table(manages, since),
      'config/sessions/201.json': { pid: 201, sessionId: C(1), status: 'idle', statusUpdatedAt: now - 20 * MIN, pidDomain: ELSEWHERE },
      'config/sessions/202.json': { pid: 202, sessionId: C(2), status: 'idle', statusUpdatedAt: now - 3 * HOUR, pidDomain: ELSEWHERE },
      [`config/plugins/data/agent-work-plan-agent-tower/${C(3)}.json`]: { nodes: [{ title: 'Pick one', state: 'waiting', waitingOn: 'user' }] },
      'shared/attention/w1-0000abcd.json': { format: 1, at: now, items: [
        { sourceId: 'codex', sessionId: 'Recent01', activity: 'stopped', lastActiveAt: now - 30 * MIN },
        { sourceId: 'codex', sessionId: 'Shown01', activity: 'stopped', here: true, lastActiveAt: now - 5 * HOUR },
        { sourceId: 'codex', sessionId: 'Old01', activity: 'stopped', lastActiveAt: now - 4 * HOUR },
        { sourceId: 'codex', sessionId: 'Busy01', activity: 'working', lastActiveAt: now - 6 * HOUR }] },
    });
    const want = [C(1), C(3), 'codex:Recent01', 'codex:Shown01', 'codex:Joined01', 'codex:Busy01'];
    for (const [form, text] of [['Python', got.py], ['Node', got.js]]) {
      if (text === null) { note('no Python 3.7 or later here: the Python form of the active list was not run'); continue; }
      eq([keysOf(text), countOf(text)], [want, '4 other conversations on your list are inactive (not open, with nothing running, no question for '
        + 'the user and no activity in the last hour) and are not listed.'],
      `${form}: a line for each active conversation in the list's order, and one sentence counting the inactive ones`);
      eq(/You are the supervisor of 10 conversations /.test(text), true, `${form}: the first sentence counts the whole list`);
    }
    if (got.py !== null) eq(got.js, got.py, 'both forms give the same text');
  }

  /* ── Past 30 active ── */
  {
    const many = Array.from({ length: 33 }, (_, i) => `codex:Many${String(i).padStart(2, '0')}`);
    const gone = ['codex:Gone00', 'codex:Gone01'];
    const since = Object.fromEntries(many.map((k) => [k, now - 5 * MIN]).concat(gone.map((k) => [k, now - 5 * HOUR])));
    const got = run('active-list-many', { 'sup/stewards.json': table(many.concat(gone), since) });
    for (const [form, text] of [['Python', got.py], ['Node', got.js]]) {
      if (text === null) continue;
      eq([keysOf(text), countOf(text)], [many.slice(0, 30), '3 more active conversations and 2 inactive ones (not open, with nothing running, no question '
        + 'for the user and no activity in the last hour) on your list are not listed.'],
      `${form}: past 30 active ones the list stops, and the sentence counts the active ones it left out with the inactive ones`);
    }
    if (got.py !== null) eq(got.js, got.py, 'both forms give the same text past 30 too');
  }
};
