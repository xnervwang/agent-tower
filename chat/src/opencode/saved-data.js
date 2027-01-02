// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * OpenCode 2's saved data that an OpenCode page shows and, at the user's request, changes: the permission rules
 * Allow always saved, the configured MCP servers, the skills and the instruction files (AGENTS.md). Each is read when
 * the page's command is run and at no other time, in a private server (private-server.js) started for it in the
 * environment and inline configuration `opencode acp` starts with, so that it finds the same configuration, plugins
 * and skills the conversations do. Measured on 2.4.1:
 *
 *   permission rules  Allow always saves an allow rule for the folder's project (permission.saved.list, by the
 *                     projectID that location.get gives for the folder). A rule removed with permission.saved.remove
 *                     no longer allows in an `opencode acp` that is running, in its open conversations or new ones:
 *                     OpenCode reads the rules from its database each time it decides. A folder outside a git
 *                     repository has the project "global", which every such folder shares.
 *   MCP servers       config.get gives the configuration documents of the folder from the lowest priority to the
 *                     highest, each with the file it was read from (none for inline configuration); a server named in
 *                     a later document replaces one of that name before it. Nothing here says whether one is
 *                     connected: a private server's connections are not those of `opencode acp`. `opencode mcp add` writes a server into
 *                     the folder's configuration file (or the global one) and starts no server either.
 *   skills            skill.list, once the folder's plugins have started (private-server.js started()); each skill's
 *                     description is the `description` of its SKILL.md's front matter, which skill.list leaves out.
 *   instructions      OpenCode reads its global AGENTS.md (in its configuration folder), then an AGENTS.md in each
 *                     folder from the conversation's up to the home folder (up to the project's root outside the home
 *                     folder); where a folder has no AGENTS.md it reads its CLAUDE.md, and ~/.claude/CLAUDE.md where
 *                     there is no global AGENTS.md, unless OPENCODE_DISABLE_CLAUDE_CODE or
 *                     OPENCODE_DISABLE_CLAUDE_CODE_PROMPT is set. OPENCODE_DISABLE_PROJECT_CONFIG leaves the folders
 *                     out. OpenCode 2 reads CLAUDE.md so from 2.3.1 on (its changelog: "OpenCode again reads
 *                     CLAUDE.md"; 2.0.0, 2.2.0 and 2.2.3 read none, measured). OpenCode 1 (its documentation) reads
 *                     CLAUDE.md too, but only the first of the folders' files going up, and
 *                     OPENCODE_DISABLE_CLAUDE_CODE_PROMPT there leaves out ~/.claude/CLAUDE.md alone. These are found by
 *                     reading the folders, not by asking OpenCode, so they are known for OpenCode 1 too.
 *
 * The private server is given a policy that denies every MCP server (src/opencode/index.js noMcpEnv): one that lives
 * through its folder's start connects every server configured there, as `acp` does for a conversation.
 *
 * Every function that reads a folder takes its real path where it has one: OpenCode records the paths it resolves.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');

const truthy = (v) => v === '1' || String(v || '').toLowerCase() === 'true';
const real = (p) => { try { return fs.realpathSync(p); } catch (_) { return p; } };
const SERVER_NAME = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;
/* The first OpenCode 2 that reads a CLAUDE.md in place of a missing AGENTS.md. */
const CLAUDE_MD_FROM = Object.freeze({ major: 2, minor: 3, patch: 1 });

/* Whether `version` ({ major, minor, patch }, or a major alone) is `from` or later; a build numbered 0.0.0 counts as
   later. */
function atLeast(version, from) {
  const v = typeof version === 'number' ? { major: version, minor: 0, patch: 0 } : version || {};
  const a = [v.major, v.minor, v.patch].map((n) => Number(n) || 0);
  if (a.every((n) => n === 0)) return true;
  const b = [from.major, from.minor, from.patch];
  for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return a[i] > b[i];
  return true;
}

/* Whether `p` is `dir` or below it. */
function inside(p, dir, platform = process.platform) {
  if (!p || !dir) return false;
  const P = platform === 'win32' ? path.win32 : path.posix;
  const norm = (x) => { let s = P.normalize(String(x)).replace(/[\\/]+$/, ''); if (platform === 'win32') s = s.toLowerCase(); return s; };
  const a = norm(p);
  const b = norm(dir);
  return a === b || a.startsWith(`${b}${P.sep}`);
}

/* ---------- MCP servers ---------- */

/* A server's entry in a configuration document: { type: 'local', command } or { type: 'remote', url }, with `disabled`;
   null for anything else. */
function serverOf(v) {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return null;
  if (v.type === 'local' && Array.isArray(v.command) && v.command.every((x) => typeof x === 'string')) {
    return { type: 'local', command: v.command.slice(), ...(v.environment && typeof v.environment === 'object' ? { environment: Object.keys(v.environment) } : {}), disabled: v.disabled === true };
  }
  if (v.type === 'remote' && typeof v.url === 'string') return { type: 'remote', url: v.url, disabled: v.disabled === true };
  return null;
}

/* The servers of config.get's `entries`: [{ name, type, command | url, disabled, file }], `file` '' for inline
   configuration, sorted by name. A document's servers are under mcp.servers; one that names servers directly under
   `mcp` (as OpenCode 1 does) is read too. */
function mcpServers(entries) {
  const out = new Map();
  for (const e of Array.isArray(entries) ? entries : []) {
    if (!e || e.type !== 'document' || !e.info || typeof e.info !== 'object') continue;
    const mcp = e.info.mcp;
    if (!mcp || typeof mcp !== 'object') continue;
    const list = mcp.servers && typeof mcp.servers === 'object' ? mcp.servers : mcp;
    for (const [name, v] of Object.entries(list)) {
      const s = serverOf(v);
      if (s && SERVER_NAME.test(name)) out.set(name, { name, ...s, file: typeof e.path === 'string' ? e.path : '' });
    }
  }
  return [...out.values()].sort((a, b) => a.name.localeCompare(b.name));
}

/* The file `opencode mcp add` writes in folder `dir`: the first of these that is there, else opencode.json. */
function configFileIn(dir, exists = fs.existsSync) {
  const names = ['opencode.json', 'opencode.jsonc', path.join('.opencode', 'opencode.json'), path.join('.opencode', 'opencode.jsonc')];
  const found = names.map((n) => path.join(dir, n)).find((f) => { try { return exists(f) && fs.statSync(f).isFile(); } catch (_) { return false; } });
  return found || path.join(dir, names[0]);
}

/* The words of a command line split as a POSIX shell splits them, without its expansions: quotes keep spaces, a
   backslash keeps the next character outside single quotes. Null when a quote is left open. */
function splitWords(line) {
  const words = [];
  let cur = '';
  let has = false;
  let q = '';
  const s = String(line || '');
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q === "'") { if (c === "'") q = ''; else cur += c; continue; }
    if (q === '"') {
      if (c === '"') q = '';
      else if (c === '\\' && i + 1 < s.length && '"\\$`'.includes(s[i + 1])) cur += s[++i];
      else cur += c;
      continue;
    }
    if (c === "'" || c === '"') { q = c; has = true; continue; }
    if (c === '\\' && i + 1 < s.length) { cur += s[++i]; has = true; continue; }
    if (/\s/.test(c)) { if (has || cur) words.push(cur); cur = ''; has = false; continue; }
    cur += c;
  }
  if (q) return null;
  if (has || cur) words.push(cur);
  return words;
}

