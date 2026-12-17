// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A long Codex conversation opened again, read from its end as Codex's panel reads it: thread/turns/list newest first,
 * five turns at a time. The replay holds the newest turns after an earlierHistory event, and history({ before }) gives
 * the turns before that point, five at a time, until the first; a review's own turn, kept just before the turn that
 * asked for it, stays with that turn at a page's edge; an engine that did not read the conversation itself finds the
 * same page from the place alone; a page given once is not given again. A short conversation, and one whose cursors
 * name no place, are read whole as before. A fork's row "Continued from chat" is in the page that holds its first own
 * turn (forked.js). Against the stand-in app-server with test/fake-codex/longhist.js.
 */
const path = require('path');
const { readJsonLines } = require('../lib/jsonl');

module.exports = async ({ eq, bad, tmp, root }) => {
  const dir = path.join(root, 'src', 'engines', 'codex');
  const fake = path.join(root, 'test', 'fake-codex-app-server.js');
  const extra = path.join(root, 'test', 'fake-codex', 'longhist.js');
  const { LONG, SHORT, PLAIN } = require(extra);
  const { createEngine } = require(path.join(dir, 'index.js'));
  const log = path.join(tmp('codex-longhist-log'), 'requests.jsonl');
  const home = tmp('codex-longhist-home');
  const engineWith = () => createEngine({ home, channels: () => [{ name: 'Test', program: process.execPath, args: [fake], env: { FAKE_CODEX_EXTRA: extra, FAKE_CODEX_LOG: log } }], env: process.env });
  const requests = () => readJsonLines(log);
  const users = (evs) => evs.filter((e) => e.type === 'userMessage').map((e) => e.text);
  const head = (evs) => (evs[0] && evs[0].type === 'earlierHistory' ? evs[0].before : null);
  const section = async (name, fn) => { try { await fn(); } catch (e) { bad(`${name} threw: ${(e && e.stack) || e}`); } };
  const range = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => `Message ${a + i}`);

  let firstBefore = null;
  let secondBefore = null;
  await section('a long conversation read from its end', async () => {
    const engine = engineWith();
    try {
      const conv = await engine.session(LONG, { cwd: '/w' });
      const from = requests().length;
      const replay = await conv.history();
      firstBefore = head(replay);
      eq([typeof firstBefore, Number.isInteger(firstBefore)], ['number', true], 'the replay of a long conversation begins with an earlierHistory event: it has turns before the ones given');
      eq(users(replay), range(19, 23), 'it holds the newest five turns, as Codex\'s panel shows a long conversation opened again');
      const asked = requests().slice(from).filter((r) => r.method === 'thread/turns/list' || (r.method === 'thread/read' && r.params.includeTurns));
      eq([asked.some((r) => r.params.sortDirection === 'desc' && r.params.limit === 5 && r.params.itemsView === 'full'),
        asked.some((r) => r.method === 'thread/read' || r.params.sortDirection !== 'desc')],
      [true, false], 'read with thread/turns/list newest first, five turns a page, and not whole');
      const start = replay.findIndex((e) => e.type === 'turnStart' && /turn-19$/.test(e.turnId));
      const end = replay.findIndex((e, i) => i > start && e.type === 'turnEnd');
      const inner = replay.findIndex((e) => e.type === 'text' && e.delta === 'Inner reply');
      eq([start >= 0, inner > start && inner < end, replay.some((e) => e.type === 'turnStart' && /review$/.test(e.turnId))], [true, true, false],
        'the review\'s own turn kept just before the oldest turn given goes with it, inside the turn that asked for it');

      const pages = [];
      let before = firstBefore;
      for (let i = 0; i < 10 && before !== null; i++) {
        const got = await conv.history({ before });
        pages.push(users(got));
        if (i === 0) secondBefore = head(got);
        before = head(got);
      }
      eq(pages, [range(14, 18), range(9, 13), range(4, 8), range(1, 3)], 'history({ before }) gives the five turns before each place, the last page without an earlierHistory event');
      eq(await conv.history({ before: firstBefore }), [], 'a page given once is not given again');
      conv.dispose();
    } finally { await engine.dispose(); }
  });

  await section('a place read by another engine', async () => {
    const engine = engineWith();
    try {
      const conv = await engine.session(LONG, { cwd: '/w' });
      const got = await conv.history({ before: secondBefore });
      eq([users(got), Number.isInteger(head(got))], [range(9, 13), true], 'an engine that did not read the conversation itself finds the same page from the place alone');
      conv.dispose();
    } finally { await engine.dispose(); }
  });

  await section('short conversations and cursors that name no place', async () => {
    const engine = engineWith();
    try {
      const short = await engine.session(SHORT, { cwd: '/w' });
      const a = await short.history();
      eq([head(a), users(a)], [null, range(1, 3)], 'a conversation of five turns at most is read whole, with no earlierHistory event');
      short.dispose();
      const plain = await engine.session(PLAIN, { cwd: '/w' });
      const b = await plain.history();
      eq([head(b), users(b)], [null, range(1, 12)], 'one whose cursors name no place in the rollout is read whole, as before');
      plain.dispose();
    } finally { await engine.dispose(); }
  });

  await section('the fork\'s row in the page that holds its first own turn', async () => {
    const { firstOwnOf, markFork } = require(path.join(dir, 'forked.js'));
    const turns = Array.from({ length: 12 }, (_, i) => ({ id: `t${i + 1}`, startedAt: 1797000000 + i }));
    const s = { request: async (method, p) => {
      if (method !== 'thread/turns/list') throw new Error(`unexpected ${method}`);
      const at = p.cursor ? Number(p.cursor) : 0;
      const page = turns.slice(at, at + p.limit);
      return { data: page, nextCursor: at + p.limit < turns.length ? String(at + p.limit) : null };
    } };
    const fork = { sourceId: 'src', title: 'The source', sourcePath: '', turnIds: new Set(['t1', 't2', 't3', 't4', 't5', 't6']) };
    const thread = { id: 'fork', forkedFromId: 'src', createdAt: 1797000100 };
    eq(await firstOwnOf(s, thread, fork), 't7', 'its first own turn of all is the first whose id its source does not have');
    const events = (ids) => ids.flatMap((t) => [{ type: 'turnStart', turnId: t }, { type: 'turnEnd', turnId: t }]);
    const rows = (evs) => evs.map((e) => (e.type === 'other' ? 'row' : e.turnId)).filter((x, i, a) => x === 'row' || a.indexOf(x) === i);
    eq(rows(markFork(events(['t8', 't9', 't10', 't11', 't12']), thread, fork, { own: 't7', latest: true })), ['t8', 't9', 't10', 't11', 't12'],
      'the newest page has no row when its first own turn is in an older page');
    eq(rows(markFork(events(['t3', 't4', 't5', 't6', 't7']), thread, fork, { own: 't7', latest: false })), ['t3', 't4', 't5', 't6', 'row', 't7'],
      'the page that holds it has the row before it');
    eq(rows(markFork(events(['t1', 't2']), thread, fork, { own: 't7', latest: false })), ['t1', 't2'], 'an older page has none');
    eq(rows(markFork(events(['t4', 't5', 't6']), thread, fork, { own: '', latest: true })), ['t4', 't5', 't6', 'row'],
      'a fork with no own turn yet has it at the end of the newest page');
    eq(rows(markFork(events(['t1', 't2', 't3']), thread, fork, { own: '', latest: false })), ['t1', 't2', 't3'], 'and not in the older ones');
  });
};
