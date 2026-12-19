// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What the user tells Codex to do instead when denying one of its requests, against the stand-in app-server with
 * test/fake-codex/deny-words.js, whose turns go on after a denial as Codex's do: the words go after the denial, never
 * before it, steered into the turn while it runs (a command's, a file change's, a request for permissions' and an MCP
 * tool's), as a message that starts a turn once the denial ended it (Deny and stop the turn), and as such a message
 * too when Codex refuses the steer because the turn ended first; each time shown once as the user's message. A denial
 * with no words, an allow with words and an MCP server's link declined with words send nothing more.
 */
const path = require('path');
const { readJsonLines } = require('../lib/jsonl');

const WORDS = 'Use the staging table instead';

module.exports = async ({ eq, bad, tmp, root, wait }) => {
  const { createEngine } = require(path.join(root, 'src', 'engines', 'codex', 'index.js'));
  const fake = path.join(root, 'test', 'fake-codex-app-server.js');
  const extra = [path.join(root, 'test', 'fake-codex', 'deny-words.js'), path.join(root, 'test', 'fake-codex', 'approvals.js')].join(path.delimiter);
  const dir = tmp('codex-deny-words');
  const wireFile = path.join(dir, 'wire.jsonl');
  const channel = { name: 'Test', program: process.execPath, args: [fake], env: { FAKE_CODEX_EXTRA: extra, FAKE_CODEX_LOG: path.join(dir, 'requests.jsonl'), FAKE_CODEX_WIRE: wireFile } };
  const wire = () => readJsonLines(wireFile);
  const until = async (fn) => { for (let i = 0; i < 500 && !fn(); i++) await wait(10); return fn(); };
  const section = async (name, fn) => { try { await fn(); } catch (e) { bad(`${name} threw: ${(e && e.stack) || e}`); } };
  const watch = (conv) => { const evs = []; conv.on((ev) => evs.push(ev)); return evs; };
  const replyOf = (evs) => evs.filter((e) => e.type === 'text').map((e) => e.delta).join('');
  const textOf = (p) => ((p && p.input) || []).filter((c) => c && c.type === 'text').map((c) => c.text).join('');
  /* What the stand-in read after line `from`, in its order: 'answer' for its request `id`'s answer, and the turn/steer
     and turn/start that carry WORDS. */
  const order = (from, id) => wire().slice(from).map((l) => (l.answer !== undefined ? (String(l.answer) === String(id) ? 'answer' : '')
    : (l.method === 'turn/steer' || l.method === 'turn/start') && textOf(l.params) === WORDS ? l.method : '')).filter(Boolean);
  const nextTicks = async () => { for (let i = 0; i < 3; i++) await new Promise((r) => setImmediate(r)); };
  const shownOnce = (evs) => evs.filter((e) => e.type === 'userMessage' && e.text === WORDS).length;

  /* Asks `text`'s approval in a new conversation and answers it with `answer` and `words`: { conv, evs, ask, from, end }. */
  const denied = async (engine, text, answer, words) => {
    const conv = await engine.createSession('/w');
    const evs = watch(conv);
    const from = wire().length;
    const end = conv.send(text);
    await until(() => evs.some((e) => e.type === 'permission'));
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
        await until(() => replyOf(evs).includes(`Instead: ${WORDS}`));
        eq(order(from, ask.requestId), ['answer', 'turn/steer'], `${kind}: the denial goes first, then the words, trimmed, steered into the turn Codex goes on with`);
        eq(replyOf(evs).includes(`Instead: ${WORDS}`), true, `${kind}: the model reads them in that turn`);
        eq(shownOnce(evs), 1, `${kind}: they show once, as the user's message`);
        conv.dispose();
      });
    }

    await section('Deny and stop the turn', async () => {
      const { conv, evs, ask, from, end } = await denied(engine, 'deny command', 'cancel', { message: WORDS });
      const ended = await end;
      await until(() => replyOf(evs).includes(`Got: ${WORDS}`));
      eq(ended && ended.reason, 'aborted', 'the denial ends the turn, interrupted, as Codex ends it for cancel');
      const seen = order(from, ask.requestId);
      eq([seen[0], seen[seen.length - 1], seen.filter((m) => m === 'turn/start').length], ['answer', 'turn/start', 1], 'the words go after the denial and start a turn of their own, once');
      eq(replyOf(evs).includes(`Got: ${WORDS}`), true, 'the model reads them in that turn');
      eq(shownOnce(evs), 1, 'shown once, as the user\'s message');
      conv.dispose();
    });

    await section('a steer refused as the turn ended first', async () => {
      const { conv, evs, ask, from, end } = await denied(engine, 'deny command late', 'decline', WORDS);
      await end;
      await until(() => replyOf(evs).includes(`Got: ${WORDS}`));
      eq(order(from, ask.requestId), ['answer', 'turn/steer', 'turn/start'], 'steered after the denial; refused, since the turn ended before it, they start a turn');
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
        eq(order(from, ask.requestId), ['answer'], `${why}: the denial alone, nothing steered or sent after it`);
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
