// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The folder of a Claude Code conversation's list row (src/engines/claude/sessions.js startFolderOf): the folder its
 * program starts in, the one its project folder is named after, as Claude Code files a conversation under the project
 * of the folder it started in. A record names the folder the conversation's shell was in when it was written, which
 * moves with `cd`; the row stays with the folder the conversation started in, and a folder's list has it by that folder
 * too, not by its last record's. Where no folder is found from the project folder's name, the row's folder is its last
 * record's. Made-up ids and folders, in a Claude Code folder of the check's own.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');

module.exports = async ({ eq, tmp, root }) => {
  const S = require(path.join(root, 'src', 'engines', 'claude', 'sessions.js'));
  const { createEngine } = require(path.join(root, 'src', 'engines', 'claude', 'index.js'));
  const ID = (n) => `${String(n).padStart(8, '0')}-6666-4777-8888-${String(n).padStart(12, '0')}`;
  const U = (n) => `${String(n).padStart(8, '0')}-dddd-4eee-8fff-${String(n).padStart(12, '0')}`;
  const line = (o) => JSON.stringify(o) + '\n';
  const user = (id, n, text, when, cwd) => line({ parentUuid: null, isSidechain: false, cwd, sessionId: id, version: '2.1.346', entrypoint: 'cli',
    type: 'user', message: { role: 'user', content: text }, uuid: U(n), timestamp: when, origin: { kind: 'human' } });
  const reply = (id, n, text, when, cwd) => line({ parentUuid: U(n - 1), isSidechain: false, cwd, sessionId: id, version: '2.1.346', entrypoint: 'cli',
    type: 'assistant', message: { role: 'assistant', model: 'claude-fake-1', content: [{ type: 'text', text }], stop_reason: 'end_turn' }, uuid: U(n), timestamp: when });
  const real = (d) => fs.realpathSync(d);

  const work = real(tmp('rowdir-work'));
  const proj = path.join(work, 'proj'), sub = path.join(proj, 'src'), old = path.join(work, 'proj-old');
  const wt = path.join(proj, '.claude', 'worktrees', 'quick'), gone = path.join(work, 'gone');
  for (const d of [proj, sub, old, wt]) fs.mkdirSync(d, { recursive: true });
  /* A folder outside the project, as a shell that went to the system's temporary folder leaves its records. */
  const outside = real(os.tmpdir());
  const config = tmp('rowdir-config');
  const env = { ...process.env, CLAUDE_CONFIG_DIR: config };
  const put = (startedIn, id, text) => {
    const dir = path.join(config, 'projects', S.projectName(startedIn));
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, `${id}.jsonl`), text);
    return path.join(dir, `${id}.jsonl`);
  };
  /* Started in proj, its shell then below it; started in proj, its shell then outside it; started in proj-old, whose
     project folder's name begins with proj's, its shell then in proj; started in a Claude Code worktree of proj, its
     shell then outside; started in a folder removed since. */
  const day = (s) => `2026-12-0${s}T10:00:00.000Z`;
  put(proj, ID(1), user(ID(1), 1, 'one', day(1), proj) + reply(ID(1), 2, 'Into src.', day(2), sub));
  put(proj, ID(2), user(ID(2), 1, 'two', day(1), proj) + reply(ID(2), 2, 'Out to tmp.', day(3), outside));
  put(old, ID(3), user(ID(3), 1, 'three', day(1), old) + reply(ID(3), 2, 'Over in proj.', day(4), sub));
  put(wt, ID(5), user(ID(5), 1, 'five', day(1), wt) + reply(ID(5), 2, 'Out to tmp.', day(5), outside));
  put(gone, ID(4), user(ID(4), 1, 'four', day(1), gone) + reply(ID(4), 2, 'Below it.', day(6), path.join(gone, 'x')));

  const engine = createEngine({ env, storageDir: tmp('rowdir-store'), channels: () => [{ name: 'Fake', program: process.execPath, args: [], env: {} }], log: () => {} });
  try {
    const rows = async (folders) => {
      const listed = await engine.listSessions(folders ? { folders } : {});
      return [1, 2, 3, 4, 5].map((n) => listed.find((r) => r.id === ID(n))).map((r) => (r ? [r.cwd, r.worktree || ''] : null));
    };
    eq(await rows(), [[proj, ''], [proj, ''], [old, ''], [path.join(gone, 'x'), ''], [wt, '']],
      'the list of all conversations gives each row the folder its program starts in, whatever folder its shell moved to; a row whose folder cannot be found from its project folder\'s name keeps its last record\'s; with no folder listed, none is a worktree of one');
    eq(await rows([proj]), [[proj, ''], [proj, ''], null, null, [wt, 'quick']],
      'a folder lists the conversations started in it and in its worktrees, though their shells left it, and not one started in a folder beside it whose shell came into it');
    eq(await rows([old]), [null, null, [old, ''], null, null], 'the folder beside it lists the one started there');
    if (process.platform !== 'win32') {
      const link = path.join(work, 'proj-link');
      fs.symlinkSync(proj, link);
      eq(await rows([link]), [[link, ''], [link, ''], null, null, [path.join(link, '.claude', 'worktrees', 'quick'), 'quick']],
        'a folder given through a link lists them with the folder as the link names it, as the page compares it with the window\'s');
    }
  } finally {
    await engine.dispose();
  }

  /* The folder is kept per project folder, and looked for again once it is gone. */
  const kept = path.join(work, 'kept');
  fs.mkdirSync(kept);
  const file = put(kept, ID(6), user(ID(6), 1, 'six', day(1), kept));
  let reads = 0;
  const read = (d) => { reads++; return fs.readdirSync(d, { withFileTypes: true }); };
  const first = S.startFolderOf(file, { read });
  const firstReads = reads;
  const again = S.startFolderOf(file, { read });
  eq([first, again, firstReads > 0, reads - firstReads], [kept, kept, true, 0], 'the folder of a project folder is found once and kept for the next rows and lists');
  fs.renameSync(kept, path.join(work, 'kept-moved'));
  eq(S.startFolderOf(file, { read }), '', 'a folder kept that is no longer there is looked for again');
};
