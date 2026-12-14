// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A copy of a whole Claude Code conversation (src/engines/claude/fork.js writeCopy) ends with its newest record, and of
 * records written in the same millisecond, with the later in the file: a reply written in the millisecond of its
 * message, and the records after it, are copied.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, tmp, root }) => {
  const F = require(path.join(root, 'src', 'engines', 'claude', 'fork.js'));
  const SID = 'd0d0d0d0-0000-4000-8000-000000000000';
  const u = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
  const at = (s) => `2026-12-01T09:00:${String(s).padStart(2, '0')}.000Z`;
  const typed = (n, parent, text, s) => ({ type: 'user', uuid: u(n), parentUuid: parent ? u(parent) : null, timestamp: at(s), cwd: '/w', sessionId: SID, message: { role: 'user', content: [{ type: 'text', text }] } });
  const said = (n, parent, text, s) => ({ type: 'assistant', uuid: u(n), parentUuid: u(parent), timestamp: at(s), cwd: '/w', sessionId: SID,
    message: { model: 'claude-x', id: `m${n}`, role: 'assistant', content: [{ type: 'text', text }] } });
  const config = tmp('fork-ties');
  const proj = path.join(config, 'projects', 'p');
  fs.mkdirSync(proj, { recursive: true });
  const file = path.join(proj, `${SID}.jsonl`);
  const write = (records) => fs.writeFileSync(file, `${records.map((r) => JSON.stringify(r)).join('\n')}\n`);
  const copied = async () => {
    const w = await F.writeCopy({ file, configDir: config, sourceId: SID, title: 'x', now: () => Date.parse('2026-12-02T10:00:00.000Z') });
    return fs.readFileSync(w.file, 'utf8').trim().split('\n').map((l) => JSON.parse(l)).filter((r) => r.type === 'user' || r.type === 'assistant').map((r) => r.forkedFrom.messageUuid);
  };

  write([typed(1, 0, 'ONE', 1), said(2, 1, 'one', 1)]);
  eq(await copied(), [u(1), u(2)], 'a reply written in the millisecond of its message is copied with it');
  write([typed(1, 0, 'ONE', 1), said(2, 1, 'one', 2), typed(3, 2, 'TWO', 3), said(4, 3, 'two', 3), said(5, 4, 'and more', 3)]);
  eq(await copied(), [u(1), u(2), u(3), u(4), u(5)], 'so are the records after it in the same millisecond, to the last in the file');
  write([typed(1, 0, 'ONE', 1), said(2, 1, 'one', 5), typed(3, 2, 'TWO', 3)]);
  eq(await copied(), [u(1), u(2)], 'a newer record earlier in the file is still the end, as Claude Code\'s panel takes the newest');
};
