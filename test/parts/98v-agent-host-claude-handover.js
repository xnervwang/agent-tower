// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A conversation host that hands over (restarting) while a Claude Code conversation's turn runs and a message waits
 * behind it in the program: two hosts in this process on one set of folders, the engine's programs in runners, a
 * window through remote.js, and a stand-in program that answers as Claude Code 2.1.347 does over stream-json. The
 * program is left to the next host: it finishes the turn and runs the message that waited, once, with nothing
 * withdrawn; the next host takes its runner on, and a message sent to the conversation there waits until that program
 * has exited before a new one resumes it. The stand-in logs each message it reads and each it starts on.
 */
const cp = require('child_process');
const fs = require('fs');
const path = require('path');

/* The stand-in program, written to a file and run by the runners. */
function relayProgram() {
  const fs = require('fs');
  const args = process.argv.slice(2);
  const opt = (name) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : ''; };
  const session = opt('--resume') || opt('--session-id');
  const logged = (o) => { if (process.env.RELAY_LOG) fs.appendFileSync(process.env.RELAY_LOG, JSON.stringify({ pid: process.pid, at: Date.now(), ...o }) + '\n'); };
  logged({ start: args.includes('--resume') ? 'resume' : 'new' });
  let seq = 0;
  const out = (m) => process.stdout.write(JSON.stringify(m) + '\n');
  const life = (uuid, state) => out({ type: 'command_lifecycle', command_uuid: uuid, state, session_id: session });
  const words = (m) => (m.message.content || []).map((b) => b.text || '').join('');
  const waiting = [];
  let running = false, ended = false;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  async function pump() {
    running = true;
    while (waiting.length) {
      const m = waiting.shift();
      logged({ ran: words(m) });
      life(m.uuid, 'started');
      out({ type: 'system', subtype: 'init', session_id: session, model: 'claude-fake-1', permissionMode: 'default', tools: [], cwd: process.cwd(), capabilities: ['lifecycle_idle_v1'] });
      out({ type: 'user', message: m.message, parent_tool_use_id: null, session_id: session, uuid: m.uuid, isReplay: true });
      const w = /^pause (\d+)$/.exec(words(m));
      if (w) await sleep(Number(w[1]));
      seq++;
      out({ type: 'assistant', message: { model: 'claude-fake-1', id: `msg-${seq}`, role: 'assistant', content: [{ type: 'text', text: `echo: ${words(m)}` }] }, parent_tool_use_id: null, session_id: session, uuid: `00000000-0000-4000-8000-${String(seq).padStart(12, '0')}` });
      out({ type: 'result', subtype: 'success', is_error: false, stop_reason: 'end_turn', num_turns: 1, total_cost_usd: 0, usage: {}, session_id: session });
      life(m.uuid, 'completed');
    }
    running = false;
    if (ended) { logged({ exit: true }); process.exit(0); }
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
      const req = m.type === 'control_request' ? m.request || {} : null;
      if (req) {
        const response = req.subtype === 'initialize' ? { commands: [], models: [{ value: 'default', resolvedModel: 'claude-fake-1' }], current_permission_mode: 'default' }
          : req.subtype === 'get_settings' ? { applied: { model: 'claude-fake-1', effort: 'medium' }, effective: {} } : {};
        out({ type: 'control_response', response: { subtype: 'success', request_id: m.request_id, response } });
      } else if (m.type === 'user') {
        logged({ received: words(m), uuid: m.uuid });
        life(m.uuid, 'queued');
        waiting.push(m);
        if (!running) pump();
      }
    }
  });
  process.stdin.on('end', () => { ended = true; logged({ inputEnded: true }); if (!running) { logged({ exit: true }); process.exit(0); } });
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
  const until = async (f, ms = 10000, step = 50) => { const end = Date.now() + ms; for (;;) { const v = await f(); if (v) return v; if (Date.now() > end) return v; await wait(step); } };
  const alive = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return !!e && e.code === 'EPERM'; } };

  const base = tmp('handover');
  const fake = path.join(base, 'relay-claude.js');
  fs.writeFileSync(fake, `'use strict';\n(${relayProgram.toString()})();\n`);
  const log = path.join(base, 'relay.jsonl');
  const lines = () => (fs.existsSync(log) ? fs.readFileSync(log, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []);
  const chan = { name: 'Fake', program: process.execPath, args: [fake], env: { RELAY_LOG: log } };
  const env = { ...process.env, CLAUDE_CONFIG_DIR: tmp('handover-config') };
  for (const k of ['CLAUDECODE', 'CLAUDE_CODE_SESSION_ID', 'CLAUDE_CODE_ENTRYPOINT']) delete env[k];
  const cwd = tmp('handover-cwd');
  const store = tmp('handover-store');
  const d = dirs(path.join(base, 'agent-tower'));
  /* Both hosts run in this process: the first one's processes file names a host that has gone (a process that ran and
     ended), as the file of a host that handed over does once it has exited. */
  const ended = cp.spawnSync(process.execPath, ['-e', 'process.stdout.write(String(process.pid))'], { encoding: 'utf8' });
  const gonePid = Number(ended.stdout) || 0;
  const hostLog = [];
  const makeHost = (runners, processes) => createHost({ d, version: 't', log: (l) => hostLog.push(l), runners, idleConversationMs: 600000, idleHostMs: 60000,
    makeBackend: () => createRouter({ engines: { claude: { channels: () => [chan], env, storageDir: store, spawn: runners.spawn, processes, log: (l) => hostLog.push(`engine: ${l}`) } } }) });
  const runnersA = createRunners({ d, node: process.execPath, log: (l) => hostLog.push(l) });
  const hostA = makeHost(runnersA, createProcesses({ dir: store, host: gonePid }));
  let hostB = null;
  eq(await hostA.listen(), { listening: true }, 'the first host listens');
  const winLog = [];
  const w = remote.createBackend({ dirs: d, version: 't', start: () => {}, reconnectMs: 100, connectMs: 5000, log: (l) => winLog.push(`${Date.now()} ${l}`), engines: { claude: { channels: () => [chan], storageDir: store } } });
  try {
    const c = await w.createSession(cwd, {});
    await c.history();
    const seen = [];
    c.on((ev) => seen.push(ev));
    const first = c.send('pause 6000');
    await until(() => lines().some((l) => l.ran === 'pause 6000'));
    const second = c.send('second').catch(() => 'failed');
    await until(() => lines().some((l) => l.received === 'second'));
    const pid = (lines().find((l) => l.ran === 'pause 6000') || {}).pid;
    await until(() => seen.some((e) => e.type === 'userMessage' && e.text === 'second'));
    eq(seen.filter((e) => e.type === 'userMessage' && e.text === 'second').map((e) => !!e.held), [true], 'the message sent while the turn runs is given held');

    await hostA.close({ handoff: true });
    /* What a window's send() gave: nothing for a message sent, null for one dropped, else the turn's end. */
    const what = (end) => (end === 'unanswered' ? end : end === undefined ? 'sent' : end === null ? 'dropped' : end.type);
    const settled = (p) => Promise.race([p, wait(3000).then(() => 'unanswered')]);
    /* The program has both messages and runs them: each is answered as sent before the host goes, so that the window
       neither sends it again to the next host nor reports it as dropped, which would have whoever sent it send it again. */
    const answers = [what(await settled(first)), what(await settled(second))];
    if (!answers.every((a) => a === 'sent')) note(`window log: ${winLog.join(' | ').slice(-2500)}; host log: ${hostLog.slice(-10).join(' | ').slice(-2500)}`);
    eq(answers, ['sent', 'sent'], 'the window\'s two sends, the message the turn began with and the one that waits, are answered as sent as the host goes');
    eq([alive(pid), lines().some((l) => l.pid === pid && l.inputEnded)], [true, true], 'the host handing over leaves the program running, its input closed');
    eq(seen.filter((e) => e.type === 'userMessageWithdrawn').length, 0, 'the window hears no withdrawal of the message that waits in the program');
    eq(hostLog.some((l) => /claude could not leave its programs running/.test(l)), false, 'the engine suspended without an error');

    const tookOn = () => hostLog.filter((l) => /claude took on \d+ conversation\(s\) and \d+ program\(s\)/.test(l));
    const before = tookOn().length;
    const runnersB = createRunners({ d, node: process.execPath, log: (l) => hostLog.push(l) });
    hostB = makeHost(runnersB, createProcesses({ dir: store }));
    eq(await hostB.listen(), { listening: true }, 'the next host listens');

    /* Opened there, and sent a message before that program has exited: it waits for it. */
    const c2 = await w.session(c.id);
    await until(() => tookOn().length > before, 10000);
    eq([tookOn().slice(before).pop() || '', hostLog.some((l) => /found the runner an earlier host left .*checkpointed by claude/.test(l)), alive(pid)],
      ['claude took on 0 conversation(s) and 1 program(s) an earlier host left', true, true],
      'the window, opening the conversation in the next host, has it offer the runner to the engine, which takes the program on and lets it run');
    /* Read again, as a page does once its window reaches the next host: the conversation opens there anew. */
    await c2.history();
    const seen2 = [];
    c2.on((ev) => seen2.push(ev));
    const third = await c2.send('third');
    await until(() => lines().some((l) => l.pid === pid && l.exit), 8000);
    const all = lines();
    const exitAt = (all.find((l) => l.pid === pid && l.exit) || {}).at || 0;
    const thirdBy = all.find((l) => l.received === 'third') || {};
    eq([all.filter((l) => l.ran === 'second').map((l) => l.pid), all.filter((l) => l.received === 'second').map((l) => l.pid), all.filter((l) => l.received === 'pause 6000').map((l) => l.pid)],
      [[pid], [pid], [pid]], 'the program the first host left runs the message that waited, once, and no other process gets it or the turn\'s own message');
    if (!third || third.reason !== 'endTurn') note(`the third message: ${JSON.stringify(third)}; events ${JSON.stringify(seen2.map((e) => e.type + (e.error ? `:${e.error.message}` : '')))}; log ${JSON.stringify(all.slice(-6))}`);
    eq([third && third.reason, !!thirdBy.pid && thirdBy.pid !== pid, thirdBy.at >= exitAt],
      ['endTurn', true, true], 'a message sent in the next host waits until that program has exited, and a new process takes the conversation on with it');
    c2.dispose();
  } catch (e) {
    bad(`a host handing over a Claude Code turn: ${(e && e.stack) || e}; host log: ${hostLog.slice(-12).join(' | ').slice(0, 2000)}`);
  } finally {
    await w.dispose();
    if (hostB) await hostB.close({});
    else await hostA.close({});
    await wait(200);
  }
  ok('the hosts and their runners stopped');
};
