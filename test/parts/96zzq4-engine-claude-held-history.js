// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The whole history() of a Claude Code conversation whose program holds messages it has not taken yet: after what the
 * transcript holds come those messages, each as the held userMessage it was given when it was written (same messageId,
 * words, attachments and time), in the order written, then a `queue` event naming the ones the program keeps queued, so
 * that a page that attaches while the turn runs shows them and can take them back or send them now. A message the
 * program took up, or that was withdrawn, is not among them, nor one the transcript already holds; reading the history
 * gives the listeners nothing and changes nothing of what the conversation gives them next. history() of the turns
 * before a place (`before`) ends with none of them. The program here is a stand-in in this process; ids and words are
 * made up.
 */
const fs = require('fs');
const path = require('path');
const { EventEmitter } = require('events');
const { PassThrough } = require('stream');

const SID = '3c2b1a09-8f7e-4d6c-9b5a-4a3928171605';
const T0 = Date.parse('2026-12-15T08:00:00.000Z');
const MODEL = 'claude-fake-1';

/*
 * A spawn that starts stand-in programs in this process. A message that comes while no turn runs begins one: started,
 * then the message's replay, then a Bash call that waits. A message that comes while a turn runs is queued; toolDone()
 * gives the call's result, takes the queued messages up (started, then replayed, in the order written) and ends the turn.
 */
function standIn() {
  const st = { kids: [], got: [] };
  st.kid = () => st.kids[st.kids.length - 1];
  st.spawn = () => {
    const c = new EventEmitter();
    c.stdin = new PassThrough(); c.stdout = new PassThrough(); c.stderr = new PassThrough(); c.pid = 63300 + st.kids.length;
    const out = (m) => { if (!c.stdout.writableEnded) c.stdout.write(`${JSON.stringify(m)}\n`); };
    const answer = (id, response) => out({ type: 'control_response', response: { subtype: 'success', request_id: id, response } });
    const life = (uuid, state) => out({ type: 'command_lifecycle', command_uuid: uuid, state, session_id: SID });
    const replay = (uuid, content) => out({ type: 'user', message: { role: 'user', content }, session_id: SID, parent_tool_use_id: null, uuid, isReplay: true });
    let seq = 0;
    const say = (content, stop) => {
      seq++;
      out({ type: 'assistant', message: { model: MODEL, id: `msg-${c.pid}-${seq}`, role: 'assistant', content, stop_reason: stop, usage: { input_tokens: 1, output_tokens: 1 } },
        parent_tool_use_id: null, session_id: SID, uuid: `a-${c.pid}-${seq}` });
    };
    const k = { waiting: [], current: null };
    const begin = (m) => {
      k.current = [m];
      life(m.uuid, 'started');
      out({ type: 'system', subtype: 'init', session_id: SID, model: MODEL, permissionMode: 'default', tools: [], cwd: '/w', capabilities: ['lifecycle_idle_v1', 'interrupt_send_now_v1'] });
      replay(m.uuid, m.message.content);
      say([{ type: 'tool_use', id: `tu-${c.pid}-${seq + 1}`, name: 'Bash', input: { command: 'sleep 30' } }], 'tool_use');
    };
    k.toolDone = () => {
      out({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: `tu-${c.pid}-${seq}`, content: 'slept' }] }, parent_tool_use_id: null, session_id: SID, uuid: `r-${c.pid}-${seq}` });
      const taken = k.waiting.splice(0);
      for (const m of taken) { life(m.uuid, 'started'); replay(m.uuid, m.message.content); }
      say([{ type: 'text', text: 'All done.' }], 'end_turn');
      out({ type: 'result', subtype: 'success', is_error: false, stop_reason: 'end_turn', num_turns: 1, total_cost_usd: 0, usage: {}, session_id: SID });
      for (const m of [...k.current, ...taken]) life(m.uuid, 'completed');
      k.current = null;
    };
    let buf = '';
    c.stdin.on('data', (d) => {
      buf += d;
      let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        const m = JSON.parse(buf.slice(0, i));
        buf = buf.slice(i + 1);
        const req = m.type === 'control_request' ? m.request : null;
        if (req && req.subtype === 'initialize') answer(m.request_id, { commands: [], models: [{ value: 'default', resolvedModel: MODEL }], current_permission_mode: 'default' });
        else if (req && req.subtype === 'get_settings') answer(m.request_id, { applied: { model: MODEL, effort: 'medium' }, effective: {} });
        else if (req && req.subtype === 'cancel_async_message') {
          const was = k.waiting.some((x) => x.uuid === req.message_uuid);
          k.waiting = k.waiting.filter((x) => x.uuid !== req.message_uuid);
          answer(m.request_id, { cancelled: was, message_uuid: req.message_uuid });
        } else if (req) answer(m.request_id, {});
        else if (m.type === 'user') {
          st.got.push({ uuid: m.uuid, message: m.message });
          if (k.current) { k.waiting.push(m); life(m.uuid, 'queued'); } else begin(m);
        }
      }
    });
    c.stdin.on('finish', () => { c.stdout.end(); c.stderr.end(); setImmediate(() => c.emit('exit', 0, null)); });
    c.kill = () => { c.stdout.end(); c.stderr.end(); setImmediate(() => c.emit('exit', null, 'SIGTERM')); };
    st.kids.push(k);
    return c;
  };
  return st;
}

