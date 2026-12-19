// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The prompts of its session that a Claude Code conversation has pending after a rewind, until the next program
 * starts: the ones that program takes up, as Claude Code 2.1.352 takes them up.
 *   - A rewind of the conversation alone (conversation.js rewindTo) goes on from the record before the message at the
 *     next start (--resume-session-at). What is pending until then is read from that record: as the rewind lands, once
 *     a program it stopped has exited, and when a page opens the conversation again. A read under way as the rewind
 *     lands gives way to one from that record.
 *   - A rewind that goes on in a copy of the conversation (fork.js writeCopy with takesPlace, written as Claude Code's
 *     panel writes it) ends the copy with a session_cron_carry whose `ended` names the prompts deleted after the
 *     message. The other prompts scheduled before the message are taken up; the ended ones are not, wherever on the
 *     branch they were scheduled (background.js sessionJobsIn()). The panel writes that carry with its tasks before its
 *     parent.
 * The transcripts are made up, shaped as Claude Code 2.1.352 writes them, with made-up ids and words; the programs are
 * stand-ins in this process.
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { EventEmitter } = require('events');
const { PassThrough } = require('stream');

const SID = '5b4c3d2e-1f0a-4b9c-8d7e-6f5a4b3c2d1e';
const SID2 = '4c3d2e1f-0a9b-4c8d-9e6f-5a4b3c2d1e0f';
const MODEL = 'claude-fake-1';
const DAY = 86400000;

/* Stand-in programs: each spawn() a new one, kept with the arguments it was given, which answers the control requests
   the conversation sends and exits once its input ends. */