/* `NAME=value` words as { NAME: value }; null when one is not of that form. */
function pairs(words) {
  const out = {};
  for (const w of words || []) {
    const m = /^([A-Za-z_][A-Za-z0-9_.-]*)=(.*)$/s.exec(w);
    if (!m) return null;
    out[m[1]] = m[2];
  }
  return out;
}

/* The arguments of `opencode mcp add` for { name, global, command (words), url, environment, headers }; throws for a
   server that cannot be added so. */
function mcpAddArgs({ name, global = false, command, url, environment, headers } = {}) {
  if (!SERVER_NAME.test(String(name || ''))) throw new Error('A server name has letters, digits, dots, dashes and underscores, and starts with a letter or a digit.');
  const args = ['mcp', 'add', name];
  if (global) args.push('--global');
  if (url) {
    let u;
    try { u = new URL(url); } catch (_) { throw new Error(`Not a URL: ${String(url).slice(0, 200)}`); }
    if (!/^https?:$/.test(u.protocol)) throw new Error('A remote server\'s URL starts with http:// or https://.');
    args.push('--url', url);
    for (const [k, v] of Object.entries(headers || {})) args.push('--header', `${k}=${v}`);
    return args;
  }
  if (!Array.isArray(command) || !command.length || !command[0]) throw new Error('A local server needs the command that starts it.');
  for (const [k, v] of Object.entries(environment || {})) args.push('--env', `${k}=${v}`);
  return [...args, '--', ...command];
}

/* ---------- skills ---------- */

/* The front matter's `description` in a SKILL.md's text; '' when there is none. */
function descriptionOf(text) {
  const m = /^\uFEFF?---\r?\n([\s\S]*?)\r?\n---\r?\n?/.exec(String(text || ''));
  if (!m) return '';
  const lines = m[1].split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const d = /^description:\s*(.*)$/.exec(lines[i]);
    if (!d) continue;
    let v = d[1].trim();
    if (/^[>|][-+]?$/.test(v)) {
      const more = [];
      for (let j = i + 1; j < lines.length && /^\s+\S/.test(lines[j]); j++) more.push(lines[j].trim());
      return more.join(' ');
    }
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
    return v;
  }
  return '';
}

/*
 * The skills that skill.list gives for folder `cwd`: [{ id, name, description, path, scope }], scope 'builtin' (a
 * skill:// one), 'project' (in the folder's project, `projectDir`), 'global' (in OpenCode's configuration folder,
 * ~/.claude/skills or ~/.agents/skills) or 'other' (a configured source, a folder above the project, a plugin's),
 * sorted by scope and then name. `read(file)` gives a SKILL.md's text for its description; a built-in one's comes from
 * the `content` skill.list gives it, where that text has front matter.
 */
