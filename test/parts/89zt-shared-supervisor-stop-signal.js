// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What a supervisor is told when something it did not see stopped its conversations (shared/plugin/claude/steward.js,
 * in the copies node build/copies.js makes of it):
 *
 *   - the conversation host moved to a newer build and stopped what the earlier build ran (the host's state.json
 *     `stoppedEarlier`, src/agent-host/state.js): the list starts with one line naming the conversations of this
 *     supervisor it stopped and counting the others, once, on the first turn after it; not when that move came before
 *     the supervisor's previous turn, not on a supervisor's first turn, and not when it stopped none of its own;
 *   - the machine restarted after the supervisor's previous turn (agent_states.boot_at(), given here by
 *     AGENT_WORK_PLAN_BOOT_AT): one line saying so, once; not when the restart came before that turn, not on a first
 *     turn, and not while a host that started before that restart time still runs (the clock moved, not the machine);
 *   - a Claude Code supervisor that one of the two stopped gets one sentence as its session starts again (SessionStart),
 *     which records nothing; a conversation that supervises none gets nothing.
 *
 * The previous turn's time is the seen file's, which each check sets. Every time, version and id is made up. The last
 * check reads this machine's boot time once, as each system gives it to Node, and only checks that it is a time in the
 * past that stays put.
 */
const cp = require('child_process');
const fs = require('fs');
const path = require('path');

const C = (n) => `44444444-0000-4000-8000-${String(n).padStart(12, '0')}`;
const CC_SUP = '55555555-0000-4000-8000-000000000071';
const CX_SUP = 'codex:SupStop01';
const MIN = 60000;

