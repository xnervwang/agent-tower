// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* Checks the transcript the stand-in claude program of the chat window test (helper/claude-stand-in.js) writes when
   several of its processes go on with one conversation one after the other and another process adds a turn between
   them, as window step claude-stale-send (lib/claude-stale-send.js) has them do: with CLAUDE_STAND_IN_CHAIN=1 each
   process goes on from the transcript's last record and gives its records uuids of their own, as Claude Code's programs
   do, so that the engine's replay (src/engines/claude/history.js) has every turn. Ids and words are made up. */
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
const SESSION = '0c5a1e00-0000-4000-8000-00000000ca1e';

const tmp = (name) => fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), `claude-stand-in-${name}-`)));

/* A process of the stand-in going on with SESSION in `cwd`, sent `text`: resolves once it has sent that turn's result and
   exited, its input closed after the result. */
function oneTurn(cwd, env, text) {
  return new Promise((resolve, reject) => {
    const c = cp.spawn(process.execPath, [STAND_IN, '--output-format', 'stream-json', '--verbose', '--input-format', 'stream-json', '--resume', SESSION],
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
    c.stdin.write(`${JSON.stringify({ type: 'user', message: { role: 'user', content: [{ type: 'text', text }] }, parent_tool_use_id: null, session_id: SESSION })}\n`);
  });
}

/* Another process's turn appended to the transcript after its last record, as the window step writes one. */
function appendOther(file, cwd, user, reply) {
  const rows = fs.readFileSync(file, 'utf8').trim().split('\n').map((l) => JSON.parse(l)).filter((r) => r.uuid);
  let parent = rows.length ? rows[rows.length - 1].uuid : null;
  const add = (r) => {
    const uuid = crypto.randomUUID();
    fs.appendFileSync(file, `${JSON.stringify({ parentUuid: parent, isSidechain: false, userType: 'external', cwd, sessionId: SESSION, version: '2.1.351', ...r, uuid, timestamp: new Date().toISOString() })}\n`);
    parent = uuid;
  };
  add({ type: 'user', message: { role: 'user', content: user } });
  add({ type: 'assistant', message: { model: 'claude-other-1', id: `msg_other_${crypto.randomUUID()}`, type: 'message', role: 'assistant', content: [{ type: 'text', text: reply }],
    stop_reason: 'end_turn', stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 } } });
  add({ type: 'system', subtype: 'turn_duration', durationMs: 1000 });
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
