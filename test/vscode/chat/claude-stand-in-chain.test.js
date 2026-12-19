// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* Checks the transcript the stand-in claude program of the chat window test (helper/claude-stand-in.js) writes when
   several of its processes go on with one conversation one after the other and another process adds a turn between
   them, as window step claude-stale-send (lib/claude-stale-send.js) has them do: with CLAUDE_STAND_IN_CHAIN=1 each
   process goes on from the transcript's last record and gives its records uuids of their own, as Claude Code's programs
   do, so that the engine's replay (src/engines/claude/history.js) has every turn; and that a process going on with a
   copy of a conversation the engine wrote (src/engines/claude/fork.js) goes on from the copy's last record that has a
   uuid, an attachment that begins with its type, as Claude Code 2.1.352 does, so that the engine's read of the copy's
   prompts (src/engines/claude/background.js sessionJobsIn()) has the copy's carry on its branch. Ids and words are made
   up. */
const test = require('node:test');
const assert = require('node:assert');
const cp = require('child_process');
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..', '..');
const STAND_IN = path.join(__dirname, 'helper', 'claude-stand-in.js');
const { transcriptOf } = require(STAND_IN);
const { historyOf } = require(path.join(ROOT, 'src', 'engines', 'claude', 'history.js'));
const { writeCopy } = require(path.join(ROOT, 'src', 'engines', 'claude', 'fork.js'));
const { sessionJobsIn } = require(path.join(ROOT, 'src', 'engines', 'claude', 'background.js'));
const SESSION = '0c5a1e00-0000-4000-8000-00000000ca1e';
/* The prompt of its session that the conversations copied below scheduled. */
const JOB = 'c0b1e001';

const tmp = (name) => fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), `claude-stand-in-${name}-`)));

/* A process of the stand-in going on with `session` (SESSION unless given) in `cwd`, sent `text`: resolves once it has
   sent that turn's result and exited, its input closed after the result. */
function oneTurn(cwd, env, text, session = SESSION) {
  return new Promise((resolve, reject) => {
    const c = cp.spawn(process.execPath, [STAND_IN, '--output-format', 'stream-json', '--verbose', '--input-format', 'stream-json', '--resume', session],
      { cwd, env, stdio: ['pipe', 'pipe', 'ignore'] });
    const timer = setTimeout(() => { c.kill(); reject(new Error(`no result in 20 s for: ${text}`)); }, 20000);
    let buf = '';
    c.stdout.setEncoding('utf8');
    c.stdout.on('data', (d) => {
      buf += d;
      let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, i);
        buf = buf.slice(i + 1);
        let m = null;
        try { m = JSON.parse(line); } catch (_) { m = null; }
        if (m && m.type === 'result') c.stdin.end();
      }
    });
    c.on('exit', () => { clearTimeout(timer); resolve(); });
    c.stdin.write(`${JSON.stringify({ type: 'user', message: { role: 'user', content: [{ type: 'text', text }] }, parent_tool_use_id: null, session_id: session })}\n`);
  });
}

/* `records` appended to the transcript `file` of `session` in `cwd`, each after the one before it, the first after the
   transcript's last record that has a uuid, as another process writes them; resolves to the uuid of the last. */
function appendRecords(file, cwd, session, records) {
  const rows = fs.readFileSync(file, 'utf8').trim().split('\n').map((l) => JSON.parse(l)).filter((r) => r.uuid);
  let parent = rows.length ? rows[rows.length - 1].uuid : null;
  for (const r of records) {
    const uuid = crypto.randomUUID();
    fs.appendFileSync(file, `${JSON.stringify({ parentUuid: parent, isSidechain: false, userType: 'external', cwd, sessionId: session, version: '2.1.351', ...r, uuid, timestamp: new Date().toISOString() })}\n`);
    parent = uuid;
  }
  return parent;
}
/* An answer of another process's model, `content` its blocks. */
const otherAnswer = (content, stop) => ({ type: 'assistant', message: { model: 'claude-other-1', id: `msg_other_${crypto.randomUUID()}`, type: 'message', role: 'assistant', content,
  stop_reason: stop, stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 } } });

/* Another process's turn appended to the transcript after its last record, as the window step writes one. */
function appendOther(file, cwd, user, reply) {
  appendRecords(file, cwd, SESSION, [{ type: 'user', message: { role: 'user', content: user } }, otherAnswer([{ type: 'text', text: reply }], 'end_turn'),
    { type: 'system', subtype: 'turn_duration', durationMs: 1000 }]);
}

