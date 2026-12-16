// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Claude Code conversation the Agent Tower background process (the conversation host) runs, seen from a window that
 * runs its conversations itself. Its claude process, which the engine's processes file names with the host's pid, is
 * "the Agent Tower background process" in runningElsewhere() and in its list row, not another window, also when it runs
 * under a launcher whose child's session record names the conversation (src/engines/claude/tower-host.js, processes.js
 * driverOf(), sessions.js placeOf()). Once the host lets go of it with a turn running (processes.js letGo(), which
 * conversation.js dispose() calls), it is not elsewhere at all: the window opens the conversation, shows that turn
 * running and follows it to its end, and its stop button stops that process. A conversation says whether a dispose()
 * would leave only a turn to its program (leavesTurn()), and dispose() and reuse() mark its process let go of and taken
 * up again. Against stand-in programs, state files and transcripts of the check's own, with made-up ids; every wait is
 * for an event, a line of a stand-in or a process's exit.
 */
const fs = require('fs');
const path = require('path');
const childProcess = require('child_process');

/* The stand-in for a program the background process runs: started with `--resume <id>` as the engine starts claude, it
   keeps the session record Claude Code keeps for a process (sessions/<pid>.json, with the start time /proc gives), then
   appends to the transcript HELD_TRANSCRIPT each record it is given on its input, answering `appended`, and exits when
   told. */
function heldProgram() {
  const fsx = require('fs');
  const pathx = require('path');
  const args = process.argv.slice(2);
  const sid = args[args.indexOf('--resume') + 1];
  const say = (s) => process.stdout.write(`${s}\n`);
  let procStart = '';
  try { const st = fsx.readFileSync('/proc/self/stat', 'utf8'); procStart = st.slice(st.lastIndexOf(')') + 2).split(' ')[19] || ''; } catch (_) { /* not Linux */ }
  const dir = pathx.join(process.env.CLAUDE_CONFIG_DIR, 'sessions');
  fsx.mkdirSync(dir, { recursive: true });
  const record = pathx.join(dir, `${process.pid}.json`);
  fsx.writeFileSync(record, JSON.stringify({ pid: process.pid, sessionId: sid, cwd: process.cwd(), startedAt: Date.now(), procStart, kind: 'interactive', entrypoint: 'sdk-cli', status: 'busy' }));
  process.on('SIGTERM', () => { try { fsx.unlinkSync(record); } catch (_) { /* gone */ } process.exit(143); });
  let buf = '';
  process.stdin.setEncoding('utf8');
  process.stdin.on('data', (d) => {
    buf += d;
    let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, i); buf = buf.slice(i + 1);
      if (!line.trim()) continue;
      const m = JSON.parse(line);
      if (typeof m.append === 'string') { fsx.appendFileSync(process.env.HELD_TRANSCRIPT, m.append); say('appended'); }
      if (m.exit) { try { fsx.unlinkSync(record); } catch (_) { /* gone */ } process.exit(0); }
    }
  });
  say('ready');
}

/* A launcher, as a wrapper script is: runs HELD_PROGRAM with its own arguments and input and exits when it does. */
function launcherProgram() {
  const child = require('child_process').spawn(process.execPath, [process.env.HELD_PROGRAM, ...process.argv.slice(2)], { stdio: 'inherit' });
  process.on('SIGTERM', () => { child.kill('SIGTERM'); });
  child.on('exit', (code) => process.exit(code === null ? 1 : code));
}

/*
 * The stand-in for a program the conversation runs: it answers every control request, and a message with a Bash call
 * that it finishes only once its input closes, as claude finishes a turn whose input closed: then it gives the call's
 * result, a reply and the turn's result, notes TURN-DONE in TURN_LOG and exits. TURN_MODE 'ask' has it ask for the
 * call's permission first and wait; 'bg' has it list a command running in the background before the call.
 */
