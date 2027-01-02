// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The conversations open in this window. Each has its session object from the backend (src/host/backend.js), the
 * panels showing it, and the state that Agent Tower and the Conversations view read through snapshot(). That state
 * starts from the session object's own fields; after that its AgentEvents update it, and later session lists bring only
 * titles and times. A lock (src/host/locks.js), when given, keeps a conversation to one window: each window runs its
 * own OpenCode process, and two of them driving one session would talk over each other.
 *
 * Messages from another conversation, the notices and hand-offs a supervisor gets (src/notices.js), and the message a
 * Codex wake-up sends are not the user's: each leaves lastUserAt alone, and a turn that had such a message and none
 * from the user ends with lastTurnByUser false in the snapshot; one whose only messages of the user's are a supervisor's
 * messages for the user ends with lastTurnBySupervisor true (src/host/turn-owner.js). A turn the agent starts on its own, with no message or
 * with Claude Code's message that a background task ended, counts as the user's; one a scheduled prompt, another
 * session's message or an event from outside the conversation started (a synthetic message with that `origin`) does
 * not. A message that comes before its
 * turnStart, as Codex sends it, counts in that turn. A turn whose reply after its last tool call is quiet only (a dash or
 * [[quiet]], src/host/quiet-turn.js) leaves `unseen` and lastReplyAt as they were: there is nothing in it to read. The
 * snapshot's `quietAt` says when such a turn, the latest that ended, ended here, and a later session list's lastReplyAt
 * up to then is that quiet reply as the engine records it, which does not move lastReplyAt either.
 */
const { supervisorOf, senderOf } = require('../ui/view-model');
const { createQuietTurn } = require('./quiet-turn');
const { createTurnOwner } = require('./turn-owner');
const { KINDS: WAIT_KINDS } = require('../../../src/wait-reason');
const { receive } = require('../../../src/delivery-receipt');
const { requestsOutliveTurns, requestOutlivesTurn } = require('../../../src/agent-host/journal');
const { unreachedNotice } = require('./background');
const { standInTitle } = require('./title-record');

const SESSION_ID = /^[A-Za-z0-9][A-Za-z0-9_-]{0,199}$/;
/* The kinds of `background` event the agent map draws in sections of their own (src/engines/claude/background.js and
   left-running.js); every other kind (a shell command, a Monitor) is a background command, 'command'. */
const OWN_KINDS = new Set(['detached', 'worker', 'session']);
const SHELL_KINDS = new Set(['shell', 'command']);
/* How many ended claude --bg sessions and subagents (background ones with a report; any, in a Claude Code
   conversation) a conversation keeps for its map. */
const MAX_ENDED = 20;
/* How many subagents that ended a conversation remembers, so that a late step of one does not start it again. */
const MAX_OVER = 200;
const MAX_TEXT = 4000;
/* The most of a background command's command line kept, as the engine gives it. */
const MAX_COMMAND = 2000;

const validId = (id) => typeof id === 'string' && SESSION_ID.test(id);
const text = (v, max = 300) => (typeof v === 'string' ? v.slice(0, max) : '');
const amount = (v) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : null);
const num = (v) => {
  const n = typeof v === 'string' && !/^\d+$/.test(v) ? Date.parse(v) : Number(v);
  return Number.isFinite(n) && n > 0 ? n : 0;
};
/* Whether a subagent's task runs in the background. */
const placeOf = (ev, kept) => (typeof ev.backgrounded === 'boolean' ? ev.backgrounded : kept && typeof kept.backgrounded === 'boolean' ? kept.backgrounded : undefined);
const placed = (b) => (typeof b === 'boolean' ? { backgrounded: b } : {});
/* The `progress` of a running subagent's event (src/engines/claude/subagent-data.js): { step, tool, summary,
   toolUses } with the fields it has, or null for none. */
function progressOf(p) {
  if (!p || typeof p !== 'object') return null;
  const out = {};
  for (const k of ['step', 'tool', 'summary']) if (text(p[k], 2000)) out[k] = text(p[k], 2000);
  if (num(p.toolUses) && Number.isInteger(p.toolUses)) out.toolUses = p.toolUses;
  return Object.keys(out).length ? out : null;
}

/* The events of a conversation's own words and work, which make it active whenever they come (onEvent). */
const ACTIVITY_EVENTS = new Set(['text', 'reasoning', 'toolCall', 'toolResult', 'compaction', 'other']);
/* How long a conversation opened with no page (openUnshown) and given no message stays open: a message for it is
   handed over well within this. */
const UNSHOWN_MS = 20000;

/* Same shape as vscode.Event, so the module needs no vscode. */
function emitter() {
  const listeners = new Set();
  return {
    event(listener) {
      listeners.add(listener);
      return { dispose: () => { listeners.delete(listener); } };
    },
    fire(v) { for (const fn of [...listeners]) { try { fn(v); } catch (_) { /* the other listeners still run */ } } },
    dispose() { listeners.clear(); },
  };
}

/* subscribe() and historyFrom(): a conversation's events whichever way it offers them, and its history() without the
   events that come while it reads (history-from.js, which the conversation host uses too). */
const { subscribe, historyFrom } = require('./history-from');

function stateOfInfo(info) {
  const s = info && info.status;
  if (s === 'working' || s === 'busy') return 'working';
  if (s === 'waiting') return 'waiting';
  return 'stopped';
}
const kindOfInfo = (info) => {
  if (!info || stateOfInfo(info) !== 'waiting') return '';
  const w = info.waitingFor;
  if (w && WAIT_KINDS.includes(w.kind)) return w.kind;
  return WAIT_KINDS.includes(info.waitingKind) ? info.waitingKind : 'permission';
};
const toolOfInfo = (info) => {
  if (!info) return '';
  const w = info.waitingFor;
  return String((w && w.tool) || info.waitingTool || info.tool || '');
};
/* What the call a waiting conversation asks to approve is about: its command, file, address or pattern. */
const inputOfInfo = (info) => {
  const w = info && info.waitingFor;
  return String((w && typeof w.input === 'string' && w.input) || (info && typeof info.waitingInput === 'string' && info.waitingInput) || '');
};
/* The same for a permission event: as the engine's conversation says it (waitingInput), else from the request. */
function inputOfRequest(ev, conversation) {
  let own = '';
  try { own = conversation && typeof conversation.waitingInput === 'string' ? conversation.waitingInput : ''; } catch (_) { own = ''; }
  const r = ev.request && typeof ev.request === 'object' ? ev.request : {};
  const words = own || [r.command, r.path, r.url, r.pattern].find((v) => typeof v === 'string' && v.trim()) || '';
  return words.replace(/\s+/g, ' ').trim().slice(0, 300);
}
const modelOf = (conv) => {
  try { return conv && typeof conv.modelName === 'string' ? conv.modelName.slice(0, 200) : ''; } catch (_) { return ''; }
};
/* What an engine's error (an EngineError of src/engines/contract.js) says beyond its message, for the tab that shows it:
   its code, such as 'elsewhere', and for that code where the conversation is open and whether opening it again may
   work, and what it does in the Agent Tower background process when that has it (src/host/host-let-go.js); for the
   conversation host's leaseHeld, the earlier host that still has it open (`held`, its error's detail: { instanceId,
   pid, conversations }, src/host/held-host.js); and, of any code, whether the engine's program is not installed
   (`notInstalled`, with the error's `engine`), which the tab offers to install it by. Fields of the wrong type are left
   out. */
