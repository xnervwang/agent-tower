// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The Codex engine's rows of the session list, read with thread/list (listSessions() in src/engines/codex/index.js
 * hands the reading to this part). Besides the newest conversations on the machine, Codex is asked for every one whose
 * folder is one of the window's folders or another working tree of a folder's repository (Codex filters by exact folder,
 * matching a link and its target alike), for the `codex exec` runs and sub-agents there, and for the ones Codex
 * archived, which Codex lists only when asked for them. The folders below the window's that conversations were started
 * in are read from Codex's state database (state-db.js) and asked for by name too, so that an older conversation of a
 * sub-folder is listed whatever the newest ones on the machine are. Codex takes about as long for each folder a request
 * names, so the folders are split into requests of FOLDERS_PER_LIST that run at once.
 *
 * Each row is SessionInfo (src/engines/contract.js) and these:
 *   kind        'user', 'subagent' (with `parentId`, the conversation that spawned it, and its nickname as title), or
 *               'background': `codex exec`, and the threads Codex starts on its own to review an approval request,
 *               compact or review (mapper.js originOf)
 *   parentId    as above, when Codex names it
 *   branch      the branch Codex recorded when the conversation started
 *   worktree    the name of the other working tree of a folder's repository that holds the conversation's folder
 *   unseen      true while Codex holds the conversation as marked unread (its read receipt's first unread position is
 *               the thread's start, as Mark as Unread here and in Codex's own app leave it). A receipt Codex opened by
 *               itself at a turn's end does not count: no client of the app-server but Codex's own app ever closes those,
 *               so nearly every conversation has one
 * `cwd` is the folder's real path, as the session list compares folders: Codex records the folder it was given, which
 * may be a link.
 *
 * Codex gives the sub-agents, approval reviews and other runs it started for a conversation, with that conversation as
 * their parentThreadId, when asked for its descendants (ancestorThreadId). So each conversation of the window's folders
 * that a person or `codex exec` started is asked for its descendants, and one Codex archived for its archived
 * descendants too (archiving a conversation archives its sub-agents). Asked by source kind and folder, as for the
 * background runs below, Codex (0.177.1 and 0.179.0-alpha.5.1 seen) gives the spawned sub-agents of those folders as
 * well, a sub-agent whose conversation is gone among them, with no parentThreadId: its source names its parent
 * (mapper.js originOf), and the list shows it at the top of its section once background runs are shown, there being no
 * row to put it under. A reading is kept while the conversation's updatedAt stays the same, its turn is not running and
 * none of its descendants is; Codex reporting a new sub-agent, or a change in one's status, reads that conversation's
 * again. Up to SYNC_READS conversations are read before the listing answers, newest first, and the list is told to read
 * again once the rest are.
 *
 * A row whose reading (below) has not come yet has `detail: false`, Codex's updatedAt as lastActiveAt and no
 * lastUserAt.
 *
 * lastReplyAt is when the last turn that ended and said something did so, read with thread/turns/list for each
 * conversation of the window's folders (not for the approval reviews and other runs Codex starts on its own). A turn
 * whose reply after its last tool call is a dash or [[quiet]] (chat/src/host/quiet-turn.js) leaves nothing to read and
 * is passed over: more pages of turns are read, USER_PAGES in all, while every ended turn read is such a turn, and a row
 * whose ended turns read all are has no last reply. lastActiveAt is when the last turn ended for a conversation not
 * running, whatever Codex's recency_at says; for one Codex gives no turns of (taken in from a transcript and not opened
 * since), as its rollout's end says (waiting-marks.js rolloutState). The same
 * reading gives lastUserAt,
 * when the user last wrote (userAtOf): the turns an active goal goes on with, and those a notice, a wake-up or another
 * conversation's message began, are not the user's; a row not read keeps its last turn's start. Codex's updatedAt is the end of a
 * thread's last write, which a rename, a read mark or archiving does not move, so a reading is kept until updatedAt
 * changes. Up to SYNC_READS conversations are read before the listing answers, newest first; the rest are read after it,
 * and the list is told to read again once they are.
 *
 * Both readings of a conversation are kept for KEEP_READ_MS (ctx.listCacheMs) after the last listing that gave it, not
 * only until a listing leaves it out: windows of different folders list in turn, and a listing gives only its own
 * folders' conversations.
 *
 * A listing Codex read before a rename made in this window answers with the old title, and would put it back until the
 * next one. So a title Codex reported renamed (thread/name/updated) after a listing began is the one that listing's row
 * gets.
 *
 * The listing's rows are those of every thread read, the newest of the machine among them; the engine leaves out those
 * of folders outside the window's (listing.inWindow) before its parts read anything more for each row.
 *
 * Engine methods:
 *   markSeen(ids, seen)       Promise of [{ sessionId, outcome: 'done' | 'skipped' | 'failed', reason }]: writes the
 *                             session list's read mark to Codex's own receipt (thread/readState/update), read when `seen`
 *                             is true, unread otherwise, so that Codex's app agrees with the list. A conversation Codex
 *                             keeps no receipt for is skipped. Codex refuses a revision older than its receipt; the
 *                             receipt is then read again and the mark written once more, the user having just looked at
 *                             the conversation or chosen the mark.
 *   importSessions({ folders })   Promise of { archived, groups, pinned, colors } for the session list's one-time import
 *                             (docs/protocol.md importSessions), or null when Codex cannot list them yet: the conversations
 *                             of the folders Codex archived, with `at` when Codex archived them (its state database's
 *                             archived_at; 0 where that cannot be read); its sections as groups, in Codex's order; the
 *                             ones in its built-in Pinned section or with its pin mark (is_pinned) as the pinned ones,
 *                             in no group. Codex keeps a colour for a section, not for a conversation: `colors` is the
 *                             title colours an earlier extension's own session list kept for them (earlier-colors.js).
 *   unarchive(id)             Promise: takes the conversation out of Codex's archive, which thread/resume and
 *                             thread/name/set refuse while it is there.
 *
 * Its line for Show Status counts the conversations by kind: user, subagent, guardian (reviews of approval requests),
 * other (any other thread Codex starts) and background (`codex exec`), as the last listing gave them, or, when the list
 * has not read them in this window, as Codex's state database has them now, else as a listing made then.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { realPath } = require('../../folders');
