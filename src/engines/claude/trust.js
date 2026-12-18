// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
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
 * Claude Code's panel asks with a modal warning (DIALOG below, its words) and, on Trust folder, passes
 * workspaceTrust { accepted, directory } to the next session's initialize, which has the program write that key. Here
 * the key is written directly when the page asks (trustFolder()), so that it holds before the conversation's program
 * next starts: the file is read right before it is written, only that project's hasTrustDialogAccepted is set, and the
 * new file replaces the old one in one step; a file that changed while it was being written is read and written again.
 * The engine never writes it on its own. Claude Code reads the file again before each of its own writes, so a running
 * program keeps the key.
 *
 * create({ env, channels }) gives the engine's calls: folderTrust(cwd, channel?) and trustFolder(cwd, channel?), each
 * resolving to a Trust: { directory, root, key, trusted, home, file, dialog, accepted }, and for trustFolder `written`
 * too. `root` is '' outside a repository; `home` is true for the home folder, which trustFolder() does not write
 * (`written` false, `reason` 'home'); `dialog` holds the box's words for the folder. A home folder without a record
 * that a page trusted stays trusted while the engine runs, as Claude Code's panel keeps the answer for its window:
 * `trusted` and `accepted` are true for it then. `accepted` is false for every other answer, a recorded home folder's
 * included.
 *
 * A conversation's program reads the folder's settings only once the folder is trusted (startOf()): the program itself
 * reads them whether or not it is, so in a folder that is not, it is started with the user's settings alone
 * (--setting-sources=user), as Claude Code's panel starts its programs there, and told to ignore the folder's
 * recorded trust (IGNORE_VAR), as that panel tells them; it then reads none of the folder's settings, hooks, MCP
 * servers, CLAUDE.md, commands or skills. A page asks with the box before it starts a conversation in such a folder;
 * what starts one without the page (another conversation's message, a rewind's dry run) starts it this way. The home
 * folder a page trusted is trusted for this session only, which initialize says (workspaceTrust), as that panel says
 * it. A program that runs with the user's settings alone when its folder is trusted is stopped, once its turn has
 * ended, so that the next message starts it with the folder's: Claude Code's panel has no such program, as it starts
 * no session in a folder that is not trusted.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { writeAtomic } = require('../../files');
const { pick } = require('../channels');