function turnProgram() {
  const fsx = require('fs');
  const args = process.argv.slice(2);
  const opt = (name) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : ''; };
  const sid = opt('--resume') || opt('--session-id') || '00000000-0000-4000-8000-000000000000';
  const mode = process.env.TURN_MODE || '';
  let seq = 0;
  const out = (m) => process.stdout.write(`${JSON.stringify({ session_id: sid, uuid: `00000000-5353-4535-8535-${String(++seq).padStart(12, '0')}`, ...m })}\n`);
  let running = false;
  let buf = '';
  process.stdin.on('data', (d) => {
    buf += d;
    let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, i); buf = buf.slice(i + 1);
      if (!line.trim()) continue;
      const m = JSON.parse(line);
      if (m.type === 'control_request') out({ type: 'control_response', response: { subtype: 'success', request_id: m.request_id, response: {} } });
      else if (m.type === 'user' && !running) {
        running = true;
        out({ type: 'system', subtype: 'init', cwd: process.cwd(), tools: ['Bash'], model: 'claude-fake-1', permissionMode: 'default' });
        out({ type: 'user', message: m.message, parent_tool_use_id: null, ...(m.uuid ? { uuid: m.uuid } : {}), isReplay: true });
        if (mode === 'bg') {
          out({ type: 'system', subtype: 'background_tasks_changed', tasks: [{ task_id: 'bfake01', task_type: 'local_bash', description: 'npm test', start_time: Date.now() }] });
          out({ type: 'system', subtype: 'task_started', task_id: 'bfake01', tool_use_id: 'toolu_fake_bg01', task_type: 'local_bash', description: 'npm test', is_backgrounded: true });
        }
        out({ type: 'assistant', message: { id: 'msg_fake_t1', role: 'assistant', model: 'claude-fake-1', content: [{ type: 'tool_use', id: 'toolu_fake_t1', name: 'Bash', input: { command: 'make all', description: 'Build' } }] }, parent_tool_use_id: null });
        if (mode === 'ask') out({ type: 'control_request', request_id: 'req_fake_ask1', request: { subtype: 'can_use_tool', tool_name: 'Bash', input: { command: 'make all' }, tool_use_id: 'toolu_fake_t1' } });
      }
    }
  });
  process.stdin.on('end', () => {
    if (running) {
      out({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'toolu_fake_t1', content: 'built', is_error: false }] }, parent_tool_use_id: null });
      out({ type: 'assistant', message: { id: 'msg_fake_t2', role: 'assistant', model: 'claude-fake-1', content: [{ type: 'text', text: 'TURN-DONE' }] }, parent_tool_use_id: null });
      out({ type: 'result', subtype: 'success', is_error: false, num_turns: 1, stop_reason: 'end_turn', total_cost_usd: 0.01, usage: { input_tokens: 1, output_tokens: 1 }, modelUsage: {} });
      if (process.env.TURN_LOG) fsx.appendFileSync(process.env.TURN_LOG, `TURN-DONE ${process.pid}\n`);
    }
    process.exit(0);
  });
}

