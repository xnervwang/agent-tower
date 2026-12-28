// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Claude Code conversation opened while a program an earlier conversation host left goes on in its runner, its
 * input still open (src/engines/claude/processes.js inputHeld(), conversation.js followLeft(), left-turn.js): no host
 * reaches that runner, and the program does not end by itself at the end of its turn. The conversation says what that
 * program's own session record says: working while its turn runs, idle once it is over, with the turn's end given as
 * the transcript has it, as steward-peek.js says from the same record. wouldWait() names that program, so that what
 * is handed on from elsewhere is not taken (module-api.js deliver()). A message sent from its page is held with a line
 * that names the process and offers Switch now, which stops it; the message then begins its turn in a program of this
 * conversation. A program whose input closed (a window that reloaded) is not one of these: it ends with its turn, and
 * wouldWait() says nothing of it. Against stand-in programs, a stand-in runner and transcripts of the check's own, with
 * made-up ids; every wait is for an event, a line of a stand-in or a process's exit.
 */
const fs = require('fs');
const path = require('path');
const childProcess = require('child_process');

/* The stand-in for the program an earlier host left: started with `--resume <id>`, it keeps the session record Claude
   Code keeps for a process (sessions/<pid>.json, with the start time /proc gives), and for each line on its input
   appends a record to the transcript LEFT_TRANSCRIPT, sets the record's status, or exits, answering `done`. */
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
  const keep = (status) => fsx.writeFileSync(record, JSON.stringify({ pid: process.pid, sessionId: sid, cwd: process.cwd(), startedAt: Date.now(), procStart, kind: 'interactive', entrypoint: 'sdk-cli', status }));
  keep('busy');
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
      if (typeof m.append === 'string') fsx.appendFileSync(process.env.LEFT_TRANSCRIPT, m.append);
      if (typeof m.status === 'string') keep(m.status);
      if (m.exit) { try { fsx.unlinkSync(record); } catch (_) { /* gone */ } process.exit(0); }
      say('done');
    }
  });
  /* Its input closes once whatever holds it has gone: it goes too, as no one is left to tell it anything. */
  process.stdin.on('end', () => { try { fsx.unlinkSync(record); } catch (_) { /* gone */ } process.exit(0); });
  say('ready');
}

/* A stand-in runner, a file named runner.js as the conversation host's is: it starts LEFT_PROGRAM with its own
   arguments, holds its input open, writes to it what it is given on its own input, gives its output on, says its pid
   first and how it ended last. */
function runnerProgram() {
  const child = require('child_process').spawn(process.execPath, [process.env.LEFT_PROGRAM, ...process.argv.slice(2)], { stdio: ['pipe', 'pipe', 'ignore'] });
  process.stdout.write(`pid ${child.pid}\n`);
  child.stdout.on('data', (d) => process.stdout.write(d));
  process.stdin.on('data', (d) => child.stdin.write(d));
  child.on('exit', (code, signal) => { process.stdout.write(`exited ${code} ${signal}\n`); process.exit(0); });
}

/* The stand-in for this conversation's own program: answers every control request, and a message with a reply. */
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
        out({ type: 'assistant', message: { id: 'msg_fake_h1', role: 'assistant', model: 'claude-fake-1', content: [{ type: 'text', text: 'HERE-OK' }] }, parent_tool_use_id: null });
        out({ type: 'result', subtype: 'success', is_error: false, num_turns: 1, stop_reason: 'end_turn', total_cost_usd: 0.01, usage: { input_tokens: 1, output_tokens: 1 }, modelUsage: {} });
      }
    }
  });
  process.stdin.on('end', () => process.exit(0));
}

