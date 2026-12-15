// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A conversation host that hands a Claude Code conversation over to the next host while its program is busy: hosts in
 * this process, one after the other on one set of folders, the engine's programs in runners, a window through
 * remote.js, and a stand-in program that answers over stream-json as Claude Code 2.1.347 does. The program goes on in
 * the next host as it was: its input stays open; the turn it runs goes on there, its tool's result and its reply shown
 * in the window and in a window opened afterwards, the call not stopped; a permission it asks for, before the hand-over
 * or after it, is answered from the next host's window; a command it runs in the background goes on and ends there;
 * and a message sent in the next host goes to the same program at once.
 *
 * The stand-in reads each message's words: "tool <n>" calls Bash and waits until the file <n> is in its gates folder,
 * "ask <n>" calls Bash and asks for permission first (can_use_tool), "bg <n>" starts a command in the background that
 * ends once the file <n> is there; parts joined by " then " run in turn; anything else is echoed. With its input closed
 * it takes a permission it asked for as refused, as Claude Code does, and exits once it runs nothing. It logs each
 * message it reads and runs, each permission it asks for and the answer, the end of its input and its exit.
 */
const cp = require('child_process');
const fs = require('fs');
const path = require('path');

/* The stand-in program, written to a file and run by the runners. */
function liveProgram() {
  const fs = require('fs');
  const path = require('path');
  const args = process.argv.slice(2);
  const opt = (name) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : ''; };
  const session = opt('--resume') || opt('--session-id');
  const gates = process.env.RELAY_GATES || '';
  const logged = (o) => { if (process.env.RELAY_LOG) fs.appendFileSync(process.env.RELAY_LOG, JSON.stringify({ pid: process.pid, at: Date.now(), ...o }) + '\n'); };
  logged({ start: args.includes('--resume') ? 'resume' : 'new' });
  let seq = 0, asks = 0;
  const out = (m) => process.stdout.write(JSON.stringify(m) + '\n');
  const life = (uuid, state) => out({ type: 'command_lifecycle', command_uuid: uuid, state, session_id: session });
  const words = (m) => (m.message.content || []).map((b) => b.text || '').join('');
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const gate = async (name) => { while (!fs.existsSync(path.join(gates, name))) await sleep(30); };
  const uuid = () => `00000000-0000-4000-8000-${String(process.pid % 100000).padStart(6, '0')}${String(++seq).padStart(6, '0')}`;
  const say = (content) => out({ type: 'assistant', message: { model: 'claude-fake-1', id: `msg-${process.pid}-${seq}`, role: 'assistant', content }, parent_tool_use_id: null, session_id: session, uuid: uuid() });
  const text = (t) => say([{ type: 'text', text: t }]);
  const toolUse = (id, input) => say([{ type: 'tool_use', id, name: 'Bash', input }]);
  const toolResult = (id, content, { isError = false, meta = null } = {}) => out({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, content, ...(isError ? { is_error: true } : {}) }] },
    parent_tool_use_id: null, session_id: session, uuid: uuid(), ...(meta ? { tool_use_result: meta } : {}) });
  const result = () => out({ type: 'result', subtype: 'success', is_error: false, stop_reason: 'end_turn', num_turns: 1, total_cost_usd: 0, usage: {}, session_id: session });
  const asked = new Map();
  const background = new Map();
  let ended = false, running = false;
  const waiting = [];
  const exitIfDone = () => { if (ended && !running && !background.size) { logged({ exit: true }); process.exit(0); } };
  const ask = (toolId, command) => new Promise((resolve) => {
    const id = `ask-${process.pid}-${++asks}`;
    logged({ asked: command, id });
    if (ended) { resolve({ behavior: 'deny', message: 'The input is closed.' }); return; }
    asked.set(id, resolve);
    out({ type: 'control_request', request_id: id, request: { subtype: 'can_use_tool', tool_name: 'Bash', input: { command }, tool_use_id: toolId, permission_suggestions: [] } });
  });
  const tasks = () => [...background.entries()].map(([task, name]) => ({ task_id: task, task_type: 'local_bash', description: `Background ${name}` }));
  async function step(part) {
    const [verb, name] = part.trim().split(/\s+/);
    if (verb === 'tool' && name) {
      const id = `tu-${name}`;
      toolUse(id, { command: `wait ${name}` });
      await gate(name);
      toolResult(id, `waited ${name}`);
      text(`done ${name}`);
    } else if (verb === 'ask' && name) {
      const id = `tu-${name}`;
      toolUse(id, { command: `ask ${name}` });
      const r = await ask(id, `ask ${name}`);
      logged({ answered: name, behavior: r.behavior });
      toolResult(id, r.behavior === 'allow' ? `ran ${name}` : 'denied', { isError: r.behavior !== 'allow' });
      text(`answered ${r.behavior}`);
    } else if (verb === 'bg' && name) {
      const id = `tu-${name}`, task = `bg-${name}`;
      toolUse(id, { command: `bg ${name}`, run_in_background: true, description: `Background ${name}` });
      background.set(task, name);
      out({ type: 'system', subtype: 'background_tasks_changed', tasks: tasks(), session_id: session });
      out({ type: 'system', subtype: 'task_started', task_id: task, tool_use_id: id, task_type: 'local_bash', description: `Background ${name}`, is_backgrounded: true, session_id: session });
      toolResult(id, `Command running in background with ID: ${task}`, { meta: { backgroundTaskId: task } });
      text(`started ${name}`);
      gate(name).then(() => {
        background.delete(task);
        logged({ backgroundDone: name });
        out({ type: 'system', subtype: 'task_notification', task_id: task, tool_use_id: id, status: 'completed', summary: `Background ${name} done`, session_id: session });
        out({ type: 'system', subtype: 'background_tasks_changed', tasks: tasks(), session_id: session });
        exitIfDone();
      });
    } else text(`echo: ${part}`);
  }
  async function pump() {
    running = true;
    while (waiting.length) {
      const m = waiting.shift();
      const w = words(m);
      logged({ ran: w });
      life(m.uuid, 'started');
      out({ type: 'system', subtype: 'init', session_id: session, model: 'claude-fake-1', permissionMode: 'default', tools: [], cwd: process.cwd(), capabilities: ['lifecycle_idle_v1'] });
      out({ type: 'user', message: m.message, parent_tool_use_id: null, session_id: session, uuid: m.uuid, isReplay: true });
      for (const part of w.split(' then ')) await step(part);
      result();
      life(m.uuid, 'completed');
    }
    running = false;
    exitIfDone();
  }
  let buf = '';
  process.stdin.setEncoding('utf8');
  process.stdin.on('data', (d) => {
    buf += d;
    let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, i); buf = buf.slice(i + 1);
      if (!line.trim()) continue;
      const m = JSON.parse(line);
      if (m.type === 'control_response') {
        const r = m.response || {};
        const done = asked.get(r.request_id);
        logged({ response: r.request_id, known: !!done });
        if (done) { asked.delete(r.request_id); done(r.response || {}); }
        continue;
      }
      const req = m.type === 'control_request' ? m.request || {} : null;
      if (req) {
        const response = req.subtype === 'initialize' ? { commands: [{ name: 'fake', description: 'A command of the stand-in' }], models: [{ value: 'default', resolvedModel: 'claude-fake-1' }], current_permission_mode: 'default' }
          : req.subtype === 'get_settings' ? { applied: { model: 'claude-fake-1', effort: 'medium' }, effective: {} } : {};
        logged({ request: req.subtype });
        out({ type: 'control_response', response: { subtype: 'success', request_id: m.request_id, response } });
      } else if (m.type === 'user') {
        logged({ received: words(m), uuid: m.uuid });
        life(m.uuid, 'queued');
        waiting.push(m);
        if (!running) pump();
      }
    }
  });
  process.stdin.on('end', () => {
    ended = true;
    logged({ inputEnded: true });
    for (const [id, done] of [...asked]) { asked.delete(id); done({ behavior: 'deny', message: 'The input is closed.' }); }
    exitIfDone();
  });
}

