// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The next conversation host takes on several Claude Code programs an earlier one left running (the engine's adopt(),
 * conversation.js takeOver()), waiting while it reads their output (protocol.js, and the runner's
 * connection, src/agent-host/runners.js connectRunner()).
 *
 * Seven conversations each run two turns of large messages and are then left waiting for a permission, and handed over.
 * Two next engines that each take over the same programs, one engine one at a time and the other as many at once as its
 * default allows, give back the same conversations, in the order given and in the state the first engine handed over;
 * the program that cannot be asked to send its output again is not killed; its input is closed so that it finishes what
 * it is running on its own, and the others are taken on all the same. With each program's output held until the check
 * lets it go, the order of what the engine does shows that it reads several programs again at once, no more than that
 * number, and starts on the next as one is done. Each turn then ends there under the id the first engine gave it.
 *
 * A line of megabytes that comes in many chunks is read whole, by the protocol and by the runner's connection, as are
 * several lines in one chunk, each as JSON reads it. A runner that sends a program's output again (runner.js follow)
 * still answers other requests while it does, and the output arrives whole, followed by anything the program wrote in
 * the meantime. The programs of the engine part are stand-ins in this process, the program the runner starts a node
 * script; ids and words are made up.
 */
const net = require('net');
const path = require('path');
const { EventEmitter } = require('events');
const { PassThrough } = require('stream');

const MODEL = 'claude-fake-1';
const PID = 65100;
/* What a runner sends of the output at a time, as 64 KB reads of its socket give it; and the words of each large
   message, with a character of two bytes in every hundred so that chunks split them. */
const CHUNK = 64 * 1024;
const FILL = ('é' + 'x'.repeat(99)).repeat(2000);

/*
 * The program as the checks speak for it, one per start (spawn()): it answers the control requests, runs a message
 * as a turn that says the message back, and a message `tool: <command>` as a turn that calls Bash and waits for the
 * permission (perm-<n>), which once answered ends the turn. Its output is kept (`bytes`), as a runner keeps it. The
 * child the first engine starts has checkpoint() and detach(); taken() gives the child a later engine gets from the
 * runner, whose follow(from) sends the output kept from `from` on in CHUNK pieces, then what the program says after
 * (`drives`: the program reads what is written to this child; `hold`: the output waits for release(); `fails`:
 * follow() throws, as for a runner that is gone).
 */
