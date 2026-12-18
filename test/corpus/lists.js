// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The list state of the test corpus (test/corpus/generate.js): what the session lists keep about the conversations,
 * besides the agents' own files, where it can be written without a window.
 *
 *   <home>/.agent-work-plan/session-list/<project key>.json
 *        The session list's record of a project (src/session-store.js), one per folder of the corpus: groups, pins,
 *        title colours, archived conversations and unread marks. Agent Plus's list kept the same file, so this is the
 *        state a project has when Agent Plus's list was in use: its import marks are Agent Plus's own (the source id
 *        alone), and Agent Tower's (agent-tower:<source>, agent-tower-view:<source>) are not there, so Agent Tower
 *        still makes its one import from each agent and from the extensions it replaces.
 *   <home>/.config/Code/User/globalStorage/xnervwang.agent-tower/claude/unsent.json
 *        The Claude Code engine's conversations that were started and sent no message (src/engines/unsent-ids.js):
 *        Claude Code writes no transcript before the first message, so these are known only here.
 *   <home>/.config/Code/User/globalStorage/xnervwang.claude-code-plus/session-pins.json, session-colors.json
 *        Claude Code Plus's pins and title colours (src/engines/claude/earlier-lists.js), which it keeps as files in its
 *        global storage folder. These two and unsent.json are in a VS Code user data folder (.config/Code is VS Code's
 *        default one on Linux): a window run with that folder as --user-data-dir sees them, one run with another sees
 *        none of them.
 *
 * What the extensions keep in VS Code's state database (Claude Code's own archive, groups and unread marks, Codex Plus's
 * title colours, the Recently closed list, the tabs Claude Code's and Codex's panels restore) is not written here:
 * those extensions write it themselves in a window.
 */
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { rng } = require('./words');

const COLORS = ['red', 'blue', 'green', 'yellow', 'purple', 'orange', 'pink', 'cyan'];
/* The list's source id of each agent; OpenCode's conversations are kept under its earlier id until the chat pages
   name the new one (src/source-ids.js), and the list reads either. */
const SOURCE = { claude: 'claude-code', codex: 'codex', opencode: 'opencode-plus' };
const storeKey = (source, id) => JSON.stringify([source, id]);
/* src/session-store.js projectOf() for a window whose first folder is `folder`. */
const projectKey = (folder) => crypto.createHash('sha256').update(`folder:${folder}`).digest('hex').slice(0, 16);

/* Writes `text` to `file`, its modification time `at`, so that a corpus made again is the same to the byte and the time. */
function put(file, text, at) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
  const t = new Date(Math.round(at));
  fs.utimesSync(file, t, t);
}

const inside = (dir, folder) => dir === folder || dir.startsWith(folder.endsWith('/') ? folder : folder + '/');

/*
 * Writes the session list's record of each folder of `folders` for the conversations in `rows` ([{ agent, key, id,
 * kind, folder, updatedAt, archivedAt }], those with an id). Returns [{ folder, file, key, groups: [{ name, keys }],
 * pinned, colors: { key: colour }, archived, unread }], keys being the corpus keys.
 */
