// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The title of a Codex conversation whose first message another conversation sent, or a supervisor passed on for the
 * user, against the stand-in app-server with test/fake-codex/conv.js: as a Claude Code conversation is titled, from the
 * message's words without the line that names who sent it (src/message-line.js, src/supervisor-line.js), in the name
 * the message gives the conversation (thread/name/set), in the conversation's title, in the title of one opened again
 * that Codex never named, and in its row of the conversation list; a message the user typed keeps its words as they are.
 */
const fs = require('fs');
const path = require('path');
const { readJsonLines } = require('../lib/jsonl');

const OLD = '01a2f000-0000-7000-8000-0000000000c1';

module.exports = async ({ eq, bad, tmp, root, wait }) => {
  const dir = path.join(root, 'src', 'engines', 'codex');
  const fake = path.join(root, 'test', 'fake-codex-app-server.js');
  const extra = path.join(root, 'test', 'fake-codex', 'conv.js');
  const { createEngine } = require(path.join(dir, 'index.js'));
  const { titleOf } = require(path.join(dir, 'first-title.js'));
  const { sessionInfoOf } = require(path.join(dir, 'mapper.js'));
  const messageLine = require(path.join(root, 'src', 'message-line.js'));
  const supervisorLine = require(path.join(root, 'src', 'supervisor-line.js'));
  const log = path.join(tmp('codex-sender-log'), 'requests.jsonl');
  const state = path.join(tmp('codex-sender-state'), 'state.json');
  const home = tmp('codex-sender-home');
  const sent = (method) => readJsonLines(log).filter((r) => r.method === method).map((r) => r.params);
  const section = async (name, fn) => { fs.writeFileSync(state, '{}'); fs.writeFileSync(log, ''); try { await fn(); } catch (e) { bad(`${name} threw: ${(e && e.stack) || e}`); } };
  const engineWith = () => createEngine({ home, channels: () => [{ name: 'Test', program: process.execPath, args: [fake],
    env: { FAKE_CODEX_EXTRA: extra, FAKE_CODEX_LOG: log, FAKE_CONV_STATE: state } }], env: process.env });

  const PEER = messageLine.compose({ title: 'Docs pass', sourceId: 'codex', sessionId: '01a2f000-0000-7000-8000-0000000000c2',
    text: 'Check the docs build.\nIt failed on the index page.' });
  const RELAYED = `${supervisorLine.firstLine({ title: 'Release steward', key: 'claude:7d0c1b9e-0000-4000-8000-000000000001' })}\nRun the release checklist.`;
  const WORDS = 'Check the docs build. It failed on the index page.';

  /* ── the name alone ── */
  eq(titleOf(PEER), WORDS, 'a message another conversation sent names the conversation by its words, without the line that names the sender');
  eq(titleOf(RELAYED), 'Run the release checklist.', 'one a supervisor passed on, by its words too');
  eq(titleOf('Message from the build: it failed.'), 'Message from the build: it failed.', 'a message the user typed keeps its words, though it begins "Message from"');
  eq(sessionInfoOf({ id: OLD, preview: PEER, name: null, cwd: '/w', status: { type: 'notLoaded' } }).title, 'Check the docs build.',
    'the list titles a conversation Codex never named by the first line of the words of its first message');

  await section('a first message another conversation sent', async () => {
    const engine = engineWith();
    try {
      const conv = await engine.createSession('/w', { model: 'codex/gpt-test' });
      await conv.send(PEER);
      eq((sent('thread/name/set')[0] || {}).name, WORDS, 'it names the conversation by its words');
      eq(conv.title, WORDS, 'and the conversation has that title');
      conv.dispose();
    } finally { await engine.dispose(); }
  });

  await section('a conversation Codex never named, its first message from another conversation, opened again', async () => {
    fs.writeFileSync(state, JSON.stringify({ [OLD]: { model: 'gpt-test', effort: 'medium', createdAt: 1797000000, queue: [], preview: PEER, turns: [{ id: 'turn-1', model: 'gpt-test',
      items: [{ type: 'userMessage', id: 'u-turn-1', clientId: null, content: [{ type: 'text', text: PEER, text_elements: [] }] },
        { type: 'agentMessage', id: 'm-turn-1', text: 'Done.', phase: 'final_answer' }] }] } }));
    const engine = engineWith();
    try {
      const conv = await engine.session(OLD, { cwd: '/w' });
      eq(conv.title, 'Check the docs build.', 'its title is the first line of the words of that message');
      conv.dispose();
    } finally { await engine.dispose(); }
  });
  await wait(0);
};