function programs() {
  const kids = [];
  const spawn = (command, args) => {
    const c = new EventEmitter();
    c.pid = 77000 + kids.length; c.stdin = new PassThrough(); c.stdout = new PassThrough(); c.stderr = new PassThrough(); c.input = []; c.gone = false;
    c.args = Array.isArray(args) ? args.slice() : [];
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
  const F = require(path.join(root, 'src', 'engines', 'claude', 'fork.js'));
  const C = require(path.join(root, 'src', 'engines', 'claude', 'conversation.js'));
  const S = require(path.join(root, 'src', 'engines', 'claude', 'sessions.js'));
  const clock = Date.now();
  /* A cron expression for the minute `ms` falls in, in local time, on that day only. */
  const once = (ms) => { const d = new Date(ms); return `${d.getMinutes()} ${d.getHours()} ${d.getDate()} ${d.getMonth() + 1} *`; };
  const ids = (list) => (Array.isArray(list) ? list.map((j) => j.id).sort() : list);

  /* A transcript written record by record, each after the one before it unless told otherwise, as `sid` in `dir`. */
  let files = 0;
  const transcript = ({ sid = SID, dir = '' } = {}) => {
    const file = path.join(dir || tmp(`cron-rewind-${++files}`), `${sid}.jsonl`);
    const fd = fs.openSync(file, 'w');
    let parent = null;
    let at = clock - 3600000;
    let n = 0;
    const line = (o) => fs.writeSync(fd, `${JSON.stringify(o)}\n`);
    const rec = (r) => {
      const uuid = crypto.randomUUID();
      at += 1000;
      line({ parentUuid: parent, isSidechain: false, ...r, uuid, timestamp: new Date(at).toISOString(), sessionId: sid, version: '2.1.352' });
      parent = uuid;
      return uuid;
    };
    const t = {
      file,
      get parent() { return parent; },
      from(uuid) { parent = uuid; return t; },
      say(text) { return rec({ type: 'assistant', message: { model: MODEL, id: `msg_${++n}`, type: 'message', role: 'assistant', content: [{ type: 'text', text }] } }); },
      ask(text) { return rec({ type: 'user', message: { role: 'user', content: text } }); },
      call(name, input, account, text) {
        const tu = `toolu_made_up_${++n}`;
        rec({ type: 'assistant', message: { model: MODEL, id: `msg_${n}`, type: 'message', role: 'assistant', content: [{ type: 'tool_use', id: tu, name, input }] } });
        return rec({ type: 'user', message: { role: 'user', content: [{ tool_use_id: tu, type: 'tool_result', content: text }] }, toolUseResult: account });
      },
      cron(id, { cron = '*/30 * * * *', prompt = `Prompt ${id}`, recurring = true } = {}) {
        return t.call('CronCreate', { cron, prompt, recurring, durable: false },
          { id, humanSchedule: cron, recurring, durable: false, nextFireAt: clock + 600000, ...(recurring ? { maxAgeMs: 30 * DAY } : {}) },
          `Scheduled ${recurring ? 'recurring job' : 'one-shot task'} ${id} (${cron}). Session-only (not written to disk, dies when Claude exits).`);
      },
      del(id) { return t.call('CronDelete', { id }, { id }, `Cancelled job ${id}.`); },
      /* A session_cron_carry; `late` writes it as Claude Code's panel ends a copy with one: its tasks before its
         parent. */
      carry(attachment, { late = false } = {}) {
        if (!late) return rec({ type: 'attachment', attachment: { type: 'session_cron_carry', ...attachment } });
        const uuid = crypto.randomUUID();
        at += 1000;
        line({ type: 'attachment', attachment: { type: 'session_cron_carry', ...attachment }, uuid, parentUuid: parent, timestamp: new Date(at).toISOString(), sessionId: sid, isSidechain: false });
        parent = uuid;
        return uuid;
      },
      leaf(uuid) { line({ type: 'last-prompt', lastPrompt: 'A made-up prompt', leafUuid: uuid, sessionId: sid }); },
      close() { fs.closeSync(fd); return file; },
    };
    return t;
  };

  // 1. The carry a copy ends with.
  {
    const t = transcript();
    t.ask('Schedule two.');
    t.cron('a2000001', { recurring: false, cron: once(clock + 3600000), prompt: 'Once' });
    t.cron('a2000002', { prompt: 'Every half hour' });
    t.say('Scheduled.');
    t.carry({ tasks: [], ended: ['a2000002'] });
    t.close();
    eq(ids(B.sessionJobsIn(t.file)), ['a2000001'],
      'a carry with no tasks that names one prompt as ended: that one is not taken up, and the other prompt scheduled before the carry is');
  }
  {
    const t = transcript();
    t.ask('Start.');
    t.cron('a2000003');
    t.carry({ tasks: [], ended: ['a2000004'] });
    t.ask('One more.');
    t.cron('a2000004');
    t.say('Done.');
    t.close();
    eq(ids(B.sessionJobsIn(t.file)), ['a2000003'], 'a prompt that a carry names as ended is not taken up though it was scheduled after the carry');
  }
  {
    const t = transcript();
    t.ask('Start.');
    t.cron('a2000005');
    t.cron('a2000006');
    t.say('Done.');
    const tasks = [1, 2, 3].map((k) => ({ id: `a200001${k}`, cron: once(clock + 3600000 + k * 60000), prompt: `Carried ${k} ${'x'.repeat(300)}`, createdAt: clock - 60000, recurring: false }));
    t.carry({ tasks, ended: ['a2000006', 'a2000013'] }, { late: true });
    t.close();
    const last = fs.readFileSync(t.file, 'utf8').trim().split('\n').pop();
    eq([last.indexOf('"parentUuid":') > 512, ids(B.sessionJobsIn(t.file))], [true, ['a2000005', 'a2000011', 'a2000012']],
      'a carry written with its tasks before its parent, the parent past its first 512 bytes: its tasks are taken up, and what it names as ended is not, one it carries among them');
  }
  {
    const t = transcript();
    t.ask('Start.');
    t.cron('a2000021');
    const kept = t.say('Scheduled.');
    t.ask('Then this.');
    t.carry({ tasks: [], ended: ['a2000021'] });
    t.close();
    eq([ids(B.sessionJobsIn(t.file, { at: kept })), ids(B.sessionJobsIn(t.file))], [['a2000021'], []],
      'a carry off the branch the program goes on with ends nothing: from the record before it the prompt is taken up, on the branch with the carry it is not');
  }

  // 2. The copy a rewind goes on in, as the engine writes it, and a fork from the same message.
  {
    const config = tmp('cron-rewind-copy-config');
    const dir = path.join(config, 'projects', 'made-up-project');
    fs.mkdirSync(dir, { recursive: true });
    const t = transcript({ dir });
    t.ask('Schedule two.');
    t.cron('b2000001', { recurring: false, cron: once(clock + 3600000), prompt: 'Once' });
    t.cron('b2000002', { prompt: 'Every half hour' });
    const ready = t.say('Ready.');
    const second = t.ask('Two more, and drop the half-hourly one.');
    t.cron('b2000003', { recurring: false, cron: once(clock + 7200000), prompt: 'Once more' });
    t.cron('b2000004', { cron: '*/45 * * * *', prompt: 'Every 45 minutes' });
    t.del('b2000002');
    t.leaf(t.say('Done.'));
    t.close();
    const copy = await F.writeCopy({ file: t.file, configDir: config, sourceId: SID, before: second, takesPlace: true, title: 'A made-up title' });
    const fork = await F.writeCopy({ file: t.file, configDir: config, sourceId: SID, before: second, title: 'A made-up title' });
    eq([ids(B.sessionJobsIn(copy.file)), ids(B.sessionJobsIn(fork.file)), ids(B.sessionJobsIn(t.file, { at: ready }))], [['b2000001'], [], ['b2000001', 'b2000002']],
      'the copy a rewind to before the second message goes on in takes up the prompt scheduled before it and not the one deleted after it, a fork from there none, and the original from the record before the message both');
  }

  // 3. A rewind of the conversation alone.
  const until = async (f, want, ms = 3000) => {
    const end = Date.now() + ms;
    for (;;) { const v = f(); if (JSON.stringify(v) === JSON.stringify(want) || Date.now() > end) return v; await wait(20); }
  };
  const config = tmp('cron-rewind-config');
  const cwd = fs.realpathSync(tmp('cron-rewind-cwd'));
  const env = { ...process.env, CLAUDE_CONFIG_DIR: config };
  for (const k of ['CLAUDECODE', 'CLAUDE_CODE_SESSION_ID', 'CLAUDE_CODE_ENTRYPOINT']) delete env[k];
  const dir = path.join(S.projectsDir(env), S.projectName(cwd));
  fs.mkdirSync(dir, { recursive: true });
  const open = (sid, o = {}) => {
    const prog = programs();
    const events = [];
    const conv = C.createConversation({
      ctx: { env, log: () => {}, channels: () => [{ name: 'Claude Code', program: '/fake/claude', args: [], env: {} }], claudeSettings: () => ({}) },
      cwd, sessionId: sid, spawn: prog.spawn, program: async () => '/fake/claude', elsewhere: () => null, exitWaitMs: 200, ...o,
    });
    conv.on((ev) => events.push(ev));
    const pending = () => { const p = events.filter((e) => e.type === 'pending').pop(); return p ? p.items.map((i) => [i.id, i.armed]).sort() : null; };
    return { conv, prog, events, pending };
  };
  {
    const t = transcript({ dir });
    t.ask('Schedule two.');
    t.cron('c2000001', { prompt: 'Every half hour' });
    t.cron('c2000002', { recurring: false, cron: once(clock + 3600000), prompt: 'Once' });
    const ready = t.say('Ready.');
    const second = t.ask('One more, and drop the half-hourly one.');
    t.cron('c2000003', { cron: '*/45 * * * *', prompt: 'Every 45 minutes' });
    t.del('c2000001');
    t.leaf(t.say('Done.'));
    t.close();
    const now = [['c2000002', false], ['c2000003', false]];
    const back = [['c2000001', false], ['c2000002', false]];
    let kept = null;
    const a = open(SID, { rewound: () => kept, keepRewound: (r) => { kept = r; } });
    await a.conv.history();
    eq(await until(a.pending, now), now, 'opened with no program running, the conversation has the prompts of the branch it goes on with pending, not to be delivered');
    a.conv.rewindTo({ at: ready, before: second });
    eq([await until(a.pending, back), a.prog.kids.length], [back, 0],
      'rewound with no program running: the prompts pending are those the next program takes up from the record before the message, the one deleted after it back and the one scheduled after it gone, and no program starts for it');
    a.conv.dispose();
    await wait(30);
    const b = open(SID, { rewound: () => kept, keepRewound: (r) => { kept = r; } });
    await b.conv.history();
    eq(await until(b.pending, back), back, 'opened again while the rewind waits for a message, the conversation has the same prompts pending');
    b.conv.dispose();
    await wait(30);
    const c = open(SID);
    const read = c.conv.history();
    c.conv.rewindTo({ at: ready, before: second });
    await read;
    const got = await until(c.pending, back);
    await wait(200);
    eq([got, c.pending()], [back, back], 'a rewind that lands while the opening read is under way: the prompts pending are read again from the record before the message');
    c.conv.dispose();
    await wait(30);
  }
  {
    const t = transcript({ sid: SID2, dir });
    t.ask('Every half hour, please.');
    t.cron('d2000001', { prompt: 'Look at the queue' });
    const ready = t.say('Scheduled.');
    const second = t.ask('Stop that.');
    t.del('d2000001');
    t.leaf(t.say('Stopped.'));
    t.close();
    const d = open(SID2);
    await d.conv.start();
    eq(await until(d.pending, []), [], 'a program that starts on the branch where the prompt was deleted takes up none');
    let refused = '';
    try { d.conv.rewindTo({ at: ready, before: second }); } catch (e) { refused = e.message; }
    const back = [['d2000001', false]];
    eq([refused, await until(d.pending, back), d.prog.kids.length, d.prog.kids[0].gone], ['', back, 1, true],
      'rewound while that program idles: it is stopped, and once it has exited the prompt the next program takes up from the record before the message is pending, not to be delivered');
    await d.conv.start();
    const k = d.prog.kids[1];
    const i = k ? k.args.indexOf('--resume-session-at') : -1;
    eq([i >= 0 ? k.args[i + 1] : '', await until(d.pending, [['d2000001', true]])], [ready, [['d2000001', true]]],
      'the next program goes on from that record and takes the prompt up, to be delivered');
    d.conv.dispose();
    await wait(50);
  }
};