const failureOf = (err) => {
  const out = {};
  if (!err || typeof err !== 'object') return out;
  if (typeof err.code === 'string' && err.code) out.code = err.code;
  if (typeof err.where === 'string') out.where = err.where.slice(0, 200);
  if (typeof err.retryable === 'boolean') out.retryable = err.retryable;
  if (typeof err.engine === 'string' && err.engine) out.engine = err.engine;
  if (typeof err.notInstalled === 'boolean') out.notInstalled = err.notInstalled;
  if (typeof err.background === 'string' && err.background) out.background = err.background.slice(0, 40);
  if (out.code === 'leaseHeld' && err.detail && typeof err.detail === 'object' && Number(err.detail.pid) > 0 && typeof err.detail.instanceId === 'string') {
    const list = Array.isArray(err.detail.conversations) ? err.detail.conversations : [];
    out.held = { instanceId: err.detail.instanceId.slice(0, 64), pid: Number(err.detail.pid),
      conversations: list.filter((c) => c && typeof c.id === 'string').slice(0, 50).map((c) => ({ engine: String(c.engine || '').slice(0, 32), id: c.id.slice(0, 200) })) };
  }
  return out;
};

/* What the agent map shows of a background event of `kind` beyond its title and pid: a detached command's command line
   and the worker that left it, a worker's command line, session and state, a background command's command line when
   the engine gives it (Claude Code's, whose title is the call's description) and the file of its output (`output`, an
   absolute path), a claude --bg session's state, what it is doing or waits for, its tokens, task, result and cost, or
   `costPending` while the engine still waits for the cost. */
function detailsOf(kind, ev) {
  if (kind === 'detached') return { command: text(ev.command), ...(text(ev.byWorker, 200) ? { byWorker: text(ev.byWorker, 200) } : {}) };
  if (kind === 'worker') return { command: text(ev.command), sessionId: text(ev.sessionId, 200), state: text(ev.state, 40) };
  /* A background task other than a shell command (Claude Code's Monitor or workflow) keeps its kind, which the agent
     map names. */
  if (kind === 'command') {
    return { ...(text(ev.kind, 40) && !SHELL_KINDS.has(ev.kind) ? { taskKind: text(ev.kind, 40) } : {}), ...(text(ev.command, MAX_COMMAND) ? { command: text(ev.command, MAX_COMMAND) } : {}),
      ...(text(ev.output, 1000) ? { output: text(ev.output, 1000) } : {}) };
  }
  if (kind !== 'session') return {};
  const out = { state: text(ev.state, 40) };
  for (const k of ['detail', 'needs']) if (text(ev[k])) out[k] = text(ev[k]);
  for (const k of ['task', 'result']) if (text(ev[k], MAX_TEXT)) out[k] = text(ev[k], MAX_TEXT);
  if (text(ev.outcome, 40)) out.outcome = text(ev.outcome, 40);
  if (num(ev.tokens)) out.tokens = num(ev.tokens);
  /* Its own conversation's session id, where the engine gives it: a message it sends with SendMessage names it. */
  if (text(ev.sessionId, 200)) out.sessionId = text(ev.sessionId, 200);
  if (amount(ev.costUsd) !== null) out.costUsd = amount(ev.costUsd);
  else if (ev.costPending === true) out.costPending = true;
  if (num(ev.endedAt)) out.endedAt = num(ev.endedAt);
  return out;
}

/* Whether the conversation of entry `e` keeps each subagent that ended, with a report or not (keepEnded()): a Claude
   Code conversation's, whose agent map lists them as Claude Code's panel does. */
const keepsEveryEnd = (e) => { try { return !!e.conversation && e.conversation.engine === 'claude'; } catch (_) { return false; } };

/*
 * The title conversation `e` shows from the words of its first message until its agent names it. An OpenCode
 * conversation's is those words cut to a title's width (title-record.js standInTitle): OpenCode names a conversation
 * with a short title of its own and shows no message in its place. The other agents' panels show the first message
 * until then, so theirs is its first line.
 */
function standsIn(e, words) {
  let engine = '';
  try { engine = String((e.conversation && e.conversation.engine) || ''); } catch (_) { engine = ''; }
  return engine === 'opencode' ? standInTitle(words) : words.split('\n')[0].slice(0, 80);
}

/* Keeps `b` among the ended entries of `e` under `key`, newest last, dropping the oldest past MAX_ENDED. */
function keepEnded(e, key, b) {
  e.ended.delete(key);
  e.ended.set(key, b);
  while (e.ended.size > MAX_ENDED) e.ended.delete(e.ended.keys().next().value);
}

/* The scheduled prompts among a pending event's PendingItems: those of kind timer or loop that carry an id and their
   prompt, and the wake-up a conversation set with its prompt, at most one, whose id may be unknown
   (src/engines/claude/background.js pending()). */
const SCHEDULED_KINDS = new Set(['timer', 'loop', 'wakeUp']);
function scheduledOf(items) {
  const out = [];
  for (const x of Array.isArray(items) ? items : []) {
    if (!x || typeof x !== 'object' || !SCHEDULED_KINDS.has(x.kind) || typeof x.prompt !== 'string') continue;
    const id = text(x.id, 200) || (x.kind === 'wakeUp' ? 'wakeUp' : '');
    if (!id) continue;
    out.push({ id, prompt: text(x.prompt, MAX_TEXT), label: text(x.label), cron: text(x.cron, 100), recurring: x.recurring === true,
      durable: x.durable === true, until: num(x.until), firedAt: num(x.firedAt), armed: x.armed === true });
    if (out.length >= 50) break;
  }
  return out;
}

