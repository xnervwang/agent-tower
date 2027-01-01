// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What the conversation host gives the modules that run in it (host.js deps.modules), beyond conversations(), open(),
 * send(), onEvent(), windows(), log() and emit(name, params) (the notification moduleEvent to every window, which
 * remote.js connectWindow's onModuleEvent hears):
 *
 *   sessions()             the session table of src/supervisors/service.js: [{ key, sourceId, sessionId, engine, label,
 *                          title, cwd, activity, running, waitingFor, lastUserAt, lastActiveAt, createdAt, plan, open,
 *                          shown, supervises, procs }], `createdAt` and `procs` as the engine's list has them, 0 and []
 *                          until it lists the conversation: `procs` the processes that have it open, each as a list
 *                          row's (src/engines/claude/sessions.js processRow), for the supervisors' stop of an idle one
 *                          whose window is gone (src/supervisors/process-stop.js autoStop).
 *                          `key` as src/supervisors/keys.js makes it, OpenCode's with the source id in
 *                          use (src/source-ids.js). The conversations the host has open come first, `open` and
 *                          `running`: a message reaches them whether or not a window shows them (`shown`); not one
 *                          made for a page that waits for its first message (inner.standsBy), nor one that has had no
 *                          message yet while no window shows it (inner.unspoken); one that a window shows is listed
 *                          with `empty` true, as a new conversation. One of them with `unstarted` true is a Codex
 *                          conversation that has had no message yet (codex-deliver.js unstartedRecord), which takes no
 *                          message from another one. The others come from the engines' lists as stopped; that list is
 *                          read again in the background once it is LIST_MS old, so a call never waits, as a background
 *                          listing (listSessions opts.background): one that starts no engine program and keeps none
 *                          running, so that a host no window is attached to can end.
 *   relist()               Promise of that list read again now (the one under way, when one is)
 *   wholeList(engine)      whether the session table holds all of `engine`'s conversations: false until the first
 *                          listing has ended, as while the host has just started, and while the latest listing did not
 *                          read that engine's own list (the engine's listing failed, or its program was not asked),
 *                          when the table has only the conversations the host has open of it and rows kept from before
 *   hostKeyOf(sourceId, sessionId), sessionKeyOf(hostKey)
 *                          a conversation's key in the host (`<engine>:<id>`) and in the session table
 *   record(hostKey)        { key, id, engine, title, cwd, status, waitingKind, waitingTool, lastUserAt, state, attached,
 *                          channel, permission }, or null when the host does not have it open: `channel` the name of the
 *                          channel it runs on ('' when its engine does not say), `permission` its permission mode as
 *                          src/schedules/permission.js reads it for its engine ({ mode, rank }, null when that cannot be
 *                          read)
 *   create(cwd, opts)      a new conversation, open in the host: { key, id, engine, epoch, seq, snap }; `opts` as the
 *                          router's createSession() takes them ({ engine, model, effort, channel, permissionMode }, each
 *                          engine taking those it knows). It needs no window: the host's engines start it, and its tab
 *                          opens only when something asks a window for one
 *   programHere(engine)    Promise of whether the program of `engine` is on this machine, as the windows decide it
 *                          (chat/src/host/new-engine.js programHere: a channel that names one, or the engine's own
 *                          lookup finds one): true or false, null when the engine is not loaded here or could not say
 *   deleteRefusal(engine)  Promise of why the program of `engine` cannot delete a conversation now (the registry's
 *                          deleteRefusal(), from its engine's own deleteRefusal() where it deletes only from some version
 *                          on), '' when it can; for one not loaded here, why its program cannot as far as is known
 *   options(hostKey)       the settings the conversation offers now, as its options() gives them: [{ id, name, value,
 *                          values: [{ value, name, disabledBy? }] }], [] when the host does not have it open
 *   setOption(hostKey, id, value)
 *                          changes one of them from the next turn on, as its page's menu does: { outcome: 'set' }, or
 *                          'refused' with the reason
 *   models(engine)         the models the host's engines list for `engine`: [{ id, name, efforts? }], `id` without the
 *                          engine's prefix as createSession() takes it, `efforts` the efforts the model lists, when it
 *                          lists any
 *   runsUnasked(engine)    whether the engine's conversations run tools without asking by a setting of the engine's
 *                          own (OpenCode's permission prompts off), null when that cannot be told
 *   deliver(hostKey, text, extra)
 *                          hands `text` to the conversation as the user's next message without waiting for the turn:
 *                          { outcome: 'submitted' } once the conversation took it or keeps it for its next turn
 *                          (src/delivery-receipt.js), or 'notReceived' when the host does not have it open, it waits
 *                          for an approval or an answer (`waiting` true), or it did not take it (its program stopped as
 *                          it came, the host let go of it or is stopping), with the reason, and `elsewhere` true when
 *                          another process has it open; 'notReceived' with `waiting` true too while a Claude Code one
 *                          goes on in a program an earlier host left that no host here reaches (its wouldWait()
 *                          'left'), the reason saying what the user can do (leftReason()); 'uncertain' when that is not
 *                          known. `extra`, optional, goes
 *                          with the message to the conversation's send() over what the engine adds itself
 *                          (codex-deliver.js extra(), which gives a scheduled task's message to Codex with its
 *                          turnTrigger); it does not reach a Claude Code conversation through the window that shows
 *                          it. A Codex conversation takes it into the turn
 *                          that runs, in the words of codex-deliver.js for a refusal, and takes no message from another
 *                          conversation before its first message (codex-deliver.js unstarted). A message from another conversation
 *                          (src/message-line.js) is handed on as anything else is, also to one that runs tools without
 *                          asking. Anything for a Claude Code conversation a window shows goes through that window,
 *                          which refuses it while Claude Code does not trust the folder there. For another
 *                          conversation's message to a Claude Code conversation, Claude Code's crossSessionInbound
 *                          decides first, as in a window (chat/src/host/engine-source.js deliver): 'refuse' and 'hold'
 *                          refuse it with the reason, and no window is asked to put it in a message box
 *   inbound(engine, id, { cwd, channel })
 *                          Claude Code's crossSessionInbound for a conversation of its, open here or not ('refuse',
 *                          'hold' or ''), as deliver() reads it; '' for another agent's conversation
 *   setModel(hostKey, { model, effort, by })
 *                          the result shape of src/set-model.js resultOf(): `set`, or `unchanged` when it uses that
 *                          model and effort already; for a conversation the host does not have open, the choice is kept
 *                          for when it opens (the backend's keepSupervisorChoice). A Claude Code, Codex or Antigravity
 *                          conversation's model file records the change of supervisor `by` ({ key, title }) for the
 *                          window that shows it next
 *   rename(hostKey, title, { by, steward })
 *                          { outcome: 'done' } or 'refused' with a reason; it first records who set the title beside
 *                          the plan (chat/src/host/rename-record.js), `by` 'user' or 'supervisor' with its key
 *   close(hostKey, { abort }) the host lets go of it, stopping what runs when `abort`
 *   events(hostKey, since) { epoch, seq, full, events }: [{ seq, ev }] after `since` while the ring has them, else every
 *                          event so far as plain events, with `full`; null when the host does not have it open
 *   windowAction(name, args, { key, first })
 *                          what only a window can do (window-actions.js), asked first of the windows attached to
 *                          conversation `key`; with `first`, of those attached to conversation `first` before them,
 *                          and the answer says in `tier` which did it (0 for `first`'s, 1 for `key`'s, -1 another)
 *   canStopProcess(sourceId), stopProcess(sourceId, sessionId, proc)
 *                          whether the engine of `sourceId` can stop one of the processes that have a conversation open
 *                          (its stopProcess(), as Claude Code's has), and that stop of process `proc`, a row's `procs`
 *                          entry: Promise of what the engine answers, { stopped, work } or { stopped: false, reason }
 *   handle(name, fn)       answers the windows' request `module { name, args }` with fn(args, { pid, window }), `window`
 *                          as the host tells it of the window that asks (host.js windowOf: { id, build: { build,
 *                          installed, version }, live() }), absent when the host does not; { dispose }
 *   planOf(engine, id)     the plan file of the conversation, '' for an engine that keeps none: in the work plan's data
 *                          folder of the agent's own folder that the environment of its program names (engineEnv), so
 *                          that it is where that program keeps it. The session table's `plan`, the files beside it
 *                          (the latest reply, the title and model records) and Claude Code's crossSessionInbound are
 *                          read and written there too
 *   engineEnv(engine, id, channel?), engineEnvs(engine, id)
 *                          that environment, on the channel it runs on (`channel`, else the one the host's record or
 *                          the engine's list names), and on each channel for one whose channel is not known (host.js
 *                          deps: context.js engineEnv); this process's own where the host gives none, as in the checks
 *
 * No editor API here.
 */
const path = require('path');
const engineRegistry = require('../engines/registry');
const { KINDS: WAIT_KINDS } = require('../wait-reason');
const codexDeliver = require('./codex-deliver');
const { outcomeOf, sameText } = require('../delivery-receipt');
const permissionModes = require('../schedules/permission');

const LIST_MS = 15000;
/* How long a window that went away while it delivered a message may still take to have handed it on. */
const HANDED_WAIT_MS = 300;
/* Why a Claude Code conversation that goes on in a program an earlier host left (its wouldWait() 'left', `where` naming
   that program) takes no message handed on: as deliver() answers it, and the window's (chat/src/host/engine-source.js). */
const leftReason = (where) => `it goes on in ${where || 'a Claude Code process an earlier Agent Tower background process left running'}; no window or host here can reach that process, so nothing sent from here gets to it, and it does not end by itself. It takes messages again once the user stops that process: Switch now over a message held in its tab, or its Stop button`;
/* The source id of an engine's conversations, the one in use for OpenCode's two, and the engine of a source id; '' for
   none (src/engines/registry.js). */
const sourceIdOf = (engine) => engineRegistry.sourceIdOf(engine);
const engineOfSource = (sourceId) => engineRegistry.engineOfSource(sourceId);

/* The plan file of conversation `id` of `engine`, as the chat pages find it, or '': in the agent's own folder that
   `env` names (CLAUDE_CONFIG_DIR, CODEX_HOME), by default this process's environment. OpenCode's plans are in Agent
   Tower's own folder. */
function planOf(engine, id, { env } = {}) {
  try {
    if (engine === 'opencode') return require('../../chat/src/workplan').planPath(id) || '';
    const es = require('../../chat/src/host/engine-source');
    const agent = es.AGENTS.find((a) => a.engine === engine);
    return agent ? path.join(es.planDirFor(agent, env ? { env } : {}), `${id}.json`) : '';
  } catch (_) { return ''; }
}

/* Whether the plan `file` of conversation record `rec` asks the user a question since the user's last message
   (chat/src/host/plan-asks.js asksAfter). */
function planAsksOf(rec, file) {
  const since = Number(rec.conv && rec.conv.lastUserAt) || 0;
  if (!file || !(since > 0)) return false;
  try {
    const plan = JSON.parse(require('fs').readFileSync(file, 'utf8'));
    return require('../../chat/src/host/plan-asks').asksAfter(plan && plan.nodes, since);
  } catch (_) { return false; }
}

/* Why a conversation does not take a message now: it waits for an approval, an answer or a review; '' when it takes
   one. In the words a window gives (chat/src/host/engine-source.js busyReason). */
function waitingWhy(conv) {
  if (!conv || conv.status !== 'waiting') return '';
  if (conv.waitingKind === 'question') return 'it is waiting in its window for the user to answer its question';
  if (conv.waitingKind === 'plan') return 'it is waiting in its window for the user to approve its plan';
  if (conv.waitingKind === 'choice') return 'it is waiting in its window for the user to answer a dialog';
  if (conv.waitingKind === 'planQuestion') return 'it is waiting in its window for the user';
  const tool = String(conv.waitingTool || '').slice(0, 80);
  return `it is waiting in its window for the user to approve ${tool || 'a tool'}`;
}

/*
 * inner (host.js): records (Map of host key to record), open(id, cwd), create(cwd, opts), close(rec, opts), backend(),
 * listSessions(opts) (optional: the backend's listing, in turn with the host's other listings, listings.js),
 * stateOf(rec), standsBy(rec) (optional: whether the record was made for a page that waits for its first message),
 * unspoken(rec) (optional: whether the record has had no message yet),
 * userAtOf(rec) (optional: when the user last wrote in it), recordOut(rec), send(key, text, extra) (the host's send
 * request), hand(key, text, extra) (the message handed to the conversation with its receipt, src/delivery-receipt.js;
 * null when the host does not have it open), reopen(key) (optional: opens a conversation an earlier host let go of that
 * the host could not open then, for a message that comes for it; resolves to its record, or null for any other key),
 * actions (window-actions.js), runsUnasked(engine) (null when that cannot be told), now(), log(line), inbound({ config,
 * cwd }) (optional, for the checks: Claude Code's crossSessionInbound in place of chat/src/host/peer-inbound.js's
 * reading). A record's `handed` lists the latest messages handed to it with their receipts.
 */
function createModuleApi(inner) {
  const log = (line) => { try { inner.log(line); } catch (_) { /* not logged */ } };
  const now = inner.now || Date.now;
  /* When the user last wrote in a conversation the host runs, leaving out the messages that were not the user's. */
  const userAtOf = (rec) => (typeof inner.userAtOf === 'function' ? inner.userAtOf(rec) : Number(rec.conv && rec.conv.lastUserAt) || 0);
  const requests = new Map();
  let listed = [];
  let listedAt = 0;
  let listing = null;
  /* The engines whose whole list the latest listing that did not fail read (src/list-wanted.js listedOf); null before
     the first one has ended, and 'all', every engine, after one of a backend whose answer does not say. */
  let whole = null;

  /* The channel conversation `id` of `engine` runs on, as the host's record of it or the engine's list names it, ''
     when neither does. */
  const channelFor = (engine, id) => {
    const rec = inner.records.get(`${engine}:${id}`);
    const named = rec ? channelOf(rec.conv) : '';
    if (named) return named;
    const row = listed.find((r) => r.id === id);
    return row && typeof row.channel === 'string' ? row.channel : '';
  };
  /* The environment conversation `id` of `engine` runs with (inner.engineEnv: its window's, or the machine's, with its
     channel's variables), from which its engine's folder and its plans' folder follow; undefined where the host gives
     none, and so this process's own. */
  const envFor = (engine, id, channel) => {
    if (typeof inner.engineEnv !== 'function') return undefined;
    const e = String(engine || ''), i = String(id || '');
    try { return inner.engineEnv(e, i, typeof channel === 'string' && channel ? channel : channelFor(e, i)) || undefined; } catch (_) { return undefined; }
  };
  const envsFor = (engine, id) => {
    if (typeof inner.engineEnvs !== 'function') return [];
    try { const l = inner.engineEnvs(String(engine || ''), String(id || '')); return Array.isArray(l) ? l.filter((x) => x && typeof x === 'object') : []; } catch (_) { return []; }
  };
  /* The plan file of conversation `id` of `engine` where its own program keeps it. */
  const planHere = (engine, id, channel) => planOf(engine, id, { env: envFor(engine, id, channel) });

  const keyOf = (rec) => {
    const keys = require('../supervisors/keys');
    return keys.keyOf(sourceIdOf(rec.engine), rec.id);
  };
  const hostKeyOf = (sourceId, sessionId) => {
    const e = engineOfSource(sourceId);
    return e && sessionId ? `${e}:${sessionId}` : '';
  };
  const sessionKeyOf = (hostKey) => {
    const s = String(hostKey || '');
    const i = s.indexOf(':');
    if (i < 0) return '';
    const keys = require('../supervisors/keys');
    return keys.keyOf(sourceIdOf(s.slice(0, i)), s.slice(i + 1));
  };

  function relist() {
    if (listing) return listing;
    const b = inner.backend();
    if (!b || typeof b.listSessions !== 'function') return Promise.resolve();
    const list = typeof inner.listSessions === 'function' ? inner.listSessions : (opts) => b.listSessions(opts);
    listing = Promise.resolve().then(() => list({ background: true })).then((rows) => {
      const named = require('../list-wanted').listedOf(rows);
      listed = (Array.isArray(rows) ? rows : []).filter((r) => r && typeof r.id === 'string' && r.id);
      whole = named ? new Set(named) : 'all';
      listedAt = now();
    }, (e) => { listedAt = now(); log(`the session list for the host's modules: ${(e && e.message) || e}`); }).finally(() => { listing = null; });
    return listing;
  }
  /* Whether the session table holds the whole list of `engine`'s conversations: its rows of the engines' list come
     from a listing that read that engine's own list. Not before the host's first listing has ended, nor for an
     engine whose listing failed or that answered without asking its program (src/list-wanted.js NOT_ASKED); then
     the table has only the conversations the host has open of it, or rows kept from an earlier listing. */
  const wholeList = (engine) => whole === 'all' || (!!whole && whole.has(String(engine || '')));

  /* As the engine names the wait (src/wait-reason.js KINDS); a permission otherwise. */
  function waitingFor(conv) {
    if (!conv || conv.status !== 'waiting') return null;
    if (conv.waitingKind !== 'permission' && WAIT_KINDS.includes(conv.waitingKind)) return { kind: conv.waitingKind };
    const tool = String(conv.waitingTool || '').slice(0, 80);
    /* What the call is about, as the engine says it (its callSubject): the command, file or address. */
    const input = typeof conv.waitingInput === 'string' ? conv.waitingInput.replace(/\s+/g, ' ').trim().slice(0, 300) : '';
    return Object.assign({ kind: 'permission' }, tool ? { tool } : {}, input ? { input } : {});
  }

  function sessions() {
    if (now() - listedAt >= LIST_MS) relist();
    const b = inner.backend();
    const child = (id) => { try { return !!b && typeof b.isChild === 'function' && b.isChild(id) === true; } catch (_) { return false; } };
    const out = [];
    const seen = new Set();
    const createdOf = new Map(listed.map((r) => [r.id, Number(r.createdAt) || 0]));
    const procsBy = new Map(listed.map((r) => [r.id, r.procs]));
    const procsOf = (id) => { const l = procsBy.get(id); return Array.isArray(l) ? l.filter((p) => p && typeof p === 'object') : []; };
    for (const rec of inner.records.values()) {
      const key = keyOf(rec);
      if (!key || child(rec.id)) continue;
      seen.add(rec.id);
      /* One made for a page that waits for its first message is no conversation yet (host.js standsBy). */
      if (typeof inner.standsBy === 'function' && inner.standsBy(rec)) continue;
      /* Nor an unspoken one that no window shows, such as a New Conversation tab closed before its first message. */
      const empty = typeof inner.unspoken === 'function' && inner.unspoken(rec);
      if (empty && !rec.clients.size) continue;
      const c = rec.conv;
      out.push({ key, sourceId: sourceIdOf(rec.engine), sessionId: rec.id, engine: rec.engine, label: engineRegistry.labelOf(rec.engine) || rec.engine,
        title: String(c.title || ''), cwd: String(c.cwd || ''), activity: inner.stateOf(rec), running: true, waitingFor: waitingFor(c),
        lastUserAt: userAtOf(rec), lastActiveAt: Number(rec.lastActiveAt) || 0, createdAt: createdOf.get(rec.id) || 0,
        plan: planHere(rec.engine, rec.id, channelOf(c)), open: true, shown: rec.clients.size > 0, supervises: true, procs: procsOf(rec.id),
        ...(codexDeliver.unstartedRecord(rec) ? { unstarted: true } : {}), ...(empty ? { empty: true } : {}) });
    }
    for (const r of listed) {
      if (seen.has(r.id) || child(r.id)) continue;
      /* The router marks every row it lists with its engine; a row whose engine is not known has no key, and is left out. */
      const engine = String(r.engine || (b && typeof b.engineOf === 'function' ? b.engineOf(r.id) : '') || '');
      const key = require('../supervisors/keys').keyOf(sourceIdOf(engine), r.id);
      if (!key) continue;
      /* A Codex one runs elsewhere, or was active lately, as Codex's own list counts it (chat/src/host/codex-listed.js). */
      const a = (engine === 'codex' && require('../../chat/src/host/codex-listed').activityOfRow(r, now())) || { running: false, activity: 'stopped' };
      out.push({ key, sourceId: sourceIdOf(engine), sessionId: r.id, engine, label: engineRegistry.labelOf(engine) || engine, title: String(r.title || ''),
        cwd: String(r.cwd || ''), activity: a.activity, running: a.running, waitingFor: a.waitingFor || null, lastUserAt: Number(r.lastUserAt) || 0,
        lastActiveAt: Number(r.lastActiveAt) || 0, createdAt: Number(r.createdAt) || 0, plan: planHere(engine, r.id, typeof r.channel === 'string' ? r.channel : ''), open: false, shown: false,
        supervises: true, procs: procsOf(r.id) });
    }
    return out;
  }

  const engineFor = (sourceId) => {
    const b = inner.backend(), e = engineOfSource(sourceId);
    return b && e && typeof b.engine === 'function' ? b.engine(e) || null : null;
  };
  const canStopProcess = (sourceId) => { try { const e = engineFor(sourceId); return !!e && typeof e.stopProcess === 'function'; } catch (_) { return false; } };
  async function stopProcess(sourceId, sessionId, proc) {
    const e = engineFor(sourceId);
    if (!e || typeof e.stopProcess !== 'function') return { stopped: false, reason: 'its agent cannot stop a process here', work: [] };
    return e.stopProcess(String(sessionId || ''), proc);
  }

  function record(hostKey) {
    const rec = inner.records.get(String(hostKey || ''));
    if (!rec) return null;
    const c = rec.conv;
    return { key: rec.key, id: rec.id, engine: rec.engine, title: String(c.title || ''), cwd: String(c.cwd || ''), status: c.status === 'working' || c.status === 'waiting' ? c.status : 'idle',
      waitingKind: String(c.waitingKind || ''), waitingTool: String(c.waitingTool || ''), lastUserAt: Number(c.lastUserAt) || 0, state: inner.stateOf(rec), attached: rec.clients.size,
      channel: channelOf(c), permission: permissionModes.read(rec.engine, c, { runsUnasked: () => (inner.runsUnasked ? inner.runsUnasked(rec.engine) : null) }) };
  }

  /* The channel a conversation runs on: Claude Code's conversation names it (channel()), Codex's keeps it (_channel). */
  const channelOf = (c) => {
    let v = '';
    try { v = typeof c.channel === 'function' ? c.channel() : c._channel; } catch (_) { v = ''; }
    return typeof v === 'string' ? v : '';
  };

  const shownBy = (rec) => (c) => !!rec && rec.clients.has(c);
  const windowAction = (name, args, { key, first } = {}) => {
    const by = (k) => shownBy(inner.records.get(String(k || '')));
    return inner.actions.run(name, args, { prefer: first ? [by(first), by(key)] : by(key) });
  };

  /* Why conversation `rec` takes no message while its plan has a question for the user asked after the user's latest
     message there, or ''. */
  function planAsks(rec) {
    try {
      const after = Number(rec.conv.lastUserAt) || 0;
      if (!after) return '';
      const plan = JSON.parse(require('fs').readFileSync(planHere(rec.engine, rec.id, channelOf(rec.conv)), 'utf8'));
      if (!require('../folders').planQuestions(plan && plan.nodes).some((q) => Number(q.since) > after)) return '';
      return require('../../chat/src/host/engine-source').busyReason({ activity: 'waiting', waitingFor: { kind: 'planQuestion' } }, rec.engine);
    } catch (_) { return ''; }
  }

  /* Claude Code's crossSessionInbound for Claude Code conversation `rec`, read as a window reads it
     (chat/src/host/engine-source.js inboundOf): in Claude Code's configuration folder and the conversation's folder.
     '' for another agent's conversation, or when none applies. inner.inbound stands in for the reading in the checks. */
  function inboundOf(rec) {
    return inboundAt(rec.engine, rec.id, { cwd: String(rec.conv.cwd || ''), channel: channelOf(rec.conv) });
  }
  /* inboundOf() for conversation `id` of `engine` whether or not the host has it open: `cwd` and `channel` as its row
     of sessions() gives them. */
  function inboundAt(engine, id, { cwd = '', channel = '' } = {}) {
    if (engine !== 'claude') return '';
    try {
      const agent = require('../../chat/src/host/engine-source').AGENTS.find((a) => a.engine === 'claude');
      const read = typeof inner.inbound === 'function' ? inner.inbound : require('../../chat/src/host/peer-inbound').crossSessionInbound;
      return String(read({ config: agent.home(envFor('claude', String(id || ''), String(channel || '')) || process.env, require('os').homedir()), cwd: String(cwd || '') }) || '');
    } catch (_) { return ''; }
  }

  /* deliver()'s answer for a receipt's result, with a reason always. */
  const answered = (r) => { const o = outcomeOf(r); return { outcome: o.outcome, reason: o.reason || '' }; };

  async function deliver(hostKey, text, extra) {
    let rec = inner.records.get(String(hostKey || ''));
    /* One an earlier host let go of that the host could not open then (host.js unhomed) opens now. */
    if (!rec && typeof inner.reopen === 'function') {
      try { rec = await inner.reopen(String(hostKey || '')); } catch (e) { return { outcome: 'notReceived', reason: `it could not be opened in the conversation host: ${String((e && e.message) || e).slice(0, 200)}` }; }
    }
    if (!rec) return { outcome: 'notReceived', reason: codexDeliver.notOpen(codexDeliver.engineOfKey(hostKey)) || 'it is not running in the conversation host' };
    const body = String(text || '');
    let message = false;
    try { message = require('../message-line').isMessage(body); } catch (_) { message = false; }
    /* For another conversation's message, Claude Code's crossSessionInbound decides first, as in a window: 'refuse'
       takes none, even while the conversation waits for the user. */
    const inbound = message ? inboundOf(rec) : '';
    const reasons = require('../../chat/src/host/engine-source');
    if (inbound === 'refuse') return { outcome: 'notReceived', reason: reasons.REFUSED };
    const why = codexDeliver.waiting(rec.engine, rec.conv) || waitingWhy(rec.conv);
    if (why) return { outcome: 'notReceived', reason: why, waiting: true };
    /* A Claude Code conversation another process has open, with no program of its own here, keeps a message from its
       page until that process lets it go (src/engines/claude/conversation.js wouldWait()); what is handed on from
       elsewhere is not taken then, so that its sender can reach the process that has it (an inbox socket). */
    let away = null;
    try { away = rec.engine === 'claude' && typeof rec.conv.wouldWait === 'function' ? rec.conv.wouldWait() : null; } catch (_) { away = null; }
    if (away && away.reason === 'elsewhere') return { outcome: 'notReceived', reason: `it is open in ${away.where}, which has to let it go first`, waiting: true, elsewhere: true };
    /* Nor while it goes on in a program an earlier host left whose runner still holds its input: no host here reaches
       that program, which does not end by itself, and a message kept here would wait for as long as it runs. */
    if (away && away.reason === 'left') return { outcome: 'notReceived', reason: leftReason(away.where), waiting: true };
    if (message && codexDeliver.unstartedRecord(rec)) return { outcome: 'notReceived', reason: codexDeliver.UNSTARTED };
    /* A read-only sub-agent takes nothing from elsewhere; its page shows no message box. */
    let ro = '';
    try { ro = typeof rec.conv.readOnly === 'function' ? String(rec.conv.readOnly() || '') : ''; } catch (_) { ro = ''; }
    if (ro) return { outcome: 'notReceived', reason: 'its chat page shows no message box for it' };
    /* A Codex conversation whose plan asks the user a question since the user's last message, with no turn running,
       takes no message from another conversation (codex-deliver.js PLAN_ASKS). */
    if (message && rec.engine === 'codex' && rec.conv.status !== 'working' && planAsksOf(rec, planHere(rec.engine, rec.id, channelOf(rec.conv)))) return { outcome: 'notReceived', reason: codexDeliver.PLAN_ASKS, waiting: true };
    /* Nor another conversation's message while a question its plan put to the user since the user's last message
       waits, as in a window (chat/src/host/engine-source.js deliver). */
    if (message) {
      const asks = planAsks(rec);
      if (asks) return { outcome: 'notReceived', reason: asks, waiting: true };
    }
    /* Nor another conversation's message to a Claude Code conversation whose crossSessionInbound is 'hold', as in a
       window; no window is asked to put it in a message box. */
    if (message && inbound === 'hold') return { outcome: 'notReceived', reason: reasons.HELD };
    /* A Claude Code conversation a window shows is handed what comes through that window, which refuses it while
       Claude Code does not trust the folder there (chat/src/host/engine-source.js deliver). What the window hands on
       reaches the conversation through this host, whose receipt for it says whether it was taken; a window that went
       away first may have handed it on already, which is looked for before the host sends it itself. */
    if (rec.engine === 'claude' && rec.clients && rec.clients.size > 0) {
      const since = Number(rec.handedSeq) || 0;
      const r = await windowAction('deliver', { sourceId: sourceIdOf(rec.engine), sessionId: rec.id, text: body }, { key: rec.key });
      const handed = () => (Array.isArray(rec.handed) ? rec.handed : []).find((h) => h.seq > since && sameText(h.text, body));
      let h = handed();
      const windowSaid = r && !['noWindow', 'notHere', 'uncertain', 'failed'].includes(r.outcome);
      if (!h && !windowSaid) { await new Promise((res) => setTimeout(res, HANDED_WAIT_MS)); h = handed(); }
      if (h) return answered(await h.got.result);
      if (windowSaid) return r;
    }
    /* The conversation's own receipt (src/delivery-receipt.js) says whether it took the message: one whose program
       stopped as it came, or that the host let go of meanwhile, did not, and the answer says why. */
    const more = Object.assign({}, codexDeliver.extra(rec.engine, body) || {}, extra && typeof extra === 'object' && !Array.isArray(extra) ? extra : {});
    const sendExtra = Object.keys(more).length ? more : undefined;
    if (typeof inner.hand === 'function') {
      const got = inner.hand(rec.key, body, sendExtra);
      if (!got) return { outcome: 'notReceived', reason: 'it is not running in the conversation host' };
      return answered(await got.result);
    }
    try {
      Promise.resolve(inner.send(rec.key, body, sendExtra)).catch(() => {});
    } catch (e) {
      return { outcome: 'notReceived', reason: String((e && e.message) || e).slice(0, 200) };
    }
    return { outcome: 'submitted', reason: '' };
  }

  const effortOf = (conv) => {
    try { const o = (typeof conv.options === 'function' ? conv.options() : []).find((x) => x && x.id === 'effort'); return o ? String(o.value || '') : ''; } catch (_) { return ''; }
  };

  /* A Claude Code, Codex or Antigravity conversation's model file records a change made here, which no window shows,
     for the window that next shows it to tell the user (host-model-change.js), and for the supervisors' list, which
     reads the model from it. `list` is the models listed already, if any. */
  async function noteChange(engine, id, to, from, list, by) {
    if (engine !== 'codex' && engine !== 'claude' && engine !== 'antigravity') return;
    const plan = planHere(engine, id);
    if (!plan) return;
    try {
      let models = Array.isArray(list) ? list : [];
      if (!models.length) { const b = inner.backend(); models = b && typeof b.listModels === 'function' ? await b.listModels() : []; }
      require('./host-model-change').noteChange({ dir: path.dirname(plan), sourceId: sourceIdOf(engine), prefix: `${engine}/`, id, models, to, from,
        by: by && typeof by === 'object' ? by : {}, now, log });
      log(`the supervisor ${(by && (by.title || by.key)) || ''} changed the model of ${id}, which no window shows: the window that shows it next tells the user`);
    } catch (e) { log(`the model file of ${id}: ${(e && e.message) || e}`); }
  }

  async function setModel(hostKey, { model = '', effort = '', by = null } = {}) {
    /* Model ids as the conversation's agent names them: Claude Code's and Codex's without the engine's prefix. */
    const named = (v) => { const s = String(v || ''), e = String(hostKey || '').split(':')[0]; return e && e !== 'opencode' && s.startsWith(`${e}/`) ? s.slice(e.length + 1) : s; };
    const out = (outcome, reason, extra = {}) => {
      const r = Object.assign({ outcome, reason, model: '', effort: '', label: '', from: { model: '', effort: '' } }, extra);
      return Object.assign(r, { model: named(r.model), from: { model: named(r.from.model), effort: r.from.effort } });
    };
    const want = String(model || '').trim(), level = String(effort || '').trim();
    const key = String(hostKey || '');
    const rec = inner.records.get(key);
    const b = inner.backend();
    if (!rec) {
      const id = key.slice(key.indexOf(':') + 1);
      if (!b || typeof b.keepSupervisorChoice !== 'function') return out('refused', 'it is not running in the conversation host');
      const kept = await Promise.resolve(b.keepSupervisorChoice(id, { model: want, effort: level })).catch(() => false);
      if (kept) await noteChange(key.slice(0, key.indexOf(':')), id, { model: want, effort: level }, null, null, by);
      return kept ? out('set', 'it is not running; it takes the choice when it next opens', { model: want, effort: level }) : out('refused', 'it is not running, and the choice could not be kept');
    }
    const conv = rec.conv;
    const from = { model: typeof conv.getModel === 'function' ? String(conv.getModel() || '') : '', effort: effortOf(conv) };
    let label = '';
    let list = [];
    if (want) {
      try { list = b && typeof b.listModels === 'function' ? await b.listModels() : []; } catch (_) { list = []; }
      const mine = (Array.isArray(list) ? list : []).filter((m) => m && typeof m.id === 'string' && require('../engines/index').engineOfModel(m) === rec.engine);
      const found = mine.find((m) => m.id === want) || mine.find((m) => m.invokeId === want || m.id.endsWith(`/${want}`)) || mine.find((m) => String(m.name || '').toLowerCase() === want.toLowerCase());
      if (!found) return out('refused', require('../../chat/src/host/set-model').notOffered(rec.engine, want, mine), { from });
      label = String(found.name || found.id);
      if (found.id === from.model && (!level || level === from.effort)) return out('unchanged', '', { model: from.model, effort: from.effort, label, from });
      /* A Claude Code conversation's change is for it alone: the user settings, which a model picked in its page goes
         to (src/engines/claude/index.js setModel), are left as they are. */
      const how = rec.engine === 'claude' ? { forNew: false } : undefined;
      if (found.id !== from.model) { try { await (how ? conv.setModel(found, how) : conv.setModel(found)); } catch (e) { return out('failed', String((e && e.message) || e).slice(0, 200), { from }); } }
    } else if (level === from.effort) {
      return out('unchanged', '', { model: from.model, effort: from.effort, from });
    }
    if (level) {
      const opt = (() => { try { return (typeof conv.options === 'function' ? conv.options() : []).find((x) => x && x.id === 'effort'); } catch (_) { return null; } })();
      if (opt && typeof conv.setOption === 'function') {
        const v = (opt.values || []).find((x) => x && (x.value === level || String(x.name || '').toLowerCase() === level.toLowerCase()));
        if (!v) return out('refused', `the model has no effort "${level}"`, { from });
        /* For this conversation alone, as the model above: not saved as Claude Code's default for new conversations. */
        try { await conv.setOption('effort', v.value, { forNew: false }); } catch (e) { return out('failed', String((e && e.message) || e).slice(0, 200), { from }); }
      } else if (typeof conv.preferEffort === 'function') conv.preferEffort(level);
      else return out('refused', 'the model has no effort levels', { from });
    }
    const now_ = { model: typeof conv.getModel === 'function' ? String(conv.getModel() || '') : want, effort: effortOf(conv) || level };
    await noteChange(rec.engine, rec.id, now_, from, list, by);
    return out('set', '', { ...now_, label, from });
  }

  /* The title records beside the plans of each engine's conversations (chat/src/host/title-record.js). */
  const records = new Map();
  const recordsOf = (engine) => {
    if (!records.has(engine)) {
      const { createTitleRecords } = require('../../chat/src/host/title-record');
      records.set(engine, createTitleRecords({ dir: (id) => path.dirname(planHere(engine, id)) }));
    }
    return records.get(engine);
  };

  async function rename(hostKey, title, { by = 'user', steward = '' } = {}) {
    const key = String(hostKey || '');
    const engine = key.slice(0, key.indexOf(':')), id = key.slice(key.indexOf(':') + 1);
    const b = inner.backend();
    const t = String(title || '').replace(/\s+/g, ' ').trim();
    if (!t) return { outcome: 'refused', reason: 'the title is empty' };
    if (!b || typeof b.renameSession !== 'function') return { outcome: 'refused', reason: 'its agent cannot rename a conversation' };
    try {
      if (!planHere(engine, id)) { await b.renameSession(id, t); return { outcome: 'done', reason: '' }; }
      return await require('../../chat/src/host/rename-record').renameRecorded(recordsOf(engine), id, t, { by, steward }, (i, x) => b.renameSession(i, x));
    } catch (e) { return { outcome: 'refused', reason: String((e && e.message) || e).slice(0, 200) }; }
  }

  function events(hostKey, since = 0) {
    const rec = inner.records.get(String(hostKey || ''));
    if (!rec) return null;
    const n = Number(since) || 0;
    const tail = n > 0 ? rec.ring.since(n) : null;
    return { epoch: rec.epoch, seq: rec.ring.seq, full: !tail, events: tail || rec.ring.all() };
  }

  /* The settings conversation `hostKey` offers, plain. */
  function options(hostKey) {
    const rec = inner.records.get(String(hostKey || ''));
    if (!rec) return [];
    let list = [];
    try { list = typeof rec.conv.options === 'function' ? rec.conv.options() : []; } catch (_) { list = []; }
    return (Array.isArray(list) ? list : []).filter((o) => o && typeof o.id === 'string').map((o) => ({ id: o.id, name: String(o.name || o.id), value: String(o.value == null ? '' : o.value),
      values: (Array.isArray(o.values) ? o.values : []).filter((v) => v && typeof v.value === 'string')
        .map((v) => Object.assign({ value: v.value, name: String(v.name || v.value) }, v.disabledBy ? { disabledBy: String(v.disabledBy) } : {})) }));
  }
  async function setOption(hostKey, id, value) {
    const rec = inner.records.get(String(hostKey || ''));
    if (!rec) return { outcome: 'refused', reason: 'it is not running in the conversation host' };
    if (typeof rec.conv.setOption !== 'function') return { outcome: 'refused', reason: 'its agent offers no settings' };
    /* An effort set this way is the conversation's alone, not the default for new ones (src/engines/claude/index.js). */
    const optionId = String(id || '');
    try { await rec.conv.setOption(optionId, String(value == null ? '' : value), optionId === 'effort' ? { forNew: false } : undefined); } catch (e) { return { outcome: 'refused', reason: String((e && e.message) || e).slice(0, 200) }; }
    return { outcome: 'set' };
  }
  async function models(engine) {
    const b = inner.backend();
    if (!b || typeof b.listModels !== 'function') return [];
    let list = [];
    try { list = await b.listModels(); } catch (e) { log(`the models for ${engine}: ${(e && e.message) || e}`); list = []; }
    const efforts = (m) => (Array.isArray(m.efforts) ? m.efforts.filter((e) => typeof e === 'string' && e) : []);
    return (Array.isArray(list) ? list : []).filter((m) => m && typeof m.id === 'string' && engineRegistry.ofModel(m) === engine)
      .map((m) => Object.assign({ id: engineRegistry.bareModel(m), name: String(m.name || m.id) }, efforts(m).length ? { efforts: efforts(m) } : {})).slice(0, 500);
  }
  const runsUnasked = (engine) => { try { return inner.runsUnasked ? inner.runsUnasked(String(engine || '')) : null; } catch (_) { return null; } };
  async function programHere(engine) {
    const b = inner.backend();
    let list = [];
    try { list = b && typeof b.engines === 'function' ? b.engines() || [] : []; } catch (_) { list = []; }
    const e = (Array.isArray(list) ? list : []).find((x) => x && x.id === String(engine || ''));
    if (!e) return null;
    const r = await require('../../chat/src/host/new-engine').programHere(e);
    return r === true || r === false ? r : null;
  }
  async function deleteRefusal(engine) {
    const id = String(engine || '');
    const d = engineRegistry.byId(id);
    if (!d || !d.deletes || !d.deletesFrom) return engineRegistry.deleteRefusal(id, null);
    let e = null;
    try { const b = inner.backend(); e = b && typeof b.engine === 'function' ? b.engine(id) : null; } catch (_) { e = null; }
    if (!e || typeof e.deleteRefusal !== 'function') return engineRegistry.deleteRefusal(id, null);
    try { return String((await e.deleteRefusal()) || ''); } catch (err) { return String((err && err.message) || err).slice(0, 300); }
  }

  const api = {
    sessions,
    hostKeyOf,
    sessionKeyOf,
    sourceIdOf,
    engineOfSource,
    record,
    create: async (cwd, opts) => inner.recordOut(await inner.create(String(cwd || ''), opts || {})),
    options,
    setOption,
    models,
    runsUnasked,
    programHere,
    deleteRefusal,
    deliver,
    inbound: (engine, id, at) => inboundAt(String(engine || ''), String(id || ''), at || {}),
    setModel,
    rename,
    close: (hostKey, opts = {}) => { const rec = inner.records.get(String(hostKey || '')); if (rec) inner.close(rec, { abort: opts.abort === true }); return !!rec; },
    events,
    windowAction,
    relist,
    wholeList,
    canStopProcess,
    stopProcess,
    planOf: (engine, id) => planHere(String(engine || ''), String(id || '')),
    engineEnv: (engine, id, channel) => envFor(engine, id, channel) || process.env,
    engineEnvs: (engine, id) => { const l = envsFor(engine, id); return l.length ? l : [process.env]; },
    handle(name, fn) {
      const n = String(name || '');
      requests.set(n, fn);
      return { dispose: () => { if (requests.get(n) === fn) requests.delete(n); } };
    },
  };

  /* The windows' request `module { name, args }`. */
  function call(p, c) {
    const fn = requests.get(String((p && p.name) || ''));
    if (!fn) { const e = new Error(`no host module answers ${String((p && p.name) || '').slice(0, 60)}`); e.code = 'unsupported'; throw e; }
    const who = typeof inner.whoOf === 'function' ? inner.whoOf(c) : { pid: (c && c.pid) || 0 };
    return fn(p.args === undefined ? null : p.args, who);
  }

  return { api, call };
}

module.exports = { createModuleApi, sourceIdOf, engineOfSource, planOf, waitingWhy, leftReason, LIST_MS };
