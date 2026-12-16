// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The title colours of an earlier extension's own session list in the Codex engine's one-time import (importSessions in
 * src/engines/codex/session-list.js, earlier-colors.js): the extension xnervwang.codex-plus kept them in its VS Code
 * global state under codexPlus.titleColors, which VS Code keeps in a profile's state database (state.vscdb, table
 * ItemTable, under the extension's id). Stand-in databases of the default profile and of another one, with the folder
 * layout VS Code gives them, against the stand-in app-server with test/fake-codex/session-list.js.
 */
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const CREATE = 'create table if not exists ItemTable (key text unique on conflict replace, value blob)';
const PYTHON = 'import json,sqlite3,sys\n'
  + 'c=sqlite3.connect(sys.argv[1])\n'
  + `c.execute("${CREATE}")\n`
  + 'for k,v in json.loads(sys.argv[2]):\n'
  + '    c.execute("insert into ItemTable values (?,?)", (k, v))\n'
  + 'c.commit()\n';
const quote = (v) => `'${String(v).replace(/'/g, "''")}'`;

/* Writes a stand-in VS Code state database with `rows`, [[key, value text]], through python3 or the sqlite3 program;
   whether it could. */
function writeState(file, rows) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  for (const py of process.platform === 'win32' ? ['python', 'python3'] : ['python3', 'python']) {
    try { execFileSync(py, ['-I', '-c', PYTHON, file, JSON.stringify(rows)], { stdio: 'ignore', timeout: 20000 }); return true; } catch (_) { /* another way */ }
  }
  const sql = [CREATE, ...rows.map(([k, v]) => `insert into ItemTable values (${quote(k)}, ${quote(v)})`)].join(';\n');
  try { execFileSync('sqlite3', [file], { input: `${sql};\n`, stdio: ['pipe', 'ignore', 'ignore'], timeout: 20000 }); return true; } catch (_) { return false; }
}