function writeStores({ home, folders, rows, seed, now }) {
  const out = [];
  for (const folder of folders) {
    const r = rng(seed, 'lists', folder);
    const mine = rows.filter((c) => c.id && c.kind === 'user' && !c.archivedAt && c.shape !== 'empty' && inside(c.folder, folder))
      .sort((a, b) => b.updatedAt - a.updatedAt);
    const at = now - 3600e3;
    const d = { format: 1, label: path.basename(folder), groups: {}, s: {}, imported: {}, sweepAt: 0, since: now - 30 * 86400e3 };
    for (const a of Object.keys(SOURCE)) d.imported[SOURCE[a]] = at;
    const rec = (c) => (d.s[storeKey(SOURCE[c.agent], c.id)] || (d.s[storeKey(SOURCE[c.agent], c.id)] = {}));
    const taken = new Set();
    const take = (n, from = 0, to = mine.length) => {
      const got = [];
      for (let tries = 0; got.length < n && tries < n * 20 && to > from; tries++) {
        const c = mine[from + Math.floor(r.next() * (to - from))];
        if (!taken.has(c.key)) { taken.add(c.key); got.push(c); }
      }
      return got;
    };
    const summary = { folder, key: projectKey(folder), groups: [], pinned: [], colors: {}, archived: [], unread: [] };
    const recent = Math.min(mine.length, 60);
    /* Groups of recent conversations, in the user's order. */
    for (let g = 0; g < 3 && mine.length > 6; g++) {
      const gid = r.uuid();
      const name = r.title().split(' ').slice(0, 3).join(' ');
      d.groups[gid] = { n: name, o: g + 1, at: at - (3 - g) * 60e3 };
      const members = take(r.int(3, 8), 0, Math.min(mine.length, 200));
      for (const c of members) rec(c).g = [gid, at];
      summary.groups.push({ name, keys: members.map((c) => c.key) });
    }
    /* Pins, among them one in a group. */
    const pins = take(4, 0, recent);
    if (summary.groups.length && summary.groups[0].keys.length) pins.push(mine.find((c) => c.key === summary.groups[0].keys[0]));
    for (const c of pins) { rec(c).p = [true, at]; summary.pinned.push(c.key); }
    /* One conversation of each title colour. */
    for (const color of COLORS) for (const c of take(1, 0, Math.min(mine.length, 300))) { rec(c).c = [color, at]; summary.colors[c.key] = color; }
    /* Archived: older conversations, as the list archives them by hand or by age. */
    const older = mine.filter((c) => now - c.updatedAt > 3 * 86400e3);
    for (const c of older.filter(() => r.chance(0.1)).slice(0, 400)) {
      if (taken.has(c.key)) continue;
      rec(c).a = [true, c.updatedAt + 86400e3, at];
      summary.archived.push(c.key);
    }
    /* Marked unread. */
    for (const c of take(3, 0, recent)) { rec(c).u = [true, at]; summary.unread.push(c.key); }
    const file = path.join(home, '.agent-work-plan', 'session-list', `${summary.key}.json`);
    put(file, JSON.stringify(d) + '\n', now);
    out.push({ ...summary, file });
  }
  return out;
}

/* The VS Code user data folder of the corpus, and the global storage folder of extension `id` in it. */
const userDataOf = (home) => path.join(home, '.config', 'Code');
const globalStorageOf = (home, id) => path.join(userDataOf(home), 'User', 'globalStorage', id);

/* The Claude Code engine's unsent.json for the empty conversations `empty` ([{ id, cwd, at }]). */
function writeUnsent(home, empty, now) {
  if (!empty.length) return '';
  const file = path.join(globalStorageOf(home, 'xnervwang.agent-tower'), 'claude', 'unsent.json');
  const d = {};
  for (const e of empty) d[e.id] = { cwd: e.cwd, channel: '', model: '', effort: '', at: Math.round(e.at) };
  put(file, JSON.stringify(d, null, 2) + '\n', now);
  return file;
}

/* Claude Code Plus's pins and title colours for some of the Claude Code conversations in `rows`. */
function writeClaudePlus(home, rows, seed, now) {
  const r = rng(seed, 'claude-plus');
  const mine = rows.filter((c) => c.agent === 'claude' && c.id && c.kind === 'user' && c.shape !== 'empty').sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 300);
  if (!mine.length) return null;
  const pinned = [], colors = {};
  for (let i = 0; i < 6 && mine.length; i++) pinned.push(mine[Math.floor(r.next() * mine.length)].id);
  for (const color of COLORS) colors[mine[Math.floor(r.next() * mine.length)].id] = color;
  const dir = globalStorageOf(home, 'xnervwang.claude-code-plus');
  const pins = { pinned: [...new Set(pinned)], times: {} };
  put(path.join(dir, 'session-pins.json'), JSON.stringify(pins, null, 2) + '\n', now);
  put(path.join(dir, 'session-colors.json'), JSON.stringify({ colors }, null, 2) + '\n', now);
  return { dir, pinned: pins.pinned, colors };
}

module.exports = { put, writeStores, writeUnsent, writeClaudePlus, projectKey, userDataOf, globalStorageOf, SOURCE, COLORS };