const KEY = 'hasTrustDialogAccepted';
const TRIES = 3;
/* Claude Code's panel's own words (2.1.346). */
const DIALOG = Object.freeze({
  title: 'Trust this folder in Claude Code?',
  trust: 'Trust folder',
  dontTrust: 'Don\u2019t trust',
  inRepository: (root) => `This folder is part of the repository at ${root}. Trusting it trusts the whole repository.`,
  reads: 'Claude Code reads the folder\u2019s .claude/settings.json and .mcp.json before each session, and any .mcp.json in the folders above it. They can run programs on your computer: hooks, environment variables, helper commands, and MCP servers. Trust the folder only if you created it or know who did.',
  declined: 'If you don\u2019t trust it, Claude Code doesn\u2019t start a session in this folder. To be asked again, choose Review trust in the Claude Code panel or reload the window.',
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

const real = (p) => { try { return fs.realpathSync.native(p); } catch (_) { return path.resolve(p); } };
/* A project key as Claude Code writes one: forward slashes on Windows. */
const keyOf = (p, platform = process.platform) => (platform === 'win32' ? p.replace(/\\/g, '/') : p);

/*
 * The repository root Claude Code takes folder `dir` (a real path) to be in, or '' (2.1.346, as its workspace-trust
 * reports it): the first folder at or above `dir` with a .git of any kind, a folder (an empty one too), a file (one git
 * cannot read too) or a link to either, not a link to nothing. A .git file of a linked work tree, whose gitdir: line
 * names the entry of it in a repository's git folder, an entry with a commondir file and whose gitdir file names that
 * .git back, puts the root at that repository: the folder its git folder is in, or the git folder itself when it is
 * not named .git (a bare repository). Any other .git file leaves the root where it is. Git itself sees no repository at
 * an empty .git folder or a broken .git file, but the key Claude Code reads is the one that counts here.
 */
function repositoryRoot(dir) {
  for (let d = dir, hops = 0; hops < 256; hops++) {
    try { fs.statSync(path.join(d, '.git')); return linkedRoot(d); } catch (_) { /* not here */ }
    const up = path.dirname(d);
    if (up === d) return '';
    d = up;
  }
  return '';
}

/* Folder `d`'s root when its .git is a linked work tree's, else `d` (see repositoryRoot()). */
function linkedRoot(d) {
  const dotGit = path.join(d, '.git');
  let first = '';
  try { if (!fs.statSync(dotGit).isFile()) return d; first = fs.readFileSync(dotGit, 'utf8').split(/\r?\n/)[0]; } catch (_) { return d; }
  const m = /^gitdir:\s*(.+?)\s*$/.exec(first);
  if (!m) return d;
  const entry = path.resolve(d, m[1]);
  let back = '', common = '';
  try {
    back = fs.readFileSync(path.join(entry, 'gitdir'), 'utf8').trim();
    common = fs.readFileSync(path.join(entry, 'commondir'), 'utf8').trim();
  } catch (_) { return d; }
  if (!back || !common || real(path.resolve(entry, back)) !== real(dotGit)) return d;
  const git = real(path.resolve(entry, common));
  return path.basename(git) === '.git' ? path.dirname(git) : git;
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

/* Whether Claude Code trusts folder `cwd` for environment `env`: a Trust (see above). */
function folderTrust(cwd, { env = process.env, platform = process.platform } = {}) {
  const directory = real(String(cwd || '.'));
  const root = repositoryRoot(directory);
  const key = keyOf(root || directory, platform);
  const homeDir = real((env && env.HOME) || os.homedir());
  const home = directory === homeDir || (root || directory) === homeDir;
  const file = configFile(env);
  const c = readConfig(file);
  const p = c && c.data.projects && typeof c.data.projects === 'object' ? c.data.projects[key] : null;
  return { directory, root, key, trusted: !!p && typeof p === 'object' && p[KEY] === true, home, file, dialog: dialogOf({ directory, root, home }) };
}

/* Marks folder `cwd` trusted as Claude Code records it; the Trust after it, with `written`. */
function trustFolder(cwd, { env = process.env, platform = process.platform } = {}) {
  const t = folderTrust(cwd, { env, platform });
  if (t.home) return { ...t, written: false, reason: 'home' };
  if (t.trusted) return { ...t, written: false };
  for (let attempt = 1; attempt <= TRIES; attempt++) {
    const c = readConfig(t.file);
    if (!c) throw Object.assign(new Error(`${t.file} could not be read as JSON, so the folder was not marked trusted.`), { code: 'unreadable' });
    const data = c.data;
    const projects = data.projects && typeof data.projects === 'object' && !Array.isArray(data.projects) ? data.projects : {};
    const was = projects[t.key] && typeof projects[t.key] === 'object' ? projects[t.key] : {};
    const next = { ...data, projects: { ...projects, [t.key]: { ...was, [KEY]: true } } };
    let mode = 0o600;
    try { mode = fs.statSync(t.file).mode & 0o777; } catch (_) { fs.mkdirSync(path.dirname(t.file), { recursive: true }); }
    /* Read again just before the new file goes in: a program that wrote meanwhile is read and written over again. */
    const now = readConfig(t.file);
    if (!now || now.text !== c.text) continue;
    writeAtomic(t.file, `${JSON.stringify(next, null, 2)}\n`, mode);
    const after = folderTrust(cwd, { env, platform });
    if (after.trusted) return { ...after, written: true };
  }
  throw Object.assign(new Error(`${t.file} kept changing, so the folder was not marked trusted.`), { code: 'busy' });
}

/*
 * The engine's calls, for the folder a conversation works in on channel `channel` (the default one when not given),
 * which each conversation has too (callNames), and startOf(conv): how conversation `conv` starts its program now,
 * { sources, env, workspaceTrust? }, the setting sources to pass, the variables to add, and the initialize field for a
 * home folder a page trusted. `log(line)` hears the programs stopped once their folder is trusted.
 */
/* How long a conversation whose folder became trusted has to have had nothing to do before its program is stopped to
   start again with the folder's settings (startAgain). */
const SETTLE_MS = 5000;

function create({ env = process.env, channels = () => [], log = () => {}, settleMs = SETTLE_MS } = {}) {
  const envOf = (channel) => {
    let ch = {};
    try { ch = pick(channels(), String(channel || '')) || {}; } catch (_) { ch = {}; }
    return { ...env, ...(ch.env || {}) };
  };
  /* The keys of the home folders a page trusted while the engine runs, which Claude Code does not record. */
  const accepted = new Set();
  const treated = (t) => (!t.trusted && accepted.has(t.key) ? { ...t, trusted: true, accepted: true } : { ...t, accepted: false });
  const now = (cwd, channel) => treated(folderTrust(cwd, { env: envOf(channel) }));
  /* The conversations whose program was last started with the user's settings alone. */
  const without = new Set();
  /* How many pieces of work each of those last said it leaves running (its `pending` events): background subagents and
     commands that a stop of its program would end with it. */
  const leftRunning = new Map();
  const watch = (c) => {
    if (leftRunning.has(c) || typeof c.on !== 'function') return;
    leftRunning.set(c, 0);
    c.on((ev) => { if (ev && ev.type === 'pending') leftRunning.set(c, Array.isArray(ev.items) ? ev.items.length : 0); });
  };
  const free = (c) => c.status === 'idle' && !(leftRunning.get(c) > 0) && !(typeof c.hasWork === 'function' && c.hasWork());
  /* Each of those whose folder is trusted now has its program stopped, at once when it has nothing to do (no turn, no
     message it was sent, no prompt, nothing it started still running: conversation.js hasWork), else once that has
     been so for SETTLE_MS, as the program may begin a turn of its own for the end of the work it left running. */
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
    /* Whether Claude Code trusts folder `cwd` on channel `channel` now, a page's acceptance of a home folder included;
       it starts nothing and registers no conversation. */
    trustedNow: (cwd, channel) => { try { return now(cwd, channel).trusted === true; } catch (_) { return false; } },
    engine: {
      folderTrust: async (cwd, channel) => now(cwd, channel),
      trustFolder: async (cwd, channel) => {
        const t = trustFolder(cwd, { env: envOf(channel) });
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
      /* Only the home folder is accepted without a record: the directory initialize names is the home folder. */
      const home = () => real((envOf(c.channel()).HOME) || os.homedir());
      return { sources: SOURCES.trusted, env: {}, ...(t.accepted ? { workspaceTrust: { accepted: true, directory: home() } } : {}) };
    },
  };
}

module.exports = { create, folderTrust, trustFolder, configFile, repositoryRoot, dialogOf, DIALOG, KEY, SOURCES, IGNORE_VAR };
