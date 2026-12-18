// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * How the Claude engine cuts a transcript into what a conversation opens with and the pages of older turns, as Claude
 * Code's panel does (history.js historyOf). Opening: a transcript of up to WHOLE_MAX bytes whole, its compactions and
 * the turns before them too; a longer one from its last compaction, the rest of a turn compacted as it ran not taken for
 * a turn the agent began on its own, unless the conversation was rewound to before that compaction; one with no
 * compaction whole, and one longer than READ_MAX with none as its last TURNS turns. A page of
 * older turns: to the start of the turn in which EARLIER_MESSAGES user or assistant records, or EARLIER_BYTES bytes,
 * are behind, so that a tool result keeps its call and a long turn comes whole; never past the compaction before it,
 * the messages that compaction kept staying where the transcript has them; and EARLIER_MAX bytes back at most, then
 * beginning within a turn at a record after which no tool result has lost its call. Against made-up transcripts with
 * made-up ids, written a line at a time.
 */
const fs = require('fs');
const path = require('path');

const SID = '7e57ab1e-0000-4000-8000-00000000b273';
const BASE = Date.parse('2026-11-03T09:00:00.000Z');
const MB = 1 << 20;
/* The made-up transcripts are padded to about 5 MiB, more than one piece read (CHUNK). */
const FIVE = 5 * MB;
const MODEL = 'claude-fake-1';

/* A transcript at `file`, written as its records are made: each maker returns { offset, uuid } of its line. */
function transcript(file) {
  const fd = fs.openSync(file, 'w');
  let at = 0, n = 0, parent = null, clock = BASE;
  const write = (r) => {
    const line = JSON.stringify({ sessionId: SID, ...r }) + '\n';
    const offset = at;
    fs.writeSync(fd, line);
    at += Buffer.byteLength(line);
    return offset;
  };
  const rec = (r) => {
    const uuid = `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`;
    clock += 1000;
    const offset = write({ uuid, parentUuid: parent, timestamp: new Date(clock).toISOString(), ...r });
    parent = uuid;
    return { offset, uuid };
  };
  const said = (id, content, stop) => ({ type: 'assistant', message: { id, model: MODEL, role: 'assistant', type: 'message', content, stop_reason: stop, usage: { input_tokens: 10, output_tokens: 5 } } });
  const t = {
    size: () => at,
    ask: (text) => rec({ type: 'user', message: { role: 'user', content: text } }),
    /* A message sent after a rewind to just after the record `parentUuid`. */
    askAfter: (parentUuid, text) => rec({ type: 'user', parentUuid, message: { role: 'user', content: text } }),
    /* A record the replay does not parse, as the program writes many between messages. */
    attachment: () => rec({ type: 'attachment', attachment: { type: 'todo_reminder', content: [], itemCount: 0 } }),
    /* One model reply asking for the tools `ids`, one record each, as the program writes parallel calls. */
    call: (ids, msg) => ids.map((tool) => rec(said(msg, [{ type: 'tool_use', id: tool, name: 'Bash', input: { command: `echo ${tool}` } }], 'tool_use'))),
    result: (tool, bytes = 2) => rec({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: tool, content: 'r'.repeat(bytes) }] } }),
    reply: (text, msg, bytes = 0) => rec(said(msg, [{ type: 'text', text: bytes ? `${text} ${'w'.repeat(bytes)}` : text }], 'end_turn')),
    /* A turn of `rounds` tool calls and a reply of about `bytes` bytes. */
    turn(i, { rounds = 1, bytes = 0 } = {}) {
      const first = t.ask(`Question ${i}`);
      for (let k = 0; k < rounds; k++) { const tool = `toolu_${i}_${k}`; t.call([tool], `msg_${i}_${k}`); t.result(tool); }
      t.reply(`Answer ${i}`, `msg_${i}_end`, bytes);
      if (i % 10 === 0) t.cost(i / 100);
      return first;
    },
    boundary: (kept = []) => rec({ type: 'system', subtype: 'compact_boundary', content: 'Conversation compacted', level: 'info', parentUuid: null, logicalParentUuid: parent,
      compactMetadata: { trigger: 'auto', preTokens: 150000, ...(kept.length ? { preservedMessages: { uuids: kept } } : {}) } }),
    summary: (text) => rec({ type: 'user', isCompactSummary: true, message: { role: 'user', content: text } }),
    cost: (total) => write({ type: 'cost-state', totalCostUSD: total, modelUsage: { [MODEL]: { inputTokens: 100, outputTokens: 50, costUSD: total } } }),
    /* A record the replay does not read, making the transcript `size` bytes long. */
    padTo(size) {
      const bare = Buffer.byteLength(JSON.stringify({ sessionId: SID, type: 'file-history-snapshot', pad: '' })) + 1;
      write({ type: 'file-history-snapshot', pad: 'p'.repeat(size - at - bare) });
    },
    close: () => fs.closeSync(fd),
  };
  return t;
}

