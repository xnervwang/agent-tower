// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Claude Code conversation opened again while a program an earlier window left goes on with its turn
 * (src/engines/claude/conversation.js history(), left-turn.js): the history shows that turn running and the
 * conversation working, what the program writes to the transcript afterwards is given as it comes, and the turn ends
 * once the program exits, the list row with it; abort() stops that program and the turn ends as stopped; a message sent
 * meanwhile begins its turn only after that one ended. Against stand-in programs and transcripts of the check's own,
 * with made-up ids; every wait is for an event, a line of a stand-in or a process's exit.
 */
const fs = require('fs');
const path = require('path');
const childProcess = require('child_process');

/* The stand-in for the program an earlier window left: started with `--resume <id>` as the engine starts claude, it
   keeps the session record Claude Code keeps for a process (sessions/<pid>.json, with the start time /proc gives), then
   appends to the transcript LEFT_TRANSCRIPT each record it is given on its input, answering `appended`, and exits when
   told. */
function leftProgram() {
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
  let buf = '';
  process.stdin.setEncoding('utf8');
  process.stdin.on('data', (d) => {
    buf += d;
    let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, i); buf = buf.slice(i + 1);
      if (!line.trim()) continue;
      const m = JSON.parse(line);
      if (typeof m.append === 'string') { fsx.appendFileSync(process.env.LEFT_TRANSCRIPT, m.append); say('appended'); }
      if (m.exit) { try { fsx.unlinkSync(record); } catch (_) { /* gone */ } process.exit(0); }
    }
  });
  say('ready');
}

/* A launcher, as a wrapper script is: runs LEFT_PROGRAM with its own arguments and input and exits when it does. */
function launcherProgram() {
  const child = require('child_process').spawn(process.execPath, [process.env.LEFT_PROGRAM, ...process.argv.slice(2)], { stdio: 'inherit' });
  child.on('exit', (code) => process.exit(code === null ? 1 : code));
}

/* The stand-in for this window's program: answers every control request, and a message with a reply and its result. */
function quietProgram() {
  const args = process.argv.slice(2);
  const opt = (name) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : ''; };
  const sid = opt('--resume') || opt('--session-id') || '00000000-0000-4000-8000-000000000000';
  const out = (m) => process.stdout.write(`${JSON.stringify({ session_id: sid, ...m })}\n`);
  let buf = '';
  process.stdin.on('data', (d) => {
    buf += d;
    let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, i); buf = buf.slice(i + 1);
      if (!line.trim()) continue;
      const m = JSON.parse(line);
      if (m.type === 'control_request') out({ type: 'control_response', response: { subtype: 'success', request_id: m.request_id, response: {} } });
      else if (m.type === 'user') {
        out({ type: 'system', subtype: 'init', cwd: '.', tools: [], model: 'claude-fake-1', permissionMode: 'default' });
        out({ type: 'assistant', message: { id: 'msg_fake_q1', role: 'assistant', model: 'claude-fake-1', content: [{ type: 'text', text: 'NEXT-OK' }] }, parent_tool_use_id: null });
        out({ type: 'result', subtype: 'success', is_error: false, num_turns: 1, stop_reason: 'end_turn', total_cost_usd: 0.01, usage: { input_tokens: 1, output_tokens: 1 }, modelUsage: {} });
      }
    }
  });
  process.stdin.on('end', () => process.exit(0));
}

