// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Whether Claude Code trusts the folder a conversation works in, and marking it trusted, for the box a chat page shows
 * as Claude Code's own panel does ("Trust this folder in Claude Code?"). Without that trust `claude --bg` refuses to
 * start there ("Workspace not trusted"), and Claude Code's panel starts no session in the folder.
 *
 * Claude Code keeps it in its global config file, `.claude.json` in CLAUDE_CONFIG_DIR when that is set, else in the
 * home folder: projects[<key>].hasTrustDialogAccepted, <key> being the real path of the folder's repository root as
 * Claude Code finds it (repositoryRoot()) when the folder is in one, else of the folder itself (2.1.346, as
 * `claude workspace-trust --json` reports it). So trusting a folder of a repository trusts the whole repository; trust
 * of another folder above it does not count, nor a key that reaches the folder through a symbolic link. The program
 * does not record trust of the home folder, nor does trustFolder(), but a record of it that is there counts, as
 * workspace-trust counts it.
 *
 * On Windows the program compares the key with the path it was started in (2.1.353): links and junctions resolved,
 * everything else exactly as given, including the case of the drive letter and of each name, with forward slashes; a
 * record of C:/w/p is not found from c:\w\p, nor from C:\W\P, nor from the 8.3 name of a folder of it. The folder's
 * real path (fs.realpathSync.native) has an upper-case drive letter and each name as it is on disk, and VS Code gives a
 * folder with a lower-case drive letter, which is where Claude Code's panel, and the engine (index.js folderFor), start
 * their programs. So on Windows a folder is keyed in each of the ways a program is started in it (keysOf()): its real
 * path and the folder as it was given (startedKey()), each with either case of the drive letter. It counts as trusted
 * when any of them is recorded, and trustFolder() records the ones missing; a program started in the folder has them
 * recorded first (startOf()), so that a folder trusted under one of them is trusted for the program too. Elsewhere the
 * key is the real path alone.
 *
 * Claude Code's panel asks with a modal warning (DIALOG below, its words) and, on Trust folder, passes
 * workspaceTrust { accepted, directory } to the next session's initialize, which has the program write that key. Here
 * the key is written directly when the page asks (trustFolder()), so that it holds before the conversation's program
 * next starts: the file is read right before it is written, only that project's hasTrustDialogAccepted is set, and the
 * new file replaces the old one in one step; a file that changed while it was being written is read and written again.
 * The engine does not write it on its own, except on Windows to record the missing keys of a folder already trusted
 * under one of them. Claude Code reads the file again before each of its own writes, so a running program keeps
 * the key.
 *
 * create({ env, channels }) gives the engine's calls: folderTrust(cwd, channel?) and trustFolder(cwd, channel?), each
 * resolving to a Trust: { directory, root, key, keys, trusted, home, file, dialog, accepted }, and for trustFolder
 * `written` too. `root` is '' outside a repository; `key` is the real path's key and `keys` every key the folder is
 * read and written under (only `key`, except on Windows); `home` is true for the home folder, which trustFolder() does
 * not write (`written` false, `reason` 'home'); `dialog` holds what the trust box says for the folder. A home folder
 * without a record that a page trusted stays trusted while the engine runs, as Claude Code's panel keeps the answer for
 * its window: `trusted` and `accepted` are true for it then. `accepted` is false for every other answer, a recorded
 * home folder's included.
 *
 * A conversation's program reads the folder's settings only once the folder is trusted (startOf()): the program itself
 * reads them whether or not it is, so in a folder that is not, it is started with the user's settings alone
 * (--setting-sources=user), as Claude Code's panel starts its programs there, and told to ignore the folder's
 * recorded trust (IGNORE_VAR), as that panel tells them; it then reads none of the folder's settings, hooks, MCP
 * servers, CLAUDE.md, commands or skills. A page asks with the box before it starts a conversation in such a folder;
 * what starts one without the page (another conversation's message, a rewind's dry run) starts it this way. The home
 * folder a page trusted is trusted for this session only, which the initialize request tells the program
 * (workspaceTrust), as that panel's does, naming the folder as the program spells it. A program that runs with the
 * user's settings alone when its folder is trusted is stopped, once its turn has ended, so that the next message starts
 * it with the folder's: Claude Code's panel has no such program, as it starts no session in a folder that is not
 * trusted.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { writeAtomic } = require('../../files');