const { sessionInfoOf, secondsToMs, userInputOf, toolCallOf } = require('./mapper');
const { createQuietTurn } = require('../../../chat/src/host/quiet-turn');
const stateDb = require('./state-db');
const earlierColors = require('./earlier-colors');
/* The latest-reply file of a conversation a person started that Agent Tower does not have open. */
const replyUnopened = require('./reply-unopened');
/* What a rollout's end says of its newest turn. */
const { rolloutState } = require('./waiting-marks');
const { gone: folderGone } = require('./missing-cwd');

const LIST_LIMIT = 100;
/* Pages of the newest conversations on the machine. */
const LIST_PAGES = 3;
/* Pages of the conversations in the window's folders: at most this many hundred of them. */
const FOLDER_PAGES = 20;
/* Pages of the background runs and sub-agents in the window's folders, and of the newest spawned ones and exec runs. */
const BACKGROUND_PAGES = 5;
const NEWEST_BACKGROUND_PAGES = 1;
/* Pages of the newest conversations Codex archived, for those in a folder below one of the window's folders. */
const NEWEST_ARCHIVED_PAGES = 1;
/* The source kinds of conversations a person started: Codex's terminal interface, an editor, and an app-server client
   such as this one. */
const LIST_SOURCES = Object.freeze(['cli', 'vscode', 'appServer']);
/* Runs nobody watches: `codex exec`, and every kind of sub-agent, among them the reviews of approval requests. */
const BACKGROUND_SOURCES = Object.freeze(['exec', 'subAgent', 'subAgentReview', 'subAgentCompact', 'subAgentThreadSpawn', 'subAgentOther']);
const SPAWNED_SOURCES = Object.freeze(['exec', 'subAgentThreadSpawn']);
const ALL_SOURCES = Object.freeze([...LIST_SOURCES, ...BACKGROUND_SOURCES]);
/* The source kinds of the threads Codex starts for a conversation, which it lists only by ancestorThreadId. */
const DESCENDANT_SOURCES = Object.freeze(BACKGROUND_SOURCES.filter((k) => k !== 'exec'));
/* Pages of one conversation's descendants. */
const DESCENDANT_PAGES = 2;
/* The id of Codex's built-in Pinned section, the same in every Codex home. */
const PINNED_SECTION = '01984de2-8f74-7c91-a3b2-5c5e937cf318';
const SYNC_READS = 50;
const READS_AT_ONCE = 8;
/* How long what was read for a conversation (its descendants, when its last reply landed) is kept after the last listing
   that gave it. Windows of different folders list in turn, and each listing gives only its own folders' conversations,
   so what one window's listing read is kept for the next listing of that window instead of being read again. */
const KEEP_READ_MS = 10 * 60 * 1000;
/* How long the working trees of a repository are kept before git's files are read again. */
const TREES_MS = 10000;
const MAX_TREES = 200;
const MAX_FOLDERS = 50;
const MAX_WALK_UP = 64;
/* What Codex answers to a read mark whose revision is not its receipt's. */
const CHANGED = /read state changed/i;
/* Folders below the window's asked for by name at most, from the state database. */
const MAX_SUBFOLDERS = 200;
/* Folders one thread/list asks for at most: Codex takes about as long for each folder a request names, so the folders
   are split over requests that run at once. */
const FOLDERS_PER_LIST = 25;
/* The kinds Show Status counts, in its order. */
const COUNTED_KINDS = Object.freeze(['user', 'subagent', 'guardian', 'other', 'background']);

