// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The Claude Code engine's account of the processes that have a conversation open and of its `claude --bg` sessions
 * (src/engines/claude/index.js, sessions.js, processes.js, background.js, follow.js), and its temporary conversations
 * (temporary.js): each process on a list row with its pid, start and place, the engine's own among them; an ended
 * session whose cost may still come, and one whose cost never came; the sessions an earlier process started, given to
 * the listeners of a conversation opened again before its program starts; deleting a temporary conversation; and the
 * title of a conversation whose first message a supervisor passed on. Against the stand-in program of
 * 96b-engine-claude.js, with made-up ids, in Claude Code folders of the check's own.
 */
const fs = require('fs');
const path = require('path');
const childProcess = require('child_process');

module.exports = async ({ eq, tmp, wait, root }) => {
  const C = path.join(root, 'src', 'engines', 'claude');
  const S = require(path.join(C, 'sessions.js'));
  const B = require(path.join(C, 'background.js'));
  const F = require(path.join(C, 'follow.js'));
  const { createEngine } = require(path.join(C, 'index.js'));
  const { createProcesses, startOf } = require(path.join(C, 'processes.js'));
  const supervisorLine = require(path.join(root, 'src', 'supervisor-line.js'));
  const messageLine = require(path.join(root, 'src', 'message-line.js'));
  const { fakeProgram } = require('./96b-engine-claude.js');
  const ID = (n) => `${String(n).padStart(8, '0')}-7777-4888-9999-${String(n).padStart(12, '0')}`;
  const line = (o) => JSON.stringify(o) + '\n';
  const kids = [];
  /* A process to stand for one that has a conversation open; without the variables that name a terminal, so that the
     place a terminal's process gets is the same wherever the checks run. */
  const plainEnv = Object.fromEntries(Object.entries(process.env).filter(([k]) => !['TERM_PROGRAM', 'TMUX', 'TMUX_PANE', 'STY'].includes(k)));
  const kid = () => { const k = childProcess.spawn(process.execPath, ['-e', 'setTimeout(() => {}, 120000)'], { stdio: 'ignore', env: plainEnv }); kids.push(k); return k.pid; };
  const until = async (f, ms = 10000, step = 25) => { const end = Date.now() + ms; for (;;) { const v = await f(); if (v || Date.now() > end) return v; await wait(step); } };

  const fakeDir = tmp('procs-fake');
  const fake = path.join(fakeDir, 'fake-claude.js');
  fs.writeFileSync(fake, `'use strict';\n(${fakeProgram.toString()})();\n`);
  const chan = { name: 'Fake', program: process.execPath, args: [fake], env: { FAKE_CHANNEL: 'Fake' } };
  const setup = (name) => {
    const config = tmp(`procs-config-${name}`);
    fs.mkdirSync(path.join(config, 'sessions'), { recursive: true });
    const cwd = tmp(`procs-cwd-${name}`);
    const pdir = path.join(config, 'projects', S.projectName(cwd));
    fs.mkdirSync(pdir, { recursive: true });
    const env = { ...process.env, CLAUDE_CONFIG_DIR: config };
    for (const k of ['CLAUDECODE', 'CLAUDE_CODE_SESSION_ID', 'CLAUDE_CODE_ENTRYPOINT']) delete env[k];
    const store = tmp(`procs-store-${name}`);
    const logged = [];
    return { config, cwd, pdir, env, store, logged, engine: () => createEngine({ env, storageDir: store, channels: () => [chan], log: (l) => logged.push(l) }) };
  };
  /* A transcript with one typed message and a reply, written at `at`. */
  const transcript = (dir, id, cwd, text = 'Hello', at = '2026-12-05T10:00:00.000Z') => {
    const file = path.join(dir, `${id}.jsonl`);
    fs.writeFileSync(file, line({ parentUuid: null, isSidechain: false, cwd, sessionId: id, version: '2.1.346', entrypoint: 'cli', type: 'user',
      message: { role: 'user', content: text }, uuid: `${id.slice(0, 8)}-aaaa-4aaa-8aaa-000000000001`, timestamp: at, origin: { kind: 'human' } })
      + line({ parentUuid: `${id.slice(0, 8)}-aaaa-4aaa-8aaa-000000000001`, isSidechain: false, cwd, sessionId: id, version: '2.1.346', entrypoint: 'cli', type: 'assistant',
        message: { role: 'assistant', model: 'claude-fake-1', content: [{ type: 'text', text: 'Done.' }], stop_reason: 'end_turn' }, uuid: `${id.slice(0, 8)}-aaaa-4aaa-8aaa-000000000002`, timestamp: at }));
    return file;
  };
  const engines = [];

  try {
    /* ---------- each process on a list row ---------- */
    {
      eq([S.processRow({ pid: 5, startedAt: 1000 }, { kind: 'terminal', label: 'a terminal' }), S.processRow({ pid: 6 }, S.HERE, { hostOf: () => 42 }),
        S.processRow({ pid: 7, startedAt: 'x' }, { kind: 'vscode', label: 'another VS Code window' }, { hostOf: () => 0 })],
      [{ pid: 5, startedAt: 1000, kind: 'terminal', label: 'a terminal' }, { pid: 6, startedAt: 0, kind: 'here', label: 'Agent Tower', host: 42 },
        { pid: 7, startedAt: 0, kind: 'vscode', label: 'another VS Code window' }],
      'a process row has its pid, its start (0 when not known), its place, and for one this extension drives the extension host that does');
      eq(S.byStart([{ pid: 3, startedAt: 0 }, { pid: 2, startedAt: 20 }, { pid: 1, startedAt: 10 }, { pid: 0, startedAt: 0 }]).map((p) => p.pid), [1, 2, 0, 3],
        'the processes go oldest first, those whose start is not known last');
    }
    {
      const t = setup('rows');
      const sdir = path.join(t.config, 'sessions');
      const id = ID(1), alone = ID(2);
      transcript(t.pdir, id, t.cwd);
      transcript(t.pdir, alone, t.cwd);
      const record = (pid, sid, o) => fs.writeFileSync(path.join(sdir, `${pid}.json`), JSON.stringify({ pid, sessionId: sid, cwd: t.cwd, ...(startOf(pid) ? { procStart: startOf(pid) } : {}), ...o }));
      const e = t.engine();
      engines.push(e);
      const c = await e.session(id, { cwd: t.cwd });
      /* The engine starts no process on a conversation open elsewhere: its own starts first, the others after it. */
      await c.send('hi');
      const term = kid(), aside = kid(), host = kid();
      const now = Date.now();
      record(term, id, { kind: 'interactive', entrypoint: 'cli', status: 'idle', startedAt: now - 60000 });
      record(aside, id, { kind: 'interactive', entrypoint: 'sdk-cli', status: 'idle', startedAt: now - 30000 });
      /* The engine of another window, whose extension host still runs, started `aside`. */
      createProcesses({ dir: t.store, host }).started(aside, id);
      const rows = await e.listSessions({ folders: [t.cwd] });
      const row = rows.find((r) => r.id === id) || {};
      const procs = (row.procs || []).map((p) => [p.pid, p.kind, p.label, p.host || 0, p.startedAt > 0]);
      eq([row.processes, procs], [3, [[term, 'terminal', 'a terminal', 0, true], [aside, 'vscode', 'another VS Code window', host, true], [c.pid(), 'here', 'Agent Tower', process.pid, true]]],
        'a row lists each process that has the conversation open, oldest first: a terminal, a process another window drives with that window\'s extension host, and the one this engine runs, with when it started');
      eq([(row.procs || []).find((p) => p.pid === term).startedAt, (rows.find((r) => r.id === alone) || {}).procs], [now - 60000, undefined],
        'a process\'s start is its record\'s, and a conversation no process has open has no processes');
      c.dispose();
    }

    /* ---------- the cost of an ended `claude --bg` session ---------- */
    {
      const home = tmp('procs-jobs');
      const SID = ID(20);
      const file = path.join(home, 'projects', 'p', `${SID}.jsonl`);
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, line({ type: 'user', message: { content: 'go' } }));
      const T0 = Date.parse('2026-12-14T05:00:00.000Z');
      let clock = T0;
      const job = (jid, d) => { fs.mkdirSync(path.join(home, 'jobs', jid), { recursive: true }); fs.writeFileSync(path.join(home, 'jobs', jid, 'state.json'), JSON.stringify(d)); };
      fs.mkdirSync(path.join(home, 'sessions'), { recursive: true });
      const live = new Set([5151]);
      fs.writeFileSync(path.join(home, 'sessions', '5151.json'), JSON.stringify({ pid: 5151, kind: 'bg', jobId: '2b2b2b2b', status: 'idle' }));
      job('2b2b2b2b', { state: 'done', name: 'digest', output: { result: 'Written.' }, sessionId: SID, linkScanPath: file, createdAt: new Date(T0 - 60000).toISOString(), lastTerminalAt: new Date(T0).toISOString() });
      job('3c3c3c3c', { state: 'failed', name: 'quick', output: { result: 'No.' }, sessionId: ID(21), createdAt: new Date(T0 - 60000).toISOString(), lastTerminalAt: new Date(T0).toISOString() });
      const J = B.createJobs({ dir: home, now: () => clock, isAlive: (pid) => live.has(pid) });
      const a = J.add('2b2b2b2b'), b = J.add('3c3c3c3c');
      eq([[a.outcome, a.costPending, a.costUsd], [b.outcome, b.costPending, b.costUsd]], [['done', true, undefined], ['failed', true, undefined]],
        'an ended session without a cost yet says its cost may still come (costPending), the one whose process runs and the one whose process is gone');
      live.delete(5151);
      clock = T0 + 1000;
      eq(J.check(), [], 'nothing changes while the cost is looked for');
      fs.appendFileSync(file, line({ type: 'cost-state', totalCostUSD: 0.1234 }));
      clock = T0 + 2000;
      const got = J.check();
      eq(got.map((ev) => [ev.id, ev.costUsd, ev.costPending]), [['2b2b2b2b', 0.1234, undefined]], 'once the transcript has the cost, the session\'s event has it and no longer says costPending');
      clock = T0 + 2000 + 2 * 60000 + 1000;
      const last = J.check();
      eq([last.map((ev) => [ev.id, ev.status, ev.costUsd, ev.costPending]), J.watching(), J.check()], [[['3c3c3c3c', 'done', undefined, undefined]], false, []],
        'a session whose process has been gone a while and left no cost says so once, without costPending, and is no longer looked at');
    }

    /* ---------- the sessions an earlier process started, for a conversation opened again ---------- */
    {
      const home = tmp('procs-recall');
      const SID = ID(30);
      const file = path.join(home, 'projects', 'p', `${SID}.jsonl`);
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, line({ type: 'assistant', message: { content: [{ type: 'tool_use', id: 'toolu_bg1', name: 'Bash', input: { command: 'claude --bg "Write the digest"' } }] } })
        + line({ type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: 'toolu_bg1', content: 'backgrounded · 4d4d4d4d\n  claude attach 4d4d4d4d    open in this terminal' }] } }));
      fs.mkdirSync(path.join(home, 'jobs', '4d4d4d4d'), { recursive: true });
      fs.writeFileSync(path.join(home, 'jobs', '4d4d4d4d', 'state.json'), JSON.stringify({ state: 'done', name: 'digest', intent: 'Write the digest', output: { result: 'DIGEST-OK' },
        createdAt: '2026-12-14T04:00:00.000Z', lastTerminalAt: '2026-12-14T04:05:00.000Z', sessionId: ID(31) }));
      const listeners = new Set();
      const conv = { id: SID, status: 'idle', running: () => false, on(fn) { listeners.add(fn); return () => listeners.delete(fn); }, send: async () => {}, dispose() { listeners.clear(); } };
      const followers = new Map();
      const early = [];
      F.follow(conv, { followers, home: () => home });
      conv.on((ev) => early.push(ev));
      const seen = (list) => list.filter((ev) => ev.type === 'background' && ev.kind === 'session').map((ev) => [ev.id, ev.status, ev.outcome, ev.result, ev.toolId]);
      await until(() => early.length);
      eq(seen(early), [['4d4d4d4d', 'done', 'done', 'DIGEST-OK', 'toolu_bg1']],
        'a conversation opened again, before its program starts, gives its listeners the claude --bg sessions its transcript says it started, with their records\' outcome and result');
      const later = [];
      conv.on((ev) => later.push(ev));
      await until(() => later.length);
      eq(seen(later), seen(early), 'a listener that comes later gets the latest event of each session');
      eq([...followers.get(SID).rows().map((r) => r.value)], ['1 · no cost yet'], 'and Account & usage counts the session again');
      conv.dispose();
      const stale = early.length;
      F.follow(conv, { followers, home: () => home });
      const again = [];
      conv.on((ev) => again.push(ev));
      await until(() => again.length);
      eq([seen(again), early.length], [seen(early), stale], 'after the conversation is let go and taken up again, its next listener gets them again, and the earlier listener nothing');
      const quiet = [];
      const other = { id: ID(32), status: 'idle', running: () => true, on(fn) { quiet.push(fn); return () => {}; }, send: async () => {} };
      F.follow(other, { followers, home: () => home });
      await wait(50);
      eq(quiet.length, 2, 'nothing is looked for while the program runs: it finds the sessions itself');
    }

    /* ---------- temporary conversations ---------- */
    {
      const t = setup('temp');
      const e = t.engine();
      engines.push(e);
      const id = ID(40), held = ID(41);
      const file = transcript(t.pdir, id, t.cwd);
      fs.mkdirSync(path.join(t.pdir, id, 'subagents'), { recursive: true });
      fs.writeFileSync(path.join(t.pdir, id, 'subagents', 'agent-a1.jsonl'), line({ type: 'user', message: { content: 'sub' } }));
      fs.mkdirSync(path.join(t.config, 'file-history', id), { recursive: true });
      fs.writeFileSync(path.join(t.config, 'file-history', id, 'f@v1'), 'x');
      fs.mkdirSync(path.join(t.config, 'debug'), { recursive: true });
      fs.writeFileSync(path.join(t.config, 'debug', `${id}.txt`), 'log');
      const plans = S.planDirOf(t.config);
      fs.mkdirSync(plans, { recursive: true });
      fs.writeFileSync(path.join(plans, `${id}.json`), '{}');
      eq([e.canTemporary(), e.remoteCalls.includes('deleteTemporary'), e.remoteCalls.includes('canTemporary')], [true, true, false],
        'the engine keeps temporary conversations, and a window asks the conversation host to delete one');
      const proj = `projects/${S.projectName(t.cwd)}`;
      const r = await e.deleteTemporary(id);
      eq([r.outcome, r.gone, r.children, r.removed], ['done', false, [], [`${proj}/${id}.jsonl`, `${proj}/${id}`, `file-history/${id}`, `debug/${id}.txt`,
        `plugins/data/${S.PLAN_DATA}/${id}.json`]], 'deleting a temporary conversation removes its transcript and the folder beside it, its file checkpoints, its debug log and its plan, and says what it removed');
      eq([fs.existsSync(file), fs.existsSync(path.join(t.pdir, id)), fs.existsSync(path.join(t.config, 'file-history', id)), fs.existsSync(path.join(plans, `${id}.json`))],
        [false, false, false, false], 'and they are gone');
      transcript(t.pdir, held, t.cwd);
      const pid = kid();
      fs.writeFileSync(path.join(t.config, 'sessions', `${pid}.json`), JSON.stringify({ pid, sessionId: held, cwd: t.cwd, kind: 'interactive', entrypoint: 'cli', status: 'idle' }));
      const refused = await e.deleteTemporary(held);
      eq([refused.outcome, refused.reason, fs.existsSync(path.join(t.pdir, `${held}.jsonl`))], ['refused', 'Not deleted: it is open in a terminal. Close it there first.', true],
        'one another process has open is not deleted');
      eq([(await e.deleteTemporary(ID(42))).outcome, (await e.deleteTemporary(ID(42))).gone, (await e.deleteTemporary('not-an-id')).outcome], ['done', true, 'refused'],
        'one with no transcript counts as deleted, and an id that is not a session id is refused');
    }

    /* ---------- the title of a conversation a supervisor's message began ---------- */
    {
      const t = setup('title');
      const words = 'Look at the failing build\nand fix it.';
      const sent = `${supervisorLine.firstLine({ title: 'Lead', key: ID(98) })}\n${words}`;
      const peer = messageLine.compose({ title: 'Lead', sourceId: 'claude-code', sessionId: ID(98), text: 'Run the checks.' });
      transcript(t.pdir, ID(50), t.cwd, sent);
      transcript(t.pdir, ID(51), t.cwd, peer);
      eq([S.summarize(path.join(t.pdir, `${ID(50)}.jsonl`)).title, S.summarize(path.join(t.pdir, `${ID(51)}.jsonl`)).title, S.wordsOf('Plain words')],
        ['Look at the failing build and fix it.', 'Run the checks.', 'Plain words'],
        'a transcript whose first message a supervisor passed on, or another conversation sent, takes its title from the message without the sender\'s line');
      const e = t.engine();
      engines.push(e);
      const c = await e.createSession(t.cwd, {});
      const sentAt = Date.now();
      await c.send(sent);
      eq(c.title, 'Look at the failing build', 'a new conversation whose first message a supervisor passed on is named after its words');
      const row = (await e.listSessions({ folders: [t.cwd] })).find((r) => r.id === c.id) || {};
      eq([!!row.id, row.createdAt >= sentAt && row.createdAt <= Date.now(), row.lastActiveAt >= row.createdAt], [true, true, true],
        'while its transcript has no message yet, its row began when its first message was sent here, so that it counts as new');
      c.dispose();
    }
  } finally {
    for (const e of engines) { try { await e.dispose(); } catch (_) { /* gone */ } }
    for (const k of kids) { try { k.kill(); } catch (_) { /* gone */ } }
  }
};
