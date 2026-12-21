// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A conversation open in this window asks for a title of its own with the plugin's set_title tool, which writes a
 * request in <plans>/retitle/ and waits for the answer beside it (Agent Tower docs/protocol.md "Retitle requests"):
 *
 *   <key>.json          { format: 1, key, agent, sessionId, title, at, via, asked?, suggest? }, written by the plugin
 *   <key>.claimed       the request once a window has taken it, by renaming it
 *   <key>.result.json   { format: 1, key, outcome, reason, title, at }, what came of it
 *
 * The window that has the conversation open takes its request, and acts on it only after seeing, among the
 * conversation's events, its own set_title call with the same title, `asked` and `suggest`; a request any other process
 * wrote is refused. A window that does not have it open refuses the request when its agent's list says another
 * program has the conversation open (deps.elsewhere), as a terminal's claude does: that process would write its old
 * title back. The title is cleaned of the marks this extension draws and of extra white space, but never
 * shortened; then title-record.js's rules apply:
 *
 *   asked     the user asked for this rename: the latest message here before the call that speaks for the user is one
 *             the user typed, at most ASKED_MS old, else it is refused. One a supervisor passed on for the user speaks
 *             for the user but is not the user asking, so it refuses the rename too; one a plugin added or another
 *             conversation sent is passed over. Only the width is checked, and the rename is recorded as the user's.
 *   suggest   nothing is renamed: a title that passes the width and stale-word checks goes into the conversation's
 *             suggestions (outcome `suggested`), and one already there is refused.
 *   neither   the record of who set the current title (not the user's, and not renamed by the conversation or a
 *             supervisor in the last day), then the width and stale-word checks, in plan_common.check_title's order.
 *             The rename is recorded as `self`.
 *
 * The record is first brought up to date from OpenCode's stored title, as reading the list does. The folder, which
 * the plugin makes, is read every second while a conversation is open here, and Codex's every half second all the
 * time; any file there older than ten minutes is removed.
 *
 * With the transcriptOf dependency described below, a window can take a rename request for a Claude Code conversation
 * running in a terminal or under claude --bg even if no window shows it. The window confirms the call from the
 * conversation's transcript instead of its own events. If another process has the conversation open, the Claude Code
 * engine refuses the rename because that process would write the old title back. The window replies with the reason
 * without waiting for a timeout. With rolloutOf, the same holds for a Codex conversation no window shows, confirmed
 * from its rollout: a set_title call, or a shell command that runs retitle.py with the title. A command is read the way
 * the shell that runs it reads it, PowerShell on Windows among them (shell-calls.js shellDialect()).
 */
const fs = require('fs');
const path = require('path');
const { supervisorOf, senderOf, taskNoticeOf } = require('../ui/view-model');
const { scriptRuns, shellCommand, shellDialect, programDialect } = require('./shell-calls');
const engineRegistry = require('../../../src/engines/registry');
const { tailRecords } = require('./record-tail');
const { notTyped } = require('../notices');
const { isTimerMessage } = require('../timer-line');
const titles = require('./title-record');

const FORMAT = 1;
const DIR = 'retitle';
const REQUEST = /^([0-9a-z]{12,40})\.json$/;
const SESSION = /^ses_[0-9A-Za-z]{8,64}$/;
const ANY_SESSION = /^[A-Za-z0-9][A-Za-z0-9_-]{0,199}$/;
/* The tool's name as the conversation reports the call; OpenCode may put a prefix before a plugin's tool. */
const TOOL = /(?:^|[_.:/-])set_title$/;
/* The conversation ids a request may name for an agent whose ids have a shape of their own: OpenCode's start with ses_. */
const OWN_SESSIONS = Object.freeze({ opencode: SESSION });
/* Per engine: the agent's name in a request (plan_agent.AGENT, its display name), its conversation ids, and whether
   its program can rename one (src/engines/registry.js renames). A Claude Code conversation runs retitle.py from its
   Bash or PowerShell tool; Codex reports the work plan server's tool as work_plan_set_title. Antigravity's agy cannot
   rename a conversation (`renames` false): its watcher takes no request. */
