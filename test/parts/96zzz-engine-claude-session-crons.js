// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The prompts of its session that a Claude Code program takes up again as it resumes the session (background.js
 * sessionJobsIn(), resumed()), as Claude Code 2.1.352 takes them up, and what the conversation's pending list keeps
 * of them between one program and the next (ended(), mapper.js processEnded(), programStarted()):
 *   - the transcript is read whole, a CronCreate more than 8 MB before its end included, a piece at a time;
 *   - only the branch the program goes on with counts: back from the record the last last-prompt record names when no
 *     record follows it, else from the last record no record follows, or from the record a rewound program starts at;
 *     back to the transcript's start or to a compaction, whose session_cron_carry attachment gives the prompts it
 *     carried over, a CronDelete after it cancelling one;
 *   - a CronCreate result with no account of the job, or one a subagent's records hold, schedules nothing;
 *   - a one-shot prompt is gone once the first match of its cron expression after it was scheduled has passed, whatever
 *     time its result named; a recurring one ends maxAgeMs after it was scheduled;
 *   - once the program exits, the prompts its session scheduled stay pending, not to be delivered, and its wake-up goes;
 *     a one-shot one whose time comes meanwhile goes; the next program's start reads the transcript again, and what it
 *     takes up is the list from then on;
 *   - a conversation opened while no program runs it has the prompts its transcript has pending, not to be delivered,
 *     until a program starts, which takes them up;
 *   - such a prompt, waiting for the next program, is nothing the window's account of the conversation counts as
 *     watching for it (chat/src/host/session-manager.js `waits`).
 * The transcripts are made up, shaped as Claude Code 2.1.352 writes them, with made-up ids and words; the programs are
 * stand-ins in this process.
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { EventEmitter } = require('events');
const { PassThrough } = require('stream');

const SID = '6a5b4c3d-2e1f-4a0b-9c8d-7e6f5a4b3c2d';
const MODEL = 'claude-fake-1';
const DAY = 86400000;

/* Stand-in programs: each spawn() a new one, which answers the control requests the conversation sends and exits once
   its input ends. */