const users = (evs) => evs.filter((e) => e.type === 'userMessage' && e.synthetic !== true).map((e) => e.text);
const head = (evs) => (evs[0] && evs[0].type === 'earlierHistory' ? evs[0].before : null);
const questions = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => `Question ${a + i}`);
const compactions = (evs) => evs.filter((e) => e.type === 'compaction').map((e) => e.summary || '');
const texts = (evs) => evs.filter((e) => e.type === 'text').map((e) => e.delta.split(' w')[0]);
/* Whether every tool result in `evs` comes after its call. */
const callsKept = (evs) => {
  const seen = new Set();
  for (const e of evs) { if (e.type === 'toolCall') seen.add(e.id); else if (e.type === 'toolResult' && !seen.has(e.id)) return false; }
  return true;
};
const firstTurn = (evs) => evs.find((e) => e.type === 'turnStart') || null;

module.exports = async ({ eq, bad, tmp, root }) => {
  const H = require(path.join(root, 'src', 'engines', 'claude', 'history.js'));
  const dir = tmp('older-pages');
  let n = 0;
  const fresh = () => path.join(dir, `t${++n}.jsonl`);
  const section = async (name, fn) => { try { await fn(); } catch (e) { bad(`${name} threw: ${(e && e.stack) || e}`); } };

  eq([H.WHOLE_MAX, H.READ_MAX, H.EARLIER_MESSAGES, H.EARLIER_BYTES, H.EARLIER_MAX], [5 * MB, 128 * MB, 200, 4 * MB, 64 * MB],
    'whole up to 5 MiB, a compaction looked for back to 128 MiB, and pages of 200 records or 4 MiB, 64 MiB back at most, as Claude Code\'s panel reads');

  /* Three turns, a compaction, two more: padded to just under, at and just over 5 MiB. */
  const compacted = (size) => {
    const file = fresh();
    const t = transcript(file);
    for (let i = 1; i <= 3; i++) t.turn(i);
    const b = t.boundary();
    t.summary('Summary of turns 1 to 3');
    for (let i = 4; i <= 5; i++) t.turn(i);
    t.padTo(size);
    t.close();
    return { file, b };
  };
  await section('up to 5 MiB, with a compaction', async () => {
    for (const [size, said] of [[FIVE - 1024, '1 KiB under 5 MiB'], [FIVE, 'of 5 MiB exactly']]) {
      const { file } = compacted(size);
      eq(fs.statSync(file).size, size, `a transcript ${said}`);
      const evs = await H.historyOf(file);
      eq([head(evs), users(evs), compactions(evs)], [null, questions(1, 5), ['Summary of turns 1 to 3']],
        `one ${said} is given whole, the turns before its compaction too, with no earlierHistory event`);
      const at = (q) => evs.findIndex((e) => e.type === 'userMessage' && e.text === q);
      const c = evs.findIndex((e) => e.type === 'compaction');
      eq(at('Question 3') >= 0 && at('Question 3') < c && c < at('Question 4'), true,
        `in one ${said} the compaction comes between the turns before it and those after it`);
      eq([evs[c - 1] && evs[c - 1].type, evs[c + 1] && evs[c + 1].type], ['turnEnd', 'turnStart'],
        `in one ${said} the compaction is in no turn: the turn before it has ended and the next begins after it, as its line is drawn between them`);
    }
  });
  await section('over 5 MiB, with a compaction', async () => {
    const { file, b } = compacted(FIVE + 1);
    eq(fs.statSync(file).size, FIVE + 1, 'a transcript 1 byte over 5 MiB');
    const evs = await H.historyOf(file);
    eq([head(evs), users(evs), compactions(evs)], [b.offset, questions(4, 5), ['Summary of turns 1 to 3']],
      'one 1 byte over 5 MiB is given from its last compaction on, its earlierHistory event at the compact_boundary record');
    const c = evs.findIndex((e) => e.type === 'compaction');
    const q = evs.findIndex((e) => e.type === 'userMessage');
    eq(c >= 0 && c < q, true, 'the compaction, with its summary, comes before the first turn after it');
    const older = await H.historyOf(file, { before: b.offset });
    eq([head(older), users(older), compactions(older)], [null, questions(1, 3), []], 'and the page before that place is the turns before the compaction, the first of all');
  });
  await section('a compaction made as a turn ran', async () => {
    const file = fresh();
    const t = transcript(file);
    t.turn(1);
    t.ask('Question 2');
    t.call(['toolu_2_a'], 'msg_2_a');
    t.result('toolu_2_a');
    const b = t.boundary();
    t.summary('Summary as turn 2 ran');
    t.call(['toolu_2_b'], 'msg_2_b');
    t.result('toolu_2_b');
    t.reply('Answer 2', 'msg_2_end');
    t.padTo(FIVE + 4096);
    t.close();
    const evs = await H.historyOf(file);
    const turn = firstTurn(evs);
    eq([head(evs), users(evs), !!turn, turn && turn.unsolicited === true, texts(evs), callsKept(evs)], [b.offset, [], true, false, ['Answer 2'], true],
      'the rest of the turn the compaction came in is a turn of its own, not one the agent began by itself');
    const older = await H.historyOf(file, { before: b.offset });
    eq([head(older), users(older), texts(older)], [null, questions(1, 2), ['Answer 1']], 'the turn\'s start is in the page before it');
  });
  await section('over 5 MiB, with no compaction', async () => {
    const file = fresh();
    const t = transcript(file);
    for (let i = 1; i <= 6; i++) t.turn(i, { bytes: MB });
    t.close();
    const evs = await H.historyOf(file);
    eq([fs.statSync(file).size > FIVE, head(evs), users(evs)], [true, null, questions(1, 6)], 'a transcript of 6 MiB with no compaction is given whole, as Claude Code\'s panel reads it');
  });

  await section('a rewind to before the last compaction', async () => {
    /* Two turns, a third, a compaction, an unparsed record, a fourth turn; then, with `rewind`, a message sent after a
       rewind to before the third. */
    const made = (rewind) => {
      const file = fresh();
      const t = transcript(file);
      t.turn(1);
      t.ask('Question 2');
      const second = t.reply('Answer 2', 'msg_2_end');
      const third = t.turn(3);
      const b = t.boundary();
      t.summary('Summary of turns 1 to 3');
      t.attachment();
      t.turn(4);
      if (rewind) { t.askAfter(second.uuid, 'Question 5'); t.reply('Answer 5', 'msg_5_end'); }
      t.padTo(FIVE + 4096);
      t.close();
      return { file, b, third };
    };
    const plain = made(false);
    eq([head(await H.historyOf(plain.file)), users(await H.historyOf(plain.file))], [plain.b.offset, ['Question 4']],
      'a message whose parent is a record the replay does not parse opens after the compaction as before');
    const back = await H.historyOf(plain.file, { upTo: plain.third.uuid });
    eq([head(back), users(back)], [null, questions(1, 2)], 'rewound to before the compaction with no message since, it opens up to where the rewind went, not from the compaction');
    const rewound = made(true);
    const evs = await H.historyOf(rewound.file);
    eq([head(evs), users(evs), compactions(evs)], [null, ['Question 1', 'Question 2', 'Question 5'], []],
      'and with a message since, without the branch the rewind left, the compaction in it too');
  });

  await section('a page of EARLIER_MESSAGES records', async () => {
    const file = fresh();
    const t = transcript(file);
    const at = {};
    for (let i = 1; i <= 60; i++) at[i] = t.turn(i).offset;
    at[61] = t.turn(61, { rounds: 2 }).offset;
    const b = t.boundary();
    t.summary('Summary of turns 1 to 61');
    t.turn(62);
    t.padTo(FIVE + 4096);
    t.close();
    /* Back from the compaction: 6 records of turn 61, then 4 of each turn before it; the 200th is turn 12's tool result,
       and the page goes on to that turn's start. */
    const page = await H.historyOf(file, { before: b.offset });
    eq([head(page), users(page), callsKept(page)], [at[12], questions(12, 61), true],
      'the page before a place ends at the start of the turn its 200th user or assistant record is in, that record a tool result whose call comes with it');
    const next = await H.historyOf(file, { before: at[12] });
    eq([head(next), users(next)], [null, questions(1, 11)], 'the page before that holds the rest, back to the first turn');
  });
  await section('a page of EARLIER_BYTES bytes', async () => {
    const file = fresh();
    const t = transcript(file);
    const at = {};
    for (let i = 1; i <= 8; i++) at[i] = t.turn(i, { bytes: 1.2 * MB }).offset;
    const b = t.boundary();
    t.summary('Summary of turns 1 to 8');
    t.turn(9);
    t.close();
    const page = await H.historyOf(file, { before: b.offset });
    eq([head(page), users(page)], [at[5], questions(5, 8)], 'a page of turns 1.2 MiB each ends at the start of the turn in which 4 MiB are behind');
    const next = await H.historyOf(file, { before: at[5] });
    eq([at[1], head(next), users(next)], [0, null, questions(1, 4)], 'and the next one ends at the first turn, the transcript\'s first record');
  });
  await section('a turn longer than EARLIER_BYTES', async () => {
    const file = fresh();
    const t = transcript(file);
    t.turn(1);
    const long = t.turn(2, { rounds: 3, bytes: 6 * MB }).offset;
    t.turn(3);
    const b = t.boundary();
    t.summary('Summary of turns 1 to 3');
    t.turn(4);
    t.close();
    const page = await H.historyOf(file, { before: b.offset });
    eq([head(page), users(page), texts(page).length, callsKept(page)], [long, questions(2, 3), 2, true], 'a turn of 6 MiB comes whole in its page, not cut where 4 MiB are behind');
  });

  await section('a page stops at the compaction before it', async () => {
    const file = fresh();
    const t = transcript(file);
    for (let i = 1; i <= 2; i++) t.turn(i);
    t.ask('Question 3');
    const kept = t.reply('Answer 3', 'msg_3_end');
    const b0 = t.boundary([kept.uuid]);
    t.summary('Summary of turns 1 to 3');
    for (let i = 4; i <= 6; i++) t.turn(i);
    const b1 = t.boundary();
    const s1 = t.summary('Summary of turns 1 to 6');
    t.turn(7);
    t.padTo(FIVE + 4096);
    t.close();
    const evs = await H.historyOf(file);
    eq([head(evs), users(evs)], [b1.offset, ['Question 7']], 'the conversation opens after its last compaction');
    const page = await H.historyOf(file, { before: b1.offset });
    eq([head(page), users(page), compactions(page), texts(page).includes('Answer 3')], [b0.offset, questions(4, 6), ['Summary of turns 1 to 3'], false],
      'the page before it holds the turns back to the compaction before, which it begins with, short of 200 records and 4 MiB as it is');
    const first = await H.historyOf(file, { before: b0.offset });
    eq([head(first), users(first), texts(first)], [null, questions(1, 3), ['Answer 1', 'Answer 2', 'Answer 3']],
      'the reply that compaction kept is in the page before it, where the transcript has it, and in no other');
    const fromSummary = await H.historyOf(file, { before: s1.offset });
    eq([head(fromSummary), users(fromSummary)], [b0.offset, questions(4, 6)], 'a page asked for from a compaction\'s summary goes on past that compaction to the one before');
  });

  await section('a page that reaches EARLIER_MAX', async () => {
    const file = fresh();
    const t = transcript(file);
    t.turn(0);
    const q1 = t.ask('Question 1').offset;
    /* Forty rounds of two calls in one reply, each result 0.9 MiB: 72 MiB in one turn. */
    for (let k = 0; k < 40; k++) {
      const a = `toolu_1_${k}_a`, z = `toolu_1_${k}_b`;
      t.call([a, z], `msg_1_${k}`);
      t.result(a, 0.9 * MB);
      t.result(z, 0.9 * MB);
    }
    t.reply('Answer 1', 'msg_1_end');
    t.close();
    const size = fs.statSync(file).size;
    const page = await H.historyOf(file, { before: size });
    const at = head(page);
    const turn = firstTurn(page);
    eq([Number.isInteger(at), at !== null && size - at <= H.EARLIER_MAX, at !== null && size - at > H.EARLIER_MAX - 4 * MB, users(page), turn && turn.unsolicited === true, callsKept(page)],
      [true, true, true, [], false, true],
      'a page within a turn longer than 64 MiB begins within it, less than 64 MiB back, where no tool result after it is cut off from its call');
    const next = await H.historyOf(file, { before: at });
    eq([head(next), users(next), callsKept(next)], [q1, ['Question 1'], true], 'the page before it begins at that turn\'s start');
    const last = await H.historyOf(file, { before: q1 });
    eq([head(last), users(last)], [null, ['Question 0']], 'and the one before that holds the first turn');
    fs.unlinkSync(file);
  });

  await section('over READ_MAX bytes, with no compaction', async () => {
    const file = fresh();
    const t = transcript(file);
    const at = {};
    for (let i = 1; i <= 66; i++) at[i] = t.turn(i, { bytes: 2 * MB }).offset;
    t.close();
    const evs = await H.historyOf(file);
    eq([fs.statSync(file).size > H.READ_MAX, head(evs), users(evs)], [true, at[7], questions(7, 66)], 'a transcript longer than 128 MiB with no compaction opens with its last 60 turns');
    fs.unlinkSync(file);
  });
};