/*
 * deps:
 *   makeConversation({ id })      its session object, or a Promise of it; throws when there is no such session
 *   info(id, conversation)        optional: the session's { title, cwd, createdAt, lastActiveAt, status, waitingFor,
 *                                 lastUserAt, lastReplyAt }, or null for none; the conversation's own fields otherwise
 *   isLooking(id)                 whether the user sees its panel in a focused window now
 *   locks                         optional, src/host/locks.js
 *   keepInterrupted(id)           optional: the window is closing or reloading and is about to abort this
 *                                 conversation's running turn, so record that the turn was interrupted; called only on
 *                                 the disposeAll path
 *   keepUnsent(id, items)         optional: the window is closing or reloading; `items`, oldest first as the
 *                                 conversation's unsent() lists them, are the messages it has not given OpenCode, kept
 *                                 for the next window that opens it to send (src/host/unsent.js). Called only from
 *                                 disposeAll
 *   unseen(id)                    optional: whether the conversation had a reply nobody had looked at when this window
 *                                 last had it open, which it opens with
 *   goesOn(id)                    optional: whether the conversation goes on with no page of it in this window, as
 *                                 one in the conversation host does. Its last page closing then lets go of it here and
 *                                 leaves a running turn running; without it, that turn is stopped
 *   hosted()                      optional: whether the conversations run in the conversation host, where letting go
 *                                 of one here leaves its program running (abortsOnClose)
 *   unshownMs                     optional: how long a conversation opened with no page (openUnshown) and given no
 *                                 message stays open here when it goes on without a page; UNSHOWN_MS by default
 *   sameConversation(a, b)        optional: whether session objects `a` and `b` stand for one conversation object of
 *                                 the backend, which hands a later opening the one it already has open: what an
 *                                 opening that was given up made is not disposed then (abandon())
 *   now(), log(line)              optional
 */