module.exports = async ({ eq, bad, note, tmp, root }) => {
  if (process.platform !== 'linux') { note('the background process\'s claude processes are told by their command lines and parents, which these checks read from /proc; checked on Linux'); return; }
  const C = path.join(root, 'src', 'engines', 'claude');
  const { createConversation } = require(path.join(C, 'conversation.js'));
  const { createEngine } = require(path.join(C, 'index.js'));
  const { createProcesses, FILE } = require(path.join(C, 'processes.js'));
  const { createTowerHost } = require(path.join(C, 'tower-host.js'));
  const S = require(path.join(C, 'sessions.js'));
  const bin = tmp('hostheld-bin');
  const heldJs = path.join(bin, 'held-claude.js');
  const launcherJs = path.join(bin, 'launcher.js');
  const turnJs = path.join(bin, 'turn-claude.js');
  fs.writeFileSync(heldJs, `'use strict';\n(${heldProgram.toString()})();\n`);
  fs.writeFileSync(launcherJs, `'use strict';\n(${launcherProgram.toString()})();\n`);
  fs.writeFileSync(turnJs, `'use strict';\n(${turnProgram.toString()})();\n`);
  const ID = (n) => `00000000-5353-4535-8535-${String(n).padStart(12, '0')}`;
  const children = [];
  const WHERE = 'the Agent Tower background process';
  /* The channel of the engines here: its program is never started, as every conversation here follows a program of the
     background process; the engine reads its Claude Code folder from it. */
  const quiet = { name: 'Quiet', program: process.execPath, args: [turnJs], env: {} };

  /* The background process: a live process of the check's own, and the state files of its instance, which name it. */
  const hostChild = childProcess.spawn(process.execPath, ['-e', 'setInterval(() => {}, 1 << 30)'], { stdio: 'ignore' });
  children.push(hostChild);
  const bgPid = hostChild.pid;
  const goneProc = childProcess.spawnSync(process.execPath, ['-e', '']).pid;
  const instances = tmp('hostheld-instances');
  const states = (conversations) => {
    for (const [inst, pid, convs] of [['ifake01', bgPid, conversations], ['ifake00', goneProc, {}]]) {
      fs.mkdirSync(path.join(instances, inst), { recursive: true });
      fs.writeFileSync(path.join(instances, inst, 'state.json'), JSON.stringify({ format: 1, instanceId: inst, pid, version: 't', protocol: 1, startedAt: Date.now(), at: Date.now(),
        conversations: Object.fromEntries(Object.entries(convs).map(([id, attached]) => [`claude:${id}`, { engine: 'claude', id, state: 'working', title: '', cwd: '', attached, lastActiveAt: 1 }])) }));
    }
  };
  const towerHost = createTowerHost({ instancesDir: instances, everyMs: 0 });

  /* A folder of the check's own: its Claude Code folder, the folder the conversation works in, the engine's storage. */
  const place = (name) => {
    const config = tmp(`hostheld-${name}-config`);
    const cwd = tmp(`hostheld-${name}-cwd`);
    const store = tmp(`hostheld-${name}-store`);
    const env = { ...process.env, CLAUDE_CONFIG_DIR: config };
    for (const k of ['CLAUDECODE', 'CLAUDE_CODE_SESSION_ID', 'CLAUDE_CODE_ENTRYPOINT']) delete env[k];
    const pdir = path.join(config, 'projects', S.projectName(cwd));
    fs.mkdirSync(pdir, { recursive: true });
    return { config, cwd, store, env, pdir };
  };
  /* A transcript in which the user asked for a long command and the model called Bash for it, the call still running. */
  const records = (cwd, id) => {
    let t = Date.parse('2026-03-01T10:00:00.000Z');
    const rec = (o) => `${JSON.stringify({ parentUuid: null, isSidechain: false, cwd, sessionId: id, version: '2.1.347', timestamp: new Date(t += 1000).toISOString(), ...o })}\n`;
    const usage = { input_tokens: 10, output_tokens: 5, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 };
    const call = (uuid, parent, tool) => rec({ type: 'assistant', uuid, parentUuid: parent, message: { id: `msg_${uuid.slice(-4)}`, role: 'assistant', model: 'claude-fake-1', stop_reason: 'tool_use', usage,
      content: [{ type: 'text', text: 'Running it.' }, { type: 'tool_use', id: tool, name: 'Bash', input: { command: 'make all', description: 'Build' } }] } });
    const result = (uuid, parent, tool, text) => rec({ type: 'user', uuid, parentUuid: parent, message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: tool, content: text, is_error: false }] },
      toolUseResult: { stdout: text, stderr: '', interrupted: false } });
    const reply = (uuid, parent, text) => rec({ type: 'assistant', uuid, parentUuid: parent, message: { id: `msg_${uuid.slice(-4)}`, role: 'assistant', model: 'claude-fake-1', stop_reason: 'end_turn', usage,
      content: [{ type: 'text', text }] } });
    const typed = (uuid, parent, text) => rec({ type: 'user', uuid, parentUuid: parent, message: { role: 'user', content: text }, origin: { kind: 'human' } });
    return { call, result, reply, typed };
  };
  /* The stand-in the background process runs for conversation `id`, entered in the engine's processes file with that
     process's pid as its host; through a launcher, the entry is the launcher's and the session record its child's. With
     `entryId` the entry names that conversation instead, as a program's command that starts claude for another one. */
  const hold = async (p, id, file, { launcher = false, entryId = id } = {}) => {
    const child = childProcess.spawn(process.execPath, [launcher ? launcherJs : heldJs, '--resume', id], { cwd: p.cwd, env: { ...p.env, HELD_TRANSCRIPT: file, HELD_PROGRAM: heldJs }, stdio: ['pipe', 'pipe', 'ignore'] });
    children.push(child);
    const lines = [];
    let wake = null;
    let pending = '';
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', (d) => { pending += d; let i; while ((i = pending.indexOf('\n')) >= 0) { lines.push(pending.slice(0, i)); pending = pending.slice(i + 1); } if (wake) wake(); });
    const exited = new Promise((resolve) => child.on('exit', (code, signal) => resolve({ code, signal })));
    const line = async () => {
      while (!lines.length) {
        const gone = await Promise.race([new Promise((r) => { wake = () => { wake = null; r(false); }; }), exited.then(() => true)]);
        if (gone && !lines.length) return '';
      }
      return lines.shift();
    };
    const ready = await line();
    const hostSide = createProcesses({ dir: p.store, host: bgPid });
    hostSide.started(child.pid, entryId);
    const tell = async (m) => { child.stdin.write(`${JSON.stringify(m)}\n`); return m.exit ? exited : line(); };
    return { child, ready, tell, exited, hostSide };
  };
  /* The events a conversation gives, and a wait for one that matches, which may have come already (from `from` on). */
  const recorder = (c) => {
    const seen = [];
    let wake = null;
    c.on((ev) => { seen.push(ev); if (wake) wake(); });
    const event = async (pred, from = 0, ms = 30000) => {
      const end = Date.now() + ms;
      for (;;) {
        const hit = seen.slice(from).find(pred);
        if (hit) return hit;
        const left = end - Date.now();
        if (left <= 0) return null;
        await new Promise((r) => { const t = setTimeout(r, left); wake = () => { clearTimeout(t); wake = null; r(); }; });
      }
    };
    return { seen, event };
  };
  const lastTurn = (list) => { let i = -1; list.forEach((ev, j) => { if (ev && ev.type === 'turnStart') i = j; }); return i < 0 ? [] : list.slice(i); };
  const entries = (p) => { try { return JSON.parse(fs.readFileSync(path.join(p.store, FILE), 'utf8')); } catch (_) { return []; } };
  const entryOf = (p, pid) => entries(p).find((e) => e.pid === pid) || null;
  const placeOfRow = (rows, id) => { const r = rows.find((x) => x.id === id); return r ? (r.elsewhere || []).map((e) => [e.kind, e.label]) : null; };

  try {
    /* ---------- tower-host.js on its own ---------- */
    {
      states({ [ID(1)]: 0 });
      const before = [[...towerHost.pids()], towerHost.shows(ID(1)), towerHost.shows(ID(2))];
      states({ [ID(1)]: 1 });
      eq([before, towerHost.shows(ID(1)), [...createTowerHost({ instancesDir: tmp('hostheld-none') }).pids()]], [[[bgPid], false, false], true, []],
        'the background process is the live process its instance\'s state file names, the one of an instance whose process is gone left out; a conversation shows in a window that uses it once its row there is attached');
    }

    /* ---------- processes.js: what drives a process, and a process let go of ---------- */
    {
      const p = place('procs');
      const id = ID(11);
      const file = path.join(p.pdir, `${id}.jsonl`);
      const r = records(p.cwd, id);
      fs.writeFileSync(file, r.typed(ID(1101), null, 'Build it.') + r.call(ID(1102), ID(1101), 'toolu_fake_p1'));
      const held = await hold(p, id, file);
      const pid = held.child.pid;
      const here = createProcesses({ dir: p.store, background: () => towerHost.pids() });
      const plain = createProcesses({ dir: p.store });
      eq([held.ready, here.driverOf(pid), here.snapshot().driverOf(pid), here.drivenElsewhere().has(pid), here.left(id), plain.driverOf(pid), here.driverOf(process.pid)],
        ['ready', { host: bgPid, background: true }, { host: bgPid, background: true }, true, [], { host: bgPid, background: false }, null],
        'a process whose entry names the background process is driven by it, which driverOf() says, from the file and from a snapshot; without its pids it is another live host\'s; it is not one an earlier window left');
      held.hostSide.letGo(pid);
      const marked = entryOf(p, pid);
      eq([marked && marked.letGo, marked && marked.host, here.driverOf(pid), here.drivenElsewhere().has(pid), here.left(id), [...here.snapshot().leftAll().entries()]],
        [true, bgPid, null, false, [pid], [[id, [pid]]]],
        'once the background process lets go of it, its entry says so and keeps its host, nothing drives it, and it is a process left finishing a turn, as one whose host is gone is');
      held.hostSide.letGo(pid, false);
      const back = entryOf(p, pid);
      eq([back && back.letGo, here.driverOf(pid), here.left(id)], [undefined, { host: bgPid, background: true }, []], 'and once it is taken up again it is driven again');
      await held.tell({ exit: true });
    }

    /* ---------- the engine: named the background process, and another window while a window that uses it shows it ---------- */
    {
      const p = place('where');
      const id = ID(21), viaLauncher = ID(22);
      const r = records(p.cwd, id), r2 = records(p.cwd, viaLauncher);
      const file = path.join(p.pdir, `${id}.jsonl`), file2 = path.join(p.pdir, `${viaLauncher}.jsonl`);
      fs.writeFileSync(file, r.typed(ID(2101), null, 'Build it.') + r.call(ID(2102), ID(2101), 'toolu_fake_w1'));
      fs.writeFileSync(file2, r2.typed(ID(2201), null, 'Build it.') + r2.call(ID(2202), ID(2201), 'toolu_fake_w2'));
      const held = await hold(p, id, file);
      const launched = await hold(p, viaLauncher, file2, { launcher: true });
      /* A claude run that a program of the background process started for another conversation, under that program. */
      const worker = ID(24);
      const started = await hold(p, worker, path.join(p.pdir, `${worker}.jsonl`), { launcher: true, entryId: ID(23) });
      const engine = createEngine({ env: p.env, storageDir: p.store, channels: () => [quiet], log: () => {}, towerHost });
      try {
        states({ [id]: 0, [viaLauncher]: 0 });
        eq(await engine.runningElsewhere(worker), 'a claude -p run',
          'a claude run a program of the background process started for another conversation is not that program\'s: it is a claude -p run, as before');
        const where = [await engine.runningElsewhere(id), await engine.runningElsewhere(viaLauncher)];
        const rows = await engine.listSessions({ folders: [p.cwd] });
        eq([where, placeOfRow(rows, id), placeOfRow(rows, viaLauncher), rows.filter((x) => x.id === id).map((x) => x.status)],
          [[WHERE, WHERE], [['other', WHERE]], [['other', WHERE]], ['working']],
          'a conversation whose process the background process runs, with no window of it showing the conversation, is open in the Agent Tower background process, for the refusal to open it and for its list row, also when the process is a launcher\'s child; its row is working');
        states({ [id]: 1, [viaLauncher]: 0 });
        eq([await engine.runningElsewhere(id), placeOfRow(await engine.listSessions({ folders: [p.cwd] }), id)], ['another VS Code window', [['vscode', 'another VS Code window']]],
          'while a window that uses the background process shows it, it is open in that window, as before');
      } finally {
        await engine.dispose();
        await held.tell({ exit: true });
        await launched.tell({ exit: true });
        await started.tell({ exit: true });
      }
    }

    /* ---------- the engine: let go of with its turn running, the window follows that turn to its end ---------- */
    {
      const p = place('follow');
      const id = ID(31);
      const file = path.join(p.pdir, `${id}.jsonl`);
      const r = records(p.cwd, id);
      fs.writeFileSync(file, r.typed(ID(3101), null, 'Build it, then say HELD-DONE.') + r.call(ID(3102), ID(3101), 'toolu_fake_f1'));
      const held = await hold(p, id, file);
      states({ [id]: 0 });
      held.hostSide.letGo(held.child.pid);
      const engine = createEngine({ env: p.env, storageDir: p.store, channels: () => [quiet], log: () => {}, towerHost });
      try {
        const where = await engine.runningElsewhere(id);
        const rowsBefore = await engine.listSessions({ folders: [p.cwd] });
        const c = await engine.session(id, { cwd: p.cwd });
        const rec = recorder(c);
        const shown = await c.history();
        const turn = lastTurn(shown);
        eq([where, rowsBefore.map((x) => [x.id, x.status, x.elsewhere || null]), c.status, turn.map((ev) => ev.type).filter((t) => t !== 'reasoning')],
          ['', [[id, 'working', null]], 'working', ['turnStart', 'userMessage', 'text', 'toolCall']],
          'once the background process has let go of it with its turn running, it is open nowhere else: it opens here, working, its history ending with that turn running');
        await held.tell({ append: r.result(ID(3103), ID(3102), 'toolu_fake_f1', 'BUILT') });
        await held.tell({ append: r.reply(ID(3104), ID(3103), 'HELD-DONE') });
        const reply = await rec.event((ev) => ev.type === 'text' && ev.delta === 'HELD-DONE');
        const from = rec.seen.length;
        const out = await held.tell({ exit: true });
        const end = await rec.event((ev) => ev.type === 'turnEnd', from);
        eq([!!reply, out.code, end && end.reason, c.status, (await engine.listSessions({ folders: [p.cwd] })).map((x) => x.status)], [true, 0, 'endTurn', 'idle', ['idle']],
          'what the program writes is given as it comes, and once it exits the turn ends here and the conversation is idle');
      } finally {
        await engine.dispose();
      }
    }

    /* ---------- the stop button stops that program, under a launcher too ---------- */
    for (const launcher of [false, true]) {
      const p = place(launcher ? 'stop-launcher' : 'stop');
      const id = ID(launcher ? 42 : 41);
      const file = path.join(p.pdir, `${id}.jsonl`);
      const r = records(p.cwd, id);
      fs.writeFileSync(file, r.typed(ID(4101), null, 'Build it.') + r.call(ID(4102), ID(4101), 'toolu_fake_s1'));
      const held = await hold(p, id, file, { launcher });
      states({ [id]: 0 });
      held.hostSide.letGo(held.child.pid);
      const engine = createEngine({ env: p.env, storageDir: p.store, channels: () => [quiet], log: () => {}, towerHost });
      try {
        const c = await engine.session(id, { cwd: p.cwd });
        const rec = recorder(c);
        await c.history();
        const was = c.status;
        c.abort();
        const out = await held.exited;
        const end = await rec.event((ev) => ev.type === 'turnEnd');
        eq([was, out.code !== 0 || out.signal !== null, end && end.reason, c.status], ['working', true, 'aborted', 'idle'],
          `the stop button stops the program the background process let go of${launcher ? ', run under a launcher,' : ''} and the turn it ran ends as stopped`);
      } finally {
        await engine.dispose();
      }
    }

    /* ---------- leavesTurn(), and dispose() and reuse() marking the program ---------- */
    {
      const p = place('conv');
      const log = path.join(p.store, 'turns.log');
      const chan = (mode) => ({ name: 'Turn', program: process.execPath, args: [turnJs], env: { TURN_MODE: mode, TURN_LOG: log } });
      const make = (mode) => createConversation({ ctx: { env: p.env, channels: () => [chan(mode)], log: () => {} }, cwd: p.cwd, elsewhere: () => null, processes: createProcesses({ dir: p.store }) });

      const c = make('');
      const rec = recorder(c);
      const idle = c.leavesTurn();
      c.send('Build it.').catch(() => {});
      await rec.event((ev) => ev.type === 'toolCall');
      const pid = c.pid();
      const during = [c.status, c.leavesTurn(), entryOf(p, pid) && entryOf(p, pid).letGo];
      c.dispose();
      const marked = entryOf(p, pid);
      await c.stopped();
      const done = fs.readFileSync(log, 'utf8');
      eq([idle, during, marked && marked.letGo, done.includes(`TURN-DONE ${pid}`), entryOf(p, pid)], [false, ['working', true, undefined], true, true, null],
        'a conversation that runs only a turn leaves it to its program when disposed: its program\'s entry is marked let go of, and the program finishes the turn with its input closed and exits, its entry then gone');

      const asks = make('ask');
      const asksRec = recorder(asks);
      asks.send('Build it.').catch(() => {});
      await asksRec.event((ev) => ev.type === 'permission');
      const asking = [asks.status, asks.leavesTurn()];
      asks.dispose();
      await asks.stopped();

      const bg = make('bg');
      const bgRec = recorder(bg);
      bg.send('Build it.').catch(() => {});
      await bgRec.event((ev) => ev.type === 'toolCall');
      await bgRec.event((ev) => ev.type === 'pending' && Array.isArray(ev.items) && ev.items.length > 0);
      const background = [bg.status, bg.leavesTurn()];
      bg.dispose();
      await bg.stopped();
      eq([asking, background], [['waiting', false], ['working', false]],
        'one that waits for a permission, or runs a command in the background besides its turn, does not leave only a turn');

      const again = make('');
      const againRec = recorder(again);
      again.send('Build it.').catch(() => {});
      await againRec.event((ev) => ev.type === 'toolCall');
      const againPid = again.pid();
      again.dispose();
      const wasMarked = entryOf(p, againPid) && entryOf(p, againPid).letGo;
      again.reuse();
      const taken = entryOf(p, againPid);
      await again.stopped();
      eq([wasMarked, taken && taken.pid === againPid, taken && taken.letGo], [true, true, undefined],
        'a tab that opens the conversation again while its program finishes that turn takes the program up again: its entry is no longer marked let go of');
      again.dispose();
    }
  } finally {
    for (const child of children) {
      if (child === hostChild) { try { child.kill('SIGKILL'); } catch (_) { /* gone */ } continue; }
      if (child.exitCode === null && child.signalCode === null) { bad(`the stand-in program ${child.pid} was still running at the end of the part`); try { child.kill('SIGKILL'); } catch (_) { /* gone */ } }
    }
  }
};
