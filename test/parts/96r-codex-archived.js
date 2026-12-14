// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A conversation in Codex's archive, which Agent Tower's list shows among its archived ones: opening or renaming it
 * takes it out of Codex's archive first, as Codex requires, a rename puts it back once named, and anything else Codex
 * refuses is passed on.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, tmp, root }) => {
  const { createEngine } = require(path.join(root, 'src', 'engines', 'codex', 'index.js'));
  const fake = path.join(root, 'test', 'fake-codex-app-server.js');
  const extra = path.join(root, 'test', 'fake-codex', 'archived.js');
  const log = path.join(tmp('codex-archived'), 'requests.jsonl');
  const one = '01a2aaaa-0000-7000-8000-0000000000a1', two = '01a2aaaa-0000-7000-8000-0000000000a2';
  const engine = createEngine({ channels: () => [{ name: 'Test', program: process.execPath, args: [fake],
    env: { FAKE_CODEX_EXTRA: extra, FAKE_CODEX_LOG: log, FAKE_CODEX_ARCHIVED: `${one},${two}` } }], env: process.env });
  const asked = () => fs.readFileSync(log, 'utf8').trim().split('\n').map((l) => JSON.parse(l)).map((r) => `${r.method} ${r.params.threadId || ''}`.trim());
  try {
    const conv = await engine.session(one, { cwd: '/w' });
    const opened = asked().filter((m) => / 01a2aaaa/.test(m));
    eq([conv.id, opened.filter((m) => m.startsWith('thread/unarchive')).length, opened.filter((m) => m.startsWith('thread/resume')).length],
      [one, 1, 2], 'opening a conversation in Codex\'s archive takes it out of the archive and opens it');
    conv.dispose();
    await engine.renameSession(two, 'Kept name');
    const named = asked().filter((m) => m.endsWith(two));
    eq(named, ['thread/name/set ' + two, 'thread/unarchive ' + two, 'thread/name/set ' + two, 'thread/archive ' + two],
      'renaming one takes it out of the archive, renames it and puts it back');
    let refused = null;
    try { await engine.session('01a2aaaa-0000-7000-8000-0000000000a3', { cwd: '/w', }); } catch (e) { refused = e; }
    eq([refused, asked().some((m) => m === 'thread/unarchive 01a2aaaa-0000-7000-8000-0000000000a3')], [null, false],
      'a conversation not in the archive opens without being unarchived');
  } finally { await engine.dispose(); }
};