module.exports = async ({ eq, ok, bad, note, tmp, root, wait }) => {
  if (process.platform === 'win32') { note('the runner checks run on Linux and macOS'); return; }
  const H = (f) => require(path.join(root, 'src', 'agent-host', f));
  const { dirs } = H('dirs.js');
  const { createHost } = H('host.js');
  const { createRunners } = H('runners.js');
  const remote = H('remote.js');
  const { createBackend: createRouter } = require(path.join(root, 'src', 'engines', 'index.js'));
  const { createProcesses } = require(path.join(root, 'src', 'engines', 'claude', 'processes.js'));
  const until = async (f, ms = 10000, step = 40) => { const end = Date.now() + ms; for (;;) { const v = await f(); if (v) return v; if (Date.now() > end) return v; await wait(step); } };
  const alive = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return !!e && e.code === 'EPERM'; } };

  const base = tmp('live-handover');
  const fake = path.join(base, 'live-claude.js');
  fs.writeFileSync(fake, `'use strict';\n(${liveProgram.toString()})();\n`);
  const log = path.join(base, 'live.jsonl');
  const gates = path.join(base, 'gates');
  fs.mkdirSync(gates);
  const open = (name) => fs.writeFileSync(path.join(gates, name), '');
  const lines = () => (fs.existsSync(log) ? fs.readFileSync(log, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []);
  const pidOf = (ran) => (lines().find((l) => l.ran === ran) || {}).pid;
  const chan = { name: 'Fake', program: process.execPath, args: [fake], env: { RELAY_LOG: log, RELAY_GATES: gates } };
  const env = { ...process.env, CLAUDE_CONFIG_DIR: tmp('live-handover-config') };
  for (const k of ['CLAUDECODE', 'CLAUDE_CODE_SESSION_ID', 'CLAUDE_CODE_ENTRYPOINT']) delete env[k];
  const cwd = tmp('live-handover-cwd');
  const store = tmp('live-handover-store');
  const d = dirs(path.join(base, 'agent-tower'));
  /* The hosts run in this process; each one's processes file names a host that has gone (a process that ran and ended),
     as the file of a host that handed over does once it has exited. */
  const gonePid = () => Number(cp.spawnSync(process.execPath, ['-e', 'process.stdout.write(String(process.pid))'], { encoding: 'utf8' }).stdout) || 0;
  const hostLog = [];
  const hosts = [];
  const startHost = async (what) => {
    const runners = createRunners({ d, node: process.execPath, log: (l) => hostLog.push(l) });
    const processes = createProcesses({ dir: store, host: gonePid() });
    const h = createHost({ d, version: 't', log: (l) => hostLog.push(l), runners, idleConversationMs: 600000, idleHostMs: 60000,
      makeBackend: () => createRouter({ engines: { claude: { channels: () => [chan], env, storageDir: store, spawn: runners.spawn, processes, log: (l) => hostLog.push(`engine: ${l}`) } } }) });
    eq(await h.listen(), { listening: true }, `${what} listens`);
    hosts.push(h);
    return h;
  };
  const tookOn = () => hostLog.filter((l) => /claude took on \d+ conversation\(s\) and \d+ program\(s\)/.test(l));
  /* Hands the host over and starts the next one; resolves once the next one has offered the runners to the engine. */
  const handOver = async (h, what) => {
    const before = tookOn().length;
    await h.close({ handoff: true });
    const next = await startHost(what);
    return { next, before };
  };
  const winLog = [];
  const window = () => remote.createBackend({ dirs: d, version: 't', start: () => {}, reconnectMs: 100, connectMs: 5000, log: (l) => winLog.push(`${Date.now()} ${l}`), engines: { claude: { channels: () => [chan], storageDir: store } } });
  const w = window();
  const windows = [w];
  /* The shape of a conversation's events, for comparing: a turn's start and end, the text, the tool calls and results, the
     permissions asked and answered, the background work. */
  const shape = (evs) => evs.filter((e) => ['turnStart', 'turnEnd', 'text', 'toolCall', 'toolResult', 'permission', 'permissionSettled', 'background'].includes(e.type)).map((e) => {
    if (e.type === 'turnStart') return 'start';
    if (e.type === 'turnEnd') return `end ${e.reason}`;
    if (e.type === 'text') return `text ${String(e.delta || e.text || '').trim()}`;
    if (e.type === 'toolCall') return `call ${e.id}`;
    if (e.type === 'toolResult') return `result ${e.id}${e.isError ? ' error' : ''}${e.outcome ? ` ${e.outcome}` : ''}`;
    if (e.type === 'permission') return 'permission';
    if (e.type === 'permissionSettled') return `answered ${e.decision}`;
    return `background ${e.id} ${e.status}`;
  });
  /* The text of the events joined, so that text split into deltas reads as one. */
  const textOf = (evs) => evs.filter((e) => e.type === 'text').map((e) => String(e.delta || e.text || '')).join('');
  try {
    let host = await startHost('the first host');

    /* ---------- a turn that runs a command, handed over; a permission asked after the hand-over ---------- */
    const c = await w.createSession(cwd, {});
    await c.history();
    const seen = [];
    c.on((ev) => seen.push(ev));
    const first = c.send('tool a then ask b');
    await until(() => seen.some((e) => e.type === 'toolCall' && e.id === 'tu-a'));
    const pid = pidOf('tool a then ask b');
    eq([!!pid, seen.filter((e) => e.type === 'turnStart').length], [true, 1], 'the turn runs its command in the first host');
    let r = await handOver(host, 'the second host');
    host = r.next;
    const c2 = await w.session(c.id);
    await until(() => tookOn().length > r.before, 10000);
    eq([alive(pid), lines().some((l) => l.pid === pid && l.inputEnded)], [true, false], 'the host handing over leaves the program running with its input open');
    eq(tookOn().slice(r.before).pop() || '', 'claude took on 1 conversation(s) and 1 program(s) an earlier host left', 'the next host takes the program on with its conversation');
    const seen2 = [];
    c2.on((ev) => seen2.push(ev));
    open('a');
    const asked = await until(() => lines().find((l) => l.pid === pid && l.asked === 'ask b'), 8000);
    const perm = await until(() => [...seen, ...seen2].find((e) => e.type === 'permission'), 8000);
    eq([!!asked, !!perm], [true, true], 'once the command ends the program asks for a permission, which the window of the next host shows');
    if (perm) c2.respondPermission(perm.requestId, 'allowOnce');
    const answered = await until(() => lines().find((l) => l.pid === pid && l.answered === 'b'), 8000);
    eq(answered ? answered.behavior : 'none', 'allow', 'the permission asked after the hand-over is answered from the next host\'s window');
    await until(() => [...seen, ...seen2].some((e) => e.type === 'turnEnd'), 8000);
    const whole = await c2.history();
    eq(shape(whole).filter((s) => !s.startsWith('background')),
      ['start', 'call tu-a', 'result tu-a', 'text done a', 'call tu-b', 'permission', 'answered allowOnce', 'result tu-b', 'text answered allow', 'end endTurn'],
      'the window has the whole turn once, its command\'s result and its reply after the hand-over among it, the command not stopped');
    const w2 = window();
    windows.push(w2);
    const fresh = await (await w2.session(c.id)).history();
    eq([textOf(fresh).includes('done a'), textOf(fresh).includes('answered allow'), shape(fresh).includes('end endTurn')], [true, true, true],
      'a window opened afterwards shows the rest of the turn too');
    const echo = await c2.send('hello');
    const helloBy = (lines().find((l) => l.ran === 'hello') || {}).pid;
    eq([echo && echo.reason, helloBy === pid, alive(pid)], ['endTurn', true, true], 'a message sent in the next host goes to the same program, which answers it at once');

    /* ---------- a permission that waits as the host hands over ---------- */
    const p = await w.createSession(cwd, {});
    await p.history();
    const pseen = [];
    p.on((ev) => pseen.push(ev));
    p.send('ask d');
    const waited = await until(() => pseen.find((e) => e.type === 'permission'), 8000);
    const ppid = pidOf('ask d');
    eq([!!waited, !!ppid], [true, true], 'a turn waits for a permission');
    r = await handOver(host, 'the third host');
    host = r.next;
    const p2 = await w.session(p.id);
    await until(() => tookOn().length > r.before, 10000);
    eq([alive(ppid), lines().some((l) => l.pid === ppid && (l.inputEnded || l.answered === 'd'))], [true, false], 'the program is left waiting for the answer, its input open');
    const open2 = await until(async () => { const h = await p2.history(); return h.find((e) => e.type === 'permission' && waited && e.requestId === waited.requestId); }, 5000);
    eq(!!open2, true, 'the next host\'s window shows the permission still open');
    if (waited) p2.respondPermission(waited.requestId, 'allowOnce');
    const pAnswer = await until(() => lines().find((l) => l.pid === ppid && l.answered === 'd'), 8000);
    eq(pAnswer ? pAnswer.behavior : 'none', 'allow', 'the permission that waited is answered from the next host\'s window');
    const pwhole = await until(async () => { const h = await p2.history(); return shape(h).includes('end endTurn') ? h : null; }, 8000);
    eq(pwhole ? shape(pwhole) : null, ['start', 'call tu-d', 'permission', 'answered allowOnce', 'result tu-d', 'text answered allow', 'end endTurn'], 'the turn goes on from the answer and ends');

    /* ---------- a turn over, a command left running in the background ---------- */
    const b = await w.createSession(cwd, {});
    await b.history();
    const bseen = [];
    b.on((ev) => bseen.push(ev));
    const bEnd = await b.send('bg e');
    const bpid = pidOf('bg e');
    eq([bEnd && bEnd.reason, bseen.filter((e) => e.type === 'background' && e.id === 'tu-e').map((e) => e.status).pop()], ['endTurn', 'running'], 'the turn ends with a command left running in the background');
    r = await handOver(host, 'the fourth host');
    host = r.next;
    const b2 = await w.session(b.id);
    await until(() => tookOn().length > r.before, 10000);
    eq([alive(bpid), lines().some((l) => l.pid === bpid && l.inputEnded)], [true, false], 'the program with only background work is left running, its input open');
    const bseen2 = [];
    b2.on((ev) => bseen2.push(ev));
    open('e');
    const bDone = await until(async () => { const h = await b2.history(); return h.some((e) => e.type === 'background' && e.id === 'tu-e' && e.status === 'done') ? h : null; }, 8000);
    eq(!!bDone, true, 'the command ends in the background of the next host, and its window hears of it');
    const later = await b2.send('after');
    eq([later && later.reason, (lines().find((l) => l.ran === 'after') || {}).pid === bpid], ['endTurn', true], 'a message sent then goes to the same program');
  } catch (e) {
    bad(`a host handing over a busy Claude Code program: ${(e && e.stack) || e}; host log: ${hostLog.slice(-14).join(' | ').slice(0, 2500)}`);
  } finally {
    for (const x of windows) { try { await x.dispose(); } catch (_) { /* gone */ } }
    const last = hosts[hosts.length - 1];
    if (last) await last.close({});
    /* What a check that failed left waiting goes on and ends; a stand-in still running after that is stopped. */
    for (const g of ['a', 'b', 'd', 'e']) open(g);
    await wait(400);
    for (const n of [...new Set(lines().map((l) => l.pid))]) if (alive(n)) { try { process.kill(n, 'SIGTERM'); } catch (_) { /* gone */ } }
  }
  ok('the hosts and their runners stopped');
};
