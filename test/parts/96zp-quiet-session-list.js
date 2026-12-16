// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Codex conversation's row in the session list takes its last reply from the latest turn that said something
 * (src/engines/codex/session-list.js): a turn whose reply after its last tool call is a dash or [[quiet]]
 * (chat/src/host/quiet-turn.js) leaves nothing to read and is passed over, so the list does not mark the conversation
 * unread for it; a row whose turns read are all such turns has no last reply. Its activity still counts that turn.
 * Against the stand-in app-server with test/fake-codex/session-list.js and, in front of it, a part written here that
 * pages thread/turns/list as Codex does, newest first.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, bad, tmp, root }) => {
  const dir = path.join(root, 'src', 'engines', 'codex');
  const { createEngine } = require(path.join(dir, 'index.js'));
  const fake = path.join(root, 'test', 'fake-codex-app-server.js');
  const extra = path.join(root, 'test', 'fake-codex', 'session-list.js');

  const top = tmp('quiet-session-list');
  const proj = path.join(top, 'proj');
  fs.mkdirSync(proj, { recursive: true });
  const home = path.join(top, 'codex-home');
  fs.mkdirSync(home, { recursive: true });
  const file = path.join(top, 'threads.json');
  /* thread/turns/list a page at a time: `limit` turns from `cursor`, with the next page's cursor while there is one. */
  const paging = path.join(top, 'paging-turns.js');
  fs.writeFileSync(paging, [
    "'use strict';",
    "const fs = require('fs');",
    'function handle(method, p, fake) {',
    "  if (method !== 'thread/turns/list') return false;",
    "  const turns = (JSON.parse(fs.readFileSync(process.env.FAKE_CODEX_THREADS, 'utf8')).turns || {})[p.threadId];",
    '  if (!turns) { fake.fail(`no rollout found for thread id ${p.threadId}`); return true; }',
    '  const from = Number(p.cursor) || 0;',
    '  const n = Number(p.limit) || turns.length;',
    '  fake.reply({ data: turns.slice(from, from + n), nextCursor: from + n < turns.length ? String(from + n) : null });',
    '  return true;',
    '}',
    'module.exports = { handle };',
    ''].join('\n'));

  const id = (n) => `01a2eeee-0000-7000-8000-0000000096${String(n).padStart(2, '0')}`;
  let seq = 0;
  const user = (text) => ({ type: 'userMessage', id: `u${++seq}`, content: [{ type: 'text', text }] });
  const said = (text) => ({ type: 'agentMessage', id: `m${++seq}`, text, phase: null });
  const ran = () => ({ type: 'commandExecution', id: `c${++seq}`, command: 'true', cwd: proj, status: 'completed', commandActions: [], aggregatedOutput: '', exitCode: 0 });
  /* A turn that ended at `end` (seconds), the user's message and then `items`; one with no end still runs. */
  const turn = (end, ...items) => ({ id: `turn-${++seq}`, status: end ? 'completed' : 'inProgress', startedAt: (end || 1797009000) - 5, completedAt: end || null,
    items: [user('Check the totals.'), ...items] });
  /* Each conversation's turns, newest first, as thread/turns/list gives them. Codex's summary view keeps a turn's user
     messages and its last reply; the full view keeps every item, its tool calls among them. */
  const cases = {
    dash: [turn(1797001400, said('-')), turn(1797001300, said('Real answer.'))],
    quiet: [turn(1797001400, said('[[quiet]]')), turn(1797001300, said('Real answer.'))],
    summaryAfterCall: [turn(1797001400, said('-')), turn(1797001300, said('Real answer.'))],
    fullAfterCall: [turn(1797001400, said('Looking.'), ran(), said('-')), turn(1797001300, said('Real answer.'))],
    callAfterDash: [turn(1797001400, said('-'), ran()), turn(1797001300, said('Real answer.'))],
    words: [turn(1797001400, said('- one more thing to check')), turn(1797001300, said('Real answer.'))],
    allQuiet: [turn(1797001400, said('-')), turn(1797001300, said('[[quiet]]')), turn(1797001200, said('-'))],
    deep: [turn(1797001900, said('-')), turn(1797001800, said('-')), turn(1797001700, said('[[quiet]]')), turn(1797001600, said('-')),
      turn(1797001500, said('-')), turn(1797001400, said('Real answer.'))],
    running: [turn(0), turn(1797001400, said('-')), turn(1797001300, said('Real answer.'))],
  };
  const names = Object.keys(cases);
  const threads = names.map((name, i) => {
    const ts = cases[name];
    const newest = Math.max(...ts.map((x) => x.completedAt || x.startedAt));
    return { id: id(i + 1), sessionId: id(i + 1), preview: name, name, cwd: proj, createdAt: 1797000000, updatedAt: newest, recencyAt: ts[0].startedAt,
      status: { type: 'notLoaded' }, source: 'vscode', modelProvider: 'test', model: 'gpt-test' };
  });
  const turns = {};
  names.forEach((name, i) => { turns[id(i + 1)] = cases[name]; });
  fs.writeFileSync(file, JSON.stringify({ threads, turns, readStates: {}, sections: [] }));

  const env = { FAKE_CODEX_EXTRA: [paging, extra].join(path.delimiter), FAKE_CODEX_THREADS: file, CODEX_HOME: home };
  const engine = createEngine({ listReuseMs: 0, channels: () => [{ name: 'Test', program: process.execPath, args: [fake], env }], env: { ...process.env, CODEX_HOME: home },
    hostPid: 1, log: () => {} });
  try {
    let rows = [];
    try { rows = await engine.listSessions({ folders: [proj] }); } catch (e) { bad(`listing: ${(e && e.stack) || e}`); return; }
    const byName = new Map(rows.map((r) => [r.title, r]));
    const reply = (name) => { const r = byName.get(name); return r ? r.lastReplyAt : 'not listed'; };
    eq([reply('dash'), reply('quiet')], [1797001300000, 1797001300000],
      'a turn that answered only with a dash, or only with [[quiet]], is not the last reply: the turn before it is');
    eq([reply('summaryAfterCall'), reply('fullAfterCall')], [1797001300000, 1797001300000],
      'nor is one whose reply after its tool call is a dash, read as Codex\'s summary view gives it (its last reply) or with every item');
    eq(reply('callAfterDash'), 1797001400000, 'a turn that ended with a tool call and no reply after it is a reply, as the page shows that call');
    eq(reply('words'), 1797001400000, 'a reply that starts with a dash and says more is the last reply');
    eq(reply('allQuiet'), 0, 'a conversation whose turns read all answered with quiet replies only has no last reply');
    eq(reply('deep'), 1797001400000, 'the turn that said something is looked for past the first page of turns read');
    eq(reply('running'), 1797001300000, 'a turn still running and the quiet one before it are passed over');
    const active = (name) => { const r = byName.get(name); return r ? r.lastActiveAt : 'not listed'; };
    eq([active('dash'), active('allQuiet')], [1797001400000, 1797001400000], 'the quiet turn still counts as when the conversation was last active');
  } finally {
    await engine.dispose();
  }
};