/* Whether `dir` is `folder` or below it; case-insensitive on Windows. Both are real paths. */
function within(dir, folder, platform = process.platform) {
  if (!dir || !folder) return false;
  const P = platform === 'win32' ? path.win32 : path.posix;
  const norm = (p) => {
    let s = P.normalize(String(p)).replace(/[\\/]+$/, '');
    if (platform === 'win32') s = s.replace(/\//g, '\\').toLowerCase();
    return s;
  };
  const d = norm(dir), f = norm(folder), sep = platform === 'win32' ? '\\' : '/';
  return !!f && (d === f || d.startsWith(f + sep));
}

const readText = (file) => { try { return fs.readFileSync(file, 'utf8').trim(); } catch (_) { return ''; } };

/* The shared .git folder of the repository whose working tree holds `dir`, or ''. No git program is run. */
function commonDirOf(dir) {
  let d = path.resolve(dir);
  for (let i = 0; i < MAX_WALK_UP; i++) {
    const dotGit = path.join(d, '.git');
    let st = null;
    try { st = fs.statSync(dotGit); } catch (_) { st = null; }
    if (st && st.isDirectory()) return dotGit;
    if (st && st.isFile()) {
      /* A linked working tree's .git names its folder under the repository's .git/worktrees/, whose commondir names
         the repository's .git. */
      const m = /^gitdir:\s*(.+?)\s*$/m.exec(readText(dotGit));
      if (!m) return '';
      const gitDir = path.resolve(d, m[1]);
      const back = readText(path.join(gitDir, 'commondir'));
      return back ? path.resolve(gitDir, back) : gitDir;
    }
    const up = path.dirname(d);
    if (up === d) return '';
    d = up;
  }
  return '';
}

/* Every working tree of the repository whose shared .git folder is `common`, as real paths: the main one, and each
   linked one whose folder is still there, among the first MAX_TREES of .git/worktrees/. */
function treesOf(common) {
  const out = [];
  if (path.basename(common) === '.git') out.push(path.dirname(common));
  let names = [];
  try { names = fs.readdirSync(path.join(common, 'worktrees')).slice(0, MAX_TREES); } catch (_) { names = []; }
  for (const n of names) {
    /* An absolute path, or one relative to this folder when worktree.useRelativePaths is set. */
    const gitFile = readText(path.join(common, 'worktrees', n, 'gitdir'));
    if (gitFile) out.push(path.dirname(path.resolve(common, 'worktrees', n, gitFile)));
  }
  return out.filter((d) => { try { return fs.statSync(d).isDirectory(); } catch (_) { return false; } }).map(realPath);
}

/*
 * The window's folders as real paths, and the other working trees of their repositories as [{ dir, name }], `name`
 * being the tree's folder name: every one but those that are, or hold, one of the folders. `dirs` is what Codex is asked
 * for by folder.
 */
function scopeOf(folders, { trees: readTrees = treesOf, commonDir = commonDirOf } = {}) {
  const real = [...new Set((Array.isArray(folders) ? folders : []).map(String).filter(Boolean).map(realPath))].slice(0, MAX_FOLDERS);
  const trees = [];
  const commons = new Set();
  for (const f of real) {
    const common = commonDir(f);
    if (!common || commons.has(common)) continue;
    commons.add(common);
    for (const dir of readTrees(common)) {
      if (real.some((x) => within(x, dir)) || trees.some((t) => t.dir === dir)) continue;
      trees.push({ dir, name: path.basename(dir) });
    }
  }
  const dirs = [...real, ...trees.map((t) => t.dir).filter((d) => !real.includes(d))].slice(0, MAX_FOLDERS);
  return { folders: real, trees, dirs };
}

/* The working tree of `trees` that holds `cwd`; with one inside another, the innermost. */
function treeOf(cwd, trees) {
  let best = null;
  for (const t of trees) if (within(cwd, t.dir) && (!best || t.dir.length > best.dir.length)) best = t;
  return best;
}

/* Whether a conversation in `cwd` (a real path) belongs to the window: in or below one of its folders, or in another
   working tree of their repositories. A window without folders lists every conversation. */
function inScope(cwd, scope) {
  if (!scope.folders.length) return true;
  return scope.folders.some((f) => within(cwd, f)) || scope.trees.some((t) => within(cwd, t.dir));
}

/* The time the latest ended turn of thread/turns/list's answer `r` ended, or 0. */
function lastEndOf(r) {
  for (const turn of (r && r.data) || []) {
    if (turn && turn.status !== 'inProgress' && turn.completedAt) return secondsToMs(turn.completedAt);
  }
  return 0;
}

/*
 * Whether `turn` of thread/turns/list answered with quiet replies only, as the conversation host checks a turn's events
 * (chat/src/host/quiet-turn.js): its reply after its last tool call is a dash or [[quiet]]. Codex's summary view keeps a
 * turn's user messages and its last reply only, without its tool calls, so in that view a turn that ended with a tool
 * call after a quiet reply reads as quiet; the full view keeps every item.
 */
function quietTurn(turn) {
  const q = createQuietTurn();
  q.event({ type: 'turnStart' });
  for (const item of (turn && Array.isArray(turn.items) ? turn.items : [])) {
    if (item && item.type === 'agentMessage') q.event({ type: 'text', delta: String(item.text || '') });
    else if (toolCallOf(item)) q.event({ type: 'toolCall' });
  }
  return q.quiet();
}

/* The time the latest ended turn of thread/turns/list's answer `r` that did not answer with quiet replies only
   (quietTurn) ended, or 0. */
function lastShownEndOf(r) {
  for (const turn of (r && r.data) || []) {
    if (turn && turn.status !== 'inProgress' && turn.completedAt && !quietTurn(turn)) return secondsToMs(turn.completedAt);
  }
  return 0;
}

/* Turns read for when the user last wrote: USER_TURNS first, then pages of MORE_USER_TURNS, USER_PAGES pages in all. */
const USER_TURNS = 4;
const MORE_USER_TURNS = 25;
const USER_PAGES = 3;
/* Whether a message the user's turn began with is the user's own: not one of Agent Tower's notices, one another
   conversation sent, or one a wake-up sent. Required here, not at the top: conversation.js and wakeup.js require
   modules that require this one. */
function ownWords(text) {
  const t = String(text || '');
  const { NOTICE_HEAD } = require('./conversation');
  const { wakeupMessage } = require('./wakeup');
  const { isMessage } = require('../../message-line');
  return !t.startsWith(NOTICE_HEAD) && !isMessage(t) && !wakeupMessage(t);
}
/*
 * When the user last wrote, from thread/turns/list's summary turns `r` (each with its user messages and its last reply,
 * newest first): the time of the newest message the user wrote (the turn's start when Codex gives the message none), 0
 * past it. A turn whose messages are all from elsewhere, or that has none and goes on from another (an active goal's
 * next turn), is not the user's; a turn Codex gives no items of at all, and that goes on from none, is taken as the
 * user's. null when no turn read is the user's.
 */
function userAtOf(r) {
  const turns = ((r && r.data) || []).filter(Boolean).slice().sort((a, b) => (Number(b.startedAt) || 0) - (Number(a.startedAt) || 0));
  for (const turn of turns) {
    const its = Array.isArray(turn.items) ? turn.items : [];
    const said = its.filter((i) => i && i.type === 'userMessage');
    for (let k = said.length - 1; k >= 0; k--) {
      if (ownWords(userInputOf(said[k].content).text)) return Number(said[k].startedAtMs) > 0 ? Number(said[k].startedAtMs) : secondsToMs(turn.startedAt);
    }
    const goesOn = !!(turn.rootTurnId && turn.id && String(turn.rootTurnId) !== String(turn.id));
    if (!said.length && !its.length && !goesOn && turn.startedAt) return secondsToMs(turn.startedAt);
  }
  return null;
}

/* The import from the threads of the window's folders (docs/protocol.md importSessions). `sections` is Codex's
   sections in order, [{ id, name }]; `marks` what Codex's state database says of each by id, { archivedMs, pinned }
   (state-db.js); `earlier` the title colours an earlier list kept, by id (earlier-colors.js). */
function importOf(threads, archivedIds, sections, marks = new Map(), earlier = {}) {
  const order = new Map((sections || []).map((s, i) => [String(s.id), i]));
  const names = new Map((sections || []).map((s) => [String(s.id), String(s.name || '')]));
  const archived = [];
  const pinned = [];
  const groups = new Map();
  const colors = {};
  for (const t of threads) {
    if (earlier && Object.prototype.hasOwnProperty.call(earlier, t.id)) colors[t.id] = earlier[t.id];
    const mark = marks.get(String(t.id)) || null;
    if (archivedIds.has(t.id)) archived.push({ sessionId: t.id, at: mark && mark.archivedMs > 0 ? mark.archivedMs : 0 });
    const sec = t.section && t.section.id ? String(t.section.id) : '';
    if (sec === PINNED_SECTION || (mark && mark.pinned)) { pinned.push(t.id); continue; }
    if (!sec) continue;
    const name = (names.get(sec) || String(t.section.name || '')).trim();
    if (!name) continue;
    if (!groups.has(sec)) groups.set(sec, { name, sessionIds: [] });
    groups.get(sec).sessionIds.push(t.id);
  }
  const rank = (id) => (order.has(id) ? order.get(id) : order.size);
  const list = [...groups].sort((a, b) => rank(a[0]) - rank(b[0])).map(([, g]) => g);
  return { archived, groups: list, pinned, colors };
}

function create(api) {
  const log = (line) => api.log(`session list: ${line}`);
  /* When the last reply of each conversation landed, as last read: id → { updatedAt, at }. */
  const replies = new Map();
  const unopened = replyUnopened.create(api);
  const reading = new Set();
  let readingLater = null;
  /* Each conversation's descendants as last read: id → { updatedAt, archived, threads, live, stale }, `live` when one of
     them was running then, `stale` once Codex has reported a new one or a change in one. */
  const descendants = new Map();
  /* The conversation each listed descendant was read for. */
  const ancestorOf = new Map();
  const readingKids = new Set();
  let kidsLater = null;
  /* When a listing last gave each conversation, or each conversation the descendants were read for: id → ms. */
  const listedAt = new Map();
  const keepMs = Number.isFinite(api.ctx && api.ctx.listCacheMs) ? api.ctx.listCacheMs : KEEP_READ_MS;
  /* Codex's read receipts, from the listings and its notifications: id → { firstUnread, revision }. */
  const receipts = new Map();
  /* Titles Codex reported renamed: id → { name, at }. */
  const renames = new Map();
  let disposed = false;
  /* The scope of the last folders asked for, kept TREES_MS: reading it is a few file reads per folder, and the list is
     read every minute and after every change. */
  let kept = { key: '', at: 0, scope: null };
  const scopeFor = (folders) => {
    const key = JSON.stringify(Array.isArray(folders) ? folders : []);
    if (kept.scope && kept.key === key && Date.now() - kept.at < TREES_MS) return kept.scope;
    kept = { key, at: Date.now(), scope: scopeOf(folders) };
    return kept.scope;
  };

  /* Pages of thread/list with `params`, `max` pages at most. */
  async function pages(s, max, params, readStates) {
    const out = [];
    let cursor = null;
    for (let i = 0; i < max; i++) {
      /* An empty modelProviders lists every provider's conversations: a conversation keeps the provider it ran on, and a
         channel can run another. */
      const r = await s.request('thread/list', { limit: LIST_LIMIT, sortKey: 'updated_at', modelProviders: [], ...params, ...(cursor ? { cursor } : {}) });
      out.push(...((r && r.data) || []));
      if (r && r.readStates && typeof r.readStates === 'object') Object.assign(readStates, r.readStates);
      cursor = r && r.nextCursor;
      if (!cursor) break;
    }
    return out;
  }

  /*
   * The threads of the window, newest-first lists first, each once, with the ids of those Codex archived and the read
   * receipts that came with them. When `strict` is false, only the list of the newest conversations failing fails the
   * reading; another list that fails, as one an older Codex refuses would, is left out.
   */
  async function readThreads(s, scope, { strict = false, below = [] } = {}) {
    const readStates = {};
    const archived = new Set();
    const asked = [
      { max: LIST_PAGES, params: { sourceKinds: LIST_SOURCES }, must: true },
      { max: NEWEST_BACKGROUND_PAGES, params: { sourceKinds: SPAWNED_SOURCES } },
      { max: NEWEST_ARCHIVED_PAGES, params: { sourceKinds: LIST_SOURCES, archived: true } },
    ];
    if (scope.dirs.length) {
      /* With the folders below them that Codex's state database names (belowOf), FOLDERS_PER_LIST to a request. */
      const all = [...scope.dirs, ...below];
      for (let i = 0; i < all.length; i += FOLDERS_PER_LIST) {
        const cwd = all.slice(i, i + FOLDERS_PER_LIST);
        asked.push(
          { max: FOLDER_PAGES, params: { sourceKinds: LIST_SOURCES, cwd } },
          { max: BACKGROUND_PAGES, params: { sourceKinds: BACKGROUND_SOURCES, cwd } },
          { max: FOLDER_PAGES, params: { sourceKinds: ALL_SOURCES, cwd, archived: true } },
        );
      }
    }
    const lists = await Promise.all(asked.map((a) => pages(s, a.max, a.params, readStates).then((list) => {
      if (a.params.archived) for (const t of list) if (t && t.id) archived.add(String(t.id));
      return list;
    }, (e) => {
      if (strict || a.must) throw e;
      log(`thread/list ${JSON.stringify(a.params.sourceKinds)}${a.params.archived ? ' archived' : ''}: ${e.message}`);
      return [];
    })));
    /* Codex names a background run's parent (parentThreadId) when asked by folder, and not in its other lists: a
       thread listed twice keeps the parent either listing gave. */
    const byId = new Map();
    for (const t of [].concat(...lists)) {
      if (!t || !t.id) continue;
      const had = byId.get(t.id);
      if (!had) byId.set(t.id, t);
      else if (!had.parentThreadId && t.parentThreadId) byId.set(t.id, { ...had, parentThreadId: t.parentThreadId });
    }
    return { threads: [...byId.values()], archived, readStates };
  }

  /* The folders below the window's, or below another working tree of their repositories, that Codex's state database
     names for some thread (state-db.js threadRows' `rows`) and that are not asked for already: Codex filters thread/list
     by exact folder, so each is asked for by name. At most MAX_SUBFOLDERS, none without the database. */
  function belowOf(rows, scope) {
    if (!Array.isArray(rows) || !scope.folders.length) return [];
    const asked = new Set(scope.dirs);
    const roots = [...scope.folders, ...scope.trees.map((t) => t.dir)];
    const out = new Set();
    for (const r of rows) {
      const c = r && r.cwd;
      if (!c || asked.has(c) || out.has(c) || !roots.some((f) => within(c, f))) continue;
      out.add(c);
      if (out.size >= MAX_SUBFOLDERS) break;
    }
    return [...out];
  }
  /* Codex's state database's threads for handle `s` (state-db.js), or null. */
  const dbRows = (s) => stateDb.threadRows(api.codexHomeOf(s)).catch((e) => { log(`state database: ${e.message}`); return null; });

  /* Whether when its last reply landed is read for a row: the window's conversations, their sub-agents and exec runs. */
  const wanted = (info, t, scope) => (info.kind !== 'background' || t.source === 'exec') && inScope(info.cwd, scope);

  async function readReplies(s, threads) {
    const queue = threads.slice();
    const one = async () => {
      for (let t = queue.shift(); t; t = queue.shift()) {
        const id = String(t.id);
        reading.add(id);
        /* When its last turn ended, and when the last that said something did (lastShownEndOf). */
        let ended = 0;
        let at = 0;
        let userAt = null;
        let failed = false;
        let none = false;
        try {
          let cursor = null;
          for (let page = 0; page < USER_PAGES && (userAt === null || (ended > 0 && !at)); page++) {
            const r = await s.request('thread/turns/list', { threadId: id, limit: page ? MORE_USER_TURNS : USER_TURNS, itemsView: 'summary', ...(cursor ? { cursor } : {}) });
            if (!page) { ended = lastEndOf(r); none = !(r && Array.isArray(r.data) && r.data.length); }
            if (!at) at = lastShownEndOf(r);
            if (userAt === null) userAt = userAtOf(r);
            cursor = r && r.nextCursor;
            if (!cursor) break;
          }
        } catch (e) { failed = true; log(`thread/turns/list ${id}: ${e.message}`); }
        /* Codex gives no turns of a conversation it took in from a transcript put in its sessions folder until it is
           opened, and dates its record to when it took it in: its last turn is read from its rollout (Codex's `path`),
           when it ended and when it started, the start standing for when the user last wrote. */
        if (none && !running(t)) {
          const st = rolloutState(t.path);
          if (st && !st.working && st.endedMs > 0) {
            ended = st.endedMs;
            if (st.startedMs > 0 && st.startedMs <= st.endedMs) userAt = st.startedMs;
          }
        }
        reading.delete(id);
        /* A reading that failed leaves the row's start of its last turn as when the user last wrote. */
        replies.set(id, { updatedAt: t.updatedAt, at, ended, userAt: failed ? null : userAt === null ? 0 : userAt });
        unopened.note(s, t, ended);
      }
    };
    await Promise.all(Array.from({ length: Math.min(READS_AT_ONCE, queue.length) }, one));
  }

  const running = (t) => !!(t && t.status && t.status.type === 'active');
  /* Whether the descendants of `t` are read again: never read, or `t` written since, archived or taken out of the archive
     since, or something of it was running when they were. */
  const kidsStale = (t, archived) => {
    const k = descendants.get(String(t.id));
    return !k || k.stale || k.live || k.updatedAt !== t.updatedAt || k.archived !== archived || running(t);
  };

  /* Reads the descendants of each of `parents`, the archived ones of those in `archivedIds`. A reading that fails is kept
     as none until the conversation changes, as against a Codex that does not list them. */
  async function readKids(s, parents, archivedIds) {
    const queue = parents.slice();
    const one = async () => {
      for (let t = queue.shift(); t; t = queue.shift()) {
        const id = String(t.id);
        const archived = archivedIds.has(id);
        readingKids.add(id);
        let threads = null;
        try {
          const states = {};
          threads = (await pages(s, DESCENDANT_PAGES, { ancestorThreadId: id, sourceKinds: DESCENDANT_SOURCES, ...(archived ? { archived: true } : {}) }, states))
            .filter((x) => x && x.id && String(x.id) !== id);
          for (const [k, rs] of Object.entries(states)) if (rs && typeof rs === 'object') receipts.set(k, rs);
        } catch (e) { log(`thread/list of the sub-agents of ${id}: ${e.message}`); }
        readingKids.delete(id);
        const was = descendants.get(id);
        const kept = threads || (was ? was.threads : []);
        descendants.set(id, { updatedAt: t.updatedAt, archived, threads: kept, live: !!threads && kept.some(running), stale: false });
      }
    };
    await Promise.all(Array.from({ length: Math.min(READS_AT_ONCE, queue.length) }, one));
  }

  /* How many rows of each kind the last listing gave, for Show Status; null before the first. */
  let lastCounts = null;

  /* Rows of the threads of the window's folders `opts.folders`: [{ info, thread }]. */
  async function rows(s, opts = {}) {
    const startedAt = Date.now();
    const scope = scopeFor(opts && opts.folders);
    const below = scope.folders.length ? belowOf(await dbRows(s), scope) : [];
    const { threads, archived, readStates } = await readThreads(s, scope, { below });
    for (const [id, rs] of Object.entries(readStates)) if (rs && typeof rs === 'object') receipts.set(id, rs);
    const out = [];
    const rowOf = (t) => {
      const info = sessionInfoOf(t);
      if (!info) return;
      if (info.cwd) info.cwd = realPath(info.cwd);
      /* A row whose listed folder is gone takes the folder the engine found the conversation going on in (index.js
         folderOf, from an earlier listing), both for the listing and for what is read for the row here. */
      if (info.cwd && typeof api.folderOf === 'function' && folderGone(info.cwd)) { const now = api.folderOf(info.id, info.cwd); if (now) info.cwd = now; }
      out.push({ info, thread: t });
    };
    for (const t of threads) rowOf(t);
    /* The sub-agents and runs Codex started for the window's conversations that a person or `codex exec` started. */
    const parents = out.filter(({ info, thread: t }) => typeof t.source === 'string' && (info.kind === 'user' || t.source === 'exec') && inScope(info.cwd, scope))
      .map((r) => r.thread);
    const staleKids = parents.filter((t) => !readingKids.has(String(t.id)) && kidsStale(t, archived.has(String(t.id))))
      .sort((a, b) => (Number(b.updatedAt) || 0) - (Number(a.updatedAt) || 0));
    await readKids(s, staleKids.slice(0, SYNC_READS), archived);
    const laterKids = staleKids.slice(SYNC_READS);
    if (laterKids.length && !kidsLater) {
      kidsLater = readKids(s, laterKids, archived).then(() => { kidsLater = null; if (!disposed) api.fireSessions({}); }, () => { kidsLater = null; });
    }
    const parentIds = new Set(parents.map((t) => String(t.id)));
    const listedNow = Date.now();
    const kept = (id) => (listedAt.get(id) || 0) > listedNow - keepMs;
    for (const id of parentIds) listedAt.set(id, listedNow);
    for (const id of [...descendants.keys()]) if (!parentIds.has(id) && !readingKids.has(id) && !kept(id)) descendants.delete(id);
    const have = new Set(out.map((r) => r.info.id));
    ancestorOf.clear();
    for (const [id, k] of descendants) {
      for (const c of k.threads) ancestorOf.set(String(c.id), id);
      /* Only the descendants of this listing's conversations are its rows. */
      if (!parentIds.has(id)) continue;
      for (const c of k.threads) {
        const cid = String(c.id);
        if (have.has(cid)) continue;
        have.add(cid);
        rowOf(c.parentThreadId ? c : { ...c, parentThreadId: id });
      }
    }
    const stale = out.filter(({ info, thread: t }) => wanted(info, t, scope) && !reading.has(info.id)
      && (!replies.has(info.id) || replies.get(info.id).updatedAt !== t.updatedAt))
      .sort((a, b) => (Number(b.thread.updatedAt) || 0) - (Number(a.thread.updatedAt) || 0))
      .map((r) => r.thread);
    await readReplies(s, stale.slice(0, SYNC_READS));
    const later = stale.slice(SYNC_READS);
    if (later.length && !readingLater) {
      readingLater = readReplies(s, later).then(() => { readingLater = null; if (!disposed) api.fireSessions({}); }, () => { readingLater = null; });
    }
    const listed = new Set(out.map((r) => r.info.id));
    for (const id of listed) listedAt.set(id, listedNow);
    for (const id of [...replies.keys()]) if (!listed.has(id) && !reading.has(id) && !kept(id)) replies.delete(id);
    for (const [id, at] of listedAt) if (at <= listedNow - keepMs) listedAt.delete(id);
    for (const { info, thread: t } of out) {
      const r = replies.get(info.id);
      /* A row whose reading comes after the listing (SYNC_READS) and has not come yet gets `detail: false`, so that the
         list counts no reply unread until it comes (docs/protocol.md detail; a row that runs or waits keeps its dot,
         chat/src/host/engine-source.js toSession). Its last activity is Codex's last write of it, and it has no time
         the user last wrote, which the start of its last turn would only guess. The list is told to read again once the
         reading comes. */
      if (!r && wanted(info, t, scope)) {
        info.detail = false;
        info.lastActiveAt = secondsToMs(t.updatedAt) || info.lastActiveAt;
        delete info.lastUserAt;
      }
      if (r && r.at) info.lastReplyAt = r.at;
      /* A conversation not running: the time its last turn ended (or the user's last message, if later), not Codex's
         recency_at, which Codex dates to when it took in a transcript put in its sessions folder later. One running
         keeps recency_at, when its turn began, if that is later. */
      if (r && r.ended) info.lastActiveAt = info.status === 'idle'
        ? Math.max(r.ended, typeof r.userAt === 'number' ? r.userAt : 0)
        : Math.max(info.lastActiveAt || 0, r.ended);
      if (r && typeof r.userAt === 'number') info.lastUserAt = r.userAt;
      const tree = info.cwd ? treeOf(info.cwd, scope.trees) : null;
      if (tree) info.worktree = tree.name.slice(0, 100);
      const rs = receipts.get(info.id);
      if (rs && rs.firstUnread && rs.firstUnread.type === 'threadStart') info.unseen = true;
      const named = renames.get(info.id);
      if (named && named.at >= startedAt) info.title = String(named.name || info.title).split('\n')[0].slice(0, 200);
      else if (named) renames.delete(info.id);
    }
    return out;
  }
  /* Show Status's counts by kind, from the rows a listing gave ([{ info, thread }], without the folders outside the
     window's: index.js listWith). */
  function noteListed(given) {
    const counts = {};
    for (const { info, thread: t } of given) { const k = countedKind(info, t); counts[k] = (counts[k] || 0) + 1; }
    lastCounts = { total: given.length, counts };
  }

  /* A row's kind as Show Status counts it: the background runs split into `codex exec` (background), the reviews of
     approval requests (guardian) and the other threads Codex starts (other), as Codex's source names them. */
  function countedKind(info, t) {
    if (info.kind !== 'background') return info.kind;
    if (t && t.source === 'exec') return 'background';
    const sub = t && t.source && typeof t.source === 'object' ? t.source.subAgent : null;
    return (t && t.threadSource === 'guardian_review') || (sub && sub.other === 'guardian') ? 'guardian' : 'other';
  }
  const kindsLine = (total, counts) => {
    const kinds = COUNTED_KINDS.filter((k) => counts[k]).map((k) => `${counts[k]} ${k}`);
    return `${total}${kinds.length ? ` (${kinds.join(', ')})` : ''}`;
  };
  /* The Codex home of this window's first app-server, else the one the engine starts Codex with. */
  const homeNow = () => {
    const own = typeof api.ownServers === 'function' ? api.ownServers() : [];
    const env = (api.ctx && api.ctx.env) || process.env;
    return (own.length && api.codexHomeOf(own[0])) || env.CODEX_HOME || path.join((api.ctx && api.ctx.home) || os.homedir(), '.codex');
  };

  /* The receipt Codex has for `id` now, or null. */
  async function receiptOf(s, id) {
    for (const archived of [false, true]) {
      const r = await s.request('thread/list', { limit: 1, modelProviders: [], sourceKinds: ALL_SOURCES, includedThreadIds: [id], ...(archived ? { archived } : {}) });
      if (r && Array.isArray(r.data) && r.data.some((t) => t && t.id === id)) {
        const rs = r.readStates && r.readStates[id];
        if (rs) receipts.set(id, rs); else receipts.delete(id);
        return rs || null;
      }
    }
    return null;
  }

  async function markOne(s, id, seen) {
    const skipped = { sessionId: id, outcome: 'skipped', reason: 'Codex keeps no read receipt for this conversation' };
    let rs = receipts.get(id) || await receiptOf(s, id);
    for (let tries = 0; rs; tries++) {
      const unread = !!rs.firstUnread;
      if (seen ? !unread : unread && rs.firstUnread.type === 'threadStart') return { sessionId: id, outcome: 'done', reason: '' };
      try {
        const r = await s.request('thread/readState/update', { threadId: id, expectedRevision: String(rs.revision || ''), operation: { type: seen ? 'read' : 'unread' } });
        if (r && r.readState) receipts.set(id, r.readState);
        api.fireSessions({ sessionId: id });
        return { sessionId: id, outcome: 'done', reason: '' };
      } catch (e) {
        if (tries || !CHANGED.test(String((e && e.message) || ''))) return { sessionId: id, outcome: 'failed', reason: String((e && e.message) || e).slice(0, 300) };
        rs = await receiptOf(s, id);
      }
    }
    return skipped;
  }

  async function sectionsOf(s) {
    const out = [];
    let cursor = null;
    for (let i = 0; i < 5; i++) {
      const r = await s.request('threadSection/list', { limit: 100, ...(cursor ? { cursor } : {}) });
      out.push(...((r && r.data) || []));
      cursor = r && r.nextCursor;
      if (!cursor) break;
    }
    return out;
  }

  return {
    /* inWindow(cwd, opts): whether a row in folder `cwd` belongs to the window whose folders are opts.folders
       (inScope): the engine reads nothing more for one that does not, and leaves it out of the listing. listed(rows):
       the rows the listing gave, for Show Status. */
    listing: { rows, inWindow: (cwd, opts = {}) => inScope(cwd ? realPath(String(cwd)) : '', scopeFor(opts && opts.folders)), listed: noteListed },
    engine: {
      async markSeen(ids, seen) {
        const s = await api.server();
        const out = [];
        for (const id of Array.isArray(ids) ? ids : []) {
          if (!id) continue;
          try { out.push(await markOne(s, String(id), seen !== false)); } catch (e) { out.push({ sessionId: String(id), outcome: 'failed', reason: String((e && e.message) || e).slice(0, 300) }); }
        }
        return out;
      },
      async importSessions(opts = {}) {
        /* Read beside Codex's lists; it never fails, and gives {} past its own wait. */
        const before = earlierColors.colorsBefore(api.ctx && api.ctx.storageDir);
        try {
          const s = await api.server();
          const scope = scopeFor(opts && opts.folders);
          const db = await dbRows(s);
          const { threads, archived } = await readThreads(s, scope, { strict: true, below: belowOf(db, scope) });
          const mine = threads.filter((t) => inScope(realPath(String(t.cwd || '')), scope));
          const sections = await sectionsOf(s).catch((e) => { log(`threadSection/list: ${e.message}`); return []; });
          /* When Codex archived each and its pin mark, which only its state database keeps. */
          const marks = new Map((db || []).map((r) => [r.id, { archivedMs: r.archivedMs, pinned: r.pinned }]));
          const got = importOf(mine, archived, sections, marks, await before);
          const coloured = Object.keys(got.colors).length;
          log(`import: ${got.archived.length} archived, ${got.groups.length} group(s), ${got.pinned.length} pinned${coloured ? `, ${coloured} title colour(s) of an earlier list` : ''}`);
          return got;
        } catch (e) {
          log(`import: ${e.message}`);
          return null;
        }
      },
      async unarchive(id) {
        const s = await api.server();
        await s.request('thread/unarchive', { threadId: String(id) });
        api.fireSessions({ sessionId: String(id) });
      },
      /* Settles once the latest-reply files asked for so far are written: for the checks. */
      _unopenedReplies: () => unopened.idle(),
    },
    /* Read now when the list has not read them in this window: from Codex's state database, every thread there, else
       with a listing of every conversation. */
    async status() {
      if (!lastCounts) {
        const home = homeNow();
        const all = await stateDb.threadRows(home).catch(() => null);
        if (all) {
          const counts = {};
          for (const r of all) counts[r.kind] = (counts[r.kind] || 0) + 1;
          return `Codex conversations in ${home}: ${kindsLine(all.length, counts)}`;
        }
        try { noteListed(await rows(await api.server(), {})); } catch (e) { return `Codex conversations: could not be read: ${e.message}`; }
      }
      return `Codex conversations the session list last read: ${kindsLine(lastCounts.total, lastCounts.counts)}`;
    },
    onNotification(method, p) {
      /* A new sub-agent, or a change in a listed one: its conversation's descendants are read with the next listing. */
      const stale = (pid) => { const k = pid && descendants.get(pid); if (k) k.stale = true; };
      if (method === 'thread/started' && p && p.thread) {
        const t = p.thread;
        const spawn = t.source && typeof t.source === 'object' && t.source.subAgent && t.source.subAgent.thread_spawn;
        stale(String(t.parentThreadId || (spawn && spawn.parent_thread_id) || ''));
        stale(ancestorOf.get(String(t.parentThreadId || '')));
        return;
      }
      const id = String((p && p.threadId) || '');
      if (!id) return;
      if (ancestorOf.has(id) && (method === 'thread/status/changed' || method === 'turn/completed' || method === 'thread/name/updated')) stale(ancestorOf.get(id));
      if (method === 'thread/readState/changed' && p.readState) {
        const was = receipts.get(id);
        const mark = (rs) => !!(rs && rs.firstUnread && rs.firstUnread.type === 'threadStart');
        receipts.set(id, p.readState);
        if (mark(was) !== mark(p.readState)) api.fireSessions({ sessionId: id });
      } else if (method === 'thread/name/updated') {
        renames.set(id, { name: String(p.threadName || ''), at: Date.now() });
      } else if (method === 'turn/completed') {
        replies.delete(id);
      }
    },
    dispose() { disposed = true; unopened.dispose(); },
  };
}

module.exports = { create, scopeOf, treeOf, inScope, within, importOf, lastEndOf, commonDirOf, treesOf,
  LIST_SOURCES, BACKGROUND_SOURCES, SPAWNED_SOURCES, ALL_SOURCES, DESCENDANT_SOURCES, PINNED_SECTION, LIST_LIMIT, LIST_PAGES, FOLDER_PAGES, SYNC_READS };
