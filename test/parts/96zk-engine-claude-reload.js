// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Claude Code conversation after its window was reloaded while an earlier window's program finished a turn
 * (src/engines/claude/conversation.js catchUp, index.js listSessions, processes.js leftAll): what the earlier program
 * wrote before this window's program started, and what this program writes as it starts, do not stop it; a turn another
 * process adds later still does; and a row whose conversation an earlier window's program is finishing is working.
 * Against a stand-in program and transcripts of the check's own, with made-up ids.
 */
const fs = require('fs');
const path = require('path');

/* The stand-in: answers every control request, and answers a message with a reply and the turn's result. */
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
        out({ type: 'assistant', message: { id: 'msg_fake_r1', role: 'assistant', model: 'claude-fake-1', content: [{ type: 'text', text: 'OK' }] }, parent_tool_use_id: null });
        out({ type: 'result', subtype: 'success', is_error: false, num_turns: 1, stop_reason: 'end_turn', total_cost_usd: 0.01, usage: { input_tokens: 1, output_tokens: 1 }, modelUsage: {} });
      }
    }
  });
  process.stdin.on('end', () => process.exit(0));
}

module.exports = async ({ eq, tmp, wait, root }) => {
  const C = path.join(root, 'src', 'engines', 'claude');
  const { createConversation } = require(path.join(C, 'conversation.js'));
  const { createEngine } = require(path.join(C, 'index.js'));
  const { createProcesses } = require(path.join(C, 'processes.js'));
  const S = require(path.join(C, 'sessions.js'));
  const until = async (f, ms = 8000, step = 20) => { const end = Date.now() + ms; for (;;) { const v = await f(); if (v || Date.now() > end) return v; await wait(step); } };
  const fake = path.join(tmp('reload-fake'), 'quiet-claude.js');
  fs.writeFileSync(fake, `'use strict';\n(${quietProgram.toString()})();\n`);
  const chan = { name: 'Quiet', program: process.execPath, args: [fake], env: {} };
  const ID = (n) => `00000000-2222-4222-8222-${String(n).padStart(12, '0')}`;

  /* ---------- a program that goes on from the transcript an earlier window's program finished ---------- */
  {
    const config = tmp('reload-config');
    const cwd = tmp('reload-cwd');
    const env = { ...process.env, CLAUDE_CONFIG_DIR: config };
    for (const k of ['CLAUDECODE', 'CLAUDE_CODE_SESSION_ID', 'CLAUDE_CODE_ENTRYPOINT']) delete env[k];
    const id = ID(1);
    const pdir = path.join(config, 'projects', S.projectName(cwd));
    fs.mkdirSync(pdir, { recursive: true });
    const file = path.join(pdir, `${id}.jsonl`);
    const rec = (o) => `${JSON.stringify({ parentUuid: null, isSidechain: false, cwd, sessionId: id, version: '2.1.346', entrypoint: 'sdk-cli', timestamp: new Date().toISOString(), ...o })}\n`;
    const said = (uuid, parent, text, model = 'claude-fake-1') => rec({ type: 'assistant', uuid, parentUuid: parent,
      message: { role: 'assistant', model, content: [{ type: 'text', text }], stop_reason: model === '<synthetic>' ? 'stop_sequence' : 'end_turn' } });
    fs.writeFileSync(file, rec({ type: 'user', uuid: ID(101), message: { role: 'user', content: 'first' }, origin: { kind: 'human' } }) + said(ID(102), ID(101), 'FIRST'));
    const c = createConversation({ ctx: { env, channels: () => [chan] }, cwd, sessionId: id, elsewhere: () => null });
    const events = [];
    c.on((ev) => events.push(ev));
    try {
      await c.history();
      /* The earlier window's program finishes the turn it was running, then exits; this window's program starts. */
      fs.appendFileSync(file, rec({ type: 'user', uuid: ID(103), message: { role: 'user', content: 'from the earlier window' }, origin: { kind: 'human' } })
        + said(ID(104), ID(103), 'EARLIER'));
      await c.start();
      /* As it starts, the program goes on from the transcript: the reply it writes itself for a turn it does not go on
         with, and the notice of a task the earlier program had left running. */
      fs.appendFileSync(file, said(ID(105), ID(104), 'No response requested.', '<synthetic>')
        + rec({ type: 'user', uuid: ID(106), parentUuid: ID(105), promptSource: 'system', origin: { kind: 'task-notification', producer: 'session-task' },
          message: { role: 'user', content: '<task-notification><task-id>bfake0001</task-id><status>killed</status></task-notification>' } }));
      const given = await c.catchUp();
      const typed = events.filter((e) => e.type === 'userMessage').map((e) => e.text);
      eq([given, typed.includes('from the earlier window'), c.running()], [1, true, true],
        'the turn the earlier window\'s program finished is given, and neither it nor what this program writes as it starts stops this program, which read them');
      fs.appendFileSync(file, rec({ type: 'user', uuid: ID(107), parentUuid: ID(106), message: { role: 'user', content: 'from a terminal' }, origin: { kind: 'human' } })
        + said(ID(108), ID(107), 'TERMINAL'));
      await c.catchUp();
      eq(await until(() => !c.running()), true, 'a turn another process adds once this program runs still stops it, as it does not know the turn');
    } finally {
      try { c.dispose(); } catch (_) { /* gone */ }
    }
  }

  /* ---------- the processes an earlier window left, read in one pass ---------- */
  {
    const dir = tmp('reload-procs');
    const gone = 2147483000;
    const running = new Set([4101, 4102]);
    const procs = createProcesses({ dir, host: gone, alive: (pid) => running.has(pid), args: (pid) => (pid === 4101 ? `claude --resume ${ID(2)}` : pid === 4102 ? `claude --resume ${ID(9)}` : ''), start: () => '' });
    procs.started(4101, ID(2));
    procs.started(4102, ID(3));
    const here = createProcesses({ dir, host: process.pid, alive: (pid) => running.has(pid) || pid === process.pid, args: (pid) => `claude --resume ${pid === 4101 ? ID(2) : ''}`, start: () => '' });
    here.started(4103, ID(4));
    running.add(4103);
    const all = here.leftAll();
    eq([[...all.keys()], all.get(ID(2)), here.left(ID(2))], [[ID(2)], [4101], [4101]],
      'leftAll() names the conversations an earlier window left a process running for, as left() does each one: not a process whose command line names another conversation, nor one a running window drives');

    /* A list row of such a conversation is working. */
    const config = tmp('reload-list-config');
    const cwd = tmp('reload-list-cwd');
    const env = { ...process.env, CLAUDE_CONFIG_DIR: config };
    for (const k of ['CLAUDECODE', 'CLAUDE_CODE_SESSION_ID', 'CLAUDE_CODE_ENTRYPOINT']) delete env[k];
    const pdir = path.join(config, 'projects', S.projectName(cwd));
    fs.mkdirSync(pdir, { recursive: true });
    for (const n of [2, 5]) {
      const id = ID(n);
      fs.writeFileSync(path.join(pdir, `${id}.jsonl`), `${JSON.stringify({ type: 'user', uuid: ID(200 + n), parentUuid: null, isSidechain: false, cwd, sessionId: id, timestamp: new Date().toISOString(),
        message: { role: 'user', content: `conversation ${n}` }, origin: { kind: 'human' } })}\n`);
    }
    const engine = createEngine({ env, storageDir: tmp('reload-list-store'), channels: () => [chan], log: () => {}, processes: here });
    try {
      const rows = await engine.listSessions({ folders: [cwd] });
      eq(rows.map((r) => [r.id, r.status]).sort(), [[ID(2), 'working'], [ID(5), 'idle']],
        'the row of a conversation an earlier window\'s program is finishing a turn of is working; the others are idle');
    } finally {
      await engine.dispose();
    }
  }
};
