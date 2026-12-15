// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The Claude Code engine's list rows and deletion (src/engines/claude/index.js, sessions.js, processes.js): a deletion
 * that removes the transcript in every project folder, the status of a turn another process runs or of its wait for the
 * user, the Git branch and the Claude Code worktree of a row, what a conversation no program here runs left running
 * (leftRunning), and the model and effort that are neither kept nor taken while they are not kept per conversation.
 * Against the stand-in program of 96b-engine-claude.js and stand-in readings of /proc, with made-up ids, in Claude Code
 * folders of the check's own.
 */
const fs = require('fs');
const path = require('path');
const childProcess = require('child_process');

module.exports = async ({ eq, tmp, wait, root }) => {
  const S = require(path.join(root, 'src', 'engines', 'claude', 'sessions.js'));
  const P = require(path.join(root, 'src', 'engines', 'claude', 'processes.js'));
  const C = require(path.join(root, 'src', 'engines', 'claude', 'choices.js'));
  const { createEngine } = require(path.join(root, 'src', 'engines', 'claude', 'index.js'));
  const { fakeProgram } = require('./96b-engine-claude.js');
  const ID = (n) => `${String(n).padStart(8, '0')}-5555-4666-8777-${String(n).padStart(12, '0')}`;
  const line = (o) => JSON.stringify(o) + '\n';
  const until = async (f, ms = 15000, step = 50) => { const end = Date.now() + ms; for (;;) { const v = await f(); if (v) return v; if (Date.now() > end) return v; await wait(step); } };
  const withTimeout = (p, ms, what) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error(`${what} timed out`)), ms))]);
  const kids = [];
  const kid = () => { const k = childProcess.spawn(process.execPath, ['-e', 'setTimeout(() => {}, 120000)'], { stdio: 'ignore' }); kids.push(k); return k; };
  /* A user message and a reply as Claude Code 2.1.346 writes them; `extra` goes on both, as gitBranch does. */
  const write = (dir, id, at, cwd, extra = {}, more = []) => {
    fs.mkdirSync(dir, { recursive: true });
    const u = `${id.slice(0, 8)}-aaaa-4aaa-8aaa-000000000001`, a = `${id.slice(0, 8)}-aaaa-4aaa-8aaa-000000000002`;
    const file = path.join(dir, `${id}.jsonl`);
    fs.writeFileSync(file, line({ parentUuid: null, isSidechain: false, cwd, sessionId: id, version: '2.1.346', entrypoint: 'cli', type: 'user',
      message: { role: 'user', content: 'Hello' }, uuid: u, timestamp: at, origin: { kind: 'human' }, ...extra })
      + line({ parentUuid: u, isSidechain: false, cwd, sessionId: id, version: '2.1.346', entrypoint: 'cli', type: 'assistant',
        message: { role: 'assistant', model: 'claude-fake-1', content: [{ type: 'text', text: 'Done.' }], stop_reason: 'end_turn' }, uuid: a, timestamp: at, ...extra })
      + more.map(line).join(''));
    return file;
  };
  const fakeDir = tmp('lf-fake');
  const fake = path.join(fakeDir, 'fake-claude.js');
  fs.writeFileSync(fake, `'use strict';\n(${fakeProgram.toString()})();\n`);
  const runs = path.join(tmp('lf-runs'), 'starts.jsonl');
  const chan = { name: 'Fake', program: process.execPath, args: [fake], env: { FAKE_CLAUDE_LOG: runs, FAKE_CHANNEL: 'Fake' } };
  const starts = () => (fs.existsSync(runs) ? fs.readFileSync(runs, 'utf8').trim().split('\n').map((x) => JSON.parse(x)).filter((r) => r.args) : []);
  const engines = [];
  const setup = (name, extra = {}) => {
    const config = tmp(`lf-config-${name}`);
    fs.mkdirSync(path.join(config, 'sessions'), { recursive: true });
    const cwd = tmp(`lf-cwd-${name}`);
    const pdir = path.join(config, 'projects', S.projectName(cwd));
    fs.mkdirSync(pdir, { recursive: true });
    const env = { ...process.env, CLAUDE_CONFIG_DIR: config };
    for (const k of ['CLAUDECODE', 'CLAUDE_CODE_SESSION_ID', 'CLAUDE_CODE_ENTRYPOINT']) delete env[k];
    const storageDir = tmp(`lf-storage-${name}`);
    const engine = createEngine({ env, storageDir, channels: () => [chan], log: () => {}, ...extra });
    engines.push(engine);
    return { config, cwd, pdir, env, engine, storageDir };
  };
  const record = (config, pid, rec) => fs.writeFileSync(path.join(config, 'sessions', `${pid}.json`), JSON.stringify({ pid, kind: 'interactive', entrypoint: 'cli', ...rec }));

  try {
    /* ---------- deleting removes the transcript in every project folder ---------- */
    {
      const { config, cwd, pdir, engine } = setup('delete');
      const id = ID(1), other = ID(2), linked = ID(3);
      const cwdB = tmp('lf-delete-b');
      const pdirB = path.join(config, 'projects', S.projectName(cwdB));
      const pdirC = path.join(config, 'projects', '-gone-folder');
      write(pdir, id, '2026-12-05T10:00:00.000Z', cwd);
      write(pdirB, id, '2026-12-05T11:00:00.000Z', cwdB);
      fs.mkdirSync(path.join(pdirB, id, 'subagents'), { recursive: true });
      fs.writeFileSync(path.join(pdirB, id, 'subagents', 'agent-1.jsonl'), '{}\n');
      fs.mkdirSync(path.join(pdirC, id, 'tool-results'), { recursive: true });
      fs.writeFileSync(path.join(pdirC, id, 'tool-results', 'out.txt'), 'output');
      write(pdir, other, '2026-12-05T09:00:00.000Z', cwd);
      eq(S.transcriptCopies(id, { env: { CLAUDE_CONFIG_DIR: config } }).map((f) => path.relative(config, f)).sort(),
        [path.join('projects', '-gone-folder', `${id}.jsonl`), path.join('projects', S.projectName(cwd), `${id}.jsonl`), path.join('projects', S.projectName(cwdB), `${id}.jsonl`)].sort(),
        'every project folder holding the transcript, or only the folder beside it, has a copy');
      const [d] = await engine.describeDeletion([id]);
      eq([/^2 transcripts, 1 sub-agent conversation, 1 saved tool output \(/.test(d.what)], [true], `the confirmation counts every copy and what each folder beside one holds (${d.what})`);
      const before = await engine.listSessions({ folders: [cwd, cwdB] });
      eq(before.filter((r) => r.id === id).length, 1, 'the conversation is one row of the list before');
      await engine.deleteSession(id);
      eq([fs.existsSync(path.join(pdir, `${id}.jsonl`)), fs.existsSync(path.join(pdirB, `${id}.jsonl`)), fs.existsSync(path.join(pdirB, id)), fs.existsSync(path.join(pdirC, id))],
        [false, false, false, false], 'deleting it removes each copy and the folder beside each');
      const after = await engine.listSessions({ folders: [cwd, cwdB] });
      eq([after.some((r) => r.id === id), after.some((r) => r.id === other)], [false, true], 'and it does not come back to the list, while another conversation stays');
      /* A folder beside a transcript that is a link is removed as the link. */
      const target = tmp('lf-delete-target');
      fs.writeFileSync(path.join(target, 'keep.txt'), 'kept');
      write(pdir, linked, '2026-12-05T08:00:00.000Z', cwd);
      fs.symlinkSync(target, path.join(pdir, linked));
      const [l] = await engine.describeDeletion([linked]);
      eq(/^1 transcript \(/.test(l.what), true, `a link beside a transcript is counted as itself (${l.what})`);
      await engine.deleteSession(linked);
      eq([fs.existsSync(path.join(pdir, linked)), fs.readFileSync(path.join(target, 'keep.txt'), 'utf8')], [false, 'kept'], 'deleting removes the link and leaves what it points to');
    }

    /* ---------- a turn or a wait in another process is the row's status ---------- */
    {
      const { config, cwd, pdir, engine } = setup('turns');
      for (let i = 11; i <= 17; i++) write(pdir, ID(i), `2026-12-05T10:0${i - 10}:00.000Z`, cwd);
      const recs = [[11, { status: 'busy' }], [12, { status: 'waiting', waitingFor: 'permission prompt' }], [13, { status: 'waiting', waitingFor: 'input needed' }],
        [14, { status: 'waiting', waitingFor: 'something new' }], [15, { status: 'busy', pidDomain: 'linux:ffffffffffffffffffffffffffffffff:pid:[4026531836]' }], [16, { status: 'idle' }],
        [17, { status: 'waiting', waitingFor: 'dialog open' }]];
      for (const [n, rec] of recs) record(config, kid().pid, { sessionId: ID(n), cwd, ...rec });
      const rows = await engine.listSessions({ folders: [cwd] });
      const of = (n) => { const r = rows.find((x) => x.id === ID(n)) || {}; return [r.status, r.waitingFor || null]; };
      eq(of(11), ['working', null], 'a turn running in a terminal makes the row working');
      eq([of(12), of(13), of(17)], [['waiting', { kind: 'permission' }], ['waiting', { kind: 'question' }], ['waiting', { kind: 'choice' }]],
        'a wait for a permission, an answer or a dialog makes it waiting, with what it waits for');
      eq(of(14), ['waiting', null], 'a wait the record words otherwise is a wait for the user, of no known kind');
      eq([of(15), of(16)], [['idle', null], ['idle', null]], 'another machine\'s record, whose process cannot be looked at, and an idle process leave the row idle');
      eq(S.turnOf([{ status: 'busy' }, { status: 'waiting', waitingFor: 'permission prompt' }]), { status: 'waiting', waitingFor: { kind: 'permission' } },
        'of two processes, the one that waits for the user decides');
    }

    /* ---------- the Git branch and the Claude Code worktree ---------- */
    {
      const { config, cwd, pdir, engine } = setup('branch');
      write(pdir, ID(21), '2026-12-05T10:00:00.000Z', cwd, { gitBranch: 'main' }, [
        { parentUuid: null, isSidechain: false, cwd, sessionId: ID(21), type: 'user', message: { role: 'user', content: 'Again' }, uuid: ID(901), timestamp: '2026-12-05T10:05:00.000Z', origin: { kind: 'human' }, gitBranch: 'feature/list-search' },
      ]);
      write(pdir, ID(22), '2026-12-05T10:01:00.000Z', cwd, { gitBranch: 'HEAD' });
      const wt = path.join(cwd, '.claude', 'worktrees', 'quick-fix');
      fs.mkdirSync(wt, { recursive: true });
      write(path.join(config, 'projects', S.projectName(wt)), ID(23), '2026-12-05T10:02:00.000Z', wt, { gitBranch: 'worktree-quick-fix' });
      const rows = await engine.listSessions({ folders: [cwd] });
      const of = (n) => { const r = rows.find((x) => x.id === ID(n)) || {}; return [r.branch || '', r.worktree || '']; };
      eq(of(21), ['feature/list-search', ''], 'a row has the branch its last message was written on');
      eq(of(22), ['', ''], '"HEAD", which Claude Code writes outside a repository and on a detached head, names no branch');
      eq(of(23), ['worktree-quick-fix', 'quick-fix'], 'a conversation in a Claude Code worktree of the folder has the worktree\'s name');
      eq([S.worktreeOf(path.join(wt, 'src'), cwd), S.worktreeOf(path.join(cwd, 'src'), cwd), S.worktreeOf(wt, tmp('lf-elsewhere'))], ['quick-fix', '', ''],
        'below a worktree too; a folder that is no worktree, or a worktree of another folder, has none');
    }

    /* ---------- what a conversation no program here runs left running ---------- */
    {
      let snap = { jobs: [], workers: [] };
      let scans = 0;
      const { config, cwd, pdir, engine, storageDir } = setup('left', { leftRunning: { scan: async () => { scans++; return snap; }, platform: 'linux', rowMs: 0 } });
      write(pdir, ID(31), '2026-12-05T10:00:00.000Z', cwd);
      write(pdir, ID(32), '2026-12-05T10:01:00.000Z', cwd);
      write(pdir, ID(33), '2026-12-05T10:02:00.000Z', cwd);
      /* Fake pids that no process has: a reading lists them, and /proc does not. */
      snap = {
        jobs: [
          { session: ID(31), pid: 1999991, start: '7', startedAt: 1, kind: 'shell', command: 'sleep 999', title: 'sleep 999' },
          { session: ID(39), pid: 1999993, start: '7', startedAt: 1, kind: 'shell', command: 'tail -f build.log', title: 'tail -f build.log' },
          { session: ID(32), pid: 1999994, start: '7', startedAt: 1, kind: 'leader', command: 'some-helper --serve', title: 'some-helper --serve' },
        ],
        workers: [{ id: ID(39), pid: 1999992, start: '7', startedAt: 1, launcher: ID(31), name: 'nightly check', status: 'busy', procStart: '7', command: 'claude -p check' }],
      };
      let told = 0;
      engine.onDidChangeSessions(() => { told++; });
      await engine.listSessions({ folders: [cwd] });
      const left = async (n) => { const r = (await engine.listSessions({ folders: [cwd] })).find((x) => x.id === ID(n)) || {}; return { leftRunning: r.leftRunning || null, hover: r.hover || [] }; };
      await until(() => told > 0);
      const a = await left(31);
      eq(a.leftRunning, { detached: 2, workers: 1, sessions: 0 }, 'a row counts the commands it and its worker left detached and the claude -p worker it started');
      eq(a.hover, ['A command it detached is still running: sleep 999', 'A command it detached is still running: tail -f build.log', 'A claude -p worker it started is still running: nightly check'],
        'and its hover names each');
      eq((await left(32)).leftRunning, null, 'a program leading a session of its own that the conversation never ran is not its');
      /* A `claude --bg` session it started: noted as its own, its process alive, its work not over. */
      const job = 'abcd1234';
      P.createLaunches({ dir: storageDir }).add(job, ID(33));
      record(config, kid().pid, { sessionId: ID(40), kind: 'bg', jobId: job, status: 'busy', cwd });
      fs.mkdirSync(path.join(config, 'jobs', job), { recursive: true });
      fs.writeFileSync(path.join(config, 'jobs', job, 'state.json'), JSON.stringify({ state: 'working', name: 'weekly sweep' }));
      const b = await left(33);
      eq([b.leftRunning, b.hover], [{ detached: 0, workers: 0, sessions: 1 }, ['A claude --bg session it started is still running: weekly sweep']],
        'a claude --bg session it started whose work goes on is counted');
      fs.writeFileSync(path.join(config, 'jobs', job, 'state.json'), JSON.stringify({ state: 'done', name: 'weekly sweep' }));
      eq((await left(33)).leftRunning, null, 'once its job is done, though its process stays, it is not');
      snap = { jobs: [], workers: [] };
      const n = told;
      eq([await until(async () => (await left(31)).leftRunning === null), told > n], [true, true],
        'a reading that finds none of it any more takes it off the row, and the list is told');
      /* A conversation handed out here notes the claude --bg sessions it starts. */
      const c = await engine.createSession(cwd, {});
      c.emitOwn({ type: 'background', id: 'beef0001', kind: 'session', title: 'from here', status: 'running', at: Date.now() });
      eq(P.createLaunches({ dir: storageDir }).starterOf('beef0001'), c.id, 'a claude --bg session a conversation here starts is kept as its own');
      c.dispose();
      const scansBefore = scans;
      const { engine: other } = setup('left-mac', { leftRunning: { scan: async () => { scans++; return snap; }, platform: 'darwin', rowMs: 0 } });
      await other.listSessions({ folders: [cwd] });
      await wait(100);
      eq(scans, scansBefore, 'where there is no /proc to read, nothing is read');
    }
    {
      const dir = tmp('lf-launches');
      const L = P.createLaunches({ dir, now: () => 5 });
      eq([L.add('abcd1234', ID(51).toUpperCase()), L.add('abcd1234', ID(51)), L.add('../x', ID(51)), L.add('abcd1235', 'not-a-session')], [true, false, false, false],
        'a launch is kept once, by a job id and a session id of their forms');
      eq([L.starterOf('abcd1234'), L.starterOf('ffff0000'), L.any()], [ID(51), '', true], 'and read back in lower case');
      const config = tmp('lf-jobs');
      fs.mkdirSync(path.join(config, 'jobs', 'aaaa0001'), { recursive: true });
      fs.writeFileSync(path.join(config, 'jobs', 'aaaa0001', 'state.json'), JSON.stringify({ state: 'blocked', name: 'needs  an\nanswer' }));
      eq([P.runningJob(config, 'aaaa0001'), P.runningJob(config, 'aaaa0002'), P.runningJob(config, '../aaaa0001')], [{ name: 'needs an answer' }, null, null],
        'a job whose work goes on gives its name; one with no record, or not a job id, none');
    }

    /* ---------- a terminal on Windows, told by the programs above the process ---------- */
    {
      const proc = (p, q, n, s) => ({ p, q, n, s: String(s) });
      let answer = JSON.stringify({ ok: true, list: [proc(4000, 1, 'WindowsTerminal.exe', 100), proc(5000, 4000, 'pwsh.exe', 200), proc(5001, 5000, 'claude.exe', 300),
        proc(6000, 4000, 'cmd.exe', 900), proc(6001, 6000, 'claude.exe', 400)] });
      let runs2 = 0, clock = 1000, heard = 0;
      const A = S.createWindowsAncestry({ run: async () => { runs2++; return answer; }, now: () => clock, tableMs: 60000 });
      A.onTable(() => { heard++; });
      eq(A.ancestorsOf(5001), null, 'before the table of processes comes there are no names, and a run is started');
      await until(() => heard > 0, 5000);
      eq([A.ancestorsOf(5001), heard, runs2], [['claude.exe', 'pwsh.exe', 'WindowsTerminal.exe'], 1, 1], 'once it comes, the names go from the process up, and its listeners hear of it');
      eq(A.ancestorsOf(6001), ['claude.exe'], 'a parent created after its child is a later process given the parent\'s id, and no ancestor');
      clock += 60000;
      answer = 'not an answer';
      eq(A.ancestorsOf(5001), null, 'an old table is not used, and another run is started');
      await wait(50);
      clock += 1000;
      eq([A.ancestorsOf(5001), runs2], [null, 2], 'after a run that gave nothing, none starts for a while');
      eq([S.windowsTerminalOf(['claude.exe', 'pwsh.exe', 'WindowsTerminal.exe']), S.windowsTerminalOf(['claude.exe', 'Code.exe']), S.windowsTerminalOf(['claude.exe', 'OpenConsole.exe']),
        S.windowsTerminalOf(['claude.exe', 'explorer.exe'])], ['Windows Terminal', 'a VS Code terminal', 'a console window', ''], 'the terminal each program names');
      const home = path.join(path.sep, 'h');
      const p = { pid: 7001, startedAt: 1797000000000, entrypoint: 'cli', kind: 'interactive', cwd: path.join(home, 'proj') };
      const at = (names) => S.placeOf(p, { home, tty: () => '', now: () => 1797000060000,
        terminal: (x) => S.terminalOf(x, { platform: 'win32', env: () => ({}), ancestors: () => names }) }).label;
      eq([at(null), at(['claude.exe', 'pwsh.exe', 'WindowsTerminal.exe']), at(['claude.exe', 'conhost.exe'])],
        ['a terminal', `Windows Terminal in ~${p.cwd.slice(home.length)}`, `Windows Terminal in ~${p.cwd.slice(home.length)}`],
        'on Windows a terminal is named by its ancestors once their names are known, and kept for the process from then on');
    }

    /* ---------- the model and effort while they are not kept per conversation ---------- */
    {
      const { config, cwd, pdir, engine, storageDir } = setup('remember');
      const choicesOf = (id) => { try { return JSON.parse(fs.readFileSync(path.join(storageDir, C.FILE), 'utf8'))[id] || {}; } catch (_) { return {}; } };
      await engine.setRemember({ model: false, effort: false });
      const c = await engine.createSession(cwd, {});
      await withTimeout(c.send('hi'), 20000, 'the first message');
      eq([choicesOf(c.id).model, choicesOf(c.id).effort], [undefined, undefined], 'the model and effort the program first applies are not kept while they are not kept per conversation');
      await engine.setRemember({ model: true, effort: false });
      const c2 = await engine.createSession(cwd, {});
      await withTimeout(c2.send('hi'), 20000, 'the first message');
      eq([choicesOf(c2.id).model, choicesOf(c2.id).effort], ['claude-fake-1', undefined], 'each is kept or not on its own');
      c.dispose();
      c2.dispose();
      /* A conversation with a model and effort kept for it before. */
      const id = ID(60);
      write(pdir, id, '2026-12-05T10:00:00.000Z', cwd);
      C.createChoices({ dir: storageDir }).set(id, { model: 'claude-fake-2', effort: 'high' });
      const argsOf = async (e) => {
        const n = starts().length;
        const s = await e.session(id, { cwd });
        await withTimeout(s.send('again'), 20000, 'the turn');
        const a = (starts()[n] || { args: [] }).args;
        const gone = s.stopped();
        s.dispose();
        await withTimeout(gone, 20000, 'the program\'s exit');
        return [a.includes('--model') ? a[a.indexOf('--model') + 1] : '', a.includes('--effort') ? a[a.indexOf('--effort') + 1] : ''];
      };
      await engine.setRemember({ model: false, effort: false });
      eq(await argsOf(engine), ['', ''], 'while they are not kept per conversation, the ones kept for it before are not passed when it starts');
      const env = { ...process.env, CLAUDE_CONFIG_DIR: config };
      for (const k of ['CLAUDECODE', 'CLAUDE_CODE_SESSION_ID', 'CLAUDE_CODE_ENTRYPOINT']) delete env[k];
      const again = createEngine({ env, storageDir, channels: () => [chan], log: () => {} });
      engines.push(again);
      eq(await argsOf(again), ['claude-fake-2', 'high'], 'and once they are, those are passed again');
    }
  } finally {
    for (const e of engines) { try { await e.dispose(); } catch (_) { /* gone */ } }
    for (const k of kids) { try { k.kill(); } catch (_) { /* gone */ } }
  }
};
