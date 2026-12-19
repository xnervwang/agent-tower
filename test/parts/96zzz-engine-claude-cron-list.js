// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * When a Claude Code program starts, its answer to initialize lists the session's scheduled prompts it took up
 * (work_in_flight.session_cron_list, Claude Code 2.1.351 and later). While that program runs, the conversation's
 * pending list takes them as listed (background.js listedJobs(), listed(); mapper.js programStarted()):
 *   - the list as the program gives it: [{ id, schedule, recurring, prompt, next_fire_at }], `schedule` the cron
 *     expression and `next_fire_at` when it fires next; an empty list is a list too;
 *   - the pending list holds the session's prompts from the list alone, without reading the transcript, so an empty
 *     list leaves none; a durable prompt and the wake-up are left as they are, and a prompt already pending keeps the
 *     end already known for it;
 *   - for an answer without the field (an older program), or with a field this code does not understand (not a list, or
 *     an entry missing one of its keys), the transcript is read instead, and the conversation's log says what it did
 *     not understand;
 *   - while that program runs, a prompt it schedules or cancels, and a one-shot prompt that fires, still change the
 *     list, and the init message of its first turn does not read the transcript over it;
 *   - in a conversation opened while no program runs it, the transcript's prompts are pending until a program starts
 *     and its list takes their place.
 * The answers are shaped as Claude Code 2.1.352 gives them and the transcripts as it writes them, with made-up ids and
 * words; the programs are stand-ins in this process.
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { EventEmitter } = require('events');
const { PassThrough } = require('stream');

const SID = '3f2e1d0c-9b8a-4c7d-8e6f-5a4b3c2d1e0f';
const MODEL = 'claude-fake-1';
const DAY = 86400000;

/* Stand-in programs: each spawn() a new one, which answers the control requests the conversation sends, initialize
   with the fields `extra()` gives as well, and exits once its input ends. */
function programs(extra = () => ({})) {
  const kids = [];
  const spawn = () => {
    const c = new EventEmitter();
    c.pid = 77000 + kids.length; c.stdin = new PassThrough(); c.stdout = new PassThrough(); c.stderr = new PassThrough(); c.input = []; c.gone = false;
    const exit = (code, signal) => { if (c.gone) return; c.gone = true; c.stdout.end(); c.stderr.end(); setImmediate(() => c.emit('exit', code, signal)); };
    c.say = (m) => { if (!c.gone) c.stdout.write(`${JSON.stringify(m)}\n`); };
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
        const response = sub === 'initialize' ? { commands: [], models: [{ value: 'default', resolvedModel: MODEL }], current_permission_mode: 'default', ...extra() }
          : sub === 'get_settings' ? { applied: { model: MODEL, effort: 'medium' }, effective: {} } : {};
        c.say({ type: 'control_response', response: { subtype: 'success', request_id: m.request_id, response } });
      }
    });
    c.stdin.on('finish', () => exit(0, null));
    c.kill = () => exit(null, 'SIGTERM');
    kids.push(c);
    return c;
  };
  return { kids, spawn };
}

/*
 * A stand-in for a program that a conversation host hands over while it runs, kept the way a runner keeps one. say(m)
 * writes a line of its output, which is kept in `bytes` as the runner keeps it. spawn() gives the child the first host
 * starts, with checkpoint() and detach(). taken() gives the child a later host gets; its follow(from) writes the output
 * kept from `from` on, then what the program says after that. Each child answers the control requests written to it,
 * and its answer to initialize also carries the fields `extra()` returns.
 */
