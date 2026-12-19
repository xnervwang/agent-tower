// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Messages sent to a Claude Code conversation that cannot write them at once (conversation.js waitToWrite()): its
 * program no longer knows the whole transcript (catchUp()), or another process has the conversation open. Each such
 * message is given held at once, with a sendWait event that says why it waits, and goes once it can:
 *   - a stale program with nothing but its pending list (a recurring prompt of its session) is stopped at once, the next
 *     program takes the message, and the prompt stays for it;
 *   - a stale program at work of its own when it went stale (a message another conversation sent it, which it said it
 *     started on before that turn showed) keeps the message waiting for that turn, `canSwitch`;
 *     switchNow() stops the turn and the program, and the next program takes the message;
 *   - while another process has the conversation open the message waits, `where` naming that process, and the whole
 *     history ends with it held and with the wait; once that process lets the conversation go the message goes, once;
 *   - a message whose program could not start because another process took the conversation up meanwhile waits again
 *     rather than being refused;
 *   - a process that has the conversation open and writes to it has the program here go, and the next message waits
 *     for that process to let the conversation go, then goes after its turn is given; one that only has it open does
 *     not hold a message for the program here.
 * The programs are stand-ins in this process; ids and words are made up.
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { EventEmitter } = require('events');
const { PassThrough } = require('stream');

const SID = '7d6c5b4a-3e2f-4a1b-8c0d-9e8f7a6b5c4d';
const MODEL = 'claude-fake-1';

/* Stand-in programs: each spawn() a new one, which answers the control requests the conversation sends, ends its
   output and exits once its input ends, and is killed with kill(). */
function programs() {
  const kids = [];
  const spawn = () => {
    const c = new EventEmitter();
    c.pid = 73000 + kids.length; c.stdin = new PassThrough(); c.stdout = new PassThrough(); c.stderr = new PassThrough(); c.input = []; c.gone = false;
    const exit = (code, signal) => { if (c.gone) return; c.gone = true; c.stdout.end(); c.stderr.end(); setImmediate(() => c.emit('exit', code, signal)); };
    c.say = (m) => { if (!c.gone) c.stdout.write(`${JSON.stringify(m)}\n`); };
    c.onInterrupt = null;
    let buf = '';
    c.stdin.on('data', (d) => {
      buf += d;
      let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        const m = JSON.parse(buf.slice(0, i));
        buf = buf.slice(i + 1);
        c.input.push(m);
        if (m.type !== 'control_request') continue;
        const sub = m.request && m.request.subtype;
        const response = sub === 'initialize' ? { commands: [], models: [{ value: 'default', resolvedModel: MODEL }], current_permission_mode: 'default' }
          : sub === 'get_settings' ? { applied: { model: MODEL, effort: 'medium' }, effective: {} } : {};
        c.say({ type: 'control_response', response: { subtype: 'success', request_id: m.request_id, response } });
        if (sub === 'interrupt' && c.onInterrupt) c.onInterrupt();
      }
    });
    c.stdin.on('finish', () => exit(0, null));
    c.kill = () => exit(null, 'SIGTERM');
    kids.push(c);
    return c;
  };
  return { kids, spawn };
}