const ENGINES = Object.freeze(Object.fromEntries(engineRegistry.ENGINES.map((d) => [d.id,
  Object.freeze({ agent: d.label, session: OWN_SESSIONS[d.id] || ANY_SESSION, ...(d.renames ? {} : { renames: false }) })])));

/* The renames a Claude Code or Codex command asks for with retitle.py, as { title, asked, suggest }, the command read
   in `dialect` (shell-calls.js scriptRuns()); --suggest asks no window. */
function commandCalls(command, dialect = 'posix') {
  const out = [];
  for (const r of scriptRuns(command, 'retitle.py', dialect)) {
    const flags = r.args.filter((a) => a.startsWith('--'));
    if (flags.some((f) => f !== '--asked') || r.stdin === null || r.stdin === undefined) continue;
    out.push({ title: r.stdin.replace(/^[\s\u0085]+|[\s\u0085]+$/g, ''), asked: flags.includes('--asked'), suggest: false });
  }
  return out;
}
const POLL_MS = 1000;
/* Codex's folder is read this often, open conversations or not. */
const CODEX_POLL_MS = 500;
/* A call seen confirms a request for SEEN_MS; a request waits up to CONFIRM_MS for its call. OpenCode reports the call
   to this window at about the time the tool starts. */
const SEEN_MS = 5 * 60 * 1000;
const CONFIRM_MS = 5000;
const CONFIRM_POLL_MS = 250;
const LEFTOVER_MS = 10 * 60 * 1000;
const CALLS_KEPT = 8;
/* NOT_ASKED is worded as the shared scripts and the other extensions word it. */
const ASKED_MS = 30 * 60 * 1000;
const NOT_ASKED = 'the user typed nothing in this conversation in the 30 minutes before this rename, so it is not one the user asked for; '
  + 'rename it without asked, or suggest the title in your reply';
/* When the latest of those messages is one a supervisor passed on, the reason says so: the user may have typed less
   than 30 minutes ago, but not since. */
const RELAYED = 'the latest message here before this rename that speaks for the user is one a supervisor passed on, so it is '
  + 'not one the user asked for; rename it without asked, or suggest the title in your reply';

/* When this window does not show a conversation, it waits OTHERS_WAIT_MS so a window showing it can take the
   rename request first. For a Claude Code conversation no window watches, as when it runs in a terminal or
   under claude --bg, this window then takes the request and looks for the call at the end of the transcript
   (record-tail.js). Claude Code writes the call a moment after the command starts. If the call is missing, the window
   reads the transcript again after each wait in RAN_RETRIES before refusing the request. */
const OTHERS_WAIT_MS = 2000;
const RAN_RETRIES = Object.freeze([500, 1000, 2000, 3000]);
/* The answer when another program has the conversation open, in `where` as its agent names the place. */
const held = (agent, where) => `${agent} in ${where || 'another process'} has this conversation open and would write its old title back; `
  + 'rename it once that process has ended';
/* The text a user record holds when the user typed it: '' for a tool's result, a meta record, a side chain's. */
function typedText(r) {
  if (!r || r.type !== 'user' || r.isMeta === true || r.isSidechain === true || !r.message) return '';
  const c = r.message.content;
  if (typeof c === 'string') return c;
  if (!Array.isArray(c) || c.some((b) => b && b.type === 'tool_result')) return '';
  return c.filter((b) => b && b.type === 'text' && typeof b.text === 'string').map((b) => b.text).join('\n');
}
/* A message a wake-up or a scheduled task sent is no more the user's words than another conversation's
   (chat/src/timer-line.js). */
const typedByUser = (text) => !!String(text || '').trim() && !supervisorOf(text) && !notTyped(text) && !senderOf(text) && !taskNoticeOf(text) && !isTimerMessage(text);
/* Going back from a call over messages' texts (`textAt(j)`, j down from `from`): when the user typed the latest one
   that speaks for the user, -1 when that is one a supervisor passed on, or 0 when there is none. */