function keptProgram(extra = () => ({})) {
  const st = { bytes: Buffer.alloc(0), kids: [], kept: [], detached: false };
  let reader = null;
  const kid = (pid) => {
    const c = new EventEmitter();
    c.pid = pid; c.stdin = new PassThrough(); c.stdout = new PassThrough(); c.stderr = new PassThrough(); c.input = [];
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
        const response = sub === 'initialize' ? { commands: [], models: [{ value: 'default', resolvedModel: MODEL }], current_permission_mode: 'default', ...extra() }
          : sub === 'get_settings' ? { applied: { model: MODEL, effort: 'medium' }, effective: {} } : {};
        st.say({ type: 'control_response', response: { subtype: 'success', request_id: m.request_id, response } });
      }
    });
    c.kill = () => {};
    st.kids.push(c);
    return c;
  };
  st.say = (m) => {
    const line = Buffer.from(`${JSON.stringify(m)}\n`, 'utf8');
    st.bytes = Buffer.concat([st.bytes, line]);
    if (reader && (!st.detached || reader.following)) reader.stdout.write(line);
  };
  st.spawn = () => {
    const c = kid(78000);
    c.checkpoint = (state) => { st.kept.push(state); return true; };
    c.detach = () => { st.detached = true; };
    reader = c;
    return c;
  };
  st.taken = () => {
    const c = kid(78000);
    c.kept = st.kept[st.kept.length - 1];
    c.follow = (from) => { c.following = true; reader = c; c.stdout.write(st.bytes.subarray(Math.max(0, Number(from) || 0))); };
    c.stop = () => {};
    return c;
  };
  return st;
}

/* A transcript in which the model scheduled `jobs` ({ id, cron, prompt, recurring }) with CronCreate at time `at`. */
function writeTranscript(file, jobs, at) {
  let parent = null;
  const lines = [];
  const rec = (r) => {
    const uuid = crypto.randomUUID();
    lines.push(JSON.stringify({ parentUuid: parent, isSidechain: false, ...r, uuid, timestamp: new Date(at).toISOString(), sessionId: SID, version: '2.1.352' }));
    parent = uuid;
  };
  rec({ type: 'user', message: { role: 'user', content: 'Schedule them.' } });
  let n = 0;
  for (const j of jobs) {
    const tu = `toolu_made_up_${++n}`;
    rec({ type: 'assistant', message: { model: MODEL, id: `msg_${n}`, type: 'message', role: 'assistant', content: [{ type: 'tool_use', id: tu, name: 'CronCreate', input: { cron: j.cron, prompt: j.prompt, recurring: j.recurring, durable: false } }] } });
    rec({ type: 'user', message: { role: 'user', content: [{ tool_use_id: tu, type: 'tool_result', content: `Scheduled ${j.recurring ? 'recurring job' : 'one-shot task'} ${j.id} (${j.cron}). Session-only (not written to disk, dies when Claude exits).` }] },
      toolUseResult: { id: j.id, humanSchedule: j.cron, recurring: j.recurring, durable: false, nextFireAt: at + 600000, ...(j.recurring ? { maxAgeMs: 30 * DAY } : {}) } });
  }
  rec({ type: 'assistant', message: { model: MODEL, id: 'msg_end', type: 'message', role: 'assistant', content: [{ type: 'text', text: 'Scheduled.' }] } });
  fs.writeFileSync(file, `${lines.join('\n')}\n`);
  return file;
}

