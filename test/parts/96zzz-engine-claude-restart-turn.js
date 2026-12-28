// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Restart Claude (the conversation's restartProgram(), which the Plugins dialog's Restart and the memory notice's
 * Restart Claude call) as Claude Code's panel restarts a session: a turn that runs is stopped as Stop stops it, ending
 * as aborted with no error, and a new program goes on with the same session, which answers the next message. Messages
 * sent during the turn that the program has not taken up yet are taken back from it first, as Remove from queue takes
 * one back, so that it runs none of them as it ends, and the new program gets them in the order sent, their images
 * with them, before a message sent meanwhile: each is answered once, none is withdrawn, and each is given held once and
 * taken up once. Agent Tower keeps a refusal the panel does not have while the program runs work in the background,
 * which would end with it (with a turn running too, that is the reason given), and one while a program that keeps no
 * queue it can give back has such a message, which a restart would leave unanswered. Each refusal leaves the turn
 * running. A program still starting for the message just sent is let start, so that the message is the turn's own, and
 * that turn is then stopped as Stop stops it. Each new program counts once in programRun(), the field a page reads to
 * know its program was started anew. Against the stand-in program of 96b-engine-claude.js, which keeps no queue, and
 * queueProgram below, which keeps one.
 */
const fs = require('fs');
const path = require('path');

/*
 * A stand-in that keeps a queue, as Claude Code does (its init names lifecycle_idle_v1): a message that comes while a
 * turn runs is queued (command_lifecycle `queued`) and begins the next turn once that one ends, together with every
 * other that waited; cancel_async_message takes one back (`cancelled`, then the answer). `slow` writes text every
 * 100 ms until interrupted; anything else is answered "echo: <text>". After an interrupt, and before it exits at the end
 * of its input, it runs the messages still queued. FAKE_CLAUDE_LOG gets a line per start, per message read
 * (`received`, with the number of images it carries), per message queued, run (`ran`) and taken back (`cancelled`).
 */
