// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The links of Claude Code's part of Account & usage (src/engines/claude/account.js), as Claude Code's own panel has
 * them:
 *
 *   agentTower.chat.openClaudeAccountUsage   View details: the Account and usage dialog of a conversation's chat page,
 *                                            brought to the front ({ sessionId })
 *   agentTower.chat.logOutOfClaude           Log out: after "Log out?", `claude auth logout` with a channel's program,
 *                                            as Claude Code's Sign out runs it ({ channel?, stillSet? }), then says how
 *                                            it went in Claude Code's words and has Account & usage read again
 *
 * deps:
 *   vscode, log(line)
 *   engines()            the engines that sign in ({ id, label, channels(), program() }, src/engines/index.js)
 *   openUsage(sessionId) brings the conversation's chat page to the front and opens the dialog there; false when it
 *                        could not
 *   front()              optional: the Claude Code conversation of the chat tab in front, for the command run with
 *                        no conversation named; '' for none
 *   accountChanged()     optional: makes Account & usage read its parts again
 *   showLogs()           optional: shows the extension's log
 *   run(command, args, opts)   optional, for checks: Promise of { code, stdout, stderr }
 */
const cp = require('child_process');
const brand = require('../brand');
const noticeTime = require('../shared/notice-time');
const { launchOf } = require('../../../src/engines/channels');

const COMMANDS = Object.freeze({ usage: `${brand.prefix}.openClaudeAccountUsage`, logOut: `${brand.prefix}.logOutOfClaude` });
const LOG_OUT = 'Log out';
const SHOW_LOGS = 'Show logs';
const OPEN_PAGE = 'Open page';
/* How long the program may take to log out, as Claude Code's panel waits for it. */
const LOGOUT_MS = 60000;
const SIGNED_OUT = 'Signed out of Claude';
const NOT_FINISHED = 'Couldn’t finish signing out, so some credentials may remain on this computer. Try again.';
const messageOf = (e) => String((e && e.message) || e || 'unknown error');

