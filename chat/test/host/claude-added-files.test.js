// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * How a Claude Code message shows a selection of lines and the files added to it in the message box: as on Claude
 * Code's panel 2.1.352, which draws a selection that went with a message as a card and not in the message's words, the
 * words show as typed and each selection or file is a card beside them. The program gets, after the words, a block of
 * the lines (`<path>:<lines>:` and the lines in a ``` fence) or a mention of the file
 * (src/engines/claude/conversation.js contentOf()). The message shows this way while it runs, when the program replays
 * it and once the conversation is opened again from its transcript (attachments.js addedFilesOf(), history.js,
 * mapper.js). Paths and words are made up.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const ENGINES = path.join(__dirname, '..', '..', '..', 'src', 'engines', 'claude');
const C = require(path.join(ENGINES, 'conversation.js'));
const A = require(path.join(ENGINES, 'attachments.js'));
const H = require(path.join(ENGINES, 'history.js'));
const M = require(path.join(ENGINES, 'mapper.js'));

const SID = '3e2d1c0b-9a8f-4e7d-a6c5-b4a3f2e1d0c9';
const QUAY = { path: '/w/harbour/quay.txt', name: 'quay.txt', text: 'The south quay takes the freight.', startLine: 3, endLine: 3 };
const TIDES = { path: '/w/harbour/tides.txt', name: 'tides.txt', text: 'High water at six.\nLow water at noon.', startLine: 7, endLine: 8 };
const MOLE = { path: '/w/harbour/mole.txt', name: 'mole.txt' };
const card = (f) => (typeof f.text === 'string'
  ? { kind: 'selection', name: f.name, path: f.path, startLine: f.startLine, endLine: f.endLine, text: `${f.path}:${f.startLine}${f.endLine > f.startLine ? `-${f.endLine}` : ''}:\n\`\`\`\n${f.text}\n\`\`\`` }
  : { kind: 'file', name: f.name, path: f.path });

/* The messages sent, each [words, files]. */
const SENT = [
  ['Which quay takes the freight?', [QUAY]],
  ['Compare the two.', [QUAY, TIDES]],
  ['And this file?', [MOLE]],
  ['', [TIDES]],
];

test('a message sent with lines of a file or a whole file added shows its words as typed and a card for each', () => {
  for (const [words, files] of SENT) {
    const r = C.contentOf(words, { files }, { cwd: '/w' });
    const sent = r.blocks.find((b) => b.type === 'text').text;
    assert.ok(sent.startsWith(words) && files.every((f) => (f.text ? sent.includes(card(f).text) : sent.includes(`@${f.path}`))), `the program still gets every one after the words: ${JSON.stringify(sent)}`);
    assert.equal(r.shown, words, 'the words show as typed');
    assert.deepEqual(r.attachments, files.map(card), 'each is a card, a selection\'s with the text that went for it');
  }
});

test('what the user typed stays in the words: a file they mention with @ gets no card, nor does a fence they typed', () => {
  const r = C.contentOf('Look at @lib/x.js', { files: [{ path: '/other/lib/x.js', name: 'x.js' }] }, { cwd: '/w' });
  assert.equal(r.shown, 'Look at @lib/x.js');
  assert.deepEqual(r.attachments, []);
  assert.deepEqual(A.addedFilesOf('What does @b.js#L3-4 do?\n\n/w/b.js:3-4:\n```\nx = 1\n```'), { words: 'What does @b.js#L3-4 do?', added: [] },
    'no card for the lines a #L mention in the words names, which earlier releases of this extension wrote out');
  assert.deepEqual(A.addedFilesOf('Run it:\n\n```\nnpm test\n```'), { words: 'Run it:\n\n```\nnpm test\n```', added: [] }, 'a fence the user typed, under no path');
  assert.deepEqual(A.addedFilesOf('See notes:3:\n```\nx\n```'), { words: 'See notes:3:\n```\nx\n```', added: [] }, 'a fence under a path that is not absolute');
  assert.deepEqual(A.addedFilesOf('Why?\n\n/w/a.txt:\n```\nwhole\n```'),
    { words: 'Why?', added: [{ kind: 'selection', name: 'a.txt', path: '/w/a.txt', text: '/w/a.txt:\n```\nwhole\n```' }] }, 'a selection that names no lines');
  assert.deepEqual(A.addedFilesOf('Why?\n\nC:\\w\\a.txt:2:\n```\ntwo\n```').added.map((x) => [x.name, x.path, x.startLine]), [['a.txt', 'C:\\w\\a.txt', 2]], 'a Windows path');
});

test('the program\'s replay of a message with a selection shows its words and its cards the same way', () => {
  const m = M.createMapper({ now: () => 1, durable: () => [], newTurnId: () => 'own-1', claudeDir: () => '' });
  const [words, files] = SENT[1];
  const content = C.contentOf(words, { files }, { cwd: '/w' }).blocks;
  const evs = m.feed({ type: 'user', message: { role: 'user', content }, session_id: SID, parent_tool_use_id: null, uuid: 'r1', isReplay: true });
  assert.deepEqual(evs.filter((e) => e.type === 'userMessage').map((e) => [e.text, e.attachments]), [[words, files.map(card)]]);
});

test('opened again from its transcript, each message looks as it did while it ran', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'added-files-'));
  try {
    const file = path.join(dir, `${SID}.jsonl`);
    const at = (s) => `2026-12-18T08:00:${String(s).padStart(2, '0')}.000Z`;
    let parent = null;
    const lines = [];
    SENT.forEach(([words, files], i) => {
      const content = C.contentOf(words, { files }, { cwd: '/w' }).blocks;
      lines.push({ type: 'user', message: { role: 'user', content }, timestamp: at(i * 2), cwd: '/w', sessionId: SID, uuid: `u${i}`, parentUuid: parent });
      parent = `u${i}`;
      lines.push({ type: 'assistant', message: { role: 'assistant', model: 'claude-fake-1', id: `m-${i}`, content: [{ type: 'text', text: 'ok' }] }, timestamp: at(i * 2 + 1), cwd: '/w', sessionId: SID, uuid: `a${i}`, parentUuid: parent });
      parent = `a${i}`;
    });
    fs.writeFileSync(file, lines.map((l) => JSON.stringify(l)).join('\n') + '\n');
    const shown = (await H.historyOf(file)).filter((e) => e.type === 'userMessage');
    assert.deepEqual(shown.map((e) => [e.text, e.attachments || []]), SENT.map(([words, files]) => [words, files.map(card)]),
      'a message that is only an added selection shows its card alone');
    assert.deepEqual((await H.userMessagesOf(file)).map((x) => x.text), SENT.map(([words]) => words), 'the list of messages to go back to shows the words alone');
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