module.exports = async ({ eq, tmp, root, wait }) => {
  const C = require(path.join(root, 'src', 'engines', 'claude', 'conversation.js'));
  const withTimeout = (p, ms, what) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error(`${what} timed out`)), ms))]);
  const config = tmp('claude-held-history-config');
  const cwd = tmp('claude-held-history-cwd');
  const env = { ...process.env, CLAUDE_CONFIG_DIR: config };
  /* A conversation on a stand-in, with a clock the check moves, and the events its listener got. */
  const open = (fake) => {
    const clock = { t: T0 };
    const c = C.createConversation({
      ctx: { env, channels: () => [{ name: 'Claude Code', program: '/fake/claude', args: [], env: {} }], claudeSettings: () => ({}) },
      cwd, spawn: fake.spawn, program: async () => '/fake/claude', elsewhere: () => null, now: () => clock.t,
    });
    const evs = [];
    c.on((ev) => evs.push(ev));
    return { c, evs, clock };
  };
  const heldOf = (evs) => evs.filter((e) => e.type === 'userMessage' && e.held);
  /* The userMessage and queue events at the end of a history, with the messages named by `ids` (#1, #2, ...). */
  const tail = (evs, ids) => {
    const name = (id) => { const n = ids.indexOf(id); return n >= 0 ? `#${n + 1}` : id; };
    return evs.filter((e) => e.type === 'userMessage' || e.type === 'queue').map((e) => (e.type === 'queue' ? `queue [${(e.messageIds || []).map(name).join(',')}]`
      : `user ${name(e.messageId)} ${e.text}${e.held ? ' held' : ''}`));
  };

  /* ---------- two sent while a call runs: in the history as they were given, then the queue; gone once taken ---------- */
  {
    const fake = standIn();
    const { c, evs, clock } = open(fake);
    const p1 = c.send('Run the check.');
    await wait(80);
    clock.t = T0 + 1000;
    const p2 = c.send('Also look at this.', { images: [{ data: 'iVBORw0KGgo=', mediaType: 'image/png' }] });
    await wait(30);
    clock.t = T0 + 2000;
    const p3 = c.send('Then summarize.');
    await wait(60);
    const ids = fake.got.slice(1).map((g) => g.uuid);
    eq(c.queued().map((q) => q.messageId), ids, 'the program keeps the two queued');
    const live = heldOf(evs);
    eq(live.map((e) => [e.messageId, e.at]), [[ids[0], T0 + 1000], [ids[1], T0 + 2000]], 'each was given held at the time it was written');
    clock.t = T0 + 9000;
    const seen = evs.length;
    const h = await c.history();
    eq(tail(h, ids), ['user #1 Also look at this. held', 'user #2 Then summarize. held', 'queue [#1,#2]'],
      'the whole history ends with the two held messages, in the order written, and the queue the program keeps');
    eq(h.slice(-3), [...live, { type: 'queue', messageIds: ids }], 'each held message in it is the one it was given: same id, words, attachments and time');
    eq((h[h.length - 3] || {}).attachments, [{ kind: 'image', name: 'image 1', mediaType: 'image/png', data: 'iVBORw0KGgo=' }], 'the image the first carried with it');
    eq(evs.length, seen, 'reading the history gives the listeners nothing');
    eq(tail(await c.history({ before: 0 }), ids), [], 'the turns before a place end with none of them');
    const before = evs.length;
    fake.kid().toolDone();
    await withTimeout(Promise.all([p1, p2, p3]), 5000, 'the turn');
    eq(tail(evs.slice(before), ids), ['user #1 Also look at this.', 'queue [#2]', 'user #2 Then summarize.', 'queue []'],
      'the program takes them up as before: each given again, not held, in the order written');
    const after = await c.history();
    eq([heldOf(after).length, after.filter((e) => e.type === 'queue').length], [0, 0], 'once taken, the whole history ends with no held message and no queue');
    c.dispose();
  }

  /* ---------- one taken back: not in the history ---------- */
  {
    const fake = standIn();
    const { c, evs } = open(fake);
    const p1 = c.send('Run the check.');
    await wait(80);
    const p2 = c.send('Never mind this.');
    const p3 = c.send('Look at that.');
    const p4 = c.send('Then summarize.');
    await wait(60);
    const ids = fake.got.slice(1).map((g) => g.uuid);
    eq(await c.takeBack(ids[0]), true, 'the program takes the first back');
    eq(await p2, null, 'its send() resolves with nothing');
    const h = await c.history();
    eq(tail(h, ids), ['user #2 Look at that. held', 'user #3 Then summarize. held', 'queue [#2,#3]'],
      'the history ends with the two still queued; the one taken back is not in it');
    eq(evs.filter((e) => e.type === 'userMessageWithdrawn').map((e) => e.messageId), [ids[0]], 'it was withdrawn once, as it was taken back');
    fake.kid().toolDone();
    await withTimeout(Promise.all([p1, p3, p4]), 5000, 'the turn');
    eq(heldOf(await c.history()).length, 0, 'nor are the others once taken');
    c.dispose();
  }

  /* ---------- one the transcript holds already: given there, not again at the end ---------- */
  {
    const fake = standIn();
    const { c } = open(fake);
    const p1 = c.send('Run the check.');
    await wait(80);
    const p2 = c.send('Look at that.');
    const p3 = c.send('Then summarize.');
    await wait(60);
    const [opener, ...ids] = fake.got.map((g) => g.uuid);
    const project = path.join(config, 'projects', '-fake-held-history');
    fs.mkdirSync(project, { recursive: true });
    const at = (ms) => new Date(T0 + ms).toISOString();
    const rec = (o) => JSON.stringify({ isSidechain: false, userType: 'external', entrypoint: 'sdk-cli', cwd: '/w', sessionId: c.id, version: '2.1.346', ...o });
    fs.writeFileSync(path.join(project, `${c.id}.jsonl`), [
      rec({ parentUuid: null, type: 'user', uuid: opener, timestamp: at(100), message: { role: 'user', content: fake.got[0].message.content } }),
      rec({ parentUuid: opener, type: 'attachment', uuid: 'att-held-1', timestamp: at(200),
        attachment: { type: 'queued_command', prompt: fake.got[1].message.content, source_uuid: ids[0], delivery_id: 'd-held-1', commandMode: 'prompt', timestamp: at(200) } }),
    ].join('\n') + '\n');
    const h = await c.history();
    eq(tail(h, ids), ['user ' + opener + ' Run the check.', 'user #1 Look at that.', 'user #2 Then summarize. held', 'queue [#1,#2]'],
      'a held message the transcript already holds is given once, as the transcript has it; the one it does not hold follows, held');
    fake.kid().toolDone();
    await withTimeout(Promise.all([p1, p2, p3]), 5000, 'the turn');
    c.dispose();
  }
};
