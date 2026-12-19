// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Claude Code's trust in a folder, which these pages ask for as Claude Code's own panel does. Claude Code reads a
 * folder's .claude/settings.json and .mcp.json, which can run programs, only once someone trusted the folder; its answer
 * is kept in its config file (.claude.json in CLAUDE_CONFIG_DIR, else in the home folder) as
 * projects[<folder>].hasTrustDialogAccepted, and a folder under a trusted one is trusted too. A conversation of these
 * pages runs whether or not the folder is trusted, but what it starts from its shell does not: `claude --bg` and
 * `claude -p` in a folder nobody trusted stop with "Workspace not trusted. Run `claude` in <folder> once and accept the
 * trust prompt, then retry."
 *
 * The Claude Code panel asks before its first session in a folder, since it starts none in a folder nobody trusted,
 * and so do these pages (src/host/claude-folder-trust.js). A conversation a page did not start, as one another
 * conversation's message started, can still run in a folder nobody trusted, so these pages also ask when a command of
 * a conversation stopped for want of that trust, with the panel's words, and once it is trusted they tell the
 * conversation, so that the agent can start the command again. A conversation that says and marks its folder's trust
 * itself (folderTrust() and trustFolder(), src/engines/claude/trust.js) is asked and told; for another the answer is
 * written as Claude Code writes it. The home folder is never asked about: Claude Code keeps no answer for it. On Windows
 * Claude Code keys a folder with forward slashes, as the program spells the folder it starts in, and a folder above a
 * trusted one is not trusted, so there both are read and written as the engine reads and writes its own folders
 * (src/engines/claude/trust.js folderTrust(), trustFolder()), and a folder is the conversation's whatever the case of
 * its letters.
 *
 *   configFile(env, home)            the path of Claude Code's config file
 *   trustedIn(config, folder)        whether `folder`, or a folder above it, is trusted in a parsed config
 *   untrustedFolderOf(text)          the folder a command's output says is not trusted, '' when it does not name one,
 *                                    null when it does not say so
 *   createClaudeTrust(deps)          { heard(id, event, folder), trust(folder) }
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { writeAtomic } = require('../shared/files');
const noticeTime = require('../shared/notice-time');
const { withEnd } = require('../notices');

const ASK = 'Trust this folder in Claude Code?';
const TRUST = 'Trust Folder';
const DONT = 'Don’t Trust';
const NOT_TRUSTED = /Workspace not trusted\b/;
/* The CLI's own message names the folder: "Run `claude` in <folder> once and accept the trust prompt". */
const NAMED = /Run `claude` in (.+?) once and accept the trust (?:prompt|dialog)/;
/* What the agent is told once the folder is trusted. */
const NOTICE_HEAD = 'Agent Tower notice, not a message from the user:';

const configFile = (env = process.env, home = os.homedir()) => (env && env.CLAUDE_CONFIG_DIR
  ? path.join(env.CLAUDE_CONFIG_DIR, '.claude.json') : path.join(home, '.claude.json'));

/* The folder and those above it, nearest first. */
function upFrom(folder) {
  const out = [];
  let at = path.resolve(folder);
  for (;;) {
    out.push(at);
    const up = path.dirname(at);
    if (up === at) return out;
    at = up;
  }
}

function trustedIn(config, folder) {
  const projects = config && typeof config === 'object' && config.projects && typeof config.projects === 'object' ? config.projects : {};
  return upFrom(folder).some((f) => !!projects[f] && projects[f].hasTrustDialogAccepted === true);
}