module.exports = async ({ eq, tmp, root }) => {
  const { dirs, hostName } = require(path.join(root, 'src', 'agent-host', 'dirs.js'));
  const hooksOf = (agent) => path.join(root, 'chat', `${agent}-plugin`, 'agent-work-plan', 'hooks');
  const steward_table = require(path.join(hooksOf('claude'), 'steward_table.js'));
  const now = Date.now();

  const world = (name, files) => {
    const dir = tmp(name);
    for (const [rel, body] of Object.entries(files)) {
      const f = path.join(dir, rel);
      fs.mkdirSync(path.dirname(f), { recursive: true });
      fs.writeFileSync(f, typeof body === 'string' ? body : JSON.stringify(body));
    }
    return dir;
  };
  const envOf = (dir, more = {}) => ({ ...process.env, HOME: path.join(dir, 'home'), CLAUDE_CONFIG_DIR: path.join(dir, 'config'),
    AGENT_WORK_PLAN_HOME: path.join(dir, 'shared'), AGENT_TOWER_SUPERVISORS: path.join(dir, 'sup'), AGENT_TOWER_HOST_HOME: path.join(dir, 'host'),
    AGENT_TOWER_CHAT_HOME: path.join(dir, 'chat'), CODEX_HOME: path.join(dir, 'codexhome'), CLAUDE_PLUGIN_DATA: path.join(dir, 'data'), PLUGIN_DATA: '',
    CLAUDE_CODE_SESSION_ID: '', AGENT_TOWER_OPENCODE_ID: '', AGENT_WORK_PLAN_PID_DOMAIN: 'linux:00000000000000000000000000000001:pid:[4026531836]',
    AGENT_WORK_PLAN_BOOT_AT: String(now - 30 * 24 * 60 * MIN), ...more });
  const spawn = (dir, agent, args, env, input = '') => {
    const r = cp.spawnSync(process.execPath, [path.join(hooksOf(agent), 'steward.js'), ...args], { encoding: 'utf8', env: envOf(dir, env), input, timeout: 60000 });
    return r.status === 0 ? r.stdout : `exit ${r.status}: ${(r.stderr || r.stdout || '').slice(-900)}`;
  };
  /* The text a Claude Code supervisor's hook gives for `event` (its additionalContext), '' for none. */
  const hook = (dir, sid, event, env = {}) => {
    const got = spawn(dir, 'claude', [path.join(dir, 'data')], env, JSON.stringify({ session_id: sid, hook_event_name: event, ...(event === 'SessionStart' ? { source: 'resume' } : {}) }));
    if (!got.trim()) return '';
    try { return JSON.parse(got).hookSpecificOutput.additionalContext; } catch (_) { return got; }
  };
  const turn = (dir, sid, env) => hook(dir, sid, 'UserPromptSubmit', env);
  const started = (dir, sid, env) => hook(dir, sid, 'SessionStart', env);
  const keyTurn = (dir, key, env = {}) => spawn(dir, 'codex', ['--key', key, path.join(dir, 'codexdata')], env);
  const seenOf = (dir, sid) => steward_table.kept_path(path.join(dir, 'sup'), sid, '.steward-seen');
  /* The previous turn of supervisor `sid`, as its seen file says, at `at`. */
  const turnAt = (dir, sid, at) => { const f = seenOf(dir, sid); fs.utimesSync(f, new Date(at), new Date(at)); };
  const mtimeOf = (dir, sid) => fs.statSync(seenOf(dir, sid)).mtimeMs;
  /* The live host's state.json: run by this process, started at `startedAt`, with `stoppedEarlier` when given. */
  const host = (dir, { startedAt = now - 5 * MIN, stoppedEarlier = null } = {}) => {
    const inst = path.join(dirs(path.join(dir, 'host')).instances, 'live01');
    fs.mkdirSync(inst, { recursive: true });
    fs.writeFileSync(path.join(inst, 'state.json'), JSON.stringify({ format: 1, instanceId: 'live01', pid: process.pid, version: '9.8.1', protocol: 1,
      startedAt, at: now, conversations: {}, ...(stoppedEarlier ? { stoppedEarlier } : {}) }));
  };
  const table = (sup, manages) => ({ version: 5, stewards: { [sup]: { manages, at: 1, title: 'Night supervisor',
    names: Object.fromEntries(manages.map((k, i) => [k, `Job ${i + 1}`])) } } });
  const stop = (at, keys) => ({ at, from: { build: 'aaaa1111', version: '9.7.4' }, to: { build: 'bbbb2222', version: '9.8.1' }, keys });
  const STOP_LINE = /^Agent Tower moved to a newer build \(9\.7\.4 to 9\.8\.1\) at \d{4}-\d\d-\d\d \d\d:\d\d UTC/;
  const RESTART_LINE = /^This machine restarted at \d{4}-\d\d-\d\d \d\d:\d\d UTC/;
  const firstLine = (text) => String(text).split('\n')[0];
  const utc = (ms) => `${new Date(ms).toISOString().slice(0, 16).replace('T', ' ')} UTC`;

  /* ── The host moved to a newer build after the previous turn ── */
  {
    const dir = world('stop-signal-claude', { 'sup/stewards.json': table(CC_SUP, [C(1), C(2), 'codex:Port01']) });
    host(dir);
    const first = turn(dir, CC_SUP);
    turnAt(dir, CC_SUP, now - 30 * MIN);
    const at = now - 10 * MIN;
    host(dir, { stoppedEarlier: stop(at, [`claude:${C(1)}`, 'codex:Port01', `claude:${CC_SUP}`, `claude:${C(9)}`, 'opencode:ses_Other0001']) });
    const opened = started(dir, CC_SUP);
    const mtime = mtimeOf(dir, CC_SUP);
    const told = turn(dir, CC_SUP);
    const again = turn(dir, CC_SUP);
    /* Within a second: a file system may keep the time it was given in units that round it (APFS, NTFS). */
    eq([STOP_LINE.test(firstLine(first)), Math.abs(mtime - (now - 30 * MIN)) < 1000], [false, true], 'a supervisor\'s first turn says nothing of a move; the session start records nothing');
    eq(STOP_LINE.test(firstLine(told)), true, `the turn after the move starts with the line that says so: ${firstLine(told)}`);
    eq([firstLine(told).includes(utc(at)), /"Job 1", "Job 3" and 2 conversations not on your list/.test(firstLine(told)),
      /This conversation was stopped too\./.test(firstLine(told)), /"Job 2"/.test(firstLine(told))], [true, true, true, false],
    'it gives the time, names the conversations of the list it stopped, counts the others, and says this conversation was stopped too');
    eq(/You are the supervisor of 3 conversations/.test(told), true, 'the list follows it');
    eq(/Agent Tower moved to a newer build/.test(again), false, 'the next turn does not say it again');
    eq([/^Agent Tower opened this conversation again after it moved to a newer build \(9\.7\.4 to 9\.8\.1\) at /.test(opened), opened.includes(utc(at))], [true, true],
      `a Claude Code supervisor that move stopped is told as its session starts again: ${opened}`);
    eq(started(dir, CC_SUP), '', 'and not once a turn has seen the move');
  }
  {
    const dir = world('stop-signal-before', { 'sup/stewards.json': table(CC_SUP, [C(1)]) });
    host(dir);
    turn(dir, CC_SUP);
    turnAt(dir, CC_SUP, now - 30 * MIN);
    host(dir, { stoppedEarlier: stop(now - 60 * MIN, [`claude:${C(1)}`, `claude:${CC_SUP}`]) });
    eq([/Agent Tower moved/.test(turn(dir, CC_SUP)), started(dir, CC_SUP)], [false, ''], 'a move before the previous turn is not told');
  }
  {
    const dir = world('stop-signal-none-of-its', { 'sup/stewards.json': table(CC_SUP, [C(1)]) });
    host(dir);
    turn(dir, CC_SUP);
    turnAt(dir, CC_SUP, now - 30 * MIN);
    host(dir, { stoppedEarlier: stop(now - 10 * MIN, [`claude:${C(8)}`]) });
    eq(/Agent Tower moved/.test(turn(dir, CC_SUP)), false, 'nor one that stopped none of its conversations and not itself');
  }
  {
    const dir = world('stop-signal-plain', { 'sup/stewards.json': table(CC_SUP, [C(1)]) });
    host(dir);
    turn(dir, CC_SUP);
    turnAt(dir, CC_SUP, now - 30 * MIN);
    host(dir, { stoppedEarlier: stop(now - 10 * MIN, [`claude:${C(1)}`, `claude:${CC_SUP}`]) });
    eq(started(dir, C(1)), '', 'a conversation that supervises none gets nothing as its session starts');
  }
  {
    const dir = world('stop-signal-codex', { 'sup/stewards.json': table(CX_SUP, [C(1), 'opencode:ses_Mine00001']) });
    host(dir);
    keyTurn(dir, CX_SUP);
    turnAt(dir, CX_SUP, now - 30 * MIN);
    host(dir, { stoppedEarlier: stop(now - 10 * MIN, ['opencode:ses_Mine00001', 'codex:SupStop01']) });
    const told = keyTurn(dir, CX_SUP);
    eq([STOP_LINE.test(firstLine(told)), /: "Job 2"\. This conversation was stopped too\./.test(firstLine(told))], [true, true],
      `a Codex supervisor's list starts with the same line, which says that it was stopped too: ${firstLine(told)}`);
    eq(/Agent Tower moved/.test(keyTurn(dir, CX_SUP)), false, 'once');
  }

  /* ── The machine restarted after the previous turn ── */
  {
    const dir = world('restart-signal', { 'sup/stewards.json': table(CC_SUP, [C(1)]) });
    const boot = now - 10 * MIN;
    host(dir, { startedAt: now - 8 * MIN });
    const first = turn(dir, CC_SUP, { AGENT_WORK_PLAN_BOOT_AT: String(boot) });
    turnAt(dir, CC_SUP, now - 30 * MIN);
    const opened = started(dir, CC_SUP, { AGENT_WORK_PLAN_BOOT_AT: String(boot) });
    const told = turn(dir, CC_SUP, { AGENT_WORK_PLAN_BOOT_AT: String(boot) });
    const again = turn(dir, CC_SUP, { AGENT_WORK_PLAN_BOOT_AT: String(boot) });
    eq(RESTART_LINE.test(firstLine(first)), false, 'a supervisor\'s first turn says nothing of a restart');
    eq([RESTART_LINE.test(firstLine(told)), firstLine(told).includes(utc(boot)), /this one too/.test(firstLine(told))], [true, true, true],
      `the turn after a restart starts with the line that says so, this conversation included: ${firstLine(told)}`);
    eq(RESTART_LINE.test(firstLine(again)), false, 'the next turn does not say it again');
    eq([/^This conversation opened again after this machine restarted at /.test(opened), opened.includes(utc(boot))], [true, true],
      `a Claude Code supervisor is told as its session starts after the restart: ${opened}`);
  }
  {
    const dir = world('restart-before', { 'sup/stewards.json': table(CC_SUP, [C(1)]) });
    host(dir, { startedAt: now - 50 * MIN });
    turn(dir, CC_SUP, { AGENT_WORK_PLAN_BOOT_AT: String(now - 60 * MIN) });
    turnAt(dir, CC_SUP, now - 30 * MIN);
    eq([RESTART_LINE.test(firstLine(turn(dir, CC_SUP, { AGENT_WORK_PLAN_BOOT_AT: String(now - 60 * MIN) }))), started(dir, CC_SUP, { AGENT_WORK_PLAN_BOOT_AT: String(now - 60 * MIN) })],
      [false, ''], 'a restart before the previous turn is not told');
  }
  {
    const dir = world('restart-clock', { 'sup/stewards.json': table(CC_SUP, [C(1)]) });
    host(dir, { startedAt: now - 3 * 60 * MIN });
    turn(dir, CC_SUP);
    turnAt(dir, CC_SUP, now - 30 * MIN);
    eq(RESTART_LINE.test(firstLine(turn(dir, CC_SUP, { AGENT_WORK_PLAN_BOOT_AT: String(now - 10 * MIN) }))), false,
      'nor a boot time later than the start of a host that still runs: the clock moved, not the machine');
  }
  {
    const dir = world('restart-never', { 'sup/stewards.json': table(CC_SUP, [C(1)]) });
    host(dir, { startedAt: now - 2 * MIN });
    eq([RESTART_LINE.test(firstLine(turn(dir, CC_SUP, { AGENT_WORK_PLAN_BOOT_AT: String(now - 5 * MIN) }))), started(dir, CC_SUP, { AGENT_WORK_PLAN_BOOT_AT: String(now - 5 * MIN) })],
      [false, ''], 'a supervisor that never had a turn is not told of a restart, whenever the host started');
  }

  /* ── The hook is there, and the machine's boot time reads ── */
  {
    const hooks = JSON.parse(fs.readFileSync(path.join(hooksOf('claude'), 'hooks.json'), 'utf8')).hooks.SessionStart;
    const group = hooks.find((g) => g.matcher === 'startup|resume') || { hooks: [] };
    eq(group.hooks.some((h) => /hooks\/steward\.js" "\$\{CLAUDE_PLUGIN_DATA\}"$/.test(h.command)), true, 'Claude Code runs steward.js as a session starts or resumes');
    const r = cp.spawnSync(process.execPath, ['-e', `const a = require(${JSON.stringify(path.join(hooksOf('claude'), 'agent_states.js'))});
const x = a.boot_at(); const y = a.boot_at(); process.stdout.write(JSON.stringify([x, y, Date.now()]));`],
    { encoding: 'utf8', env: { ...process.env, AGENT_WORK_PLAN_BOOT_AT: '' }, timeout: 30000 });
    let got = null;
    try { got = JSON.parse(r.stdout); } catch (_) { got = null; }
    const [x, y, t] = got || [0, 0, 0];
    eq([Number.isFinite(x) && x > 0 && x < t, Math.abs(x - y) <= 2000], [true, true],
      `this machine's boot time is a time in the past that stays put (${got ? `${new Date(x).toISOString()}, ${Math.round((t - x) / 60000)} min ago` : (r.stderr || '').slice(-300)})`);
  }
};
