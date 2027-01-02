// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The conversation host: one process per machine user that runs the engines of src/engines/, so that a conversation
 * goes on when the window that showed it reloads or closes. Each engine program runs in a runner (runner.js,
 * runners.js), which the engines start through ctx.spawn; one runner process holds several programs, each with a
 * folder and a connection of its own. Windows connect on the fixed entry (dirs.js,
 * wire.js) and see the backend of src/engines/index.js through src/agent-host/remote.js.
 *
 * One host runs at a time: it holds run/<host>/host.lock, a folder made with mkdir. A host that finds the lock taken
 * goes through the handshake with the entry; when that works it leaves, and when for LOCK_WAIT_MS it does not (and the
 * process named in the lock is gone, or LOCK_STALE_MS has passed) the lock is moved aside and taken. A host whose
 * process still runs may lose its lock so, when it did not answer for that long (its event loop stuck, the process
 * stopped): the conversations it has open stay its own, by their leases (leases.js), and the host that took the lock
 * neither opens them nor takes on their programs and journals (heldHosts, adoptLeft()); a window that asks for one hears
 * why (leaseHeld, with the process named). The host that lost the lock finds out within checkMs of answering again
 * (reviewLock()) and hands its conversations over one at a time to the host that holds it (retire()), which relays
 * them meanwhile as from a host of an earlier build. One that never answers again is ended only when a window's user
 * asks for it (endHeld); what it leaves is then taken on as from a host that crashed (takeOverLeft()), as also once it
 * exits on its own.
 *
 * Each conversation the host has open is a record: its Conversation object, its events numbered in a ring (ring.js)
 * after the history it had when it opened, the windows attached to it, and a lease (leases.js). Each event goes into
 * the record's journal (journal.js) before any window gets it. A window attaches with the last number it saw and gets
 * the events after it, then each new one as it comes; when those have left the ring it gets everything again, marked
 * full. The ring keeps the newest events in memory, up to ringBytes (ring.js MAX_BYTES), and reads the rest back from
 * the journal when everything is asked for.
 *
 * Programs outlive their host. A host that starts finds the runners an earlier one left (runners.js inventory()),
 * whether that host handed over or ended without doing so (a crash): those whose program its engine checkpointed are
 * offered to that engine's adopt() at the first configure, the others are stopped, and one another host that still runs
 * holds is left to it, as is the journal of each conversation that host has open (runners.js heldBy(), by the stamp
 * each journal's meta.json carries). A conversation an engine takes on gets its record back from its journal, under
 * the same epoch, so that a window catches up from the number it last saw. When the engine says a turn was running
 * (replaysTurn), the logged events of that turn are dropped, the engine sends them again, and the record goes on under
 * a new epoch, which its windows read whole. When it gives where the journal stood as it wrote the checkpoint it took
 * the program on from (resumesAt, a mark of markOf(), which an engine reads as ctx.journalMark()), the logged events
 * after that mark are dropped, the engine sends everything after its checkpoint again, and the record goes on under a
 * new epoch; a journal that ends at the mark, as one a host that handed over leaves, goes on as it is. A mark that does
 * not place (another epoch, outside the journal) leaves the journal as it is, or cut at replaysTurn when the engine
 * gives that too. Until this is over, the requests that may start a program wait.
 *
 * A host that hands over (handoff.js) or restarts leaves its programs running: each engine that can suspend() writes
 * its checkpoint and lets go of its runners, the journals stay, and the next host takes them on. The programs of an
 * engine that cannot suspend stop with the host; a host that hands over to a newer build notes the messages they had
 * taken that no turn answered in carried.json (carried.js).
 *
 * Handing over to a build, the host first reads what that build's host takes on (handoff.js takesOf(), from its copy's
 * manifest): an engine whose programs it does not adopt (Codex's, for a build of an earlier release) is not suspended
 * and counts as one that cannot suspend, so the hand-over waits until its conversations are idle (holdsHandover()).
 * Where that host reads no carried.json of this format, the hand-over also waits while such a conversation has a
 * message it took that no turn has answered, which nothing would carry. When no copy of that build tells, the host
 * hands over as to one that takes everything on.
 *
 * A window that asks for it (yield `each`) has the host hand its conversations over one at a time instead (retire()):
 * the host opens an entry of its own (dirs.js instanceDirs socket, named in retiring.json), lets go of the fixed
 * entry and of the lock, and tells its windows to go; they start or reach the host of the newer build, which connects
 * to that entry as its successor and relays each conversation the earlier host still has (relay.js). The earlier host
 * lets go of each conversation once its turn is over and nothing of it runs or waits (movesNow()): its program stops as
 * the idle close stops it, and the successor opens it again from the engine's records, its windows reading it whole.
 * A successor of the earlier host's own build, which asks it to stop nothing (stopEarlier()), as one that took its lock
 * as stale, gets each conversation that runs a turn or work in the background with its program as it runs instead
 * (leavesRunningNow(), leaveOut(), the engine's leaveOne()), and takes that program on before it opens the conversation
 * (takeMovedOn()). New conversations start in the successor. When what is left has work going on and no turn
 * (leavesNow()), the earlier host hands it over at once as above, the successor taking the programs and journals on once
 * it has gone; when nothing is left, it exits. The successor takes no hand-over request of its own while the earlier host
 * runs. Once that host has gone, its folder, and that of any other instance whose process is gone, is removed
 * (cleanupInstances()).
 *
 * The host keeps conversations open by default. It closes one only when its engine sends `pending` events
 * (reportsPending in contract.js), the conversation's latest `pending` list is empty (before its first one, when no
 * background command or subagent its events reported runs), and it has had no window attached for idleConversationMs
 * (30 minutes by default). Closing it disposes its object, and the engine stops the program that
 * runs only that conversation. A conversation that has had no message, sent or handed to it, is closed at once when the
 * last window attached to it leaves (leftUnspoken()): there is nothing in it to go on from, and a window that opens it
 * again has the engine open it, as after the idle close. The host uses the `pending` list alone to check for work:
 * Claude Code starts MCP servers on stdio at startup, and counting them would keep the conversation open forever
 * because their input closes only when Claude Code ends. With no runner and no window for idleHostMs the host exits,
 * unless one of its modules holds it (holdsHost(), below); stop() stops every running turn and the background commands
 * each conversation left, waits a few seconds for them to end, and then closes everything at once.
 *
 * Requests (params → result), after the handshake:
 *   configure { engines, env, folder? }   the engine contexts (context.js), the window's environment and its first
 *                                         folder; the first one loads the engines, and one whose environment differs
 *                                         from OpenCode's in what OpenCode reads from it starts OpenCode again
 *                                         (envForOpenCode). With no configure for noWindowWaitMs, the host may load
 *                                         the engines without a window (noWindowConfigure)
 *   listSessions { opts }                 SessionInfo[] with each row's engine; opts.folders, the window's folders. The
 *                                         listings of each set of engines (opts.engines) run one at a time, shared by a
 *                                         connection's asks with the same options, and wait a little while a message
 *                                         handed to a conversation lately has not reached its program (listings.js)
 *   createSession { cwd, opts }, open { id, cwd, folders? }
 *                                         a record: { key, id, engine, epoch, seq, snap }
 *   attach { key, since, epoch }          { epoch, seq, snap, full, events, pending, work }: with full, every event so
 *                                         far as plain events; otherwise [{ seq, ev }] after `since`. `work`: the latest
 *                                         event of each background command, subagent and the like still running, and
 *                                         the latest pending event
 *   detach { key }
 *   send { key, text, extra, op, again }  { end }: the turnEnd once the turn is over, or null with `taken` true when
 *                                         the conversation took the message and its turn gave no end. A second send
 *                                         with the same `op` gets the first one's answer instead of sending again; one
 *                                         with `again` (an earlier host said `taken`) that this host does not know is
 *                                         answered { end: null, taken: true } and not sent; one this host stopped
 *                                         before the conversation took it fails as `stopping`. A copy kept by a window
 *                                         that closed is also known by its words (keptCopy())
 *   abort, setModel, preferEffort, setOption, respondPermission, respondQuestion, checkBackground { key, ... }
 *   reload { key }                        { epoch, seq, events }: the conversation read again; other windows get reset
 *   history { key, before }               { events }: the turns before an earlierHistory event's place (contract.js)
 *   call { name, args }                   one of CALLS on the backend; sessionStore answers { store: [its calls] }
 *   store { name, args }                  one call of the backend's session store
 *   isChild { ids }                       { <id>: boolean }
 *   program { engine }                    the program path the engine finds, or ''
 *   ownerOf { id }                        the engine a conversation belongs to
 *   restart { opencode }                  OpenCode starts again with these options (context.js pack)
 *   conversations                         [{ key, id, engine, title, state, waitingFor, attached, keeps, resends? }]:
 *                                         `keeps` says that its engine leaves its program running for the next host;
 *                                         `resends`, with `keeps` false, that it would but for the messages held behind
 *                                         its turn, which go to the next host and are sent there (heldAtClose()). One
 *                                         made for a page that waits for its first message (standsBy) is not listed
 *   info { key }                          the conversation's info() rows for its information box, or null
 *   runInBackground { key, toolId }       moves a call running in the foreground to the background ('moved', 'notFound', ...)
 *   commandOutput { key, toolId }         what a call running in the foreground has printed so far, or null
 *   contextUsage { key, estimate }        the context window's use by category, or null
 *   sideQuestion { key, question, history }  what the conversation's sideQuestion() resolves to; one asked at a time for
 *                                         each conversation, which cancelSideQuestion { key } withdraws
 *   pauseSuggestions { key, paused }      the conversation's pauseSuggestions(paused)
 *   stopBackground { key, id }            { ok, said }: stops one item of what the conversation left running
 *   start { key }                         true once the conversation's program runs, where its engine's conversation
 *                                         has start() (the snap's `starts`), so that it says its mode, commands and
 *                                         model before the first message; false where it has none
 *   queued { key }                        the messages the conversation's program keeps queued, where its engine's
 *                                         conversation can take them back (the snap's `takesBack`), else those that
 *                                         wait in the conversation itself for its next turn (Codex's waiting()):
 *                                         [{ messageId, text, attachments, extra? }]
 *   takeBack, sendNow, sendOne { key, messageId }  true once the program took that queued message back (takeBack:
 *                                         or the conversation one waiting in it, takeBackWaiting()), or stopped what
 *                                         it did to start on the queued messages (sendNow) or on that one alone
 *                                         (sendOne, OpenCode's)
 *   accountInfo { engine, sessionId }     the engine's accountInfo(sessionId) (its part of Account & usage), or null
 *   stop { by? }                          { stopped }: closes every conversation, stops the runners and exits. `by`
 *                                         'user' for the user's own stop, whose messages held behind a turn go back to
 *                                         their pages as not sent (heldAtClose()); any other is an update's
 *   letGo { id }                          { outcome, state? }, from a window that runs its conversations itself
 *                                         (agentTower.chat.runInBackground off) and opens one this host has open
 *                                         (chat/src/host/host-let-go.js): 'released' when no window showed it and it
 *                                         did nothing, and is closed now; 'later' when it runs a turn, waits for an
 *                                         answer or runs work in the background (`state`, stateOf()), and is closed
 *                                         once that is over, stopping nothing it does, unless a window attaches to it
 *                                         first, the window answering its prompts meanwhile (peek); 'shown' when a
 *                                         window shows it;
 *                                         'notOpen'. Background work of it that ended keeps it LET_GO_SETTLE_MS longer
 *                                         (from the end of the turn that ran then, if one did), for the turn its program
 *                                         may begin for that end, which is let go of as any turn is; one asked about
 *                                         meanwhile is 'later' as one whose work goes on ('background'). A turn that ends
 *                                         with messages held behind it keeps it as long, for the turn that takes them
 *   peek { id }                           { key, events, state } of a conversation open here, its events as attach
 *                                         gives them whole, for the window that waits for it to be let go, which
 *                                         answers its prompts with `key` (respondPermission, respondQuestion); null
 *                                         otherwise
 *   endHeld { instanceId, pid }           { ended, pid, reason?, conversations? }: ends the host of another instance that
 *                                         holds conversations here and does not answer, once a window's user confirmed it
 *                                         (heldHosts), and takes on what it left
 *   yield { build, loadedAt, installed, version } or { now }
 *                                         { yielding }: hands the host over to a newer build once that cuts off
 *                                         nothing a conversation does (holdsHandover()), or at once with `now`
 *                                         (handoff.js); refused for a build that is not newer. The hello names
 *                                         'queuedHandover' too: such a host waits for the turn a message queued
 *                                         behind another starts (TURN_DUE_MS), which an older one does not, so that
 *                                         a window asks an older one only while no such turn can come (remote.js)
 *
 * Until the runners an earlier host left have stopped (runners.js cleanup), the requests that may start a program
 * wait, so that no conversation runs in two programs at once.
 *
 *   engineCall { engine, name, args }    one of the engine's remoteCalls (src/engines/contract.js), awaited; its
 *                                         restartNow is made in the earlier host too while that one waits
 *   openCodeFrom { opencode }            from the newer host that relays this one's conversations: the OpenCode
 *                                         options it took, which replace these when they differ; { taken }
 *   openCodeEnv { env }                  from that host: a window's environment, compared as a window's own
 *   convCall { key, name, args }         one of the conversation's remoteCalls, awaited; its snap is sent after
 *
 *   windowActions { names }               the window actions (window-actions.js) this window takes
 *   windowResult { id, result }           a window's answer to the windowAction `id`
 *   module { name, args }                 what a host module answers for `name` (module-api.js handle())
 *
 * Notifications: event { key, epoch, seq, ev, snap? }, snap { key, epoch, snap }, reset { key, epoch } (after a
 * reload, and to every window when a Claude Code conversation's history is drawn again, its historyReplaced event),
 * engineEvent { engine, name, args } when one of an engine's remoteEvents fires,
 * closed { key, epoch }, sessionsChanged { sessionId? }, meta (metaOf()), stopping { byUser, handoff },
 * accountChanged { engine } when that engine's onDidChangeAccountInfo fires, windowAction { id, name, args },
 * taken { key, op } to the window whose send this host took, before its answer; received { key, op } to the window
 * whose send reached the host, at once, whatever becomes of it (the hello's capabilities name 'received');
 * moduleEvent { name, params } to every window when a host module sends one (moduleApi() emit), which a window hears
 * through remote.js connectWindow onModuleEvent and any other link passes over.
 *
 * `snap` is what a window reads of a conversation without waiting: { title, status, waitingTool, waitingKind,
 * waitingInput, lastUserAt, lastReplyAt, cwd, engine, model, options, commands, attachments }, and startNotes and
 * openNotes where the conversation has them.
 *
 * deps.modules are the parts that run in the host beside the engines (the supervisors and the messages between
 * conversations, modules.js); each is called with moduleApi() and may return { dispose, holdsHost }. What moduleApi()
 * gives beyond the calls below is in module-api.js.
 *
 * holdsHost() says whether the module has work that must run with no window, as a scheduled task that runs while VS
 * Code is closed: while any module's says true, the host does not count as idle and does not exit. A module whose
 * answer may have changed says so: through onHoldsHost(fn) on what it returned, which the host hears from as it starts
 * the module, or by calling api.holdChanged(); either way the host asks the modules again in its next turn of the event
 * loop. The host also asks again every holdCheckMs while only a hold keeps it up, so that a hold that ends without a
 * word still lets the host go. A holdsHost() that throws counts as false, and its error is logged once until it
 * changes.
 */
const crypto = require('crypto');
const fs = require('fs');
const net = require('net');
const path = require('path');
const { lineReader, write, errorOut, settle, FRAME_MAX, BUFFER_MAX } = require('./wire');
const { EngineError } = require('../engines/contract');
const { createRing } = require('./ring');
const { snapJson } = require('./snap-json');
const { createJournal } = require('./journal');
const { heldBy } = require('./runners');
const { createLeases, holderRuns } = require('./leases');
const { createState } = require('./state');
const { privateDir, writeSecret, readJson, writeAtomic, proof, sameProof, processAlive, removeAside } = require('./files');
const { PROTOCOLS, instanceDirs } = require('./dirs');
const { handshake } = require('./client');
const { createHandoff, newer, readClaim, takesOf } = require('./handoff');
const carried = require('./carried');
const resumeNotice = require('./resume-notice');
const relays = require('./relay');
const engineRegistry = require('../engines/registry');
const { createModuleApi } = require('./module-api');
const { createWindowActions } = require('./window-actions');
const uninstalled = require('./uninstalled');
const { KINDS: WAIT_KINDS } = require('../wait-reason');
const { familyToLetGo } = require('./unshown');
const { closedTemporary } = require('./closed-temps');
const { historyFrom } = require('../../chat/src/host/history-from');
const { createTurnOwner } = require('../../chat/src/host/turn-owner');
const { createQuietTurn } = require('../../chat/src/host/quiet-turn');
const { createOpenCodeEnds } = require('./opencode-ends');
const detaching = require('../../chat/src/host/detached');
const { TOLD_DIR: OPENCODE_TOLD_DIR } = require('../../chat/src/host/detached-ends');
const { receive } = require('../delivery-receipt');
const { createListings } = require('./listings');
const { createEndedWork, createFailedTurns } = require('../supervisors/turn-ends');
const procStart = require('../supervisors/proc-start');

const IDLE_CONVERSATION_MS = 30 * 60 * 1000;
const IDLE_HOST_MS = 10 * 60 * 1000;
const HELLO_MS = 10000;
const LOCK_WAIT_MS = 10000;
const LOCK_STALE_MS = 30000;
const OPS_KEPT = 100;
/*
 * A window keeps a message it sent until the host's `received` reaches it, which the host sends the moment it has the
 * message; when the window lets go of the conversation before then, as when it closes, the message is kept for the
 * conversation's next page (chat/src/host/unsent.js) and sent again under the same `op`. A window of an earlier build
 * sends such a kept message under an id of its own, as soon as it has attached to the conversation. So a message from a
 * window counts as one the host had when all of these hold (keptCopy()):
 *   - the host does not know its `op`, and it does not come `again`;
 *   - a message with the same words and attachments came from another window less than KEPT_FOR_MS before (unsent.js
 *     KEEP_MS: kept ones are not sent later than that), and that window let go of the conversation less than
 *     KEPT_WITHIN_MS after the host had it;
 *   - its window attached to the conversation less than KEPT_SENT_MS before, and has sent it nothing since but such
 *     copies.
 * A record keeps the last SENT_KEPT messages from windows for this, each by a hash of its words and attachments.
 */
const KEPT_FOR_MS = 10 * 60 * 1000;
const KEPT_WITHIN_MS = 5000;
const KEPT_SENT_MS = 10000;
const SENT_KEPT = 20;
/* What tells one message from another for keptCopy(): its words and attachments, the attachments' keys in order. */
const inOrder = (v) => (Array.isArray(v) ? v.map(inOrder) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, inOrder(v[k])])) : v);
const wordsHash = (text, extra) => crypto.createHash('sha256')
  .update(JSON.stringify([String(text || ''), extra && typeof extra === 'object' && Object.keys(extra).length ? inOrder(extra) : null])).digest('hex');
/* How many of the messages handed to a conversation lately a record keeps with their receipts. */
const HANDED_KEPT = 20;
/* How many ended claude --bg sessions and subagents with a report a record keeps for the windows that attach. */
const MAX_ENDED_WORK = 20;
/* How many subagents that ended a record remembers, so that a late step of one does not count it as running again. */
const MAX_OVER = 200;
const CHECK_MS = 30000;
/* How often, while a host of another instance that still runs holds conversations here, this host looks whether that
   one hands them over or has gone (heldHosts). */
const HELD_CHECK_MS = 5000;
/* How long endHeld waits for the process it ended to be gone. */
const END_WAIT_MS = 5000;
/* How many of the conversations a held host has open a leaseHeld error names. */
const LEASES_NAMED = 50;

/* What tells a file from another made at the same path later: its device, inode and change time. */
const fileId = (st) => ({ dev: st.dev, ino: st.ino, ctime: st.ctimeMs });

/* The command line of process `pid` on Windows, from Win32_Process, or null when it cannot be read. */
function commandLineOf(pid) {
  return new Promise((resolve) => {
    if (!(Number(pid) > 0)) { resolve(null); return; }
    require('child_process').execFile('powershell', ['-NoProfile', '-NonInteractive', '-Command', `(Get-CimInstance Win32_Process -Filter "ProcessId=${Number(pid)}").CommandLine`],
      { windowsHide: true, timeout: 15000, encoding: 'utf8' }, (err, out) => resolve(err ? null : String(out || '').trim() || null));
  });
}
const HANDOVER_WAIT_MS = 10000;
/* How long after a message was handed to a conversation the listings wait for the conversation to give it back; each
   listing waits this way for at most listings.js HOLD_MAX_MS from when it was asked. */
const LISTING_HOLD_MS = 10000;
/* How long a host handing over waits, once its engines let go of their conversations, for the answers to windows' sends
   that they ended to be written, before it closes its connections. */
const ANSWERS_WAIT_MS = 3000;
/* How long a host stopped by stop() waits for the turns and the background commands it stopped to end before it
   closes. */
const STOP_TURNS_MS = 5000;
/* How long the host waits for a temporary conversation's turn and the work it left running to stop before it lets go
   of the conversation for its engine to delete it (letGoToDelete). */
const TEMP_STOP_MS = 10000;
/* How long a closing host waits for the programs its runners run to exit, each exit releasing its runner. A runner
   reports its program's exit within 2 s of it (runner.js), and one whose exit comes later leaves by itself. */
const RUNNERS_STOP_MS = 3000;
/* The kinds of `background` event that are conversations of their own (a `claude --bg` session, a `claude -p` worker),
   which stopping the host leaves running. */
const OWN_SESSIONS = new Set(['session', 'worker']);
/* Why the host closes a conversation a window asked it to let go of (letGo). */
const LET_GO = 'a window that runs its conversations itself opens it';
/* The reason logged when the host closes a conversation whose last window left before its first message
   (leftUnspoken). */
const LEFT_UNSPOKEN = 'it had no message and no window shows it any more';
/* How long a conversation a window waits to have let go of (letGo) is kept once background work of it ended: its
   program may begin a turn of its own for that end, as Claude Code tells the model that a background command or a
   subagent ended, or that a timer fired, in a turn it begins a few milliseconds later (src/engines/claude/mapper.js
   noteEnd), and letting go before that turn began would stop the program with nothing running, cutting it off. Work
   that ended while a turn ran counts from that turn's end, since the program begins its turn for it then. A turn that
   ends with messages held behind it (heldIds()) keeps it as long, for the turn its program begins with them: let go
   first, those messages would not be sent. */
const LET_GO_SETTLE_MS = 5000;
/* How long a conversation whose engine cannot leave its programs to the next host (one without suspend()) holds a
   hand-over, once no turn of it runs while messages wait in it for a turn of their own (heldIds(): its program's
   queue), for that turn to start: its program starts that turn by itself a moment after the previous turn ends, and a
   hand-over in between would stop it with the program. Once that time is up the hand-over goes ahead, and the messages
   the turn would have taken go into carried.json (carried.js). */
const TURN_DUE_MS = 10000;
const QUEUE_READ_MS = 5000;
/* How long a host waits for a window's configure before it loads the engines without one (noWindowConfigure). A window
   that starts the host tries to reach it for 20 s (client.js connectMs) and configures first thing once it does, so a
   host a window started is configured well within this; one the launcher started at boot or login waits this long
   before its first scheduled run, which is nothing beside the minutes the schedules are counted in. */
const NO_WINDOW_WAIT_MS = 30000;
/* How long a conversation sent the notice that a stop cut off its turn (resumeCut()) may take to start the turn the
   notice begins, a program that was not running started first, before its lead supervisor is told it may not have. */
const RESUME_TAKE_MS = 60000;

/* The backend calls a window may make through `call`. */
const CALLS = Object.freeze(['renameSession', 'deleteSession', 'forkSession', 'forkBefore', 'rewindModes', 'rewindStage', 'rewindCheck', 'rewindCommit', 'rewindClear',
  'userMessages', 'keepSupervisorChoice', 'listModels', 'defaultModel', 'startModels', 'refreshModels', 'modelErrors', 'bedrockStatus', 'detect', 'mcpList', 'savedData', 'dataPaths',
  'credentials', 'sessionStore']);
/* The requests answered before the runners an earlier host left have stopped: none of them starts a program. */
const UNGATED = new Set(['configure', 'conversations', 'stop', 'yield', 'detach', 'successor', 'successorState']);
/* How long a host that hands its conversations over one at a time (retire()) waits for the newer host to connect to it
   before it hands over all it has at once. */
const SUCCESSOR_WAIT_MS = 60000;
/* Why a host closes a conversation it lets go of for the newer host (retire()). */
const MOVED = 'it moved to the conversation host of a newer build';
/* How long a conversation an earlier host let go of waits to open here while its engine says another program has it
   (`elsewhere`): the earlier host's program, which takes a few seconds to exit once that host let it go; and how often
   it tries meanwhile (openLocalWhenFree()). */
const HOME_WAIT_MS = 30000;
const HOME_STEP_MS = 500;
/* An instance folder that names no process is left while it changed this recently: a host that is starting makes it
   before it writes its state (cleanupInstances()). */
const YOUNG_INSTANCE_MS = 60000;
/* The kinds a pending item may have (src/engines/contract.js). */
const PENDING_KINDS = Object.freeze(['timer', 'loop', 'monitor', 'wakeUp', 'goal', 'command', 'subagent']);

class HostError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'HostError';
    this.code = code;
  }
}

const keyOf = (engine, id) => `${engine}:${id}`;
/* JSON.stringify(ev), or '' for an event it cannot write. */
const jsonOf = (ev) => { try { return JSON.stringify(ev) || ''; } catch (_) { return ''; } };

/* The well-formed items of a `pending` event, but for a prompt a Claude Code conversation's session scheduled that waits
   for its next program (durable false, armed false: src/engines/claude/background.js ended()): nothing goes on for it
   until a program runs the conversation again, so it keeps the conversation no busier than nothing would. */
function pendingItems(ev) {
  return (Array.isArray(ev && ev.items) ? ev.items : []).filter((x) => x && PENDING_KINDS.includes(x.kind) && !(x.durable === false && x.armed === false)).map((x) => {
    const o = { kind: x.kind, label: String(x.label || '') };
    if (Number(x.until) > 0) o.until = Number(x.until);
    return o;
  });
}

/*
 * deps:
 *   d                      dirs.js dirs()
 *   makeBackend(engines)   the backend (src/engines/index.js createBackend's calls) for the first configure's engines
 *   onConfigure(params, previous, from, { alone })  hears every configure (context.js update, the window's
 *                          environment); `previous` is the environment from the same window's previous configure, null
 *                          for its first; `from` the window, { pid, build, installed, version } as its hello named them;
 *                          `alone` true, `from` null, for the one the host gives itself with no window
 *                          (noWindowConfigure)
 *   currentEnv()           optional: the environment the configure just heard leaves (context.js lastEnv), kept for
 *                          that window and then for each conversation it creates or opens
 *   withEnv(env, fn)       optional: runs fn with `env` as the engines' ctx.env (context.js withEnv)
 *   engineEnv(engine, id, channel), engineEnvs(engine, id)
 *                          optional: the environment a conversation's program runs with on its channel, and on each
 *                          of the channels (context.js engineEnv, engineEnvs), for the modules (module-api.js): where
 *                          its engine and the work plan keep its files. Without them, this process's own
 *   onRestart(opencode)    optional: the packed OpenCode options of a window's restart(); returns the options for the
 *                          backend's restart()
 *   openCodeChanged()      optional: after a window's configure (onConfigure), { options, packed } when its OpenCode
 *                          options differ from the ones kept and it may set the machine's values (context.js
 *                          takeOpenCode()): `options` for the backend's restart(), `packed` as they crossed the line;
 *                          null otherwise
 *   openCodeOffered(packed) optional: the newer host's OpenCode options (openCodeFrom): the options for the backend's
 *                          restart() when they differ from the ones kept, which they replace (context.js offerOpenCode()),
 *                          else null
 *   openCodeNow()          optional: { packed, env }, the OpenCode options and the environment of the window that
 *                          configured last, once a window has configured this host (context.js openCodeNow()); null before
 *   runners                optional: runners.js createRunners(), whose leftovers are offered to the engines or
 *                          stopped at the start, and whose count keeps the host up
 *   modules                optional: [(api) => ({ dispose, holdsHost }?)]
 *   holdCheckMs            how often a host that only a module's hold keeps up asks the modules again (CHECK_MS)
 *   noWindowConfigure()    optional: what loads the engines when no window has configured the host within
 *                          noWindowWaitMs (NO_WINDOW_WAIT_MS), as loadWithoutWindow() takes it; the modules see how the
 *                          engines were loaded (api.noWindowLoad()) and may ask again (api.loadWithoutWindow())
 *   runsUnasked(engine)    optional: whether that engine's conversations run tools without asking, or null
 *   actionMs               optional: how long a window has to answer a windowAction
 *   version, log, now
 *   build                  the build this host runs (handoff.js), '' when not run from a copy
 *   installed              when VS Code installed that build, 0 when it did not (build-order.js)
 *   capabilities           what the hello answer names (test seam; by default ['yield', 'queuedHandover', 'received',
 *                          'handsOverEach'])
 *   successorWaitMs        SUCCESSOR_WAIT_MS (test seam)
 *   stopsEarlier           whether a host that relays from an earlier build's host has it stop all it has
 *                          (stopEarlier(); true unless false: test seam)
 *   homeWaitMs, homeStepMs HOME_WAIT_MS, HOME_STEP_MS (test seams)
 *   connectEarlier         the connection to an earlier host that hands its conversations over one at a time
 *                          (relay.js createRelay() connectHost; test seam)
 *   bufferMax              what a connection may keep unsent before it is ended (wire.js BUFFER_MAX; test seam)
 *   turnDueMs              TURN_DUE_MS (test seam)
 *   idleConversationMs, idleHostMs, ringBytes, letGoSettleMs (LET_GO_SETTLE_MS), keptWithinMs (KEPT_WITHIN_MS),
 *   keptSentMs (KEPT_SENT_MS)
 *   uninstallCheckMs       how often a host with no window looks whether the extension was uninstalled (30 s)
 *   shared                 optional: the shared folder whose session list records say which conversations are
 *                          temporary and closed (closed-temps.js), and whose supervisors' table says which supervisor
 *                          leads a conversation (resumeCut()); sharedHome() when not given
 *   bootAt()               when this machine started (resume-notice.js bootAt(); test seam)
 *   resumeTakeMs           RESUME_TAKE_MS (test seam)
 *   atWorkMs               how long after a change the record of the conversations at work is written
 *                          (resume-notice.js WRITE_MS; test seam)
 *   onExit()               called once, after the host has closed
 *   pid, start             test seams: the process this host names itself by in its lock, leases, stamps and
 *                          retiring.json, and its start (proc-start.js startOf()); this process's by default
 *   checkMs                how often the host looks at the lock and at the hosts that hold conversations here, besides
 *                          the background work of its conversations (CHECK_MS; test seam)
 *   heldCheckMs            how often, while a host of another instance holds conversations here, this one looks
 *                          whether that host hands them over or has gone (HELD_CHECK_MS; test seam)
 *   platform, commandLineOf(pid)
 *                          test seams of endHeld: the system (process.platform), and a Promise of the command line of
 *                          process `pid` or null, read only on Windows
 */
function createHost(deps) {
  const now = deps.now || Date.now;
  const log = (line) => { try { if (deps.log) deps.log(line); } catch (_) { /* not logged */ } };
  const d = deps.d;
  const idleConversationMs = deps.idleConversationMs > 0 ? deps.idleConversationMs : IDLE_CONVERSATION_MS;
  const idleHostMs = deps.idleHostMs > 0 ? deps.idleHostMs : IDLE_HOST_MS;
  const holdCheckMs = deps.holdCheckMs > 0 ? deps.holdCheckMs : CHECK_MS;
  const noWindowWaitMs = deps.noWindowWaitMs > 0 ? deps.noWindowWaitMs : NO_WINDOW_WAIT_MS;
  const uninstallCheckMs = deps.uninstallCheckMs > 0 ? deps.uninstallCheckMs : 30000;
  /* The installed copies of the extension the windows ran from (uninstalled.js), and whether a window ran from
     anything else, which leaves the host to its idle exit alone. */
  const copies = new Map();
  let otherWindow = false;
  let uninstallTimer = null;
  let leavingUninstalled = false;
  /* The last list of what a profile has installed that could not be read (uninstalled.js gone()), logged once. */
  let unsureSaid = '';
  const letGoSettleMs = deps.letGoSettleMs > 0 ? deps.letGoSettleMs : LET_GO_SETTLE_MS;
  const keptWithinMs = deps.keptWithinMs > 0 ? deps.keptWithinMs : KEPT_WITHIN_MS;
  const keptSentMs = deps.keptSentMs > 0 ? deps.keptSentMs : KEPT_SENT_MS;
  const ringBytes = deps.ringBytes > 0 ? deps.ringBytes : undefined;
  const bufferMax = deps.bufferMax > 0 ? deps.bufferMax : BUFFER_MAX;
  const homeWaitMs = deps.homeWaitMs > 0 ? deps.homeWaitMs : HOME_WAIT_MS;
  const homeStepMs = deps.homeStepMs > 0 ? deps.homeStepMs : HOME_STEP_MS;
  const stopsEarlier = deps.stopsEarlier !== false;
  const instanceId = crypto.randomBytes(8).toString('hex');
  const inst = instanceDirs(d, instanceId);
  /* The process this host names itself by, and its start (pid, start: test seams). */
  const myPid = Number(deps.pid) > 0 ? Number(deps.pid) : process.pid;
  let myStart = null;
  if (deps.start !== undefined) myStart = deps.start === null ? null : String(deps.start);
  else { try { myStart = procStart.startOf(myPid); } catch (_) { myStart = null; } }
  const self = { instanceId, pid: myPid, start: myStart, version: String(deps.version || ''), protocol: PROTOCOLS.max, build: String(deps.build || ''),
    installed: Number(deps.installed) || 0 };
  const checkMs = deps.checkMs > 0 ? deps.checkMs : CHECK_MS;
  const heldCheckMs = deps.heldCheckMs > 0 ? deps.heldCheckMs : HELD_CHECK_MS;
  const capabilities = Array.isArray(deps.capabilities) ? deps.capabilities.slice() : ['yield', 'queuedHandover', 'received', 'handsOverEach'];
  const successorWaitMs = deps.successorWaitMs > 0 ? deps.successorWaitMs : SUCCESSOR_WAIT_MS;
  const turnDueMs = deps.turnDueMs > 0 ? deps.turnDueMs : TURN_DUE_MS;
  const withEnv = typeof deps.withEnv === 'function' ? deps.withEnv : (env, fn) => fn();
  /* Whether lease holder `h` is an earlier host that hands its conversations over one at a time and still runs
     (retire()): its leases stand until it lets go of each conversation. */
  const retiringHolder = (h) => !!h && typeof h.instanceId === 'string' && /^[a-f0-9]{8,64}$/.test(h.instanceId) && h.instanceId !== instanceId
    && processAlive(Number(h.pid)) && fs.existsSync(instanceDirs(d, h.instanceId).retiring);
  const leases = createLeases({ dir: d.leases, self, now, live: retiringHolder });
  const journal = createJournal({ dir: d.conversations, log, maxBytes: deps.journalBytes > 0 ? deps.journalBytes : undefined });
  /* The runners an earlier host left that an engine may take on, until the first configure offers them. */
  let kept = [];
  /* This host's stamp on its checkpoints and journals (listen()), by which a host that takes the lock from this one
     while it still runs leaves them to it; null until it listens. */
  let stamp = null;
  const state = createState({ file: inst.state, self, now, log });
  /* The conversations at work, kept beside this instance's folder so that a host that starts after a restart of the
     machine knows which the restart cut off (resume-notice.js). */
  const atWork = resumeNotice.createAtWork({ run: d.run, self: { instanceId, pid: myPid, start: myStart }, now, log, ...(deps.atWorkMs > 0 ? { writeMs: deps.atWorkMs } : {}) });
  const bootOf = typeof deps.bootAt === 'function' ? deps.bootAt : () => resumeNotice.bootAt();
  const runners = deps.runners || null;

  let secret = '';
  let backend = null;
  /* The notices of OpenCode's detached commands for the conversations here that no window is attached to
     (opencode-ends.js), where /proc lists those commands; `openCodeEnds` gives the checks' stand-ins and waits. */
  const openCodeEngine = () => (backend && typeof backend.engine === 'function' ? backend.engine('opencode') : null);
  const ocEndsOpts = deps.openCodeEnds && typeof deps.openCodeEnds === 'object' ? deps.openCodeEnds : {};
  const ocEnds = deps.openCodeEnds === false || !(ocEndsOpts.scan || detaching.supported()) ? null : createOpenCodeEnds({
    log: (l) => log(`OpenCode: ${l}`), claimDir: path.join(d.run, OPENCODE_TOLD_DIR),
    enabled: () => { try { const e = openCodeEngine(); return !!e && typeof e.detachedEndNotices === 'function' && e.detachedEndNotices() === true; } catch (_) { return false; } },
    rootPid: () => { try { const e = openCodeEngine(); const i = e && typeof e.info === 'function' ? e.info() : null; return (i && Number(i.pid)) || 0; } catch (_) { return 0; } },
    ...ocEndsOpts });
  let server = null;
  let closing = null;
  let hostTimer = null;
  /* Stops hearing that a runner is gone (runners.onGone). */
  let runnersOff = null;
  let gen = 0;
  let metaJson = '';
  let lockTaken = false;
  let checkTimer = null;
  /* What tells the socket file of the fixed entry this host listens on (entryOurs()), and the server of an entry left
     open as its file became another host's (dropEntry()). */
  let entryId = null;
  let lostEntry = null;
  const conns = new Set();
  /* Each connection's number, which names its window to the host's modules (windowOf()). */
  let connSeq = 0;
  /* The build of each extension folder a window runs from, read once (buildOfCopy()). */
  const copyBuilds = new Map();
  const records = new Map();
  const opening = new Map();
  const eventListeners = new Set();
  /* The background work each conversation started that ended without finishing (src/supervisors/turn-ends.js), for the
     state file, from which a window that carries the supervisors out tells their leads of it. The sessions a
     conversation stopped itself are kept in the Claude engine's folder (the engines' ctx.dataDir, context.js), so that
     the next host knows them. */
  const unfinished = createEndedWork({ dir: d && d.base ? path.join(d.base, 'engines', 'claude') : '' });
  /* And whether each one's latest turn ended with an error, for the same notices. */
  const failedTurns = createFailedTurns({ now: () => now() });
  let backendSub = null;
  const moduleSubs = [];
  /* The error each module's holdsHost() threw last, logged once until it changes (moduleHolds()). */
  const holdErrors = new WeakMap();
  /* Asks the modules again while only a hold keeps the host up (reviewHost()); whether that was logged. */
  let holdTimer = null;
  let holdSaid = false;
  /* Hearing the modules' onHoldsHost(), until they are let go of. */
  const holdSubs = [];
  /* A module's holdsHost() may answer otherwise now: the host asks the modules again. Not from within the call: a
     module may say so while the host is starting it. */
  const holdChanged = () => { setImmediate(() => { if (!closing) reviewHost(); }); };
  const unhearHolds = () => { for (const x of holdSubs.splice(0)) { try { if (x.h && typeof x.h.dispose === 'function') x.h.dispose(); } catch (_) { /* gone */ } } };
  /* The runners an earlier host left: requests that may start a program wait until they have been stopped or taken
     on (adoptLeft). */
  let leftStopped = Promise.resolve();
  let leftDone = true;
  /* The requests that waited for that (answer()): how many, since when, of which methods, for the host's log. */
  const gated = { n: 0, first: 0, methods: new Map(), timer: null };
  /* How long the gate stays shut before the log says that it still waits. */
  const GATE_LOG_MS = 30000;
  /* Resolves once the first configure has offered the runners and journals an earlier host left to the engines. */
  let adopted = null;
  let adoptedDone = () => {};
  /* Requests being answered, `send` aside (a turn that runs keeps its conversation busy instead). */
  let inflight = 0;
  /* The windows' sends being answered, each { c } until its answer is written (answer()). */
  const owing = new Set();
  /* When the newest window of this host's build loaded. */
  let buildAt = 0;
  /* While this host hands its conversations over one at a time (retire()): { to, at, successor, timer, opencode }, the
     newer host's connection once it has said `successor`, and whether that host runs an OpenCode program of its own.
     ownsEntry is false from the moment it let go of the fixed entry and the lock; ownServer is its own entry then. */
  let retiring = null;
  let ownsEntry = true;
  let ownServer = null;
  /* The earlier host this one relays conversations from while it runs (relay.js), and a hand-over asked of this one
     meanwhile, taken up once it has gone. */
  let relay = null;
  let wantedLater = null;
  /* The conversations the earlier host let go of while this host was still opening them through it, with the operation
     ids of the windows' messages they took there. */
  const movedEarly = new Map();
  /* What this host asks of the earlier host, one request at a time where an answer may be long (earlierInTurn()): that
     host ends a connection whose unsent answers grow past BUFFER_MAX (wire.js write()), and a conversation's whole
     history can be past it alone, so that it never has a second answer to write while one is unsent. */
  let earlierTurn = Promise.resolve();
  /* The conversations an earlier host let go of that could not be opened here within homeWaitMs, by key: { engine,
     id, cwd }. A message for one (module-api.js deliver(), reopen()) or a window that opens it opens it then. */
  const unhomed = new Map();
  /* What an earlier build's host listed as it was asked to stop all it has (stopEarlier()), by key: { engine, id, cwd },
     each opened here once that host has gone; and the messages of those conversations that waited there, queued in a
     program or held behind a turn, by key: [{ text, extra?, at }], sent to each once it is open here (goOnTaken()). */
  const listedEarlier = new Map();
  const takenOver = new Map();
  /* Of those, the ones at work there as it listed them first (resume-notice.js AT_WORK), by key: { key, engine, id, cwd },
     told once each is open here that the update cut off their turn (resumeCut()). */
  const cutEarlier = new Map();
  /* The conversations whose cut-off turn this host went on with (goOnCarried(), resumeInterrupted()): none is told. */
  const resumedHere = new Set();
  /* Each stop a conversation was told of, claimed once for every host (resume-notice.js createClaims()). */
  const claimResume = resumeNotice.createClaims({ run: d.run, now });
  /* The conversations whose program may keep its own queue (Codex's) that the earlier host was asked to stop, not open
     here then, by key: { at, known }, `at` the time that host was asked (stopEarlier(), 0 when it never was), `known`
     whether its events showed messages in that queue. A turn that stop cut leaves the queue paused from then on, as a
     stopped turn does, and that queue goes on here once it is open; one paused before then the user paused, and it
     stays paused (goOnStoppedQueue()). Each Codex conversation is in it whether or not its events came here: the
     earlier host may have stopped before this one read its history from there (cutQueues()). */
  const queuesCut = new Map();
  /* Loading the engines with no window (noWindowConfigure): { state, at, reason?, detail?, incomplete? }, state one of
     'waiting' (no configure yet), 'reading' (noWindowConfigure() runs), 'loaded', 'failed', 'none' (nothing to load
     with) and 'window' (a window configured). */
  let noWindow = { state: 'waiting', at: now() };
  let noWindowTimer = null;
  let noWindowRun = null;
  /* Resolves once the first configure has made the backend. */
  let onConfigured = () => {};
  const configured = new Promise((r) => { onConfigured = r; });
  /* Each message handed to a conversation (hand()), { at, rec }, until the conversation gives it back (a userMessage
     of its, which an engine gives as it writes the message to its program), says what became of it, or the host lets go
     of it: the listings wait for such a message for at most LISTING_HOLD_MS. */
  const handedAt = new Map();
  const listings = createListings({ now, log: (line) => log(line), holding: () => { const t = now(); for (const h of handedAt.values()) if (t - h.at < LISTING_HOLD_MS) return true; return false; } });
  const HANDED_OVER = new Set(['userMessage', 'userMessageTaken', 'userMessageWithdrawn', 'queue', 'turnEnd']);
  /* The events that say a conversation has had a message: one written to it, a turn of its program, a reply or a call
     in one, the work a turn left. A conversation with none of them in its history or since (unspoken) is one New
     Conversation, a chat page's empty view or a supervisor's --open started that has had no first message yet. */
  const SPOKE = new Set(['userMessage', 'turnStart', 'text', 'reasoning', 'toolCall', 'toolResult', 'turnEnd', 'compaction', 'subagent', 'background']);
  const spokeIn = (events) => Array.isArray(events) && events.some((ev) => !!ev && SPOKE.has(ev.type));
  /* The messages handed to `rec` have reached its program, or will not: the listings go on. */
  const handedOver = (rec) => {
    let any = false;
    for (const [token, h] of handedAt) if (h.rec === rec) { handedAt.delete(token); any = true; }
    if (any) listings.nudge();
  };
  let listingKeys = 0;
  /* A listing shared by the asks of one connection with the same options (listings.js). */
  const listingKey = (c, opts) => { if (c && !c.listingKey) c.listingKey = String(++listingKeys); return `${c ? c.listingKey : 'host'}\0${JSON.stringify(opts || {})}`; };
  /* The lane of a listing: the engines it names (list-wanted.js), so that Claude Code's and Codex's listings do not
     wait for each other; '' for one that names none. */
  const laneOf = (opts) => (opts && Array.isArray(opts.engines) ? [...new Set(opts.engines.map(String))].sort().join(',') : '');
  const handoff = createHandoff({
    log,
    now,
    quiet: () => !closing && !retiring && !relay && !inflight && !opening.size && ![...records.values()].some((r) => r.receipts.size || holdsHandover(r)),
    /* The restart command's hand-over (`now`), which the user asked for, carries nothing to the next host. */
    leave: (w) => { setImmediate(() => { close({ handoff: true, restart: !!(w && w.now === true) }); }); },
  });
  const actions = createWindowActions({ send: (c, msg) => send(c, msg), conns: () => authed(), actionMs: deps.actionMs, log: (l) => log(l) });
  let moduleParts = null;

  const authed = () => [...conns].filter((c) => c.authed);
  const send = (c, msg) => {
    /* Said once: the window then connects again and catches up, and the log is all that tells why it dropped. */
    if (!c.cut && c.sock && !c.sock.destroyed && c.sock.writableLength > bufferMax) {
      c.cut = true;
      log(`ending the connection of process ${c.pid || 'unknown'}: ${Math.round(c.sock.writableLength / 1048576)} MB it has not read yet is past the limit`);
    }
    return write(c.sock, msg, bufferMax);
  };
  const broadcast = (method, params) => { for (const c of authed()) send(c, { method, params }); };
  const notify = (rec, method, params) => { for (const c of rec.clients) send(c, { method, params }); };

  /* ---------- records ---------- */

  /* No turn runs: the conversation is idle, or it waits only for the answer to a question its reply left
     (turnRunning false, as Codex's has it). */
  const turnOver = (conv) => conv.status === 'idle' || conv.turnRunning === false;
  /* Whether `rec`'s conversation shows a turn that a process this host did not start runs, with no program of its own
     here (src/engines/claude/conversation.js followsOnly()). */
  const followsOnly = (rec) => { try { return typeof rec.conv.followsOnly === 'function' && rec.conv.followsOnly() === true; } catch (_) { return false; } };
  /* What a waiting conversation waits for, as the engine names it (src/wait-reason.js KINDS; a permission otherwise);
     `afterTurn` marks the wait for a question its reply left. */
  const kindOf = (conv) => (WAIT_KINDS.includes(conv.waitingKind) ? conv.waitingKind : '');
  const waitingOf = (conv) => {
    const w = { kind: kindOf(conv) || 'permission', tool: String(conv.waitingTool || '') };
    if (conv.turnRunning === false) w.afterTurn = true;
    /* What the call is about (its command, file, address or pattern), where the engine's conversation says. */
    if (typeof conv.waitingInput === 'string' && conv.waitingInput) w.input = conv.waitingInput.slice(0, 300);
    return w;
  };

  /* When the user last wrote in the conversation. An engine's lastUserAt may count the messages that were not the
     user's as well (Codex's does): once the host has seen one (another conversation's, a notice, a wake-up:
     turn-owner.js), in its history or since, it is the latest of the user's own messages the host has seen, or the
     engine's lastUserAt as the host took the conversation up where that is later than every message that was not. */
  function userAtOf(rec) {
    return rec.otherAt > 0 ? rec.userAt : Math.max(Number(rec.conv.lastUserAt) || 0, rec.userAt);
  }
  /* Takes a userMessage of the conversation into userAtOf's times, by whose it is (turn-owner.js); `at` for one that
     gives no time. */
  function noteMessage(rec, ev, owner, at) {
    if (!ev || ev.type !== 'userMessage') return;
    const t = Number(ev.at) || at;
    if (owner === 'other') rec.otherAt = Math.max(rec.otherAt, t);
    else if (owner === 'user') rec.userAt = Math.max(rec.userAt, t);
  }

  /* { startNotes, openNotes } of conversation `c`, each only where it has some. */
  function notesOf(c) {
    const out = {};
    for (const k of ['startNotes', 'openNotes']) {
      let v = null;
      try { v = c[k]; } catch (_) { v = null; }
      const list = Array.isArray(v) ? v.filter((t) => typeof t === 'string' && t).map((t) => t.slice(0, 1000)).slice(0, 10) : [];
      if (list.length) out[k] = list;
    }
    return out;
  }

  function snapOf(rec) {
    const c = rec.conv;
    const read = (f, dflt) => { try { const v = f(); return v === undefined ? dflt : v; } catch (_) { return dflt; } };
    return {
      title: String(c.title || ''),
      status: c.status === 'working' || c.status === 'waiting' ? c.status : 'idle',
      waitingTool: String(c.waitingTool || ''),
      waitingKind: kindOf(c),
      lastUserAt: Number(c.lastUserAt) || 0,
      lastReplyAt: Number(c.lastReplyAt) || 0,
      /* Where the engine's conversation gives none (Codex's for one started here), its last message or reply: a window
         that opens it again with no message sent takes this, not the moment it opened it. */
      lastActiveAt: Number(c.lastActiveAt) || Math.max(Number(c.lastUserAt) || 0, Number(c.lastReplyAt) || 0),
      /* What a waiting call is about, where the engine's conversation says (Claude Code's waitingInput). */
      waitingInput: String(c.waitingInput || ''),
      /* Where the engine's conversation has it: false while it waits only for the answer to a question its reply
         left, so a window tells that wait from one inside a turn. */
      ...(typeof c.turnRunning === 'boolean' ? { turnRunning: c.turnRunning } : {}),
      cwd: String(c.cwd || ''),
      engine: rec.engine,
      ...(c.takenSignal === true ? { takenSignal: true } : {}),
      ...(c.steerSignal === true ? { steerSignal: true } : {}),
      model: read(() => (typeof c.getModel === 'function' ? String(c.getModel() || '') : ''), ''),
      options: read(() => (typeof c.options === 'function' ? c.options() : []), []),
      /* What a window says on the conversation's first page about the model and effort it started or opened with,
         where the router or its engine says something (src/engines/start-choice.js noteText, openNoteText). */
      ...notesOf(c),
      commands: read(() => (typeof c.commands === 'function' ? c.commands() : []), []),
      attachments: read(() => (typeof c.attachments === 'function' ? c.attachments() : null), null),
      /* What the engine's conversation gives besides these: the calls a window may make, and fields read now. */
      ...(Array.isArray(c.remoteCalls) && c.remoteCalls.length ? { calls: c.remoteCalls.filter((n) => typeof c[n] === 'function') } : {}),
      ...(Array.isArray(c.remoteFields) && c.remoteFields.length
        ? { fields: Object.fromEntries(c.remoteFields.filter((n) => typeof c[n] === 'function').map((n) => [n, read(() => c[n](), null)])) } : {}),
      /* runsUnasked() where the engine's conversation has it: true, false or null; left out where it has none. */
      ...(typeof c.runsUnasked === 'function' ? { unasked: read(() => { const v = c.runsUnasked(); return v === true || v === false ? v : null; }, null) } : {}),
      /* Whether the engine's conversation can stop what it left running (stopBackground()). */
      ...(typeof c.stopBackground === 'function' ? { stops: true } : {}),
      /* Whether it can start its program before a message (start()). */
      ...(typeof c.start === 'function' ? { starts: true } : {}),
      /* Whether it answers side questions (sideQuestion()) and can pause its prompt suggestions (pauseSuggestions()). */
      ...(typeof c.sideQuestion === 'function' ? { asksAside: true } : {}),
      ...(typeof c.pauseSuggestions === 'function' ? { suggests: true } : {}),
      /* Whether it can take a queued message back or send it at once, and what its program lets it do now. */
      ...(typeof c.takeBack === 'function' ? { takesBack: true, queueActions: read(() => (typeof c.queueActions === 'function' ? c.queueActions() : null), null) } : {}),
    };
  }
  /* The snap when it changed since the last one sent, else null. Its command list is written out again only when the
     engine gave other entries (snap-json.js). */
  function freshSnap(rec) {
    const s = snapOf(rec);
    const j = snapJson(s, rec.snapMemo || (rec.snapMemo = {}));
    if (j === rec.snapJson) return null;
    rec.snapJson = j;
    return s;
  }
  function pushSnap(rec) {
    const s = freshSnap(rec);
    if (s) notify(rec, 'snap', { key: rec.key, epoch: rec.epoch, snap: s });
    noteState(rec);
  }

  /* Busy: a turn runs, a request waits, or background work or a pending timer goes on. The engine's latest `pending`
     decides once it has sent one; before that, the background commands and subagents its events reported. */
  function busy(rec) {
    const st = rec.conv.status;
    if ((st === 'working' || st === 'waiting') && !turnOver(rec.conv)) return true;
    if (rec.pending) return rec.pending.length > 0;
    return rec.background.size > 0;
  }
  const reportsPending = (rec) => {
    const e = backend && typeof backend.engine === 'function' ? backend.engine(rec.engine) : null;
    return !!(e && e.reportsPending === true);
  };
  function stateOf(rec) {
    const st = rec.conv.status;
    if (st === 'waiting') return 'waiting';
    if (st === 'working') return 'working';
    return busy(rec) ? 'background' : 'stopped';
  }
  /* Whether engine `eid` can leave its programs running for the next host when this one hands over (suspend()). */
  const keepsPrograms = (eid) => {
    const e = backend && typeof backend.engine === 'function' ? backend.engine(eid) : null;
    return !!e && typeof e.suspend === 'function';
  };
  /* The build this host hands over to and what its host takes on (handoff.js takesOf()): { build, programs, carried },
     read once for that build; null while no hand-over to a build is asked, or when no copy of it tells. */
  let next = null;
  let nextBuild = '';
  function handingTo(build) {
    const b = String(build || '');
    if (!b || b === nextBuild) return;
    nextBuild = b;
    const t = takesOf(d, b);
    next = t ? { build: b, programs: new Set(t.programs), carried: t.carried } : null;
    if (!next) { log(`no copy of build ${b} says what its host takes on; handing over as to one that takes everything on`); return; }
    const kept = backend && typeof backend.engines === 'function' ? backend.engines().map((x) => x.id).filter((id) => keepsPrograms(id) && !next.programs.has(id)) : [];
    if (kept.length) log(`the host of build ${b} does not take ${kept.join(', ')} programs on; the hand-over waits until those conversations are idle, and they stop with this host`);
    if (next.carried !== carried.FORMAT) log(`the host of build ${b} reads no ${carried.FILE} of this format; the hand-over waits until each conversation whose program it does not take on has answered every message it took`);
    /* A conversation of an engine kept back now waits for the turn its program starts for a message queued behind
       the last one, as one of an engine that cannot suspend does from that turn's end (noteDue()). */
    for (const rec of records.values()) if (!handsOn(rec.engine)) startDue(rec);
  }
  /* Whether engine `eid`'s programs go on running in the next host when this one hands over: it can suspend(), and the
     host of the build it hands over to takes them on. */
  const handsOn = (eid) => keepsPrograms(eid) && (!next || next.programs.has(eid));
  /* Whether the next host gets all `rec` has when this one hands over: its program, and the messages it holds back
     while a turn runs. An engine whose suspend() leaves those behind (suspendDropsHeld, as OpenCode's does) would lose
     them, and also one already taken up for the next turn, until its program reports taking it (takingUp: the engine
     has not given it to the program yet, and its checkpoint has no turn for it). */
  const keepsAll = (rec) => {
    if (!handsOn(rec.engine)) return false;
    const e = backend && typeof backend.engine === 'function' ? backend.engine(rec.engine) : null;
    return !(e && e.suspendDropsHeld === true && (heldIds(rec) > 0 || rec.takingUp.size > 0));
  };
  /* Whether all that keeps `rec` from going to the next host with its program (keepsAll()) is the messages held behind its
     turn, which a hand-over then carries there to be sent (heldAtClose()): its engine leaves its programs but drops
     those messages, it holds some and none of them is on its way to the program, and that host reads carried.json of
     this format. */
  const resendsHeld = (rec) => {
    if (!handsOn(rec.engine) || !rec.held.size || rec.queuedItems > 0 || rec.takingUp.size > 0) return false;
    const e = backend && typeof backend.engine === 'function' ? backend.engine(rec.engine) : null;
    return !!e && e.suspendDropsHeld === true && !(next && next.carried !== carried.FORMAT);
  };
  /* Whether `rec` has a message it took that no turn has answered, and that the user did not stop after it was handed:
     what a hand-over carries to the next host for it (carryNow(), carriedOf()). */
  const unanswered = (rec) => [...rec.answering.values()].some((m) => !(rec.abortAt >= m.at));
  /* Whether handing over to a newer build now would cut off what `rec` does, so that the hand-over waits for it: its
     engine cannot leave its program to the next host, and a turn runs, waits in it for its user's answer, or work it
     left runs in the background, which the restart command asks about first. An engine that suspends leaves all of
     that to the next host, a turn with its prompts open too (Claude Code's and OpenCode's take the running program on
     there): what goes on is its suspend()'s to say, as when the restart command restarts the host. A message queued
     behind a turn of an engine that cannot suspend counts from the moment it is handed on until its turn has ended:
     with no turn running it waits for the one its program starts for it (dueUntil, noteDue()). */
  function holdsHandover(rec) {
    /* An engine that would hand over its program but lose the messages held back behind its turn (keepsAll()) holds
       the hand-over until they have gone. */
    if (handsOn(rec.engine)) return !keepsAll(rec);
    if (!turnOver(rec.conv) || rec.dueUntil > now()) return true;
    /* Where the next host reads no carried.json of this format, a message no turn answered would be lost. */
    if (next && next.carried !== carried.FORMAT && unanswered(rec)) return true;
    return stateOf(rec) !== 'stopped';
  }
  /* Whether `rec` was made for a page that waits for its first message, with no thread (a Codex conversation's
     standsBy(), createSession opts.standby): it is no conversation yet, as Codex lists none before that message, so the
     host lists it nowhere it lists its conversations (conversations, the state file's `standby`, module-api.js
     sessions()). The one that message starts is listed. */
  const standsBy = (rec) => { try { return !!rec && !!rec.conv && typeof rec.conv.standsBy === 'function' && rec.conv.standsBy() === true; } catch (_) { return false; } };
  /* Whether `rec` has had no message yet (SPOKE). While no window shows it, it is not one of the user's conversations,
     and the host leaves it out of every list of its conversations (the state file's `empty` with `attached` 0,
     module-api.js sessions()); while a window shows it, it is listed as a new conversation (`empty`). */
  const unspoken = (rec) => !!rec && rec.spoke !== true;
  function noteState(rec) {
    if (records.get(rec.key) !== rec) return;
    /* A conversation that does something only while a window shows it (Codex's wake-ups) is told whether one does. */
    if (typeof rec.conv.setShown === 'function') { try { rec.conv.setShown(rec.clients.size > 0); } catch (e) { log(`${rec.key}: ${(e && e.message) || e}`); } }
    /* And which, by their extension hosts' pids in the order they took it up, so that the session list names the window
       its process is shown in (Claude Code's engine, src/engines/claude/index.js ownProcess). */
    if (typeof rec.conv.setShownIn === 'function') { try { rec.conv.setShownIn([...rec.clients].map((x) => x.pid)); } catch (e) { log(`${rec.key}: ${(e && e.message) || e}`); } }
    const row = { engine: rec.engine, id: rec.id, state: stateOf(rec), title: String(rec.conv.title || ''), cwd: String(rec.conv.cwd || ''),
      attached: rec.clients.size, lastActiveAt: rec.lastActiveAt };
    /* When its last reply landed, so that a window's list marks a reply that came with no page of it unread at once. A
       turn that ended with quiet replies only (quiet-turn.js) left nothing to read: its reply is not the last one, and
       quietAt says when that turn ended. */
    let replied = Number(rec.conv.lastReplyAt) || 0;
    if (rec.quietAt > 0 && replied <= rec.quietAt) replied = rec.shownAt;
    if (replied > 0) row.lastReplyAt = replied;
    if (rec.quietAt > 0) row.quietAt = rec.quietAt;
    /* A turn a message from another conversation or a notice started, with nothing from the user, so that a window
       does not tell the user of its reply (src/attention.js). */
    if (rec.lastTurnByUser === false) row.lastTurnByUser = false;
    /* A turn a supervisor's message for the user started, with nothing the user typed: no window tells the user of its
       reply either. */
    if (rec.lastTurnBySupervisor === true) row.lastTurnBySupervisor = true;
    const ended = unfinished.of(rec.key);
    if (ended.length) row.endedWork = ended;
    const failed = failedTurns.of(rec.key);
    if (failed) row.failed = failed;
    if (row.state === 'waiting') row.waitingFor = waitingOf(rec.conv);
    if (rec.pending && rec.pending.length) row.pending = rec.pending;
    else if (rec.background.size) row.pending = [...rec.background.values()];
    if (standsBy(rec)) row.standby = true;
    else if (unspoken(rec)) row.empty = true;
    state.set(rec.key, row);
    /* One relayed from an earlier host is at work there, not here. */
    if (!rec.relay) atWork.set(rec.key, row);
    review(rec);
    handoff.review();
    /* With no runner and no window, the host starts its wait to exit once a conversation's work ends. */
    if (!hostTimer && server && !(runners && runners.count()) && !authed().length) reviewHost();
  }

  /* Whether nothing of `rec` is pending, as busy() reads it: its engine's latest `pending` list is empty, or, before it
     has sent one, no background command or subagent its events reported runs. An engine that reports pending work sends
     its list once a turn is over, well within the idle time; a conversation that never sends one (one whose program
     never started, or an engine that does not keep to that) is not kept open for a list that does not come. */
  const nothingPending = (rec) => (Array.isArray(rec.pending) ? !rec.pending.length : !rec.background.size);
  /* Whether the conditions to close `rec` hold now, apart from the time since a window last attached. */
  function mayClose(rec) {
    return !rec.clients.size && !rec.receipts.size && reportsPending(rec) && nothingPending(rec) && turnOver(rec.conv);
  }
  /* Whether `rec` can be let go of now (letGo): no window shows it, it has taken every message handed to it, and it
     does nothing, with no work of it ended in the last letGoSettleMs (settling()). A turn that runs is let go of once it
     has ended, never left to its program as the conversation closes: a program left so has its input closed, and a
     permission prompt or a question it puts then fails at once, with no one to answer it. The window that waits for
     the conversation answers those here meanwhile (chat/src/host/host-let-go.js). */
  const letGoNow = (rec) => !rec.clients.size && !rec.receipts.size && stateOf(rec) === 'stopped' && !settling(rec);
  /* How long `rec` is still kept for a turn its program may begin for work of it that ended (LET_GO_SETTLE_MS), or 0. */
  const settling = (rec) => Math.max(0, (rec.workEndedAt || 0) + letGoSettleMs - now());
  /* A conversation a window waits to have let go of (letGo 'later') is closed once it can be, and kept when a window
     attaches to it meanwhile. */
  function reviewLetGo(rec) {
    if (!rec.letGo) return;
    if (rec.clients.size) { rec.letGo = false; return; }
    if (rec.letGoSoon) return;
    if (!letGoNow(rec)) {
      /* Doing nothing but kept for a turn its program may begin: looked at again once that time is over. */
      const left = stateOf(rec) === 'stopped' ? settling(rec) : 0;
      if (left > 0 && !rec.settleTimer) {
        rec.settleTimer = setTimeout(() => { rec.settleTimer = null; if (records.get(rec.key) === rec) reviewLetGo(rec); }, left + 1);
        if (typeof rec.settleTimer.unref === 'function') rec.settleTimer.unref();
      }
      return;
    }
    rec.letGoSoon = true;
    setImmediate(() => {
      rec.letGoSoon = false;
      if (records.get(rec.key) !== rec || !rec.letGo) return;
      /* Work that ended meanwhile keeps it a while longer (reviewLetGo() looks at it again then). */
      if (!letGoNow(rec)) { reviewLetGo(rec); return; }
      log(`closing ${rec.key}: ${LET_GO}`);
      closeRecord(rec, { why: LET_GO });
    });
  }
  /* Whether `rec` is to be closed at once: a window has attached to it since it opened here (`shown`) and the last one
     has left, while it has had no message (unspoken()) and none was handed to it, no turn runs and no work goes on. One
     no window has attached to (a supervisor's --open before its first message, one taken on from an earlier host) is
     left to the idle close, and so is every one while the host stops or hands over: a handover keeps what it passes
     on. */
  const leftUnspoken = (rec) => !closing && rec.shown === true && !rec.clients.size && !rec.receipts.size && !rec.handed.length && unspoken(rec)
    && turnOver(rec.conv) && !busy(rec);
  function reviewLeft(rec) {
    if (rec.leftSoon || !leftUnspoken(rec)) return;
    rec.leftSoon = true;
    /* Not from within the call that got here (noteState() runs inside many), and after a window's attach that came in
       the same turn of the event loop. */
    setImmediate(() => {
      rec.leftSoon = false;
      if (records.get(rec.key) !== rec || !leftUnspoken(rec)) return;
      log(`closing ${rec.key}: ${LEFT_UNSPOKEN}`);
      closeRecord(rec, { why: LEFT_UNSPOKEN });
    });
  }
  /* Whether `rec` goes to the newer host now (retire()): it runs no turn and waits for no answer, has taken every
     message handed to it and holds none back, runs no work in the background, had none end in the last
     letGoSettleMs (settling(): its program may begin a turn for it), and nothing is being asked of it. Its program
     then stops as the idle close stops it, cutting nothing off, and the newer host opens it from the engine's records. */
  function movesNow(rec) {
    if (!retiring || !retiring.successor || closing || records.get(rec.key) !== rec) return false;
    /* A turn run by a process this host did not start and only follows: that process goes on when the conversation
       goes, and the newer host follows it as this one does. Kept here, the conversation would keep this host up for
       as long as that process runs, which can be for good, and every newer build would wait behind it. A message
       that waits for that turn comes back as not taken, and its window sends it to the newer host. */
    if (followsOnly(rec)) return !(rec.asking > 0) && !rec.sideAsking && !opening.has(rec.id);
    if (!turnOver(rec.conv) || rec.conv.status === 'waiting' || busy(rec)) return false;
    if (rec.receipts.size || rec.held.size || rec.queuedItems || rec.takingUp.size || rec.dueUntil > now()) return false;
    return !(rec.asking > 0) && !rec.sideAsking && !opening.has(rec.id) && !(settling(rec) > 0) && !(sinceTurn(rec) > 0);
  }
  /* How long after its latest turn ended `rec` is still kept from going (letGoSettleMs), or 0: its program may begin
     the next turn by itself a moment after one ends, for a message it took during that turn or for work that ended,
     before any event says so. */
  const sinceTurn = (rec) => Math.max(0, (rec.turnEndedAt || 0) + letGoSettleMs - now());
  /* Whether handing `rec` over with its program running (close({ handoff: true })) cuts off no turn: no turn runs, every
     message handed to it is taken and none waits to start one, none ended in the last letGoSettleMs, and its engine
     leaves all it has to the next host (keepsAll()). An engine that runs one program for all its conversations
     (sharedProgram, OpenCode's) has it taken on only by a host that runs none of its own, so such a conversation waits
     while the newer host runs that engine's program. */
  function leavesNow(rec) {
    if (!turnOver(rec.conv) || rec.receipts.size || rec.takingUp.size || waitsToStart(rec) || rec.dueUntil > now() || rec.asking > 0) return false;
    if (settling(rec) > 0 || sinceTurn(rec) > 0) return false;
    if (!keepsAll(rec)) return false;
    const e = backend && typeof backend.engine === 'function' ? backend.engine(rec.engine) : null;
    return !(e && e.sharedProgram === true && retiring && retiring.opencode);
  }
  /*
   * Whether `rec` goes to the newer host now with its program as it runs (leaveOut()), where moving it (movesNow())
   * would wait for its turn or its work: the newer host is of this host's own build, which asks this one to stop nothing
   * (stopEarlier() stops a host of an older build only), so the turn, the work in the background and the prompts it has
   * would keep it here for as long as they go on, and every message for it would wait for a relay. Its engine leaves
   * that program to the next host as it runs, input open (leavesRunning(), leaveOne()), and does not run one program for
   * all its conversations; every message handed to it is taken, nothing but a send that waits for its turn is being asked of it, and with no turn running
   * none waits to start one, as for the hand-over at once (leavesNow()).
   */
  function leavesRunningNow(rec) {
    if (!retiring || !retiring.successor || closing || records.get(rec.key) !== rec || rec.leaving) return false;
    if (!self.build || retiring.successorBuild !== self.build) return false;
    if (rec.receipts.size || rec.takingUp.size || rec.dueUntil > now() || (rec.asking || 0) - (rec.sending || 0) > 0 || rec.sideAsking || opening.has(rec.id)) return false;
    if (turnOver(rec.conv) && (waitsToStart(rec) || settling(rec) > 0 || sinceTurn(rec) > 0)) return false;
    if (!keepsAll(rec)) return false;
    const e = backend && typeof backend.engine === 'function' ? backend.engine(rec.engine) : null;
    if (!e || e.sharedProgram === true || typeof e.leaveOne !== 'function' || typeof e.leavesRunning !== 'function') return false;
    try { return e.leavesRunning(rec.id) === true; } catch (_) { return false; }
  }
  /* `rec` goes to the newer host with its program as it runs: its engine leaves that program to the next host, the record
     is closed with its journal kept for that host, and the newer host hears that it moved with its program (`running`),
     which it takes on before it opens the conversation (host.js takeMovedOn() there). A program its engine could not
     leave so (its input then closed, finishing what it runs) goes as any other conversation does (moveOut()). */
  async function leaveOut(rec) {
    rec.leaving = true;
    const e = backend.engine(rec.engine);
    const ops = rec.journal.ops();
    log(`${rec.key} goes to the newer host with its program as it runs: ${turnOver(rec.conv) ? 'work of it goes on' : 'it runs a turn'}, and the newer host is of this build`);
    let kept = false;
    try { kept = (await e.leaveOne(rec.id)) === true; } catch (err) { log(`${rec.key}: leaving its program to the newer host: ${(err && err.message) || err}`); }
    rec.leaving = false;
    if (records.get(rec.key) !== rec || !retiring) return;
    if (!kept) { log(`${rec.key}: its program could not be left to the newer host as it runs; the conversation goes there as it is`); moveOut(rec); reviewRetire(); return; }
    closeRecord(rec, { keep: true, why: 'it went to the newer host with its program running' });
    if (retiring.successor) send(retiring.successor, { method: 'moved', params: { key: rec.key, id: rec.id, engine: rec.engine, ops, running: true } });
    reviewRetire();
  }
  /* A conversation of a host that hands its conversations over one at a time goes to the newer host once it can
     (movesNow()), or with its program as it runs (leavesRunningNow()), and the host looks again whether anything is left
     to keep it (reviewRetire()). */
  function reviewMove(rec) {
    if (!retiring || rec.moveSoon) return;
    rec.moveSoon = true;
    setImmediate(() => {
      rec.moveSoon = false;
      if (!retiring || records.get(rec.key) !== rec) return;
      if (!movesNow(rec) && leavesRunningNow(rec)) { leaveOut(rec).catch((e) => log(`${rec.key}: ${(e && e.message) || e}`)); return; }
      if (!movesNow(rec)) {
        /* Kept for a turn its program may begin: looked at again once that time is over. */
        const left = retiring.successor && turnOver(rec.conv) ? Math.max(settling(rec), sinceTurn(rec)) : 0;
        if (left > 0 && !rec.moveTimer) {
          rec.moveTimer = setTimeout(() => { rec.moveTimer = null; if (records.get(rec.key) === rec) reviewMove(rec); }, left + 1);
          if (typeof rec.moveTimer.unref === 'function') rec.moveTimer.unref();
        }
        reviewRetire();
        return;
      }
      moveOut(rec);
      reviewRetire();
    });
  }
  /* The newer host hears which windows' messages the conversation took here (`ops`): one sent to it again after it went
     is not sent a second time. */
  function moveOut(rec) {
    log(`${rec.key} moves to the newer host: ${followsOnly(rec) ? 'the turn it shows runs in a process this host only follows, which goes on there' : 'its turn is over and nothing of it runs or waits'}`);
    const out = { key: rec.key, id: rec.id, engine: rec.engine, ops: rec.journal.ops() };
    closeRecord(rec, { why: MOVED, moved: true });
    if (retiring && retiring.successor) send(retiring.successor, { method: 'moved', params: out });
  }
  /* A host that hands its conversations over one at a time exits once none is left, and hands over what is left at once
     when each of those has work going on and no turn (leavesNow()). */
  function reviewRetire() {
    if (!retiring || closing || retiring.soon) return;
    retiring.soon = true;
    setImmediate(() => {
      if (!retiring) return;
      retiring.soon = false;
      if (closing) return;
      if (!records.size && !opening.size && !inflight) {
        log('every conversation has gone to the newer host; this host exits');
        close({ retired: true });
        return;
      }
      if (!retiring.successor || opening.size || inflight) return;
      const left = [...records.values()];
      if (left.some(movesNow) || !left.every(leavesNow)) return;
      log(`${left.length} conversation(s) left, each with work going on and no turn: their programs go to the newer host as they run`);
      close({ handoff: true });
    });
  }
  function review(rec) {
    reviewLetGo(rec);
    reviewLeft(rec);
    if (retiring) reviewMove(rec);
    const may = records.get(rec.key) === rec && mayClose(rec);
    if (may && !rec.idleTimer) {
      rec.idleTimer = setTimeout(() => {
        rec.idleTimer = null;
        if (!mayClose(rec)) return;
        const why = `nothing pending and not shown for ${Math.round(idleConversationMs / 60000)} min`;
        log(`closing ${rec.key}: ${why}`);
        closeRecord(rec, { why });
      }, idleConversationMs);
      if (typeof rec.idleTimer.unref === 'function') rec.idleTimer.unref();
    } else if (!may && rec.idleTimer) {
      clearTimeout(rec.idleTimer);
      rec.idleTimer = null;
    }
  }

  /* `rec.work` keeps the latest event of each piece of work that still runs, and the latest pending event, whole: a
     window that attaches gets them (attach's `work`), as no later event repeats them and a reload of the conversation
     starts its ring again from the engine's record. It also keeps the end of each claude --bg session and of each
     subagent that handed back a report, and of each other subagent of a Claude Code conversation, the MAX_ENDED_WORK
     latest, which the agent map goes on showing (as the session manager keeps them, chat/src/host/session-manager.js). */
  function track(rec, ev) {
    if (ev.type === 'background') {
      const k = `command:${ev.id}`;
      if (ev.status === 'running') { rec.background.set(k, { kind: 'command', label: String(ev.title || '') }); rec.work.set(k, ev); } else {
        rec.background.delete(k);
        if (ev.kind === 'session') keepEnded(rec, k, ev); else rec.work.delete(k);
      }
    } else if (ev.type === 'subagent') {
      const k = `subagent:${ev.childId}`;
      /* A message the conversation sent a sub-agent (Codex's `sent`) leaves the sub-agent as it was. */
      if (ev.sent === true) return;
      if (ev.status === 'running') {
        /* A step of its own (`event`) does not start a subagent that has ended again: Claude Code sends the last steps
           of a subagent it stopped after its end. */
        if (ev.event && rec.over.has(k)) return;
        rec.over.delete(k);
        if (!rec.background.has(k) || ev.title) rec.background.set(k, { kind: 'subagent', label: String(ev.title || (rec.background.get(k) || {}).label || '') });
        rec.work.set(k, ev);
      } else {
        rec.over.delete(k);
        rec.over.add(k);
        if (rec.over.size > MAX_OVER) rec.over.delete(rec.over.values().next().value);
        rec.background.delete(k);
        /* An end without a report leaves the report an earlier end gave. A Claude Code conversation's subagent that
           ended with no report is kept too, as the session manager keeps it for the agent map. */
        if (typeof ev.summary === 'string' && ev.summary.trim()) keepEnded(rec, k, ev);
        else if (!endedWork(rec.work.get(k))) { if (rec.engine === 'claude') keepEnded(rec, k, ev); else rec.work.delete(k); }
      }
    } else if (ev.type === 'pending') { rec.pending = pendingItems(ev); rec.work.set('pending', ev); }
  }
  /* Whether a kept event is the end of a piece of work, which track() keeps. */
  const endedWork = (ev) => !!ev && (ev.type === 'background' || ev.type === 'subagent') && ev.status !== 'running';
  /* Whether event `ev` ends a piece of `rec`'s work, before track() takes it in: a background command or a subagent
     that ended, or an item gone from its pending list (a command or a subagent that ended, a timer that fired). */
  function endsWork(rec, ev) {
    if (ev.type === 'background') return ev.status !== 'running';
    if (ev.type === 'subagent') return ev.status !== 'running' && ev.sent !== true;
    if (ev.type !== 'pending' || !Array.isArray(rec.pending)) return false;
    const still = new Set(pendingItems(ev).map((x) => JSON.stringify(x)));
    return rec.pending.some((x) => !still.has(JSON.stringify(x)));
  }
  /* The messages `rec`'s conversation holds behind its turn, from its events: a userMessage with `held` and its
     messageId adds one, the same messageId without `held` (taken up) or a userMessageWithdrawn takes it away; and the
     items of Codex's own queue (`queue` events with `items`). */
  function noteHeld(rec, ev) {
    const id = typeof ev.messageId === 'string' ? ev.messageId : '';
    if (ev.type === 'userMessage' && id) {
      if (ev.held === true) rec.held.add(id);
      /* Taken up for the next turn and on its way to the program; a conversation with takenSignal reports when the
         program has it (userMessageTaken). */
      else if (rec.held.delete(id) && rec.conv.takenSignal === true) rec.takingUp.add(id);
    } else if (ev.type === 'userMessageWithdrawn' && id) { rec.held.delete(id); rec.takingUp.delete(id); }
    else if (ev.type === 'userMessageTaken' && id) rec.takingUp.delete(id);
    else if (ev.type === 'queue' && Array.isArray(ev.items)) { rec.queuedItems = ev.items.length; rec.queuePaused = typeof ev.paused === 'string' && !!ev.paused; }
    if (ev.type === 'turnEnd') rec.takingUp.clear();
  }
  const heldIds = (rec) => rec.held.size + (rec.queuedItems || 0);
  /* Whether messages wait in `rec` for a turn its program starts by itself: held behind its turn, or in its program's
     queue unless the user's stop paused that queue (Codex's `paused`). */
  const waitsToStart = (rec) => rec.held.size > 0 || (rec.queuedItems > 0 && !rec.queuePaused);
  /* A conversation whose engine cannot leave its programs, as event `ev` comes: once no turn of it runs while messages
     wait to start one (waitsToStart()), as when a turn ends with a message queued behind it, the hand-over waits for
     the turn its program starts for them. The queue event saying the message left the queue may come before that
     turnStart, and does not end the wait. Only a turn's end, a queue event or a held message starts the wait; it does
     not start again with every event of a queue that no turn takes. */
  const DUE_FROM = new Set(['turnEnd', 'queue', 'userMessage']);
  function noteDue(rec, ev) {
    if (handsOn(rec.engine)) return;
    if (ev.type === 'turnStart' || (ev.type === 'queue' && rec.queuePaused)) { endDue(rec); return; }
    if (DUE_FROM.has(ev.type)) startDue(rec);
  }
  /* The hand-over waits turnDueMs for the turn `rec`'s program starts by itself, once no turn runs while messages wait
     to start one; not again while it waits. */
  function startDue(rec) {
    if (rec.dueUntil > now() || !turnOver(rec.conv) || !waitsToStart(rec)) return;
    rec.dueUntil = now() + turnDueMs;
    if (rec.dueTimer) clearTimeout(rec.dueTimer);
    rec.dueTimer = setTimeout(() => {
      rec.dueTimer = null;
      if (records.get(rec.key) !== rec || !(rec.dueUntil > 0)) return;
      rec.dueUntil = 0;
      if (handoff.wanted) {
        const still = next && next.carried !== carried.FORMAT && unanswered(rec);
        log(`${rec.key}: no turn started within ${Math.round(turnDueMs / 1000)} s for the message(s) waiting in it; ${still ? `the host of build ${next.build} would not take them up, so the hand-over waits for their answer` : 'the hand-over no longer waits for one'}`);
      }
      noteState(rec);
    }, turnDueMs + 1);
    if (typeof rec.dueTimer.unref === 'function') rec.dueTimer.unref();
  }
  function endDue(rec) {
    rec.dueUntil = 0;
    if (rec.dueTimer) { clearTimeout(rec.dueTimer); rec.dueTimer = null; }
  }
  /* Keeps ended event `ev` under `k` as the newest, dropping the oldest ended ones past MAX_ENDED_WORK. */
  function keepEnded(rec, k, ev) {
    rec.work.delete(k);
    rec.work.set(k, ev);
    const ended = [...rec.work.entries()].filter(([, x]) => endedWork(x));
    for (const [old] of ended.slice(0, Math.max(0, ended.length - MAX_ENDED_WORK))) rec.work.delete(old);
  }

  /* A ring of a conversation's events after `base`, numbered from `start` on, over `writer`, its journal: the events
     that leave the ring are read back from the journal's files (journal.js earlier()), and `key`'s record reads its
     history again from its engine when they cannot be (recoverHistory()). The journal of one relayed from an earlier
     host is in memory only, and so is one whose history could not be written: the ring keeps them in memory. */
  const ringOver = (writer, base, start = 0, key = '') => createRing({ maxBytes: ringBytes, base, start, baseBytes: writer.baseBytes,
    older: typeof writer.earlier === 'function' && writer.lost !== true ? (from, upTo) => {
      const got = writer.earlier(from, upTo);
      if (!got && key) { const rec = records.get(key); if (rec && rec.journal === writer) setImmediate(() => recoverHistory(rec)); }
      return got;
    } : null });
  /* How long after reading a conversation's history again failed it is not tried again. */
  const RECOVER_RETRY_MS = 60000;
  /*
   * `rec`'s history read again from its engine (reload(), or history() for an engine with none) and its events started
   * again from it (startAgain()), its windows reading it again whole: what left its ring could not be read back from its
   * journal (ringOver()), or its history could not be read when it opened (`historyLost`), and a window would otherwise
   * get only the events since. Not while a turn runs, whose events the history may not have yet: once it has ended.
   */
  function recoverHistory(rec) {
    if (rec.recovering || records.get(rec.key) !== rec || rec.relay) return;
    if (rec.recoverFailedAt && now() - rec.recoverFailedAt < RECOVER_RETRY_MS) return;
    if (!turnOver(rec.conv)) { rec.recoverAfterTurn = true; return; }
    rec.recoverAfterTurn = false;
    rec.recovering = (async () => {
      log(`${rec.key}: its earlier events are not to be had here; reading its history again from its engine`);
      let events = null;
      try {
        events = await (typeof rec.conv.reload === 'function' ? rec.conv.reload() : rec.conv.history());
      } catch (e) { log(`reading the history of ${rec.key} again: ${(e && e.message) || e}`); }
      if (records.get(rec.key) !== rec) return;
      if (!Array.isArray(events)) { rec.recoverFailedAt = now(); return; }
      rec.historyLost = false;
      rec.recoverFailedAt = 0;
      startAgain(rec, events);
      log(`${rec.key}: its history was read again (${events.length} events); its windows read it again whole`);
    })().finally(() => { rec.recovering = null; });
  }
  /* `rec`'s events start again from `events`, its whole history read anew, under an epoch of their own; the windows
     attached to it but `except` read it again whole (`reset`). */
  function startAgain(rec, events, except = null) {
    rec.epoch = `${instanceId}.${++gen}`;
    rec.journal.close();
    const base = Array.isArray(events) ? events : [];
    rec.journal = rec.relay ? journal.memory({ engine: rec.engine, epoch: rec.epoch, base }) : journal.start(rec.key, { engine: rec.engine, id: rec.id, cwd: rec.conv.cwd, epoch: rec.epoch, base });
    rec.ring = ringOver(rec.journal, base, 0, rec.key);
    for (const o of rec.clients) if (o !== except) send(o, { method: 'reset', params: { key: rec.key, epoch: rec.epoch } });
  }

  function onEvent(rec, ev) {
    if (!ev || typeof ev !== 'object' || records.get(rec.key) !== rec) return;
    /* A Claude Code conversation's history drawn again in place of what it showed (src/engines/contract.js
       historyReplaced): its events start again from it, as after a reload. */
    if (ev.type === 'historyReplaced' && rec.engine === 'claude' && Array.isArray(ev.events)) {
      startAgain(rec, ev.events);
      log(`${rec.key}: its history is drawn again from its transcript; ${rec.clients.size} window(s) read it again`);
      noteState(rec);
      return;
    }
    /* Serialized once, for the ring's count and the journal's line. */
    const json = jsonOf(ev);
    const seq = rec.ring.push(ev, json ? json.length : undefined);
    rec.journal.append(seq, ev, json);
    if (ev.type === 'turnEnd') for (const fn of rec.endWaiters.splice(0)) fn(ev);
    if (!rec.spoke && SPOKE.has(ev.type)) rec.spoke = true;
    if (handedAt.size && HANDED_OVER.has(ev.type) && ev.synthetic !== true) handedOver(rec);
    noteMessage(rec, ev, rec.owner.event(ev), now());
    if (ev.type === 'turnEnd') { rec.lastTurnByUser = rec.owner.byUser(); rec.lastTurnBySupervisor = rec.owner.bySupervisor(); }
    rec.quiet.event(ev);
    /* A turn after one that said something: the engine's lastReplyAt is now that reply as the engine gives it, which
       is what the state row gave it (noteState) and what a quiet turn from here keeps. At that turn's end it may still
       have been the reply before: OpenCode's moves to the end of the turn only once the turnEnd is out. */
    if (ev.type === 'turnStart' && !(rec.quietAt > 0)) rec.shownAt = Number(rec.conv.lastReplyAt) || rec.shownAt;
    /* A temporary conversation whose tab closed is done with, and nothing wakes it until the user keeps it: a turn it
       begins with no window showing it (a prompt its program scheduled, the end of a background task) is stopped as it
       starts. That stops the turn alone; its program and the work it left running go on until it is deleted. */
    if (ev.type === 'turnStart' && !rec.clients.size && closedTemporary(rec.engine, rec.id, deps.shared)) {
      log(`stopping the turn ${String(ev.turnId || '')} that ${rec.key} began with no window showing it: it is a temporary conversation whose tab closed, waiting to be deleted`);
      setImmediate(() => { if (records.get(rec.key) === rec) { try { rec.conv.abort(); } catch (_) { /* stopped already */ } } });
    }
    if (ev.type === 'turnEnd') rec.turnEndedAt = now();
    if (ev.type === 'turnEnd' && rec.recoverAfterTurn) setImmediate(() => recoverHistory(rec));
    if (ev.type === 'turnEnd' && ev.reason !== 'aborted') {
      if (rec.quiet.quiet()) rec.quietAt = Math.max(Number(ev.at) || 0, now());
      else { rec.quietAt = 0; rec.shownAt = Math.max(Number(rec.conv.lastReplyAt) || 0, Number(ev.at) || now()); }
    }
    rec.lastActiveAt = now();
    const ended = endsWork(rec, ev);
    unfinished.event(rec.key, ev);
    failedTurns.event(rec.key, ev);
    track(rec, ev);
    noteHeld(rec, ev);
    noteDue(rec, ev);
    /* Work that ended: the program may begin a turn of its own for it (LET_GO_SETTLE_MS), at once, or once the turn
       that runs now has ended. */
    if (ended) { rec.workEndedAt = now(); rec.workEndedInTurn = !turnOver(rec.conv); }
    if (ev.type === 'turnEnd' && rec.workEndedInTurn) { rec.workEndedInTurn = false; rec.workEndedAt = now(); }
    /* A turn that ended with messages held behind it: its program begins the turn that takes them at once. */
    if (ev.type === 'turnEnd' && heldIds(rec) > 0) rec.workEndedAt = now();
    const snap = freshSnap(rec);
    const params = { key: rec.key, epoch: rec.epoch, seq, ev };
    if (snap) params.snap = snap;
    notify(rec, 'event', params);
    noteState(rec);
    for (const fn of [...eventListeners]) { try { fn({ key: rec.key, id: rec.id, engine: rec.engine, seq, ev }); } catch (e) { log(`a host module's listener failed: ${(e && e.message) || e}`); } }
  }

  /* A record of `conv`; with `saved` (journal.js load), the one an earlier host had, under its epoch and numbers. With
     `relayed`, the stand-in of relay.js wrap(), whose conversation the earlier host still has: no lease, and a journal in
     memory only. With `read`, the history already read (history-from.js), and `from`, the record this one takes the
     place of (swapRecord()), whose windows, message receipts and answers it takes over. */
  async function makeRecord(engine, conv, { saved = null, relayed = null, read = null, from = null } = {}) {
    const id = String(conv.id);
    const key = keyOf(engine, id);
    let base = [];
    let ring;
    let epoch;
    let writer;
    /* The events that come while history() reads, which the record takes in after its history (history-from.js). */
    let took = () => [];
    /* A history that could not be read says nothing of the messages it has: the conversation counts as one that had some. */
    let unread = false;
    if (saved) {
      base = saved.base;
      epoch = saved.meta.epoch;
      writer = saved.writer();
      ring = ringOver(writer, base, saved.start, key);
      for (const x of saved.events) ring.push(x.ev, x.size);
    } else {
      if (read) { base = read.events; took = read.took; if (read.unread === true) unread = true; } else {
        try { const h = await historyFrom(conv); base = h.events; took = h.took; } catch (e) { unread = true; log(`history of ${key}: ${(e && e.message) || e}`); }
      }
      epoch = `${instanceId}.${++gen}`;
      writer = relayed ? journal.memory({ engine, epoch, base }) : journal.start(key, { engine, id, cwd: conv.cwd, epoch, base });
      ring = ringOver(writer, Array.isArray(base) ? base : [], 0, key);
    }
    const rec = { key, id, engine, conv, epoch, ring, journal: writer, clients: new Set(), background: new Map(), work: new Map(), over: new Set(),
      pending: null, lastActiveAt: now(), idleTimer: null, snapJson: '', ops: new Map(), endWaiters: [], unsub: () => {}, owner: createTurnOwner(), receipts: new Set(), handed: [], handedSeq: 0,
      held: new Set(), queuedItems: 0,
      /* Whether its program's queue is paused (noteHeld); the held messages taken up that its program has not yet
         reported taking; and the time until which a hand-over waits for the turn its program starts for the waiting
         messages (noteDue()). */
      queuePaused: false, takingUp: new Set(), dueUntil: 0, dueTimer: null,
      /* The messages it took that no turn has answered yet, by receipt ({ text, extra, at }), which a hand-over carries
         to the next host (carried.js); the time it was last asked to stop (abort); and, by the window's operation id,
         the answers to the messages an earlier host carried over that this host went on with. */
      answering: new Map(), abortAt: 0, carriedOps: new Map(),
      /* For keptCopy(): the last messages from windows, { hash, at, client, op, answer, leftAt }, and by window, when
         it attached and whether it has sent only copies since, { at, copiesOnly }; a window by its connection's nonce. */
      fromWindows: [], attachedAt: new Map(),
      /* The quiet check of its turns, when the latest that ended was quiet (0 when it said something), and its last reply
         that said something, for noteState. */
      quiet: createQuietTurn(), quietAt: 0, shownAt: Number(conv.lastReplyAt) || 0,
      /* When the user last wrote in it (userAtOf), and the latest message in it that was not the user's. */
      userAt: 0, otherAt: 0,
      /* Set once a window attaches to it (leftUnspoken). */
      shown: false,
      /* Whether it has had a message (SPOKE): from its history, the events an earlier host took, or what its engine says
         of its last message and reply. */
      spoke: unread || spokeIn(base) || (!!saved && spokeIn(saved.events.map((x) => x.ev))) || Number(conv.lastUserAt) > 0 || Number(conv.lastReplyAt) > 0 };
    /* Whose its latest turn is, from its history and the events an earlier host took, as a chat page tells it. */
    for (const ev of base) noteMessage(rec, ev, rec.owner.event(ev), 0);
    if (saved) for (const x of saved.events) noteMessage(rec, x.ev, rec.owner.event(x.ev), 0);
    const userAt = Number(conv.lastUserAt) || 0;
    if (userAt > rec.otherAt) rec.userAt = Math.max(rec.userAt, userAt);
    rec.lastTurnByUser = rec.owner.byUser();
    rec.lastTurnBySupervisor = rec.owner.bySupervisor();
    /* What the history says still runs counts as background work until an event says otherwise. */
    for (const ev of base) if (ev && (ev.type === 'background' || ev.type === 'subagent' || ev.type === 'pending')) track(rec, ev);
    if (saved) for (const x of saved.events) if (x.ev && (x.ev.type === 'background' || x.ev.type === 'subagent' || x.ev.type === 'pending')) track(rec, x.ev);
    for (const ev of base) if (ev && typeof ev === 'object') noteHeld(rec, ev);
    if (saved) for (const x of saved.events) if (x.ev && typeof x.ev === 'object') noteHeld(rec, x.ev);
    if (relayed) rec.relay = relayed;
    /* A relayed history the earlier host did not give: read again once it answers (rereadRelayed()). */
    if (relayed && unread) rec.historyUnread = true;
    /* One opened here whose history could not be read is read again when a window attaches (recoverHistory()). */
    else if (unread) rec.historyLost = true;
    if (from) takeOver(rec, from);
    records.set(key, rec);
    /* What waited for it in the earlier host goes on once it is open here; resumeCut() waits for that (goingOn). */
    if (!relayed) {
      unhomed.delete(key);
      if (takenOver.has(key) || queuesCut.has(key)) {
        rec.goingOn = new Promise((resolve) => setImmediate(() => {
          (records.get(key) === rec ? goOnTaken(rec) : Promise.resolve()).catch((e) => log(`${key}: sending what waited in the earlier host: ${(e && e.message) || e}`)).then(resolve);
        }));
      }
    }
    /* Taken, listened to and played in one go, so that no event comes in between. */
    const gap = took();
    const off = conv.on((ev) => onEvent(rec, ev));
    rec.unsub = typeof off === 'function' ? off : () => { if (off && typeof off.dispose === 'function') off.dispose(); };
    for (const ev of gap) onEvent(rec, ev);
    /* One relayed from an earlier host is that host's to tell. */
    if (ocEnds && engine === 'opencode') {
      ocEnds.unfollow(id);
      if (!relayed) ocEnds.follow({ id, conv, owns: () => records.get(key) === rec && !rec.clients.size, send: (text) => hand(rec, text).end, events: () => rec.ring.all() });
    }
    freshSnap(rec);
    /* The windows of the record this one takes the place of read it again whole. */
    if (from) for (const c of rec.clients) send(c, { method: 'reset', params: { key: rec.key, epoch: rec.epoch } });
    noteState(rec);
    reviewHost();
    log(relayed ? `opened ${key} through the earlier host, which still has it` : from ? `opened ${key} here in place of the earlier host's` : `opened ${key}`);
    return rec;
  }
  /* Window `c` let go of record `rec`, detaching from it or closing: the time is noted on the messages it sent there
     (KEPT_WITHIN_MS). */
  function letGoOf(rec, c) {
    const at = now();
    for (const m of rec.fromWindows) if (m.client === c.nonce && !m.leftAt) m.leftAt = at;
    rec.attachedAt.delete(c.nonce);
  }
  /* The message from another window than `c` with words and attachments `hash` that this window's message is a copy of
     (KEPT_FOR_MS), taken out of the record so that it is matched once; null when there is none. A message that is not
     a copy ends the window's run of copies. */
  function keptCopy(rec, c, hash) {
    const at = now();
    const fresh = rec.attachedAt.get(c.nonce);
    if (!fresh || !fresh.copiesOnly) return null;
    rec.fromWindows = rec.fromWindows.filter((m) => at - m.at < KEPT_FOR_MS);
    const i = at - fresh.at < keptSentMs ? rec.fromWindows.findIndex((m) => m.client !== c.nonce && m.hash === hash && m.leftAt > 0 && m.leftAt - m.at < keptWithinMs) : -1;
    if (i < 0) { fresh.copiesOnly = false; return null; }
    return rec.fromWindows.splice(i, 1)[0];
  }
  /* What record `rec` takes over from `old`, the one whose place it takes: the windows attached to it, the receipts of
     the messages handed to it and the answers to the windows' sends, so that a message is answered once whichever
     record ends its turn. */
  function takeOver(rec, old) {
    for (const c of old.clients) { rec.clients.add(c); c.records.delete(old); c.records.add(rec); }
    old.clients.clear();
    rec.shown = old.shown;
    if (old.env) rec.env = old.env;
    rec.receipts = old.receipts;
    rec.answering = old.answering;
    rec.ops = old.ops;
    rec.handed = old.handed;
    rec.handedSeq = old.handedSeq;
    rec.abortAt = old.abortAt;
    rec.carriedOps = old.carriedOps;
    rec.fromWindows = old.fromWindows;
    rec.attachedAt = old.attachedAt;
    rec.endWaiters = old.endWaiters;
    rec.letGo = old.letGo;
    rec.lastActiveAt = Math.max(rec.lastActiveAt, old.lastActiveAt || 0);
  }
  /* Puts a record of `local`, the conversation opened or taken on here, in the place of `old`, the record that relayed
     it from the earlier host: its windows read it again whole. The stand-in old keeps (relay.js wrap()) goes on with
     `local`, and the calls it held go on once the new record hears it, so that their events reach that record alone.
     `saved`: the earlier host's journal of it, when this host took its program on (adoptLeft()). */
  async function swapRecord(old, local, { saved = null } = {}) {
    const w = old.relay;
    try { old.unsub(); } catch (_) { /* gone */ }
    if (w) w.swapTo(local, { hold: true });
    let read = null;
    if (!saved) { try { read = await historyFrom(local); } catch (e) { log(`history of ${old.key}: ${(e && e.message) || e}`); read = { events: [], took: () => [] }; } }
    if (records.get(old.key) === old) records.delete(old.key);
    for (const t of ['idleTimer', 'dueTimer', 'settleTimer', 'moveTimer']) if (old[t]) { clearTimeout(old[t]); old[t] = null; }
    old.journal.close();
    old.relay = null;
    try { return await makeRecord(old.engine, w ? w.conv : local, { saved, read, from: old }); } finally { if (w) w.release(); }
  }

  /* Hands `text` to the conversation of `rec` as its user's next message (conv.send), with a receipt
     (src/delivery-receipt.js) that says whether the conversation took it; the record keeps the receipt until that is
     known, and is not closed for being idle meanwhile. `onDecided`, the receipt's (delivery-receipt.js receive()). */
  function hand(rec, text, extra, op = '', again = false, onDecided = null) {
    /* Noted before the send, which may give the message back at once. */
    const handing = {};
    const at = now();
    handedAt.set(handing, { at, rec });
    /* One relayed from an earlier host goes there with the window's operation id, which that host answers once. */
    const sendIt = () => (rec.relay ? rec.conv.send(text, extra, op ? { op, ...(again ? { again: true } : {}) } : undefined) : extra ? rec.conv.send(text, extra) : rec.conv.send(text));
    const got = receive(rec.conv, sendIt, { engine: rec.engine, text, log: (l) => log(`${rec.key}: ${l}`), ...(onDecided ? { onDecided } : {}) });
    rec.receipts.add(got);
    /* Taken and not yet answered: what a hand-over carries (carriedOf()). */
    const entry = { text, ...(extra ? { extra } : {}), at };
    got.end.then(() => { got.answered = true; rec.answering.delete(got); });
    got.done.then((r) => { if (r && r.taken === true && !got.answered) rec.answering.set(got, entry); });
    /* The latest ones, for deliver() to find what a window handed on through this host (module-api.js). */
    rec.handed.push({ seq: ++rec.handedSeq, text, got });
    while (rec.handed.length > HANDED_KEPT) rec.handed.shift();
    /* Still nothing either way after the receipt's wait: its program is starting, busy, or never got it. */
    got.result.then((r) => { if (r && r.how === 'waiting' && !got.decided) log(`${rec.key}: a message handed ${Math.round((now() - at) / 1000)} s ago has not reached the conversation yet, which is ${rec.conv.status || 'idle'}`); });
    got.done.then((r) => {
      rec.receipts.delete(got);
      if (handedAt.delete(handing)) listings.nudge();
      if (r && r.taken === true) log(`${rec.key}: the conversation took a message (${r.how}) ${now() - at} ms after it was handed`);
      else if (r && r.unsure) log(`${rec.key}: whether the conversation took a message is not known: ${r.reason}`);
      else if (r && r.taken === false) log(`${rec.key} did not take a message: ${r.reason}`);
      if (records.get(rec.key) === rec) review(rec);
    });
    return got;
  }
  /* A window let go of `rec`: with none attached any more, the ends of an OpenCode conversation's detached commands
     the host left to the windows are its own to tell if no window holds their claims (opencode-ends.js recheck()). */
  function windowLeft(rec) {
    if (ocEnds && !closing && rec.engine === 'opencode' && !rec.clients.size && records.get(rec.key) === rec) ocEnds.recheck(rec.id);
  }
  /* Why a message a record had not taken yet when it closed was not: the host is stopping, or lets go of it. */
  const STOPPING = 'the conversation host stopped before the conversation started on it';

  /* With `keep` the conversation goes on in its program for the next host: its object is let go of, not disposed, and
     its journal stays. A message handed to it that it has not taken counts as not taken: the host is stopping, or lets
     go of the conversation (`why`). Its object's dispose() is told why too, for the engine's log (src/engines/contract.js
     dispose). */
  function closeRecord(rec, { abort = false, keep = false, why = '', moved = false } = {}) {
    if (records.get(rec.key) !== rec) return;
    records.delete(rec.key);
    if (ocEnds && rec.engine === 'opencode') ocEnds.unfollow(rec.id);
    /* With `keep`, what is known now decides each receipt here, and a window's message the conversation took, or may
       have, is noted (send()) in the journal the next host takes on before that journal closes below. */
    for (const r of [...rec.receipts]) r.cancel(why || 'the conversation host let go of the conversation before it started on it', { stopping: why === STOPPING, now: keep });
    if (rec.idleTimer) { clearTimeout(rec.idleTimer); rec.idleTimer = null; }
    if (rec.moveTimer) { clearTimeout(rec.moveTimer); rec.moveTimer = null; }
    endDue(rec);
    if (rec.sideAsking) { rec.sideAsking.abort(); rec.sideAsking = null; }
    if (abort && !keep && busy(rec)) { try { rec.conv.abort(); } catch (_) { /* stopped already */ } }
    try { rec.unsub(); } catch (_) { /* gone */ }
    if (keep) { rec.journal.handOver(); rec.journal.close(); } else {
      const told = why === STOPPING ? 'the conversation host stopped' : why || 'the conversation host let go of it';
      try { if (typeof rec.conv.dispose === 'function') rec.conv.dispose({ why: told }); } catch (e) { log(`closing ${rec.key}: ${(e && e.message) || e}`); }
      rec.journal.remove();
    }
    for (const fn of rec.endWaiters.splice(0)) fn(null);
    leases.release(rec.engine, rec.id);
    state.drop(rec.key);
    atWork.drop(rec.key);
    /* One kept goes on in the next host, where its windows catch up; one `moved` the newer host opens (retire()). */
    if (!keep) notify(rec, 'closed', { key: rec.key, epoch: rec.epoch, ...(moved ? { moved: true } : {}) });
    for (const c of rec.clients) c.records.delete(rec);
    rec.clients.clear();
    reviewHost();
    handoff.review();
    if (retiring) reviewRetire();
  }

  const recordOut = (rec) => ({ key: rec.key, id: rec.id, engine: rec.engine, epoch: rec.epoch, seq: rec.ring.seq, snap: snapOf(rec) });

  function recordOrThrow(key) {
    const rec = records.get(String(key || ''));
    if (!rec) throw new HostError('notOpen', 'The conversation is not open in the conversation host.');
    return rec;
  }

  async function lease(engine, id) {
    const got = await leases.acquire(engine, id);
    if (!got.ok) throw heldError(engine, id, got.holder);
  }
  /* Why conversation `id` of `engine` cannot open here, its lease holder `h` still running. One held by a host of
     another instance that still runs and is not relayed here is noted (noteHeldHost()), and the error names it in `detail`
     ({ instanceId, pid, conversations: [{ engine, id }] }, the conversations whose leases it holds), for the window to
     say which process has it and to offer to end it (endHeld). */
  function heldError(engine, id, h) {
    const pid = h && Number(h.pid) > 0 ? Number(h.pid) : 0;
    const iid = h && typeof h.instanceId === 'string' ? h.instanceId : '';
    if (!pid || !iid || iid === instanceId || (relay && relay.info.instanceId === iid) || !holderRuns(h)) {
      return new HostError('leaseHeld', `The conversation ${id} is held by a lease this host could not take.`);
    }
    noteHeldHost(h, engine, id);
    const e = new HostError('leaseHeld', `The conversation ${id} is open in the host of instance ${iid} (process ${pid}), which still runs and does not answer on the entry.`);
    e.detail = { instanceId: iid, pid, conversations: leasesOf(iid) };
    return e;
  }
  /* The conversations whose leases the host of instance `iid` holds: [{ engine, id }], LEASES_NAMED at most. */
  const leasesOf = (iid) => leases.all().filter((h) => h.instanceId === iid).slice(0, LEASES_NAMED).map((h) => ({ engine: String(h.engine), id: String(h.id) }));

  /* ---------- the hosts of other instances that still run and hold conversations here ---------- */

  /*
   * heldHosts: instanceId → { instanceId, pid, start, keys: Map<key, { engine, id }>, ending }, the hosts of other
   * instances whose process still runs and that hold what this host may not take: one whose lock this host took as
   * stale while it did not answer (takeLock()), one whose leases stand (scanHeld(), leases.js holderRuns()), one that
   * writes a journal adoptLeft() left to it (runners.js heldBy()). While any is there, the host looks every heldCheckMs
   * (reviewHeld()) whether it hands its conversations over one at a time (retire(), its retiring.json there): this host
   * relays them then, as from a host of an earlier build; or whether it has gone: this host takes on what it left as
   * from a host that crashed (takeOverLeft()). Either way each window hears that its conversations may open
   * (sessionsChanged with `released`), and a page that said why it could not open one opens it again.
   */
  const heldHosts = new Map();
  let heldTimer = null;
  /* Notes host `h` (a lease's holder { instanceId, pid, start }, or a stamp { instance, pid, start }), and conversation
     `id` of `engine` it holds when given; returns its entry, or null for this host's own instance or process. */
  function noteHeldHost(h, engine = '', id = '') {
    const iid = String((h && (h.instanceId || h.instance)) || '');
    const pid = Number(h && h.pid) || 0;
    if (!iid || iid === instanceId || !(pid > 0) || pid === self.pid || pid === process.pid || closing) return null;
    let x = heldHosts.get(iid);
    if (!x) {
      x = { instanceId: iid, pid, start: h.start === undefined || h.start === null ? null : String(h.start), keys: new Map(), ending: false };
      heldHosts.set(iid, x);
      log(`the host of instance ${iid} (process ${pid}) still runs and holds conversations here; they stay its own until it hands them over or has gone`);
    }
    if (engine && id) x.keys.set(keyOf(String(engine), String(id)), { engine: String(engine), id: String(id) });
    if (!heldTimer) {
      heldTimer = setInterval(() => reviewHeld(), heldCheckMs);
      if (typeof heldTimer.unref === 'function') heldTimer.unref();
    }
    return x;
  }
  /* The leases of hosts of other instances that still run (leases.js holderRuns()), each noted. */
  function scanHeld() {
    if (closing) return;
    for (const h of leases.all()) {
      if (h.instanceId === instanceId || (relay && relay.info.instanceId === h.instanceId) || !holderRuns(h)) continue;
      noteHeldHost(h, h.engine, h.id);
    }
  }
  /* Each window hears that the conversations of `x` may open now. */
  function released(x) {
    for (const { id } of x.keys.values()) broadcast('sessionsChanged', { sessionId: id, released: true });
  }
  /* The host of entry `x` hands its conversations over one at a time from `r` (its retiring.json): they are relayed. */
  function relayHeld(x, r) {
    heldHosts.delete(x.instanceId);
    log(`the host of instance ${x.instanceId} (process ${x.pid}) hands its conversations over to this one`);
    startRelay(r);
    released(x);
  }
  function reviewHeld() {
    if (closing) return;
    for (const x of [...heldHosts.values()]) {
      if (x.ending) continue;
      /* Relayed: what it leaves is taken on once it has gone (predecessorGone()). */
      if (relay && relay.info.instanceId === x.instanceId) { heldHosts.delete(x.instanceId); continue; }
      if (!relay) {
        const r = relays.findRetiring(d, instanceId);
        if (r && r.instanceId === x.instanceId) { relayHeld(x, r); continue; }
      }
      if (procStart.alive(x.pid, x.start)) continue;
      heldHosts.delete(x.instanceId);
      log(`the host of instance ${x.instanceId} (process ${x.pid}), which held ${x.keys.size} conversation(s) here, has gone; taking on what it left`);
      takeOverLeft().then(() => released(x));
    }
    if (!heldHosts.size && heldTimer) { clearInterval(heldTimer); heldTimer = null; }
  }
  /* Takes on what a host that was held here left, as a host that starts takes on what one that crashed left: its runners
     (runners.js inventory()) and journals (adoptLeft()), the requests that may start a program waiting meanwhile. After
     what was being taken on already, and once the engines are there. */
  function takeOverLeft() {
    const before = leftStopped;
    leftDone = false;
    const work = (async () => {
      await Promise.resolve(before).catch(() => {});
      await configured;
      try {
        const list = runners && typeof runners.inventory === 'function' ? await runners.inventory() : [];
        kept = kept.concat(Array.isArray(list) ? list : []);
      } catch (e) { log(`looking at the runners the host that was held here left: ${e.message}`); }
      try { await adoptLeft(); } catch (e) { log(`taking on what the host that was held here left: ${(e && e.stack) || e}`); }
      /* The folder of that host, ended or exited, and of any other instance whose process is gone, as at a host's start. */
      cleanupInstances();
    })();
    leftStopped = work.then(() => {
      leftDone = true;
      reviewHost();
      handoff.review();
    });
    return leftStopped;
  }
  /* Whether the process of held host `x` is that host still, by its start as its lease or lock names it; on Windows,
     where no start is read, by its command line: this home folder's copy of the host's main.js. Null when that
     cannot be told. */
  async function sameHost(x) {
    const win = (deps.platform || process.platform) === 'win32';
    if (x.start !== null && !win) {
      let s = null;
      try { s = procStart.startOf(x.pid); } catch (_) { s = null; }
      return s === null ? null : s === x.start;
    }
    if (!win) return null;
    let line = null;
    try { line = await (typeof deps.commandLineOf === 'function' ? deps.commandLineOf(x.pid) : commandLineOf(x.pid)); } catch (_) { line = null; }
    if (typeof line !== 'string' || !line.trim()) return null;
    const low = line.toLowerCase();
    return /agent-host[\\/]+main\.js/.test(low) && low.includes(path.resolve(d.base).toLowerCase());
  }

  /* Whether `dir`, a conversation's folder, is not there any more. */
  const folderGone = (dir) => {
    const d = String(dir || '');
    if (!d || !path.isAbsolute(d)) return false;
    try { return !fs.statSync(d).isDirectory(); } catch (e) { return !!e && (e.code === 'ENOENT' || e.code === 'ENOTDIR'); }
  };

  /* `folders` are the opening window's: where a conversation whose own folder is gone goes on (the Codex engine's
     src/engines/codex/missing-cwd.js). One open here already is offered them while its folder is gone. */
  /* `only`, an engine id: the conversation is opened with that engine alone. One the router would give another engine
     (its default, for an id no engine says is its own) is not opened, and the caller hears notFound; so does one that
     engine says it has no conversation of (src/engines/contract.js absent()), with `absent` true. */
  async function openRecord(id, cwd, folders, only = '') {
    const sid = String(id || '');
    const given = Array.isArray(folders) ? folders.map(String).filter(Boolean) : null;
    const notOnly = (engine) => {
      log(`opening ${sid}: it is not ${only}'s here${engine ? `, the router gives it to ${engine}` : ''}`);
      return new EngineError('notFound', `No ${require('../engines/registry').labelOf(only) || only} conversation ${sid} is in the conversation host.`);
    };
    const theOne = (rec) => { if (only && rec && rec.engine !== only) throw notOnly(rec.engine); return rec; };
    for (const rec of records.values()) {
      if (rec.id !== sid) continue;
      theOne(rec);
      if (given && given.length && folderGone(rec.conv.cwd)) {
        await Promise.resolve().then(() => backendOrThrow().session(sid, { folders: given })).catch((e) => log(`the folders of ${sid}: ${(e && e.message) || e}`));
      }
      return rec;
    }
    if (opening.has(sid)) return opening.get(sid).then(theOne);
    /* A host that hands its conversations over one at a time opens none it does not have: the newer host does. */
    if (retiring) throw new HostError('moved', 'The conversation is in the conversation host of a newer build.');
    const p = (async () => {
      const b = backendOrThrow();
      const engine = String((typeof b.ownerOf === 'function' ? await b.ownerOf(sid) : b.engineOf(sid)) || '');
      /* One that engine knows it has no conversation of (contract.js absent()), whichever engine the router gives it: as
         the router's default it would be started as a new conversation of that id. */
      if (only) {
        const own = typeof b.engine === 'function' ? b.engine(only) : null;
        let none = false;
        try { none = !!own && typeof own.absent === 'function' && (await own.absent(sid)) === true; } catch (_) { none = false; }
        if (none) throw Object.assign(notOnly(engine === only ? '' : engine), { absent: true });
      }
      if (only && engine !== only) throw notOnly(engine);
      /* No engine to open it with: none is loaded here, or none says it is its own. */
      if (!engine) {
        log(`opening ${sid}: no engine here owns it`);
        throw new EngineError('notFound', `No engine in the conversation host has conversation ${sid}.`);
      }
      /* One the earlier host still has (retire()) is relayed from it. */
      const holder = relay && relay.alive ? leases.holder(engine, sid) : null;
      if (holder && holder.instanceId === relay.info.instanceId && retiringHolder(holder)) return relayedRecord(sid, engine, cwd);
      try { await lease(engine, sid); } catch (e) {
        /* Held by a host that has begun to hand its conversations over to this one since it was last looked at. */
        const x = e && e.code === 'leaseHeld' && e.detail && !relay ? heldHosts.get(e.detail.instanceId) : null;
        const r = x ? relays.findRetiring(d, instanceId) : null;
        if (!r || r.instanceId !== x.instanceId) throw e;
        relayHeld(x, r);
        return relayedRecord(sid, engine, cwd);
      }
      let conv;
      try {
        conv = await b.session(sid, { ...(cwd ? { cwd } : {}), ...(given ? { folders: given } : {}) });
      } catch (e) {
        leases.release(engine, sid);
        throw e;
      }
      return makeRecord(String(conv.engine || engine), conv);
    })().finally(() => opening.delete(sid));
    opening.set(sid, p);
    return p;
  }

  /* ---------- the conversations an earlier host still has (relay.js) ---------- */

  /* A record of conversation `sid` that the earlier host still has, relayed from it; opened here instead when that host
     has let go of it meanwhile. */
  async function relayedRecord(sid, engine, cwd) {
    const key = keyOf(engine, sid);
    const rl = relay;
    let inner = null;
    try { inner = await earlierInTurn(() => rl.open(sid, cwd)); } catch (e) {
      if (!(e && (e.code === 'moved' || e.code === 'notOpen' || e.code === 'notRunning'))) throw e;
      /* The earlier host has gone: what it left is taken on first (predecessorGone()), so that a program it left
         running goes on here with its conversation (the engine's adopt()), rather than this one opening the
         conversation first and leaving that program to finish unread. The record that taking on made is the one. */
      if (e.code === 'notRunning' || !rl.alive) {
        await rl.taken;
        const had = records.get(key);
        if (had) { log(`${key}: the earlier host has gone; it goes on here as what that host left was taken on`); return had; }
      }
      log(`${key}: the earlier host let go of it as this host asked for it; opening it here`);
      const ops = movedEarly.get(key) || [];
      movedEarly.delete(key);
      const rec = await makeRecord(engine, await openLocalWhenFree(sid, engine, cwd));
      for (const op of ops) rec.journal.noteOp(op);
      return rec;
    }
    const w = relays.wrap(inner, { log: (l) => log(`${key}: ${l}`), leaving: () => !rl.alive || rl.leaving });
    const read = await readRelayed(key, w.conv);
    const rec = await makeRecord(String(inner.engine || engine), w.conv, { relayed: w, read });
    if (movedEarly.has(rec.key)) { const ops = movedEarly.get(rec.key); movedEarly.delete(rec.key); homeRecord(rec.key, ops); }
    /* The earlier host has gone while this record was made (predecessorGone() has gone through the records already). */
    else if (relay !== rl) homeRecord(rec.key);
    else if (rec.historyUnread) rereadRelayed(rec);
    return rec;
  }
  /* `fn()`, a request to the earlier host, once those asked before it have their answers (earlierTurn) and the
     connection to that host is up with nothing ahead of it on the line (relay.js caughtUp()). That host ends a
     connection whose unsent answers grow past its limit (wire.js write()), and one conversation's history can be past
     it alone: any answer it writes behind such a history, before the history has gone out, ends the connection. A
     connection that cannot be had leaves `fn()` to fail as its request does. */
  function earlierInTurn(fn) {
    const rl = relay;
    const run = earlierTurn.then(() => (rl ? rl.caughtUp().catch(() => {}) : undefined)).then(() => fn());
    earlierTurn = run.then(() => {}, () => {});
    return run;
  }
  /* The history of relayed conversation `conv` (history-from.js), read in turn; one the earlier host did not give, as
     its connection dropped, is { events: [], unread: true }, and its record reads it again (rereadRelayed()). */
  async function readRelayed(key, conv) {
    try { return await earlierInTurn(() => historyFrom(conv)); } catch (e) {
      log(`history of ${key}: ${(e && e.message) || e}; it is read again once the earlier host answers`);
      return { events: [], took: () => [], unread: true };
    }
  }
  /* Reads again the history of relayed record `rec`, which the earlier host did not give, and puts a record with it in
     its place, whose windows read it again whole (makeRecord() `from`, as swapRecord() does). Not while it goes on here
     (homing): that reads the conversation whole from its engine. In turn, after the conversations that catch up as the
     connection comes back (earlierInTurn()), whose answers would come after the long one otherwise. */
  function rereadRelayed(rec) {
    if (rec.rereading || !rec.relay || rec.homing || !rec.historyUnread || !relay) return rec.rereading || null;
    const w = rec.relay;
    rec.rereading = (async () => {
      let read;
      try {
        read = await earlierInTurn(() => historyFrom(w.conv));
      } catch (e) {
        log(`history of ${rec.key}: ${(e && e.message) || e}; it is read again once the earlier host answers`);
        return null;
      }
      if (records.get(rec.key) !== rec || rec.relay !== w || rec.homing) { try { read.took(); } catch (_) { /* gone */ } return null; }
      log(`${rec.key}: its history came from the earlier host; its windows read it again whole`);
      try { rec.unsub(); } catch (_) { /* gone */ }
      records.delete(rec.key);
      for (const t of ['idleTimer', 'dueTimer', 'settleTimer', 'moveTimer']) if (rec[t]) { clearTimeout(rec[t]); rec[t] = null; }
      rec.journal.close();
      rec.relay = null;
      return makeRecord(rec.engine, w.conv, { relayed: w, read, from: rec });
    })().finally(() => { rec.rereading = null; });
    return rec.rereading;
  }
  /* What the earlier host listed as it took this host on as its successor, on each connection: each conversation it
     keeps is relayed, and a relayed one whose history it did not give is read again. */
  function relayAll(list) {
    for (const c of Array.isArray(list) ? list : []) {
      const sid = String((c && c.id) || '');
      const engine = String((c && c.engine) || '');
      if (!sid || !engine || records.has(keyOf(engine, sid)) || opening.has(sid)) continue;
      const p = relayedRecord(sid, engine, String(c.cwd || '')).finally(() => opening.delete(sid));
      p.catch((e) => log(`relaying ${keyOf(engine, sid)} from the earlier host: ${(e && e.message) || e}`));
      opening.set(sid, p);
    }
    for (const rec of [...records.values()]) if (rec.relay && rec.historyUnread) rereadRelayed(rec);
  }
  /* Opens conversation `sid` of `engine` here, under this host's lease. */
  async function openLocal(sid, engine, cwd) {
    await configured;
    const b = backendOrThrow();
    await lease(engine, sid);
    try { return await b.session(sid, cwd ? { cwd } : {}); } catch (e) { leases.release(engine, sid); throw e; }
  }
  /* openLocal() once the engine no longer says another program has the conversation open (`elsewhere`, whichever place
     it names: the program the earlier host ran it in, which exits a few seconds after that host let go of it), tried
     every homeStepMs for at most homeWaitMs. */
  async function openLocalWhenFree(sid, engine, cwd) {
    const end = Date.now() + homeWaitMs;
    for (let n = 0; ; n++) {
      try { return await openLocal(sid, engine, cwd); } catch (e) {
        if (!(e && e.code === 'elsewhere') || Date.now() >= end) throw e;
        if (n === 0) log(`${keyOf(engine, sid)}: ${e.message} Opening it once that program has gone, within ${Math.round(homeWaitMs / 1000)} s`);
      }
      await new Promise((r) => setTimeout(r, homeStepMs));
    }
  }
  /* The earlier host left conversation `key` to this one with its program running (its leaveOut()): that program is
     taken on as a host that starts takes on what an earlier one left (runners.js inventory(), adoptLeft()), the
     conversation going on in the record that makes, in the place of the relayed one, whose calls wait meanwhile; after
     what was being taken on already. With no program of it taken on, it opens here as one that moved does
     (homeRecord()). */
  function takeMovedOn(key, ops = []) {
    const rec = records.get(key);
    if (rec && rec.relay) rec.relay.moving(ops);
    const before = leftStopped;
    const work = (async () => {
      await Promise.resolve(before).catch(() => {});
      await configured;
      try {
        const list = runners && typeof runners.inventory === 'function' ? await runners.inventory() : [];
        kept = kept.concat(Array.isArray(list) ? list : []);
      } catch (e) { log(`looking at the runners the earlier host left: ${e.message}`); }
      try { await adoptLeft(); } catch (e) { log(`taking on what the earlier host left: ${(e && e.stack) || e}`); }
      const now2 = records.get(key);
      if (now2 && !now2.relay) {
        for (const op of Array.isArray(ops) ? ops : []) now2.journal.noteOp(op);
        log(`${key}: the earlier host left it with its program running; it goes on here with that program`);
        return;
      }
      log(`${key}: the earlier host left it with its program running, and no program of it was taken on here; opening it here`);
      await homeRecord(key, ops);
    })();
    leftStopped = work.then(() => { reviewHost(); handoff.review(); }, (e) => { log(`${key}: ${(e && e.message) || e}`); });
    return leftStopped;
  }
  /* Opens conversation `key` ({ engine, id, cwd }) of the earlier host here, as homeRecord() opens a relayed one; one
     that cannot be opened within homeWaitMs is unhomed. */
  function openHere(key, u) {
    if (records.has(key) || opening.has(u.id)) return opening.get(u.id) || Promise.resolve(records.get(key));
    const p = (async () => makeRecord(u.engine, await openLocalWhenFree(u.id, u.engine, u.cwd)))().catch((e) => {
      log(`${key}: opening it here after the earlier host let go of it: ${(e && e.message) || e}; a message for it or a window that opens it opens it then`);
      unhomed.set(key, u);
      return null;
    }).finally(() => opening.delete(u.id));
    opening.set(u.id, p);
    return p;
  }
  /* A conversation an earlier host let go of that was not opened here then (unhomed): opened now, for a message
     (module-api.js deliver()); null for any other. */
  async function reopenUnhomed(key) {
    const u = unhomed.get(String(key || ''));
    if (!u) return null;
    log(`${key}: a message came for it; opening it here, as the earlier host let go of it`);
    return openRecord(u.id, u.cwd, undefined, u.engine);
  }
  /* The earlier host let go of conversation `key` for this host: its record goes on with the conversation opened here
     (openLocalWhenFree()). Calls on it meanwhile wait (relay.js wrap() moving()); one that cannot be opened here is
     closed and kept in unhomed, and a window that opens it or a message for it opens it then. */
  function homeRecord(key, ops = []) {
    const rec = records.get(key);
    if (!rec || !rec.relay) {
      const sid = key.slice(key.indexOf(':') + 1);
      if (!rec && opening.has(sid)) movedEarly.set(key, ops);
      /* One this host has no record of yet (the earlier host let it go as this host took it on) opens here now, so that
         a message for it finds it. */
      else if (!rec && relay && key.indexOf(':') > 0) {
        openHere(key, { engine: key.slice(0, key.indexOf(':')), id: sid, cwd: '' }).then((r) => { if (r) for (const op of Array.isArray(ops) ? ops : []) r.journal.noteOp(op); });
      }
      return null;
    }
    if (rec.homing) return rec.homing;
    const w = rec.relay;
    w.moving(ops);
    rec.homing = (async () => {
      const local = await openLocalWhenFree(rec.id, rec.engine, String(rec.conv.cwd || ''));
      const now2 = await swapRecord(rec, local);
      /* A window's message the earlier host took, sent again from now on, is answered as taken (handlers.send). */
      for (const op of Array.isArray(ops) ? ops : []) now2.journal.noteOp(op);
      log(`${key}: the earlier host let go of it; it goes on here`);
      return now2;
    })().catch((e) => {
      log(`${key}: opening it here after the earlier host let go of it: ${(e && e.message) || e}; a message for it or a window that opens it opens it then`);
      unhomed.set(key, { engine: rec.engine, id: rec.id, cwd: String(rec.conv.cwd || '') });
      if (records.get(key) === rec) closeRecord(rec, { why: 'it could not be opened after the earlier host let go of it' });
      return null;
    });
    return rec.homing;
  }
  /* A listing's rows, a conversation this host relays from an earlier host (relay.js) as one of this host's: its
     engine finds it open in that host's program, run by another host than this one, which it names as a place it is
     open in elsewhere (`elsewhere` kind 'other', "the Agent Tower background process", or 'vscode', "another VS Code
     window", src/engines/claude/sessions.js placeOf()); those places are left out, so that the session list does not
     show it as open elsewhere. An agent's own panel (`official`) and the other kinds of place stay. The rows keep the
     engines whose whole list they hold (src/list-wanted.js LISTED). */
  function relayedRows(rows) {
    if (!Array.isArray(rows) || ![...records.values()].some((r) => r.relay)) return rows;
    return require('../list-wanted').carryListed(rows, rows.map((r) => {
      if (!r || typeof r !== 'object' || !r.id || !Array.isArray(r.elsewhere) || !r.elsewhere.length) return r;
      const rec = records.get(keyOf(String(r.engine || ''), String(r.id)));
      if (!rec || !rec.relay) return r;
      const kept = r.elsewhere.filter((e) => !e || e.official || (e.kind !== 'other' && e.kind !== 'vscode'));
      return kept.length === r.elsewhere.length ? r : { ...r, elsewhere: kept };
    }));
  }
  /* The record of conversation `id` while the earlier host still has it, else null. */
  const relayedOf = (id) => {
    if (!relay) return null;
    const sid = String(id || '');
    for (const r of records.values()) if (r.relay && r.id === sid) return r;
    return null;
  };

  async function createRecord(cwd, opts) {
    if (retiring) throw new HostError('moved', 'New conversations start in the conversation host of a newer build.');
    const b = backendOrThrow();
    const conv = await b.createSession(cwd, opts || {});
    const engine = String(conv.engine || b.engineOf(conv.id) || '');
    /* The router marks every conversation it makes with its engine; one it did not mark cannot be leased or kept. */
    if (!engine) {
      log(`a new conversation ${conv.id} names no engine`);
      throw new EngineError('notFound', `The new conversation ${conv.id} names no engine.`);
    }
    try { await lease(engine, String(conv.id)); } catch (e) { log(`the lease of new conversation ${conv.id}: ${e.message}`); }
    return makeRecord(engine, conv);
  }

  /* ---------- the backend ---------- */

  function backendOrThrow() {
    if (!backend) throw new HostError('notConfigured', 'The conversation host has no engines yet.');
    return backend;
  }

  /* A window that connects with other values of the variables OpenCode reads from its environment than OpenCode's
     program started with, as after VS Code started again with another AWS_PROFILE, has OpenCode start again with them
     once no OpenCode conversation runs a turn (chat/src/opencode restartForEnv). The earlier host whose conversations
     this one relays compares it with the OpenCode it runs for them too (earlierOpenCode()). */
  function envForOpenCode(env) {
    if (!env || typeof env !== 'object') return;
    earlierOpenCode('openCodeEnv', { env });
    const e = backend && typeof backend.engine === 'function' ? backend.engine('opencode') : null;
    if (!e || typeof e.restartForEnv !== 'function') return;
    try { e.restartForEnv(env); } catch (err) { log(`OpenCode: comparing a window's environment: ${(err && err.message) || err}`); }
  }

  /*
   * The earlier host whose conversations this one relays runs its own OpenCode for them: the OpenCode options this host
   * takes (`packed`, as a window's restart() gives them) and the windows' environments go to it too, as its
   * openCodeFrom and openCodeEnv requests, and it passes them on to its own earlier host. A host of a build from before
   * those requests answers `unsupported`: the log says so once for that host, and its OpenCode keeps what it has, but
   * for options that changed (`change`), which reach it as its restart() as before.
   */
  function earlierOpenCode(method, params, { change = false } = {}) {
    const rl = relay;
    if (!rl || !rl.alive) return;
    rl.request(method, params).catch((e) => {
      if (!e || e.code !== 'unsupported') { log(`OpenCode: the earlier host taking ${method === 'openCodeEnv' ? "a window's environment" : 'the OpenCode options'}: ${(e && e.message) || e}`); return; }
      if (!rl.saidOld) {
        rl.saidOld = true;
        log('OpenCode: the earlier host takes neither OpenCode\'s options nor a window\'s environment this way; its OpenCode keeps what it has, and changed options reach it as a restart');
      }
      if (change && method === 'openCodeFrom') rl.request('restart', params).catch((err) => log(`OpenCode: the earlier host taking the new options: ${(err && err.message) || err}`));
    });
  }
  const restartEarlier = (packed, change = true) => { if (packed) earlierOpenCode('openCodeFrom', { opencode: packed }, { change }); };
  /* Gives the earlier host, as this host connects to it, the OpenCode options and the window's environment this host
     has, once a window has configured it (openCodeNow()). */
  function syncEarlier() {
    const now = typeof deps.openCodeNow === 'function' ? deps.openCodeNow() : null;
    if (!now) return;
    if (now.packed) restartEarlier(now.packed, false);
    if (now.env) earlierOpenCode('openCodeEnv', { env: now.env });
  }
  /* Whether the earlier host's engine `engine` waits to start its program again with new settings, as its meta says. */
  const earlierWaits = (engine) => { try { return !!relay && relay.alive && typeof relay.restartPending === 'function' && relay.restartPending(engine) === true; } catch (_) { return false; } };
  /* Restart now for engine `engine` (its restartNow()): here, and in the earlier host too while that one waits. */
  async function restartNowAll(engine, e) {
    const rl = relay;
    const there = earlierWaits(engine)
      ? rl.request('engineCall', { engine, name: 'restartNow', args: [] }).then((r) => r === true, (err) => { log(`${engine}: Restart now in the earlier host: ${(err && err.message) || err}`); return false; })
      : Promise.resolve(false);
    const here = Promise.resolve().then(() => e.restartNow()).then((r) => r === true);
    const [a, b] = await Promise.all([here, there]);
    return a || b;
  }

  /* `alone`: the configure noWindowConfigure() gave, with no window. */
  function configure(params, c, { alone = false } = {}) {
    const fromWindow = !alone;
    /* The first window after the engines were loaded without one: its OpenCode options replace the kept ones, which
       OpenCode takes up once no conversation of it runs a turn (its restart()). */
    const takesOver = fromWindow && noWindow.state === 'loaded';
    if (fromWindow) {
      if (noWindowTimer) { clearTimeout(noWindowTimer); noWindowTimer = null; }
      if (noWindow.state !== 'window') noWindow = { state: 'window', at: now() };
    }
    /* The window's environment of its configure before, by which the window's own settings follow it (context.js). */
    if (deps.onConfigure) deps.onConfigure(params || {}, (c && c.env) || null, c ? { pid: c.pid, build: c.build, installed: c.installed, version: c.version } : null, { alone });
    if (c && typeof deps.currentEnv === 'function') c.env = deps.currentEnv() || null;
    /* A window that may set the machine's values configures with other OpenCode options than the ones kept, as after
       the settings changed while no window was connected or a window's restart() did not reach the host: OpenCode takes
       them up as it takes a restart()'s, before the window's environment is compared with what it started from. */
    const newer = backend && !takesOver && typeof deps.openCodeChanged === 'function' ? deps.openCodeChanged() : null;
    if (newer && typeof backend.restart === 'function') {
      log('a window configures with other OpenCode options than the kept ones: OpenCode takes them up');
      Promise.resolve(backend.restart(newer.options)).catch((e) => log(`OpenCode: taking the window's options: ${(e && e.message) || e}`));
      restartEarlier(newer.packed);
    }
    if (backend && takesOver) {
      const oc = params && params.engines && params.engines.opencode ? params.engines.opencode.opencode : null;
      log('a window configures the host that loaded the engines without one: its channels and settings replace the kept ones');
      if (oc && typeof backend.restart === 'function') {
        Promise.resolve().then(() => backend.restart(deps.onRestart ? deps.onRestart(oc) : oc))
          .catch((e) => log(`OpenCode: taking the window's options: ${(e && e.message) || e}`));
      }
    }
    if (backend) { envForOpenCode(c && c.env); return; }
    backend = deps.makeBackend((params && params.engines) || {});
    onConfigured();
    if (adopted && !adopted.started) {
      adopted.started = true;
      adopted.inventory.then(() => adoptLeft()).catch((e) => log(`taking on what an earlier host left: ${(e && e.stack) || e}`)).then(() => {
        /* The OpenCode taken on started from the environment of a window of the earlier host. */
        envForOpenCode(typeof deps.currentEnv === 'function' ? deps.currentEnv() : null);
        adoptedDone();
      });
    }
    /* The events an engine lets windows hear (its remoteEvents). */
    for (const x of backend && typeof backend.engines === 'function' ? backend.engines() : []) {
      const e = typeof backend.engine === 'function' ? backend.engine(x.id) : null;
      for (const name of e && Array.isArray(e.remoteEvents) ? e.remoteEvents : []) {
        if (typeof e[name] !== 'function') continue;
        try { e[name]((...args) => broadcast('engineEvent', { engine: x.id, name, args })); } catch (err) { log(`${x.id} ${name}: ${err.message}`); }
      }
    }
    /* An engine starts waiting to start its program again with new settings, or stops waiting: the windows read it in
       the meta (restartPending). */
    for (const x of backend && typeof backend.engines === 'function' ? backend.engines() : []) {
      const e = typeof backend.engine === 'function' ? backend.engine(x.id) : null;
      if (!e || typeof e.onDidChangeRestart !== 'function') continue;
      try { e.onDidChangeRestart(() => pushMeta()); } catch (_) { /* no change events */ }
    }
    /* An engine's part of Account & usage changed: the windows ask again (accountInfo). */
    for (const x of backend && typeof backend.engines === 'function' ? backend.engines() : []) {
      const e = typeof backend.engine === 'function' ? backend.engine(x.id) : null;
      if (!e || typeof e.onDidChangeAccountInfo !== 'function') continue;
      try { e.onDidChangeAccountInfo(() => broadcast('accountChanged', { engine: x.id })); } catch (_) { /* no change events */ }
    }
    if (backend && typeof backend.onDidChangeSessions === 'function') {
      backendSub = backend.onDidChangeSessions((e) => {
        const sid = e && e.sessionId;
        broadcast('sessionsChanged', sid ? { sessionId: sid, ...(e.released === true ? { released: true } : {}) } : {});
        if (sid) for (const rec of records.values()) if (rec.id === sid) pushSnap(rec);
      });
    }
  }

  /*
   * Loads the engines with no window, with what deps.noWindowConfigure() resolves: { params, incomplete?, folder? },
   * params for configure (the settings a window gave, kept on disk, and the login shell's environment: main.js);
   * { failed: { reason, detail } } when that cannot be had, as when the environment cannot be read; { skip } (or null)
   * when there is nothing to load with. A window that configures meanwhile wins: what came is dropped. Once a window
   * has configured, or the engines are loaded, this does nothing. Resolves the state (noWindow).
   */
  function loadWithoutWindow() {
    if (backend || closing || typeof deps.noWindowConfigure !== 'function') return Promise.resolve({ ...noWindow });
    if (noWindowRun) return noWindowRun;
    const began = now();
    noWindow = { state: 'reading', at: began };
    noWindowRun = Promise.resolve().then(() => deps.noWindowConfigure()).then((r) => {
      if (backend || closing) return;
      if (!r || r.skip) {
        noWindow = { state: 'none', at: now(), reason: String((r && r.skip) || 'nothing') };
        log(`no window configured the host, and it loads no engines without one: ${noWindow.reason}`);
        return;
      }
      if (r.failed) {
        noWindow = { state: 'failed', at: now(), reason: String(r.failed.reason || 'failed'), detail: String(r.failed.detail || '') };
        log(`no window configured the host, and loading the engines without one failed (${noWindow.reason}): ${noWindow.detail}`);
        return;
      }
      const incomplete = Array.isArray(r.incomplete) ? r.incomplete : [];
      configure(r.params || {}, null, { alone: true });
      noWindow = { state: 'loaded', at: now(), incomplete, ...(r.folder ? { folder: String(r.folder) } : {}) };
      const lacking = incomplete.map((x) => `${x.engine}${x.channel ? ` channel "${x.channel}"` : ''}${x.missing ? ` lacks ${x.missing.join(', ')}` : ''}${x.withheld ? ` without its ${x.withheld.join(', ')}` : ''}`);
      log(`no window configured the host: it loaded the engines with the settings a window gave${r.folder ? ` for ${r.folder}` : ''} and the login shell's environment, in ${now() - began} ms${lacking.length ? `; ${lacking.join('; ')}` : ''}`);
    }, (e) => {
      if (backend || closing) return;
      noWindow = { state: 'failed', at: now(), reason: 'error', detail: String((e && e.message) || e) };
      log(`loading the engines without a window: ${(e && e.stack) || e}`);
    }).then(() => { noWindowRun = null; return { ...noWindow }; });
    return noWindowRun;
  }

  /*
   * Offers the runners an earlier host left (kept) to their engines' adopt(children), which resolves
   * { conversations: [{ conv, replaysTurn }], start() }: each conversation gets its record back from its journal, and
   * start() lets the engine read its programs' output on. The engines do this side by side, so that one slow to take
   * its programs on keeps no other engine's conversations waiting. Runners no engine took and journals no conversation
   * came back for are let go of, but for the journals another host that still runs writes (heldBy()): a host whose lock
   * this one took while it did not answer still has those conversations open, and the programs it holds were left to
   * it (runners.js inventory()). They are neither read nor removed; a host that starts after that one has gone removes
   * them.
   */
  async function adoptLeft(onTaken = null) {
    const began = now();
    const folders = new Map();
    /* The journals of the conversations this host has open already (after an earlier host that handed them over one at a
       time has gone, predecessorGone()) are its own. */
    const own = new Set([...records.values()].filter((r) => !r.relay).map((r) => path.basename(journal.folderOf(r.key))));
    const held = new Set();
    for (const f of journal.list()) {
      if (own.has(f)) continue;
      const m = readJson(path.join(d.conversations, f, 'meta.json'));
      const holder = heldBy(m, stamp);
      if (holder) {
        held.add(f);
        log(`leaving the journal of ${(m && m.key) || f} to the host ${holder.instance || 'unknown'} (process ${holder.pid}), which still runs and has not let go of it`);
        const k = String((m && m.key) || '');
        const at = k.indexOf(':');
        noteHeldHost(holder, at > 0 ? k.slice(0, at) : '', at > 0 ? k.slice(at + 1) : '');
        continue;
      }
      if (m && m.key) folders.set(m.key, f);
    }
    const taken = new Set();
    const byEngine = new Map();
    for (const k of kept.splice(0)) { if (!byEngine.has(k.engine)) byEngine.set(k.engine, []); byEngine.get(k.engine).push(k.child); }
    const ids = typeof backend.engines === 'function' ? backend.engines().map((x) => x.id) : [];
    await Promise.all(ids.map((eid) => adoptBy(eid, byEngine, folders, taken)));
    for (const children of byEngine.values()) for (const c of children) c.stop(3000);
    /* A conversation a window opened here while this ran has written its journal (journal.start()) in the folder an
       earlier host's journal of it had, under this host's stamp: that folder is this host's now, as are those of the
       conversations it has open by the time this is done, and only what no host writes goes. */
    const ownNow = new Set([...records.values()].filter((r) => !r.relay).map((r) => path.basename(journal.folderOf(r.key))));
    const writtenHere = (f) => {
      const m = readJson(path.join(d.conversations, f, 'meta.json'));
      return !!(m && m.writer && stamp && m.writer.instance === stamp.instance);
    };
    for (const f of journal.list()) if (!taken.has(f) && !own.has(f) && !held.has(f) && !ownNow.has(f) && !writtenHere(f)) journal.remove(f);
    if (typeof onTaken === 'function') { try { onTaken(); } catch (_) { /* the caller's */ } }
    await goOnCarried();
    log(`took on what an earlier host left in ${now() - began} ms`);
  }

  /*
   * Takes up the messages an earlier host left in carried.json when it handed over (carried.js): each conversation
   * opens here, its record gives each message's fate, and a message whose turn was cut off with the program goes on
   * once, by resuming the turn where the conversation can, else by sending the message again. This runs before the
   * requests that waited for what the earlier host left, an abort among them. A conversation that keeps a queue
   * (queued()) is read once its queue has come (its first `queue` event, QUEUE_READ_MS at most): its program starts
   * what the queue lists by itself.
   */
  async function goOnCarried() {
    const got = carried.take(d, now());
    if (!got) return;
    if (got.stale) {
      log(`an earlier host carried ${got.count} message(s) over ${Math.round(got.age / 1000)} s ago, too long to go on with them`);
      await giveBackStale(got.conversations);
      return;
    }
    log(`an earlier host carried ${got.count} message(s) of ${got.conversations.length} conversation(s) over that no turn had answered`);
    /* The conversations whose turn was cut off after it began to answer, left as they are: told so (resumeCut()). */
    const cut = new Map();
    for (const c of got.conversations) {
      let rec = null;
      try { rec = await openRecord(c.id, c.cwd); } catch (e) { log(`${c.key || c.id}: opening it to go on with what an earlier host carried over: ${(e && e.message) || e}`); continue; }
      /* One the earlier host's conversation held behind its turn (`id`, heldAtClose()) is in no queue: its engine's
         suspend() dropped it. Its row goes first, as goOnTaken() takes such a row away. */
      const queued = c.messages.some((m) => !m.id) ? await queueOf(rec) : [];
      for (const m of c.messages) withdrawHeldThere(rec, m);
      for (const m of c.messages) {
        const fate = carried.fateOf(rec.ring.all(), m, { queued: m.id ? [] : queued });
        const resumes = typeof rec.conv.resumeInterrupted === 'function' && typeof rec.conv.resumable === 'function' && turnOver(rec.conv);
        let end = null;
        if (fate === 'cut' || fate === 'partial') {
          let can = false;
          try { can = resumes && rec.conv.resumable() === true; } catch (_) { can = false; }
          if (can) {
            log(`${rec.key}: the turn of a message an earlier host carried over was cut off with its program; it goes on here`);
            resumedHere.add(rec.key);
            cut.delete(rec.key);
            end = Promise.resolve().then(() => rec.conv.resumeInterrupted()).catch((e) => { log(`${rec.key}: going on with the turn: ${(e && e.message) || e}`); return null; });
          } else if (fate === 'cut') {
            log(`${rec.key}: the turn of a message an earlier host carried over was cut off with its program before it answered; the message is sent again`);
            end = hand(rec, m.text, m.extra).end;
          } else {
            log(`${rec.key}: the turn of a message an earlier host carried over was cut off after it began to answer, and cannot be resumed here; it is left as it is`);
            if (!resumedHere.has(rec.key)) cut.set(rec.key, { key: rec.key, engine: rec.engine, id: rec.id, cwd: String(rec.conv.cwd || c.cwd || '') });
          }
        } else if (fate === 'missing') {
          log(`${rec.key}: a message an earlier host carried over never reached the conversation; it is sent again`);
          end = hand(rec, m.text, m.extra).end;
        } else log(`${rec.key}: a message an earlier host carried over is ${fate === 'answered' ? 'answered already' : fate === 'queued' ? 'in its queue still' : fate === 'later' ? 'followed by another message' : fate === 'failed' ? 'one whose turn failed' : 'not known to have been cut off'}; it is left as it is`);
        if (end && m.op) rec.carriedOps.set(m.op, end.then((x) => ({ end: x || null, taken: true })));
      }
    }
    if (cut.size) resumeCut([...cut.values()], { cause: 'update', at: got.at }).catch((e) => log(`telling the conversations an update cut off: ${(e && e.stack) || e}`));
  }
  /* Of a carried.json too old to go on with (carried.js take() `stale`), the messages an earlier host's conversation held
     behind its turn (`id`, heldAtClose()): no program has them, as its engine's suspend() dropped them, and none is sent
     now, so each row goes as unsent, as on the user's stop. Each such conversation opens here, and the withdrawal goes
     into its record: a page that drew the row gets it as it reads the conversation from this host, and gives the words
     back to its message box (chat/src/ui/chat-panel.js replaceHistory()); a record this host took on with the earlier
     host's journal no longer counts the message as held. */
  async function giveBackStale(list) {
    for (const c of Array.isArray(list) ? list : []) {
      const held = c.messages.filter((m) => typeof m.id === 'string' && m.id);
      if (!held.length) continue;
      let rec = null;
      try { rec = await openRecord(c.id, c.cwd); } catch (e) { log(`${c.key || c.id}: opening it to give back what an earlier host carried over: ${(e && e.message) || e}`); continue; }
      log(`${rec.key}: ${held.length} message(s) held behind its turn in an earlier host, carried over too long ago to be sent; each goes back to its page as not sent`);
      for (const m of held) onEvent(rec, { type: 'userMessageWithdrawn', messageId: m.id, reason: 'unsent' });
    }
  }

  /*
   * Tells each conversation of `list` ([{ key, engine, id, cwd, stop? }]) that stop `stop` cut off its turn: an update
   * ({ cause: 'update', at, from?, to? }, `at` when the earlier host was asked to stop, or when it handed over) or a
   * restart of the machine ({ cause: 'restart', at, stoppedAt, bootAt }, resume-notice.js takeLeft()); an item's own
   * `stop`, of the same cause, stands for `stop` for that one, as the several files one restart left give theirs. Only
   * while agentTower.chat.resumeInterruptedTurns is on, as the windows last wrote it, and once for each conversation and
   * stop (claimResume). Not one whose turn this host went on with (resumedHere), nor one that has gone on since the stop
   * (goneOn()): a message is on its way to it, its record has a message someone sent it after the stop (as what waited
   * behind its turn in the earlier host, sent again here once it is open, goingOn; or its supervisor's message), or a
   * turn that began after the stop in which its agent made a call, thought or said something. What its program does of
   * its own for the stop itself is no going on: the notice of the background task the stop ended, and the reply the
   * program writes itself for the stopped turn. A turn of its own that runs with none of that in it yet is judged once
   * it ends, RESUME_TAKE_MS at most, beside the others. Each opens here first where it is not open. The notice goes as
   * the conversation's own notices do (sendNotice(), where it has one), so that the page draws it as Agent Tower's and
   * the turn it starts is not the user's.
   *
   * A conversation a supervisor of the supervisors' table leads is told too, and so is the supervisor when the stop cut
   * off its own turn. Its lead (src/supervisors/leads.js leadNow()) then gets one supervisor notice for all of the
   * list's conversations it leads (resume-notice.js leadText()): the ones that took the notice, and, with why, the ones
   * that could not be opened, did not take it or had not started its turn within RESUME_TAKE_MS, which the supervisor
   * resumes itself (the supervisor skill). It goes through the host's deliver(), the supervisor opened here first when
   * it is not open (host-messages.js wakeOf()), once the notices have gone; a supervisor that leads some of the list
   * is told of its own stop only after each of those took its notice or did not, so that in the turn that notice starts
   * it finds them going on already. Ones left as they are (gone on, told already) are in no supervisor's notice.
   */
  async function resumeCut(list, stop) {
    const items = (Array.isArray(list) ? list : []).filter((c) => c && c.key && c.id && c.engine);
    if (!items.length || closing) return;
    const what = stop.cause === 'restart' ? 'a restart of this machine' : 'an update of Agent Tower';
    if (!resumeNotice.readSetting(d.base)) {
      log(`${items.length} conversation(s) whose turn ${what} cut off are not told: ${resumeNotice.SETTING} is off`);
      return;
    }
    const table = require('../supervisors/table');
    const skeys = require('../supervisors/keys');
    let st = null;
    try { st = table.state(path.join(deps.shared || require('../files').sharedHome(), 'supervisors')); } catch (_) { st = null; }
    const skOf = (c) => { try { return skeys.keyOf(engineRegistry.sourceIdOf(c.engine), c.id) || ''; } catch (_) { return ''; } };
    /* Its lead supervisor's key in the table, '' for one no supervisor leads. */
    const leadOf = (c) => {
      const sk = skOf(c);
      if (!st || !sk) return '';
      try { return require('../supervisors/leads').leadNow(st.table, st.leads, sk, table.stewardsOf(st.table, sk)) || ''; } catch (_) { return ''; }
    };
    const titleOf = (lead, sk, rec) => String((st && st.table[lead] && st.table[lead].names && st.table[lead].names[sk]) || (rec && rec.conv.title) || '');
    const leads = new Set(items.map(leadOf).filter(Boolean));
    const isLead = (c) => leads.has(skOf(c));
    /* By lead: [{ key, title, reason? }], no reason for one that took the notice. */
    const report = new Map();
    const counts = { resumed: 0, failed: 0, left: 0 };
    const note = (c, rec, reason) => {
      if (reason) counts.failed += 1; else counts.resumed += 1;
      const lead = leadOf(c);
      if (!lead) return;
      if (!report.has(lead)) report.set(lead, []);
      report.get(lead).push({ key: skOf(c), title: titleOf(lead, skOf(c), rec), ...(reason ? { reason } : {}) });
    };
    /* Whether event `ev`, after the stop, is a message someone sent the conversation (a window, another conversation,
       its supervisor, Agent Tower): not one held behind a turn, nor its program's notice of its own background task. */
    const sentTo = (ev) => ev.type === 'userMessage' && ev.held !== true && !(ev.synthetic === true && ev.origin === 'task-notification');
    /* Whether event `ev` of a turn is its agent at work: a call it makes, its thinking, or words of the model's, not those
       its program writes itself (byProgram). */
    const worked = (ev) => ev.type === 'toolCall' || ev.type === 'reasoning' || (ev.type === 'text' && ev.byProgram !== true && String(ev.delta || '').trim() !== '');
    /* How conversation `rec` stands after the stop at `since`: 'on' once it went on since (a message on its way to it,
       one someone sent it, or in a turn that began after the stop, its agent at work), 'turn' while a turn that began
       after the stop runs with none of that in it yet, '' for one that did not go on. What its program does of its own
       for the stop itself is not its going on: the notice of the background task the stop ended, which Claude Code
       takes up with no turn as it goes on from its transcript, and the reply it writes itself for the turn the stop cut
       off ("No response requested."), in a turn of its own. Nor is a turn's start: what the turn holds is. With `ended`,
       the turn that began after the stop is over by its turnEnd, whatever the conversation's status says yet. A turn
       that runs with no start after the stop is one that goes on. */
    const goneOn = (rec, since, ended = false) => {
      if ([...handedAt.values()].some((h) => h.rec === rec) || rec.receipts.size > 0) return 'on';
      let after = false;
      let open = false;
      for (const ev of rec.ring.all()) {
        if (!ev || typeof ev !== 'object') continue;
        if (!after) { if (!(Number(ev.at) > since)) continue; after = true; }
        if (ev.type === 'turnStart') open = true;
        else if (ev.type === 'turnEnd') open = false;
        else if (sentTo(ev) || (open && worked(ev))) return 'on';
      }
      if (turnOver(rec.conv) || (ended && !open)) return '';
      return open ? 'turn' : 'on';
    };
    /* Resolves once the turn that runs in `rec` ends, something in it shows its agent at work or a message comes, or `ms`
       has passed; true when it ended. */
    const turnSettled = (rec, ms) => new Promise((resolve) => {
      let timer = null;
      let heard = null;
      const done = (ended) => {
        if (!heard) return;
        eventListeners.delete(heard);
        heard = null;
        if (timer) clearTimeout(timer);
        resolve(ended);
      };
      heard = (x) => { if (x && x.key === rec.key && x.ev && (x.ev.type === 'turnEnd' || sentTo(x.ev) || worked(x.ev))) done(x.ev.type === 'turnEnd'); };
      eventListeners.add(heard);
      timer = setTimeout(() => done(false), ms);
      if (typeof timer.unref === 'function') timer.unref();
    });
    const takeMs = deps.resumeTakeMs > 0 ? deps.resumeTakeMs : RESUME_TAKE_MS;
    /* Tells `c`: the promise of when it took the notice or did not; null for one left as it is, false for one that could
       not be opened; { later }, the promise of when one whose own turn is waited for is judged and, if so, took the
       notice, kept in an object so that the conversations after it are not told only after it. */
    const tell = async (c) => {
      const s = c.stop && c.stop.cause === stop.cause ? c.stop : stop;
      /* After this, what the conversation does counts as its going on (goneOn()). */
      const since = s.cause === 'restart' ? Number(s.bootAt) || Number(s.at) || 0 : Number(s.at) || 0;
      const name = `${s.cause}-${Math.round(Number(s.at) || 0)}`;
      if (resumedHere.has(c.key)) { log(`${c.key}: its turn went on here; it is not told that ${what} cut it off`); return null; }
      let rec = records.get(c.key);
      if (!rec || rec.relay) {
        try { rec = await openRecord(c.id, c.cwd, undefined, c.engine); } catch (e) {
          const why = String((e && e.message) || e).replace(/\s+/g, ' ').slice(0, 200);
          log(`${c.key}: opening it to tell it that ${what} cut off its turn: ${why}`);
          note(c, null, `it could not be opened in the conversation host: ${why}`);
          return false;
        }
      }
      if (rec.goingOn) await Promise.resolve(rec.goingOn).catch(() => {});
      if (records.get(c.key) !== rec || closing) return null;
      const wentOn = () => { log(`${c.key}: it went on after ${what} cut off its turn; it is not told`); };
      const gone = goneOn(rec, since);
      if (gone === 'on') { wentOn(); return null; }
      if (gone === 'turn') {
        log(`${c.key}: its program runs a turn of its own that began after ${what} cut off its turn, with nothing in it yet that shows it going on; it is judged once that turn ends`);
        /* Counted once it is judged. */
        const later = turnSettled(rec, takeMs).then((ended) => {
          if (records.get(c.key) !== rec || closing) { counts.left += 1; return undefined; }
          if (goneOn(rec, since, ended) === 'on') { wentOn(); counts.left += 1; return undefined; }
          const told = notice(c, s, name, rec);
          if (!told) counts.left += 1;
          return told || undefined;
        });
        return { later };
      }
      return notice(c, s, name, rec);
    };
    /* Sends `c` the notice that stop `s` cut off its turn, once for stop `name`: the promise of when it took the notice
       or did not; null for one told already. */
    const notice = (c, s, name, rec) => {
      if (!claimResume(c.key, name)) { log(`${c.key}: told already that ${what} cut off its turn`); return null; }
      const text = resumeNotice.noticeText(s);
      log(`${c.key}: telling it that ${what} cut off its turn`);
      /* Taken once the turn it begins starts, heard from before it is sent. */
      return new Promise((resolve) => {
        let timer = null;
        const done = (reason) => {
          if (!heard) return;
          eventListeners.delete(heard);
          heard = null;
          if (timer) clearTimeout(timer);
          if (reason) log(`${c.key}: ${reason}`);
          note(c, rec, reason);
          resolve();
        };
        let heard = (x) => { if (x && x.key === rec.key && x.ev && x.ev.type === 'turnStart') done(''); };
        eventListeners.add(heard);
        try {
          const sent = typeof rec.conv.sendNotice === 'function' ? rec.conv.sendNotice(text) : rec.conv.send(text);
          Promise.resolve(sent).then((end) => done(end === null ? 'it did not take the notice' : ''),
            (e) => done(`it did not take the notice: ${String((e && e.message) || e).slice(0, 200)}`));
        } catch (e) { done(`it did not take the notice: ${String((e && e.message) || e).slice(0, 200)}`); }
        if (heard) {
          timer = setTimeout(() => done(`it had not started the turn of the notice ${Math.round(takeMs / 1000)} s after it was sent`), takeMs);
          if (typeof timer.unref === 'function') timer.unref();
        }
      });
    };
    for (const group of [items.filter((c) => !isLead(c)), items.filter(isLead)]) {
      const taking = [];
      for (const c of group) {
        if (closing) return;
        const t = await tell(c);
        if (t && t.later) taking.push(t.later); else if (t) taking.push(t); else if (t === null) counts.left += 1;
      }
      await Promise.all(taking);
    }
    if (closing) return;
    let toldLeads = 0;
    for (const [lead, rows] of report) {
      const p = skeys.parse(lead);
      const api = moduleApi();
      const hk = p ? api.hostKeyOf(p.sourceId, p.sessionId) : '';
      const text = resumeNotice.leadText(stop, { resumed: rows.filter((r) => !r.reason), failed: rows.filter((r) => r.reason), tools: skeys.usesTools(lead) });
      let got = null;
      try {
        got = !hk ? { outcome: 'notReceived', reason: 'its agent does not run in the conversation host' }
          : (await require('./host-messages').wakeOf(api, { inbound: false, log })({ sourceId: p.sourceId, sessionId: p.sessionId })) || await api.deliver(hk, text);
      } catch (e) { got = { outcome: 'notReceived', reason: String((e && e.message) || e).slice(0, 200) }; }
      const ok = !!got && (got.outcome === 'submitted' || got.outcome === 'uncertain');
      if (ok) toldLeads += 1;
      log(`the lead supervisor ${hk || lead} ${ok ? 'is told' : `could not be told (${(got && got.reason) || 'no answer'})`} of ${rows.length} conversation(s) whose turn ${what} cut off`);
    }
    log(`the conversations whose turn ${what} cut off: ${counts.resumed} resumed, ${counts.failed} not resumed, ${counts.left} left as they were; ${toldLeads} lead supervisor(s) told`);
  }
  /* The texts in `rec`'s queue, read after its first `queue` event; [] for a conversation that keeps none, null for one
     whose queue did not come within QUEUE_READ_MS. Whether that event came is the ring's types to tell (ring.js has()),
     so that a conversation over the ring's limit is not read back from its journal as this host takes it over. */
  async function queueOf(rec) {
    if (typeof rec.conv.queued !== 'function') return [];
    const seen = () => rec.ring.has('queue');
    if (!seen()) {
      await new Promise((resolve) => {
        const timer = setTimeout(done, QUEUE_READ_MS);
        function done() { clearTimeout(timer); eventListeners.delete(heard); resolve(); }
        function heard(x) { if (x && x.key === rec.key && x.ev && x.ev.type === 'queue') done(); }
        eventListeners.add(heard);
      });
      if (!seen()) return null;
    }
    let q = null;
    try { q = await rec.conv.queued(); } catch (_) { return null; }
    const items = Array.isArray(q) ? q : q && Array.isArray(q.items) ? q.items : [];
    return items.map((x) => String((x && x.text) || ''));
  }

  /* The journal kept in `folder` for conversation entry `x` of an engine's adopt(): cut after its mark (resumesAt) or at
     the turn it tells again (replaysTurn), else as it is; null when it cannot be read. */
  function loadTaken(folder, x, key) {
    const mark = x.resumesAt && typeof x.resumesAt === 'object' && Number.isSafeInteger(x.resumesAt.seq) ? x.resumesAt : null;
    if (mark && x.replaysTurn) log(`${key}: its engine gives both where it goes on from and a turn it tells again; it goes on from where it was checkpointed`);
    if (mark) {
      const got = journal.load(folder, { cutAfter: { epoch: String(mark.epoch || ''), seq: mark.seq }, epoch: `${instanceId}.${++gen}` });
      if (!got || !got.unplaced) {
        if (got && got.cut) log(`${key}: the earlier host logged events after its program was last checkpointed; they are dropped and its engine tells them again`);
        return got;
      }
      log(`${key}: where its program was last checkpointed does not place in the journal the earlier host kept; ${x.replaysTurn ? 'the turn it runs is told again' : 'the journal goes on as it is, and what came after that checkpoint may show twice'}`);
    }
    return journal.load(folder, x.replaysTurn ? { cutAt: String(x.replaysTurn), epoch: `${instanceId}.${++gen}` } : {});
  }

  /* Engine `eid`'s part of adoptLeft(): its runners (taken out of byEngine at once), and the records of the conversations
     it takes on from their journals (folders, by key), whose folders go into `taken`. */
  async function adoptBy(eid, byEngine, folders, taken) {
    const e = typeof backend.engine === 'function' ? backend.engine(eid) : null;
    const engineBegan = now();
    const children = byEngine.get(eid) || [];
    byEngine.delete(eid);
    if (!e || typeof e.adopt !== 'function') { for (const c of children) c.stop(3000); return; }
    let r = null;
    try { r = await e.adopt(children); } catch (err) { log(`${eid} did not take on what an earlier host left: ${(err && err.message) || err}`); for (const c of children) c.stop(3000); return; }
    let n = 0;
    for (const x of (r && Array.isArray(r.conversations) ? r.conversations : [])) {
      const conv = x && x.conv ? x.conv : x;
      if (!conv || !conv.id) continue;
      const key = keyOf(eid, String(conv.id));
      const folder = folders.get(key);
      const saved = folder ? loadTaken(folder, x, key) : null;
      /* What the journal now has from the earlier host is told again by the engine only past the mark. */
      const tells = !!x.replaysTurn || !!(saved && saved.cut);
      if (folder) taken.add(folder);
      /* Without its journal, an idle one reads its history from the engine's record. */
      if (!saved && turnOver(conv) && typeof conv.reload === 'function') { try { await conv.reload(); } catch (err) { log(`reading ${key} again: ${(err && err.message) || err}`); } }
      try { await lease(eid, String(conv.id)); } catch (err) { log(`the lease of ${key}: ${err.message}`); }
      /* One this host relayed from an earlier host that has gone goes on in that record's place. */
      const prev = records.get(key);
      let rec;
      if (prev && prev.relay) rec = await swapRecord(prev, conv, { saved }); else rec = await makeRecord(eid, conv, { saved });
      /* A turn the journal shows begun that the engine does not run: its message never reached the program. */
      const open = saved && !tells && turnOver(conv) ? openTurnOf(saved.events) : '';
      if (open) onEvent(rec, { type: 'turnEnd', turnId: open, reason: 'error', at: now(), error: { kind: 'unavailable', message: 'The background process stopped before this message reached the agent. Send it again.' } });
      n += 1;
    }
    log(`${eid} took on ${n} conversation(s) and ${children.length} program(s) an earlier host left`);
    log(`${eid} took ${now() - engineBegan} ms to take on what an earlier host left`);
    if (r && typeof r.start === 'function') { try { r.start(); } catch (err) { log(`${eid} could not go on reading its programs: ${(err && err.message) || err}`); } }
  }

  /* The turnId of the last turn `events` ([{ ev }]) begin and do not end, or ''. */
  function openTurnOf(events) {
    for (let i = events.length - 1; i >= 0; i--) {
      const ev = events[i].ev;
      if (ev && ev.type === 'turnEnd') return '';
      if (ev && ev.type === 'turnStart') return String(ev.turnId || '');
    }
    return '';
  }

  /* What a window reads without asking: each engine's abilities and whether it waits for the turns running to end
     before it starts its program again with new settings (`restartPending`, its restartState()), OpenCode's running
     program, the engines loaded. */
  function metaOf() {
    if (!backend) return { engines: [], caps: {}, info: null, fallback: '' };
    const engines = typeof backend.engines === 'function' ? backend.engines() : [];
    const caps = {};
    for (const x of engines) {
      const e = typeof backend.engine === 'function' ? backend.engine(x.id) : null;
      const ask = (name, method) => { try { return !!e && (typeof e[name] === 'function' ? e[name]() === true : typeof e[method] === 'function'); } catch (_) { return false; } };
      const names = (list) => (e && Array.isArray(e[list]) ? e[list].filter((n) => typeof n === 'string' && typeof e[n] === 'function') : []);
      let restartPending = false;
      try { restartPending = !!e && typeof e.restartState === 'function' && !!(e.restartState() || {}).pending; } catch (_) { restartPending = false; }
      /* The earlier host's, for the conversations this host relays from it. */
      if (!restartPending) restartPending = earlierWaits(x.id);
      caps[x.id] = { canRename: ask('canRename', 'renameSession'), canFork: ask('canFork', 'forkSession'), canForkBefore: ask('canForkBefore', 'forkBefore'), canRewind: ask('canRewind', 'rewindStage'),
        rewindModes: !!e && typeof e.rewindModes === 'function', canTemporary: ask('canTemporary', 'deleteTemporary'), remoteCalls: names('remoteCalls'), remoteEvents: names('remoteEvents'),
        restartPending };
    }
    let info = null;
    try { info = typeof backend.info === 'function' ? backend.info() : null; } catch (_) { info = null; }
    const ids = engines.map((x) => x.id);
    return { engines: engines.map((x) => ({ id: x.id, label: x.label, loginArgs: x.loginArgs || [] })), caps, info: info || null, fallback: ids.includes('opencode') ? 'opencode' : ids[0] || '' };
  }
  function pushMeta() {
    const m = metaOf();
    const j = JSON.stringify(m);
    if (j === metaJson) return;
    metaJson = j;
    broadcast('meta', m);
    tellEarlier();
  }
  /* Tells the earlier host whether this one runs an OpenCode program of its own (retire() leavesNow()), in turn with
     the histories read there (earlierInTurn()): it changes as a window configures this host, whenever that is. */
  let toldOpenCode = null;
  function tellEarlier() {
    if (!relay || !relay.alive) return;
    const runs = runsOpenCode();
    if (runs === toldOpenCode) return;
    toldOpenCode = runs;
    const rl = relay;
    earlierInTurn(() => rl.request('successorState', { opencode: runs })).catch(() => { toldOpenCode = null; });
  }
  const runsOpenCode = () => {
    let info = null;
    try { info = backend && typeof backend.info === 'function' ? backend.info() : null; } catch (_) { info = null; }
    return !!(info && info.pid);
  };

  /* ---------- requests ---------- */

  const handlers = {
    configure(p, c) {
      /* The window's first folder, for the work that runs in it with its environment (windowEnvFor). */
      if (c && p && typeof p.folder === 'string' && path.isAbsolute(p.folder)) c.firstFolder = p.folder;
      /* The environment it sent, for a host whose engines' contexts keep none (deps.currentEnv). */
      if (c && p && p.env && typeof p.env === 'object') c.sentEnv = p.env;
      configure(p, c);
      return { ok: true };
    },
    async engineCall(p) {
      const b = backendOrThrow();
      const e = typeof b.engine === 'function' ? b.engine(String((p && p.engine) || '')) : null;
      const name = String((p && p.name) || '');
      if (!e || !Array.isArray(e.remoteCalls) || !e.remoteCalls.includes(name) || typeof e[name] !== 'function') {
        throw new HostError('unsupported', `The ${String((p && p.engine) || '')} engine has no ${name}() for windows.`);
      }
      /* One on a conversation the earlier host still has is that host's to make. */
      if (relayedOf((Array.isArray(p.args) ? p.args : [])[0])) return relay.request('engineCall', p);
      /* A temporary conversation no window shows any more is let go of before it is deleted (unshown.js). */
      if (name === 'deleteTemporary') await letGoToDelete(String(p.engine || ''), (Array.isArray(p.args) ? p.args : [])[0]);
      if (name === 'restartNow') return restartNowAll(String(p.engine || ''), e);
      const r = await e[name](...(Array.isArray(p.args) ? p.args : []));
      return r === undefined ? null : r;
    },
    async convCall(p) {
      const rec = recordOrThrow(p && p.key);
      const name = String((p && p.name) || '');
      const c = rec.conv;
      if (!Array.isArray(c.remoteCalls) || !c.remoteCalls.includes(name) || typeof c[name] !== 'function') {
        throw new HostError('unsupported', `This conversation has no ${name}() for windows.`);
      }
      /* An interrupt stops the turn as abort() does (OpenCode's, chat/src/opencode/index.js interrupt()). */
      if (name === 'interrupt') rec.abortAt = now();
      try {
        const r = await c[name](...(Array.isArray(p.args) ? p.args : []));
        return r === undefined ? null : r;
      } finally { pushSnap(rec); }
    },
    listSessions(p, c) {
      const opts = (p && p.opts) || {};
      const env = (c && c.env) || null;
      /* The window's folders, as its list names them. */
      if (c && Array.isArray(opts.folders)) c.folders = opts.folders.filter((f) => typeof f === 'string' && path.isAbsolute(f)).slice(0, 64);
      return listings.run(listingKey(c, opts), () => withEnv(env, () => backendOrThrow().listSessions(opts)), laneOf(opts)).then(relayedRows);
    },
    async createSession(p, c) { const rec = await createRecord(String((p && p.cwd) || ''), p && p.opts); if (c && c.env) rec.env = c.env; return recordOut(rec); },
    /* A conversation opened again from another window goes on with that window's environment. */
    async open(p, c) { const rec = await openRecord(p && p.id, p && p.cwd, p && p.folders); if (c && c.env) rec.env = c.env; return recordOut(rec); },
    attach(p, c) {
      const rec = recordOrThrow(p && p.key);
      const since = Number(p && p.since) || 0;
      const same = p && p.epoch === rec.epoch;
      const tail = same && since > 0 ? rec.ring.since(since) : null;
      /* The windows already attached hear of a change first; this one gets the snap with its answer. */
      pushSnap(rec);
      const out = { epoch: rec.epoch, seq: rec.ring.seq, snap: snapOf(rec), full: !tail, events: tail || rec.ring.all(), pending: rec.journal.pending().open,
        work: [...rec.work.values()] };
      if (!rec.clients.has(c)) rec.attachedAt.set(c.nonce, { at: now(), copiesOnly: true });
      rec.clients.add(c);
      c.records.add(rec);
      rec.shown = true;
      noteState(rec);
      if (rec.historyLost) setImmediate(() => recoverHistory(rec));
      return out;
    },
    detach(p, c) {
      const rec = records.get(String((p && p.key) || ''));
      if (rec) { letGoOf(rec, c); rec.clients.delete(c); c.records.delete(rec); noteState(rec); windowLeft(rec); }
      return true;
    },
    send(p, c) {
      const rec = recordOrThrow(p && p.key);
      const op = typeof p.op === 'string' && p.op ? p.op : '';
      /* Sent before anything else, so that the window can drop the copy of the message it keeps until a host has it. */
      if (c && op) send(c, { method: 'received', params: { key: rec.key, op } });
      if (op && rec.ops.has(op)) { log(`${rec.key}: message ${op} came again from a window; it has the answer of the first`); return rec.ops.get(op); }
      /* A message an earlier host carried over (goOnCarried()): answered with the end of that turn. */
      if (op && rec.carriedOps.has(op)) { log(`${rec.key}: message ${op} came again from a window; an earlier host carried it over, and this one went on with it`); return rec.carriedOps.get(op); }
      /* A message an earlier host took: answered with the end of the turn that runs, if one does, not sent again; with
         none, `taken` says it was taken. */
      if (op && rec.journal.hasOp(op)) {
        log(`${rec.key}: message ${op} came again from a window; an earlier host took it, so it is not sent again`);
        return turnOver(rec.conv) ? { end: null, taken: true } : new Promise((resolve) => rec.endWaiters.push((end) => resolve({ end: end || null, taken: true })));
      }
      /* One an earlier host said the conversation took (`taken`), whose conversation this host opened anew (its engine
         cannot suspend, so the turn stopped with that host): over and taken, not sent again. */
      if (op && p.again === true && !rec.relay) { log(`${rec.key}: message ${op} came again from a window, which an earlier host said it took; not sent again`); return { end: null, taken: true }; }
      /* A copy of a message from another window that let go of the conversation right after the host had it, sent by a
         window of an earlier build under an id of its own (KEPT_FOR_MS): answered as that one is, not sent again. */
      const hash = c ? wordsHash(p.text, p.extra) : '';
      const was = c && p.again !== true ? keptCopy(rec, c, hash) : null;
      if (was) {
        log(`${rec.key}: message ${op || '(no id)'} came from a window with the words of ${was.op || 'a message'} from a window that let go right after sending it; it has the answer of that one`);
        if (op) { rec.ops.set(op, was.answer); while (rec.ops.size > OPS_KEPT) rec.ops.delete(rec.ops.keys().next().value); }
        return was.answer;
      }
      /* The message's length and parts only, never its words. */
      const parts = p.extra && typeof p.extra === 'object' ? Object.keys(p.extra).filter((k) => Array.isArray(p.extra[k]) ? p.extra[k].length : !!p.extra[k]) : [];
      log(`${rec.key}: message ${op || '(no id)'} from a window, ${String(p.text || '').length} characters${parts.length ? ` with ${parts.join(', ')}` : ''}`);
      const extra = p.extra && typeof p.extra === 'object' && Object.keys(p.extra).length ? p.extra : undefined;
      rec.lastActiveAt = now();
      /* The message counts as this host's once the conversation took it, or may have (src/delivery-receipt.js), so
         that a window sends it again to the next host when this one stopped before the conversation took it; such a
         message is answered as `stopping`. The window hears `taken` then, before the turn's end, so that it marks the
         message `again` if it has to send it to a next host, which does not send it to the agent a second time. The
         journal notes it and the window hears it within the event by which the conversation took it, ahead of every
         event of the conversation after that one: a window that has any of those as the host dies has heard `taken`,
         and the journal a next host takes on has the message from then on. */
      const got = hand(rec, String(p.text || ''), extra, op, p.again === true, (x) => {
        if (!(x.taken || x.unsure) || !op) return;
        rec.journal.noteOp(op);
        if (c) send(c, { method: 'taken', params: { key: rec.key, op } });
      });
      /* For carryNow(), which names it among the messages a hand-over leaves. */
      got.op = op;
      const never = new Promise(() => {});
      /* An end of nothing (null, or none at all) comes with `taken` when the receipt says the conversation took it. */
      const r = Promise.race([got.end.then((end) => (end ? { end } : got.done.then((x) => ({ end: null, ...(x.taken ? { taken: true } : {}) })))),
        got.done.then((x) => (!x.taken && !x.unsure && x.reason === STOPPING ? Promise.reject(new HostError('stopping', 'the conversation host is stopping')) : never))]);
      if (op) {
        rec.ops.set(op, r);
        while (rec.ops.size > OPS_KEPT) rec.ops.delete(rec.ops.keys().next().value);
      }
      if (c) {
        rec.fromWindows.push({ hash, at: now(), client: c.nonce, op, answer: r, leftAt: 0 });
        if (rec.fromWindows.length > SENT_KEPT) rec.fromWindows.splice(0, rec.fromWindows.length - SENT_KEPT);
      }
      return r;
    },
    abort(p) { const rec = recordOrThrow(p && p.key); rec.abortAt = now(); rec.conv.abort(); return true; },
    async setModel(p) {
      const rec = recordOrThrow(p && p.key);
      if (p && p.how && typeof p.how === 'object') await rec.conv.setModel(p.model, p.how); else await rec.conv.setModel(p.model);
      return true;
    },
    preferEffort(p) { const rec = recordOrThrow(p && p.key); if (typeof rec.conv.preferEffort === 'function') rec.conv.preferEffort(p.value); return true; },
    async setOption(p) {
      const rec = recordOrThrow(p && p.key);
      if (typeof rec.conv.setOption !== 'function') throw new HostError('unsupported', 'This agent has no settings for a conversation.');
      /* `forNew` false: a change for this conversation alone, which an engine does not save for new conversations. */
      const o = { ...(p.confirmed === true ? { confirmed: true } : {}), ...(p.forNew === false ? { forNew: false } : {}) };
      if (Object.keys(o).length) await rec.conv.setOption(p.id, p.value, o);
      else await rec.conv.setOption(p.id, p.value);
      return true;
    },
    /* First come, first served: false when the request is no longer open, answered from another window maybe. The
       words of a Deny go on as a string; with the input an allow changes (a part of an edit accepted) they go as
       { message, input } (src/engines/contract.js). */
    respondPermission(p) {
      const rec = recordOrThrow(p && p.key);
      const f = typeof rec.conv.respondPermission === 'function' ? rec.conv.respondPermission : rec.conv.respond;
      const input = p.input && typeof p.input === 'object' && !Array.isArray(p.input) ? p.input : null;
      const words = typeof p.message === 'string' ? p.message : undefined;
      const destination = typeof p.destination === 'string' && p.destination ? p.destination.slice(0, 40) : '';
      const read = p.readToEnd === true;
      const esc = p.byEscape === true;
      const more = input || destination || read || esc ? [{ ...(words !== undefined ? { message: words } : {}), ...(input ? { input } : {}), ...(destination ? { destination } : {}),
        ...(read ? { readToEnd: true } : {}), ...(esc ? { byEscape: true } : {}) }]
        : words !== undefined ? [words] : [];
      return typeof f === 'function' ? f.call(rec.conv, p.requestId, p.decision, ...more) === true : false;
    },
    async runInBackground(p) {
      const rec = recordOrThrow(p && p.key);
      return typeof rec.conv.runInBackground === 'function' ? rec.conv.runInBackground(String(p.toolId || '')) : 'notFound';
    },
    async commandOutput(p) {
      const rec = recordOrThrow(p && p.key);
      return typeof rec.conv.commandOutput === 'function' ? rec.conv.commandOutput(String(p.toolId || '')) : null;
    },
    async contextUsage(p) {
      const rec = recordOrThrow(p && p.key);
      return typeof rec.conv.contextUsage === 'function' ? rec.conv.contextUsage({ estimate: p.estimate === true }) : null;
    },
    /* A side question: a window's AbortSignal stays in its process, so the host keeps one of its own for each
       conversation, which cancelSideQuestion aborts. */
    async sideQuestion(p) {
      const rec = recordOrThrow(p && p.key);
      if (typeof rec.conv.sideQuestion !== 'function') return { error: 'This agent has no side questions.', code: 'failed' };
      if (rec.sideAsking) rec.sideAsking.abort();
      const ctl = new AbortController();
      rec.sideAsking = ctl;
      try {
        return await rec.conv.sideQuestion(String(p.question || ''), { history: Array.isArray(p.history) ? p.history : [], signal: ctl.signal });
      } finally { if (rec.sideAsking === ctl) rec.sideAsking = null; }
    },
    async cancelSideQuestion(p) {
      const rec = recordOrThrow(p && p.key);
      if (rec.sideAsking) rec.sideAsking.abort();
      return true;
    },
    async pauseSuggestions(p) {
      const rec = recordOrThrow(p && p.key);
      if (typeof rec.conv.pauseSuggestions === 'function') rec.conv.pauseSuggestions(p.paused === true);
      return true;
    },
    async start(p) {
      const rec = recordOrThrow(p && p.key);
      if (typeof rec.conv.start !== 'function') return false;
      try { await rec.conv.start(); } finally { pushSnap(rec); }
      return true;
    },
    async stopBackground(p) {
      const rec = recordOrThrow(p && p.key);
      if (typeof rec.conv.stopBackground !== 'function') return { ok: false, said: 'This agent cannot stop it from here.' };
      const r = await rec.conv.stopBackground(String((p && p.id) || ''));
      return { ok: !!(r && r.ok === true), said: String((r && r.said) || '') };
    },
    respondQuestion(p) {
      const rec = recordOrThrow(p && p.key);
      return typeof rec.conv.respondQuestion === 'function' ? rec.conv.respondQuestion(p.requestId, p.answer) === true : false;
    },
    async queued(p) {
      const rec = recordOrThrow(p && p.key);
      const c = rec.conv;
      const list = typeof c.takeBack === 'function' && typeof c.queued === 'function' ? await c.queued() : typeof c.waiting === 'function' ? await c.waiting() : [];
      return Array.isArray(list) ? list : [];
    },
    async takeBack(p) {
      const rec = recordOrThrow(p && p.key);
      const messageId = String((p && p.messageId) || '');
      if (typeof rec.conv.takeBack === 'function') return (await rec.conv.takeBack(messageId)) === true;
      return typeof rec.conv.takeBackWaiting === 'function' ? (await rec.conv.takeBackWaiting(messageId)) === true : false;
    },
    async sendNow(p) {
      const rec = recordOrThrow(p && p.key);
      return typeof rec.conv.sendNow === 'function' ? (await rec.conv.sendNow(String((p && p.messageId) || ''))) === true : false;
    },
    async sendOne(p) {
      const rec = recordOrThrow(p && p.key);
      return typeof rec.conv.sendOne === 'function' ? (await rec.conv.sendOne(String((p && p.messageId) || ''))) === true : false;
    },
    checkBackground(p) { const rec = recordOrThrow(p && p.key); if (typeof rec.conv.checkBackground === 'function') rec.conv.checkBackground(); return true; },
    async reload(p, c) {
      const rec = recordOrThrow(p && p.key);
      if (typeof rec.conv.reload !== 'function') throw new HostError('unsupported', "This agent doesn't support reloading a conversation.");
      const events = await rec.conv.reload();
      startAgain(rec, events, c);
      return { epoch: rec.epoch, seq: rec.ring.seq, events: rec.ring.all() };
    },
    async history(p) {
      const rec = recordOrThrow(p && p.key);
      if (typeof rec.conv.history !== 'function' || !Number.isInteger(p.before) || p.before < 0) throw new HostError('unsupported', "This agent doesn't read a conversation's earlier turns.");
      const events = await rec.conv.history({ before: p.before });
      return { events: Array.isArray(events) ? events : [] };
    },
    async call(p) {
      const name = String((p && p.name) || '');
      if (!CALLS.includes(name)) throw new HostError('unsupported', `The conversation host has no ${name}().`);
      const b = backendOrThrow();
      const args = Array.isArray(p.args) ? p.args : [];
      /* One on a conversation the earlier host still has is that host's to make. */
      const relayed = name !== 'sessionStore' ? relayedOf(args[0]) : null;
      if (relayed) {
        const r = await relay.request('call', p);
        if (name === 'deleteSession' && records.get(relayed.key) === relayed) closeRecord(relayed, { why: 'the conversation was deleted' });
        return r;
      }
      if (name === 'deleteSession') {
        const id = String(args[0] || '');
        for (const rec of [...records.values()]) if (rec.id === id) closeRecord(rec, { abort: true, why: 'the conversation was deleted' });
      }
      if (typeof b[name] !== 'function') throw new HostError('unsupported', `The agent backend has no ${name}().`);
      const r = await b[name](...args);
      /* A session store is a set of calls (the window tests' fake backend keeps one); `store` answers them. */
      if (name === 'sessionStore') return r && typeof r === 'object' ? { store: Object.keys(r).filter((k) => typeof r[k] === 'function') } : null;
      return r === undefined ? null : r;
    },
    async store(p) {
      const b = backendOrThrow();
      const s = typeof b.sessionStore === 'function' ? await b.sessionStore() : null;
      const name = String((p && p.name) || '');
      if (!s || typeof s[name] !== 'function') throw new HostError('unsupported', `The session store has no ${name}().`);
      const r = await s[name](...(Array.isArray(p.args) ? p.args : []));
      return r === undefined ? null : r;
    },
    isChild(p) {
      const b = backendOrThrow();
      const out = {};
      for (const id of Array.isArray(p && p.ids) ? p.ids.slice(0, 500) : []) { try { out[id] = b.isChild(String(id)) === true; } catch (_) { out[id] = false; } }
      return out;
    },
    async ownerOf(p) {
      const b = backendOrThrow();
      return String(typeof b.ownerOf === 'function' ? await b.ownerOf(String((p && p.id) || '')) : '');
    },
    async program(p) {
      const list = typeof backendOrThrow().engines === 'function' ? backend.engines() : [];
      const e = list.find((x) => x.id === (p && p.engine));
      return e ? String((await e.program()) || '') : '';
    },
    async restart(p) {
      const b = backendOrThrow();
      const next = deps.onRestart ? deps.onRestart(p && p.opencode) : (p && p.opencode) || {};
      restartEarlier(p && p.opencode);
      if (typeof b.restart === 'function') await b.restart(next);
      return true;
    },
    /* From the newer host that relays this one's conversations (earlierOpenCode()): the OpenCode options it took, which
       OpenCode here starts again with as for a window's restart() when they differ from the ones kept (openCodeOffered),
       and the environment of a window that configured it, compared as a window's of this host would be. Each goes on to
       this host's own earlier host. */
    openCodeFrom(p) {
      const packed = p && p.opencode && typeof p.opencode === 'object' ? p.opencode : null;
      const next = packed && typeof deps.openCodeOffered === 'function' ? deps.openCodeOffered(packed) : null;
      restartEarlier(packed, !!next);
      if (next && backend && typeof backend.restart === 'function') {
        log('the newer host gives other OpenCode options than the kept ones: OpenCode takes them up');
        Promise.resolve(backend.restart(next)).catch((e) => log(`OpenCode: taking the newer host's options: ${(e && e.message) || e}`));
      }
      return { taken: !!next };
    },
    openCodeEnv(p) {
      envForOpenCode(p && p.env && typeof p.env === 'object' ? p.env : null);
      return true;
    },
    async info(p) {
      const rec = recordOrThrow(p && p.key);
      if (typeof rec.conv.info !== 'function') return null;
      const rows = await rec.conv.info();
      return Array.isArray(rows) ? rows : null;
    },
    accountInfo(p) {
      const b = backendOrThrow();
      const e = typeof b.engine === 'function' ? b.engine(String((p && p.engine) || '')) : null;
      if (!e || typeof e.accountInfo !== 'function') return null;
      const r = e.accountInfo(String((p && p.sessionId) || ''));
      return r === undefined ? null : r;
    },
    conversations() {
      return [...records.values()].filter((rec) => !standsBy(rec)).map((rec) => {
        const o = { key: rec.key, id: rec.id, engine: rec.engine, title: String(rec.conv.title || ''), cwd: String(rec.conv.cwd || ''), state: stateOf(rec), attached: rec.clients.size,
          keeps: keepsAll(rec) };
        if (!o.keeps && resendsHeld(rec)) o.resends = true;
        if (o.state === 'waiting') o.waitingFor = waitingOf(rec.conv);
        return o;
      });
    },
    stop(p) {
      const n = records.size;
      /* The user's own stop says so (`by` 'user'); any other, from a newer build's host (stopEarlier()) or a sender of a
         build from before `by`, is taken as an update's, which leaves the messages held behind a turn to the host that
         asked (heldAtClose()). */
      const users = !!p && p.by === 'user';
      /* The earlier host whose conversations this one relays stops too, for the same one. */
      if (relay) relay.request('stop', { by: users ? 'user' : 'update' }).catch((e) => log(`stopping the earlier host: ${(e && e.message) || e}`));
      setImmediate(() => { stopTurns().then(() => close({ byUser: true, givesBack: users })); });
      return { stopped: n };
    },
    letGo(p) {
      const id = String((p && p.id) || '');
      const recs = [...records.values()].filter((r) => r.id === id);
      /* One a window that uses this host is opening counts as shown. */
      if (id && opening.has(id)) return { outcome: 'shown' };
      if (!id || !recs.length) return { outcome: 'notOpen' };
      if (recs.some((r) => r.clients.size)) return { outcome: 'shown' };
      const later = [];
      for (const rec of recs) {
        if (letGoNow(rec)) { log(`closing ${rec.key}: ${LET_GO}`); closeRecord(rec, { why: LET_GO }); } else { rec.letGo = true; later.push(rec); reviewLetGo(rec); }
      }
      if (!later.length) return { outcome: 'released' };
      log(`${later.map((r) => r.key).join(', ')}: a window waits for this host to let go of it, once it is idle`);
      /* One that does nothing is kept only for a turn its program may begin for work that ended: its work goes on. */
      const st = stateOf(later[0]);
      return { outcome: 'later', state: st === 'stopped' ? 'background' : st };
    },
    peek(p) {
      const rec = [...records.values()].find((r) => r.id === String((p && p.id) || ''));
      return rec ? { key: rec.key, events: rec.ring.all(), state: stateOf(rec) } : null;
    },
    yield(p, c) {
      if (!capabilities.includes('yield')) throw new HostError('unsupported', 'no such request: yield');
      const o = p || {};
      if (o.now === true) return { yielding: handoff.want({ now: true }) };
      /* A window from before builds were compared sends no install stamp or version; its hello had the version. */
      const theirs = { build: o.build, at: o.loadedAt, installed: o.installed, version: typeof o.version === 'string' ? o.version : (c && c.version) || '' };
      if (!newer(theirs, { build: self.build, at: buildAt, installed: self.installed, version: self.version })) return { yielding: false, refused: 'notNewer' };
      const each = o.each === true && capabilities.includes('handsOverEach');
      if (retiring) return { yielding: true, each: true };
      /* While an earlier host still hands its conversations over to this one, the request waits for it to have gone. */
      if (relay) {
        if (!wantedLater) log(`a window of build ${String(o.build || 'unknown')} asks the host to hand over; that waits until the earlier host has handed over all it has`);
        wantedLater = { build: o.build, loadedAt: o.loadedAt, each };
        handingTo(o.build);
        if (!each) handoff.want({ build: o.build, loadedAt: o.loadedAt });
        return { yielding: false };
      }
      if (each) {
        log(`a window of build ${String(o.build || 'unknown')} asks the host to hand its conversations over one at a time`);
        retire({ build: o.build, loadedAt: o.loadedAt });
        return { yielding: true, each: true };
      }
      if (!handoff.wanted) log(`a window of build ${String(o.build || 'unknown')} asks the host to hand over`);
      handingTo(o.build);
      return { yielding: handoff.want({ build: o.build, loadedAt: o.loadedAt }) };
    },
    /* The newer host connects as the one this host hands its conversations over to (retire()): the conversations that
       can go at once go before the answer (`moved`), which lists the others, each relayed until it goes. `opencode`:
       whether that host runs an OpenCode program of its own (leavesNow()). */
    successor(p, c) {
      if (!retiring) throw new HostError('unsupported', 'This conversation host does not hand its conversations over.');
      if (retiring.successor && retiring.successor !== c && !retiring.successor.sock.destroyed) throw new HostError('busy', 'Another conversation host takes these conversations over.');
      c.successor = true;
      retiring.successor = c;
      retiring.successorBuild = String((p && p.build) || '');
      retiring.opencode = !!(p && p.opencode);
      if (retiring.timer) { clearTimeout(retiring.timer); retiring.timer = null; }
      log(`the host of build ${String((p && p.build) || 'unknown')} takes the conversations over; ${records.size} conversation(s) here`);
      for (const rec of [...records.values()]) { if (movesNow(rec)) moveOut(rec); else reviewMove(rec); }
      reviewRetire();
      return { conversations: handlers.conversations() };
    },
    successorState(p, c) {
      if (retiring && retiring.successor === c) { retiring.opencode = !!(p && p.opencode); reviewRetire(); }
      return true;
    },
    /* A window's user confirmed ending the host that holds a conversation here and does not answer (heldHosts), as a
       leaseHeld error named it ({ instanceId, pid }). Its process is ended only when it is that host still (sameHost());
       one that cannot be told so is left running. Once it has gone, what it left is taken on as from a host that
       crashed (takeOverLeft()) before the answer: { ended: true, pid, conversations }; otherwise { ended: false, pid,
       reason }: 'notHeld' (no such host holds conversations here now), 'handingOver' (it hands them over to this one
       already), 'unknown' (the process cannot be told to be that host), 'stillRuns' (it did not end within
       END_WAIT_MS), or 'refused' with `said`. */
    async endHeld(p) {
      const iid = String((p && p.instanceId) || '');
      const pid = Number(p && p.pid) || 0;
      scanHeld();
      if (relay && relay.info.instanceId === iid) return { ended: false, pid, reason: 'handingOver' };
      const x = heldHosts.get(iid);
      if (!x || x.pid !== pid || x.ending) return { ended: false, pid, reason: 'notHeld' };
      x.ending = true;
      try {
        if (procStart.alive(x.pid, x.start)) {
          const same = await sameHost(x);
          if (same !== true) {
            log(`not ending process ${pid}: it cannot be told to be the host of instance ${iid}${same === false ? ' (it is another process now)' : ''}`);
            return { ended: false, pid, reason: 'unknown' };
          }
          log(`ending the host of instance ${iid} (process ${pid}), which holds ${x.keys.size} conversation(s) here and does not answer, as a window's user asked`);
          try { process.kill(pid, 'SIGKILL'); } catch (e) {
            if (!e || e.code !== 'ESRCH') { log(`ending process ${pid}: ${(e && e.message) || e}`); return { ended: false, pid, reason: 'refused', said: String((e && e.message) || e) }; }
          }
          const until = now() + END_WAIT_MS;
          while (procStart.alive(x.pid, x.start) && now() < until) await new Promise((r) => setTimeout(r, 50));
          if (procStart.alive(x.pid, x.start)) return { ended: false, pid, reason: 'stillRuns' };
        }
        heldHosts.delete(iid);
        if (!heldHosts.size && heldTimer) { clearInterval(heldTimer); heldTimer = null; }
        await takeOverLeft();
        released(x);
        return { ended: true, pid, conversations: [...x.keys.values()] };
      } finally { x.ending = false; }
    },
    windowActions(p, c) { c.actions = (Array.isArray(p && p.names) ? p.names : []).filter((x) => typeof x === 'string').slice(0, 50); return true; },
    windowResult(p, c) { return actions.answer(c, p || {}); },
    module(p, c) { return parts().call(p || {}, c); },
  };
  const CONVERSATION_OPS = new Set(['send', 'abort', 'setModel', 'preferEffort', 'setOption', 'respondPermission', 'respondQuestion', 'checkBackground', 'runInBackground', 'commandOutput', 'stopBackground',
    'takeBack', 'sendNow', 'sendOne']);

  function answer(c, id, method, params) {
    if (!leftDone && !UNGATED.has(method)) {
      if (!gated.n) {
        gated.first = now();
        log(`a window's ${method} waits until what an earlier host left is taken on or stopped`);
        gated.timer = setTimeout(() => { if (!leftDone) log(`what an earlier host left is still not taken on after ${GATE_LOG_MS / 1000} s; ${gated.n} request(s) wait`); }, GATE_LOG_MS);
        if (typeof gated.timer.unref === 'function') gated.timer.unref();
      }
      gated.n += 1;
      gated.methods.set(method, (gated.methods.get(method) || 0) + 1);
      inflight += 1;
      leftStopped.then(() => { inflight -= 1; if (closing) send(c, { id, error: { message: 'the conversation host is stopping', code: 'stopping' } }); else answer(c, id, method, params); });
      return;
    }
    const counted = method !== 'send' && method !== 'yield';
    if (counted) inflight += 1;
    /* What is being asked of a conversation keeps a host that hands its conversations over from letting go of it. */
    const asked = params && typeof params.key === 'string' ? records.get(params.key) : null;
    /* A send is counted apart (`sending`): one that waits for its turn to end is answered as taken once the conversation
       goes with its program as it runs (leavesRunningNow()), which the other requests are not. */
    const sending = method === 'send';
    if (asked) { asked.asking = (asked.asking || 0) + 1; if (sending) asked.sending = (asked.sending || 0) + 1; }
    const unask = () => { if (asked) { asked.asking -= 1; if (sending) asked.sending -= 1; if (retiring) reviewMove(asked); } };
    let r;
    /* What a request does for a conversation runs with that conversation's environment, anything else with the
       asking window's. */
    const rec0 = CONVERSATION_OPS.has(method) ? records.get(String((params && params.key) || '')) : null;
    const env = (rec0 && rec0.env) || c.env || null;
    try { r = withEnv(env, () => handlers[method](params || {}, c)); } catch (e) { if (counted) inflight -= 1; unask(); send(c, { id, error: errorOut(e) }); handoff.review(); if (retiring) reviewRetire(); return; }
    const after = () => {
      unask();
      if (counted) { inflight -= 1; setImmediate(() => { handoff.review(); if (retiring) reviewRetire(); }); }
      if (CONVERSATION_OPS.has(method)) { const rec = records.get(String((params && params.key) || '')); if (rec) pushSnap(rec); } else pushMeta();
    };
    if (r && typeof r.then === 'function') {
      const owed = method === 'send' ? { c } : null;
      if (owed) owing.add(owed);
      const paid = () => { if (owed) owing.delete(owed); };
      r.then((result) => { after(); send(c, { id, result }); paid(); }, (e) => { after(); send(c, { id, error: errorOut(e) }); paid(); });
    } else { after(); send(c, { id, result: r }); }
  }

  function onHello(c, msg) {
    const p = msg.params || {};
    if (msg.method !== 'hello' || msg.id !== 0 || !sameProof(p.proof, proof(secret, c.nonce))) {
      send(c, { id: msg.id, error: { message: 'not allowed', code: 'denied' } });
      c.sock.destroy();
      return;
    }
    const protocol = settle(PROTOCOLS, p.protocols);
    if (!protocol) {
      const theirs = Number(p.protocols && p.protocols.max) || 0;
      send(c, { id: 0, error: { message: `this host speaks protocols ${PROTOCOLS.min} to ${PROTOCOLS.max}`, code: 'tooOld', side: theirs < PROTOCOLS.min ? 'window' : 'host' } });
      c.sock.destroy();
      return;
    }
    c.authed = true;
    c.protocol = protocol;
    c.pid = Number(p.client && p.client.pid) || 0;
    c.build = String((p.client && p.client.build) || '');
    /* When VS Code installed the window's build, 0 when it did not (build-order.js): which build may set the machine's
       channels and settings (context.js). */
    c.installed = Number(p.client && p.client.installed) || 0;
    c.extensionDir = typeof (p.client && p.client.extensionDir) === 'string' ? p.client.extensionDir : '';
    /* A connection that names no extension folder (askHost's, a window of an older build) leaves this alone. */
    {
      const ex = p.client && p.client.extensionDir;
      const copy = uninstalled.installedCopy(ex);
      if (copy) copies.set(path.join(copy.parent, copy.folder), copy); else if (typeof ex === 'string' && ex) otherWindow = true;
    }
    c.version = String(p.clientVersion || '');
    if (c.build && c.build === self.build) buildAt = Math.max(buildAt, Number(p.client.loadedAt) || 0);
    clearTimeout(c.helloTimer);
    if (p.clientVersion && p.clientVersion !== self.version) log(`a window of version ${p.clientVersion} connected to this host of version ${self.version}`);
    reviewHost();
    metaJson = JSON.stringify(metaOf());
    send(c, { id: 0, result: { protocol, hostVersion: self.version, instanceId, proof: proof(secret, p.nonce), capabilities, build: self.build, buildAt,
      installed: self.installed, stopping: !!closing, meta: JSON.parse(metaJson) } });
  }

  function onMessage(c, msg) {
    if (!c.authed) { onHello(c, msg); return; }
    const { id, method, params } = msg;
    /* A host that has decided to hand over closes on the next turn of its event loop (handoff.js leave()): a message
       that comes before then is refused as it would be then, so that its window sends it to the next host rather than
       to a turn the closing cuts off. */
    if (closing || (method === 'send' && handoff.left)) { if (id !== undefined) send(c, { id, error: { message: 'the conversation host is stopping', code: 'stopping' } }); return; }
    /* A host that hands its conversations over one at a time answers the newer host alone; a window goes there. */
    if (retiring && !c.successor && method !== 'successor') { if (id !== undefined) send(c, { id, error: { message: 'the conversation host is handing over to a newer build', code: 'stopping' } }); return; }
    if (typeof method !== 'string' || !Object.prototype.hasOwnProperty.call(handlers, method)) {
      if (id !== undefined) send(c, { id, error: { message: `no such request: ${String(method).slice(0, 60)}`, code: 'unsupported' } });
      return;
    }
    if (id === undefined) { try { handlers[method](params || {}, c); } catch (_) { /* a notification has no answer */ } return; }
    answer(c, id, method, params);
  }

  function onConnection(sock) {
    const c = { id: ++connSeq, sock, authed: false, records: new Set(), pid: 0, protocol: 0, helloTimer: null, nonce: crypto.randomBytes(16).toString('hex') };
    conns.add(c);
    c.helloTimer = setTimeout(() => { if (!c.authed) sock.destroy(); }, HELLO_MS);
    sock.setEncoding('utf8');
    sock.on('data', lineReader((m) => onMessage(c, m), () => sock.destroy(), FRAME_MAX));
    sock.on('error', () => {});
    sock.on('close', () => {
      clearTimeout(c.helloTimer);
      conns.delete(c);
      actions.dropped(c);
      /* The newer host went before taking every conversation: another is waited for, as at first. */
      if (retiring && retiring.successor === c) {
        retiring.successor = null;
        if (!closing) { log('the newer host that took the conversations over is gone; waiting for another'); waitForSuccessor(); }
      }
      for (const rec of records.values()) letGoOf(rec, c);
      if (c.records.size && !closing) log(`the window of process ${c.pid || 'unknown'} went away with ${c.records.size} conversation(s) attached`);
      for (const rec of c.records) { rec.clients.delete(c); noteState(rec); windowLeft(rec); }
      c.records.clear();
      reviewHost();
    });
    send(c, { method: 'challenge', params: { instanceId, nonce: c.nonce, protocols: PROTOCOLS, hostVersion: self.version } });
  }

  /* With no window left, a host whose extension was uninstalled from every place its windows ran it from stops now,
     with what its conversations run, as the extension host stops what it started; it looks again every
     uninstallCheckMs while no window connects. */
  function reviewUninstalled() {
    if (leavingUninstalled) return true;
    const none = !authed().length && !closing && !!server && copies.size > 0 && !otherWindow;
    if (!none) { if (uninstallTimer) { clearTimeout(uninstallTimer); uninstallTimer = null; } return false; }
    const onUnsure = (why) => { if (why !== unsureSaid) { unsureSaid = why; log(`${why}: the extension counts as installed`); } };
    if ([...copies.values()].every((copy) => uninstalled.gone(copy, { onUnsure }))) {
      if (uninstallTimer) { clearTimeout(uninstallTimer); uninstallTimer = null; }
      leavingUninstalled = true;
      log('exiting: the extension was uninstalled and no window is left');
      /* Not from within the call that got here: close() itself comes back to reviewHost(). */
      setImmediate(() => { close({}); });
      return true;
    }
    if (!uninstallTimer) {
      uninstallTimer = setTimeout(() => { uninstallTimer = null; reviewUninstalled(); }, uninstallCheckMs);
      if (typeof uninstallTimer.unref === 'function') uninstallTimer.unref();
    }
    return false;
  }

  /* Whether a module holds the host (holdsHost()): one that throws counts as not holding it. */
  function moduleHolds() {
    let held = false;
    for (const sub of moduleSubs) {
      if (typeof sub.holdsHost !== 'function') continue;
      try {
        if (sub.holdsHost() === true) held = true;
        holdErrors.delete(sub);
      } catch (e) {
        const said = String((e && e.message) || e);
        if (holdErrors.get(sub) !== said) { holdErrors.set(sub, said); log(`a host module's holdsHost() failed, counted as not holding the host: ${(e && e.stack) || e}`); }
      }
    }
    return held;
  }
  /* Whether nothing keeps the host running: no runner, no window, and no conversation with something going (busy()),
     such as one whose program starts again after it exited. */
  const nothingRuns = () => !(runners && runners.count()) && !authed().length && ![...records.values()].some((r) => busy(r));
  const hostIdle = () => nothingRuns() && !moduleHolds();
  function reviewHost() {
    if (reviewUninstalled()) return;
    const quiet = nothingRuns() && !closing;
    const idle = quiet && !moduleHolds();
    /* Only a module's hold keeps the host: it is asked again from time to time. */
    if (quiet && !idle) {
      if (!holdSaid) { holdSaid = true; log('a host module holds the host: it stays up with no runner and no window'); }
      if (!holdTimer && server) {
        holdTimer = setTimeout(() => { holdTimer = null; reviewHost(); }, holdCheckMs);
        if (typeof holdTimer.unref === 'function') holdTimer.unref();
      }
    } else {
      if (holdTimer) { clearTimeout(holdTimer); holdTimer = null; }
      if (idle && holdSaid) { holdSaid = false; log('no host module holds the host any more'); }
    }
    if (idle && !hostTimer && server) {
      hostTimer = setTimeout(() => {
        hostTimer = null;
        if (hostIdle()) { log(`exiting: no runner and no window for ${Math.round(idleHostMs / 60000)} min, and no conversation busy`); close({}); } else reviewHost();
      }, idleHostMs);
    } else if (!idle && hostTimer) { clearTimeout(hostTimer); hostTimer = null; }
  }

  /* The build of the extension folder `dir` a window runs from, as handoff.js compares two ({ build, installed,
     version }): its content hash (install.js buildOf) and VS Code's install stamp; `build` '' when the folder holds no
     package.json that can be read, as one VS Code has removed. */
  function buildOfCopy(dir) {
    if (copyBuilds.has(dir)) return copyBuilds.get(dir);
    let b = { build: '', installed: 0, version: '' };
    try {
      const order = require('../build-order').buildOrder(dir);
      if (order.version) b = { build: require('./install').buildOf(dir), installed: order.installed, version: order.version };
    } catch (_) { /* not known */ }
    copyBuilds.set(dir, b);
    return b;
  }
  /* What the host's modules are told of the window that asks them (module-api.js handle()): its process, and `window`,
     the connection's number, its build and whether it is still connected. The build is the one its hello names, else
     that of the extension folder it names, which windows of every released build send. */
  function windowOf(c) {
    if (!c) return { pid: 0 };
    const build = c.build ? { build: c.build, installed: c.installed || 0, version: c.version || '' } : c.extensionDir ? buildOfCopy(c.extensionDir) : { build: '', installed: 0, version: c.version || '' };
    return { pid: c.pid || 0, window: { id: c.id, build, live: () => conns.has(c) } };
  }

  function parts() {
    if (!moduleParts) {
      moduleParts = createModuleApi({ records, open: openRecord, create: createRecord, close: closeRecord, backend: () => backend, stateOf, standsBy, unspoken, userAtOf, recordOut, whoOf: windowOf,
        send: (key, text, extra) => handlers.send({ key, text, extra }), actions, runsUnasked: deps.runsUnasked, engineEnv: deps.engineEnv, engineEnvs: deps.engineEnvs, now, log,
        listSessions: (opts) => listings.run(listingKey(null, opts), () => backendOrThrow().listSessions(opts), laneOf(opts)).then(relayedRows),
        hand: (key, text, extra) => { const rec = records.get(String(key || '')); return rec ? hand(rec, String(text || ''), extra && Object.keys(extra).length ? extra : undefined) : null; },
        reopen: (key) => reopenUnhomed(key) });
    }
    return moduleParts;
  }

  /* The environment of the connected window whose folders hold `cwd` most closely, by its folders as its list named
     them and its first folder as its configure did; on Windows compared without regard to case. */
  function windowEnvFor(cwd) {
    if (!cwd || !path.isAbsolute(cwd)) return null;
    const norm = (p) => { const r = path.resolve(p); return process.platform === 'win32' ? r.toLowerCase() : r; };
    const at = norm(cwd);
    let best = null;
    for (const c of authed()) {
      const env = c.env || c.sentEnv;
      if (!env) continue;
      for (const f of [...(Array.isArray(c.folders) ? c.folders : []), ...(c.firstFolder ? [c.firstFolder] : [])]) {
        const k = norm(f);
        if (!(at === k || at.startsWith(k.endsWith(path.sep) ? k : k + path.sep))) continue;
        if (!best || k.length > best.len) best = { len: k.length, env, folder: f };
      }
    }
    return best ? { env: best.env, folder: best.folder } : null;
  }

  /* What the host's modules (supervisors and the like) may do. */
  function moduleApi() {
    return Object.assign({}, parts().api, {
      log,
      conversations: () => handlers.conversations(),
      /* opts.engine: open it with that engine alone (openRecord `only`), as a scheduled task opens its conversation. */
      open: async (id, opts) => recordOut(await openRecord(id, '', undefined, opts && typeof opts.engine === 'string' ? opts.engine : '')),
      send: (key, text) => handlers.send({ key, text }),
      onEvent(fn) { eventListeners.add(fn); return { dispose: () => eventListeners.delete(fn) }; },
      windows: () => authed().length,
      /* The environment of a window connected now that has folder `cwd` open, the one whose folder holds it most closely:
         { env, folder }, or null when none has (a scheduled command then takes the login shell's). */
      windowEnvFor: (cwd) => windowEnvFor(String(cwd || '')),
      /* An event of the module's own for every window, such as a change the windows show. */
      emit: (name, params) => broadcast('moduleEvent', { name: String(name || ''), params: params === undefined ? null : params }),
      holdChanged,
      /* How the engines were loaded: { state, at, reason?, detail?, incomplete?, folder? } (noWindow), and a load
         without a window asked now, as after one that failed (loadWithoutWindow()). */
      noWindowLoad: () => ({ ...noWindow }),
      loadWithoutWindow: () => loadWithoutWindow(),
      /* Deletes temporary conversation `id` of `engine` here, as a window's source would once its countdown is over,
         letting go of it first (letGoToDelete): a scheduled task's, whose countdown is this host's (temp-delete.js,
         schedule-temps.js). o.cwd is its task's folder. A host no window has configured loads the engines for it first,
         as a scheduled run does. */
      deleteTemporary: async (engine, id, o) => {
        if (!backend) { try { await loadWithoutWindow(); } catch (_) { /* the delete below says */ } }
        return require('./temp-delete').deleteTemporary({ engine: String(engine || ''), id: String(id || ''), cwd: String((o && o.cwd) || ''),
          backend, letGo: letGoToDelete, planOf: (e, x) => require('./module-api').planOf(e, x), log });
      },
    });
  }

  /* ---------- start and stop ---------- */

  /* What the lock holds: this host's instance, process and its start, and build. */
  const lockOf = () => JSON.stringify({ instanceId, pid: self.pid, start: self.start, build: self.build, at: now() });
  /* Takes run/<host>/host.lock unless a host answers on the entry. True once it is this host's. A lock taken as stale
     from a host whose process still runs leaves that host what it holds (noteHeldHost()). */
  async function takeLock() {
    privateDir(d.run);
    for (let i = 0; i < 5; i++) {
      try {
        fs.mkdirSync(d.lock, { mode: 0o700 });
        fs.writeFileSync(path.join(d.lock, 'instance.json'), lockOf(), { mode: 0o600 });
        lockTaken = true;
        return true;
      } catch (e) {
        if (!e || e.code !== 'EEXIST') throw e;
      }
      const holder = readJson(path.join(d.lock, 'instance.json')) || {};
      const started = now();
      let freed = false;
      for (;;) {
        /* A host that answers while it stops is waited for: its lock goes with it. */
        try { const h = await handshake(d, { version: self.version, timeoutMs: 2000 }); h.sock.end(); if (!h.hello.stopping) return false; } catch (_) { /* not answering yet */ }
        if (!fs.existsSync(d.lock)) { freed = true; break; }
        const waited = now() - started;
        if (waited >= LOCK_WAIT_MS && (!processAlive(Number(holder.pid)) || waited >= LOCK_STALE_MS)) break;
        await new Promise((r) => setTimeout(r, 300));
      }
      if (freed) continue;
      const runs = procStart.alive(Number(holder.pid), holder.start);
      log(`the lock of instance ${holder.instanceId || 'unknown'} (process ${holder.pid || 'unknown'}) is stale; taking it${runs ? '; that process still runs, and the conversations it has open stay its own' : ''}`);
      if (runs) noteHeldHost(holder);
      removeAside(d.lock);
    }
    throw new Error('the single-instance lock could not be taken');
  }

  /* Resolves { listening: true } once the host listens, or { listening: false } when another host answers. */
  async function listen() {
    if (!(await takeLock())) return { listening: false };
    /* Each checkpoint this host's programs keep, and each journal it writes, says that this host wrote it, so that a host
       that takes the lock from this one while it still runs leaves them to it (runners.js inventory(), adoptLeft()). */
    {
      stamp = { instance: instanceId, pid: self.pid, start: self.start, build: self.build, version: self.version, installed: self.installed };
      if (runners && typeof runners.setWriter === 'function') runners.setWriter(stamp);
      journal.setWriter(stamp);
    }
    /* An earlier host that hands its conversations over to this one one at a time (retire()) still runs them: what it
       leaves is taken on once it has gone (predecessorGone()), not now. */
    const earlier = relays.findRetiring(d, instanceId);
    try {
      privateDir(d.instances);
      secret = writeSecret(inst.secret, { log });
      if (process.platform !== 'win32') { try { fs.unlinkSync(d.socket); } catch (_) { /* none left over */ } }
      if (!earlier && (runners || journal.list().length || carried.exists(d))) leftDone = false;
      server = net.createServer(onConnection);
      await new Promise((resolve, reject) => {
        server.once('error', reject);
        server.listen(d.socket, () => { server.removeListener('error', reject); resolve(); });
      });
    } catch (e) {
      server = null;
      leftDone = true;
      releaseLock();
      try { fs.rmSync(inst.dir, { recursive: true, force: true }); } catch (_) { /* left */ }
      if (e && e.code === 'EADDRINUSE') return { listening: false };
      throw e;
    }
    server.on('error', (e) => log(`the entry: ${e.message}`));
    if (process.platform !== 'win32') { try { fs.chmodSync(d.socket, 0o600); } catch (_) { /* the folder is 0700 anyway */ } }
    if (process.platform !== 'win32') { try { entryId = fileId(fs.statSync(d.socket)); } catch (_) { entryId = null; } }
    state.flush();
    const claimed = readClaim(d);
    if (claimed && self.build && claimed.build === self.build) buildAt = Math.max(buildAt, claimed.at);
    log(`listening on ${d.socket} (instance ${instanceId}, protocols ${PROTOCOLS.min}-${PROTOCOLS.max}, version ${self.version}, process ${self.pid})`);
    cleanupInstances();
    if (earlier) startRelay(earlier);
    if (!leftDone) {
      /* The runners an earlier host left whose program an engine checkpointed wait for the first configure; the others
         are stopped now. */
      const inventory = (runners && typeof runners.inventory === 'function' ? runners.inventory() : (runners ? runners.cleanup().then(() => []) : Promise.resolve([])))
        .then((list) => { kept = Array.isArray(list) ? list : []; }, (e) => { log(`looking at the runners an earlier host left: ${e.message}`); kept = []; });
      const waiting = new Promise((resolve) => { adoptedDone = resolve; });
      adopted = { inventory, started: false };
      leftStopped = inventory.then(() => {
        if (!kept.length && !journal.list().length && !carried.exists(d)) adoptedDone();
        return waiting;
      }).then(() => {
        leftDone = true;
        if (gated.timer) clearTimeout(gated.timer);
        if (gated.n) log(`${gated.n} request(s) waited up to ${now() - gated.first} ms for what an earlier host left: ${[...gated.methods].map(([m, k]) => `${m} x${k}`).join(', ')}`);
        reviewHost();
      });
    }
    /* What a host that a restart of this machine stopped had at work, told once the engines are loaded and have taken on
       what was left (resume-notice.js takeLeft(), resumeCut()): what every such host left, in one go, so that a
       supervisor gets one notice for the restart; each with the stop of the file it came from. */
    {
      let left = [];
      try { left = resumeNotice.takeLeft({ run: d.run, instanceId, alive: (pid, start) => procStart.alive(pid, start), boot: bootOf(), log }); } catch (e) { log(`reading what an earlier host had at work: ${(e && e.message) || e}`); }
      if (left.length) {
        const gate = leftStopped;
        const stopOf = (x) => ({ cause: x.cause, at: x.at, stoppedAt: x.stoppedAt, bootAt: x.bootAt });
        Promise.all([gate, configured]).then(() => resumeCut(left.flatMap((x) => x.conversations.map((c) => ({ ...c, stop: stopOf(x) }))), stopOf(left[0])))
          .catch((e) => log(`telling the conversations a restart cut off: ${(e && e.stack) || e}`));
      }
    }
    /* The conversations another host that still runs holds (heldHosts). */
    scanHeld();
    /* An engine may learn that a background command ended only when asked (OpenCode looks for its process): with no
       window to ask, the host does, so that `pending` empties. The lock is looked at then too (reviewLock()), and the
       leases of hosts that still run (scanHeld()). */
    checkTimer = setInterval(() => {
      reviewLock();
      scanHeld();
      for (const rec of records.values()) {
        if (!turnOver(rec.conv) || !(rec.background.size || (rec.pending && rec.pending.length))) continue;
        try { if (typeof rec.conv.checkBackground === 'function') rec.conv.checkBackground(); } catch (_) { /* asked again next time */ }
      }
    }, checkMs);
    if (typeof checkTimer.unref === 'function') checkTimer.unref();
    /* A program that ends after the last window has gone, as an engine stops one nothing uses, leaves the host with no
       runner and no window: that starts its wait to exit as a window leaving does. */
    if (runners && typeof runners.onGone === 'function' && !runnersOff) runnersOff = runners.onGone(() => reviewHost());
    for (const m of deps.modules || []) {
      let s = null;
      try { s = m(moduleApi()); } catch (e) { log(`a host module did not start: ${(e && e.stack) || e}`); continue; }
      if (!s || (typeof s.dispose !== 'function' && typeof s.holdsHost !== 'function')) continue;
      moduleSubs.push(s);
      if (typeof s.onHoldsHost !== 'function') continue;
      try { holdSubs.push({ h: s.onHoldsHost(() => holdChanged()) }); } catch (e) { log(`hearing a host module's holds: ${(e && e.message) || e}`); }
    }
    /* A host that no window configures within noWindowWaitMs, as one the launcher started at boot, loads the engines
       without one. */
    if (typeof deps.noWindowConfigure === 'function' && !backend && !noWindowTimer) {
      noWindowTimer = setTimeout(() => { noWindowTimer = null; loadWithoutWindow(); }, noWindowWaitMs);
      if (typeof noWindowTimer.unref === 'function') noWindowTimer.unref();
    }
    reviewHost();
    return { listening: true };
  }

  /* The folders of instances that are gone: at a host's start, and once a host this one relayed from or found holding
     conversations here has gone (predecessorGone(), takeOverLeft()), as a host ended from a window leaves its folder.
     An instance is gone when the process its state.json, else its retiring.json, names no longer runs, as relay.js
     tells an earlier host that has gone; one that names none is gone too, unless its folder changed in the last
     YOUNG_INSTANCE_MS, as that of a host that is starting and has not written its state yet. */
  function cleanupInstances() {
    let names = [];
    try { names = fs.readdirSync(d.instances); } catch (_) { return; }
    for (const n of names) {
      if (n === instanceId) continue;
      const st = readJson(path.join(d.instances, n, 'state.json')) || readJson(path.join(d.instances, n, 'retiring.json'));
      if (st && processAlive(Number(st.pid))) continue;
      if (!st) { let young = false; try { young = Date.now() - fs.statSync(path.join(d.instances, n)).mtimeMs < YOUNG_INSTANCE_MS; } catch (_) { young = false; } if (young) continue; }
      try { fs.rmSync(path.join(d.instances, n), { recursive: true, force: true }); log(`removed the folder of instance ${n}, whose process${st && st.pid ? ` ${st.pid}` : ''} is gone`); } catch (_) { /* in use */ }
    }
  }

  function releaseLock() {
    if (!lockTaken) return;
    lockTaken = false;
    const h = readJson(path.join(d.lock, 'instance.json'));
    if (h && h.instanceId === instanceId) removeAside(d.lock);
  }

  /* Whether the fixed entry is still this host's: on Linux and macOS the socket file it listens on, which a host that
     took the lock from this one replaced with its own (told apart by its device, inode and change time: the new file
     may get the inode the removed one had); on Windows the named pipe, which no other host can open while this one
     listens. */
  function entryOurs() {
    if (process.platform === 'win32') return !!server;
    if (!entryId) return true;
    let now2 = null;
    try { now2 = fileId(fs.statSync(d.socket)); } catch (_) { return false; }
    return now2.dev === entryId.dev && now2.ino === entryId.ino && now2.ctime === entryId.ctime;
  }
  /* Stops listening on the fixed entry; resolves once that is done. Closing a listening socket removes its file (libuv
     unlinks the path it was bound to), and on Linux and macOS that file is another host's once that host took the lock
     from this one and listens there (entryOurs() false): such a server is left open, not keeping the process up, until
     the process exits, which removes nothing. */
  function dropEntry(mine) {
    const s = server;
    server = null;
    if (!s) return Promise.resolve();
    if (!mine && process.platform !== 'win32') {
      try { s.unref(); } catch (_) { /* gone */ }
      lostEntry = s;
      return Promise.resolve();
    }
    return new Promise((r) => { const t = setTimeout(r, 2000); try { s.close(() => { clearTimeout(t); r(); }); } catch (_) { clearTimeout(t); r(); } });
  }
  /*
   * Looks at the lock, every checkMs. A host whose lock another took as stale while this one did not answer (takeLock())
   * finds it naming that host, which the windows reach on the fixed entry: this host hands its conversations over to it
   * one at a time (retire()), as to the host of a newer build, and exits once none is left. A lock that is gone, or
   * names a process that no longer runs, while the entry is still this host's is taken again: the host that moved it
   * aside found the entry its own to keep, as on Windows, where it cannot open the named pipe this host listens on.
   * A lock that cannot be read while its folder is there is one being written, and looked at the next time.
   */
  function reviewLock() {
    if (!lockTaken || closing || retiring) return;
    const file = path.join(d.lock, 'instance.json');
    const h = readJson(file);
    if (h && h.instanceId === instanceId) return;
    const there = fs.existsSync(d.lock);
    if (!h && there) return;
    const other = h && procStart.alive(Number(h.pid), h.start) && Number(h.pid) !== self.pid;
    if (!other && entryOurs()) {
      if (there) removeAside(d.lock);
      try {
        fs.mkdirSync(d.lock, { mode: 0o700 });
        fs.writeFileSync(file, lockOf(), { mode: 0o600 });
        log(h ? `the lock named instance ${h.instanceId || 'unknown'} (process ${h.pid || 'unknown'}), which no longer runs, and the entry is still this host's; this host takes the lock again`
          : 'the lock was gone and the entry is still this host\'s; this host takes the lock again');
      } catch (e) { if (!e || e.code !== 'EEXIST') log(`taking the lock again: ${(e && e.message) || e}`); }
      return;
    }
    lockTaken = false;
    log(h ? `the lock is instance ${h.instanceId || 'unknown'}'s (process ${h.pid || 'unknown'}, build ${h.build || 'unknown'}), taken while this host did not answer; handing the conversations over to it one at a time`
      : 'the lock is gone and another host has the entry; handing the conversations over one at a time');
    retire({ build: h && typeof h.build === 'string' ? h.build : '', lost: true });
  }

  /* Stops the turns that run, and the commands each conversation left running in the background, and waits for both,
     for at most STOP_TURNS_MS together, before stop() closes the host: an engine stops what a turn runs (OpenCode a
     shell command) only while its program is there to be told, and a command left in the background outlives the turn
     and the program. The host goes on answering meanwhile, so that no window takes it for gone and starts another. */
  async function stopTurns() {
    const all = [...records.values()];
    const running = all.filter((rec) => !turnOver(rec.conv));
    for (const rec of running) { try { rec.conv.abort(); } catch (_) { /* stopped already */ } }
    let commandsDone = false;
    Promise.all(all.map((rec) => stopLeftOf(rec).catch((e) => log(`stopping what ${rec.key} left running: ${(e && e.message) || e}`))))
      .then(() => { commandsDone = true; });
    const until = now() + STOP_TURNS_MS;
    while (!closing && (!commandsDone || running.some((rec) => records.get(rec.key) === rec && !turnOver(rec.conv))) && now() < until) await new Promise((r) => setTimeout(r, 50));
  }
  /* Lets go of temporary conversation `id` of engine `engine` before the engine deletes it: the conversation and its
     sub-agents' conversations open here, when no window shows any of them (unshown.js). Deleting it ends all it does,
     so in each of them the running turn is stopped first, with any permission or question it waits on declined, and
     then the commands and sub-agents it left running (stopLeftOf), for at most TEMP_STOP_MS each
     (docs/temporary-conversations.md, What is deleted). */
  async function letGoToDelete(engine, id) {
    for (const rec of familyToLetGo(records, engine, id, () => false)) {
      if (records.get(rec.key) !== rec) continue;
      log(`closing ${rec.key}: it is being deleted and no window shows it`);
      const stopping = (async () => {
        if (busy(rec)) { try { await rec.conv.abort(); } catch (_) { /* stopped already */ } }
        await stopLeftOf(rec).catch((e) => log(`stopping what ${rec.key} left running: ${(e && e.message) || e}`));
      })();
      let timer = null;
      await Promise.race([stopping, new Promise((r) => { timer = setTimeout(r, TEMP_STOP_MS); if (timer.unref) timer.unref(); })]);
      clearTimeout(timer);
      closeRecord(rec, { why: 'the conversation was deleted' });
    }
  }
  /* The commands `rec`'s conversation left running: all at once where its engine's conversation can
     (stopAllLeftRunning(): Codex's, which stops the commands that left Codex too; else stopAllBackground(): OpenCode's),
     else each command, monitor and detached command its events reported still running (stopBackground(), Claude
     Code's). A `claude --bg` session or a `claude -p` worker it started is a conversation of its own and goes on. */
  async function stopLeftOf(rec) {
    const c = rec.conv;
    const said = (r) => { if (r && r.ok === false && r.said) log(`${rec.key}: ${r.said}`); };
    const all = typeof c.stopAllLeftRunning === 'function' ? 'stopAllLeftRunning' : typeof c.stopAllBackground === 'function' ? 'stopAllBackground' : '';
    if (all) { said(await c[all]()); return; }
    if (typeof c.stopBackground !== 'function') return;
    const ids = [...rec.work.entries()].filter(([k, ev]) => k.startsWith('command:') && ev && ev.status === 'running' && !OWN_SESSIONS.has(ev.kind)).map(([, ev]) => String(ev.id));
    await Promise.all(ids.map((id) => Promise.resolve().then(() => c.stopBackground(id)).then(said, (e) => log(`stopping ${id} of ${rec.key}: ${(e && e.message) || e}`))));
  }

  /* The messages a hand-over to a newer build leaves for the next host (carried.js): for each conversation whose engine
     cannot leave its programs, the messages it took that no turn has answered. Each goes with its record, so that an
     abort that comes while the host closes still takes its messages out (carriedOf()). */
  function carryNow() {
    const out = [];
    for (const rec of records.values()) {
      if (handsOn(rec.engine)) continue;
      const messages = [...rec.answering].map(([got, m]) => ({ ...m, ...(got.op ? { op: got.op } : {}) }));
      if (messages.length) out.push({ rec, messages });
    }
    return out;
  }
  /* carryNow()'s list in the form carried.json takes, without the messages handed before the user last stopped their
     conversation: that stop is never undone. */
  function carriedOf(list) {
    return list.map(({ rec, messages }) => ({ key: rec.key, engine: rec.engine, id: rec.id, cwd: String(rec.conv.cwd || ''),
      messages: messages.filter((m) => !(rec.abortAt >= m.at)) })).filter((c) => c.messages.length);
  }
  /* The messages `rec`'s conversation holds behind its turn (rec.held), as its held userMessages gave them, in the order
     given: [{ text, extra?, at, id }], `id` the messageId their rows have. */
  function heldOf(rec) {
    const byId = new Map();
    for (const ev of rec.ring.all()) {
      if (!ev || ev.type !== 'userMessage' || ev.held !== true || !rec.held.has(ev.messageId)) continue;
      const extra = extraOfAttachments(ev.attachments);
      byId.delete(ev.messageId);
      byId.set(ev.messageId, { text: String(ev.text || ''), ...(extra ? { extra } : {}), at: Number(ev.at) || now(), id: ev.messageId });
    }
    return [...byId.values()].filter((m) => m.text);
  }
  /* What becomes of the messages each conversation holds behind its turn as this host closes (close()), engines suspended
     as `suspended` names them; returns those carried to the next host, as carriedOf() gives its list. Its program keeps
     them where it goes on in the next host and its engine's suspend() keeps them (Claude Code's, which takes them up there
     under the same ids): nothing to do. Where it goes on but suspend() drops them (suspendDropsHeld, OpenCode's), they go
     to the next host with their rows' ids (carried.json), which sends each once more and takes its row away
     (goOnCarried()); or, where the host of the build it hands over to reads no carried.json of this format, they are given
     back as for the user's stop. Where the program stops with this host, they are withdrawn as unsent on the user's
     stop and the restart command (`givesBack`), as the engine says of a message its program never took: the windows hear
     it before the conversation closes (closeRecord() stops listening to it before it disposes it, and drops what the
     engine says once the record has gone), and each page takes the row away and gives the words back to its message box.
     Another stop (a newer build's host that has this one stop all it has, stopEarlier(), sends each again itself) and a
     hand-over that carries the messages its conversations took (carryNow()) leave them as they are. One relayed from an
     earlier host is that host's to tell. */
  function heldAtClose(suspended, { handingOver = false, givesBack = false } = {}) {
    const out = [];
    for (const rec of [...records.values()]) {
      if (rec.relay || !rec.held.size) continue;
      const list = heldOf(rec);
      if (!list.length) continue;
      const goesOn = suspended.has(rec.engine);
      const e = backend && typeof backend.engine === 'function' ? backend.engine(rec.engine) : null;
      const drops = !!e && e.suspendDropsHeld === true;
      if (goesOn && !drops) continue;
      if (goesOn && handingOver && !(next && next.carried !== carried.FORMAT)) {
        out.push({ key: rec.key, engine: rec.engine, id: rec.id, cwd: String(rec.conv.cwd || ''), messages: list });
        log(`${rec.key}: ${list.length} message(s) held behind its turn, which its engine does not leave to the next host, go to that host to be sent there`);
        continue;
      }
      if (!goesOn && !givesBack) continue;
      log(`${rec.key}: ${list.length} message(s) held behind its turn ${goesOn ? 'cannot be carried to the next host' : 'stop with its program'}; each goes back to its page as not sent`);
      for (const m of list) onEvent(rec, { type: 'userMessageWithdrawn', messageId: m.id, reason: 'unsent' });
    }
    return out;
  }

  /* ---------- handing the conversations over one at a time (retire(), relay.js) ---------- */

  /*
   * This host hands its conversations over to the host of a newer build one at a time (yield `each`, from a window of
   * that build): its own entry for the newer host, named in retiring.json; the modules handed back, for the newer host
   * to take up when a window asks; the fixed entry and the lock let go of; and its windows told to go, once the requests
   * they made have their answers (HANDOVER_WAIT_MS at most). A message a window had sent that is still on its way goes
   * again to the newer host, which relays it here under the same operation id, answered once. Then each conversation
   * goes once it can (movesNow()), and the host exits once none is left. When it cannot open its entry, or no newer host
   * comes for successorWaitMs, it hands over all it has at once.
   */
  async function retire(w) {
    if (retiring || closing) return;
    retiring = { to: String((w && w.build) || ''), at: now(), successor: null, timer: null, opencode: false, soon: false };
    handingTo(retiring.to);
    log(`handing the conversations over to build ${retiring.to || 'unknown'} one at a time, each once its turn is over and nothing of it runs${retiring.to && retiring.to === self.build ? ', or with its program as it runs, as that host is of this build' : ''}`);
    try {
      if (process.platform !== 'win32') { try { fs.unlinkSync(inst.socket); } catch (_) { /* none left over */ } }
      const s = net.createServer(onConnection);
      await new Promise((resolve, reject) => { s.once('error', reject); s.listen(inst.socket, () => { s.removeListener('error', reject); resolve(); }); });
      s.on('error', (e) => log(`the entry for the newer host: ${e.message}`));
      ownServer = s;
      if (process.platform !== 'win32') { try { fs.chmodSync(inst.socket, 0o600); } catch (_) { /* the folder is 0700 anyway */ } }
      writeAtomic(inst.retiring, `${JSON.stringify({ instanceId, pid: self.pid, socket: inst.socket, build: self.build, to: retiring.to, at: now() })}\n`);
    } catch (e) {
      log(`no entry could be opened for the newer host (${(e && e.message) || e}); handing over all at once`);
      retiring = null;
      if (ownServer) { try { ownServer.close(); } catch (_) { /* closed */ } ownServer = null; }
      close({ handoff: true });
      return;
    }
    unhearHolds();
    for (const sub of moduleSubs.splice(0)) { try { if (typeof sub.dispose === 'function') sub.dispose(); } catch (_) { /* gone */ } }
    listings.stop(new HostError('stopping', 'the conversation host is handing over to a newer build'));
    /* The entry's file is removed only while it is this host's: a host that took the lock from this one listens on a
       file of its own there (reviewLock(), `lost`). */
    const mine = !(w && w.lost) && entryOurs();
    ownsEntry = false;
    dropEntry(mine);
    if (process.platform !== 'win32' && mine) { try { fs.unlinkSync(d.socket); } catch (_) { /* removed with the server */ } }
    if (hostTimer) { clearTimeout(hostTimer); hostTimer = null; }
    if (holdTimer) { clearTimeout(holdTimer); holdTimer = null; }
    if (noWindowTimer) { clearTimeout(noWindowTimer); noWindowTimer = null; }
    releaseLock();
    broadcast('stopping', { byUser: false, handoff: true });
    const until = now() + HANDOVER_WAIT_MS;
    while (inflight > 0 && now() < until) await new Promise((r) => setTimeout(r, 50));
    for (const c of [...conns]) if (!c.successor) { try { c.sock.end(); } catch (_) { /* gone */ } }
    if (!records.size && !opening.size) { reviewRetire(); return; }
    waitForSuccessor();
  }
  /* Hands over all at once when no newer host has taken the conversations over within successorWaitMs. */
  function waitForSuccessor() {
    if (!retiring || retiring.successor || retiring.timer || closing) return;
    retiring.timer = setTimeout(() => {
      if (!retiring) return;
      retiring.timer = null;
      if (retiring.successor || closing) return;
      log(`no newer host took the conversations over within ${Math.round(successorWaitMs / 1000)} s; handing over all at once`);
      close({ handoff: true });
    }, successorWaitMs);
    if (typeof retiring.timer.unref === 'function') retiring.timer.unref();
  }

  /* This host is the successor of an earlier one that hands its conversations over one at a time: it connects to that
     host's entry and relays each conversation it lists until it lets go of it (relay.js). */
  function startRelay(info) {
    log(`an earlier host (instance ${info.instanceId}, process ${info.pid}, build ${info.build || 'unknown'}) hands its conversations over to this one; relaying them until it lets go of each`);
    const rl = relays.createRelay({ d, info, version: self.version, build: self.build, installed: self.installed, log, connectHost: deps.connectEarlier || null,
      onList: (list) => { relayAll(list); tellEarlier(); stopEarlier(rl, list); if (rl === relay) syncEarlier(); },
      onMoved: (key, ops, how) => { if (how && how.running) takeMovedOn(key, ops); else homeRecord(key, ops); },
      onClosed: (key) => {
        const rec = records.get(key);
        if (!rec || !rec.relay) return;
        /* Closed as that host stops all it has (stopEarlier()): it opens here once that host has gone. */
        if (rl.stopAsked && rl.leaving) { log(`${key}: the earlier host stopped it; it opens here once that host has gone`); return; }
        log(`${key}: the earlier host closed it`);
        closeRecord(rec, { why: 'the earlier host closed it' });
      },
      onGone: () => predecessorGone(),
    });
    /* Resolves once the engines have taken on what that host left after it has gone (predecessorGone()), or once
       homeWaitMs has passed since this was first waited for, as a record that waits for that host does at most. */
    let tookOn = null;
    const taking = new Promise((resolve) => { tookOn = resolve; });
    rl.tookOn = () => tookOn();
    Object.defineProperty(rl, 'taken', { get: () => Promise.race([taking, new Promise((r) => { const t = setTimeout(r, homeWaitMs); if (t.unref) t.unref(); })]) });
    relay = rl;
    /* What the earlier host's engines wait for goes into this host's meta (metaOf()). */
    for (const id of engineRegistry.ids()) {
      try { if (typeof rl.onDidChangeRestart === 'function') rl.onDidChangeRestart(id, () => pushMeta()); } catch (_) { /* no such engine there */ }
    }
    relay.start().catch(() => {});
  }
  /*
   * An earlier build's host, whose conversations this host relays, stops all it has and lets go of them (stopsEarlier),
   * as this host starts: a window of this build that loaded again, or VS Code that started again, after the extension
   * was updated, is the user's word that the conversations may start again, and none stays there until its work is
   * over. A window of the build that runs reloading reaches that host, and stops nothing. First each message a
   * conversation's program keeps queued there, or that waits in the conversation itself for its next turn (Codex's where
   * the app-server has no queue), (`queued`) is taken back (`takeBack`) and kept here (takenOver); then that
   * host is asked to `stop`: it stops each turn that runs and the commands each conversation left running in the
   * background, closes every conversation, and exits. Each conversation it listed opens here once it has gone
   * (predecessorGone()), and the messages kept for it are sent to it then (goOnTaken()). The requests go in turn with
   * the histories being read (earlierInTurn()). Asked once, on the first connection; a stop the connection cut off is
   * asked again on the next. This host's state.json says from then on what it had stopped (state.js stoppedEarlier).
   */
  function stopEarlier(rl, list) {
    if (!stopsEarlier || rl !== relay || rl.stopped || !rl.info.build || rl.info.build === self.build) return;
    const convs = (Array.isArray(list) ? list : []).filter((c) => c && c.id && c.engine);
    for (const c of convs) listedEarlier.set(keyOf(String(c.engine), String(c.id)), { engine: String(c.engine), id: String(c.id), cwd: String(c.cwd || '') });
    if (!rl.stopAsked) log(`the earlier host runs build ${rl.info.build}, older than this one; it stops its ${convs.length} conversation(s) and lets go of them, and each opens here again`);
    /* The same, for a supervisor's list (state.js stoppedEarlier): the time it is first asked, and each conversation that
       host listed on any connection. */
    if (!rl.stoppedNote) rl.stoppedNote = { at: now(), from: { build: String(rl.info.build), version: String(rl.hostVersion || '') }, to: { build: self.build, version: self.version }, keys: [] };
    /* And the ones at work as that host first listed them, before it was asked to stop (resumeCut()). */
    for (const c of convs) {
      const key = keyOf(String(c.engine), String(c.id));
      if (rl.stoppedNote.keys.includes(key)) continue;
      rl.stoppedNote.keys.push(key);
      if (resumeNotice.AT_WORK.includes(String(c.state || ''))) cutEarlier.set(key, { key, engine: String(c.engine), id: String(c.id), cwd: String(c.cwd || '') });
    }
    state.stoppedEarlier({ ...rl.stoppedNote, keys: rl.stoppedNote.keys.slice() });
    rl.stopAsked = true;
    for (const c of convs) {
      const key = keyOf(String(c.engine), String(c.id));
      earlierInTurn(() => takeBackQueued(rl, key)).catch(() => {});
    }
    /* The time it is first asked (stopAt): a queue that host pauses from then on its stop paused (goOnStoppedQueue()). */
    earlierInTurn(() => { if (!rl.stopAt) rl.stopAt = now(); return rl.request('stop', { by: 'update' }); }).then(() => { rl.stopped = true; }, (e) => log(`asking the earlier host to stop: ${(e && e.message) || e}`));
  }
  /* The messages the program of conversation `key` keeps queued in the earlier host, or that wait in the conversation
     itself there, taken back there (the newest first, as Claude Code's engine takes them back before it restarts its
     program) and kept here, in the order sent, each with what went with it (`extra`, else its attachments): taken back,
     none is left in a queue, there or here (`back`). One that waited in a Codex conversation keeps how many of the
     messages in Codex's queue were sent before it (`ahead`, waiting()), which goOnTaken() goes by. */
  async function takeBackQueued(rl, key) {
    let q = [];
    try { q = await rl.request('queued', { key }); } catch (e) { log(`${key}: reading what its program keeps queued in the earlier host: ${(e && e.message) || e}`); return; }
    const list = Array.isArray(q) ? q.filter((m) => m && typeof m.messageId === 'string') : [];
    const back = [];
    for (const m of [...list].reverse()) {
      let ok = false;
      try { ok = (await rl.request('takeBack', { key, messageId: m.messageId })) === true; } catch (_) { ok = false; }
      if (ok) back.unshift(m);
    }
    if (!back.length) return;
    const rec = records.get(key);
    const held = rec ? rec.ring.all().filter((ev) => ev && ev.type === 'userMessage' && ev.held === true) : [];
    keepTaken(key, back.map((m) => {
      const ev = held.find((x) => x.messageId === m.messageId);
      const extra = m.extra && typeof m.extra === 'object' && !Array.isArray(m.extra) ? m.extra : extraOfAttachments(m.attachments);
      return { text: String(m.text || ''), extra, at: (ev && Number(ev.at)) || now(), id: m.messageId, back: true, ...(Number.isSafeInteger(m.ahead) && m.ahead >= 0 ? { ahead: m.ahead } : {}) };
    }));
    log(`${key}: took back ${back.length} message(s) its program kept queued in the earlier host; each is sent here once it opens`);
  }
  /* Adds `list` ([{ text, extra, at, id? }]) to the messages kept for conversation `key` (takenOver), but one of the same
     words or id as one kept already. */
  function keepTaken(key, list) {
    const had = takenOver.get(key) || [];
    for (const m of list) if (m.text && !had.some((x) => (m.id && x.id === m.id) || x.text === m.text)) had.push(m);
    if (had.length) takenOver.set(key, had);
  }
  /* What a message's `attachments`, as a page draws them (src/engines/claude/conversation.js contentOf()), give again
     as a send's `extra`: its images, and the files it named that its words do not. Undefined when none does. */
  function extraOfAttachments(list) {
    const a = Array.isArray(list) ? list.filter((x) => x && typeof x === 'object') : [];
    const images = a.filter((x) => x.kind === 'image' && typeof x.data === 'string' && typeof x.mediaType === 'string').map((x) => ({ name: String(x.name || ''), mediaType: x.mediaType, data: x.data }));
    const files = a.filter((x) => x.kind === 'file' && typeof x.path === 'string' && x.path && x.opened !== true).map((x) => ({ path: x.path, name: String(x.name || '') }));
    const extra = { ...(images.length ? { images } : {}), ...(files.length ? { files } : {}) };
    return Object.keys(extra).length ? extra : undefined;
  }
  /* The messages that waited behind the turn of relayed record `rec`, as its events give them: those held (noteHeld(),
     OpenCode's and Claude Code's), kept for it once the earlier host has stopped (stopEarlier()). The items of the
     latest `queue` event of a conversation whose program keeps its own queue (Codex's) are not kept: that program keeps
     them with the conversation, and they go from there, once each (queuesCut, goOnStoppedQueue(), going by `stopAt`,
     the time the earlier host was asked to stop), rather than being sent again from here as well. A Codex
     conversation's queue is looked at whether or not its events came here (cutQueues()). */
  function keepHeld(rec, stopAt) {
    const all = rec.ring.all();
    const held = rec.held.size ? all.filter((ev) => ev && ev.type === 'userMessage' && ev.held === true && rec.held.has(ev.messageId)) : [];
    const list = held.map((ev) => ({ text: String(ev.text || ''), extra: extraOfAttachments(ev.attachments), at: Number(ev.at) || now(), id: ev.messageId }));
    if (rec.queuedItems > 0) {
      if (rec.engine !== 'codex') queuesCut.set(rec.key, { at: Number(stopAt) || 0, known: true });
      log(`${rec.key}: ${rec.queuedItems} message(s) waited in its program's queue as the earlier host stopped; the queue goes on here once it opens, unless the user had paused it`);
    }
    if (!list.length) return;
    keepTaken(rec.key, list);
    log(`${rec.key}: ${list.length} message(s) waited behind its turn in the earlier host as it stopped; each is sent here once it opens`);
  }
  /* The messages kept for `rec` as the earlier host stopped (takenOver), now that it is open here: each one its record
     does not have (carried.js fateOf(): missing, or begun and stopped with nothing said) is sent once, and the row a page
     drew for each while it waited there goes, whatever its fate (withdrawHeldThere()). Its queue, where
     the earlier host's stop may have paused it (queuesCut), and those messages go on in the order the user sent them.
     Where the earlier host's conversation said how many messages in the queue were sent before the first message taken
     back from it (`back`, `ahead`), that decides, whether or not the events showed messages in the queue: the queue
     goes first where any was, and once it has (goOnStoppedQueue() waits for the turn it goes on with to begin) those
     messages are sent; where none was, those messages are sent at once, and the queue is looked at once the first of
     them has been taken or turned down (its receipt's result), as a turn that message starts leaves Codex to go on with
     the queue after it, and a queue started meanwhile would come first. Where it did not say, the queue goes first
     where its events showed messages in it, as it would have gone on there, else after. With nothing taken back, a
     queue not known to hold messages is looked at alongside, so that a program that keeps none, whose queue never
     comes, holds nothing back for QUEUE_READ_MS. */
  async function goOnTaken(rec) {
    const cut = queuesCut.get(rec.key);
    queuesCut.delete(rec.key);
    const list = takenOver.get(rec.key);
    const back = list ? list.filter((m) => m.back === true) : [];
    const ahead = back.length > 0 && Number.isSafeInteger(back[0].ahead) ? back[0].ahead : -1;
    const queueFirst = !!cut && (ahead >= 0 ? ahead > 0 : cut.known);
    const queueAfter = !!cut && !queueFirst && back.length > 0;
    if (cut && !queueAfter) {
      const going = goOnStoppedQueue(rec, cut.at);
      if (queueFirst) await going;
      else going.catch((e) => log(`${rec.key}: going on with its queue: ${(e && e.message) || e}`));
    }
    if (!list) return;
    takenOver.delete(rec.key);
    /* Codex keeps its queue with the conversation: one still in it there is not sent again (queueOf()); nor is any while
       its queue cannot be read (null: carried.js fateOf() 'unsure'), as goOnCarried() does. One taken back from the
       earlier host (`back`) is in no queue. */
    const queued = rec.engine === 'codex' && list.some((m) => m.back !== true) ? await queueOf(rec) : [];
    if (records.get(rec.key) !== rec) { takenOver.set(rec.key, list); if (queueAfter) queuesCut.set(rec.key, cut); return; }
    const events = rec.ring.all();
    for (const m of list) withdrawHeldThere(rec, m);
    let first = null;
    for (const m of list) {
      const fate = carried.fateOf(events, m, { queued: m.back === true ? [] : queued });
      if (fate === 'missing' || fate === 'cut') {
        log(`${rec.key}: a message that waited in the earlier host as it stopped is sent here`);
        const got = hand(rec, m.text, m.extra);
        if (!first) first = got;
      } else log(`${rec.key}: a message that waited in the earlier host as it stopped is ${fate === 'answered' ? 'answered already' : fate === 'queued' ? 'in its queue still' : fate === 'later' ? 'followed by another message' : fate === 'failed' ? 'one whose turn failed' : fate === 'partial' ? 'begun and answered in part' : 'not known to have been cut off'}; it is left as it is`);
    }
    if (!queueAfter) return;
    if (first) await Promise.resolve(first.result).catch(() => null);
    await goOnStoppedQueue(rec, cut.at);
  }
  /* The row a page drew for message `m` of `rec` while it waited in the earlier host, under the id that host's
     conversation gave it (`id`), goes as taken back, whatever became of the message: sent again here, answered or cut
     off there, or still in its program's queue, which the conversation here shows in its own events. A page keeps the
     rows of the messages held as it draws a conversation again (chat/src/ui/chat-panel.js bareView()), so only an event
     that names that id takes the row away, and no event of the earlier host does: its program stopped with the
     message. Taken back, not unsent: the page gives no words back to its message box. */
  function withdrawHeldThere(rec, m) {
    if (typeof m.id !== 'string' || !m.id) return;
    onEvent(rec, { type: 'userMessageWithdrawn', messageId: m.id, reason: 'takenBack' });
  }
  /* The queue of `rec`, a conversation whose program keeps its own (Codex's), now that it is open here: a turn the
     earlier host stopped as it was asked to (stopEarlier(), at `stopAt`) left it paused, as a stopped turn does (Codex's
     panel's "Queue paused because you interrupted", src/engines/codex/paused-queues.js), but the user stopped nothing,
     so it goes on, once (resumeQueue()). The time the queue was paused (queued() pausedAt, which the hosts of both
     builds keep in one file) tells: paused at `stopAt` or later, by that stop; earlier, or at a time not known, by the
     user, and it stays paused, whatever the conversation waits on now. It is looked at once its queue has come
     (queueOf()), for QUEUE_READ_MS more at most, as the conversation finds that pause a moment after it reads its queue;
     one that goes on by itself meanwhile (a turn runs), is empty, or cannot be read is left as it is. One that goes on
     here resolves once the turn it goes on with has begun (queueBegun()). */
  async function goOnStoppedQueue(rec, stopAt) {
    if ((await queueOf(rec)) === null) { log(`${rec.key}: its queue could not be read; it is left as it is`); return; }
    for (let n = 0; n * 50 < QUEUE_READ_MS; n++) {
      if (records.get(rec.key) !== rec || typeof rec.conv.queued !== 'function' || typeof rec.conv.resumeQueue !== 'function') return;
      let q = null;
      try { q = await rec.conv.queued(); } catch (_) { q = null; }
      const items = q && Array.isArray(q.items) ? q.items : [];
      if (!q || !items.length || !turnOver(rec.conv)) return;
      if (q.paused) {
        const at = Number(q.pausedAt) || 0;
        if (!(stopAt > 0 && at >= stopAt)) {
          const when = !at ? 'at a time not known' : stopAt > 0 ? `${Math.round((stopAt - at) / 1000)} s before the earlier host was asked to stop` : 'and the earlier host was never asked to stop';
          log(`${rec.key}: its queue was paused ${when}, by the user; it is left as it is`);
          return;
        }
        log(`${rec.key}: its queue, paused by the turn the earlier host stopped, goes on here with ${items.length} message(s)`);
        /* Heard from before the queue is started, as its turn may begin before resumeQueue() answers. */
        let began = false;
        const heard = (x) => { if (x && x.key === rec.key && x.ev && x.ev.type === 'turnStart') began = true; };
        eventListeners.add(heard);
        try {
          let went = false;
          try { went = (await rec.conv.resumeQueue()) !== false; } catch (e) { log(`${rec.key}: going on with its queue: ${(e && e.message) || e}`); }
          if (went) await queueBegun(rec, () => began, items.length);
        } finally { eventListeners.delete(heard); }
        return;
      }
      await new Promise((r) => setTimeout(r, 50));
    }
  }
  /* Resolves once the queue of `rec`, started again (resumeQueue()) with `held` messages in it as read before then, has
     begun the turn of its next message (`began()`, or a turn runs), or QUEUE_READ_MS has passed; at once where it held
     none. A queue that empties after it was started does not count: Codex takes the message out of it as it starts the
     message's turn, before the turnStart comes, and a message sent meanwhile, while the conversation knows of no turn,
     would start one of its own (src/engines/codex/conversation.js send() startTurn()), ahead of the queue's or refused
     beside it, and end in that error. */
  async function queueBegun(rec, began, held) {
    if (!(held > 0)) return;
    for (let n = 0; n * 50 < QUEUE_READ_MS; n++) {
      if (began() || records.get(rec.key) !== rec || !turnOver(rec.conv)) return;
      await new Promise((r) => setTimeout(r, 50));
    }
    log(`${rec.key}: no turn of its queue began within ${QUEUE_READ_MS} ms of its going on; what waited for it goes on now`);
  }
  /* Each Codex conversation the earlier host was asked to stop at `stopAt` (what it listed, and those relayed from it)
     that is not open here yet goes into queuesCut, its queue looked at once it opens here (goOnStoppedQueue()): known to
     hold messages where the events relayed from that host showed some, else not known, as when that host stopped
     before this one read the conversation's history from it, or its program keeps no queue. One open here already
     was not stopped there; with no `stopAt` (the stop was never sent) only one known to hold messages goes in, as no
     stop of that host paused any. */
  function cutQueues(stopAt) {
    const at = Number(stopAt) > 0 ? Number(stopAt) : 0;
    const keys = new Map();
    for (const [key, u] of listedEarlier) keys.set(key, u.engine);
    for (const rec of records.values()) if (rec.relay) keys.set(rec.key, rec.engine);
    for (const [key, engine] of keys) {
      const rec = records.get(key);
      if (engine !== 'codex' || (rec && !rec.relay)) continue;
      const known = !!rec && rec.queuedItems > 0;
      if (!known && !at) continue;
      queuesCut.set(key, { at, known });
      if (!known) log(`${key}: the earlier host stopped it; its queue, if its program keeps one, goes on here once it opens if that stop paused it`);
    }
  }
  /*
   * The earlier host has gone, by exiting once it had nothing left or by handing over what it had left at once (its
   * programs left running, with its journals and carried.json): what it left is taken on as a host that starts takes it
   * on (adoptLeft()), the requests that may start a program waiting meanwhile, and each conversation still relayed from
   * it goes on in its record's place. One its engine took no program of is opened here. A hand-over asked of this host
   * meanwhile goes ahead then.
   */
  function predecessorGone() {
    const r = relay;
    if (!r) return Promise.resolve();
    if (r.stopAsked) { for (const rec of records.values()) if (rec.relay) keepHeld(rec, r.stopAt); cutQueues(r.stopAt); }
    for (const rec of records.values()) if (rec.relay) rec.relay.moving();
    leftDone = false;
    /* After a program it left running with one conversation was taken on (takeMovedOn()), which goes on meanwhile. */
    const before = leftStopped;
    const work = (async () => {
      await Promise.resolve(before).catch(() => {});
      await configured;
      try {
        const list = runners && typeof runners.inventory === 'function' ? await runners.inventory() : [];
        kept = kept.concat(Array.isArray(list) ? list : []);
      } catch (e) { log(`looking at the runners the earlier host left: ${e.message}`); }
      relay = null;
      pushMeta();
      /* The records waiting for this (relayedRecord()) go on once the engines have taken their programs on, before
         the messages carried over are sent, which may open those conversations. */
      try { await adoptLeft(() => { if (typeof r.tookOn === 'function') r.tookOn(); }); } catch (e) { log(`taking on what the earlier host left: ${(e && e.stack) || e}`); }
      if (typeof r.tookOn === 'function') r.tookOn();
      for (const rec of [...records.values()]) if (rec.relay) await homeRecord(rec.key);
      /* What it listed as it was asked to stop, not open here yet: each opens here now. */
      if (r.stopAsked) await Promise.all([...listedEarlier].map(([key, u]) => (records.has(key) ? null : openHere(key, u))));
      listedEarlier.clear();
      /* Those it had at work are told that the update cut off their turn. */
      if (r.stopAsked && cutEarlier.size) {
        const cut = [...cutEarlier.values()];
        cutEarlier.clear();
        const note = r.stoppedNote || {};
        resumeCut(cut, { cause: 'update', at: Number(note.at) || now(), from: String((note.from && note.from.version) || ''), to: self.version })
          .catch((e) => log(`telling the conversations an update cut off: ${(e && e.stack) || e}`));
      }
      /* Its folder, and that of any other instance whose process is gone, as at a host's start. */
      cleanupInstances();
    })();
    leftStopped = work.then(() => {
      leftDone = true;
      r.dispose();
      reviewHost();
      handoff.review();
      const later = wantedLater;
      wantedLater = null;
      if (later && later.each && !closing) retire(later);
    });
    return leftStopped;
  }

  /* Closes every conversation (stopping what runs), the runners, the entry and this instance's files, then onExit.
     `restart`: the restart command's hand-over, which carries nothing but what heldAtClose() carries. `retired`: a host
     that handed its conversations over one at a time and has none left (retire()). `givesBack`: the user's own stop
     (stop() with `by` 'user'), whose held messages heldAtClose() gives back. `signal`: a signal stopped the process
     (main.js), as a machine that shuts down stops it: the record of the conversations at work stays on disk, for a host
     that starts after a restart (resume-notice.js); any other close removes it. */
  function close({ byUser = false, handoff: handingOver = false, restart = false, retired = false, givesBack = false, signal = false } = {}) {
    if (closing) return closing;
    if (signal) atWork.stopped(now()); else atWork.remove();
    const carry = handingOver && !restart ? carryNow() : [];
    closing = (async () => {
      if (hostTimer) { clearTimeout(hostTimer); hostTimer = null; }
      if (holdTimer) { clearTimeout(holdTimer); holdTimer = null; }
      if (noWindowTimer) { clearTimeout(noWindowTimer); noWindowTimer = null; }
      if (runnersOff) { runnersOff(); runnersOff = null; }
      /* Handing over, the requests being answered get their answers first (new ones are refused as stopping, and their
         windows send them to the next host); for at most HANDOVER_WAIT_MS. */
      if (handingOver) { const until = now() + HANDOVER_WAIT_MS; while (inflight > 0 && now() < until) await new Promise((r) => setTimeout(r, 50)); }
      /* The listings still waiting are refused as stopping: their windows ask the next host. */
      listings.stop(new HostError('stopping', 'the conversation host is stopping'));
      broadcast('stopping', { byUser, handoff: handingOver });
      unhearHolds();
      for (const s of moduleSubs.splice(0)) { try { if (typeof s.dispose === 'function') s.dispose(); } catch (_) { /* gone */ } }
      /* Handing over, an engine that can suspend() leaves its programs running for the next host, unless the host of the
         build it hands over to does not take them on (handsOn()). */
      const suspended = new Set();
      if (handingOver && backend) {
        for (const x of typeof backend.engines === 'function' ? backend.engines() : []) {
          const e = typeof backend.engine === 'function' ? backend.engine(x.id) : null;
          if (!e || typeof e.suspend !== 'function') continue;
          if (!handsOn(x.id)) { log(`${x.id}: its programs stop with this host, as the host of build ${next.build} does not take them on`); continue; }
          try { await e.suspend(); suspended.add(x.id); } catch (err) { log(`${x.id} could not leave its programs running: ${(err && err.message) || err}`); }
        }
      }
      const heldLeft = heldAtClose(suspended, { handingOver, givesBack: givesBack || restart });
      for (const rec of [...records.values()]) closeRecord(rec, { abort: true, keep: suspended.has(rec.engine), why: STOPPING });
      if (ocEnds) ocEnds.dispose();
      try { if (backendSub) backendSub.dispose(); } catch (_) { /* gone */ }
      if (backend && suspended.size) {
        for (const x of backend.engines()) {
          if (suspended.has(x.id)) continue;
          const e = backend.engine(x.id);
          try { if (e && typeof e.dispose === 'function') await e.dispose(); } catch (err) { log(`stopping ${x.id}: ${(err && err.message) || err}`); }
        }
      } else if (backend && typeof backend.dispose === 'function') { try { await backend.dispose(); } catch (e) { log(`stopping the engines: ${(e && e.message) || e}`); } }
      for (const k of kept.splice(0)) { try { k.child.stop(3000); } catch (_) { /* gone */ } }
      if (runners) await runners.stopAll({ waitMs: RUNNERS_STOP_MS });
      leases.releaseAll();
      state.close();
      /* Handing over, the sends the engines ended as they let go of their conversations (a program left as it runs)
         are answered before the connections close, so that a window neither counts such a message as dropped nor
         sends it again to the next host; for at most ANSWERS_WAIT_MS. */
      if (handingOver) {
        const open = () => [...owing].filter((o) => !o.c.sock.destroyed).length;
        if (open()) log(`writing the answers to ${open()} send(s) of the windows before closing their connections`);
        const until = now() + ANSWERS_WAIT_MS;
        while (open() && now() < until) await new Promise((r) => setTimeout(r, 10));
        if (open()) log(`closing the connections with ${open()} send(s) unanswered`);
      }
      /* Written before the lock goes: the next host reads the file only once it holds the lock, so it reads all of it.
         Not for a host that reads none of this format. */
      const left = carriedOf(carry).concat(heldLeft);
      const count = left.reduce((n, c) => n + c.messages.length, 0);
      if (left.length && next && next.carried !== carried.FORMAT) log(`${count} message(s) of ${left.length} conversation(s) that no turn had answered are not carried over: the host of build ${next.build} reads no ${carried.FILE} of this format`);
      else if (left.length && carried.write(d, { at: now(), from: self.build, to: (handoff.wanted && handoff.wanted.build) || '', conversations: left })) {
        log(`left ${count} message(s) of ${left.length} conversation(s) that no turn had answered to the next conversation host (${carried.FILE})`);
      }
      for (const c of conns) { try { c.sock.end(); } catch (_) { /* gone */ } }
      const entryMine = entryOurs();
      await dropEntry(entryMine);
      if (ownServer) await new Promise((r) => { const t = setTimeout(r, 2000); ownServer.close(() => { clearTimeout(t); r(); }); });
      if (checkTimer) clearInterval(checkTimer);
      if (heldTimer) { clearInterval(heldTimer); heldTimer = null; }
      if (retiring && retiring.timer) { clearTimeout(retiring.timer); retiring.timer = null; }
      if (relay) { const rl = relay; relay = null; await rl.dispose(); }
      /* The fixed entry is the newer host's once this one let go of it (retire()), or once a host that took the lock from
         this one listens there (entryOurs()). */
      if (process.platform !== 'win32' && ownsEntry && entryMine) { try { fs.unlinkSync(d.socket); } catch (_) { /* removed with the server */ } }
      if (process.platform !== 'win32' && ownServer) { try { fs.unlinkSync(inst.socket); } catch (_) { /* removed with the server */ } }
      try { fs.rmSync(inst.dir, { recursive: true, force: true }); } catch (_) { /* left for the next host */ }
      releaseLock();
      log(retired ? 'stopped: every conversation went to the newer host' : 'stopped');
      if (deps.onExit) deps.onExit();
    })();
    return closing;
  }

  return {
    listen,
    close,
    get instanceId() { return instanceId; },
    get records() { return records; },
    /* The environment kept for engine `engine`'s conversation `id`, that of the window it is in, or null when there is
       no record of it or no window created or opened it here (context.js inConversation). */
    envOf: (engine, id) => { const r = records.get(keyOf(String(engine), String(id))); return (r && r.env) || null; },
    /* Where the journal of engine `engine`'s conversation `id` stands now, { epoch, seq } of the last event this host has
       from it, which the engine keeps with its checkpoint and gives back as resumesAt (adoptLeft()); null when this host
       has no journal of it (context.js journalMark). */
    markOf: (engine, id) => {
      const r = records.get(keyOf(String(engine), String(id)));
      return r && !r.relay ? { epoch: String(r.epoch), seq: r.ring.seq } : null;
    },
    /* For the tests. reviewLock(): looks at the lock now, as every checkMs. */
    busy: (key) => { const r = records.get(key); return !!r && busy(r); },
    reviewLock: () => reviewLock(),
    get leftStopped() { return leftStopped; },
    noWindowLoad: () => ({ ...noWindow }),
    moduleApi,
  };
}

module.exports = { createHost, HostError, CALLS, PENDING_KINDS, IDLE_CONVERSATION_MS, IDLE_HOST_MS, NO_WINDOW_WAIT_MS, keyOf };