function typedBefore(from, textAt, timeAt) {
  for (let j = from; j >= 0; j--) {
    const text = textAt(j);
    if (supervisorOf(text)) return -1;
    if (typedByUser(text)) return timeAt(j) || 0;
  }
  return 0;
}

/*
 * The Bash or PowerShell call in Claude Code transcript `file` that ran retitle.py for `want` ({ title, asked,
 * suggest }), its command read the way that tool's shell reads it (shellDialect()), no older than SEEN_MS and not in
 * `used`: { id, at, typedAt }, typedAt when the user typed the latest message before it that speaks for the user, or -1
 * or 0 as typedBefore gives it; or null.
 */
function transcriptCall(file, want, { now = Date.now(), used = new Set() } = {}) {
  const recs = tailRecords(file);
  for (let i = recs.length - 1; i >= 0; i--) {
    const r = recs[i];
    if (r.type !== 'assistant' || r.isSidechain === true) continue;
    const at = Date.parse(r.timestamp);
    if (!(at > 0) || now - at > SEEN_MS) continue;
    const blocks = r.message && Array.isArray(r.message.content) ? r.message.content : [];
    const hit = blocks.find((b) => {
      if (!b || b.type !== 'tool_use' || used.has(b.id)) return false;
      const command = shellCommand('claude', b.name, b.input);
      return command !== null && commandCalls(command, shellDialect('claude', b.name)).some((c) => c.title === want.title && c.asked === want.asked && c.suggest === want.suggest);
    });
    if (!hit) continue;
    const typedAt = typedBefore(i - 1, (j) => typedText(recs[j]), (j) => Date.parse(recs[j].timestamp));
    return { id: String(hit.id || ''), at, typedAt };
  }
  return null;
}

/* How a Codex rollout names the work plan server's set_title tool, and the tools that run a shell command. */
const MCP_NAMESPACE = 'mcp__work_plan';
const SHELLS = new Set(['exec_command', 'shell', 'local_shell', 'container.exec']);
/* The options Codex takes before -Command in a list that starts PowerShell (extract_powershell_command() in its
   shell-command crate). */
const PS_OPTIONS = ['-nologo', '-noprofile'];
/*
 * The script shell call `name` runs, from its arguments, and how its shell reads it on `platform`: { text, dialect },
 * or null when it runs none a shell here reads. A list that starts PowerShell runs the script after -Command or -c,
 * which follows only the options above and ends the list; another list runs its words, or the script of one such as
 * ['bash', '-lc', script], in a POSIX shell. A string runs in the shell exec_command's `shell` names, else in the
 * user's default shell (shellDialect()); Codex runs one whose `shell` it does not know in cmd.exe on Windows and in
 * /bin/sh elsewhere.
 */
function commandText(name, args, platform) {
  const c = args && (args.cmd !== undefined ? args.cmd : args.command);
  if (Array.isArray(c)) {
    const w = c.map(String);
    if (programDialect(w[0]) === 'powershell') {
      let i = 1;
      while (i < w.length && PS_OPTIONS.includes(w[i].toLowerCase())) i++;
      return /^-(command|c)$/i.test(w[i] || '') && i + 2 === w.length ? { text: w[i + 1], dialect: 'powershell' } : null;
    }
    return { text: w.length >= 3 && /^-l?c$/.test(w[1]) ? w[2] : w.join(' '), dialect: 'posix' };
  }
  if (typeof c !== 'string') return null;
  if (typeof args.shell !== 'string' || !args.shell) return { text: c, dialect: shellDialect('codex', name, platform) };
  const dialect = programDialect(args.shell) || (platform === 'win32' ? '' : 'posix');
  return dialect ? { text: c, dialect } : null;
}

/*
 * The call in Codex rollout `file` that asked for `want` ({ title, asked, suggest }): the set_title tool's or a shell
 * command's that ran retitle.py, read as its shell on `platform` reads it (commandText()), no older than SEEN_MS and
 * not in `used`. { id, at, typedAt } as transcriptCall gives it, typedAt from the user messages Codex records
 * (event_msg user_message), or null.
 */
