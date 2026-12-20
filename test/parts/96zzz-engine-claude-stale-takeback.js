// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Taking back a message sent to a Claude Code conversation that waits to be written at all (conversation.js
 * waitToWrite(), takeBack()), and the prompts of its session that a program takes up again (background.js
 * sessionJobsIn(), resumed()):
 *   - two messages sent while a stale program runs a turn of its own are each given held as `waiting` at once, and the
 *     queue names both; takeBack() takes each back, the queue and the line over them follow, neither is written to any
 *     program, and their send() resolves with nothing;
 *   - a message that waits while Claude Code's panel has the conversation open is named by the queue, which the whole
 *     history ends with too; taken back, it is not written once the panel lets the conversation go;
 *   - a program that starts on a transcript whose session scheduled prompts with CronCreate has those still due on its
 *     pending list, to be delivered: a one-shot one due later and a recurring one, not one CronDelete cancelled nor a
 *     one-shot one whose time has passed;
 *   - a stale program stopped for the next one keeps its CronCreate prompts pending, not its wake-up, which the program
 *     that resumes the session does not deliver.
 * The programs are stand-ins in this process; ids and words are made up.
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { EventEmitter } = require('events');
const { PassThrough } = require('stream');

const SID = '5e4d3c2b-1a0f-4e9d-8c7b-6a5f4e3d2c1b';
const MODEL = 'claude-fake-1';

/* Stand-in programs: each spawn() a new one, which answers the control requests the conversation sends, ends its
   output and exits once its input ends, and is killed with kill(). */
