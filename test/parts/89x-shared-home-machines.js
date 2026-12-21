// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The work plan plugin's Python on a home folder that several machines share, as a home on NFS: this machine is played
 * by a pid domain set in AGENT_WORK_PLAN_PID_DOMAIN, and the records of another machine carry another domain. A pid of
 * another machine is never checked here, and what each reader does with such a record: Claude Code's session records
 * count as running (steward.py, peeking.py) or are not this machine's to message (steward-send-guard.py), a window entry
 * is open by its time alone, and a conversation host there is not one here. The pid domain and the file names agree
 * with Agent Tower's JavaScript, and a temporary file's name cannot be another machine's.
 */
const cp = require('child_process');
const fs = require('fs');
const path = require('path');

const S = (n) => `${String(n).repeat(8)}-0000-4000-8000-${String(n).repeat(12)}`;
/* This machine has a domain of its system's own form: off Linux only a domain of Linux's form names another machine for
   a Claude Code record (proc_alive.claude_record_elsewhere), so there one of Linux's form would be another machine's. */
const HERE = process.platform === 'linux' ? 'linux:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa:pid:[4026531836]' : `${process.platform}:checks-here`;
const THERE = 'linux:bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb:pid:[4026531836]';
/* A pid no process has here. */
const GONE = 2147483000;