function rolloutCall(file, want, { now = Date.now(), used = new Set(), platform = process.platform } = {}) {
  const recs = tailRecords(file);
  for (let i = recs.length - 1; i >= 0; i--) {
    const r = recs[i];
    const p = r.type === 'response_item' && r.payload && typeof r.payload === 'object' ? r.payload : null;
    if (!p || p.type !== 'function_call') continue;
    const at = Date.parse(r.timestamp);
    if (!(at > 0) || now - at > SEEN_MS) continue;
    const id = String(p.call_id || p.id || `${file}:${i}`);
    if (used.has(id)) continue;
    let args = {};
    try { args = typeof p.arguments === 'string' ? JSON.parse(p.arguments) : p.arguments || {}; } catch (_) { args = {}; }
    if (!args || typeof args !== 'object') args = {};
    const tool = (p.name === 'set_title' && p.namespace === MCP_NAMESPACE) || p.name === `${MCP_NAMESPACE}__set_title`;
    const run = !tool && SHELLS.has(p.name) ? commandText(p.name, args, platform) : null;
    const made = tool ? args.title === want.title && (args.asked === true) === want.asked && (args.suggest === true) === want.suggest
      : !!run && commandCalls(run.text, run.dialect).some((c) => c.title === want.title && c.asked === want.asked && c.suggest === want.suggest);
    if (!made) continue;
    const userText = (j) => {
      const e = recs[j].type === 'event_msg' && recs[j].payload && typeof recs[j].payload === 'object' ? recs[j].payload : null;
      return e && e.type === 'user_message' && typeof e.message === 'string' ? e.message : '';
    };
    const typedAt = typedBefore(i - 1, userText, (j) => Date.parse(recs[j].timestamp));
    return { id, at, typedAt };
  }
  return null;
}

function writeJson(file, body) {
  const tmp = `${file}.${process.pid}.tmp`;
  try {
    fs.writeFileSync(tmp, JSON.stringify(body), { mode: 0o600 });
    fs.renameSync(tmp, file);
  } catch (e) {
    try { fs.unlinkSync(tmp); } catch (_) { /* never written */ }
    throw e;
  }
}

function cleanTitle(title, strip) {
  let t = String(title == null ? '' : title);
  try { t = String(strip ? strip(t) : t); } catch (_) { /* as it is */ }
  return titles.cleanTitle(t);
}

/* `synthetic` marks a message a plugin added; one `held` behind the running turn comes again once a turn takes it up. */
const typed = (ev) => !!ev && ev.type === 'userMessage' && ev.synthetic !== true && ev.held !== true && !supervisorOf(ev.text) && !notTyped(ev.text) && !senderOf(ev.text) && !taskNoticeOf(ev.text) && !isTimerMessage(ev.text);
/* A message a supervisor passed on for the user, which speaks for the user without being the user's own words. */
const relayed = (ev) => !!ev && ev.type === 'userMessage' && ev.synthetic !== true && ev.held !== true && !!supervisorOf(ev.text);

/*
 * deps:
 *   engine              optional: 'opencode', 'claude', 'codex' or 'antigravity', whose conversations' requests this takes;
 *                       the default engine's (src/engines/registry.js isDefault) when not given. For an engine none of
 *                       those is, it takes none, and says so in the log
 *   dir()               that agent's plans folder; requests are in its retitle/ folder
 *   ids()               the conversations open in this window
 *   rename(id, title)   Promise: renames the conversation, in OpenCode and in this window
 *   records             title-record.js createTitleRecords over the same plans folder
 *   storedTitle(id)     optional: Promise of OpenCode's stored title of the conversation, or null
 *   elsewhere(id)       optional: where another program has the conversation open, as its agent's list names the place
 *                       ('a terminal'), or ''
 *   strip(title)        optional: takes the extension's marks off a title
 *   transcriptOf(id)    optional, for Claude Code: the path of a conversation's transcript, or ''. With it the folder
 *                       is read while nothing is open here too, and the request of a conversation this window does not
 *                       show is taken once it has waited OTHERS_WAIT_MS, confirmed from its transcript (transcriptCall)
 *   rolloutOf(id)       optional, for Codex: the path of a conversation's rollout, or ''. With it the request of a
 *                       conversation this window does not show is taken once it has waited OTHERS_WAIT_MS, confirmed
 *                       from its rollout (rolloutCall)
 *   platform            optional: process.platform's value for the machine the conversations run on; that one by
 *                       default
 *   inHost(id), openUnshown(id), letGo(id)  optional: whether the conversation host has the conversation open with no
 *                       window showing it, Promise of opening it here with no page (src/host/session-manager.js
 *                       openUnshown), and letting go of it here again once its request is answered. With them the folder is read all the time, and such a conversation's request is
 *                       taken once it has waited OTHERS_WAIT_MS, confirmed from its events as one open here is, its
 *                       history's calls of the last SEEN_MS among them
 *   log(line)           optional
 *   now(), pollMs, confirmMs, ranRetries   optional, for tests
 */
