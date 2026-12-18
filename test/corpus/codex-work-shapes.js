// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Writes the Codex conversations of the test corpus's work-items shape (test/corpus/generate.js): the ones the
 * window's comparisons open (test/vscode/chat/compare/work-items.js), one of each kind of entry Codex itself puts in a
 * conversation (reasoning, replies, plan updates, commands, file changes, MCP calls, web searches and images,
 * sub-agents, questions, context usage). They are written under `home` (CODEX_HOME) with ids of their own, so that a
 * comparison run on the corpus writes its copies beside them. The pictures the conversations name go in `folder`: the
 * window's folder. Left out are the cases that need a running turn (live-...), warm-up, which only warms the window up,
 * and agent-transcript, a sub-agent's own conversation made of the rollouts of the agents case.
 *
 * write({ home, folder, now }) returns one entry per conversation: { key, shape, kind, parent, folder, title,
 * titleFrom, createdAt, updatedAt, id, file }.
 */
const fs = require('fs');
const path = require('path');

const SHAPE = 'work-items';
/* The comparisons' ids start 019b2b00; the corpus's copies 019b2c00. */
const own = (id) => String(id).replace(/^019b2b00/, '019b2c00');

function write({ home, folder, now }) {
  const { cases } = require(path.join(__dirname, '..', 'vscode', 'chat', 'compare', 'work-items.js'));
  const out = [];
  for (const c of cases({ cwd: folder, now })) {
    if (c.name.startsWith('live-') || c.name === 'warm-up' || c.name === 'agent-transcript') continue;
    for (const r of c.rollouts) {
      const ids = c.rollouts.map((x) => x.id);
      const lines = JSON.parse(ids.reduce((s, id) => s.split(id).join(own(id)), JSON.stringify(r.lines)));
      const first = new Date(lines[0].timestamp);
      const last = new Date(lines[lines.length - 1].timestamp);
      const day = path.join(home, 'sessions', String(first.getUTCFullYear()), String(first.getUTCMonth() + 1).padStart(2, '0'), String(first.getUTCDate()).padStart(2, '0'));
      fs.mkdirSync(day, { recursive: true });
      const file = path.join(day, `rollout-${first.toISOString().slice(0, 19).replace(/:/g, '-')}-${own(r.id)}.jsonl`);
      fs.writeFileSync(file, lines.map((l) => JSON.stringify(l)).join('\n') + '\n');
      fs.utimesSync(file, last, last);
      const user = lines.find((l) => l.payload && l.payload.type === 'item_completed' && l.payload.item.type === 'UserMessage');
      const title = user ? user.payload.item.content[0].text : c.name;
      const child = r !== c.rollouts[0];
      out.push({ key: `codex-${SHAPE}-${c.name}${child ? '-child' : ''}`, shape: SHAPE, kind: child ? 'subagent' : 'user', parent: child ? `codex-${SHAPE}-${c.name}` : null,
        folder, title, titleFrom: 'first', createdAt: first.getTime(), updatedAt: last.getTime(), id: own(r.id), file });
    }
  }
  return out;
}

module.exports = { write, SHAPE };
