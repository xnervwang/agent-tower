// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A scheduled task that starts a new conversation each time, run by a conversation host started in this process with
 * the repository's stand-in programs of Claude Code (test/vscode/chat/helper/claude-stand-in.js), Codex
 * (test/fake-codex-app-server.js) and OpenCode (test/fake-opencode.js), the scheduled tasks as its module and the
 * switch for new conversations on. A window configures the host and goes away; the task's slot comes by the
 * scheduler's own clock, which the check moves on to it. For each engine, with no window: the run starts a conversation
 * in the task's folder, records its key, sends the prompt under the task's first line and ends done with the reply;
 * the conversation is open in the host with no window attached and its turn is not the user's. Claude Code's starts in
 * the task's mode, which the task keeps, and is named the task's name and the day; a second run starts another one and
 * is told the first. Codex's is set to the task's mode and its turn is named as the schedule's.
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
  const { scheduledPrefix } = require(path.join(root, 'chat', 'src', 'timer-line.js'));
  const time = require(path.join(root, 'src', 'schedules', 'time.js'));
  const until = async (f, ms = 30000, step = 50) => { const end = Date.now() + ms; for (;;) { let v; try { v = await f(); } catch (_) { v = null; } if (v) return v; if (Date.now() > end) return v; await wait(step); } };

  let skew = 0;
  const clock = () => Date.now() + skew;

  function engineContexts(engine, base, extra = {}) {
    if (engine === 'claude') {
      const args = [path.join(root, 'test', 'vscode', 'chat', 'helper', 'claude-stand-in.js')];
      return { claude: { channels: () => [{ name: 'Stand-in', program: process.execPath, args, env: { CLAUDE_STAND_IN_TRANSCRIPT: '1', CLAUDE_STAND_IN_CHAIN: '1' } }], storageDir: base, claudeSettings: () => ({}) } };
    }
    if (engine === 'codex') {
      const args = [path.join(root, 'test', 'fake-codex-app-server.js')];
      return { codex: { channels: () => [{ name: 'Stand-in', program: process.execPath, args, env: { FAKE_CODEX_LOG: extra.log, FAKE_CODEX_MODE: 'auto' } }], storageDir: base, codexSettings: () => ({ wakeUps: false }) } };
    }
    const exe = path.join(base, 'opencode');
    fs.writeFileSync(exe, `#!/bin/sh\nexec "${process.execPath}" "${path.join(root, 'test', 'fake-opencode.js')}" "$@"\n`, { mode: 0o755 });
    const chatHome = path.join(base, 'chat');
    fs.mkdirSync(chatHome, { recursive: true });
    return { opencode: { channels: () => [], storageDir: chatHome, opencode: () => ({ binaryPath: exe, root: chatHome, permissions: true }) } };
  }

  function setup(engine, extra = {}) {
    const base = tmp(`sched-new-${engine}`);
    const d = dirs(path.join(base, 'agent-tower'));
    const logs = [];
    const log = (l) => logs.push(l);
    const runners = createRunners({ d, node: process.execPath, log });
    let host = null, part = null;
    const contexts = createContexts({ log, spawn: runners.spawn, d, envOf: (e, id) => (host ? host.envOf(e, id) : null) });
    const factory = schedules.create({ base: d.base, dirs: d, info: { build: 'b0123456789a', version: '9.9.9', installed: 1 }, log, now: clock, deliver: { settleMs: 50, pollMs: 100 } });
    host = createHost({ d, version: 't', log, runners, idleConversationMs: 400, idleHostMs: 10 * 60 * 1000,
      makeBackend: () => createBackend({ engines: contexts.contexts(), log }),
      onConfigure: (p, prev, from) => contexts.update(p, prev, from), currentEnv: () => contexts.lastEnv(), withEnv: (env, fn) => contexts.withEnv(env, fn),
      modules: [(api) => { part = factory(api); return part; }], onExit: () => {} });
    writeJson(path.join(d.base, 'schedules', 'enabled.json'), { format: 1, writer: {}, enabled: true, newConversations: true });
    const window = () => remote.createBackend({ dirs: d, version: 't', build: '', start: () => {}, reconnectMs: 100, connectMs: 15000, engines: engineContexts(engine, base, extra), env: process.env });
    return { base, d, logs, host, part: () => part, window, api: () => host.moduleApi() };
  }

  /* A window that configures the host and leaves. */
  async function configure(s) {
    const w = s.window();
    await w.listSessions({});
    await w.dispose();
    await until(() => s.api().windows() === 0, 5000);
  }

  /* A task that starts a new conversation of `engine` in `cwd`, at the top of the next hour, the clock moved there;
     resolves its run's record once it has ended. With `id`, that task's next slot. */
  async function runTask(s, engine, cwd, settings = {}, { id = '' } = {}) {
    const p = s.part();
    let tid = id;
    if (!tid) {
      const made = p.scheduler.create({ task: { name: 'Fresh start', prompt: 'Reply with the single word PONG.', target: { kind: 'new', engine, cwd, settings },
        schedule: { type: 'cron', cron: '0 * * * *' }, tz: 'UTC', trust: { trusted: true, realPath: fs.realpathSync(cwd), at: 1 } } }, { kind: 'user' });
      if (!made.id) { bad(`the task was not made: ${JSON.stringify(made)}`); return {}; }
      tid = made.id;
    }
    const st = JSON.parse(fs.readFileSync(path.join(s.d.base, 'schedules', 'tasks', `${tid}.state.json`), 'utf8'));
    const due = Number(st.nextDueAt) + Number(st.offsetMs) + 1000;
    skew = Math.max(skew, due - Date.now());
    const runsBefore = p.scheduler.list({}).tasks.find((x) => x.task.id === tid).lastRuns.length;
    await p.scheduler.tick();
    const rec = await until(() => {
      const l = p.scheduler.list({}).tasks.find((x) => x.task.id === tid);
      const r = l && l.lastRuns.length > runsBefore && l.lastRuns[0];
      return r && r.outcome !== 'dispatched' ? { run: r, task: l.task, state: l.state, slot: Number(st.nextDueAt) } : null;
    }, 60000);
    return Object.assign({ id: tid }, rec || {});
  }

  for (const engine of ['claude', 'codex', 'opencode']) {
    const codexLog = engine === 'codex' ? path.join(tmp('sched-new-codex-log'), 'fake.jsonl') : '';
    const s = setup(engine, { log: codexLog });
    const L = require(path.join(root, 'src', 'engines', 'registry.js')).labelOf(engine);
    try {
      eq(await s.host.listen(), { listening: true }, `${L}: the host listens`);
      await configure(s);
      const api = s.api();
      eq(api.windows(), 0, `${L}: no window is connected`);
      const cwd = tmp(`sched-new-${engine}-cwd`);
      const events = [];
      /* What the host's record of each conversation says as its turn ends, while it is open: the host closes one no window
         shows idleConversationMs after that, which may be before the run's outcome is written. */
      const atEnd = {};
      const sub = api.onEvent((x) => {
        if (x && x.ev && x.ev.type === 'userMessage') events.push({ key: x.key, text: String(x.ev.text || '') });
        if (x && x.ev && x.ev.type === 'turnEnd' && !atEnd[x.key]) {
          const rc = s.host.records.get(x.key);
          const ar = api.record(x.key);
          atEnd[x.key] = { cwd: rc ? String(rc.conv.cwd || '') : '', clients: rc ? rc.clients.size : -1, byUser: rc ? rc.lastTurnByUser : undefined,
            mode: ar && ar.permission ? ar.permission.mode : undefined };
        }
      });
      const settings = engine === 'claude' ? { permissionMode: 'acceptEdits' } : engine === 'codex' ? { permissionMode: 'ask' } : {};
      const r = await runTask(s, engine, cwd, settings);
      sub.dispose();
      const key = (r.run && r.run.conversationKey) || '';
      eq([r.run && r.run.outcome, r.run && r.run.reason, key.startsWith(`${engine}:`)], ['done', null, true],
        `${L}: with no window the task's slot starts a new conversation, and the run ends done${r.run && r.run.outcome !== 'done' ? ` (${r.run.reason})` : ''}`);
      const first = events.find((e) => e.key === key);
      eq(!!first && first.text.startsWith(scheduledPrefix('Fresh start')), true, `${L}: its first message is the prompt under the task's first line`);
      const rec = atEnd[key] || { cwd: '', clients: -1, byUser: undefined, mode: undefined };
      eq([rec.cwd ? fs.realpathSync(rec.cwd) : '', rec.clients, rec.byUser], [fs.realpathSync(cwd), 0, false],
        `${L}: it runs in the task's folder, no window attached, its turn not the user's`);
      if (engine === 'claude') {
        eq([rec.mode, r.task.permission.recorded], ['acceptEdits', 'acceptEdits'], `${L}: it starts in the task's mode, which the task keeps`);
        eq(String(r.run.summary || ''), 'PONG', `${L}: the run's summary is its reply`);
        const w = time.wallOf(r.slot, 'UTC');
        const title = `Fresh start ${w.year}-${String(w.month).padStart(2, '0')}-${String(w.day).padStart(2, '0')}`;
        await until(() => !s.host.records.has(key), 15000);
        await api.relist();
        const listed = api.sessions().find((x) => api.hostKeyOf(x.sourceId, x.sessionId) === key);
        eq(listed && listed.title, title, `${L}: it is named the task's name and the day of the run`);
        const again = await runTask(s, engine, cwd, settings, { id: r.id });
        const key2 = (again.run && again.run.conversationKey) || '';
        eq([again.run && again.run.outcome, key2.startsWith('claude:') && key2 !== key], ['done', true], `${L}: the task's next slot starts another conversation`);
      }
      if (engine === 'codex') {
        eq(rec.mode, 'approval=on-request sandbox=workspaceWrite reviewer=user', `${L}: it runs in the task's mode`);
        const starts = fs.readFileSync(codexLog, 'utf8').trim().split('\n').map((l) => JSON.parse(l)).filter((x) => x.method === 'turn/start');
        eq(starts.length === 1 && starts[0].params.turnTrigger, 'agent_tower_schedule', `${L}: its turn is named as the schedule's`);
      }
      if (engine === 'opencode') eq(String((r.run && r.run.summary) || '').startsWith('you said [Scheduled task "Fresh start"'), true, `${L}: the run's summary is its reply`);
    } catch (e) { bad(`${L}: ${(e && e.stack) || e}`); }
    finally { await s.host.close({}).catch(() => {}); }
  }
};