function createRetitles(deps) {
  const log = (line) => { try { if (deps.log) deps.log(line); } catch (_) { /* not logged */ } };
  const now = deps.now || Date.now;
  const confirmMs = deps.confirmMs == null ? CONFIRM_MS : deps.confirmMs;
  const folder = () => path.join(deps.dir(), DIR);
  const engine = deps.engine === undefined || deps.engine === '' ? engineRegistry.defaultEngine().id : String(deps.engine);
  const platform = deps.platform || process.platform;
  const pollMs = deps.pollMs || (engine === 'codex' ? CODEX_POLL_MS : POLL_MS);
  const spec = ENGINES[engine];
  if (!spec) log(`title requests of ${engine} conversations are not taken: no engine here is ${engine}`);
  if (!spec || spec.renames === false) return { track: () => () => {}, opened() {}, scan() {}, take: async () => {}, watching: () => false, dispose() {} };
  /* id -> the set_title calls seen in it lately: [{ title, asked, suggest, at, typedAt }], newest last, typedAt as
     typedNow() gave it when the call was seen. */
  const calls = new Map();
  /* id -> the set_title calls of the last SEEN_MS in its history as it was read (track()), apart from those seen since. */
  const earlier = new Map();
  /* id -> when the user last typed a message in it, and when a supervisor last passed one on in it for the user, from
     its history and its events. */
  const lastTyped = new Map();
  const lastRelayed = new Map();
  const busy = new Set();
  /* A request of a conversation not shown here, by file name -> when this window first saw it. */
  const firstSeen = new Map();
  /* The transcript calls that have confirmed a request, each used once. */
  const used = new Set();
  /* A conversation no window shows is confirmed from its record: Claude Code's transcript, Codex's rollout. */
  const recordOf = engine === 'claude' && typeof deps.transcriptOf === 'function' ? deps.transcriptOf
    : engine === 'codex' && typeof deps.rolloutOf === 'function' ? deps.rolloutOf : null;
  const others = !!recordOf;
  const callIn = engine === 'codex' ? rolloutCall : transcriptCall;
  /* While the conversations run in the conversation host, one whose tab closed asks with no window showing it, so the
     folder is read all the time (deps.inHost). */
  const hostScans = typeof deps.inHost === 'function' && typeof deps.openUnshown === 'function';
  const inHost = (id) => { try { return hostScans && deps.inHost(id) === true; } catch (_) { return false; } };
  const ranRetries = Array.isArray(deps.ranRetries) ? deps.ranRetries : RAN_RETRIES;
  let timer = null;
  let gone = false;

  const openIds = () => { try { return new Set(deps.ids()); } catch (_) { return new Set(); } };
  const transcriptOf = (id) => { try { return String(recordOf(id) || ''); } catch (_) { return ''; } };
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const same = (c, w) => c.title === w.title && c.asked === w.asked && c.suggest === w.suggest;

  /* When the user typed the latest message in conversation `id` that speaks for the user, -1 when that is one a
     supervisor passed on, or 0 when there is none (typedBefore). */
  const typedNow = (id) => {
    const t = lastTyped.get(id) || 0, r = lastRelayed.get(id) || 0;
    return r && r >= t ? -1 : t;
  };
  function saw(id, call, into = calls, at = now()) {
    const list = (into.get(id) || []).filter((c) => now() - c.at < SEEN_MS);
    list.push({ ...call, at, typedAt: typedNow(id) });
    into.set(id, list.slice(-CALLS_KEPT));
  }
  /* The newest call in `from` that asked for `want` in the last SEEN_MS, or null. */
  const matched = (id, want, from = calls) => (from.get(id) || []).filter((c) => same(c, want) && now() - c.at < SEEN_MS).pop() || null;
  const noteTyped = (id, at, into = lastTyped) => { if (at > (into.get(id) || 0)) into.set(id, at); };

  /* The set_title calls of a toolCall event `ev`. */
  const callsOf = (ev) => {
    if (!ev || typeof ev !== 'object' || ev.type !== 'toolCall') return [];
    const name = String(ev.name || '');
    const input = ev.input && typeof ev.input === 'object' ? ev.input : {};
    if (engine === 'claude') {
      const command = shellCommand('claude', name, input);
      return command === null ? [] : commandCalls(command, shellDialect('claude', name));
    }
    /* Codex reports a shell command as the shell tool's call, which may run retitle.py. */
    if (engine === 'codex' && name === 'shell') return typeof input.command === 'string' ? commandCalls(input.command) : [];
    if (engine === 'codex' ? name !== 'work_plan_set_title' : !TOOL.test(name)) return [];
    return typeof input.title === 'string' ? [{ title: input.title, asked: input.asked === true, suggest: input.suggest === true }] : [];
  };

  /* Watches `conversation` for set_title calls and the user's messages, until the returned function is called.
     `history`, the stored events, gives the times of the user's last message and of a supervisor's. The set_title calls
     in it of the last SEEN_MS are kept apart (`earlier`): they belong to earlier requests, which have had their answers,
     except for a conversation this window opened with no page for its request (take() below), which made its call
     before then. */
  function track(id, conversation, history) {
    for (const ev of Array.isArray(history) ? history : []) {
      if (typed(ev)) noteTyped(id, Number(ev.at) || 0);
      else if (relayed(ev)) noteTyped(id, Number(ev.at) || 0, lastRelayed);
      const at = Number(ev && ev.at) || 0;
      if (at > 0 && now() - at < SEEN_MS) for (const c of callsOf(ev)) saw(id, c, earlier, at);
    }
    const take = (ev) => {
      if (!ev || typeof ev !== 'object') return;
      if (typed(ev)) { noteTyped(id, Number(ev.at) || now()); return; }
      if (relayed(ev)) { noteTyped(id, Number(ev.at) || now(), lastRelayed); return; }
      for (const c of callsOf(ev)) saw(id, c);
    };
    let off = null;
    try { off = conversation && typeof conversation.on === 'function' ? conversation.on(take) : null; } catch (_) { /* nothing to follow */ }
    return () => { try { if (typeof off === 'function') off(); else if (off && off.dispose) off.dispose(); } catch (_) { /* gone */ } };
  }

  const refused = (reason) => ({ outcome: 'refused', reason, title: '' });

  /* OpenCode's stored title, once compared with the record; '' when it could not be read. */
  async function stored(id) {
    if (typeof deps.storedTitle !== 'function') return '';
    let t = null;
    try { t = await deps.storedTitle(id); } catch (e) { log(`reading the title of ${id} failed: ${(e && e.message) || e}`); }
    if (typeof t !== 'string') return '';
    deps.records.noteListed([{ id, title: t }]);
    return titles.cleanTitle(t);
  }

  async function renamed(id, title, by) {
    try {
      await deps.records.rename(id, title, { by }, deps.rename);
    } catch (e) {
      /* The engine renames no conversation another process has open, which would write its old title back. */
      if (e && e.code === 'elsewhere') {
        const where = /\bopen in (.+?)(?:;|$)/.exec(String(e.message || ''));
        return refused(held(spec.agent, where ? where[1].slice(0, 120) : ''));
      }
      return { outcome: 'failed', reason: String((e && e.message) || e).replace(/\.$/, ''), title: '' };
    }
    return { outcome: 'done', reason: '', title };
  }

  /* `here`: the conversation is open in this window, whose events show its call; else its transcript does. */
  async function answer(body, here = true, { opened = false } = {}) {
    const id = body && typeof body.sessionId === 'string' ? body.sessionId : '';
    const want = {
      title: body && typeof body.title === 'string' ? body.title : '',
      asked: !!body && body.asked === true,
      suggest: !!body && body.suggest === true,
    };
    if (!spec.session.test(id)) return refused(`the request names no ${spec.agent} conversation`);
    /* The words for a call that is not there (a Codex conversation's own), and for a title with nothing left. */
    const unseen = engine === 'codex' ? `the conversation's record has no ${body.via === 'command' ? 'retitle.py command' : 'set_title call'} asking for this title`
      : here ? 'this window did not see the conversation ask for that title itself'
        : 'the conversation\'s transcript has no retitle.py command with this title in the last 5 minutes';
    let seen = null;
    if (here) {
      const seenIt = () => matched(id, want) || (opened ? matched(id, want, earlier) : null);
      for (let waited = 0; !seenIt() && waited < confirmMs && !gone; waited += CONFIRM_POLL_MS) await sleep(CONFIRM_POLL_MS);
      seen = seenIt();
      if (!seen) return refused(unseen);
      calls.set(id, (calls.get(id) || []).filter((c) => !same(c, want)));
      earlier.set(id, (earlier.get(id) || []).filter((c) => !same(c, want)));
    } else {
      const file = transcriptOf(id);
      seen = file ? callIn(file, want, { now: now(), used, platform }) : null;
      for (const ms of ranRetries) {
        if (seen || !file || gone) break;
        await sleep(ms);
        seen = callIn(file, want, { now: now(), used, platform });
      }
      if (!seen) return refused(unseen);
      used.add(seen.id);
    }
    const title = cleanTitle(want.title, deps.strip);
    if (!title) return refused(engine === 'codex' ? 'the title is empty without marks and extra spaces' : 'the title is empty once its marks are taken off');
    if (want.asked && want.suggest) return refused('asked and suggest cannot be used together');

    if (want.asked) {
      const tooWide = titles.checkWidth(title);
      if (tooWide) return refused(tooWide);
      const at = seen.typedAt;
      if (at === -1) return refused(RELAYED);
      if (!at || now() - at > ASKED_MS) return refused(NOT_ASKED);
      if ((await stored(id)) === title) return { outcome: 'done', reason: '', title };
      return renamed(id, title, 'user');
    }

    const current = await stored(id);
    const record = deps.records.read(id);
    const existing = current || (record ? record.title : '');

    if (want.suggest) {
      const fault = titles.checkTitle(title);
      if (fault) return refused(fault);
      if (existing === title) return refused(`${JSON.stringify(title)} is the title already`);
      let r;
      try { r = deps.records.suggest(id, { from: existing, to: title }); } catch (e) {
        return { outcome: 'failed', reason: `the titling record could not be written (${String((e && e.message) || e).replace(/\.$/, '')})`, title: '' };
      }
      if (!r.added) return refused(`${JSON.stringify(title)} was already suggested at ${titles.stamp(r.at)}; do not bring it up again`);
      return { outcome: 'suggested', reason: '', title };
    }

    if (existing === title) return { outcome: 'done', reason: '', title };
    const source = titles.checkSource(record, now());
    /* Codex's plugin adds the way to suggest the title itself. */
    if (source.why === 'user') return refused(engine === 'codex' ? source.reason : `${source.reason}. Record the suggestion first with ${engine === 'claude' ? 'retitle.py --suggest' : 'set_title and suggest set to true'}`);
    if (source.why) return refused(source.reason);
    const fault = titles.checkTitle(title);
    if (fault) return refused(fault);
    return renamed(id, title, 'self');
  }

  async function take(name) {
    const m = REQUEST.exec(name);
    if (!m || busy.has(name) || gone) return;
    const dir = folder();
    let body = null;
    try { body = JSON.parse(fs.readFileSync(path.join(dir, name), 'utf8')); } catch (_) { return; }
    if (!body || body.format !== FORMAT || body.agent !== spec.agent) return;
    let here = openIds().has(body.sessionId);
    let where = '';
    /* Its agent goes on in the conversation host with no window showing it: once no window showing it has taken the
       request, this window takes it and opens the conversation with no page to confirm the call. */
    const alone = !here && inHost(body.sessionId);
    if (!here) {
      try { where = alone ? '' : typeof deps.elsewhere === 'function' ? String(deps.elsewhere(body.sessionId) || '') : ''; } catch (_) { where = ''; }
      if (!where && !others && !alone) return;
      const t = now();
      if (!firstSeen.has(name)) firstSeen.set(name, t);
      if (t - firstSeen.get(name) < OTHERS_WAIT_MS) return;
    }
    firstSeen.delete(name);
    const claimed = path.join(dir, `${m[1]}.claimed`);
    busy.add(name);
    try {
      try { fs.renameSync(path.join(dir, name), claimed); } catch (_) { return; }
      if (alone) {
        try { await deps.openUnshown(body.sessionId); } catch (e) { log(`opening ${body.sessionId} for its rename failed: ${(e && e.message) || e}`); }
        here = openIds().has(body.sessionId);
      }
      let r;
      try { r = here || !where ? await answer(body, here, { opened: alone }) : refused(held(spec.agent, where.slice(0, 120))); }
      finally { if (alone && typeof deps.letGo === 'function') { try { deps.letGo(body.sessionId); } catch (_) { /* it goes when its time is up */ } } }
      log(`retitle of ${body.sessionId}: ${r.outcome}${r.reason ? ` (${r.reason})` : ''}`);
      try { writeJson(path.join(dir, `${m[1]}.result.json`), { format: FORMAT, key: m[1], ...r, at: now() }); } catch (e) { log(`writing the retitle answer failed: ${(e && e.message) || e}`); }
      try { fs.unlinkSync(claimed); } catch (_) { /* gone */ }
    } finally {
      busy.delete(name);
    }
  }

  function scan() {
    const dir = folder();
    let names = [];
    try { names = fs.readdirSync(dir); } catch (_) { return; }
    for (const name of names) {
      const file = path.join(dir, name);
      /* Whatever is older than LEFTOVER_MS has had its answer or been given up: a request nobody took, an answer, a
         claim, a temporary file a crash left. */
      let old = false;
      try { old = !busy.has(name) && now() - fs.statSync(file).mtimeMs > LEFTOVER_MS; } catch (_) { continue; }
      if (old) { try { fs.unlinkSync(file); } catch (_) { /* gone */ } continue; }
      if (REQUEST.test(name)) take(name).catch((e) => log(`retitle ${name}: ${(e && e.message) || e}`));
    }
    for (const k of [...firstSeen.keys()]) if (!names.includes(k)) firstSeen.delete(k);
  }

  /* Starts or stops reading the folder, which happens while a conversation is open here, and for Codex, for Claude
     Code with transcriptOf and in the conversation host's time all the time; call it when that changes. */
  function opened() {
    const want = !gone && (engine === 'codex' || others || hostScans || openIds().size > 0);
    if (want && !timer) {
      timer = setInterval(scan, pollMs);
      if (timer.unref) timer.unref();
      scan();
    } else if (!want && timer) {
      clearInterval(timer);
      timer = null;
    }
    const open = openIds();
    for (const id of [...calls.keys()]) if (!open.has(id)) calls.delete(id);
    for (const id of [...earlier.keys()]) if (!open.has(id)) earlier.delete(id);
    for (const id of [...lastTyped.keys()]) if (!open.has(id)) lastTyped.delete(id);
    for (const id of [...lastRelayed.keys()]) if (!open.has(id)) lastRelayed.delete(id);
  }

  return {
    track,
    opened,
    scan,
    take,
    watching: () => !!timer,
    dispose() {
      gone = true;
      opened();
    },
  };
}

module.exports = { createRetitles, typedMessage: typed, typedByUser, commandCalls, cleanTitle, transcriptCall, rolloutCall, held, DIR, ASKED_MS, OTHERS_WAIT_MS, POLL_MS, CODEX_POLL_MS };