function createSessionManager(deps) {
  const now = deps.now || Date.now;
  const log = (line) => { try { if (deps.log) deps.log(line); } catch (_) { /* not logged */ } };
  const locks = deps.locks || null;
  const entries = new Map();
  const opening = new Map();
  const changed = emitter();
  const fire = (id) => changed.fire({ sessionId: id });
  const unshownMs = deps.unshownMs > 0 ? deps.unshownMs : UNSHOWN_MS;
  const outlives = (id) => { try { return typeof deps.goesOn === 'function' && deps.goesOn(id) === true; } catch (_) { return false; } };
  const hosted = () => { try { return typeof deps.hosted === 'function' && deps.hosted() === true; } catch (_) { return false; } };
  const looking = (id) => { try { return deps.isLooking ? deps.isLooking(id) === true : false; } catch (_) { return false; } };
  const wasUnseen = (id) => { try { return typeof deps.unseen === 'function' && deps.unseen(id) === true; } catch (_) { return false; } };

  function snapshot(e) {
    const out = {
      sessionId: e.id,
      title: e.title || 'New conversation',
      named: !!e.title,
      cwd: e.cwd,
      /* A turn over with background work still running: a command moved to the background, a subagent, or a command
         that left OpenCode (setDetached). */
      activity: e.state === 'stopped' && (e.background.size || e.detached) ? 'background' : e.state,
      unseen: e.unseen,
      lastActiveAt: e.lastActiveAt,
      running: true,
      lastUserAt: e.lastUserAt,
      lastReplyAt: e.lastReplyAt,
      ...(e.quietAt > 0 ? { quietAt: e.quietAt } : {}),
      /* When a page of it last came to the front of a focused window (viewed()), or a reply landed while the user looked
         at one, which the session list counts as seen. */
      ...(e.viewedAt > 0 ? { viewedAt: e.viewedAt } : {}),
      background: [...e.background.values()].map((b) => ({ ...b })),
      detached: e.detached,
    };
    /* Kept for the agent map, which shows them until they are gone: the claude --bg sessions and subagents that ended
       (newest last; keepsEveryEnd()), and the prompts the conversation scheduled. Left out when there are none, as they
       neither run nor keep the conversation's dot green. */
    if (e.ended.size) out.ended = [...e.ended.values()].map((b) => ({ ...b }));
    if (e.scheduled.length) out.scheduled = e.scheduled.map((x) => ({ ...x }));
    /* The things its engine's latest pending event says it waits for once its turn is over. */
    if (e.waits) out.waits = e.waits;
    /* `afterTurn`: the turn is over and the conversation waits for the answer to a question its reply left, which needs
       no turn running and no process kept for it. */
    if (e.state === 'waiting') {
      out.waitingFor = e.waitingKind === 'question' ? (e.afterTurn ? { kind: 'question', afterTurn: true } : { kind: 'question' })
        : e.waitingKind !== 'permission' && WAIT_KINDS.includes(e.waitingKind) ? { kind: e.waitingKind } : e.waitingTool ? { kind: 'permission', tool: e.waitingTool } : { kind: 'permission' };
    }
    /* What the call to approve is about, for the notices and the status bar's hover (src/wait-reason.js). */
    if (out.waitingFor && out.waitingFor.kind === 'permission') {
      const last = [...e.asking.keys()].pop();
      const input = last !== undefined ? e.inputs.get(last) : e.asking.size ? '' : e.infoInput;
      if (input) out.waitingFor.input = input;
    }
    if (e.lastTurnByUser === false) out.lastTurnByUser = false;
    if (e.lastTurnBySupervisor === true) out.lastTurnBySupervisor = true;
    /* The model the next message goes to, as <provider>/<model>: the one picked in the chat tab, or else the session's
       own (src/host/model-choice.js modelName). Account & usage shows it before the conversation has any record. */
    const model = modelOf(e.conversation);
    if (model) out.model = model;
    return out;
  }

  /* Whether `e`'s requests outlive the turn they came in (a Claude Code subagent run in the background asks while the
     turns of its conversation begin and end): they last until their own settled event. */
  const outliveTurns = (e) => { try { return requestsOutliveTurns(e.conversation && e.conversation.engine); } catch (_) { return false; } };

  /* After request `ended` ended: the one still open, last asked, else the turn at work; with no turn running, as after a
     Claude Code subagent's request answered once its turn was over, or a sub-agent's (`sub`, a Codex sub-agent's asked
     once the turn that started it was over), the conversation has stopped. */
  function stillAsking(e, ended) {
    const last = [...e.asking.values()].pop();
    const own = outliveTurns(e) || !!(ended && ended.sub);
    if (last) { e.waitingTool = last.tool; e.waitingKind = last.kind; } else if (e.state === 'waiting') { e.state = own && !e.turnRuns ? 'stopped' : 'working'; e.waitingTool = ''; e.waitingKind = ''; }
  }

  /* A request a sub-agent sent (the engine names it, `ev.subagent`): marked `sub` among those open, and `outlives` when
     it outlives the turn it came in (journal.js requestOutlivesTurn), as a Codex sub-agent's does. */
  const subAsked = (e, ev) => {
    if (!(ev.subagent && typeof ev.subagent.childId === 'string' && ev.subagent.childId)) return {};
    let engine = '';
    try { engine = String((e.conversation && e.conversation.engine) || ''); } catch (_) { engine = ''; }
    return requestOutlivesTurn(engine, ev) ? { sub: true, outlives: true } : { sub: true };
  };
  /* Whether open request `a` (an entry of `e.asking`) outlives the turn: any of an engine whose requests outlive their
     turn, and one marked `outlives`. */
  const askOutlives = (e, a) => outliveTurns(e) || !!(a && a.outlives);

  /* The wait for the answer to a question a reply left ends when a message comes or a turn starts; a turn that ends
     with the question still open says so again (turnEnd.waitingFor). */
  function endWaitAfterTurn(e) {
    if (!e.afterTurn) return;
    e.afterTurn = false;
    if (e.state === 'waiting' && !e.asking.size) { e.state = 'stopped'; e.waitingTool = ''; e.waitingKind = ''; }
  }

  /* What each open permission request is about, by request id. A turn's end ends the requests that do not outlive it
     (askOutlives). */
  function noteInput(e, ev) {
    if (ev.type === 'permission') e.inputs.set(ev.requestId, inputOfRequest(ev, e.conversation));
    else if (ev.type === 'permissionSettled') e.inputs.delete(ev.requestId);
    else if (ev.type === 'turnEnd') for (const k of [...e.inputs.keys()]) { if (!askOutlives(e, e.asking.get(k))) e.inputs.delete(k); }
    if (ev.type === 'permission' || ev.type === 'turnStart' || ev.type === 'turnEnd') e.infoInput = '';
  }

  function onEvent(e, ev) {
    if (!ev || typeof ev !== 'object') return;
    noteInput(e, ev);
    const at = num(ev.at) || now();
    switch (ev.type) {
      case 'turnStart':
        endWaitAfterTurn(e);
        /* A request that outlived the turn before still waits for the user while this one runs. */
        e.state = [...e.asking.values()].some((a) => askOutlives(e, a)) ? 'waiting' : 'working'; e.lastActiveAt = at; e.turnRuns = true;
        e.quiet.event(ev);
        e.owner.event(ev);
        break;
      case 'userMessage': {
        if (ev.synthetic === true) { e.owner.event(ev); return; }
        /* A message held behind the running turn counts once a turn takes it up. */
        if (ev.held === true) return;
        endWaitAfterTurn(e);
        /* Whose message it is (turn-owner.js); a message that comes before its turn starts, as Codex sends it, belongs
           to the turn that starts next. */
        const owner = e.owner.event(ev, { stopped: e.state === 'stopped' });
        /* Claude Code's word to the model that a background task ended: the turn it starts stays the user's. */
        if (owner === 'task') { e.lastActiveAt = at; break; }
        const peer = senderOf(ev.text);
        const notice = owner === 'other' && !peer;
        if (owner === 'user') e.lastUserAt = at;
        e.lastActiveAt = at;
        if (!e.title && !notice && typeof ev.text === 'string') {
          /* The title skips the first line of a supervisor's message, which names the supervisor, and of a message
             from another conversation; a notice gives none. */
          const from = supervisorOf(ev.text);
          const words = (from ? from.body : peer ? peer.body : ev.text).trim();
          if (words) e.title = standsIn(e, words);
        }
        break;
      }
      /* A request that carries a plan (Claude Code's ExitPlanMode) waits for the plan's review; one that asks the user to
         open a page (an MCP server's url request, `request.url`) waits for a choice. */
      case 'permission': {
        const r = ev.request || {};
        const kind = typeof r.plan === 'string' ? 'plan' : typeof r.url === 'string' && r.url ? 'choice' : 'permission';
        const tool = kind === 'choice' ? '' : r.tool || '';
        e.asking.set(ev.requestId, { tool, kind, ...subAsked(e, ev) });
        e.state = 'waiting'; e.waitingTool = tool; e.waitingKind = kind; break;
      }
      /* A question waits for the user until it is settled, one the agent answers by itself when nobody does (`blocking`
         false) too, as Codex's panel lists a thread with any such request open as waiting, but not one read back from a
         stopped program's transcript (`earlier`), which no program waits on; one that asks to approve a tool's call
         (`approval`) waits as a permission request for that tool, named only when the agent names it. */
      case 'question': {
        if (ev.settled || ev.earlier === true) break;
        const approval = ev.approval && typeof ev.approval === 'object';
        const tool = approval ? String(ev.approval.tool || '') : 'question';
        e.asking.set(ev.requestId, { tool, kind: approval ? 'permission' : 'question', ...subAsked(e, ev) });
        e.state = 'waiting'; e.waitingTool = tool; e.waitingKind = approval ? 'permission' : 'question'; break;
      }
      /* A box the agent's interface shows and waits on (Claude Code's auto mode Continue / Stop, Session paused, an MCP
         server's form) waits for the user's choice until it is settled. */
      case 'dialog':
        if (!ev.requestId) break;
        e.asking.set(ev.requestId, { tool: '', kind: 'choice' });
        e.state = 'waiting'; e.waitingTool = ''; e.waitingKind = 'choice'; break;
      /* The user answered a question card: the turn is the user's too. */
      case 'questionSettled': {
        if (ev.action === 'accept' && e.asking.has(ev.requestId)) e.owner.answered();
        const ended = e.asking.get(ev.requestId);
        e.asking.delete(ev.requestId);
        stillAsking(e, ended);
        break;
      }
      case 'permissionSettled':
      case 'dialogSettled': {
        const ended = e.asking.get(ev.requestId);
        e.asking.delete(ev.requestId);
        stillAsking(e, ended);
        break;
      }
      case 'turnEnd':
        /* The requests still open that outlive their turn keep the conversation waiting for the user. */
        for (const [k, a] of [...e.asking]) if (!askOutlives(e, a)) e.asking.delete(k);
        e.waitingTool = ''; e.waitingKind = '';
        e.state = 'stopped'; e.lastActiveAt = at; e.afterTurn = false; e.turnRuns = false;
        if (e.asking.size) { e.state = 'waiting'; stillAsking(e); }
        e.owner.event(ev);
        /* A question the reply left and nobody has answered: the conversation waits for it with no turn running. */
        if (ev.waitingFor === 'question') { e.state = 'waiting'; e.waitingKind = 'question'; e.waitingTool = 'question'; e.afterTurn = true; }
        e.lastTurnByUser = e.owner.byUser();
        e.lastTurnBySupervisor = e.owner.bySupervisor();
        /* When this window learned that the quiet turn ended, which is no earlier than any time the engine gives its reply. */
        if (ev.reason !== 'aborted' && e.quiet.quiet()) e.quietAt = Math.max(at, now());
        else if (ev.reason !== 'aborted') {
          e.lastReplyAt = at; e.unseen = !looking(e.id); e.quietAt = 0;
          /* A reply that lands while the user looks at its page is viewed as it lands, no earlier than any time the
             engine records for it, so that the session list counts it seen however late it reads the row, as the tab
             counts it read, also when another conversation comes to the front right after. */
          if (!e.unseen) e.viewedAt = Math.max(+e.viewedAt || 0, at, now());
        }
        break;
      case 'title':
        if (typeof ev.title === 'string' && ev.title.trim()) e.title = ev.title.trim(); break;
      case 'background': {
        const key = `command:${ev.id}`;
        const kind = OWN_KINDS.has(ev.kind) ? ev.kind : 'command';
        const was = e.background.get(key) || e.ended.get(key);
        /* When it started: the process's own start where the engine gives it, else when it was first heard of. */
        const b = { kind, id: String(ev.id || ''), title: String(ev.title || ''), pid: num(ev.pid), since: num(ev.startedAt) || (was ? was.since : at), ...detailsOf(kind, ev) };
        /* A command keeps the file of its output once named. */
        if (kind === 'command' && !b.output && was && was.output) b.output = was.output;
        if (ev.status === 'running') { e.ended.delete(key); e.background.set(key, b); break; }
        const had = e.background.delete(key);
        /* A claude --bg session that ended stays in the map with how it ended. */
        if (kind === 'session') { keepEnded(e, key, { ...b, state: b.state || 'done', endedAt: num(ev.endedAt) || at }); break; }
        if (!had) return;
        break;
      }
      case 'subagent': {
        const key = `subagent:${ev.childId}`;
        /* A message the conversation sent a sub-agent (Codex's `sent`) leaves the sub-agent as it was. */
        if (ev.sent === true) return;
        if (ev.status === 'running') {
          /* A step of its own (`event`) does not start a subagent that has ended again: Claude Code sends the last steps
             of a subagent it stopped after its end. */
          if (ev.event && e.over.has(key)) return;
          e.over.delete(key);
          /* A later event of a subagent already running may come without a title (Codex's wait and sendInput), which
             keeps the one it had. */
          const was = e.background.get(key);
          const title = String(ev.title || '') || (was ? was.title : '');
          /* One that ended and is started again (Claude Code's, once its own command ends) runs again. */
          const prior = e.ended.get(key);
          const back = e.ended.delete(key);
          /* Its tokens so far, where the engine counts them, the file of its own transcript, where it names one, and the
             model it runs on. When it started: its call's own time where the engine gives it (`startedAt`), as a replay
             gives a subagent only its latest event. */
          const tokens = num(ev.tokens) || (was ? num(was.tokens) : 0);
          const transcript = text(ev.transcript, 1000) || (was ? text(was.transcript, 1000) : '');
          const model = text(ev.model, 200) || (was ? text(was.model, 200) : '');
          const since = num(ev.startedAt) || (was ? was.since : at);
          /* Whether it handed back its report and waits on a command of its own (Claude Code's `parked`). */
          const parked = ev.parked === true;
          const backgrounded = placeOf(ev, was || prior);
          /* An event without `progress` keeps the one an earlier event gave. */
          const progress = progressOf(ev.progress) || (was ? was.progress || null : null);
          if (was && was.title === title && !back && num(was.tokens) === tokens && text(was.transcript, 1000) === transcript
            && text(was.model, 200) === model && was.since === since && (was.parked === true) === parked && was.backgrounded === backgrounded
            && JSON.stringify(was.progress || null) === JSON.stringify(progress)) return;
          e.background.set(key, { kind: 'subagent', id: String(ev.childId || ''), title, pid: 0, since, ...(tokens ? { tokens } : {}),
            ...(transcript ? { transcript } : {}), ...(model ? { model } : {}), ...(parked ? { parked: true } : {}), ...placed(backgrounded),
            ...(progress ? { progress } : {}) });
        } else {
          e.over.delete(key);
          e.over.add(key);
          if (e.over.size > MAX_OVER) e.over.delete(e.over.values().next().value);
          const was = e.background.get(key);
          const had = e.background.delete(key);
          /* A background subagent that handed back its report (Claude Code's) stays in the map, where its card shows
             the report. */
          const report = text(ev.summary, MAX_TEXT).trim();
          /* Its tokens: the end's own count, else the last one it ran with; its transcript as it was named; its model. */
          const counted = num(ev.tokens) || (was ? num(was.tokens) : 0);
          const transcript = text(ev.transcript, 1000) || (was ? text(was.transcript, 1000) : '');
          const model = text(ev.model, 200) || (was ? text(was.model, 200) : '');
          if (report) {
            /* A report that comes once the subagent has ended (one Claude Code's subagent handed back as a message)
               keeps when it started and ended, its tokens, transcript and model as its end had them. */
            const prior = had ? null : e.ended.get(key);
            const tokens = counted || (prior ? num(prior.tokens) : 0);
            const file = transcript || (prior ? text(prior.transcript, 1000) : '');
            const named = model || (prior ? text(prior.model, 200) : '');
            const b = { kind: 'subagent', id: String(ev.childId || ''), title: String(ev.title || '') || (was ? was.title : prior ? prior.title : ''), pid: 0,
              since: num(ev.startedAt) || (was ? was.since : prior ? prior.since : at), status: ['done', 'failed', 'stopped'].includes(ev.status) ? ev.status : 'done', summary: report,
              endedAt: prior ? prior.endedAt : at, ...(tokens ? { tokens } : {}), ...(file ? { transcript: file } : {}), ...(named ? { model: named } : {}),
              ...placed(placeOf(ev, was || prior)) };
            if (prior && JSON.stringify(prior) === JSON.stringify(b)) return;
            keepEnded(e, key, b);
            break;
          }
          /* A Claude Code conversation keeps every subagent that ended, one it waited for and one with no report too, as
             Claude Code's panel goes on listing it on the agent map ("Finished · 45s · 13.7k tokens") and keeps the
             map's pill once nothing runs. An end heard again keeps when it first ended and the report an earlier end
             gave. */
          if (keepsEveryEnd(e)) {
            const prior = e.ended.get(key);
            const tokens = counted || (prior ? num(prior.tokens) : 0);
            const file = transcript || (prior ? text(prior.transcript, 1000) : '');
            const named = model || (prior ? text(prior.model, 200) : '');
            const b = { kind: 'subagent', id: String(ev.childId || ''), title: String(ev.title || '') || (was ? was.title : prior ? prior.title : ''), pid: 0,
              since: num(ev.startedAt) || (was ? was.since : prior ? prior.since : at), status: ['done', 'failed', 'stopped'].includes(ev.status) ? ev.status : 'done',
              ...(prior && prior.summary ? { summary: prior.summary } : {}), endedAt: !had && prior ? prior.endedAt : at,
              ...(tokens ? { tokens } : {}), ...(file ? { transcript: file } : {}), ...(named ? { model: named } : {}), ...placed(placeOf(ev, was || prior)) };
            if (prior && JSON.stringify(prior) === JSON.stringify(b)) return;
            keepEnded(e, key, b);
            break;
          }
          if (!had) return;
        }
        break;
      }
      /* A model picked in the chat tab changes the snapshot's model, not when the conversation was last active. */
      case 'ui.model':
        break;
      /* The prompts the conversation scheduled, which the agent map lists (Claude Code's CronCreate prompts: each with
         its id and its prompt); a pending event lists all it waits for, each time that changes. */
      case 'pending': {
        /* How many things of any kind it waits for, which src/host/unwatched.js counts as watching for it: not a prompt a
           Claude Code conversation's session scheduled that waits for its next program (durable false, armed false),
           which nothing delivers until a program runs the conversation again. */
        e.waits = Array.isArray(ev.items) ? ev.items.filter((x) => !(x && x.durable === false && x.armed === false)).length : 0;
        const list = scheduledOf(ev.items);
        if (JSON.stringify(list) === JSON.stringify(e.scheduled)) return;
        e.scheduled = list;
        break;
      }
      case 'options':
      case 'commands':
      case 'modelsChanged':
        return;
      default:
        /* What the conversation says, or anything while a turn runs or waits, makes it active. Opening an old one brings
           events of its record that are not (Claude Code's promptCache and sessionChanges, a usage of zeros once the
           model's window is known), so that its row keeps the time of its last message. A row the engine takes back
           (`withdrawn`, such as Codex's suggestion of Approve for me once it is answered in another conversation's
           page) does not make it active either. */
        if (e.state === 'working' || e.state === 'waiting' || (ACTIVITY_EVENTS.has(ev.type) && ev.withdrawn !== true)) e.lastActiveAt = at;
        /* The turn's reply after its last tool call, for the quiet check at its end: a supervisor that reads a
           conversation and then answers with a dash has nothing for the user to read either. */
        e.quiet.event(ev);
        return;
    }
    fire(e.id);
  }

  /* Lets go of what an opening of `id` that was given up (abandon()) made, once it is over: its conversation, unless
     the conversation open here now is the same one (a backend hands a later opening the conversation it already has
     open, sameConversation()), and the lock, unless a later opening has the conversation or is opening it. Openings
     begun after it are waited for first, for the conversation they end with. */
  async function dropGivenUp(id, conversation, opened) {
    for (let s = opening.get(id); s; s = opening.get(id)) {
      await Promise.race([s.run, s.givenUp]).catch(() => null);
      if (opening.get(id) === s) break;
    }
    const current = entries.get(id);
    let kept = false;
    try { kept = !!current && !!conversation && (current.conversation === conversation || (typeof deps.sameConversation === 'function' && deps.sameConversation(current.conversation, conversation) === true)); } catch (_) { kept = false; }
    if (conversation && !kept) { try { if (typeof conversation.dispose === 'function') conversation.dispose(); } catch (_) { /* gone */ } }
    if (locks && !entries.has(id) && !opening.has(id)) locks.release(id);
    log(opened ? `an opening of ${id} that was given up opened it after all; closed it again` : `an opening of ${id} that was given up has ended`);
  }

  async function start(id, run = { givenUp: false }) {
    if (locks) {
      const lock = locks.acquire(id);
      if (!lock.ok) return { ok: false, pid: lock.pid || 0, error: lock.error || '' };
    }
    let conversation = null;
    let unsub = null;
    /* An opening given up meanwhile goes no further: what it made is let go of (dropGivenUp()). */
    const givenUp = (opened) => {
      try { if (unsub) unsub(); } catch (_) { /* gone */ }
      dropGivenUp(id, conversation, opened).catch((e) => log(`letting go of an opening of ${id} that was given up: ${(e && e.message) || e}`));
      return { ok: false, pid: 0, givenUp: true, error: 'the opening was given up' };
    };
    try {
      conversation = await deps.makeConversation({ id });
      if (run.givenUp) return givenUp(true);
      /* Its events from here on: those that come while its info is read are taken once its entry is made, in their
         order, after what conversation.saved holds. */
      const early = [];
      let entry = null;
      unsub = subscribe(conversation, (ev) => { if (entry) onEvent(entry, ev); else early.push(ev); });
      const info = deps.info ? await deps.info(id, conversation) : conversation;
      if (run.givenUp) return givenUp(true);
      if (!info) throw new Error('there is no such conversation');
      const e = {
        id, conversation, cwd: String(info.cwd || ''), panels: new Set(), asking: new Map(), background: new Map(), ended: new Map(), over: new Set(), scheduled: [], waits: 0, detached: 0,
        state: stateOfInfo(info), waitingTool: toolOfInfo(info), waitingKind: kindOfInfo(info), unseen: wasUnseen(id),
        title: typeof info.title === 'string' ? info.title : '',
        lastUserAt: num(info.lastUserAt), lastReplyAt: num(info.lastReplyAt),
        lastActiveAt: num(info.lastActiveAt) || num(info.createdAt) || now(),
        lastTurnByUser: true, lastTurnBySupervisor: false, owner: createTurnOwner(), quiet: createQuietTurn(), quietAt: 0,
        afterTurn: false,
        /* The receipts (src/delivery-receipt.js) of the messages sent to it that it is not known yet to have taken. */
        receipts: new Set(),
        unsub: () => {},
      };
      e.inputs = new Map();
      e.infoInput = e.state === 'waiting' ? inputOfInfo(info) : '';
      /* Opened while it waits for the answer to a question its reply left (turnRunning false). */
      if (e.state === 'waiting' && (info.turnRunning === false || conversation.turnRunning === false)) e.afterTurn = true;
      /* Whether a turn runs, from turnStart to turnEnd; one opened working or waiting is taken to run one. */
      e.turnRuns = (e.state === 'working' || e.state === 'waiting') && !e.afterTurn;
      /* A conversation opened again, as after a reload while the conversation host kept it: no later event repeats the
         work it left running, nor the claude --bg sessions and the subagents that ended and are kept. The host's own
         account of them (workLeft()) is taken where there is one. Without it, a Claude Code conversation's comes from
         the events it gave so far (conversation.saved); another's from what its engine sent while its history was read
         (conversation.sinceHistory), as Codex sends the background terminals of a conversation it opens again. */
      {
        let kept = null;
        try { kept = typeof conversation.workLeft === 'function' ? conversation.workLeft() : null; } catch (_) { kept = null; }
        const saved = conversation.saved && Array.isArray(conversation.saved.events) ? conversation.saved.events : [];
        const since = Array.isArray(conversation.sinceHistory) ? conversation.sinceHistory : [];
        const seed = Array.isArray(kept) ? kept : conversation.engine === 'claude' ? saved : since;
        for (const ev of seed) if (ev && (ev.type === 'background' || ev.type === 'subagent' || ev.type === 'pending')) onEvent(e, ev);
      }
      e.unsub = unsub;
      entries.set(id, e);
      fire(id);
      entry = e;
      for (const ev of early.splice(0)) onEvent(e, ev);
      return { ok: true, entry: e };
    } catch (err) {
      if (run.givenUp) { log(`opening ${id}, which was given up, failed: ${(err && err.message) || err}`); return givenUp(false); }
      try { if (unsub) unsub(); } catch (_) { /* gone */ }
      try { if (conversation && typeof conversation.dispose === 'function') conversation.dispose(); } catch (_) { /* gone */ }
      if (locks) locks.release(id);
      log(`opening ${id} failed: ${(err && err.stack) || err}`);
      /* Its tab says why (chat-editor.js fail()): for a request no background process took, as the background
         process's notices say it, without the paths of the connection's error. */
      return { ok: false, pid: 0, error: unreachedNotice(err) || String((err && err.message) || err), ...failureOf(err) };
    }
  }

  /* { ok: true, entry } | { ok: false, pid } (another window has it) | { ok: false, error, code?, where?, retryable?,
     engine?, notInstalled? }, the last five as the engine's error had them (failureOf). */
  function open(id) {
    if (!validId(id)) return Promise.resolve({ ok: false, pid: 0, error: `not a conversation id: ${String(id).slice(0, 80)}` });
    if (entries.has(id)) return Promise.resolve({ ok: true, entry: entries.get(id) });
    return follow(id, opening.get(id) || begin(id));
  }

  /* An opening of `id`: `run` the start() under way, `givenUp` resolved once abandon() gives it up. Concurrent open()s
     of one conversation share it. */
  function begin(id) {
    const state = { givenUp: false };
    let giveUp = null;
    const slot = { state, run: null, givenUp: new Promise((r) => { giveUp = r; }), giveUp: () => { state.givenUp = true; giveUp(); } };
    slot.run = start(id, state).finally(() => { if (opening.get(id) === slot) opening.delete(id); });
    opening.set(id, slot);
    return slot;
  }

  /* What open() resolves with for an opening: its own result, or, once it was given up, the result of the opening
     that took its place. */
  function follow(id, slot) {
    return Promise.race([slot.run, slot.givenUp]).then((r) => {
      if (!slot.state.givenUp) return r;
      if (entries.has(id)) return { ok: true, entry: entries.get(id) };
      const next = opening.get(id);
      return next && next !== slot ? follow(id, next) : open(id);
    });
  }

  /* Gives up the opening of `id` under way, as one that hangs (its host does not answer): another begins at once,
     which every open() waiting for the one given up waits for in its place. The one given up goes on where it waits;
     if it opens the conversation after all, what it opened is closed again and never shows here (dropGivenUp()), and
     if it fails, nothing comes of that. Only a tab's Try again and the tab's automatic retries do this, never an
     ordinary open(). False when no opening of `id` is under way. */
  function abandon(id) {
    const slot = opening.get(id);
    if (!slot || entries.has(id)) return false;
    opening.delete(id);
    log(`giving up the opening of ${id} under way and opening it again`);
    slot.giveUp();
    begin(id);
    return true;
  }

  /* Lets go of a conversation here. The backend keeps it; a turn still running is stopped only with `abort`. A message
     sent to it that it is not known to have taken is told why (`why`): what becomes of it then is for the end of its
     send() to say, or, for one that goes on where it runs (deps.goesOn), unknown here. */
  function close(id, { abort = false, keepInterrupted = false, why = '', goesOn } = {}) {
    const e = entries.get(id);
    if (!e) return;
    entries.delete(id);
    if (e.letGoTimer) { clearTimeout(e.letGoTimer); e.letGoTimer = null; }
    if (e.receipts.size) {
      const elsewhere = !abort && (typeof goesOn === 'boolean' ? goesOn : outlives(id));
      for (const r of [...e.receipts]) r.cancel(why || 'the conversation was closed in this window before it started on the message', { unsure: elsewhere });
    }
    e.unsub();
    if (abort && e.state !== 'stopped' && !e.afterTurn) {
      if (keepInterrupted && typeof deps.keepInterrupted === 'function') { try { deps.keepInterrupted(id); } catch (_) { /* best effort */ } }
      try { if (typeof e.conversation.abort === 'function') e.conversation.abort(); } catch (_) { /* already stopped */ }
    }
    try { if (typeof e.conversation.dispose === 'function') e.conversation.dispose(); } catch (_) { /* already disposed */ }
    if (locks) locks.release(id);
    fire(id);
  }

  function update(infos) {
    for (const info of Array.isArray(infos) ? infos : []) {
      const e = info && entries.get(info.id);
      if (!e) continue;
      let moved = false;
      if (typeof info.title === 'string' && info.title.trim() && info.title !== e.title) { e.title = info.title; moved = true; }
      for (const k of ['lastUserAt', 'lastReplyAt', 'lastActiveAt']) {
        const v = num(info[k]);
        if (k === 'lastReplyAt' && v <= e.quietAt) continue;
        if (v > e[k]) { e[k] = v; moved = true; }
      }
      if (moved) fire(e.id);
    }
  }

  /* Lets go here of a conversation opened with no page that no page has taken up since: one that goes on without a
     page (deps.goesOn) keeps running where it runs, and one that does not is stopped, as when its last page closes. */
  function letGo(id) {
    const e = entries.get(id);
    if (!e || !e.unshown || e.panels.size) return false;
    const goesOn = outlives(id);
    close(id, { abort: !goesOn, goesOn, why: 'this window let go of the conversation before it started on the message' });
    log(`let go of ${id}, opened here with no page`);
    return true;
  }
  const letGoLater = (e, ms) => {
    if (e.letGoTimer) clearTimeout(e.letGoTimer);
    e.letGoTimer = setTimeout(() => { e.letGoTimer = null; if (entries.get(e.id) === e) letGo(e.id); }, ms);
    if (e.letGoTimer && typeof e.letGoTimer.unref === 'function') e.letGoTimer.unref();
  };

  return {
    open,
    abandon,
    /* Opens `id` here with no page of it, for a message the window hands it, as open() does; the entry counts as
       unshown until a page attaches. One that goes on without a page (deps.goesOn) is let go of here again once it has
       taken the messages sent to it (send()), or after unshownMs: where it runs, it goes on. */
    async openUnshown(id) {
      const r = await open(id);
      const e = r.ok ? r.entry : null;
      if (e && entries.get(id) === e && !e.panels.size) {
        e.unshown = true;
        if (outlives(id)) letGoLater(e, unshownMs);
      }
      return r;
    },
    /* Whether `id` is open here with no page since it was opened that way: a page that takes it up draws it from its
       history read again, which has what it did meanwhile. */
    unshown: (id) => { const e = entries.get(id); return !!(e && e.unshown); },
    letGo,
    close,
    update,
    get: (id) => entries.get(id) || null,
    has: (id) => entries.has(id),
    ids: () => [...entries.keys()],
    list: () => [...entries.values()].map(snapshot),
    snapshot: (id) => (entries.has(id) ? snapshot(entries.get(id)) : null),
    attach(id, panel) {
      const e = entries.get(id);
      if (!e) return;
      e.panels.add(panel);
      e.unshown = false;
      if (e.letGoTimer) { clearTimeout(e.letGoTimer); e.letGoTimer = null; }
    },
    /* The last panel to go closes the conversation here. A tab is only a view of a conversation that goes on without
       it (deps.goesOn), so its running turn goes on too; otherwise closing the conversation here would end it, and the
       turn is stopped. */
    detach(id, panel) {
      const e = entries.get(id);
      if (!e) return;
      e.panels.delete(panel);
      if (e.panels.size) return;
      let goesOn = false;
      try { goesOn = typeof deps.goesOn === 'function' && deps.goesOn(id) === true; } catch (_) { goesOn = false; }
      close(id, { abort: !goesOn && abortsOnClose(e.conversation, { hosted: hosted() }), goesOn, why: 'its tab was closed before it started on the message' });
    },
    panelOf(id) { const e = entries.get(id); return e && e.panels.size ? [...e.panels][e.panels.size - 1] : null; },
    seen(id) { const e = entries.get(id); if (e && e.unseen) { e.unseen = false; fire(id); } },
    /* A page of it came to the front of a focused window: the user has it in front of them now. */
    viewed(id) { const e = entries.get(id); if (e) { e.viewedAt = Date.now(); fire(id); } },
    setDetached(id, count) {
      const e = entries.get(id);
      const n = Math.max(0, Math.floor(Number(count) || 0));
      if (!e || e.detached === n) return;
      e.detached = n;
      fire(id);
    },
    /* A turn in progress queues the text. `extra` is { images, files } as conversation.send takes it. Returns a Promise
       of whether the conversation took it, as src/delivery-receipt.js tells it ({ taken, how } or { taken: false,
       reason }), for one who hands on a message to say so. */
    send(id, text, extra, how) {
      const e = entries.get(id);
      if (!e) throw new Error('the conversation is not open in this window');
      const conv = e.conversation;
      /* `how` ({ op }) for a conversation that keeps its sends (conversation host): a message sent again under its id. */
      const kept = how && conv.keepsSends === true;
      const got = receive(conv, () => (kept ? conv.send(text, extra || {}, how) : extra && Object.keys(extra).length ? conv.send(text, extra) : conv.send(text)),
        { engine: String(conv.engine || ''), text, log: (l) => log(`send to ${id}: ${l}`) });
      e.receipts.add(got);
      got.done.then((r) => {
        e.receipts.delete(got);
        if (r && r.taken === false) log(`${id} did not take a message${r.unsure ? ', as far as this window knows' : ''}: ${r.reason}`);
        /* One opened here with no page goes on where it runs once that has the messages sent to it. */
        if (entries.get(id) === e && e.unshown && !e.receipts.size && outlives(id)) letGoLater(e, 0);
      });
      return got.result;
    },
    /* For the window's shutdown: closes every conversation, aborting running turns when `abort` is set. `abort` is
       true, false, or a function of the conversation's id that answers for that conversation. A running turn whose
       message had not reached OpenCode is not recorded as interrupted: that message is kept with the others. */
    disposeAll({ abort: abortWhen = false } = {}) {
      for (const id of [...entries.keys()]) {
        const e = entries.get(id);
        let abort = abortWhen === true;
        if (typeof abortWhen === 'function') { try { abort = abortWhen(id) === true; } catch (_) { abort = true; } }
        let kept = [];
        if (typeof deps.keepUnsent === 'function' && typeof e.conversation.unsent === 'function') {
          try {
            const left = e.conversation.unsent();
            if (Array.isArray(left) && left.length) { deps.keepUnsent(id, left); kept = left; }
          } catch (err) { log(`keeping what ${id} had not sent failed: ${(err && err.message) || err}`); }
        }
        close(id, { abort, keepInterrupted: abort && !(kept[0] && kept[0].running), why: 'this VS Code window closed or reloaded before the conversation started on the message' });
      }
      if (locks) locks.releaseAll();
    },
    onDidChange: changed.event,
    dispose() { changed.dispose(); },
  };
}

/* Whether closing conversation `c` here, where nothing keeps it going, stops its turn first. Not while a Claude Code
   question waits for the user with no conversation host: Claude Code's panel stops the program then without answering
   for the user, and the question is offered again once the conversation is opened (src/engines/claude/conversation.js
   dispose). In the host (`hosted`), as for a temporary conversation there, letting go of it here leaves the program
   running and the question waiting, so the turn is stopped, which ends the wait. */
function abortsOnClose(c, { hosted = false } = {}) {
  return hosted || !(c && c.engine === 'claude' && c.status === 'waiting' && c.waitingKind === 'question');
}

module.exports = { createSessionManager, subscribe, historyFrom, validId, emitter, stateOfInfo, abortsOnClose, SESSION_ID, UNSHOWN_MS };
