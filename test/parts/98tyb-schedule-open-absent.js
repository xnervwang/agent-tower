// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A scheduled task's conversation that is gone while the session table cannot tell so: its run opens it
 * (src/agent-host/schedule-dispatch.js), and the opening's error says whether the agent has no conversation of that id
 * (`absent`, src/engines/contract.js). Each engine's own judgment first: Claude Code's absent() by its transcripts
 * (none while its projects folder cannot be read), Antigravity's by its data folder (none while that cannot be read),
 * Codex's by its app-server's answer to resuming the thread (none while another channel keeps its conversations in
 * another CODEX_HOME). Then, in a conversation host started in this process with the repository's stand-in programs
 * and the session table unable to tell: a task that sends a prompt to such a conversation of Claude Code, Codex or
 * OpenCode is paused at once for its conversation gone, and a task that runs a command and wakes one keeps running with
 * its result given up; with two Codex homes the failure is counted as before.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, tmp, root, wait, bad }) => {
  const H = (f) => require(path.join(root, 'src', 'agent-host', f));
  const { dirs } = H('dirs.js');
  const { createHost } = H('host.js');
  const { createRunners } = H('runners.js');
  const { createContexts } = H('context.js');
  const remote = H('remote.js');
  const schedules = H('schedules.js');
  const { createBackend } = require(path.join(root, 'src', 'engines', 'index.js'));
  const { writeJson: putJson } = require(path.join(root, 'src', 'schedules', 'store.js'));
  const writeJson = (file, v) => { fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 }); putJson(file, v); };
  const until = async (f, ms = 30000, step = 50) => { const end = Date.now() + ms; for (;;) { let v; try { v = await f(); } catch (_) { v = null; } if (v) return v; if (Date.now() > end) return v; await wait(step); } };

  /* Ids no agent has. */
  const CL_GONE = 'c1a0d000-0000-4000-8000-0000000b00ff';
  const CX_GONE = '019b0000-0000-7000-8000-0000000b00ff';
  const OC_GONE = 'ses_0000000000000000000000b0ff';
  const AG_GONE = 'a9a0d000-0000-4000-8000-0000000b00ff';

  /* ── Each engine's own judgment ── */
  {
    const claude = require(path.join(root, 'src', 'engines', 'claude', 'index.js'));
    const home = tmp('absent-claude-home');
    const e = claude.createEngine({ channels: () => [{ name: 'Stand-in', program: process.execPath, args: [], env: { CLAUDE_CONFIG_DIR: home } }], storageDir: tmp('absent-claude-store'), claudeSettings: () => ({}) });
    const gone = async (x) => (typeof e.absent === 'function' ? e.absent(x) : 'none');
    const before = await gone(CL_GONE);
    fs.mkdirSync(path.join(home, 'projects', '-w'), { recursive: true });
    const after = await gone(CL_GONE);
    const kept = 'c1a0d000-0000-4000-8000-0000000b0001';
    fs.writeFileSync(path.join(home, 'projects', '-w', `${kept}.jsonl`), '');
    eq([before, after, await gone(kept), await gone('not-an-id')], [false, true, false, false],
      'Claude Code knows it has no conversation only once its projects folder is read and holds no transcript of it');
    if (typeof e.dispose === 'function') { try { await e.dispose(); } catch (_) { /* gone */ } }
  }
  {
    const { createAntigravity } = require(path.join(root, 'chat', 'src', 'antigravity', 'index.js'));
    const data = tmp('absent-agy-data');
    const ag = createAntigravity({ dataHome: path.join(data, 'antigravity-cli'), log: () => {} });
    const before = typeof ag.absent === 'function' ? await ag.absent(AG_GONE) : 'none';
    fs.mkdirSync(path.join(data, 'antigravity-cli', 'conversations'), { recursive: true });
    const after = typeof ag.absent === 'function' ? await ag.absent(AG_GONE) : 'none';
    const kept = 'a9a0d000-0000-4000-8000-0000000b0001';
    fs.writeFileSync(path.join(data, 'antigravity-cli', 'conversations', `${kept}.pb`), '');
    eq([before, after, typeof ag.absent === 'function' ? await ag.absent(kept) : 'none', await ag.owns(kept)], [false, true, false, true],
      'Antigravity knows it has no conversation only once its data folder is read and has no entry of it');
    if (typeof ag.dispose === 'function') { try { await ag.dispose(); } catch (_) { /* gone */ } }
  }

  /* ── In a conversation host ── */
  let skew = 0;
  const clock = () => Date.now() + skew;
  function engineContexts(engine, base, extra = {}) {
    if (engine === 'claude') {
      const args = [path.join(root, 'test', 'vscode', 'chat', 'helper', 'claude-stand-in.js')];
      return { claude: { channels: () => [{ name: 'Stand-in', program: process.execPath, args, env: { CLAUDE_STAND_IN_TRANSCRIPT: '1', CLAUDE_STAND_IN_CHAIN: '1' } }], storageDir: base, claudeSettings: () => ({}) } };
    }
    if (engine === 'codex') {
      const args = [path.join(root, 'test', 'fake-codex-app-server.js')];
      const env = { FAKE_CODEX_LOG: path.join(base, 'codex.log'), FAKE_CODEX_MODE: 'auto', FAKE_CODEX_UNKEPT: CX_GONE };
      const chans = [{ name: 'Stand-in', program: process.execPath, args, env }];
      if (extra.twoHomes) {
        chans[0].env = { ...env, CODEX_HOME: tmp('absent-codex-a') };
        chans.push({ name: 'Other', program: process.execPath, args, env: { ...env, CODEX_HOME: tmp('absent-codex-b') } });
      }
      return { codex: { channels: () => chans, storageDir: base, codexSettings: () => ({ wakeUps: false }) } };
    }
    const exe = path.join(base, 'opencode');
    fs.writeFileSync(exe, `#!/bin/sh\nexec "${process.execPath}" "${path.join(root, 'test', 'fake-opencode.js')}" "$@"\n`, { mode: 0o755 });
    const chatHome = path.join(base, 'chat');
    fs.mkdirSync(chatHome, { recursive: true });
    return { opencode: { channels: () => [], storageDir: chatHome, opencode: () => ({ binaryPath: exe, root: chatHome, permissions: true }) } };
  }
  /* A host whose session table cannot tell whether a conversation is there, a command that fails, and a window. */
  function setup(engine, extra = {}) {
    const base = tmp(`absent-${engine}`);
    const d = dirs(path.join(base, 'agent-tower'));
    const log = () => {};
    const runners = createRunners({ d, node: process.execPath, log });
    const runs = [];
    const commands = { run: (task, run) => new Promise((resolve) => runs.push({ id: task.id, run, end: resolve })), adopt: async () => ({ outcome: 'unknown', reason: 'keeper-gone: x' }), stop: () => '', sweep: () => {} };
    const trusted = tmp(`absent-${engine}-cwd`);
    const trustOf = (p) => (p.startsWith(trusted) ? { state: 'trusted', of: fs.realpathSync(trusted), realPath: fs.realpathSync(trusted) } : { state: 'unknown', of: '' });
    let host = null, part = null;
    const contexts = createContexts({ log, spawn: runners.spawn, d, envOf: (e, id) => (host ? host.envOf(e, id) : null) });
    const factory = schedules.create({ base: d.base, dirs: d, info: { build: 'b0123456789a', version: '9.9.9', installed: 1 }, log, now: clock, commands, trustOf,
      deliver: { settleMs: 50, pollMs: 100 }, targetGone: async () => null });
    host = createHost({ d, version: 't', log, runners, idleConversationMs: 400, idleHostMs: 10 * 60 * 1000,
      makeBackend: () => createBackend({ engines: contexts.contexts(), log }),
      onConfigure: (p, prev, from) => contexts.update(p, prev, from), currentEnv: () => contexts.lastEnv(), withEnv: (env, fn) => contexts.withEnv(env, fn),
      modules: [(api) => { part = factory(api); return part; }], onExit: () => {} });
    writeJson(path.join(d.base, 'schedules', 'enabled.json'), { format: 1, writer: {}, enabled: true, commands: true });
    const window = () => remote.createBackend({ dirs: d, version: 't', build: '', start: () => {}, reconnectMs: 100, connectMs: 15000, engines: engineContexts(engine, base, extra), env: process.env });
    return { d, host, part: () => part, window, runs, trusted };
  }
  /* Runs task `task` now, once its record has ended; the task removed afterwards. */
  async function runTask(s, task, { command = null } = {}) {
    const p = s.part();
    const made = p.scheduler.create({ task }, { kind: 'user' });
    if (!made.id) { bad(`the task was not made: ${JSON.stringify(made)}`); return null; }
    p.scheduler.runNow({ id: made.id });
    if (command) {
      await until(() => s.runs.some((x) => x.id === made.id));
      s.runs.find((x) => x.id === made.id).end(command);
    }
    const rec = await until(() => {
      const l = p.scheduler.list({}).tasks.find((x) => x.task.id === made.id);
      const r = l && l.lastRuns[0];
      if (!r || r.outcome === 'dispatched') return null;
      if (command && !(r.wake && ['sent', 'given-up', 'held'].includes(r.wake.state)) && !(r.wake && r.wake.state === 'pending' && r.wake.tries > 0)) return null;
      return { run: r, state: l.state };
    }, 60000);
    p.scheduler.remove({ id: made.id });
    return rec;
  }
  const prompt = (engine, id, cwd) => ({ name: 'Morning triage', prompt: 'Reply with the single word PONG.', target: { kind: 'conversation', key: `${engine}:${id}`, engine, sessionId: id, cwd },
    schedule: { type: 'cron', cron: '0 * * * *' }, tz: 'UTC' });
  const failed = { outcome: 'failed', reason: 'exit: code 2', summary: 'boom', command: { exitCode: 2, tail: 'boom\n', news: true, log: '/l.log', bytes: 5 } };

  for (const engine of ['claude', 'codex', 'opencode']) {
    const s = setup(engine);
    let w = null;
    try {
      eq(await s.host.listen(), { listening: true }, `${engine}: the host listens`);
      w = s.window();
      const c = await w.createSession(s.trusted, { engine });
      await c.history();
      if (engine !== 'codex') await c.send('Reply with the single word READY.');
      const gone = engine === 'claude' ? CL_GONE : engine === 'codex' ? CX_GONE : OC_GONE;
      const r = await runTask(s, prompt(engine, gone, s.trusted));
      eq(r && [r.run.outcome, String(r.run.reason || '').split(':')[0], r.state.status, r.state.pausedReason], ['skipped', 'target-gone', 'paused', 'target-gone'],
        `${engine}: a task sending a prompt to a conversation its agent has none of is paused at once for its conversation gone`, r && r.run.reason);
      if (engine === 'claude') {
        const cmd = await runTask(s, { kind: 'command', name: 'Build check', command: { line: './check.sh', cwd: s.trusted, timeoutMinutes: 30 }, wake: { when: 'failure' },
          target: { kind: 'conversation', key: `claude:${CL_GONE}`, engine: 'claude', sessionId: CL_GONE, cwd: s.trusted, title: 'Build triage' },
          prompt: 'Look at the build.', schedule: { type: 'every', minutes: 60 }, tz: 'UTC' }, { command: failed });
        const wk = (cmd && cmd.run.wake) || {};
        eq(cmd && [wk.state, String(wk.reason || '').split(':')[0], cmd.state.status, cmd.state.pausedReason || null, cmd.state.wakeFailures || null],
          ['given-up', 'target-gone', 'active', null, null], 'claude: a command waking such a conversation keeps running, its result given up and no failure counted', cmd && wk);
      }
      c.dispose();
    } catch (e) { bad(`${engine}: ${(e && e.stack) || e}`); } finally {
      if (w) await w.dispose().catch(() => {});
      await s.host.close({}).catch(() => {});
    }
  }
  {
    /* Two Codex homes: the app-server of one has no record of a thread the other may keep. */
    const s = setup('codex', { twoHomes: true });
    let w = null;
    try {
      eq(await s.host.listen(), { listening: true }, 'codex, two homes: the host listens');
      w = s.window();
      const c = await w.createSession(s.trusted, { engine: 'codex' });
      await c.history();
      const r = await runTask(s, prompt('codex', CX_GONE, s.trusted));
      eq(r && [r.run.outcome, String(r.run.reason || '').split(':')[0], r.state.status], ['failed', 'open-failed', 'active'],
        'codex, two homes: with another CODEX_HOME that may keep it, the failure to open it is counted as before', r && r.run.reason);
      c.dispose();
    } catch (e) { bad(`codex, two homes: ${(e && e.stack) || e}`); } finally {
      if (w) await w.dispose().catch(() => {});
      await s.host.close({}).catch(() => {});
    }
  }
};
