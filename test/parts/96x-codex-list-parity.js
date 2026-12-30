// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The Codex engine's session list rows and conversations: sub-agents and the runs Codex starts
 * for a conversation, which Codex lists only as its descendants; a rename of a conversation in Codex's archive that puts
 * it back there; a turn running in another process; a lock taken elsewhere told at once; the tool names of approvals as
 * Codex's hooks name them; the process of a command Codex left running, its stop and the row's hover; which Codex
 * build the protocol was checked against; a held conversation's history read through the conversation host and its
 * release told when its lock goes; a change another process makes to Codex's files; and the reading of /proc that
 * the windows share. Against the stand-in app-server with test/fake-codex/list-parity.js, with
 * processes as stand-ins under a folder in place of /proc.
 */
const fs = require('fs');
const path = require('path');
const { readJsonLines } = require('../lib/jsonl');
const { fakePid } = require('../lib/fake-pids');
const { withScansHere } = require('../lib/scan-here');

const checks = async ({ eq, bad, tmp, root, wait }) => {
  const dir = path.join(root, 'src', 'engines', 'codex');
  const { createEngine } = require(path.join(dir, 'index.js'));
  const fakeServer = path.join(root, 'test', 'fake-codex-app-server.js');
  const extra = path.join(root, 'test', 'fake-codex', 'list-parity.js');
  const section = async (name, fn) => { try { await fn(); } catch (e) { bad(`${name} threw: ${(e && e.stack) || e}`); } };
  const until = async (fn, ms = 5000) => { for (let t = 0; t < ms && !fn(); t += 20) await wait(20); return fn(); };

  const top = tmp('codex-list-parity');
  fs.mkdirSync(path.join(top, 'proj'), { recursive: true });
  const proj = fs.realpathSync.native(path.join(top, 'proj'));
  const home = path.join(top, 'codex-home');
  const lockDir = path.join(home, 'thread-writer-locks');
  fs.mkdirSync(lockDir, { recursive: true });
  const proc = path.join(top, 'proc');
  fs.mkdirSync(proc, { recursive: true });
  /* The stand-in processes are made up (test/lib/fake-pids.js), all but the one at the app-server's real id: the engine
     leaves its own app-servers out of a conversation's holders and takes what runs under one as Codex's own, so a
     made-up process with the id of one of those would be read as something else. FP(10) is this window's extension
     host. */
  const FP = fakePid;
  /* A stand-in process: its name, parent, command line and environment. */
  const fakeProc = (pid, ppid, comm, argv, env = []) => {
    const d = path.join(proc, String(pid));
    fs.mkdirSync(d, { recursive: true });
    fs.writeFileSync(path.join(d, 'stat'), `${pid} (${comm}) S ${ppid} ${pid} ${pid} 0 0`);
    fs.writeFileSync(path.join(d, 'cmdline'), `${argv.join('\0')}\0`);
    fs.writeFileSync(path.join(d, 'environ'), env.length ? `${env.join('\0')}\0` : '');
  };
  /* The lock list with `pid` holding the lock file of each [pid, id], which is made. */
  const locks = (...held) => {
    const lines = held.map(([pid, id], n) => {
      const f = path.join(lockDir, `${id}.lock`);
      if (!fs.existsSync(f)) fs.writeFileSync(f, '');
      const st = fs.statSync(f, { bigint: true });
      const major = ((st.dev >> 8n) & 0xfffn) | ((st.dev >> 32n) & ~0xfffn);
      const minor = (st.dev & 0xffn) | ((st.dev >> 12n) & ~0xffn);
      return `${n + 1}: FLOCK  ADVISORY  WRITE ${pid} ${major.toString(16)}:${minor.toString(16).padStart(2, '0')}:${st.ino} 0 EOF`;
    });
    fs.writeFileSync(path.join(proc, 'locks'), lines.length ? `${lines.join('\n')}\n` : '');
  };
  locks();

  const id = (n) => `01a2dddd-0000-7000-8000-${String(n).padStart(12, '0')}`;
  const P = id(1), K = id(2), G = id(3), RV = id(4), A = id(5), AK = id(6), EX = id(7), TU = id(8), TD = id(9), LW = id(10);
  const t = (n, more = {}) => ({ id: n, sessionId: n, preview: `Thread ${n.slice(-2)}`, name: null, cwd: proj, createdAt: 1797000000, updatedAt: 1797000100 + Number(n.slice(-2)),
    recencyAt: 1797000090, status: { type: 'notLoaded' }, source: 'vscode', modelProvider: 'test', model: 'gpt-test', ...more });
  const spawn = (parent, nickname, ancestor) => ({ source: { subAgent: { thread_spawn: { parent_thread_id: parent, depth: 1, agent_nickname: nickname } } },
    agentNickname: nickname, parentThreadId: parent, ancestor });
  const ended = (n) => [{ id: `turn-${n}`, status: 'completed', startedAt: 1797000050, completedAt: 1797000060, items: [] }];
  const fixture = {
    threads: [
      t(P, { name: 'Parent', updatedAt: 1797000300 }),
      t(K, spawn(P, 'Mill', P)),
      t(G, spawn(K, 'Tern', P)),
      t(RV, { source: { subAgent: { other: 'guardian' } }, parentThreadId: P, ancestor: P }),
      t(A, { name: 'Old work', archived: true }),
      t(AK, { ...spawn(A, 'Wren', A), archived: true }),
      t(EX, { source: 'exec' }),
      t(TU, { name: 'In the terminal, running' }),
      t(TD, { name: 'In the terminal, idle' }),
      t(LW, { name: 'Opened elsewhere later' }),
    ],
    turns: {},
    terminals: {},
  };
  for (const th of fixture.threads) fixture.turns[th.id] = ended(th.id);
  fixture.turns[TU] = [{ id: 'turn-run', status: 'interrupted', startedAt: 1797000200, completedAt: null, items: [] }, ...ended(TU)];
  const file = path.join(top, 'threads.json');
  const save = (d) => { fs.writeFileSync(`${file}.new`, JSON.stringify(d)); fs.renameSync(`${file}.new`, file); };
  const load = () => JSON.parse(fs.readFileSync(file, 'utf8'));
  save(fixture);
  const logFile = path.join(top, 'requests.jsonl');
  const requests = () => { try { return readJsonLines(logFile); } catch (_) { return []; } };
  const sent = (method) => requests().filter((q) => q.method === method).map((q) => q.params);
  const env = { FAKE_CODEX_EXTRA: extra, FAKE_CODEX_LP: file, FAKE_CODEX_LOG: logFile, CODEX_HOME: home };
  const lines = [];
  const make = (more = {}) => createEngine({ listReuseMs: 0,  log: (l) => lines.push(l), channels: () => [{ name: 'Test', program: process.execPath, args: [fakeServer], env }],
    env: { ...process.env, CODEX_HOME: home }, storageDir: path.join(top, 'store'), proc, hostPid: FP(10), listScanMs: 600000, watchMs: 600000, outsidePollMs: 100, leftRowMs: 100, ...more });
  const engine = make();
  const events = [];
  engine.onDidChangeSessions((ev) => events.push({ at: Date.now(), ...ev }));
  const byId = (rows) => new Map(rows.map((r) => [r.id, r]));
  try {
    await section('sub-agents and the runs Codex starts for a conversation', async () => {
      const rows = byId(await engine.listSessions({ folders: [proj] }));
      const r = (x) => rows.get(x) || {};
      eq([[r(K).kind, r(K).parentId, r(K).title], [r(G).kind, r(G).parentId, r(G).title], [r(RV).kind, r(RV).parentId], [r(AK).kind, r(AK).parentId, r(AK).title]],
        [['subagent', P, 'Mill'], ['subagent', K, 'Tern'], ['background', P], ['subagent', A, 'Wren']],
        'a sub-agent is listed by its nickname under the conversation that started it, one it started under it, an approval review as a background run, and a sub-agent of a conversation Codex archived too');
      const asked = sent('thread/list').filter((q) => q.ancestorThreadId);
      eq([asked.some((q) => q.ancestorThreadId === P && q.archived !== true), asked.some((q) => q.ancestorThreadId === A && q.archived === true),
        asked.some((q) => [K, G, RV, AK].includes(q.ancestorThreadId))], [true, true, false],
        'Codex is asked for the descendants of each conversation a person started, the archived ones of one it archived, and not for those of a sub-agent');
      await engine.listSessions({ folders: [proj] });
      const again = sent('thread/list').filter((q) => q.ancestorThreadId).length;
      const d = load();
      d.threads.find((x) => x.id === P).updatedAt = 1797000400;
      save(d);
      await engine.listSessions({ folders: [proj] });
      const after = sent('thread/list').filter((q) => q.ancestorThreadId);
      eq([again - asked.length, after.slice(again).map((q) => q.ancestorThreadId)], [0, [P]],
        'a conversation that has not changed is not asked again; one written since is');
    });

    await section('a rename of a conversation in Codex\'s archive', async () => {
      const before = requests().length;
      await engine.renameSession(A, 'Old work, renamed');
      const order = requests().slice(before).filter((q) => q.params && q.params.threadId === A).map((q) => q.method);
      const a = load().threads.find((x) => x.id === A);
      eq([order, a.archived, a.name], [['thread/name/set', 'thread/unarchive', 'thread/name/set', 'thread/archive'], true, 'Old work, renamed'],
        'it comes out of Codex\'s archive for the rename and goes back once named, so that Codex\'s own list still has it archived');
      const d = load();
      d.archiveFails = true;
      save(d);
      const said = await engine.renameSession(A, 'Old work, again').then(() => '', (e) => String(e.message));
      const d2 = load();
      eq([/^Renamed, but Codex did not put it back in its archive/.test(said), d2.threads.find((x) => x.id === A).archived], [true, false],
        'when Codex does not archive it again, the rename says so');
      d2.archiveFails = false;
      d2.threads.find((x) => x.id === A).archived = true;
      save(d2);
    });

    await section('a turn running in another process', async () => {
      fakeProc(FP(7101), 1, 'codex', ['/usr/bin/codex', 'exec', 'resume', EX, 'Run it']);
      fakeProc(FP(7102), 1, 'codex', ['/usr/bin/codex', 'resume', TU]);
      fakeProc(FP(7103), 1, 'codex', ['/usr/bin/codex', 'resume', TD]);
      locks([FP(7101), EX], [FP(7102), TU], [FP(7103), TD]);
      await wait(300);
      const rows = byId(await engine.listSessions({ folders: [proj] }));
      const view = (x) => { const r = rows.get(x) || {}; return [r.status, (r.elsewhere || []).map((e) => [e.kind, e.running])]; };
      eq([view(EX), view(TU), view(TD)], [['working', [['exec', true]]], ['working', [['other', true]]], ['idle', [['other', false]]]],
        'a `codex exec` holding a conversation runs a turn in it; another holder runs one while the newest turn has no end, and the row is working then');
      locks();
    });

    await section('a lock taken elsewhere is told at once', async () => {
      const t0 = Date.now();
      fs.writeFileSync(path.join(lockDir, `${LW}.lock`), '');
      const taken = await until(() => events.some((ev) => ev.sessionId === LW && ev.at >= t0), 3000);
      const t1 = Date.now();
      fs.unlinkSync(path.join(lockDir, `${LW}.lock`));
      const gone = await until(() => events.some((ev) => ev.sessionId === LW && ev.at >= t1), 3000);
      eq([taken, gone], [true, true], 'the list is told when Codex makes a conversation\'s lock file and when it removes it, without waiting for the next look at the holders');
    });

    await section('a conversation another process holds', async () => {
      fakeProc(FP(7102), 1, 'codex', ['/usr/bin/codex', 'resume', TU]);
      locks([FP(7102), TU]);
      const refused = await engine.session(TU, {}).then(() => null, (e) => e);
      const history = engine.remoteCalls.includes('readHistory') ? await engine.readHistory(TU).then((h) => Array.isArray(h), () => false) : false;
      const t0 = Date.now();
      locks();
      fs.unlinkSync(path.join(lockDir, `${TU}.lock`));
      const released = await until(() => events.find((ev) => ev.sessionId === TU && ev.released === true && ev.at >= t0), 3000);
      eq([refused && refused.code, history, !!released], ['elsewhere', true, true],
        'a window reaches readHistory() through the conversation host to draw a held conversation, and it is told the conversation is released as soon as Codex removes its lock, not at the next watch');
    });

    await section('a change another process makes to Codex\'s files', async () => {
      await engine.listSessions({ folders: [proj] });
      await wait(250);
      const t0 = Date.now();
      fs.appendFileSync(path.join(home, 'session_index.jsonl'), `${JSON.stringify({ id: TD, thread_name: 'Renamed in the terminal', updated_at: new Date().toISOString() })}\n`);
      const told = await until(() => events.find((ev) => !ev.sessionId && ev.at >= t0), 3000);
      eq(!!told, true, 'a rename the terminal interface writes to session_index.jsonl makes the list read Codex again');
    });

    await section('the reading of /proc the windows share', async () => {
      fakeProc(FP(7301), 1, 'bash', ['/bin/bash', 'nightly.sh'], [`CODEX_THREAD_ID=${P}`]);
      await wait(150);
      const t0 = Date.now();
      await engine.listSessions({ folders: [proj] });
      await until(() => events.find((ev) => !ev.sessionId && ev.at >= t0 && fs.existsSync(path.join(top, 'store', 'left-running'))), 3000);
      const row = byId(await engine.listSessions({ folders: [proj] })).get(P) || {};
      const other = make({ proc: path.join(top, 'proc-empty'), leftRowMs: 60000 });
      fs.mkdirSync(path.join(top, 'proc-empty'), { recursive: true });
      try {
        const there = byId(await other.listSessions({ folders: [proj] })).get(P) || {};
        eq([row.hover, row.leftRunning, there.hover, there.leftRunning],
          [['A command it detached is still running'], { detached: 1, codexExec: 0, workers: 0, sessions: 0, commands: 0 }, ['A command it detached is still running'], { detached: 1, codexExec: 0, workers: 0, sessions: 0, commands: 0 }],
          'a conversation open in no window here has its row say what it left running, and another window takes the reading this one shared rather than reading /proc itself');
      } finally { await other.dispose(); }
    });

    await section('a conversation Codex never kept', async () => {
      const NOTHING = 'nothing of Codex\'s: it was never sent a message, so Codex keeps no record of it';
      const plans = path.join(top, 'plans');
      const rollouts = path.join(top, 'rollouts');
      fs.mkdirSync(plans, { recursive: true });
      fs.mkdirSync(rollouts, { recursive: true });
      const U = id(20);
      const d = load();
      d.unkept = [U];
      d.rolloutDir = rollouts;
      save(d);
      fs.writeFileSync(path.join(plans, `${U}.json`), '{}');
      const said = await engine.describeDeletion([U], { planDir: plans });
      const deleted = await engine.deleteSession(U).then(() => 'deleted', (e) => String(e && e.message));
      eq([said.map((x) => x.what), deleted], [[`${NOTHING}; and the work plan`], 'deleted'],
        'Delete... says Codex keeps nothing of a conversation it never wrote down once its app-server has gone (thread not loaded), with the work plan it does remove, and deleting it is done, with nothing to delete');

      /* One this window started and sent nothing, its app-server still running: Codex names a file that is not there. */
      const fresh = await engine.createSession(proj);
      fs.writeFileSync(path.join(plans, `${fresh.id}.json`), '{}');
      const before = await engine.describeDeletion([fresh.id], { planDir: plans });
      const kept = await engine.createSession(proj);
      fs.writeFileSync(path.join(rollouts, `rollout-${kept.id}.jsonl`), '0123456789\n');
      const written = await engine.describeDeletion([kept.id], { planDir: plans });
      fresh.dispose();
      const asked = sent('thread/delete').length;
      const gone = await engine.deleteSession(fresh.id).then(() => 'deleted', (e) => String(e && e.message));
      eq([before.map((x) => x.what), written.map((x) => x.what), gone, sent('thread/delete').slice(asked).map((q) => q.threadId)],
        [[`${NOTHING}; and the work plan`], ['the rollout (11\u00a0B)'], 'deleted', [fresh.id]],
        'one started here and sent no message, whose file Codex names but has not written, is said to have nothing of Codex\'s, and is deleted after it is closed; one whose file is there has its record and size');
      kept.dispose();
      /* One Codex names no file for is taken as kept, its size unknown. */
      const unnamed = await engine.describeDeletion([P], {});
      eq(unnamed.map((x) => x.what), ['the rollout and 3 sub-agent conversations (0\u00a0B)'],
        'one Codex names no file for is not said to have nothing of Codex\'s');

      /* Codex says it has no record of one whose file it still names on disk: that is not taken as deleted. */
      const S = id(21);
      const file = path.join(rollouts, `rollout-${S}.jsonl`);
      fs.writeFileSync(file, '{}\n');
      const d2 = load();
      d2.threads.push(t(S, { name: 'Still on disk', archived: true, path: file }));
      d2.strayDelete = [S];
      save(d2);
      const refused = await engine.deleteSession(S).then(() => 'deleted', (e) => String(e && e.message));
      eq(/^no rollout found/.test(refused), true, 'a delete Codex answers with no rollout found, for a conversation whose file it still names on disk, fails with Codex\'s words');
    });

    let conv = null;
    await section('the tool names of approvals', async () => {
      conv = await engine.createSession(proj);
      const evs = [];
      conv.on((ev) => {
        evs.push(ev);
        if (ev.type === 'permission') { ev.waiting = conv.waitingTool; conv.respondPermission(ev.requestId, 'allowOnce'); }
      });
      for (const text of ['approve', 'stdin', 'grant']) {
        const n = evs.filter((e) => e.type === 'turnEnd').length;
        await conv.send(text);
        await until(() => evs.filter((e) => e.type === 'turnEnd').length > n);
      }
      eq(evs.filter((e) => e.type === 'permission').map((e) => [e.request.tool, e.waiting]),
        [['Bash', 'Bash'], ['write_stdin', 'write_stdin'], ['request_permissions', 'request_permissions']],
        'an approval names its tool as Codex\'s PermissionRequest hook does: a command Bash, input to a running one write_stdin, more permissions request_permissions');
    });

    await section('a command Codex left running', async () => {
      if (!conv) { bad('no conversation to run it in'); return; }
      const server = conv._server.pid;
      fakeProc(server, 1, 'codex', ['/usr/bin/codex', 'app-server']);
      fakeProc(FP(7201), server, 'bash', ['/bin/bash', '-c', 'sleep 30; echo late'], [`CODEX_THREAD_ID=${conv.id}`]);
      fakeProc(FP(7202), server, 'bash', ['/bin/bash', '-c', 'sleep 30; echo late'], ['CODEX_THREAD_ID=01a2dddd-0000-7000-8000-0000000000ff']);
      fakeProc(FP(7203), FP(7201), 'sleep', ['sleep', '30'], [`CODEX_THREAD_ID=${conv.id}`]);
      const d = load();
      d.terminals[conv.id] = [{ itemId: 'lc1', processId: '7', command: 'sleep 30; echo late', cwd: proj, osPid: null, cpuPercent: null, rssKb: null }];
      save(d);
      const evs = [];
      conv.on((ev) => evs.push(ev));
      await conv.send('leave');
      const bg = await until(() => evs.find((e) => e.type === 'background' && e.status === 'running' && e.pid), 3000);
      const work = conv.backgroundWork();
      const row = byId(await engine.listSessions({ folders: [proj] })).get(conv.id) || {};
      eq([bg && bg.pid, work.map((w) => [w.id, w.pid]), row.hover], [FP(7201), [['lc1', FP(7201)]], ['A background command is still running']],
        'Codex names no process for it, and the one it runs for this conversation under its app-server is found; the conversation\'s row says what it left running');
      const status = (await engine.statusRows()).find((l) => /^Commands Codex still runs/.test(l)) || '';
      const stopped = await conv.stopBackground('lc1');
      eq([status.includes(`sleep 30; echo late (pid ${FP(7201)}, since`), stopped.ok, sent('thread/backgroundTerminals/terminate').map((q) => q.processId)], [true, true, ['7']],
        'Show Status names its process, and Stop asks Codex to end it');
    });

    await section('the build the protocol was checked against', async () => {
      const pc = require(path.join(dir, 'protocol-check.js'));
      const fixtureBuild = JSON.parse(fs.readFileSync(path.join(root, 'test', 'codex-protocol.json'), 'utf8')).codex;
      eq([pc.CHECKED_BUILD, pc.versionOf({ userAgent: 'agent_tower/0.177.4 (Linux 6.1; x86_64) vscode/1.150' }), pc.versionOf({ userAgent: 'odd' })],
        [fixtureBuild, '0.177.4', ''], 'the build is the one of the protocol fixture the latest-Codex check last wrote, and is read from initialize\'s userAgent');
      const d = load();
      d.userAgent = 'codex_vscode/0.150.2 (Linux 6.1; x86_64) unknown';
      save(d);
      const other = make();
      try {
        const c1 = await other.createSession(proj);
        const c2 = await other.createSession(proj);
        const got = other.protocolCheck();
        const line = (await other.statusRows()).find((l) => /^Codex protocol/.test(l));
        eq([got, lines.filter((l) => /Codex 0\.150\.2 is not the build/.test(l)).length, line],
          [{ checked: fixtureBuild, channels: [{ channel: 'Test', version: '0.150.2', checked: false }] }, 1,
            `Codex protocol: checked against Codex ${fixtureBuild}; Test runs 0.150.2, NOT the checked build`],
          'a Codex of another build is said once in the log and in Show Status, and turns nothing off');
        c1.dispose(); c2.dispose();
      } finally {
        await other.dispose();
        delete d.userAgent;
        save(d);
      }
    });
    if (conv) conv.dispose();
  } finally {
    await engine.dispose();
  }
};

module.exports = withScansHere(checks, ['codexThreads', 'codexCommands']);