/* Three processes one after the other, another process's turn after each of the first two; the transcript's records. */
async function play(name, extra) {
  const cwd = tmp(`${name}-cwd`);
  const env = { ...process.env, CLAUDE_CONFIG_DIR: tmp(`${name}-config`), CLAUDE_STAND_IN_TRANSCRIPT: '1', ...extra };
  for (const k of ['CLAUDECODE', 'CLAUDE_CODE_SESSION_ID', 'CLAUDE_CODE_ENTRYPOINT', 'CLAUDE_STAND_IN_CHAIN', 'CLAUDE_STAND_IN_LOG']) if (!(k in extra)) delete env[k];
  const file = transcriptOf(SESSION, cwd, env);
  await oneTurn(cwd, env, 'Say the single word stalefirst');
  appendOther(file, cwd, 'From another process: one.', 'Answered there: one.');
  await oneTurn(cwd, env, 'Say the single word stalesecond');
  appendOther(file, cwd, 'From the panel: two.', 'Answered there: two.');
  await oneTurn(cwd, env, 'Say the single word stalethird');
  return { file, recs: fs.readFileSync(file, 'utf8').trim().split('\n').map((l) => JSON.parse(l)) };
}

test('with CLAUDE_STAND_IN_CHAIN=1, each process goes on from the last record with uuids of its own, and the replay has every turn', async () => {
  const { file, recs } = await play('chain', { CLAUDE_STAND_IN_CHAIN: '1' });
  const uuids = recs.map((r) => r.uuid);
  assert.strictEqual(new Set(uuids).size, uuids.length, 'no two records have the same uuid');
  assert.deepStrictEqual(recs.map((r, i) => (i === 0 ? r.parentUuid : r.parentUuid === recs[i - 1].uuid)), [null, ...recs.slice(1).map(() => true)],
    'one chain: each record follows the one before it in the file, a new process\'s first one too');
  const events = await historyOf(file);
  assert.deepStrictEqual(events.filter((e) => e.type === 'userMessage').map((e) => e.text),
    ['Say the single word stalefirst', 'From another process: one.', 'Say the single word stalesecond', 'From the panel: two.', 'Say the single word stalethird'],
    'the replay has every message');
  const said = events.filter((e) => e.type === 'text').map((e) => e.delta);
  assert.deepStrictEqual(['stalefirst', 'Answered there: one.', 'stalesecond', 'Answered there: two.', 'stalethird'].filter((w) => !said.includes(w)), [],
    'and every reply');
});

test('without it, each process begins a chain of its own, numbered from its start, as the other window steps have it', async () => {
  const { recs } = await play('plain', {});
  const own = recs.filter((r) => r.type === 'user' ? /^Say the single word/.test(r.message.content[0].text) : r.message && r.message.model !== 'claude-other-1');
  assert.ok(own.length >= 6 && own.every((r) => /^00000000-0000-4000-9000-\d{12}$/.test(r.uuid)), 'the stand-in\'s own records have numbered uuids');
  assert.deepStrictEqual(recs.filter((r) => r.parentUuid === null).map((r) => r.message.content[0].text),
    ['Say the single word stalefirst', 'Say the single word stalesecond', 'Say the single word stalethird'], 'each process\'s first record begins a chain');
});

/* The records of transcript `file`, and its lines as written. */
const recordsOf = (file) => { const lines = fs.readFileSync(file, 'utf8').trim().split('\n'); return { lines, recs: lines.map((l) => JSON.parse(l)) }; };

/* A conversation of `session` in `cwd`: a turn of the stand-in, then another process's turn that schedules JOB, a prompt of
   its session, with `extra` records before its last answer, and a summary of the turn when `summary` is given. Then the
   engine's copy of the whole conversation (writeCopy()), as Fork conversation writes it, which ends with a
   session_cron_carry attachment saying that JOB ended, and a process of the stand-in sent a message in the copy.
   Resolves to { source, copy, before, after }: the transcripts, the copy's records as the engine wrote them, and those
   the stand-in added to it. */