function skillRows(list, { projectDir = '', configDir = '', home = os.homedir(), platform = process.platform, read = (f) => fs.readFileSync(f, 'utf8') } = {}) {
  const order = { project: 0, global: 1, other: 2, builtin: 3 };
  const homes = [configDir && path.join(configDir, 'skills'), path.join(home, '.claude', 'skills'), path.join(home, '.agents', 'skills')].filter(Boolean);
  const under = (p, dirs) => dirs.some((d) => inside(p, d, platform) || inside(p, real(d), platform));
  const rows = [];
  for (const s of Array.isArray(list) ? list : []) {
    if (!s || typeof s.name !== 'string' || !s.name) continue;
    const p = typeof s.path === 'string' ? s.path : '';
    const builtin = /^skill:\/\//.test(p);
    const scope = builtin ? 'builtin' : projectDir && under(p, [projectDir]) ? 'project' : under(p, homes) ? 'global' : 'other';
    let description = '';
    /* A built-in skill has no file on disk: its description is read from the text skill.list gives with it. */
    if (builtin) description = typeof s.content === 'string' ? descriptionOf(s.content) : '';
    else if (p && path.isAbsolute(p)) { try { description = descriptionOf(read(p)); } catch (_) { description = ''; } }
    rows.push({ id: typeof s.id === 'string' ? s.id : s.name, name: s.name, description, path: p, scope });
  }
  return rows.sort((a, b) => order[a.scope] - order[b.scope] || a.name.localeCompare(b.name));
}

/* ---------- instructions ---------- */

/*
 * The instruction files OpenCode reads for a conversation in folder `cwd`, as the top of this file says:
 * { global: row, folders: [row], claude: whether CLAUDE.md stands in, projectOff }, a row being
 * { file, exists, standsIn } where `standsIn` marks a CLAUDE.md read in place of a missing AGENTS.md. `global.file`
 * is the global AGENTS.md when it is there or nothing stands in for it. folders[0] is `cwd`'s own (its AGENTS.md when
 * neither file is there); the others are only the folders that have one, nearest first. `version` is OpenCode's
 * ({ major, minor, patch }).
 */
function instructionFiles({ cwd, configDir, home = os.homedir(), env = process.env, exists = fs.existsSync, platform = process.platform, version = CLAUDE_MD_FROM }) {
  const line = (typeof version === 'number' ? version : version && version.major) || 1;
  const promptOff = truthy(env.OPENCODE_DISABLE_CLAUDE_CODE_PROMPT);
  const claude = (line < 2 || atLeast(version, CLAUDE_MD_FROM)) && !(truthy(env.OPENCODE_DISABLE_CLAUDE_CODE) || (line >= 2 && promptOff));
  const homeClaudeOn = claude && !promptOff;
  const projectOff = truthy(env.OPENCODE_CONFIG_PROJECT_DISABLE || env.OPENCODE_DISABLE_PROJECT_CONFIG);
  const isFile = (f) => { try { return exists(f) && fs.statSync(f).isFile(); } catch (_) { return false; } };
  const P = platform === 'win32' ? path.win32 : path.posix;
  const of = (dir) => {
    const agents = P.join(dir, 'AGENTS.md');
    if (isFile(agents)) return { file: agents, exists: true, standsIn: false };
    const cl = P.join(dir, 'CLAUDE.md');
    if (claude && isFile(cl)) return { file: cl, exists: true, standsIn: true };
    return { file: agents, exists: false, standsIn: false };
  };
  const globalAgents = configDir ? P.join(configDir, 'AGENTS.md') : '';
  const homeClaude = P.join(home, '.claude', 'CLAUDE.md');
  let global;
  if (globalAgents && isFile(globalAgents)) global = { file: globalAgents, exists: true, standsIn: false };
  else if (homeClaudeOn && isFile(homeClaude)) global = { file: homeClaude, exists: true, standsIn: true };
  else global = globalAgents ? { file: globalAgents, exists: false, standsIn: false } : null;
  const folders = [];
  if (cwd && P.isAbsolute(cwd) && !projectOff) {
    folders.push(of(cwd));
    /* Up to the home folder when the folder is in it, else up to the repository's root. */
    let stop = '';
    if (inside(cwd, home, platform)) stop = home;
    else { for (let d = cwd; ; d = P.dirname(d)) { if (exists(P.join(d, '.git'))) { stop = d; break; } if (P.dirname(d) === d) break; } }
    if (stop) {
      for (let d = P.dirname(cwd); inside(d, stop, platform) && d !== cwd; d = P.dirname(d)) {
        if (line < 2 && folders.some((x) => x.exists)) break;
        const r = of(d);
        if (r.exists && (!global || r.file !== global.file)) folders.push(r);
        if (d === stop || P.dirname(d) === d) break;
      }
    }
  }
  return { global, folders, claude, projectOff };
}

module.exports = { mcpServers, serverOf, configFileIn, splitWords, pairs, mcpAddArgs, descriptionOf, skillRows, instructionFiles, inside, atLeast, SERVER_NAME, CLAUDE_MD_FROM };