module.exports = async ({ eq, tmp, root, wait }) => {
  const B = require(path.join(root, 'src', 'engines', 'claude', 'background.js'));
  const M = require(path.join(root, 'src', 'engines', 'claude', 'mapper.js'));
  let clock = Date.now();
  const now = () => clock;
  /* A cron expression for the minute `ms` falls in, in local time, on that day only. */
  const once = (ms) => { const d = new Date(ms); return `${d.getMinutes()} ${d.getHours()} ${d.getDate()} ${d.getMonth() + 1} *`; };
  /* The program's answer to initialize with `list` as its session_cron_list. */
  const answer = (list) => ({ commands: [], work_in_flight: { background_tasks: 0, session_crons: Array.isArray(list) ? list.length : 0, session_cron_list: list, busy: false } });
  const later = Math.floor((clock + 3600000) / 60000) * 60000;
  const A1 = { id: 'a1b2c3d4', schedule: once(later), recurring: false, prompt: 'Reply with ONE.', next_fire_at: later };
  const A2 = { id: 'e5f6a7b8', schedule: '*/20 * * * *', recurring: true, prompt: 'Reply with RECUR.', next_fire_at: clock + 600000.5698 };
  const listOf = (list) => (typeof B.listedJobs === 'function' ? B.listedJobs(answer(list)).jobs : undefined);

  // 1. The list as the program gives it.
  {
    eq(typeof B.listedJobs, 'function', 'background.js reads the list a program gives in its answer to initialize (listedJobs)');
  }
  if (typeof B.listedJobs === 'function') {
    eq(B.listedJobs(answer([A1, A2])), { jobs: [
      { id: A1.id, cron: A1.schedule, prompt: A1.prompt, recurring: false, durable: false, until: A1.next_fire_at },
      { id: A2.id, cron: A2.schedule, prompt: A2.prompt, recurring: true, durable: false, until: A2.next_fire_at }] },
    'each prompt the list names, with its cron expression, whether it recurs, and when the program fires it next');
    eq(B.listedJobs(answer([])), { jobs: [] }, 'an empty list is a list: the program took up none');
    eq([B.listedJobs({ commands: [] }), B.listedJobs({ work_in_flight: { background_tasks: 0, session_crons: 2, busy: false } }), B.listedJobs(null)],
      [{ jobs: null }, { jobs: null }, { jobs: null }], 'an answer without the field, as Claude Code 2.1.348 gives one, has no list and nothing odd to say');
    const odd = (x) => { const r = B.listedJobs(x); return [r.jobs, typeof r.odd === 'string' && r.odd.length > 0]; };
    eq([odd(answer({})), odd(answer(null)), odd(answer('a1b2c3d4')), odd(answer([{ ...A1, schedule: undefined }])),
      odd(answer([A1, { id: 7, schedule: '* * * * *', recurring: true, prompt: 'x' }])), odd(answer([{ ...A2, recurring: 'yes' }])),
      odd(answer([{ ...A1, prompt: undefined }])), odd(answer([null])), odd(answer([{ ...A1, next_fire_at: 'soon' }]))],
    Array(9).fill([null, true]), 'a field that is not a list, or an entry without its id, its schedule, its prompt or whether it recurs, or whose time is not a number, gives no list and says why');
  }

  // 2. The list as the session's prompts.
  {
    clock = Date.now();
    const work = B.createWork({ now });
    work.scheduled([{ id: 'd0000001', cron: '*/50 * * * *', prompt: 'Durable one', recurring: true, durable: true, createdAt: clock - 60000, maxAgeMs: 30 * DAY }]);
    work.call('w1', 'ScheduleWakeup', { delaySeconds: 600, prompt: 'Look again' });
    work.result('w1', { meta: { scheduledFor: clock + 600000 } });
    work.resumed([{ id: 'c0000001', cron: '*/30 * * * *', prompt: 'From the transcript', recurring: true, until: clock + 120000, createdAt: clock - 60000 }]);
    const listed = (list) => (typeof work.listed === 'function' ? work.listed(list) : undefined);
    listed(listOf([A1, A2, { id: 'd0000001', schedule: '*/50 * * * *', recurring: true, prompt: 'Durable one', next_fire_at: clock + 900000 }]));
    const items = () => work.pending().map((i) => [i.id || i.kind, i.kind, i.durable, i.until]).sort((a, b) => String(a[0]).localeCompare(String(b[0])));
    const got = items();
    eq(got.map((x) => x.slice(0, 3)), [[A1.id, 'timer', false], ['d0000001', 'loop', true], [A2.id, 'loop', false], ['wakeUp', 'wakeUp', undefined]],
      'the list is the session\'s prompts from then on: one pending from before that it does not name is gone; a durable prompt, even one it names, and the wake-up are left as they are');
    eq([got[0][3], got[2][3]], [A1.next_fire_at, Math.round(A2.next_fire_at)], 'each is due when the program says it fires next');
    listed([]);
    eq(items().map((x) => x[0]), ['d0000001', 'wakeUp'], 'an empty list leaves no prompt of the session');
    work.resumed([{ id: A2.id, cron: A2.schedule, prompt: A2.prompt, recurring: true, until: 0, createdAt: clock - 30 * DAY + 60000, maxAgeMs: 30 * DAY }]);
    listed(listOf([A2]));
    const named = items().map((x) => x[0]);
    clock += 120000;
    eq([named, items().map((x) => x[0])], [['d0000001', A2.id, 'wakeUp'], ['d0000001', 'wakeUp']], 'a prompt pending from before that the list names keeps the end already known for it, and then leaves the list');
    work.resumed([{ id: 'c0000002', cron: '*/30 * * * *', prompt: 'From the transcript', recurring: true, until: clock + 120000, createdAt: clock - 60000 }]);
    listed(null);
    eq(items().map((x) => x[0]), ['c0000002', 'd0000001', 'wakeUp'], 'no list changes nothing');
  }

  // 3. A program that starts with a list, and one that starts without.
  {
    clock = Date.now();
    const cwd = fs.realpathSync(tmp('cron-list-cwd'));
    const file = writeTranscript(path.join(tmp('cron-list-transcript'), `${SID}.jsonl`), [{ id: 'f0000001', cron: '*/30 * * * *', prompt: 'From the transcript', recurring: true }], clock - 60000);
    let reads = 0;
    const mapper = () => M.createMapper({ now, transcript: () => { reads++; return file; }, durable: () => [] });
    const items = (m) => m.pendingNow().items.filter((i) => i.kind !== 'wakeUp').map((i) => [i.id, i.armed]).sort();
    const m = mapper();
    m.programStarted(SID, cwd, { listed: listOf([A1, A2]) });
    eq([items(m), reads], [[[A1.id, true], [A2.id, true]], 0], 'a program that lists the prompts it took up: those are pending, to be delivered, and the transcript, which has another, is not read');
    m.feed({ type: 'system', subtype: 'init', session_id: SID, cwd, model: MODEL, tools: [] });
    eq([items(m), reads], [[[A1.id, true], [A2.id, true]], 0], 'the init message of its first turn reads nothing over the list');
    m.feed({ type: 'assistant', message: { id: 'live1', content: [{ type: 'tool_use', id: 'tu-new', name: 'CronCreate', input: { cron: '*/5 * * * *', prompt: 'Every five minutes', recurring: true, durable: false } },
      { type: 'tool_use', id: 'tu-del', name: 'CronDelete', input: { id: A2.id } }] }, session_id: SID });
    m.feed({ type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: 'tu-new', content: 'Scheduled recurring job n0000001 (Every 5 minutes).' }] }, session_id: SID,
      tool_use_result: { id: 'n0000001', recurring: true, durable: false, nextFireAt: clock + 300000, maxAgeMs: 30 * DAY } });
    m.feed({ type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: 'tu-del', content: `Cancelled job ${A2.id}.` }] }, session_id: SID, tool_use_result: { id: A2.id } });
    eq(items(m), [[A1.id, true], ['n0000001', true]], 'while it runs, a prompt it schedules is added and one it cancels goes');
    m.feed({ type: 'result', subtype: 'success', is_error: false, num_turns: 1, total_cost_usd: 0, usage: {}, session_id: SID });
    clock = A1.next_fire_at + 1000;
    m.feed({ type: 'command_lifecycle', state: 'started', wakeup_source: 'schedule_wakeup', session_id: SID });
    eq(items(m), [['n0000001', true]], 'and a one-shot one from the list that fires goes');

    clock = Date.now();
    const e = mapper();
    e.programStarted(SID, cwd, { listed: [] });
    eq(items(e), [], 'a program whose list is empty: no prompt of its session is pending, though the transcript has one');
    reads = 0;
    const o = mapper();
    o.programStarted(SID, cwd, { listed: null });
    eq([items(o), reads > 0], [[['f0000001', true]], true], 'a program without a list (an older one, or a list not known here): the transcript is read instead');
    const f = mapper();
    f.feed({ type: 'system', subtype: 'init', session_id: SID, cwd, model: MODEL, tools: [] });
    f.programStarted(SID, cwd, { listed: listOf([A1]) });
    eq(items(f), [[A1.id, true]], 'an init message read before the answer to initialize arrived: the transcript read then gives way to the list');
    const n = mapper();
    n.programStarted(SID, cwd, { listed: listOf([A1]) });
    n.processEnded();
    n.programStarted(SID, cwd, { listed: listOf([A2]) });
    eq(items(n), [[A2.id, true]], 'the next program\'s list is the list from then on');
  }

  // 4. In a conversation: the program's answer to initialize decides what is pending once it has started.
  {
    const C = require(path.join(root, 'src', 'engines', 'claude', 'conversation.js'));
    const S = require(path.join(root, 'src', 'engines', 'claude', 'sessions.js'));
    const until = async (f, ms = 3000) => { const end = Date.now() + ms; for (;;) { const v = f(); if (v) return v; if (Date.now() > end) return null; await wait(20); } };
    /* One conversation of a transcript with prompt g0000001 whose program answers initialize with `extra`: the pending
       list once it is opened and once a program has started for a message, and the log. */
    const opened = async (name, extra) => {
      clock = Date.now();
      const config = tmp(`cron-list-${name}-config`);
      const cwd = fs.realpathSync(tmp(`cron-list-${name}-cwd`));
      const env = { ...process.env, CLAUDE_CONFIG_DIR: config };
      for (const k of ['CLAUDECODE', 'CLAUDE_CODE_SESSION_ID', 'CLAUDE_CODE_ENTRYPOINT']) delete env[k];
      const dir = path.join(S.projectsDir(env), S.projectName(cwd));
      fs.mkdirSync(dir, { recursive: true });
      writeTranscript(path.join(dir, `${SID}.jsonl`), [{ id: 'g0000001', cron: '*/30 * * * *', prompt: 'Look at the queue', recurring: true }], clock - 60000);
      const prog = programs(extra);
      const events = [];
      const logs = [];
      const conv = C.createConversation({
        ctx: { env, log: (l) => logs.push(String(l)), channels: () => [{ name: 'Claude Code', program: '/fake/claude', args: [], env: {} }], claudeSettings: () => ({}) },
        cwd, sessionId: SID, unsent: true, spawn: prog.spawn, program: async () => '/fake/claude', elsewhere: () => null, exitWaitMs: 200,
      });
      conv.on((ev) => events.push(ev));
      const lastPending = () => { const p = events.filter((x) => x.type === 'pending').pop(); return p ? p.items.filter((i) => i.kind !== 'wakeUp').map((i) => [i.id, i.armed]) : null; };
      await conv.history();
      const before = await until(() => { const l = lastPending(); return l && l.length ? l : null; });
      const sent = conv.send('Hello again.');
      const k = await until(() => prog.kids[0] && prog.kids[0].input.some((x) => x.type === 'user') && prog.kids[0]);
      const after = await until(() => { const l = lastPending(); return l && (!l.length || l.every((x) => x[1] === true)) ? l : null; });
      if (k) {
        const msg = k.input.filter((x) => x.type === 'user').pop();
        k.say({ type: 'system', subtype: 'init', model: MODEL, permissionMode: 'default', tools: [], cwd, session_id: SID });
        k.say({ type: 'user', message: msg.message, parent_tool_use_id: null, session_id: SID, uuid: msg.uuid, isReplay: true });
        k.say({ type: 'assistant', message: { model: MODEL, id: 'msg_hello', role: 'assistant', content: [{ type: 'text', text: 'Hello.' }] }, parent_tool_use_id: null, session_id: SID, uuid: crypto.randomUUID() });
        k.say({ type: 'result', subtype: 'success', is_error: false, stop_reason: 'end_turn', num_turns: 1, total_cost_usd: 0, usage: {}, session_id: SID });
        await Promise.race([sent.catch(() => {}), wait(2000)]);
      }
      const atEnd = lastPending();
      conv.dispose();
      await wait(50);
      return { before, after, atEnd, logs };
    };
    const listed = await opened('listed', () => answer([A2]));
    eq([listed.before, listed.after, listed.atEnd], [[['g0000001', false]], [[A2.id, true]], [[A2.id, true]]],
      'opened with no program running, the transcript\'s prompt is pending, not to be delivered; once a program starts, the prompts it lists are, its first turn reading nothing over them');
    const empty = await opened('empty', () => answer([]));
    eq([empty.before, empty.after, empty.atEnd], [[['g0000001', false]], [], []], 'a program that lists none: none is pending once it has started');
    const older = await opened('older', () => ({ work_in_flight: { background_tasks: 0, session_crons: 1, busy: false } }));
    eq([older.before, older.after], [[['g0000001', false]], [['g0000001', true]]], 'an older program, whose answer has no list: the transcript\'s prompt is taken up');
    const strange = await opened('strange', () => answer({ id: A2.id }));
    eq([strange.after, strange.logs.filter((l) => /session_cron_list/.test(l)).length], [[['g0000001', true]], 1],
      'a list in a form not known here: the transcript\'s prompt is taken up, and the log says once that the list was not known');
  }

  // 5. A conversation host hands over a running program, and the next host's conversation takes it on.
  {
    const C = require(path.join(root, 'src', 'engines', 'claude', 'conversation.js'));
    const S = require(path.join(root, 'src', 'engines', 'claude', 'sessions.js'));
    clock = Date.now();
    const config = tmp('cron-list-over-config');
    const cwd = fs.realpathSync(tmp('cron-list-over-cwd'));
    const env = { ...process.env, CLAUDE_CONFIG_DIR: config };
    for (const k of ['CLAUDECODE', 'CLAUDE_CODE_SESSION_ID', 'CLAUDE_CODE_ENTRYPOINT']) delete env[k];
    const dir = path.join(S.projectsDir(env), S.projectName(cwd));
    fs.mkdirSync(dir, { recursive: true });
    writeTranscript(path.join(dir, `${SID}.jsonl`), [{ id: 'g0000002', cron: '*/30 * * * *', prompt: 'From the transcript', recurring: true }], clock - 60000);
    const prog = keptProgram(() => answer([A2]));
    const make = () => C.createConversation({
      ctx: { env, log: () => {}, channels: () => [{ name: 'Claude Code', program: '/fake/claude', args: [], env: {} }], claudeSettings: () => ({}) },
      cwd, sessionId: SID, unsent: true, spawn: prog.spawn, program: async () => '/fake/claude', elsewhere: () => null,
    });
    const say = prog.say;
    const msg = (r) => say({ parent_tool_use_id: null, session_id: SID, uuid: crypto.randomUUID(), ...r });
    const pendingOf = (events) => { const p = events.filter((e) => e.type === 'pending').pop(); return p ? p.items.filter((i) => i.kind !== 'wakeUp').map((i) => [i.id, i.armed]).sort() : null; };
    const a = make();
    const aEvents = [];
    a.on((ev) => aEvents.push(ev));
    const sent = a.send('Remind me as well.');
    await wait(60);
    const m1 = prog.kids[0] ? prog.kids[0].input.filter((m) => m.type === 'user')[0] : null;
    if (m1) {
      say({ type: 'command_lifecycle', command_uuid: m1.uuid, state: 'started', session_id: SID });
      say({ type: 'system', subtype: 'init', model: MODEL, permissionMode: 'default', tools: [], cwd, session_id: SID, capabilities: ['lifecycle_idle_v1'] });
      msg({ type: 'user', message: m1.message, uuid: m1.uuid, isReplay: true });
      msg({ type: 'assistant', message: { model: MODEL, id: 'm1', role: 'assistant', content: [{ type: 'tool_use', id: 'tu-n2', name: 'CronCreate', input: { cron: '*/10 * * * *', prompt: 'Every ten minutes', recurring: true, durable: false } }] } });
      msg({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'tu-n2', content: 'Scheduled recurring job n0000002 (Every 10 minutes).' }] },
        tool_use_result: { id: 'n0000002', recurring: true, durable: false, nextFireAt: clock + 600000, maxAgeMs: 30 * DAY } });
      msg({ type: 'assistant', message: { model: MODEL, id: 'm2', role: 'assistant', content: [{ type: 'text', text: 'Scheduled.' }] } });
      say({ type: 'result', subtype: 'success', is_error: false, stop_reason: 'end_turn', num_turns: 1, total_cost_usd: 0, usage: {}, session_id: SID });
      say({ type: 'command_lifecycle', command_uuid: m1.uuid, state: 'completed', session_id: SID });
      await Promise.race([sent.catch(() => {}), wait(2000)]);
    }
    const onA = pendingOf(aEvents);
    const left = await a.leaveRunning();
    const b = make();
    const bEvents = [];
    b.on((ev) => bEvents.push(ev));
    const child = prog.taken();
    const took = child.kept ? await b.takeOver(child, child.kept) : false;
    if (took) b.goOn();
    await wait(30);
    eq([onA, left, took, pendingOf(bEvents)], [[[A2.id, true], ['n0000002', true]], true, true, [[A2.id, true], ['n0000002', true]]],
      'a program handed over as it runs: the next host\'s conversation has the prompts it listed to the host before and the one it scheduled since, not the transcript\'s');
    b.dispose();
    a.dispose();
    await wait(30);
  }
};