function programs() {
  const kids = [];
  const spawn = () => {
    const c = new EventEmitter();
    c.pid = 75000 + kids.length; c.stdin = new PassThrough(); c.stdout = new PassThrough(); c.stderr = new PassThrough(); c.input = []; c.gone = false;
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
    const config = tmp(`stale-takeback-${label}-config`);
    const cwd = fs.realpathSync(tmp(`stale-takeback-${label}-cwd`));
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
  const heldOf = (t, words) => t.events.find((e) => e.type === 'userMessage' && e.held === true && String(e.text).includes(words));
  const lastQueue = (t) => (t.events.filter((e) => e.type === 'queue').pop() || { messageIds: [] }).messageIds;
  const withdrawn = (t, id) => (t.events.find((e) => e.type === 'userMessageWithdrawn' && e.messageId === id) || {}).reason || '';
  const lastPending = (t) => t.events.filter((e) => e.type === 'pending').pop() || { items: [] };
  /* What send() resolved with, or 'pending' while it has not within a second. */
  const settled = (p) => Promise.race([p, wait(1000).then(() => 'pending')]);
  const timers = (t) => lastPending(t).items.filter((x) => ['timer', 'loop', 'wakeUp'].includes(x.kind)).map((x) => [x.kind, x.id || '', x.armed === true]).sort();

  // 1. Two messages wait for a stale program's own turn: each is held at once, and each can be taken back.
  {
    const t = setup('turn');
    const k = await schedule(t);
    k.say({ type: 'command_lifecycle', command_uuid: crypto.randomUUID(), state: 'started', session_id: SID, uuid: crypto.randomUUID() });
    await wait(30);
    t.other('one');
    await t.conv.catchUp();
    k.say({ type: 'system', subtype: 'init', model: MODEL, permissionMode: 'default', tools: [], cwd: t.cwd, session_id: SID });
    k.say({ type: 'user', message: { role: 'user', content: 'From a peer: look at the queue.' }, parent_tool_use_id: null, session_id: SID, uuid: crypto.randomUUID(), isReplay: true });
    k.say(t.assistant([{ type: 'text', text: 'Checking the queue.' }]));
    await wait(30);
    const first = t.conv.send('First that waits.');
    const second = t.conv.send('Second that waits.');
    await until(() => heldOf(t, 'First that waits.') && heldOf(t, 'Second that waits.'), 1000);
    const a = heldOf(t, 'First that waits.'), b = heldOf(t, 'Second that waits.');
    eq([!!a && a.waiting === true, !!b && b.waiting === true], [true, true], 'turn: both messages are given held at once, as waiting to be written');
    eq(lastQueue(t), [a && a.messageId, b && b.messageId], 'turn: the queue names both, in the order sent');
    eq(await t.conv.takeBack(b ? b.messageId : ''), true, 'turn: takeBack() takes the second one back');
    eq([withdrawn(t, b && b.messageId), lastQueue(t), await settled(second)], ['takenBack', [a && a.messageId], null],
      'turn: it is withdrawn as taken back, the queue names the first alone, and its send() resolves with nothing');
    eq(await t.conv.takeBack(a ? a.messageId : ''), true, 'turn: takeBack() takes the first one back too');
    eq([withdrawn(t, a && a.messageId), lastQueue(t), (t.waits().pop() || [])[0], await settled(first)], ['takenBack', [], '', null],
      'turn: then nothing waits: the queue is empty and the line over the messages goes');
    const history = await t.conv.history();
    eq(history.some((e) => e.type === 'userMessage' && e.held && /that waits/.test(String(e.text))), false, 'turn: the whole history has neither as held');
    k.say({ type: 'result', subtype: 'success', is_error: false, stop_reason: 'end_turn', num_turns: 1, total_cost_usd: 0, usage: {}, session_id: SID });
    eq(!!await until(() => k.gone, 3000), true, 'turn: once its turn has ended the stale program goes');
    await wait(200);
    eq(t.prog.kids.some((c) => t.wrote(c, 'that waits')), false, 'turn: neither message is written to any program');
  }

  // 2. A message that waits while Claude Code's panel has the conversation open, taken back.
  {
    let open = { pid: 4252, kind: 'interactive', entrypoint: 'claude-vscode' };
    const t = setup('elsewhere', { elsewhere: () => open });
    const sent = t.conv.send('While the panel has it.');
    await until(() => heldOf(t, 'While the panel has it.'), 1000);
    const h = heldOf(t, 'While the panel has it.');
    const id = h ? h.messageId : '';
    eq(lastQueue(t), [id], 'elsewhere: the queue names the message that waits for the panel');
    const history = await t.conv.history();
    eq((history.filter((e) => e.type === 'queue').pop() || {}).messageIds, [id], 'elsewhere: the whole history ends with the queue naming it, for a page that opens later');
    eq([await t.conv.takeBack(id), withdrawn(t, id), await settled(sent)], [true, 'takenBack', null], 'elsewhere: takeBack() takes it back');
    open = null;
    await t.conv.catchUp();
    await wait(300);
    eq(t.prog.kids.length, 0, 'elsewhere: once the panel lets the conversation go, no program starts for it');
  }

  // 3. A program that starts on a transcript whose session scheduled prompts takes those still due up again.
  {
    const t = setup('resumed');
    const at = Date.now();
    let n = 0;
    const created = (id, input, result, text, timestamp = new Date().toISOString()) => {
      const tu = `tu-r${++n}`;
      t.rec({ type: 'assistant', timestamp, message: { model: MODEL, id: `mr${n}`, role: 'assistant', content: [{ type: 'tool_use', id: tu, name: 'CronCreate', input }] } });
      t.rec({ type: 'user', timestamp, message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: tu, content: text }] }, toolUseResult: result });
      return id;
    };
    created('aa000001', { cron: '0 9 * * *', prompt: 'Later once', recurring: false, durable: false },
      { id: 'aa000001', recurring: false, durable: false, nextFireAt: at + 3600000 }, 'Scheduled one-shot task aa000001. Session-only (not written to disk, dies when Claude exits).');
    created('aa000002', { cron: '*/30 * * * *', prompt: 'Every half hour', recurring: true, durable: false },
      { id: 'aa000002', recurring: true, durable: false, nextFireAt: at + 600000, maxAgeMs: 30 * 86400000 }, 'Scheduled recurring job aa000002 (Every 30 minutes). Session-only (not written to disk, dies when Claude exits).');
    created('aa000003', { cron: '*/40 * * * *', prompt: 'Cancelled', recurring: true, durable: false },
      { id: 'aa000003', recurring: true, durable: false, nextFireAt: at + 900000, maxAgeMs: 30 * 86400000 }, 'Scheduled recurring job aa000003 (Every 40 minutes). Session-only (not written to disk, dies when Claude exits).');
    t.rec({ type: 'assistant', message: { model: MODEL, id: 'mrd', role: 'assistant', content: [{ type: 'tool_use', id: 'tu-del', name: 'CronDelete', input: { id: 'aa000003' } }] } });
    t.rec({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'tu-del', content: 'Cancelled job aa000003.' }] }, toolUseResult: { id: 'aa000003' } });
    /* Scheduled 20 minutes ago for 10 minutes ago. */
    const past = new Date(at - 600000);
    created('aa000004', { cron: `${past.getMinutes()} ${past.getHours()} ${past.getDate()} ${past.getMonth() + 1} *`, prompt: 'Already past', recurring: false, durable: false },
      { id: 'aa000004', recurring: false, durable: false, nextFireAt: at - 600000 }, 'Scheduled one-shot task aa000004. Session-only (not written to disk, dies when Claude exits).',
      new Date(at - 1200000).toISOString());
    const sent = t.conv.send('After a while.');
    const k = await until(() => t.prog.kids[0] && t.prog.kids[0].input.some((m) => m.type === 'user') && t.prog.kids[0]);
    await until(() => timers(t).length, 2000);
    eq(timers(t), [['loop', 'aa000002', true], ['timer', 'aa000001', true]],
      'resumed: the program has the one-shot prompt due later and the recurring one pending, to be delivered; not the cancelled one nor the one whose time has passed');
    if (k) { t.answer(k, 'Answered.'); await settled(sent); }
  }

  // 4. A stale program stopped for the next one: its CronCreate prompt stays pending, its wake-up does not.
  {
    const t = setup('wake');
    const k = await schedule(t);
    const call = t.assistant([{ type: 'tool_use', id: 'tu-wake', name: 'ScheduleWakeup', input: { delaySeconds: 600, prompt: 'Look again', reason: 'checking later' } }]);
    /* A turn the program begins of its own, for a message another conversation sent it. */
    k.say({ type: 'command_lifecycle', command_uuid: crypto.randomUUID(), state: 'started', session_id: SID, uuid: crypto.randomUUID() });
    k.say({ type: 'system', subtype: 'init', model: MODEL, permissionMode: 'default', tools: [], cwd: t.cwd, session_id: SID });
    k.say({ type: 'user', message: { role: 'user', content: 'From a peer: look again later.' }, parent_tool_use_id: null, session_id: SID, uuid: crypto.randomUUID(), isReplay: true });
    k.say(call);
    k.say({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'tu-wake', content: 'Next wakeup scheduled.' }] }, parent_tool_use_id: null, session_id: SID,
      uuid: crypto.randomUUID(), tool_use_result: { scheduledFor: Date.now() + 600000 } });
    k.say(t.assistant([{ type: 'text', text: 'Will look again.' }]));
    k.say({ type: 'result', subtype: 'success', is_error: false, stop_reason: 'end_turn', num_turns: 1, total_cost_usd: 0, usage: {}, session_id: SID });
    await until(() => timers(t).some((x) => x[0] === 'wakeUp'), 2000);
    eq(timers(t).map((x) => x[0]), ['loop', 'wakeUp'], 'wake: the program has its recurring prompt and a wake-up pending');
    t.other('four');
    await t.conv.catchUp();
    eq(!!await until(() => k.gone, 3000), true, 'wake: the stale program goes');
    await wait(100);
    eq(timers(t), [['loop', 'cr1', false]], 'wake: its recurring prompt stays pending, not delivered while no program runs, and its wake-up is gone');
  }
};
