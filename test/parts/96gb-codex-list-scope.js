// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * For which rows of a Codex listing the engine fetches more (src/engines/codex/index.js listWith, session-list.js
 * inWindow). Besides the window's folders, the list asks Codex for the machine's newest conversations, and parts of the
 * engine may fetch more for a row: its questions (thread/items/list) and its turns (thread/turns/list) as it lists it,
 * and its goal (thread/goal/get) once the session list has its row on the screen. A row from a folder outside the
 * window gets none of that and is left out of the listing. For a
 * row whose listed folder is gone, the engine first reads where it went on (thread/read), and the row then counts as of
 * that folder in later listings too. A listing with no folders gives every row. The app-server is
 * test/fake-codex-app-server.js with test/fake-codex/list-scope.js.
 */
const fs = require('fs');
const path = require('path');
const { readJsonLines } = require('../lib/jsonl');
const { fakePid } = require('../lib/fake-pids');

module.exports = async ({ eq, bad, tmp, root }) => {
  const { createEngine } = require(path.join(root, 'src', 'engines', 'codex', 'index.js'));
  const fake = path.join(root, 'test', 'fake-codex-app-server.js');
  const extra = path.join(root, 'test', 'fake-codex', 'list-scope.js');
  const home = tmp('cls-codex-home');
  const top = fs.realpathSync(tmp('cls-folders'));
  const work = path.join(top, 'work');
  const sub = path.join(work, 'sub');
  const other = path.join(top, 'other');
  fs.mkdirSync(sub, { recursive: true });
  fs.mkdirSync(other);
  const proc = tmp('cls-proc');
  fs.writeFileSync(path.join(proc, 'locks'), '');
  const log = path.join(tmp('cls-fake'), 'requests.jsonl');
  const id = (n) => `01a2cccc-0000-7000-8000-0000000000${n}`;
  const IN = id('a1'), SUB = id('a2'), OUT = id('a3'), GONE_IN = id('a4'), GONE_OUT = id('a5');
  const scope = { threads: [{ id: IN, cwd: work }, { id: SUB, cwd: sub }, { id: OUT, cwd: other },
    { id: GONE_IN, cwd: path.join(top, 'gone-a') }, { id: GONE_OUT, cwd: path.join(top, 'gone-b') }],
  moved: { [GONE_IN]: work, [GONE_OUT]: other } };
  const e = createEngine({
    log: () => {},
    channels: () => [{ name: 'Test', program: process.execPath, args: [fake], env: { FAKE_CODEX_LOG: log, CODEX_HOME: home, FAKE_CODEX_EXTRA: extra, FAKE_CODEX_SCOPE: JSON.stringify(scope) } }],
    env: { ...process.env, CODEX_HOME: home }, storageDir: tmp('cls-store'), proc, hostPid: fakePid(10), home: tmp('cls-user'), version: '9.9.9', listReuseMs: 0, quietListMs: 0,
  });
  const asked = (thread) => {
    const out = {};
    let all = [];
    try { all = readJsonLines(log); } catch (_) { all = []; }
    for (const r of all) if (r.params && r.params.threadId === thread) out[r.method] = (out[r.method] || 0) + 1;
    return out;
  };
  const PER_ROW = ['thread/items/list', 'thread/goal/get', 'thread/turns/list'];
  const perRow = (thread) => PER_ROW.filter((m) => asked(thread)[m] > 0);
  try {
    const rows = await e.listSessions({ folders: [work], hostPid: fakePid(10) });
    eq(rows.map((r) => [r.id, r.cwd]).sort(), [[IN, work], [SUB, sub], [GONE_IN, work]].sort(),
      'a listing for a window gives the rows of its folders and those below them, and a row whose folder is gone but that went on in one of them');
    eq([perRow(OUT), asked(OUT)['thread/read'] || 0], [[], 0],
      'nothing more is read for a row from a folder outside the window, though it is among the machine\'s newest');
    eq([asked(GONE_OUT)['thread/read'], perRow(GONE_OUT)], [1, []],
      'for one whose folder is gone, thread/read finds where it went on, and nothing more is read once that is outside the window');
    eq([perRow(IN), perRow(GONE_IN).includes('thread/goal/get'), perRow(GONE_IN).includes('thread/items/list')], [PER_ROW.filter((m) => m !== 'thread/goal/get'), false, true],
      'the window\'s rows get their usual reads, including one that went on in the window\'s folder, and no goal read as they are listed');
    await e.goalsOnScreen([IN, GONE_IN], String(fakePid(10)));
    await e._goalReads();
    eq([perRow(IN), perRow(GONE_IN).includes('thread/goal/get'), perRow(OUT), perRow(GONE_OUT)], [PER_ROW, true, [], []],
      'once their rows are on the screen their goals are read, and still nothing for the rows outside the window');
    /* The next listing remembers which folder those two moved to (index.js folderOf). */
    const next = await e.listSessions({ folders: [work], hostPid: fakePid(10) });
    eq([next.map((r) => r.id).sort(), asked(GONE_IN)['thread/turns/list'] > 0, perRow(GONE_OUT), asked(GONE_OUT)['thread/read']], [[IN, SUB, GONE_IN].sort(), true, [], 1],
      'the next listing reads the turns of the one that went on in the window\'s folder too, and still nothing for the other, whose folder is not read again');
    const all = await e.listSessions({ hostPid: fakePid(10) });
    eq(all.map((r) => r.id).sort(), [IN, SUB, OUT, GONE_IN, GONE_OUT].sort(), 'a listing with no folders, as the conversation host\'s own parts ask, gives every row');
  } catch (x) { bad(`which rows are read for: ${(x && x.stack) || x}`); }
  try { await e.dispose(); } catch (_) { /* gone */ }
};