function programs() {
  const kids = [];
  const spawn = () => {
    const c = new EventEmitter();
    c.pid = 76000 + kids.length; c.stdin = new PassThrough(); c.stdout = new PassThrough(); c.stderr = new PassThrough(); c.input = []; c.gone = false;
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
        const response = sub === 'initialize' ? { commands: [], models: [{ value: 'default', resolvedModel: MODEL }], current_permission_mode: 'default' }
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

module.exports = async ({ eq, tmp, root, wait }) => {
  const B = require(path.join(root, 'src', 'engines', 'claude', 'background.js'));
  const M = require(path.join(root, 'src', 'engines', 'claude', 'mapper.js'));
  let clock = Date.now();
  const now = () => clock;
  /* A cron expression for the minute `ms` falls in, in local time, on that day only. */
  const once = (ms) => { const d = new Date(ms); return `${d.getMinutes()} ${d.getHours()} ${d.getDate()} ${d.getMonth() + 1} *`; };

  /* A transcript written record by record, each after the one before it unless told otherwise. */
  let files = 0;
  const transcript = ({ start = clock - 3600000, typeFirst = false } = {}) => {
    const file = path.join(tmp(`session-crons-${++files}`), `${SID}.jsonl`);
    const fd = fs.openSync(file, 'w');
    let parent = null;
    let at = start;
    let n = 0;
    const line = (o) => fs.writeSync(fd, `${JSON.stringify(o)}\n`);
    const rec = (r, { side = false } = {}) => {
      const uuid = crypto.randomUUID();
      at += 1000;
      const head = typeFirst ? { type: r.type, parentUuid: parent, isSidechain: side } : { parentUuid: parent, isSidechain: side };
      line({ ...head, ...r, uuid, timestamp: new Date(r.at || at).toISOString(), sessionId: SID, version: '2.1.352' });
      if (!side) parent = uuid;
      return uuid;
    };
    const t = {
      file,
      get parent() { return parent; },
      from(uuid) { parent = uuid; return t; },
      say(text, opts) { return rec({ type: 'assistant', message: { model: MODEL, id: `msg_${++n}`, type: 'message', role: 'assistant', content: [{ type: 'text', text }] } }, opts); },
      ask(text) { return rec({ type: 'user', message: { role: 'user', content: text } }); },
      /* The model's call and its result, the result's record at `at` when given. */
      call(name, input, account, { text = 'Done.', error = false, side = false, at: when = 0 } = {}) {
        const tu = `toolu_made_up_${++n}`;
        rec({ type: 'assistant', message: { model: MODEL, id: `msg_${n}`, type: 'message', role: 'assistant', content: [{ type: 'tool_use', id: tu, name, input }] }, ...(when ? { at: when } : {}) }, { side });
        return rec({ type: 'user', message: { role: 'user', content: [{ tool_use_id: tu, type: 'tool_result', content: text, ...(error ? { is_error: true } : {}) }] },
          ...(account ? { toolUseResult: account } : {}), ...(when ? { at: when } : {}) }, { side });
      },
      cron(id, { cron = '*/30 * * * *', prompt = `Prompt ${id}`, recurring = true, maxAgeMs = 30 * DAY, nextFireAt = clock + 600000, ...o } = {}) {
        return t.call('CronCreate', { cron, prompt, recurring, durable: false }, { id, humanSchedule: cron, recurring, durable: false, nextFireAt, ...(recurring ? { maxAgeMs } : {}) },
          { text: `Scheduled ${recurring ? 'recurring job' : 'one-shot task'} ${id} (${cron}). Session-only (not written to disk, dies when Claude exits).`, ...o });
      },
      del(id) { return t.call('CronDelete', { id }, { id }, { text: `Cancelled job ${id}.` }); },
      /* A record of about `bytes` the reading skips. */
      pad(bytes) { return t.say(`Long answer ${'w'.repeat(Math.max(0, bytes))}`); },
      carry(tasks) { return rec({ type: 'attachment', attachment: { type: 'session_cron_carry', tasks } }); },
      compact() {
        const b = crypto.randomUUID();
        at += 1000;
        line({ parentUuid: null, logicalParentUuid: parent, isSidechain: false, type: 'system', subtype: 'compact_boundary', content: 'Conversation compacted', uuid: b,
          timestamp: new Date(at).toISOString(), compactMetadata: { trigger: 'manual', preTokens: 20000 }, sessionId: SID });
        parent = b;
        rec({ type: 'user', isCompactSummary: true, message: { role: 'user', content: 'Summary: a few made-up calls.' } });
        return b;
      },
      leaf(uuid) { line({ type: 'last-prompt', lastPrompt: 'A made-up prompt', leafUuid: uuid, sessionId: SID }); },
      other(o) { line(o); },
      close() { fs.closeSync(fd); return file; },
    };
    return t;
  };
  const ids = (list) => (Array.isArray(list) ? list.map((j) => j.id).sort() : list);

  // 1. The whole transcript: a CronCreate more than 8 MB before the end, records over a piece's size around it.
  {
    const t = transcript();
    t.ask('Remind me later.');
    t.cron('a1000001');
    t.pad(5 << 20);
    t.cron('a1000002', { recurring: false, cron: once(clock + 3600000) });
    for (let i = 0; i < 4; i++) t.pad(1 << 20);
    t.other({ type: 'file-history-snapshot', snapshot: { pad: 'p'.repeat(1 << 20) } });
    t.say('Both are scheduled.');
    t.leaf(t.parent);
    const size = fs.statSync(t.close()).size;
    eq([size > 9 << 20, ids(B.sessionJobsIn(t.file))], [true, ['a1000001', 'a1000002']],
      'read whole: a prompt scheduled more than 8 MB before the transcript\'s end is taken up, and so is one in the middle of records longer than a piece');
  }

  // 2. Only the branch the program goes on with.
  {
    const a = transcript();
    const first = a.ask('Start.');
    a.cron('b1000001');
    const oldEnd = a.say('Scheduled.');
    a.leaf(oldEnd);
    a.from(first).say('Another way.');
    a.ask('Go on there.');
    a.close();
    eq(ids(B.sessionJobsIn(a.file)), ['b1000001'], 'a branch written after the one the last last-prompt record names, which no record follows: the named one counts');
    const b = transcript();
    const bFirst = b.ask('Start.');
    b.cron('b1000002');
    b.say('Scheduled.');
    const newEnd = b.from(bFirst).say('Another way.');
    b.leaf(newEnd);
    b.close();
    eq(ids(B.sessionJobsIn(b.file)), [], 'a last-prompt record naming the newer branch: the prompt on the older one is not taken up');
    const c = transcript();
    const cFirst = c.ask('Start.');
    const before = c.say('About to schedule.');
    c.leaf(before);
    c.cron('b1000003');
    c.say('Scheduled.');
    c.close();
    eq(ids(B.sessionJobsIn(c.file)), ['b1000003'], 'a last-prompt record naming a record that others follow: the last record no record follows counts, its branch having the prompt');
    const d = transcript();
    const dFirst = d.ask('Start.');
    const dBefore = d.say('About to schedule.');
    d.leaf(dBefore);
    d.cron('b1000004');
    d.say('Scheduled.');
    d.from(dFirst).say('Another way, written last.');
    d.close();
    eq(ids(B.sessionJobsIn(d.file)), [], 'the same with a branch written after it: the last record no record follows is on that branch, without the prompt');
    eq([ids(B.sessionJobsIn(c.file, { at: before })), ids(B.sessionJobsIn(c.file, { at: c.parent }))], [[], ['b1000003']],
      'a program started at a record (--resume-session-at) goes on from there: before the CronCreate nothing, after it the prompt');
    void cFirst;
  }

  // 3. Compactions.
  {
    const a = transcript();
    a.ask('Start.');
    a.cron('c1000001');
    a.compact();
    a.say('Compacted.');
    a.close();
    eq(ids(B.sessionJobsIn(a.file)), [], 'a compaction with nothing carried over: the prompt scheduled before it is not taken up');
    const n = transcript();
    n.ask('Start.');
    n.cron('c1000006');
    n.leaf(n.say('Scheduled.'));
    n.compact();
    n.close();
    eq(ids(B.sessionJobsIn(n.file)), [], 'the last last-prompt record naming the record a compaction came after: the program goes on after the compaction, without the prompt');
    const b = transcript();
    b.ask('Start.');
    b.cron('c1000002');
    b.cron('c1000003');
    b.compact();
    b.carry([{ id: 'c1000002', cron: '*/30 * * * *', prompt: 'Carried', createdAt: clock - 60000, recurring: true, maxAgeMs: 30 * DAY },
      { id: 'c1000003', cron: '*/20 * * * *', prompt: 'Carried too', createdAt: clock - 60000, recurring: true, maxAgeMs: 30 * DAY },
      { id: 'c1000004', cron: '*/20 * * * *', prompt: 'No time', recurring: true }]);
    b.del('c1000003');
    b.cron('c1000005');
    b.close();
    const got = B.sessionJobsIn(b.file);
    eq([ids(got), got.find((j) => j.id === 'c1000002').createdAt], [['c1000002', 'c1000005'], clock - 60000],
      'the carry after a compaction gives what it carried, with its time, but for one without one, and a CronDelete after it cancels one');
  }

  // 4. What schedules nothing.
  {
    const t = transcript({ typeFirst: true });
    t.ask('Start.');
    t.cron('d1000001');
    t.call('CronCreate', { cron: '*/10 * * * *', prompt: 'No account', recurring: true, durable: false }, null,
      { text: 'Scheduled recurring job d1000002 (Every 10 minutes). Session-only (not written to disk, dies when Claude exits).' });
    t.cron('d1000003', { error: true });
    t.cron('d1000004', { side: true });
    t.call('CronCreate', { cron: '*/10 * * * *', prompt: 'Durable', recurring: true, durable: true }, { id: 'd1000005', recurring: true, durable: true, nextFireAt: clock + 60000 });
    t.say('Done.');
    t.close();
    eq([ids(B.sessionJobsIn(t.file)), B.sessionJobsIn(path.join(tmp('session-crons-none'), 'missing.jsonl'))], [['d1000001'], null],
      'with records not led by parentUuid: a result with no account of the job, an error, a subagent\'s call and a durable job schedule nothing of the session; a transcript that cannot be read gives null');
  }

  // 5. Which are still due, and the list as the pending one.
  {
    const work = B.createWork({ now });
    work.scheduled([]);
    const fired = clock - 10 * 60000;
    work.resumed([
      { id: 'e1000001', cron: once(fired), prompt: 'Past by its cron', recurring: false, until: clock + 3600000, createdAt: clock - 20 * 60000 },
      { id: 'e1000002', cron: once(clock + 3600000), prompt: 'Later', recurring: false, until: 0, createdAt: clock - 60000 },
      { id: 'e1000003', cron: '*/30 * * * *', prompt: 'Short-lived', recurring: true, until: clock + 60000, createdAt: clock - 2 * DAY, maxAgeMs: DAY },
      { id: 'e1000004', cron: '*/30 * * * *', prompt: 'No age given', recurring: true, until: clock + 60000, createdAt: clock - 31 * DAY, maxAgeMs: 0 },
      { id: 'e1000005', cron: '*/30 * * * *', prompt: 'Young', recurring: true, until: clock + 60000, createdAt: clock - 2 * DAY },
    ]);
    const items = work.pending().map((i) => [i.id, i.kind, i.until, i.armed]);
    eq(items, [['e1000005', 'loop', clock + 60000, true], ['e1000002', 'timer', B.nextCron(once(clock + 3600000), clock - 60000), true]],
      'a one-shot prompt whose cron time after it was scheduled has passed is gone though its result named a later time, and is due at its cron time; a recurring one past maxAgeMs is gone, 30 days when it gave 0');
    work.call('w1', 'ScheduleWakeup', { delaySeconds: 600, prompt: 'Look again' });
    work.result('w1', { meta: { scheduledFor: clock + 600000 } });
    work.resumed([{ id: 'e1000006', cron: '*/15 * * * *', prompt: 'New', recurring: true, until: clock + 120000, createdAt: clock - 60000 }]);
    eq(work.pending().map((i) => [i.id || i.kind, i.kind]).sort(), [['e1000006', 'loop'], ['wakeUp', 'wakeUp']],
      'the list is the session\'s prompts from then on: one pending before that it does not have is gone, a wake-up is left as it is');
    work.resumed(null);
    eq(work.pending().map((i) => i.id || i.kind).sort(), ['e1000006', 'wakeUp'], 'no transcript read changes nothing');
  }

  // 6. Between one program and the next.
  {
    clock = Date.now();
    const cwd = fs.realpathSync(tmp('session-crons-cwd'));
    const t = transcript();
    t.ask('Schedule two.');
    t.cron('f1000001', { prompt: 'Every half hour' });
    t.cron('f1000002', { recurring: false, cron: once(clock + 20 * 60000), prompt: 'In twenty minutes' });
    t.say('Scheduled.');
    t.leaf(t.parent);
    const m = M.createMapper({ now, transcript: () => t.file });
    m.programStarted(SID, cwd);
    const items = () => m.pendingNow().items.map((i) => [i.id || i.kind, i.armed]).sort();
    eq(items(), [['f1000001', true], ['f1000002', true]], 'a program that starts takes up the prompts its session scheduled');
    m.feed({ type: 'system', subtype: 'init', session_id: SID, cwd, model: MODEL, tools: [] });
    m.feed({ type: 'assistant', message: { id: 'live1', content: [{ type: 'tool_use', id: 'tu-live-w', name: 'ScheduleWakeup', input: { delaySeconds: 900, prompt: 'Wake' } }] }, session_id: SID });
    m.feed({ type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: 'tu-live-w', content: 'Next wakeup scheduled.' }] }, session_id: SID, tool_use_result: { scheduledFor: clock + 900000 } });
    const gone = m.processEnded().filter((e) => e.type === 'pending').pop();
    eq(gone && gone.items.map((i) => [i.id || i.kind, i.armed]).sort(), [['f1000001', false], ['f1000002', false]],
      'once the program exits, the prompts its session scheduled stay pending, not to be delivered, and its wake-up goes');
    clock += 21 * 60000;
    eq(items(), [['f1000001', false]], 'a one-shot prompt whose time comes while no program runs goes at that time, as the next program leaves it out');
    clock -= 21 * 60000;
    t.close();
    const more = fs.openSync(t.file, 'a');
    const add = (o) => fs.writeSync(more, `${JSON.stringify(o)}\n`);
    let parent = JSON.parse(fs.readFileSync(t.file, 'utf8').trim().split('\n').filter((l) => l.startsWith('{"parentUuid"')).pop()).uuid;
    const next = (r) => { const uuid = crypto.randomUUID(); add({ parentUuid: parent, isSidechain: false, ...r, uuid, timestamp: new Date(clock).toISOString(), sessionId: SID }); parent = uuid; };
    next({ type: 'assistant', message: { model: MODEL, id: 'msg_x', role: 'assistant', content: [{ type: 'tool_use', id: 'tu-x', name: 'CronDelete', input: { id: 'f1000001' } }] } });
    next({ type: 'user', message: { role: 'user', content: [{ tool_use_id: 'tu-x', type: 'tool_result', content: 'Cancelled job f1000001.' }] }, toolUseResult: { id: 'f1000001' } });
    next({ type: 'assistant', message: { model: MODEL, id: 'msg_y', role: 'assistant', content: [{ type: 'tool_use', id: 'tu-y', name: 'CronCreate', input: { cron: '*/5 * * * *', prompt: 'Every five minutes', recurring: true, durable: false } }] } });
    next({ type: 'user', message: { role: 'user', content: [{ tool_use_id: 'tu-y', type: 'tool_result', content: 'Scheduled recurring job f1000003 (Every 5 minutes).' }] },
      toolUseResult: { id: 'f1000003', recurring: true, durable: false, nextFireAt: clock + 300000, maxAgeMs: 30 * DAY } });
    fs.closeSync(more);
    m.programStarted(SID, cwd);
    eq(items(), [['f1000002', true], ['f1000003', true]], 'the next program\'s start reads the transcript again: what another process cancelled is gone and what it scheduled is there, all to be delivered');
  }

  // 7. A conversation opened while no program runs it.
  {
    const C = require(path.join(root, 'src', 'engines', 'claude', 'conversation.js'));
    const S = require(path.join(root, 'src', 'engines', 'claude', 'sessions.js'));
    const until = async (f, ms = 3000) => { const end = Date.now() + ms; for (;;) { const v = f(); if (v) return v; if (Date.now() > end) return null; await wait(20); } };
    clock = Date.now();
    const config = tmp('session-crons-open-config');
    const cwd = fs.realpathSync(tmp('session-crons-open-cwd'));
    const env = { ...process.env, CLAUDE_CONFIG_DIR: config };
    for (const k of ['CLAUDECODE', 'CLAUDE_CODE_SESSION_ID', 'CLAUDE_CODE_ENTRYPOINT']) delete env[k];
    const t = transcript();
    t.ask('Every half hour, please.');
    t.cron('g1000001', { prompt: 'Look at the queue' });
    t.pad(9 << 20);
    t.say('Scheduled.');
    t.close();
    const dir = path.join(S.projectsDir(env), S.projectName(cwd));
    fs.mkdirSync(dir, { recursive: true });
    fs.copyFileSync(t.file, path.join(dir, `${SID}.jsonl`));
    const prog = programs();
    const events = [];
    const conv = C.createConversation({
      ctx: { env, log: () => {}, channels: () => [{ name: 'Claude Code', program: '/fake/claude', args: [], env: {} }], claudeSettings: () => ({}) },
      cwd, sessionId: SID, unsent: true, spawn: prog.spawn, program: async () => '/fake/claude', elsewhere: () => null, exitWaitMs: 200,
    });
    conv.on((ev) => events.push(ev));
    const lastPending = () => { const p = events.filter((e) => e.type === 'pending').pop(); return p ? p.items.map((i) => [i.id, i.armed]) : null; };
    await conv.history();
    const opened = await until(() => { const l = lastPending(); return l && l.length ? l : null; });
    eq([opened, prog.kids.length], [[['g1000001', false]], 0],
      'opened with no program running, the conversation has the prompt its transcript has, more than 8 MB before its end, pending and not to be delivered, and starts no program for it');
    const sent = conv.send('Hello again.');
    const k = await until(() => prog.kids[0] && prog.kids[0].input.some((m) => m.type === 'user') && prog.kids[0]);
    const armed = await until(() => { const l = lastPending(); return l && l.length && l[0][1] === true ? l : null; });
    eq(armed, [['g1000001', true]], 'once a program starts, which takes it up, it is to be delivered');
    if (k) {
      const m = k.input.filter((x) => x.type === 'user').pop();
      k.say({ type: 'system', subtype: 'init', model: MODEL, permissionMode: 'default', tools: [], cwd, session_id: SID });
      k.say({ type: 'user', message: m.message, parent_tool_use_id: null, session_id: SID, uuid: m.uuid, isReplay: true });
      k.say({ type: 'assistant', message: { model: MODEL, id: 'msg_hello', role: 'assistant', content: [{ type: 'text', text: 'Hello.' }] }, parent_tool_use_id: null, session_id: SID, uuid: crypto.randomUUID() });
      k.say({ type: 'result', subtype: 'success', is_error: false, stop_reason: 'end_turn', num_turns: 1, total_cost_usd: 0, usage: {}, session_id: SID });
      await Promise.race([sent.catch(() => {}), wait(2000)]);
    }
    conv.dispose();
    await wait(50);
  }

  // 8. What the window counts as watching for the conversation.
  {
    const { createSessionManager } = require(path.join(root, 'chat', 'src', 'host', 'session-manager.js'));
    const convs = [];
    const manager = createSessionManager({
      info: async (id) => ({ id, cwd: '/w', status: 'idle', engine: 'claude' }),
      makeConversation: async () => {
        const listeners = new Set();
        const c = { engine: 'claude', on(fn) { listeners.add(fn); return { dispose: () => listeners.delete(fn) }; }, fire(ev) { for (const fn of [...listeners]) fn(ev); }, dispose() {} };
        convs.push(c);
        return c;
      },
      isLooking: () => false,
      goesOn: () => true,
      now,
    });
    await manager.open(SID);
    const item = (o) => ({ kind: 'loop', until: clock + 60000, label: 'Look at the queue', id: 'h1000001', prompt: 'Look at the queue', cron: '*/30 * * * *', recurring: true, firedAt: 0, ...o });
    const waits = (items) => { convs[0].fire({ type: 'pending', items }); return manager.snapshot(SID).waits || 0; };
    eq([waits([item({ durable: false, armed: false })]), waits([item({ durable: false, armed: true })]), waits([item({ durable: true, armed: false })])], [0, 1, 1],
      'a prompt of the session that waits for the next program is not counted as watching for the conversation; one to be delivered is, and so is a durable one');
  }
};
