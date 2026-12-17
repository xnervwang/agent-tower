// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The stand-in data of ui.js's step cc-earlier-lists: seven Claude Code conversations in a project folder of their own,
 * their transcripts in the window's Claude Code folder (<home>/.claude), and what each earlier session list kept for
 * them, where that list keeps it in the window's User folder: Claude Code Plus's title colours and pins in its global
 * storage folder (session-colors.json, session-pins.json), and, in Claude Code's global state in the default profile's
 * state database, its archive, the project's groups (one of them folded) and its unread marks
 * (src/engines/claude/earlier-lists.js). The ids are made up.
 *
 *   seed({ home, user, folder })   writes them before the window opens: { ids, titles, group, folded, by, files }, `by` naming
 *                                  what wrote the state database ('' when nothing here could), `files` the sha256 of
 *                                  each of Claude Code Plus's files, for unchanged()
 *   unchanged(files)               the files in `files` whose bytes have changed since they were written
 */
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const REPO = path.join(__dirname, '..', '..', '..');
const sessions = require(path.join(REPO, 'src', 'engines', 'claude', 'sessions.js'));
const { scopeOf } = require(path.join(REPO, 'src', 'engines', 'claude', 'earlier-lists.js'));

const ID = (n) => `cceaf00${n}-0000-4000-8000-00000000000${n}`;
const IDS = Object.freeze({ coloured: ID(1), pinned: ID(2), grouped: ID(3), archived: ID(4), renamed: ID(5), unread: ID(6), folded: ID(7) });
const TITLES = Object.freeze({
  coloured: 'Coloured red in Claude Code Plus', pinned: 'Pinned in Claude Code Plus', grouped: 'Grouped in Claude Code',
  archived: 'Archived in Claude Code', renamed: 'Renamed in Claude Code Plus', unread: 'Unread in Claude Code',
  folded: 'In a group folded in Claude Code',
});
const GROUP = 'Release work';
const FOLDED = 'Folded in Claude Code';
const TABLE = 'CREATE TABLE IF NOT EXISTS ItemTable (key TEXT UNIQUE ON CONFLICT REPLACE, value BLOB)';

const sha = (f) => crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
const put = (file, text) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text); };
const line = (o) => JSON.stringify(o) + '\n';

/* Writes `value` under `key` in the state database `file`, through node:sqlite or a Python with sqlite3: which did it,
   or ''. */
function writeState(file, key, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  try {
    const { DatabaseSync } = require('node:sqlite');
    const db = new DatabaseSync(file);
    db.exec(TABLE);
    db.prepare('INSERT OR REPLACE INTO ItemTable (key, value) VALUES (?, ?)').run(key, value);
    db.close();
    return 'node:sqlite';
  } catch (_) { /* this Node has no node:sqlite */ }
  const py = ['import sqlite3, sys', 'db = sqlite3.connect(sys.argv[1])', `db.execute(${JSON.stringify(TABLE)})`,
    "db.execute('INSERT OR REPLACE INTO ItemTable (key, value) VALUES (?, ?)', (sys.argv[2], sys.argv[3]))", 'db.commit()', 'db.close()'].join('\n');
  for (const exe of process.platform === 'win32' ? ['python', 'py'] : ['python3', 'python']) {
    const r = spawnSync(exe, ['-c', py, file, key, value], { encoding: 'utf8' });
    if (r.status === 0) return exe;
  }
  return '';
}

function seed({ home, user, folder }) {
  fs.mkdirSync(folder, { recursive: true });
  fs.writeFileSync(path.join(folder, 'notes.txt'), 'A file of the project.\n');
  const dir = path.join(home, '.claude', 'projects', sessions.projectName(folder));
  const now = Date.now();
  Object.keys(IDS).forEach((k, i) => {
    const id = IDS[k], at = new Date(now - (i + 1) * 3600e3).toISOString();
    const first = `${id.slice(0, 8)}-aaaa-4aaa-8aaa-000000000001`;
    put(path.join(dir, `${id}.jsonl`), line({ parentUuid: null, isSidechain: false, cwd: folder, sessionId: id, version: '2.1.346', entrypoint: 'cli', type: 'user',
      message: { role: 'user', content: k === 'renamed' ? 'The first prompt, before the rename' : TITLES[k] }, uuid: first, timestamp: at, origin: { kind: 'human' } })
      + line({ parentUuid: first, isSidechain: false, cwd: folder, sessionId: id, version: '2.1.346', entrypoint: 'cli', type: 'assistant',
        message: { role: 'assistant', model: 'claude-fake-1', content: [{ type: 'text', text: 'Done.' }], stop_reason: 'end_turn' },
        uuid: `${id.slice(0, 8)}-aaaa-4aaa-8aaa-000000000002`, timestamp: at })
      /* A rename in Claude Code Plus's list goes through Claude Code's panel, which writes it into the transcript. */
      + (k === 'renamed' ? line({ type: 'custom-title', customTitle: TITLES.renamed, sessionId: id }) : ''));
  });
  const plus = path.join(user, 'User', 'globalStorage', 'xnervwang.claude-code-plus');
  const colours = path.join(plus, 'session-colors.json'), pins = path.join(plus, 'session-pins.json');
  put(colours, JSON.stringify({ colors: { [IDS.coloured]: 'red', [IDS.renamed]: 'not-a-colour' } }, null, 1) + '\n');
  put(pins, JSON.stringify({ pinned: [IDS.pinned], times: {} }, null, 1) + '\n');
  /* Claude Code keeps unread marks as session keys: a conversation's id, or remote: and the id for a cloud one. */
  const state = { hiddenSessionIds: [IDS.archived],
    [`sessionGroups:${scopeOf(folder)}`]: [{ id: 'g-1', name: GROUP, collapsed: false, sessionIds: [IDS.grouped] }, { id: 'g-2', name: FOLDED, collapsed: true, sessionIds: [IDS.folded] }],
    [`sessionUnread:${scopeOf(folder)}`]: [`remote:${IDS.coloured}`, IDS.unread] };
  const by = writeState(path.join(user, 'User', 'globalStorage', 'state.vscdb'), 'anthropic.claude-code', JSON.stringify(state));
  return { ids: IDS, titles: TITLES, group: GROUP, folded: FOLDED, by, files: { [colours]: sha(colours), [pins]: sha(pins) } };
}

const unchanged = (files) => Object.entries(files).filter(([f, h]) => { try { return sha(f) !== h; } catch (_) { return true; } }).map(([f]) => f);

module.exports = { seed, unchanged, IDS, TITLES, GROUP, FOLDED };