function program(n, args) {
  const opt = (name) => { const i = args.indexOf(name); return i >= 0 ? String(args[i + 1] || '') : ''; };
  const p = { n, pid: PID + n, sid: opt('--session-id') || opt('--resume'), bytes: [], kept: null, reader: null, perm: `perm-${n}`, tool: `toolu-${n}`, last: '' };
  let seq = 0;
  const uuid = () => `00000000-0000-4000-8${String(n).padStart(3, '0')}-${String(++seq).padStart(12, '0')}`;
  const say = (m) => {
    const line = Buffer.from(`${JSON.stringify({ session_id: p.sid, ...m })}\n`, 'utf8');
    p.bytes.push(line);
    if (p.reader) p.reader.stdout.write(line);
  };
  const result = () => say({ type: 'result', subtype: 'success', is_error: false, stop_reason: 'end_turn', num_turns: 1, total_cost_usd: 0, usage: {} });
  const words = (m) => (Array.isArray(m.message.content) ? m.message.content.map((b) => b.text || '').join('') : String(m.message.content || ''));
  const onLine = (m) => {
    if (m.type === 'control_request') {
      const sub = m.request && m.request.subtype;
      const response = sub === 'initialize' ? { commands: [], models: [{ value: 'default', resolvedModel: MODEL }], current_permission_mode: 'default' }
        : sub === 'get_settings' ? { applied: { model: MODEL, effort: 'medium' }, effective: {} } : {};
      say({ type: 'control_response', response: { subtype: 'success', request_id: m.request_id, response } });
    } else if (m.type === 'control_response' && m.response && m.response.request_id === p.perm) {
      say({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: p.tool, content: 'waiting' }] }, parent_tool_use_id: null, uuid: uuid() });
      say({ type: 'assistant', message: { model: MODEL, id: `msg-${n}-end`, role: 'assistant', content: [{ type: 'text', text: 'Ran it.' }] }, parent_tool_use_id: null, uuid: uuid() });
      result();
      say({ type: 'command_lifecycle', command_uuid: p.last, state: 'completed' });
    } else if (m.type === 'user') {
      const text = words(m);
      p.last = m.uuid;
      say({ type: 'command_lifecycle', command_uuid: m.uuid, state: 'started' });
      say({ type: 'system', subtype: 'init', model: MODEL, permissionMode: 'default', tools: ['Bash'], cwd: '/w', capabilities: ['lifecycle_idle_v1'] });
      say({ type: 'user', message: m.message, parent_tool_use_id: null, uuid: m.uuid, isReplay: true });
      if (text.startsWith('tool:')) {
        const command = text.slice(5).trim();
        say({ type: 'assistant', message: { model: MODEL, id: `msg-${n}-${seq}`, role: 'assistant', content: [{ type: 'tool_use', id: p.tool, name: 'Bash', input: { command } }] }, parent_tool_use_id: null, uuid: uuid() });
        say({ type: 'control_request', request_id: p.perm, request: { subtype: 'can_use_tool', tool_name: 'Bash', input: { command }, tool_use_id: p.tool, permission_suggestions: [] } });
        return;
      }
      say({ type: 'assistant', message: { model: MODEL, id: `msg-${n}-${seq}`, role: 'assistant', content: [{ type: 'text', text: `Read: ${text}` }] }, parent_tool_use_id: null, uuid: uuid() });
      result();
      say({ type: 'command_lifecycle', command_uuid: m.uuid, state: 'completed' });
    }
  };
  const child = (drives) => {
    const c = new EventEmitter();
    c.pid = p.pid; c.stdin = new PassThrough(); c.stdout = new PassThrough(); c.stderr = new PassThrough();
    c.exitCode = null; c.signalCode = null;
    let buf = '';
    c.stdin.on('data', (d) => {
      buf += d;
      let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, i);
        buf = buf.slice(i + 1);
        if (drives && line.trim()) onLine(JSON.parse(line));
      }
    });
    c.kill = () => { c.killed = true; return true; };
    return c;
  };
  p.first = () => {
    const c = child(true);
    c.checkpoint = (state) => { p.kept = state; return true; };
    c.detach = () => { if (p.reader === c) p.reader = null; };
    p.reader = c;
    return c;
  };
  p.taken = ({ drives = false, hold = false, fails = false, order = null } = {}) => {
    const c = child(drives);
    c.kept = p.kept;
    c.stops = [];
    c.stop = (ms) => { c.stops.push(ms); };
    c.follow = (from) => {
      /* As a runner's child marks itself followed before it asks (src/agent-host/runners.js inventory()). */
      c.following = true;
      if (order) order.push(`follow ${n}`);
      if (fails) throw new Error('the runner is gone');
      const go = () => {
        const all = Buffer.concat(p.bytes).subarray(Math.max(0, Number(from) || 0));
        for (let i = 0; i < all.length; i += CHUNK) c.stdout.write(all.subarray(i, i + CHUNK));
        if (drives) p.reader = c;
      };
      if (hold) c.release = go; else go();
    };
    return c;
  };
  return p;
}

