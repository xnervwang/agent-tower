// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The Claude Code engine on a home folder that several machines share (src/engines/claude/machine.js and the modules
 * that read pids from shared records): a conversation another machine has open is open there, and is not started here;
 * a process of another machine in the engine's processes file is not one another window of this machine drives; a
 * `claude --bg` session another machine runs has not died and is not stopped from here; another machine's records are
 * not taken for this machine's workers, scheduler lock or window; and the shared files are replaced whole, through
 * temporary files whose names another machine with the same pid does not use. Another machine's record is one whose
 * pidDomain is not this machine's, with a pid that runs nothing here or with the pid of a process that runs here. In
 * one Claude Code folder and one storage folder of the check's own, with the stand-in program of 96b-engine-claude.js
 * and made-up ids.
 */
const fs = require('fs');
const path = require('path');
const childProcess = require('child_process');
const { withScansHere } = require('../lib/scan-here');

/* Another machine's pid domain, in the form Claude Code gives a record's pidDomain on Linux. */
const THERE = 'linux:fedcba9876543210fedcba9876543210:pid:[4026531836]';
/* Pids no process has here: above Linux's highest, and odd, which no Windows pid is. */
const GONE = 2 ** 22 + 77;
const gone = (n) => GONE + 2 * n;
const AWAY = 'another machine sharing this home folder';