module.exports = async ({ eq, bad, note, tmp, root }) => {
  if (process.platform === 'win32') { note('a program an earlier window left is found by its command line, which these checks read from /proc or ps; not on Windows'); return; }
  const C = path.join(root, 'src', 'engines', 'claude');
  const { createConversation } = require(path.join(C, 'conversation.js'));
  const { createEngine } = require(path.join(C, 'index.js'));
  const { createProcesses } = require(path.join(C, 'processes.js'));
  const { leftOpen, fresh, cutOff } = require(path.join(C, 'left-turn.js'));
  const S = require(path.join(C, 'sessions.js'));
  const bin = tmp('reload-running-bin');
  const leftJs = path.join(bin, 'left-claude.js');
  const quietJs = path.join(bin, 'quiet-claude.js');
  fs.writeFileSync(leftJs, `'use strict';\n(${leftProgram.toString()})();\n`);
  fs.writeFileSync(quietJs, `'use strict';\n(${quietProgram.toString()})();\n`);
  const launcherJs = path.join(bin, 'launcher.js');
  fs.writeFileSync(launcherJs, `'use strict';\n(${launcherProgram.toString()})();\n`);
  const chan = { name: 'Quiet', program: process.execPath, args: [quietJs], env: {} };
  const ID = (n) => `00000000-7777-4777-8777-${String(n).padStart(12, '0')}`;
  /* The pid of a process that has exited: the extension host of the window that reloaded. */
  const goneHost = childProcess.spawnSync(process.execPath, ['-e', '']).pid;
  const children = [];

  /* A folder of the check's own: its Claude Code folder, the folder the conversation works in, the engine's storage. */
  const place = (name) => {
    const config = tmp(`reload-running-${name}-config`);
    const cwd = tmp(`reload-running-${name}-cwd`);
    const store = tmp(`reload-running-${name}-store`);
    const env = { ...process.env, CLAUDE_CONFIG_DIR: config };
    for (const k of ['CLAUDECODE', 'CLAUDE_CODE_SESSION_ID', 'CLAUDE_CODE_ENTRYPOINT']) delete env[k];
    const pdir = path.join(config, 'projects', S.projectName(cwd));
    fs.mkdirSync(pdir, { recursive: true });
    return { config, cwd, store, env, pdir };
  };
  /* A transcript in which the user asked for a long command and the model called Bash for it, the call still running. */
  const records = (cwd, id) => {
    let t = Date.parse('2026-03-01T10:00:00.000Z');
    const rec = (o) => `${JSON.stringify({ parentUuid: null, isSidechain: false, cwd, sessionId: id, version: '2.1.346', timestamp: new Date(t += 1000).toISOString(), ...o })}\n`;
    const usage = { input_tokens: 10, output_tokens: 5, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 };
    const call = (uuid, parent, tool) => rec({ type: 'assistant', uuid, parentUuid: parent, message: { id: `msg_${uuid.slice(-4)}`, role: 'assistant', model: 'claude-fake-1', stop_reason: 'tool_use', usage,
      content: [{ type: 'text', text: 'Running it.' }, { type: 'tool_use', id: tool, name: 'Bash', input: { command: 'sleep 35; echo LEFT-SHELL', description: 'Wait' } }] } });
    const result = (uuid, parent, tool, text) => rec({ type: 'user', uuid, parentUuid: parent, message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: tool, content: text, is_error: false }] },
      toolUseResult: { stdout: text, stderr: '', interrupted: false } });
    const reply = (uuid, parent, text) => rec({ type: 'assistant', uuid, parentUuid: parent, message: { id: `msg_${uuid.slice(-4)}`, role: 'assistant', model: 'claude-fake-1', stop_reason: 'end_turn', usage,
      content: [{ type: 'text', text }] } });
    const typed = (uuid, parent, text) => rec({ type: 'user', uuid, parentUuid: parent, message: { role: 'user', content: text }, origin: { kind: 'human' } });
    return { call, result, reply, typed };
  };
  /* The stand-in an earlier window left, entered in the engine's processes file as that window's extension host
     started it. */
  const leave = async (p, id, file, { launcher = false } = {}) => {
    const child = childProcess.spawn(process.execPath, [launcher ? launcherJs : leftJs, '--resume', id], { cwd: p.cwd, env: { ...p.env, LEFT_TRANSCRIPT: file, LEFT_PROGRAM: leftJs }, stdio: ['pipe', 'pipe', 'ignore'] });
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
    createProcesses({ dir: p.store, host: goneHost }).started(child.pid, id);
    const tell = async (m) => { child.stdin.write(`${JSON.stringify(m)}\n`); return m.exit ? exited : line(); };
    return { child, ready, tell, exited };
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

  try {
    /* ---------- leftOpen(), fresh() and cutOff() on their own ---------- */
    {
      const replay = [
        { type: 'turnStart', turnId: 'turn-a', at: 1 }, { type: 'text', delta: 'A', at: 1 }, { type: 'usage', input: 1, output: 1, contextUsed: 2 }, { type: 'turnEnd', turnId: 'turn-a', reason: 'endTurn', at: 2 },
        { type: 'turnStart', turnId: 'turn-b', at: 3 }, { type: 'toolCall', id: 't1', name: 'Agent', input: {}, at: 3 }, { type: 'subagent', childId: 't1', title: 'Look', status: 'running', toolId: 't1', at: 3 },
        { type: 'subagent', childId: 't1', title: 'Look', status: 'stopped', toolId: 't1', at: 4 }, { type: 'usage', input: 1, output: 1, contextUsed: 3 }, { type: 'turnEnd', turnId: 'turn-b', reason: 'endTurn', at: 4 },
        { type: 'title', title: 'T' },
      ];
      const open = leftOpen(replay);
      eq(open.map((ev) => `${ev.type}${ev.status ? `:${ev.status}` : ''}`),
        ['turnStart', 'text', 'usage', 'turnEnd', 'turnStart', 'toolCall', 'subagent:running', 'title'],
        'leftOpen() leaves the last turn open: without its turnEnd, its usage event and the subagent the replay stopped at its end; the turns before it are as they were');
      const later = [...replay.slice(0, 7), { type: 'subagent', childId: 't1', title: 'Look', status: 'running', toolId: 't1', event: { type: 'text', delta: 'step' } },
        { type: 'toolResult', id: 't1', content: 'found', isError: false, at: 5 }, { type: 'text', delta: 'B', at: 6 }, ...replay.slice(8)];
      eq(fresh(open, leftOpen(later), 'turn-b').map((ev) => ev.type), ['subagent', 'toolResult', 'text'],
        'fresh() gives the events of the followed turn the replay given before did not have, a subagent\'s step put in before them too');
      eq(fresh(open, later, 'turn-b').map((ev) => ev.type), ['subagent', 'toolResult', 'text', 'usage', 'turnEnd'], 'and with the turn\'s end once it is not left open');
      eq([cutOff(open), cutOff(later)], [true, false], 'cutOff() tells a last turn with a call that has no result from one whose calls all have theirs');
      const had = [{ type: 'turnStart', turnId: 'turn-a', at: 1 }, { type: 'text', delta: 'A', at: 1 }, { type: 'turnStart', turnId: 'turn-c', at: 7 }, { type: 'text', delta: 'C', at: 7 }];
      const filled = [had[0], had[1], { ...had[2], effort: 'high', modelId: 'claude/claude-fake-1' }, had[3], { type: 'text', delta: 'C', at: 8 }, { type: 'text', delta: 'C', at: 8 }];
      eq(fresh(had, filled, 'turn-a'), [filled[4], filled[5]],
        'a turn the replay has filled in since (its effort, its model) is not given again, while two events alike that are new are both given');
    }

    /* ---------- the engine: opened while the program runs, it follows the program to its end ---------- */
    {
      const p = place('engine');
      const id = ID(1);
      const file = path.join(p.pdir, `${id}.jsonl`);
      const r = records(p.cwd, id);
      fs.writeFileSync(file, r.typed(ID(101), null, 'Run the long command, then say LEFT-DONE.') + r.call(ID(102), ID(101), 'toolu_fake_left1'));
      const left = await leave(p, id, file);
      const here = createProcesses({ dir: p.store });
      const engine = createEngine({ env: p.env, storageDir: p.store, channels: () => [chan], log: () => {}, processes: here });
      try {
        const rowsBefore = await engine.listSessions({ folders: [p.cwd] });
        const c = await engine.session(id, { cwd: p.cwd });
        const rec = recorder(c);
        const shown = await c.history();
        const turn = lastTurn(shown);
        const turnId = turn.length ? turn[0].turnId : '';
        eq([left.ready, rowsBefore.map((row) => [row.id, row.status]), c.status, turn.map((ev) => ev.type).filter((t) => t !== 'reasoning')],
          ['ready', [[id, 'working']], 'working', ['turnStart', 'userMessage', 'text', 'toolCall']],
          'opened while the program an earlier window left runs its turn, the conversation is working and its history ends with that turn running: its message, its reply so far and the Bash call with no result, no usage and no turnEnd');
        eq(c.followsOnly(), true, 'it says the turn it shows runs in a process it did not start, with no program of its own (followsOnly())');
        /* The fields a conversation the host runs gives the windows and a newer host (host.js snapOf()). */
        const fieldsOf = () => Object.fromEntries(c.remoteFields.filter((n) => typeof c[n] === 'function').map((n) => [n, c[n]()]));
        eq((fieldsOf().wouldWait || {}).reason, 'elsewhere',
          'and among the fields the host gives a window, wouldWait() says the conversation is open in another process, so that what is handed on there is not taken');
        eq(await left.tell({ append: r.result(ID(103), ID(102), 'toolu_fake_left1', 'LEFT-SHELL') }), 'appended', 'the program writes the call\'s result');
        const result = await rec.event((ev) => ev.type === 'toolResult' && ev.id === 'toolu_fake_left1');
        eq(result && result.content, 'LEFT-SHELL', 'the call\'s result the program wrote to the transcript afterwards is given');
        await left.tell({ append: r.reply(ID(104), ID(103), 'LEFT-DONE') });
        const reply = await rec.event((ev) => ev.type === 'text' && ev.delta === 'LEFT-DONE');
        const again = await c.history();
        eq([!!reply, rec.seen.some((ev) => ev.type === 'turnEnd'), c.status, lastTurn(again).filter((ev) => ev.type === 'toolResult' || ev.type === 'turnEnd' || (ev.type === 'text' && ev.delta === 'LEFT-DONE')).map((ev) => ev.type)],
          [true, false, 'working', ['toolResult', 'text']],
          'its reply is given too while the turn still runs, and a page that opens the conversation meanwhile gets the turn as given so far, still running');
        const from = rec.seen.length;
        const out = await left.tell({ exit: true });
        const end = await rec.event((ev) => ev.type === 'turnEnd', from);
        const rowsAfter = await engine.listSessions({ folders: [p.cwd] });
        eq([out.code, end && end.turnId === turnId, end && end.reason, c.status, here.left(id), rowsAfter.map((row) => [row.id, row.status])],
          [0, true, 'endTurn', 'idle', [], [[id, 'idle']]],
          'once the program exits the turn ends here, the conversation is idle and its list row is no longer working');
        eq(c.followsOnly(), false, 'and once that program has exited it no longer says so');
        eq(fieldsOf().wouldWait, null, 'nor does that field');
        eq([rec.seen.filter((ev) => ev.type === 'toolResult').length, rec.seen.filter((ev) => ev.type === 'text' && ev.delta === 'LEFT-DONE').length,
          rec.seen.filter((ev) => ev.type === 'turnStart').length, await c.catchUp()], [1, 1, 0, 0],
          'each thing the program wrote is given once, no turn is begun again, and catchUp() gives nothing more of that turn');
      } finally {
        await engine.dispose();
      }
    }

    /* ---------- abort(): the program an earlier window left is stopped, and the turn ends as stopped ---------- */
    if (process.platform !== 'linux') note('stopping a program an earlier window left needs the start time /proc gives in its session record; checked on Linux');
    else {
      const p = place('stop');
      const id = ID(2);
      const file = path.join(p.pdir, `${id}.jsonl`);
      const r = records(p.cwd, id);
      fs.writeFileSync(file, r.typed(ID(201), null, 'Run the long command.') + r.call(ID(202), ID(201), 'toolu_fake_left2'));
      const left = await leave(p, id, file);
      const c = createConversation({ ctx: { env: p.env, channels: () => [chan], log: () => {} }, cwd: p.cwd, sessionId: id, elsewhere: () => null, processes: createProcesses({ dir: p.store }), leftPollMs: 50 });
      const rec = recorder(c);
      try {
        await c.history();
        const was = c.status;
        c.abort();
        const out = await left.exited;
        const end = await rec.event((ev) => ev.type === 'turnEnd');
        eq([was, out.signal, end && end.reason, c.status], ['working', 'SIGTERM', 'aborted', 'idle'],
          'the stop button stops the program an earlier window left, as Stop the old process does, and the turn it ran ends as stopped');
      } finally {
        c.dispose();
      }
    }

    /* ---------- through a launcher: the claude process under it is not elsewhere, and the stop button stops it ---------- */
    if (process.platform !== 'linux') note('a program an earlier window left through a launcher: checked on Linux');
    else {
      const p = place('launcher');
      const id = ID(4);
      const file = path.join(p.pdir, `${id}.jsonl`);
      const r = records(p.cwd, id);
      fs.writeFileSync(file, r.typed(ID(401), null, 'Run the long command.') + r.call(ID(402), ID(401), 'toolu_fake_left4'));
      const left = await leave(p, id, file, { launcher: true });
      const engine = createEngine({ env: p.env, storageDir: p.store, channels: () => [chan], log: () => {}, processes: createProcesses({ dir: p.store }) });
      try {
        const where = await engine.runningElsewhere(id);
        const rows = await engine.listSessions({ folders: [p.cwd] });
        const c = await engine.session(id, { cwd: p.cwd });
        const rec = recorder(c);
        await c.history();
        const was = c.status;
        c.abort();
        const out = await left.exited;
        const end = await rec.event((ev) => ev.type === 'turnEnd');
        eq([left.ready, where, rows.map((row) => [row.id, row.status, row.elsewhere || null]), was, out.code, end && end.reason, c.status],
          ['ready', '', [[id, 'working', null]], 'working', 1, 'aborted', 'idle'],
          'when the program an earlier window left runs under a launcher, the claude process under it, whose session record names the conversation, is not taken for another program: the conversation opens and follows it, and the stop button stops that process, the launcher exiting with it');
      } finally {
        await engine.dispose();
      }
    }

    /* ---------- a page that starts the program as it opens: working while that program runs, idle after ---------- */
    {
      const p = place('start');
      const id = ID(5);
      const file = path.join(p.pdir, `${id}.jsonl`);
      const r = records(p.cwd, id);
      fs.writeFileSync(file, r.typed(ID(501), null, 'Run the long command.') + r.call(ID(502), ID(501), 'toolu_fake_left5'));
      const left = await leave(p, id, file);
      const engine = createEngine({ env: p.env, storageDir: p.store, channels: () => [chan], log: () => {}, processes: createProcesses({ dir: p.store }) });
      try {
        const c = await engine.session(id, { cwd: p.cwd });
        const rec = recorder(c);
        await c.history();
        const started = c.start();
        const during = c.status;
        await left.tell({ append: r.result(ID(503), ID(502), 'toolu_fake_left5', 'LEFT-SHELL') + r.reply(ID(504), ID(503), 'LEFT-DONE') });
        await left.tell({ exit: true });
        await rec.event((ev) => ev.type === 'turnEnd');
        await started;
        const open = (await engine.listSessions({ folders: [p.cwd] })).map((row) => row.status);
        c.dispose();
        const closed = (await engine.listSessions({ folders: [p.cwd] })).map((row) => row.status);
        eq([during, c.running(), c.status, open, closed], ['working', true, 'idle', ['idle'], ['idle']],
          'a page that starts the program as the conversation opens has it wait for the program an earlier window left, and once that one has exited and this one runs the conversation is idle, its row too, with the tab open and once it is closed');
      } finally {
        await engine.dispose();
      }
    }

    /* ---------- a message sent meanwhile begins its turn once that program's turn has ended ---------- */
    {
      const p = place('message');
      const id = ID(3);
      const file = path.join(p.pdir, `${id}.jsonl`);
      const r = records(p.cwd, id);
      fs.writeFileSync(file, r.typed(ID(301), null, 'Run the long command.') + r.call(ID(302), ID(301), 'toolu_fake_left3'));
      const left = await leave(p, id, file);
      const c = createConversation({ ctx: { env: p.env, channels: () => [chan], log: () => {} }, cwd: p.cwd, sessionId: id, elsewhere: () => null, processes: createProcesses({ dir: p.store }), leftPollMs: 50 });
      const rec = recorder(c);
      try {
        const shown = await c.history();
        const turnId = (lastTurn(shown)[0] || {}).turnId;
        const sent = c.send('And then the next thing.');
        /* The program writes the call's result; once that is given the message has been waiting a while. */
        await left.tell({ append: r.result(ID(303), ID(302), 'toolu_fake_left3', 'LEFT-SHELL') });
        await rec.event((ev) => ev.type === 'toolResult');
        eq([c.status, c.running(), c.unsent(), rec.seen.some((ev) => ev.type === 'turnStart' || ev.type === 'userMessage')],
          ['working', false, [{ text: 'And then the next thing.' }], false],
          'a message sent while the program an earlier window left runs its turn waits: no turn is begun for it and no program started');
        await left.tell({ append: r.reply(ID(304), ID(303), 'LEFT-DONE') });
        await left.tell({ exit: true });
        const done = await Promise.race([sent, new Promise((resolve) => setTimeout(() => resolve(null), 30000))]);
        const ends = rec.seen.map((ev, i) => [ev, i]).filter(([ev]) => ev.type === 'turnEnd' && ev.turnId === turnId).map(([, i]) => i);
        const begins = rec.seen.map((ev, i) => [ev, i]).filter(([ev]) => ev.type === 'turnStart').map(([, i]) => i);
        eq([ends.length, begins.length, ends[0] < begins[0], done && done.reason, rec.seen.some((ev) => ev.type === 'text' && ev.delta === 'NEXT-OK')], [1, 1, true, 'endTurn', true],
          'once that program has exited its turn ends, and then the message begins its turn in a program of this window, which answers it');
      } finally {
        c.dispose();
        await c.stopped();
      }
    }
  } finally {
    for (const child of children) {
      if (child.exitCode === null && child.signalCode === null) { bad(`the stand-in program ${child.pid} was still running at the end of the part`); try { child.kill('SIGKILL'); } catch (_) { /* gone */ } }
    }
  }
};
