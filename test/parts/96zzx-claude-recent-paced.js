// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The most recent transcripts of every project folder, as the conversation list without folders takes them from its
 * index (src/engines/claude/sessions.js recentOfPaced()): the same as recentOf() gives, while the event loop turns as it
 * reads the head of each transcript not read before for its kind. Transcripts and ids are made up.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, tmp, root }) => {
  const sessions = require(path.join(root, 'src', 'engines', 'claude', 'sessions.js'));
  const dir = path.join(tmp('recent-paced'), 'projects', '-w');
  fs.mkdirSync(dir, { recursive: true });
  const out = [];
  for (let n = 1; n <= 40; n++) {
    const id = `7c000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
    const file = path.join(dir, `${id}.jsonl`);
    const line = { type: 'user', sessionId: id, uuid: `u${n}`, parentUuid: null, timestamp: new Date(1000 * n).toISOString(), message: { role: 'user', content: `note ${n}` } };
    fs.writeFileSync(file, `${JSON.stringify(line)}\n`);
    const st = fs.statSync(file);
    out.push({ id, file, size: st.size, mtimeMs: 1000 * n });
  }
  let turned = 0;
  const tick = () => { turned += 1; if (turned < 1000) setImmediate(tick); };
  setImmediate(tick);
  const paced = await sessions.recentOfPaced(out.map((t) => ({ ...t })), { limit: 30, sliceMs: 0 });
  const during = turned;
  turned = 1000;
  const plain = sessions.recentOf(out.map((t) => ({ ...t })), { limit: 30 });
  eq([paced.map((t) => t.id), paced.length], [plain.map((t) => t.id), 30], 'it gives what recentOf() gives: the most recently written first, at most the limit');
  eq(during > 0, true, 'and the event loop turns while it reads them');
};