const { pick } = require('../channels');

const KEY = 'hasTrustDialogAccepted';
const TRIES = 3;
/* Claude Code's panel's own words (2.1.346), except where its Review trust is: above the message box of an Agent
   Tower chat page (media/chat.js), not in the panel. */
const DIALOG = Object.freeze({
  title: 'Trust this folder in Claude Code?',
  trust: 'Trust folder',
  dontTrust: 'Don\u2019t trust',
  inRepository: (root) => `This folder is part of the repository at ${root}. Trusting it trusts the whole repository.`,
  reads: 'Claude Code reads the folder\u2019s .claude/settings.json and .mcp.json before each session, and any .mcp.json in the folders above it. They can run programs on your computer: hooks, environment variables, helper commands, and MCP servers. Trust the folder only if you created it or know who did.',
  declined: 'If you don\u2019t trust it, Claude Code doesn\u2019t start a session in this folder. To be asked again, choose Review trust above the message box or reload the window.',
  home: 'Claude Code doesn\u2019t keep this answer for your home folder, so it asks again in each new window.',
});
/* The setting sources a program reads in a trusted folder and in another; the variable that has it ignore the trust
   the folder has recorded, which Claude Code's panel sets for the programs it starts in a folder it does not trust. */
const SOURCES = Object.freeze({ trusted: 'user,project,local', untrusted: 'user' });
const IGNORE_VAR = 'CLAUDE_CODE_IGNORE_PERSISTED_TRUST';
/* Characters a path shows escaped in the box, as Claude Code's panel shows them. */
const HIDDEN = /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}\u2800]|(?!\u0020)\p{Zs}|\p{Cs}/gu;
const shown = (p) => String(p).replace(HIDDEN, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`);

/* The config file Claude Code keeps trust in, for environment `env`. */
function configFile(env = process.env) {
  if (env && env.CLAUDE_CONFIG_DIR) return path.join(env.CLAUDE_CONFIG_DIR, '.claude.json');
  return path.join((env && env.HOME) || os.homedir(), '.claude.json');
}

/*
 * The file system the folders are read on: the real path (native), the path with its links resolved and the rest as
 * given (started), and a file's status and text. Checks substitute another system's functions, together with `P`,
 * that system's path module.
 */
const HOST_FS = Object.freeze({
  native: (p) => fs.realpathSync.native(p),
  started: (p) => fs.realpathSync(p),
  stat: (p) => fs.statSync(p),
  read: (p) => fs.readFileSync(p, 'utf8'),
});
const pathOf = (platform) => (platform === process.platform ? path : platform === 'win32' ? path.win32 : path.posix);
const realOf = (p, fsx = HOST_FS, P = path) => { try { return fsx.native(p); } catch (_) { return P.resolve(p); } };
/* A project key as Claude Code writes one: forward slashes on Windows. */
const keyOf = (p, platform = process.platform) => (platform === 'win32' ? p.replace(/\\/g, '/') : p);
/* `p` with the other case of its drive letter, '' for a path without one. */
const otherDrive = (p) => (/^[A-Za-z]:/.test(p) ? (p[0] === p[0].toUpperCase() ? p[0].toLowerCase() : p[0].toUpperCase()) + p.slice(1) : '');
/* `p` with the drive letter of `like`, as it is cased there. */
const withDriveOf = (p, like) => (/^[A-Za-z]:/.test(p) && /^[A-Za-z]:/.test(like) && p[0].toLowerCase() === like[0].toLowerCase() ? like[0] + p.slice(1) : p);
/* A Windows path compared but for its separators and its drive letter's case. */
const driveFolded = (p) => String(p).replace(/\//g, '\\').replace(/^[a-z](?=:)/, (c) => c.toUpperCase());

/*
 * The repository root Claude Code takes folder `dir` (a real path) to be in, or '' (2.1.346, as its workspace-trust
 * reports it): the first folder at or above `dir` with a .git of any kind, a folder (an empty one too), a file (one git
 * cannot read too) or a link to either, not a link to nothing. A .git file of a linked work tree, whose gitdir: line
 * names the entry of it in a repository's git folder, an entry with a commondir file and whose gitdir file names that
 * .git back, puts the root at that repository: the folder its git folder is in, or the git folder itself when it is
 * not named .git (a bare repository). Any other .git file leaves the root where it is. Git itself sees no repository at
 * an empty .git folder or a broken .git file, but the key Claude Code reads is the one that counts here. `o` gives the
 * file system and its path module (HOST_FS, path) for a check.
 */
function repositoryRoot(dir, o = {}) {
  const P = o.P || path;
  const fsx = o.fsx || HOST_FS;
  const found = gitFolderUp(dir, fsx, P);
  return found ? linkedRoot(found, fsx, P) : '';
}

/* The first folder at or above `dir` with a .git, or ''. */
function gitFolderUp(dir, fsx, P) {
  for (let d = dir, hops = 0; hops < 256; hops++) {
    try { fsx.stat(P.join(d, '.git')); return d; } catch (_) { /* not here */ }
    const up = P.dirname(d);
    if (up === d) return '';
    d = up;
  }
  return '';
}

/* For a folder `d` whose .git is the file of a linked work tree, returns the work tree's entry in the repository's git
   folder as { dotGit, entry, back, common }. `dotGit` is the .git file and `entry` is the folder its gitdir: line
   names; `back` and `common` are the paths in the entry's gitdir and commondir files. Returns null for any other
   folder. */
function workTreeEntry(d, fsx, P) {
  const dotGit = P.join(d, '.git');
  let first = '';
  try { if (!fsx.stat(dotGit).isFile()) return null; first = fsx.read(dotGit).split(/\r?\n/)[0]; } catch (_) { return null; }
  const m = /^gitdir:\s*(.+?)\s*$/.exec(first);
  if (!m) return null;
  const entry = P.resolve(d, m[1]);
  let back = '', common = '';
  try {
    back = fsx.read(P.join(entry, 'gitdir')).trim();
    common = fsx.read(P.join(entry, 'commondir')).trim();
  } catch (_) { return null; }
  if (!back || !common) return null;
  return { dotGit, entry, back: P.resolve(entry, back), common: P.resolve(entry, common) };
}
const repositoryOf = (git, P) => (P.basename(git) === '.git' ? P.dirname(git) : git);

/* Folder `d`'s root when its .git is a linked work tree's, else `d` (see repositoryRoot()). */
function linkedRoot(d, fsx = HOST_FS, P = path) {
  const w = workTreeEntry(d, fsx, P);
  if (!w || realOf(w.back, fsx, P) !== realOf(w.dotGit, fsx, P)) return d;
  return repositoryOf(realOf(w.common, fsx, P), P);
}

/*
 * The key the Windows program reads trust under when it is started in folder `cwd` as given (2.1.353, as its
 * workspace-trust reports and finds it). It is the root that repositoryRoot() finds going up from `cwd`, after
 * resolving the links and junctions in `cwd` and changing nothing else. A linked work tree's root is the repository
 * its git records name, with the drive letter cased as in the started path. A work tree whose records spell its .git
 * differently from the started path, other than in the drive letter's case and the separators, counts as a
 * repository of its own.
 */
function startedKey(cwd, fsx = HOST_FS, P = path.win32) {
  let dir;
  try { dir = fsx.started(cwd); } catch (_) { dir = P.resolve(cwd); }
  const found = gitFolderUp(dir, fsx, P);
  let root = found;
  if (found) {
    const w = workTreeEntry(found, fsx, P);
    if (w && driveFolded(w.back) === driveFolded(w.dotGit)) root = withDriveOf(repositoryOf(w.common, P), found);
  }
  return keyOf(root || dir, 'win32');
}

/* Returns the keys under which folder `cwd` is read and written on `platform` (see above). */
function keysOf(cwd, key, platform, fsx = HOST_FS, P = pathOf(platform)) {
  if (platform !== 'win32') return [key];
  const started = startedKey(String(cwd || '.'), fsx, P);
  return [...new Set([key, otherDrive(key), started, otherDrive(started)].filter(Boolean))];
}

/* The config file's contents: { text, data }, data {} when there is no file; null when it cannot be read as JSON. */
function readConfig(file) {
  let text;
  try { text = fs.readFileSync(file, 'utf8'); } catch (e) { return e && e.code === 'ENOENT' ? { text: null, data: {} } : null; }
  try {
    const data = JSON.parse(text.replace(/^\uFEFF/, ''));
    return data && typeof data === 'object' && !Array.isArray(data) ? { text, data } : null;
  } catch (_) { return null; }
}

/* The box's text for a folder: its path, the repository it is part of, and Claude Code's words. */
function dialogOf({ directory, root, home }) {
  const where = root && root !== directory ? `${shown(directory)}\n\n${DIALOG.inRepository(shown(root))}` : shown(directory);
  return { title: DIALOG.title, detail: [where, DIALOG.reads, DIALOG.declined, ...(home ? [DIALOG.home] : [])].join('\n\n'), trust: DIALOG.trust, dontTrust: DIALOG.dontTrust };
}

/* A file changed this recently is read again on the next call: a change made in the same tick as a read would
   otherwise go unseen. */
const RACY_MS = 3000;
/* What folderTrust() reads of each config file, parsed again only when the file's inode, size or modification time
   changed: { stamp, value }, `value` keeping only the trust flags of its projects. Claude Code's config file grows with
   every folder it has opened (megabytes), and reading it whole on each call held the host's thread. trustFolder() reads
   the file itself each time, as it compares the text just before writing. */
const keptConfigs = new Map();
function trustOfConfig(file) {
  let st = null;
  try { st = fs.statSync(file); } catch (_) { st = null; }
  const stamp = st ? `${st.ino}:${st.size}:${st.mtimeMs}` : '';
  const hit = keptConfigs.get(file);
  if (st && hit && hit.stamp === stamp) return hit.value;
  const c = readConfig(file);
  const projects = {};
  const all = c && c.data.projects && typeof c.data.projects === 'object' ? c.data.projects : {};
  for (const [k, v] of Object.entries(all)) if (v && typeof v === 'object' && v[KEY] === true) projects[k] = { [KEY]: true };
  const value = c ? { data: { projects } } : null;
  if (keptConfigs.size > 20) keptConfigs.clear();
  if (st && Date.now() - st.mtimeMs > RACY_MS) keptConfigs.set(file, { stamp, value }); else keptConfigs.delete(file);
  return value;
}

const recordedIn = (c, key) => {
  const p = c && c.data.projects && typeof c.data.projects === 'object' ? c.data.projects[key] : null;
  return !!p && typeof p === 'object' && p[KEY] === true;
};

/* Whether Claude Code trusts folder `cwd` for environment `env`: a Trust (see above), with `missing`, the keys of
   `keys` not recorded trusted. `fsx` is the file system the folder is read on (HOST_FS). */
function folderTrust(cwd, { env = process.env, platform = process.platform, fsx = HOST_FS } = {}) {
  const P = pathOf(platform);
  const directory = realOf(String(cwd || '.'), fsx, P);
  const root = repositoryRoot(directory, { fsx, P });
  const key = keyOf(root || directory, platform);
  const keys = keysOf(cwd, key, platform, fsx, P);
  const homeDir = realOf((env && env.HOME) || os.homedir(), fsx, P);
  const home = directory === homeDir || (root || directory) === homeDir;
  const file = configFile(env);
  const c = trustOfConfig(file);
  const missing = keys.filter((k) => !recordedIn(c, k));
  return { directory, root, key, keys, missing, trusted: missing.length < keys.length, home, file, dialog: dialogOf({ directory, root, home }) };
}

/* Marks folder `cwd` trusted as Claude Code records it, under each of its keys not yet recorded. Returns the Trust
   afterwards, with `written`. */
function trustFolder(cwd, { env = process.env, platform = process.platform, fsx = HOST_FS } = {}) {
  const t = folderTrust(cwd, { env, platform, fsx });
  if (t.home) return { ...t, written: false, reason: 'home' };
  if (!t.missing.length) return { ...t, written: false };
  for (let attempt = 1; attempt <= TRIES; attempt++) {
    const c = readConfig(t.file);
    if (!c) throw Object.assign(new Error(`${t.file} could not be read as JSON, so the folder was not marked trusted.`), { code: 'unreadable' });
    const data = c.data;
    const projects = data.projects && typeof data.projects === 'object' && !Array.isArray(data.projects) ? data.projects : {};
    const marked = { ...projects };
    for (const k of t.keys) {
      const was = projects[k] && typeof projects[k] === 'object' ? projects[k] : {};
      if (was[KEY] !== true) marked[k] = { ...was, [KEY]: true };
    }
    const next = { ...data, projects: marked };
    let mode = 0o600;
    try { mode = fs.statSync(t.file).mode & 0o777; } catch (_) { fs.mkdirSync(path.dirname(t.file), { recursive: true }); }
    /* Read again just before the new file goes in: a program that wrote meanwhile is read and written over again. */
    const now = readConfig(t.file);
    if (!now || now.text !== c.text) continue;
    writeAtomic(t.file, `${JSON.stringify(next, null, 2)}\n`, mode);
    const after = folderTrust(cwd, { env, platform, fsx });
    if (!after.missing.length) return { ...after, written: true };
  }
  throw Object.assign(new Error(`${t.file} kept changing, so the folder was not marked trusted.`), { code: 'busy' });
}

/*
 * The engine's calls, for the folder a conversation works in on channel `channel` (the default one when not given),
 * which each conversation has too (callNames), and startOf(conv): how conversation `conv` starts its program now,
 * { sources, env, workspaceTrust? }, the setting sources to pass, the variables to add, and the initialize field for a
 * home folder a page trusted. `log(line)` receives a line for each program stopped once its folder is trusted, and a
 * line for the keys recorded before a program starts. A check can use `platform` and `fsx` to stand in for the system
 * and its files, as it can for folderTrust().
 */
const SETTLE_MS = 5000;

function create({ env = process.env, channels = () => [], log = () => {}, settleMs = SETTLE_MS, platform = process.platform, fsx = HOST_FS } = {}) {
  const P = pathOf(platform);
  const envOf = (channel) => {
    let ch = {};
    try { ch = pick(channels(), String(channel || '')) || {}; } catch (_) { ch = {}; }
    return { ...env, ...(ch.env || {}) };
  };
  /* The keys of the home folders a page trusted while the engine runs, which Claude Code does not record. */
  const accepted = new Set();
  const treated = (t) => (!t.trusted && accepted.has(t.key) ? { ...t, trusted: true, accepted: true } : { ...t, accepted: false });
  const now = (cwd, channel) => treated(folderTrust(cwd, { env: envOf(channel), platform, fsx }));
  /* Before conversation `c`'s program starts, a folder trusted under some of its keys has the remaining keys recorded
     too, because the program may read any one of them (on Windows; elsewhere a folder has only one key). */
  const complete = (c, t) => {
    if (!t || !t.trusted || t.home || !Array.isArray(t.missing) || !t.missing.length) return;
    try {
      trustFolder(c.cwd, { env: envOf(c.channel()), platform, fsx });
      log(`${c.id}: its folder is recorded trusted as ${t.keys.filter((k) => !t.missing.includes(k)).join(', ')}, so it is recorded as ${t.missing.join(', ')} too, where a program may be started`);
    } catch (e) { log(`${c.id}: the other paths of its trusted folder were not recorded: ${(e && e.message) || e}`); }
  };
  /* The conversations whose program was last started with the user's settings alone. */
  const without = new Set();
  /* How many pieces of work each of those last said it leaves running (its `pending` events): background subagents and
     commands that a stop of its program would end with it. */
  const leftRunning = new WeakMap();
  const watch = (c) => {
    if (leftRunning.has(c) || typeof c.on !== 'function') return;
    leftRunning.set(c, 0);
    c.on((ev) => { if (ev && ev.type === 'pending') leftRunning.set(c, Array.isArray(ev.items) ? ev.items.length : 0); });
  };
  const free = (c) => c.status === 'idle' && !(leftRunning.get(c) > 0) && !(typeof c.hasWork === 'function' && c.hasWork());
  /* Each of those whose folder is trusted now has its program stopped, at once when it has nothing to do
     (conversation.js hasWork), else once it has had nothing to do for SETTLE_MS, as the program may begin a turn of its own for
     the end of the work it left running. */
  const startAgain = () => {
    for (const c of [...without]) {
      if (typeof c.running !== 'function' || !c.running()) { without.delete(c); continue; }
      let t = null;
      try { t = now(c.cwd, c.channel()); } catch (_) { t = null; }
      if (!t || !t.trusted) continue;
      without.delete(c);
      const stop = () => { log(`${c.id}: its folder is trusted now, so its program, started with the user's settings alone, stops to start again with the folder's`); c.stop('its folder was trusted'); };
      if (free(c)) { stop(); continue; }
      let timer = null;
      const look = () => {
        timer = null;
        if (!free(c)) return;
        off();
        if (c.running() && !without.has(c)) stop();
      };
      const off = c.on((ev) => {
        if (!ev || (ev.type !== 'turnEnd' && ev.type !== 'pending')) return;
        if (timer) clearTimeout(timer);
        timer = setTimeout(look, settleMs);
        if (timer.unref) timer.unref();
      });
    }
  };
  return {
    callNames: ['folderTrust', 'trustFolder'],
    /* Conversation `c` is no longer the engine's (index.js release()): with no program of it running, there is none
       to start again once its folder is trusted. */
    forget: (c) => { without.delete(c); },
    /* Whether Claude Code trusts folder `cwd` on channel `channel` now, a page's acceptance of a home folder included;
       it starts nothing and registers no conversation. */
    trustedNow: (cwd, channel) => { try { return now(cwd, channel).trusted === true; } catch (_) { return false; } },
    engine: {
      folderTrust: async (cwd, channel) => now(cwd, channel),
      trustFolder: async (cwd, channel) => {
        const t = trustFolder(cwd, { env: envOf(channel), platform, fsx });
        if (t.home) accepted.add(t.key);
        try { startAgain(); } catch (_) { /* the next start reads the folder's settings all the same */ }
        return treated(t);
      },
    },
    startOf: (c) => {
      let t = null;
      try { t = now(c.cwd, c.channel()); } catch (_) { t = null; }
      const trusted = !!t && t.trusted;
      if (trusted) without.delete(c); else { without.add(c); watch(c); }
      if (!trusted) return { sources: SOURCES.untrusted, env: { [IGNORE_VAR]: 'on' } };
      complete(c, t);
      /* Only the home folder is accepted without a record, so the directory initialize names is that folder, on Windows
         as the program spells the folder it is started in (startedKey()), as Claude Code's panel names the
         folder its program reports. */
      const home = () => {
        const h = realOf((envOf(c.channel()).HOME) || os.homedir(), fsx, P);
        if (platform !== 'win32') return h;
        let s;
        try { s = fsx.started(String(c.cwd || '.')); } catch (_) { s = P.resolve(String(c.cwd || '.')); }
        return driveFolded(s).toLowerCase() === driveFolded(h).toLowerCase() ? s : withDriveOf(h, s);
      };
      return { sources: SOURCES.trusted, env: {}, ...(t.accepted ? { workspaceTrust: { accepted: true, directory: home() } } : {}) };
    },
  };
}

module.exports = { create, folderTrust, trustFolder, configFile, repositoryRoot, startedKey, keysOf, dialogOf, DIALOG, KEY, SOURCES, IGNORE_VAR };
