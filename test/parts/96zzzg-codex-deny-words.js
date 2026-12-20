// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The message telling Codex what to do instead of a denied request, tested against the stand-in app-server with
 * test/fake-codex/deny-words.js. The message is always sent after the denial. Nothing more is sent for a denial with
 * no message, or for an allow or a declined MCP server link with one.
 */
const path = require('path');
const { readJsonLines } = require('../lib/jsonl');

const WORDS = 'Use the staging table instead';

module.exports = async ({ eq, bad, tmp, root }) => {
  const { createEngine } = require(path.join(root, 'src', 'engines', 'codex', 'index.js'));
  const fake = path.join(root, 'test', 'fake-codex-app-server.js');
  const extra = [path.join(root, 'test', 'fake-codex', 'deny-words.js'), path.join(root, 'test', 'fake-codex', 'approvals.js')].join(path.delimiter);
  const dir = tmp('codex-deny-words');
  const wireFile = path.join(dir, 'wire.jsonl');
  const channel = { name: 'Test', program: process.execPath, args: [fake], env: { FAKE_CODEX_EXTRA: extra, FAKE_CODEX_LOG: path.join(dir, 'requests.jsonl'), FAKE_CODEX_WIRE: wireFile } };
  const wire = () => readJsonLines(wireFile);
  /* The longest a check waits for what the engine and the stand-in do at once: one that works gets there long before,
     and one that never does fails here rather than leave the part waiting for good. */
  const BOUND_MS = 20000;
  const section = async (name, fn) => { try { await fn(); } catch (e) { bad(`${name} threw: ${(e && e.stack) || e}`); } };
  /* The conversation's events in order, each looked at by the until() calls waiting on them as it comes. */
  const watch = (conv) => { const evs = []; evs.looks = new Set(); conv.on((ev) => { evs.push(ev); for (const look of [...evs.looks]) look(); }); return evs; };
  /* Resolves with fn() once it holds, looked at as each of the conversation's events comes, or after BOUND_MS. */
  const until = (evs, fn) => new Promise((resolve) => {
    if (fn()) { resolve(true); return; }
    let timer = null;
    const look = () => { if (fn()) { clearTimeout(timer); evs.looks.delete(look); resolve(true); } };
    timer = setTimeout(() => { evs.looks.delete(look); resolve(fn()); }, BOUND_MS);
    evs.looks.add(look);
  });
  /* What send()'s promise `end` gives at the end of the turn, or null and a failure after BOUND_MS. */
  const turnEnd = (end, text) => new Promise((resolve) => {
    const timer = setTimeout(() => { bad(`the turn of "${text}" has not ended after ${BOUND_MS} ms`); resolve(null); }, BOUND_MS);
    end.then((v) => { clearTimeout(timer); resolve(v); });
  });
  const replyOf = (evs) => evs.filter((e) => e.type === 'text').map((e) => e.delta).join('');
  const textOf = (p) => ((p && p.input) || []).filter((c) => c && c.type === 'text').map((c) => c.text).join('');
  /* The lines the stand-in read after line `from`, in order, reduced to 'answer' for the answer to request `id` and
     the method of each turn/steer or turn/start carrying WORDS. */
  const order = (from, id) => wire().slice(from).map((l) => (l.answer !== undefined ? (String(l.answer) === String(id) ? 'answer' : '')
    : (l.method === 'turn/steer' || l.method === 'turn/start') && textOf(l.params) === WORDS ? l.method : '')).filter(Boolean);
  /* The methods of the turn/steer and turn/start lines the stand-in read after the answer to request `id`, whatever
     words they carry. */
  const sentAfter = (from, id) => {
    const lines = wire().slice(from);
    const at = lines.findIndex((l) => l.answer !== undefined && String(l.answer) === String(id));
    return lines.slice(at + 1).filter((l) => at >= 0 && (l.method === 'turn/steer' || l.method === 'turn/start')).map((l) => l.method);
  };
  /* Past the setImmediate the engine sends a denial's words from (conversation.js tellInstead), which
     respondPermission() queues before it returns. It counts turns of this process's event loop, which no load changes. */
  const nextTicks = async () => { for (let i = 0; i < 3; i++) await new Promise((r) => setImmediate(r)); };
  const shownOnce = (evs) => evs.filter((e) => e.type === 'userMessage' && e.text === WORDS).length;

  const denied = async (engine, text, answer, words) => {
    const conv = await engine.createSession('/w');
    const evs = watch(conv);
    const from = wire().length;
    const end = turnEnd(conv.send(text), text);
    await until(evs, () => evs.some((e) => e.type === 'permission'));
    const ask = evs.find((e) => e.type === 'permission');
    if (!ask) throw new Error(`no request for "${text}"`);
    const r = words === undefined ? conv.respondPermission(ask.requestId, answer) : conv.respondPermission(ask.requestId, answer, words);
    if (r !== true) throw new Error(`the request of "${text}" was not answered`);
    return { conv, evs, ask, from, end };
  };

  const engine = createEngine({ channels: () => [channel], env: process.env });
  try {
    for (const [kind, answer] of [['command', 'decline'], ['file', 'decline'], ['permissions', 'deny'], ['mcp', 'decline']]) {
      await section(`${kind} denied while its turn goes on`, async () => {
        const { conv, evs, ask, from, end } = await denied(engine, `deny ${kind}`, answer, `  ${WORDS}  `);
        await end;
        await until(evs, () => replyOf(evs).includes(`Instead: ${WORDS}`));
        eq(order(from, ask.requestId), ['answer', 'turn/steer'], `${kind}: the denial is sent first, then the trimmed words as a turn/steer into the running turn`);
        eq(replyOf(evs).includes(`Instead: ${WORDS}`), true, `${kind}: the model reads them in that turn`);
        eq(shownOnce(evs), 1, `${kind}: they show once, as the user's message`);
        conv.dispose();
      });
    }

    await section('Deny and stop the turn', async () => {
      const { conv, evs, ask, from, end } = await denied(engine, 'deny command', 'cancel', { message: WORDS });
      const ended = await end;
      await until(evs, () => replyOf(evs).includes(`Got: ${WORDS}`));
      eq(ended && ended.reason, 'aborted', 'the denial ends the turn as interrupted, as Codex does for cancel');
      eq(order(from, ask.requestId), ['answer', 'turn/start'], 'after the denial and the end of the turn it stops, the words start a new turn with turn/start');
      eq(replyOf(evs).includes(`Got: ${WORDS}`), true, 'the model reads them in that turn');
      eq(shownOnce(evs), 1, 'shown once, as the user\'s message');
      conv.dispose();
    });

    await section('a steer refused as the turn ended first', async () => {
      const { conv, evs, ask, from, end } = await denied(engine, 'deny command late', 'decline', WORDS);
      await end;
      await until(evs, () => replyOf(evs).includes(`Got: ${WORDS}`));
      eq(order(from, ask.requestId), ['answer', 'turn/steer', 'turn/start'], 'steered after the denial; refused because the turn already ended, the words then start a new turn');
      eq(replyOf(evs).includes(`Got: ${WORDS}`), true, 'and the model reads them there');
      eq(shownOnce(evs), 1, 'shown once, not again for the turn they start');
      conv.dispose();
    });

    for (const [why, words] of [['no words', undefined], ['an empty box', '   ']]) {
      await section(`a denial with ${why}`, async () => {
        const { conv, ask, from, end } = await denied(engine, 'deny command', 'decline', words);
        await nextTicks();
        await conv.abort();
        await end;
        eq([order(from, ask.requestId), sentAfter(from, ask.requestId)], [['answer'], []], `${why}: the denial alone, nothing steered or sent after it`);
        conv.dispose();
      });
    }

    await section('an allow with words', async () => {
      const { conv, evs, ask, from, end } = await denied(engine, 'deny command', 'accept', WORDS);
      await end;
      await nextTicks();
      eq([order(from, ask.requestId), shownOnce(evs)], [['answer'], 0], 'words with an allow go nowhere');
      conv.dispose();
    });

    await section('an MCP server\'s link declined with words', async () => {
      const { conv, evs, ask, from, end } = await denied(engine, 'mcp-url', 'decline', WORDS);
      await end;
      await nextTicks();
      eq([order(from, ask.requestId), shownOnce(evs)], [['answer'], 0], 'a request that names no tool takes no words');
      conv.dispose();
    });
  } finally {
    await engine.dispose();
  }
};
