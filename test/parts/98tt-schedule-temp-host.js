// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A scheduled task that starts a new temporary conversation each time, run by a conversation host started in this
 * process with the repository's stand-in programs of Claude Code (test/vscode/chat/helper/claude-stand-in.js), Codex
 * (test/fake-codex-app-server.js) and OpenCode (test/fake-opencode.js), the scheduled tasks as its module. A window
 * configures the host and goes away; the task's slot comes by the scheduler's own clock, which the check moves on. For
 * each engine, with no window: the run starts a conversation, registers it in the session list's record as the
 * schedule's temporary one, names it the task's name and the day, and ends done; the keeper counts it down once its
 * turn has ended, deleteAfterMinutes from then; and once that time has passed the host deletes it with its engine,
 * so that its agent no longer lists it, and its record goes. The run's record says so in schedules.list. OpenCode's
 * turn starts a session for a subagent (FAKE_OPENCODE_SUBAGENT), which OpenCode deletes with it; the plan files and
 * scratch folders of both go with them, as a window's delete removes them.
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
  const S = require(path.join(root, 'src', 'session-store.js'));
  const { sharedHome } = require(path.join(root, 'src', 'files.js'));
  const { createBackend } = require(path.join(root, 'src', 'engines', 'index.js'));
  const { writeJson: putJson } = require(path.join(root, 'src', 'schedules', 'store.js'));
  const writeJson = (file, v) => { fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 }); putJson(file, v); };
  const time = require(path.join(root, 'src', 'schedules', 'time.js'));
  const until = async (f, ms = 30000, step = 50) => { const end = Date.now() + ms; for (;;) { let v; try { v = await f(); } catch (_) { v = null; } if (v) return v; if (Date.now() > end) return v; await wait(step); } };

  let skew = 0;
  const clock = () => Date.now() + skew;

  function engineContexts(engine, base) {
    if (engine === 'claude') {
      const args = [path.join(root, 'test', 'vscode', 'chat', 'helper', 'claude-stand-in.js')];
      return { claude: { channels: () => [{ name: 'Stand-in', program: process.execPath, args, env: { CLAUDE_STAND_IN_TRANSCRIPT: '1', CLAUDE_STAND_IN_CHAIN: '1' } }], storageDir: base, claudeSettings: () => ({}) } };
    }
    if (engine === 'codex') {
      const args = [path.join(root, 'test', 'fake-codex-app-server.js')];
      return { codex: { channels: () => [{ name: 'Stand-in', program: process.execPath, args, env: { FAKE_CODEX_MODE: 'auto' } }], storageDir: base, codexSettings: () => ({ wakeUps: false }) } };
    }
    const exe = path.join(base, 'opencode');
    /* The stand-in deletes a session it is asked to (FAKE_OPENCODE_DELETE), as OpenCode does, starts one for a subagent
       in each turn (FAKE_OPENCODE_SUBAGENT) and keeps them where `api session.list` reads them (FAKE_OPENCODE_SESSIONS). */
    const env = `FAKE_OPENCODE_DELETE=1 FAKE_OPENCODE_SUBAGENT=1 FAKE_OPENCODE_SESSIONS="${path.join(base, 'fake-opencode-sessions.json')}"`;
    fs.writeFileSync(exe, `#!/bin/sh\n${env} exec "${process.execPath}" "${path.join(root, 'test', 'fake-opencode.js')}" "$@"\n`, { mode: 0o755 });
    const chatHome = path.join(base, 'chat');
    fs.mkdirSync(chatHome, { recursive: true });
    return { opencode: { channels: () => [], storageDir: chatHome, opencode: () => ({ binaryPath: exe, root: chatHome, permissions: true }) } };
  }

  function setup(engine) {
    const base = tmp(`sched-temp-host-${engine}`);
    const d = dirs(path.join(base, 'agent-tower'));
    const logs = [];
    const log = (l) => logs.push(l);
    const runners = createRunners({ d, node: process.execPath, log });
    let host = null, part = null;
    const contexts = createContexts({ log, spawn: runners.spawn, d, envOf: (e, id) => (host ? host.envOf(e, id) : null) });
    const factory = schedules.create({ base: d.base, dirs: d, info: { build: 'b0123456789a', version: '9.9.9', installed: 1 }, log, now: clock, deliver: { settleMs: 50, pollMs: 100 }, tempPassMs: 0 });
    host = createHost({ d, version: 't', log, runners, idleConversationMs: 400, idleHostMs: 10 * 60 * 1000,
      makeBackend: () => createBackend({ engines: contexts.contexts(), log }),
      onConfigure: (p, prev, from) => contexts.update(p, prev, from), currentEnv: () => contexts.lastEnv(), withEnv: (env, fn) => contexts.withEnv(env, fn),
      modules: [(api) => { part = factory(api); return part; }], onExit: () => {} });
    writeJson(path.join(d.base, 'schedules', 'enabled.json'), { format: 1, writer: {}, enabled: true, newConversations: true, deleteAfterMinutes: 2 });
    const window = () => remote.createBackend({ dirs: d, version: 't', build: '', start: () => {}, reconnectMs: 100, connectMs: 15000, engines: engineContexts(engine, base), env: process.env });
    return { base, d, logs, host, part: () => part, window, api: () => host.moduleApi() };
  }

  async function configure(s) {
    const w = s.window();
    await w.listSessions({});
    await w.dispose();
    await until(() => s.api().windows() === 0, 5000);
  }

  for (const engine of ['claude', 'codex', 'opencode']) {
    const s = setup(engine);
    const L = require(path.join(root, 'src', 'engines', 'registry.js')).labelOf(engine);
    try {
      eq(await s.host.listen(), { listening: true }, `${L}: the host listens`);
      await configure(s);
      const api = s.api();
      const p = s.part();
      const cwd = fs.realpathSync(tmp(`sched-temp-host-${engine}-cwd`));
      const made = p.scheduler.create({ task: { name: 'Throwaway', prompt: 'Reply with the single word PONG.', target: { kind: 'new', engine, cwd, settings: {}, temporary: true },
        schedule: { type: 'cron', cron: '0 * * * *' }, tz: 'UTC', trust: { trusted: true, realPath: cwd, at: 1 } } }, { kind: 'user' });
      if (!made.id) { bad(`${L}: the task was not made: ${JSON.stringify(made)}`); continue; }
      const st = JSON.parse(fs.readFileSync(path.join(s.d.base, 'schedules', 'tasks', `${made.id}.state.json`), 'utf8'));
      skew = Math.max(skew, Number(st.nextDueAt) + Number(st.offsetMs) + 1000 - Date.now());
      await p.scheduler.tick();
      const run = await until(() => {
        const l = p.scheduler.list({}).tasks.find((x) => x.task.id === made.id);
        const r = l && l.lastRuns[0];
        return r && r.outcome !== 'dispatched' ? r : null;
      }, 60000);
      const key = (run && run.conversationKey) || '';
      eq([run && run.outcome, run && run.reason, key.startsWith(`${engine}:`)], ['done', null, true], `${L}: with no window the slot starts a new conversation, and the run ends done${run && run.outcome !== 'done' ? ` (${run.reason})` : ''}`);
      const id = key.slice(key.indexOf(':') + 1);
      const sourceId = api.sourceIdOf(engine);
      const dir = path.join(sharedHome(), S.STORE_DIR);
      const rec = S.recordIn(dir, S.projectOf([cwd]).key, sourceId, id);
      eq([rec.found, rec.temp && rec.temp.by], [true, 'schedule'], `${L}: it is registered in the session list's record as the schedule's temporary conversation`);
      const w = time.wallOf(Number(run.slot), 'UTC');
      const title = `Throwaway ${w.year}-${String(w.month).padStart(2, '0')}-${String(w.day).padStart(2, '0')}`;
      await until(() => !s.host.records.has(key) || api.record(key).state === 'stopped', 15000);
      await p.temps.pass();
      const counting = p.temps.runState(made.id, run.runId) || {};
      eq([counting.state, counting.deleteAt > clock() + 60e3, counting.deleteAt <= clock() + 2 * 60e3], ['counting', true, true], `${L}: once its turn has ended it is counted down, deleteAfterMinutes from then`);
      await api.relist();
      const listed = api.sessions().find((x) => api.hostKeyOf(x.sourceId, x.sessionId) === key);
      if (engine === 'claude') eq(listed && listed.title, title, `${L}: it is named the task's name and the day of the run`);
      /* The plan files and scratch folders a conversation and its subagent's session keep, for OpenCode. */
      const workplan = require(path.join(root, 'chat', 'src', 'workplan'));
      let subagents = [];
      if (engine === 'opencode') {
        try { subagents = Object.entries(JSON.parse(fs.readFileSync(path.join(s.base, 'fake-opencode-sessions.json'), 'utf8'))).filter(([, x]) => x && x.parentID === id).map(([x]) => x); } catch (_) { subagents = []; }
        for (const x of [id, ...subagents]) {
          writeJson(workplan.planPath(x), { nodes: [] });
          fs.mkdirSync(workplan.scratchDir(x), { recursive: true });
          fs.writeFileSync(path.join(workplan.scratchDir(x), 'notes.txt'), 'kept');
        }
      }
      skew += 3 * 60e3;
      await p.temps.pass();
      const done = p.temps.runState(made.id, run.runId) || {};
      await api.relist();
      eq([done.state, S.recordIn(dir, S.projectOf([cwd]).key, sourceId, id).found, !!api.sessions().find((x) => x.sessionId === id)], ['deleted', false, false],
        `${L}: once its time has passed the host deletes it, with no window open: its agent no longer lists it and its record is gone${done.state !== 'deleted' ? ` (${JSON.stringify(done)}; ${s.logs.filter((l) => /temporar|deleted|letting go|registered/i.test(l)).slice(-6).join(' | ')})` : ''}`);
      if (engine === 'opencode') {
        const left = (x) => [fs.existsSync(workplan.planPath(x)), fs.existsSync(workplan.scratchDir(x))];
        eq([subagents.length, left(id), subagents.map(left)], [1, [false, false], [[false, false]]],
          `${L}: the plan files and scratch folders of it and of its subagent's session are deleted with it`);
      }
      const l = p.scheduler.list({}).tasks.find((x) => x.task.id === made.id);
      eq([l && l.lastRuns[0] && l.lastRuns[0].outcome, l && l.lastRuns[0] && l.lastRuns[0].summary], ['done', run.summary], `${L}: the run keeps its outcome and its summary`);
    } catch (e) { bad(`${L}: ${(e && e.stack) || e}`); }
    finally { await s.host.close({}).catch(() => {}); }
  }
};