module.exports = async ({ eq, note, tmp, root, claudeData }) => {
  const python = ['python3', 'python'].find((p) => cp.spawnSync(p, ['-c', 'import sys; assert sys.version_info >= (3, 7)']).status === 0);
  if (!python) { note('no Python 3.7 or later here: the shared home folder checks of the plugin\'s Python were not run'); return; }
  const shared = path.join(root, 'shared', 'plugin');
  const hooks = path.join(tmp('machines-plugin'), 'hooks');
  fs.mkdirSync(hooks, { recursive: true });
  for (const f of fs.readdirSync(path.join(shared, 'hooks'))) fs.copyFileSync(path.join(shared, 'hooks', f), path.join(hooks, f));
  for (const f of fs.readdirSync(path.join(shared, 'claude')).filter((x) => x.endsWith('.py'))) fs.copyFileSync(path.join(shared, 'claude', f), path.join(hooks, f));
  const config = tmp('machines-config'), home = tmp('machines-shared');
  const data = claudeData(config);
  const base = { ...process.env, PYTHONDONTWRITEBYTECODE: '1', CLAUDE_CONFIG_DIR: config, AGENT_WORK_PLAN_HOME: home, AGENT_TOWER_SUPERVISORS: data,
    CLAUDE_PLUGIN_DATA: data, CLAUDE_CODE_SESSION_ID: '' };
  const py = (body, { domain = HERE, input = '' } = {}) => {
    const env = { ...base };
    if (domain === null) delete env.AGENT_WORK_PLAN_PID_DOMAIN; else env.AGENT_WORK_PLAN_PID_DOMAIN = domain;
    const r = cp.spawnSync(python, ['-B', '-c', `import json, os, sys\nsys.path.insert(0, ${JSON.stringify(hooks)})\n${body}`], { encoding: 'utf8', env, input });
    try { return JSON.parse(r.stdout); } catch (_) { return { status: r.status, err: (r.stderr || r.stdout || '').slice(-900) }; }
  };

  /* The pid domain and the names made of it, as the JavaScript gives them. */
  const machine = require(path.join(root, 'src', 'engines', 'claude', 'machine.js'));
  const pythons = require(path.join(root, 'chat', 'src', 'claude-workplan', 'pythons.js'));
  eq(py('import proc_alive\nprint(json.dumps(proc_alive.pid_domain()))', { domain: null }), machine.pidDomain(),
    'Python gives this machine the pid domain src/engines/claude/machine.js gives it');
  const domains = [HERE, 'linux-host:build-7.example:pid:[4026532001]', 'darwin:macbook.local', 'linux:abc:', 'odd domain:/x'];
  eq(py(`import proc_alive\nprint(json.dumps([proc_alive.machine_name(d) for d in ${JSON.stringify(domains)}]))`), domains.map(pythons.nameOf),
    'and each domain the file name pythons.js gives it');
  /* Each system as a supported Python names it (sys.platform; on Android before 3.13 "linux" with
     sys.getandroidapilevel()), and the name Node gives it (process.platform). */
  const systems = [['linux', false, 'linux'], ['darwin', false, 'darwin'], ['win32', false, 'win32'], ['freebsd', false, 'freebsd'],
    ['freebsd14', false, 'freebsd'], ['openbsd7', false, 'openbsd'], ['sunos5', false, 'sunos'], ['aix', false, 'aix'], ['aix7', false, 'aix'],
    ['android', false, 'android'], ['linux', true, 'android'], ['cygwin', false, 'cygwin']];
  eq(py(`import proc_alive
real, out = sys.platform, []
for name, android in [${systems.map(([n, a]) => `(${JSON.stringify(n)}, ${a ? 'True' : 'False'})`).join(', ')}]:
    sys.platform = name
    if android:
        sys.getandroidapilevel = lambda: 24
    elif hasattr(sys, "getandroidapilevel"):
        del sys.getandroidapilevel
    out.append(proc_alive._platform())
sys.platform = real
print(json.dumps(out))`), systems.map((s) => s[2]),
    'and of each system the name Node gives it; Cygwin\'s, whose pids are not the Windows ones, stays its own');

  /* A temporary file's name: the pid and a random number, in the form the sweeps know. */
  const names = py(`import plan_common
seen = []
real = os.replace
def spy(a, b):
    seen.append(os.path.basename(a))
    real(a, b)
os.replace = spy
target = os.path.join(${JSON.stringify(tmp('machines-write'))}, "x.json")
plan_common.write_atomic(target, "1")
plan_common.write_atomic(target, "2")
print(json.dumps([seen, os.getpid()]))`);
  eq([Array.isArray(names[0]) && names[0].every((n) => new RegExp(`^x\\.json\\.${names[1]}\\.\\d+\\.tmp$`).test(n)), names[0] && names[0][0] !== names[0][1]], [true, true],
    'write_atomic names its temporary file by the pid and a random number, so that the same pid on another machine writes another file');

  /* Claude Code's session records, one per running claude process. */
  const sessions = path.join(config, 'sessions');
  fs.mkdirSync(sessions, { recursive: true });
  const rec = (pid, sid, more) => fs.writeFileSync(path.join(sessions, `${pid}.json`), JSON.stringify({ pid, sessionId: sid, cwd: '/w', ...more }));
  rec(GONE, S(1), { status: 'busy', pidDomain: THERE, name: 'away' });
  rec(GONE - 1, S(2), { status: 'busy', pidDomain: HERE });
  rec(GONE - 2, S(3), { status: 'busy' });
  rec(process.pid, S(4), { status: 'idle', pidDomain: HERE, name: 'local' });
  eq(py('import steward\nprint(json.dumps(steward.states(), sort_keys=True))'), { [S(1)]: 'working', [S(4)]: 'idle' },
    'steward.py counts another machine\'s record as running in the state it gives, and judges this machine\'s by the pid');
  eq(py(`import peeking\nprint(json.dumps([peeking.state_of(s) for s in ${JSON.stringify([S(1), S(2), S(3), S(4)])}]))`), ['working', 'not running', 'not running', 'idle'],
    'peeking.py reads the state of a conversation the same way');
  rec(process.pid + 1, S(5), { status: 'idle', pidDomain: THERE, name: 'local' });
  const guard = `import importlib.util
spec = importlib.util.spec_from_file_location("guard", os.path.join(${JSON.stringify(hooks)}, "steward-send-guard.py"))
guard = importlib.util.module_from_spec(spec)
spec.loader.exec_module(guard)
print(json.dumps(sorted(s[1] for s in guard.sessions())))`;
  eq(py(guard), [S(4)], 'the send guard lists only this machine\'s live sessions: SendMessage reaches none on another machine');

  /* The windows' entries. */
  const windows = path.join(data, 'windows');
  fs.mkdirSync(windows, { recursive: true });
  const now = Date.now();
  const entry = (n, e) => fs.writeFileSync(path.join(windows, `${n}.json`), JSON.stringify({ name: `w${n}`, sessions: [], ...e }));
  entry(1, { pid: GONE, domain: THERE, at: now });
  entry(2, { pid: GONE, domain: HERE, at: now });
  entry(3, { pid: GONE, domain: THERE, at: now - 10 * 60000 });
  entry(4, { pid: process.pid, at: now });
  eq(py(`import steward_table\nprint(json.dumps(sorted(w["name"] for w in steward_table.open_windows(${JSON.stringify(data)}))))`), ['w1', 'w4'],
    'a window entry of another machine is open while it is fresh, whatever its pid does here; this machine\'s also needs its process');

  /* The conversation host's record. */
  const owner = require(path.join(root, 'src', 'agent-host', 'owner.js'));
  const record = (domain) => owner.fileOf(home, domain);
  const host = (file, more) => {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify({ format: 1, by: 'host', pid: process.pid, start: '1', at: now, ...more }));
  };
  const runs = () => py(`import messaging\nprint(json.dumps(messaging.taker_runs(${JSON.stringify(home)})))`);
  host(record(THERE), { domain: THERE });
  const there = runs();
  host(record(HERE), { domain: THERE });
  const named = runs();
  host(record(HERE), { domain: HERE });
  const here = runs();
  host(record(HERE), {});
  eq([there, named, here, runs()], [false, false, true, true],
    'a conversation host of another machine, in its own record or in this one\'s, does not take this machine\'s requests; one of this machine, or one with no domain in this machine\'s record, as before');

  /* The record of a conversation's background work names the pid domain beside the pid. */
  const out = cp.spawnSync(python, ['-B', path.join(hooks, 'record-background.py'), data], { encoding: 'utf8',
    env: { ...base, AGENT_WORK_PLAN_PID_DOMAIN: THERE, CLAUDE_PID: '4321' },
    input: JSON.stringify({ session_id: S(6), hook_event_name: 'Stop', background_tasks: [{ id: 't1', type: 'shell', status: 'running' }] }) });
  let tasks = null;
  try { tasks = JSON.parse(fs.readFileSync(path.join(data, `${S(6)}.tasks`), 'utf8')); } catch (_) { tasks = null; }
  eq([out.status, tasks && tasks.pid, tasks && tasks.domain], [0, 4321, THERE], 'the background work record names the pid and its domain');
};