function untrustedFolderOf(text) {
  const t = typeof text === 'string' ? text : '';
  if (!NOT_TRUSTED.test(t)) return null;
  const m = NAMED.exec(t);
  return m ? m[1].trim().replace(/^["'`]|["'`]$/g, '') : '';
}

const readConfig = (file) => { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { return e && e.code === 'ENOENT' ? {} : null; } };

/*
 * deps:
 *   vscode
 *   env(), home       where Claude Code's config is (configFile)
 *   send(id, text)    sends a conversation a message, as the user's are sent
 *   idle(id)          whether conversation `id` has no turn running
 *   onIdle(id, fn)    calls fn once that conversation's turn has ended; { dispose }
 *   log(line)
 *   platform          the system's (process.platform), and `engineTrust` the engine's trust.js, for a check
 */
function createClaudeTrust({ vscode, env = () => process.env, home = os.homedir(), send = () => {}, idle = () => true, onIdle = null, log = () => {},
  platform = process.platform, engineTrust = null } = {}) {
  const windows = platform === 'win32';
  const P = windows ? path.win32 : path;
  const engine = () => engineTrust || require('../../../src/engines/claude/trust');
  /* Whether two paths name one folder: on Windows whatever the case of their letters and their separators. */
  const same = (a, b) => (windows ? path.win32.resolve(a).toLowerCase() === path.win32.resolve(b).toLowerCase() : path.resolve(a) === path.resolve(b));
  /* The environment the engine reads Claude Code's config in, with this home folder. */
  const engineEnv = () => ({ ...(env() || process.env), HOME: home });
  /* The folders whose question is on screen, and the tool results already heard (a conversation open in two tabs is
     heard by each). */
  const asking = new Map();
  const heardIds = new Set();
  const file = () => configFile(env() || process.env, home);
  const isHome = (folder) => same(folder, home);
  const trusted = (folder) => {
    if (windows) { try { return engine().folderTrust(folder, { env: engineEnv(), platform }).trusted === true; } catch (_) { return false; } }
    const c = readConfig(file());
    return !!c && trustedIn(c, folder);
  };

  /* Records Claude Code's trust in `folder` as Claude Code does, keeping the rest of its config. Resolves to whether
     the folder is trusted afterwards. */
  async function trust(folder) {
    if (windows) {
      try {
        const t = engine().trustFolder(folder, { env: engineEnv(), platform });
        log(`Claude Code trust: ${folder} ${t.trusted ? 'is trusted now' : 'was not marked trusted'} (${t.file})`);
        return t.trusted === true;
      } catch (e) { log(`Claude Code trust: ${folder}: ${e.message}`); return false; }
    }
    const f = file();
    const c = readConfig(f);
    if (!c || typeof c !== 'object' || Array.isArray(c)) { log(`Claude Code trust: ${f} could not be read; ${folder} is left as it is`); return false; }
    if (trustedIn(c, folder)) return true;
    const projects = c.projects && typeof c.projects === 'object' && !Array.isArray(c.projects) ? c.projects : {};
    const next = { ...c, projects: { ...projects, [folder]: { ...(projects[folder] || {}), hasTrustDialogAccepted: true } } };
    let mode;
    try { mode = fs.statSync(f).mode & 0o777; } catch (_) { mode = 0o600; }
    try {
      fs.mkdirSync(path.dirname(f), { recursive: true });
      writeAtomic(f, `${JSON.stringify(next, null, 2)}\n`, mode, { tag: '.agent-tower', tries: 3 });
    } catch (e) { log(`Claude Code trust: writing ${f}: ${e.message}`); return false; }
    const ok = trusted(folder);
    log(`Claude Code trust: ${folder} ${ok ? 'is trusted now' : 'was written as trusted but does not read back so'} (${f})`);
    return ok;
  }

  /* The question, once at a time for a folder, in the Claude Code panel's words: what trusting it lets run. */
  function ask(folder, why, mark = trust) {
    if (asking.has(folder)) return asking.get(folder);
    const text = `${why} ${ASK} Claude Code then reads its .claude/settings.json and .mcp.json, and any .mcp.json in the folders above it, which can run `
      + 'programs on your computer: hooks, environment variables, helper commands, and MCP servers. Trust the folder only if you created it or know who did.';
    const p = Promise.resolve(noticeTime.warning(vscode, text, TRUST, DONT)).then((pick) => (pick === TRUST ? mark(folder) : false), () => false)
      .finally(() => asking.delete(folder));
    asking.set(folder, p);
    return p;
  }

  return {
    /* An event of Claude Code conversation `id`, which works in `folder`: a tool's output saying the folder is not
       trusted offers the trust again, and once given tells the conversation. `conv`, when it has folderTrust() and
       trustFolder(), is asked whether the folder is trusted and marks it so. */
    heard(id, ev, folder, conv = null) {
      if (!ev || ev.type !== 'toolResult') return Promise.resolve(null);
      const named = untrustedFolderOf(ev.content);
      if (named === null) return Promise.resolve(null);
      const key = `${id}:${ev.id || ''}`;
      if (ev.id && heardIds.has(key)) return Promise.resolve(null);
      heardIds.add(key);
      if (heardIds.size > 500) heardIds.delete(heardIds.values().next().value);
      const where = named && P.isAbsolute(named) ? named : folder;
      if (typeof where !== 'string' || !P.isAbsolute(where)) return Promise.resolve(null);
      if (isHome(where)) {
        Promise.resolve(noticeTime.warning(vscode, 'Claude Code keeps no trust for the home folder, so claude --bg and claude -p cannot start there. '
          + 'Open the conversation in a project folder instead.')).catch(() => {});
        return Promise.resolve(false);
      }
      const own = conv && typeof conv.folderTrust === 'function' && typeof conv.trustFolder === 'function' && (windows ? same(where, folder) : where === folder) ? conv : null;
      const known = own ? Promise.resolve().then(() => own.folderTrust()).then((t) => !!t && t.trusted === true, () => false) : Promise.resolve(trusted(where));
      const mark = own ? () => Promise.resolve().then(() => own.trustFolder()).then((t) => !!t && t.trusted === true, (e) => { log(`Claude Code trust: ${e.message}`); return false; }) : trust;
      return known.then((yes) => (yes ? true : ask(where, `A command of a Claude Code conversation stopped: Claude Code has not trusted ${where}.`, mark).then((ok) => {
        if (!ok) return false;
        const text = withEnd(`${NOTICE_HEAD} The user trusted ${where} in Claude Code. A \`claude --bg\` or \`claude -p\` that stopped with "Workspace not trusted" can be started again.`);
        const tell = () => { try { send(id, text); } catch (e) { log(`telling ${id} the folder is trusted: ${e.message}`); } };
        if (idle(id) || typeof onIdle !== 'function') tell();
        else onIdle(id, tell);
        return true;
      })));
    },
    trust,
  };
}

module.exports = { createClaudeTrust, configFile, trustedIn, untrustedFolderOf, ASK, TRUST, DONT, NOTICE_HEAD };