/* The last line of `text` that is a JSON object, or null. */
function lastJson(text) {
  const lines = String(text || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  for (let i = lines.length - 1; i >= 0; i--) {
    if (!lines[i].startsWith('{')) continue;
    try { const v = JSON.parse(lines[i]); if (v && typeof v === 'object' && !Array.isArray(v)) return v; } catch (_) { /* not this line */ }
  }
  return null;
}

/*
 * What `claude auth logout --json` said, as Claude Code's panel reads it: { ok } once it logged out; with
 * `unconfirmed` { message, url } when the program could not confirm that the claude.ai sign-in was revoked; not ok with
 * `remains` (its words) and maybe `revokeUrl` when credentials were left behind (`left` or `unknown` in its answer).
 * A program that ends well without a readable answer (one behind a wrapper that drops --json) counts as logged out.
 */
function logoutResult({ code, stdout }) {
  if (code !== 0) return { ok: false };
  const o = lastJson(stdout);
  if (!o) return { ok: true };
  const message = typeof o.message === 'string' ? o.message.trim().slice(0, 1000) : '';
  const url = typeof o.revokeUrl === 'string' && /^https?:\/\//.test(o.revokeUrl) ? o.revokeUrl : '';
  if (message && (o.left !== undefined || o.unknown !== undefined)) return { ok: false, remains: message, ...(url ? { revokeUrl: url } : {}) };
  if (message && url) return { ok: true, unconfirmed: { message, url } };
  return { ok: true };
}

/* What the notification says of `r` (logoutResult()), with `stillSet` the engine's word on a variable the program
   would still sign in with: { level: 'info' | 'warning' | 'error', text, buttons, url }. */
function logoutNotice(r, stillSet) {
  if (r.ok && !r.unconfirmed) {
    const note = stillSet && typeof stillSet.note === 'string' && stillSet.note ? stillSet.note : '';
    return { level: 'info', text: note || SIGNED_OUT, buttons: [], url: '' };
  }
  if (r.ok) return { level: 'warning', text: r.unconfirmed.message, buttons: [OPEN_PAGE], url: r.unconfirmed.url };
  const said = r.remains || NOT_FINISHED;
  const url = r.revokeUrl || '';
  const text = url && !said.includes(url) ? `${said} A Claude account sign-in may still work until you revoke it at ${url}` : said;
  return { level: 'error', text, buttons: [SHOW_LOGS, ...(url ? [OPEN_PAGE] : [])], url };
}

/* Runs `command` with `args` and the input '' for at most `timeout`: { code, stdout, stderr }; code -1 when it could not
   start or ran too long. */
function runOnce(command, args, { env, cwd, timeout }) {
  return new Promise((resolve) => {
    let child;
    try {
      child = cp.execFile(command, args, { env, cwd, timeout, maxBuffer: 1024 * 1024, windowsHide: true }, (err, stdout, stderr) => {
        const code = err ? (typeof err.code === 'number' ? err.code : -1) : 0;
        resolve({ code, stdout: String(stdout || ''), stderr: String(stderr || '') || (err && typeof err.code !== 'number' ? messageOf(err) : '') });
      });
    } catch (e) { resolve({ code: -1, stdout: '', stderr: messageOf(e) }); return; }
    if (child.stdin) child.stdin.end('');
  });
}

function createClaudeAccount({ vscode, log = () => {}, engines, openUsage, front = () => '', accountChanged = () => {}, showLogs = () => {}, run = runOnce }) {
  const claude = () => (engines() || []).find((x) => x && x.id === 'claude') || null;
  const channelNames = (e) => { try { return (e.channels() || []).map((c) => c.name); } catch (_) { return []; } };

  /* The channel to log out of: the one named, the only one, or the one picked. null when the user picked none. */
  async function channelOf(e, arg) {
    const names = channelNames(e);
    const asked = arg && typeof arg.channel === 'string' ? arg.channel : typeof arg === 'string' ? arg : '';
    if (asked && names.includes(asked)) return asked;
    if (names.length <= 1) return names[0] || '';
    const pick = await vscode.window.showQuickPick(names, { placeHolder: 'The Claude Code channel to log out of' });
    return typeof pick === 'string' ? pick : null;
  }

  async function logOut(arg) {
    const e = claude();
    if (!e) { Promise.resolve(noticeTime.warning(vscode, 'Claude Code is not available here.')).catch(() => {}); return false; }
    const name = await channelOf(e, arg);
    if (name === null) return false;
    const many = channelNames(e).length > 1;
    const detail = `You’ll need to sign in again to keep using Claude Code${many && name ? ` on the channel ${name}` : ''}.`;
    const yes = await vscode.window.showWarningMessage('Log out?', { modal: true, detail }, LOG_OUT);
    if (yes !== LOG_OUT) return false;
    const channel = (e.channels() || []).find((c) => c.name === name) || (e.channels() || [])[0];
    const l = channel ? launchOf(channel, { program: await e.program(), args: ['auth', 'logout', '--json'], baseEnv: process.env }) : null;
    let r;
    if (!l) {
      log('Claude Code log out: the program was not found');
      r = { ok: false };
    } else {
      const folder = (vscode.workspace.workspaceFolders || []).find((f) => f.uri && f.uri.scheme === 'file');
      const out = await run(l.command, l.args, { env: l.env, cwd: folder ? folder.uri.fsPath : undefined, timeout: LOGOUT_MS });
      if (out.code !== 0) log(`claude auth logout didn't finish (exit ${out.code}): ${String(out.stderr || '').trim().slice(0, 500) || 'it gave no reason'}`);
      r = logoutResult(out);
    }
    try { accountChanged(); } catch (_) { /* read again with the next change */ }
    const stillSet = arg && typeof arg === 'object' && arg.stillSet && typeof arg.stillSet === 'object' ? arg.stillSet : null;
    const n = logoutNotice(r, stillSet);
    const shown = n.level === 'info' ? noticeTime.info(vscode, n.text) : n.level === 'warning' ? noticeTime.warning(vscode, n.text, ...n.buttons) : noticeTime.error(vscode, n.text, ...n.buttons);
    Promise.resolve(shown).then((pick) => {
      if (pick === SHOW_LOGS) showLogs();
      else if (pick === OPEN_PAGE && n.url) Promise.resolve(vscode.env.openExternal(vscode.Uri.parse(n.url))).catch(() => {});
    }, () => {});
    return r.ok;
  }

  async function openDetails(arg) {
    const named = arg && typeof arg.sessionId === 'string' ? arg.sessionId : typeof arg === 'string' ? arg : '';
    let sessionId = named;
    if (!sessionId) { try { sessionId = String(front() || ''); } catch (_) { sessionId = ''; } }
    if (!sessionId) { Promise.resolve(noticeTime.info(vscode, 'Open a Claude Code conversation to see its account and usage.')).catch(() => {}); return false; }
    try { return (await openUsage(sessionId)) !== false; } catch (err) { log(`Account and usage: ${messageOf(err)}`); return false; }
  }

  return {
    logOut,
    openDetails,
    register() {
      return [
        vscode.commands.registerCommand(COMMANDS.usage, (arg) => openDetails(arg)),
        vscode.commands.registerCommand(COMMANDS.logOut, (arg) => logOut(arg)),
      ];
    },
  };
}

module.exports = { createClaudeAccount, logoutResult, logoutNotice, lastJson, COMMANDS, SIGNED_OUT, NOT_FINISHED, LOGOUT_MS };
