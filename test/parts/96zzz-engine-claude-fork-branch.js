// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A copy of the whole of a Claude Code conversation two processes wrote at once (src/engines/claude/fork.js writeCopy):
 * two messages after the same place branch the transcript, and the copy holds the branch the program goes on with, the
 * one the last last-prompt record names and the conversation's history shows (history.js), even when the other branch
 * has the newer records, as a process that ran at the same time writes them; with that branch the newer one, the copy
 * holds it too. Ids, times and words are made up.
 */
const fs = require('fs');
const path = require('path');

const SID = '3a9f6e2d-1c4b-4d7e-8f9a-0b1c2d3e4f5a';

module.exports = async ({ eq, tmp, root }) => {
  const F = require(path.join(root, 'src', 'engines', 'claude', 'fork.js'));
  const H = require(path.join(root, 'src', 'engines', 'claude', 'history.js'));
  const u = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
  const at = (s) => new Date(Date.parse('2026-05-11T08:00:00.000Z') + s * 1000).toISOString();
  const typed = (n, parent, text, s) => ({ parentUuid: parent ? u(parent) : null, isSidechain: false, type: 'user', message: { role: 'user', content: text }, uuid: u(n), timestamp: at(s), sessionId: SID });
  const said = (n, parent, text, s) => ({ parentUuid: u(parent), isSidechain: false, type: 'assistant', uuid: u(n), timestamp: at(s), sessionId: SID,
    message: { model: 'claude-fake-1', id: `msg_${n}`, role: 'assistant', type: 'message', content: [{ type: 'text', text }], stop_reason: 'end_turn', usage: { input_tokens: 1, output_tokens: 1 } } });
  const leaf = (n, words) => ({ type: 'last-prompt', lastPrompt: words, leafUuid: u(n), sessionId: SID });
  const read = (file) => fs.readFileSync(file, 'utf8').trim().split('\n').map((l) => JSON.parse(l));
  /* A first turn, then a message of each process after its reply: the panel's turn ends first, Agent Tower's later, so
     Agent Tower's branch has the newer records. */
  const body = [typed(1, 0, 'First question', 1), said(2, 1, 'First answer', 2),
    typed(3, 2, 'Asked in the panel', 3), typed(4, 2, 'Asked in Agent Tower', 4),
    said(5, 3, 'Answer in the panel', 5), leaf(5, 'Asked in the panel'), said(6, 4, 'Answer in Agent Tower', 9), leaf(6, 'Asked in Agent Tower')];
  const now = () => Date.parse('2026-05-11T09:00:00.000Z');
  const copied = async (label, last) => {
    const config = tmp(`fork-branch-${label}`);
    const proj = path.join(config, 'projects', 'p');
    fs.mkdirSync(proj, { recursive: true });
    const file = path.join(proj, `${SID}.jsonl`);
    fs.writeFileSync(file, `${[...body, last].map((r) => JSON.stringify(r)).join('\n')}\n`);
    const shown = (await H.historyOf(file)).filter((e) => e.type === 'userMessage').map((e) => e.text);
    const w = await F.writeCopy({ file, configDir: config, sourceId: SID, title: 'Two at once', now });
    const texts = read(w.file).filter((r) => r.type === 'user' || r.type === 'assistant').map((r) => {
      const c = r.message.content;
      return typeof c === 'string' ? c : c.map((b) => b.text).join('');
    });
    return { shown, texts };
  };
  /* The panel exits last, which writes a last-prompt record naming its branch. */
  eq(await copied('older', leaf(5, 'Asked in the panel')), {
    shown: ['First question', 'Asked in the panel'],
    texts: ['First question', 'First answer', 'Asked in the panel', 'Answer in the panel'],
  }, 'the copy holds the branch the program goes on with, which the history shows, though the other branch has the newer records');
  eq(await copied('newer', leaf(6, 'Asked in Agent Tower')), {
    shown: ['First question', 'Asked in Agent Tower'],
    texts: ['First question', 'First answer', 'Asked in Agent Tower', 'Answer in Agent Tower'],
  }, 'and the newer branch when that is the one the program goes on with');
};