const checks = async ({ eq, tmp, wait, root }) => {
  const C = path.join(root, 'src', 'engines', 'claude');
  const M = require(path.join(C, 'machine.js'));
  const S = require(path.join(C, 'sessions.js'));
  const B = require(path.join(C, 'background.js'));
  const P = require(path.join(C, 'processes.js'));
  const LR = require(path.join(C, 'left-running.js'));
  const ST = require(path.join(C, 'stop.js'));
  const MP = require(path.join(C, 'mapper.js'));
  const { createEngine } = require(path.join(C, 'index.js'));
  const { createSentIds } = require(path.join(C, 'sent-ids.js'));
  const { createChoices } = require(path.join(C, 'choices.js'));
  const { createUnsentIds } = require(path.join(root, 'src', 'engines', 'unsent-ids.js'));
  const { fakeProgram } = require('./96b-engine-claude.js');
  const HERE = M.pidDomain();
  const linux = process.platform === 'linux';
  const ID = (n) => `${String(n).padStart(8, '0')}-6666-4777-8888-${String(n).padStart(12, '0')}`;
  const line = (o) => JSON.stringify(o) + '\n';
  const withTimeout = (p, ms, what) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error(`${what} timed out`)), ms))]);
  const kids = [];
  const engines = [];
  /* A process that runs here, without the variables that name a terminal; `args` end its command line, after `--` so
     that node takes them for the script's rather than its own. */
  const plainEnv = Object.fromEntries(Object.entries(process.env).filter(([k]) => !['TERM_PROGRAM', 'TMUX', 'TMUX_PANE', 'STY'].includes(k)));
  const kid = (args = []) => {
    const k = childProcess.spawn(process.execPath, ['-e', 'setTimeout(() => {}, 120000)', ...(args.length ? ['--', ...args] : [])], { stdio: 'ignore', env: plainEnv });
    kids.push(k);
    return k.pid;
  };

  /* The one Claude Code folder and storage folder every check below works in, as two machines would share them. */
  const config = tmp('other-machine-config');
  const sdir = path.join(config, 'sessions');
  fs.mkdirSync(sdir, { recursive: true });
  const cwd = tmp('other-machine-cwd');
  const pdir = path.join(config, 'projects', S.projectName(cwd));
  fs.mkdirSync(pdir, { recursive: true });
  const env = { ...process.env, CLAUDE_CONFIG_DIR: config };
  for (const k of ['CLAUDECODE', 'CLAUDE_CODE_SESSION_ID', 'CLAUDE_CODE_ENTRYPOINT']) delete env[k];
  const store = tmp('other-machine-store');
  const fakeDir = tmp('other-machine-fake');
  const fake = path.join(fakeDir, 'fake-claude.js');
  fs.writeFileSync(fake, `'use strict';\n(${fakeProgram.toString()})();\n`);
  const log = path.join(fakeDir, 'starts.log');
  const chan = { name: 'Fake', program: process.execPath, args: [fake], env: { FAKE_CHANNEL: 'Fake', FAKE_CLAUDE_LOG: log } };
  const starts = () => (fs.existsSync(log) ? fs.readFileSync(log, 'utf8').trim().split('\n').filter(Boolean).map((x) => JSON.parse(x)).filter((r) => r.args) : []);
  const logged = [];
  const transcript = (id, at = '2026-12-05T10:00:00.000Z', dir = pdir, folder = cwd) => {
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, `${id}.jsonl`), line({ parentUuid: null, isSidechain: false, cwd: folder, sessionId: id, version: '2.1.346', entrypoint: 'cli', type: 'user',
      message: { role: 'user', content: 'Hello' }, uuid: `${id.slice(0, 8)}-aaaa-4aaa-8aaa-000000000001`, timestamp: at, origin: { kind: 'human' } })
      + line({ parentUuid: `${id.slice(0, 8)}-aaaa-4aaa-8aaa-000000000001`, isSidechain: false, cwd: folder, sessionId: id, version: '2.1.346', entrypoint: 'cli', type: 'assistant',
        message: { role: 'assistant', model: 'claude-fake-1', content: [{ type: 'text', text: 'Done.' }], stop_reason: 'end_turn' }, uuid: `${id.slice(0, 8)}-aaaa-4aaa-8aaa-000000000002`, timestamp: at }));
  };
  /* Claude Code's record of process `pid`, written by the machine of `domain` (none: a record without one). */
  const record = (pid, o, domain) => fs.writeFileSync(path.join(sdir, `${pid}.json`), JSON.stringify({ pid, kind: 'interactive', entrypoint: 'cli', status: 'idle', cwd, ...o, ...(domain ? { pidDomain: domain } : {}) }));
  const drop = (pid) => fs.rmSync(path.join(sdir, `${pid}.json`), { force: true });
  const startOf = (pid) => P.startOf(pid);
  const inode = (f) => { try { return fs.statSync(f).ino; } catch (_) { return -1; } };

  /* A temporary file named after this process's pid alone, which another machine with the same pid would also use, is
     in the way of each shared file: a folder of that name, which no file can be written as. */
  const SHARED = ['claude-models.json', 'claude-windows.json', 'claude-sent.json', 'claude-choices.json', 'unsent.json'];
  for (const f of SHARED) {
    fs.mkdirSync(path.join(store, `${f}.${process.pid}.tmp`), { recursive: true });
    fs.writeFileSync(path.join(store, f), '{}');
  }
  const before = Object.fromEntries(SHARED.map((f) => [f, inode(path.join(store, f))]));

  try {
    const e = createEngine({ env, storageDir: store, channels: () => [chan], log: (l) => logged.push(l) });
    engines.push(e);
    const row = async (id) => (await e.listSessions({ folders: [cwd] })).find((r) => r.id === id) || {};
    /* Sends `words` to conversation `c` and resolves with its sendWait event of kind elsewhere, or null. */
    const waitsElsewhere = async (c, words) => {
      const seen = [];
      c.on((ev) => seen.push(ev));
      c.send(words);
      for (const end = Date.now() + 10000; Date.now() < end;) {
        const w = seen.find((ev) => ev.type === 'sendWait' && ev.reason === 'elsewhere');
        if (w) return w;
        await new Promise((r) => setTimeout(r, 50));
      }
      return null;
    };
    const where = async (id) => {
      const r = await row(id);
      return [(r.elsewhere || []).map((p) => [p.kind, p.label, p.detail[0]]), (r.procs || []).map((p) => [p.pid, p.kind, p.label]), await e.runningElsewhere(id)];
    };

    /* ---------- a conversation another machine has open ---------- */
    const id = ID(1), mine = ID(2);
    transcript(id);
    transcript(mine);
    record(gone(0), { sessionId: id }, THERE);
    eq(await where(id), [[['other', AWAY, `pid ${gone(0)}`]], [[gone(0), 'other', AWAY]], AWAY],
      'a conversation that a record of another machine names is open on that machine, though its pid runs nothing here');
    {
      const c = await e.session(id, { cwd });
      const was = starts().length;
      const w = await waitsElsewhere(c, 'hi');
      eq([w && w.where, starts().length - was, c.running()], ['a Claude Code process on another machine that shares this home folder', 0, false],
        'the message waits under a line saying the conversation is open on another machine that shares the home folder, and no process starts here');
      c.dispose();
    }
    drop(gone(0));
    const busy = kid();
    /* That machine's start time, which the process with this pid here does not have. */
    record(busy, { sessionId: id, procStart: '1' }, THERE);
    eq(await where(id), [[['other', AWAY, `pid ${busy}`]], [[busy, 'other', AWAY]], AWAY],
      'a record of another machine whose pid a process here has is still that machine\'s: the process here is not looked at for it');
    {
      const c = await e.session(id, { cwd });
      const was = starts().length;
      const w = await waitsElsewhere(c, 'hi');
      eq([/another machine that shares this home folder/.test((w && w.where) || ''), starts().length - was], [true, 0],
        'nor is it started here then');
      c.dispose();
    }
    drop(busy);
    const d = await e.session(mine, { cwd });
    const ran = await withTimeout(d.send('hi'), 20000, 'the conversation run here');
    const own = d.pid();
    record(own, { sessionId: id }, THERE);
    eq([ran.reason, own > 0, await where(id)], ['endTurn', true, [[['other', AWAY, `pid ${own}`]], [[own, 'other', AWAY]], AWAY]],
      'a record of another machine with the pid of the process this engine runs is that machine\'s, not this engine\'s own');
    /* The same records written by this machine. */
    record(own, { sessionId: id }, HERE);
    const ownHere = (await where(id))[2];
    drop(own);
    record(gone(0), { sessionId: id }, HERE);
    const goneHere = (await where(id))[2];
    drop(gone(0));
    const term = kid();
    record(term, { sessionId: id, ...(startOf(term) ? { procStart: startOf(term) } : {}) }, HERE);
    eq([ownHere, goneHere, await e.runningElsewhere(id)], ['', '', 'a terminal'],
      'this machine\'s records are judged by their pid as before: the engine\'s own process is not elsewhere, a pid that runs nothing is not open, and a terminal\'s is');
    drop(term);

    /* ---------- a process an earlier window of this machine left, with the pid of a record of another machine ---------- */
    if (process.platform !== 'win32') {
      const late = ID(3);
      transcript(late);
      /* Its command line names the conversation, as a claude process's does. */
      const finishing = kid(['--resume', late]);
      P.createProcesses({ dir: store, host: gone(1) }).started(finishing, late);
      const left = P.createProcesses({ dir: store }).left(late);
      record(finishing, { sessionId: late }, THERE);
      const r = await row(late);
      eq([left, (r.elsewhere || []).map((p) => [p.label, p.detail[0]]), await e.runningElsewhere(late)], [[finishing], [[AWAY, `pid ${finishing}`]], AWAY],
        'another machine\'s record is listed though an earlier window of this machine left a process with its pid: that process is this machine\'s, the record is not');
      drop(finishing);
    }

    /* ---------- the processes another window drives ---------- */
    {
      const driven = ID(4), ours = ID(5);
      transcript(driven);
      transcript(ours);
      const host = kid(), p1 = kid(), p2 = kid();
      /* A window of another machine, whose extension host has the pid `host` has here, started a process with p1's pid
         there, and one with a pid that runs nothing here. */
      P.createProcesses({ dir: store, host, domain: THERE }).started(p1, driven);
      P.createProcesses({ dir: store, host, domain: THERE }).started(gone(2), driven);
      /* A window of this machine, with that extension host, started p2. */
      P.createProcesses({ dir: store, host }).started(p2, ours);
      record(p1, { sessionId: driven, ...(startOf(p1) ? { procStart: startOf(p1) } : {}) }, HERE);
      record(p2, { sessionId: ours, ...(startOf(p2) ? { procStart: startOf(p2) } : {}) }, HERE);
      const rows = await e.listSessions({ folders: [cwd] });
      const at = (sid) => ((rows.find((x) => x.id === sid) || {}).elsewhere || []).map((p) => p.label);
      eq([[...P.createProcesses({ dir: store }).drivenElsewhere()], at(driven), at(ours)], [[p2], ['a terminal'], ['another VS Code window']],
        'only this machine\'s processes another window drives are that window\'s: a process here with the pid of another machine\'s entry is the terminal its record says');
      drop(p1);
      drop(p2);
    }

    /* ---------- the shared files the conversation wrote ---------- */
    {
      const read = (f) => { try { return JSON.parse(fs.readFileSync(path.join(store, f), 'utf8')); } catch (_) { return null; } };
      const models = read('claude-models.json') || {}, windows = read('claude-windows.json') || {};
      eq([Array.isArray(models.Fake) && models.Fake.length > 0, Object.keys(windows).length > 0,
        inode(path.join(store, 'claude-models.json')) !== before['claude-models.json'], inode(path.join(store, 'claude-windows.json')) !== before['claude-windows.json'],
        logged.filter((l) => /could not be kept/.test(l))],
      [true, true, true, true, []],
      'the models and the context windows a program reported are kept through a temporary file another machine does not also use, which replaces the file whole');
    }
    d.dispose();

    /* ---------- the records a conversation's choices, sent ids and unsent ids are kept in ---------- */
    {
      const said = [];
      const was = Object.fromEntries(['claude-sent.json', 'claude-choices.json', 'unsent.json'].map((f) => [f, inode(path.join(store, f))]));
      createSentIds({ dir: store, log: (l) => said.push(l) }).add(ID(6));
      createChoices({ dir: store, log: (l) => said.push(l) }).set(ID(6), { model: 'claude-fake-1', effort: 'high' });
      createUnsentIds({ dir: store, log: (l) => said.push(l) }).add(ID(7), { cwd });
      const read = (f) => { try { return JSON.parse(fs.readFileSync(path.join(store, f), 'utf8')); } catch (_) { return {}; } };
      const left = fs.readdirSync(store).filter((n) => /\.tmp$/.test(n) && !SHARED.some((f) => n === `${f}.${process.pid}.tmp`));
      eq([!!read('claude-sent.json')[ID(6)], (read('claude-choices.json')[ID(6)] || {}).model, (read('unsent.json')[ID(7)] || {}).cwd,
        ['claude-sent.json', 'claude-choices.json', 'unsent.json'].every((f) => inode(path.join(store, f)) !== was[f]), said, left],
      [true, 'claude-fake-1', cwd, true, [], []],
      'the sent ids, the chosen models and the conversations without a message are written whole through a temporary file another machine with the same pid does not use, and none is left behind');
    }

    /* ---------- `claude --bg` sessions another machine runs ---------- */
    {
      const T0 = Date.now();
      const old = new Date(T0 - 10 * 60000).toISOString();
      const job = (jid, name) => { fs.mkdirSync(path.join(config, 'jobs', jid), { recursive: true }); fs.writeFileSync(path.join(config, 'jobs', jid, 'state.json'), JSON.stringify({ state: 'working', name, createdAt: old, updatedAt: old })); };
      const bg = (pid, jid, n, domain, o = {}) => record(pid, { sessionId: ID(n), kind: 'bg', jobId: jid, entrypoint: 'cli', status: 'busy', ...o }, domain);
      const kA = kid(), kB = kid();
      job('aa000001', 'there, nothing here');
      job('aa000002', 'there, a process here');
      job('aa000003', 'here, gone');
      job('aa000004', 'here, running');
      bg(gone(3), 'aa000001', 11, THERE);
      /* With the start time the process here has: even that does not make it this machine's. */
      bg(kA, 'aa000002', 12, THERE, { procStart: startOf(kA) || '1' });
      bg(gone(4), 'aa000003', 13, HERE);
      bg(kB, 'aa000004', 14, HERE, startOf(kB) ? { procStart: startOf(kB) } : {});
      const J = B.createJobs({ dir: config, now: () => T0 });
      const ev = ['aa000001', 'aa000002', 'aa000003', 'aa000004'].map((j) => { const x = J.add(j); return [x.status, x.outcome || '']; });
      eq(ev, [['running', ''], ['running', ''], ['done', 'died'], ['running', '']],
        'a session another machine runs has not died, though its pid runs nothing here and it has not been updated for a while; this machine\'s is judged by its pid');
      const calls = [];
      const run = async (file, args) => {
        if (args[1] === '--help') return { code: 0, stdout: 'Usage: claude stop <id>\n', stderr: '' };
        calls.push(args.slice());
        return { code: 0, stdout: `stopped ${args[1]}\n`, stderr: '' };
      };
      const opts = { home: config, programs: [process.execPath], run, waitMs: 0 };
      const r1 = await ST.stopSession({ ...opts, jobId: 'aa000001' });
      const r2 = await ST.stopSession({ ...opts, jobId: 'aa000002' });
      const there = /runs on another machine that shares this home folder/;
      eq([r1.ok, there.test(r1.said), r2.ok, there.test(r2.said), calls, P.isAlive(kA)], [false, true, false, true, [], true],
        'a session another machine runs is not stopped from here: claude stop, which signals the pid of its record here, is not run, and the process here with that pid goes on');
      await ST.stopSession({ ...opts, jobId: 'aa000004' });
      eq([ST.sessionProgram({ home: config, jobId: 'aa000002' }), !linux || ST.sessionProgram({ home: config, jobId: 'aa000004' }) !== '', calls],
        ['', true, [['stop', 'aa000004']]],
        'the program of a process here with the pid of another machine\'s session is not taken for that session\'s; this machine\'s session is stopped with claude stop');
      drop(gone(3)); drop(kA); drop(gone(4)); drop(kB);
    }

    /* ---------- workers, the scheduler lock and the process of a conversation ---------- */
    {
      const sid = ID(20);
      const procs = new Map([[gone(5), { state: 'S', start: '777' }], [gone(6), { state: 'S', start: '778' }], [gone(7), { state: 'S', start: '779' }]]);
      record(gone(5), { sessionId: sid, entrypoint: 'sdk-cli', procStart: '777' }, THERE);
      record(gone(6), { sessionId: ID(21), entrypoint: 'sdk-cli', procStart: '778' }, HERE);
      record(gone(7), { sessionId: ID(22), entrypoint: 'sdk-cli' }, THERE);
      eq([...LR.liveRecords(config, procs).keys()], [gone(6)],
        'another machine\'s worker records are not taken for processes here with their pids, with the same start time or none');
      drop(gone(5)); drop(gone(6)); drop(gone(7));
    }
    if (linux) {
      const sid = ID(23);
      const kW = kid();
      const st = LR.statNow(kW);
      const w = { kind: 'worker', pid: kW, start: st.start, sessionId: sid, home: config };
      const sent = [];
      const stopOpts = { kill: (pid, sig) => { sent.push([pid, sig]); }, graceMs: 0, waitMs: 0, wait: async () => {} };
      record(kW, { sessionId: sid, entrypoint: 'sdk-cli', procStart: st.start }, THERE);
      const r1 = await ST.stopProcess(w, stopOpts);
      const none = sent.slice();
      record(kW, { sessionId: sid, entrypoint: 'sdk-cli', procStart: st.start }, HERE);
      await ST.stopProcess(w, stopOpts);
      eq([r1.ok, /another machine that shares this home folder/.test(r1.said), none, sent], [false, true, [], [[kW, 'SIGTERM']]],
        'a worker whose record another machine has written over is not signalled; while the record is this machine\'s, it is');
      drop(kW);
    }
    {
      const project = tmp('other-machine-project');
      const lock = (o) => { fs.mkdirSync(path.join(project, '.claude'), { recursive: true }); fs.writeFileSync(path.join(project, '.claude', 'scheduled_tasks.lock'), JSON.stringify(o)); return B.lockHeld ? B.lockHeld(project) : null; };
      const kL = kid();
      const got = [lock({ pid: gone(8), pidDomain: THERE }), lock({ pid: kL, procStart: '1', pidDomain: THERE }), lock({ pid: gone(8), pidDomain: HERE }),
        lock({ pid: gone(8) }), lock({ pid: kL, procStart: '1', pidDomain: HERE })];
      eq(got, [true, true, false, false, !linux],
        'a scheduler lock that names another machine is held there; this machine\'s, or one without a domain, is held only by a process here with its start time');
    }
    {
      const sid = ID(24);
      const T = Date.parse('2026-12-14T05:00:00.000Z');
      const armed = (domain) => {
        record(gone(9), { sessionId: sid }, domain);
        const m = MP.createMapper({ now: () => T, durable: () => [], jobs: B.createJobs({ dir: config, now: () => T }) });
        const call = { type: 'assistant', message: { model: 'claude-x', id: 'm-l1', role: 'assistant', content: [{ type: 'tool_use', id: 'l1', name: 'CronList', input: {} }] }, parent_tool_use_id: null, session_id: sid };
        const answer = { type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'l1', content: 'jobs', is_error: false }] }, parent_tool_use_id: null, session_id: sid,
          tool_use_result: { jobs: [{ id: 'j8', cron: '17 3 * * *', humanSchedule: 'Every day at 3:17 AM', prompt: 'Nightly', recurring: true, nextFireAt: T + 3600000 }] } };
        m.startTurn('t1');
        /* The program's system messages give the conversation's id. */
        m.feed({ type: 'system', subtype: 'background_tasks_changed', tasks: [], session_id: sid });
        m.feed(call);
        m.feed(answer);
        m.processEnded();
        return m.pendingNow().items.map((i) => i.armed);
      };
      eq([armed(THERE), armed(HERE)], [[true], [false]],
        'once the program here has exited, a durable prompt is still delivered while another machine\'s process of the conversation runs; this machine\'s, whose pid runs nothing, delivers nothing');
      drop(gone(9));
    }
    {
      const sid = ID(25);
      const a = '/work/app', b = '/work/app-moved';
      transcript(sid, '2026-12-05T09:00:00.000Z', path.join(config, 'projects', S.projectName(a)), a);
      transcript(sid, '2026-12-05T09:58:00.000Z', path.join(config, 'projects', S.projectName(b)), b);
      const start = Date.parse('2026-12-05T10:00:00.000Z');
      const notes = (domain) => {
        record(gone(10), { sessionId: sid, cwd: a, startedAt: start - 60000 }, domain);
        return S.copyNotes(sid, [{ pid: gone(11), cwd: b, startedAt: start }], { pids: [gone(10)], cwd: a }, { env }).get(gone(11)) || [];
      };
      eq([notes(HERE)[1], notes(THERE)], [`This window runs the old copy, kept for ${a}, 58 minutes behind`, []],
        'the record of this window\'s process says which copy it runs; one another machine wrote over it with the same pid does not');
      drop(gone(10));
    }
    {
      const seen = [];
      const up = new Set();
      record(gone(12), { sessionId: ID(26) }, THERE);
      record(gone(13), { sessionId: ID(27) }, HERE);
      const w = S.watchOpen({ env, onChange: () => seen.push(1), everyMs: 20, alive: (pid) => up.has(pid) });
      await wait(120);
      up.add(gone(12));
      await wait(200);
      const away = seen.length;
      up.add(gone(13));
      await wait(200);
      w.dispose();
      eq([away, seen.length > 0], [0, true],
        'a process here starting with the pid of another machine\'s record changes nothing in the list; one with the pid of this machine\'s record does');
      drop(gone(12)); drop(gone(13));
    }
  } finally {
    for (const x of engines) { try { await x.dispose(); } catch (_) { /* gone */ } }
    for (const k of kids) { try { k.kill(); } catch (_) { /* gone */ } }
  }
};

module.exports = withScansHere(checks, ['claudeLeftRunning']);