function queueProgram() {
  const fs = require('fs');
  const args = process.argv.slice(2);
  const opt = (name) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : ''; };
  const sessionId = opt('--resume') || opt('--session-id') || '00000000-0000-4000-8000-000000000000';
  const note = (rec) => { if (process.env.FAKE_CLAUDE_LOG) fs.appendFileSync(process.env.FAKE_CLAUDE_LOG, JSON.stringify({ pid: process.pid, ...rec, at: Date.now() }) + '\n'); };
  note({ args });
  let seq = 0, running = false, ended = false, interrupted = false;
  const waiting = [];
  const out = (m) => process.stdout.write(JSON.stringify(m) + '\n');
  const base = () => ({ session_id: sessionId, uuid: `00000000-0000-4000-8000-${String(++seq).padStart(12, '0')}` });
  const life = (uuid, state) => out({ type: 'command_lifecycle', command_uuid: uuid, state, session_id: sessionId });
  const textOf = (m) => (m.message.content || []).filter((b) => b.type === 'text').map((b) => b.text).join('');
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const result = (fields = {}) => out({ type: 'result', subtype: 'success', is_error: false, stop_reason: 'end_turn', total_cost_usd: 0, usage: { input_tokens: 1, output_tokens: 1 },
    num_turns: 1, result: '', ...base(), ...fields });
  async function turn(batch) {
    interrupted = false;
    const last = batch[batch.length - 1];
    for (const m of batch) life(m.uuid, 'started');
    out({ type: 'system', subtype: 'init', model: 'claude-fake-1', permissionMode: 'default', tools: ['Bash'], cwd: process.cwd(), capabilities: ['lifecycle_idle_v1'], ...base() });
    for (const m of batch.slice(0, -1)) out({ type: 'user', message: m.message, parent_tool_use_id: null, ...base(), uuid: m.uuid, isReplay: true });
    out({ type: 'user', message: { role: 'user', content: batch.flatMap((m) => m.message.content) }, parent_tool_use_id: null, ...base(), uuid: last.uuid, isReplay: true });
    const text = batch.map(textOf).join('\n');
    note({ ran: text });
    const msgId = `msg_${++seq}`;
    out({ type: 'stream_event', event: { type: 'message_start', message: { model: 'claude-fake-1', id: msgId, role: 'assistant', content: [] } }, parent_tool_use_id: null, ...base() });
    out({ type: 'stream_event', event: { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } }, parent_tool_use_id: null, ...base() });
    if (text === 'slow') {
      for (let i = 1; i <= 200 && !interrupted; i++) {
        out({ type: 'stream_event', event: { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: `${i} ` } }, parent_tool_use_id: null, ...base() });
        await sleep(100);
      }
      out({ type: 'user', message: { role: 'user', content: [{ type: 'text', text: '[Request interrupted by user]' }] }, parent_tool_use_id: null, ...base() });
      result({ subtype: 'error_during_execution', is_error: true, stop_reason: null, terminal_reason: 'aborted_streaming' });
      for (const m of batch) life(m.uuid, 'cancelled');
      return;
    }
    const said = `echo: ${text}`;
    out({ type: 'stream_event', event: { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: said } }, parent_tool_use_id: null, ...base() });
    out({ type: 'assistant', message: { model: 'claude-fake-1', id: msgId, type: 'message', role: 'assistant', content: [{ type: 'text', text: said }] }, parent_tool_use_id: null, ...base() });
    result();
    for (const m of batch) life(m.uuid, 'completed');
  }
  async function pump() {
    running = true;
    while (waiting.length) await turn(waiting.splice(0));
    running = false;
    if (ended) process.exit(0);
  }
  function onControl(m) {
    const req = m.request || {};
    const ok = (response) => out({ type: 'control_response', response: { subtype: 'success', request_id: m.request_id, response } });
    if (req.subtype === 'initialize') {
      ok({ commands: [], models: [{ value: 'default', resolvedModel: 'claude-fake-1', displayName: 'Default', description: 'The default model' }], current_permission_mode: 'default',
        account: { apiProvider: 'firstParty' }, claude_code_version: '2.1.353', pid: process.pid });
    } else if (req.subtype === 'get_settings') ok({ effective: {}, sources: [], applied: { model: 'claude-fake-1', effort: 'medium' } });
    else if (req.subtype === 'interrupt') { interrupted = true; ok({ still_queued: waiting.map((w) => w.uuid) }); }
    else if (req.subtype === 'cancel_async_message') {
      const i = waiting.findIndex((w) => w.uuid === req.message_uuid);
      const was = i >= 0 ? waiting.splice(i, 1)[0] : null;
      if (was) { note({ cancelled: textOf(was) }); life(was.uuid, 'cancelled'); }
      ok({ cancelled: !!was, message_uuid: req.message_uuid });
    } else ok({});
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
      if (m.type === 'control_request') onControl(m);
      else if (m.type === 'user') {
        note({ received: textOf(m), images: (m.message.content || []).filter((b) => b.type === 'image').length });
        waiting.push(m);
        if (running) { life(m.uuid, 'queued'); note({ queued: textOf(m) }); } else pump();
      }
    }
  });
  process.stdin.on('end', () => { ended = true; if (!running) process.exit(0); });
}