async function goOnInCopy(cwd, env, session, { extra = [], summary = '' } = {}) {
  const source = transcriptOf(session, cwd, env);
  await oneTurn(cwd, env, 'Say the single word copysource', session);
  const last = appendRecords(source, cwd, session, [
    { type: 'user', message: { role: 'user', content: 'Check the queue every twenty minutes.' } },
    otherAnswer([{ type: 'tool_use', id: 'toolu_copy_cron', name: 'CronCreate', input: { cron: '*/20 * * * *', prompt: 'Look at the queue', recurring: true, durable: false } }], 'tool_use'),
    { type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'toolu_copy_cron', content: `Scheduled recurring job ${JOB} (Every 20 minutes).` }] },
      toolUseResult: { id: JOB, humanSchedule: 'Every 20 minutes', recurring: true, durable: false, nextFireAt: Date.now() + 1200000 } },
    ...extra,
    otherAnswer([{ type: 'text', text: 'The queue check is scheduled.' }], 'end_turn'),
  ]);
  if (summary) fs.appendFileSync(source, `${JSON.stringify({ type: 'summary', leafUuid: last, summary })}\n`);
  const copy = await writeCopy({ file: source, configDir: env.CLAUDE_CONFIG_DIR, sourceId: session });
  const before = recordsOf(copy.file);
  await oneTurn(cwd, env, 'Say the single word copied', copy.id);
  const { lines, recs } = recordsOf(copy.file);
  assert.deepStrictEqual(lines.slice(0, before.lines.length), before.lines, 'the stand-in only adds records to the copy');
  return { source, copy, before, after: recs.slice(before.lines.length) };
}

test('with CLAUDE_STAND_IN_CHAIN=1, a process going on with a copy the engine wrote follows its last record that has a uuid, an attachment that begins with its type', async () => {
  const cwd = tmp('copy-cwd');
  const env = { ...process.env, CLAUDE_CONFIG_DIR: tmp('copy-config'), CLAUDE_STAND_IN_TRANSCRIPT: '1', CLAUDE_STAND_IN_CHAIN: '1' };
  for (const k of ['CLAUDECODE', 'CLAUDE_CODE_SESSION_ID', 'CLAUDE_CODE_ENTRYPOINT', 'CLAUDE_STAND_IN_LOG']) delete env[k];
  const ids = (list) => (list || []).map((j) => j.id);
  const plan = { type: 'attachment', attachment: { type: 'plan_mode', reminderType: 'full', isSubAgent: false,
    planFilePath: path.join(env.CLAUDE_CONFIG_DIR, 'plans', 'made-up-plan-name.md'), planExists: true } };
  const cases = [
    { session: '0c5a1e00-0000-4000-8000-0000000c0b1e', ends: ['session_cron_carry'], what: 'a copy that ends with its carry, then its title' },
    { session: '0c5a1e00-0000-4000-8000-0000000c0b2e', extra: [plan], summary: 'Scheduling a queue check', ends: ['session_cron_carry', 'plan_mode'],
      what: 'a copy that ends with its carry and the plan-mode attachment after it, then a summary and its title' },
  ];
  for (const c of cases) {
    const { source, copy, before, after } = await goOnInCopy(cwd, env, c.session, c);
    assert.deepStrictEqual(ids(sessionJobsIn(source)), [JOB], `${c.what}: the conversation copied has its prompt`);
    /* The copy's last records that have a uuid, as long as they are attachments, and their lines. */
    const tail = [];
    for (let i = before.recs.length - 1; i >= 0; i--) {
      const r = before.recs[i];
      if (!r.uuid) continue;
      if (r.type !== 'attachment') break;
      tail.unshift({ r, line: before.lines[i] });
    }
    assert.deepStrictEqual(tail.map(({ r, line }) => [r.attachment.type, line.startsWith('{"type":"attachment"')]), c.ends.map((t) => [t, true]),
      `${c.what}: as the engine writes it, its last records that have a uuid are these attachments, which begin with their type`);
    const end = tail[tail.length - 1].r;
    const first = after.find((r) => r.uuid);
    assert.ok(first, `${c.what}: the stand-in added records to the copy`);
    assert.strictEqual(first.parentUuid, end.uuid, `${c.what}: the stand-in's first record follows the copy's ${c.ends[c.ends.length - 1]} attachment, as Claude Code 2.1.352 goes on from it`);
    assert.deepStrictEqual(ids(sessionJobsIn(copy.file)), [], `${c.what}: so the engine's read of the copy after it has the carry on its branch, and the prompt the carry ended is not taken up`);
  }
});
