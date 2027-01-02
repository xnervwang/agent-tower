// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Sign In to an Agent (agentTower.chat.signIn): the engine's login command (its loginArgs) in a terminal of
 * this window, with the channel's program, arguments and environment, so the program keeps the account where it always
 * does and the extension never sees its tokens.
 *
 * signIn(engineId, channelName, how) resolves to whether a terminal opened. All are optional: a link that names the
 * engine, as an engine's Account & usage does with ['codex'], signs in to that one without asking which, and a channel
 * name picks that channel without asking which. Without them the user picks among the engines, then among its
 * channels, whenever there is more than one. `how` { method: 'console' } signs in to Claude Code with an Anthropic
 * Console account (the program's `auth login --console`) in place of its default, a Claude subscription. An agent whose
 * program is not installed (no channel names one, and its engine finds none) says so, with Install <name>, which runs
 * Install an Agent for it (chat/src/host/agent-install.js).
 *
 * An engine that can tell whether its program is signed in on a channel (signedIn, Antigravity's `agy login --status`)
 * is asked first. Signed in, no terminal opens: a notification says so, with Sign In Again, which opens it, to sign in
 * with another account. An answer that is not signed in, an engine that cannot answer, and one that does not answer
 * within signedInWaitMs open the terminal as before.
 *
 *   vscode
 *   engines()   the engines that can sign in: { id, label, channels(), program(), loginArgs, signedIn(channelName)? }
 *   log(line)   optional
 *   onClosed(engineId)   optional: hears when a sign-in's terminal closes, for the account to be read again
 *   signedInWaitMs       optional: how long to wait for signedIn() (SIGNED_IN_WAIT_MS)
 */
const noticeTime = require('../../../src/notice-time');
const { pick: pickChannel, launchOf } = require('../../../src/engines/channels');
const engineRegistry = require('../../../src/engines/registry');

/* The agents that sign in from a terminal, by engine id (src/engines/registry.js signIn). */
const LABELS = Object.freeze(Object.fromEntries(engineRegistry.ENGINES.filter((d) => d.signIn).map((d) => [d.id, d.label])));
/* The arguments after an engine's loginArgs for each way of signing in it is asked for by name. */
const METHOD_ARGS = Object.freeze({ claude: Object.freeze({ console: Object.freeze(['--console']) }) });
/* How long Sign In waits for an engine to say whether its program is signed in before it opens the terminal anyway: the
   engine's own run of its program has a shorter limit, and this one covers a conversation host that does not answer. */
const SIGNED_IN_WAIT_MS = 20000;
const AGAIN = 'Sign In Again';
const named = (v) => (typeof v === 'string' ? v.trim() : '');
const methodArgs = (engineId, how) => {
  const method = how && typeof how === 'object' ? named(how.method) : '';
  const ways = METHOD_ARGS[engineId];
  return method && ways && Object.prototype.hasOwnProperty.call(ways, method) ? ways[method] : [];
};

function createSignIn({ vscode, engines, log = () => {}, onClosed = null, signedInWaitMs = SIGNED_IN_WAIT_MS }) {
  const warn = (text) => { Promise.resolve(noticeTime.warning(vscode, text)).catch(() => {}); return false; };
  /* Whether engine `e` says its program is signed in on channel `c`: its answer ({ signedIn, account }) when it is, else
     false, also when it cannot say or not in time. */
  const signedInOn = async (e, c) => {
    if (typeof e.signedIn !== 'function') return false;
    let timer = null;
    const late = new Promise((resolve) => { timer = setTimeout(() => resolve({ late: true }), signedInWaitMs); });
    const r = await Promise.race([Promise.resolve().then(() => e.signedIn(c.name)).catch((err) => ({ failed: (err && err.message) || String(err) })), late]);
    clearTimeout(timer);
    /* null: an engine that has no such call, as the window's engines give it for one (src/engines/index.js engines()). */
    if (!r) return false;
    if (r.signedIn === true) return r;
    log(`whether ${e.label} is signed in on ${c.name}: ${r.late ? `no answer within ${signedInWaitMs / 1000} seconds` : r.failed || 'not signed in'}`);
    return false;
  };
  /* Opens the sign-in's terminal for engine `e` on channel `c`, `l` its launch. */
  const open = (e, c, l) => {
    const t = vscode.window.createTerminal({ name: `${e.label}: Sign In (${c.name})`, shellPath: l.command, shellArgs: l.args, env: l.env, isTransient: true });
    t.show(false);
    if (typeof onClosed === 'function' && vscode.window.onDidCloseTerminal) {
      const sub = vscode.window.onDidCloseTerminal((closed) => {
        if (closed !== t) return;
        sub.dispose();
        try { onClosed(e.id); } catch (err) { log(`after signing in to ${e.label}: ${(err && err.message) || err}`); }
      });
    }
    log(`sign-in for ${e.label} on ${c.name}: ${l.command} ${l.args.join(' ')}`);
    return true;
  };
  return async function signIn(engineId, channelName, how) {
    const list = (engines() || []).filter((x) => x && Object.prototype.hasOwnProperty.call(LABELS, x.id));
    const asked = named(engineId);
    let e;
    if (asked) {
      e = list.find((x) => x.id === asked);
      if (!e) return warn(LABELS[asked] ? `${LABELS[asked]} is not available here.` : `There is no agent named ${asked} to sign in to here.`);
    } else {
      if (!list.length) return warn('Neither Claude Code nor Codex is available here.');
      const picked = list.length === 1 ? { engine: list[0] } : await vscode.window.showQuickPick(list.map((x) => ({ label: x.label, engine: x })), { title: 'Sign in to' });
      if (!picked) return false;
      e = picked.engine;
    }
    const channels = e.channels();
    const want = named(channelName);
    let c = channels[0];
    if (want) {
      c = channels.find((x) => x.name === want);
      if (!c) return warn(`${e.label} has no channel named "${want}" in the settings.`);
    } else if (channels.length > 1) {
      const p = await vscode.window.showQuickPick(channels.map((x) => ({ label: x.name, description: [x.program, ...x.args].filter(Boolean).join(' ') })), { title: `Sign in to ${e.label}: choose a channel` });
      if (!p) return false;
      c = pickChannel(channels, p.label);
    }
    const l = launchOf(c, { program: await e.program(), args: [...e.loginArgs, ...methodArgs(e.id, how)], baseEnv: {} });
    if (!l) {
      const name = ((engineRegistry.byId(e.id) || {}).install || {}).name || e.label;
      Promise.resolve(noticeTime.warning(vscode, `${e.label} is not installed. Install it, or set the program of a channel in the settings.`, `Install ${name}`))
        .then((pick) => (pick === `Install ${name}` ? vscode.commands.executeCommand('agentTower.installAgent', e.id) : undefined)).catch(() => {});
      return false;
    }
    const signed = await signedInOn(e, c);
    if (signed) {
      log(`${e.label} is signed in on ${c.name}; no sign-in opened`);
      /* The account agy names, and the channel only where there is more than one to sign in on. */
      const account = typeof signed.account === 'string' ? signed.account.trim() : '';
      const on = channels.length > 1 ? ` on the "${c.name}" channel` : '';
      Promise.resolve(noticeTime.info(vscode, account ? `${e.label} is signed in as ${account}${on}.` : `${e.label} is already signed in${on}.`, AGAIN))
        .then((pick) => { if (pick === AGAIN) open(e, c, l); }).catch(() => {});
      return false;
    }
    return open(e, c, l);
  };
}

module.exports = { createSignIn };
