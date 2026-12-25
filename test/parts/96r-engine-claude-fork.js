// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Copies of a Claude Code conversation (src/engines/claude/ forkSession, forkBefore) made while the original's program
 * runs and goes on: the copy has a transcript of its own from the start, holding the original as it was when it was
 * made, its program resumes it on its first message, and the original's later turns are neither shown in it nor copied
 * into it. Run against a stand-in program (forkingProgram below) that keeps transcripts as Claude Code 2.1.346 does,
 * with made-up ids.
 */
const fs = require('fs');
const path = require('path');

/*
 * The stand-in: one turn per user message, the reply "echo: <text>", each message and reply written to the session's
 * transcript in the Claude Code folder (CLAUDE_CONFIG_DIR) with their uuids and parents. --resume <id> goes on from
 * that transcript, to the record --resume-session-at names when given; with --fork-session it writes, once it takes
 * its first message, the records it goes on from into the transcript of --session-id, and goes on there. Each start
 * appends its arguments and pid to FAKE_FORK_LOG, and the MCP servers its initialize request names; FAKE_STDERR is
 * written to its error output as it starts. Asked for a title (generate_session_title), it logs the description and
 * answers FAKE_TITLE, which it keeps in the transcript as Claude Code keeps a title it made, or no title without one.
 * With FAKE_QUEUE it says, as Claude Code 2.1.346 does, when each message is queued, started, completed or cancelled
 * (command_lifecycle), and takes back a queued one (cancel_async_message) or stops its turn for it (interrupt with
 * send_now); the message `slow` takes a second and a half, or until it is stopped. The message `ask` asks to run a
 * command (can_use_tool) and logs the answer. FAKE_SWITCHES makes the default model one whose thinking can be turned
 * off and Ultracode available, and logs the requests that set them.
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
  let last = (chain.filter((r) => r.type === 'user' || r.type === 'assistant').pop() || {}).uuid || null;
  const write = (r) => fs.appendFileSync(fileOf(sessionId), `${JSON.stringify({ ...r, sessionId })}\n`);
  if (process.env.FAKE_FORK_LOG) fs.appendFileSync(process.env.FAKE_FORK_LOG, `${JSON.stringify({ pid: process.pid, args })}\n`);
  if (process.env.FAKE_STDERR) process.stderr.write(process.env.FAKE_STDERR);
  const out = (m) => process.stdout.write(`${JSON.stringify({ session_id: sessionId, ...m })}\n`);
  const model = 'claude-fake-1';
  let ultracode = false;
  let seq = 0;
  const queue = [];
  let running = false, ended = false, stopNow = null, asking = null;
  const lifecycle = (uuid, state) => { if (process.env.FAKE_QUEUE) out({ type: 'command_lifecycle', command_uuid: uuid, state }); };
  const turn = async (m) => {
    const text = (m.message.content || []).filter((b) => b.type === 'text').map((b) => b.text).join('');
    if (!copied) { for (const r of chain) write(r); copied = true; }
    const now = new Date().toISOString();
    write({ type: 'user', message: { role: 'user', content: m.message.content }, uuid: m.uuid, parentUuid: last, timestamp: now, cwd: process.cwd() });
    last = m.uuid;
    out({ type: 'system', subtype: 'init', model, permissionMode: 'default', tools: [], cwd: process.cwd(), uuid: crypto.randomUUID(),
      ...(process.env.FAKE_QUEUE ? { capabilities: ['lifecycle_idle_v1', 'interrupt_send_now_v1'] } : {}) });
    out({ type: 'user', message: { role: 'user', content: m.message.content }, parent_tool_use_id: null, uuid: m.uuid, isReplay: true });
    if (text === 'ask') {
      const answer = await new Promise((resolve) => { asking = resolve; out({ type: 'control_request', request_id: 'perm-1', request: { subtype: 'can_use_tool', tool_name: 'Edit',
        input: { file_path: '/w/a.txt', old_string: 'one\ntwo', new_string: 'ONE\nTWO' }, tool_use_id: 'tu-1' } }); });
      if (process.env.FAKE_FORK_LOG) fs.appendFileSync(process.env.FAKE_FORK_LOG, `${JSON.stringify({ pid: process.pid, permission: answer })}\n`);
    }
    if (text === 'slow') {
      const stopped = await new Promise((resolve) => { stopNow = () => resolve(true); setTimeout(() => resolve(false), 1500); });
      stopNow = null;
      if (stopped) {
        out({ type: 'result', subtype: 'error_during_execution', is_error: true, stop_reason: null, terminal_reason: 'aborted_streaming', usage: {}, num_turns: 1, uuid: crypto.randomUUID() });
        lifecycle(m.uuid, 'cancelled');
        return;
      }
    }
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
    lifecycle(m.uuid, 'completed');
  };
  const pump = async () => {
    running = true;
    while (queue.length) { const m = queue.shift(); lifecycle(m.uuid, 'started'); await turn(m); }
    running = false;
    if (ended) process.exit(0);
  };
  const onControl = (m) => {
    const req = m.request || {};
    const ok = (response) => out({ type: 'control_response', response: { subtype: 'success', request_id: m.request_id, response } });
    if (req.subtype === 'initialize') {
      if (process.env.FAKE_FORK_LOG) fs.appendFileSync(process.env.FAKE_FORK_LOG, `${JSON.stringify({ pid: process.pid, mcp: Array.isArray(req.sdkMcpServers) ? req.sdkMcpServers : [] })}\n`);
      ok({ commands: [], models: [{ value: 'default', resolvedModel: model, displayName: 'Default', description: 'The default model', supportsEffort: true, supportedEffortLevels: ['low', 'medium', 'high'],
        ...(process.env.FAKE_SWITCHES ? { supportsThinkingOff: true } : {}) }],
        current_permission_mode: 'default', account: {}, claude_code_version: '2.1.346', pid: process.pid });
    } else if (req.subtype === 'get_settings') ok({ effective: {}, sources: [], applied: { model, effort: 'medium', ...(process.env.FAKE_SWITCHES ? { ultracode: ultracode, ultracodeAvailable: true } : {}) } });
    else if (req.subtype === 'apply_flag_settings' || req.subtype === 'set_max_thinking_tokens') {
      if (req.settings && Object.prototype.hasOwnProperty.call(req.settings, 'ultracode')) ultracode = req.settings.ultracode === true;
      if (process.env.FAKE_FORK_LOG) fs.appendFileSync(process.env.FAKE_FORK_LOG, `${JSON.stringify({ pid: process.pid, set: req })}\n`);
      ok({});
    }
    else if (req.subtype === 'cancel_async_message') {
      const i = queue.findIndex((x) => x.uuid === req.message_uuid);
      if (i >= 0) { queue.splice(i, 1); lifecycle(req.message_uuid, 'cancelled'); }
      ok({ cancelled: i >= 0, message_uuid: req.message_uuid });
    } else if (req.subtype === 'interrupt' && req.send_now) {
      const i = queue.findIndex((x) => x.uuid === req.message_uuid);
      if (i < 0) { ok({ send_now: 'nothing_waiting' }); return; }
      queue.unshift(...queue.splice(i, 1));
      ok({ still_queued: queue.map((x) => x.uuid), send_now: 'stopped' });
      if (stopNow) stopNow();
    } else if (req.subtype === 'interrupt') { ok({}); if (stopNow) stopNow(); }
    else if (req.subtype === 'generate_session_title') {
      if (process.env.FAKE_FORK_LOG) fs.appendFileSync(process.env.FAKE_FORK_LOG, `${JSON.stringify({ pid: process.pid, titleAsked: req.description, persist: req.persist })}\n`);
      const title = process.env.FAKE_TITLE || null;
      if (title && req.persist) write({ type: 'ai-title', aiTitle: title });
      ok({ title });
    }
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
      else if (m.type === 'control_response' && asking && m.response.request_id === 'perm-1') { const a = asking; asking = null; a(m.response.response); }
      else if (m.type === 'user') { queue.push(m); lifecycle(m.uuid, 'queued'); if (!running) pump(); }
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

  /* A subagent started in the background ends, in the replay, with the notice of its task and the report it handed back */
  {
    const file = path.join(tmp('claude-bg-agent'), 'b0b0b0b0-0000-4000-8000-000000000000.jsonl');
    const at = (s) => `2026-12-01T09:00:${String(s).padStart(2, '0')}.000Z`;
    const rec = (o) => JSON.stringify({ isSidechain: false, sessionId: 'b0b0b0b0-0000-4000-8000-000000000000', ...o });
    const call = (id, s, desc) => rec({ type: 'assistant', uuid: `a-${id}`, timestamp: at(s), message: { model: 'claude-x', id: `m-${id}`, role: 'assistant', stop_reason: 'tool_use',
      content: [{ type: 'tool_use', id, name: 'Agent', input: { description: desc, prompt: 'p', run_in_background: true } }] } });
    const launched = (id, s, agentId) => rec({ type: 'user', uuid: `r-${id}`, timestamp: at(s), toolUseResult: { isAsync: true, status: 'async_launched', agentId, description: 'd' },
      message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, content: [{ type: 'text', text: 'Async agent launched successfully.' }] }] } });
    const said = (s, text) => rec({ type: 'assistant', uuid: `s-${s}`, timestamp: at(s), message: { model: 'claude-x', id: `m-s${s}`, role: 'assistant', stop_reason: 'end_turn', content: [{ type: 'text', text }] } });
    const handback = (s, agentId, report) => rec({ type: 'user', uuid: `h-${s}`, timestamp: at(s), turnOrigin: 'peer',
      origin: { kind: 'peer', from: agentId, senderTaskId: agentId, handback: true, handbackReportText: report, name: 'general-purpose' },
      message: { role: 'user', content: `Another Claude session sent a message:\n<agent-message from="${agentId}">${report}</agent-message>` } });
    const notice = (s, id, agentId, status, verb, result) => rec({ type: 'user', uuid: `n-${s}`, timestamp: at(s), origin: { kind: 'task-notification' },
      message: { role: 'user', content: `<task-notification>\n<task-id>${agentId}</task-id>\n<tool-use-id>${id}</tool-use-id>\n<status>${status}</status>\n<summary>Agent "${verb}"</summary>\n<result>${result}</result>\n</task-notification>` } });
    fs.writeFileSync(file, [
      rec({ type: 'user', uuid: 'u-1', timestamp: at(1), message: { role: 'user', content: [{ type: 'text', text: 'Start three helpers' }] } }),
      call('t1', 2, 'Count files'), launched('t1', 3, 'agent1'), call('t2', 4, 'Read logs'), launched('t2', 5, 'agent2'), call('t3', 6, 'Never ends'), launched('t3', 7, 'agent3'),
      said(8, 'They run in the background.'),
      handback(10, 'agent1', 'There are 12 files.'), said(11, 'Twelve files.'),
      notice(12, 't1', 'agent1', 'completed', 'Count files" finished', 'This agent\'s report was delivered to you as a message from "agent1".'),
      notice(14, 't2', 'agent2', 'failed', 'Read logs" failed', 'No such file: logs.txt'),
    ].join('\n') + '\n');
    const evs = (await H.historyOf(file)).filter((e) => e.type === 'subagent' && !e.event).map((e) => [e.childId, e.status, e.title, e.summary || '', e.error || '']);
    eq(evs, [['t1', 'running', 'Count files', '', ''], ['t2', 'running', 'Read logs', '', ''], ['t3', 'running', 'Never ends', '', ''],
      ['t1', 'done', 'Count files', 'There are 12 files.', ''], ['t2', 'failed', 'Read logs', 'No such file: logs.txt', 'No such file: logs.txt'], ['t3', 'stopped', 'Never ends', '', '']],
    'a subagent in the background is not over when its call says it was launched: it ends with its task\'s notice, with the report it handed back or the notice\'s own, and one never ended is stopped at the end');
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
    const own = lines(copy.id).filter((r) => r.type === 'user' || r.type === 'assistant');
    const from = lines(orig.id).filter((r) => r.type === 'user' || r.type === 'assistant').slice(0, 2).map((r) => r.uuid);
    eq([orig.running(), orig.pid() === origPid, before, caught, info, own.map((r) => [r.type, r.forkedFrom.messageUuid]), own.every((r) => !from.includes(r.uuid) && r.sessionId === copy.id)],
      [true, true, ['ONE'], 0, ['not running', proj], [['user', from[0]], ['assistant', from[1]]], true],
    'a copy has a transcript of its own as soon as it is made, holding the original as it was then and not the turn the original\'s running program had after it, each record under a new uuid that names the one it was copied from');

    const n = starts().length;
    const shownFrom = seen.length;
    const end = await withTimeout(copy.send('THREE'), 20000, 'the copy\'s first message');
    const s = starts().slice(n);
    const a = s.length ? s[0].args : [];
    const i = a.indexOf('--resume');
    eq([end.reason, s.length, copy.pid() !== origPid && copy.pid() > 0, a.slice(i, i + 2), a.includes('--fork-session'), a.includes('--resume-session-at')], ['endTurn', 1, true, ['--resume', copy.id], false, false],
      'the copy\'s first message starts a program of its own that resumes the copy\'s transcript');
    eq([typed(copy.id), typed(orig.id), seen.slice(shownFrom).filter((ev) => ev.type === 'userMessage').map((ev) => ev.text), orig.pid() === origPid, await shown(copy)],
      [['ONE', 'THREE'], ['ONE', 'TWO'], [], true, ['ONE', 'THREE']],
      'the copy\'s message goes to its own transcript and not to the original, whose program goes on; the original\'s later turn is not in the copy');

    /* A copy of a conversation rewound to before a message no message has followed yet */
    const twoId = (lines(orig.id).filter((r) => r.type === 'user')[1] || {}).uuid;
    await engine.rewindStage(orig.id, twoId);
    await engine.rewindCommit(orig.id);
    await orig.stopped();
    const back = await engine.forkSession(orig.id);
    const backShown = await shown(back);
    const m = starts().length;
    await withTimeout(back.send('FOUR'), 20000, 'the rewound copy\'s first message');
    const b = (starts().slice(m)[0] || { args: [] }).args;
    const j = b.indexOf('--resume');
    eq([backShown, b.slice(j, j + 2), b.includes('--resume-session-at'), typed(back.id)], [['ONE'], ['--resume', back.id], false, ['ONE', 'FOUR']],
      'a copy of a conversation rewound to before a message holds it as far as the rewind went back');
  } finally {
    await engine.dispose();
  }

  /* Starting the program: a program that is not there, its error output, the editor's tools, an older program */
  {
    const { unusable, callSubject, EFFORT_NAMES } = require(path.join(root, 'src', 'engines', 'claude', 'conversation.js'));
    eq([callSubject({ tool_name: 'Bash', input: { command: 'make all\nmake test', description: 'Build' } }), callSubject({ tool_name: 'Edit', input: { file_path: '/w/a.js', old_string: 'x', new_string: 'y' } }),
      callSubject({ tool_name: 'Read', input: { file_path: '/w/b.txt' }, blocked_path: '/etc/b.txt' }), callSubject({ tool_name: 'WebFetch', input: { url: 'https://example.com/x', prompt: 'p' } }),
      callSubject({ tool_name: 'AskUserQuestion', input: { questions: [{ question: 'Which colour?' }] } }), callSubject({ tool_name: 'ExitPlanMode', input: {} }), callSubject({ tool_name: 'Bash', input: { command: 'x'.repeat(300) } }).length],
    ['make all', '/w/a.js', '/etc/b.txt', 'https://example.com/x', 'Which colour?', '', 201],
    'what a waiting call is about: the first line of its command, its file, the path outside the project it reads, its address, the question asked; nothing for a call without one; long ones cut');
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
      const shape = evs.filter((ev) => ['turnStart', 'userMessage', 'userMessageWithdrawn', 'turnEnd'].includes(ev.type)).map((ev) => (ev.type === 'userMessageWithdrawn' ? `withdrawn ${ev.reason}` : ev.type));
      eq([end.reason, shape, end.error.message.includes(missing), /does not exist/.test(end.error.message),
        /"program" in the Gone channel of the agentTower\.chat\.claude\.channels setting/.test(end.error.message)],
      ['error', ['turnStart', 'withdrawn unsent', 'turnEnd'], true, true, true],
      'a channel whose program is not there ends the turn before a start, naming the path and the setting to change; the message, which no program got, is withdrawn as unsent');

      const n = records().length;
      const d = await e2.createSession(cwd, { channel: 'Fake' });
      await withTimeout(d.send('hi'), 20000, 'the start with error output');
      await d.dispose();
      await d.stopped();
      const said = lines.filter((l) => /claude \(pid \d+\) stderr: /.test(l)).map((l) => l.replace(/^.*claude \(pid \d+\) stderr: /, ''));
      const mcp = (records().slice(n).find((r) => r.mcp) || {}).mcp;
      eq([said, mcp], [['first warning', 'second warning', 'partial'], ['claude-vscode']],
        'each line of the program\'s error output goes to the log, the last unended one when the program exits; initialize names the editor\'s tools to the program');
    } finally {
      await e2.dispose();
    }

    /* A title for a new conversation, asked of the program as Claude Code's own panel asks it */
    {
      const e4 = createEngine({ env, storageDir: tmp('claude-title-store'), log: () => {},
        channels: () => [{ name: 'Titled', program: process.execPath, args: [fake], env: { FAKE_FORK_LOG: log, FAKE_TITLE: 'Counting the files' } },
          { name: 'Untitled', program: process.execPath, args: [fake], env: { FAKE_FORK_LOG: log } }] });
      try {
        const n = records().length;
        const c = await e4.createSession(cwd, { channel: 'Titled' });
        const titles = [];
        c.on((ev) => { if (ev.type === 'title') titles.push(ev.title); });
        await withTimeout(c.send('How many files are in this folder?'), 20000, 'the first message of a new conversation');
        await new Promise((r) => setTimeout(r, 300));
        await withTimeout(c.send('And in the one above?'), 20000, 'its second message');
        await new Promise((r) => setTimeout(r, 300));
        const asked = records().slice(n).filter((r) => r.titleAsked !== undefined);
        const row = (await e4.listSessions()).find((r) => r.id === c.id);
        eq([asked.map((r) => [r.titleAsked, r.persist]), titles, c.title, row && row.title], [[['How many files are in this folder?', true]], ['Counting the files'], 'Counting the files', 'Counting the files'],
          'a new conversation asks the program for a title with its first message and takes it; once it has one it asks no more, and the list shows it');

        const m = records().length;
        const d = await e4.createSession(cwd, { channel: 'Untitled' });
        for (const t of ['one', 'two', 'three', 'four']) await withTimeout(d.send(t), 20000, `untitled message ${t}`);
        await new Promise((r) => setTimeout(r, 300));
        eq(records().slice(m).filter((r) => r.titleAsked !== undefined).map((r) => r.titleAsked), ['one', 'two', 'three'],
          'without an answer it asks again with the next messages, three times in all');

        fs.appendFileSync(fileOf(d.id), `${JSON.stringify({ type: 'custom-title', customTitle: 'Renamed in a terminal', sessionId: d.id })}\n`);
        const seen = [];
        d.on((ev) => { if (ev.type === 'title') seen.push(ev.title); });
        await withTimeout(d.send('five'), 20000, 'the turn after a rename elsewhere');
        eq([seen, d.title], [['Renamed in a terminal'], 'Renamed in a terminal'], 'at the end of a turn the transcript\'s rename is the conversation\'s title');

        const k = records().length;
        const resumed = await e4.session(c.id);
        await withTimeout(resumed.send('Once more'), 20000, 'a message to a conversation with a title');
        eq(records().slice(k).filter((r) => r.titleAsked !== undefined).length, 0, 'a conversation that has a title asks for none');
      } finally {
        await e4.dispose();
      }
    }

    /* The permission mode a new conversation starts in, never Bypass permissions, which a confirmed pick enters */
    {
      let settings = { initialPermissionMode: 'plan' };
      const e7 = createEngine({ env, storageDir: tmp('claude-mode-store'), log: () => {}, claudeSettings: () => settings,
        channels: () => [{ name: 'Fake', program: process.execPath, args: [fake], env: { FAKE_FORK_LOG: log, FAKE_SWITCHES: '1' } }] });
      try {
        const modeOf = (c) => c.options().find((o) => o.id === 'mode');
        const argsOf = async (c) => { const n = starts().length; await withTimeout(c.send('hi'), 20000, 'a start'); return (starts().slice(n)[0] || { args: [] }).args; };
        const plan = await e7.createSession(cwd, {});
        const planShown = modeOf(plan).value;
        const planArgs = await argsOf(plan);
        settings = { initialPermissionMode: 'manual' };
        const manual = await e7.createSession(cwd, {});
        settings = { initialPermissionMode: 'bypassPermissions' };
        const refused = await e7.createSession(cwd, {});
        const refusedArgs = await argsOf(refused);
        const err = await refused.setOption('mode', 'bypassPermissions').then(() => '', (e) => e.message);
        const refusedOffers = modeOf(refused).values.some((v) => v.value === 'bypassPermissions');
        settings = { initialPermissionMode: 'bypassPermissions', allowDangerouslySkipPermissions: true };
        const bypass = await e7.createSession(cwd, {});
        const bypassArgs = await argsOf(bypass);
        await bypass.setOption('mode', 'bypassPermissions', { confirmed: true });
        const at = (a, k) => (a.includes(k) ? a[a.indexOf(k) + 1] : null);
        eq([planShown, at(planArgs, '--permission-mode'), modeOf(manual).value, at(refusedArgs, '--permission-mode'), refusedArgs.includes('--allow-dangerously-skip-permissions'),
          refusedOffers, /warning is confirmed/.test(err),
          at(bypassArgs, '--permission-mode'), bypassArgs.includes('--allow-dangerously-skip-permissions'), modeOf(bypass).value],
        ['plan', 'plan', 'default', 'default', true, true, true, 'default', true, 'bypassPermissions'],
        'a new conversation starts in the settings\' initial mode, manual being the default mode; Bypass permissions as the initial mode is the default mode, the old setting that allowed it or not, offered and taken only once its warning is confirmed, every program allowing the switch');

        /* The three switches of Claude Code's model menu */
        const sw = (c, id) => { const o = c.options().find((x) => x.id === id); return o ? o.value : null; };
        const n = records().length;
        await plan.setOption('ultracode', 'on');
        await plan.setOption('thinking', 'off');
        const sets = records().slice(n).filter((r) => r.set).map((r) => r.set.subtype === 'apply_flag_settings' ? ['flags', r.set.settings] : ['thinking', r.set.max_thinking_tokens]);
        const later = await e7.createSession(cwd, {});
        const laterArgs = await argsOf(later);
        const userSettings = path.join(config, 'settings.json');
        await later.setOption('switchModelsOnFlag', 'off');
        const written = JSON.parse(fs.readFileSync(userSettings, 'utf8')).switchModelsOnFlag;
        eq([sw(plan, 'ultracode'), sw(plan, 'thinking'), sets, laterArgs.includes('--thinking=disabled'), sw(later, 'switchModelsOnFlag'), written],
          ['on', 'off', [['flags', { ultracode: true }], ['thinking', 0]], true, 'off', false],
          'Ultracode is set as a flag of the session, thinking off sets no budget and the conversations after it start with thinking off, and Switch models when a message is flagged is written to the user\'s settings');

        /* An edit accepted in part: the call runs with the input the page gives */
        const m = records().length;
        const asked = new Promise((resolve) => later.on((ev) => { if (ev.type === 'permission') resolve(ev); }));
        const turn = later.send('ask');
        const ev = await withTimeout(asked, 10000, 'the permission prompt');
        later.respondPermission(ev.requestId, 'allowOnce', { input: { new_string: 'ONE\ntwo' } });
        await withTimeout(turn, 10000, 'the turn after the answer');
        const answer = (records().slice(m).find((r) => r.permission) || {}).permission;
        eq([later.waitingInput, answer && answer.behavior, answer && answer.updatedInput], ['', 'allow', { file_path: '/w/a.txt', old_string: 'one\ntwo', new_string: 'ONE\ntwo' }],
          'an allow can change the call\'s input, its fields over the call\'s own, as accepting a part of an edit does');
      } finally {
        await e7.dispose();
      }
    }

    /* A message queued while a turn runs, taken back or sent at once */
    {
      const e6 = createEngine({ env, storageDir: tmp('claude-queue-store'), log: () => {}, channels: () => [{ name: 'Queue', program: process.execPath, args: [fake], env: { FAKE_FORK_LOG: log, FAKE_QUEUE: '1' } }] });
      try {
        const c = await e6.createSession(cwd, {});
        const queues = [];
        const ends = [];
        c.on((ev) => { if (ev.type === 'queue') queues.push(ev.messageIds.length); if (ev.type === 'turnEnd') ends.push(ev.reason); });
        const waitFor = async (pred, what) => { const until = Date.now() + 10000; while (!pred()) { if (Date.now() > until) throw new Error(`${what} did not come`); await new Promise((r) => setTimeout(r, 20)); } };
        const first = c.send('slow');
        await waitFor(() => c.status === 'working' && c.running(), 'the slow turn');
        await new Promise((r) => setTimeout(r, 200));
        const later = c.send('not this one');
        await waitFor(() => c.queued().length === 1, 'the queued message');
        const listed = c.queued().map((q) => q.text);
        const took = await c.takeBack(c.queued()[0].messageId);
        const gone = await withTimeout(later, 5000, 'the taken-back message');
        const end1 = await withTimeout(first, 10000, 'the slow turn after a take-back');
        const ran = typed(c.id).includes('not this one');
        eq([c.queueActions(), listed, took, gone, end1.reason, c.queued().length, queues.slice(-1)[0]], [{ takeBack: true, sendNow: true }, ['not this one'], true, null, 'endTurn', 0, 0],
          'a message sent while a turn runs is queued, listed with its text, and taken back before the program starts on it; its send() resolves with nothing and the turn goes on');

        const evs = [];
        c.on((ev) => evs.push(ev));
        const slow = c.send('slow');
        await waitFor(() => c.status === 'working', 'the second slow turn');
        await new Promise((r) => setTimeout(r, 200));
        const now = c.send('right away');
        await waitFor(() => c.queued().length === 1, 'the second queued message');
        const sent = await c.sendNow(c.queued()[0].messageId);
        const stopped = await withTimeout(slow, 5000, 'the turn stopped for the queued message');
        const after = await withTimeout(now, 10000, 'the message sent at once');
        const reply = evs.filter((ev) => ev.type === 'text').map((ev) => ev.delta).join('');
        eq([sent, stopped.reason, after.reason, reply.endsWith('echo: right away'), ran], [true, 'aborted', 'endTurn', true, false],
          'sending a queued message at once stops the turn that runs, which ends as stopped, and the message runs next');
        eq([await c.takeBack('00000000-0000-4000-8000-000000000000'), await c.sendNow('00000000-0000-4000-8000-000000000000')], [false, false], 'a message that is not queued cannot be taken back or sent at once');
      } finally {
        await e6.dispose();
      }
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