module.exports = async ({ eq, tmp, root, wait }) => {
  const C = require(path.join(root, 'src', 'engines', 'claude', 'conversation.js'));
  const S = require(path.join(root, 'src', 'engines', 'claude', 'sessions.js'));
  const { receive } = require(path.join(root, 'src', 'delivery-receipt.js'));
  const until = async (f, ms = 3000) => { const end = Date.now() + ms; for (;;) { const v = f(); if (v) return v; if (Date.now() > end) return null; await wait(20); } };

  const setup = (label, { elsewhere = () => null } = {}) => {
    const config = tmp(`stale-send-${label}-config`);
    const cwd = fs.realpathSync(tmp(`stale-send-${label}-cwd`));
    const env = { ...process.env, CLAUDE_CONFIG_DIR: config };
    for (const k of ['CLAUDECODE', 'CLAUDE_CODE_SESSION_ID', 'CLAUDE_CODE_ENTRYPOINT']) delete env[k];
    const dir = path.join(S.projectsDir(env), S.projectName(cwd));
    fs.mkdirSync(dir, { recursive: true });
    const file = path.join(dir, `${SID}.jsonl`);
    let parent = null;
    const rec = (r) => {
      const uuid = r.uuid || crypto.randomUUID();
      fs.appendFileSync(file, `${JSON.stringify({ parentUuid: parent, isSidechain: false, sessionId: SID, cwd, timestamp: new Date().toISOString(), ...r, uuid })}\n`);
      parent = uuid;
      return uuid;
    };
    const logs = [];
    const events = [];
    const prog = programs();
    const conv = C.createConversation({
      ctx: { env, log: (l) => logs.push(l), channels: () => [{ name: 'Claude Code', program: '/fake/claude', args: [], env: {} }], claudeSettings: () => ({}) },
      cwd, sessionId: SID, unsent: true, spawn: prog.spawn, program: async () => '/fake/claude', elsewhere,
      exitWaitMs: 200, relaunchSettleMs: 50, switchWaitMs: 400, elsewhereLookMs: 50,
    });
    conv.on((ev) => events.push(ev));
    let n = 0;
    const assistant = (content) => ({ type: 'assistant', message: { model: MODEL, id: `m${++n}`, role: 'assistant', content }, parent_tool_use_id: null, session_id: SID, uuid: crypto.randomUUID() });
    /* A turn of the program `k` for its latest message: the replay, then `blocks` of the model's, then the result. */
    const answer = (k, text, more = []) => {
      const m = k.input.filter((x) => x.type === 'user').pop();
      rec({ type: 'user', uuid: m.uuid, message: m.message });
      k.say({ type: 'system', subtype: 'init', model: MODEL, permissionMode: 'default', tools: [], cwd, session_id: SID });
      k.say({ type: 'user', message: m.message, parent_tool_use_id: null, session_id: SID, uuid: m.uuid, isReplay: true });
      for (const x of more) k.say(x);
      const a = assistant([{ type: 'text', text }]);
      rec({ type: 'assistant', uuid: a.uuid, message: a.message });
      k.say(a);
      rec({ type: 'system', subtype: 'turn_duration' });
      k.say({ type: 'result', subtype: 'success', is_error: false, stop_reason: 'end_turn', num_turns: 1, total_cost_usd: 0, usage: {}, session_id: SID });
    };
    /* A turn another process adds to the transcript: records this conversation's program never printed. */
    const other = (words) => {
      rec({ type: 'user', message: { role: 'user', content: `From elsewhere: ${words}` } });
      rec({ type: 'assistant', message: { model: MODEL, id: `mx${++n}`, role: 'assistant', content: [{ type: 'text', text: `There: ${words}` }] } });
    };
    const wrote = (k, words) => k.input.some((m) => m.type === 'user' && JSON.stringify(m.message).includes(words));
    const waits = () => events.filter((e) => e.type === 'sendWait').map((e) => [e.reason, e.waitsFor || '', !!e.canSwitch, e.where || '']);
    const held = (words) => events.some((e) => e.type === 'userMessage' && e.held === true && String(e.text).includes(words));
    return { conv, prog, rec, answer, other, wrote, waits, held, events, logs, assistant, cwd };
  };
  /* The first turn: the model schedules a recurring prompt of its session, as /loop does. */
  const schedule = async (t) => {
    const first = t.conv.send('Check the queue every half hour.');
    const k = await until(() => t.prog.kids[0] && t.prog.kids[0].input.some((m) => m.type === 'user') && t.prog.kids[0]);
    const call = t.assistant([{ type: 'tool_use', id: 'tu-cron', name: 'CronCreate', input: { cron: '*/30 * * * *', prompt: 'Check the queue', recurring: true, durable: false } }]);
    const m = k.input.filter((x) => x.type === 'user').pop();
    t.rec({ type: 'user', uuid: m.uuid, message: m.message });
    k.say({ type: 'system', subtype: 'init', model: MODEL, permissionMode: 'default', tools: [], cwd: t.cwd, session_id: SID });
    k.say({ type: 'user', message: m.message, parent_tool_use_id: null, session_id: SID, uuid: m.uuid, isReplay: true });
    t.rec({ type: 'assistant', uuid: call.uuid, message: call.message });
    k.say(call);
    const res = { type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'tu-cron', content: 'Scheduled recurring job cr1 (Every 30 minutes). Session-only (not written to disk, dies when Claude exits).' }] }, uuid: crypto.randomUUID() };
    t.rec(res);
    k.say({ ...res, parent_tool_use_id: null, session_id: SID, tool_use_result: { id: 'cr1', humanSchedule: 'Every 30 minutes', recurring: true, durable: false, nextFireAt: Date.now() + 1800000 } });
    const done = t.assistant([{ type: 'text', text: 'Scheduled.' }]);
    t.rec({ type: 'assistant', uuid: done.uuid, message: done.message });
    k.say(done);
    t.rec({ type: 'system', subtype: 'turn_duration' });
    k.say({ type: 'result', subtype: 'success', is_error: false, stop_reason: 'end_turn', num_turns: 1, total_cost_usd: 0, usage: {}, session_id: SID });
    await first;
    await wait(30);
    return k;
  };
  const loopPending = (t) => { const p = t.events.filter((e) => e.type === 'pending').pop(); return !!p && p.items.some((x) => x.kind === 'loop' && x.id === 'cr1'); };

  // 1. Only a recurring prompt keeps the stale program: it goes, and the next program takes the message.
  {
    const t = setup('loop');
    await schedule(t);
    eq(loopPending(t), true, 'loop: the turn leaves a recurring prompt of its session pending');
    t.other('one');
    await t.conv.catchUp();
    const sent = t.conv.send('After the other process.');
    const next = await until(() => t.prog.kids[1] && t.wrote(t.prog.kids[1], 'After the other process.') && t.prog.kids[1], 3000);
    eq([!!next, t.prog.kids[0].gone], [true, true], 'loop: the stale program goes though a prompt of its session is pending, and the next program takes the message');
    eq(loopPending(t), true, 'loop: the prompt of its session stays pending for the next program, which takes it up from the transcript');
    if (next) { t.answer(next, 'Answered.'); await sent; }
  }

  // 2. A stale program at work of its own: the message waits for that turn; switchNow() has a new program take it.
  {
    const t = setup('switch');
    const k = await schedule(t);
    /* A message another conversation sent it straight to its inbox: the program says it started on it, as Claude Code
       does before that turn shows. */
    k.say({ type: 'command_lifecycle', command_uuid: crypto.randomUUID(), state: 'started', session_id: SID, uuid: crypto.randomUUID() });
    await wait(30);
    t.other('two');
    await t.conv.catchUp();
    eq(k.gone, false, 'switch: a program at work of its own is not stopped when it goes stale');
    k.say({ type: 'system', subtype: 'init', model: MODEL, permissionMode: 'default', tools: [], cwd: t.cwd, session_id: SID });
    k.say({ type: 'user', message: { role: 'user', content: 'From a peer: look at the queue.' }, parent_tool_use_id: null, session_id: SID, uuid: crypto.randomUUID(), isReplay: true });
    k.say(t.assistant([{ type: 'text', text: 'Checking the queue.' }]));
    await wait(30);
    const sent = t.conv.send('Waits for that turn.');
    await until(() => t.held('Waits for that turn.'), 1000);
    eq([t.held('Waits for that turn.'), t.waits().pop()], [true, ['stale', 'turn', true, '']], 'switch: the message is given held, waiting for the turn the stale program runs, which Switch now can end');
    const history = await t.conv.history();
    eq([history.some((e) => e.type === 'userMessage' && e.held && String(e.text).includes('Waits for that turn.')), (history.filter((e) => e.type === 'sendWait').pop() || {}).reason],
      [true, 'stale'], 'switch: the whole history ends with the message held and with why it waits');
    eq(t.prog.kids.length, 1, 'switch: no other program starts while it waits');
    eq(t.conv.switchNow(), true, 'switch: switchNow() acts on it');
    const next = await until(() => t.prog.kids[1] && t.wrote(t.prog.kids[1], 'Waits for that turn.') && t.prog.kids[1], 3000);
    eq([!!next, k.gone, t.waits().pop()[0]], [true, true, ''], 'switch: the old program is stopped, a new one takes the message, and nothing waits any more');
    if (next) { t.answer(next, 'Answered.'); await sent; }
  }

  // 3. Another process has the conversation open: the message waits until it lets the conversation go.
  {
    let open = { pid: 4242, kind: 'interactive', entrypoint: 'claude-vscode' };
    const t = setup('elsewhere', { elsewhere: () => open });
    /* As the conversation host hands it a window's message, with a receipt (src/delivery-receipt.js). */
    const got = receive(t.conv, () => t.conv.send('While the panel has it.'), { engine: 'claude', text: 'While the panel has it.', waitMs: 200, graceMs: 50, closeMs: 50 });
    const sent = got.end;
    await until(() => t.held('While the panel has it.'), 1000);
    eq([t.held('While the panel has it.'), t.waits().pop(), t.prog.kids.length], [true, ['elsewhere', '', false, "Claude Code's panel"], 0],
      'elsewhere: the message is given held, waiting while Claude Code\'s panel has the conversation open, and no program starts');
    eq([t.events.find((e) => e.type === 'userMessage' && e.held).waiting, await got.result, got.decided || null], [true, { taken: true, how: 'waiting' }, null],
      'elsewhere: it is given held as `waiting`, which the receipt does not count as the conversation having taken it: it still waits to know');
    const history = await t.conv.history();
    eq((history.filter((e) => e.type === 'sendWait').pop() || {}).where, "Claude Code's panel", 'elsewhere: the whole history ends with why the message waits');
    eq(t.conv.wouldWait(), { reason: 'elsewhere', where: "Claude Code's panel" }, 'elsewhere: wouldWait() says a message sent now would wait for the panel too');
    open = null;
    await t.conv.catchUp();
    const k = await until(() => t.prog.kids[0] && t.wrote(t.prog.kids[0], 'While the panel has it.') && t.prog.kids[0], 3000);
    eq([!!k, t.waits().pop()[0]], [true, ''], 'elsewhere: once the panel lets it go the message goes, and nothing waits any more');
    if (k) {
      t.answer(k, 'Answered.');
      await sent;
      eq([t.prog.kids[0].input.filter((m) => m.type === 'user').length, await got.done], [1, { taken: true, how: 'taken' }],
        'elsewhere: the message is written once, and the receipt counts it taken once it is');
    }
  }

  // 5. Another process that has the conversation open writes to it while the program here runs: the program goes, and
  //    the next message waits while that process has it, then goes after its turn is given.
  {
    let open = null;
    const t = setup('open-writes', { elsewhere: () => open });
    const k = await schedule(t);
    open = { pid: 4244, kind: 'interactive', entrypoint: 'claude-vscode' };
    t.other('five');
    await t.conv.catchUp();
    eq(!!await until(() => k.gone, 2000), true, 'open-writes: the program here goes once the other process wrote, though that process keeps the conversation open');
    const sent = t.conv.send('After the panel wrote.');
    await until(() => t.waits().some((w) => w[0] === 'elsewhere'), 2000);
    eq([t.held('After the panel wrote.'), t.waits().pop(), t.prog.kids.length], [true, ['elsewhere', '', false, "Claude Code's panel"], 1],
      'open-writes: the next message waits, held, while the panel has the conversation, and no program starts');
    eq(t.events.some((e) => e.type === 'userMessage' && String(e.text).includes('From elsewhere: five')), false, 'open-writes: the panel\'s turn is not given while the panel has the conversation');
    open = null;
    await t.conv.catchUp();
    const next = await until(() => t.prog.kids[1] && t.wrote(t.prog.kids[1], 'After the panel wrote.') && t.prog.kids[1], 3000);
    const theirs = t.events.findIndex((e) => e.type === 'userMessage' && String(e.text).includes('From elsewhere: five'));
    const ours = t.events.findIndex((e) => e.type === 'userMessage' && !e.held && String(e.text).includes('After the panel wrote.'));
    eq([!!next, theirs >= 0, theirs < ours], [true, true, true], 'open-writes: once the panel lets it go, its turn is given, then the message goes to a new program');
    if (next) { t.answer(next, 'Answered.'); await sent; }
  }

  // 6. A program that runs here, with another process that has the conversation open and writes nothing: the message
  //    goes to the program here as before.
  {
    let open = null;
    const t = setup('open-quiet', { elsewhere: () => open });
    const k = await schedule(t);
    open = { pid: 4245, kind: 'interactive', entrypoint: 'cli' };
    await t.conv.catchUp();
    const sent = t.conv.send('With a quiet terminal open.');
    const took = await until(() => t.wrote(k, 'With a quiet terminal open.'), 2000);
    eq([!!took, t.prog.kids.length, t.waits().length, t.conv.wouldWait()], [true, 1, 0, null], 'open-quiet: a terminal that only has the conversation open does not hold a message for the program here');
    if (took) { t.answer(k, 'Answered.'); await sent; }
  }

  // 4. Another process takes the conversation up while the program starts: the message waits again.
  {
    let calls = 0;
    let open = null;
    const t = setup('race', { elsewhere: () => { calls += 1; return calls === 2 ? { pid: 4243, kind: 'interactive', entrypoint: 'cli' } : open; } });
    const sent = t.conv.send('Raced.');
    await until(() => t.waits().some((w) => w[0] === 'elsewhere'), 2000);
    eq([t.held('Raced.'), (t.waits().pop() || [])[3], t.events.some((e) => e.type === 'userMessageWithdrawn')], [true, 'a terminal', false],
      'race: refused at its start because a terminal took the conversation up, the message waits again, held, and is not withdrawn');
    await t.conv.catchUp();
    const k = await until(() => t.prog.kids[0] && t.wrote(t.prog.kids[0], 'Raced.') && t.prog.kids[0], 3000);
    eq(!!k, true, 'race: once the terminal lets it go the message goes');
    if (k) { t.answer(k, 'Answered.'); await sent; }
  }
};
