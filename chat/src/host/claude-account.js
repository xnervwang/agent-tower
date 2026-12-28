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
 *   agentTower.chat.claudeAccountUsageView   what that dialog shows of a conversation ({ sessionId }), for the session
 *                                            list to draw it in place, as Claude Code's Sessions view opens it beside
 *                                            the list: { view } (ClaudeExtras.usageView), or null when the engine has
 *                                            not reported the conversation's account, once the conversation's program
 *                                            has given its figures again where the engine can ask (refreshUsage), as
 *                                            Claude Code's dialog asks each time it opens; with `manageUrl`, the page of
 *                                            Manage usage on claude.ai, while the dialog links it. With
 *                                            { sessionId, waiting: true }, what the dialog shows until the figures
 *                                            come, returned at once (ClaudeExtras.waitingUsageView)
 *   agentTower.chat.logOutOfClaude           Log out: `claude auth logout` with a channel's program, as Claude Code's
 *                                            Logout runs it, without asking first and with "Signing out of Claude…"
 *                                            while it runs ({ channel?, cwd?, stillSet? }, `cwd` the folder it runs in);
 *                                            then it says how it went in Claude Code's words and has Account & usage
 *                                            read again. When the program would still sign in otherwise (a provider's
 *                                            switch such as CLAUDE_CODE_USE_BEDROCK, a key or token variable, an
 *                                            apiKeyHelper), it says that instead of "Signed out of Claude"
 *
 * accountActionsOffered() says whether a Claude Code page's command menu has Switch account and Sign out, as Claude
 * Code's panel has them (src/host/claude-extras.js offers them).
 *
 * deps:
 *   vscode, log(line)
 *   engines()            the engines that sign in ({ id, label, channels(), program() }, src/engines/index.js)
 *   engine()             optional: the Claude Code engine's own object (backend.engine('claude')), whose accountInfo()
 *                        and refreshUsage() give the dialog's figures; those of engines() have neither
 *   openUsage(sessionId) brings the conversation's chat page to the front and opens the dialog there; false when it
 *                        could not
 *   front()              optional: the Claude Code conversation of the chat tab in front, for the command run with
 *                        no conversation named; '' for none
 *   accountChanged()     optional: makes Account & usage read its parts again
 *   showLogs()           optional: shows the extension's log
 *   run(command, args, opts)   optional, for checks: Promise of { code, stdout, stderr }
 *   env, home, managed   optional, for checks: the environment, home folder and managed settings file the program
 *                        is read with for what it would still sign in with (this process's by default)
 */
const cp = require('child_process');
const os = require('os');
const path = require('path');
const brand = require('../brand');
const noticeTime = require('../../../src/notice-time');
const { launchOf } = require('../../../src/engines/channels');
/* The engine's reading of what a channel's program signs in with, loaded when a log out first needs it. */
const engineAccount = () => require('../../../src/engines/claude/account');

const COMMANDS = Object.freeze({ usage: `${brand.prefix}.openClaudeAccountUsage`, usageView: `${brand.prefix}.claudeAccountUsageView`, logOut: `${brand.prefix}.logOutOfClaude` });
/* The dialog's words and figures, as the chat page lays them out (chat/media/claude-extras.js usageView), or what it
   shows while they are awaited (`waiting`, waitingUsageView); once they have come, with `insights`, What's
   contributing to your limits usage? as the chat page words it (insightsView), where there is any. */
const usageView = (details, now, waiting = false) => {
  const page = require('../../media/claude-extras');
  const v = waiting ? page.waitingUsageView(details, now) : page.usageView(details, now);
  const insights = waiting ? null : page.insightsView(details && details.behaviors);
  return { ...v, ...(v.manage ? { manageUrl: page.MANAGE_USAGE } : {}), ...(insights ? { insights } : {}) };
};
const SHOW_LOGS = 'Show logs';
const OPEN_PAGE = 'Open page';
/* How long the program may take to log out, as Claude Code's panel waits for it. */
const LOGOUT_MS = 60000;
const SIGNING_OUT = 'Signing out of Claude…';
const SIGNED_OUT = 'Signed out of Claude';
const NOT_FINISHED = 'Couldn’t finish signing out, so some credentials may remain on this computer. Try again.';
/* After a program started through a wrapper logged out, which may have run elsewhere. */
const THROUGH_WRAPPER = 'Signed out, but credentials may remain on this computer. If your process wrapper uses another machine or a container, run “claude auth logout” in a terminal on this computer.';
const messageOf = (e) => String((e && e.message) || e || 'unknown error');
const on = (v) => /^(1|true|yes|on)$/i.test(String(v === undefined || v === null ? '' : v).trim());

/* The engine's names of the ways the program signs in to an Anthropic account (src/engines/claude/account.js): a
   claude.ai account, an API key, an auth token, none found, and '' when a process wrapper decides. Any other is a
   cloud provider's. */
const ANTHROPIC_SIGN_INS = Object.freeze(['claudeAi', 'apiKey', 'authToken', 'none', '']);
/* The variable with which Claude Code's panel leaves signing in to something else. */
const SKIP_SIGN_IN = 'CLAUDE_CODE_SKIP_AUTH_LOGIN';

/*
 * Whether a Claude Code page's command menu offers Switch account and Sign out, as Claude Code's panel does: while the
 * program signs in to an Anthropic account rather than through Amazon Bedrock, Google Vertex AI, Microsoft Foundry or
 * another provider, and SKIP_SIGN_IN is not on in `env`. `method` is how the engine says the program signs in (the
 * Account and usage dialog's signIn.method); not a string when the engine says nothing, which offers neither. With no
 * sign-in found the panel shows its sign-in page in place of the session, so neither is offered then unless the
 * prompt to sign in is turned off (`promptOff`).
 */
function accountActionsOffered({ method, env = {}, promptOff = false } = {}) {
  if (typeof method !== 'string' || !ANTHROPIC_SIGN_INS.includes(method)) return false;
  if (signInSkipped(env)) return false;
  return method !== 'none' || promptOff === true;
}
/* Whether SKIP_SIGN_IN is on in `env`: Claude Code's panel then shows no sign-in page either. */
const signInSkipped = (env) => !!env && on(env[SKIP_SIGN_IN]);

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

/* What the notification says of `r` (logoutResult()), with `stillSet` the engine's word on what the program would
   still sign in with (account.js stillSet) and `throughWrapper` true when the channel starts the program through a
   wrapper: { level: 'info' | 'warning' | 'error', text, buttons, url }. What the program still signs in with is said
   before the wrapper's words, as it says that the conversations go on working. */
function logoutNotice(r, stillSet, throughWrapper = false) {
  if (r.ok && !r.unconfirmed) {
    const note = stillSet && typeof stillSet.note === 'string' && stillSet.note ? stillSet.note : '';
    return { level: 'info', text: note || (throughWrapper ? THROUGH_WRAPPER : SIGNED_OUT), buttons: [], url: '' };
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

function createClaudeAccount({ vscode, log = () => {}, engines, engine = null, openUsage, front = () => '', accountChanged = () => {}, showLogs = () => {}, run = runOnce,
  env = process.env, home = os.homedir(), managed }) {
  const where = { env, home, ...(managed === undefined ? {} : { managed }) };
  const claude = () => (engines() || []).find((x) => x && x.id === 'claude') || null;
  /* The engine whose figures the dialog shows: its own object when given, else the one engines() lists. */
  const figuresEngine = () => { let e = null; try { e = typeof engine === 'function' ? engine() : null; } catch (_) { e = null; } return e || claude(); };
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

  /* `claude auth logout` with the program of `channel`: logoutResult()'s answer. */
  async function runLogout(e, channel, cwd) {
    const l = channel ? launchOf(channel, { program: await e.program(), args: ['auth', 'logout', '--json'], baseEnv: process.env }) : null;
    if (!l) {
      log('Claude Code log out: the program was not found');
      return { ok: false };
    }
    const out = await run(l.command, l.args, { env: l.env, cwd, timeout: LOGOUT_MS });
    if (out.code !== 0) log(`claude auth logout didn't finish (exit ${out.code}): ${String(out.stderr || '').trim().slice(0, 500) || 'it gave no reason'}`);
    return logoutResult(out);
  }

  /* What the program of `channel` would still sign in with: the link's word on it when it gives one, else read now. */
  function stillSetOf(arg, channel, cwd) {
    if (arg && typeof arg === 'object' && arg.stillSet && typeof arg.stillSet === 'object') return arg.stillSet;
    if (!channel) return null;
    try { return engineAccount().stillSetFor({ ...where, channel, cwd: cwd || '' }); } catch (_) { return null; }
  }

  /* A log out asked for while one runs waits for that one, as Claude Code's Logout runs one at a time. */
  let running = null;
  function logOut(arg) {
    if (!running) running = logOutOnce(arg).finally(() => { running = null; });
    return running;
  }

  async function logOutOnce(arg) {
    const e = claude();
    if (!e) { Promise.resolve(noticeTime.warning(vscode, 'Claude Code is not available here.')).catch(() => {}); return false; }
    const name = await channelOf(e, arg);
    if (name === null) return false;
    const channel = (e.channels() || []).find((c) => c.name === name) || (e.channels() || [])[0];
    /* The folder named (a conversation's, for its Sign out), else the window's first. */
    const folder = (vscode.workspace.workspaceFolders || []).find((f) => f.uri && f.uri.scheme === 'file');
    const named = arg && typeof arg === 'object' && typeof arg.cwd === 'string' && path.isAbsolute(arg.cwd) ? arg.cwd : '';
    const cwd = named || (folder ? folder.uri.fsPath : undefined);
    const go = () => runLogout(e, channel, cwd);
    const r = typeof vscode.window.withProgress === 'function' && vscode.ProgressLocation
      ? await vscode.window.withProgress({ location: vscode.ProgressLocation.Notification, title: SIGNING_OUT }, go)
      : await go();
    try { accountChanged(); } catch (_) { /* read again with the next change */ }
    let wrapped = false;
    try { wrapped = !!(channel && engineAccount().wrapperOf(channel)); } catch (_) { wrapped = false; }
    const n = logoutNotice(r, stillSetOf(arg, channel, cwd), wrapped);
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

  /* What the Account and usage dialog shows of the conversation named: the figures the engine keeps for it (its
     accountInfo's `details`), as the chat page's dialog has them. null when there are none. Where the engine can ask
     the conversation's program for them again (refreshUsage), as Claude Code's dialog asks each time it opens, a
     Promise of that, with the figures of its answer. With `waiting` ({ sessionId, waiting: true }), what the dialog
     shows until the figures come, built from the figures kept and returned at once. */
  function detailsView(arg, now = Date.now()) {
    const sessionId = arg && typeof arg.sessionId === 'string' ? arg.sessionId : typeof arg === 'string' ? arg : '';
    const e = figuresEngine();
    if (!sessionId || !e || typeof e.accountInfo !== 'function') return null;
    const kept = () => {
      try { return e.accountInfo(sessionId); } catch (err) { log(`Account and usage: ${messageOf(err)}`); return null; }
    };
    const waiting = !!arg && typeof arg === 'object' && arg.waiting === true;
    const viewOf = (info) => {
      const details = info && typeof info === 'object' && typeof info.then !== 'function' ? info.details : null;
      if (!details || typeof details !== 'object') return null;
      try { return { view: usageView(details, now, waiting) }; } catch (err) { log(`Account and usage: ${messageOf(err)}`); return null; }
    };
    if (waiting || typeof e.refreshUsage !== 'function') return viewOf(kept());
    return Promise.resolve().then(() => e.refreshUsage(sessionId)).then((r) => r, (err) => { log(`Account and usage: ${messageOf(err)}`); return null; })
      .then((r) => viewOf(r && typeof r === 'object' ? r : kept()));
  }

  return {
    logOut,
    openDetails,
    detailsView,
    register() {
      return [
        vscode.commands.registerCommand(COMMANDS.usage, (arg) => openDetails(arg)),
        vscode.commands.registerCommand(COMMANDS.usageView, (arg) => detailsView(arg)),
        vscode.commands.registerCommand(COMMANDS.logOut, (arg) => logOut(arg)),
      ];
    },
  };
}

module.exports = { createClaudeAccount, logoutResult, logoutNotice, lastJson, accountActionsOffered, signInSkipped, COMMANDS, SIGNING_OUT, SIGNED_OUT, NOT_FINISHED,
  THROUGH_WRAPPER, LOGOUT_MS, ANTHROPIC_SIGN_INS, SKIP_SIGN_IN };
