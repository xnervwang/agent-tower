// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Claude Code conversation whose transcript is in two project folders (src/engines/claude/sessions.js liveCopy,
 * folderOfCopy). Claude Code resumes a conversation only from the project folder named after the real path of the
 * folder its process starts in, and writes on there; a conversation continued from another folder keeps a copy in the
 * project folder it left, and that copy falls behind. The list's row and title, the transcript the engine reads, and
 * the folder the conversation's program starts in are those of the copy whose newest record is the latest, whichever
 * folder the page asks for and whichever copy was modified last. Against a stand-in program that keeps its transcript
 * in the project folder of its working folder, as Claude Code does (96r-engine-claude-fork.js forkingProgram), with
 * made-up ids and folders.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, tmp, root }) => {
  const S = require(path.join(root, 'src', 'engines', 'claude', 'sessions.js'));
  const B = require(path.join(root, 'src', 'engines', 'claude', 'background.js'));
  const { createEngine } = require(path.join(root, 'src', 'engines', 'claude', 'index.js'));
  const { forkingProgram } = require('./96r-engine-claude-fork.js');
  const ID = (n) => `${String(n).padStart(8, '0')}-7777-4888-8999-${String(n).padStart(12, '0')}`;
  const U = (n) => `${String(n).padStart(8, '0')}-aaaa-4bbb-8ccc-${String(n).padStart(12, '0')}`;
  const at = (day, s) => `2026-${day}T10:00:${String(s).padStart(2, '0')}.000Z`;
  const line = (o) => JSON.stringify(o) + '\n';
  const user = (id, n, parent, text, when, cwd) => line({ parentUuid: parent ? U(parent) : null, isSidechain: false, cwd, sessionId: id, version: '2.1.346',
    entrypoint: 'cli', type: 'user', message: { role: 'user', content: text }, uuid: U(n), timestamp: when, origin: { kind: 'human' } });
  const reply = (id, n, parent, text, when, cwd) => line({ parentUuid: U(parent), isSidechain: false, cwd, sessionId: id, version: '2.1.346', entrypoint: 'cli',
    type: 'assistant', message: { role: 'assistant', model: 'claude-fake-1', content: [{ type: 'text', text }], stop_reason: 'end_turn' }, uuid: U(n), timestamp: when });
  const titled = (id, t) => line({ type: 'custom-title', customTitle: t, sessionId: id });
  const real = (d) => fs.realpathSync(d);
  const withTimeout = (p, ms, what) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error(`${what} timed out`)), ms))]);
  const recordsOf = (f) => fs.readFileSync(f, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
  const textOf = (r) => (typeof r.message.content === 'string' ? r.message.content : r.message.content.map((b) => b.text || '').join(''));

  const work = real(tmp('copies-work'));
  const alpha = path.join(work, 'alpha'), beta = path.join(work, 'beta');
  const job = path.join(alpha, 'scratch', 'job'), sub = path.join(beta, 'src');
  for (const d of [alpha, beta, job, sub]) fs.mkdirSync(d, { recursive: true });
  const config = tmp('copies-config');
  const env = { ...process.env, CLAUDE_CONFIG_DIR: config };
  const projectOf = (dir) => path.join(config, 'projects', S.projectName(dir));
  const put = (dir, id, text, mtime) => {
    fs.mkdirSync(projectOf(dir), { recursive: true });
    const f = path.join(projectOf(dir), `${id}.jsonl`);
    fs.writeFileSync(f, text);
    if (mtime) fs.utimesSync(f, mtime / 1000, mtime / 1000);
    return f;
  };

  /* The conversation began in alpha and went on in beta, where its shell has since moved to a folder under alpha; its
     copy in alpha was renamed afterwards, which left that copy the one modified last. */
  const id = ID(1);
  const head = user(id, 1, 0, 'start here', at('10-01', 1), alpha) + reply(id, 2, 1, 'Started.', at('10-01', 2), alpha);
  const live = put(beta, id, head + user(id, 3, 2, 'go on', at('12-10', 1), beta) + reply(id, 4, 3, 'Going on.', at('12-10', 2), job) + titled(id, 'Live title'),
    Date.parse(at('12-10', 3)));
  const stale = put(alpha, id, head + titled(id, 'Old title'), Date.parse(at('12-11', 0)));
  const staleText = fs.readFileSync(stale, 'utf8');
  /* A conversation of beta alone, whose shell moved to a folder below beta. */
  const id3 = ID(3);
  const below = put(beta, id3, user(id3, 1, 0, 'in beta', at('12-01', 1), beta) + reply(id3, 2, 1, 'Moved down.', at('12-01', 2), sub));

  const fake = path.join(tmp('copies-fake'), 'forking-claude.js');
  fs.writeFileSync(fake, `'use strict';\n(${forkingProgram.toString()})();\n`);
  const log = path.join(tmp('copies-log'), 'starts.jsonl');
  const channels = () => [{ name: 'Fake', program: process.execPath, args: [fake], env: { FAKE_FORK_LOG: log } }];
  const engine = createEngine({ env, storageDir: tmp('copies-store'), channels, log: () => {} });
  try {
    const rowsOf = (rows, which) => rows.filter((r) => r.id === which).map((r) => [r.title, r.cwd]);
    eq(rowsOf(await engine.listSessions(), id), [['Live title', beta]],
      'the list of all conversations has one row for it, with the title of its live copy and the folder that copy goes on in');
    eq([rowsOf(await engine.listSessions({ folders: [beta] }), id), rowsOf(await engine.listSessions({ folders: [alpha] }), id)], [[['Live title', beta]], []],
      'the folder the live copy goes on in lists it; the folder whose project folder holds the stale copy does not');

    const c = await engine.session(id, { cwd: alpha });
    const startsIn = real(c.cwd);
    await withTimeout(c.send('next'), 20000, 'a message to the conversation');
    const added = recordsOf(live).filter((r) => r.type === 'user').pop();
    eq([startsIn, textOf(added), added.cwd, fs.readFileSync(stale, 'utf8') === staleText], [beta, 'next', beta, true],
      'opened with the stale copy\'s folder, its program starts in the folder of the live copy and goes on in that copy; the stale copy is left as it was');
    eq((await c.history()).filter((x) => x.type === 'userMessage').map((x) => x.text), ['start here', 'go on', 'next'], 'its replay is the live copy\'s');

    const d = await engine.session(id3, { cwd: sub });
    const downIn = real(d.cwd);
    await withTimeout(d.send('again'), 20000, 'a message to the conversation of beta');
    const more = recordsOf(below).filter((r) => r.type === 'user').pop();
    eq([downIn, textOf(more), more.cwd], [beta, 'again', beta],
      'a conversation whose shell moved below its folder is started in that folder, the one its project folder is named after');
  } finally {
    await engine.dispose();
  }

  /* How the copy is chosen, and the folder it is resumed from. */
  eq([S.liveCopy([stale, live]), S.liveCopy([live, stale]), S.transcriptOf(id, { env })], [live, live, live],
    'of two copies, the one whose newest record is the latest is the one the conversation goes on in, though the other was modified last');
  eq(S.transcriptOf(id, { cwd: alpha, env }), stale, 'a program started in a folder resumes the copy in that folder\'s project folder, so that copy is its transcript');
  const id2 = ID(2);
  const same = user(id2, 1, 0, 'same', at('11-01', 1), alpha) + reply(id2, 2, 1, 'Same.', at('11-01', 2), alpha);
  const older = put(alpha, id2, same, Date.parse(at('11-02', 0))), newer = put(beta, id2, same, Date.parse(at('11-03', 0)));
  eq([S.liveCopy([older, newer]), S.liveCopy([newer, older])], [newer, newer], 'copies whose newest records are as late go by when each was last modified');
  eq([S.folderOfCopy(live, { hints: [alpha, job] }), S.folderOfCopy(below, { hints: [sub] })], [beta, beta],
    'the folder a copy is resumed from is the one its project folder is named after: above a folder given, else read back from the name along the folders there are');
  const cut = path.join(config, 'projects', `${S.projectName(path.join(work, 'x'.repeat(240)))}`.slice(0, 200) + '-1a2b3c');
  fs.mkdirSync(cut, { recursive: true });
  eq(S.folderOfCopy(path.join(cut, `${ID(4)}.jsonl`), { hints: [] }), '', 'a project folder whose name was cut names no folder that can be found from it');
  eq(B.transcriptIn(config, id), live, 'a `claude --bg` session\'s transcript is its live copy too');
  if (process.platform !== 'win32') {
    /* A project folder under the name of the link, as a program that took the link's path would have made. */
    const link = path.join(work, 'beta-link');
    fs.symlinkSync(beta, link);
    put(link, id, head, Date.parse(at('12-12', 0)));
    eq(S.transcriptOf(id, { cwd: link, env }), live, 'a folder reached through a link resumes the copy of its real path\'s project folder, where Claude Code keeps it');
  }
};
