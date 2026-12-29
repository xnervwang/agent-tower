// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A scheduled task's run sending its prompt (src/agent-host/schedule-dispatch.js), in a conversation host started in
 * this process with the repository's stand-in programs of Claude Code (test/vscode/chat/helper/claude-stand-in.js),
 * Codex (test/fake-codex-app-server.js) and OpenCode (test/fake-opencode.js), the scheduled tasks as its module.
 * A window makes the conversation and goes away; the task's slot comes by the scheduler's own clock, which the check
 * moves on to it. One case for each rule:
 *   - with no window the prompt goes under the scheduled task's first line, the turn ends, the run is done with the
 *     reply as its summary; the turn is not the user's (lastTurnByUser false), and the session table's lastUserAt stays
 *     the user's own message, also once the engine's list gives the row again (Claude Code);
 *   - a Codex turn begins with turnTrigger agent_tower_schedule;
 *   - a conversation that waits for an approval is not sent to (waiting-approval);
 *   - a conversation whose permission mode grew wider, a folder whose real path changed, and one the windows do not
 *     trust pause the task, with nothing sent; an archived conversation is sent to as any other;
 *   - a host whose engines could not be loaded with no window, or loaded without what the conversation's engine needs,
 *     fails the run.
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
  const { writeTrust } = H('trust.js');
  const { createBackend } = require(path.join(root, 'src', 'engines', 'index.js'));
  const { writeJson: putJson } = require(path.join(root, 'src', 'schedules', 'store.js'));
  const writeJson = (file, v) => { fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 }); putJson(file, v); };
  const { scheduledPrefix } = require(path.join(root, 'chat', 'src', 'timer-line.js'));
  const until = async (f, ms = 30000, step = 50) => { const end = Date.now() + ms; for (;;) { let v; try { v = await f(); } catch (_) { v = null; } if (v) return v; if (Date.now() > end) return v; await wait(step); } };

  /* The scheduler's clock, moved on to each task's slot. */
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

  /* A host with the scheduled tasks delivering, and a window to make conversations in. */
  function setup(engine, extra = {}) {
    const base = tmp(`sched-${engine}`);
    const d = dirs(path.join(base, 'agent-tower'));
    const logs = [];
    const log = (l) => logs.push(l);
    const runners = createRunners({ d, node: process.execPath, log });
    let host = null, part = null;
    const contexts = createContexts({ log, spawn: runners.spawn, d, envOf: (e, id) => (host ? host.envOf(e, id) : null) });
    const factory = schedules.create({ base: d.base, dirs: d, info: { build: 'b0123456789a', version: '9.9.9', installed: 1 }, log, now: clock,
      deliver: { settleMs: 50, pollMs: 100 }, ...(extra.targetGone ? { targetGone: extra.targetGone } : {}) });
    host = createHost({ d, version: 't', log, runners, idleConversationMs: 400, idleHostMs: 10 * 60 * 1000,
      makeBackend: () => createBackend({ engines: contexts.contexts(), log }),
      onConfigure: (p, prev, from) => contexts.update(p, prev, from), currentEnv: () => contexts.lastEnv(), withEnv: (env, fn) => contexts.withEnv(env, fn),
      modules: [(api) => { part = factory(api); return part; }], onExit: () => {} });
    writeJson(path.join(d.base, 'schedules', 'enabled.json'), { format: 1, writer: {}, enabled: true });
    const window = () => remote.createBackend({ dirs: d, version: 't', build: '', start: () => {}, reconnectMs: 100, connectMs: 15000, engines: engineContexts(engine, base, extra), env: process.env });
    return { base, d, logs, host, part: () => part, window, api: () => host.moduleApi() };
  }

  /* A task of conversation `id` in `cwd`, due at the top of the next hour, the clock moved there; resolves its run's
     record once it has ended. */
  async function runTask(s, engine, id, cwd, { name = 'Morning triage', prompt = 'Reply with the single word PONG.', before } = {}) {
    const p = s.part();
    const made = p.scheduler.create({ task: { name, prompt, target: { kind: 'conversation', key: `${engine}:${id}`, engine, sessionId: id, cwd },
      schedule: { type: 'cron', cron: '0 * * * *' }, tz: 'UTC' } }, { kind: 'user' });
    if (!made.id) { bad(`the task was not made: ${JSON.stringify(made)}`); return null; }
    /* As the window's request does: what the host keeps of the conversation. */
    if (before) await before(made.id);
    const st = JSON.parse(fs.readFileSync(path.join(s.d.base, 'schedules', 'tasks', `${made.id}.state.json`), 'utf8'));
    const due = Number(st.nextDueAt) + Number(st.offsetMs) + 1000;
    skew = Math.max(skew, due - Date.now());
    await p.scheduler.tick();
    const rec = await until(() => {
      const l = p.scheduler.list({}).tasks.find((x) => x.task.id === made.id);
      const r = l && l.lastRuns[0];
      return r && r.outcome !== 'dispatched' ? { run: r, task: l.task, state: l.state } : null;
    }, 60000);
    /* Gone before the next case moves the clock on past its next slot. */
    p.scheduler.remove({ id: made.id });
    return Object.assign({ id: made.id }, rec || {});
  }

  /* ---------- Claude Code, no window ---------- */
  {
    const s = setup('claude');
    let w = null;
    try {
      eq(await s.host.listen(), { listening: true }, 'Claude Code: the host listens');
      const cwd = tmp('sched-claude-cwd');
      w = s.window();
      const c = await w.createSession(cwd, { engine: 'claude' });
      const id = c.id, key = `claude:${id}`;
      await c.history();
      const end = await c.send('Reply with the single word READY.');
      eq(end && end.reason, 'endTurn', 'Claude Code: the user\'s own first message runs a turn');
      const firstAt = Date.now();
      c.dispose();
      await w.dispose();
      w = null;
      eq(!!(await until(() => !s.host.records.has(key), 15000)), true, 'Claude Code: with the window gone the host lets the idle conversation go');
      const api = s.api();
      eq(api.windows(), 0, 'Claude Code: no window is connected');
      const sentAt = Date.now();
      const events = [];
      const sub = api.onEvent((x) => { if (x && x.key === key) events.push(x.ev); });
      const r = await runTask(s, 'claude', id, cwd);
      sub.dispose();
      eq([r.run && r.run.outcome, r.run && r.run.reason, r.run && r.run.conversationKey], ['done', null, key], 'Claude Code: with no window the task\'s slot sends its prompt, and the run ends done');
      eq(r.run && r.run.summary, 'PONG', 'Claude Code: the run\'s summary is the reply of its turn');
      const um = events.find((e) => e && e.type === 'userMessage');
      eq(String((um && um.text) || '').startsWith(scheduledPrefix('Morning triage')), true, 'Claude Code: the message begins with the scheduled task\'s first line');
      const rec = s.host.records.get(key);
      eq(rec && rec.lastTurnByUser, false, 'Claude Code: the turn it started is not the user\'s');
      const row = api.sessions().find((x) => x.sessionId === id);
      eq(!!row && row.lastUserAt > 0 && row.lastUserAt < sentAt, true, 'Claude Code: the session table\'s lastUserAt stays the user\'s own message');
      eq(!!(await until(() => !s.host.records.has(key), 15000)), true, 'Claude Code: the host lets it go again');
      await api.relist();
      const listed = api.sessions().find((x) => x.sessionId === id);
      eq(!!listed && listed.open === false && listed.lastUserAt > 0 && listed.lastUserAt <= firstAt, true,
        'Claude Code: in the engine\'s own list too, lastUserAt is not the time of the task\'s message');
      eq(r.task && r.task.permission && r.task.permission.recorded, 'default', 'Claude Code: a task made with the mode unread keeps the mode its first run found');

      /* The permission mode grows wider: paused, nothing sent. */
      w = s.window();
      const c2 = await w.session(id);
      await c2.history();
      const r0 = await c2.send('Reply with the single word READY.');
      eq(r0 && r0.reason, 'endTurn', 'Claude Code: a window opens the conversation again');
      const p2 = await runTask(s, 'claude', id, cwd, { name: 'Widened', before: async (tid) => {
        const t = JSON.parse(fs.readFileSync(path.join(s.d.base, 'schedules', 'tasks', `${tid}.json`), 'utf8'));
        eq(t.permission.recorded, '', 'Claude Code: (a task made in the core directly records no mode)');
        /* As the window's request does: the host fills the mode the conversation is in. */
        s.part().scheduler.update({ id: tid, revision: t.revision, patch: { permission: { recorded: api.record(key).permission.mode } } }, { kind: 'user' });
        await c2.setOption('mode', 'acceptEdits');
        await until(() => api.record(key) && api.record(key).permission && api.record(key).permission.mode === 'acceptEdits', 5000);
      } });
      eq([p2.run && p2.run.outcome, String((p2.run && p2.run.reason) || '').split(':')[0], p2.state && p2.state.status, p2.state && p2.state.pausedReason],
        ['skipped', 'permission-widened', 'paused', 'permission-widened'], 'Claude Code: a conversation now in a wider permission mode is not sent to, and the task pauses');
      c2.dispose();
    } catch (e) { bad(`Claude Code: ${(e && e.stack) || e}`); }
    finally {
      if (w) await w.dispose().catch(() => {});
      await s.host.close({}).catch(() => {});
    }
  }

  /* ---------- Codex ---------- */
  {
    const codexLog = path.join(tmp('sched-codex-log'), 'fake.jsonl');
    /* The stand-in app-server lists one thread of its own whatever was started, so the core's reading of the list would
       take every other thread for gone (schedules.js targetGone): here that cannot be told, and the run goes on. */
    const s = setup('codex', { log: codexLog, targetGone: async () => null });
    let w = null;
    const starts = () => (fs.existsSync(codexLog) ? fs.readFileSync(codexLog, 'utf8').trim().split('\n').map((l) => JSON.parse(l)).filter((x) => x.method === 'turn/start') : []);
    const textOf = (x) => JSON.stringify((x.params && x.params.input) || '');
    try {
      eq(await s.host.listen(), { listening: true }, 'Codex: the host listens');
      const dirA = tmp('sched-codex-a'), dirB = tmp('sched-codex-b');
      const link = path.join(tmp('sched-codex-link'), 'project');
      fs.symlinkSync(dirA, link);
      w = s.window();
      const c = await w.createSession(link, { engine: 'codex' });
      const id = c.id, key = `codex:${id}`;
      await c.history();
      const end = await c.send('hello');
      eq(!!end, true, 'Codex: the user\'s first message runs a turn');
      c.dispose();
      await w.dispose();
      w = null;
      await until(() => !s.host.records.has(key), 15000);
      const api = s.api();
      const r = await runTask(s, 'codex', id, link, { before: (tid) => {
        const t = JSON.parse(fs.readFileSync(path.join(s.d.base, 'schedules', 'tasks', `${tid}.json`), 'utf8'));
        /* As the window's request does: the folder's real path is kept with the task. */
        s.part().scheduler.update({ id: tid, revision: t.revision, patch: { trust: { trusted: false, realPath: fs.realpathSync(link), at: 1 } } }, { kind: 'user' });
      } });
      eq([r.run && r.run.outcome, r.run && r.run.conversationKey], ['done', key], `Codex: with no window the slot sends the prompt and the run ends done${r.run && r.run.outcome !== 'done' ? ` (${r.run.reason})` : ''}`);
      const mine = starts().filter((x) => textOf(x).includes('Scheduled task'));
      eq(mine.length, 1, 'Codex: one turn/start carries the task\'s message');
      eq(mine[0] && mine[0].params.turnTrigger, 'agent_tower_schedule', 'Codex: its turn/start names Agent Tower\'s schedule as what began it');
      eq(starts().filter((x) => !textOf(x).includes('Scheduled task')).every((x) => !x.params.turnTrigger), true, 'Codex: the user\'s own turn names nothing');
      eq(s.host.records.get(key) ? s.host.records.get(key).lastTurnByUser : 'let go', false, 'Codex: the turn is not the user\'s');

      /* Waiting for an approval: not sent to. */
      w = s.window();
      const c2 = await w.session(id);
      await c2.history();
      const heard = [];
      c2.on((ev) => heard.push(ev));
      const asked = c2.send('approve');
      await until(() => api.record(key) && api.record(key).status === 'waiting', 10000);
      eq(api.record(key) && api.record(key).status, 'waiting', 'Codex: a turn waits for the user to approve a command');
      const before = starts().length;
      const wa = await runTask(s, 'codex', id, link, { name: 'Waits' });
      eq([wa.run && wa.run.outcome, String((wa.run && wa.run.reason) || '').split(':')[0]], ['waiting-approval', 'waiting-approval'], 'Codex: a conversation waiting for an approval is not sent to');
      eq(starts().length, before, 'Codex: no turn was started for it');
      const ask = heard.find((ev) => ev && ev.type === 'permission');
      if (ask) c2.respondPermission(ask.requestId, 'allowOnce'); else bad('Codex: the approval was not asked in the window');
      await asked;
      await until(() => api.record(key) && api.record(key).status === 'idle', 10000);
      c2.dispose();
      await w.dispose();
      w = null;

      /* The folder now another one: paused. */
      fs.unlinkSync(link);
      fs.symlinkSync(dirB, link);
      const fc = await runTask(s, 'codex', id, link, { name: 'Moved', before: (tid) => {
        const t = JSON.parse(fs.readFileSync(path.join(s.d.base, 'schedules', 'tasks', `${tid}.json`), 'utf8'));
        s.part().scheduler.update({ id: tid, revision: t.revision, patch: { trust: { trusted: false, realPath: fs.realpathSync(dirA), at: 1 } } }, { kind: 'user' });
      } });
      eq([fc.run && fc.run.outcome, String((fc.run && fc.run.reason) || '').split(':')[0], fc.state && fc.state.pausedReason], ['skipped', 'folder-changed', 'folder-changed'],
        'Codex: a folder whose real path is not the one the task was made for pauses the task');

      /* A folder the windows do not trust: paused. */
      writeTrust({ base: s.d.base, folder: dirB, trusted: false, writer: {} });
      const ut = await runTask(s, 'codex', id, dirB, { name: 'Untrusted' });
      eq([ut.run && ut.run.outcome, String((ut.run && ut.run.reason) || '').split(':')[0], ut.state && ut.state.pausedReason], ['skipped', 'untrusted', 'untrusted'],
        'Codex: a folder VS Code does not trust pauses the task');

      /* An archived conversation: sent to, as archiving changes only its place in the session list and when the list deletes it. */
      const sessionStore = require(path.join(root, 'src', 'session-store.js'));
      const st = sessionStore.createStore({ key: '0123456789abcdef' });
      st.archive([['codex', id]], true);
      const marked = await until(() => { st.flush(); return sessionStore.archivedIn().has(sessionStore.storeKey('codex', id)); }, 5000);
      eq(!!marked, true, 'Codex: (a window\'s session list marks the conversation archived)');
      const sentBefore = starts().filter((x) => textOf(x).includes('Scheduled task')).length;
      const ar = await runTask(s, 'codex', id, dirA, { name: 'Archived' });
      eq([ar.run && ar.run.outcome, ar.run && ar.run.conversationKey, ar.state && ar.state.status, starts().filter((x) => textOf(x).includes('Scheduled task')).length - sentBefore],
        ['done', key, 'active', 1], `Codex: an archived conversation is sent the prompt as any other, and the task goes on${ar.run && ar.run.outcome !== 'done' ? ` (${ar.run.reason})` : ''}`);
      st.archive([['codex', id]], false);
      st.flush();
    } catch (e) { bad(`Codex: ${(e && e.stack) || e}`); }
    finally {
      if (w) await w.dispose().catch(() => {});
      await s.host.close({}).catch(() => {});
    }
  }

  /* ---------- OpenCode, no window ---------- */
  {
    const s = setup('opencode');
    let w = null;
    try {
      eq(await s.host.listen(), { listening: true }, 'OpenCode: the host listens');
      const cwd = tmp('sched-opencode-cwd');
      w = s.window();
      const c = await w.createSession(cwd, { engine: 'opencode' });
      const id = c.id, key = `opencode:${id}`;
      await c.history();
      await c.send('hello');
      c.dispose();
      await w.dispose();
      w = null;
      await until(() => !s.host.records.has(key), 15000);
      const sentAt = Date.now();
      const evs = [];
      const dsub = s.api().onEvent((x) => { if (x && x.key === key && x.ev && x.ev.type === 'userMessage') evs.push({ head: String(x.ev.text || '').slice(0, 40), at: Number(x.ev.at) || 0 }); });
      const r = await runTask(s, 'opencode', id, cwd);
      dsub.dispose();
      const timerAt = (evs.find((x) => x.head.startsWith('[Scheduled task')) || {}).at || 0;
      eq([r.run && r.run.outcome, r.run && r.run.conversationKey], ['done', key], 'OpenCode: with no window the slot sends the prompt and the run ends done');
      eq(String((r.run && r.run.summary) || '').startsWith('you said [Scheduled task "Morning triage"'), true, 'OpenCode: the summary is its reply, to the message under the task\'s first line');
      eq(s.host.records.get(key) ? s.host.records.get(key).lastTurnByUser : 'let go', false, 'OpenCode: the turn is not the user\'s');
      /* The stand-in gives the messages of a history it loads again the time it loads them, so the user's own message
         is placed by that, not by when it was typed: what counts is that the task's message is not taken for it. */
      const row = s.api().sessions().find((x) => x.sessionId === id);
      eq([timerAt > sentAt, !!row && row.lastUserAt > 0 && row.lastUserAt < timerAt], [true, true], 'OpenCode: lastUserAt is not the time of the task\'s message');
    } catch (e) { bad(`OpenCode: ${(e && e.stack) || e}`); }
    finally {
      if (w) await w.dispose().catch(() => {});
      await s.host.close({}).catch(() => {});
    }
  }

  /* ---------- engines that could not be loaded with no window ---------- */
  {
    const base = tmp('sched-noload');
    const d = dirs(path.join(base, 'agent-tower'));
    let part = null;
    let answer = { failed: { reason: 'env-failed', detail: 'the login shell did not answer in 15 s' } };
    const factory = schedules.create({ base: d.base, dirs: d, info: {}, log: () => {}, now: clock, deliver: { settleMs: 0, pollMs: 100 } });
    const host = createHost({ d, version: 't', log: () => {}, idleHostMs: 600000, noWindowWaitMs: 600000,
      makeBackend: () => createBackend({ engines: {}, log: () => {} }), noWindowConfigure: async () => answer,
      modules: [(api) => { part = factory(api); return part; }], onExit: () => {} });
    try {
      await host.listen();
      writeJson(path.join(d.base, 'schedules', 'enabled.json'), { format: 1, writer: {}, enabled: true });
      const s = { part: () => part, d };
      const sid = '00000000-0000-4000-8000-0000000000aa';
      const f = await runTask(s, 'claude', sid, '', { name: 'No engines' });
      eq([f.run && f.run.outcome, f.run && f.run.reason], ['failed', 'env-failed: the login shell did not answer in 15 s'], 'loading the engines with no window failed: the run fails, env-failed');
    } catch (e) { bad(`no engines: ${(e && e.stack) || e}`); }
    finally { await host.close({}).catch(() => {}); }

    const base2 = tmp('sched-incomplete');
    const d2 = dirs(path.join(base2, 'agent-tower'));
    let part2 = null;
    const factory2 = schedules.create({ base: d2.base, dirs: d2, info: {}, log: () => {}, now: clock, deliver: { settleMs: 0, pollMs: 100 } });
    answer = { params: { engines: {} }, incomplete: [{ engine: 'claude', missing: ['CLAUDE_CODE_USE_BEDROCK'] }] };
    const host2 = createHost({ d: d2, version: 't', log: () => {}, idleHostMs: 600000, noWindowWaitMs: 600000,
      makeBackend: () => createBackend({ engines: {}, log: () => {} }), noWindowConfigure: async () => answer,
      modules: [(api) => { part2 = factory2(api); return part2; }], onExit: () => {} });
    try {
      await host2.listen();
      writeJson(path.join(d2.base, 'schedules', 'enabled.json'), { format: 1, writer: {}, enabled: true });
      const sid = '00000000-0000-4000-8000-0000000000ab';
      const f = await runTask({ part: () => part2, d: d2 }, 'claude', sid, '', { name: 'Short of a variable' });
      eq([f.run && f.run.outcome, String((f.run && f.run.reason) || '').split(':')[0], /CLAUDE_CODE_USE_BEDROCK/.test((f.run && f.run.reason) || '')], ['failed', 'env-incomplete', true],
        'engines loaded with no window short of what the conversation\'s engine needs: the run fails, env-incomplete, naming it');
    } catch (e) { bad(`incomplete: ${(e && e.stack) || e}`); }
    finally { await host2.close({}).catch(() => {}); }
  }
};