module.exports = async ({ eq, bad, note, tmp, root }) => {
  if (process.platform !== 'linux') { note('a program whose runner holds its input is told by the parent and the pipe /proc gives, and stopped by the start time it gives; checked on Linux'); return; }
  const C = path.join(root, 'src', 'engines', 'claude');
  const { createConversation } = require(path.join(C, 'conversation.js'));
  const { createEngine } = require(path.join(C, 'index.js'));
  const { createProcesses } = require(path.join(C, 'processes.js'));
  const S = require(path.join(C, 'sessions.js'));
  const peeking = require(path.join(root, 'chat', 'claude-plugin', 'agent-work-plan', 'hooks', 'peeking.js'));
  const bin = tmp('left-held-bin');
  const leftJs = path.join(bin, 'left-claude.js');
  const quietJs = path.join(bin, 'quiet-claude.js');
  const runnerJs = path.join(bin, 'runner.js');
  fs.writeFileSync(leftJs, `'use strict';\n(${leftProgram.toString()})();\n`);
  fs.writeFileSync(quietJs, `'use strict';\n(${quietProgram.toString()})();\n`);
  fs.writeFileSync(runnerJs, `'use strict';\n(${runnerProgram.toString()})();\n`);
  const chan = { name: 'Quiet', program: process.execPath, args: [quietJs], env: {} };
  const ID = (n) => `00000000-8888-4888-8888-${String(n).padStart(12, '0')}`;
  /* The pid of a process that has exited: the conversation host that left the program. */
  const goneHost = childProcess.spawnSync(process.execPath, ['-e', '']).pid;
  const spawned = [];

  const place = (name) => {
    const config = tmp(`left-held-${name}-config`);
    const cwd = tmp(`left-held-${name}-cwd`);
    const store = tmp(`left-held-${name}-store`);
    const env = { ...process.env, CLAUDE_CONFIG_DIR: config };
    for (const k of ['CLAUDECODE', 'CLAUDE_CODE_SESSION_ID', 'CLAUDE_CODE_ENTRYPOINT']) delete env[k];
    const pdir = path.join(config, 'projects', S.projectName(cwd));
    fs.mkdirSync(pdir, { recursive: true });
    return { config, cwd, store, env, pdir };
  };
  const records = (cwd, id) => {
    let t = Date.parse('2026-03-02T10:00:00.000Z');
    const rec = (o) => `${JSON.stringify({ parentUuid: null, isSidechain: false, cwd, sessionId: id, version: '2.1.346', timestamp: new Date(t += 1000).toISOString(), ...o })}\n`;
    const usage = { input_tokens: 10, output_tokens: 5, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 };
    const call = (uuid, parent, tool) => rec({ type: 'assistant', uuid, parentUuid: parent, message: { id: `msg_${uuid.slice(-4)}`, role: 'assistant', model: 'claude-fake-1', stop_reason: 'tool_use', usage,
      content: [{ type: 'text', text: 'Running it.' }, { type: 'tool_use', id: tool, name: 'Bash', input: { command: 'sleep 5; echo HELD-SHELL', description: 'Wait' } }] } });
    const result = (uuid, parent, tool, text) => rec({ type: 'user', uuid, parentUuid: parent, message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: tool, content: text, is_error: false }] },
      toolUseResult: { stdout: text, stderr: '', interrupted: false } });
    const reply = (uuid, parent, text) => rec({ type: 'assistant', uuid, parentUuid: parent, message: { id: `msg_${uuid.slice(-4)}`, role: 'assistant', model: 'claude-fake-1', stop_reason: 'end_turn', usage,
      content: [{ type: 'text', text }] } });
    const typed = (uuid, parent, text) => rec({ type: 'user', uuid, parentUuid: parent, message: { role: 'user', content: text }, origin: { kind: 'human' } });
    return { call, result, reply, typed };
  };
  /* A process the check reads lines from: `line()` gives the next one, '' once it has exited. */
  const lines = (child) => {
    const got = [];
    let wake = null;
    let pending = '';
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', (d) => { pending += d; let i; while ((i = pending.indexOf('\n')) >= 0) { got.push(pending.slice(0, i)); pending = pending.slice(i + 1); } if (wake) wake(); });
    const exited = new Promise((resolve) => child.on('exit', (code, signal) => resolve({ code, signal })));
    const line = async () => {
      while (!got.length) {
        const gone = await Promise.race([new Promise((r) => { wake = () => { wake = null; r(false); }; }), exited.then(() => true)]);
        if (gone && !got.length) return '';
      }
      return got.shift();
    };
    return { line, exited };
  };
  /* The program an earlier host left in its runner, entered in the engine's processes file as that host started it. */
  const leaveInRunner = async (p, id, file) => {
    const runner = childProcess.spawn(process.execPath, [runnerJs, '--resume', id], { cwd: p.cwd, env: { ...p.env, LEFT_TRANSCRIPT: file, LEFT_PROGRAM: leftJs }, stdio: ['pipe', 'pipe', 'ignore'] });
    spawned.push(runner);
    const r = lines(runner);
    const pid = Number((await r.line()).split(' ')[1]);
    const ready = await r.line();
    createProcesses({ dir: p.store, host: goneHost }).started(pid, id);
    const tell = async (m) => { runner.stdin.write(`${JSON.stringify(m)}\n`); return r.line(); };
    /* How the program ended, as the runner says it. */
    const ended = (ms = 30000) => Promise.race([(async () => { for (;;) { const l = await r.line(); if (!l || l.startsWith('exited')) return l; } })(),
      new Promise((resolve) => setTimeout(() => resolve('still running'), ms))]);
    return { pid, ready, tell, ended, exited: r.exited };
  };
  /* The program an earlier window left, its input closed as that window's extension host went. */
  const leaveClosed = async (p, id, file) => {
    const child = childProcess.spawn(process.execPath, [leftJs, '--resume', id], { cwd: p.cwd, env: { ...p.env, LEFT_TRANSCRIPT: file }, stdio: ['pipe', 'pipe', 'ignore'] });
    spawned.push(child);
    const r = lines(child);
    const ready = await r.line();
    createProcesses({ dir: p.store, host: goneHost }).started(child.pid, id);
    return { child, ready, tell: async (m) => { child.stdin.write(`${JSON.stringify(m)}\n`); return m.exit ? r.exited : r.line(); }, exited: r.exited };
  };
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
  /* steward-peek.js's state of conversation `id`, read from the Claude Code folder `config`. */
  const peekState = (config, id) => {
    const was = process.env.CLAUDE_CONFIG_DIR;
    process.env.CLAUDE_CONFIG_DIR = config;
    try { return peeking.state_of(id); } finally { if (was === undefined) delete process.env.CLAUDE_CONFIG_DIR; else process.env.CLAUDE_CONFIG_DIR = was; }
  };
  const statusSoon = async (c, want, ms = 10000) => { const end = Date.now() + ms; while (c.status !== want && Date.now() < end) await new Promise((r) => setTimeout(r, 20)); return c.status; };

  try {
    /* ---------- its runner holds its input: the conversation says what that program's record says ---------- */
    {
      const p = place('held');
      const id = ID(1);
      const file = path.join(p.pdir, `${id}.jsonl`);
      const r = records(p.cwd, id);
      fs.writeFileSync(file, r.typed(ID(101), null, 'Run the command, then say HELD-DONE.') + r.call(ID(102), ID(101), 'toolu_fake_held1'));
      const left = await leaveInRunner(p, id, file);
      const here = createProcesses({ dir: p.store });
      const c = createConversation({ ctx: { env: p.env, channels: () => [chan], log: () => {} }, cwd: p.cwd, sessionId: id, elsewhere: () => null, processes: here, leftPollMs: 50 });
      const rec = recorder(c);
      try {
        await c.history();
        const waits = c.wouldWait();
        eq([left.ready, here.left(id), (typeof here.inputHeld === 'function' ? here.inputHeld(left.pid) : 'no inputHeld'), c.status, peekState(p.config, id), waits && waits.reason, waits && new RegExp(`process ${left.pid}\\b`).test(waits.where)],
          ['ready', [left.pid], true, 'working', 'working', 'left', true],
          'opened while a program an earlier host left runs its turn in a runner that holds its input, the conversation is working, as that program\'s session record says, and wouldWait() names that program');
        await left.tell({ append: r.result(ID(103), ID(102), 'toolu_fake_held1', 'HELD-SHELL') + r.reply(ID(104), ID(103), 'HELD-DONE') });
        await rec.event((ev) => ev.type === 'text' && ev.delta === 'HELD-DONE');
        eq([c.status, rec.seen.some((ev) => ev.type === 'turnEnd')], ['working', false], 'while its record says it works, the turn it runs is still shown running');
        await left.tell({ status: 'idle' });
        const end = await rec.event((ev) => ev.type === 'turnEnd');
        eq([!!end, end && end.reason, await statusSoon(c, 'idle'), peekState(p.config, id), here.left(id)], [true, 'endTurn', 'idle', 'idle', [left.pid]],
          'once its record says it is idle the turn\'s end is given and the conversation is idle, as steward-peek.js says, though the program goes on');
        const from = rec.seen.length;
        const sent = c.send('Over to you here.');
        const held = await rec.event((ev) => ev.type === 'userMessage' && ev.text === 'Over to you here.', from);
        const wait = await rec.event((ev) => ev.type === 'sendWait' && ev.reason === 'left', from);
        eq([!!held && held.held === true && held.waiting === true, !!wait && wait.canSwitch === true, !!wait && new RegExp(`process ${left.pid}\\b`).test(wait.where), c.wouldWait() && c.wouldWait().reason],
          [true, true, true, 'left'],
          'a message sent meanwhile is held, with a line that names that program and offers Switch now');
        eq(c.switchNow(), true, 'Switch now stops that program');
        const how = await left.ended();
        const begun = await rec.event((ev) => ev.type === 'turnStart', from);
        const done = await Promise.race([sent, new Promise((resolve) => setTimeout(() => resolve(null), 30000))]);
        eq([/^exited \S+ SIGTERM$|^exited 143 /.test(how), !!begun, done && done.reason, rec.seen.some((ev) => ev.type === 'text' && ev.delta === 'HERE-OK'), c.wouldWait()],
          [true, true, 'endTurn', true, null],
          'once it has exited the message begins its turn in a program of this conversation, which answers it, and nothing waits any more');
      } finally {
        c.dispose();
        await c.stopped();
      }
    }

    /* ---------- the session list: its row says what that program's record says ---------- */
    {
      const p = place('list');
      const id = ID(3);
      const file = path.join(p.pdir, `${id}.jsonl`);
      const r = records(p.cwd, id);
      fs.writeFileSync(file, r.typed(ID(301), null, 'Run the command.') + r.call(ID(302), ID(301), 'toolu_fake_held3'));
      const left = await leaveInRunner(p, id, file);
      const engine = createEngine({ env: p.env, storageDir: p.store, channels: () => [chan], log: () => {}, processes: createProcesses({ dir: p.store }) });
      try {
        const busy = (await engine.listSessions({ folders: [p.cwd] })).map((row) => [row.id, row.status]);
        await left.tell({ append: r.result(ID(303), ID(302), 'toolu_fake_held3', 'HELD-SHELL') + r.reply(ID(304), ID(303), 'HELD-DONE') });
        await left.tell({ status: 'idle' });
        const idle = (await engine.listSessions({ folders: [p.cwd] })).map((row) => [row.id, row.status]);
        eq([busy, idle, peekState(p.config, id)], [[[id, 'working']], [[id, 'idle']], 'idle'],
          'the list row of a conversation whose program an earlier host left in its runner is working while that program\'s record says so, and idle once it says it is idle, as steward-peek.js says');
        await left.tell({ exit: true });
        await left.ended();
      } finally {
        await engine.dispose();
      }
    }

    /* ---------- its input closed: it ends with its turn, and nothing is said of it ---------- */
    {
      const p = place('closed');
      const id = ID(2);
      const file = path.join(p.pdir, `${id}.jsonl`);
      const r = records(p.cwd, id);
      fs.writeFileSync(file, r.typed(ID(201), null, 'Run the command.') + r.call(ID(202), ID(201), 'toolu_fake_held2'));
      const left = await leaveClosed(p, id, file);
      const here = createProcesses({ dir: p.store });
      const c = createConversation({ ctx: { env: p.env, channels: () => [chan], log: () => {} }, cwd: p.cwd, sessionId: id, elsewhere: () => null, processes: here, leftPollMs: 50 });
      try {
        await c.history();
        eq([left.ready, (typeof here.inputHeld === 'function' ? here.inputHeld(left.child.pid) : 'no inputHeld'), c.status, c.wouldWait()], ['ready', false, 'working', null],
          'a program whose input closed is not held by a runner: the conversation is working until it exits, and wouldWait() says nothing of it');
        await left.tell({ exit: true });
        eq(await statusSoon(c, 'idle'), 'idle', 'it is idle once that program has exited');
      } finally {
        c.dispose();
        await c.stopped();
      }
    }
  } finally {
    for (const child of spawned) {
      if (child.exitCode === null && child.signalCode === null) { bad(`the stand-in ${child.pid} was still running at the end of the part`); try { child.kill('SIGKILL'); } catch (_) { /* gone */ } }
    }
  }
};
