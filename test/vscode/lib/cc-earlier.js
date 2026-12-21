// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Stand-in data for the cc-earlier-lists step of the core window test (steps/cc-earlier-lists.js): seven Claude Code
 * conversations in a project folder of their own, their transcripts in the window's Claude Code folder
 * (<home>/.claude), and what each earlier session list kept for them, where that list keeps it in the window's User
 * folder: Claude Code Plus's title colours and pins in its global storage folder (session-colors.json,
 * session-pins.json), and, in Claude Code's global state in the default profile's state database, its archive, the
 * project's groups (one of them folded) and its unread marks (src/engines/claude/earlier-lists.js); and in the
 * workspace state of the project folder, the conversations Agent Plus's list and Claude Code Plus's listed as recently
 * closed there (src/earlier-closed.js). The ids are made up.
 *
 *   seed({ home, user, folder })   writes them before the window opens: { ids, titles, group, folded, by, files, closed },
 *                                  `by` naming what wrote the state database ('' when nothing here could), `files` the
 *                                  sha256 of each of Claude Code Plus's files, for unchanged(), and `closed` { ids,
 *                                  dirs, by }: the ids closed, newest first, the workspace storage folders written and
 *                                  what wrote them
 *   storageOf(user, folder)        the workspace storage folder VS Code made for the window on `folder`, '' for none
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

/*
 * The workspace storage folders VS Code may give a window on the local folder `folder`: the md5 of the folder's path
 * with, as extra salt, its inode number on Linux and its birth time in milliseconds on macOS and Windows
 * (getSingleFolderWorkspaceIdentifier in VS Code's src/vs/platform/workspaces/node/workspaces.ts). The path as given
 * and its real path, and on Windows each with its drive letter in either case, since VS Code may take any of them.
 */
function workspaceDirs(user, folder) {
  const out = new Set();
  const paths = new Set([path.resolve(folder), fs.realpathSync(folder)]);
  if (process.platform === 'win32') for (const p of [...paths]) { paths.add(p.charAt(0).toLowerCase() + p.slice(1)); paths.add(p.charAt(0).toUpperCase() + p.slice(1)); }
  for (const p of paths) {
    const st = fs.statSync(p);
    const salt = process.platform === 'linux' ? st.ino : process.platform === 'darwin' ? st.birthtime.getTime() : Math.floor(st.birthtimeMs);
    out.add(path.join(user, 'User', 'workspaceStorage', crypto.createHash('md5').update(p).update(salt ? String(salt) : '').digest('hex')));
  }
  return [...out];
}

/* The workspace storage folder whose workspace.json names `folder`. */
function storageOf(user, folder) {
  const root = path.join(user, 'User', 'workspaceStorage');
  const want = new Set([path.resolve(folder), fs.realpathSync(folder)].map((p) => p.replace(/\\/g, '/').toLowerCase()));
  for (const d of fs.existsSync(root) ? fs.readdirSync(root) : []) {
    try {
      const w = JSON.parse(fs.readFileSync(path.join(root, d, 'workspace.json'), 'utf8'));
      const p = decodeURIComponent(String(w.folder || '').replace(/^file:\/\//, '')).replace(/^\/([A-Za-z]:)/, '$1').replace(/\\/g, '/').toLowerCase();
      if (want.has(p)) return path.join(root, d);
    } catch (_) { /* not a workspace's */ }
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
  /* Agent Plus's list kept its closings as [{ k, s, id, title, where, at }], Claude Code Plus's as [{ id, at }]. */
  const dirs = workspaceDirs(user, folder);
  let closedBy = '';
  for (const d of dirs) {
    const db = path.join(d, 'state.vscdb');
    closedBy = writeState(db, 'xnervwang.agent-plus', JSON.stringify({ 'agentPlus.sessions.closed': [{ k: JSON.stringify(['claude-code', IDS.grouped]), s: 'claude-code',
      id: IDS.grouped, title: TITLES.grouped, where: 'tab', at: now - 2 * 60e3 }] })) && writeState(db, 'xnervwang.claude-code-plus', JSON.stringify({ 'cce.recentClosed': [{ id: IDS.pinned, at: now - 60e3 }] }));
  }
  return { ids: IDS, titles: TITLES, group: GROUP, folded: FOLDED, by, files: { [colours]: sha(colours), [pins]: sha(pins) },
    closed: { ids: [IDS.pinned, IDS.grouped], dirs, by: closedBy } };
}

const unchanged = (files) => Object.entries(files).filter(([f, h]) => { try { return sha(f) !== h; } catch (_) { return true; } }).map(([f]) => f);

module.exports = { seed, unchanged, storageOf, IDS, TITLES, GROUP, FOLDED };
