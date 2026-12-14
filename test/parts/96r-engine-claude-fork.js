// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Copies of a Claude Code conversation (src/engines/claude/ forkSession, forkBefore) made while the original's program
 * runs and goes on: the copy holds the original as it was when it was made, starts a program of its own on its first
 * message, and the original's later turns are neither shown in it nor copied into it. Run against a stand-in program
 * (forkingProgram below) that keeps transcripts as Claude Code 2.1.346 does, with made-up ids.
 */
const fs = require('fs');
const path = require('path');

/*
 * The stand-in: one turn per user message, the reply "echo: <text>", each message and reply written to the session's
 * transcript in the Claude Code folder (CLAUDE_CONFIG_DIR) with their uuids and parents. --resume <id> goes on from
 * that transcript, to the record --resume-session-at names when given; with --fork-session it writes, once it takes
 * its first message, the records it goes on from into the transcript of --session-id, and goes on there. Each start
 * appends its arguments and pid to FAKE_FORK_LOG, and the MCP servers its initialize request names; FAKE_STDERR is
 * written to its error output as it starts.
 */
function forkingProgram() {
  const fs = require('fs');
  const path = require('path');
  const crypto = require('crypto');
  const args = process.argv.slice(2);
  const opt = (name) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : ''; };
  const resume = opt('--resume');
  const fork = args.includes('--fork-session');
  const at = opt('--resume-session-at');
  const sessionId = fork ? opt('--session-id') : resume || opt('--session-id');
  const dir = path.join(process.env.CLAUDE_CONFIG_DIR, 'projects', process.cwd().replace(/[^a-zA-Z0-9]/g, '-'));
  fs.mkdirSync(dir, { recursive: true });
  const fileOf = (sid) => path.join(dir, `${sid}.jsonl`);
  const read = (sid) => { try { return fs.readFileSync(fileOf(sid), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)); } catch (_) { return []; } };
  let chain = resume ? read(resume) : [];
  if (at) { const i = chain.findIndex((r) => r.uuid === at); if (i >= 0) chain = chain.slice(0, i + 1); }
  let copied = !fork;
  let last = chain.length ? chain[chain.length - 1].uuid : null;
  const write = (r) => fs.appendFileSync(fileOf(sessionId), `${JSON.stringify({ ...r, sessionId })}\n`);
  if (process.env.FAKE_FORK_LOG) fs.appendFileSync(process.env.FAKE_FORK_LOG, `${JSON.stringify({ pid: process.pid, args })}\n`);
  if (process.env.FAKE_STDERR) process.stderr.write(process.env.FAKE_STDERR);
  const out = (m) => process.stdout.write(`${JSON.stringify({ session_id: sessionId, ...m })}\n`);
  const model = 'claude-fake-1';
  let seq = 0;
  const queue = [];
  let running = false, ended = false;
  const turn = (m) => {
    const text = (m.message.content || []).filter((b) => b.type === 'text').map((b) => b.text).join('');
    if (!copied) { for (const r of chain) write(r); copied = true; }
    const now = new Date().toISOString();
    write({ type: 'user', message: { role: 'user', content: m.message.content }, uuid: m.uuid, parentUuid: last, timestamp: now, cwd: process.cwd() });
    last = m.uuid;
    out({ type: 'system', subtype: 'init', model, permissionMode: 'default', tools: [], cwd: process.cwd(), uuid: crypto.randomUUID() });
    out({ type: 'user', message: { role: 'user', content: m.message.content }, parent_tool_use_id: null, uuid: m.uuid, isReplay: true });
    const msgId = `msg_fake_${++seq}`;
    const reply = `echo: ${text}`;
    out({ type: 'stream_event', event: { type: 'message_start', message: { model, id: msgId, role: 'assistant', content: [] } }, parent_tool_use_id: null, api_message_id: msgId });
    out({ type: 'stream_event', event: { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } }, parent_tool_use_id: null, api_message_id: msgId });
    out({ type: 'stream_event', event: { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: reply } }, parent_tool_use_id: null, api_message_id: msgId });
    const uuid = crypto.randomUUID();
    const said = { model, id: msgId, type: 'message', role: 'assistant', content: [{ type: 'text', text: reply }] };
    write({ type: 'assistant', message: said, uuid, parentUuid: last, timestamp: new Date().toISOString(), cwd: process.cwd() });
    last = uuid;
    out({ type: 'assistant', message: said, parent_tool_use_id: null, uuid });
    out({ type: 'stream_event', event: { type: 'content_block_stop', index: 0 }, parent_tool_use_id: null, api_message_id: msgId });
    out({ type: 'stream_event', event: { type: 'message_delta', delta: { stop_reason: 'end_turn' }, usage: { input_tokens: 10, output_tokens: 5 } }, parent_tool_use_id: null, api_message_id: msgId });
    out({ type: 'stream_event', event: { type: 'message_stop' }, parent_tool_use_id: null, api_message_id: msgId });
    out({ type: 'result', subtype: 'success', is_error: false, stop_reason: 'end_turn', total_cost_usd: 0.01, usage: { input_tokens: 10, output_tokens: 5 }, num_turns: 1, result: reply, uuid: crypto.randomUUID() });
  };
  const pump = () => {
    running = true;
    while (queue.length) turn(queue.shift());
    running = false;
    if (ended) process.exit(0);
  };
  const onControl = (m) => {
    const req = m.request || {};
    const ok = (response) => out({ type: 'control_response', response: { subtype: 'success', request_id: m.request_id, response } });
    if (req.subtype === 'initialize') {
      if (process.env.FAKE_FORK_LOG) fs.appendFileSync(process.env.FAKE_FORK_LOG, `${JSON.stringify({ pid: process.pid, mcp: Array.isArray(req.sdkMcpServers) ? req.sdkMcpServers : [] })}\n`);
      ok({ commands: [], models: [{ value: 'default', resolvedModel: model, displayName: 'Default', description: 'The default model', supportsEffort: true, supportedEffortLevels: ['low', 'medium', 'high'] }],
        current_permission_mode: 'default', account: {}, claude_code_version: '2.1.346', pid: process.pid });
    } else if (req.subtype === 'get_settings') ok({ effective: {}, sources: [], applied: { model, effort: 'medium' } });
    else ok({});
  };
  let buf = '';
  process.stdin.setEncoding('utf8');
  process.stdin.on('data', (d) => {
    buf += d;
    let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, i);
      buf = buf.slice(i + 1);
      if (!line.trim()) continue;
      const m = JSON.parse(line);
      if (m.type === 'control_request') onControl(m);
      else if (m.type === 'user') { queue.push(m); if (!running) pump(); }
    }
  });
  process.stdin.on('end', () => { ended = true; if (!running) process.exit(0); });
}