module.exports = async ({ eq, ok, note, tmp, root, wait }) => {
  const { createEngine } = require(path.join(root, 'src', 'engines', 'claude', 'index.js'));
  const { createProtocol } = require(path.join(root, 'src', 'engines', 'claude', 'protocol.js'));
  const { connectRunner } = require(path.join(root, 'src', 'agent-host', 'runners.js'));
  const { RUNNER_PROTOCOL } = require(path.join(root, 'src', 'agent-host', 'dirs.js'));
  const until = async (cond, what, ms = 10000) => {
    const end = Date.now() + ms;
    while (!cond()) { if (Date.now() > end) throw new Error(`${what}: not reached in ${ms} ms`); await wait(5); }
  };

  /* ---------- a line of megabytes in many chunks, and several lines in one ---------- */
  {
    const big = { type: 'user', text: ('é' + 'y'.repeat(99)).repeat(30000) };
    const head = [big, { type: 'system', n: 1 }, { type: 'system', n: 2 }].map((m) => JSON.stringify(m)).join('\n') + '\nnot json\n';
    const bytes = Buffer.from(`${head}{"type":"system","n":3}`, 'utf8');
    /* The output as bytes, cut every 4093 of them, characters of two bytes among the cuts. */
    const output = new PassThrough();
    const got = [], noise = [];
    let closed = 0;
    const p = createProtocol({ output, input: null, onMessage: (m) => got.push(m), onNoise: (l) => noise.push(l), onClose: () => { closed += 1; } });
    for (let i = 0; i < bytes.length; i += 4093) output.write(bytes.subarray(i, i + 4093));
    await until(() => got.length >= 3 && noise.length >= 1, 'the protocol\'s lines');
    eq([got.map((m) => m.n || m.type), got[0].text === big.text, noise, p.position], [['user', 1, 2], true, ['not json'], Buffer.byteLength(head, 'utf8')],
      'a line of megabytes that comes in many chunks is read whole, character for character, and the position counts its bytes');
    output.end();
    await until(() => closed === 1, 'the end of the output');
    eq(got.map((m) => m.n || m.type), ['user', 1, 2, 3], 'at the end of the output the line not ended yet is read');
    /* feed(), given the same output as text in pieces. */
    const fed = [];
    const f = createProtocol({ output: null, input: null, onMessage: (m) => fed.push(m) });
    const text = bytes.toString('utf8');
    for (let i = 0; i < text.length; i += 4093) f.feed(text.slice(i, i + 4093));
    eq([fed.map((m) => m.n || m.type), fed[0] && fed[0].text === big.text, f.position], [['user', 1, 2], true, Buffer.byteLength(head, 'utf8')], 'feed() reads the same lines');
  }

  /* ---------- the runner's connection: an `out` line of megabytes, then two lines in one chunk ---------- */
  {
    const sock = process.platform === 'win32' ? `\\\\.\\pipe\\agent-tower-check-${process.pid}-adopt` : path.join(tmp('adopt-sock'), 's');
    const data = Buffer.from(FILL.repeat(8), 'utf8').toString('base64');
    const server = net.createServer((c) => {
      c.setEncoding('utf8');
      c.write(`${JSON.stringify({ t: 'hello', protocol: RUNNER_PROTOCOL, id: 'r1', nonce: 'n1' })}\n`);
      let buf = '';
      c.on('data', (d) => {
        buf += d;
        let i;
        while ((i = buf.indexOf('\n')) >= 0) {
          const m = JSON.parse(buf.slice(0, i));
          buf = buf.slice(i + 1);
          if (m.t === 'auth') c.write(`${JSON.stringify({ t: 'ready', pid: 4242, size: 0, exit: null })}\n`);
          if (m.t === 'follow') {
            const line = `${JSON.stringify({ t: 'out', at: 0, data })}\n`;
            for (let k = 0; k < line.length; k += 1000) c.write(line.slice(k, k + 1000));
            /* `out` lines written otherwise than the runner writes them, with an escape and with the keys in another
               order, in one chunk. */
            c.write('{"t":"out","at":5,"data":"a\\u0041"}\n{"at":7,"t":"out","data":"QQ=="}\n');
            c.write(`${JSON.stringify({ t: 'err', data: 'eA==' })}\n${JSON.stringify({ t: 'exit', code: 0, signal: null })}\n`);
          }
        }
      });
    });
    await new Promise((r) => server.listen(sock, r));
    const conn = await connectRunner(sock, 'k');
    const got = [];
    conn.onMessage((m) => got.push(m));
    conn.send({ t: 'follow', from: 0 });
    await until(() => got.length >= 5, 'the runner\'s lines');
    eq([conn.ready.pid, got.map((m) => m.t), got[0].data === data, got[0].data.length, got[0].at], [4242, ['out', 'out', 'out', 'err', 'exit'], true, data.length, 0],
      'the runner\'s connection reads a line of megabytes that comes in many chunks whole, and two lines in one chunk each');
    eq(got.slice(1, 3), [{ t: 'out', at: 5, data: 'aA' }, { at: 7, t: 'out', data: 'QQ==' }], 'an out line written otherwise is read as JSON reads it');
    conn.sock.destroy();
    await new Promise((r) => server.close(r));
  }

  /* ---------- a runner sends the output again a chunk at a time, answering meanwhile ---------- */
  if (process.platform === 'win32') note('the runner part runs on Linux and macOS here; the window test covers Windows');
  else {
    const { dirs } = require(path.join(root, 'src', 'agent-host', 'dirs.js'));
    const { createRunners } = require(path.join(root, 'src', 'agent-host', 'runners.js'));
    const d = dirs(tmp('adopt-runner'));
    const first = createRunners({ d });
    /* Six megabytes of numbered lines, `whole`, then a line for each line it reads. */
    const script = "let s='';for(let i=0;i<60000;i++)s+=String(i).padStart(8,'0')+' '+'z'.repeat(91)+'\\n';process.stdout.write(s);"
      + "process.stdin.setEncoding('utf8');process.stdin.on('data',(t)=>process.stdout.write('got '+t));";
    let whole = '';
    for (let i = 0; i < 60000; i++) whole += `${String(i).padStart(8, '0')} ${'z'.repeat(91)}\n`;
    const prog = first.spawn(process.execPath, ['-e', script], { cwd: d.base, env: process.env });
    const chunks = [];
    prog.stdout.on('data', (b) => chunks.push(b));
    /* The first host has all of it before it hands the program over. */
    await until(() => chunks.reduce((n, b) => n + b.length, 0) >= whole.length, 'the program\'s output');
    const before = Buffer.concat(chunks).toString('utf8');
    prog.checkpoint({ engine: 'test' });
    prog.detach();
    const later = createRunners({ d });
    const found = await later.inventory();
    const c = found.length === 1 ? found[0].child : null;
    if (!c) throw new Error(`the later host found ${found.length} runner(s)`);
    const kinds = [];
    c.conn.onMessage((m) => kinds.push(m.t === 'out' ? `out ${m.at}` : m.t));
    const back = [];
    c.stdout.on('data', (b) => back.push(b));
    let gaps = 0;
    c.on('gap', () => { gaps += 1; });
    /* The follow, a status request and a line for the program, in one write: the runner reads them together. */
    const sent = [];
    const send = c.conn.send;
    c.conn.send = (m) => sent.push(m);
    c.follow(0);
    c.conn.send = send;
    c.conn.sock.write([...sent, { t: 'status' }, { t: 'write', data: Buffer.from('more\n').toString('base64') }].map((m) => `${JSON.stringify(m)}\n`).join(''));
    await until(() => Buffer.concat(back).toString('utf8').endsWith('got more\n'), 'the output read again and what came after');
    /* The last chunk of the output read again, before what the program said after the follow. */
    const caughtUp = kinds.reduce((last, k, i) => (/^out \d+$/.test(k) && Number(k.slice(4)) < whole.length ? i : last), -1);
    const status = kinds.indexOf('status');
    eq([before === whole, status > 0, status < caughtUp, Buffer.concat(back).toString('utf8') === `${whole}got more\n`, gaps],
      [true, true, true, true, 0], 'the runner answers while it sends the output again, and the output comes whole, what the program said meanwhile after it');
    await later.stopAll({ waitMs: 5000 });
  }

  /* ---------- the first engine: seven conversations handed over as they wait for a permission ---------- */
  const config = tmp('adopt-config');
  const cwd = tmp('adopt-cwd');
  const env = { ...process.env, CLAUDE_CONFIG_DIR: config };
  for (const k of ['CLAUDECODE', 'CLAUDE_CODE_SESSION_ID', 'CLAUDE_CODE_ENTRYPOINT']) delete env[k];
  const progs = [];
  const spawn = (command, args) => { const p = program(progs.length, Array.isArray(args) ? args : []); progs.push(p); return p.first(); };
  const channels = () => [{ name: 'Fake', program: process.execPath, args: [], env: {} }];
  const N = 7;
  const FAILS = 6;
  const a = createEngine({ env, storageDir: tmp('adopt-store-a'), channels, spawn, log: () => {} });
  const convs = [];
  const turnOf = new Map();
  for (let k = 0; k < N; k++) {
    const c = await a.createSession(cwd, {});
    for (let t = 0; t < 2; t++) {
      const end = await Promise.race([c.send(`Fill ${k}-${t} ${FILL}`), wait(10000).then(() => null)]);
      if (!end || end.reason !== 'endTurn') throw new Error(`the turn ${k}-${t} did not end: ${JSON.stringify(end)}`);
    }
    c.on((ev) => { if (ev.type === 'turnStart') turnOf.set(c.id, ev.turnId); });
    c.send('tool: echo waiting');
    convs.push(c);
  }
  await until(() => convs.every((c) => c.status === 'waiting'), 'the permission prompts');
  const digest = (c) => ({ id: c.id, status: c.status, kind: c.waitingKind, tool: c.waitingTool, input: c.waitingInput, title: c.title, model: c.getModel(),
    queued: c.queued().length, options: c.options().map((o) => `${o.id}=${o.value}`).join(' ') });
  const handed = convs.map(digest);
  await a.suspend();
  eq([progs.length, progs.map((p) => p.kept && p.kept.live), progs.map((p) => p.kept && p.kept.sessionId), progs.every((p) => Buffer.concat(p.bytes).length > 4 * Buffer.byteLength(FILL))],
    [N, Array(N).fill(1), convs.map((c) => c.id), true], 'each program is handed over as it runs, with a checkpoint, after four of the large texts in its output');

  /* ---------- taken on one at a time ---------- */
  const one = createEngine({ env, storageDir: tmp('adopt-store-one'), channels, spawn, log: () => {}, adoptAtOnce: 1 });
  const oneKids = progs.map((p) => p.taken({ fails: p.n === FAILS }));
  const oneR = await one.adopt(oneKids);
  const oneConvs = oneR.conversations.map((x) => x.conv);
  const oneDigests = oneConvs.map(digest);
  const oneStops = oneKids.map((c) => c.stops.length);
  const oneEnded = oneKids.map((c) => c.stdin.writableEnded);
  await one.dispose();

  /* ---------- taken on at the default number at once, each program's output held ---------- */
  const order = [];
  const log = (line) => {
    const m = /pid (\d+)/.exec(String(line));
    const k = m ? Number(m[1]) - PID : -1;
    if (/goes on here with its conversation/.test(line)) order.push(`took ${k}`);
    else if (/could not be asked for again/.test(line)) order.push(`failed ${k}`);
  };
  const many = createEngine({ env, storageDir: tmp('adopt-store-many'), channels, spawn, log });
  const kids = progs.map((p) => p.taken({ drives: true, hold: true, fails: p.n === FAILS, order }));
  const pending = many.adopt(kids);
  await until(() => order.length >= 4, 'the first take-overs');
  eq(order, ['follow 0', 'follow 1', 'follow 2', 'follow 3'], 'four programs are read again at once, none of them done yet');
  kids[2].release();
  await until(() => order.includes('follow 4'), 'the fifth take-over');
  eq(order.slice(4), ['took 2', 'follow 4'], 'the fifth starts once one of the four is done, whichever it is');
  kids[0].release();
  await until(() => order.includes('follow 5'), 'the sixth take-over');
  kids[3].release();
  await until(() => order.includes('failed 6'), 'the seventh take-over');
  for (const k of [1, 4, 5]) { kids[k].release(); await until(() => order.includes(`took ${k}`), `the take-over of ${k}`); }
  const r = await pending;
  eq(order.slice(6), ['took 0', 'follow 5', 'took 3', 'follow 6', 'failed 6', 'took 1', 'took 4', 'took 5'],
    'each next one starts as one is done, and the one whose output cannot be asked for fails alone');
  const manyConvs = r.conversations.map((x) => x.conv);
  const ids = convs.slice(0, FAILS).map((c) => c.id);
  eq([manyConvs.map((c) => c.id), oneConvs.map((c) => c.id)], [ids, ids], 'both give back the conversations taken on in the order given, not the order they were done');
  eq([kids.map((c) => c.stops.length), oneStops, kids.map((c) => c.stdin.writableEnded), oneEnded],
    [Array(N).fill(0), Array(N).fill(0), Array(N).fill(false).map((x, i) => i === FAILS), Array(N).fill(false).map((x, i) => i === FAILS)],
    'neither stops a program: only the one that could not be taken over has its input closed, so it can finish on its own');
  eq(manyConvs.map(digest), oneDigests, 'the conversations taken on at once are as those taken on one at a time');
  eq(oneDigests, handed.slice(0, FAILS), 'and as the first engine handed them over: waiting for the permission, with the same title, model and options');
  eq(manyConvs.map((c) => c.pid()), progs.slice(0, FAILS).map((p) => p.pid), 'each runs on the program it took on');

  /* ---------- each goes on there ---------- */
  const evs = new Map(manyConvs.map((c) => [c.id, []]));
  for (const c of manyConvs) c.on((ev) => evs.get(c.id).push(ev));
  r.start();
  for (const [k, c] of manyConvs.entries()) eq(c.respondPermission(progs[k].perm, 'allowOnce'), true, `the permission open at the hand-over is answered on the next engine (${k})`);
  await until(() => manyConvs.every((c) => evs.get(c.id).some((ev) => ev.type === 'turnEnd')), 'the turns\' ends');
  eq(manyConvs.map((c) => evs.get(c.id).filter((ev) => ev.type === 'turnEnd').map((ev) => [ev.turnId, ev.reason])), convs.slice(0, FAILS).map((c) => [[turnOf.get(c.id), 'endTurn']]),
    'each turn ends there under the id the first engine gave it');
  await many.dispose();
  await a.dispose();
  ok('the adopt checks ran');
};