function setup({ tmp, root }, name, env = {}, program = null) {
  const { createEngine } = require(path.join(root, 'src', 'engines', 'claude', 'index.js'));
  const { fakeProgram } = require('./96b-engine-claude.js');
  const dir = tmp(`restart-turn-${name}`);
  const fake = path.join(dir, 'fake-claude.js');
  fs.writeFileSync(fake, `'use strict';\n(${(program || fakeProgram).toString()})();\n`);
  const log = path.join(dir, 'runs.jsonl');
  const s = { log, lines: [] };
  s.engine = createEngine({ env: { ...process.env, PATH: '/nowhere', CLAUDE_CONFIG_DIR: path.join(dir, 'config') }, storageDir: path.join(dir, 'store'),
    channels: () => [{ name: 'Claude Code', program: process.execPath, args: [fake], env: { FAKE_CLAUDE_LOG: log, ...env } }], log: (l) => s.lines.push(l) });
  const records = () => (fs.existsSync(log) ? fs.readFileSync(log, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []);
  s.records = records;
  s.starts = () => records().filter((x) => Array.isArray(x.args));
  s.received = (text) => records().some((x) => x.received === text);
  return s;
}
const withTimeout = (p, ms, what) => Promise.race([p, new Promise((_, reject) => { const t = setTimeout(() => reject(new Error(`${what} took over ${ms} ms`)), ms); if (t.unref) t.unref(); })]);
const why = (p) => p.then(() => '', (e) => `${(e && e.code) || ''}: ${(e && e.message) || e}`);
const replyOf = (evs) => evs.filter((e) => e.type === 'text').map((e) => e.delta || e.text || '').join('');

module.exports = async (h) => {
  const { eq, wait } = h;
  const until = async (fn, ms = 10000) => { const end = Date.now() + ms; while (Date.now() < end && !fn()) await wait(20); return fn(); };

  /* ---------- a turn running ---------- */
  {
    const s = setup(h, 'turn');
    try {
      const c = await s.engine.createSession(h.tmp('restart-turn-turn-cwd'), {});
      const evs = [];
      c.on((ev) => evs.push(ev));
      const runOf = () => (typeof c.programRun === 'function' ? c.programRun() : -1);
      eq(typeof c.programRun === 'function' && c.remoteFields.includes('programRun'), true, 'the conversation counts its programs for the windows (programRun)');
      let asked = null, pidThen = 0, runThen = 0;
      const off = c.on((ev) => {
        if (asked || ev.type !== 'text' || c.status !== 'working') return;
        off();
        pidThen = c.pid();
        runThen = runOf();
        asked = why(c.restartProgram());
      });
      const end = await withTimeout(c.send('slow'), 20000, 'the turn Restart stopped');
      const refused = await withTimeout(asked || Promise.resolve('never asked'), 20000, 'the restart');
      eq([refused, end.reason, 'error' in end], ['', 'aborted', false], 'Restart while a turn runs stops that turn, which ends as aborted with no error, as Stop ends one');
      eq([evs.some((e) => e.type === 'turnEnd' && e.reason === 'error'), c.pid() > 0 && c.pid() !== pidThen, runOf(), s.starts().length],
        [false, true, runThen + 1, 2], 'and a new program is started, counted once');
      eq((s.starts()[1] || { args: [] }).args.includes(c.id), true, 'the new program goes on with the same session');
      const n = evs.length;
      const next = await withTimeout(c.send('after the restart'), 20000, 'the message after the restart');
      eq([next.reason, replyOf(evs.slice(n)).endsWith('echo: after the restart')], ['endTurn', true], 'the new program answers the next message');
    } finally {
      await s.engine.dispose();
    }
  }

  /* ---------- the program still starting for the message just sent ---------- */
  {
    const s = setup(h, 'starting', { FAKE_SLOW_INIT: '1500' });
    try {
      const c = await s.engine.createSession(h.tmp('restart-turn-starting-cwd'), {});
      const evs = [];
      c.on((ev) => evs.push(ev));
      const turn = c.send('slow');
      const starting = await until(() => c.running() && c.status !== 'idle' && s.starts().length === 1 && !s.received('slow'));
      const refused = await why(c.restartProgram());
      const end = await withTimeout(turn, 20000, 'the turn Restart stopped as it started');
      eq([starting, refused, end.reason, 'error' in end, evs.some((e) => e.type === 'turnEnd' && e.reason === 'error'), s.starts().length],
        [true, '', 'aborted', false, false, 2], 'Restart while the program still starts for a message lets it start, then stops that turn as Stop does and starts a new program');
      const n = evs.length;
      const next = await withTimeout(c.send('after the start'), 20000, 'the message after it');
      eq([next.reason, replyOf(evs.slice(n)).endsWith('echo: after the start'), s.starts().length], ['endTurn', true, 2], 'the new program answers the next message');
    } finally {
      await s.engine.dispose();
    }
  }

  /* ---------- background work, and a turn with it ---------- */
  {
    const s = setup(h, 'bg');
    try {
      const c = await s.engine.createSession(h.tmp('restart-turn-bg-cwd'), {});
      const evs = [];
      c.on((ev) => { evs.push(ev); if (ev.type === 'foreground') c.runInBackground(ev.toolId); });
      await withTimeout(c.send('fgkeep'), 20000, 'the command left running');
      const bg = await until(() => evs.find((e) => e.type === 'background' && e.status === 'running'));
      const pid = c.pid();
      const idle = await why(c.restartProgram());
      let asked = null;
      const off = c.on((ev) => {
        if (asked || ev.type !== 'text' || c.status !== 'working') return;
        off();
        asked = why(c.restartProgram()).then((w) => ({ w, status: c.status }));
      });
      const turn = c.send('slow');
      const busy = await withTimeout(until(() => asked).then(() => asked), 20000, 'the restart during the turn');
      eq([!!bg, /^busy: /.test(idle), /in the background/.test(idle), /Restart it once that has ended/.test(idle), c.pid() === pid],
        [true, true, true, true, true], 'with a command running in the background, Restart is refused, saying why, and the program goes on');
      eq([/in the background/.test(busy.w), busy.status, c.pid() === pid], [true, 'working', true], 'with a turn running as well, it is refused for the background work and the turn goes on');
      c.abort();
      eq((await withTimeout(turn, 20000, 'the turn stopped after')).reason, 'aborted', 'the turn ends only when stopped');
      await c.stopBackground(bg.id);
    } finally {
      await s.engine.dispose();
    }
  }

  /* ---------- messages waiting to be taken up, from a program that keeps a queue ---------- */
  {
    const s = setup(h, 'queued', {}, queueProgram);
    try {
      const c = await s.engine.createSession(h.tmp('restart-turn-queued-cwd'), {});
      const evs = [];
      c.on((ev) => evs.push(ev));
      let later = null, third = null;
      const off = c.on((ev) => {
        if (later || ev.type !== 'text' || c.status !== 'working') return;
        off();
        later = [c.send('later one'), c.send('later two', { images: [{ mediaType: 'image/png', data: 'AAA', name: 'dot.png' }] })];
      });
      /* A message sent while the restart goes on: the turn it stopped has ended, the old program not yet exited. */
      const offEnd = c.on((ev) => { if (!third && ev.type === 'turnEnd' && ev.reason === 'aborted') { offEnd(); third = c.send('third'); } });
      const turn = c.send('slow');
      const queued = await withTimeout(until(() => later && s.records().filter((x) => x.queued).length === 2), 20000, 'the messages sent during the turn');
      const pid = c.pid();
      const refused = await withTimeout(why(c.restartProgram()), 20000, 'the restart');
      /* A refused restart leaves the turn running: it is stopped here, so that the checks below say what went wrong. */
      if (refused) c.abort();
      const end = await withTimeout(turn, 20000, 'the turn Restart stopped');
      eq([queued, refused, end.reason, 'error' in end, s.starts().length, c.pid() > 0 && c.pid() !== pid], [true, '', 'aborted', false, 2, true],
        'with messages sent during the turn and not taken up yet, Restart restarts at once: the turn stops as Stop stops it, ending with no error, and a new program starts');
      const ends = await withTimeout(Promise.all([...later, until(() => third).then(() => third)]), 20000, 'the messages after the restart');
      const recs = s.records();
      eq([recs.filter((x) => x.pid === pid && x.cancelled).map((x) => x.cancelled).sort(), recs.filter((x) => x.pid === pid && x.ran).map((x) => x.ran)],
        [['later one', 'later two'], ['slow']], 'they were taken back from the old program, which ran none of them');
      eq(recs.filter((x) => x.pid === c.pid() && x.received).map((x) => [x.received, x.images]), [['later one', 0], ['later two', 1], ['third', 0]],
        'the new program got them in the order sent, the image with its message, and the message sent meanwhile after them');
      eq([ends.map((e) => e && e.reason), /echo: later one/.test(replyOf(evs)), /echo: later two/.test(replyOf(evs))], [['endTurn', 'endTurn', 'endTurn'], true, true],
        'each is answered by the new program');
      const ids = ['later one', 'later two'].map((t) => (evs.find((e) => e.type === 'userMessage' && e.text === t) || {}).messageId);
      eq(ids.map((m) => [!!m, evs.filter((e) => e.type === 'userMessage' && e.messageId === m && e.held).length, evs.filter((e) => e.type === 'userMessage' && e.messageId === m && !e.held).length,
        evs.filter((e) => e.type === 'userMessageWithdrawn' && e.messageId === m).length]), [[true, 1, 1, 0], [true, 1, 1, 0]],
      'each is given held once and taken up once, and none is withdrawn');
    } finally {
      await s.engine.dispose();
    }
  }

  /* ---------- a message waiting, from a program that keeps no queue to give it back from ---------- */
  {
    const s = setup(h, 'unqueued');
    try {
      const c = await s.engine.createSession(h.tmp('restart-turn-unqueued-cwd'), {});
      const evs = [];
      c.on((ev) => evs.push(ev));
      let later = null;
      const off = c.on((ev) => { if (!later && ev.type === 'text' && c.status === 'working') { off(); later = c.send('later'); } });
      const turn = c.send('slow');
      await withTimeout(until(() => later && s.received('later')), 20000, 'the message sent during the turn');
      const pid = c.pid();
      const refused = await why(c.restartProgram());
      eq([/^busy: /.test(refused), /messages? you sent/.test(refused), c.status, c.pid() === pid], [true, true, 'working', true],
        'with a message sent during the turn that the program cannot give back, Restart is refused, saying why, and the turn goes on');
      c.abort();
      const ends = await withTimeout(Promise.all([turn, later]), 20000, 'the stopped turn and the one after it');
      eq([ends.map((e) => e.reason), replyOf(evs).endsWith('echo: later')], [['aborted', 'endTurn'], true], 'the message is answered by the program it was sent to');
    } finally {
      await s.engine.dispose();
    }
  }
};