module.exports = async ({ eq, tmp, root }) => {
  const { createEngine } = require(path.join(root, 'src', 'engines', 'claude', 'index.js'));
  const H = require(path.join(root, 'src', 'engines', 'claude', 'history.js'));
  const fake = path.join(tmp('claude-fork-fake'), 'forking-claude.js');
  fs.writeFileSync(fake, `'use strict';\n(${forkingProgram.toString()})();\n`);
  const config = tmp('claude-fork-config');
  const log = path.join(tmp('claude-fork-log'), 'starts.jsonl');
  const cwd = tmp('claude-fork-cwd');
  const env = { ...process.env, CLAUDE_CONFIG_DIR: config };
  const channels = () => [{ name: 'Fake', program: process.execPath, args: [fake], env: { FAKE_FORK_LOG: log } }];
  const records = () => (fs.existsSync(log) ? fs.readFileSync(log, 'utf8').trim().split('\n').map((l) => JSON.parse(l)) : []);
  const starts = () => records().filter((r) => r.args);
  const proj = path.join(config, 'projects', cwd.replace(/[^a-zA-Z0-9]/g, '-'));
  const fileOf = (id) => path.join(proj, `${id}.jsonl`);
  const lines = (id) => (fs.existsSync(fileOf(id)) ? fs.readFileSync(fileOf(id), 'utf8').trim().split('\n').map((l) => JSON.parse(l)) : []);
  const typed = (id) => lines(id).filter((r) => r.type === 'user').map((r) => r.message.content.map((b) => b.text).join(''));
  const shown = async (c) => (await c.history()).filter((x) => x.type === 'userMessage').map((x) => x.text);
  const withTimeout = (p, ms, what) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error(`${what} timed out`)), ms))]);

  /* The record a copy of the whole conversation goes on from, and the replay that ends with it */
  {
    const u = (n) => `00000000-0000-4000-8000-0000000000${String(n).padStart(2, '0')}`;
    const file = path.join(tmp('claude-fork-history'), 'f0f0f0f0-0000-4000-8000-000000000000.jsonl');
    const rec = (n, parent, type, text, extra = {}) => JSON.stringify({ type, message: type === 'user' ? { role: 'user', content: [{ type: 'text', text }] } : { model: 'claude-x', id: `m${n}`, role: 'assistant', content: [{ type: 'text', text }] },
      uuid: u(n), parentUuid: parent ? u(parent) : null, timestamp: `2026-12-01T09:00:0${n}.000Z`, ...extra });
    fs.writeFileSync(file, [rec(1, 0, 'user', 'ONE'), rec(2, 1, 'assistant', 'one'), rec(3, 2, 'user', 'TWO'), rec(4, 3, 'assistant', 'two'),
      rec(5, 4, 'user', 'side', { isSidechain: true }), JSON.stringify({ type: 'system', subtype: 'stop_hook_summary', uuid: u(6), parentUuid: u(4) })].join('\n') + '\n');
    const texts = async (o) => (await H.historyOf(file, o)).filter((x) => x.type === 'userMessage').map((x) => x.text);
    eq([await H.lastRecordOf(file), await texts({ through: u(2) }), await texts({ through: u(4) }), (await H.userMessagesOf(file, { through: u(2) })).map((m) => m.text), await H.lastRecordOf(path.join(cwd, 'none.jsonl'))],
      [u(4), ['ONE'], ['ONE', 'TWO'], ['ONE'], ''],
      'a copy of the whole conversation goes on from its last user or assistant record, not a subagent\'s or a system one; the replay and the typed messages end with the record `through` names');
  }

  const engine = createEngine({ env, storageDir: tmp('claude-fork-store'), channels, log: () => {} });
  try {
    /* A copy made while the original's program runs, and the original going on after it */
    const orig = await engine.createSession(cwd, {});
    const seen = [];
    orig.on((ev) => seen.push(ev));
    await withTimeout(orig.send('ONE'), 20000, 'the original\'s first message');
    const origPid = orig.pid();
    const copy = await engine.forkSession(orig.id);
    await withTimeout(orig.send('TWO'), 20000, 'the original\'s message after the copy');
    const before = await shown(copy);
    const caught = await copy.catchUp();
    const info = (await copy.info()).filter((r) => r.label === 'Transcripts' || r.label === 'Process').map((r) => r.value);
    eq([orig.running(), orig.pid() === origPid, before, caught, info, fs.existsSync(fileOf(copy.id))], [true, true, ['ONE'], 0, ['not running', 'none yet'], false],
      'before its first message a copy shows the original as it was when the copy was made, not the turn the original\'s running program had after it, and has no transcript of its own');

    const n = starts().length;
    const shownFrom = seen.length;
    const end = await withTimeout(copy.send('THREE'), 20000, 'the copy\'s first message');
    const s = starts().slice(n);
    const a = s.length ? s[0].args : [];
    const i = a.indexOf('--resume');
    const at = (lines(orig.id).filter((r) => r.type === 'assistant')[0] || {}).uuid;
    eq([end.reason, s.length, copy.pid() !== origPid && copy.pid() > 0, a.slice(i, i + 7)], ['endTurn', 1, true, ['--resume', orig.id, '--fork-session', '--session-id', copy.id, '--resume-session-at', at]],
      'the copy\'s first message starts a program of its own, as a fork of the original under the copy\'s id that goes on from the record the original had last when the copy was made');
    eq([typed(copy.id), typed(orig.id), seen.slice(shownFrom).filter((ev) => ev.type === 'userMessage').map((ev) => ev.text), orig.pid() === origPid, await shown(copy)],
      [['ONE', 'THREE'], ['ONE', 'TWO'], [], true, ['ONE', 'THREE']],
      'the copy\'s message goes to its own transcript and not to the original, whose program goes on; the original\'s later turn is not in the copy');

    /* A copy of a conversation rewound to before a message no message has followed yet */
    const twoId = (lines(orig.id).filter((r) => r.type === 'user')[1] || {}).uuid;
    const twoParent = (lines(orig.id).filter((r) => r.type === 'user')[1] || {}).parentUuid;
    await engine.rewindStage(orig.id, twoId);
    await engine.rewindCommit(orig.id);
    await orig.stopped();
    const back = await engine.forkSession(orig.id);
    const backShown = await shown(back);
    const m = starts().length;
    await withTimeout(back.send('FOUR'), 20000, 'the rewound copy\'s first message');
    const b = (starts().slice(m)[0] || { args: [] }).args;
    const j = b.indexOf('--resume');
    eq([backShown, b.slice(j, j + 7), typed(back.id)], [['ONE'], ['--resume', orig.id, '--fork-session', '--session-id', back.id, '--resume-session-at', twoParent], ['ONE', 'FOUR']],
      'a copy of a conversation rewound to before a message holds it as far as the rewind went back');
  } finally {
    await engine.dispose();
  }

  /* Starting the program: a program that is not there, its error output, the editor's tools, an older program */
  {
    const { unusable, EFFORT_NAMES } = require(path.join(root, 'src', 'engines', 'claude', 'conversation.js'));
    const dir = tmp('claude-start-files');
    const plain = path.join(dir, 'plain.txt');
    fs.writeFileSync(plain, 'not a program');
    fs.chmodSync(plain, 0o644);
    eq([unusable(path.join(dir, 'nope', 'claude'), { platform: 'linux' }), unusable(dir, { platform: 'linux' }), unusable(plain, { platform: 'linux' }), unusable(plain, { platform: 'win32' }),
      unusable(process.execPath), unusable('claude'), EFFORT_NAMES.xhigh],
    ['does not exist', 'is a folder', 'is not executable', '', '', '', 'Extra high'],
    'a program path that does not exist, is a folder or cannot be run is told before a start; a bare name is left to PATH; the xhigh level is Extra high');

    const lines = [];
    const missing = path.join(dir, 'gone', 'claude');
    const e2 = createEngine({ env, storageDir: tmp('claude-start-store'), log: (l) => lines.push(l),
      channels: () => [{ name: 'Gone', program: missing, args: [], env: {} }, { name: 'Fake', program: process.execPath, args: [fake], env: { FAKE_FORK_LOG: log, FAKE_STDERR: 'first warning\nsecond warning\npartial' } }] });
    try {
      const c = await e2.createSession(cwd, { channel: 'Gone' });
      const evs = [];
      c.on((ev) => evs.push(ev));
      const end = await withTimeout(c.send('anyone there?'), 20000, 'the start of a program that is not there');
      const shape = evs.filter((ev) => ['turnStart', 'userMessage', 'turnEnd'].includes(ev.type)).map((ev) => ev.type);
      eq([end.reason, shape, evs.filter((ev) => ev.type === 'userMessage').map((ev) => ev.text), end.error.message.includes(missing), /does not exist/.test(end.error.message),
        /"program" in the Gone channel of the agentTower\.chat\.claude\.channels setting/.test(end.error.message)],
      ['error', ['turnStart', 'userMessage', 'turnEnd'], ['anyone there?'], true, true, true],
      'a channel whose program is not there ends the turn before a start, naming the path and the setting to change, and the message stays shown above it');

      const n = records().length;
      const d = await e2.createSession(cwd, { channel: 'Fake' });
      await withTimeout(d.send('hi'), 20000, 'the start with error output');
      await d.dispose();
      await d.stopped();
      const said = lines.filter((l) => l.includes(`(pid ${d.pid() || ''}`) || /\(pid \d+\): /.test(l)).map((l) => l.replace(/^.*\(pid \d+\): /, ''));
      const mcp = (records().slice(n).find((r) => r.mcp) || {}).mcp;
      eq([said, mcp], [['first warning', 'second warning', 'partial'], ['ide']],
        'each line of the program\'s error output goes to the log, the last unended one when the program exits; initialize names the editor\'s tools to the program');
    } finally {
      await e2.dispose();
    }

    if (process.platform !== 'win32') {
      const old = path.join(dir, 'old-claude');
      fs.writeFileSync(old, '#!/bin/sh\nif [ "$1" = "--version" ]; then echo "2.0.1 (Claude Code)"; exit 0; fi\necho "error: unknown option \'--replay-user-messages\'" >&2\nexit 1\n');
      fs.chmodSync(old, 0o755);
      const e3 = createEngine({ env, storageDir: tmp('claude-start-old'), log: () => {}, channels: () => [{ name: 'Old', program: old, args: [], env: {} }] });
      try {
        const c = await e3.createSession(cwd, {});
        const end = await withTimeout(c.send('hello'), 20000, 'the start of an older program');
        eq([end.reason, /Claude Code 2\.0\.1 .* is older than /.test(end.error.message), /unknown option/.test(end.error.message), /agentTower\.chat\.claude\.channels/.test(end.error.message)],
          ['error', true, true, true],
          'a program older than the one the engine was checked with that exits before it answers says its version, what it said, and how to get another');
      } finally {
        await e3.dispose();
      }
    }
  }
};

module.exports.forkingProgram = forkingProgram;
