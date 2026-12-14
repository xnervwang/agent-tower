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
 * home folder: projects[<key>].hasTrustDialogAccepted, <key> being the real path of the folder's git repository root
 * when the folder is in a repository, else of the folder itself (2.1.346, as `claude workspace-trust --json` reports
 * it). So trusting a folder of a repository trusts the whole repository; trust of another folder above it does not
 * count, nor a key that reaches the folder through a symbolic link. The home folder is never kept trusted: the program
 * refuses to record it.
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
 * resolving to a Trust: { directory, root, key, trusted, home, file, dialog }, and for trustFolder `written` too. `root`
 * is '' outside a repository; `home` is true for the home folder, which trustFolder() does not write (`written` false,
 * `reason` 'home'); `dialog` holds the box's words for the folder.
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

/* The git repository root above or at `dir` (real path), or ''. */
function repositoryRoot(dir) {
  for (let d = dir, hops = 0; hops < 256; hops++) {
    try { fs.lstatSync(path.join(d, '.git')); return d; } catch (_) { /* not here */ }
    const up = path.dirname(d);
    if (up === d) return '';
    d = up;
  }
  return '';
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
  return { directory, root, key, trusted: !home && !!p && typeof p === 'object' && p[KEY] === true, home, file, dialog: dialogOf({ directory, root, home }) };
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

/* The engine's calls, for the folder a conversation works in on channel `channel` (the default one when not given). */
function create({ env = process.env, channels = () => [] } = {}) {
  const envOf = (channel) => {
    let ch = {};
    try { ch = pick(channels(), String(channel || '')) || {}; } catch (_) { ch = {}; }
    return { ...env, ...(ch.env || {}) };
  };
  return {
    callNames: ['folderTrust', 'trustFolder'],
    engine: {
      folderTrust: async (cwd, channel) => folderTrust(cwd, { env: envOf(channel) }),
      trustFolder: async (cwd, channel) => trustFolder(cwd, { env: envOf(channel) }),
    },
  };
}

module.exports = { create, folderTrust, trustFolder, configFile, repositoryRoot, dialogOf, DIALOG, KEY };