module.exports = async ({ eq, bad, note, tmp, root }) => {
  const dir = path.join(root, 'src', 'engines', 'codex');
  const { createEngine } = require(path.join(dir, 'index.js'));
  const fake = path.join(root, 'test', 'fake-codex-app-server.js');
  const extra = path.join(root, 'test', 'fake-codex', 'session-list.js');

  const top = tmp('codex-earlier-colors');
  const proj = path.join(top, 'proj');
  const other = path.join(top, 'other');
  fs.mkdirSync(proj, { recursive: true });
  fs.mkdirSync(other, { recursive: true });
  const PINNED = '01984de2-8f74-7c91-a3b2-5c5e937cf318';
  const id = (n) => `01a2cccc-0000-7000-8000-${String(n).padStart(12, '0')}`;
  const U1 = id(1), AR = id(2), GR = id(3), PN = id(4), U2 = id(5), U3 = id(6), OUT = id(7);
  const t = (n, cwd, more = {}) => ({ id: n, sessionId: n, preview: `Thread ${n.slice(-2)}`, name: null, cwd, createdAt: 1797000000, updatedAt: 1797000100 + Number(n.slice(-2)),
    recencyAt: 1797000090, status: { type: 'notLoaded' }, source: 'vscode', modelProvider: 'test', model: 'gpt-test', ...more });
  const fixture = {
    threads: [
      t(U1, proj), t(AR, proj, { archived: true }), t(GR, proj, { section: { id: 'sec-1', name: 'Parser work', appearance: null } }),
      t(PN, proj, { section: { id: PINNED, name: 'Pinned', appearance: null } }), t(U2, proj), t(U3, proj), t(OUT, other),
    ],
    readStates: {},
    turns: {},
    sections: [{ id: PINNED, name: 'Pinned', appearance: null }, { id: 'sec-1', name: 'Parser work', appearance: null }],
  };
  for (const th of fixture.threads) fixture.turns[th.id] = [{ id: `turn-${th.updatedAt}`, status: 'completed', startedAt: th.updatedAt - 10, completedAt: th.updatedAt, items: [] }];
  const file = path.join(top, 'threads.json');
  fs.writeFileSync(file, JSON.stringify(fixture));
  const home = path.join(top, 'codex-home');
  fs.mkdirSync(home, { recursive: true });
  const env = { FAKE_CODEX_EXTRA: extra, FAKE_CODEX_THREADS: file, FAKE_CODEX_LOG: path.join(top, 'requests.jsonl'), CODEX_HOME: home };

  /* VS Code's User folder: the default profile's global storage folder holds every extension's own folder and the
     default profile's state database; another profile's is under profiles/. */
  const user = path.join(top, 'User');
  const globalStorage = path.join(user, 'globalStorage');
  const storageDir = path.join(globalStorage, 'xnervwang.agent-tower', 'codex');
  fs.mkdirSync(storageDir, { recursive: true });
  const state = (colors, more = {}) => JSON.stringify({ 'codexPlus.patchRemoved': true, ...more, 'codexPlus.titleColors': colors });
  const wrote = writeState(path.join(globalStorage, 'state.vscdb'), [
    ['xnervwang.codex-plus', state({ [U1]: 'red', [AR]: 'purple', [GR]: 'blue', [U2]: 'not-a-colour', [OUT]: 'green' })],
    ['xnervwang.other-extension', state({ [U3]: 'yellow' })],
    ['workbench.panel.width', '300'],
  ]) && writeState(path.join(user, 'profiles', '-6a1b2c3d', 'globalStorage', 'state.vscdb'), [
    ['xnervwang.codex-plus', state({ [PN]: 'cyan', [GR]: 'pink' })],
  ]);
  if (!wrote) { note('the import of an earlier list\'s title colours needs python3 or sqlite3 to write a state database, and neither is here'); return; }

  const start = (ctx) => createEngine({ listReuseMs: 0, channels: () => [{ name: 'Test', program: process.execPath, args: [fake], env }],
    env: { ...process.env, CODEX_HOME: home }, hostPid: 1, log: () => {}, ...ctx });
  const engine = start({ storageDir });
  try {
    const got = await engine.importSessions({ folders: [proj] });
    eq(Object.entries((got && got.colors) || {}).sort(), [[U1, 'red'], [AR, 'purple'], [GR, 'blue'], [PN, 'cyan']].sort(),
      'the import brings the title colours the earlier list kept in its global state for the conversations of the folders: archived, grouped and pinned ones too, the other profile\'s as well, the default profile\'s winning for one coloured in both; not a name that is no title colour, nor another extension\'s state, nor a conversation outside the folders');
    eq(got && [got.archived, got.groups, got.pinned], [[{ sessionId: AR, at: 0 }], [{ name: 'Parser work', sessionIds: [GR] }], [PN]],
      'the rest of the import is as without them');
  } catch (e) { bad(`import with an earlier list's colours: ${(e && e.stack) || e}`); } finally { await engine.dispose(); }

  /* A storage folder that is not in a global storage folder, as a conversation host's own data folder when the window
     gave none: no database is looked for. */
  const elsewhere = start({ storageDir: path.join(top, 'host-data', 'codex') });
  try {
    const got = await elsewhere.importSessions({ folders: [proj] });
    eq(got && got.colors, {}, 'without a VS Code global storage folder above the engine\'s storage folder, the import has no colours');
  } catch (e) { bad(`import without a global storage folder: ${(e && e.stack) || e}`); } finally { await elsewhere.dispose(); }

  /* The reading on its own: a database whose entry is not JSON, or has no colours, gives none. */
  let earlier = null;
  try { earlier = require(path.join(dir, 'earlier-colors.js')); } catch (e) { bad(`earlier-colors.js: ${e.message}`); return; }
  eq([...earlier.COLORS], [...require(path.join(dir, '..', '..', 'session-store.js')).COLORS], 'the colours it takes are the ones the shared session list knows');
  const bare = path.join(top, 'User2');
  const bareStorage = path.join(bare, 'globalStorage', 'xnervwang.agent-tower', 'codex');
  fs.mkdirSync(bareStorage, { recursive: true });
  eq(await earlier.colorsBefore(bareStorage), {}, 'a global storage folder without a state database gives no colours');
  writeState(path.join(bare, 'globalStorage', 'state.vscdb'), [['xnervwang.codex-plus', '{not json']]);
  writeState(path.join(bare, 'profiles', 'p2', 'globalStorage', 'state.vscdb'), [['xnervwang.codex-plus', JSON.stringify({ 'codexPlus.titleColors': ['red'] })]]);
  eq(await earlier.colorsBefore(bareStorage), {}, 'an entry that is not JSON, or whose colours are not a map, gives none');
  eq([await earlier.colorsBefore(''), await earlier.colorsBefore(undefined)], [{}, {}], 'no storage folder gives no colours');
};
